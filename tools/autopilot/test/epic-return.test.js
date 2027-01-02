'use strict';
// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert');
const { hasAgreementLine } = require('../src/epic-design-gate');
const R = require('../src/epic-return');

const epic = (x = {}) => ({ issue: 10, kind: 'EPIC', status: 'In Progress', aiStatus: null, agreed: true, subIssues: { total: 2, completed: 1 }, ...x });
const child = (n, x = {}) => ({ issue: n, kind: 'Issue', status: 'In Progress', aiStatus: 'Implementing', parent: { number: 10 }, ...x });
const talk = (x = {}) => ({ id: 't-1', purpose: 'work', issue: 10, state: 'read', ...x });

test('止めた EPIC と、その下の全部が止まる。ほかの EPIC は止まらない', () => {
    const items = [epic(), child(11), child(12, { parent: { number: 11 } }), epic({ issue: 20 }), child(21, { parent: { number: 20 } })];
    const recs = { 10: R.startReturn(talk(), items[0], 100) };
    for (const n of [10, 11, 12]) assert.equal(R.returnedEpic(recs, items, n), 10, `#${n}`);
    for (const n of [20, 21, 99]) assert.equal(R.returnedEpic(recs, items, n), null, `#${n}`);
});

test('板に無い子も、分かっている親で止まる（起動し直したすぐあと）', () => {
    const recs = { 10: R.startReturn(talk(), epic(), 100) };
    assert.equal(R.returnedEpic(recs, [], 11, (n) => (n === 11 ? 10 : null)), 10);
});

test('親の輪があっても終わる', () => {
    const items = [child(1, { parent: { number: 2 } }), child(2, { parent: { number: 1 } })];
    assert.equal(R.returnedEpic({ 10: {} }, items, 1), null);
});

test('人間が設計に戻せるのは、作っている途中・確かめる番の EPIC だけ（D19・D20・D55）', () => {
    const rows = [
        ['作っている途中', epic(), talk(), {}, true],
        ['確かめる番', epic({ status: 'DoD' }), talk(), {}, true],
        ['「認める」を押して、マージを待つ', epic({ aiStatus: 'Release Check', releaseMerge: { pr: 9 } }), talk(), {}, true],
        ['GitHub で止めた', epic({ status: 'Blocked', hitl: true }), talk(), {}, true],
        ['マージずみで、閉じるのを待つ', epic({ aiStatus: 'EPIC Decomposed', epicCloseOffer: { pr: 9 } }), talk(), {}, false],
        ['済んだ', epic({ status: 'Done' }), talk(), {}, false],
        ['閉じた', epic({ status: 'Close' }), talk(), {}, false],
        ['合意の前', epic({ agreed: false }), talk(), {}, false],
        ['小さなタスク', epic({ kind: 'Issue' }), talk(), {}, false],
        ['板に無い', null, talk(), {}, false],
        ['別の道を選んだあと', epic(), talk({ way: 'later' }), {}, false],
        ['終わった話', epic(), talk({ state: 'done' }), {}, false],
        ['もう戻してある', epic(), talk(), { 10: {} }, false],
    ];
    for (const [name, item, t, recs, ok] of rows) assert.equal(R.canReturn(t, item, recs), ok, name);
});

test('止めているあいだの AI Status は、分けた EPIC なら分解ずみ、分ける前なら空', () => {
    assert.equal(R.startReturn(talk(), epic({ aiStatus: 'Release Check' }), 100).ai, 'EPIC Decomposed');
    assert.equal(R.startReturn(talk(), epic({ aiStatus: 'Decomposing', subIssues: { total: 0, completed: 0 } }), 100).ai, null);
});

test('前の値を残す。本文・列はまだ書いていない', () => {
    const r = R.startReturn(talk(), epic({ hitl: true, aiStatus: 'Running DoD' }), 100);
    assert.deepEqual(r, { epic: 10, talk: 't-1', at: 100, state: 'stopped', was: { status: 'In Progress', aiStatus: 'Running DoD', hitl: true, stage: null }, ai: 'EPIC Decomposed', lines: 0, wrote: { body: false, fields: false, last: false } });
});

test('合意の行だけが効かなくなり、取り消すと元どおりになる', () => {
    for (const body of ['autopilot-after: #1\n合意: 1/2\n\n本文\n', '合意：全角\r\n本文', '本文に 合意: と書いてある\n合意 : 空き']) {
        const off = R.agreementOff(body);
        assert.equal(hasAgreementLine(off.body), false);
        assert.equal(off.lines, 1);
        assert.equal(R.agreementOn(off.body, off.lines), body);
    }
});

test('2 回めに戻したときは、1 回めの前の合意を生き返らせない', () => {
    const body = '合意: 2 回め\n\n前の合意: 1 回め\n';
    const off = R.agreementOff(body);
    assert.equal(R.agreementOn(off.body, off.lines), body);
});

test('合意の行が無い本文は変えない（書きこみのやり直し）', () => {
    const body = '前の合意: 1/2\n本文';
    assert.deepEqual(R.agreementOff(body), { body, lines: 0 });
    assert.equal(R.agreementOn(body, 0), body);
});

test('取り消せるのは、設計の相談が始まるまで（D45）', () => {
    const r = R.startReturn(talk(), epic(), 100);
    assert.equal(R.canUndo(r, {}), true);
    assert.equal(R.canUndo(r, { design: { turn: 'done' } }), true, '前の設計の記録は数えない');
    assert.equal(R.canUndo(r, { design: { turn: 'ai' } }), false);
    for (const state of ['designing', 'asking']) assert.equal(R.canUndo(r, { turn: { state } }), false, `会話の設計が始まった（${state}）`);
    assert.equal(R.canUndo(r, { turn: { state: 'done' } }), true);
    assert.equal(R.canUndo(null, {}), false);
});

test('取り消すとき、そのあいだに人間が変えた値は上書きしない', () => {
    const r = R.startReturn(talk(), epic({ aiStatus: 'Running DoD' }), 100);
    assert.deepEqual(R.undoIntents(r, { status: 'Backlog', aiStatus: 'Running DoD' }), [{ field: 'Status', key: 'status', set: 'Backlog', value: 'In Progress' }]);
    assert.deepEqual(R.undoIntents(r, { status: 'Backlog', aiStatus: 'EPIC Decomposed' }).map((x) => x.field), ['AI Status', 'Status'], '途中で止まっても、続きから戻せる順');
    assert.deepEqual(R.undoIntents(r, { status: 'Icebox', aiStatus: null }), []);
    assert.deepEqual(R.undoIntents(r, { status: 'In Progress', aiStatus: 'Running DoD' }), [], 'まだ書いていなければ、戻すものも無い');
});

test('設計をしなおして渡したあとは、取り消せない（合意の行が 2 つになる）', () => {
    const r = R.startReturn(talk(), epic(), 100);
    assert.equal(R.canUndo(r, { design: { turn: 'done', doneAt: 50 } }), true, '戻す前に済んだ設計');
    assert.equal(R.canUndo(r, { design: { turn: 'done', doneAt: 150 } }), false);
});
