'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-summary.js — 設計に戻したあとの、頼みの進み方の純粋関数（#6276・EPIC #6098）。
 *
 * 合意の何が変わるか（`reply.changes`）が無いまま戻したら、答える worker にまとめを書いてもらう（D54）。待つ・めやす・もう一度頼むは talk.js のもの。
 * 戻したあとで届いた返事は、同じ所に付けるだけで、作業は動かさない（D94）。
 */
const T = require('./talk');

/** まとめがまだ無いか */
const needsSummary = (t) => t.way === 'design' && !t.picked && !T.ENDS.includes(t.state) && !(t.reply && t.reply.changes);

/** 付いていた答えを残して、まとめを頼む。前の回の返事は使わない */
function askSummary(t, { now, waiting, limits }) {
    const { paste: _paste, seenAt: _seen, ...rest } = t;
    const before = (t.reply && t.reply.text) || t.before;
    return { ...rest, ...T.pressed(t), ...(before ? { before } : {}), state: 'reading', picked: null, reply: null, readAt: null, error: null,
        try: t.try + 1, since: t.try + 1, askedAt: now, etaAt: now + T.etaMinutes(waiting, limits) * 60_000 };
}

/** 戻したとき。いま読んでいる返事があれば、それを先に待つ */
const startSummary = (t, c) => (needsSummary(t) && (t.state !== 'reading' || t.error) ? askSummary(t, c) : t);

/** 作っていた worker の返事が、戻したあとで届いた。答えとして残すだけにする */
const keepLate = (t, r) => ({ ...t, ...(r ? { ...T.pressed(t), before: r.text, seenAt: null } : {}), fix: { ...t.fix, state: 'waiting', to: null } });

/** まとめを書く worker の返事か。合意の何が変わるかが無いものは受けない */
const checkSummary = (r) => (!r.reply || r.reply.changes ? r : { errors: ['設計に戻すと決まっているので、kind は request・fits は false にし、changes を書く'], reply: null });

module.exports = { needsSummary, askSummary, startSummary, keepLate, checkSummary };
