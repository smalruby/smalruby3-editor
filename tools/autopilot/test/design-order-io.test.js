'use strict';
/** design-order-io.test.js — 設計の順番の読み直しと［同期］（#6124・EPIC #6012 の G2・D28）。GitHub の I/O は差し替える。 */
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { refreshDesignOrder, designOrderView, syncDesignOrder, SYNC_GAP_MS } = require('../src/design-order-io');
const { startHttp, boardResponse } = require('../src/daemon');

/** getViewOrder が返すビューの行 */
const rows = (...numbers) => numbers.map((issue) => ({ issue, stage: null, open: true }));
const clock = { t: 1000 };
const cfgOf = (view = 5) => ({ repo: 'o/r', owner: 'o', project: 4, now: () => clock.t, settings: { designView: view } });
const url = (v) => `https://github.com/orgs/o/projects/4/views/${v}`;
const sync = (cfg, state, getViewOrder) => syncDesignOrder({ cfg, state, log: () => {} }, { token: 't', getViewOrder });

test('［同期］は並べかえたあとの順番と、読んだ時刻を残す（G2）', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    await refreshDesignOrder(cfg, state, () => {}, { token: 't', getViewOrder: async () => rows(1, 2) });
    clock.t = 2000;
    const r = await sync(cfg, state, async () => rows(2, 1));
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(designOrderView(cfg, state), { view: 5, url: url(5), numbers: [2, 1], at: 2000, error: null, failedAt: null });
});

test('読めなければ、前に読めた順番とその時刻を残して、502 で知らせる（D28）', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    await sync(cfg, state, async () => rows(1, 2));
    clock.t = 1000 + SYNC_GAP_MS;
    const r = await sync(cfg, state, async () => { throw new Error('HTTP 502'); });
    assert.strictEqual(r.status, 502);
    assert.match(r.body.error, /502/);
    assert.deepStrictEqual(designOrderView(cfg, state), { view: 5, url: url(5), numbers: [1, 2], at: 1000, error: 'HTTP 502', failedAt: clock.t });
});

test('トークンが取れないときも、読めなかったこととして残す', async () => {
    const state = {};
    const r = await syncDesignOrder({ cfg: cfgOf(), state, log: () => {} }, { boardToken: async () => { throw new Error('no token'); }, getViewOrder: async () => assert.fail('読まない') });
    assert.strictEqual(r.status, 502);
    assert.strictEqual(designOrderView(cfgOf(), state).numbers, null);
});

test('続けて押しても、GitHub を何度も読まない。間をあければ読み直す', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    let n = 0;
    const read = async () => { n++; await new Promise((r) => setImmediate(r)); return rows(n); };
    await Promise.all([sync(cfg, state, read), sync(cfg, state, read), refreshDesignOrder(cfg, state, () => {}, { token: 't', getViewOrder: read })]);
    assert.strictEqual(n, 1);
    clock.t += SYNC_GAP_MS - 1;
    assert.strictEqual((await sync(cfg, state, read)).status, 200);
    assert.strictEqual(n, 1);
    clock.t += 1;
    await sync(cfg, state, read);
    assert.strictEqual(n, 2);
});

test('間をあけずに押したときは、読み直していないことを知らせる（読み直したと言わない）', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    assert.deepStrictEqual((await sync(cfg, state, async () => rows(1, 2))).body, { ok: true, at: 1000, recent: false });
    clock.t += SYNC_GAP_MS - 1;
    assert.deepStrictEqual((await sync(cfg, state, async () => assert.fail('読まない'))).body, { ok: true, at: 1000, recent: true });
});

test('先の［同期］が板の読み取りを待っているあいだに押しても、並べかえる前の順番で返さない', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    let finish;
    const old = refreshDesignOrder(cfg, state, () => {}, { token: 't', getViewOrder: () => new Promise((r) => { finish = r; }) });
    const read = async () => { await new Promise((r) => setImmediate(r)); return rows(2, 1); };
    const first = sync(cfg, state, read);
    const second = sync(cfg, state, read).then(() => designOrderView(cfg, state).numbers);
    finish(rows(1, 2));
    assert.deepStrictEqual(await second, [2, 1]);
    await Promise.all([old, first]);
});

test('板の読み直しの直後でも、［同期］は読み直す（並べかえてすぐ押したとき）', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    await refreshDesignOrder(cfg, state, () => {}, { token: 't', getViewOrder: async () => rows(1, 2) });
    await sync(cfg, state, async () => rows(2, 1));
    assert.deepStrictEqual(designOrderView(cfg, state).numbers, [2, 1]);
});

test('押す前に始まっていた板の読み取りの結果で済ませず、そのあとに読み直す', async () => {
    clock.t = 1000;
    const cfg = cfgOf();
    const state = {};
    let finish;
    const old = refreshDesignOrder(cfg, state, () => {}, { token: 't', getViewOrder: () => new Promise((r) => { finish = r; }) });
    const pressed = sync(cfg, state, async () => rows(2, 1));
    finish(rows(1, 2));
    await Promise.all([old, pressed]);
    assert.deepStrictEqual(designOrderView(cfg, state).numbers, [2, 1]);
});

test('設定 designView を替えると、読むビューもリンクも替わり、前のビューの順番を使わない（G2）', async () => {
    clock.t = 1000;
    const state = {};
    await sync(cfgOf(5), state, async () => rows(1, 2));
    assert.deepStrictEqual(designOrderView(cfgOf(7), state), { view: 7, url: url(7), numbers: null, at: null, error: null, failedAt: null });
    const asked = [];
    await sync(cfgOf(7), state, async (...a) => { asked.push(a.slice(0, 3)); throw new Error('x'); });
    assert.deepStrictEqual(asked, [['o', 4, 7]]);
    assert.strictEqual(designOrderView(cfgOf(7), state).numbers, null);
});

test('まだ読んでいなくても、板にはリンクを載せる。設定が無ければ null で、［同期］は断る', async () => {
    assert.strictEqual(boardResponse(cfgOf(5), { running: new Map() }).designOrder.url, url(5));
    assert.strictEqual(designOrderView(cfgOf(null), {}), null);
    assert.strictEqual((await sync(cfgOf(null), {}, async () => assert.fail('読まない'))).status, 409);
});

test('daemon の口: POST /design-order/sync だけを受ける', async () => {
    const server = await new Promise((resolve) => {
        startHttp({ ...cfgOf(null), port: 0, concurrency: 1, httpToken: 'tok' }, { running: new Map(), history: [] }, () => {}, { onListening: resolve });
    });
    const { port } = server.address();
    const call = (method) => new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: '/design-order/sync', method, headers: { 'x-autopilot-token': 'tok' } },
            (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
        req.on('error', reject);
        req.end();
    });
    try {
        assert.deepStrictEqual([await call('POST'), await call('GET')], [409, 405]);
    } finally { await new Promise((r) => server.close(r)); }
});
