'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-reply.js — 確認の画面で人間が書いた［気になる］と気づきへの、AI の返事の純粋関数（#6079・EPIC #6006 の B8・B9）。
 *
 * 返事は、回ごとに 1 つの Bot のコメントに書き足す（`bin/release-reply`）。目印の次の行に JSON を持ち、画面のやりとりと、
 * 「全部に返事が付いたか」の両方がそれを読む。そろったかの判断は {@link replyStatus} の 1 つだけで、番（release-turn.js）・
 * 先へ進んでよいか（worker の道具）・画面の「まだ返事がありません」が同じものを使う。
 * I/O・時計を持ち込まない（書いた時刻は引数で受ける）。
 */
const { isAutopilotMarkerComment, sanitizeForSurface } = require('./phases');
const {
    parseReleaseCheckPoints, previousHumanAnswers, parseCarryOver, encodeData, humanReviewsOf, checksOf, releaseCheckRounds,
} = require('./release-check');
const { cleanMarks } = require('./release-marks');
const { lastReply } = require('./release-view');

/** 返事の種類。left は「直したが、まだ直っていない所」（直すの返事に足す）、answer は気づきへの返事だけ */
const REPLY_KINDS = ['fix', 'keep', 'later', 'answer', 'left'];
const KIND_LABELS = { fix: '直す', keep: '直さない', later: 'ここでは直さない', answer: '返事', left: 'まだ直っていない所' };
const TEXT_MAX = 2000;
const HEAD = '<!-- autopilot-release-reply round=';
const DATA_HEAD = '<!-- autopilot-release-reply-data ';
const TAIL = ' -->';
const TARGET_RE = /^(?:R\d{1,3}|C)$/;

const titleKey = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const positive = (v) => (/^[1-9]\d{0,8}$/.test(String(v == null ? '' : v)) ? Number(v) : null);
const byTarget = (a, b) => (a === 'C') - (b === 'C') || Number(a.slice(1)) - Number(b.slice(1));
const replyMarker = (round) => `${HEAD}${round}${TAIL}`;

/** 返事の要るもの。［気になる］の観点と、観点に無い気づき（C）。AI の回の結果には要らない */
function replyTargets(review) {
    if (!review || review.source === 'ai') return [];
    const ids = (review.results || []).filter((r) => r && r.verdict === 'ng' && TARGET_RE.test(r.id)).map((r) => r.id);
    return [...new Set(ids), ...(String(review.comment || '').trim() ? ['C'] : [])];
}

/** 返事のコメントを読む。autopilot の Bot が書いたものだけ。形の違うものは捨てる */
function parseReply(c) {
    if (!isAutopilotMarkerComment(c)) return null;
    const [first, second = ''] = String(c.body || '').split('\n');
    if (!first.startsWith(HEAD) || !first.endsWith(TAIL) || !second.startsWith(DATA_HEAD) || !second.endsWith(TAIL)) return null;
    const round = positive(first.slice(HEAD.length, -TAIL.length));
    try {
        const d = JSON.parse(second.slice(DATA_HEAD.length, -TAIL.length));
        if (!round || !Array.isArray(d.want) || !Array.isArray(d.replies)) return null;
        const replies = d.replies.filter((r) => r && TARGET_RE.test(r.id) && REPLY_KINDS.includes(r.kind) && typeof r.text === 'string')
            .map((r) => ({ id: r.id, kind: r.kind, text: r.text, issue: positive(r.issue), pr: positive(r.pr), at: Number(r.at) || 0 }));
        return { round, want: d.want.filter((x) => TARGET_RE.test(x)), replies };
    } catch (e) { return null; }
}
const isReplyComment = (c, round) => (parseReply(c) || {}).round === round;
const replyOf = (comments, round) => (comments || []).map(parseReply).filter((r) => r && r.round === round).pop() || null;
const repliesOf = (comments, round) => (replyOf(comments, round) || { replies: [] }).replies;
/** 直っていない所は、直すの返事に足すものなので、返事に数えない */
const leftOf = (want, replies) => want.filter((id) => !replies.some((r) => r.id === id && r.kind !== 'left')).sort(byTarget);

