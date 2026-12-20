'use strict';

// 答えの無い質問のコメントがある Issue に、daemon が着手しない（#4410）。
// リリース確認で作った相談の子に 🙋 が付かず、`bin/autopilot-ask` の質問に答えないまま実装まで進んだ。

const test = require('node:test');
const assert = require('node:assert');

const {
    monitorQuestionsMarker, monitorAnswerMarker, pendingMonitorQuestions, questionsHoldPlan,
    questionsHoldMarker, QUESTIONS_HOLD_PHASES, needsPendingQuestionsCheck, setAutopilotBot, HITL_LABEL,
} = require('../src/phases');
const daemon = require('../src/daemon');

setAutopilotBot({ login: 'smalruby3-editor-bot[bot]', id: 297607354 });
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const HUMAN = { login: 'takaokouji', type: 'User' };

const q = (issue, round, at, user = BOT) => ({ id: `q${round}`, user, createdAt: at, body: `${monitorQuestionsMarker(issue, round)}\n**🙋 autopilot からの質問**` });
const ans = (issue, round, at, user = BOT) => ({ id: `a${round}`, user, createdAt: at, body: `${monitorAnswerMarker(issue, round, 'q1')}\n答え` });

test('質問のコメントが無ければ、待つ質問は無い', () => {
    assert.strictEqual(pendingMonitorQuestions([{ id: 1, user: HUMAN, body: 'hello' }], 10), null);
    assert.strictEqual(pendingMonitorQuestions([], 10), null);
});

test('答えの無い質問は、待つ質問として round と時刻を返す', () => {
    const p = pendingMonitorQuestions([q(10, 1, '2026-12-20T00:00:00Z')], 10);
    assert.deepStrictEqual({ round: p.round, at: p.at }, { round: 1, at: Date.parse('2026-12-20T00:00:00Z') });
});

test('同じ round の答えのコメント（Bot）があれば、待たない', () => {
    assert.strictEqual(pendingMonitorQuestions([q(10, 1, '2026-12-20T00:00:00Z'), ans(10, 1, '2026-12-20T01:00:00Z')], 10), null);
});

test('前の round の答えだけでは、新しい round の質問を待つ', () => {
    const p = pendingMonitorQuestions([
        q(10, 1, '2026-12-20T00:00:00Z'), ans(10, 1, '2026-12-20T01:00:00Z'), q(10, 2, '2026-12-20T02:00:00Z'),
    ], 10);
    assert.strictEqual(p.round, 2);
});

test('質問より後に人間のコメントがあれば（GitHub で答えた）、待たない', () => {
    assert.strictEqual(pendingMonitorQuestions([q(10, 1, '2026-12-20T00:00:00Z'), { id: 9, user: HUMAN, body: 'a にします', createdAt: '2026-12-20T03:00:00Z' }], 10), null);
});

test('質問より前の人間のコメント・Bot のほかのコメントは答えにしない', () => {
    const p = pendingMonitorQuestions([
        { id: 8, user: HUMAN, body: '前のコメント', createdAt: '2026-12-19T00:00:00Z' },
        q(10, 1, '2026-12-20T00:00:00Z'),
        { id: 9, user: BOT, body: '<!-- autopilot-sticky-status -->', createdAt: '2026-12-20T03:00:00Z' },
    ], 10);
    assert.strictEqual(p.round, 1);
});

test('Bot でない人が書いた質問の目印は信じない', () => {
    assert.strictEqual(pendingMonitorQuestions([q(10, 1, '2026-12-20T00:00:00Z', HUMAN)], 10), null);
    assert.strictEqual(pendingMonitorQuestions([q(10, 1, '2026-12-20T00:00:00Z', { login: BOT.login, type: 'User' })], 10), null);
});

test('ほかの Issue の質問の目印は数えない', () => {
    assert.strictEqual(pendingMonitorQuestions([q(11, 1, '2026-12-20T00:00:00Z')], 10), null);
});

test('待つ質問が無ければ、着手してよい', () => {
    assert.deepStrictEqual(questionsHoldPlan(null, [], [], 10), { action: 'ok' });
});

test('答えの無い質問があり、🙋 を外していなければ、止めて説明を書く', () => {
    const comments = [q(10, 1, '2026-12-20T00:00:00Z')];
    const plan = questionsHoldPlan(pendingMonitorQuestions(comments, 10), [], comments, 10);
    assert.strictEqual(plan.action, 'hold');
    assert.strictEqual(plan.round, 1);
    assert.ok(plan.body.startsWith(questionsHoldMarker(10, 1)));
    assert.match(plan.body, /🙋/);
});

test('質問より後に 🙋 を外していれば（人間が答えずに進めた）、着手してよい（出口を残す）', () => {
    const comments = [q(10, 1, '2026-12-20T00:00:00Z')];
    const plan = questionsHoldPlan(pendingMonitorQuestions(comments, 10), [{ at: Date.parse('2026-12-20T05:00:00Z'), human: true }], comments, 10);
    assert.deepStrictEqual(plan, { action: 'ok' });
});

