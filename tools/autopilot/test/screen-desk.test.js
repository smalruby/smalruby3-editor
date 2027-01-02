'use strict';
// 小さな PR の、作業机と「小さなタスクのいま」の行（#6118・EPIC #6034 の C1）。
const { test } = require('node:test');
const assert = require('node:assert');
const { humanAction } = require('../src/human-action');
const { smallModel } = require('../src/monitor-finished');
const { attachSorts } = require('../src/screen-sort-io');
const { boardNeeds } = require('../src/aside');
const { MONITOR_HTML } = require('../src/monitor');

const SORT = { pr: 9, kind: 'human', shot: 'bbbbbbb', reason: 'r', label: '人間が先に見る', when: 'w', points: [] };
const item = (o = {}) => ({ issue: 7, status: 'DoD', aiStatus: null, kind: 'Issue', hitl: true, labels: [], prs: [{ number: 9, state: 'OPEN', base: 'develop', head: 'bbbbbbb1' }], screenSort: SORT, ...o });
const act = (o) => { const a = humanAction(item(o), {}); return [a.act, a.button]; };

test('撮り終えた PR の行は［画面を見る］。分けが違う・手で DoD にした・Review のものは、いままでどおり', () => {
    const a = humanAction(item(), {});
    assert.deepStrictEqual([a.act, a.button, a.kind, a.state], ['screen', '画面を見る', 'check', '画面が変わる。前と後を見て答える']);
    for (const o of [{ screenSort: null }, { screenSort: { ...SORT, kind: 'ai', shot: null } }, { screenSort: { ...SORT, shot: null } }, { status: 'Review' }]) {
        assert.deepStrictEqual(act(o), ['open', 'PR を見る'], JSON.stringify(o));
    }
});

test('コンフリクトしていても画面は見られ、行にそう書く。手で DoD にしたものは、解消が先', () => {
    const prs = [{ number: 9, state: 'OPEN', base: 'develop', mergeable: 'CONFLICTING' }];
    assert.strictEqual(humanAction(item({ prs }), {}).act, 'screen');
    assert.match(humanAction(item({ prs }), {}).state, /コンフリクト/);
    assert.strictEqual(humanAction(item({ prs, screenSort: null }), {}).act, 'resolve');
});

test('撮る前は人間の番にせず「小さなタスクのいま」に出す。2 時間動かなければ、人間の番に出す', async () => {
    const wait = item({ hitl: false, aiStatus: 'Running DoD', screenSort: null });
    const desk = { next: null, after: [], handed: [], notYet: [], design: [], start: [], idle: [] };
    assert.match(smallModel({ board: { items: [wait] }, desk, query: '' }).rows[0].now, /画面を撮る順番/);
    const on = { items: [{ ...wait, status: 'In Progress' }], running: [{ issue: 7, phase: 'verify' }] }; // 着手すると In Progress になる
    assert.strictEqual(smallModel({ board: on, desk, query: '' }).rows[0].now, 'AI が画面を撮っています');
    const state = { running: new Map() };
    let now = 0;
    const cfg = { repo: 'o/r', now: () => now, settings: {} };
    const look = async (s = state) => { const x = { ...wait }; await attachSorts([x], cfg, s, () => {}, {}); return x; };
    assert.ok(!(await look()).shotStale);
    now = 121 * 60000;
    const late = await look();
    assert.strictEqual(late.shotStale, true);
    assert.deepStrictEqual([humanAction(late, {}).kind, humanAction(late, {}).act], ['check', 'open']);
    assert.deepStrictEqual(boardNeeds({ items: [late], running: [], humanWait: [] })[7], ['shoot#9'], '「いまはやらない」に外せる');
    assert.ok(!(await look({ ...state, running: new Map([[7, {}]]) })).shotStale, '動いているあいだは数えない');
});

test('窓: ［画面を見る］は版を確かめてから開き、⋯ の PR に「まだ画面を見ていません」と添える', () => {
    for (const s of ["op: 'screen-check/open'", 'まだ画面を見ていません', "w.act === 'screen'"]) assert.ok(MONITOR_HTML.includes(s), s);
});
