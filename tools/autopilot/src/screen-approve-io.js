'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-approve-io.js — 小さな PR の「認める」の I/O（#6120）。判断は screen-approve.js。口は EPIC と同じものを使い、入り口で分ける。
 *
 * - {@link screenMergeCheck}: `POST /release-check/merge-check`。押したとき（と、画面を開いたとき）に PR を読み直し、通れば PR の行き先を返す
 * - {@link screenNotYet}: `POST /release-check/review` の `notYet`。理由を PR に書き、🙋 を外して address-review に渡す
 */
const { sanitizeForSurface, HITL_LABEL } = require('./phases');
const { shortVersion, sameVersion } = require('./release-version');
const { turnFor, draftOf, putDraft } = require('./release-draft-io');
const { withNotYet } = require('./release-draft');
const { answerTurn } = require('./release-turn');
const { checkView } = require('./screen-check');
const sc = require('./screen-check-io');
const { startFix } = require('./screen-fix-io');
const { ciOf } = require('./project');
const a = require('./release-approve');
const s = require('./screen-approve');

const boardAt = (state) => (state.board && state.board.updatedAt) || 0;
const rowOf = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;

const NOT_ANSWERED = 'まだ、画面の確認に答えていません。';

/**
 * PR の会話・Issue・PR を読み、いまの番と版を決め直す。「認める」の番でなければ stop を返す。
 * @param {string|null} again 行の版だけが古いときに、もう一度押すと起きること（#6214）。null は自動の確かめで、人間が押すものが無いので、行を新しくして続ける
 */
async function settle(ctx, issue, io, deps, readPr, again) {
    const { cfg, state } = ctx;
    const pr = sc.prOf(state, issue);
    const token = await io.readToken();
    const [comments, meta, pull] = await Promise.all([io.listIssueComments(cfg.repo, pr, token), io.getIssueMeta(cfg.repo, issue, token), readPr(pr, token)]);
    const over = sc.overTurn(pull, meta, pr);
    if (over) return { stop: { code: over.code, turn: { ...over, boardAt: boardAt(state) }, message: over.note } };
    sc.rememberTalk(state, issue, pr, comments);
    // 読んでいるあいだに板が読み直されていることがあるので、いまの行で見る
    const item = rowOf(state, issue);
    const sort = item && item.screenSort;
    const now = turnFor(state, issue);
    if (now.key !== 'approve' || !sort) return { stop: { code: 'not-approve', turn: now, message: now.note || await sc.reopenedText(ctx, issue, pull.headSha, deps) || NOT_ANSWERED } };
    if (!(meta.labels || []).includes(HITL_LABEL)) {
        return { stop: { code: 'ai-turn', turn: { ...answerTurn({ ...item, hitl: false }, {}), boardAt: boardAt(state) }, message: 'GitHub で 🙋 がもう外れていて、AI の番になっています。' } };
    }
    const head = pull.headSha;
    const row = (item.prs || []).find((p) => p.number === pr) || {};
    // もとの版は、比べた相手から書く。行の版は、板が先に読み直すと、いまの版と同じになっている（#6193）
    const changed = (from) => `版が変わりました（${shortVersion(from)} → ${shortVersion(head)}）。`;
    const ids = await sc.movedPoints(ctx, { pr, sort, from: sort.shot, head }, deps);
    if (ids.length || sc.needsLook(state, { pr, sort, head })) {
        // 直している途中の版。終わると、板の見張りが引き取る（いま番を移すと、終わった worker が AI Status を戻してしまう）
        if (state.running && state.running.has(issue)) return { stop: { code: 'version-changed', turn: now, message: `${changed(sort.shot)}AI が直しているところです。終わるまで待ってください。`, version: shortVersion(head) } };
        await sc.startShoot(ctx, item, { pr, sort, head, ids }, deps);
        return { stop: { code: 'version-changed', turn: turnFor(state, issue), version: shortVersion(head),
            message: `${changed(sort.shot)}${ids.length ? `${ids.join('・')} に関わるので、AI が画面を撮り直します。もう一度見てもらいます。` : '見る点には関わりませんが、AI が確かめます。済むと「認める」に戻ります。'}` } };
    }
    const plan = await sc.planFor(cfg, comments, sort.points, head, deps);
    item.screenSort = { ...sort, check: checkView(plan, sort) };
    const turn = turnFor(state, issue);
    if (plan.state !== 'ok') return { stop: { code: 'not-approve', turn, message: turn.note || await sc.reopenedText(ctx, issue, head, deps) || '見る点が新しくなっています。確認の画面を開いて、答えてください。' } };
    if (row.head && !sameVersion(row.head, head)) {
        const from = row.head;
        row.head = head;
        if (again) return { stop: { code: 'version-changed', turn, message: `${changed(from)}行を新しくしました。${again}`, version: shortVersion(head), again: true } };
    }
    return { pr, head, pull, comments, meta, item: rowOf(state, issue), plan, turn };
}

