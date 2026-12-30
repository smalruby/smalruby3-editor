// SPDX-License-Identifier: MIT
'use strict';
/**
 * 同じ EPIC の、もう topic に入った子の PR のレビューで見つかった Must を取り出す（純粋関数）。
 * 前の子で分かった重い問題が次の子に渡らず、同じ原因の Must をくり返したため（EPIC #5413 の振り返り）、実装とレビューの前に読む。
 */
const { isAutopilotMarkerComment, parseReviewFindingsRound, sanitizeForSurface } = require('./phases');

const MUST_LINE_RE = /^\s*[-*]\s+(.*\*\*\[M(\d+)\]\*\*.*)$/;

/**
 * @param {Array<{body?:string, user?:object}>} comments PR の会話コメント（REST の形）
 * @returns {string[]} Must の行。同じ番号は、いちばん新しい round の行だけ。autopilot の Bot のまとめコメントのほかは読まない
 */
function mustLines(comments) {
    const rounds = (comments || []).filter((c) => c && isAutopilotMarkerComment(c))
        .map((c) => ({ round: parseReviewFindingsRound(c.body), body: String(c.body || '') }))
        .filter((x) => x.round !== null).sort((a, b) => a.round - b.round);
    const byId = new Map();
    for (const { body } of rounds) {
        for (const line of body.split('\n')) {
            const m = line.match(MUST_LINE_RE);
            if (m) byId.set(Number(m[2]), sanitizeForSurface(m[1].trim(), 600));
        }
    }
    return [...byId.entries()].sort((a, b) => a[0] - b[0]).map(([, text]) => text);
}

/**
 * @param {Array<{number:number, title:string, musts:string[]}>} prs
 * @returns {string}
 */
function renderSiblingMusts(prs) {
    const hit = (prs || []).filter((p) => p.musts.length);
    if (!hit.length) return '前の子のレビューに Must はありません';
    return hit.map((p) => [`PR #${p.number} ${p.title}`, ...p.musts.map((m) => `- ${m}`)].join('\n')).join('\n\n');
}

module.exports = { mustLines, renderSiblingMusts };
