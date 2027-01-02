'use strict';
/** monitor-design-queue.test.js — 「次に設計する EPIC」の並びと言葉（#6124・EPIC #6012 の G1・G2・D27・D28・D30）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { designQueue, designOrderNotes } = require('../src/monitor-design-queue');
const { flowModel } = require('../src/monitor-flow');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { deskModel } = require('../src/monitor-desk');
const { designBlocks } = require('../src/epic-design-gate');
const { humanWaitRows } = require('../src/phases');

const wait = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'EPIC', status: 'Backlog', aiStatus: null, agreed: false, hitl: false, labels: [], prs: [], subIssues: { total: 0, completed: 0 }, ...o });
function flow(items, numbers, o = {}) {
    const blocks = designBlocks(items);
    const its = items.map((it) => ({ ...it, designBlock: blocks[it.issue] || null }));
    const board = { items: its, running: (o.running || []).map((issue) => ({ issue })), humanWait: humanWaitRows(its, { running: o.running || [] }), monitorQuestions: [], designOrder: { numbers } };
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), blocked: [], today: '2027-01-01' });
    return flowModel({ board, desk, blocked: [] });
}
const places = (m) => m.design.map((r) => [r.issue, r.place]);

test('ビューの順に並べ、いちばん上・上から N 番めと書く（G1）。設計前の EPIC でない番号は数えない', () => {
    assert.deepStrictEqual(places(flow([wait(5), wait(6), wait(8), wait(7, { agreed: true })], [7, 8, 77, 6, 5])),
        [[8, 'ビューのいちばん上'], [6, '上から 2 番め'], [5, '上から 3 番め']]);
});

test('ビューに無いものは、終わりに番号の順で足し、「ビューに無い」と添える（D30）', () => {
    assert.deepStrictEqual(places(flow([wait(9), wait(5), wait(8)], [8])), [[8, 'ビューのいちばん上'], [5, 'ビューに無い'], [9, 'ビューに無い']]);
    assert.deepStrictEqual(places(flow([wait(9), wait(5)], [])), [[5, 'ビューに無い'], [9, 'ビューに無い']]);
});

test('1 度も読めていなければ、番号の順に出すだけで、順番もビューに無いことも言わない（D28）', () => {
    assert.deepStrictEqual(places(flow([wait(9), wait(5)], null)), [[5, ''], [9, '']]);
});

test('設計中・作業中の EPIC は並びに出さない（D27）。子が人間の番なだけの EPIC は、並びから消さない（D30）', () => {
    const turn = (state) => ({ state, at: 1, stale: false });
    const kid = { issue: 31, title: '子', kind: 'Issue', status: 'Review', hitl: true, waitReason: 'review', parent: { number: 3 }, labels: [], prs: [{ number: 90, state: 'OPEN' }] };
    const m = flow([wait(1, { turn: turn('designing') }), wait(2), wait(3, { subIssues: { total: 1, completed: 0 } }), kid, wait(4), wait(6, { turn: turn('asking') })], [1, 3, 2, 4, 6], { running: [4] });
    assert.deepStrictEqual(places(m), [[3, 'ビューのいちばん上'], [2, '上から 2 番め']]);
    assert.strictEqual(m.stages[0].on.find((c) => c.issue === 3).who, 'human');
    // 右の流れの番号も同じ（左と右で食い違わない）
    assert.strictEqual(m.stages[0].wait.find((c) => c.issue === 2).now, '設計の順番 2 番め');
});

test('作業机に行の出ない古い印が残っていても、待ちの EPIC は並びに入る', () => {
    const m = flow([wait(1, { status: 'Icebox', turn: { state: 'done', at: 1, stale: true } }), wait(2)], [1, 2]);
    assert.deepStrictEqual(m.design.length, m.stages[0].wait.length + m.stages[0].on.filter((c) => c.queued).length);
});

test('止まった印が残った Icebox の EPIC も、子が人間の番になっただけでは並びから消さない（D30）', () => {
    const kid = { issue: 31, title: '子', kind: 'Issue', status: 'Review', hitl: true, waitReason: 'review', parent: { number: 1 }, labels: [], prs: [{ number: 90, state: 'OPEN' }] };
    const m = flow([wait(1, { status: 'Icebox', subIssues: { total: 1, completed: 0 }, turn: { state: 'designing', at: 1, stale: true } }), kid, wait(2)], [1, 2]);
    assert.deepStrictEqual(places(m), [[1, 'ビューのいちばん上'], [2, '上から 2 番め']]);
});

test('Icebox・フォローアップ・ほかを待つ EPIC は、流れの設計の列と同じに出す。閉じたものは出さない', () => {
    const m = flow([wait(1, { status: 'Icebox' }), wait(2, { title: '前の EPIC（#9）のフォローアップ' }), wait(3, { waiting: true, waitingOn: [1], waitReason: 'waiting' }),
        wait(4, { status: 'Close' }), wait(5, { status: 'Done' })], [3, 2, 1, 4, 5]);
    assert.deepStrictEqual(m.design.map((r) => r.issue), [3, 2, 1]);
    assert.deepStrictEqual(m.design.map((r) => r.issue), m.stages[0].wait.map((c) => c.issue));
});

test('designQueue は受け取った並びを変えない', () => {
    const cards = [{ issue: 2 }, { issue: 1 }];
    assert.deepStrictEqual(designQueue(cards, [1]).map((r) => r.issue), [1, 2]);
    assert.deepStrictEqual(cards, [{ issue: 2 }, { issue: 1 }]);
});

const at = (d, h, m) => new Date(2027, 0, d, h, m).getTime();
const row = (place) => ({ issue: 1, place, rank: place.startsWith('ビューの') ? 1 : null });
const order = (o) => ({ view: 5, url: 'https://x/views/5', numbers: [1], at: at(1, 23, 40), error: null, failedAt: null, ...o });

test('いつ読んだ順番かを出す。日が変わっていれば日付も付ける（G2）', () => {
    const o = { rows: [row('ビューのいちばん上')], now: at(1, 23, 50) };
    assert.deepStrictEqual(designOrderNotes(order(), o), { read: '23:40 に読んだ順番', problem: '', empty: '' });
    assert.strictEqual(designOrderNotes(order(), { ...o, now: at(2, 9, 5) }).read, '1/1 23:40 に読んだ順番');
});

test('読めないときは、前に読めた順番の時刻と、読めなかったことを出す（D28）', () => {
    const r = designOrderNotes(order({ error: 'HTTP 502', failedAt: at(1, 23, 52) }), { rows: [row('ビューのいちばん上')], now: at(1, 23, 52) });
    assert.strictEqual(r.read, '23:40 に読んだ順番');
    assert.match(r.problem, /23:52.*読めませんでした.*前に読めた順番/);
});

test('1 度も読めていなければ、そう出す（D28）。設定が無ければ、そう出す', () => {
    const rows = [row('')];
    const never = designOrderNotes(order({ numbers: null, at: null, error: 'x', failedAt: at(1, 9, 5) }), { rows, now: at(1, 9, 6) });
    assert.strictEqual(never.read, '');
    assert.match(never.problem, /まだ 1 度も読めていません.*番号の順/);
    assert.match(designOrderNotes(order({ numbers: null, at: null }), { rows, now: 0 }).problem, /まだ 1 度も読めていません/);
    assert.match(designOrderNotes(null, { rows, now: 0 }).problem, /designView/);
});

test('並びが空のときは、空だと分かる文を出す（D30）。設計前の EPIC が 1 つも無いときとは分ける', () => {
    const now = at(1, 23, 41);
    assert.match(designOrderNotes(order({ numbers: [] }), { rows: [row('ビューに無い')], now }).empty, /ビュー.*ありません.*番号の順/);
    assert.match(designOrderNotes(order(), { rows: [], now }).empty, /設計を待っている EPIC はありません/);
});
