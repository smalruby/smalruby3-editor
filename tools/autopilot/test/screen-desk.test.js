'use strict';
// 小さな PR の、作業机と「小さなタスクのいま」の行（#6118・EPIC #6034 の C1）。
const { test } = require('node:test');
const assert = require('node:assert');
const { humanAction, forYouModel } = require('../src/human-action');
const { smallModel } = require('../src/monitor-finished');
const { attachSorts } = require('../src/screen-sort-io');
const { boardNeeds } = require('../src/aside');
const { MONITOR_HTML } = require('../src/monitor');
const { inboxModel, boardNow } = require('../src/monitor-inbox');
const { deskModel } = require('../src/monitor-desk');
const { boardTurns } = require('../src/monitor-board');
const { planShot, SHOOT } = require('../src/screen-sort');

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

test('コンフリクトしていても画面は見られ、行にそう書く。小さなタスクでない行は、解消が先', () => {
    const prs = [{ number: 9, state: 'OPEN', base: 'develop', mergeable: 'CONFLICTING' }];
    const care = { pr: 9, ci: 'success', clash: true, fix: null, fixKind: 'conflict' };
    const a = humanAction(item({ prs, care }), {});
    assert.deepStrictEqual([a.act, a.why], ['screen', 'develop とぶつかっています。AI が直します']);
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

/** 表の「いま」に出る文（出し方ごと）。モニターのスクリプトの humanTodo をそのまま動かす（boardTurns の値だけを見ると、札の言葉に負けているのに気づけない・#6238） */
const HUMAN_TODO = MONITOR_HTML.match(/\nfunction humanTodo\([\s\S]*?\n\}\n/)[0];
const cell = (lastInbox, turn, mode) => boardNow({ human: new Function('lastInbox', `${HUMAN_TODO}; return humanTodo;`)(lastInbox)(7, turn), status: 'Review' }, mode).text;
const BEFORE_LOOK = '人間: 画面の確認の前で止まっている';

/** 作業机の次の 1 件と、表の「いま」（turn は番、cells は出し方「自動」「人間待ち」で出る文） */
const shown = (o = {}, more = [], board = {}) => {
    const d = { items: [item({ title: 't', status: 'Review', ...o }), ...more], running: [], monitorQuestions: [], ...board };
    const inbox = inboxModel(d, null);
    const desk = deskModel({ board: d, inbox, forYou: forYouModel(d, {}), blocked: [], tasks: null, today: '2027-01-01', query: '' });
    const turn = boardTurns({ board: d, desk, blocked: [], today: '2027-01-01' })[7];
    return { row: desk.next, count: desk.count, turn, cells: ['auto', 'wait'].map((m) => cell(inbox, turn, m)) };
};
const UNSEEN = { ...SORT, shot: null };

test('#6215: 画面を見る前に止まった PR は、作業机でも表でも Approve を頼まない。人間の番のまま', () => {
    // 撮る前と、同じ版の絵を見て［気になる］と答えたあとに相談で止まったもの
    for (const screenSort of [UNSEEN, { ...SORT, check: { state: 'open' } }]) {
        const { row, count, turn } = shown({ screenSort });
        assert.doesNotMatch(row.now + turn.now, /Approve/);
        assert.match(row.now, /画面の確認はまだ/);
        assert.match(row.w.happens, /画面の確認は、このあと/);
        assert.deepStrictEqual([row.button, row.w.act, row.tag.label, count], ['PR を見る', 'open', '確かめる', 1]);
        assert.deepStrictEqual([turn.human, turn.now], [true, '画面の確認の前で止まっている']);
    }
    assert.deepStrictEqual(boardNeeds({ items: [item({ status: 'Review', screenSort: UNSEEN })], running: [], humanWait: [] })[7], ['review#9'], '「いまはやらない」の鍵は変わらない');
});

test('#6215: ai・none・分けの無い PR・EPIC の子・全部［よい］のあとの行は、1 字も変わらない', () => {
    const epic = { issue: 6, title: 'e', kind: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, agreed: true, hitl: false, labels: ['🧭 tracking'], prs: [], subIssues: { total: 2, completed: 0 } };
    const cases = [[{ screenSort: null }], [{ screenSort: { ...UNSEEN, kind: 'ai' } }], [{ screenSort: { ...UNSEEN, kind: 'none' } }],
        [{ screenSort: null, parent: { number: 6 } }, [epic]], [{ screenSort: { ...SORT, check: { state: 'ok' } } }]];
    for (const [o, more] of cases) {
        const { row, turn } = shown(o, more);
        assert.deepStrictEqual([row.issue, row.now, row.w.state, row.w.happens, turn.now],
            [7, 'PR #9 の Approve 待ち', 'PR #9 があなたのレビュー待ち', 'PR #9 を開く。OK なら 🙋 を外すと AI が先へ進む', 'Approve 待ち'], JSON.stringify(o));
    }
});

test('#6215: 質問・コンフリクト・答えたあとの行が先。答えて直ると、撮る段 → ［画面を見る］へ進む', () => {
    const at = (o, ctx = {}) => humanAction(item({ status: 'Review', screenSort: UNSEEN, ...o }), ctx);
    assert.strictEqual(at({}, { questions: [7] }).kind, 'answer');
    assert.strictEqual(at({ prs: [{ number: 9, state: 'OPEN', mergeable: 'CONFLICTING' }] }).act, 'resolve');
    assert.strictEqual(at({ hitlAnswered: { kind: 'comment', face: 'pr' } }).reminder, true);
    const next = planShot({ intents: [{ field: 'Status', value: 'Review' }], hitl: true, sort: { kind: 'human', shot: null, head: 'bbbbbbb' }, result: { phase: 'address-review', signal: 'done', mustCount: 0 } });
    assert.deepStrictEqual(next, { intents: SHOOT, hitl: false });
    assert.deepStrictEqual(act({}), ['screen', '画面を見る']);
});

test('#6215: 答えたあと 🙋 が残った行と、全部［よい］のあとで版が進んだ行も、表で Approve を頼まない', () => {
    const answered = { screenSort: UNSEEN, hitlAnswered: { kind: 'comment', face: 'pr' } };
    for (const o of [answered, { ...answered, delegate: { ok: true, nextPhase: 'address-review' } }]) {
        const { row, turn } = shown(o);
        assert.match(row.now, /^答えたあと 🙋 が付いたまま/); // 作業机の行は、いままでどおり
        assert.strictEqual(turn.now, '画面の確認の前で止まっている');
    }
    // 見た版より PR が進んでいる（コンフリクトの解消など）。いまの版の画面は、まだ見ていない（D16）
    const moved = shown({ screenSort: { ...SORT, shot: 'aaaaaaa', check: { state: 'ok' } } });
    assert.match(moved.row.now, /画面の確認はまだ/);
    assert.strictEqual(moved.turn.now, '画面の確認の前で止まっている');
    // 分けの無い PR の、答えたあとの行は変えない
    assert.strictEqual(shown({ ...answered, screenSort: null }).turn.now, 'Approve 待ち');
});

test('#6238: 画面を見る前に止まった行は、表に出る文も「人間: 画面の確認の前で止まっている」（出し方「自動」「人間待ち」）', () => {
    const cases = {
        '指摘が残った': { screenSort: UNSEEN },
        '相談で止まった': { screenSort: { ...SORT, check: { state: 'open' } } },
        '全部［よい］のあとで版が進んだ': { screenSort: { ...SORT, shot: 'aaaaaaa', check: { state: 'ok' } } },
        '答えたあと 🙋 が残った': { screenSort: UNSEEN, hitlAnswered: { kind: 'comment', face: 'pr' } },
    };
    for (const [name, o] of Object.entries(cases)) assert.deepStrictEqual(shown(o).cells, [BEFORE_LOOK, BEFORE_LOOK], name);
});

test('#6238: ほかの行の表の言葉は、いままでどおり作業机の札の言葉', () => {
    const epic = { issue: 6, title: 'e', kind: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, agreed: true, hitl: false, labels: ['🧭 tracking'], prs: [], subIssues: { total: 2, completed: 0 } };
    const cases = [['人間: レビュー', { screenSort: null }], ['人間: レビュー', { screenSort: { ...UNSEEN, kind: 'ai' } }], ['人間: レビュー', { screenSort: { ...UNSEEN, kind: 'none' } }],
        ['人間: レビュー', { screenSort: { ...SORT, check: { state: 'ok' } } }], ['人間: レビュー', { screenSort: null, parent: { number: 6 } }, [epic]],
        ['人間: DoD の確認', { status: 'DoD' }]];
    for (const [text, o, more] of cases) assert.deepStrictEqual(shown(o, more).cells, [text, text], JSON.stringify(o));
});
