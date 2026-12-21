'use strict';
/**
 * release-merge.js — リリース確認が全部 OK の EPIC の topic → develop の PR を、人間が GitHub で Approve してマージする前の
 * 確かめ（純粋関数・#2544・#3259）。
 *
 * develop のルールセットは人間の Approve を 1 つ必須にしている（2026-12-04 から）。Bot は develop 宛ての PR をマージできない
 * ので、autopilot はマージしない。流れ: release-check が全部 OK の結果をトラッカーに書く
 * （`<!-- autopilot-release-result round=N allOk=1 pr=P head=SHA -->`）→ 人間がモニターの「GitHub で Approve してマージする」を
 * 押す（`POST /release-check/merge-check`）→ daemon がここの {@link planReleaseMerge} で確かめる → 通れば、モニターが
 * GitHub の PR を新しいタブで開き、人間が Approve してマージする → 次のボードの更新で {@link selectMergedReleaseEpics} が
 * merged を見て、EPIC を Close にして閉じる。
 *
 * 「全部 OK でマージを待っている」は、トラッカーの目印付きコメントと PR のまだ受けていないレビュー・コメントだけで
 * 決める（{@link releaseMergeReadiness}。時刻や daemon の状態ファイルを使わない・I5）。目印の head の SHA は、
 * 人間が確かめたときの topic の中身。マージの前に PR の head と同じかを見て、確かめたものと違う中身をマージしない。
 *
 * I/O・時計を持ち込まない（時刻は引数で受ける）。メッシュを断る時間は human-action.js の
 * developMergeWindow（モニターにも埋め込むので、そちらに置く）を使う。ほかの変更にマージの時間の決まりは無く、
 * 本番へ出す時間はデプロイの側（Release Gate）で守る（#3886）。頼みにはリリースの分類を添える（#4297）。
 */

const { TERMINAL_STATUSES, RELEASE_CHECK_AI_STATUS, protectedPaths } = require('./phases');
const { ciStateFromRollup } = require('./epic-flow');
const { developMergeWindow } = require('./human-action');
const { parseReleaseResultMarker, releaseCheckRounds } = require('./release-check');

/** メッシュに関わるファイル（`.claude/rules/merge-and-release.md`。平日の日中は develop へマージしない） */
const MESH_PATH_PATTERNS = [
    /^packages\/scratch-vm\/src\/extensions\/scratch3_mesh_v2\//,
    /^packages\/scratch-gui\/src\/components\/connection-modal\/mesh-v2-/,
    /^packages\/scratch-gui\/src\/reducers\/mesh-v2\.js$/,
    /^packages\/scratch-gui\/src\/lib\/ruby-generator\/mesh_v2\.js$/,
    /^packages\/scratch-gui\/src\/lib\/ruby-to-blocks-converter\/mesh_v2\.js$/,
    /^infra\/smalruby-mesh-v2\//,
];

/**
 * Release Gate（`.github/workflows/release-gate.yml`）が PR に付けるリリースの分類のラベル（#4297）。
 * 名前の正は `scripts/release-gate-pr.mjs` の RELEASE_LABELS（ESM で autopilot の外なので写す。
 * そろっているかは test/release-merge.test.js が確かめる）。
 */
const RELEASE_LABELS = {
    anytime: '🕘 release: anytime',
    'after-school': '🏫 release: after-school',
};

/** リリースの分類ごとの頼みの一文（#4297。分類の正は scripts/release-gate.mjs） */
const RELEASE_NOTE_TEXT = {
    'release-anytime': 'リリースの分類: 🕘 いつでも本番へ出してよい（A 本番へ出ない・B メッシュと配信を含まない infra）',
    'release-after-school': 'リリースの分類: 🏫 授業の時間には本番へ出さない（C エディタが変わる・B メッシュか配信の infra・ファイルを全部読めなかった PR）。'
        + 'いまマージしてよい。授業の時間なら、デプロイの側が待って、授業の時間の外に出る',
    'release-unknown': 'リリースの分類のラベルがまだありません。PR の「Release Gate」のチェックが終わるのを待って、分類を見てからマージしてください',
};

