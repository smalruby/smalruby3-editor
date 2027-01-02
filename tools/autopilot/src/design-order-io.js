'use strict';
/**
 * design-order-io.js — 設計の順番（settings の designView のビューの並び）の読み直しと、［同期］の口（#6029・#6124）。
 *
 * 板の読み直し（5 分ごと）と ［同期］（`POST /design-order/sync`）は、同じ {@link refreshDesignOrder} で読む。GitHub には書かない。
 *
 * 並び・EPIC の段階・本文の「合意:」の行・Issue の開閉は **1 組**で替える（#6356）。どれか 1 つでも読めなければ、全部を前の組のまま残す。
 * 読んだものどうしの合わせ方は design-order.js（純粋関数）。列「段階」の無い Project では、ビューの順番だけを読む（D13）。
 */
const project = require('./project');
const apiLedgerIo = require('./api-ledger-io');
const { sanitizeForSurface, rateLimitSurfaceMessage, EPIC_STAGE_FIELD } = require('./phases');
const { designBlocks, isEpicLike } = require('./epic-design-gate');
const { designEpics, buildDesignSet, writeDesignSet, freshEpics } = require('./design-order');

/** ［同期］を続けて押したとき、前の［同期］からこの時間がたつまでは読み直さない（ビューを並べかえるのにかかる時間より短くする） */
const SYNC_GAP_MS = 5000;

const viewOf = (cfg) => (cfg.settings && cfg.settings.designView) || null;

/** 段階も読むか（D13） */
const isStaged = (cfg) => Boolean(viewOf(cfg) && cfg.fields && cfg.fields[EPIC_STAGE_FIELD]);

/**
 * 板に出ないが、組には要る EPIC（Icebox のもの）の番号。板のまとめ読みに足して、本文を一緒に読む（問い合わせを別に作らない）。
 * @param {object} cfg
 * @param {object[]} items Project の一覧
 * @param {object[]} boardItems 板に出すもの
 * @returns {number[]}
 */
function offBoardEpics(cfg, items, boardItems) {
    if (!isStaged(cfg)) return [];
    const shown = new Set(boardItems.map((it) => it.issue));
    return designEpics(items, cfg.assignee).map((it) => it.issue).filter((n) => !shown.has(n));
}

/**
 * 読み始めた順・書いた順を比べるための通し番号。**読み始める直前**か、**書き終えた直後**に取る。
 * @param {object} state
 * @returns {number}
 */
function nextSeq(state) {
    state.designSeq = (state.designSeq || 0) + 1;
    return state.designSeq;
}

/**
 * `GET /board` に載せる値。まだ読んでいなくても、ビューへのリンクは出せるように url を返す。設定を替えたら、前のビューの順番は使わない。
 * @param {object} cfg
 * @param {object} state
 * @returns {{view:number, url:string, numbers:(number[]|null), at:(number|null), error:(string|null), failedAt:(number|null),
 *   queue?:(number[]|null), epics?:(object[]|null), fresh?:object[]}|null}
 *   at は、そろって読めた時刻（1 度も無ければ null）。failedAt は、そのあとに読めなかった時刻。設定が無ければ null。
 *   queue・epics（design-order.js の buildDesignSet）と、前の組に無い新しい EPIC の fresh は、列「段階」のある Project だけ
 */
function designOrderView(cfg, state) {
    const view = viewOf(cfg);
    if (!view) return null;
    if (state.designOrder && state.designOrder.view === view) return (({ seqs, ...o }) => o)(state.designOrder);
    return { view, url: `https://github.com/orgs/${cfg.owner}/projects/${cfg.project}/views/${view}`, numbers: null, at: null, error: null, failedAt: null,
        ...(isStaged(cfg) ? { queue: null, epics: null, fresh: [] } : {}) };
}

