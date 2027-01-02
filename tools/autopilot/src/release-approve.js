'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-approve.js — 全部［よい］のあとの「認める」と、［まだ出さない］の判断の純粋関数（#6080・EPIC #6006 の B10・B11）。
 *
 * 状態は Issue の目印付きコメントだけで決める（daemon の記録を失っても、同じ画面に戻る）。書くのは次の 3 つ。
 * - `autopilot-release-notyet`（daemon）: 人間が［まだ出さない］に書いた理由。n は、その回の何回目か
 * - `autopilot-release-plan`（release-check の worker・bin/release-plan）: 理由への代わりの案。n は理由と同じ
 * - `autopilot-release-reopen`（daemon）: 版が変わって関わる観点があるので、受け入れ確認に戻した
 * 案は、確かめた版（全部 OK の結果の目印の head）が書いたときと同じあいだだけ見せる（D24・D32）。
 * release-check.js の段の決め方がこの部品を読むので、release-check.js は使う所で読む。I/O・時計を持ち込まない。
 */
const { isAutopilotMarkerComment, escapeMarkers } = require('./phases');
const { shortVersion, sameVersion } = require('./release-version');

const REASON_MAX = 2000;
const HEAD_RE = /^<!-- autopilot-release-(notyet|plan) round=(\d{1,6}) head=([0-9a-f]{7}) n=(\d{1,4}) -->$/;
const REOPEN_RE = /^<!-- autopilot-release-reopen round=(\d{1,6}) from=([0-9a-f]{7}) to=([0-9a-f]{7}) -->/;
const DATA_HEAD = '<!-- autopilot-release-data ';
const TAIL = ' -->';

/** 小さな PR では、AI が理由を読んで PR も直せる（#6192）。画面の欄の文とそろえる */
const SMALL_THEN = 'AI が読んで、直すか、代わりの案を返します。';

const quote = (s) => escapeMarkers(s).split('\n').map((l) => `> ${l}`);
const encode = (x) => require('./release-check').encodeData(x);

function comment(kind, { round, head, n }, data, lines) {
    return [`<!-- autopilot-release-${kind} round=${round} head=${shortVersion(head)} n=${n} -->`, `${DATA_HEAD}${encode(data)}${TAIL}`, ...lines].join('\n');
}

/** ［まだ出さない］の理由のコメント。small は、小さな PR の会話に書くとき */
function askComment(p) {
    return comment('notyet', p, { text: p.reason }, [`### ✋ まだ出さない（round ${p.round}・確かめた版 ${shortVersion(p.head)}）`, '',
        '人間がモニターで書いた理由です（autopilot が代わりに投稿しています）。' + (p.small ? SMALL_THEN : 'AI が読んで、代わりの案を返します。'), '', ...quote(p.reason)]);
}

