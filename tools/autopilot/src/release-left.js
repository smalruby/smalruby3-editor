'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-left.js — 確認が済む前にマージされたとき、残った気になる所をフォローアップへ移す（#6080・EPIC #6006 の D25）。
 *
 * 判断は {@link leftConcerns}（純粋関数）、I/O は {@link keepLeft}（deps で差し替える）。EPIC を閉じる前に呼ぶ。
 * 済んだことは Issue のコメントの目印に残すので、途中で失敗しても、同じものを 2 つ作らない。
 */
const { isAutopilotMarkerComment, sanitizeForSurface, AUTOPILOT_LABEL } = require('./phases');
const { humanReviewsOf, checksOf, releaseCheckRounds, parseReleaseCheckPoints } = require('./release-check');
const { repliesOf } = require('./release-reply');
const { marksLines } = require('./release-marks');
const { approveTalk, pendingAsk } = require('./release-approve');

/** 失敗したときに、閉じるのを待ってやり直す回数。いつまでも閉じないと、マージ済みの EPIC が残る */
const MAX_TRIES = 3;
const LEFT_RE = /^<!-- autopilot-release-left items=([A-Za-z0-9:,]*) -->/;

/**
 * 残った気になる所。人間がいちばん最近に送った答えの［気になる］と気づきのうち、直さない・あとで直すと返していないものと、
 * まだ案を返していない［まだ出さない］の理由。
 * @param {object[]} comments Issue の会話（古い順）
 * @returns {Array<{id:string, round:number, title:string, text:string, issue:(number|null), pr:(number|null)}>} issue・pr は、直しの Issue と PR（あれば）
 */
function leftConcerns(comments) {
    const out = [];
    const last = humanReviewsOf(comments).reduce((a, x) => (!a || x.round >= a.round ? x : a), null);
    if (last) {
        const { round, review } = last;
        const replies = repliesOf(comments, round);
        const check = checksOf(comments).filter((x) => x.round === round).pop();
        const points = check ? parseReleaseCheckPoints((check.comment || check).body) : [];
        const titleOf = (id) => (points.find((p) => p.id === id) || {}).title || '';
        const add = (id, text) => {
            const r = replies.find((x) => x.id === id && x.kind !== 'left');
            if (r ? r.kind === 'fix' : review.reply) out.push({ id, round, title: id === 'C' ? '' : titleOf(id), text, issue: r ? r.issue : null, pr: r ? r.pr : null });
        };
        for (const r of review.results || []) if (r.verdict === 'ng') add(r.id, [r.note, ...marksLines(r.marks || [])].filter(Boolean).join('\n'));
        if (String(review.comment || '').trim()) add('C', review.comment.trim());
    }
    const { result } = releaseCheckRounds(comments);
    const ask = result ? pendingAsk(comments, result) : null;
    if (ask) out.push({ id: `A${ask.n}`, round: result, title: '', text: approveTalk(comments, result).pop().reason, issue: null, pr: null });
    return out;
}

const keyOf = (x) => `${x.round}:${x.id}`;
function keptKeys(comments) {
    return new Set((comments || []).filter((c) => isAutopilotMarkerComment(c)).map((c) => String(c.body || '').match(LEFT_RE)).filter(Boolean)
        .flatMap((m) => m[1].split(',')));
}

function leftIssue(x, epic, title) {
    const scope = (String(title || '').match(/^[a-z]+\(([^)]*)\)/i) || [])[1];
    const what = (x.title || x.text).replace(/\s+/g, ' ').slice(0, 80);
    const where = x.id === 'C' ? 'ほかに気づいたこと' : x.id.startsWith('A') ? '［まだ出さない］の理由' : `観点 ${x.id}「${x.title}」`;
    return {
        title: sanitizeForSurface(`fix${scope ? `(${scope})` : ''}: 確認で残った気になる所 — ${what}`, 140),
        body: sanitizeForSurface([`#${epic} の受け入れ確認（round ${x.round}）の、${where}に書かれたものです。AI が直す前に develop へマージされたので、フォローアップに残しました。`,
            '', '## 人間の言葉', '', ...(x.text || '（言葉はありません）').split('<!--').join('&lt;!--').split('\n').map((l) => `> ${l}`),
            '', '## すること', '', 'いまの develop で起きるかを確かめて、直す。もう起きなければ、そう書いて閉じる。'].join('\n'), 8000),
        labels: [AUTOPILOT_LABEL],
    };
}

