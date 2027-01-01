'use strict';
/** monitor-finished.test.js — 本番待ち・済み・前に済んだものの出し方と、「小さなタスクのいま」（#6031・M6・M14）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { finishedView, smallModel } = require('../src/monitor-finished');
const { flowModel } = require('../src/monitor-flow');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { deskModel } = require('../src/monitor-desk');
const { humanWaitRows } = require('../src/phases');

const at = (d, h = 20, m = 48) => new Date(2027, 0, d, h, m).getTime();
const fin = (issue, o = {}) => ({ issue, title: `済 ${issue}`, url: null, size: 'small', priority: null, pr: 90, mergedAt: at(1, 9), doneAt: null, toProd: true, seenOn: null, ...o });
const I = (issue, o = {}) => ({ issue, title: `小 ${issue}`, kind: 'Issue', status: 'In Progress', hitl: false, labels: [], prs: [], parent: null, ...o });

test('マージ → 本番待ち → 済み（見た日の終わりまで）→ 次の日から 7 日たたむ → 消える（D3・D10・D53）', () => {
    const v = (o, today) => finishedView(fin(1, o), today);
    assert.deepStrictEqual(v({}, '2027-01-01'), { state: 'waiting', now: '本番へ出るのを待っています' });
    const done = { doneAt: at(1) };
    assert.deepStrictEqual(v(done, '2027-01-01'), { state: 'done', now: '本番に出ました（きょう 20:48）' });
    // 夜中に出て、次の日に初めて開いても、1 度は見える
    assert.deepStrictEqual(v(done, '2027-01-02'), { state: 'done', now: '本番に出ました（1/1 20:48）' });
    assert.strictEqual(v({ ...done, seenOn: '2027-01-02' }, '2027-01-02').state, 'done');
    const seen = { ...done, seenOn: '2027-01-01' };
    assert.strictEqual(v(seen, '2027-01-01').state, 'done');
    assert.strictEqual(v(seen, '2027-01-02').state, 'past');
    assert.strictEqual(v(seen, '2027-01-08').state, 'past');
    assert.strictEqual(v(seen, '2027-01-09').state, 'gone');
    assert.strictEqual(v({ doneAt: at(1, 9, 5), toProd: false }, '2027-01-01').now, 'マージしました（きょう 9:05）。本番へは出ない変更です');
});

function models(items, o = {}) {
    const running = (o.running || []).map((issue) => ({ issue }));
    const board = { items, running, humanWait: humanWaitRows(items, { running: o.running || [] }), monitorQuestions: o.questions || [], designOrder: { numbers: [] }, finished: o.finished || [] };
    const inbox = inboxModel(board, null);
    const desk = deskModel({ board, inbox, forYou: forYouModel(board, {}), blocked: o.blocked || [], tasks: o.tasks, today: '2027-01-01', query: o.query, aside: o.aside });
    return { board, desk, small: smallModel({ board, desk, blocked: o.blocked || [], today: '2027-01-01', query: o.query }) };
}
const list = (s) => s.rows.map((r) => [r.issue, r.who, r.now]);

test('小さなタスクのいま: AI の番・待ち・本番待ち・済みを出す。人間の番・EPIC・子・タスク・置いたものは出さない（M14・D36・D52）', () => {
    const items = [
        I(1), I(2, { waiting: true, waitReason: 'waiting', waitingOn: [1] }), I(3, { status: 'Sprint Backlog' }), I(4, { status: 'Review', hitl: true, waitReason: 'review', prs: [{ number: 9, state: 'OPEN' }] }),
        I(5, { kind: 'EPIC', agreed: true }), I(6, { parent: { number: 5 } }), I(7, { kind: 'Task' }), I(8, { status: 'Backlog' }), I(9, { status: 'Backlog', hitl: true }),
        I(10, { status: 'Icebox' }), I(11, { labels: ['🖥 ホストで続ける'] }), I(12), I(13), I(14, { aiStatus: 'Self-Reviewing' }), I(15, { labels: ['🚀 after-release'], status: 'Backlog', hitl: true }),
    ];
    const m = models(items, { running: [1], blocked: [{ key: 'k', issue: 12 }], questions: [{ issue: 13, status: 'answered', questions: [] }],
        finished: [fin(30), fin(31, { doneAt: at(1) }), fin(32, { size: 'epic' }), fin(33, { doneAt: at(1) - 86400000 * 2, seenOn: '2026-12-30' })] });
    assert.deepStrictEqual(list(m.small), [
        [1, 'ai', 'AI が作業中'], [3, 'ai', 'AI が始める順番を待っています'], [13, 'ai', 'AI が答えを読んでいます'], [14, 'ai', 'AI がレビューしています'],
        [2, 'wait', '#1 のあと'], [30, 'wait', '本番へ出るのを待っています'], [31, 'done', '本番に出ました（きょう 20:48）']]);
    // リリースのあとの人間の作業は「まだ出さない作業」だけに出る
    assert.ok(m.desk.notYet.some((r) => r.issue === 15));
});

test('「人間の番ではない」に出ていた小さなタスクは、こちらに移して 2 回出さない。ほかは残す', () => {
    const m = models([I(1, { hitl: true, waiting: true, waitReason: 'waiting', waitingOn: [2] }), I(2), I(7, { kind: 'Task', hitl: true, waiting: true, waitReason: 'waiting' })], {});
    const before = m.desk.idle.map((r) => r.issue);
    assert.ok(before.includes(1));
    assert.ok(m.small.rows.some((r) => r.issue === 1));
    assert.deepStrictEqual(m.small.idle.map((r) => r.issue), before.filter((n) => n !== 1));
});

test('探す文字で絞る。開き直して板に戻ったものは、済みを出さない（D25）', () => {
    assert.deepStrictEqual(list(models([I(1), I(2)], { query: '#2', finished: [fin(30)] }).small).map((r) => r[0]), [2]);
    assert.deepStrictEqual(list(models([I(30)], { finished: [fin(30, { doneAt: at(1) })] }).small).map((r) => r[1]), ['ai']);
});

test('流れ: マージした EPIC はリリースの段に出て、次の日からは小さなタスクと一緒に「前に済んだもの」に入る（D10・D52）', () => {
    const past = { doneAt: at(1) - 86400000, seenOn: '2026-12-31' };
    const { board, desk } = models([], { finished: [fin(1, { size: 'epic' }), fin(2, { size: 'epic', doneAt: at(1) }), fin(3, { size: 'epic', ...past }), fin(4, past), fin(5)] });
    const m = flowModel({ board, desk, blocked: [], today: '2027-01-01' });
    const r = m.stages[3];
    assert.deepStrictEqual(r.on.map((c) => [c.issue, c.who]), [[2, 'done']]);
    assert.deepStrictEqual(r.wait.map((c) => [c.issue, c.now]), [[1, '本番へ出るのを待っています']]);
    assert.strictEqual(r.count, 2);
    assert.deepStrictEqual(m.past.map((c) => c.issue), [3, 4]);
});

test('「いまはやらない」に外した小さなタスクを、「小さなタスクのいま」に重ねない（#6033）', () => {
    const items = [I(1, { status: 'Review', hitl: true, waitReason: 'review', prs: [{ number: 9, state: 'OPEN' }] }), I(2)];
    assert.deepStrictEqual(models(items, { aside: [1] }).small.rows.map((r) => r.issue), [2]);
});
