'use strict';
// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const io = require('../src/epic-return-io');

function setup() {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'epic-return-')) };
    const items = [
        { issue: 10, kind: 'EPIC', status: 'In Progress', agreed: true },
        { issue: 11, kind: 'Issue', status: 'In Progress', aiStatus: 'Implementing', parent: { number: 10 } },
        { issue: 12, kind: 'Issue', status: 'Review', parent: { number: 10 } },
        { issue: 20, kind: 'Issue', status: 'In Progress' },
    ];
    const state = { board: { items }, returns: {}, running: new Map([[11, { phase: 'implement', session: 's-11' }], [12, { phase: 'resolve-conflict', session: 's-12' }], [20, { phase: 'implement', session: 's-20' }]]) };
    const killed = [];
    const logs = [];
    const ctx = { state, cfg: { now: () => 500 }, log: (m) => logs.push(m), env, killSession: (s) => killed.push(s) };
    return { env, state, ctx, killed, logs, dir: path.join(env.AUTOPILOT_STATE_DIR, 'returns') };
}
const talk = { id: 't-1', purpose: 'work', issue: 10, state: 'read' };

test('戻すと、その EPIC の worker だけが止まり、記録が残る', () => {
    const s = setup();
    io.stopEpic(s.ctx, talk, s.state.board.items[0]);
    assert.deepEqual(s.killed, ['s-11', 's-12']);
    assert.deepEqual([...s.state.stopRequests], [11]);
    assert.deepEqual([...s.state.conflictStops], [12]);
    assert.deepEqual([10, 11, 12, 20].map((n) => io.isReturned(s.state, n)), [true, true, true, false]);
    assert.deepEqual(io.loadReturns({ env: s.env }), s.state.returns, '起動し直しても残る');
});

test('残せなければ、何も止めずに失敗する（起動し直すと止めが外れるので）', () => {
    const s = setup();
    fs.writeFileSync(s.dir, 'x');
    assert.throws(() => io.stopEpic(s.ctx, talk, s.state.board.items[0]));
    assert.deepEqual(s.killed, []);
    assert.equal(io.isReturned(s.state, 11), false);
});

test('記録が壊れていても、その EPIC は止めたままにする', () => {
    const s = setup();
    fs.mkdirSync(s.dir);
    fs.writeFileSync(path.join(s.dir, '10.json'), '{');
    fs.writeFileSync(path.join(s.dir, 'memo.txt'), 'x');
    const got = io.loadReturns({ env: s.env, log: s.ctx.log });
    assert.deepEqual(Object.keys(got), ['10']);
    assert.equal(got[10].state, 'broken');
});

test('「設計に戻す」で止めた worker は、人間の番（Blocked）にしない。「いま止める」はこれまでどおり', () => {
    const s = setup();
    io.stopEpic(s.ctx, talk, s.state.board.items[0]);
    assert.equal(io.takeReturnStop(s.state, 11), true);
    assert.equal(s.state.stopRequests.has(11), false, '止めた印が残ると、続きから動かしても起きない');
    assert.equal(io.takeReturnStop(s.state, 11), false);
    assert.equal(io.takeReturnStop(s.state, 20), false);
});

test('止めを外すと、記録のファイルも消え、子が動ける', () => {
    const s = setup();
    io.stopEpic(s.ctx, talk, s.state.board.items[0]);
    io.dropReturn(s.ctx, 10);
    assert.equal(io.isReturned(s.state, 11), false);
    assert.deepEqual(io.loadReturns({ env: s.env }), {});
});

test('設計に戻した EPIC は、どの入口からも起こさない（始まっている子も）', async () => {
    const { dispatch, recoverStalledInFlightWorkers } = require('../src/daemon');
    const s = setup();
    io.stopEpic(s.ctx, talk, s.state.board.items[0]);
    s.state.running = new Map();
    s.state.stopRequests = new Set();
    const cfg = { ...s.ctx.cfg, concurrency: 5 };
    for (const phase of ['implement', 'review', 'resolve-conflict', 'release-check']) await dispatch({ issue: phase === 'release-check' ? 10 : 11, phase }, cfg, s.state, s.ctx.log);
    assert.equal(s.state.running.size, 0);
    assert.equal(s.logs.filter((l) => /設計に戻した EPIC なので/.test(l)).length, 4);
    const woke = [];
    await recoverStalledInFlightWorkers([s.state.board.items[1]], cfg, s.state, s.ctx.log, { dispatch: (it) => woke.push(it.issue) });
    assert.deepEqual(woke, []);
});

test('止めた印は、次に起こすときに捨てる。残ると、あとで人間が止めたのと見分けられない', () => {
    const s = setup();
    io.stopEpic(s.ctx, talk, s.state.board.items[0]);
    // 止める直前に worker が終わっていて、だれも印を受け取らなかった
    io.forgetReturnStop(s.state, 11);
    assert.equal(io.takeReturnStop(s.state, 11), false);
    assert.equal(io.takeReturnStop(s.state, 12), true, 'コンフリクトの解消も見分けられる');
});

test('起動してすぐ、子の親がまだ分からないあいだは、どれも動かさない（止めた EPIC の子を自動マージしない）', () => {
    const s = setup();
    const list = [{ issue: 11 }, { issue: 20 }];
    const ids = (state) => io.activeItems(state, list).map((x) => x.issue);
    assert.deepEqual(ids({ returns: {} }), [11, 20], '止めた EPIC が無ければ、板を待たない');
    io.stopEpic(s.ctx, talk, s.state.board.items[0]);
    assert.deepEqual(ids({ returns: s.state.returns }), []);
    assert.deepEqual(ids(s.state), [20]);
});
