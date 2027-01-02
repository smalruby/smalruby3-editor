'use strict';
/** away-io.test.js — 席を離れているときの知らせの置き場・書きこみ・`POST /away`（#6122）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/away-io');

const MIN = 60_000;
const T = Date.parse('2027-01-02T03:00:00Z');
const question = (issue, round = 1) => ({ issue, round, askedAt: new Date(T + round * 20 * MIN).toISOString(), status: 'open', questions: [{ id: 'q1', text: '秘密の中身', options: [] }] });
const item = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'Issue', status: 'Blocked', hitl: true, labels: [], prs: [], ...o });

function world({ items = [item(1)], questions = [question(1)] } = {}) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'away-')) };
    const w = { now: T, calls: [], questions, items, refreshed: 0, fail: false, env };
    const cfg = { now: () => w.now, repoRoot: env.AUTOPILOT_STATE_DIR, repo: 'o/r', assignee: 'me', settings: {} };
    const state = { board: { updatedAt: T, items }, running: new Map(), answerStore: { list: () => w.questions }, blockedHub: { list: () => [] } };
    state.away = io.loadAway(cfg, { env });
    w.cfg = cfg; w.state = state;
    let id = 100;
    const deps = {
        botToken: async () => 'bot',
        postIssueComment: async (repo, issue, body) => { if (w.fail) throw new Error('boom'); id += 1; w.calls.push(['post', issue, body]); return String(id); },
        applyUpsertPlan: async (repo, issue, p, body) => { w.calls.push([p.action === 'patch' ? 'patch' : 'delete', issue, p.action === 'patch' ? body : p.deleteIds[0]]); },
        refresh: async () => { w.refreshed += 1; state.board = { updatedAt: w.now, items: w.items }; },
    };
    w.step = (min) => { if (min != null) w.now = T + min * MIN; return io.awayStep({ cfg, state, log: () => {}, env }, deps); };
    w.post = (body) => io.awayOnce({ cfg, state, log: () => {}, env }, body);
    w.ring = () => w.calls.filter((c) => c[0] === 'post');
    return w;
}

test('J1・J3・D4: さわっていたので知らせなかった番も、5 分たったら知らせる。中身は出さない', async () => {
    const w = world();
    w.post({ touch: true });
    await w.step(4.9);
    assert.deepStrictEqual(w.calls, []);
    await w.step(5);
    assert.strictEqual(w.ring().length, 1);
    assert.strictEqual(w.ring()[0][1], 1);
    assert.ok(!w.ring()[0][2].includes('秘密') && !w.ring()[0][2].includes('題 1'));
    await w.step(60);
    assert.strictEqual(w.ring().length, 1, '同じ番は 1 回だけ（D10）');
});

test('J2: 10 分のあいだの 2 件めはまとめる。1 件答えたら書き直し、全部済んだら消す', async () => {
    const w = world();
    await w.step(5);
    w.items = w.state.board.items = [item(1), item(2), item(3)];
    w.questions = [question(1), question(2), question(3)];
    await w.step(14.9);
    assert.strictEqual(w.ring().length, 1);
    await w.step(15);
    assert.strictEqual(w.ring().length, 2);
    assert.match(w.ring()[1][2], /2 件あります: #2・#3/);
    w.questions = [question(3)];
    w.items = w.state.board.items = [item(1, { hitl: false, status: 'In Progress' }), item(2, { hitl: false, status: 'In Progress' }), item(3)];
    await w.step(16);
    assert.deepStrictEqual(w.calls.slice(2).map((c) => c[0]).sort(), ['delete', 'patch']);
    w.questions = [];
    w.items = w.state.board.items = [];
    await w.step(17);
    assert.strictEqual(w.calls.at(-1)[0], 'delete');
    assert.deepStrictEqual(w.state.away.notices, []);
});

test('D15・D16: さわった時刻・入切・前の知らせの時刻は、起動し直しても残り、寝ていた時間も数える', async () => {
    const w = world();
    await w.step(5);
    w.post({ phone: false, mac: false });
    const again = io.loadAway(w.cfg, { env: w.env });
    assert.strictEqual(again.phone, false);
    assert.strictEqual(again.mac, false);
    assert.strictEqual(again.lastAt, T + 5 * MIN);
    assert.strictEqual(again.touchedAt, T);
    assert.strictEqual(again.notices.length, 1);
});

test('D12・D13: 切っているあいだは書かない。入に戻したら、残っている番を知らせる', async () => {
    const w = world();
    w.post({ phone: false });
    await w.step(30);
    assert.deepStrictEqual(w.calls, []);
    w.post({ phone: true });
    await w.step(30.5);
    assert.strictEqual(w.ring().length, 1);
});

test('D16: 知らせを書く前に板を読み直し、そのあいだに GitHub で済んでいたら書かない', async () => {
    const w = world();
    w.items = [item(1, { hitl: false, status: 'In Progress' })];
    w.questions = [question(1)];
    const refresh = w.step;
    w.now = T + 300 * MIN;
    // 読み直したら答えずみだった
    Object.defineProperty(w, 'questions', { get: () => (w.refreshed ? [] : [question(1)]) });
    await refresh(300);
    assert.strictEqual(w.refreshed, 1);
    assert.deepStrictEqual(w.calls, []);
});

test('板を読めないあいだ・起動の途中は何もしない。読み直しに失敗しても、30 秒ごとに読みに行かない', async () => {
    const w = world();
    w.state.boardError = { kind: 'github' };
    await w.step(30);
    w.state.boardError = null;
    w.state.booting = true;
    await w.step(31);
    assert.deepStrictEqual([w.calls, w.refreshed], [[], 0]);
    w.state.booting = false;
    let tries = 0;
    const step = (min) => { w.now = T + min * MIN; return io.awayStep({ cfg: w.cfg, state: w.state, log: () => {}, env: w.env }, { refresh: async () => { tries += 1; } }); };
    await step(32);
    await step(32.5);
    await step(36.9);
    assert.strictEqual(tries, 1);
    await step(37);
    assert.strictEqual(tries, 2);
});

test('書きこみに失敗したら、知らせたことにせず、少しおいてやり直す', async () => {
    const w = world();
    w.fail = true;
    await w.step(5);
    assert.strictEqual(w.state.away.lastAt, null);
    w.fail = false;
    await w.step(5.5);
    assert.strictEqual(w.ring().length, 0);
    await w.step(10);
    assert.strictEqual(w.ring().length, 1);
});

test('worker を起こした番は忘れ、同じ段に戻ってきたら新しい番として知らせる', async () => {
    const w = world();
    await w.step(5);
    io.forgetTurn({ cfg: w.cfg, state: w.state, log: () => {}, env: w.env }, 1);
    assert.deepStrictEqual(io.loadAway(w.cfg, { env: w.env }).seen, {}, '起動し直しても、忘れたまま');
    await w.step(6);
    assert.strictEqual(w.calls.at(-1)[0], 'delete');
    await w.step(15);
    assert.strictEqual(w.ring().length, 2);
});

test('「いまはやらない」に外した番は数えず、知らせない（J3: 作業机の数え方と同じ）', async () => {
    const w = world();
    const needs = require('../src/aside-io').asideView(w.cfg, w.state).deskNeeds[1];
    w.state.aside = { 1: { needs, at: T } };
    await w.step(30);
    assert.deepStrictEqual(w.calls, []);
    assert.deepStrictEqual(io.awayView(w.cfg, w.state).turns, []);
});

test('POST /away: 形を確かめる。画面に出すのは入切・番の時刻だけ', async () => {
    const w = world();
    for (const bad of [null, {}, { touch: false }, { phone: 'on' }, { mac: 1 }]) assert.strictEqual(w.post(bad).status, 400, JSON.stringify(bad));
    await w.step(1);
    const v = io.awayView(w.cfg, w.state);
    assert.deepStrictEqual(v, { mac: true, phone: true, canPhone: true, idleMinutes: 5, turns: [{ key: '1', issue: 1, at: T + MIN }] });
    w.cfg.assignee = null;
    assert.strictEqual(io.awayView(w.cfg, w.state).canPhone, false);
});

test('板に載せる材料から、作業机と同じ数になる（iPhone の番の一覧・#6127）', async () => {
    const w = world();
    w.state.blockedHub = { list: () => [{ issue: 77, screen: '画面の中身', since: 'x' }] };
    await w.step(1);
    const desk = io.deskInputs(w.cfg, w.state);
    assert.deepStrictEqual(desk.blocked, [{ issue: 77 }], '画面の中身は載せない');
    const { board } = require('../src/aside-io').deskMaterial(w.cfg, w.state);
    const { count } = require('../phone-gate/turns').phoneTurns({ ...board, desk }, { today: '2027-01-02', now: w.cfg.now() });
    assert.strictEqual(count, io.awayView(w.cfg, w.state).turns.length);
});

test('話の番も、1 回だけ新しい番として数える（Mac の通知）。番号が無いので GitHub には書かず、済むと片づく（#6296）', async () => {
    const K = require('./helpers/turn-kinds');
    const { macNews } = require('../src/monitor-away');
    const w = world({ items: [], questions: [] });
    const t = K.talkKinds(T);
    let talks = [t.read, t.reading];
    w.state.talkStore = { list: () => talks };
    const turns = () => io.awayView(w.cfg, w.state).turns;
    let known = {};
    const news = () => { const r = macNews(known, turns(), true); known = r.known; return r.show.map((x) => x.key); };
    await w.step(1);
    assert.deepStrictEqual(turns(), [{ key: 't-read', issue: null, at: T + MIN }]);
    assert.deepStrictEqual(news(), ['t-read']);
    await w.step(9);
    assert.deepStrictEqual(news(), [], '同じ番は 1 回だけ');
    assert.deepStrictEqual(w.calls, [], '学びと同じで、書く先の Issue が無い');
    const needs = require('../src/aside-io').asideView(w.cfg, w.state).deskNeeds['t-read'];
    w.state.aside = { 't-read': { needs, at: T } };
    assert.deepStrictEqual(turns(), [], '外した番は数えない');
    w.state.aside = {};
    talks = [{ ...t.read, state: 'done', endedAt: w.now }];
    await w.step(10);
    assert.deepStrictEqual([turns(), w.state.away.seen], [[], {}]);
});

test('壊れた記録でも動く。はじめての起動は、起動した時をさわった時とみなす', () => {
    const w = world();
    fs.writeFileSync(path.join(w.env.AUTOPILOT_STATE_DIR, 'away.json'), '{broken');
    const a = io.loadAway(w.cfg, { env: w.env });
    assert.deepStrictEqual([a.touchedAt, a.phone, a.mac, a.lastAt, a.notices], [T, true, true, null, []]);
});
