'use strict';
/**
 * design-order-io.js — 設計の順番（settings の designView のビューの並び）の読み直しと、［同期］の口（#6029・#6124）。
 *
 * 板の読み直し（5 分ごと）と ［同期］（`POST /design-order/sync`）は、同じ {@link refreshDesignOrder} で読む。GitHub には書かない。
 */
const project = require('./project');
const { sanitizeForSurface, rateLimitSurfaceMessage } = require('./phases');

/** ［同期］を続けて押したとき、前の［同期］からこの時間がたつまでは読み直さない（ビューを並べかえるのにかかる時間より短くする） */
const SYNC_GAP_MS = 5000;

const viewOf = (cfg) => (cfg.settings && cfg.settings.designView) || null;

/**
 * `GET /board` に載せる値。まだ読んでいなくても、ビューへのリンクは出せるように url を返す。設定を替えたら、前のビューの順番は使わない。
 * @param {object} cfg
 * @param {object} state
 * @returns {{view:number, url:string, numbers:(number[]|null), at:(number|null), error:(string|null), failedAt:(number|null)}|null}
 *   at は numbers を読んだ時刻。failedAt は、そのあとに読めなかった時刻。設定が無ければ null
 */
function designOrderView(cfg, state) {
    const view = viewOf(cfg);
    if (!view) return null;
    if (state.designOrder && state.designOrder.view === view) return state.designOrder;
    return { view, url: `https://github.com/orgs/${cfg.owner}/projects/${cfg.project}/views/${view}`, numbers: null, at: null, error: null, failedAt: null };
}

/**
 * 設計の順番を読み直す（#6029・D17）。読めなければ、ほかの順に置きかえず、前に読めた並びとその時刻を残す（D28）。
 * 同時に呼ばれたら、1 回の読み取りを分け合う。
 * @param {object} cfg
 * @param {object} state designOrder を書く
 * @param {Function} log
 * @param {object} deps { token, boardToken, getViewOrder }
 * @returns {Promise<void>}
 */
function refreshDesignOrder(cfg, state, log, deps) {
    const view = viewOf(cfg);
    if (!view) return Promise.resolve();
    if (state.designOrderReading && state.designOrderReading.view === view) return state.designOrderReading.done;
    const read = async () => {
        const prev = designOrderView(cfg, state);
        const at = cfg.now();
        try {
            const token = deps.token || await (deps.boardToken || project.boardToken)();
            const numbers = await (deps.getViewOrder || project.getViewOrder)(cfg.owner, cfg.project, view, token);
            state.designOrder = { ...prev, numbers, at, error: null, failedAt: null };
        } catch (e) {
            const error = rateLimitSurfaceMessage(e, { exhaustion: state.readExhaustion || null, nowMs: at }) || sanitizeForSurface(e.message || '', 200) || 'unknown';
            log(`design order failed: ${error}`);
            state.designOrder = { ...prev, error, failedAt: at };
        }
    };
    const reading = { view };
    state.designOrderReading = reading;
    reading.done = read().finally(() => { if (state.designOrderReading === reading) state.designOrderReading = null; });
    return reading.done;
}

/**
 * `POST /design-order/sync`: ビューの順番をすぐ読み直す（G2）。
 * @param {object} ctx { cfg, state, log }
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>} recent は、間があいていないので読み直さずに前の［同期］の結果を返したか
 */
async function syncDesignOrder({ cfg, state, log }, deps = {}) {
    const view = viewOf(cfg);
    if (!view) return { status: 409, body: { error: 'どのビューを読むかが決まっていません（設定 designView）' } };
    const last = state.designOrderSync;
    const recent = Boolean(last && last.view === view && cfg.now() - last.at < SYNC_GAP_MS);
    if (!recent) {
        const read = async () => {
            // 押す前に始まっていた板の読み取りには相乗りしない（並べかえる前の順番かもしれない）
            if (state.designOrderReading) await state.designOrderReading.done;
            await refreshDesignOrder(cfg, state, log, deps);
        };
        state.designOrderSync = { view, at: cfg.now(), done: read() };
    }
    // 続けて押した分は、前の［同期］が終わるまで待って、その結果を返す
    await state.designOrderSync.done;
    const { at, error } = designOrderView(cfg, state);
    return error ? { status: 502, body: { error } } : { status: 200, body: { ok: true, at, recent } };
}

/** daemon の HTTP に `POST /design-order/sync` を足す。扱ったら true */
function handleDesignOrderHttp(req, res, url, ctx) {
    if (url.pathname !== '/design-order/sync') return false;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    req.resume();
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    syncDesignOrder(ctx, ctx.deps).then((r) => send(r.status, r.body)).catch((e) => send(500, { error: sanitizeForSurface(e.message) }));
    return true;
}

module.exports = { SYNC_GAP_MS, designOrderView, refreshDesignOrder, syncDesignOrder, handleDesignOrderHttp };
