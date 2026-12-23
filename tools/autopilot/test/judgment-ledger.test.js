'use strict';
/**
 * judgment-ledger.test.js — 迷った判断・見送りの台帳（#4281）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const J = require('../src/judgment-ledger');
const Jio = require('../src/judgment-ledger-io');
const { renderEpicDecisionsComment, normalizeDecision } = require('../src/epic-flow');
const { normalizeAskInput } = require('../src/phases');

const NOW = Date.parse('2026-12-19T00:00:00Z');
const entry = (over = {}) => J.newJudgmentEntry({
    kind: 'unsure', area: 'scratch-gui', category: 'wording', title: 'ボタンの札', chosen: '「保存」', alternatives: ['「しまう」'],
    reason: '教科書の言い方と迷った', epic: 100, issue: 101, pr: 102, ref: 'Q1', ...over,
}, { nowMs: NOW });

test('newJudgmentEntry: 鍵・種類・中身を決まった形にする', () => {
    const e = entry();
    assert.equal(e.type, 'judgment');
    assert.equal(e.key, 'scratch-gui/wording');
    assert.equal(e.kind, 'unsure');
    assert.deepEqual(e.alternatives, ['「しまう」']);
    assert.equal(e.createdAt, '2026-12-19T00:00:00.000Z');
    assert.equal(J.validateJudgment(e).ok, true);
    assert.equal(entry({ kind: 'x' }).kind, 'unsure', '知らない種類は unsure');
    assert.equal(entry({ kind: 'not-adopted' }).kind, 'not-adopted');
    assert.equal(entry({ category: 'nope' }).key, 'scratch-gui/other');
    assert.equal(entry({ category: 'spec' }).key, 'scratch-gui/spec', '仕様の選択の種類がある');
    assert.equal(J.validateJudgment(entry({ title: '' })).ok, false);
    assert.equal(J.validateJudgment(entry({ epic: null, issue: null, pr: null })).ok, false);
});

test('judgmentId: 同じ PR の同じ指摘は同じ id（二重に数えない）', () => {
    assert.equal(J.judgmentId(entry()), J.judgmentId(entry({ reason: '別の言い方' })));
    assert.notEqual(J.judgmentId(entry()), J.judgmentId(entry({ ref: 'Q2' })));
    assert.notEqual(J.judgmentId(entry({ ref: null })), J.judgmentId(entry({ ref: null, title: '別の判断' })));
});

test('dueJudgmentGroups: 同じ鍵のまだ聞いていない判断がしきい値に達したものだけ。聞いた印のあとは数えない', () => {
    const es = [
        entry({ ref: 'Q1' }), entry({ ref: 'Q2' }), entry({ ref: 'Q2' }), // Q2 は二重
        entry({ category: 'layout', ref: 'FYI1' }),
    ];
    assert.deepEqual(J.dueJudgmentGroups(es, { threshold: 3 }), [], '二重は 1 回: wording は 2 件');
    es.push(entry({ ref: 'Q3', pr: 103 }));
    const due = J.dueJudgmentGroups(es, { threshold: 3 });
    assert.deepEqual(due.map((g) => [g.key, g.count]), [['scratch-gui/wording', 3]]);
    assert.equal(due[0].items.length, 3);
    const asked = J.newAskedEntry({ key: 'scratch-gui/wording', ids: due[0].items.map((x) => x.id), issue: 500 }, { nowMs: NOW });
    assert.equal(J.validateJudgment(asked).ok, true);
    assert.deepEqual(J.dueJudgmentGroups([...es, asked], { threshold: 3 }), [], '聞いたものは数えない');
    assert.equal(J.DEFAULT_JUDGMENT_ASK_THRESHOLD, 3);
});

test('dueJudgmentGroups: 台帳の合計（まだ聞いていないもの）がしきい値に達したら、多い鍵から聞く', () => {
    const es = [];
    for (let i = 0; i < 4; i++) es.push(entry({ category: 'wording', ref: `Q${i + 1}` }));
    for (let i = 0; i < 2; i++) es.push(entry({ category: 'layout', ref: `FYI${i + 1}` }));
    for (let i = 0; i < 2; i++) es.push(entry({ category: 'state', ref: `FYI${i + 10}` }));
    const due = J.dueJudgmentGroups(es, { threshold: 5, totalThreshold: 8 });
    assert.deepEqual(due.map((g) => g.key), ['scratch-gui/wording', 'scratch-gui/layout', 'scratch-gui/state']);
    assert.deepEqual(J.dueJudgmentGroups(es, { threshold: 5, totalThreshold: 9 }), []);
});

test('judgmentQuestions: 1 問に数件の具体例を並べ、モニターの質問の形になる', () => {
    const es = [entry({ ref: 'Q1' }), entry({ ref: 'Q2', kind: 'not-adopted' }), entry({ ref: 'Q3' }), entry({ ref: 'Q4' })];
    const due = J.dueJudgmentGroups(es, { threshold: 3 });
    const q = J.judgmentQuestions(due);
    assert.equal(normalizeAskInput({ questions: q }).ok, true);
    assert.equal(q.length, 1);
    assert.equal(q[0].recommended, 'a');
    assert.match(q[0].text, /scratch-gui\/wording/);
    assert.match(q[0].text, /PR #102/);
    assert.equal((q[0].text.match(/^- /gm) || []).length, J.MAX_EXAMPLES, '具体例は数件まで');
    assert.deepEqual(q[0].options.map((o) => o.key), ['a', 'b', 'c']);
});

test('judgmentCheckPlan: 開いた確かめの Issue があれば出さない。たまっていれば Issue と聞いた印を作る', () => {
    const es = [entry({ ref: 'Q1' }), entry({ ref: 'Q2' }), entry({ ref: 'Q3' })];
    assert.equal(J.judgmentCheckPlan(es, { openIssue: 9 }).action, 'wait');
    assert.equal(J.judgmentCheckPlan([], {}).action, 'none');
    const p = J.judgmentCheckPlan(es, { threshold: 3, assignee: 'me' });
    assert.equal(p.action, 'create');
    assert.match(p.title, /^chore\(autopilot\): /);
    assert.ok(p.title.includes(J.JUDGMENT_CHECK_SEARCH_PHRASE));
    assert.match(p.body, /^<!-- autopilot-judgment-check assignee=me keys=scratch-gui\/wording -->/);
    assert.match(p.body, /docs\/autopilot\/judgment-persona\.md/);
    assert.equal(p.questions.length, 1);
    assert.deepEqual(p.asked.map((a) => [a.key, a.ids.length]), [['scratch-gui/wording', 3]]);
    assert.deepEqual(J.judgmentCheckIntents(), [{ field: 'Status', value: 'Sprint Backlog' }, { field: 'Kind', value: 'Issue' }]);
});

test('pickJudgmentCheckIssue: Bot が作った、同じ担当（古い目印は担当なし）の開いたもの（#4646）', () => {
    const bot = { login: require('../src/phases').getAutopilotBot().login, type: 'Bot' };
    const m = (who) => J.judgmentCheckMarker(['a/b'], who);
    assert.equal(J.pickJudgmentCheckIssue([
        { number: 1, firstLine: m('me'), user: bot, state: 'open' },
        { number: 2, firstLine: m('me'), user: bot, state: 'closed' },
        { number: 3, firstLine: m('you'), user: bot },
        { number: 4, firstLine: m('me'), user: { login: 'x', type: 'User' } },
    ], 'me'), 1);
    assert.equal(J.pickJudgmentCheckIssue([{ number: 5, firstLine: '<!-- autopilot-judgment-check keys=a/b -->', user: bot }], 'me'), 5);
    assert.equal(J.pickJudgmentCheckIssue([], 'me'), null);
});

test('decisionsToJudgments: EPIC の決定待ちから見送り（not-adopted）を取り込み、ai-decision は取り込まない', () => {
    const body = renderEpicDecisionsComment([
        normalizeDecision({ kind: 'not-adopted', issue: 12, pr: 34, ref: 'FYI2', title: '色を変える指摘', recommendation: '今のまま', alternatives: ['濃くする'] }),
        normalizeDecision({ kind: 'not-adopted', issue: 12, pr: 34, ref: 'Q1', title: '並べる順', recommendation: '今のまま' }),
        normalizeDecision({ kind: 'ai-decision', issue: 13, title: '名前', recommendation: 'A', alternatives: ['B'] }),
    ]);
    const inputs = J.decisionsToJudgments([{ id: 1, body }], { epic: 10 });
    assert.deepEqual(inputs.map((x) => [x.kind, x.category, x.ref, x.epic, x.pr]), [
        ['not-adopted', 'fyi-skip', 'FYI2', 10, 34],
        ['not-adopted', 'question-skip', 'Q1', 10, 34],
    ]);
});

test('io: 足す・読む・取り込みは二重にしない', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'judg-'));
    assert.deepEqual(Jio.readJudgments(root), []);
    assert.equal(Jio.addJudgment(root, { kind: 'unsure', area: 'autopilot', category: 'naming', title: 't', issue: 1 }, NOW).ok, true);
    assert.equal(Jio.addJudgment(root, { title: '' }, NOW).ok, false);
    const r1 = Jio.importJudgments(root, [{ kind: 'not-adopted', category: 'fyi-skip', title: 'x', pr: 3, ref: 'FYI1', epic: 2 }], NOW);
    const r2 = Jio.importJudgments(root, [{ kind: 'not-adopted', category: 'fyi-skip', title: 'x', pr: 3, ref: 'FYI1', epic: 2 }], NOW);
    assert.deepEqual([r1.added, r2.added], [1, 0]);
    assert.equal(Jio.readJudgments(root).length, 2);
    Jio.appendAsked(root, [{ key: 'general/fyi-skip', ids: ['a'], issue: 5 }], NOW);
    assert.equal(Jio.readJudgments(root).filter((e) => e.type === 'asked').length, 1);
});
