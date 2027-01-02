'use strict';
// SPDX-License-Identifier: MIT
/** design-unread.test.js — GitHub から EPIC を読めないあいだ、何を待っているかを出し、読めたら自分で続ける（#6216・EPIC #6012 の G4、D9・D18・D40）。GitHub は偽物。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/design-io');
const { designStep, designView, normalizeDesignRecord } = require('../src/design');
const { deskModel, deskAiCount } = require('../src/monitor-desk');
const { flowModel } = require('../src/monitor-flow');
const { boardTurns } = require('../src/monitor-board');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { runTickOnce } = require('../src/daemon');
const F = require('./helpers/design-fixture');

const HOUR = 3600_000;
/** 日本の 2027-01-01 23:40 */
const T0 = Date.parse('2027-01-01T23:40:00+09:00');
const atHandoff = () => F.ran(F.toRun(), F.passedOutcome());
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), n));

/** down に入れたものが読めない: 'read'（本文）・'trust'（書き手） */
function setup(designs) {
    const env = { AUTOPILOT_STATE_DIR: tmp('design-u-') };
    const clock = { now: T0 };
    const down = new Set();
    const calls = [];
    const items = Object.keys(designs).map((n) => ({ issue: Number(n), title: `題 ${n}`, kind: 'EPIC', labels: [], status: 'Backlog', agreed: false, designBlock: Number(n), prs: [] }));
    const cfg = { repo: 'o/r', now: () => clock.now, settings: {} };
    const state = { board: { items }, running: new Map(), designs };
    const deps = {
        env, pickSlot: () => true, readToken: async () => 'r', alignToDevelop: async () => {},
        checkTrust: async (it) => (down.has('trust') || down.has(it.issue) ? 'unavailable' : 'ok'),
        getIssueMeta: async () => { if (down.has('read')) throw new Error('HTTP 503'); return { body: '原文', labels: [], state: 'OPEN' }; },
        runDetachedWorker: (p) => { calls.push(Number(p.env.AUTOPILOT_DESIGN_EPIC)); return new Promise(() => {}); },
    };
    const ctx = { cfg, state, log: () => {}, deps };
    const settle = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); };
    const go = async () => { io.startNextDesign(ctx); await settle(); };
    return { env, clock, down, calls, state, ctx, cfg, go, settle };
}

/** 設計中の枠・「次の 1 件」・右の流れ・表・数 の 5 か所に出るもの */
function places(s) {
    io.attachDesigns(s.cfg, s.state);
    const board = { items: s.state.board.items, running: [], monitorQuestions: [] };
    const today = '2027-01-01';
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), today });
    const card = flowModel({ board, desk, today }).stages.flatMap((x) => x.on.concat(x.wait)).find((c) => c.issue === 5);
    const it = board.items.find((x) => x.issue === 5);
    return { frame: it.design, next: desk.next, flow: card, table: boardTurns({ board, desk, today })[5], count: deskAiCount(board.items).epics };
}

for (const what of ['read', 'trust']) {
    test(`渡す段で${what === 'read' ? '本文を読めない' : '書き手を確かめられない'}あいだ、何をいつから待っているかを、5 か所に同じ番で出す`, async () => {
        const s = setup({ 5: atHandoff() });
        s.down.add(what);
        await s.go();
        const text = 'GitHub からこの EPIC を読めません（23:40 から）。読めるようになると、自動で渡します。';
        let p = places(s);
        assert.deepStrictEqual([p.frame.turn, p.frame.note, p.frame.again], ['ai', text, false]);
        assert.deepStrictEqual([p.next, p.flow.who, p.flow.now, p.table.key, p.table.now, p.count], [null, 'ai', text, 'ai', text, 1]);

        // 2 時間続くと人間の番。回の番号は変えない（「いまはやらない」に外したものを、出し直さない）
        const { run } = s.state.designs[5];
        s.clock.now = T0 + 2 * HOUR + 60_000;
        await s.go();
        p = places(s);
        assert.deepStrictEqual([p.frame.turn, p.frame.who, p.frame.again, p.frame.run], ['human', '人間の番', true, run]);
        assert.match(p.frame.note, /^GitHub からこの EPIC を読めません（1\/1 23:40 から）。読めるようになると、自動で渡します。.*［もう一度頼む］/);
        assert.deepStrictEqual([p.next.issue, p.flow.who, p.table.key, p.count], [5, 'human', 'human', 0]);
        assert.match(JSON.stringify(p.next), /もう一度頼む/);

        // 失敗に数えず、読めたら、だれも押さなくても続く
        assert.deepStrictEqual([s.state.designs[5].tries, s.state.designs[5].stalls || 0, s.state.designs[5].stopped, s.calls], [0, 0, null, []]);
        s.down.clear();
        await s.go();
        p = places(s);
        assert.deepStrictEqual([s.calls, p.frame.turn, p.next, p.count], [[5], 'ai', null, 1]);
        assert.doesNotMatch(p.frame.note, /読めません/);
        assert.strictEqual(s.state.designs[5].unread, undefined);
    });
}

