'use strict';
/** aside-io.test.js — 「いまはやらない」の置き場と `POST /aside`（#6033）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadAside, asideOnce, asideView, reconcileAside, forgetAside } = require('../src/aside-io');

const T = Date.parse('2027-01-01T03:00:00Z');
const item = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'Issue', status: 'Review', hitl: true, labels: [], prs: [{ number: issue * 10, state: 'OPEN' }], ...o });
function world(items = [item(1), item(2)]) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'aside-')) };
    const cfg = { now: () => T, repoRoot: env.AUTOPILOT_STATE_DIR };
    const state = { aside: loadAside({ env }), board: { updatedAt: T, items }, running: new Map() };
    const ctx = { cfg, state, log: () => {}, env };
    const put = (body) => asideOnce(ctx, body);
    return { env, state, ctx, put, view: () => asideView(cfg, state), away: (n) => put({ key: n, aside: true, needs: asideView(cfg, state).deskNeeds[n] }) };
}

test('外す → どの画面でも同じ → daemon を再起動しても残る → 戻す（M10・D27）', () => {
    const w = world();
    assert.deepStrictEqual(w.view().aside, []);
    assert.deepStrictEqual(w.away(1), { status: 200, body: { ok: true, key: 1, aside: true } });
    assert.deepStrictEqual(w.view().aside, [1]);
    w.state.aside = loadAside({ env: w.env });
    assert.deepStrictEqual(w.view().aside, [1]);
    assert.strictEqual(w.put({ key: 1, aside: false }).status, 200);
    assert.deepStrictEqual(w.view().aside, []);
    assert.deepStrictEqual(loadAside({ env: w.env }), {});
});

test('押す直前に新しい用が来ていたら、隠さずに断る。もう用が無い・AI が作業中のものも断る（D5）', () => {
    const w = world();
    const seen = w.view().deskNeeds[1];
    w.state.answerStore = { list: () => [{ issue: 1, round: 1, askedAt: null, status: 'open', questions: [] }] };
    const r = w.put({ key: 1, aside: true, needs: seen });
    assert.deepStrictEqual([r.status, r.body.notNow, w.view().aside], [409, true, []]);
    w.state.answerStore = null;
    w.state.running.set(2, { phase: 'implement' });
    assert.strictEqual(w.put({ key: 2, aside: true, needs: ['review#20'] }).status, 409);
    assert.strictEqual(w.put({ key: 99, aside: true, needs: ['go'] }).status, 409);
    for (const bad of [null, {}, { key: 'x', aside: true }, { key: 1 }, { key: 1, aside: true }, { key: 1, aside: true, needs: 'a' }]) assert.strictEqual(w.put(bad).status, 400, JSON.stringify(bad));
});

test('板を読めなかったときは何も消さない。正しく読めたら、閉じたものの記録を消す', () => {
    const w = world();
    w.away(1);
    w.state.board = { updatedAt: T + 1, items: [item(2)] };
    w.state.boardError = { kind: 'partial' };
    reconcileAside(w.ctx);
    assert.ok(w.state.aside[1]);
    w.state.boardError = null;
    reconcileAside(w.ctx);
    assert.deepStrictEqual(w.state.aside, {});
    assert.deepStrictEqual(loadAside({ env: w.env }), {});
});

test('worker を起こしたら記録を消し、同じ段に戻っても新しい用として出す', () => {
    const w = world();
    w.away(1);
    forgetAside(w.state, 1, () => {}, { env: w.env });
    assert.deepStrictEqual(w.view().aside, []);
});

test('壊れた記録は空として読む。書けなくても、いまの画面では外れる', () => {
    const w = world();
    fs.writeFileSync(path.join(w.env.AUTOPILOT_STATE_DIR, 'aside.json'), '{broken');
    assert.deepStrictEqual(loadAside({ env: w.env }), {});
    fs.rmSync(path.join(w.env.AUTOPILOT_STATE_DIR, 'aside.json'));
    fs.mkdirSync(path.join(w.env.AUTOPILOT_STATE_DIR, 'aside.json'));
    w.away(1);
    assert.deepStrictEqual(w.view().aside, [1]);
});

test('daemon の口: GET /board に載り、POST /aside で変わる。GitHub は呼ばない', async () => {
    const { startHttp } = require('../src/daemon');
    const w = world();
    const old = process.env.AUTOPILOT_STATE_DIR;
    process.env.AUTOPILOT_STATE_DIR = w.env.AUTOPILOT_STATE_DIR;
    const cfg = { ...w.ctx.cfg, port: 0, host: '127.0.0.1', assignee: 'me', concurrency: 1, httpToken: 't'.repeat(64) };
    const server = startHttp(cfg, w.state, () => {});
    try {
        if (!server.listening) await new Promise((ok) => server.once('listening', ok));
        const base = `http://127.0.0.1:${server.address().port}`;
        const get = async () => (await fetch(base + '/board')).json();
        const post = (body) => fetch(base + '/aside', { method: 'POST', headers: { 'content-type': 'application/json', 'x-autopilot-token': cfg.httpToken }, body: JSON.stringify(body) });
        const d = await get();
        assert.deepStrictEqual([d.aside, d.deskNeeds[1]], [[], ['review#10']]);
        const r = await post({ key: 1, aside: true, needs: d.deskNeeds[1] });
        assert.strictEqual(r.status, 200, await r.text());
        assert.deepStrictEqual((await get()).aside, [1]);
        assert.strictEqual((await post('x')).status, 400);
    } finally {
        server.close();
        if (old === undefined) delete process.env.AUTOPILOT_STATE_DIR; else process.env.AUTOPILOT_STATE_DIR = old;
    }
});
