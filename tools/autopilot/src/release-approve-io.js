'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-approve-io.js — 「認める」の I/O（#6080）。判断は release-approve.js・release-version.js。
 *
 * - {@link settleApproval}: マージを待っているあいだに版が変わったら、関わる観点があれば受け入れ確認に戻し、無ければ、いまの版で
 *   全部 OK の目印を書き直す（D8）。板を読み直したとき（{@link watchApprovals}）と、確かめ・［まだ出さない］の前が、同じものを使う
 * - {@link notYetOnce}: ［まだ出さない］の理由を受ける。口は答えと同じ `POST /release-check/review`
 */
const project = require('./project');
const { sanitizeForSurface, HITL_LABEL } = require('./phases');
const { releaseCheckView, releaseCheckRounds, parseReleaseResultMarker, releaseResultMarker, pointFiles } = require('./release-check');
const { shortVersion, sameVersion, touchedPoints, topicPrOf, boardHead } = require('./release-version');
const { changeBetween } = require('./release-version-io');
const { turnFor, draftOf, putDraft } = require('./release-draft-io');
const { takeFreshTurn } = require('./epic-turn-http');
const { answerTurn, githubTurn } = require('./release-turn');
const { withNotYet } = require('./release-draft');
const http = require('./release-check-http');
const a = require('./release-approve');

/** 確かめ直している途中の Issue（git を読むあいだに、ほかの経路から重ねて書かない） */
const settling = new Map();

/**
 * 全部 OK の結果を、いまの版に合わせる。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {number} issue
 * @param {string} head topic → develop の PR の、いまの先頭の commit（40 桁）
 * @param {object[]} comments いまの会話
 * @param {object} [deps]
 * @returns {Promise<{state:('same'|'kept'|'reopened'), head:string, message?:string}>} head は合わせた版（ほかの経路が先に始めていれば、
 *   渡した版より古いことがある）。読めない・書けないときは投げる（次に読み直したときに続きから進む）
 */
function settleApproval(ctx, issue, head, comments, deps = {}) {
    const running = settling.get(issue);
    if (running) return running;
    const p = settle(ctx, issue, head, comments, deps).finally(() => settling.delete(issue));
    settling.set(issue, p);
    return p;
}

async function settle(ctx, issue, head, comments, deps) {
    const { cfg, state, log } = ctx;
    const okOf = (list) => { const { resultComment } = releaseCheckRounds(list); return resultComment ? parseReleaseResultMarker(resultComment.body) : null; };
    const io = { botToken: project.botToken, readToken: project.readToken, listIssueComments: project.listIssueComments, postIssueComment: project.postIssueComment, ...deps };
    let ok = okOf(comments);
    // 渡された会話を読んだあとで、ほかの経路がもう合わせていることがある。書く前に読み直す（目印を 2 つ書かない）
    if (ok && ok.head && !sameVersion(ok.head, head)) {
        comments = await io.listIssueComments(cfg.repo, issue, await io.readToken());
        ok = okOf(comments);
    }
    if (!ok || !ok.allOk || !ok.head || !shortVersion(head)) return { state: 'same', head };
    const hold = () => {
        const cur = state.releaseMerges && state.releaseMerges[issue];
        if (cur && !sameVersion(cur.head, head)) http.setReleaseMerge(state, issue, { ...cur, head }, log, { env: ctx.env, ...deps });
    };
    if (sameVersion(ok.head, head)) { hold(); return { state: 'same', head }; }
    const view = releaseCheckView(comments);
    const points = ((view.check && view.check.points) || []).map((p) => ({ id: p.id, files: pointFiles(p.body) }));
    const ids = touchedPoints(points, await (deps.changeBetween || changeBetween)(cfg.repoRoot, ok.head, head)).ids;
    const span = `${shortVersion(ok.head)} → ${shortVersion(head)}`;
    if (!ids.length) {
        await io.postIssueComment(cfg.repo, issue, [releaseResultMarker(ok.round, { allOk: true, pr: ok.pr, head }),
            `🔁 マージを待っているあいだに、版が変わりました（${span}）。どの観点にも関わらない変更なので、全部 OK のままにします。CI が通ると、いまの版でマージへ進めます。`].join('\n'), await io.botToken());
        hold();
        log(`#${issue}: approval kept for ${span}: no point touched`);
        return { state: 'kept', head };
    }
    const now = turnFor(state, issue);
    if (now.tone === 'ai') return { state: 'reopened', head, message: now.note }; // もう AI に渡っている。🙋 を 2 回外さない
    if (!comments.some((c) => a.isReopen(c, ok.round, head))) {
        await io.postIssueComment(cfg.repo, issue, a.reopenComment({ round: ok.round, from: ok.head, to: head, points: ids }), await io.botToken());
    }
    const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
    const r = await release(issue, ctx, deps, { intents: [] });
    if (!r.ok) throw new Error(r.error);
    http.setReleaseMerge(state, issue, null, log, { env: ctx.env, ...deps });
    log(`#${issue}: approval reopened for ${span} (${ids.join(',')}) -> 🙋 released`);
    if (ctx.afterRelease) ctx.afterRelease(issue);
    return { state: 'reopened', head, message: `版が変わりました（${span}）。${ids.join('・')} に関わるので、受け入れ確認に戻しました。AI が確かめてから、もう一度見てもらいます。` };
}

