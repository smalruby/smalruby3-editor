'use strict';
/** design-order.test.js — 並び・段階・「合意:」の行・開閉を 1 組に合わせる判断（#6356・EPIC #6314 の D30・D35・D41・D44・D59・D60）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { STAGE_ORDER, designEpics, buildDesignSet, writeDesignSet, freshEpics } = require('../src/design-order');

const WAIT = '⏸ まだ設計できない';
const LATER = '💤 あとで';
const BUILD = '🛠 作っている';
const epic = (issue, epicStage, o = {}) => ({ issue, title: `題${issue}`, kind: 'EPIC', labels: [], assignees: ['me'], status: 'Backlog', contentState: 'open', epicStage, epicWait: null, ...o });
const row = (issue, stage = STAGE_ORDER, open = true) => ({ issue, stage, open });
const body = (agreed = false, issueState = 'OPEN') => ({ agreed, issueState });
/** list → body → view の順に読んだ組。writes は autopilot が書いたものと、その時の通し番号 */
const build = (o) => buildDesignSet({ view: [], items: [], assignee: 'me', writes: {}, seqs: { list: 10, body: 20, view: 30 }, ...o,
    bodies: o.bodies || Object.fromEntries((o.items || []).map((it) => [it.issue, body()])) });
const of = (set, n) => { const e = set.epics.find((x) => x.issue === n); return e && [e.stage, e.pending, e.agreed]; };

test('並びはビューの ✏️ の組をビューの順で、ビューに出ていない EPIC の段階は一覧から', () => {
    const set = build({ view: [row(3, BUILD), row(2), row(1)], items: [epic(1, STAGE_ORDER), epic(2, STAGE_ORDER), epic(3, BUILD), epic(4, WAIT, { epicWait: '#3' }), epic(5, null)] });
    assert.deepStrictEqual([set.numbers, set.queue], [[3, 2, 1], [2, 1]]);
    assert.deepStrictEqual(set.epics.find((x) => x.issue === 4), { issue: 4, title: '題4', stage: WAIT, pending: false, agreed: false, epic: true, mine: true, wait: '#3' });
    assert.deepStrictEqual(of(set, 5), [null, false, false]);
});

test('✏️ の組にある、EPIC でない Issue・担当でない EPIC も並びに入れ、見分けられる。組に無ければ載せない（D7・D26・D48）', () => {
    const items = [epic(1, STAGE_ORDER, { kind: 'Issue' }), epic(2, STAGE_ORDER, { assignees: ['you'] }), epic(3, STAGE_ORDER, { kind: 'Issue' }), epic(4, STAGE_ORDER, { assignees: ['you'] })];
    const set = build({ view: [row(1), row(2), row(9)], items, bodies: {} });
    assert.deepStrictEqual(set.queue, [1, 2, 9]);
    assert.deepStrictEqual(set.epics.map((e) => [e.issue, e.epic, e.mine, e.agreed]), [[1, false, true, null], [2, true, false, null], [9, null, null, null]]);
});

test('閉じたものは、どの読み取りで分かっても組に入れない（D35）', () => {
    const items = [1, 2, 3, 4].map((n) => epic(n, STAGE_ORDER)).concat(epic(5, WAIT));
    items[0].contentState = 'closed';
    const bodies = { 1: body(), 2: body(false, 'CLOSED'), 3: body(), 4: body() }; // 5 は GitHub から消えた
    const set = build({ view: [row(1), row(2), row(3, STAGE_ORDER, false), row(4)], items, bodies });
    assert.deepStrictEqual([set.queue, set.epics.map((e) => e.issue)], [[4], [4]]);
});

test('読んでいる途中に人間が段階を替えたら、ビューを正とする。一覧だけが ✏️ なら次の読み直しを待つ（D41）', () => {
    const set = build({ view: [row(1)], items: [epic(1, WAIT), epic(2, STAGE_ORDER)] });
    assert.deepStrictEqual(set.queue, [1]);
    assert.deepStrictEqual([of(set, 1), of(set, 2)], [[STAGE_ORDER, false, false], [null, true, false]]);
});

