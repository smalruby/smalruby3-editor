'use strict';
/** monitor-design-turn.test.js — 設計の番が、作業机・EPIC の流れ・表・数・「いまはやらない」で同じになること（#6126・G4）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { humanAction, forYouModel } = require('../src/human-action');
const { flowModel } = require('../src/monitor-flow');
const { deskModel, deskAiCount } = require('../src/monitor-desk');
const { boardTurns } = require('../src/monitor-board');
const { boardNeeds } = require('../src/aside');
const { validateResult } = require('../src/contract');
const { restItemToGhItem } = require('../src/project-rest');
const { normalizeProjectItem } = require('../src/project');

const ai = { turn: 'ai', who: 'AI の番', note: 'AI が作っています。', stage: 'story', stages: [], run: 1 };
const man = { ...ai, turn: 'human', who: '人間の番', note: 'ストーリーの案ができました。' };
const epic = (design, o = {}) => ({ issue: 3, title: 't', url: 'u', status: 'Backlog', kind: 'EPIC', labels: [], prs: [], agreed: false, designBlock: 3, design, ...o });
const models = (it) => {
    const board = { items: [it], running: [], monitorQuestions: [], humanWait: [], designOrder: { numbers: [3] } };
    const desk = deskModel({ board, inbox: { questions: [], assists: [], answered: [], learn: [] }, forYou: forYouModel(board, { repoUrl: 'r', now: 1 }), blocked: [], tasks: null, today: '2027-01-02', query: '', aside: [] });
    return { board, desk, flow: flowModel({ board, desk, blocked: [], today: '2027-01-02' }) };
};

test('AI の番: 人間の番に数えず、並びから外れ、流れに「AI の番」で出る', () => {
    for (const o of [{}, { status: 'Icebox' }, { turn: { state: 'designing', stale: false } }, { turn: { state: 'designing', stale: true } }]) {
        const { desk, flow } = models(epic(ai, o));
        assert.strictEqual(desk.count, 0, JSON.stringify(o));
        assert.deepStrictEqual(flow.design, []);
        assert.deepStrictEqual([flow.stages[0].on.length, flow.stages[0].on[0].who], [1, 'ai']);
    }
    assert.deepStrictEqual(deskAiCount([epic(ai)]), { epics: 1, small: 0 });
});

test('人間の番: 作業机の 1 件になり、流れ・表も人間の番', () => {
    for (const o of [{}, { status: 'Icebox' }, { turn: { state: 'designing', stale: false } }]) {
        const m = models(epic(man, o));
        assert.strictEqual(m.desk.next.issue, 3, JSON.stringify(o));
        assert.deepStrictEqual([m.flow.stages[0].on[0].who, m.flow.design], ['human', []]);
        assert.match(m.flow.stages[0].on[0].now, /ストーリーの案/);
    }
    const m = models(epic(man));
    const turns = boardTurns({ board: m.board, desk: m.desk, flow: m.flow, blocked: [] });
    assert.ok(JSON.stringify(turns[3]).includes('人間の番'));
    assert.strictEqual(deskAiCount([epic(man)]).epics, 0);
});

test('止まった設計は「もう一度頼む」、案が届いた設計は「案を読む」', () => {
    const ctx = { kids: [], running: [], questions: [], repoUrl: 'r', now: 1 };
    assert.deepStrictEqual([humanAction(epic(man), ctx).act, humanAction(epic({ ...man, again: true }), ctx).act], ['design-open', 'design-ask']);
});

test('「いまはやらない」に外した案は、次の回の案が来たら出し直す', () => {
    const key = (d) => boardNeeds({ items: [epic(d)], running: [], monitorQuestions: [], humanWait: [] }, { marksRead: true })[3];
    assert.deepStrictEqual(key(ai), []);
    assert.ok(key(man).length);
    assert.notDeepStrictEqual(key(man), key({ ...man, run: 2 }));
});

test('設計の worker の結果は、design が無い・形が違うと受け取らない', () => {
    const r = (o) => validateResult({ issue: 0, phase: 'design', signal: 'done', summary: 's', hitl: false, ...o }).ok;
    assert.deepStrictEqual([r({}), r({ design: { epic: 3, run: 1 } }), r({ design: { epic: 3, run: 1, draft: {} } })], [false, false, true]);
    assert.ok(validateResult({ issue: 0, phase: 'design', signal: 'error', summary: 's', error: 'x' }).ok);
});

test('「EPIC なに待ち」の文字を、Project の一覧から読む（D29）', () => {
    const item = (value) => normalizeProjectItem(restItemToGhItem({ node_id: 'x', content: { number: 1, title: 't' }, fields: [{ name: 'EPIC なに待ち', data_type: 'text', value }] }));
    assert.strictEqual(item({ html: '<p>a</p>', raw: '別のセッションが設計中' }).epicWait, '別のセッションが設計中');
    assert.strictEqual(item(null).epicWait, null);
});

test('設計中でも、あとから来た質問・ホストの動きは別の用。「いまはやらない」に隠れたままにしない', () => {
    const q = { issue: 3, status: 'waiting', round: 1, askedAt: '2027-01-02T00:00:00Z', questions: [] };
    const needs = (o, qs = []) => boardNeeds({ items: [epic(man, o)], running: [], monitorQuestions: qs, humanWait: [] }, { marksRead: true })[3];
    assert.strictEqual(needs({}).length, 1);
    assert.ok(needs({}, [q]).some((n) => n.startsWith('question#')));
    const host = { kind: 'outside', state: 'stopped', at: 5, movedAt: 5 };
    const labels = ['🖥 ホストで続ける'];
    assert.ok(needs({ labels, host }).some((n) => n.startsWith('host:outside')));
    assert.ok(needs({ labels, host: { ...host, state: 'done' } }).some((n) => n.startsWith('host-done')));
});
