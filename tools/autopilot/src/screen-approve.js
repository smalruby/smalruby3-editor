'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-approve.js — 小さな PR の「認める」と［まだ出さない］の判断の純粋関数（#6120・EPIC #6034 の C3）。
 *
 * 目印は EPIC の「認める」と同じもの（`autopilot-release-notyet`・`autopilot-release-plan`。release-approve.js）を、Issue でなく **PR の会話**に置く。
 * EPIC との違い: AI は理由を読んで PR を直せるので、返事は「書いたときの版」がいまの版なら見せる（直して版が進んでも、返事が消えない）。
 * I/O・時計を持ち込まない。I/O は screen-approve-io.js。
 */
const { approveWords, approveTalk, parseAskComment, isPlan } = require('./release-approve');
const { planReleaseMerge } = require('./release-merge');
const { shortVersion, sameVersion } = require('./release-version');
const { humanReviewsOf } = require('./release-check');

/** AI が自分で直し始めるもの（D41）。断る理由の code → 直し方 */
const FIX_OF = { conflict: 'conflict', 'ci-failed': 'ci' };
const WHAT = { conflict: 'PR が develop とコンフリクトしています', 'ci-failed': 'PR の CI が落ちています' };
const AFTER = { conflict: '解消して、CI が通ると', 'ci-failed': '直して CI が通ると' };
const COULD_NOT = { conflict: '解消できませんでした', 'ci-failed': '直せませんでした' };

/**
 * 押せない理由の文。EPIC 向けの言葉（topic・トラッカー）を使わず、AI が直しているかを添える。
 * @param {string} code release-merge.js の planReleaseMerge の code
 * @param {string} reason もとの文
 * @param {string|null} fix 直しの様子（'running'|'failed'|'approved'（Approve ずみなので始めない・C3）。まだ始めていなければ null）
 * @returns {string}
 */
function refuseText(code, reason, fix) {
    if (!FIX_OF[code]) return reason.replace(/topic → develop の PR/g, 'PR').replace(/topic/g, 'PR');
    if (fix === 'running') return `${WHAT[code]}。AI が${AFTER[code]}、押せるようになります`;
    if (fix === 'approved') return `${WHAT[code]}。Approve ずみなので、AI は自動では直しません（直すと Approve が外れます）。作業机の、この行の ⋯ から頼めます`;
    if (fix) return `${WHAT[code]}。AI が直そうとしましたが、${COULD_NOT[code]}。［まだ出さない］の理由に書くと、AI がもう一度直します`;
    return `${WHAT[code]}。直って CI が通ると、押せるようになります`;
}

/**
 * GitHub を開いてよいか。確かめることは EPIC と同じ（release-merge.js の planReleaseMerge）。
 * @param {{facts:object, pr:number, head:string, issue:number}} p facts は project.js の getEpicMergeFacts
 * @returns {{action:('open'|'refuse'), code?:string, reason:string, notes?:object[], head?:string}}
 */
function planScreenMerge({ facts, pr, head, issue }) {
    const plan = planReleaseMerge({ readiness: { ready: true, pr, head }, pr: facts, epic: issue });
    return plan.action === 'open' ? { ...plan, reason: `PR #${pr}（版 ${plan.head}）を確かめました。GitHub で Approve して develop へマージしてください。マージされると、#${issue} は終わります` } : plan;
}

/** 会話にある［まだ出さない］の、いちばん新しい回 */
function lastAskRound(comments) {
    return (comments || []).map(parseAskComment).reduce((a, x) => (x && x.kind === 'notyet' ? Math.max(a, x.round) : a), 0);
}

/**
 * AI がまだ返事をしていない［まだ出さない］の理由。そのあとで人間が画面に答え直したものは、そちらの答えが正なので除く。
 * @param {object[]} comments PR の会話
 * @param {number|null} [mergedAt] マージした時刻（ms）。返事がそれより後なら、直しは develop に入っていないので、まだ返事をしていないものとみなす
 *   （別の Issue で進めると返したものは除く）。release-reply の fix と同じ決まり（screen-check.js の wordsLeft）
 * @returns {{round:number, n:number, reason:string}|null}
 */
function openNotYet(comments, mergedAt = null) {
    const round = lastAskRound(comments);
    const last = round ? approveTalk(comments, round).pop() : null;
    const late = (x) => Boolean(mergedAt) && !x.plan.issues.length && !(Date.parse(((comments || []).filter((c) => isPlan(c, round, x.n)).pop() || {}).createdAt || '') <= mergedAt);
    if (!last || (last.plan && !late(last)) || humanReviewsOf(comments).some((x) => x.round >= round)) return null;
    return { round, n: last.n, reason: last.reason };
}

/**
 * 画面の「認める」の中身。release-approve.js の approveOf と同じ形。
 * 最後の理由にまだ返事が無ければ、版が変わっても残す（#6213）。消すと、書いたことも、返事がまだ無いことも読めなくなる。
 * @param {object[]} comments PR の会話
 * @param {{round:number, pr:number, head:string}} m head はいまの版
 * @returns {{round:number, pr:number, version:string, words:object[], asks:object[], dropped:boolean}} dropped は、前の版への返事を消したか
 */
function screenApproveOf(comments, { round, pr, head }) {
    const all = approveTalk(comments, round);
    const plans = (comments || []).map(parseAskComment).filter((x) => x && x.kind === 'plan' && x.round === round);
    const at = (x) => (plans.filter((p) => p.n === x.n).pop() || x).head;
    const now = all.filter((x) => sameVersion(at(x), head));
    const last = all[all.length - 1];
    const asks = last && !last.plan && !now.includes(last) ? [last] : now;
    return { round, pr, version: shortVersion(head), words: approveWords({ pr, head }), asks, dropped: !asks.length && all.length > 0 };
}

/**
 * 最後の［まだ出さない］の理由と、その返事（#6192）。直しが見る点に関わると「認める」から点の確認に戻り、答え直すと回が進んで
 * {@link screenApproveOf} には出なくなるので、もう一度見る画面と、次の回の「認める」に出す。済んだやりとりなので、版が進んでも消さず、返事を書いたときの版を添える。
 * @param {object[]} comments PR の会話
 * @param {number|null} [approveRound] 「認める」を出している回。その回の理由は「認める」に並ぶので、重ねない
 * @returns {{round:number, n:number, reason:string, plan:({text:string, issues:number[]}|null), version:(string|null), waits:boolean}|null}
 *   waits は、AI の返事を待っているか。返事が無いまま画面に答え直したものは、取り下げとみなすので待たない（{@link openNotYet}）
 */
function lastAskOf(comments, approveRound = null) {
    const round = lastAskRound(comments);
    if (!round || round === approveRound) return null;
    const { n, reason, plan } = approveTalk(comments, round).pop();
    const reply = (comments || []).filter((c) => isPlan(c, round, n)).map(parseAskComment).pop();
    return { round, n, reason, plan, version: reply ? reply.head : null, waits: Boolean(openNotYet(comments)) };
}

module.exports = { FIX_OF, refuseText, planScreenMerge, openNotYet, screenApproveOf, lastAskOf };
