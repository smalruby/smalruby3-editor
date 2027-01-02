'use strict';
// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert');
const { workDeskRow, workState } = require('../src/monitor-work');

test('設計に戻したあと: まとめが届いたら作業机に出し、足し終えたら出さない（#6276）', () => {
    const t = { id: 't', purpose: 'work', issue: 10, text: 'x', state: 'read', phase: 'returned', way: 'design', reply: { kind: 'request', changes: 'y' } };
    assert.match(workDeskRow({ ...t, ways: { sumText: 'まとめ' } }).now, /#10 の本文に足すまとめを確かめる/);
    assert.equal(workDeskRow({ ...t, ways: { sumText: '' } }), null);
    assert.equal(workState({ ...t, ways: { sumText: '' } }).tone, 'idle');
    const late = { ...t, state: 'reading', phase: 'late', reply: null };
    assert.match(workDeskRow(late).now, /まとめが、まだできていません/);
    assert.equal(workState({ ...late, phase: 'reading' }).label, 'AI がまとめを書いています');
    assert.equal(workState({ ...t, state: 'done', phase: 'done', result: { kind: 'closed' } }).label, 'EPIC が閉じたので終わりました');
});

test('設計に戻した頼みは「確かめに進まない」の数に入れない（止まっていることは別に出る）', () => {
    const { workHold } = require('../src/monitor-work');
    const t = { purpose: 'work', issue: 10, state: 'read', reply: { kind: 'request' } };
    assert.equal(workHold([t], 10, []).length, 1);
    assert.equal(workHold([{ ...t, way: 'design' }, { ...t, state: 'reading', way: 'design' }], 10, []).length, 0);
});

test('設計に戻した EPIC は、GitHub に書けるまでも「AI が進めている」に数えない', () => {
    const { deskAiCount } = require('../src/monitor-desk');
    const it = { issue: 10, kind: 'EPIC', status: 'In Progress', agreed: true, labels: [], subIssues: { total: 1, completed: 0 } };
    assert.equal(deskAiCount([it]).epics, 1);
    assert.equal(deskAiCount([{ ...it, returned: 10 }]).epics, 0);
});
