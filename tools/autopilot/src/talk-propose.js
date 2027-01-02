'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-propose.js — 作る前に AI の案を見せる所の判断の純粋関数（#6140・EPIC #6013 の H18）。
 *
 * 小さなタスクと定期タスクだけ。頼んだ案は話の `proposal` に置き、めやす・過ぎたとき・「もう一度頼む」・返事が 2 つ来たときは、
 * 話を読むとき（talk.js）と同じ決まりで動く。`since` は、いまの頼みの初めの回。取り消したあとに、前の頼みの案が来ても使わない。
 * 「案を見せるか・作ってよいか・欄を直したか」は、画面と共通の monitor-talk.js の `talkFirst` が決める。
 * 何を組み合わせるとどうなるかの表は `docs/autopilot/talk.md` の「案を先に見る」。I/O・時計を持ち込まない。
 */
const T = require('./talk');
const { talkFirst, talkAskWhy } = require('./monitor-talk');

const PROPOSAL_MAX = 4000;
const live = (t) => !T.ENDS.includes(t.state);
const eta = (now, waiting, limits) => ({ askedAt: now, etaAt: now + T.etaMinutes(waiting, limits) * 60_000, error: null });

/** 「作る前に、案を見せてもらう」を入れる・外す。待っているあいだに外すと、頼みを取り消す。読めた案は残す */
function setFirst(t, on) {
    const f = talkFirst(t);
    if (!f.can || typeof on !== 'boolean' || f.on === on) return null;
    return { ...t, ...T.pressed(t), first: on, proposal: t.proposal && t.proposal.state === 'read' ? t.proposal : null };
}

/** 案を頼む。先に聞いたことがあれば、答えてから。読めた案があれば、いまの欄で頼み直す。待っているあいだは受けない */
function askProposal(t, { now, waiting, limits }) {
    const f = talkFirst(t);
    if (!f.on || talkAskWhy(t) || t.state !== 'read' || (t.proposal && t.proposal.state === 'reading')) return null;
    const no = (t.proposed || 0) + 1;
    return { ...t, ...T.pressed(t), proposed: no, proposal: { state: 'reading', try: no, since: no, ...eta(now, waiting, limits), text: null, basis: null, readAt: null } };
}

/** めやすを過ぎたか読めなかった案を、もう一度頼む */
function againProposal(t, { now, waiting, limits }) {
    if (!live(t) || !t.proposal || T.talkPhase(t.proposal, now) !== 'late') return null;
    const no = t.proposed + 1;
    return { ...t, ...T.pressed(t), proposed: no, proposal: { ...t.proposal, try: no, ...eta(now, waiting, limits) } };
}

/**
 * 案を受け取る。先に来たほうを使う。使わないときは、同じものをそのまま返す。
 * @param {object} t
 * @param {{no:number, text:string, basis:string, now:number, outside?:number[]}} r basis は、AI が読んだときの欄（monitor-talk.js の talkBasis）
 */
function takeProposal(t, { no, text, basis, now, outside = [] }) {
    const p = t.proposal;
    if (!live(t) || !p || p.state !== 'reading' || no < p.since) return t;
    return { ...t, ...T.pressed(t), proposal: { ...p, state: 'read', error: null, text, basis, outside, readAt: now } };
}

/** 案を書けなかった。前の回の失敗は関係が無い */
function failProposal(t, { no, error }) {
    const p = t.proposal;
    return p && p.state === 'reading' && p.try === no ? { ...t, proposal: { ...p, error: error || '案を書けませんでした' } } : t;
}

/**
 * AI の案の形を確かめる。
 * @param {object} raw
 * @returns {{errors:string[], reply:({text:string, outside:number[]}|null)}}
 */
function checkProposal(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['reply must be an object'], reply: null };
    const errors = Object.keys(raw).filter((k) => !['text', 'outside'].includes(k)).map((k) => `${k} は知らない欄`);
    if (typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > PROPOSAL_MAX) errors.push(`text は ${PROPOSAL_MAX} 字までの文`);
    const outside = raw.outside === undefined || raw.outside === null ? [] : raw.outside;
    if (!Array.isArray(outside) || !outside.every((n) => Number.isInteger(n) && n > 0)) errors.push('outside は Issue か PR の番号（数）の配列');
    return { errors, reply: errors.length ? null : { text: raw.text.trim(), outside: [...new Set(outside)] } };
}

module.exports = { setFirst, askProposal, againProposal, takeProposal, failProposal, checkProposal };