/**
 * 残った気になる所を、フォローアップの EPIC の子にする。
 * @param {{cfg:object, state:object, log:Function, enrollFollowUps?:Function}} ctx enrollFollowUps は Project に入れる（daemon の applyFollowUpEnroll。単一ライター）
 * @param {object} item EPIC の板の行
 * @param {object} io listIssueComments・getIssueMeta・getPrInfo・createIssue・postIssueComment・addFollowUps(epic, issues, cfg)・enrollFollowUps(result)・readToken・botToken
 * @returns {Promise<string|null>} 失敗した理由（閉じるのを待って、やり直す）。null なら、閉じてよい
 */
async function keepLeft({ cfg, state, log, enrollFollowUps }, item, io) {
    const epic = item.issue;
    const tries = state.releaseLeftTries || (state.releaseLeftTries = {});
    const made = (state.releaseLeftMade || (state.releaseLeftMade = {}))[epic] || (state.releaseLeftMade[epic] = {});
    try {
        const read = await io.readToken();
        const comments = await io.listIssueComments(cfg.repo, epic, read);
        const kept = keptKeys(comments);
        const todo = leftConcerns(comments).filter((x) => !kept.has(keyOf(x)));
        const moved = [];
        for (const x of todo) {
            // 直しの Issue が閉じているか PR がマージ済みなら、もう直って topic に入っている
            if (x.issue && (await io.getIssueMeta(cfg.repo, x.issue, read)).state === 'CLOSED') continue;
            if (x.pr && (await io.getPrInfo(cfg.repo, x.pr, read)).merged) continue;
            const n = x.issue || made[keyOf(x)] || await io.createIssue(cfg.repo, leftIssue(x, epic, item.title), await io.botToken());
            if (!x.issue) made[keyOf(x)] = n;
            moved.push({ ...x, issue: n });
        }
        if (moved.length) {
            const issues = [...new Set(moved.map((x) => x.issue))];
            const r = await io.addFollowUps(epic, issues, cfg);
            await (io.enrollFollowUps || enrollFollowUps)({ issue: epic, phase: 'release-check', followUps: [{ number: r.followUpEpic, mode: 'epic' }, ...issues.map((number) => ({ number, mode: 'deferred' }))] });
            await io.postIssueComment(cfg.repo, epic, [`<!-- autopilot-release-left items=${moved.map(keyOf).join(',')} -->`,
                `📌 確認が済む前に develop へマージされたので、残った気になる所をフォローアップの EPIC #${r.followUpEpic} に移しました。`, '',
                ...moved.map((x) => `- ${x.id === 'C' ? 'ほかに気づいたこと' : x.id.startsWith('A') ? '［まだ出さない］の理由' : x.id} → #${x.issue}`)].join('\n'), await io.botToken());
            log(`#${epic}: merged before the check was done -> follow-up EPIC #${r.followUpEpic} (${issues.map((n) => `#${n}`).join(', ')})`);
        }
    } catch (e) {
        tries[epic] = (tries[epic] || 0) + 1;
        log(`#${epic}: open concerns not moved (${tries[epic]}/${MAX_TRIES}): ${sanitizeForSurface(e.message)}`);
        if (tries[epic] < MAX_TRIES) return '残った気になる所を、フォローアップに移せませんでした';
        // あきらめて閉じる。黙って失わないよう、Issue に残す
        await io.postIssueComment(cfg.repo, epic, '⚠️ 残った気になる所を、フォローアップの EPIC に移せませんでした。この Issue の、いちばん新しい確認の結果の［気になる］と気づきを見て、要るものを Issue にしてください。', await io.botToken())
            .catch((err) => log(`#${epic}: open concerns note failed: ${sanitizeForSurface(err.message)}`));
    }
    delete tries[epic];
    delete state.releaseLeftMade[epic];
    return null;
}

module.exports = { leftConcerns, keepLeft, MAX_TRIES };