/**
 * PR のラベルからリリースの分類の一文を選ぶ（純粋関数・#4297）。両方あれば出さない側（after-school）に倒す。
 * @param {Array<string|{name?:string}>} [labels] `gh pr view --json labels` の形か、名前の配列
 * @returns {{code:string, text:string}}
 */
function releaseCategoryNote(labels) {
    const names = new Set((labels || []).map((l) => (typeof l === 'string' ? l : l && l.name)).filter(Boolean));
    const code = names.has(RELEASE_LABELS['after-school']) ? 'release-after-school'
        : names.has(RELEASE_LABELS.anytime) ? 'release-anytime' : 'release-unknown';
    return { code, text: RELEASE_NOTE_TEXT[code] };
}

/** 断る理由ごとの人間向けの一文（モニターのトーストに出す） */
const REFUSE_TEXT = {
    'no-result': 'リリース確認の結果がまだありません',
    'not-all-ok': 'いちばん新しいリリース確認の結果が全部 OK ではありません',
    'no-head': '全部 OK の結果に topic の SHA がありません（古い形の結果です）。もう一度リリース確認をしてください',
    'new-round': '全部 OK のあとに新しい観点か確認の結果があります',
    'pr-feedback': 'topic → develop の PR に、まだ受けていないレビュー・コメントがあります',
    'permission-unknown': 'topic → develop の PR のレビュー・コメントに、書いた人の権限を確かめられなかったものがあります。少し待ってから押してください',
    'no-pr': 'topic → develop の PR が見つかりません',
    'pr-not-open': 'topic → develop の PR が open ではありません',
    'pr-mismatch': '全部 OK の結果の PR と、いまの PR が違います',
    'not-develop': 'PR の base が develop ではありません',
    conflict: 'PR が develop とコンフリクトしています',
    'mergeable-unknown': 'GitHub がまだマージできるかを計算しています。少し待ってから押してください',
    'ci-failed': 'PR の CI が落ちています',
    'ci-pending': 'PR の CI がまだ終わっていません',
    'no-ci': 'PR の CI がまだ動いていません',
    'head-changed': '全部 OK のあとに topic が変わりました（確かめた中身と違います）。もう一度リリース確認をしてください',
    'files-incomplete': 'PR のファイルの一覧を全部読めませんでした（多すぎる）。メッシュのファイルを含むかを GitHub で確かめてください',
    'mesh-daytime': 'メッシュに関わる変更は、平日の日中は develop へマージしません（土日か夜に）',
};

/**
 * 「全部 OK でマージを待っている」か（純粋関数）。
 * - いちばん新しい round の結果（`autopilot-release-result`）が全部 OK（`allOk=1`）で、topic の head の SHA を持つ
 * - そのあとに新しい観点・確認の結果（round が大きいもの）が無い
 * - topic → develop の PR に、まだ受けていない人間のレビュー・コメントが無い（`prFeedback` は selectPrFeedback の結果）
 * - その中に、書いた人の権限を確かめられなかったものが無い（`unknownFeedback` は unknownPrFeedbackAuthors の結果・#2900。
 *   権限の問い合わせの一時的な失敗で人間のコメントが黙って落ち、マージが通ってしまわないように）
 * @param {{comments:Array<{body?:string, user?:object}>, prFeedback?:object[], unknownFeedback?:object[]}} p
 *   comments はトラッカーの会話コメント
 * @returns {{ready:boolean, code?:string, round?:number, pr?:(number|null), head?:(string|null)}}
 */
function releaseMergeReadiness({ comments, prFeedback, unknownFeedback }) {
    const r = releaseCheckRounds(comments);
    if (!r.result) return { ready: false, code: 'no-result' };
    const m = parseReleaseResultMarker(r.resultComment.body);
    const base = { round: r.result, pr: (m && m.pr) || null, head: (m && m.head) || null };
    if (!m || !m.allOk) return { ready: false, code: 'not-all-ok', ...base };
    if (r.check > r.result || r.review > r.result) return { ready: false, code: 'new-round', ...base };
    if (!m.head) return { ready: false, code: 'no-head', ...base };
    if (Array.isArray(prFeedback) && prFeedback.length) return { ready: false, code: 'pr-feedback', ...base };
    if (Array.isArray(unknownFeedback) && unknownFeedback.length) return { ready: false, code: 'permission-unknown', ...base };
    return { ready: true, ...base };
}