for (const [name, rec] of [['ストーリー', F.asked()], ['見本と基準', F.answer(F.atStory())], ['検証', F.atVerify()]]) {
    test(`${name}の段でも、確かめられないあいだは何を待っているかを出す`, async () => {
        const s = setup({ 5: rec });
        s.down.add('trust');
        await s.go();
        assert.strictEqual(places(s).frame.note, 'GitHub からこの EPIC を読めません（23:40 から）。読めるようになると、自動で続けます。');
        s.down.clear();
        await s.go();
        assert.doesNotMatch(places(s).frame.note, /読めません/);
    });
}

test('案だけを頼んだ EPIC でも、並びの行に出し、2 時間続くと設計中の枠に移る', async () => {
    const s = setup({ 5: { ...F.asked(), ahead: true }, 6: { ...F.atStory(), epic: 6 } });
    s.down.add('trust');
    await s.go();
    io.attachDesigns(s.cfg, s.state);
    const [it] = s.state.board.items;
    assert.deepStrictEqual([it.design, it.designAhead.state, it.designAhead.human], [undefined, 'making', false]);
    assert.match(it.designAhead.note, /^GitHub からこの EPIC を読めません（23:40 から）/);
    s.clock.now += 2 * HOUR + 1;
    await s.go();
    io.attachDesigns(s.cfg, s.state);
    assert.deepStrictEqual([it.designAhead, it.design.turn, it.design.again], [undefined, 'human', true]);
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
});

test('［もう一度頼む］で、すぐ試す。まだ読めなければ、はじめの時刻を出したまま、2 時間を数え直す。止まった回数にも数えない', async () => {
    const s = setup({ 5: atHandoff() });
    s.down.add('trust');
    await s.go();
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 409, '2 時間たつまでは、押すものが無い');
    s.clock.now = T0 + 2 * HOUR + 1;
    await s.go();
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
    await s.settle();
    const { frame } = places(s);
    assert.deepStrictEqual([frame.turn, frame.again, frame.stalls, frame.canHost], ['ai', false, 0, false]);
    assert.match(frame.note, /1\/1 23:40 から/);
    s.clock.now += 2 * HOUR + 1;
    await s.go();
    assert.strictEqual(places(s).frame.turn, 'human');
    s.down.clear();
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
    await s.settle();
    assert.deepStrictEqual([s.calls, s.state.designs[5].unread], [[5], undefined]);
});

test('daemon を起動し直しても、時刻が残る。形の合わない値は使わない', async () => {
    const s = setup({ 5: atHandoff() });
    s.down.add('read');
    await s.go();
    s.clock.now += HOUR;
    s.state.designs = io.loadDesigns({ env: s.env, now: s.clock.now });
    await s.go();
    assert.match(places(s).frame.note, /（1\/1 23:40 から）/);
    assert.deepStrictEqual(s.state.designs[5].unread, { since: T0, from: T0, last: T0 + HOUR });
    assert.strictEqual(normalizeDesignRecord({ ...s.state.designs[5], unread: 'x' }), null);
});

