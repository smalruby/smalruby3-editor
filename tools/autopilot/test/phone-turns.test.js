'use strict';
/** iPhone の番の一覧・質問・確認の画面の判断（#6127・J5・J6・D21）。番の並びと数は、モニターの作業机と同じ関数で決める。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { phoneTurns, phoneAnswer, phoneMergeLink, sharedScript } = require('../phone-gate/turns');
const { deskModel } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { DOORS } = require('../phone-gate/allow');

const REPO = 'https://github.com/o/r';
const NOW = { today: '2027-01-02', now: Date.parse('2027-01-02T03:00:00Z') };
const it = (issue, o = {}) => ({ issue, title: `題 ${issue}`, url: `${REPO}/issues/${issue}`, status: 'In Progress', hitl: true, labels: [], prs: [], ...o });
const ask = (issue, o = {}) => ({ issue, round: 1, status: 'open', questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' }], ...o });
const epic = (issue, o = {}) => it(issue, { kind: 'EPIC', aiStatus: 'Release Check', labels: ['🧭 tracking'], subIssues: { total: 2, completed: 2 }, releasePageUrl: 'https://claude.ai/x',
    prs: [{ number: 90, state: 'OPEN', head: 'abcdef1234', url: `${REPO}/pull/90` }], ...o });
const BOARD = {
    updatedAt: 1,
    items: [
        it(5, { status: 'Blocked', priority: 'P0' }), it(6, { status: 'Blocked' }), epic(7), epic(8, { releaseMerge: { pr: 90, head: 'abcdef1234' } }),
        it(9, { status: 'Review', prs: [{ number: 91, state: 'OPEN', url: `${REPO}/pull/91` }] }), it(10, { status: 'Sprint Backlog', delegate: { ok: true, nextPhase: 'implement' } }),
        it(11, { labels: ['🖥 ホストで続ける'], status: 'Blocked' }), it(12, { status: 'Blocked' }), it(13, { status: 'In Progress', hitl: false }),
    ],
    monitorQuestions: [ask(5), ask(6, { assist: { kind: 'host', what: 'Mac で動かす' } }), ask(12, { assist: { kind: 'human', what: '音を聞く' } })],
    aside: [],
    desk: { learn: { count: 3, action: { action: 'create', label: '規則に足す' } }, tasks: { issues: [] }, blocked: [{ issue: 13 }] },
};
const byIssue = (m) => Object.fromEntries(m.rows.map((r) => [r.issue, r]));

test('番の並びと数は、モニターの作業机と同じ（2 つめの数え方を作らない・J5）', () => {
    const { learn, tasks, blocked } = BOARD.desk;
    const desk = deskModel({ board: BOARD, inbox: inboxModel(BOARD, learn), forYou: forYouModel(BOARD, { now: NOW.now }), blocked, tasks, today: NOW.today, aside: [] });
    const m = phoneTurns(BOARD, NOW);
    assert.equal(m.count, desk.total);
    assert.equal(m.rows.length, desk.total, '数と行が合う');
    assert.deepEqual(m.rows.slice(0, -1).map((r) => r.issue), [desk.next, ...desk.after].map((r) => r.issue));
    assert.equal(m.rows[0].issue, 5, '優先度の高いものが先');
    assert.equal(phoneTurns({ ...BOARD, aside: [5] }, NOW).count, desk.total - 1, 'いまはやらないは数えない');
    assert.deepEqual(phoneTurns({ items: [] }, NOW), { count: 0, rows: [] }, '前の daemon の板でも落ちない');
});

test('行ごとに、どこで進めるかが決まる。ホストの作業・学び・止まった作業は、Mac でする（J6）', () => {
    const r = byIssue(phoneTurns(BOARD, NOW));
    const shape = (x) => [x.go, x.title, x.url || ''];
    assert.deepEqual(shape(r[5]), ['ask', '質問が 1 つあります', '']);
    assert.deepEqual(shape(r[7]), ['look', '画面を確かめる', '']);
    assert.deepEqual(shape(r[8]), ['link', 'マージを待っています', `${REPO}/pull/90`]);
    assert.equal(r[8].look, true, '［まだ出さない］を書けるように、確認の画面も開ける');
    assert.match(r[8].sub, /Approve とマージは、GitHub で人間が行います/);
    assert.deepEqual(shape(r[9]), ['link', 'マージを待っています', `${REPO}/pull/91`]);
    assert.deepEqual(shape(r[10]), ['link', '返事を待っています', `${REPO}/issues/10`]);
    assert.match(r[10].sub, /🙋 を外す/);
    assert.deepEqual(shape(r[12]), ['ask', '手伝ってほしいことがあります', '']);
    for (const n of [6, 11, 13, null]) assert.equal(r[n].go, 'mac', `${n} は Mac でする`);
    assert.match(r[6].title, /ホストの作業/);
});

test('リンクは https だけ。GitHub でないものは、そう分かる名前にする', () => {
    const at = (url) => byIssue(phoneTurns({ items: [it(1, { kind: 'EPIC', turn: { state: 'asking', url } })] }, NOW))[1];
    assert.equal(at('https://claude.ai/p').label, '開く');
    assert.equal(at('https://github.com.evil.example/x').label, '開く');
    assert.equal(at('javascript:alert(1)').go, 'mac');
});

test('マージ待ちのあとで PR が変わっていたら、リンクを出さない', () => {
    const merge = (head) => epic(8, { releaseMerge: { pr: 90, head } });
    assert.deepEqual([phoneMergeLink(merge('abcdef1')).ok, phoneMergeLink(merge('abcdef1')).link], [true, `${REPO}/pull/90`]);
    assert.equal(phoneMergeLink(merge('1234567')).ok, false);
    assert.equal(phoneMergeLink(null).ok, false);
    assert.equal(byIssue(phoneTurns({ items: [merge('1234567')] }, NOW))[8].go, 'mac');
});

test('選ぶものがある質問は、選ぶまで送れない。言葉だけの質問は、言葉があれば送れる（D21）', () => {
    const e = { questions: [ask(1).questions[0], { id: 'q2', text: '言葉だけ', options: [] }] };
    const no = (picks, notes) => assert.equal(phoneAnswer(e, picks, notes).ok, false);
    no({}, {});
    no({}, { q1: '言葉だけ書いた', q2: 'x' });
    no({ q1: 'a' }, {});
    no({ q1: 'a' }, { q2: '  ' });
    no({ q1: '無い選択肢' }, { q2: 'x' });
    assert.deepEqual(phoneAnswer(e, { q1: 'b' }, { q1: ' 急がない ', q2: 'x' }), { ok: true, answers: [{ q: 'q1', key: 'b', note: '急がない' }, { q: 'q2', key: null, note: 'x' }] });
    assert.equal(phoneAnswer({ questions: [] }, {}, {}).ok, false);
});

test('ページに渡すスクリプトは、単独で動き、同じ結果になる', () => {
    const ctx = vm.createContext({});
    vm.runInContext(`'use strict';\n${sharedScript()}`, ctx);
    const got = vm.runInContext(`JSON.stringify(phoneTurns(${JSON.stringify(BOARD)}, ${JSON.stringify(NOW)}))`, ctx);
    assert.deepEqual(JSON.parse(got), JSON.parse(JSON.stringify(phoneTurns(BOARD, NOW))));
});

test('iPhone のページが使う口は、通す一覧にあるものだけ。止める・割りこむ・記録の操作は無い（J6）', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'phone-gate', 'web', 'desk.js'), 'utf8');
    const doors = [...page.matchAll(/'((?:GET|POST) \/[a-z/-]+)'/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(doors)].sort(), Object.keys(DOORS).sort());
});

test('確認の画面の枠は、自分の名前を残さない。残すと、あとから書きこむ中身の同じ名前とぶつかって、画面が出ない（#6127）', () => {
    const html = fs.readFileSync(path.join(__dirname, '../phone-gate/web/view-frame.html'), 'utf8');
    const code = /<script>([\s\S]*)<\/script>\s*<\/html>/.exec(html)[1];
    const window = { addEventListener() {}, parent: { postMessage() {} } };
    const page = vm.createContext({ window, setInterval: () => 1, clearInterval() {} });
    vm.runInContext(code, page);
    vm.runInContext('const asking = 1, ask = 2, extra = 3, shotLoader = 4;', page);
});
