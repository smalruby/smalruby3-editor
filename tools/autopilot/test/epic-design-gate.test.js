'use strict';
/** epic-design-gate.test.js — 設計前の EPIC を始めさせない判断（#6029・M8）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { hasAgreementLine, designBlocks, isDesignStart } = require('../src/epic-design-gate');
const { planDelegate, humanWaitRows } = require('../src/phases');
const { humanAction, forYouModel } = require('../src/human-action');

test('合意の行は行頭の「合意:」だけを見る', () => {
    assert.ok(hasAgreementLine('合意: https://example.test（2027-01-01）\n本文'));
    assert.ok(hasAgreementLine('前\r\n合意： あり'));
    assert.ok(!hasAgreementLine('まだ 合意: していない'));
    assert.ok(!hasAgreementLine('- 合意: 箇条書き'));
    assert.ok(!hasAgreementLine(null));
});

const epic = (issue, o = {}) => ({ issue, kind: 'EPIC', status: 'Backlog', agreed: false, labels: [], ...o });
const kid = (issue, parent, o = {}) => ({ issue, kind: 'Issue', status: 'Sprint Backlog', hitl: true, parent: { number: parent }, labels: [], ...o });

test('設計前の EPIC と、その子に、いちばん近い EPIC の番号を付ける', () => {
    const b = designBlocks([epic(1), kid(2, 1), kid(3, 2), epic(4, { agreed: true }), kid(5, 4), kid(6, 99), epic(7, { agreed: null }), epic(8, { parent: { number: 4 } })]);
    assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => b[n] || null), [1, 1, 1, null, null, null, 7, 8]);
});

test('閉じた EPIC は設計を待っていないので、その子を止めない。上に設計前の EPIC があれば、そちらで止める', () => {
    const b = designBlocks([epic(1, { status: 'Close' }), kid(2, 1), epic(3), epic(4, { status: 'Done', parent: { number: 3 } }), kid(5, 4)]);
    assert.deepStrictEqual([b[2] || null, b[5] || null], [null, 3]);
});

test('親が輪になっていても止まる', () => {
    assert.deepStrictEqual(designBlocks([kid(1, 2), kid(2, 1)]), {});
});

test('始める段だけを止める。始まっている子の続きは止めない', () => {
    assert.ok(isDesignStart(epic(1), 'decompose'));
    assert.ok(isDesignStart(epic(1, { status: 'In Progress' }), 'decompose'));
    assert.ok(!isDesignStart(epic(1, { status: 'In Progress' }), 'release-check'));
    // 相談（discuss）は、承認されると Sprint Backlog を返して、そのまま分解・実装が始まる
    assert.ok(isDesignStart(epic(1, { aiStatus: 'Discussing' }), 'discuss'));
    assert.ok(isDesignStart(kid(2, 1), 'implement'));
    assert.ok(!isDesignStart(kid(2, 1, { status: 'In Progress' }), 'implement'));
    assert.ok(!isDesignStart(kid(2, 1, { status: 'Review' }), 'address-review'));
});

test('planDelegate は設計前の EPIC を断り、合意ずみは受ける', () => {
    const no = planDelegate(epic(1, { designBlock: 1 }));
    assert.deepStrictEqual([no.ok, no.status, no.code], [false, 409, 'undesigned']);
    assert.strictEqual(planDelegate(epic(1, { agreed: true })).nextPhase, 'decompose');
    assert.strictEqual(planDelegate(kid(2, 1, { designBlock: 1 })).code, 'undesigned');
    assert.strictEqual(planDelegate(kid(2, 1, { designBlock: 1, status: 'Backlog' }), { confirmHumanWork: true }).code, 'undesigned');
    assert.strictEqual(planDelegate(kid(2, 1, { designBlock: 1, status: 'In Progress', aiStatus: 'Decomposing', kind: 'EPIC' })).code, 'undesigned');
});

const act = (it, ctx) => humanAction({ ...it, ...humanWaitRows([it])[0] }, ctx);
test('humanAction は設計前の EPIC と子に、始めるボタンを出さない', () => {
    for (const it of [epic(1, { designBlock: 1 }), epic(1, { designBlock: 1, status: 'Sprint Backlog', hitl: true }), epic(1, { designBlock: 1, status: 'New Item', hitl: true }),
        epic(1, { designBlock: 1, status: 'In Progress', aiStatus: 'Decomposing', hitl: true }),
        kid(2, 1, { designBlock: 1 }), kid(2, 1, { designBlock: 1, status: 'Backlog', hitl: false })]) {
        const a = act(it);
        assert.notStrictEqual(a.act, 'delegate', `${it.status}/${it.kind}`);
        assert.ok(!/始め|進める|任せる/.test(a.button || ''), a.button);
    }
    assert.strictEqual(act(epic(1, { designBlock: 1 })).kind, 'decompose');
    assert.strictEqual(act(kid(2, 1, { designBlock: 1 })).kind, 'idle');
});

test('分解済みでも合意の無い EPIC は、子をまとめて始めるボタンを出さず、子の行にも出さない', () => {
    const e = epic(1, { designBlock: 1, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true, subIssues: { total: 2, completed: 0 } });
    const items = [e, kid(2, 1, { designBlock: 1 }), kid(3, 1, { designBlock: 1, status: 'Backlog', hitl: false })];
    const m = forYouModel({ items, humanWait: humanWaitRows(items), running: [] });
    assert.deepStrictEqual(m.sections, []);
    assert.deepStrictEqual(m.start, []);
    assert.deepStrictEqual(m.idle.map((w) => w.issue), [1, 2]);
    assert.match(m.idle[0].state, /設計がまだ/);
});