/**
 * 板を読み直したあとに呼ぶ。マージを待っている確認の版が変わっていれば合わせる。版は板の読み取りに入っているので、
 * 変わっていたときだけ、会話を 1 回読む。
 * @param {object} ctx
 * @param {object} [deps]
 */
async function watchApprovals(ctx, deps = {}) {
    const { state, cfg, log } = ctx;
    if (!state.board || state.boardError) return;
    const io = { readToken: project.readToken, listIssueComments: project.listIssueComments, ...deps };
    for (const item of state.board.items) {
        if (!item || !item.releaseMerge || turnFor(state, item.issue).key !== 'approve') continue;
        const head = (topicPrOf(item) || {}).number === item.releaseMerge.pr ? boardHead(item) : null;
        if (!shortVersion(head) || sameVersion(head, item.releaseMerge.head)) continue;
        try { await settleApproval(ctx, item.issue, head, await io.listIssueComments(cfg.repo, item.issue, await io.readToken()), deps); } catch (e) {
            log(`#${item.issue}: approval not checked: ${sanitizeForSurface(e.message)}`);
        }
    }
}

/**
 * ［まだ出さない］を 1 回受ける。CI の失敗・コンフリクト・確かめの途中でも受ける（D41）。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {object} body release-approve.js の cleanAsk
 * @param {object} [deps]
 * @returns {Promise<{status:number, body:object}>} 断るときは message（人間向け）と turn（いまの番）を返す
 */