/** ファイルの一覧にメッシュのものがあるか */
function touchesMesh(files) {
    return (files || []).some((f) => MESH_PATH_PATTERNS.some((re) => re.test(String(f))));
}

/**
 * 確かめを通ったときに添える注意（押せなくはしない・人間が判断する）
 * - release-*: リリースの分類（いつも添える。{@link releaseCategoryNote}）
 * - protected: workflow のファイル（Bot の権限外）を含む。人間がマージするので止めないが、差分を読んでもらう
 * - draft: PR が draft。GitHub で「Ready for review」にしてから Approve とマージをする
 */
const NOTE_TEXT = {
    protected: 'workflow のファイル（.github/workflows など）を含みます。差分を読んでから Approve してください',
    draft: 'PR は draft です。GitHub で「Ready for review」にしてから Approve してマージしてください',
};

/**
 * 確かめが通った行の注意（notes）の頭に付ける印（純粋関数・#4529）。モニターにも埋め込むので、外を参照しない。
 * - 分類の案内（`release-anytime` / `release-after-school`）は、文の頭に 🕘 / 🏫 が既にあるので印を付けない
 * - 人間がすること・気をつけることがある（`protected` / `draft` / `release-unknown`）と、知らない code は ⚠️（安全側）
 * @param {string} [code]
 * @returns {string}
 */
function mergeNoteIcon(code) {
    return code === 'release-anytime' || code === 'release-after-school' ? '' : '⚠️';
}

/**
 * 確かめが通った行の注意を HTML に並べる（純粋関数・#4529）。モニターに埋め込む。
 * @param {Array<{code?:string, text?:string}>} [notes]
 * @param {function(string):string} esc HTML のエスケープ（モニターのものを渡す）
 * @returns {string}
 */
function mergeNotesHtml(notes, esc) {
    return (notes || []).map((n) => {
        const icon = mergeNoteIcon(n && n.code);
        return '<br>' + (icon ? icon + ' ' : '') + esc((n && n.text) || '');
    }).join('');
}

/** モニターへ埋め込むもの（monitor.js の SHARED_CLIENT_FNS） */
const RELEASE_MERGE_CLIENT_FNS = [mergeNoteIcon, mergeNotesHtml];

/**
 * topic → develop の PR を人間が GitHub で Approve してマージしてよいかの確かめ（純粋関数・#3259）。
 * 断る（refuse）か、PR を開いてよい（open）かのどちらか。autopilot はマージしない（develop は人間の Approve が必須）。
 *
 * マージの時間の決まりは無い（本番へ出す時間はデプロイの側で守る・#3886）。リリースの分類を添える（#4297）。
 * メッシュに関わる変更は平日の日中は断る。メッシュは授業で使う最も大事な機能だから。
 * @param {{readiness:object, pr:(object|null), nowMs:number, epic:number}} p
 *   pr は project.js の getEpicMergeFacts の形（`gh pr view` の項目 + changedFiles + files は `[{path}]` か文字列の配列。
 *   files が changedFiles より少なければ一覧が切れているので断る）
 * @returns {{action:'refuse'|'open', code?:string, reason:string, pr?:number, head?:string,
 *   notes?:Array<{code:string, text:string}>}} head は確かめた topic の SHA（短い形・7 文字）
 */
