'use strict';
/** monitor-board.test.js — 表の「いま」と絞り込みが、作業机・流れと同じ番になる（#6060）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { boardTurns, BOARD_CLIENT_FNS } = require('../src/monitor-board');
const { boardRows, inboxModel } = require('../src/monitor-inbox');
const { flowModel } = require('../src/monitor-flow');
const { deskModel } = require('../src/monitor-desk');
const { forYouModel } = require('../src/human-action');
const { designBlocks } = require('../src/epic-design-gate');
const { humanWaitRows } = require('../src/phases');
const { groupItemsByEpic } = require('../src/epic-summary');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptsOf } = require('./helpers/page-script');

const TODAY = '2027-01-01';
const PAGE = 'https://x.test/confirm';
const E = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', tracker: true, agreed: true, hitl: true,
    labels: ['🧭 tracking'], prs: [], subIssues: { total: 4, completed: 4 }, releasePageUrl: PAGE, ...o });
const building = (issue, o = {}) => E(issue, { aiStatus: 'EPIC Decomposed', subIssues: { total: 4, completed: 1 }, releasePageUrl: null, ...o });
const waiting = (issue, o = {}) => E(issue, { status: 'Backlog', aiStatus: null, tracker: false, agreed: false, labels: [], subIssues: { total: 0, completed: 0 }, releasePageUrl: null, ...o });
const K = (issue, parent, o = {}) => ({ issue, title: `子 ${issue}`, kind: 'Issue', status: 'In Progress', hitl: false, parent: parent ? { number: parent } : null, labels: [], prs: [], ...o });
const review = (issue, parent, o = {}) => K(issue, parent, { status: 'Review', hitl: true, waitReason: 'review', prs: [{ number: issue + 100, state: 'OPEN' }], ...o });
const hand = (issue, o = {}) => K(issue, null, { status: 'Backlog', hitl: true, waitReason: 'hand', ...o });
const turn = (state, o = {}) => ({ state, at: 1, stale: false, url: null, note: null, pr: null, ...o });

/** 1 つの板から、作業机・流れ・表を作る */
function show(items, o = {}) {
    const blocks = designBlocks(items);
    const its = items.map((it) => ({ ...it, designBlock: blocks[it.issue] || null }));
    const running = (o.running || []).map((issue) => ({ issue, phase: 'implement', since: 0 }));
    const board = { items: its, running, humanWait: humanWaitRows(its, { running: o.running || [] }), monitorQuestions: o.questions || [], designOrder: { numbers: [] } };
    board.epicGroups = groupItemsByEpic(its, { running, now: 0 });
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), blocked: o.blocked || [], today: TODAY, aside: o.aside });
    const flow = flowModel({ board, desk, blocked: o.blocked || [], today: TODAY });
    const turns = boardTurns({ board, desk, blocked: o.blocked || [], today: TODAY });
    const rows = (filter) => boardRows(board.epicGroups, its, { filter: filter || 'all', running: o.running || [], open: board.epicGroups.map((g) => String(g.key)), turns });
    const list = (filter) => rows(filter).filter((r) => (r.type === 'epic' ? r.epicItem : r.item)).map((r) => (r.type === 'epic' ? r.epicItem : r.item).issue);
    const sem = (n) => rows().find((r) => (r.type === 'epic' ? r.epicItem : r.item || {})?.issue === n).sem;
    return { board, desk, turns, rows, list, sem,
        card: (n) => flow.stages.flatMap((s) => s.on.concat(s.wait)).find((c) => c.issue === n),
        deskRows: [desk.next].concat(desk.after).filter(Boolean).map((r) => r.issue) };
}
const WHO = { human: 'human', stop: 'human', ai: 'ai', idle: 'wait' };
/** 表の番と言葉が、流れのカードと同じ */
const same = (m, n) => {
    assert.strictEqual(WHO[m.sem(n).key], m.card(n).who);
    assert.strictEqual(m.sem(n).now, m.card(n).now);
};

test('設計の順番を待つ EPIC は、表でも「待ち」。人間の番で絞ると出ない', () => {
    // 子が全部済んで Backlog に戻したもの・まだ分けていないもの
    const m = show([waiting(1), E(2, { status: 'Backlog', agreed: false })]);
    for (const n of [1, 2]) { same(m, n); assert.strictEqual(m.sem(n).key, 'idle'); }
    assert.deepStrictEqual([m.deskRows, m.list('human')], [[], []]);
});

test('受け入れ確認で AI が確かめ中・直し中の EPIC は、表でも AI の番', () => {
    const m = show([E(1, { turn: turn('checking') }), E(2, { turn: turn('fixing', { pr: 9 }) })]);
    for (const n of [1, 2]) { same(m, n); assert.strictEqual(m.sem(n).key, 'ai'); }
    assert.deepStrictEqual([m.list('human'), m.list('ai')], [[], [1, 2]]);
});

test('答えを渡したあとは AI の番。読み取りが止まっているかもしれないときは人間の番', () => {
    const at = Date.UTC(2027, 0, 1);
    const m = show([E(1, { hitl: false, releaseHandover: { at, read: 'done' } }), E(2, { hitl: false, releaseHandover: { at, stale: true } })]);
    for (const n of [1, 2]) same(m, n);
    assert.strictEqual(m.sem(1).now, 'AI が答えを読んでいます');
    assert.deepStrictEqual([m.list('human'), m.deskRows], [[2], [2]]);
});

