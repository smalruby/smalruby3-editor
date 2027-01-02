'use strict';
/** aside.test.js — 「いまはやらない」の、用の見分けと片づけ（#6033・M10・D27・D28・D39）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { boardNeeds, asideKeys, putAside, pruneAside, LEARN_KEY } = require('../src/aside');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { deskModel } = require('../src/monitor-desk');
const { humanWaitRows } = require('../src/phases');

const T = Date.parse('2027-01-01T03:00:00Z');
const I = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'Issue', status: 'Sprint Backlog', hitl: true, labels: [], prs: [], parent: null, subIssues: { total: 0, completed: 0 }, ...o });
const review = (issue, pr, o) => I(issue, { status: 'Review', waitReason: 'review', prs: [{ number: pr, state: 'OPEN' }], ...o });
const epic = (issue, o = {}) => I(issue, { kind: 'EPIC', tracker: true, agreed: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', labels: ['🧭 tracking'], subIssues: { total: 2, completed: 0 }, ...o });
const release = (issue, o) => epic(issue, { aiStatus: 'Release Check', releasePageUrl: 'https://x.test', subIssues: { total: 2, completed: 2 }, ...o });
const ask = (issue, round, o = {}) => ({ issue, round, askedAt: new Date(T + round * 1000).toISOString(), status: 'open', questions: [{ id: 'q1', options: [] }], ...o });
const B = (items, o = {}) => ({ updatedAt: T, items, running: (o.running || []).map((issue) => ({ issue })), monitorQuestions: o.questions || [], humanWait: humanWaitRows(items, { running: o.running || [] }) });
const mark = (issue, at) => new Map([[issue, { state: 'done', at }]]);
/** before の用を外したあと、after の板で隠れたままか */
const stays = (key, before, after, xb = {}, xa = xb) => {
    const store = putAside({}, key, boardNeeds(before, xb)[key], T);
    return asideKeys(store, boardNeeds(after, xa)).includes(key);
};

test('作業机の「次の 1 件」「そのあと」に出る行には、どれも用がある（外せない行を作らない）', () => {
    const items = [I(1), review(2, 20), I(3, { status: 'Blocked' }), I(4, { aiStatus: 'Discussing', status: 'In Progress' }), I(5, { status: 'Backlog', lookDate: '2027-01-01' }),
        I(6, { kind: 'Task', status: 'Backlog' }), release(7), release(8, { releaseMerge: { pr: 80, round: 1 } }), epic(9), I(90, { parent: { number: 9 } }),
        epic(10, { hitl: false, epicCloseOffer: { pr: 100 } }), epic(11, { hitl: false, turn: { state: 'asking', at: T } }), epic(12, { hitl: false, turn: { state: 'designing', at: T, stale: true } }),
        release(13, { hitl: false, releaseHandover: { at: T, stale: true } }), I(14, { status: 'Blocked', labels: ['🖥 ホストで続ける'] }), I(15), I(16, { status: 'In Progress' }),
        I(17, { status: 'In Progress', aiStatus: 'Awaiting Continuation' }), I(18, { kind: 'EPIC', status: 'In Progress', aiStatus: 'Decomposing' }), review(19, 190, { prs: [{ number: 190, state: 'OPEN', mergeable: 'CONFLICTING' }] }),
        I(21, { status: 'Review', hitl: true, hitlAnswered: { kind: 'comment', face: 'issue' } }), epic(22), I(220, { parent: { number: 22 }, status: 'Blocked' }), epic(23, { subIssues: { total: 2, completed: 2 } }),
        release(24, { turn: { state: 'checking', at: T } })];
    const board = B(items, { questions: [ask(15, 1), ask(24, 1)] });
    const learn = { count: 3, action: { action: 'create', label: 'PR にする' } };
    const m = deskModel({ board, inbox: inboxModel(board, learn), forYou: forYouModel(board, {}), blocked: [], tasks: null, today: '2027-01-01' });
    const needs = boardNeeds(board, { learn: learn.action });
    const rows = [m.next, ...m.after];
    assert.ok(rows.length >= 20, String(rows.length));
    for (const r of rows) assert.ok((needs[r.issue == null ? LEARN_KEY : r.issue] || []).length, `#${r.issue} ${r.now}`);
});

test('優先度・日・待ちが変わっただけでは、外したまま（D28・D39）', () => {
    assert.ok(stays(1, B([I(1, { priority: 'P2' })]), B([I(1, { priority: 'P0' })])));
    assert.ok(stays(1, B([I(1, { status: 'Backlog', lookDate: '2027-01-01' })]), B([I(1, { status: 'Backlog', lookDate: '2027-02-01' })])));
    assert.ok(stays(1, B([I(1)]), B([I(1, { waiting: true, waitReason: 'waiting', waitingOn: [9], labels: ['⏳ waiting'] })])));
});