/**
 * GitHub を開いてよいかを確かめる。読むだけで、答え・印は書かない（版が変わっていれば、AI の確かめを始める）。
 * @param {object} ctx { cfg, state, log, fixScreen?, afterRelease? }
 * @param {number} issue
 * @param {object} [deps] I/O の差し替え
 * @param {{auto?:boolean}} [o] auto は、画面を開いているあいだの自動の確かめ
 * @returns {Promise<{status:number, body:object}>} release-check-http.js の mergeCheck と同じ形。`again` は、行を新しくしただけなので、もう一度確かめれば進むか
 */
async function screenMergeCheck(ctx, issue, deps = {}, { auto = false } = {}) {
    const http = require('./release-check-http'); // 読み込みが循環するので、ここで読む
    const { cfg, state } = ctx;
    const io = { ...http.defaultIo(), ...deps };
    const no = (code, message, turn, more) => { ctx.log(`#${issue}: screen merge check refused (${code})`); return { status: 409, body: { error: `refused: ${code}`, code, issue, notNow: true, message, turn, ...more } }; };
    const turn = turnFor(state, issue);
    if (turn.key !== 'approve') return no('not-approve', turn.note || await sc.reopenedText(ctx, issue, null, deps) || NOT_ANSWERED, turn);
    if (http.inFlight.has(issue)) return no('in-flight', 'いま、ほかの操作を送っています。終わるまで待ってください', turn);
    http.inFlight.add(issue);
    try {
        let facts;
        let readAt = 0;
        const at = await settle(ctx, issue, io, deps, async (pr, token) => {
            readAt = (cfg.now || Date.now)();
            facts = await io.getEpicMergeFacts(cfg.repo, pr, token);
            return { headSha: facts.headRefOid, merged: facts.state === 'MERGED', closed: facts.state === 'CLOSED' };
        }, auto ? null : 'もう一度押すと開きます。');
        if (at.stop) return no(at.stop.code, at.stop.message, at.stop.turn, { version: at.stop.version, ...(at.stop.again ? { again: true } : {}) });
        const { pr, head, item } = at;
        const words = a.approveWords({ pr, head, labels: facts.labels || [], files: facts.files });
        const version = shortVersion(head);
        const plan = s.planScreenMerge({ facts, pr, head, issue });
        if (plan.action === 'refuse') {
            const fix = s.FIX_OF[plan.code] ? startFix(ctx, item, { at: readAt, live: { head, mergeable: facts.mergeable, ...ciOf(facts.statusCheckRollup), ...(facts.reviewDecision ? { review: facts.reviewDecision } : {}) } }) : null;
            return no(plan.code, s.refuseText(plan.code, plan.reason, fix), at.turn, { words, version });
        }
        ctx.log(`#${issue}: screen merge check passed for PR #${pr} (${version})`);
        return { status: 200, body: { ok: true, issue, pr, head: plan.head, notes: plan.notes, reason: plan.reason, words, version, turn: at.turn, url: `https://github.com/${cfg.repo}/pull/${pr}` } };
    } catch (e) {
        const error = sanitizeForSurface(e.message);
        ctx.log(`#${issue}: screen merge check failed: ${error}`);
        return { status: 502, body: { error, issue, turn: turnFor(state, issue), message: 'いま GitHub を読めないので、確かめられませんでした。少し待つと、もう一度確かめます' } };
    } finally { http.inFlight.delete(issue); }
}

/**
 * ［まだ出さない］を 1 回受ける。CI の失敗・コンフリクト・確かめの途中でも受ける。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {object} body `{issue, round, notYet: {reason, version?}}`
 * @param {object} [deps]
 * @returns {Promise<{status:number, body:object}>}
 */
