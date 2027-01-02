'use strict';
/**
 * github-answers-io.js — GitHub に書いた答え（github-answers.js）の受け取りと、あとの答えへの返事の I/O（#6122・D16・D18・D19）。
 *
 * 先に届いた答えの覚えは `settled-answers.json`（起動し直しても残す）。GitHub を読むのは、🙋 が外れて見える開いた質問と、
 * 覚えがあるあいだの、リポジトリのコメントの 1 回の読み取り（tick ごと）だけ。
 */
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const { HITL_LABEL, sanitizeForSurface } = require('./phases');
const { awayLimits } = require('./away');
const G = require('./github-answers');

/** 答えが見つからなかった Issue を、次に読むまで */
const RECHECK_MS = 10 * 60_000;
/** 前の読み取りと少し重ねる（GitHub の時計とのずれで取りこぼさない） */
const OVERLAP_MS = 2 * 60_000;
const settledPath = (env) => path.join(stateDir(env), 'settled-answers.json');

function defaultDeps() {
    // eslint-disable-next-line global-require
    const project = require('./project');
    return {
        readToken: project.readToken, botToken: project.botToken, listIssueComments: project.listIssueComments,
        getIssueHitlUnlabels: project.getIssueHitlUnlabels, getIssueLabels: project.getIssueLabels,
        listRepoCommentsSince: project.listRepoCommentsSince, postIssueComment: project.postIssueComment,
    };
}

/** @returns {{items:object, checkedAt:(number|null)}} */
function loadSettled(deps = {}) {
    try {
        const v = JSON.parse(fs.readFileSync(settledPath(deps.env), 'utf8'));
        return { items: (v && v.items) || {}, checkedAt: (v && v.checkedAt) || null };
    } catch { return { items: {}, checkedAt: null }; }
}