/** 返事のコメントの本文。文の中の目印は、ほかの目印として読まれないように崩す */
function renderReply({ round, want, replies }) {
    const plain = (s) => s.split('<!--').join('&lt;!--');
    const ref = (r) => [r.issue ? `#${r.issue}` : '', r.pr ? `PR #${r.pr}` : ''].filter(Boolean).join('・');
    const lines = [replyMarker(round), `${DATA_HEAD}${encodeData({ want, replies })}${TAIL}`, `### 💬 気になる所への AI の返事（round ${round}）`, ''];
    for (const r of replies) {
        lines.push(`- **${r.id === 'C' ? 'ほかに気づいたこと' : r.id}**: ${KIND_LABELS[r.kind]}${ref(r) ? `（${ref(r)}）` : ''}`);
        for (const l of plain(r.text).split('\n')) lines.push(`  > ${l}`);
    }
    const left = leftOf(want, replies);
    if (left.length) lines.push('', `まだ返事がありません: ${left.map((x) => (x === 'C' ? '気づき' : x)).join('・')}`);
    return lines.join('\n');
}

/**
 * 返事を 1 つ書き足す。同じ観点の返事は置きかえる（直っていない所だけは、直すの返事に足す）。
 * @param {object[]} comments トラッカーの会話
 * @param {number} round 人間の答えの回
 * @param {{id:string, kind:string, text:string, issue?:(number|string|null), pr?:(number|string|null)}} input
 * @param {number} now ms
 * @returns {{ok:true, body:string, left:string[]}|{ok:false, error:string}}
 */
function addReply(comments, round, input, now) {
    const bad = (error) => ({ ok: false, error });
    const hit = humanReviewsOf(comments).filter((x) => x.round === round).pop();
    if (!hit) return bad(`round ${round} の人間の答えがありません`);
    const want = replyTargets(hit.review);
    const r = { id: String(input.id || ''), kind: input.kind, text: sanitizeForSurface(String(input.text || '').trim(), TEXT_MAX), issue: positive(input.issue), pr: positive(input.pr), at: now };
    if (!want.includes(r.id)) return bad(`${r.id || '観点'} には、返事の要る言葉がありません（要るもの: ${want.join('・') || '無し'}）`);
    if (!REPLY_KINDS.includes(r.kind)) return bad(`kind は ${REPLY_KINDS.join(' / ')} のどれかです`);
    if (!r.text) return bad('返事の文が要ります');
    if (r.kind === 'answer' && r.id !== 'C') return bad('answer は、気づき（C）への返事だけに使えます');
    if (r.kind === 'fix' && !r.issue && !r.pr) return bad('直す（fix）には、直す Issue か PR の番号が要ります');
    if (r.kind === 'later' && !r.issue) return bad('ここでは直さない（later）には、あとで直す Issue の番号が要ります');
    const old = repliesOf(comments, round);
    if (r.kind === 'left' && !old.some((x) => x.id === r.id && x.kind === 'fix')) return bad('直っていない所（left）は、先に直す（fix）の返事を書いてから足します');
    const same = (x) => x.id === r.id && (x.kind === 'left') === (r.kind === 'left');
    const replies = (old.some(same) ? old.map((x) => (same(x) ? r : x)) : [...old, r])
        .filter((x) => x.kind !== 'left' || x.id !== r.id || r.kind === 'left' || r.kind === 'fix');
    return { ok: true, body: renderReply({ round, want, replies }), left: leftOf(want, replies) };
}

/**
 * いちばん新しい人間の答えに、返事がそろっているか。板は新しいコメントだけを読むので、答えか返事のどちらか片方でも分かるようにする。
 * @param {object[]} comments 会話の全部か、新しい何件か
 * @returns {{round:number, left:string[], fix:Array<{id:string, issue:(number|null), pr:(number|null)}>, at:number}|null|undefined}
 *   null は、待っている返事が無い（次の回に進んだ・AI の回）。undefined は、渡されたコメントからは分からない
 */
function replyStatus(comments) {
    const reviews = humanReviewsOf(comments);
    const answered = reviews.reduce((a, x) => (!a || x.round >= a.round ? x : a), null);
    const reply = (comments || []).map(parseReply).filter(Boolean).reduce((a, x) => (!a || x.round >= a.round ? x : a), null);
    const check = Math.max(0, ...checksOf(comments).map((x) => x.round));
    const round = Math.max(answered ? answered.round : 0, reply ? reply.round : 0);
    if (!round) return check || releaseCheckRounds(comments).review ? null : undefined;
    if (check > round) return null;
    const mine = reply && reply.round === round ? reply : { want: [], replies: [] };
    const want = answered && answered.round === round ? replyTargets(answered.review) : mine.want;
    return {
        // 返事のしくみより前に送った答え（印が無い）には、返事を待たない
        round, left: answered && answered.round === round && !answered.review.reply && !mine.replies.length ? [] : leftOf(want, mine.replies),
        fix: mine.replies.filter((r) => r.kind === 'fix').map((r) => ({ id: r.id, issue: r.issue, pr: r.pr })).sort((a, b) => byTarget(a.id, b.id)),
        at: Math.max((answered && answered.round === round && answered.at) || 0, ...mine.replies.map((r) => r.at)),
    };
}

