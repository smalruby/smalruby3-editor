'use strict';
/** monitor-turn.test.js — 印と設計の相談が、作業机と EPIC の流れに出る形（#6030・M5・M7・D47）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { flowModel } = require('../src/monitor-flow');
const { inboxModel } = require('../src/monitor-inbox');
const { turnsOf } = require('./board-turns-helper');
const { forYouModel } = require('../src/human-action');
const { deskModel, deskAiCount } = require('../src/monitor-desk');
const { designBlocks } = require('../src/epic-design-gate');
const { humanWaitRows } = require('../src/phases');

const PAGE = 'https://x.test/confirm';
const ASK = 'https://claude.ai/artifact/abc';
const E = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', tracker: true, agreed: true, hitl: true,
    labels: ['🧭 tracking'], prs: [{ number: 90, state: 'OPEN' }], subIssues: { total: 4, completed: 4 }, releasePageUrl: PAGE, ...o });
const D = (issue, o = {}) => E(issue, { status: 'Backlog', aiStatus: null, tracker: false, agreed: false, labels: [], prs: [], subIssues: { total: 0, completed: 0 }, releasePageUrl: null, ...o });
const K = (issue, parent, o = {}) => ({ issue, title: `子 ${issue}`, kind: 'Issue', status: 'Review', hitl: true, parent: { number: parent }, labels: [], prs: [{ number: 91, state: 'OPEN' }], ...o });
const turn = (state, o = {}) => ({ state, at: 1, stale: false, url: null, note: null, pr: null, ...o });
function show(items, o = {}) {
    const blocks = designBlocks(items);
    const its = items.map((it) => ({ ...it, designBlock: blocks[it.issue] || null }));
    const running = (o.running || []).map((issue) => ({ issue }));
    const board = { items: its, running, humanWait: humanWaitRows(its, { running: o.running || [] }), monitorQuestions: o.questions || [], designOrder: { numbers: [] } };
    const fy = forYouModel(board, {});
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: fy, blocked: [], today: '2027-01-01' });
    const flow = flowModel({ board, desk, blocked: [] });
    const cards = flow.stages.flatMap((s, i) => s.on.concat(s.wait).map((c) => ({ issue: c.issue, stage: i, who: c.who, now: c.now })));
    return { its, fy, desk, rows: [desk.next].concat(desk.after).filter(Boolean), card: (n) => cards.find((c) => c.issue === n) };
}

test('確かめ中 → 直し中 → 人間の番。AI の番のあいだは答えるボタンが無い（M5）', () => {
    const a = show([E(3, { turn: turn('checking') })]);
    assert.strictEqual(a.rows.length, 0);
    assert.deepStrictEqual(a.card(3), { issue: 3, stage: 2, who: 'ai', now: 'AI が確かめ中' });
    const b = show([E(3, { turn: turn('fixing', { pr: 6008 }) })]);
    assert.strictEqual(b.desk.count, 0);
    assert.strictEqual(b.card(3).now, 'AI が直し中（PR #6008）');
    const c = show([E(3)]);
    assert.deepStrictEqual([c.rows[0].button, c.card(3).who], ['確かめる', 'human'], '印が無ければ、いまと同じ');
});

test('確かめ中でも、子が人間の番なら子を出す（D6）。EPIC への質問も隠さない', () => {
    const a = show([E(3, { turn: turn('fixing') }), K(31, 3)]);
    assert.deepStrictEqual(a.rows.map((r) => r.issue), [31]);
    assert.match(a.card(3).now, /^子の #31 が/);
    const q = [{ issue: 3, status: 'open', questions: [{ id: 'q', text: 'x', options: [] }] }];
    assert.strictEqual(show([E(3, { turn: turn('checking') })], { questions: q }).rows[0].type, 'question');
});

test('止まった印は「確かめる」で出し、Issue を開く。🙋 が無くても出す（D21・D41）', () => {
    for (const hitl of [true, false]) {
        const m = show([E(3, { hitl, turn: turn('checking', { stale: true }) })]);
        assert.deepStrictEqual([m.rows.length, m.rows[0].tag.label, m.rows[0].now, m.rows[0].button, m.rows[0].w.act],
            [1, '確かめる', '確かめが止まっているかもしれません', 'Issue を見る', 'open']);
        assert.deepStrictEqual([m.card(3).stage, m.card(3).who], [2, 'human']);
    }
    assert.match(show([D(5, { turn: turn('designing', { stale: true }) })]).rows[0].now, /止まっているかもしれません/);
});

test('worker が動いていれば、古い印が残っていても AI の番', () => {
    const m = show([E(3, { turn: turn('checking', { stale: true }) })], { running: [3] });
    assert.deepStrictEqual([m.rows.length, m.card(3).who], [0, 'ai']);
});

test('設計の相談: 答え待ち → 答えた → 次の答え待ち（M7・D17）', () => {
    const ask = show([D(5, { turn: turn('asking', { url: ASK, note: 'ストーリーの答え待ち' }) }), D(6)]);
    const r = ask.rows[0];
    assert.deepStrictEqual([ask.rows.length, r.issue, r.tag.label, r.now, r.w.url, r.w.secondary.act], [1, 5, '答える', 'ストーリーの答え待ち', ASK, 'turn-answered']);
    assert.deepStrictEqual(ask.card(5), { issue: 5, stage: 0, who: 'human', now: 'ストーリーの答え待ち' });
    assert.strictEqual(ask.card(6).now, '設計の順番待ち（ビューに無い）');
    const read = show([D(5, { turn: turn('reading') })]);
    assert.deepStrictEqual([read.rows.length, read.card(5).who, read.card(5).now], [0, 'ai', 'AI が答えを読んでいます']);
    assert.strictEqual(show([D(5, { turn: turn('designing') })]).card(5).now, 'AI が設計中');
});

test('合意のあとで相談がまた始まったら、作る段のまま人間の番（D18）', () => {
    const m = show([E(2, { aiStatus: 'EPIC Decomposed', hitl: false, subIssues: { total: 4, completed: 1 }, turn: turn('asking', { url: ASK }) })]);
    assert.deepStrictEqual(m.card(2), { issue: 2, stage: 1, who: 'human', now: '設計の相談の答え待ち' });
    assert.strictEqual(m.rows[0].button, '相談のページを開く');
});

test('確認の答えを渡したあとは「AI が答えを読んでいます」。止まれば人間の番で、取り消しも残す（D22・D38・M11）', () => {
    const at = Date.parse('2027-01-01T00:00:00Z');
    const ai = show([E(3, { hitl: false, releaseHandover: { at, stale: false } })]);
    assert.deepStrictEqual([ai.card(3).who, ai.card(3).now, ai.desk.handed.length], ['ai', 'AI が答えを読んでいます', 1]);
    const st = show([E(3, { hitl: false, releaseHandover: { at, stale: true } })]);
    assert.deepStrictEqual([st.rows[0].button, st.rows[0].w.secondary.act, st.card(3).who], ['Issue を見る', 'undo-handover', 'human']);
});

test('合意の行が無い Backlog の EPIC は、作り終わっていても設計の順番待ち（D47）', () => {
    const m = show([E(5040, { status: 'Backlog', agreed: false })]);
    assert.deepStrictEqual([m.desk.count, m.card(5040).stage, m.card(5040).who], [0, 0, 'wait']);
    const w = m.fy.sections.flatMap((s) => s.rows)[0];
    // 答えても AI が動かないので、［確かめる］ではなく、進め方を出す（#6089）
    assert.strictEqual(w.kept.button, 'Issue を見る', '⋯ から使えるまま');
    assert.match(w.kept.happens, /Status を In Progress に/);
    assert.deepStrictEqual([turnsOf(m.its)[5040].key, turnsOf(m.its)[5040].label], ['idle', '設計待ち']);
    // 子が人間の番なら、子の行は残す
    const k = show([E(5040, { status: 'Backlog', agreed: false }), K(51, 5040)]);
    assert.deepStrictEqual(k.rows.map((r) => r.issue), [51]);
    assert.strictEqual(k.card(5040).who, 'human');
    // In Progress はいまのまま・合意ずみの Backlog もいまのまま
    assert.strictEqual(show([E(7, { agreed: false })]).rows.length, 1);
    assert.strictEqual(show([E(8, { status: 'Backlog' })]).rows.length, 1);
});

test('マージ済みで開いたままの EPIC は、確かめ中の印が残っていても閉じられる（D1）', () => {
    const m = show([E(3, { turn: turn('checking'), epicCloseOffer: { pr: 9 } })]);
    assert.strictEqual(m.rows[0].w.act, 'close-epic');
});

test('表の札と、AI が進めている数にも、印が効く（D35）', () => {
    const it = E(3, { turn: turn('fixing') });
    assert.deepStrictEqual([turnsOf([it])[3].key, turnsOf([it])[3].now], ['ai', 'AI が直し中']);
    assert.strictEqual(turnsOf([E(3, { turn: turn('asking', { url: ASK }) })])[3].key, 'human');
    assert.deepStrictEqual(deskAiCount([it]), { epics: 1, small: 0 });
    assert.deepStrictEqual(deskAiCount([E(3)]), { epics: 0, small: 0 });
});

test('昔の EPIC を設計し直しているあいだに AI が落ちたら、止まったことを出す（D38・D47）', () => {
    const old = (o) => E(5040, { status: 'Backlog', agreed: false, ...o });
    assert.deepStrictEqual([show([old({ turn: turn('designing') })]).rows.length, show([old({ turn: turn('designing') })]).card(5040).now], [0, 'AI が設計中']);
    const m = show([old({ turn: turn('designing', { stale: true }) })]);
    assert.deepStrictEqual([m.rows[0].now, m.card(5040).who], ['設計が止まっているかもしれません', 'human']);
});