test('質問より前に 🙋 を外しただけなら止める', () => {
    const comments = [q(10, 1, '2026-12-20T00:00:00Z')];
    const plan = questionsHoldPlan(pendingMonitorQuestions(comments, 10), [{ at: Date.parse('2026-12-19T05:00:00Z'), human: true }], comments, 10);
    assert.strictEqual(plan.action, 'hold');
});

test('同じ round の説明が Bot で書いてあれば、説明は書き直さない（🙋 は付ける）', () => {
    const comments = [q(10, 1, '2026-12-20T00:00:00Z'), { id: 5, user: BOT, body: `${questionsHoldMarker(10, 1)}\n説明`, createdAt: '2026-12-20T00:10:00Z' }];
    const plan = questionsHoldPlan(pendingMonitorQuestions(comments, 10), [], comments, 10);
    assert.strictEqual(plan.action, 'hold');
    assert.strictEqual(plan.body, null);
});

test('止める確かめは、Issue に手をつける段（triage・implement・decompose）だけ', () => {
    assert.deepStrictEqual([...QUESTIONS_HOLD_PHASES].sort(), ['decompose', 'implement', 'triage']);
});

test('確かめるのは New Item / Sprint Backlog から始めるときだけ（🙋 を外して開いた段は、外したことが人間の合図）', () => {
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'triage' }), true);
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'triage', status: 'New Item' }), true);
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'implement', status: 'Sprint Backlog' }), true);
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'decompose', status: 'Sprint Backlog' }), true);
    // Blocked・In Progress は面の同期の対象で、止めて付けた 🙋 を同じ tick の古い item が外し、その記録で進んでしまう
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'implement', status: 'Blocked' }), false);
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'triage', status: 'In Progress' }), false);
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'decompose', status: 'In Progress' }), false);
    assert.strictEqual(needsPendingQuestionsCheck({ phase: 'review', status: 'In Progress' }), false);
    assert.strictEqual(needsPendingQuestionsCheck(null), false);
});

// ---- daemon の I/O（deps の差し替え）----

const cfg = { repo: 'smalruby/smalruby3-editor' };
const ioFor = (comments, unlabels = [], calls = []) => ({
    readToken: async () => 'read', botToken: async () => 'bot',
    listIssueComments: async () => comments,
    getIssueHitlUnlabels: async () => { calls.push('unlabels'); return unlabels; },
    postIssueComment: async (repo, n, body) => calls.push(['comment', n, body.split('\n')[0]]),
    editLabels: async (repo, n, type, diff) => calls.push(['labels', n, type, diff]),
});

test('checkPendingQuestions: 待つ質問が無ければ ok（timeline を読まない）', async () => {
    const calls = [];
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'implement' }, cfg, {}, () => {}, ioFor([], [], calls));
    assert.strictEqual(r, 'ok');
    assert.deepStrictEqual(calls, []);
});

test('checkPendingQuestions: 答えの無い質問があれば hold（説明と 🙋）', async () => {
    const calls = [];
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'implement' }, cfg, {}, () => {}, ioFor([q(10, 1, '2026-12-20T00:00:00Z')], [], calls));
    assert.strictEqual(r, 'hold');
    assert.deepStrictEqual(calls, ['unlabels', ['comment', 10, questionsHoldMarker(10, 1)], ['labels', 10, 'issue', { add: [HITL_LABEL] }]]);
});

test('checkPendingQuestions: 答えがあれば ok', async () => {
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'implement' }, cfg, {}, () => {},
        ioFor([q(10, 1, '2026-12-20T00:00:00Z'), ans(10, 1, '2026-12-20T01:00:00Z')]));
    assert.strictEqual(r, 'ok');
});

test('checkPendingQuestions: ほかの段（review など）は確かめない', async () => {
    const calls = [];
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'review' }, cfg, {}, () => {}, ioFor([q(10, 1, '2026-12-20T00:00:00Z')], [], calls));
    assert.strictEqual(r, 'ok');
    assert.deepStrictEqual(calls, []);
});

test('checkPendingQuestions: 🙋 を外して開いた段（Blocked から）は確かめない', async () => {
    const calls = [];
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'implement', status: 'Blocked' }, cfg, {}, () => {}, ioFor([q(10, 1, '2026-12-20T00:00:00Z')], [], calls));
    assert.strictEqual(r, 'ok');
    assert.deepStrictEqual(calls, []);
});

test('checkPendingQuestions: Bot のトークンが取れなければ unavailable（例外で Blocked にしない）', async () => {
    const io = { ...ioFor([q(10, 1, '2026-12-20T00:00:00Z')]), botToken: async () => { throw new Error('no key'); } };
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'implement' }, cfg, {}, () => {}, io);
    assert.strictEqual(r, 'unavailable');
});

test('checkPendingQuestions: コメントを読めなければ unavailable（この回は見送る）', async () => {
    const io = { ...ioFor([]), listIssueComments: async () => { throw new Error('net'); } };
    const r = await daemon.checkPendingQuestions({ issue: 10, phase: 'implement' }, cfg, {}, () => {}, io);
    assert.strictEqual(r, 'unavailable');
});