/**
 * やりとり。人間の［気になる］の言葉と印、AI の返事を、観点ごとに古い順に並べる。観点の番号は回で変わるので、題で続ける。
 * あとの回で［よい］にした観点の、返事の無い言葉は、取り下げたとみなす（D43）。
 * @param {object[]} comments
 * @param {number} round いまの回（この回に送った答えも入れる）
 * @returns {{points:Object<string, object[]>, more:object[], gone:Array<{title:string, talk:object[]}>}}
 *   1 件は `{who:'human'|'ai'|'none', round, text, …}`。none は「まだ返事がありません」。more は気づき、gone はいまは無い観点のもの
 */
function talkOf(comments, round) {
    const checks = new Map();
    for (const x of checksOf(comments)) checks.set(x.round, new Map(parseReleaseCheckPoints(x.comment.body).map((p) => [p.id, p.title])));
    const talks = new Map();
    const more = [];
    const reply = (list, r, id, waits) => {
        const mine = repliesOf(comments, r).filter((x) => x.id === id).sort((a, b) => (a.kind === 'left') - (b.kind === 'left'));
        if (waits && !mine.some((x) => x.kind !== 'left')) list.push({ who: 'none', round: r, text: '' });
        for (const x of mine) list.push({ who: 'ai', round: r, text: x.text, kind: x.kind, issue: x.issue, pr: x.pr });
    };
    for (const { round: r, review } of humanReviewsOf(comments).filter((x) => x.round <= round).sort((a, b) => a.round - b.round)) {
        for (const x of review.results) {
            if (!x || typeof x.id !== 'string') continue;
            const title = titleKey((checks.get(r) || new Map()).get(x.id)) || `${x.id}（round ${r}）`;
            const list = talks.get(title) || [];
            if (x.verdict === 'ng') {
                list.push({ who: 'human', round: r, text: String(x.note || ''), version: review.version || null, wordsFrom: x.wordsFrom || null, marks: cleanMarks(x.marks) || [] });
                reply(list, r, x.id, review.reply);
                talks.set(title, list);
            } else if (list.length) talks.set(title, list.filter((e) => e.who !== 'none'));
        }
        if (String(review.comment || '').trim()) {
            more.push({ who: 'human', round: r, text: review.comment, version: review.version || null, wordsFrom: null, marks: [] });
            reply(more, r, 'C', review.reply);
        }
    }
    const points = {};
    for (const [id, title] of checks.get(round) || []) {
        const key = titleKey(title);
        if (talks.has(key)) { points[id] = talks.get(key); talks.delete(key); }
    }
    return { points, more, gone: [...talks].map(([title, talk]) => ({ title, talk })) };
}

/**
 * ［気になる］だったのに、次の回でもう一度見てもらう形になっていない観点（D1・D2）。「直さない」と返したものも、いつももう一度出す。
 * 返事のしくみより前の回のものは、いちばん新しい人間の回のときだけ見る（そのころは題を変えて出し直していたので、もう済んだ観点を持ち出す）。
 * @param {object[]} comments
 * @param {number} round これから書く回
 * @param {Array<{id:string, title:string, body:string}>} points これから書く観点
 * @returns {Array<{round:number, id:string, title:string, why:string}>} 空なら書いてよい
 */
function missingAgain(comments, round, points) {
    const last = new Map();
    const prev = previousHumanAnswers(comments, round);
    const waits = new Set(humanReviewsOf(comments).filter((x) => x.review.reply).map((x) => x.round).concat(prev.lastRound));
    for (const p of prev.points) last.set(titleKey(p.title), p);
    const out = [];
    for (const [title, p] of last) {
        if (p.verdict !== 'ng' || !waits.has(p.round)) continue;
        const now = (points || []).find((x) => titleKey(x.title) === title);
        if (!now) out.push({ round: p.round, id: p.id, title: p.title, why: '観点に無い' });
        else if (parseCarryOver(now.body) != null) out.push({ round: p.round, id: p.id, title: p.title, why: '引き継ぎにしている' });
    }
    return out;
}

module.exports = { REPLY_KINDS, replyMarker, replyTargets, isReplyComment, repliesOf, addReply, replyStatus, talkOf, lastReply, missingAgain };