test('あとから PR がコンフリクトしたら、別の理由なので出し直す。解けて元の用が残るだけなら、外したまま（D5・D28・D39）', () => {
    const pr = (mergeable) => B([review(2, 20, { prs: [{ number: 20, state: 'OPEN', mergeable }] })]);
    const rel = (mergeable) => B([release(7, { prs: [{ number: 70, state: 'OPEN', mergeable }] })]);
    for (const [n, b] of [[2, pr], [7, rel]]) {
        assert.ok(!stays(n, b('MERGEABLE'), b('CONFLICTING')));
        assert.ok(stays(n, b('CONFLICTING'), b('CONFLICTING')));
        assert.ok(stays(n, b('CONFLICTING'), b('MERGEABLE')));
    }
    // GitHub が計算しなおしているあいだ（UNKNOWN）を「解けた」とみなすと、同じコンフリクトで何度も戻ってくる
    const after = (mergeable) => pruneAside(putAside({}, 2, boardNeeds(pr('CONFLICTING'))[2], T), pr(mergeable), boardNeeds(pr(mergeable)));
    assert.ok(asideKeys(after('UNKNOWN'), boardNeeds(pr('CONFLICTING'))).includes(2));
    assert.ok(!asideKeys(after('MERGEABLE'), boardNeeds(pr('CONFLICTING'))).includes(2), '一度解けてからまたコンフリクトしたら、新しい用');
});

test('小さなタスクのぶつかりは、AI が自分で直すあいだは出し直さず、直せなかった・Approve ずみで直さないときに出し直す（#6175）', () => {
    const b = (care, o = {}) => B([review(2, 20, { prs: [{ number: 20, state: 'OPEN', mergeable: 'CONFLICTING', ...o }], care: { pr: 20, ci: 'success', clash: true, fix: null, fixKind: 'conflict', ...care } })]);
    const before = b({ clash: false, fixKind: null }, { mergeable: 'MERGEABLE' });
    assert.ok(stays(2, before, b({})));
    assert.ok(!stays(2, before, b({ fix: 'failed' })));
    assert.ok(!stays(2, before, b({}, { review: 'APPROVED' })));
    assert.ok(stays(2, b({ fix: 'failed' }), b({ fix: 'failed' })));
});

test('質問が開いているあいだに AI が確かめ始めても、外した質問は出し直さない（D39）', () => {
    const q = { questions: [ask(7, 1)] };
    const before = B([release(7)], q);
    const checking = B([release(7, { turn: { state: 'checking', at: T + 1 } })], q);
    const store = pruneAside(putAside({}, 7, boardNeeds(before)[7], T), checking, boardNeeds(checking));
    assert.deepStrictEqual(asideKeys(store, boardNeeds(checking)), [7]);
    // 確かめが済んだら、次の回の確認として出す
    assert.deepStrictEqual(asideKeys(store, boardNeeds(before)), []);
});

test('次の質問・次の回の確認・次の回の案・次の段が来たら、出し直す（D28・D39）', () => {
    const q = (n) => B([I(1, { status: 'Blocked' })], { questions: [ask(1, n)] });
    assert.ok(stays(1, q(1), q(1)));
    assert.ok(!stays(1, q(1), q(2)));
    assert.ok(stays(1, q(1), B([I(1, { status: 'Blocked' })])), '外したときにもう出ていた用が残っているだけ');
    assert.ok(!stays(2, B([review(2, 20)]), B([I(2, { status: 'DoD', prs: [{ number: 20, state: 'OPEN' }] })])));
    assert.ok(!stays(2, B([review(2, 20)]), B([review(2, 21)])));
    // 見ていないあいだに AI が確かめ直した確認の回
    assert.ok(stays(7, B([release(7)]), B([release(7)]), { turnMarks: mark(7, T) }));
    assert.ok(!stays(7, B([release(7)]), B([release(7)]), { turnMarks: mark(7, T) }, { turnMarks: mark(7, T + 1) }));
    // 印が 1 つも無いときに外し、そのあと初めての確かめが済んだ（印が無いことは、読めていないこととは別）
    assert.ok(!stays(7, B([release(7)]), B([release(7)]), { marksRead: true }, { marksRead: true, turnMarks: mark(7, T) }));
    assert.ok(stays(7, B([release(7)]), B([release(7)]), { marksRead: true }, {}));
    assert.ok(!stays(7, B([release(7)]), B([release(7, { releaseMerge: { pr: 70, round: 1 } })])));
    const tasks = (run, state = 'waiting') => ({ tasks: { issues: [{ issue: 6, state, run }] } });
    const t = B([I(6, { kind: 'Task', status: 'Backlog' })]);
    assert.ok(stays(6, t, t, tasks(1)));
    assert.ok(!stays(6, t, t, tasks(1), tasks(2)));
    const learn = (action, n) => ({ learn: { action, number: n } });
    assert.ok(stays(LEARN_KEY, t, t, learn('create')));
    assert.ok(!stays(LEARN_KEY, t, t, learn('create'), learn('merge', 5)));
});