function planReleaseMerge({ readiness, pr, nowMs, epic }) {
    const refuse = (code) => ({ action: 'refuse', code, reason: REFUSE_TEXT[code] || code });
    if (!readiness || !readiness.ready) return refuse((readiness && readiness.code) || 'no-result');
    if (!pr) return refuse('no-pr');
    if (pr.state && pr.state !== 'OPEN') return refuse('pr-not-open');
    if (readiness.pr && pr.number !== readiness.pr) return refuse('pr-mismatch');
    if (pr.baseRefName && pr.baseRefName !== 'develop') return refuse('not-develop');
    if (pr.mergeable === 'CONFLICTING') return refuse('conflict');
    if (pr.mergeable !== 'MERGEABLE') return refuse('mergeable-unknown');
    const ci = ciStateFromRollup(pr.statusCheckRollup);
    if (ci === 'failure') return refuse('ci-failed');
    if (ci === 'pending') return refuse('ci-pending');
    if (ci === 'none') return refuse('no-ci');
    if (!pr.headRefOid || pr.headRefOid !== readiness.head) return refuse('head-changed');
    const files = (pr.files || []).map((f) => (typeof f === 'string' ? f : f && f.path)).filter(Boolean);
    // 一覧が切れていると、メッシュのファイルを見落とす
    if (Number.isInteger(pr.changedFiles) && files.length < pr.changedFiles) return refuse('files-incomplete');
    const w = developMergeWindow(nowMs);
    if (w.weekdayDaytime && touchesMesh(files)) return refuse('mesh-daytime');
    const notes = [];
    if (protectedPaths(files).length) notes.push({ code: 'protected', text: NOTE_TEXT.protected });
    if (pr.isDraft) notes.push({ code: 'draft', text: NOTE_TEXT.draft });
    notes.push(releaseCategoryNote(pr.labels));
    return {
        action: 'open', pr: pr.number, head: String(pr.headRefOid).slice(0, 7), notes,
        reason: `PR #${pr.number}（topic ${String(pr.headRefOid).slice(0, 7)}）を確かめました。GitHub で Approve して develop へマージしてください。`
            + `マージされたら EPIC #${epic} は autopilot が閉じます`,
    };
}

/**
 * EPIC を終わらせる意図（純粋関数）。Status=Close・AI Status を空に。🙋 を外して Issue を閉じるのは daemon。
 * @returns {Array<{field:string, value:(string|null)}>}
 */
function releaseMergeCloseIntents() {
    return [{ field: 'Status', value: 'Close' }, { field: 'AI Status', value: null }];
}

/**
 * EPIC の topic ブランチ（純粋関数）。ボードの子の `autopilot-base:`（daemon が持つ本文のキャッシュ）から取る。
 * 子によって違うときは、いちばん多いもの。分からなければ null。
 * @param {number} epic
 * @param {object[]} boardItems
 * @param {function(number):(string|null|undefined)} baseOf
 * @returns {string|null}
 */
