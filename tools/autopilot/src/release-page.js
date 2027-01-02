'use strict';
/**
 * release-page.js — EPIC のリリース確認を 1 枚にまとめる確認ページ（claude.ai の artifact）の判断と描画（純粋関数・#2474）。
 *
 * release-check の「観点をまとめる」段で、worker がトラッカーのコメントに加えて確認ページを作る（2 回目からは同じ URL を
 * 更新する）。ページの形はテンプレート（tools/autopilot/templates/release-check/）が正で、worker はここの
 * {@link draftReleasePageData} が作るデータ（と、必要ならことば）だけを足す。データの形を変えたら
 * {@link RELEASE_PAGE_SCHEMA}・{@link draftReleasePageData}・テンプレートの JS を対で直す。
 *
 * 人間はページで観点ごとの OK / NG、決定待ちごとの「推奨でよい / 別の案 / コメント」、全体のコメントを書き、
 * 「答えを送る」でページの保存先（artifact の db）の {@link answerDocPath} に `status: 'submitted'` で入れる。
 * db を読めるのは Claude の ArtifactData だけ（daemon は Node で claude.ai の認証を持たない）なので、読むのは
 * release-check の worker。人間がモニターで 🙋 を外すと worker が起き、送られた答えを {@link answerToReviewBody} で
 * モニターの結果と同じ形にして、`<!-- autopilot-release-review round=N -->` のコメントを Bot で書く。
 *
 * URL は daemon が状態ファイルに持ち（release-check-http.js）、worker に `AUTOPILOT_ARTIFACT_URL` で渡す。
 * I/O・時計を持ち込まない（時刻は引数で受ける）。
 */

const { createHash } = require('crypto');
const {
    releaseCheckView, isPersonaRound, parsePersonaQuestions, PERSONA_ASPECTS, parseCarryOver, isValidCarryOver,
    isResolvedCarryOver, isHumanReleaseRound, normalizeAspects, previousHumanAnswers, normalizeDecisionTitle,
} = require('./release-check');
const { findEpicDecisionsComment, parseEpicDecisionsData, DECISION_KIND_LABELS } = require('./epic-flow');
const { isArtifactUrl, embedTemplateData } = require('./current-status');
const { estimateMinutes, askedItemCount } = require('./release-timing');
const { decisionEvaluationList, decisionEvaluationProblems } = require('./consultation');
const { shortVersion } = require('./release-version');

/** テンプレートの中で、データの JSON に置きかえる印。 */
const RELEASE_PAGE_TOKEN = '/*__RELEASE_CHECK_DATA__*/null';

/** テンプレートのデータの形の版。形を変えたら上げ、テンプレートの JS と合わせる。 */
// 4: 2 回目からの観点のペルソナの問い（points[].questions）と、観点ごとに判定する 3 つの観点（personaRound・aspects）を足した（#3418）
// 5: 人間の回の、観点ごとの画面のスクリーンショット（shotsDoc。db の shots/round-N を読む）を足した
// 6: 前の人間の回の OK を引き継いだ観点（points[].carriedFrom）と、初めから埋める答え（prefill）を足した（#3888）
// 7: 前の人間の回の決定待ちの答え（prefill.decisions・decisions[].answeredRound / isNew・previousRound）と、
//    人間が「解決済み・次から聞かない」にした観点（points[].resolved・prefill.results[].resolved）を足した（#4564）
// 8: 本文の Issue / PR の番号をリンクにする先のリポジトリ（repoUrl）を足した（#4485）。ページが送る答えに、
//    その回に出ていた決定待ちの題（shownDecisions）も入れる（ページのデータの形は変えない・#4569）
// 9: 決定待ちに相談の評価（decisions[].evaluation = [{key, label, text}]・evaluationRequired）を足した（#5331）
// 10: 人間の回（humanRound）は 3 つの観点を判定させず（personaRound は false）、AI の結果（shots/round-N の points[].aspects）を
//    1 行で見せる。本物のアカウントなどが要る観点（points[].needsReal）は「今回は確かめない」を選べる
// 11: 人間の回の時刻の文書（timingDoc。db の timing/round-N）と、はじめる前に出すめやす（estimateMinutes）を足した。
//    ページが送る答えに、時刻の記録（timing）も入れる
// 12: 観点に合意した絵の名前（points[].agreed）と、絵が無いときに見ること（look）を足した。モニターの中で出すときだけ、
//    release-view.js が `monitor`（版・だれの番か・観点ごとの絵）を足す（#6075）
// 13: 作ったときの版（version）・観点の関わるファイル（files）と文の印（sig）・前の人間の回の答え（before）・引き継いだ答えの版
//    （carriedVersion）を足した。ページが送る答えにも version を入れる（前の版を見て送った答えを断るため・#6078）
// 14: before に、答えたときの番号（id）・時刻（at）・答えた回の並び（trail）を足した（直す前の絵を探すため・#6079）
const RELEASE_PAGE_SCHEMA = 14;