function save({ state, log, env }, next) {
    state.settledAnswers = next;
    try {
        const file = settledPath(env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) { log(`github answers: save failed: ${e.message}`); }
}
const settledOf = (state) => state.settledAnswers || { items: {}, checkedAt: null };

/** 先に届いた答えを覚える */
function settle(ctx, issue, { round, via, lastId = null }) {
    const s = settledOf(ctx.state);
    save(ctx, { ...s, items: { ...s.items, [issue]: { round, via, at: ctx.cfg.now(), lastId } } });
}

/** 開いた質問の答えを GitHub で探し、あれば「答えた」にする。needRelease: 🙋 が外れたことも確かめる */
async function receive(issue, ctx, io, needRelease) {
    const { cfg, state, log } = ctx;
    const token = await io.readToken();
    const comments = await io.listIssueComments(cfg.repo, issue, token);
    const a = G.githubAnswer(comments, needRelease ? await io.getIssueHitlUnlabels(cfg.repo, issue, token) : [], issue);
    if (!a || !a.comments.length || (needRelease && !a.released)) return false;
    if (!state.answerStore.markGithubAnswered(issue, a.round, a.comments)) return false;
    settle(ctx, issue, { round: a.round, via: 'github', lastId: a.comments[a.comments.length - 1].id });
    log(`#${issue}: answered on GitHub (round ${a.round}, ${a.comments.length} comments)`);
    return true;
}

const isOpen = (state, issue) => { const e = state.answerStore && state.answerStore.get(issue); return Boolean(e && e.status === 'open'); };

/** 板を読み直したあとに呼ぶ。🙋 が外れて見える、開いた質問だけを読む */
async function receiveGithubAnswers(ctx, deps = {}) {
    const { cfg, state, log } = ctx;
    if (!state.answerStore || !state.board || state.boardError) return;
    const io = { ...defaultDeps(), ...deps };
    const checked = state.githubAnswerChecks || (state.githubAnswerChecks = new Map());
    for (const q of state.answerStore.list()) {
        const it = state.board.items.find((x) => x.issue === q.issue);
        if (q.status !== 'open' || !it || it.hitl || state.running.has(q.issue) || cfg.now() - (checked.get(q.issue) || 0) < RECHECK_MS) continue;
        checked.set(q.issue, cfg.now());
        try { await receive(q.issue, ctx, io, true); } catch (e) { log(`#${q.issue}: github answer check failed: ${sanitizeForSurface(e.message || '')}`); }
    }
}

/**
 * tick が着手を選ぶ前に呼ぶ。止まった Issue の質問に GitHub で答えていたら、モニターで答えたときと同じく、止まる前の段へ戻す（J10）。
 * 印は渡された contexts にだけ付ける。受け取った答えは質問の置き場に残るので、次の tick・起動し直したあとも、読み直さずに同じ段へ戻る。
 * @param {object[]} items
 * @param {object} contexts issue 番号 → phaseForItem の ctx（書きかえる）
 */
async function resumeAnswered(items, contexts, ctx, deps = {}) {
    const { state, log } = ctx;
    if (!state.answerStore) return;
    const io = { ...defaultDeps(), ...deps };
    const idle = items.filter((it) => !state.running.has(it.issue));
    for (const issue of G.resumeCandidates(idle, contexts, state.answerStore.get)) {
        try {
            // ゲートは開いているので、🙋 の記録は見ない（worker を起こす直前と同じ）
            if (isOpen(state, issue) && !await receive(issue, ctx, io, false)) continue;
            contexts[issue] = { ...contexts[issue], monitorReleased: true };
        } catch (e) { log(`#${issue}: github answer check failed: ${sanitizeForSurface(e.message || '')}`); }
    }
}

/**
 * worker を起こす直前。ゲートはもう開いているので、🙋 の記録は見ない（PR の 🙋 を外したときは Issue に記録が無い）。
 * 答えずに 🙋 だけを外していたら、前の答えの覚えを消す（「先の答えで」と言わないように）。
 */
async function receiveBeforeStart(issue, ctx, deps = {}) {
    if (!isOpen(ctx.state, issue)) return;
    try {
        if (await receive(issue, ctx, { ...defaultDeps(), ...deps }, false)) return;
    } catch (e) {
        ctx.log(`#${issue}: github answer check failed: ${sanitizeForSurface(e.message || '')}`);
        return;
    }
    const s = settledOf(ctx.state);
    if (!s.items[issue]) return;
    const items = { ...s.items };
    delete items[issue];
    save(ctx, { ...s, items });
}

/**
 * モニターの答えを書く前に、GitHub の答えが先に届いていないかを確かめる（D18）。
 * @returns {Promise<{status:number, body:object}|null>} 先に届いていれば断りの応答。無ければ null
 */
async function githubCameFirst(issue, ctx, deps = {}) {
    const io = { ...defaultDeps(), ...deps };
    try {
        if ((await io.getIssueLabels(ctx.cfg.repo, issue, await io.readToken())).includes(HITL_LABEL)) return null;
        if (!await receive(issue, ctx, io, true)) return null;
    } catch (e) {
        return { status: 502, body: { error: sanitizeForSurface(e.message || ''), message: 'GitHub を読めないので、答えを送れませんでした。少し待ってから、もう一度押してください' } };
    }
    return { status: 409, body: { error: 'already answered on GitHub', code: 'answered', message: G.FIRST_MESSAGE, issue, notNow: true } };
}

/** あとから GitHub に書いた答えに「先の答えで進めています」と返す（tick ごと） */
async function replyLateAnswers(ctx, deps = {}) {
    const { cfg, state, log } = ctx;
    const now = cfg.now();
    const { lateMs } = awayLimits(cfg.settings && cfg.settings.away);
    const before = settledOf(state);
    const items = G.settledInTime(before.items, now, lateMs);
    if (Object.keys(items).length !== Object.keys(before.items).length) save(ctx, { ...before, items });
    const waiting = Object.values(items).filter((s) => !s.replied);
    if (!waiting.length || (state.ratePlan && state.ratePlan.skipLowPriority)) return;
    const io = { ...defaultDeps(), ...deps };
    try {
        // はじめに届いた答えより前は見なくてよい
        const since = Math.max(Math.min(...waiting.map((s) => s.at)), (before.checkedAt || 0) - OVERLAP_MS);
        const comments = await io.listRepoCommentsSince(cfg.repo, new Date(since).toISOString(), await io.readToken());
        const openIssues = state.answerStore ? state.answerStore.list().filter((q) => q.status === 'open').map((q) => q.issue) : [];
        // 板は、だれも見ていないと古いことがある。tick が読んだばかりの一覧で、いま人間の番かを見る
        const listed = (state.itemsCache || state.board || { items: [] }).items;
        for (const r of G.lateReplies(comments, items, { now, lateMs, items: listed, openIssues })) {
            await io.postIssueComment(cfg.repo, r.issue, r.body, await io.botToken());
            const s = settledOf(state);
            if (s.items[r.issue]) save(ctx, { ...s, items: { ...s.items, [r.issue]: { ...s.items[r.issue], replied: true } } });
            log(`#${r.issue}: late answer on GitHub -> replied`);
        }
        save(ctx, { ...settledOf(state), checkedAt: now });
    } catch (e) { log(`late answers: ${sanitizeForSurface(e.message || '')}`); }
}

module.exports = { defaultDeps, loadSettled, settle, receiveGithubAnswers, resumeAnswered, receiveBeforeStart, githubCameFirst, replyLateAnswers };