async function notYetOnce(ctx, body, deps = {}) {
    const { cfg, state, log } = ctx;
    const req = a.cleanAsk(body);
    const issue = Number(body.issue) || null;
    if (!req.ok && !issue) return { status: 400, body: { error: req.message, message: req.message } };
    const io = { ...http.defaultIo(), ...deps };
    const onBoard = () => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue);
    let turn = turnFor(state, issue);
    const refuse = (code, message, more) => {
        log(`#${issue}: not-yet refused (${code})`);
        return { status: 409, body: { error: `refused: ${code}`, code, issue, notNow: true, message, turn, ...more } };
    };
    const shut = () => refuse(turn.code || 'not-approve', `送りませんでした。${turn.note || 'いまは、受け入れ確認に答える番です。'}書いた理由は残っています。`);
    const broken = (e, message) => {
        const error = sanitizeForSurface(e.message);
        log(`#${issue}: not-yet failed: ${error}`);
        return { status: 502, body: { error, issue, message, turn } };
    };
    if (!req.ok) return refuse('incomplete', req.message);
    // 自動の確かめの途中なら、終わるのを待って進む（D41）。待ったあとの番で決めるので、続けて押した 2 つ目は下で断る（D23）
    while (http.checking.has(issue)) await http.checking.get(issue).catch(() => {});
    turn = turnFor(state, issue);
    if (turn.key !== 'approve') return shut();
    if (http.inFlight.has(issue)) return refuse('in-flight', 'いま、ほかの操作を送っています。終わるまで待ってください。書いた理由は残っています。');
    http.inFlight.add(issue);
    try {
        let comments; let meta; let pr;
        try {
            const token = await io.readToken();
            [comments, meta, pr] = await Promise.all([io.listIssueComments(cfg.repo, issue, token), io.getIssueMeta(cfg.repo, issue, token), io.getPrInfo(cfg.repo, onBoard().releaseMerge.pr, token)]);
        } catch (e) { return broken(e, 'いま GitHub を読めないので、送りませんでした。書いた理由は残っています。少し待ってから、もう一度押してください。'); }
        if (pr.merged) { turn = answerTurn(null, { finished: {} }); return shut(); }
        const seenOnGithub = (hitl) => githubTurn(turn, onBoard(), { closed: meta.state === 'CLOSED', hitl, boardAt: (state.board && state.board.updatedAt) || 0 });
        if (meta.state === 'CLOSED') { turn = seenOnGithub(true); return shut(); }
        // 読んでいるあいだに板が読み直されていることがあるので、いまの板の行で番を決め直す
        const item = onBoard();
        if (item) takeFreshTurn(ctx, item, comments);
        turn = turnFor(state, issue);
        if (turn.key !== 'approve') return shut();
        const { result: round } = releaseCheckRounds(comments);
        if (round !== req.round) return refuse('stale-round', '確認が新しくなっています。送りませんでした。開き直してください。書いた理由は残っています。');
        if (!(meta.labels || []).includes(HITL_LABEL)) {
            turn = seenOnGithub(false);
            return refuse('not-release-check', '送りませんでした。GitHub で 🙋 がもう外れていて、AI の番になっています。書いた理由は残っています。');
        }
        const head = pr.headSha;
        try {
            const s = await settleApproval(ctx, issue, head, comments, deps);
            turn = turnFor(state, issue);
            if (s.state === 'reopened') return refuse('version-changed', `送りませんでした。${s.message}書いた理由は残っています。`, { version: shortVersion(head) });
            if (!sameVersion(s.head, head)) return refuse('version-changed', '送りませんでした。版が続けて変わっています。少し待ってから、もう一度押してください。書いた理由は残っています。', { version: shortVersion(s.head) });
        } catch (e) { return broken(e, 'いまの版を確かめられないので、送りませんでした。書いた理由は残っています。少し待ってから、もう一度押してください。'); }
        if (req.version && !sameVersion(req.version, head)) {
            return refuse('version-changed', `送りませんでした。版が変わりました（${req.version} → ${shortVersion(head)}）。観点に関わる所は変わっていません。よければ、もう一度押してください。`, { version: shortVersion(head) });
        }
        const last = a.approveTalk(comments, round).pop();
        // 理由を書いたあと、🙋 を外す所で落ちた回は、続きから進める。取り消した・版が変わって始めからにした理由は、書き直す（段が plan にならない）
        const again = a.pendingAsk(comments, round) && last.reason === req.reason && sameVersion(last.head, head);
        if (!again) {
            // 自動の送り直しで届いた、時間のたった理由。送ってよいかを画面で聞く（#6129・D22）
            if (body.late === true) return refuse('late', '時間がたった理由なので、まだ送っていません。よければ、もう一度押してください。');
            try { await io.postIssueComment(cfg.repo, issue, a.askComment({ round, head, n: (last ? last.n : 0) + 1, reason: req.reason }), await io.botToken()); } catch (e) {
                return broken(e, '理由を GitHub に書けませんでした。書いた理由は残っています。もう一度押してください。');
            }
        }
        const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
        const r = await release(issue, ctx, { ...deps, getIssueLabels: async () => meta.labels || [] }, { intents: [] });
        if (!r.ok) return broken(new Error(r.error), '理由は Issue に書きました。AI に渡すところで失敗しました。もう一度押すと、続きから送ります（二重には書きません）。');
        try { putDraft(ctx, issue, withNotYet(draftOf(state, issue), '')); } catch (e) { log(`#${issue}: release draft not saved: ${e.message}`); }
        http.setReleaseHandover(state, issue, { at: (ctx.now || Date.now)(), read: 'done', plan: true }, log);
        log(`#${issue}: not yet (round ${round}) -> 🙋 released`);
        turn = turnFor(state, issue);
        if (ctx.afterRelease) ctx.afterRelease(issue);
        return { status: 200, body: { ok: true, issue, round, turn } };
    } finally { http.inFlight.delete(issue); }
}

module.exports = { settleApproval, watchApprovals, notYetOnce };