test('読めない EPIC があっても、読めるほかの設計を待たせない。読めないものには、それぞれ出す', async () => {
    const s = setup({ 5: F.answer(F.atStory()), 6: { ...F.asked(), epic: 6 } });
    s.down.add(5);
    await s.go();
    assert.deepStrictEqual(s.calls, [6]);
    const { note } = places(s).frame;
    assert.match(note, /^GitHub からこの EPIC を読めません（23:40 から）。いまは #6 の「ストーリー」を進めています/);
    const both = setup({ 5: atHandoff(), 6: { ...F.asked(), epic: 6 } });
    both.down.add('trust');
    await both.go();
    assert.deepStrictEqual([both.state.designs[5].unread.since, both.state.designs[6].unread.since, both.state.designBusy], [T0, T0, null]);
});

test('2 時間は、読んで確かめた分だけを数える。ほかの設計が動いていて試せなかったあいだは、人間の番に出さない', async () => {
    const s = setup({ 5: atHandoff(), 6: { ...F.asked(), epic: 6 } });
    s.down.add(5);
    await s.go();
    assert.strictEqual(s.state.designBusy, 6);
    s.clock.now = T0 + 5 * HOUR;
    await s.go();
    assert.deepStrictEqual([places(s).frame.turn, places(s).frame.again], ['ai', false]);
    // 長く読めないことを確かめたあとでも、ほかの設計が動いていれば、押してもすぐには試せない
    const long = { ...s.state.designs[5], unread: { since: T0, from: T0, last: T0 + 3 * HOUR } };
    assert.doesNotMatch(designView(long, { now: s.clock.now, staleMs: 2 * HOUR, busy: { epic: 6, label: 'ストーリー' } }).note, /すぐに試すなら/);
});

test('AI の枠が空いていなくても、読めるようになったかは確かめる。読めたら、始めずに印だけを消す', async () => {
    const s = setup({ 5: atHandoff(), 6: { ...F.asked(), epic: 6 } });
    s.down.add('trust');
    await s.go();
    s.ctx.deps.pickSlot = () => false;
    s.clock.now = T0 + 2 * HOUR + 1;
    await s.go();
    assert.deepStrictEqual([places(s).frame.turn, s.state.designs[6].unread.last], ['human', s.clock.now]);
    s.down.clear();
    await s.go();
    const { frame } = places(s);
    assert.deepStrictEqual([s.calls, frame.turn, s.state.designs[5].unread, s.state.designs[6].unread, s.state.designs[5].startedAt], [[], 'ai', undefined, undefined, null]);
    assert.match(frame.note, /AI の手が空くと/);
});

test('一覧を読んでいる途中（起動のすぐあと）は、GitHub を読めないことにしない', async () => {
    const s = setup({ 5: atHandoff() });
    Object.assign(s.state, { board: null, boardRefreshing: true });
    await s.go();
    assert.strictEqual(s.state.designs[5].unread, undefined);
    s.state.boardRefreshing = false;
    await s.go();
    assert.strictEqual(s.state.designs[5].unread.since, T0);
});

test('巡回が失敗した回に、設計を始める所も失敗しても、daemon を落とさない', async () => {
    const state = { running: new Map() };
    const r = await runTickOnce({ now: () => T0 }, state, () => {}, { tick: async () => { throw new Error('HTTP 503'); }, startNextDesign: () => { throw new Error('壊れた記録'); } });
    assert.deepStrictEqual([r.error, state.ticking], [true, false]);
});

test('一時停止中は試していないので、人間の番に出さない。ホストで続ける EPIC には出さない', () => {
    const first = designStep(atHandoff(), { type: 'unread', run: atHandoff().run, at: T0 }).rec;
    const { rec } = designStep(first, { type: 'unread', run: first.run, at: T0 + 4 * HOUR });
    assert.strictEqual(designView(rec, { now: T0 + 5 * HOUR, staleMs: 2 * HOUR }).turn, 'human');
    const v = (o) => designView(rec, { now: T0 + 5 * HOUR, staleMs: 2 * HOUR, ...o });
    assert.deepStrictEqual([v({ paused: true }).turn, v({ paused: true }).again], ['ai', false]);
    assert.match(v({ paused: true }).note, /読めません[\s\S]*autopilot を再開すると/);
    assert.deepStrictEqual([v({ hostOnly: true }).turn, v({ hostOnly: true }).again], ['ai', false]);
    assert.doesNotMatch(v({ hostOnly: true }).note, /読めません/);
});

test('読めなかった印は、待っている AI の番のいまの回だけが受け、やめる・戻す・閉じると消える', () => {
    const rec = atHandoff();
    const mark = (r, run = r.run) => designStep(r, { type: 'unread', run, at: T0 });
    assert.strictEqual(mark(rec, rec.run - 1).ok, false);
    assert.strictEqual(mark(F.start(rec)).ok, false);
    assert.strictEqual(mark(F.atStory()).ok, false);
    const was = mark(rec).rec;
    assert.deepStrictEqual(designStep(was, { type: 'unread', run: was.run, at: T0 + 9 }).rec.unread, { since: T0, from: T0, last: T0 + 9 });
    for (const ev of [{ type: 'quit' }, { type: 'closed' }, { type: 'start' }, { type: 'back', run: was.answers[0].run, count: was.answers.length }]) {
        const r = designStep(was, { at: T0 + 10, ...ev });
        assert.ok(r.ok, r.why);
        assert.ok(!('unread' in r.rec), ev.type);
    }
});

test('確かめているあいだに閉じた・頼み直した設計には、印を付けない', async () => {
    const s = setup({ 5: atHandoff() });
    s.ctx.deps.checkTrust = async () => { io.designsClosed(s.ctx, [5]); return 'unavailable'; };
    await s.go();
    assert.deepStrictEqual([s.state.designs[5].rest.why, s.state.designs[5].unread], ['closed', undefined]);
});

test('板も読めずに巡回が失敗した回でも、頼まれた設計を試し、待っているわけを残す', async () => {
    const s = setup({ 5: atHandoff() });
    process.env.AUTOPILOT_STATE_DIR = s.env.AUTOPILOT_STATE_DIR;
    try {
        s.state.board = null;
        const cfg = { ...s.cfg, repoRoot: tmp('design-u-root-') };
        const r = await runTickOnce(cfg, s.state, () => {}, { tick: async () => { throw new Error('HTTP 503'); }, startNextDesign: () => io.startNextDesign(s.ctx) });
        await s.settle();
        assert.strictEqual(r.error, true);
        assert.strictEqual(s.state.designs[5].unread.since, T0);
    } finally { delete process.env.AUTOPILOT_STATE_DIR; }
});