/** 読めなかったことを残す。並び・段階・時刻は前の組のまま（D28・D2・D23） */
function keepOrder(cfg, state, log, e, { at, items }) {
    const error = rateLimitSurfaceMessage(e, { exhaustion: state.readExhaustion || null, nowMs: at }) || sanitizeForSurface(e.message || '', 200) || 'unknown';
    log(`design order failed: ${error}`);
    const prev = designOrderView(cfg, state);
    const fresh = items && prev.epics ? { fresh: freshEpics(items, cfg.assignee, prev) } : {};
    state.designOrder = { ...prev, ...fresh, error, failedAt: at, seqs: (state.designOrder || {}).seqs };
}

/** ［同期］のあとに終わった、［同期］より前に読み始めた板の読み直しか。新しい組を古く戻さない */
const isOlder = (state, listSeq) => Boolean(state.designOrder && state.designOrder.seqs && listSeq < state.designOrder.seqs.list);

/**
 * 設計の順番を読み直す（#6029・D17）。読めなければ、ほかの順に置きかえず、前に読めたものとその時刻を残す（D28）。
 * 同時に呼ばれたら、1 回の読み取りを分け合う。
 * @param {object} cfg
 * @param {object} state designOrder を書く
 * @param {Function} log
 * @param {object} deps { token, boardToken, getViewOrder, listItems, getEpicBodies }
 * @param {{items:object[], listSeq:number, bodies?:object, bodySeq?:number, error?:Error}} [read]
 *   板の読み直しが、もう読んだもの（問い合わせを増やさない・A8）。error は本文を読めなかったわけ。渡さなければ、一覧と本文もここで読む
 * @returns {Promise<void>}
 */
function refreshDesignOrder(cfg, state, log, deps, read = null) {
    const view = viewOf(cfg);
    if (!view) return Promise.resolve();
    if (state.designOrderReading && state.designOrderReading.view === view) return state.designOrderReading.done;
    const run = async () => {
        const at = cfg.now();
        let items = read && read.items;
        try {
            const getViewOrder = deps.getViewOrder || project.getViewOrder;
            if (!isStaged(cfg)) {
                const rows = await getViewOrder(cfg.owner, cfg.project, view, deps.token || await (deps.boardToken || project.boardToken)());
                state.designOrder = { ...designOrderView(cfg, state), numbers: rows.map((r) => r.issue), at, error: null, failedAt: null };
                return;
            }
            if (read && isOlder(state, read.listSeq)) return;
            if (read && read.error) throw read.error;
            const token = deps.token || await (deps.boardToken || project.boardToken)();
            const seqs = { list: read ? read.listSeq : nextSeq(state) };
            if (!read) {
                items = await (deps.listItems || project.listItems)(cfg.owner, cfg.project, token, { fresh: true });
                // このあとの板の読み直しが、［同期］より古い一覧を使わないように
                keepItems(state, items, cfg.now(), seqs.list);
            }
            seqs.view = nextSeq(state);
            seqs.body = read ? read.bodySeq : seqs.view;
            const [rows, bodies] = await Promise.all([
                getViewOrder(cfg.owner, cfg.project, view, token, { stage: true }),
                read ? read.bodies : (deps.getEpicBodies || project.getEpicBodies)(cfg.repo, designEpics(items, cfg.assignee).map((it) => it.issue), token),
            ]);
            const set = buildDesignSet({ view: rows, items, bodies, writes: state.designWrites, seqs, assignee: cfg.assignee });
            state.designOrder = { ...designOrderView(cfg, state), ...set, fresh: [], at, error: null, failedAt: null, seqs };
        } catch (e) { keepOrder(cfg, state, log, e, { at, items }); }
    };
    const reading = { view };
    state.designOrderReading = reading;
    reading.done = run().finally(() => { if (state.designOrderReading === reading) state.designOrderReading = null; });
    return reading.done;
}

/** 板の読み直しで、Project の一覧を読めなかった。並びと段階も、そろって読めなかったことにする（A9） */
function missDesignOrder(cfg, state, log, e, listSeq) {
    if (isStaged(cfg) && !isOlder(state, listSeq)) keepOrder(cfg, state, log, e, { at: cfg.now(), items: null });
}