/**
 * 「モニターで開く」の URL の形（#2687）。ページの URL はふつう `https://` だけを通すが、モニターは手元の daemon なので
 * `http://localhost:<port>/` と `http://127.0.0.1:<port>/`（後ろに `#<番号>` だけ）を通す。テンプレートの
 * `safeMonitorUrl` も同じ正規表現にする（テストで同じものを通すかを確かめる）。
 */
const MONITOR_URL_RE = /^http:\/\/(?:localhost|127\.0\.0\.1):\d{1,5}\/(?:#\d+)?$/;

/**
 * 決定待ちの群（答える順）。`now` = 先に答えてほしい（送るのに要る）、`soon` = できれば見てほしい、`any` = 記録（人間の判断は要らない）。
 * 人間が「設問が多すぎる」と言ったので、送るのに要るものを先に分けて見せる（モックアップで同意・#2474 の続き）。
 */
const DECISION_TIERS = ['now', 'soon', 'any'];

/** 観点の本文の決まった行（プロンプトの書き方 `- 開く: …` と対） */
const POINT_FIELDS = [['open', '開く'], ['do', 'する'], ['ok', 'OK'], ['source', '出どころ'], ['agreed', '合意した絵'], ['look', '見ること'], ['files', '関わるファイル']];

/**
 * round ごとの答えを入れる db の文書のパス（`collection/doc` の 2 段）。
 * @param {number} round
 * @returns {string}
 */
function answerDocPath(round) { return `answers/round-${round}`; }

/**
 * round ごとの、観点のスクリーンショットを入れる db の文書のパス。人間と一緒に進める回（人間の回）に、
 * セッションの AI が画面を撮って artifact の asset に上げ、ここに観点ごとの asset の id と説明を書く。
 * ページはこの文書を見張り、観点のカードに画面を並べる（.claude/skills/release-check）。
 * @param {number} round
 * @returns {string}
 */
function shotsDocPath(round) { return `shots/round-${round}`; }

/**
 * round ごとの、確認の時刻（はじめる・待っててね・続ける・最初の答え）を入れる db の文書のパス。人間の回だけで使う。
 * 答えの下書きは文書ごと書き直すので、別の文書にする。集計は release-timing.js。
 * @param {number} round
 * @returns {string}
 */
function timingDocPath(round) { return `timing/round-${round}`; }

/** スクリーンショットの決まり（テンプレートの JS の SHOT_* と同じ値にする） */
const SHOT_ID_RE = /^[A-Za-z0-9._~-]{1,200}$/;
const SHOT_POINT_RE = /^R\d{1,3}$/;
const SHOT_MAX_PER_POINT = 12;
const SHOT_CAPTION_MAX = 200;
const SHOT_NOTE_MAX = 600;

/**
 * セッションの AI が db に書く前に、スクリーンショットの文書の形を確かめる（ページも同じ決まりで読む）。
 * 形: `{schema:1, round, points:{R1:{shots:[{asset, caption}], aiNote, aspects?}}, updatedAt}`。`aspects` は AI が確かめた
 * 3 つの観点の結果（`{function|safety|usability: 'ok'|'ng'|'na'}`）。確かめていないものは入れない（ページは OK と書かない）。
 * @param {*} doc
 * @param {number} round
 * @returns {{ok:true, doc:object}|{ok:false, error:string}}
 */
function normalizeReleaseShots(doc, round) {
    if (!doc || typeof doc !== 'object') return { ok: false, error: 'not-object' };
    if (Number(doc.round) !== round) return { ok: false, error: 'round-mismatch' };
    const src = doc.points && typeof doc.points === 'object' ? doc.points : null;
    if (!src) return { ok: false, error: 'no-points' };
    const points = {};
    for (const [id, v] of Object.entries(src)) {
        if (!SHOT_POINT_RE.test(id)) return { ok: false, error: `bad-point:${id}` };
        const shots = Array.isArray(v && v.shots) ? v.shots : [];
        if (shots.length > SHOT_MAX_PER_POINT) return { ok: false, error: `too-many:${id}` };
        const out = [];
        for (const s of shots) {
            if (!s || !SHOT_ID_RE.test(String(s.asset || ''))) return { ok: false, error: `bad-asset:${id}` };
            const caption = typeof s.caption === 'string' ? s.caption : '';
            if (caption.length > SHOT_CAPTION_MAX) return { ok: false, error: `caption-too-long:${id}` };
            out.push({ asset: String(s.asset), caption });
        }
        const aiNote = typeof (v && v.aiNote) === 'string' ? v.aiNote : '';
        if (aiNote.length > SHOT_NOTE_MAX) return { ok: false, error: `note-too-long:${id}` };
        const aspects = normalizeAspects(v && v.aspects, null);
        if (aspects.error) return { ok: false, error: `bad-aspects:${id}` };
        points[id] = aspects.value ? { shots: out, aiNote, aspects: aspects.value } : { shots: out, aiNote };
    }
    return { ok: true, doc: { schema: 1, round, points, updatedAt: doc.updatedAt || null } };
}

/**
 * モニターの URL として通してよいか。
 * @param {*} u
 * @returns {boolean}
 */
function isMonitorUrl(u) { return typeof u === 'string' && MONITOR_URL_RE.test(u); }

/**
 * EPIC の行で探した状態で開くモニターの URL（`docs/autopilot/README.md` の「探す欄」）。port が無ければ null。
 * @param {number} port daemon の HTTP の port
 * @param {(number|null)} epic トラッカーの番号
 * @returns {string|null}
 */
function releaseMonitorUrl(port, epic) {
    if (!Number.isInteger(port) || port <= 0) return null;
    return `http://localhost:${port}/${Number.isInteger(epic) && epic > 0 ? `#${epic}` : ''}`;
}

/** 本物のアカウントなど、AI では確かめられないものが要る観点の行（`- 本物が要る: <何が要るか>`） */
const NEEDS_REAL_RE = /^\s*[-*]\s*本物が要る\s*[:：]\s*(.+)$/;
/** 行が無くても、題にこう書いてあれば同じに読む（行を足す前の観点のコメント） */
const NEEDS_REAL_TITLE_RE = /AI では確かめられない/;

/**
 * 観点の本文から「開く / する / OK / 出どころ」とペルソナの問い（#3418）を取り出す。ほかの行は `rest` に残す。
 * 引き継ぎの行（`- 引き継ぎ: round N で OK`・#3888）は `carriedFrom` に読む（round の正しさは {@link draftReleasePageData} が見る）。
 * @param {string} body
 * 解決済みの印（`carryOverLine(R, {resolved:true})`・#4564）は `resolved` に読む。
 * @returns {{open:string, do:string, ok:string, source:string, agreed:string, look:string, rest:string, carriedFrom:(number|null), resolved:boolean, needsReal:string,
 *   questions:Array<{who:string, aspect:string, label:string, text:string}>}}
 */
function splitPointBody(body) {
    const out = { open: '', do: '', ok: '', source: '', agreed: '', look: '', files: '', rest: '', carriedFrom: null, resolved: false, needsReal: '', questions: [] };
    const rest = [];
    for (const line of String(body || '').split('\n')) {
        const q = parsePersonaQuestions(line);
        if (q.length) { out.questions.push(q[0]); continue; }
        const carried = parseCarryOver(line);
        if (carried != null) { out.carriedFrom = carried; out.resolved = isResolvedCarryOver(line); continue; }
        const real = line.match(NEEDS_REAL_RE);
        if (real) { out.needsReal = real[1].trim(); continue; }
        const hit = POINT_FIELDS.find(([, ja]) => new RegExp(`^\\s*[-*]\\s*${ja}\\s*[:：]\\s*`).test(line));
        if (hit) out[hit[0]] = line.replace(new RegExp(`^\\s*[-*]\\s*${hit[1]}\\s*[:：]\\s*`), '').trim();
        else rest.push(line);
    }
    out.rest = rest.join('\n').trim();
    return out;
}

/**
 * 観点の本文（決まった行のほか）に出てくる決定待ちの番号（`D12` など）。観点で人間の判断を聞いているものは先に答えてもらう。
 * @param {Array<{rest?:string}>} points
 * @returns {Set<string>}
 */
function decisionIdsInPoints(points) {
    const ids = new Set();
    for (const p of points || []) for (const m of String(p.rest || '').matchAll(/\bD(\d+)\b/g)) ids.add(`D${m[1]}`);
    return ids;
}

/**
 * 決定待ちの群。AI が決めて入れたもの（ai-decision）は、観点で聞いていなければページに出さない（`draftReleasePageData`・#4281）。
 * 案が割れて止めたもの（diverge）と観点で聞いているものは `now`（question は、レビューの相談を無くしたので記録・#5391）、
 * それ以外（AI が決めて入れたもの・採用しなかった指摘）は `any`（はじめから閉じて数だけを出す・記録として残す）。
 * 採用しなかった指摘（大きめの FYI の見送り）は人間に確かめてもらわない（人間の判断・#3911 の P6）。同じような見送りが
 * くり返したものは、見送りの台帳（`fyi-skips.js`）で数え、worker が観点（`now`）にして人間に聞く。
 * `soon` は古いデータのために残してある（いまは作らない）。
 * @param {{id:string, kind:string}} d
 * @param {Set<string>} askedInPoints {@link decisionIdsInPoints}
 * @returns {'now'|'soon'|'any'}
 */
function decisionTier(d, askedInPoints) {
    if (d.kind === 'diverge' || (askedInPoints && askedInPoints.has(d.id))) return 'now';
    return 'any';
}

/**
 * verify が headful でしか確かめられないもの（音など）を、EPIC の確認でまとめて見るために書く決定待ちの題の頭
 * （`autopilot-verify.md`。kind は ai-decision）。人間が見るためのものなので、ai-decision でも確認ページから外さない。
 */
const HEADFUL_CHECK_TITLE_RE = /^headful の確認が要る/;

/**
 * 確認ページから外す決定待ちか（純粋関数・#4281）。AI が決めて入れたもの（ai-decision）は外す。ただし、観点で聞いているもの
 * （tier が now）と、verify の「headful の確認が要る」（人間が確かめるために残したもの）は残す。
 * @param {{kind:string, title?:string, tier?:string}} d {@link decisionTier} を振ったあとの決定待ち
 * @returns {boolean}
 */
function isHiddenAiDecision(d) {
    return d.kind === 'ai-decision' && d.tier !== 'now' && !HEADFUL_CHECK_TITLE_RE.test(String(d.title || ''));
}

/**
 * 引き継いだ観点の、初めから埋める答え（#3888）。人間はそのまま送れて、変えたいときだけ変える。
 * 形は db の答えの results の 1 件と同じ（release-check.js の normalizeReleaseReviewBody が通す形）。
 * 人間が解決済みにした観点（`resolved`・#4564）は、解決済みの印も初めから付ける（次の round でも聞かない）。
 * @param {Array<{id:string, carriedFrom:(number|null), resolved?:boolean}>} points
 * @returns {Object<string, {verdict:'ok', note:string, resolved?:true}>}
 */
function carriedOverAnswers(points) {
    const out = {};
    for (const p of points || []) {
        if (!Number.isInteger(p.carriedFrom)) continue;
        const a = { verdict: 'ok', note: `round ${p.carriedFrom} で OK・引き継ぎ` };
        if (p.resolved) a.resolved = true;
        out[p.id] = a;
    }
    return out;
}

/**
 * 前の人間の回の決定待ちの答えを、いまの決定待ちに当てる（純粋関数・#4564）。番号（D<n>）は EPIC のまとめコメントの並びで
 * 振るので、題が同じときだけ当てる（まとめコメントが書き直されて番号がずれたものを、別の決定待ちの答えで埋めない。
 * 題の無い答えは番号だけでは当てない）。
 * 当てたものは `answeredRound` に round を書き、初めの値（`prefill`）にする。前の人間の回があって答えが無いもののうち、
 * その回の確認ページに出ていなかったもの（`prev.shownDecisions` に題が無いもの）を `isNew`（その round のあとに増えた決定待ち）にする。
 * 前の回に出ていて人間が答えなかったもの（「どちらでもよい」の段で空のまま送ったもの）には付けない（#4569）。
 * 一覧の無い古い答え（`shownDecisions` が null）は、今までどおり答えの無いものを `isNew` にする。
 * @param {Array<{id:string, title:string}>} decisions
 * @param {{lastRound:(number|null), decisions:object, shownDecisions?:(string[]|null)}} prev {@link previousHumanAnswers}
 * @returns {Object<string, {choice:string, alternative:string, note:string}>} prefill
 */
function applyPreviousDecisionAnswers(decisions, prev) {
    const prefill = {};
    const shown = prev && Array.isArray(prev.shownDecisions) ? new Set(prev.shownDecisions.map(normalizeDecisionTitle)) : null;
    for (const d of decisions) {
        const a = prev && prev.decisions ? prev.decisions[d.id] : null;
        const title = normalizeDecisionTitle(d.title);
        const same = Boolean(a && a.title && normalizeDecisionTitle(a.title) === title);
        d.answeredRound = same ? a.round : null;
        d.isNew = !same && Boolean(prev && Number.isInteger(prev.lastRound)) && !(shown && shown.has(title));
        if (same) prefill[d.id] = { choice: a.choice, alternative: a.choice === 'alternative' ? a.alternative : '', note: a.note };
    }
    return prefill;
}

/**
 * トラッカーのコメントからページのデータの下書きを作る。観点はいちばん新しい round の観点のコメント、決定待ちは
 * EPIC の「決定待ち」まとめコメント（採用しなかった指摘もここに入る）から取る。
 * @param {{epic:number, title?:string, repo?:string, comments:object[], prNumber?:(number|null), prUrl?:(string|null),
 *   generatedAt?:(string|null), monitorUrl?:(string|null), timingRecords?:object[], evaluations?:Object<string, object>}} p comments はトラッカーの
 *   会話コメント（REST の形）。timingRecords は前の確認の記録（release-timing.js。めやすの時間に使う）。evaluations は決定待ちの番号ごとに補う評価（`{"D3": {teacher, student, basis}}`・#5331）
 * @returns {object} テンプレートのデータ（schema = RELEASE_PAGE_SCHEMA）
 */
function draftReleasePageData(p) {
    const repoUrl = p.repo ? `https://github.com/${p.repo}` : null;
    const issueUrl = (n) => (repoUrl && n ? `${repoUrl}/issues/${n}` : null);
    const pullUrl = (n) => (repoUrl && n ? `${repoUrl}/pull/${n}` : null);
    const view = releaseCheckView(p.comments || []);
    const check = view.check;
    const trackerUrl = issueUrl(p.epic);
    const dc = findEpicDecisionsComment(p.comments || []);
    const decisions = (dc ? parseEpicDecisionsData(dc.body) : []).map((d, i) => ({
        id: `D${i + 1}`,
        kind: d.kind,
        kindLabel: (DECISION_KIND_LABELS && DECISION_KIND_LABELS[d.kind]) || d.kind,
        title: d.title,
        issue: d.issue || null,
        issueUrl: issueUrl(d.issue),
        pr: d.pr || null,
        prUrl: pullUrl(d.pr),
        recommendation: d.recommendation || '',
        alternatives: d.alternatives || [],
        adopted: d.adopted || '',
        evaluation: decisionEvaluationList({ ...d.evaluation, ...(p.evaluations || {})[`D${i + 1}`] }),
        evaluationRequired: d.evaluationRequired === true,
    }));
    const round = check ? check.round : null;
    const points = check ? check.points.map((pt) => ({ id: pt.id, title: pt.title, ...splitPointBody(pt.body) })) : [];
    for (const pt of points) if (!pt.needsReal && NEEDS_REAL_TITLE_RE.test(pt.title)) pt.needsReal = '本物のアカウント';
    // 引き継げるのは、人間の回で、それより前の人間の回の OK だけ（AI の回は全部を確かめ直す・#3888）
    for (const pt of points) {
        if (!isValidCarryOver(pt.carriedFrom, round, view.aiEndRound, view.aiStartRound)) { pt.carriedFrom = null; pt.resolved = false; }
    }
    for (const pt of points) pt.sig = createHash('sha256').update(JSON.stringify([pt.open, pt.do, pt.ok])).digest('hex').slice(0, 8);
    const asked = decisionIdsInPoints(points);
    // 機能性・安全性・操作性を確かめるのは AI の役目なので、人間の回では判定させない（人間の決め・2026-12-28）。
    // 人間は画面を見て、観点ごとに OK か「気になる」の 1 つだけを答える
    const humanRound = Boolean(round) && isHumanReleaseRound(round, view.aiEndRound, view.aiStartRound);
    const personaRound = isPersonaRound(round) && !humanRound;
    for (const d of decisions) d.tier = decisionTier(d, asked);
    // AI が決めて入れたもの（ai-decision）は確認ページに出さない（人間の決め・#4281）。記録は PR と EPIC のまとめコメントに残る。
    // 観点で聞いているものと、
    // verify の「headful の確認が要る」は残す（isHiddenAiDecision）。
    // 番号（D<n>）は外す前の並びで振ったままにする（観点の本文と答えが番号で指すため）。
    const shown = decisions.filter((d) => !isHiddenAiDecision(d));
    const hiddenAiDecisions = decisions.length - shown.length;
    // 前の人間の回で答えた決定待ちは、その答えを初めの値にする（人間の回だけ。AI の回は人間の答えを使わない・#4564）
    const prev = humanRound
        ? previousHumanAnswers(p.comments || [], round) : null;
    const prefillDecisions = applyPreviousDecisionAnswers(shown, prev);
    // 前に人間が答えた観点か・そのときの版（#6078。画面が「もう一度見てください」と「前の版で、よいと答えた」を出すため）
    for (const pt of points) {
        const was = ((prev && prev.points) || []).filter((x) => normalizeDecisionTitle(x.title) === normalizeDecisionTitle(pt.title));
        const last = was[was.length - 1];
        pt.before = last ? { round: last.round, id: last.id, verdict: last.verdict, version: last.version || null, at: last.at || null, trail: was.map((x) => ({ round: x.round, id: x.id })) } : null;
        pt.carriedVersion = (was.find((x) => x.round === pt.carriedFrom) || {}).version || null;
    }
    return {
        schema: RELEASE_PAGE_SCHEMA,
        epic: p.epic,
        title: p.title || '',
        round,
        version: shortVersion(p.version),
        generatedAt: p.generatedAt || null,
        lead: '',
        previewUrl: check ? check.previewUrl : null,
        repoUrl,
        prNumber: p.prNumber || null,
        prUrl: p.prUrl || pullUrl(p.prNumber),
        trackerUrl,
        monitorUrl: isMonitorUrl(p.monitorUrl) ? p.monitorUrl : null,
        checkUrl: check && check.id != null && trackerUrl ? `${trackerUrl}#issuecomment-${check.id}` : trackerUrl,
        answerDoc: round ? answerDocPath(round) : null,
        shotsDoc: round ? shotsDocPath(round) : null,
        timingDoc: humanRound ? timingDocPath(round) : null,
        estimateMinutes: humanRound ? estimateMinutes(p.timingRecords || [], askedItemCount({ points, decisions: shown })) : null,
        humanRound,
        personaRound,
        aspects: personaRound ? PERSONA_ASPECTS.map((a) => ({ ...a })) : null,
        points,
        decisions: shown,
        hiddenAiDecisions,
        previousRound: prev ? prev.lastRound : null,
        prefill: { results: carriedOverAnswers(points), decisions: prefillDecisions },
    };
}

/**
 * 確認ページに出す決定待ちに、評価がそろっているかの検査（純粋関数・#5331）。評価が要る印（epic-flow.js の decisionsFromResult）の
 * 付いたものだけを見る。印の無い古い記録と、前の人間の回で答え済みのものは止めない。
 * 番号はまとめコメントに出ない（並びも違う）ので、別の決定待ちの評価を書かないように、題を添える。
 * @param {{decisions:object[]}} data {@link draftReleasePageData} の結果
 * @returns {string[]} `D3（<題>）: <足りないこと>`。空なら出してよい
 */
function pageDecisionProblems(data) {
    return decisionEvaluationProblems(data.decisions
        .filter((d) => d.evaluationRequired && !Number.isInteger(d.answeredRound))
        .map((d) => ({ id: `${d.id}（${d.title}）`, kind: d.kind, evaluation: Object.fromEntries(d.evaluation.map((e) => [e.key, e.text])) })));
}

/**
 * テンプレートの HTML にデータを埋め込む。
 * @param {string} template RELEASE_PAGE_TOKEN を含む HTML
 * @param {object} data {@link draftReleasePageData} の形
 * @returns {string}
 */
function renderReleasePageHtml(template, data) {
    return embedTemplateData(template, RELEASE_PAGE_TOKEN, data);
}

/**
 * ページの db の答えを `POST /release-check/review` と同じ形にする。送っていない（下書き）・round が違う・
 * 形が違うものは null。中身の検証は release-check.js の normalizeReleaseReviewBody が行う（閲覧者が書いた値なので必ず通す）。
 * worker が読んだあとに書き戻す `receivedAt`（AI が受け取った時刻・#2687）は見ない（あっても同じに読む）。
 * @param {object|null} doc db の文書の中身（`{status, round, results, decisions, comment}`）
 * @param {{issue:number, round:number}} want
 * @returns {object|null}
 */
function answerToReviewBody(doc, want) {
    if (!doc || typeof doc !== 'object' || doc.status !== 'submitted') return null;
    if (Number(doc.round) !== want.round) return null;
    return {
        issue: want.issue,
        round: want.round,
        results: Array.isArray(doc.results) ? doc.results : [],
        decisions: Array.isArray(doc.decisions) ? doc.decisions : [],
        comment: typeof doc.comment === 'string' ? doc.comment : '',
        // その回に出ていた決定待ちの題（#4569）。検証は normalizeReleaseReviewBody が行うので、配列ならそのまま渡す
        ...(Array.isArray(doc.shownDecisions) ? { shownDecisions: doc.shownDecisions } : {}),
        ...(doc.version ? { version: doc.version } : {}),
        source: 'page',
    };
}

/**
 * 確認ページの URL の次の状態（EPIC ごと）。worker の申告は artifact の URL の形のときだけ受ける。
 * @param {object} prev `{ "<epic>": {url, round, updatedAt} }`
 * @param {{issue:number, round?:(number|null), artifactUrl:*, now:number}} p
 * @returns {{pages:object, changed:boolean}}
 */
function planReleasePageState(prev, p) {
    const pages = { ...(prev || {}) };
    if (!isArtifactUrl(p.artifactUrl)) return { pages, changed: false };
    const before = pages[p.issue] || {};
    const round = Number.isInteger(p.round) && p.round > 0 ? p.round : before.round || null;
    pages[p.issue] = { url: p.artifactUrl.trim(), round, updatedAt: p.now };
    return { pages, changed: true };
}

/**
 * EPIC の確認ページの URL（無ければ null）。
 * @param {object} pages
 * @param {number} issue
 * @returns {string|null}
 */
function releasePageUrl(pages, issue) {
    const e = pages && pages[issue];
    return e && isArtifactUrl(e.url) ? e.url : null;
}

module.exports = {
    RELEASE_PAGE_TOKEN,
    RELEASE_PAGE_SCHEMA,
    DECISION_TIERS,
    MONITOR_URL_RE,
    answerDocPath,
    shotsDocPath,
    timingDocPath,
    normalizeReleaseShots,
    SHOT_ID_RE,
    SHOT_MAX_PER_POINT,
    isMonitorUrl,
    releaseMonitorUrl,
    decisionIdsInPoints,
    decisionTier,
    HEADFUL_CHECK_TITLE_RE,
    isHiddenAiDecision,
    splitPointBody,
    carriedOverAnswers,
    applyPreviousDecisionAnswers,
    draftReleasePageData,
    pageDecisionProblems,
    renderReleasePageHtml,
    answerToReviewBody,
    planReleasePageState,
    releasePageUrl,
};