test('読んでいる途中に autopilot が書いたら、書いた値を写す（D44）', () => {
    const o = { view: [row(1), row(2)], items: [epic(1, STAGE_ORDER), epic(2, STAGE_ORDER)] };
    const set = build({ ...o, writes: { 1: { stage: { value: BUILD, seq: 35 }, agreed: { value: true, seq: 36 } } } });
    assert.deepStrictEqual([set.queue, of(set, 1)], [[2], [BUILD, false, true]]);
    // どの読み取りより前に書いたものは、読んだとおり（あとから人間が替えた）
    const old = build({ ...o, writes: { 1: { stage: { value: BUILD, seq: 5 }, agreed: { value: true, seq: 6 } } } });
    assert.deepStrictEqual([old.queue, of(old, 1)], [[1, 2], [STAGE_ORDER, false, false]]);
});

test('autopilot が書いたあとに読んだ一覧・本文は、書いた値より新しい（D59）', () => {
    // ビュー → autopilot が書く → 一覧・本文 の順に読んだ
    const seqs = { view: 10, list: 20, body: 21 };
    const writes = { 1: { stage: { value: BUILD, seq: 15 }, agreed: { value: true, seq: 15 } } };
    const at = (view, stage) => { const s = build({ seqs, writes, view, items: [epic(1, stage)] }); return [s.queue, of(s, 1)]; };
    assert.deepStrictEqual(at([row(1)], STAGE_ORDER), [[1], [STAGE_ORDER, false, false]]);
    assert.deepStrictEqual(at([], STAGE_ORDER), [[], [null, true, false]]);
    assert.deepStrictEqual(at([row(1)], WAIT), [[], [WAIT, false, false]]);
});

test('一覧 → autopilot が書く → ビュー の順なら、ビューにあるものはビューを正とし、無ければ書いた値（D60）', () => {
    const writes = { 1: { stage: { value: BUILD, seq: 25 } } };
    const at = (view) => { const s = build({ writes, view, items: [epic(1, STAGE_ORDER)] }); return [s.queue, of(s, 1)[0], of(s, 1)[1]]; };
    assert.deepStrictEqual(at([row(1)]), [[1], STAGE_ORDER, false]);
    assert.deepStrictEqual(at([row(1, BUILD)]), [[], BUILD, false]);
    assert.deepStrictEqual(at([]), [[], BUILD, false]);
});

test('どんな読み方でも、担当の開いている EPIC は組から消えない（A10 の材料・D60）', () => {
    const stages = [STAGE_ORDER, WAIT, '🔗 ほかの設計に入れる', LATER, '⏰ 日や返事を待つ', BUILD, '⏩ 設計ずみ・自動で始まる', null];
    for (const s of stages) for (const v of [null, ...stages]) for (const seq of [1, 15, 25, 35]) for (const agreed of [true, false]) {
        const set = build({ view: v === null ? [] : [row(1, v)], items: [epic(1, s)], bodies: { 1: body(agreed) }, writes: { 1: { stage: { value: BUILD, seq } } } });
        const e = set.epics.filter((x) => x.issue === 1);
        assert.strictEqual(e.length, 1);
        assert.strictEqual(set.queue.includes(1), e[0].stage === STAGE_ORDER, `${s} / ${v} / ${seq}`);
    }
});

test('autopilot が書いた値を、読み終えた組へすぐ写す。無い EPIC は足さず、もとの組は書きかえない（D30・D57）', () => {
    const set = { ...build({ view: [row(1), row(2)], items: [epic(1, STAGE_ORDER), epic(2, STAGE_ORDER), epic(3, STAGE_ORDER)] }), at: 7 };
    const next = writeDesignSet(set, 1, { stage: BUILD });
    assert.deepStrictEqual([next.queue, of(next, 1), next.at, set.queue], [[2], [BUILD, false, false], 7, [1, 2]]);
    assert.deepStrictEqual(of(writeDesignSet(next, 1, { agreed: true }), 1), [BUILD, false, true]);
    assert.deepStrictEqual(of(writeDesignSet(set, 3, { stage: BUILD }), 3), [BUILD, false, false]); // 次の読み直し待ちだったもの
    assert.strictEqual(writeDesignSet(set, 99, { stage: BUILD }), set);
});

test('前の組に無い、担当の開いている EPIC だけを「新しい」と言う（D34・D48）', () => {
    const items = [epic(1, WAIT), epic(2, WAIT), epic(3, WAIT, { assignees: ['you'] }), epic(4, WAIT, { kind: 'Issue' }), epic(5, WAIT, { contentState: 'closed' }), epic(6, WAIT, { status: 'Done' })];
    assert.deepStrictEqual(designEpics(items, 'me').map((x) => x.issue), [1, 2]);
    assert.deepStrictEqual(freshEpics(items, 'me', { epics: [{ issue: 1 }] }), [{ issue: 2, title: '題2' }]);
});