test('任せる前の EPIC は、返事を待つ子が増えたら出し直す。EPIC と子は別々に外す', () => {
    const a = I(90, { parent: { number: 9 } });
    const b = I(91, { parent: { number: 9 } });
    assert.ok(stays(9, B([epic(9), a]), B([epic(9), a])));
    assert.ok(!stays(9, B([epic(9), a]), B([epic(9), a, b])));
    const d = B([release(7), I(70, { parent: { number: 7 }, status: 'Blocked' })]);
    assert.deepStrictEqual(asideKeys(putAside({}, 70, boardNeeds(d)[70], T), boardNeeds(d)), [70]);
});

test('ホストですること: 引き取って進めるあいだは用が無く、確かめ待ち・止まりになったら出し直す', () => {
    const h = (state, o = {}) => B([I(14, { status: 'Blocked', labels: ['🖥 ホストで続ける'], host: { kind: 'outside', state, at: T, movedAt: T, ...o } })]);
    assert.ok(stays(14, h('stopped'), h('stopped')));
    assert.ok(stays(14, h('stopped'), h('stopped', { at: T + 5000 })), '止まった時刻の読み方が少しずれても同じ用');
    assert.ok(stays(14, h('stopped'), h('stopped', { at: 0 })), '読めていないあいだ');
    assert.ok(!stays(14, h('stopped'), h('stopped', { at: T + 3_600_000 })));
    assert.ok(!stays(14, h('stopped'), h('review', { pr: 5 })));
    assert.deepStrictEqual(boardNeeds(h('working'))[14], []);
});

test('再起動した直後に、タスクの控えや印がまだ無くても、急に出さない', () => {
    const t = B([I(6, { kind: 'Task', status: 'Backlog' })]);
    assert.ok(stays(6, t, t, { tasks: { issues: [{ issue: 6, state: 'asked', run: 3 }] } }, { tasks: { issues: [], issuesReady: false } }));
    assert.ok(stays(7, B([release(7)]), B([release(7)]), { turnMarks: mark(7, T) }, {}));
    // 板を読めても、印のコメントが「更新の新しい 10 件」の外に出ていると見つからない
    const r = B([release(7)]);
    const store = putAside({}, 7, boardNeeds(r, { marksRead: true, turnMarks: mark(7, T) })[7], T);
    const lost = boardNeeds(r, { marksRead: true });
    assert.deepStrictEqual(asideKeys(pruneAside(store, r, lost), lost), [7]);
});

test('片づけ: 済んだ用・閉じたものの記録は消し、worker が走っているあいだと、時刻の分からないものは残す', () => {
    const before = B([review(2, 20), I(3)], { questions: [ask(3, 1)] });
    const n = boardNeeds(before);
    const store = putAside(putAside({}, 2, n[2], T), 3, n[3], T);
    const prune = (b, x) => pruneAside(store, b, boardNeeds(b, x));
    assert.strictEqual(prune(before), store, '変わらなければ同じもの');
    assert.deepStrictEqual(Object.keys(prune(B([review(2, 20)], { questions: [ask(3, 1)] }))), ['2']);
    assert.deepStrictEqual(Object.keys(prune(B([review(2, 20, { status: 'Icebox' }), I(3)]))), ['3']);
    assert.deepStrictEqual(prune(B([review(2, 20), I(3)]))[3].needs, ['go'], '答えた質問だけを除く');
    assert.deepStrictEqual(Object.keys(prune(B([review(2, 20, { hitl: false }), I(3, { hitl: false })], { running: [2] }))), ['2']);
    // 一度済んでから同じ段がまた来たら、新しい用
    const gone = prune(B([review(2, 20, { hitl: false }), I(3)]));
    assert.ok(!asideKeys(gone, n).includes(2));
    const push = B([I(5, { status: 'Blocked', host: { kind: 'push', state: 'stopped', at: T, movedAt: T } })]);
    const s5 = putAside({}, 5, boardNeeds(push)[5], T);
    const unread = B([I(5, { status: 'Blocked', host: null })]);
    assert.ok(asideKeys(pruneAside(s5, unread, boardNeeds(unread)), boardNeeds(push)).includes(5), 'ホストの様子を読めなかっただけでは消さない');
});