function epicTopicBranch(epic, boardItems, baseOf) {
    if (typeof baseOf !== 'function') return null;
    const count = new Map();
    for (const it of boardItems || []) {
        if (!it || !it.parent || it.parent.number !== epic) continue;
        const b = baseOf(it.issue);
        if (typeof b === 'string' && /^topic\//.test(b)) count.set(b, (count.get(b) || 0) + 1);
    }
    let best = null;
    for (const [b, n] of count) if (!best || n > count.get(best)) best = b;
    return best;
}

/**
 * topic → develop の PR のマージを見るトラッカー（純粋関数）。🧭・Release Check・終端でないもの。
 * @param {object[]} boardItems
 * @returns {object[]}
 */
function selectReleaseCheckTrackers(boardItems) {
    return (boardItems || []).filter((it) => it && it.itemId && it.tracker && it.aiStatus === RELEASE_CHECK_AI_STATUS
        && !TERMINAL_STATUSES.has(it.status));
}

/**
 * topic → develop の PR のマージを見るトラッカー（純粋関数）。🧭・終端でないもの（Release Check でなくても）。
 * Release Check のものは自動で閉じ（{@link selectMergedReleaseEpics}）、ほかは「EPIC を閉じる」を出す（{@link selectEpicCloseOffers}）。
 * @param {object[]} boardItems
 * @returns {object[]}
 */
function selectTopicMergeTrackers(boardItems) {
    return (boardItems || []).filter((it) => it && it.itemId && it.tracker && !TERMINAL_STATUSES.has(it.status));
}

/**
 * topic → develop の PR は merged なのに、Release Check でないまま開いている EPIC（古い EPIC・途中で人間がマージした など）に
 * 「EPIC を閉じる」を出す材料（純粋関数・#2544 の予備の口）。開いたままの子があり得るので、自動では閉じず人間に確かめる。
 * @param {object[]} boardItems
 * @param {object} mergedByIssue `{ [epic]: prNumber }`
 * @returns {Object<number, {pr:number}>}
 */
function selectEpicCloseOffers(boardItems, mergedByIssue) {
    const m = mergedByIssue || {};
    const out = {};
    for (const it of selectTopicMergeTrackers(boardItems)) {
        if (m[it.issue] && it.aiStatus !== RELEASE_CHECK_AI_STATUS) out[it.issue] = { pr: m[it.issue] };
    }
    return out;
}

/**
 * 「EPIC を閉じる」を押したときの計画（純粋関数）。PR が develop へマージ済みであることを読み直した事実で確かめる。
 * 開いたままの子は閉じない（リリース後の作業は、EPIC が閉じるのを待って始まる・閉じるかは人間が決める）。
 * @param {{item:(object|null), pr:(object|null), epic:number}} p pr は getEpicMergeFacts の形
 * @returns {{action:'refuse'|'close', code?:string, reason:string, pr?:number}}
 */
function planEpicClose({ item, pr, epic }) {
    const refuse = (code) => ({ action: 'refuse', code, reason: EPIC_CLOSE_REFUSE_TEXT[code] || code });
    if (!item || TERMINAL_STATUSES.has(item.status)) return refuse('epic-closed');
    if (!pr) return refuse('no-pr');
    if (pr.state !== 'MERGED') return refuse('pr-not-merged');
    if (pr.baseRefName && pr.baseRefName !== 'develop') return refuse('not-develop');
    return { action: 'close', pr: pr.number, reason: `PR #${pr.number} は develop へマージ済み。EPIC #${epic} を Close にして閉じる` };
}

/** 「EPIC を閉じる」で断る理由の一文 */
const EPIC_CLOSE_REFUSE_TEXT = {
    'epic-closed': 'EPIC はもう Close です',
    'no-offer': 'topic → develop のマージ済みの PR が見つかっていません',
    'no-pr': 'topic → develop の PR が見つかりません',
    'pr-not-merged': 'topic → develop の PR がまだマージされていません',
    'not-develop': 'PR の base が develop ではありません',
};

/**
 * topic → develop の PR が merged になった Release Check の EPIC を選び、終わらせる意図を添える（純粋関数）。
 * develop へのマージは人間が GitHub で行う（#3259）。merged を見て EPIC を閉じるのは、この 1 つの口だけ。
 * @param {object[]} boardItems
 * @param {object} mergedByIssue `{ [epic]: prNumber }`（merged の PR が見つかったものだけ）
 * @returns {Array<{item:object, pr:number, intents:object[]}>}
 */
function selectMergedReleaseEpics(boardItems, mergedByIssue) {
    const m = mergedByIssue || {};
    return selectReleaseCheckTrackers(boardItems).filter((it) => m[it.issue])
        .map((item) => ({ item, pr: m[item.issue], intents: releaseMergeCloseIntents() }));
}

/**
 * release-check の結果ファイルから、モニターに「GitHub で Approve してマージする」を出す材料を作る（純粋関数）。
 * 全部 OK（`allOk: true`）で PR の番号と head の SHA があるときだけ。ほかの結果では null（前の材料を消す）。
 * @param {object} result
 * @returns {{round:(number|null), pr:number, head:string}|null}
 */
function releaseMergeCandidate(result) {
    const r = result || {};
    if (r.allOk !== true || r.hitl !== true) return null;
    const pr = Number(r.pr);
    if (!Number.isInteger(pr) || pr <= 0) return null;
    if (typeof r.headSha !== 'string' || !/^[0-9a-f]{7,40}$/i.test(r.headSha)) return null;
    return { round: Number.isInteger(r.round) ? r.round : null, pr, head: r.headSha.toLowerCase() };
}

module.exports = {
    MESH_PATH_PATTERNS,
    REFUSE_TEXT,
    NOTE_TEXT,
    RELEASE_LABELS,
    RELEASE_NOTE_TEXT,
    releaseCategoryNote,
    mergeNoteIcon,
    mergeNotesHtml,
    RELEASE_MERGE_CLIENT_FNS,
    releaseMergeReadiness,
    touchesMesh,
    planReleaseMerge,
    releaseMergeCloseIntents,
    epicTopicBranch,
    selectReleaseCheckTrackers,
    selectTopicMergeTrackers,
    selectEpicCloseOffers,
    planEpicClose,
    EPIC_CLOSE_REFUSE_TEXT,
    selectMergedReleaseEpics,
    releaseMergeCandidate,
};