/** 代わりの案のコメント。issues は、理由に沿って作った直しの Issue（無ければ空）。seen は、案で答えた PR のレビュー・コメントの ref（次の確かめで待たせない） */
function planComment(p) {
    const issues = p.issues || [];
    const seen = require('./release-check').releasePrSeenMarker(p.seen);
    return comment('plan', p, { text: p.text, issues }, [`### 💬 代わりの案（round ${p.round}・${p.n} 回目の理由へ）`, '', ...quote(p.text),
        ...(issues.length ? ['', `直しの Issue: ${issues.map((n) => `#${n}`).join('・')}`] : []), ...(seen ? ['', seen] : [])]);
}

/** 受け入れ確認に戻すコメント */
function reopenComment({ round, from, to, points }) {
    return [`<!-- autopilot-release-reopen round=${round} from=${shortVersion(from)} to=${shortVersion(to)} -->`,
        `🔁 マージを待っているあいだに、版が変わりました（${shortVersion(from)} → ${shortVersion(to)}）。${points.join('・')} に関わるので、受け入れ確認に戻します。`, '',
        'AI が確かめて、関わる観点の画面を撮り直します。ほかの観点の「よい」は、そのまま残ります。'].join('\n');
}

/** 理由・案のコメントを読む。autopilot の Bot が書いたものだけ */
function parseOne(c) {
    if (!isAutopilotMarkerComment(c)) return null;
    const [first, second = ''] = String(c.body || '').split('\n');
    const m = first.match(HEAD_RE);
    if (!m || !second.startsWith(DATA_HEAD) || !second.endsWith(TAIL)) return null;
    try {
        const d = JSON.parse(second.slice(DATA_HEAD.length, -TAIL.length));
        if (typeof d.text !== 'string') return null;
        const issues = (Array.isArray(d.issues) ? d.issues : []).filter((x) => Number.isInteger(x) && x > 0);
        return { kind: m[1], round: Number(m[2]), head: m[3], n: Number(m[4]), text: d.text, issues };
    } catch { return null; }
}

/**
 * その回の理由と案のやりとり。
 * @param {object[]} comments Issue の会話（古い順）
 * @param {number} round
 * @returns {Array<{n:number, head:string, reason:string, plan:({text:string, issues:number[]}|null)}>}
 */
function approveTalk(comments, round) {
    const all = (comments || []).map(parseOne).filter((x) => x && x.round === round);
    return all.filter((x) => x.kind === 'notyet').map((x) => {
        const p = all.filter((y) => y.kind === 'plan' && y.n === x.n).pop();
        return { n: x.n, head: x.head, reason: x.text, plan: p ? { text: p.text, issues: p.issues } : null };
    });
}

/** 版が変わって書き直した、全部 OK の結果か（「認める」は始めから） */
function isNewVersion(c, { round, head }) {
    if (!isAutopilotMarkerComment(c)) return false;
    const r = require('./release-check').parseReleaseResultMarker(c.body);
    return Boolean(r && r.allOk && r.round === round && r.head && !sameVersion(r.head, head));
}

const isPlan = (c, round, n) => { const x = parseOne(c); return Boolean(x && x.kind === 'plan' && x.round === round && x.n === n); };

/**
 * まだ案を返していない理由。そのあとで受け入れ確認に戻したもの・版が変わって始めからにしたもの（D32）・人間が渡すのを取り消したものには、
 * 案を書かない。
 * @param {object[]} comments
 * @param {number} round
 * @returns {{round:number, n:number, head:string}|null}
 */
function pendingAsk(comments, round) {
    const last = approveTalk(comments, round).pop();
    if (!last || last.plan) return null;
    let asked = false;
    let dropped = false;
    for (const c of comments) {
        const x = parseOne(c);
        if (x && x.kind === 'notyet' && x.round === round && x.n === last.n) { asked = true; dropped = false; }
        if (asked && (isReopen(c, round) || isNewVersion(c, { round, head: last.head }) || isUndone(c))) dropped = true;
    }
    return dropped ? null : { round, n: last.n, head: last.head };
}

/** 渡すのを取り消した記録か（release-check-http.js の releaseHandoverMarker） */
const isUndone = (c) => isAutopilotMarkerComment(c) && String(c.body || '').startsWith('<!-- autopilot-release-handover state=undone -->');

/** 受け入れ確認に戻すコメントか。to を渡せば、その版へのものだけ */
function isReopen(c, round, to) {
    const m = isAutopilotMarkerComment(c) && String(c.body || '').match(REOPEN_RE);
    return Boolean(m && Number(m[1]) === round && (!to || sameVersion(m[3], to)));
}

/** リリースの分類（.claude/rules/merge-and-release.md）ごとの、いつ本番に出るか・どう戻るか */
const WHEN = {
    reading: ['いつ本番に出るかは、確かめています', '戻せます。取り消す PR を出すと戻ります'],
    unknown: ['いつ本番に出るかは、まだ分かりません（PR の「Release Gate」のチェックが終わると分かります）', '戻せます。取り消す PR を出すと戻ります'],
    none: ['本番には出ない変更です', '戻せます。取り消す PR を出すと戻ります'],
    soon: ['すぐ、本番に出ます', '戻せます。取り消す PR をマージすると、すぐ戻ります'],
    after: ['授業の時間の外に、本番に出ます', '戻せます。取り消す PR を出すと、もう一度同じ時間を待って戻ります'],
};

/**
 * 「認める」の 3 つの文。何を出すか・押すと起きること・元に戻せるか。
 * @param {{pr:number, head:string, labels?:Array, files?:Array}} p labels は PR のラベル（まだ読んでいなければ undefined）、files は変えたファイル
 * @returns {Array<{k:string, v:string}>}
 */
function approveWords({ pr, head, labels, files }) {
    const { releaseCategoryNote } = require('./release-merge');
    const names = (files || []).map((f) => (typeof f === 'string' ? f : f && f.path)).filter(Boolean);
    const code = labels ? releaseCategoryNote(labels).code : 'reading';
    // 「いつでもよい」のうち、infra を含むものは、マージするとすぐ出る（ほかは本番に出ない）
    const when = { reading: 'reading', 'release-after-school': 'after', 'release-unknown': 'unknown' }[code] || (names.some((f) => f.startsWith('infra/')) ? 'soon' : 'none');
    const [out, back] = WHEN[when];
    return [
        { k: '出すもの', v: `PR #${pr}（確かめた版 ${shortVersion(head)}）` },
        { k: '押すと', v: when === 'after' || when === 'soon' ? `GitHub が開きます。Approve してマージすると、${out}` : `GitHub が開きます。そこで Approve してマージします。${out}` },
        { k: '元に戻せるか', v: back },
    ];
}

/**
 * 画面の「認める」の中身。理由と案は、いまの版のものだけを見せる。
 * @param {object[]} comments
 * @param {{round:number, pr:number, head:string}} m 全部 OK の結果の目印（版が変わって確かめ直したものは、新しいほう）
 * @returns {{round:number, pr:number, version:string, words:object[], asks:object[], dropped:boolean}} dropped は、前の版の案を消したか
 */
function approveOf(comments, { round, pr, head }) {
    const all = approveTalk(comments, round);
    const asks = all.filter((x) => sameVersion(x.head, head));
    return { round, pr, version: shortVersion(head), words: approveWords({ pr, head }), asks, dropped: !asks.length && all.length > 0 };
}

/**
 * いまの版への理由に、代わりの案が返っているか（#6101）。作業机・EPIC の流れ・表が「代わりの案が返りました」と出す材料。
 * {@link approveOf} の asks と同じく、同じ回・同じ版のものだけを数える。理由のコメントは見ない（板に届くのは更新の新しい 10 件だけなので、
 * 案より古い理由が先に外れる）。
 * @param {object[]} comments 会話の一部でよい
 * @param {{round:number, head:string}|null} merge 全部 OK の材料
 * @returns {{round:number, head:string, n:number}|null} いちばん新しい案
 */
function planBack(comments, merge) {
    if (!merge) return null;
    const found = (comments || []).map(parseOne).filter((x) => x && x.kind === 'plan' && x.round === merge.round && sameVersion(x.head, merge.head));
    return found.length ? { round: merge.round, head: shortVersion(merge.head), n: Math.max(...found.map((x) => x.n)) } : null;
}

/**
 * 画面から届いた理由を確かめる。
 * @param {object} body `{issue, round, notYet: {reason, version?}}`
 * @param {{small?:boolean}} [o] small は、小さな PR の画面から届いたもの（断りの文だけが違う）
 * @returns {{ok:true, issue:number, round:number, reason:string, version:(string|null)}|{ok:false, message:string}}
 */
function cleanAsk(body, { small = false } = {}) {
    const no = (message) => ({ ok: false, message });
    const { issue, round, notYet } = body || {};
    if (!Number.isInteger(issue) || issue <= 0 || !Number.isInteger(round) || round <= 0) return no('送る形が正しくないので、送りませんでした。');
    const reason = notYet && typeof notYet.reason === 'string' ? notYet.reason.trim() : '';
    if (!reason) return no(`理由を書いてください。${small ? SMALL_THEN : 'AI が、代わりの案を返します。'}`);
    if (reason.length > REASON_MAX) return no(`理由が長すぎて送れません（${REASON_MAX} 字まで。いま ${reason.length} 字）。`);
    return { ok: true, issue, round, reason, version: shortVersion(notYet.version) };
}

module.exports = { REASON_MAX, parseAskComment: parseOne, askComment, planComment, reopenComment, approveTalk, pendingAsk, isPlan, isReopen, approveWords, approveOf, planBack, cleanAsk };
