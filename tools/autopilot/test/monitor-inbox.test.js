'use strict';
/**
 * monitor-inbox.test.js — モニター D「作業机＋表」の判断の純粋関数（#2404）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    itemSem, epicSem, inboxModel, isInboxToggleKey, matchesQuery, boardRows, recommendedAnswers, chosenAnswers, digitTarget, optionMark, recommendedSummary,
    agoLabel, shortTitle, titleTipNext, isBoardTipKey, titleTipDisabled, titleTipPlace, titleTipInfo, renderMiniMarkdown,
    INBOX_CLIENT_FNS,
} = require('../src/monitor-inbox');

test('itemSem: 止まった → AI が作業中 → 人間の番 → 依存待ち → 待っている の順', () => {
    assert.strictEqual(itemSem({ issue: 1, status: 'Blocked', hitl: true }, [1]).key, 'stop');
    assert.strictEqual(itemSem({ issue: 1, status: 'In Progress', hitl: true }, [1]).key, 'ai');
    assert.deepStrictEqual(itemSem({ issue: 1, status: 'Review', waitReason: 'review' }, []), { key: 'human', label: '人間の番' });
    assert.deepStrictEqual(itemSem({ issue: 1, status: 'Sprint Backlog', waitReason: 'waiting' }, []), { key: 'idle', label: '依存待ち' });
    assert.strictEqual(itemSem({ issue: 1, status: 'Done' }, []).key, 'done');
    assert.strictEqual(itemSem({ issue: 1, status: 'Icebox' }, []).label, 'ずっと先');
    assert.strictEqual(itemSem({ issue: 1, status: 'Backlog' }, []).label, '待っている');
});

test('epicSem: 中に止まったものがあれば止まった、動いていれば AI、人間待ち・決定待ちは人間の番', () => {
    const g = { running: [], waitingHuman: [], pendingDecisions: 0, total: 2, done: 0 };
    assert.strictEqual(epicSem(g, [{ issue: 2, status: 'Blocked' }], []).key, 'stop');
    assert.strictEqual(epicSem(Object.assign({}, g, { running: [{ issue: 2 }] }), [], []).key, 'ai');
    assert.strictEqual(epicSem(Object.assign({}, g, { pendingDecisions: 1 }), [], []).key, 'human');
    assert.strictEqual(epicSem(Object.assign({}, g, { waitingHuman: [{ waitReason: 'waiting' }] }), [], []).key, 'idle');
    assert.strictEqual(epicSem(Object.assign({}, g, { done: 2 }), [], []).key, 'done');
});

const ITEMS = [
    { issue: 10, title: 'EPIC: E', kind: 'EPIC', status: 'In Progress', priority: 'P1' },
    { issue: 11, title: 'review me', status: 'Review', hitl: true, waitReason: 'review', parent: { number: 10, title: 'EPIC: E' } },
    { issue: 12, title: 'asked', status: 'In Progress', hitl: true, waitReason: 'spike', parent: { number: 10, title: 'EPIC: E' } },
    { issue: 13, title: 'running', status: 'In Progress', hitl: true, parent: { number: 10, title: 'EPIC: E' } },
    { issue: 14, title: 'dep', status: 'Sprint Backlog', waitReason: 'waiting' },
    { issue: 15, title: 'later', status: 'Sprint Backlog', later: true, parent: { number: 10, title: 'EPIC: E' } },
];

test('inboxModel（humanWait なし）: 質問のある・動いている・依存待ちの Issue は人間待ちに出さない', () => {
    const m = inboxModel({
        items: ITEMS, running: [{ issue: 13 }],
        monitorQuestions: [{ issue: 12, status: 'open', questions: [{ id: 'q1', options: [] }] }, { issue: 99, status: 'answered', questions: [] }],
    }, null);
    assert.deepStrictEqual(m.questions.map((q) => q.issue), [12]);
    assert.deepStrictEqual(m.answered.map((q) => q.issue), [99]);
    assert.deepStrictEqual(m.waits.map((w) => w.issue), [11]);
    assert.strictEqual(m.waits[0].from, 'EPIC: E');
    assert.strictEqual(m.waits[0].goLabel, 'AI に任せる');
    assert.deepStrictEqual(m.learn, []);
});

test('inboxModel（humanWait あり）: daemon の delegate で「AI に任せる / 直してもらう」を決める', () => {
    const m = inboxModel({
        items: ITEMS,
        humanWait: [
            { issue: 11, title: 'review me', status: 'Review', delegate: { ok: true, action: 'release', nextPhase: 'address-review' } },
            // 依存待ちの item を DoD に変えた形。daemon の理由（waitReason）も DoD になる
            { issue: 14, title: 'dep', status: 'DoD', waitReason: 'dod', delegate: { ok: false, code: 'human-work', error: 'DoD は人間の作業です' } },
            { issue: 12, title: 'asked', delegate: { ok: false, code: 'open-questions' } },
        ],
        monitorQuestions: [{ issue: 12, status: 'open', questions: [] }],
    }, null);
    assert.deepStrictEqual(m.waits.map((w) => w.issue), [11, 14]);
    assert.strictEqual(m.waits[0].goLabel, 'AI に直してもらう');
    assert.strictEqual(m.waits[0].fix, true); // 押すと指摘とコメント欄を開く（#2415）
    assert.strictEqual(m.waits[1].goLabel, null);
    assert.strictEqual(m.waits[1].fix, false);
    assert.strictEqual(m.waits[1].delegateError, 'DoD は人間の作業です');
});

test('inboxModel: 学びは PR を作る / マージする ときだけ「確かめてほしい」に出す', () => {
    const base = { count: 3, plan: { reason: 'たまった' } };
    assert.strictEqual(inboxModel({}, Object.assign({}, base, { action: { action: 'create', label: 'PR を作る' } })).learn.length, 1);
    assert.strictEqual(inboxModel({}, Object.assign({}, base, { action: { action: 'merge', label: 'マージ' } })).learn[0].label, 'マージ');
    assert.strictEqual(inboxModel({}, Object.assign({}, base, { action: { action: 'creating' } })).learn.length, 0);
    assert.strictEqual(inboxModel({}, Object.assign({}, base, { action: { action: 'none' } })).learn.length, 0);
});

// 実データ（Projects #4・2026-11-25）の形を縮めたもの
const ok = (nextPhase) => ({ ok: true, action: 'release', nextPhase });
const TAG_ITEMS = [
    { issue: 1, title: 'EPIC: 分解済み', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 4, completed: 2 },
        effectivePriority: { priority: 'P2' } },
    { issue: 2, title: 'EPIC: 済んだ', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 3, completed: 3 },
        effectivePriority: { priority: 'P1' } },
    { issue: 3, title: 'EPIC: 未分解', kind: 'EPIC', tracker: true, status: 'Backlog', subIssues: { total: 0, completed: 0 }, effectivePriority: { priority: 'P3' } },
    { issue: 4, title: '着手', status: 'Sprint Backlog', parent: { number: 1, title: 'EPIC: 分解済み' } },
    { issue: 5, title: '人間の作業', status: 'Backlog', parent: { number: 2, title: 'EPIC: 済んだ' } },
    { issue: 6, title: 'レビュー', status: 'Review' },
    { issue: 7, title: 'DoD', status: 'DoD' },
    { issue: 8, title: '止まった', status: 'Blocked' },
    { issue: 9, title: '相談', status: 'In Progress', aiStatus: 'Discussing' },
    { issue: 10, title: '続き', status: 'In Progress', aiStatus: 'Awaiting Continuation' },
    { issue: 11, title: 'ほか', status: 'Sprint Backlog' },
    { issue: 12, title: 'EPIC: 分解案', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Decomposing', hitl: true,
        effectivePriority: { priority: 'P0' } },
];
const TAG_WAIT = [
    { issue: 1, delegate: { ok: false, code: 'tracker' } },
    { issue: 2, delegate: { ok: false, code: 'tracker' } },
    { issue: 3, delegate: ok('decompose') },
    { issue: 4, delegate: ok('implement') },
    { issue: 5, delegate: { ok: false, code: 'human-work' } },
    { issue: 6, delegate: ok('address-review') },
    { issue: 7, delegate: { ok: false, code: 'human-work' } },
    { issue: 8, delegate: ok('implement') },
    { issue: 9, delegate: { ok: false, code: 'open-questions' } },
    { issue: 10, delegate: ok('implement') },
    { issue: 11, delegate: { ok: false, code: 'no-ai-phase' } },
    { issue: 12, delegate: ok('decompose') },
];

test('inboxModel: 人間待ちの札は「何を待たれているか」（そのほか一色にしない）', () => {
    const m = inboxModel({ items: TAG_ITEMS, humanWait: TAG_WAIT, epicGroups: [] }, null);
    const tag = {};
    for (const w of m.waits) tag[w.issue] = w.tag.label + '/' + w.tag.key;
    assert.deepStrictEqual(tag, {
        1: '見守り/idle', 2: 'topic の確認/human', 3: '分解待ち/idle', 4: '着手待ち/idle', 5: '人間の作業/human',
        6: 'レビュー/human', 7: 'DoD の確認/human', 8: '止まった/stop', 9: '相談中/human', 10: '続きの確認/human', 11: '人間の番/human',
        12: '分解案の確認/human',
    });
    // 分解案の確認待ち（#2768）は人間の番。主ボタンは「分解案で進める」、P0 なので先頭
    const review = m.waits.find((w) => w.issue === 12);
    assert.strictEqual(review.tag.tag, 'decompose-review');
    assert.strictEqual(review.goLabel, '分解案で進める');
    assert.strictEqual(m.waits[0].issue, 12);
    // 未分解でも 🧭 tracker が付いていることがある。分解待ちを見守りにしない
    assert.strictEqual(m.waits.find((w) => w.issue === 3).goLabel, 'AI に任せる');
    // EPIC の段が topic-review なら、子の数が取れなくても topic の確認
    const st = inboxModel({ items: [{ issue: 1, kind: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed' }],
        humanWait: [{ issue: 1, delegate: { ok: false, code: 'tracker' } }], epicGroups: [{ epic: 1, stage: 'topic-review' }] }, null);
    assert.strictEqual(st.waits[0].tag.label, 'topic の確認');
});

test('isInboxToggleKey: 入力欄の外の [ だけ（⌘ / Ctrl / Alt と一緒なら効かない）', () => {
    assert.strictEqual(isInboxToggleKey({ key: '[' }), true);
    assert.strictEqual(isInboxToggleKey({ key: '[', inInput: true }), false);
    assert.strictEqual(isInboxToggleKey({ key: '[', metaKey: true }), false);
    assert.strictEqual(isInboxToggleKey({ key: '[', ctrlKey: true }), false);
    assert.strictEqual(isInboxToggleKey({ key: '[', altKey: true }), false);
    assert.strictEqual(isInboxToggleKey({ key: ']' }), false);
    assert.strictEqual(isInboxToggleKey(null), false);
});

const GROUPS = [
    { key: '10', epic: 10, title: 'EPIC: E', running: [], waitingHuman: [{ waitReason: 'review' }], pendingDecisions: 0, total: 4, done: 1,
        items: [{ issue: 11 }, { issue: 12 }, { issue: 15 }] },
    { key: 'solo-P2', solo: true, epic: null, title: 'EPIC に属さない · P2', priority: 'P2', running: [], waitingHuman: [], pendingDecisions: 0, total: 1, done: 0,
        items: [{ issue: 14 }] },
];

test('boardRows: 開いたまとまりだけ子の行を出し、💤 later の子は「あとで」以外で隠す', () => {
    const rows = boardRows(GROUPS, ITEMS, { filter: 'all', open: ['10'], running: [], later: [15] });
    assert.deepStrictEqual(rows.map((r) => r.type + ':' + (r.item ? r.item.issue : r.group ? r.group.key : r.key)),
        ['epic:10', 'kid:11', 'kid:12', 'epic:solo-P2']);
    assert.strictEqual(rows[0].epicItem.issue, 10);
    assert.strictEqual(rows[0].sem.key, 'human');
    assert.strictEqual(rows[0].humanN, 2);
    assert.strictEqual(rows[3].index, 2);
    const later = boardRows(GROUPS, ITEMS, { filter: 'later', open: ['10'], later: [15] });
    assert.deepStrictEqual(later.filter((r) => r.type === 'kid').map((r) => r.item.issue), [15]);
    assert.strictEqual(later.filter((r) => r.type === 'epic').length, 1);
});

test('boardRows: チップ（人間の番 / AI / 止まった）と文字の絞り込み', () => {
    assert.deepStrictEqual(boardRows(GROUPS, ITEMS, { filter: 'human' }).map((r) => r.group.key), ['10']);
    assert.deepStrictEqual(boardRows(GROUPS, ITEMS, { filter: 'ai', running: [14] }).map((r) => r.group.key), ['solo-P2']);
    assert.deepStrictEqual(boardRows(GROUPS, ITEMS, { filter: 'stop' }), []);
    // 子に当たったまとまりは、当たった子だけを開いて見せる
    const q = boardRows(GROUPS, ITEMS, { query: 'review' });
    assert.deepStrictEqual(q.map((r) => r.type), ['epic', 'kid']);
    assert.strictEqual(q[0].open, true);
    assert.strictEqual(q[1].item.issue, 11);
    // 番号（# 付きでも）
    assert.deepStrictEqual(boardRows(GROUPS, ITEMS, { query: '#14' }).map((r) => r.type + (r.item ? r.item.issue : '')), ['epic', 'kid14']);
    // まとまりそのものに当たれば、閉じたまま出す
    assert.deepStrictEqual(boardRows(GROUPS, ITEMS, { query: '10' }).filter((r) => r.type === 'epic').map((r) => r.open), [false]);
});

// 札の混ざったまとまり（#2821）。13 は AI が作業中、16 は依存待ち、17 は止まった
const MIX_ITEMS = ITEMS.concat([
    { issue: 16, title: 'dep kid', status: 'Sprint Backlog', waitReason: 'waiting', parent: { number: 10, title: 'EPIC: E' } },
    { issue: 17, title: 'blocked kid', status: 'Blocked', parent: { number: 10, title: 'EPIC: E' } },
    { issue: 20, title: 'EPIC: F', kind: 'EPIC', status: 'In Progress', hitl: true },
    { issue: 21, title: 'f kid', status: 'Sprint Backlog', parent: { number: 20, title: 'EPIC: F' } },
    { issue: 30, title: 'solo human', status: 'Review', hitl: true, waitReason: 'review' },
    { issue: 31, title: 'solo idle', status: 'Sprint Backlog' },
]);
const MIX_GROUPS = [
    { key: '10', epic: 10, title: 'EPIC: E', running: [], waitingHuman: [{ waitReason: 'review' }], pendingDecisions: 0, total: 6, done: 0,
        items: [{ issue: 11 }, { issue: 12 }, { issue: 13 }, { issue: 16 }, { issue: 17 }] },
    { key: '20', epic: 20, title: 'EPIC: F', running: [], waitingHuman: [], pendingDecisions: 0, total: 1, done: 0, items: [{ issue: 21 }] },
    { key: 'solo-P2', solo: true, epic: null, title: 'EPIC に属さない · P2', priority: 'P2', running: [], waitingHuman: [], pendingDecisions: 0, total: 3, done: 0,
        items: [{ issue: 14 }, { issue: 30 }, { issue: 31 }] },
];
const shape = (rows) => rows.map((r) => r.type + ':' + (r.item ? r.item.issue : r.group ? r.group.key : r.key));

test('boardRows: チップで絞ると、子の行もその札のものだけを出す（#2821）', () => {
    const open = ['10', '20', 'solo-P2'];
    assert.deepStrictEqual(shape(boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'human', open, running: [13] })),
        ['epic:10', 'kid:11', 'kid:12', 'epic:20', 'epic:solo-P2', 'kid:30']);
    assert.deepStrictEqual(shape(boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'ai', open, running: [13, 31] })),
        ['epic:10', 'kid:13', 'epic:solo-P2', 'kid:31']);
    assert.deepStrictEqual(shape(boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'stop', open, running: [13] })),
        ['epic:10', 'kid:17']);
    // EPIC の行の札・見出しの件数は、いまの意味のまま（まとまり全体）
    const ai = boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'ai', open, running: [13] });
    assert.strictEqual(ai[0].sem.key, 'stop');
    assert.strictEqual(ai[0].humanN, 3);
});

test('boardRows: EPIC だけが当たるまとまりは、EPIC の行だけ（空の行を出さない・#2821）', () => {
    const rows = boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'human', open: ['20'] });
    assert.deepStrictEqual(shape(rows), ['epic:10', 'epic:20', 'epic:solo-P2']);
    // 「すべて」のときの空のまとまりは、いまのまま空の行を出す
    const g = [{ key: '40', epic: 40, title: 'EPIC: G', running: [], waitingHuman: [], pendingDecisions: 0, total: 0, done: 0, items: [] }];
    assert.deepStrictEqual(shape(boardRows(g, [{ issue: 40, title: 'EPIC: G', hitl: true }], { open: ['40'] })), ['epic:40', 'empty:40']);
});

test('boardRows: 「EPIC に属さない」のまとまりは、当たる子が無ければ出さない（#2821）', () => {
    const rows = boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'ai', open: ['solo-P2'], running: [13] });
    assert.deepStrictEqual(shape(rows), ['epic:10']);
});

test('boardRows: チップと探す欄の文字を組み合わせると、両方に当たる子だけを出す（#2821）', () => {
    // 「kid」は 16・17・21 に当たるが、人間の番ではない
    assert.deepStrictEqual(shape(boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'human', query: 'kid' })), []);
    assert.deepStrictEqual(shape(boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'stop', query: 'kid' })), ['epic:10', 'kid:17']);
    // まとまりそのものに当たったら、開いたときにチップに当たる子だけを出す
    assert.deepStrictEqual(shape(boardRows(MIX_GROUPS, MIX_ITEMS, { filter: 'human', query: '#10', open: ['10'], running: [13] })),
        ['epic:10', 'kid:11', 'kid:12']);
});

test('recommendedAnswers: 全部の問いに推奨があるときだけ作る（メモも添える）', () => {
    const entry = { questions: [{ id: 'q1', recommended: 'a' }, { id: 'q2', recommended: 'b' }] };
    assert.deepStrictEqual(recommendedAnswers(entry, { q2: ' memo ' }), {
        ok: true, answers: [{ q: 'q1', key: 'a', note: null }, { q: 'q2', key: 'b', note: 'memo' }],
    });
    assert.strictEqual(recommendedAnswers({ questions: [{ id: 'q1', recommended: 'a' }, { id: 'q2' }] }).ok, false);
    assert.strictEqual(recommendedAnswers({ questions: [] }).ok, false);
});

test('chosenAnswers: 進めるには全部を選ぶ。メモだけ保存は選んだかメモのある問いだけ送る', () => {
    const entry = { questions: [{ id: 'q1' }, { id: 'q2' }] };
    const partial = chosenAnswers(entry, { q1: 'a' }, { q2: 'あとで' }, true);
    assert.strictEqual(partial.ok, false);
    assert.deepStrictEqual(partial.missing, ['q2']);
    const save = chosenAnswers(entry, { q1: 'a' }, { q2: 'あとで' }, false);
    assert.strictEqual(save.ok, true);
    assert.deepStrictEqual(save.answers, [{ q: 'q1', key: 'a', note: null }, { q: 'q2', key: null, note: 'あとで' }]);
    assert.strictEqual(chosenAnswers(entry, { q1: 'a', q2: 'b' }, {}, true).ok, true);
    assert.strictEqual(chosenAnswers(entry, {}, { q1: '  ' }, false).ok, false);
});

test('digitTarget: 入力欄の外の 1〜4 だけ。⌘ / Ctrl / Alt との組み合わせは使わない', () => {
    assert.strictEqual(digitTarget({ code: 'Digit1' }), 'inbox');
    assert.strictEqual(digitTarget({ code: 'Digit2' }), 'board');
    assert.strictEqual(digitTarget({ code: 'Digit3' }), 'hist');
    assert.strictEqual(digitTarget({ code: 'Digit4' }), 'tasks');
    assert.strictEqual(digitTarget({ code: 'Digit5' }), null);
    assert.strictEqual(digitTarget({ code: 'Digit1', metaKey: true }), null);
    assert.strictEqual(digitTarget({ code: 'Digit1', ctrlKey: true }), null);
    assert.strictEqual(digitTarget({ code: 'Digit1', altKey: true }), null);
    assert.strictEqual(digitTarget({ code: 'Digit1', inInput: true }), null);
});

test('agoLabel / shortTitle', () => {
    assert.strictEqual(agoLabel(12000), '12 秒');
    assert.strictEqual(agoLabel(31 * 60000), '31 分');
    assert.strictEqual(agoLabel(3 * 3600000), '3 時間');
    assert.strictEqual(agoLabel(2 * 86400000), '2 日');
    assert.strictEqual(shortTitle('EPIC: 変換器'), '変換器');
    assert.strictEqual(shortTitle('feat(autopilot): モニター'), 'モニター');
    assert.strictEqual(shortTitle(null), '');
});

test('INBOX_CLIENT_FNS: どれも自己完結（モジュールの外を参照せずにブラウザで動く）', () => {
    const src = INBOX_CLIENT_FNS.map(String).join('\n');
    // eslint-disable-next-line no-new-func
    const fns = new Function(`${src}; return { boardRows, inboxModel, digitTarget, titleTipNext, titleTipDisabled, titleTipPlace, titleTipInfo };`)();
    assert.strictEqual(fns.titleTipNext(null, { type: 'click-title', key: 'i:1' }).open, 'i:1');
    assert.strictEqual(fns.titleTipDisabled('i:1', { wide: true, inboxOpen: false }), true);
    assert.strictEqual(fns.titleTipPlace({ top: 10, bottom: 30, left: 0, right: 50 }, { width: 100, height: 40 }, { width: 400, height: 800 }).side, 'below');
    assert.strictEqual(fns.titleTipInfo({ issue: 3, title: 't' }).issue, 3);
    assert.deepStrictEqual(fns.boardRows(GROUPS, ITEMS, { open: ['10'], later: [15] }).length, 4);
    assert.deepStrictEqual(fns.inboxModel({ items: ITEMS }, null).waits.map((w) => w.issue), [11, 12, 13]);
    assert.strictEqual(fns.digitTarget({ code: 'Digit2' }), 'board');
});

// ---- タイトルのツールチップ（#2416） ----
const CLOSED = { open: null, via: null };

test('titleTipNext: タイトルを押すと開き、もう一度押すと閉じる', () => {
    const a = titleTipNext(CLOSED, { type: 'click-title', key: 'i:1' });
    assert.deepStrictEqual(a, { open: 'i:1', via: 'click' });
    assert.deepStrictEqual(titleTipNext(a, { type: 'click-title', key: 'i:1' }), CLOSED);
});

test('titleTipNext: ツールチップ自体・外を押す、Esc で閉じる', () => {
    const a = { open: 'i:1', via: 'click' };
    assert.deepStrictEqual(titleTipNext(a, { type: 'click-tip' }), CLOSED);
    assert.deepStrictEqual(titleTipNext(a, { type: 'click-outside' }), CLOSED);
    assert.deepStrictEqual(titleTipNext(a, { type: 'escape' }), CLOSED);
    assert.deepStrictEqual(titleTipNext({ open: 'i:1', via: 'hover' }, { type: 'escape' }), CLOSED);
});

test('titleTipNext: 開いているのは 1 つだけ（別のタイトルを押すと移る）', () => {
    const a = titleTipNext({ open: 'i:1', via: 'click' }, { type: 'click-title', key: 'i:2' });
    assert.deepStrictEqual(a, { open: 'i:2', via: 'click' });
    assert.deepStrictEqual(titleTipNext({ open: 'i:1', via: 'hover' }, { type: 'enter', key: 'i:2' }), { open: 'i:2', via: 'hover' });
});

test('titleTipNext: ホバーで出て、外れたら消える。押して開いたものはホバーで動かさない', () => {
    const h = titleTipNext(CLOSED, { type: 'enter', key: 'i:1' });
    assert.deepStrictEqual(h, { open: 'i:1', via: 'hover' });
    assert.deepStrictEqual(titleTipNext(h, { type: 'leave', key: 'i:1' }), CLOSED);
    const c = { open: 'i:1', via: 'click' };
    assert.deepStrictEqual(titleTipNext(c, { type: 'leave', key: 'i:1' }), c);
    assert.deepStrictEqual(titleTipNext(c, { type: 'enter', key: 'i:2' }), c);
    // 別のタイトルから外れても、いま開いているものは消さない
    assert.deepStrictEqual(titleTipNext(h, { type: 'leave', key: 'i:9' }), h);
});

test('titleTipNext: タップ（ホバーの直後のクリック）で開いたままにし、2 回目のタップで消える', () => {
    const h = titleTipNext(CLOSED, { type: 'enter', key: 'i:1' });
    const c = titleTipNext(h, { type: 'click-title', key: 'i:1' });
    assert.deepStrictEqual(c, { open: 'i:1', via: 'click' });
    assert.deepStrictEqual(titleTipNext(c, { type: 'click-title', key: 'i:1' }), CLOSED);
});

test('titleTipNext: フォーカスで出て、外れたら消える', () => {
    const f = titleTipNext(CLOSED, { type: 'focus', key: 'i:1' });
    assert.deepStrictEqual(f, { open: 'i:1', via: 'focus' });
    assert.deepStrictEqual(titleTipNext(f, { type: 'blur', key: 'i:1' }), CLOSED);
    // フォーカスの直後のクリック（マウスで押した）は開いたまま、押して開いた扱いにする
    assert.deepStrictEqual(titleTipNext(f, { type: 'click-title', key: 'i:1' }), { open: 'i:1', via: 'click' });
    // 押して開いたものは、フォーカスが外れても消さない（外のクリックで消える）
    assert.deepStrictEqual(titleTipNext({ open: 'i:1', via: 'click' }, { type: 'blur', key: 'i:1' }), { open: 'i:1', via: 'click' });
});

test('titleTipNext: 左の欄が畳まれているとき（disabled）は出さず、開いていたものも消す', () => {
    assert.deepStrictEqual(titleTipNext(CLOSED, { type: 'click-title', key: 'i:1', disabled: true }), CLOSED);
    assert.deepStrictEqual(titleTipNext({ open: 'i:1', via: 'hover' }, { type: 'enter', key: 'i:1', disabled: true }), CLOSED);
    assert.deepStrictEqual(titleTipNext({ open: 'i:1', via: 'click' }, { type: 'gone' }), CLOSED);
    assert.deepStrictEqual(titleTipNext(null, { type: 'nope' }), CLOSED);
});

test('titleTipDisabled: 幅の広い画面で作業机を閉じているときは、作業机のタイトルだけ止める（#2819）', () => {
    const closedWide = { wide: true, inboxOpen: false };
    assert.strictEqual(titleTipDisabled('i:1', closedWide), true);
    assert.strictEqual(titleTipDisabled('q:1', closedWide), true);
    // Issues の表（b:）は作業机の開け閉めに関係なく出す
    assert.strictEqual(titleTipDisabled('b:1', closedWide), false);
    assert.strictEqual(titleTipDisabled('b:e:10', closedWide), false);
    // 作業机が開いている・幅の狭い画面では止めない
    assert.strictEqual(titleTipDisabled('i:1', { wide: true, inboxOpen: true }), false);
    assert.strictEqual(titleTipDisabled('i:1', { wide: false, inboxOpen: false }), false);
    // key の無い出来事（Esc・外のクリックなど）は止めない（閉じる側なので通す）
    assert.strictEqual(titleTipDisabled(null, closedWide), false);
});

test('isBoardTipKey: Issues の表のタイトル（b:）だけ true（#2819）', () => {
    assert.strictEqual(isBoardTipKey('b:12'), true);
    assert.strictEqual(isBoardTipKey('b:e:10'), true);
    assert.strictEqual(isBoardTipKey('i:12'), false);
    assert.strictEqual(isBoardTipKey('q:12'), false);
    assert.strictEqual(isBoardTipKey(null), false);
});

test('titleTipPlace: 下に入ればタイトルの下、入らなければ上。画面の端からはみ出さない', () => {
    const view = { width: 390, height: 600 };
    const tip = { width: 200, height: 60 };
    const below = titleTipPlace({ top: 100, bottom: 120, left: 40, right: 140 }, tip, view);
    assert.deepStrictEqual(below, { left: 40, top: 126, side: 'below' });
    const above = titleTipPlace({ top: 560, bottom: 580, left: 40, right: 140 }, tip, view);
    assert.deepStrictEqual(above, { left: 40, top: 494, side: 'above' });
    // 右の端: 8px の余白を残して左へ寄せる
    assert.strictEqual(titleTipPlace({ top: 100, bottom: 120, left: 300, right: 380 }, tip, view).left, 182);
    // 左の端
    assert.strictEqual(titleTipPlace({ top: 100, bottom: 120, left: -20, right: 40 }, tip, view).left, 8);
    // 上にも下にも入らないときは、上の端に寄せる
    assert.strictEqual(titleTipPlace({ top: 20, bottom: 40, left: 0, right: 10 }, { width: 100, height: 590 }, view).top, 8);
});

test('titleTipInfo: 全文・番号・今の状態（Status · 札）', () => {
    assert.deepStrictEqual(
        titleTipInfo({ issue: 5, title: 'feat(autopilot): show full titles', status: 'Review', tag: { label: '人間の番' } }),
        { title: 'feat(autopilot): show full titles', issue: 5, state: 'Review · 人間の番' });
    assert.deepStrictEqual(titleTipInfo({ issue: 6, title: 'x', tag: { label: 'レビュー' } }), { title: 'x', issue: 6, state: 'レビュー' });
    assert.deepStrictEqual(titleTipInfo({ issue: 7, title: 'y' }), { title: 'y', issue: 7, state: null });
    // 同じ言葉は 2 回書かない
    assert.strictEqual(titleTipInfo({ issue: 8, title: 'z', status: 'Blocked', tag: { label: 'Blocked' } }).state, 'Blocked');
    assert.deepStrictEqual(titleTipInfo(null), { title: '', issue: null, state: null });
});

test('titleTipInfo: 担当などの補足（note）を中身に入れる（#2819）', () => {
    assert.deepStrictEqual(titleTipInfo({ issue: 9, title: 't', status: 'Todo', note: '担当: a（駆動）' }),
        { title: 't', issue: 9, state: 'Todo', note: '担当: a（駆動）' });
});

// ---- 指摘のまとめコメントの整形（#2415）
test('renderMiniMarkdown: headings, lists, bold, code, links; hides the marker comment', () => {
    const md = [
        '<!-- autopilot-review-findings round=1 -->',
        '🤖 敵対的レビュー（round 1）: 指摘 2 件',
        '',
        '### Must',
        '- ✅ 修正済み **[M1]** `src/a.js:3` 直す — abc1234',
        '',
        '1. 一つ目',
        '2. [PR](https://github.com/o/r/pull/1)',
        '> 引用',
        '```',
        'const x = 1 < 2;',
        '```',
    ].join('\n');
    const h = renderMiniMarkdown(md);
    assert.ok(!h.includes('autopilot-review-findings'));
    assert.match(h, /<h6>Must<\/h6>/);
    assert.match(h, /<ul><li>✅ 修正済み <strong>\[M1\]<\/strong> <code>src\/a\.js:3<\/code> 直す — abc1234<\/li><\/ul>/);
    assert.match(h, /<ol><li>一つ目<\/li><li><a href="https:\/\/github\.com\/o\/r\/pull\/1" target="_blank" rel="noopener noreferrer">PR<\/a><\/li><\/ol>/);
    assert.match(h, /<blockquote>引用<\/blockquote>/);
    assert.match(h, /<pre><code>const x = 1 &lt; 2;<\/code><\/pre>/);
    assert.match(h, /<p>🤖 敵対的レビュー/);
    assert.strictEqual(renderMiniMarkdown(''), '');
});

test('renderMiniMarkdown: escapes HTML before formatting (no XSS)', () => {
    const h = renderMiniMarkdown('<script>alert(1)</script> **<img src=x onerror=alert(1)>**\n'
        + '[x](javascript:alert(1)) [y](https://e.com/"onmouseover="a) `<b>`');
    assert.ok(!/<script|<img|<b>/.test(h));
    assert.match(h, /&lt;script&gt;/);
    assert.match(h, /<strong>&lt;img src=x onerror=alert\(1\)&gt;<\/strong>/);
    assert.ok(!h.includes('href="javascript'));
    assert.ok(!/href="[^"]*"onmouseover/.test(h));
    assert.match(h, /<code>&lt;b&gt;<\/code>/);
});

test('renderMiniMarkdown: is self-contained (embedded with toString)', () => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('return (' + renderMiniMarkdown.toString() + ')')();
    assert.strictEqual(fn('**a**'), '<p><strong>a</strong></p>');
    assert.ok(!renderMiniMarkdown.toString().includes('<!--'));
});

test('inboxModel: Release Check のトラッカーは「リリース確認」の札で「確認の結果を書く」を出す（#2430）', () => {
    const board = {
        items: [{ issue: 10, title: 'EPIC', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true,
            subIssues: { total: 2, completed: 2 }, previewUrl: 'https://preview.smalruby.app/topic-x/' }],
        humanWait: [{ issue: 10, delegate: { ok: true, action: 'release', nextPhase: 'release-check' } }],
    };
    const w = inboxModel(board, null).waits[0];
    assert.equal(w.tag.tag, 'release');
    assert.equal(w.goLabel, '確認の結果を書く');
    assert.equal(w.release, true);
    assert.equal(w.fix, false);
    assert.equal(w.previewUrl, 'https://preview.smalruby.app/topic-x/');
});

test('matchesQuery: Issue の番号・PR の番号・ブランチ・題名で当たる（#2601）', () => {
    const it = { issue: 2512, title: 'fix(hosting): redirect /ja.html to /', prs: [{ number: 2513, branch: 'topic/autopilot-2512' }] };
    assert.strictEqual(matchesQuery(it, '#2513'), true);
    assert.strictEqual(matchesQuery(it, '2512'), true);
    assert.strictEqual(matchesQuery(it, 'REDIRECT'), true);
    assert.strictEqual(matchesQuery(it, 'autopilot-2512'), true);
    assert.strictEqual(matchesQuery(it, '2519'), false);
    assert.strictEqual(matchesQuery(it, ''), true);
    assert.strictEqual(matchesQuery({ issue: 1, title: 'a', prs: [{ number: 9, headRefName: 'feat/x' }] }, 'feat/x'), true);
    assert.strictEqual(matchesQuery(null, 'x'), false);
});

test('boardRows: PR の番号で探すと、その Issue の行を開いて見せる（#2601）', () => {
    const items = ITEMS.map((it) => (it.issue === 14 ? Object.assign({}, it, { prs: [{ number: 2513 }] }) : it));
    const rows = boardRows(GROUPS, items, { query: '#2513' });
    assert.deepStrictEqual(rows.map((r) => r.type + (r.item ? r.item.issue : '')), ['epic', 'kid14']);
    assert.strictEqual(rows[0].open, true);
});

test('optionMark: 選択肢の頭は key ではなく並び順の印（A・B・C…）', () => {
    assert.deepStrictEqual([0, 1, 2, 25].map(optionMark), ['A', 'B', 'C', 'Z']);
    // 26 個を超えたら番号にする（印が重ならない）
    assert.strictEqual(optionMark(26), '27');
});

test('recommendedSummary: 推奨は key ではなく印とラベルの頭で言う', () => {
    // セッションの質問（長い key）。1 問なら 印＋ラベルの頭
    const long = { questions: [{ id: 'q1', recommended: 'quarter1', options: [
        { key: 'book', label: '本にまとめる' }, { key: 'quarter1', label: '第 1 四半期に出す（いちばん早い道）' }] }] };
    assert.strictEqual(recommendedSummary(long), 'B 第 1 四半期に出す（い…');
    // 1 文字の key（worker の質問）も同じ形
    const short = { questions: [{ id: 'q1', recommended: 'a', options: [{ key: 'a', label: '直す' }, { key: 'b', label: '見送る' }] }] };
    assert.strictEqual(recommendedSummary(short), 'A 直す');
    // 2 問以上なら 「Q1: A・Q2: B」
    const two = { questions: [
        { id: 'q1', recommended: 'ok', options: [{ key: 'ok', label: 'よい' }, { key: 'revise', label: '直す' }] },
        { id: 'q2', recommended: 'quarter1', options: [{ key: 'book', label: '本' }, { key: 'quarter1', label: '早く' }] }] };
    assert.strictEqual(recommendedSummary(two), 'Q1: A・Q2: B');
});

test('recommendedSummary: 推奨の無い問いは飛ばす。どれにも無ければ空', () => {
    const mixed = { questions: [
        { id: 'q1', options: [{ key: 'a', label: 'x' }] },
        { id: 'q2', recommended: 'b', options: [{ key: 'a', label: 'x' }, { key: 'b', label: 'y' }] }] };
    assert.strictEqual(recommendedSummary(mixed), 'Q2: B');
    assert.strictEqual(recommendedSummary({ questions: [{ id: 'q1', options: [{ key: 'a', label: 'x' }] }] }), '');
    // 選択肢に無い推奨は出さない（key を画面に漏らさない）
    assert.strictEqual(recommendedSummary({ questions: [{ id: 'q1', recommended: 'zz', options: [{ key: 'a', label: 'x' }] }] }), '');
    assert.strictEqual(recommendedSummary({ questions: [] }), '');
    assert.strictEqual(recommendedSummary(null), '');
});

// === 🙋 があっても依存（autopilot-after）が解けていなければ依存待ち（#2970） ===

test('itemSem: 🙋 + 依存が未完了 → 依存待ち / 依存が解けた → 人間の番', () => {
    const base = { issue: 2881, status: 'Sprint Backlog', hitl: true };
    assert.deepStrictEqual(itemSem(Object.assign({}, base, { waitReason: 'waiting', waiting: true }), []), { key: 'idle', label: '依存待ち' });
    assert.deepStrictEqual(itemSem(Object.assign({}, base, { waitReason: 'go', waiting: false }), []), { key: 'human', label: '人間の番' });
    // 人間の作業（Backlog + 🙋）も同じ
    const hand = { issue: 2884, status: 'Backlog', hitl: true };
    assert.strictEqual(itemSem(Object.assign({}, hand, { waitReason: 'waiting', waiting: true }), []).key, 'idle');
    assert.strictEqual(itemSem(Object.assign({}, hand, { waitReason: 'hand' }), []).key, 'human');
    // 理由の無い古い daemon では ⏳ を見る
    assert.strictEqual(itemSem(Object.assign({}, base, { waiting: true }), []).key, 'idle');
    // レビューの 🙋 に古い ⏳ が残っていても、理由がレビューなら人間の番
    assert.strictEqual(itemSem({ issue: 3, status: 'Review', hitl: true, waiting: true, waitReason: 'review' }, []).key, 'human');
});

test('inboxModel: 🙋 + 依存が未完了の Issue は人間待ちに出さない。解けたら出す', () => {
    const items = [
        { issue: 2881, title: 'go', status: 'Sprint Backlog', hitl: true, waiting: true, waitReason: 'waiting' },
        { issue: 2884, title: 'hand', status: 'Backlog', hitl: true, waiting: true, waitReason: 'waiting' },
        { issue: 2885, title: 'go ok', status: 'Sprint Backlog', hitl: true, waitReason: 'go' },
    ];
    const humanWait = items.map((it) => ({ issue: it.issue, title: it.title, status: it.status, delegate: { ok: true, action: 'release', nextPhase: 'implement' } }));
    assert.deepStrictEqual(inboxModel({ items, humanWait }, null).waits.map((w) => w.issue), [2885]);
    assert.deepStrictEqual(inboxModel({ items }, null).waits.map((w) => w.issue), [2885]);
    const solved = items.map((it) => Object.assign({}, it, { waiting: false, waitReason: it.status === 'Backlog' ? 'hand' : 'go' }));
    assert.deepStrictEqual(inboxModel({ items: solved, humanWait }, null).waits.map((w) => w.issue), [2881, 2884, 2885]);
});

test('epicSem: 依存待ちの子は 🙋 があっても人間の番に数えない', () => {
    const g = { running: [], waitingHuman: [{ waitReason: 'waiting' }], pendingDecisions: 0, total: 2, done: 0 };
    const kid = { issue: 2881, status: 'Sprint Backlog', hitl: true, waiting: true, waitReason: 'waiting' };
    assert.strictEqual(epicSem(g, [kid], []).key, 'idle');
    assert.strictEqual(epicSem(Object.assign({}, g, { waitingHuman: [{ waitReason: 'go' }] }),
        [Object.assign({}, kid, { waiting: false, waitReason: 'go' })], []).key, 'human');
});

test('boardRows: 依存待ちの 🙋 の子は「人間の番」のチップに出さず、人間の番の数にも入れない（#2970）', () => {
    const items = [
        { issue: 2876, title: 'EPIC', kind: 'EPIC', status: 'In Progress' },
        { issue: 2881, title: 'dep go', status: 'Sprint Backlog', hitl: true, waiting: true, waitReason: 'waiting', parent: { number: 2876, title: 'EPIC' } },
        { issue: 2884, title: 'dep hand', status: 'Backlog', hitl: true, waiting: true, waitReason: 'waiting', parent: { number: 2876, title: 'EPIC' } },
    ];
    const groups = [{ key: '2876', epic: 2876, title: 'EPIC', running: [], waitingHuman: [{ waitReason: 'waiting' }, { waitReason: 'waiting' }],
        pendingDecisions: 0, total: 2, done: 0, items: [{ issue: 2881 }, { issue: 2884 }] }];
    assert.deepStrictEqual(boardRows(groups, items, { filter: 'human', open: ['2876'] }), []);
    const all = boardRows(groups, items, { filter: 'all', open: ['2876'] });
    assert.strictEqual(all[0].sem.key, 'idle');
    assert.strictEqual(all[0].humanN, 0);
    assert.deepStrictEqual(all.filter((r) => r.item).map((r) => r.sem.label), ['依存待ち', '依存待ち']);
});

// 閉じた EPIC の行も、処理中の子が画面に出ていなければ行全体を光らせる（#3531）
const { boardEpicRunning } = require('../src/monitor-inbox');

test('boardEpicRunning: 処理中の子が画面に出ていないときだけ true', () => {
    assert.strictEqual(boardEpicRunning([13], []), true);
    assert.strictEqual(boardEpicRunning([13], [11, 13]), false);
    assert.strictEqual(boardEpicRunning([13, 16], [13]), true);
    assert.strictEqual(boardEpicRunning([], [11]), false);
    assert.strictEqual(boardEpicRunning(undefined, undefined), false);
});

test('boardRows: 閉じた EPIC は処理中の子があれば aiRun、開くと子だけ（#3531）', () => {
    const items = [
        { issue: 40, title: 'EPIC: G', kind: 'EPIC', status: 'In Progress' },
        { issue: 41, title: 'run kid', status: 'In Progress', parent: { number: 40 } },
        { issue: 42, title: 'other kid', status: 'Sprint Backlog', parent: { number: 40 } },
        { issue: 43, title: 'blocked kid', status: 'Blocked', parent: { number: 40 } },
    ];
    const groups = [{ key: '40', epic: 40, title: 'EPIC: G', running: [{ issue: 41 }], waitingHuman: [], pendingDecisions: 0,
        total: 2, done: 0, items: [{ issue: 41 }, { issue: 42 }] }];
    const closed = boardRows(groups, items, { running: [41] });
    assert.strictEqual(closed[0].aiRun, true);
    const opened = boardRows(groups, items, { running: [41], open: ['40'] });
    assert.strictEqual(opened[0].aiRun, false);
    // 開いていても、文字の絞り込みで処理中の子が隠れていれば EPIC を光らせる
    const q = boardRows(groups, items, { running: [41], query: 'other' });
    assert.strictEqual(q[0].open, true);
    assert.strictEqual(q[0].aiRun, true);
    // 処理中の子が無ければ光らせない
    assert.strictEqual(boardRows(groups.map((g) => Object.assign({}, g, { running: [] })), items, { running: [] })[0].aiRun, false);
    // EPIC そのものだけが動いている（分解など）ときは、子ではないので光らせない
    assert.strictEqual(boardRows(groups.map((g) => Object.assign({}, g, { running: [{ issue: 40 }] })), items, { running: [40] })[0].aiRun, false);
    // 止まった子があるまとまり（札が stop）は、sub-issue の行と同じく光らせない
    const g2 = [Object.assign({}, groups[0], { items: [{ issue: 41 }, { issue: 43 }] })];
    assert.strictEqual(boardRows(g2, items, { running: [41] })[0].aiRun, false);
});

test('boardRows: 「EPIC に属さない」のまとまりも、閉じていて動いている Issue が隠れていれば aiRun（#3531）', () => {
    const items = [
        { issue: 51, title: 'solo run', status: 'In Progress' },
        { issue: 52, title: 'solo idle', status: 'Sprint Backlog' },
    ];
    const groups = [{ key: 'solo-P2', epic: null, solo: true, title: 'EPIC に属さない · P2', running: [{ issue: 51 }], waitingHuman: [],
        pendingDecisions: 0, total: 2, done: 0, items: [{ issue: 51 }, { issue: 52 }] }];
    assert.strictEqual(boardRows(groups, items, { running: [51] })[0].aiRun, true);
    assert.strictEqual(boardRows(groups, items, { running: [51], open: ['solo-P2'] })[0].aiRun, false);
});