/** 読んだ Project の一覧を覚える。あとから読み始めたものを、先に読み始めたもので上書きしない */
function keepItems(state, items, at, seq) {
    if (state.itemsCache && (state.itemsCache.seq || 0) > seq) return;
    state.itemsCache = { items, at, seq };
}

/**
 * autopilot が GitHub に書いた段階・「合意:」の行を、読み直しを待たずに最後に読んだ組へ写す（D30）。**書けた直後**に呼ぶ。
 * 読んでいる途中の組には、読み終えたときに design-order.js が写す（D44・D59）。
 * @param {object} state
 * @param {number} issue
 * @param {{stage?:string, agreed?:boolean}} wrote
 */
function noteDesignWrite(state, issue, wrote) {
    const seq = nextSeq(state);
    const marks = Object.fromEntries(Object.entries(wrote).map(([k, value]) => [k, { value, seq }]));
    state.designWrites = { ...state.designWrites, [issue]: { ...(state.designWrites || {})[issue], ...marks } };
    if (state.designOrder) state.designOrder = writeDesignSet(state.designOrder, issue, wrote);
}

/**
 * 板の item の「合意:」の行を、あとから読んだ組と、autopilot が書いたものにそろえる。板と組は別々に読むので、片方だけが古いまま残らないように。
 * @param {object} state
 * @param {object[]} items 板の item
 * @param {number} bodySeq 板の本文を読み始めた番号
 * @returns {number} そろえたあとの番号
 */
function settleAgreed(state, items, bodySeq) {
    const order = state.designOrder;
    const newer = order && order.epics && order.seqs.body > bodySeq ? new Map(order.epics.map((e) => [e.issue, e.agreed])) : new Map();
    for (const it of items) {
        if (!isEpicLike(it)) continue;
        const wrote = ((state.designWrites || {})[it.issue] || {}).agreed;
        if (newer.get(it.issue) != null) it.agreed = newer.get(it.issue);
        else if (wrote && wrote.seq > bodySeq) it.agreed = wrote.value;
    }
    const blocks = designBlocks(items);
    for (const it of items) it.designBlock = blocks[it.issue] || null;
    return newer.size ? order.seqs.body : bodySeq;
}

/**
 * `POST /design-order/sync`: 並び・段階・本文をすぐ読み直す（G2・D10）。
 * @param {object} ctx { cfg, state, log }
 * @param {object} [deps] I/O の差し替え。onSynced は、そろって読めて板にも写したあとに呼ぶ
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
            const { at, error } = designOrderView(cfg, state);
            if (!error && isStaged(cfg) && state.board) {
                state.board.bodySeq = settleAgreed(state, state.board.items, state.board.bodySeq || 0);
                if (deps.onSynced) deps.onSynced();
            }
            return { at, error };
        };
        state.designOrderSync = { view, at: cfg.now(), done: read() };
    }
    // 続けて押した分は、前の［同期］が終わるまで待って、その結果を返す。あいだに板が読めても、読めなかった［同期］をできたとは言わない（D39）
    const { at, error } = await state.designOrderSync.done;
    return error ? { status: 502, body: { error } } : { status: 200, body: { ok: true, at, recent } };
}

/** daemon の HTTP に `POST /design-order/sync` を足す。扱ったら true */
function handleDesignOrderHttp(req, res, url, ctx) {
    if (url.pathname !== '/design-order/sync') return false;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    req.resume();
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    apiLedgerIo.withApiScope('design-order', () => syncDesignOrder(ctx, ctx.deps)).then((r) => send(r.status, r.body)).catch((e) => send(500, { error: sanitizeForSurface(e.message) }));
    return true;
}

module.exports = {
    SYNC_GAP_MS, designOrderView, refreshDesignOrder, missDesignOrder, syncDesignOrder, handleDesignOrderHttp,
    offBoardEpics, nextSeq, keepItems, noteDesignWrite, settleAgreed,
};
