'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-check.js — 小さな PR の画面の確認の、回・引き継ぎ・番の判断の純粋関数（#6119・EPIC #6034 の C4）。
 *
 * EPIC のリリース確認と同じ目印（答え `autopilot-release-review`・返事 `autopilot-release-reply`）を、Issue でなく **PR の会話**に置く。
 * 観点のコメントは別に書かず、答えのコメントの後ろに「見た点」として同じ目印（`autopilot-release-check`）で付ける（{@link checkSection}）。
 * 答える前の回は、会話と PR の分けから毎回組み立てる（{@link planRound}）ので、daemon が回を覚えておく必要が無い。
 * I/O・時計を持ち込まない。I/O は screen-check-io.js。
 */
const { escapeMarkers, getAutopilotBot, sanitizeForSurface, AUTOPILOT_LABEL } = require('./phases');
const { carryOverLine, previousHumanAnswers, humanReviewsOf } = require('./release-check');
const { priorAnswers, versionsOf, carryPlan } = require('./release-version');
const { replyTargets, repliesOf } = require('./release-reply');
const { leftConcerns } = require('./release-left');
const { marksLines } = require('./release-marks');
const { openNotYet } = require('./screen-approve');

const MAX_POINTS = 3;
const key = (t) => String(t || '').replace(/\s+/g, ' ').trim();
/** 「関わるファイル」の行。バッククォートで囲む（release-version.js の filePatterns が読む形） */
const filesLine = (files) => (files || []).map((f) => `\`${f.replace(/`/g, '')}\``).join('・');
const unquote = (s) => [...String(s || '').matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/**
 * 直しのあとで分け直した見る点を、前に答えた点に合わせる（D36・D37）。撮る前に決め、PR の分けに残す。
 * - ［気になる］だった点は、分け直しに無くても残す（必ずもう一度見てもらう）
 * - 増えた点は足す。3 個を超えたら 3 つめにまとめ直し、もとの題を `parts` に残す（前の言葉と画面をつなぐため）
 * @param {Array<{title:string, verdict:string, files?:string}>} prior release-version.js の priorAnswers
 * @param {Array<{title:string, files:string[], parts?:string[]}>} points 分け直した見る点
 * @param {Array<{title:string, parts?:string[]}>} [old] 前の分けの見る点。まとめた点を、分け直しがもとの題で書いてきても、別の点にしない
 * @returns {Array<{title:string, files:string[], parts?:string[]}>}
 */
function settlePoints(prior, points, old = []) {
    const has = (list, t) => list.find((p) => key(p.title) === key(t));
    const partsOf = (t) => ((has(points, t) || {}).parts || (has(old, t) || {}).parts || []);
    const split = (p) => points.filter((x) => partsOf(p.title).some((t) => key(t) === key(x.title)));
    // もうまとめた点の中に入っている、前の点（まとめる前の題で答えたもの）は、別に残さない
    const inParts = (t) => [...points, ...old].some((p) => key(p.title) !== key(t) && (p.parts || []).some((x) => key(x) === key(t)));
    const kept = prior.filter((p) => !inParts(p.title) && (has(points, p.title) || split(p).length || p.verdict === 'ng'));
    const list = [
        ...kept.map((p) => {
            const now = [has(points, p.title), ...split(p)].filter(Boolean);
            const parts = partsOf(p.title);
            return { title: p.title, files: [...new Set([...unquote(p.files), ...now.flatMap((x) => x.files)])], ...(parts.length ? { parts } : {}) };
        }),
        ...points.filter((p) => !has(kept, p.title) && !kept.some((k) => partsOf(k.title).some((t) => key(t) === key(p.title)))),
    ];
    if (list.length <= MAX_POINTS) return list;
    const rest = list.slice(MAX_POINTS - 1);
    return [...list.slice(0, MAX_POINTS - 1), {
        title: rest.map((p) => p.title).join('・'), files: [...new Set(rest.flatMap((p) => p.files))], parts: [...new Set(rest.flatMap((p) => p.parts || [p.title]))],
    }];
}

/** 次の回を決めるのに、どの版からの変更が要るか */
const versionsNeeded = (comments) => versionsOf(priorAnswers(comments, Infinity));

/**
 * いまの回。
 * - open: 答える点がある
 * - sent: 答えは PR に届いているが、AI の返事が 1 つも無く、版も同じ（🙋 を外す途中で止まった）。続きを送れる。
 *   気づきに返事が無いのに、開く点が 1 つも無いときも同じ（「全部よい」に見えて、気づきが埋もれるのを防ぐ）
 * - ok: 全部［よい］が届いていて、そのあと関わる所が変わっていない（D13・D31）
 * @param {{comments:object[], points:object[], changes:Object<string, object|null>}} p points は PR の分けの見る点、
 *   changes は答えた版 → いまの版の変更（release-version-io.js の changeBetween。null は分からない）
 * @returns {{round:number, state:('open'|'sent'|'ok'), points:object[], at:number}} points の carriedFrom は［よい］を引き継ぐ回。at は最後の答えの時刻
 */
function planRound({ comments, points, changes }) {
    const prior = priorAnswers(comments, Infinity);
    const last = humanReviewsOf(comments).reduce((a, x) => (!a || x.round >= a.round ? x : a), null);
    const plan = new Map(carryPlan(prior, changes).map((p) => [key(p.title), p]));
    const list = points.map((p, i) => {
        const was = plan.get(key(p.title));
        return { ...p, id: `R${i + 1}`, carriedFrom: was && was.carry ? was.round : null };
    });
    if (!last) return { round: 1, state: 'open', points: list, at: 0 };
    const want = replyTargets(last.review);
    const change = last.review.version ? changes[last.review.version] : null;
    const still = Boolean(change) && !change.own.length && !change.develop.length;
    const replies = repliesOf(comments, last.round).filter((r) => r.kind !== 'left');
    const waits = want.some((id) => !replies.some((r) => r.id === id));
    const all = list.every((p) => p.carriedFrom);
    if (want.length && ((still && !replies.length) || (all && waits))) return { round: last.round, state: 'sent', points: list, at: last.at };
    return { round: last.round + 1, state: all ? 'ok' : 'open', points: list, at: last.at };
}

/** 答えのコメントの後ろに付ける「見た点」。release-check.js の観点のコメントと同じ形 */
function checkSection({ round, points }) {
    return [`<!-- autopilot-release-check round=${round} -->`, '### 見た点', '', ...points.flatMap((p) => [
        `### ${p.id}. ${escapeMarkers(key(p.title))}`, ...(p.files.length ? [`- 関わるファイル: ${escapeMarkers(filesLine(p.files))}`] : []),
        ...(p.carriedFrom ? [carryOverLine(p.carriedFrom)] : []), ''])].join('\n').trim();
}

/** 会話に、まだ書いていないいまの回の観点を重ねる（画面のデータを、EPIC と同じ関数で作るため） */
function withCheck(comments, plan) {
    if (plan.state === 'sent') return comments;
    const bot = getAutopilotBot();
    return [...comments, { id: null, body: checkSection(plan), user: { login: bot.login, type: 'Bot', ...(bot.id != null ? { id: bot.id } : {}) } }];
}

/** まとめ直した点の、前の答え。まとめた点のどれかに付けた答えのうち、いちばん新しいもの（［気になる］が先） */
function beforeOfParts(comments, point) {
    const all = previousHumanAnswers(comments, Infinity).points.filter((x) => (point.parts || []).some((t) => key(t) === key(x.title)));
    const last = all.filter((x) => x.verdict === 'ng').pop() || all.pop();
    return last ? { round: last.round, id: last.id, verdict: last.verdict, version: last.version || null, at: last.at || null, trail: [] } : null;
}

/** やりとりのうち、まとめ直して題が変わったものを、その点に付け直す */
function joinTalk(talk, points) {
    const out = { ...talk, points: { ...talk.points }, gone: [] };
    for (const g of talk.gone) {
        const to = points.find((p) => (p.parts || []).some((t) => key(t) === key(g.title)));
        if (to) out.points[to.id] = [...g.talk, ...(out.points[to.id] || [])].sort((a, b) => a.round - b.round);
        else out.gone.push(g);
    }
    return out;
}

/** 板に載せる様子。モニターは、これだけを見て行と番を決める */
function checkView(plan, sort) {
    const again = plan.round > 1 && plan.state === 'open' ? plan.points.filter((p) => !p.carriedFrom).map((p) => p.id) : [];
    return { state: plan.state, round: plan.round, again, reply: plan.state === 'ok' && sort.reply && sort.replyAt > plan.at ? sort.reply : '' };
}

/**
 * 直している途中にマージされたとき、AI に届いたまま直っていない言葉（D19）。直さない・あとで直すと返したものと、マージの前に直したものは除く。
 * @param {object[]} comments PR の会話
 * @param {number|null} mergedAt ms。分からなければ、直したと返したものは入ったとみなす
 * @returns {Array<{id:string, round:number, title:string, text:string}>}
 */
function wordsLeft(comments, mergedAt) {
    const ask = openNotYet(comments, mergedAt);
    return [...leftConcerns(comments).filter((x) => {
        const fix = repliesOf(comments, x.round).find((r) => r.id === x.id && r.kind === 'fix');
        return !fix || (fix.pr && mergedAt && fix.at > mergedAt);
    }), ...(ask ? [{ id: 'N', round: ask.round, title: 'まだ出さない理由', text: ask.reason }] : [])];
}

/**
 * いちばん新しい人間の答えのうち、AI がまだ返事をしていない［気になる］と気づき・［まだ出さない］の理由（#6120）。address-review の手順書（parts/small-pr-answers.md）が読む
 * @param {object[]} comments PR の会話
 * @returns {{round:number, version:(string|null), items:Array<{id:string, title:string, text:string}>, notYet?:{round:number, n:number, reason:string}}|null}
 */
function screenTasks(comments) {
    const last = humanReviewsOf(comments).reduce((a, x) => (!a || x.round >= a.round ? x : a), null);
    if (!last) return null;
    const done = new Set(repliesOf(comments, last.round).map((r) => r.id));
    const titles = new Map(previousHumanAnswers(comments, Infinity).points.filter((p) => p.round === last.round).map((p) => [p.id, p.title]));
    const results = last.review.results || [];
    const textOf = (id) => {
        if (id === 'C') return last.review.comment || '';
        const r = results.find((x) => x.id === id) || {};
        return [r.note, ...marksLines(r.marks || [])].filter(Boolean).join('\n');
    };
    const items = replyTargets(last.review).filter((id) => !done.has(id)).map((id) => ({ id, title: id === 'C' ? 'ほかに気づいたこと' : titles.get(id) || '', text: textOf(id) }));
    const notYet = openNotYet(comments);
    return { round: last.round, version: last.review.version || null, items, ...(notYet ? { notYet } : {}) };
}

/** Issue の本文の上限（GitHub は 65536 字）。書きかけは Issue にしたあと消すので、言葉を途中で切らない */
const ISSUE_BODY_MAX = 65000;
/** 残った言葉の Issue */
function wordsIssue({ issue, pr, title, text, why }) {
    const scope = (String(title || '').match(/^[a-z]+\(([^)]*)\)/i) || [])[1];
    const what = String(title || '').replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, '').slice(0, 80);
    return {
        title: sanitizeForSurface(`fix${scope ? `(${scope})` : ''}: 画面の確認で残った気になる所 — ${what || `#${issue}`}`, 140),
        body: sanitizeForSurface([`#${issue}（PR #${pr}）の画面の確認で、人間が書いた言葉です。${why}`, '', '## 人間の言葉', '',
            ...escapeMarkers(text).split('\n').map((l) => `> ${l}`), '', '## すること', '', 'いまの develop で起きるかを確かめて、直す。もう起きなければ、そう書いて閉じる。'].join('\n'), ISSUE_BODY_MAX),
        labels: [AUTOPILOT_LABEL],
    };
}

module.exports = { filesLine, settlePoints, versionsNeeded, planRound, checkSection, withCheck, beforeOfParts, joinTalk, checkView, screenTasks, wordsLeft, wordsIssue };
