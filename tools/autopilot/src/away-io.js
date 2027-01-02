'use strict';
/**
 * away-io.js — 席を離れているときの知らせ（away.js）の置き場・書きこみと `POST /away`（#6122）。
 *
 * 記録は daemon の状態ファイル `away.json`（さわった時刻・入切・前の知らせの時刻・番の覚え・書いた知らせ）。起動し直しても覚えている（D15）。
 * 30 秒ごとに手元の板だけで判断し、GitHub に触るのは知らせを書く・片づけるときだけにする。
 */
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const { learningsResponse, tasksResponse, readBody } = require('./learn-tasks');
const { deskMaterial } = require('./aside-io');
const { asideKeys } = require('./aside');
const { inboxModel } = require('./monitor-inbox');
const { forYouModel } = require('./human-action');
const { deskModel } = require('./monitor-desk');
const { deskTalks } = require('./talk-io');
const { jstDateKey } = require('./recheck');
const { sanitizeForSurface, selectBoardItems } = require('./phases');
const A = require('./away');

const STEP_MS = 30_000;
const awayPath = (env) => path.join(stateDir(env), 'away.json');
const settingsOf = (cfg) => (cfg.settings && cfg.settings.away) || null;
const loginOf = (cfg) => A.noticeLogin(settingsOf(cfg), cfg.assignee);

/** 記録を読む。無い・壊れているときは、いまさわったとみなす（起動したとたんに全部を知らせない） */
function loadAway(cfg, deps = {}) {
    let v = {};
    try { v = JSON.parse(fs.readFileSync(awayPath(deps.env), 'utf8')) || {}; } catch { /* はじめて・壊れている */ }
    const time = (x) => (Number.isFinite(x) ? x : null);
    return {
        touchedAt: time(v.touchedAt) == null ? cfg.now() : v.touchedAt,
        phone: v.phone !== false,
        mac: v.mac !== false,
        lastAt: time(v.lastAt),
        seen: Object.fromEntries(Object.entries(v.seen || {}).filter(([, r]) => r && Array.isArray(r.needs))),
        notices: (Array.isArray(v.notices) ? v.notices : []).filter((n) => n && n.id && Array.isArray(n.turns)),
    };
}

