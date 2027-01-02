'use strict';
/**
 * aside-io.js — 作業机の「いまはやらない」（aside.js）の置き場と口（#6033）。
 *
 * 記録は daemon の状態ファイル `aside.json`。ブラウザに置くと、別のブラウザ・開き直したモニターで違って見える（D27）。
 * GitHub は読まない・書かないので、GitHub を読めないあいだも外せる（D26）。
 */
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const { learningsResponse, tasksResponse, readBody } = require('./learn-tasks');
const { humanWaitRows } = require('./phases');
const { talkPhase } = require('./talk');
const { talkFirst } = require('./monitor-talk');
const { LEARN_KEY, TALK_KEY_RE, DESIGN_QUEUE_NEED, boardNeeds, asideKeys, putAside, pruneAside } = require('./aside');

const asidePath = (env) => path.join(stateDir(env), 'aside.json');

/** 記録を読む。無い・壊れているときは空（外したものが作業机に戻るだけで、用は失われない） */
function loadAside(deps = {}) {
    try {
        const v = JSON.parse(fs.readFileSync(asidePath(deps.env), 'utf8'));
        return Object.fromEntries(Object.entries((v && v.items) || {}).filter(([, r]) => r && Array.isArray(r.needs)));
    } catch { return {}; }
}

/** 変わったときだけ書く。書けなくても、いまの daemon の中では外したままにする */
function saveAside(state, next, log, deps = {}) {
    if (next === state.aside) return;
    state.aside = next;
    try {
        const file = asidePath(deps.env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify({ items: next }, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) {
        log(`aside: save failed: ${e.message}`);
    }
}

/** 話したことの用を決める材料。proposal は、作る前の案を頼んでいるか、届いたとき（#6140） */
function talkNeedFacts(t, now) {
    const p = !t.made && talkFirst(t).state !== 'none' ? t.proposal : null;
    return { id: t.id, try: t.try, readAt: t.readAt, phase: talkPhase(t, now), proposal: p ? { phase: talkPhase(p, now), try: p.try, readAt: p.readAt } : null };
}

/** いまの板（GET /board と同じ値）と、用。away-io.js も同じ材料で番を数える（deskMaterial） */
function current(cfg, state) {
    const questions = state.answerStore ? state.answerStore.list() : [];
    const items = state.board ? state.board.items : [];
    const running = state.running ? [...state.running.keys()] : [];
    const board = {
        items, monitorQuestions: questions, running: running.map((issue) => ({ issue })),
        humanWait: humanWaitRows(items, { running, questionIssues: questions.filter((q) => q.status === 'open').map((q) => q.issue) }),
    };
    let learn = null;
    try {
        const r = learningsResponse(cfg, state);
        learn = { action: r.action.action, number: r.pr && r.action.action === 'merge' ? r.pr.number : null };
    } catch { /* 学びを読めなければ、学びの行だけ外せない */ }
    const talks = state.talkStore ? state.talkStore.list().map((t) => talkNeedFacts(t, cfg.now())) : [];
    return { board, needs: boardNeeds(board, { talks, tasks: tasksResponse(cfg, state), turnMarks: state.turnMarks, marksRead: Boolean(state.board) && !state.boardError, learn }) };
}

/**
 * `GET /board` に載せる値。
 * @returns {{aside:Array<number|string>, deskNeeds:object}} deskNeeds は、外すときに送り返してもらう「画面で見ていた用」
 */
function asideView(cfg, state) {
    const { needs } = current(cfg, state);
    return { aside: asideKeys(state.aside, needs), deskNeeds: Object.fromEntries(Object.entries(needs).filter(([, n]) => n && n.length)) };
}

/**
 * `POST /aside`: 外す・戻す。
 * @param {object} ctx { cfg, state, log, env }
 * @param {object} body { key: Issue の番号・'learn'・話の id, aside: boolean, needs: 画面で見ていた用（外すときだけ） }
 * @returns {{status:number, body:object}}
 */
function asideOnce({ cfg, state, log, env }, body) {
    const { key, aside, needs: seen } = body || {};
    const ok = (key === LEARN_KEY || (typeof key === 'string' && TALK_KEY_RE.test(key)) || (Number.isInteger(key) && key > 0)) && typeof aside === 'boolean' && (!aside || Array.isArray(seen));
    if (!ok) return { status: 400, body: { error: 'key (issue number, talk id or "learn"), aside (boolean) and needs (array, to set aside) required' } };
    const store = state.aside || {};
    if (aside) {
        const now = current(cfg, state).needs[key];
        // 押す直前に来た用（次の質問など）を、人間が見ないまま隠さない
        if (!now || !now.length || now.some((n) => !seen.includes(n))) {
            return { status: 409, body: { error: '作業机の中身が、押す前に変わりました。新しい中身を見てから、もう一度押してください', code: 'changed', notNow: true } };
        }
        saveAside(state, putAside(store, key, now, cfg.now()), log, { env });
    } else if (store[key]) saveAside(state, putAside(store, key, null), log, { env });
    return { status: 200, body: { ok: true, key, aside } };
}

/**
 * 設計を待つ並びから外す（［あとで］・#6137）。「いまはやらない」と同じ記録を使う。ほかの用（質問など）があれば、見ないまま隠さずに false。
 * @returns {boolean}
 */
function shelveDesign({ cfg, state, log, env }, issue) {
    const now = current(cfg, state).needs[issue];
    if (!now || now.length !== 1 || now[0] !== DESIGN_QUEUE_NEED) return false;
    saveAside(state, putAside(state.aside || {}, issue, now, cfg.now()), log, { env });
    return true;
}

/** 板を読み直したあとに呼ぶ。読めなかった・一部しか読めなかったときは、済んだとは言えないので何も消さない（D26） */
function reconcileAside({ cfg, state, log, env }) {
    if (!state.board || state.boardError || !Object.keys(state.aside || {}).length) return;
    const { board, needs } = current(cfg, state);
    saveAside(state, pruneAside(state.aside, board, needs), log, { env });
}

/** worker を起こした。前の用は済んだので、同じ段に戻ってきても新しい用として出す */
function forgetAside(state, issue, log, deps = {}) {
    if (state.aside && state.aside[issue]) saveAside(state, putAside(state.aside, issue, null), log, deps);
}

/** daemon の HTTP に `POST /aside` を足す。扱ったら true */
function handleAsideHttp(req, res, url, ctx) {
    if (url.pathname !== '/aside') return false;
    const send = (r) => { res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(r.body)); };
    if (req.method !== 'POST') { req.resume(); send({ status: 405, body: { error: 'method not allowed' } }); return true; }
    readBody(req, (body) => send(asideOnce(ctx, body)));
    return true;
}

module.exports = { deskMaterial: current, talkNeedFacts, loadAside, asideView, asideOnce, shelveDesign, reconcileAside, forgetAside, handleAsideHttp };
