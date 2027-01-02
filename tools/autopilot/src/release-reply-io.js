'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-reply-io.js — 返事の様子（release-reply.js の replyStatus）を、板の item に重ねる（#6079）。refreshBoard から呼ぶ。
 * コメントは、板を読む 1 回の問い合わせに入っている、更新の新しい 10 件だけを見る（GitHub の読み取りを増やさない）。
 */
const { replyStatus } = require('./release-reply');
const { staleMsOf } = require('./epic-turn-http');

/**
 * @param {object} x 板の item（releaseReply を足し、返事がそろうまで releaseMerge を外す）
 * @param {object[]|null} comments phases.js の normalizeBoardEnrichment の releaseComments
 * @param {object} cfg { now, settings }
 * @param {object} state releaseReplies（前に見た様子。ほかのコメントに押し出されて見えなくなったときに使う）
 * @param {object|null} kept GitHub を読めなかったときの、前の板の item。時計だけで番を変えない（D38）
 */
function attachReply(x, comments, cfg, state, kept) {
    if (!(state.releaseReplies instanceof Map)) state.releaseReplies = new Map();
    const seen = state.releaseReplies;
    // 板のコメントは、更新の新しい順に届く。同じ回に 2 つあれば、あとのものを使うように、古い順に直す
    const now = replyStatus([...(comments || [])].reverse());
    if (now !== undefined) seen.set(x.issue, now);
    const s = (seen.has(x.issue) ? seen.get(x.issue) : kept && kept.releaseReply) || null;
    const stale = kept ? Boolean(kept.releaseReply && kept.releaseReply.stale)
        : Boolean(s && s.left.length && s.at && cfg.now() - s.at >= staleMsOf(cfg));
    x.releaseReply = s && { round: s.round, left: s.left, fix: s.fix, stale };
    // 気づきに返事が無いあいだは、全部［よい］でも先へ進めない（D33）
    if (s && s.left.length) x.releaseMerge = null;
}

module.exports = { attachReply };
