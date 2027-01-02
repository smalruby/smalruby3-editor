'use strict';
/** monitor-flow.test.js — EPIC の流れ（4 つの段・だれの番か）の判断（#6029・M4）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { flowModel, flowNow } = require('../src/monitor-flow');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { deskModel } = require('../src/monitor-desk');
const { designBlocks } = require('../src/epic-design-gate');
const { humanWaitRows } = require('../src/phases');

const E = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, agreed: true, hitl: true,
    labels: ['🧭 tracking'], prs: [], subIssues: { total: 4, completed: 1 }, ...o });
const wait = (issue, o = {}) => E(issue, { status: 'Backlog', aiStatus: null, tracker: false, agreed: false, labels: [], subIssues: { total: 0, completed: 0 }, ...o });
const K = (issue, parent, o = {}) => ({ issue, title: `子 ${issue}`, kind: 'Issue', status: 'In Progress', hitl: false, parent: { number: parent }, labels: [], prs: [], ...o });
function flow(items, o = {}) {
    const blocks = designBlocks(items);
    const its = items.map((it) => ({ ...it, designBlock: blocks[it.issue] || null }));
    const running = (o.running || []).map((issue) => ({ issue }));
    const board = { items: its, running, humanWait: humanWaitRows(its, { running: o.running || [] }), monitorQuestions: o.questions || [], designOrder: o.order === undefined ? { numbers: [] } : o.order };
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), blocked: o.blocked || [], today: '2027-01-01', aside: o.aside });
    return flowModel({ board, desk, blocked: o.blocked || [] });
}
const at = (m, n) => {
    const hits = m.stages.flatMap((s, i) => s.on.concat(s.wait).filter((c) => c.issue === n).map((c) => ({ stage: i, who: c.who, now: c.now })));
    assert.strictEqual(hits.length, 1, `#${n} は 1 か所だけ`);
    return hits[0];
};

test('4 つの段に 1 つずつ出て、だれの番かが付く', () => {
    const m = flow([wait(1), E(2), K(20, 2), E(3, { aiStatus: 'Release Check', releasePageUrl: 'https://x.test', subIssues: { total: 4, completed: 4 } }),
        E(4, { aiStatus: 'Release Check', releaseMerge: { pr: 9 }, subIssues: { total: 4, completed: 4 } })]);
    assert.deepStrictEqual([at(m, 1).stage, at(m, 1).who], [0, 'wait']);
    assert.deepStrictEqual(at(m, 2), { stage: 1, who: 'ai', now: 'AI が作っています（1 / 4）' });
    assert.deepStrictEqual([at(m, 3).stage, at(m, 3).who], [2, 'human']);
    assert.deepStrictEqual(at(m, 4), { stage: 3, who: 'human', now: '全部 OK。マージ待ち' });
    assert.deepStrictEqual(m.stages.map((s) => s.count), [1, 1, 1, 1]);
});

test('子が 2 件とも人間の番なら、作業机で上の 1 件を出す。済めば AI の番に戻る（D6・D9）', () => {
    const r = (n, p) => K(n, 2, { status: 'Review', hitl: true, waitReason: 'review', priority: p, prs: [{ number: n + 100, state: 'OPEN' }] });
    assert.deepStrictEqual(at(flow([E(2), r(21, 'P2'), r(22, 'P1')]), 2), { stage: 1, who: 'human', now: '子の #22 が Approve 待ち（1 / 4）' });
    assert.strictEqual(at(flow([E(2), K(23, 2)]), 2).who, 'ai');
});

test('受け入れ確認で AI が直し中でも、子が人間の番なら子を出す（D6）', () => {
    const q = [{ issue: 31, status: 'open', questions: [{ id: 'q', text: 'x', options: [] }] }];
    const m = flow([E(3, { aiStatus: 'Release Check', hitl: false }), K(31, 3, { hitl: true })], { running: [3], questions: q });
    assert.deepStrictEqual([at(m, 3).stage, at(m, 3).who, at(m, 3).now], [2, 'human', '子の #31 が 質問の答え待ち（1 / 4）']);
});

test('設計を待つ EPIC はビューの順。ビューに無いものは終わりに番号の順（D17）', () => {
    const m = flow([wait(5), wait(6), wait(7), wait(8), wait(9)], { order: { numbers: [8, 77, 6] } });
    assert.deepStrictEqual(m.stages[0].wait.map((c) => [c.issue, c.now]), [[8, '設計の順番 1 番め'], [6, '設計の順番 2 番め'],
        [5, '設計の順番待ち（ビューに無い）'], [7, '設計の順番待ち（ビューに無い）'], [9, '設計の順番待ち（ビューに無い）']]);
    assert.strictEqual(m.orderUnknown, false);
});

test('並びを読めないときは、順番を言わずに知らせる', () => {
    const m = flow([wait(5)], { order: { numbers: null, error: true } });
    assert.strictEqual(m.orderUnknown, true);
    assert.strictEqual(at(m, 5).now, '設計の順番待ち');
});

test('合意の行が消えたら設計の段に戻り、ほかを待っていても順番待ちのまま（D18・D47）。子の人間の番は残る', () => {
    assert.strictEqual(at(flow([E(2, { agreed: false })]), 2).stage, 0);
    assert.deepStrictEqual(at(flow([wait(5, { waiting: true, waitReason: 'waiting', waitingOn: [1] })], { order: { numbers: [5] } }), 5),
        { stage: 0, who: 'wait', now: '設計の順番 1 番め' });
    const m = flow([E(2, { agreed: false }), K(21, 2, { status: 'Review', hitl: true, prs: [{ number: 1, state: 'OPEN' }] })]);
    assert.deepStrictEqual([at(m, 2).stage, at(m, 2).who], [0, 'human']);
});

test('本文を読めていないあいだは、分解済みなら作る段に置く', () => {
    assert.strictEqual(at(flow([E(2, { agreed: null })]), 2).stage, 1);
    assert.strictEqual(at(flow([wait(3, { agreed: null })]), 3).stage, 0);
});

test('合意ずみでほかを待つものは待ち。まだ始めていないものも待ち', () => {
    const m = flow([wait(5, { agreed: true, status: 'Sprint Backlog', hitl: false, waiting: true, waitReason: 'waiting', waitingOn: [7, 8] }), wait(6, { agreed: true }),
        wait(9, { agreed: true, status: 'Sprint Backlog', hitl: false })]);
    assert.deepStrictEqual(at(m, 5), { stage: 1, who: 'wait', now: '#7・#8 のあと' });
    assert.deepStrictEqual(at(m, 6), { stage: 1, who: 'wait', now: 'まだ始めていません' });
    assert.deepStrictEqual(at(m, 9), { stage: 1, who: 'ai', now: 'AI が始める順番を待っています' });
});

test('残りが人間の作業だけなら、AI の番と言わない', () => {
    const m = flow([E(2), K(21, 2, { status: 'Backlog', hitl: true })]);
    assert.deepStrictEqual(at(m, 2), { stage: 1, who: 'wait', now: '残りは人間の作業 #21' });
});

test('止まっている worker のある子は人間の番。小さなタスク・タスクは流れに出さない（D37）', () => {
    const m = flow([E(2), K(21, 2), K(40, null, { parent: null }), K(41, null, { parent: null, kind: 'Task' })], { running: [21], blocked: [{ key: 'a', issue: 21 }] });
    assert.deepStrictEqual(at(m, 2), { stage: 1, who: 'human', now: '子の #21 が 返事待ちで止まっています（1 / 4）' });
    assert.strictEqual(m.total, 1);
});

test('段の中は、人間の番 → AI の番。同じなら優先度の順', () => {
    const rv = (n) => K(n * 10, n, { status: 'Review', hitl: true, prs: [{ number: 1, state: 'OPEN' }] });
    const m = flow([E(2, { priority: 'P2' }), E(3, { priority: 'P1' }), E(4, { priority: 'P3' }), rv(4)]);
    assert.deepStrictEqual(m.stages[1].on.map((c) => c.issue), [4, 3, 2]);
});

test('D40: 作業机から外しても、EPIC のカードは人間の番のまま', () => {
    const items = [E(3, { aiStatus: 'Release Check', releasePageUrl: 'https://x.test', subIssues: { total: 4, completed: 4 } }), E(2), K(20, 2, { status: 'Blocked', hitl: true })];
    const before = flow(items);
    const after = flow(items, { aside: [3, 20] });
    for (const n of [2, 3]) assert.deepStrictEqual([at(after, n), at(after, n).who], [at(before, n), 'human']);
    // まだ日の来ていない人間の作業は、外してあっても人間の番にしない
    const later = [E(2), K(20, 2, { status: 'Backlog', hitl: true, lookDate: '2027-02-01' }), K(21, 2)];
    assert.strictEqual(at(flow(later, { aside: [20] }), 2).who, 'ai');
});
test('確認の画面で送った言葉に返事が残っているあいだは、確認の画面と同じ「AI が答えを読んでいます」（#6079・D18）', () => {
    const card = (left) => at(flow([E(2, { hitl: false, releaseReply: { round: 5, left, fix: [], stale: false } })]), 2);
    assert.deepStrictEqual([card(['R1']).who, card(['R1']).now], ['ai', 'AI が答えを読んでいます']);
    assert.strictEqual(card([]).now, 'AI が作っています（1 / 4）');
});

test('小さなタスクから替えた EPIC は、EPIC にしたと書いて、設計の順番を待つ（#6277）', () => {
    const items = [E(10, { status: 'Backlog', agreed: false, returned: 10, returnedSmall: true, designBlock: 10 })];
    const board = { items, running: [], designOrder: { numbers: [10] }, humanWait: humanWaitRows(items) };
    const desk = deskModel({ inbox: inboxModel(board), forYou: forYouModel(board), board, today: '2027-01-02' });
    const [card] = flowModel({ board, desk, blocked: [], today: '2027-01-02' }).stages[0].wait;
    assert.match(card.now, /小さなタスクの作業を止めて、EPIC にしました.*設計の順番 1 番め/);
    assert.doesNotMatch(card.now, /設計に戻/);
});

test('設計に戻した EPIC は設計の段で順番を待ち、子の人間の番・作っている番は出さない（#6276）', () => {
    for (const agreed of [true, false]) {
        const back = E(10, { status: agreed ? 'In Progress' : 'Backlog', agreed, returned: 10, aiStatus: agreed ? 'Release Check' : null, designBlock: agreed ? null : 10 });
        const items = [back, K(11, 10, { status: 'Blocked', hitl: true, returned: 10 }), K(12, 10, { status: 'In Progress', aiStatus: 'Implementing', returned: 10 })];
        const board = { items, running: [], designOrder: { numbers: [10] }, humanWait: humanWaitRows(items) };
        const desk = deskModel({ inbox: inboxModel(board), forYou: forYouModel(board), board, today: '2027-01-02' });
        assert.deepEqual([desk.next, desk.after], [null, []], `agreed=${agreed}`);
        const m = flowModel({ board, desk, blocked: [], today: '2027-01-02' });
        const card = m.stages[0].wait.find((c) => c.issue === 10);
        assert.ok(card, `agreed=${agreed}`);
        assert.match(card.now, /作業を止めて、設計に戻しました.*続きから動かせます.*設計の順番 1 番め/);
    }
});

test('分解の前に付いた子が済んでいても、受け入れ確認の段に出さない（#5553）', () => {
    const early = E(2, { status: 'Sprint Backlog', aiStatus: null, hitl: false, labels: [], subIssues: { total: 1, completed: 1 } });
    assert.strictEqual(at(flow([early]), 2).stage, 1);
});

test('flowNow: 作業のいまの様子。「続きます」と言えるのは、動いているとき（確かめる番も）だけ（#6327）', () => {
    const epic = { issue: 1, kind: 'EPIC', status: 'In Progress', agreed: true, labels: [] };
    const small = { issue: 1, kind: 'Issue', status: 'In Progress', labels: [] };
    for (const [name, it, want] of [
        ['作っている EPIC', epic, 'going'],
        ['分けるのを待つ EPIC', { ...epic, status: 'Sprint Backlog' }, 'going'],
        ['確かめる番の EPIC', { ...epic, aiStatus: 'Release Check', hitl: true }, 'going'],
        ['人間が止めた EPIC', { ...epic, hitl: true }, 'stopped'],
        ['しまった EPIC', { ...epic, status: 'Icebox' }, 'stopped'],
        ['設計待ちの EPIC', { ...epic, status: 'Backlog', agreed: false }, 'design'],
        ['設計に戻した EPIC', { ...epic, returned: 1 }, 'returned'],
        ['済んだ EPIC', { ...epic, status: 'Done', returned: 1 }, 'over'],
        ['マージずみで、閉じるのを待つ EPIC', { ...epic, epicCloseOffer: { pr: 9 } }, ''],
        ['マージずみだが、設計に戻して止めている EPIC', { ...epic, epicCloseOffer: { pr: 9 }, returned: 1 }, 'returned'],
        ['作っている小さなタスク', small, 'going'],
        ['確かめる番の小さなタスク', { ...small, status: 'Review', labels: ['🙋 HITL'] }, 'going'],
        ['人間が止めた小さなタスク', { ...small, labels: ['🙋 HITL'] }, 'stopped'],
        ['相談中の小さなタスク', { ...small, aiStatus: 'Discussing' }, 'stopped'],
        ['閉じた小さなタスク', { ...small, status: 'Close' }, 'over'],
    ]) assert.strictEqual(flowNow([it], 1), want, name);
    assert.strictEqual(flowNow([], 1, [{ issue: 1 }]), 'over');
    assert.strictEqual(flowNow([], 1, [{ issue: 2 }]), '');
    assert.strictEqual(flowNow(null, 1), '');
});