test('日が来ていない・日を決めていない人間の作業は「まだ出さない作業」。日が来たら人間の番', () => {
    const m = show([hand(1, { lookDate: '2027-02-01' }), hand(2), hand(3, { lookDate: TODAY })]);
    assert.deepStrictEqual([1, 2, 3].map((n) => m.sem(n).key), ['idle', 'idle', 'human']);
    assert.deepStrictEqual([m.sem(1).label, m.sem(1).now, m.sem(2).now], ['まだ出さない作業', '2/1 になったら出る', '日を決めていない']);
    assert.deepStrictEqual([m.list('human'), m.deskRows], [[3], [3]]);
    // 日を先へ変えたあとで「いまはやらない」に外してあっても同じ
    assert.strictEqual(show([hand(1, { lookDate: '2027-02-01' })], { aside: [1] }).sem(1).key, 'idle');
});

test('人間の番の絞り込みは、作業机の行と、その行が指す子・親の EPIC だけ', () => {
    const q = [{ issue: 31, status: 'open', questions: [{ id: 'q', text: 'x', options: [] }] }, { issue: 50, status: 'answered', questions: [] }];
    const m = show([building(2), review(21, 2), K(22, 2), building(3), K(31, 3, { hitl: true }), building(4, { agreed: false }),
        K(41, 4, { status: 'Sprint Backlog', hitl: true, waitReason: 'go' }), building(5, { waitReason: 'epic' }), K(50, null), review(60, null)],
    { questions: q });
    assert.deepStrictEqual(m.deskRows.slice().sort(), [21, 31, 60]);
    assert.deepStrictEqual(m.list('human').sort((a, b) => a - b), [2, 3, 21, 31, 60]);
    for (const n of [2, 3, 4, 5]) same(m, n);
    assert.strictEqual(m.sem(50).now, 'AI が答えを読んでいます');
    assert.strictEqual(m.sem(41).label, '設計待ち');
});

test('任せる前の EPIC にまとめた子は、表でも人間の番（作業机の行は EPIC の 1 つ）', () => {
    const m = show([building(7, { waitReason: 'epic' }), K(8, 7, { status: 'Sprint Backlog', hitl: true, waitReason: 'go' })]);
    assert.deepStrictEqual([m.deskRows, m.list('human')], [[7], [7, 8]]);
    same(m, 7);
});

test('「いまはやらない」に外しても人間の番のまま（D40）。返事待ちの worker は、動いていても人間の番', () => {
    const m = show([building(2), review(21, 2), building(3), K(31, 3)], { aside: [21], running: [31], blocked: [{ key: 'a', issue: 31 }] });
    assert.deepStrictEqual([m.sem(21).key, m.sem(31).key], ['human', 'human']);
    for (const n of [2, 3]) same(m, n);
});

test('止まった Issue は「止まった」のまま。その EPIC も止まったで出る', () => {
    const m = show([building(2), K(21, 2, { status: 'Blocked', hitl: true, waitReason: 'blocked' })]);
    assert.deepStrictEqual([m.sem(2).key, m.sem(21).key, m.list('stop')], ['stop', 'stop', [2, 21]]);
    same(m, 2);
});

test('子が人間の番でも、ほかの子の worker が動いていれば、閉じた EPIC の行は光る（#3531）', () => {
    const m = show([building(2), review(21, 2), K(22, 2)], { running: [22] });
    const closed = boardRows(m.board.epicGroups, m.board.items, { running: [22], turns: m.turns })[0];
    assert.deepStrictEqual([closed.sem.key, closed.aiRun], ['human', true]);
    // 動いている worker の無い入れ子の EPIC は、AI の番でも光らせない
    const nest = show([building(2), building(3, { parent: { number: 2 } })]);
    assert.strictEqual(boardRows(nest.board.epicGroups, nest.board.items, { turns: nest.turns }).some((r) => r.aiRun), false);
});

test('EPIC でない親の行も、親が人間の番なら人間の番。子の worker が動いていても「AI が作業中」にしない', () => {
    const m = show([review(7, null), K(8, 7)], { running: [8] });
    const head = m.rows().find((r) => r.type === 'epic' && r.group.epic === 7);
    assert.deepStrictEqual([m.deskRows, head.sem.key], [[7], 'human']);
    // 親が人間の番でなければ、いままでどおり中の Issue から決める
    const k = show([K(7, null), K(8, 7)], { running: [8] });
    assert.strictEqual(k.rows().find((r) => r.type === 'epic' && r.group.epic === 7).sem.key, 'ai');
});

test('ブラウザへ埋め込んだ関数だけで動く。表は探す欄で絞る前の作業机を見る', () => {
    assert.ok(BOARD_CLIENT_FNS.includes(boardTurns));
    const script = scriptsOf(MONITOR_HTML).join('\n');
    assert.ok(script.includes('function boardTurns('));
    assert.match(script, /turns = boardTurns\(\{ board: d, desk: lastDeskAll,/);
    const fns = MONITOR_HTML.match(/\nfunction boardTurns\([\s\S]*?\n\}\n/)[0];
    assert.doesNotThrow(() => new vm.Script(fns));
});