async function screenNotYet(ctx, body, deps = {}) {
    const http = require('./release-check-http');
    const { cfg, state } = ctx;
    const { issue } = body;
    const io = { ...http.defaultIo(), ...deps };
    const req = a.cleanAsk(body, { small: true });
    let turn = turnFor(state, issue);
    const kept = '書いた理由は残っています。';
    const refuse = (code, message, more) => { ctx.log(`#${issue}: screen not-yet refused (${code})`); return { status: 409, body: { error: `refused: ${code}`, code, issue, notNow: true, message, turn, ...more } }; };
    const broken = (e, message) => { const error = sanitizeForSurface(e.message); ctx.log(`#${issue}: screen not-yet failed: ${error}`); return { status: 502, body: { error, issue, message, turn } }; };
    if (!req.ok) return refuse('incomplete', req.message);
    // 自動の確かめの途中なら、終わるのを待って進む（EPIC の D41 と同じ）
    while (http.checking.has(issue)) await http.checking.get(issue).catch(() => {});
    turn = turnFor(state, issue);
    if (turn.key !== 'approve') return refuse(turn.code || 'not-approve', `送りませんでした。${turn.note || await sc.reopenedText(ctx, issue, null, deps) || 'いまは、画面の確認に答える番です。'}${kept}`);
    if (http.inFlight.has(issue)) return refuse('in-flight', `いま、ほかの操作を送っています。終わるまで待ってください。${kept}`);
    http.inFlight.add(issue);
    try {
        let at;
        try { at = await settle(ctx, issue, io, deps, (pr, token) => io.getPrInfo(cfg.repo, pr, token), 'もう一度押すと、AI に届きます。'); } catch (e) { return broken(e, `いま GitHub を読めないので、送りませんでした。${kept}少し待ってから、もう一度押してください。`); }
        if (at.stop) { turn = at.stop.turn; return refuse(at.stop.code, `送りませんでした。${at.stop.message}${kept}`, { version: at.stop.version }); }
        const { pr, head, comments, meta, plan, item } = at;
        turn = at.turn;
        if (plan.round !== req.round) return refuse('stale-round', `確認が新しくなっています。送りませんでした。開き直してください。${kept}`);
        if (req.version && !sameVersion(req.version, head)) return refuse('version-changed', `送りませんでした。版が変わりました（${req.version} → ${shortVersion(head)}）。見る点に関わる所は変わっていません。よければ、もう一度押してください。`, { version: shortVersion(head) });
        const reason = sanitizeForSurface(req.reason, a.REASON_MAX);
        const last = a.approveTalk(comments, plan.round).pop();
        // 理由を書いたあと、🙋 を外す所で落ちた回は、続きから進める（二重に書かない）
        const again = last && !last.plan && last.reason === reason && sameVersion(last.head, head);
        if (!again) {
            try { await io.postIssueComment(cfg.repo, pr, a.askComment({ round: plan.round, head, n: (last ? last.n : 0) + 1, reason, small: true }), await io.botToken()); } catch (e) { return broken(e, `理由を GitHub に書けませんでした。${kept}もう一度押してください。`); }
        }
        const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
        const r = await release(issue, ctx, { ...deps, getIssueLabels: async () => meta.labels || [] }, { intents: [], itemId: item.itemId });
        if (!r.ok) return broken(new Error(r.error), '理由は PR に書きました。AI に渡すところで失敗しました。もう一度押すと、続きから送ります（二重には書きません）。');
        const row = rowOf(state, issue);
        if (row) row.hitl = false;
        try { putDraft(ctx, issue, withNotYet(draftOf(state, issue), '')); } catch (e) { ctx.log(`#${issue}: release draft not saved: ${e.message}`); }
        ctx.log(`#${issue}: PR #${pr} はまだ出さない（${plan.round} 回目の確認のあと） -> 🙋 released`);
        turn = turnFor(state, issue);
        if (ctx.afterRelease) ctx.afterRelease(issue);
        return { status: 200, body: { ok: true, issue, round: plan.round, turn } };
    } finally { http.inFlight.delete(issue); }
}

module.exports = { screenMergeCheck, screenNotYet };
