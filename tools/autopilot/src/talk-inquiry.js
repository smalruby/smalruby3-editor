'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-inquiry.js — 「新しいアイデアを話す」で聞かれたことに、その場で答える所の判断の純粋関数（#6275・EPIC #6098 の H15）。
 *
 * 頼んだ答えは話の `inquiry` に置く。めやす・過ぎたとき・「もう一度頼む」・返事が 2 つ来たときは、話を読むとき（talk.js）と同じ決まりで動く。
 * 調べ始めるのは、行き先が「答える」になったときだけ（{@link startInquiry}）: AI がそう見分けたか、人間が替えたとき（D49）。
 * 答えは公開しない。GitHub に出る文・案の材料は話の言葉と欄からだけ作り、ここの中身を使わない（D33）。
 * talk.js から使うので、talk.js を require しない（循環する）。I/O・時計を持ち込まない。
 */
const { withPaste } = require('./talk-host');

const live = (t) => !['done', 'stopped', 'closed'].includes(t.state);
/** 行き先が「答える」か。ホストに渡すと分かったあと（talkPlace は `host`）も、もとの行き先で見る */
const wantsAnswer = (t) => live(t) && ((t.picked || t.reply || {}).kind === 'answer');
const rev = (t) => ({ rev: (t.rev || 0) + 1 });

/**
 * 行き先が決まったあとに、調べ始めるか、やめるかを合わせる。「答える」でなければ、調べている途中のものだけを止める（出た答えは残し、戻すとまた見える）。
 * @param {object} t
 * @param {{now:number, etaAt:number}} c etaAt は、いまから頼むときのめやす
 */
function startInquiry(t, { now, etaAt }) {
    const q = t.inquiry;
    if (!wantsAnswer(t)) return q && q.state === 'reading' ? { ...t, inquiry: { ...q, state: 'stopped', error: null } } : t;
    if (q && (q.state === 'reading' || (q.state === 'read' && q.reply.kind === 'answer'))) return t;
    const no = q ? q.try + 1 : 1;
    const { seenAt: _, ...rest } = t;
    // AI が見分けたときは、渡したときに伝えた時刻までに答える（D47）。過ぎていれば、いまから数え直す
    return { ...rest, inquiry: { state: 'reading', try: no, since: no, askedAt: now, etaAt: !t.picked && t.etaAt > now ? t.etaAt : etaAt, error: null, reply: null, readAt: null } };
}

/** めやすを過ぎたか読めなかった答えを、もう一度頼む */
function againInquiry(t, { now, etaAt }) {
    const q = t.inquiry;
    if (!q || !wantsAnswer(t) || q.state !== 'reading' || !(q.error || now > q.etaAt)) return null;
    return { ...t, ...rev(t), inquiry: { ...q, try: q.try + 1, askedAt: now, etaAt, error: null } };
}

/** 答えを受け取る。先に来たほうを使う。使わないときは、同じものをそのまま返す */
function takeInquiry(t, { no, reply, now }) {
    const q = t.inquiry;
    if (!live(t) || !q || q.state !== 'reading' || no < q.since) return t;
    return withPaste({ ...t, ...rev(t), inquiry: { ...q, state: 'read', error: null, reply, readAt: now } });
}

/** 調べられなかった。前の回の失敗は関係が無い */
function failInquiry(t, { no, error }) {
    const q = t.inquiry;
    return q && q.state === 'reading' && q.try === no ? { ...t, inquiry: { ...q, error: error || '調べられませんでした' } } : t;
}

/** 聞いたことに答えて、AI が読み直すとき。答える前に頼んだ回の答えは使わない */
const dropInquiry = (t) => (t.inquiry ? { inquiry: { ...t.inquiry, state: 'stopped', error: null, reply: null, readAt: null } } : {});

/** 「分かった」を押せるか（答えが出て、行き先がそのまま） */
const canGot = (t) => wantsAnswer(t) && Boolean(t.inquiry) && t.inquiry.state === 'read' && t.inquiry.reply.kind === 'answer';

module.exports = { startInquiry, againInquiry, takeInquiry, failInquiry, dropInquiry, canGot };