/** 変わった所を当てて書く。書けなくても、いまの daemon の中では覚えている */
function saveAway({ state, log, env }, patch) {
    Object.assign(state.away, patch);
    try {
        const file = awayPath(env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(state.away, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) { log(`away: save failed: ${e.message}`); }
}

function learnNow(cfg, state) {
    try { return learningsResponse(cfg, state); } catch { return null; /* 学びを読めなければ、学びの行だけ出ない */ }
}

/**
 * `GET /board` の `desk`。作業机を組み立てる材料のうち、板のほかから来るもの（学び・タスク・話したこと・止まっている worker）の要る項目だけ。
 * モニターのページは別の口で読む。iPhone は `/board` しか読めないので、同じ数になるようにここに載せる（#6127）
 */
function deskInputs(cfg, state) {
    const learn = learnNow(cfg, state);
    const tasks = tasksResponse(cfg, state).issues;
    return {
        learn: learn && { count: learn.count, action: learn.action },
        tasks: { issues: tasks.map(({ issue, title, state: s, type, builtin, waitingOn, nextRunAt, lasts }) => ({ issue, title, state: s, type, builtin, waitingOn, nextRunAt,
            ...(lasts && lasts.rows.length ? { lasts: { rows: lasts.rows.slice(0, 1).map(({ who, what }) => ({ who, what })) } } : {}) })) },
        talks: deskTalks(cfg, state),
        blocked: (state.blockedHub ? state.blockedHub.list() : []).map((b) => ({ issue: b.issue })),
    };
}

/** いまの番。モニターの作業机と同じ材料・同じ関数で作る（別に数えない・J3） */
function turnsNow(cfg, state) {
    const { board, needs } = deskMaterial(cfg, state);
    const learn = learnNow(cfg, state);
    const blocked = state.blockedHub ? state.blockedHub.list() : [];
    const desk = deskModel({
        board, blocked, tasks: tasksResponse(cfg, state), talks: deskTalks(cfg, state), today: jstDateKey(cfg.now()), aside: asideKeys(state.aside, needs),
        inbox: inboxModel(board, learn), forYou: forYouModel(board, { now: cfg.now() }),
    });
    return { board, ...A.currentTurns(desk, needs, blocked) };
}

const readable = (state) => Boolean(state.board) && !state.boardError && !state.booting;

/** 番の覚えを、いまの板に合わせる */
function look(ctx) {
    const now = turnsNow(ctx.cfg, ctx.state);
    const seen = A.updateSeen(ctx.state.away.seen, now.turns, now.needs, now.board, ctx.cfg.now());
    if (seen !== ctx.state.away.seen) saveAway(ctx, { seen });
    return { ...now, seen };
}

function defaultDeps() {
    // eslint-disable-next-line global-require
    const project = require('./project');
    return { botToken: project.botToken, postIssueComment: project.postIssueComment, applyUpsertPlan: project.applyUpsertPlan };
}

/** 前の知らせを書き直す・消す。できなかったものは残し、次の回でもう一度試す */
async function tidyNotices(ctx, now, io) {
    const { cfg, state, log } = ctx;
    const plans = A.tidyPlan(state.away.notices, now).filter((p) => p.action !== 'keep');
    if (!plans.length) return;
    const token = await io.botToken();
    for (const p of plans) {
        const { id, issue } = p.notice;
        try {
            await io.applyUpsertPlan(cfg.repo, issue, p.action === 'patch' ? { action: 'patch', keepId: id, deleteIds: [] } : { action: 'skip', deleteIds: [id] }, p.body, token);
        } catch (e) {
            // 人間が先に消していたら、片づいている
            if (!/HTTP (404|410)/.test(e.message || '')) { log(`#${issue}: away notice tidy failed: ${sanitizeForSurface(e.message || '')}`); continue; }
            p.action = 'delete';
        }
        saveAway(ctx, { notices: state.away.notices.flatMap((n) => (n.id !== id ? [n] : p.action === 'patch' ? [p.notice] : [])) });
    }
}

/**
 * 1 回の確かめ。
 * @param {object} ctx { cfg, state, log, env }
 * @param {object} deps { refresh: 板を読み直す, botToken, postIssueComment, applyUpsertPlan }
 */
async function awayStep(ctx, deps = {}) {
    const { cfg, state, log } = ctx;
    if (!readable(state) || state.awayBusy) return;
    state.awayBusy = true;
    try {
        const io = { ...defaultDeps(), ...deps };
        const plan = (now) => A.phonePlan({
            ...state.away, now: cfg.now(), turns: now.turns, seen: now.seen, login: loginOf(cfg), limits: A.awayLimits(settingsOf(cfg)),
        });
        // 番の覚えは、失敗のあとで待っているあいだも進める（Mac の通知はこれで出る）
        let now = look(ctx);
        if (state.awayRetryAt && cfg.now() < state.awayRetryAt) return;
        await tidyNotices(ctx, now, io);
        if (!plan(now).send) return;
        if (cfg.now() - state.board.updatedAt > A.FRESH_MS) {
            if (state.boardRefreshing) return; // いま読み直している。次の回で見る
            const before = state.board;
            await io.refresh();
            if (!readable(state) || state.board === before) throw new Error('board is not fresh');
            now = look(ctx);
            await tidyNotices(ctx, now, io);
        }
        const p = plan(now);
        if (!p.send) return;
        const at = cfg.now();
        const here = p.turns[0].issue;
        const id = await io.postIssueComment(cfg.repo, here, A.renderNotice(p.turns, { login: loginOf(cfg), here }), await io.botToken());
        const seen = { ...state.away.seen };
        for (const t of p.turns) if (seen[t.key]) seen[t.key] = { ...seen[t.key], told: true };
        const turns = p.turns.map((t) => ({ key: t.key, issue: t.issue, epic: t.epic, at: now.seen[t.key].at }));
        saveAway(ctx, { seen, lastAt: at, notices: id ? [...state.away.notices, { id: String(id), issue: here, at, turns }] : state.away.notices });
        log(`#${here}: away notice (${turns.length} turns)`);
    } catch (e) {
        state.awayRetryAt = cfg.now() + A.RETRY_MS;
        log(`away: ${sanitizeForSurface(e.message || String(e))}`);
    } finally {
        state.awayBusy = false;
    }
}

/** 30 秒ごとの確かめを始める。Mac が寝ているあいだは動かず、起きたら続きから（D16） */
function startAway(ctx, deps) {
    setInterval(() => { awayStep(ctx, deps); }, STEP_MS).unref();
}

/** 板を読み直すべきか（スマホへの知らせが入のときだけ）。daemon の定期の読み直しが、だれも見ていないあいだに使う */
function wantsFreshBoard(cfg, state) {
    return Boolean(state.away && state.away.phone && loginOf(cfg) && state.board && state.itemsCache
        && A.boardBehind(selectBoardItems(state.itemsCache.items, cfg.assignee), state.board.items));
}

/** worker を起こした。前の用は済んだので、同じ段に戻ってきても新しい番として知らせる */
function forgetTurn(ctx, issue) {
    const { away } = ctx.state;
    if (!away || !away.seen[issue]) return;
    const seen = { ...away.seen };
    delete seen[issue];
    saveAway(ctx, { seen });
}

/** モニターをさわった。あとから足す入口（スマホ・「スマホの入口」のページ・D11）もこれを呼ぶ */
function touchMonitor(ctx) { saveAway(ctx, { touchedAt: ctx.cfg.now() }); }

/** `GET /board` に載せる値。turns の at は、番が来た時刻（ブラウザが新しい番かを見分ける） */
function awayView(cfg, state) {
    if (!state.away) return null;
    let turns = [];
    if (state.board) {
        const { seen } = state.away;
        turns = turnsNow(cfg, state).turns.filter((t) => seen[t.key]).map((t) => ({ key: t.key, issue: t.issue, at: seen[t.key].at }));
    }
    const { idleMs } = A.awayLimits(settingsOf(cfg));
    return { mac: state.away.mac, phone: state.away.phone, canPhone: Boolean(loginOf(cfg)), idleMinutes: idleMs / 60_000, turns };
}

/**
 * `POST /away`: さわった・入切。
 * @param {object} ctx
 * @param {object} body { touch?: true, mac?: boolean, phone?: boolean }
 */
function awayOnce(ctx, body) {
    const b = body || {};
    const patch = {};
    for (const k of ['mac', 'phone']) if (typeof b[k] === 'boolean') patch[k] = b[k];
    const bad = ['mac', 'phone'].some((k) => k in b && !(k in patch)) || ('touch' in b && b.touch !== true);
    if (bad || (!b.touch && !Object.keys(patch).length)) return { status: 400, body: { error: 'touch (true), mac (boolean) or phone (boolean) required' } };
    if (b.touch) touchMonitor(ctx);
    if (Object.keys(patch).length) saveAway(ctx, patch);
    return { status: 200, body: { ok: true, mac: ctx.state.away.mac, phone: ctx.state.away.phone } };
}

/** daemon の HTTP に `POST /away` を足す。扱ったら true */
function handleAwayHttp(req, res, url, ctx) {
    if (url.pathname !== '/away' || !ctx.state.away) return false;
    const send = (r) => { res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(r.body)); };
    if (req.method !== 'POST') { req.resume(); send({ status: 405, body: { error: 'method not allowed' } }); return true; }
    readBody(req, (body) => send(awayOnce(ctx, body)));
    return true;
}

module.exports = { loadAway, awayStep, startAway, wantsFreshBoard, forgetTurn, touchMonitor, awayView, deskInputs, awayOnce, handleAwayHttp };
