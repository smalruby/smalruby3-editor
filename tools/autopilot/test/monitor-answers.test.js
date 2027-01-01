'use strict';
/**
 * モニターで答える（ui-policy §8 の U1・U2）: phases.js の純粋関数と monitor-answers.js の置き場・受け口。
 * GitHub の I/O は deps で差し替える（実 GitHub に触らない）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const {
    monitorQuestionsMarker, monitorAnswerMarker, planMonitorQuestionsComment, renderMonitorQuestionsComment,
    normalizeMonitorAnswerBody, planMonitorAnswer, planMonitorAnswerComments, renderMonitorAnswersForPrompt,
    monitorQuestionsView, pruneMonitorReleases, selectClosedAnswerIssues, selectUnlistedAnswerIssues, withMonitorReleases, hitlLabelAction, labelActions,
    phasePromptCommand, phaseForItem, HITL_LABEL,
} = require('../src/phases');
const {
    createAnswerStore, answerOnce, recordHitlQuestions, proceedMonitorAnswer, deliverMonitorAnswers,
} = require('../src/monitor-answers');

const QUESTIONS = [
    { id: 'q1', text: 'どちらの案にしますか', options: [{ key: 'a', label: '案 A', desc: '速い' }, { key: 'b', label: '案 B' }], recommended: 'a' },
    { id: 'q2', text: '名前は', options: [{ key: 'keep', label: 'そのまま' }] },
];
const entry = (over = {}) => ({ issue: 7, phase: 'triage', round: 2, questions: QUESTIONS, status: 'open', drafts: {}, ...over });

test('questions comment: marker, recommended, sanitized text', () => {
    const body = renderMonitorQuestionsComment(7, 1, [{ ...QUESTIONS[0], text: 'token ghp_abcdefghijklmnopqrstuvwxyz0123' }], { phase: 'triage', reason: 'r' });
    assert.ok(body.startsWith(monitorQuestionsMarker(7, 1)));
    assert.ok(body.includes('`a` 案 A — 速い **（おすすめ）**'));
    assert.ok(!body.includes('ghp_abcdefghijklmnopqrstuvwxyz0123'));
});

test('planMonitorQuestionsComment: first is round 1, same questions skip, new questions next round', () => {
    const p1 = planMonitorQuestionsComment([], 7, QUESTIONS, { phase: 'triage' });
    assert.deepEqual([p1.action, p1.round], ['post', 1]);
    const comments = [{ id: 11, body: p1.body }, { id: 12, body: monitorQuestionsMarker(8, 5) }];
    assert.deepEqual(planMonitorQuestionsComment(comments, 7, QUESTIONS, { phase: 'triage' }).action, 'skip');
    const p2 = planMonitorQuestionsComment(comments, 7, [QUESTIONS[1]], { phase: 'triage' });
    assert.deepEqual([p2.action, p2.round], ['post', 2]);
});

test('normalizeMonitorAnswerBody: validates shape', () => {
    assert.equal(normalizeMonitorAnswerBody({ issue: 7, answers: [{ q: 'q1', key: 'a' }] }).ok, false); // proceed 必須
    assert.equal(normalizeMonitorAnswerBody({ issue: 0, answers: [], proceed: true }).ok, false);
    assert.equal(normalizeMonitorAnswerBody({ issue: 7, answers: [{ q: 'q1' }], proceed: false }).ok, false); // key か note
    assert.equal(normalizeMonitorAnswerBody({ issue: 7, answers: [{ q: 'q1', note: 'x'.repeat(2001) }], proceed: false }).ok, false);
    const n = normalizeMonitorAnswerBody({ issue: '7', answers: [{ q: 'q1', note: ' 別案で ' }], proceed: false });
    assert.deepEqual(n, { ok: true, issue: 7, answers: [{ q: 'q1', key: null, note: '別案で' }], proceed: false });
});

test('planMonitorAnswer: drafts merge, unknown q/key rejected, proceed needs all answers', () => {
    assert.equal(planMonitorAnswer(null, { answers: [] }, 1).status, 404);
    assert.equal(planMonitorAnswer(entry({ status: 'answered' }), { answers: [] }, 1).status, 409);
    assert.equal(planMonitorAnswer(entry(), { answers: [{ q: 'zz', key: 'a' }] }, 1).status, 400);
    assert.equal(planMonitorAnswer(entry(), { answers: [{ q: 'q1', key: 'z' }] }, 1).status, 400);
    const partial = planMonitorAnswer(entry(), { answers: [{ q: 'q1', key: 'a', note: null }], proceed: true }, 1);
    assert.equal(partial.status, 400);
    assert.match(partial.error, /q2/);
    const ok = planMonitorAnswer(entry({ drafts: { q1: { key: 'b', note: 'メモ', at: 1 } } }),
        { answers: [{ q: 'q2', key: 'keep', note: null }], proceed: true }, 5);
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.records, [
        { q: 'q1', key: 'b', label: '案 B', note: 'メモ', at: 1 },
        { q: 'q2', key: 'keep', label: 'そのまま', note: null, at: 5 },
    ]);
});

test('planMonitorAnswerComments: one comment per question, same answer is not written twice', () => {
    const recs = [{ q: 'q1', key: 'a', label: '案 A', note: null }, { q: 'q2', key: null, label: null, note: 'note' }];
    const first = planMonitorAnswerComments([], 7, entry(), recs);
    assert.deepEqual(first.map((p) => p.action), ['post', 'post']);
    assert.ok(first[0].body.startsWith(monitorAnswerMarker(7, 2, 'q1')));
    assert.ok(first[1].body.includes('メモで答えた'));
    const comments = first.map((p, i) => ({ id: i + 1, body: p.body }));
    assert.deepEqual(planMonitorAnswerComments(comments, 7, entry(), recs).map((p) => p.action), ['skip', 'skip']);
    const changed = planMonitorAnswerComments(comments, 7, entry(), [{ ...recs[0], key: 'b', label: '案 B' }]);
    assert.deepEqual([changed[0].action, changed[0].keepId], ['patch', 1]);
    // 次の round の同じ ID は前の答えを上書きしない
    assert.equal(planMonitorAnswerComments(comments, 7, entry({ round: 3 }), [recs[0]])[0].action, 'post');
});

test('renderMonitorAnswersForPrompt and phasePromptCommand pass answers to the worker', () => {
    const text = renderMonitorAnswersForPrompt(7, entry({ records: [{ q: 'q1', key: 'a', label: '案 A', note: '急ぎ' }] }));
    assert.ok(text.includes('## q1. どちらの案にしますか'));
    assert.ok(text.includes('`a` 案 A'));
    assert.ok(text.includes('急ぎ'));
    assert.ok(!phasePromptCommand('autopilot-triage', 7, '/p').includes('Read し、その答え'));
    assert.ok(phasePromptCommand('autopilot-triage', 7, '/p', { answersFile: '/w/tmp/a.md' }).includes('/w/tmp/a.md'));
});

test('monitorQuestionsView: answered counts for open and answered entries', () => {
    const v = monitorQuestionsView({
        7: entry({ askedAt: '2026-01-02T00:00:00Z', drafts: { q1: { key: 'a', note: null, at: 1 } } }),
        8: entry({ issue: 8, askedAt: '2026-01-01T00:00:00Z', status: 'answered', records: [{ q: 'q1' }, { q: 'q2' }] }),
    });
    assert.deepEqual(v.map((e) => [e.issue, e.status, e.answered, e.total]), [[8, 'answered', 2, 2], [7, 'open', 1, 2]]);
});

test('monitor releases: prune when the list shows 🙋 gone, and mark ctx', () => {
    const r = pruneMonitorReleases({ 7: { at: 1, seenGone: false }, 8: { at: 2, seenGone: false }, 9: { at: 3, seenGone: false } },
        [{ issue: 7, hitlLabel: true }, { issue: 8, hitlLabel: false }]);
    assert.deepEqual(r, { 7: { at: 1, seenGone: false } });
    assert.deepEqual(withMonitorReleases({ 7: { pr: 3 } }, r), { 7: { pr: 3, monitorReleased: true } });
});

test('#3596: monitor releases of a Blocked item survive the fresh list until the worker starts', () => {
    // daemon が先に 🙋 を外すので、次の tick の一覧は 🙋 が無い。Blocked のままなら覚えを残す
    const items = [
        { issue: 7, status: 'Blocked', aiStatus: 'Implementing', hitlLabel: false },
        { issue: 8, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
    ];
    const r = pruneMonitorReleases({ 7: { at: 1, seenGone: false }, 8: { at: 2, seenGone: false } }, items);
    assert.deepEqual(r, { 7: { at: 1, seenGone: true } });
    const ctx = withMonitorReleases({}, r)[7];
    assert.equal(phaseForItem(items[0], ctx), 'implement', 'モニターで答えた実作業の判断待ちは元のフェーズへ');
    // ラベルを外しただけ（覚えが無い）の Blocked は従来どおり triage
    assert.equal(phaseForItem(items[0], {}), 'triage');
});

test('#3601: a 🙋 re-added after the list showed it gone clears the monitor release', () => {
    const blocked = (hitlLabel) => [{ issue: 7, status: 'Blocked', aiStatus: 'Implementing', hitlLabel }];
    // 1 tick 目: 一覧の読み直しが遅れて 🙋 が残って見える → 覚えを残す（まだ外れて見えていない）
    let r = pruneMonitorReleases({ 7: { at: 1, seenGone: false } }, blocked(true));
    assert.deepEqual(r, { 7: { at: 1, seenGone: false } });
    assert.equal(phaseForItem(blocked(true)[0], withMonitorReleases({}, r)[7]), 'implement');
    // 2 tick 目: 一覧で 🙋 が外れて見えた（worker はまだ起きていない）→ 外れて見えたことを覚える
    r = pruneMonitorReleases(r, blocked(false));
    assert.deepEqual(r, { 7: { at: 1, seenGone: true } });
    // 3 tick 目: 人間が 🙋 を付け直した → 覚えを消し、付け直した 🙋 を守る
    r = pruneMonitorReleases(r, blocked(true));
    assert.deepEqual(r, {});
    assert.equal(phaseForItem(blocked(true)[0], withMonitorReleases({}, r)[7] || {}), null);
});

test('#3601: an old number-shaped release is read as not yet seen gone', () => {
    assert.deepEqual(pruneMonitorReleases({ 7: 5 }, [{ issue: 7, status: 'Blocked', hitlLabel: true }]), { 7: { at: 5, seenGone: false } });
    assert.deepEqual(pruneMonitorReleases({ 7: 5 }, [{ issue: 7, status: 'Blocked', hitlLabel: false }]), { 7: { at: 5, seenGone: true } });
});

test('hitlLabelAction: monitorReleased does not re-add 🙋 from a stale item (force still adds)', () => {
    const stale = { status: 'Blocked', hitlLabel: true };
    assert.equal(hitlLabelAction(stale, false, {}), 'add'); // これまでの挙動
    assert.equal(hitlLabelAction(stale, false, { monitorReleased: true }), null);
    assert.equal(hitlLabelAction(stale, true, { monitorReleased: true }), 'remove');
    assert.equal(hitlLabelAction(stale, false, { monitorReleased: true, force: true }), 'add');
    assert.ok(!labelActions(stale, [], { monitorReleased: true }).add.includes(HITL_LABEL));
});

test('store: drafts persist to file, take returns only answered entries', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ap-answers-')), 'monitor-answers.json');
    const s1 = createAnswerStore({ file, now: () => 0 });
    s1.setQuestions(7, { phase: 'triage', round: 1, questions: QUESTIONS });
    s1.saveDrafts(7, { q1: { key: 'a', note: null, at: 1 } });
    const s2 = createAnswerStore({ file });
    assert.deepEqual(s2.get(7).drafts, { q1: { key: 'a', note: null, at: 1 } });
    assert.equal(s2.take(7), null); // 答えていない質問は worker を起こすときに捨てる
    assert.equal(s2.get(7), null);
    s2.setQuestions(8, { phase: 'triage', round: 1, questions: QUESTIONS });
    s2.markAnswered(8, {}, [{ q: 'q1' }]);
    assert.equal(s2.take(8).status, 'answered');
});

test('selectClosedAnswerIssues: 終端 Status の Issue だけを選び、開いている Issue と Project に無い Issue は残す（#3786）', () => {
    const items = [
        { issue: 7, status: 'Close' },
        { issue: 8, status: 'Done' },
        { issue: 9, status: 'Blocked' },
        { issue: 10, status: 'In Progress' },
    ];
    assert.deepEqual(selectClosedAnswerIssues([7, 8, 9, 10, 11], items), [7, 8]);
    assert.deepEqual(selectClosedAnswerIssues(['7', '9'], items), [7]);
    assert.deepEqual(selectClosedAnswerIssues([], items), []);
    assert.deepEqual(selectClosedAnswerIssues([7], null), []);
});

test('selectClosedAnswerIssues: Project に無い Issue は、GitHub で閉じているものだけを選ぶ（#3795）', () => {
    const items = [{ issue: 7, status: 'Close' }, { issue: 9, status: 'Blocked' }];
    // 9 は Project にあるので、閉じていても Status を見る（tick の closed 整合が Close にそろえてから消す）
    assert.deepEqual(selectClosedAnswerIssues([7, 9, 11, '12'], items, new Set([9, 11])), [7, 11]);
    assert.deepEqual(selectClosedAnswerIssues([11], null, [11]), [11]);
});

test('selectUnlistedAnswerIssues: 置き場にあって Project に無い Issue だけを選ぶ（#3795）', () => {
    const items = [{ issue: 7, status: 'Close' }, null, { issue: 9, status: 'Blocked' }];
    assert.deepEqual(selectUnlistedAnswerIssues([7, 9, 11, '12'], items), [11, 12]);
    assert.deepEqual(selectUnlistedAnswerIssues([], items), []);
    assert.deepEqual(selectUnlistedAnswerIssues(undefined, null), []);
});

test('store: prune で閉じた Issue の答え・質問を消し、ファイルにも残さない（#3786）', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ap-answers-')), 'monitor-answers.json');
    const s1 = createAnswerStore({ file, now: () => 0 });
    s1.setQuestions(7, { phase: 'review', round: 2, questions: QUESTIONS });
    s1.markAnswered(7, {}, [{ q: 'q1' }]);
    s1.setQuestions(8, { phase: 'triage', round: 1, questions: QUESTIONS });
    assert.deepEqual(s1.issues(), [7, 8]);
    assert.deepEqual(s1.prune([7, 7, 99]), [7]);
    assert.deepEqual(s1.list().map((q) => q.issue), [8]);
    assert.deepEqual(s1.prune([]), []);
    const s2 = createAnswerStore({ file });
    assert.equal(s2.get(7), null);
    assert.equal(s2.get(8).status, 'open');
});

test('answerOnce: memo only saves locally, proceed calls onProceed once and marks answered', async () => {
    const store = createAnswerStore({ now: () => 0 });
    store.setQuestions(7, { phase: 'triage', round: 1, questions: QUESTIONS });
    let calls = 0;
    const ctx = { store, now: () => 9, onProceed: async () => { calls += 1; return { status: 200, body: { released: true } }; } };
    const memo = await answerOnce(ctx, { issue: 7, answers: [{ q: 'q1', key: 'a' }], proceed: false });
    assert.equal(memo.status, 200);
    assert.equal(calls, 0);
    assert.equal(store.get(7).status, 'open');
    assert.equal((await answerOnce(ctx, { issue: 7, answers: [], proceed: true })).status, 400); // q2 が無い
    const r = await answerOnce(ctx, { issue: 7, answers: [{ q: 'q2', key: 'keep' }], proceed: true });
    assert.equal(r.status, 200);
    assert.equal(calls, 1);
    assert.equal(store.get(7).status, 'answered');
    assert.equal((await answerOnce(ctx, { issue: 7, answers: [], proceed: true })).status, 409); // 二重に進めない
});

test('answerOnce: a failed onProceed keeps the entry open', async () => {
    const store = createAnswerStore();
    store.setQuestions(7, { phase: 'triage', round: 1, questions: [QUESTIONS[1]] });
    const ctx = { store, onProceed: async () => ({ status: 502, body: { error: 'x' } }) };
    assert.equal((await answerOnce(ctx, { issue: 7, answers: [{ q: 'q2', key: 'keep' }], proceed: true })).status, 502);
    assert.equal(store.get(7).status, 'open');
});

const fakeIo = (calls, over = {}) => ({
    botToken: async () => 'bot', readToken: async () => 'read',
    applyCommentPlans: async (repo, n, planFn) => { const plans = planFn(over.comments || []); calls.push(['comments', n, plans.map((p) => p.action)]); return plans; },
    getIssueLabels: async () => over.issueLabels || [HITL_LABEL],
    getIssueMeta: async () => ({ body: '', labels: [HITL_LABEL], parent: null }),
    findPrForIssue: async () => over.pr === undefined ? { number: 70, labels: [HITL_LABEL] } : over.pr,
    editLabels: async (repo, n, type, diff) => { calls.push(['labels', n, type, diff.remove]); },
});

test('recordHitlQuestions: stores questions and writes the marked comment', async () => {
    const calls = [];
    const store = createAnswerStore();
    const r = await recordHitlQuestions(7, { signal: 'hitl', phase: 'triage', reason: 'r', questions: QUESTIONS },
        { cfg: { repo: 'o/r' }, store, log: () => {} }, fakeIo(calls));
    assert.deepEqual(r, { recorded: true, round: 1, action: 'post' });
    assert.deepEqual(calls, [['comments', 7, ['post']]]);
    assert.equal(store.get(7).questions.length, 2);
    assert.deepEqual(await recordHitlQuestions(7, { signal: 'done' }, { store }, fakeIo([])), { recorded: false });
});

test('proceedMonitorAnswer: writes answers, removes 🙋 on Issue and PR, remembers the release', async () => {
    const calls = [];
    const state = { running: new Map(), board: { items: [{ issue: 7, hitlLabel: true }] } };
    const plan = { records: [{ q: 'q1', key: 'a', label: '案 A', note: null }] };
    const r = await proceedMonitorAnswer(7, entry(), plan, { cfg: { repo: 'o/r' }, state, log: () => {}, now: () => 42 }, fakeIo(calls));
    assert.equal(r.status, 200);
    assert.deepEqual(calls, [['comments', 7, ['post']], ['labels', 7, 'issue', [HITL_LABEL]], ['labels', 70, 'pr', [HITL_LABEL]]]);
    assert.deepEqual(state.monitorReleases, { 7: { at: 42, seenGone: false } });
    assert.equal(state.board.items[0].hitlLabel, false);
    // 実行中の worker がいれば受けない
    state.running.set(8, {});
    assert.equal((await proceedMonitorAnswer(8, entry(), plan, { cfg: {}, state, log: () => {} }, fakeIo([]))).status, 409);
});

test('proceedMonitorAnswer: a GitHub failure does not release', async () => {
    const state = { running: new Map() };
    const io = { ...fakeIo([]), applyCommentPlans: async () => { throw new Error('boom'); } };
    const r = await proceedMonitorAnswer(7, entry(), { records: [] }, { cfg: { repo: 'o/r' }, state, log: () => {} }, io);
    assert.equal(r.status, 502);
    assert.equal(state.monitorReleases, undefined);
});

test('deliverMonitorAnswers: writes the answers file once and clears the release', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-wt-'));
    const store = createAnswerStore();
    store.setQuestions(7, { phase: 'triage', round: 1, questions: QUESTIONS });
    store.markAnswered(7, {}, [{ q: 'q1', key: 'a', label: '案 A', note: null }]);
    const state = { answerStore: store, monitorReleases: { 7: 1 } };
    const file = deliverMonitorAnswers(7, cwd, state);
    assert.equal(file, path.join(cwd, 'tmp', 'autopilot-answers-7.md'));
    assert.ok(fs.readFileSync(file, 'utf8').includes('`a` 案 A'));
    assert.deepEqual(state.monitorReleases, {});
    assert.equal(deliverMonitorAnswers(7, cwd, state), null);
});

// ---- 「AI に任せる」（POST /delegate・#2404）
const { normalizeDelegateBody, planDelegate, humanWaitRows } = require('../src/phases');
const { delegateOnce } = require('../src/monitor-answers');

const wait = (over = {}) => ({ issue: 9, itemId: 'PVTI_9', status: 'Sprint Backlog', aiStatus: null, kind: 'Issue', hitlLabel: true, labels: [HITL_LABEL], ...over });

test('normalizeDelegateBody: positive integer issue only', () => {
    assert.equal(normalizeDelegateBody(null).ok, false);
    assert.equal(normalizeDelegateBody({ issue: 0 }).ok, false);
    assert.equal(normalizeDelegateBody({ issue: 1.5 }).ok, false);
    assert.equal(normalizeDelegateBody({ issue: 'abc' }).ok, false);
    assert.deepEqual(normalizeDelegateBody({ issue: '12' }), { ok: true, issue: 12, confirmHumanWork: false });
    // 人間の作業を AI に渡す確かめ（#3167）は true のときだけ
    assert.equal(normalizeDelegateBody({ issue: 12, confirmHumanWork: true }).confirmHumanWork, true);
    assert.equal(normalizeDelegateBody({ issue: 12, confirmHumanWork: 'yes' }).confirmHumanWork, false);
});

test('planDelegate: per item kind', () => {
    // Sprint Backlog の leaf は 🙋 を外すだけ
    assert.deepEqual(planDelegate(wait()), { ok: true, status: 200, action: 'release', intents: [], nextPhase: 'implement' });
    // まだ分解していない EPIC は Sprint Backlog へ（decompose）
    const epic = planDelegate(wait({ status: 'Backlog', kind: 'EPIC' }));
    assert.deepEqual([epic.action, epic.intents, epic.nextPhase], ['decompose', [{ field: 'Status', value: 'Sprint Backlog' }], 'decompose']);
    // 人間ゲートは 🙋 を外すと開く
    assert.equal(planDelegate(wait({ status: 'Review' })).nextPhase, 'address-review');
    assert.equal(planDelegate(wait({ status: 'Blocked' })).nextPhase, 'triage');
    assert.equal(planDelegate(wait({ status: 'Blocked' }), { pr: true }).nextPhase, 'address-review');
    assert.equal(planDelegate(wait({ status: 'Backlog', aiStatus: 'Discussing' })).nextPhase, 'discuss');
    assert.equal(planDelegate(wait({ status: 'In Progress', aiStatus: 'Decomposing', kind: 'EPIC' })).nextPhase, 'decompose');
    assert.equal(planDelegate(wait({ status: 'New Item' })).nextPhase, 'triage');
    // 🧭 トラッカーの継続待ち（リリース確認の checkpoint・#4446）は 🙋 を外して release-check を続ける
    assert.equal(planDelegate(wait({
        status: 'In Progress', aiStatus: 'Awaiting Continuation', kind: 'EPIC', labels: [HITL_LABEL, '🧭 tracking'],
    })).nextPhase, 'release-check');
    // 受けないもの
    const code = (it, o) => planDelegate(it, o).code;
    assert.equal(planDelegate(null).status, 404);
    assert.equal(code(wait({ hitlLabel: false })), 'not-human-wait');
    assert.equal(code(wait(), { running: true }), 'running');
    assert.equal(code(wait(), { openQuestions: true }), 'open-questions');
    assert.equal(code(wait({ status: 'Backlog' })), 'human-work');
    assert.equal(code(wait({ status: 'In Progress', aiStatus: 'EPIC Decomposed', kind: 'EPIC' })), 'tracker');
    assert.equal(code(wait({ status: 'Sprint Backlog', kind: 'EPIC', labels: [HITL_LABEL, '🧭 tracking'] })), 'tracker');
    assert.equal(code(wait({ status: 'Icebox' })), 'resting');
    assert.equal(code(wait({ status: 'Close' })), 'resting');
    assert.equal(code(wait({ status: 'In Progress', aiStatus: null })), 'no-ai-phase'); // セッションの作業
    assert.ok(planDelegate(wait({ status: 'Backlog' })).status >= 400);
});

test('planDelegate: トラッカーのリリース確認の続き（Awaiting Continuation）は断らず release-check へ（#4353）', () => {
    const it = wait({ status: 'In Progress', aiStatus: 'Awaiting Continuation', kind: 'EPIC', labels: [HITL_LABEL, '🧭 tracking'] });
    assert.deepEqual(planDelegate(it), { ok: true, status: 200, action: 'release', intents: [], nextPhase: 'release-check' });
    // 分解済みで子の実装を待っている EPIC は今までどおり断る
    assert.equal(planDelegate({ ...it, aiStatus: 'EPIC Decomposed' }).code, 'tracker');
});

test('humanWaitRows: only 🙋 non-terminal items, with delegate availability', () => {
    const rows = humanWaitRows([
        wait({ issue: 1, title: 't1' }),
        wait({ issue: 2, status: 'Backlog' }),
        wait({ issue: 3, hitlLabel: false }),
        wait({ issue: 4, status: 'Close' }),
        wait({ issue: 5 }),
    ], { running: [5], questionIssues: [] });
    assert.deepEqual(rows.map((r) => r.issue), [1, 2, 5]);
    assert.deepEqual(rows[0], { issue: 1, title: 't1', status: 'Sprint Backlog', aiStatus: null, kind: 'Issue', delegate: { ok: true, action: 'release', nextPhase: 'implement' } });
    assert.equal(rows[1].delegate.code, 'human-work');
    assert.equal(rows[2].delegate.code, 'running');
});

const delegateIo = (calls, over = {}) => ({
    botToken: async () => 'bot', readToken: async () => 'read',
    getIssueLabels: async () => [HITL_LABEL],
    // 押したときの見直し（D1）。ラベルは getIssueLabels の差し替えに合わせる
    async getIssueMeta() { return { state: over.state || 'OPEN', body: '合意: 2026-12-30', labels: await this.getIssueLabels() }; },
    findPrForIssue: async () => over.pr === undefined ? { number: 90, labels: [HITL_LABEL] } : over.pr,
    editLabels: async (repo, n, type, diff) => { calls.push(['labels', n, type, diff.remove]); },
    applyIntents: async (ctx, itemId, intents) => {
        if (over.failIntents) throw new Error('boom ghp_abcdefghijklmnopqrstuvwxyz0123');
        calls.push(['intents', itemId, intents]);
    },
});

test('delegateOnce: releases 🙋 (Issue and PR), remembers it, then asks for a tick', async () => {
    const calls = [];
    const ticks = [];
    const state = { running: new Map(), board: { items: [wait()] } };
    const ctx = { cfg: { repo: 'o/r' }, state, log: () => {}, now: () => 5, afterRelease: (n) => ticks.push(n) };
    const r = await delegateOnce(ctx, { issue: 9 }, delegateIo(calls));
    assert.deepEqual(r, { status: 200, body: { ok: true, issue: 9, action: 'release', nextPhase: 'implement' } });
    assert.deepEqual(calls, [['labels', 9, 'issue', [HITL_LABEL]], ['labels', 90, 'pr', [HITL_LABEL]]]);
    assert.deepEqual(state.monitorReleases, { 9: { at: 5, seenGone: false } });
    assert.equal(state.board.items[0].hitlLabel, false);
    assert.deepEqual(state.board.items[0].labels, []);
    assert.deepEqual(ticks, [9]);
    // もう 🙋 が無いので二度目は受けない
    assert.equal((await delegateOnce(ctx, { issue: 9 }, delegateIo([]))).status, 409);
});

test('delegateOnce: 「いまはできない」の断り（worker が走っている・処理中）にだけ notNow を付ける（#3026）', async () => {
    const state = { running: new Map([[9, {}]]), board: { items: [wait()] } };
    const ctx = { cfg: { repo: 'o/r' }, state, log: () => {}, now: () => 5 };
    const running = await delegateOnce(ctx, { issue: 9 }, delegateIo([]));
    assert.equal(running.status, 409);
    assert.equal(running.body.code, 'running');
    assert.equal(running.body.notNow, true);
    // 処理中の二度押し（in-flight）
    state.running = new Map();
    let release;
    const gate = new Promise((r) => { release = r; });
    const slow = { ...delegateIo([]), editLabels: () => gate };
    const first = delegateOnce(ctx, { issue: 9 }, slow);
    await new Promise((r) => setImmediate(r));
    const dup = await delegateOnce(ctx, { issue: 9 }, delegateIo([]));
    assert.equal(dup.body.code, 'in-flight');
    assert.equal(dup.body.notNow, true);
    release();
    await first;
    // 直す必要のある断り（🙋 が無い）には付けない
    const nohitl = await delegateOnce({ ...ctx, state: { running: new Map(), board: { items: [wait({ hitlLabel: false, labels: [] })] } } }, { issue: 9 }, delegateIo([]));
    assert.equal(nohitl.body.code, 'not-human-wait');
    assert.equal(nohitl.body.notNow, undefined);
});

test('answerOnce / proceedMonitorAnswer: 処理中の二度押しと worker が走っている断りに notNow を付ける（#3026）', async () => {
    const store = createAnswerStore({ now: () => 0 });
    store.setQuestions(7, { phase: 'triage', round: 1, questions: [QUESTIONS[0]] });
    let release;
    const ctx = { store, now: () => 9, onProceed: () => new Promise((r) => { release = () => r({ status: 200, body: {} }); }) };
    const first = answerOnce(ctx, { issue: 7, answers: [{ q: 'q1', key: 'a' }], proceed: true });
    const dup = await answerOnce(ctx, { issue: 7, answers: [{ q: 'q1', key: 'a' }], proceed: true });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.notNow, true);
    release();
    await first;
    const r = await proceedMonitorAnswer(7, store.get(7), {}, { cfg: { repo: 'o/r' }, state: { running: new Map([[7, {}]]) }, log: () => {} });
    assert.equal(r.status, 409);
    assert.equal(r.body.notNow, true);
});

test('delegateOnce: 押したときに GitHub でもう変わっていたら、頼まずに板の行を直す（D1・#6028）', async () => {
    const run = async (over, io) => {
        const calls = [];
        const state = { running: new Map(), board: { items: [wait(over)] } };
        const ctx = { cfg: { repo: 'o/r', projectId: 'P', fields: {} }, state, log: () => {}, now: () => 1 };
        return { r: await delegateOnce(ctx, { issue: 9 }, io(calls)), calls, state };
    };
    // 人間が GitHub で 🙋 を外していた（もう AI の番）
    const gone = await run({}, (c) => ({ ...delegateIo(c), getIssueLabels: async () => [] }));
    assert.deepEqual([gone.r.status, gone.r.body.code, gone.r.body.notNow], [409, 'already-released', true]);
    assert.match(gone.r.body.message, /頼まずに/);
    assert.deepEqual(gone.calls, []);
    assert.equal(gone.state.board.items[0].hitlLabel, false);
    assert.equal(gone.state.monitorReleases, undefined);
    // 人間が GitHub で閉じていた
    const closed = await run({ status: 'Backlog', kind: 'EPIC' }, (c) => delegateIo(c, { state: 'CLOSED' }));
    assert.equal(closed.r.body.code, 'already-closed');
    assert.deepEqual(closed.calls, []);
    assert.deepEqual([closed.state.board.items[0].status, closed.state.board.items[0].hitlLabel], ['Close', false]);
    // Backlog は 🙋 が無くても Status を動かさないと進まないので、外れていても受ける
    const epic = await run({ status: 'Backlog', kind: 'EPIC' }, (c) => ({ ...delegateIo(c, { pr: null }), getIssueLabels: async () => [] }));
    assert.equal(epic.r.body.action, 'decompose');
});

test('delegateOnce: Backlog EPIC moves to Sprint Backlog before releasing 🙋', async () => {
    const calls = [];
    const state = { running: new Map(), board: { items: [wait({ status: 'Backlog', kind: 'EPIC' })] } };
    const r = await delegateOnce({ cfg: { repo: 'o/r', projectId: 'P', fields: {} }, state, log: () => {}, now: () => 1 },
        { issue: 9 }, delegateIo(calls, { pr: null }));
    assert.equal(r.body.action, 'decompose');
    assert.deepEqual(calls, [['intents', 'PVTI_9', [{ field: 'Status', value: 'Sprint Backlog' }]], ['labels', 9, 'issue', [HITL_LABEL]]]);
    assert.equal(state.board.items[0].status, 'Sprint Backlog');
});

test('delegateOnce: rejects bad input, unknown items, open questions; failures keep 🙋 and are sanitized', async () => {
    const base = () => ({ running: new Map(), board: { items: [wait()] } });
    const ctx = (state) => ({ cfg: { repo: 'o/r' }, state, log: () => {}, now: () => 1 });
    assert.equal((await delegateOnce(ctx(base()), { issue: -1 }, delegateIo([]))).status, 400);
    assert.equal((await delegateOnce(ctx(base()), { issue: 99 }, delegateIo([]))).status, 404);
    const withQ = base();
    withQ.answerStore = createAnswerStore();
    withQ.answerStore.setQuestions(9, { phase: 'triage', round: 1, questions: QUESTIONS });
    assert.equal((await delegateOnce(ctx(withQ), { issue: 9 }, delegateIo([]))).body.code, 'open-questions');
    const epic = { running: new Map(), board: { items: [wait({ status: 'Backlog', kind: 'EPIC' })] } };
    const r = await delegateOnce(ctx(epic), { issue: 9 }, delegateIo([], { failIntents: true }));
    assert.equal(r.status, 502);
    assert.ok(!r.body.error.includes('ghp_abcdefghijklmnopqrstuvwxyz0123'));
    assert.equal(epic.monitorReleases, undefined);
    assert.equal(epic.board.items[0].hitlLabel, true);
});

// 答えたあとの Backlog の EPIC（🙋 が外れている）も「分解を始めてもらう」を受ける（#2862）
test('planDelegate / humanWaitRows: Backlog EPIC without 🙋 is still delegatable (decompose)', () => {
    const answered = wait({ status: 'Backlog', kind: 'EPIC', hitlLabel: false, labels: [] });
    const p = planDelegate(answered);
    assert.deepEqual([p.ok, p.action, p.intents, p.nextPhase], [true, 'decompose', [{ field: 'Status', value: 'Sprint Backlog' }], 'decompose']);
    // 🧭 が付いていると Sprint Backlog に動かしても進まないので受けない
    assert.equal(planDelegate({ ...answered, labels: ['🧭 tracking'] }).code, 'tracker');
    // 相談中・Backlog の Issue（人間の作業）・ほかの Status は、これまでどおり 🙋 が要る
    assert.equal(planDelegate({ ...answered, aiStatus: 'Discussing' }).code, 'not-human-wait');
    // Backlog の Kind=Issue（🙋 なし）は「AI に始めてもらう」で受ける（#3167）
    assert.equal(planDelegate({ ...answered, kind: 'Issue' }).action, 'start');
    assert.equal(planDelegate({ ...answered, status: 'Sprint Backlog' }).code, 'not-human-wait');
    assert.equal(planDelegate(answered, { running: true }).code, 'running');
    assert.equal(planDelegate(answered, { openQuestions: true }).code, 'open-questions');
    // 作業机に出る（人間の番）
    const rows = humanWaitRows([answered, { ...answered, issue: 10, aiStatus: 'Discussing' }]);
    assert.deepEqual(rows.map((r) => [r.issue, r.delegate.ok, r.delegate.action]), [[9, true, 'decompose']]);
});

test('delegateOnce: answered Backlog EPIC moves to Sprint Backlog (no 🙋 to remove)', async () => {
    const calls = [];
    const state = { running: new Map(), board: { items: [wait({ status: 'Backlog', kind: 'EPIC', hitlLabel: false, labels: [] })] } };
    const io = { ...delegateIo(calls, { pr: null }), getIssueLabels: async () => [] };
    const r = await delegateOnce({ cfg: { repo: 'o/r', projectId: 'P', fields: {} }, state, log: () => {}, now: () => 1 }, { issue: 9 }, io);
    assert.deepEqual(r.body, { ok: true, issue: 9, action: 'decompose', nextPhase: 'decompose' });
    assert.deepEqual(calls, [['intents', 'PVTI_9', [{ field: 'Status', value: 'Sprint Backlog' }]]]);
    assert.equal(state.board.items[0].status, 'Sprint Backlog');
});

test('delegateOnce: a refusal leaves one log line and a Japanese message for the toast', async () => {
    const lines = [];
    const state = { running: new Map(), board: { items: [wait({ hitlLabel: false, labels: [] })] } };
    const r = await delegateOnce({ cfg: { repo: 'o/r' }, state, log: (l) => lines.push(l), now: () => 1 }, { issue: 9 }, delegateIo([]));
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'not-human-wait');
    assert.match(r.body.message, /🙋 が付いていないので任せられません.*モニターを更新/);
    assert.deepEqual(lines, ['#9: delegate refused (not-human-wait): no 🙋 HITL label']);
    // 指示の段が違う・Project に無い も同じく残す
    const lines2 = [];
    const ctx2 = { cfg: { repo: 'o/r' }, state: { running: new Map(), board: { items: [wait()] } }, log: (l) => lines2.push(l), now: () => 1 };
    assert.equal((await delegateOnce(ctx2, { issue: 9, instruction: 'x' }, delegateIo([]))).body.code, 'no-instruction-phase');
    assert.equal((await delegateOnce(ctx2, { issue: 99 }, delegateIo([]))).body.code, 'unknown-item');
    assert.deepEqual(lines2.map((l) => l.match(/refused \(([^)]+)\)/)[1]), ['no-instruction-phase', 'unknown-item']);
});

test('delegateRefusalMessage: every planDelegate code has a Japanese message', () => {
    const { delegateRefusalMessage, DELEGATE_REFUSAL_MESSAGES } = require('../src/phases');
    for (const code of ['unknown-item', 'not-human-wait', 'running', 'open-questions', 'resting', 'tracker', 'human-work', 'no-ai-phase']) {
        assert.ok(DELEGATE_REFUSAL_MESSAGES[code], code);
    }
    assert.match(delegateRefusalMessage('weird'), /weird/);
    assert.match(delegateRefusalMessage(null), /理由不明/);
});

// 俯瞰ボード（GET /board）の item は 🙋 を `hitl` で持つ（listItems の `hitlLabel` ではない）。どちらでも読む（#2404）
test('humanWaitRows / planDelegate: read board-shaped items (hitl instead of hitlLabel)', () => {
    const boardItem = { issue: 2374, itemId: 'PVTI_x', status: 'Sprint Backlog', kind: 'Issue', hitl: true, labels: ['🙋 HITL'] };
    const rows = humanWaitRows([boardItem, { issue: 1, status: 'Sprint Backlog', kind: 'Issue', hitl: false }]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].issue, 2374);
    assert.equal(rows[0].delegate.ok, true);
    assert.equal(planDelegate(boardItem).nextPhase, 'implement');
    assert.equal(planDelegate({ ...boardItem, hitl: false }).code, 'not-human-wait');
});

// ---- 「AI に直してもらう」で指摘を見せて指示を受ける（#2415）
const {
    MONITOR_INSTRUCTION_MARKER, isMonitorInstructionComment, monitorInstructionText, renderMonitorInstructionComment,
    selectMonitorInstructions, normalizeDelegateInstruction, planMonitorInstructionPost, openPrNumber, reviewFindingsView,
    addressReviewMarker, handledReviewIds, handledInstructionIds, renderReviewFindingsComment,
} = require('../src/phases');
const { findingsOnce, handleDelegateHttp } = require('../src/monitor-answers');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const HUMAN = { login: 'takaokouji', type: 'User' };
const instr = (id, text, over = {}) => ({ id, body: renderMonitorInstructionComment({ text, login: 'takaokouji' }), user: BOT, ...over });

test('renderMonitorInstructionComment: marker, who, text; monitorInstructionText reverses it', () => {
    const body = renderMonitorInstructionComment({ text: '  FYI1 と FYI3 は直して。\nFYI2 はそのままで  ', login: '@takaokouji' });
    assert.ok(body.startsWith(MONITOR_INSTRUCTION_MARKER));
    assert.match(body, /モニターから `@takaokouji` の指示/);
    assert.equal(monitorInstructionText(body), 'FYI1 と FYI3 は直して。\nFYI2 はそのままで');
    assert.match(renderMonitorInstructionComment({ text: 'x' }), /モニターから 人間 の指示/);
    assert.equal(monitorInstructionText('no marker'), '');
});

test('isMonitorInstructionComment: only marked comments by the autopilot Bot (#2900: not user-less, not other bots)', () => {
    assert.equal(isMonitorInstructionComment(instr(1, 'a')), true);
    assert.equal(isMonitorInstructionComment(instr(1, 'a', { user: HUMAN })), false); // 人間が目印を写しても指示にしない
    assert.equal(isMonitorInstructionComment(instr(1, 'a', { user: { login: 'outsider', type: 'User' } })), false);
    assert.equal(isMonitorInstructionComment(instr(1, 'a', { user: { login: 'other-app[bot]', type: 'Bot' } })), false);
    // 書いた人の無い形は目印だけで信じない（daemon の listIssueComments は書いた人を残す）
    assert.equal(isMonitorInstructionComment({ id: 1, body: renderMonitorInstructionComment({ text: 'a' }) }), false);
    assert.equal(isMonitorInstructionComment({ id: 2, body: 'FYI1 を直して', user: HUMAN }), false);
    assert.equal(isMonitorInstructionComment(null), false);
});

test('addressReviewMarker: handled-instructions round-trips and keeps the old form', () => {
    assert.equal(addressReviewMarker([12]), '<!-- autopilot-address-review handled-reviews=12 -->');
    const m = addressReviewMarker([12], [300, '301', 300, 0]);
    assert.equal(m, '<!-- autopilot-address-review handled-reviews=12 handled-instructions=300,301 -->');
    const comments = [{ body: `${m}\n対応`, user: BOT }, { body: addressReviewMarker([], [302]), user: BOT }];
    assert.deepEqual([...handledReviewIds(comments)], [12]);
    assert.deepEqual([...handledInstructionIds(comments)], [300, 301, 302]);
    assert.deepEqual([...handledInstructionIds([{ body: addressReviewMarker([5]), user: BOT }])], []);
    // 以前の正規表現が受けていた、ID の一覧の空白・`-->` の前の空白なしも受ける
    const spaced = [
        { body: '<!-- autopilot-address-review handled-reviews=1, 2 -->', user: BOT },
        { body: '<!-- autopilot-address-review handled-reviews=3-->', user: BOT },
        { body: '<!-- autopilot-address-review handled-reviews=4 handled-instructions=7, 8 -->', user: BOT },
    ];
    assert.deepEqual([...handledReviewIds(spaced)], [1, 2, 3, 4]);
    assert.deepEqual([...handledInstructionIds(spaced)], [7, 8]);
});

test('selectMonitorInstructions: unhandled marked comments only, oldest first', () => {
    const comments = [
        instr(11, 'second', { created_at: '2026-11-25T02:00:00Z' }),
        instr(10, 'first', { created_at: '2026-11-25T01:00:00Z' }),
        { id: 12, body: 'ふつうのコメント', user: HUMAN },
        instr(13, 'done'),
        { id: 14, body: addressReviewMarker([], [13]), user: BOT },
    ];
    assert.deepEqual(selectMonitorInstructions(comments).map((c) => c.id), [10, 11]);
    comments.push({ id: 15, body: addressReviewMarker([], [10, 11]), user: BOT });
    assert.deepEqual(selectMonitorInstructions(comments), []);
});

test('normalizeDelegateInstruction / planMonitorInstructionPost', () => {
    assert.deepEqual(normalizeDelegateInstruction({ issue: 1 }), { ok: true, instruction: null });
    assert.equal(normalizeDelegateInstruction({ instruction: '   \n ' }).ok, false);
    assert.equal(normalizeDelegateInstruction({ instruction: 3 }).ok, false);
    assert.equal(normalizeDelegateInstruction({ instruction: 'x'.repeat(4001) }).ok, false);
    assert.deepEqual(normalizeDelegateInstruction({ instruction: ' a\r\nb ' }), { ok: true, instruction: 'a\nb' });
    assert.deepEqual(planMonitorInstructionPost([instr(5, 'a')], 'a'), { action: 'skip', existingId: 5 });
    assert.deepEqual(planMonitorInstructionPost([instr(5, 'a'), { body: addressReviewMarker([], [5]), user: BOT }], 'a'), { action: 'post' });
    assert.deepEqual(planMonitorInstructionPost([], 'a'), { action: 'post' });
});

test('openPrNumber / reviewFindingsView: latest round with its own counts', () => {
    assert.equal(openPrNumber([{ number: 1, state: 'MERGED' }, { number: 2, state: 'OPEN' }]), 2);
    assert.equal(openPrNumber([{ number: 1, state: 'CLOSED' }]), null);
    const r1 = renderReviewFindingsComment({ round: 1, findings: [{ category: 'Must', text: 'a' }] });
    const r2 = renderReviewFindingsComment({ round: 2, findings: [{ category: 'FYI', text: 'b' }, { category: 'FYI', text: 'c' }], start: { M: 2 } });
    const v = reviewFindingsView([{ id: 1, body: r1, user: BOT }, { id: 2, body: r2, user: BOT }, instr(3, 'FYI1 を直して')]);
    assert.equal(v.findings.round, 2);
    assert.equal(v.findings.id, 2);
    assert.deepEqual(v.findings.counts, { Must: 0, Question: 0, FYI: 2 });
    assert.deepEqual(v.pendingInstructions, ['FYI1 を直して']);
    assert.deepEqual(reviewFindingsView([]), { findings: null, pendingInstructions: [] });
});

const reviewItem = (over = {}) => wait({ status: 'Review', prs: [{ number: 90, state: 'OPEN', isDraft: false }], ...over });
const fixIo = (calls, over = {}) => ({
    ...delegateIo(calls, over),
    listIssueComments: async (repo, n, tok) => { calls.push(['list', n, tok]); return over.comments || []; },
    postIssueComment: async (repo, n, body, tok) => {
        if (over.failPost) throw new Error('post failed ghp_abcdefghijklmnopqrstuvwxyz0123');
        calls.push(['post', n, body, tok]);
    },
});

test('delegateOnce with instruction: posts a marked Bot comment on the PR, then releases 🙋', async () => {
    const calls = [];
    const state = { running: new Map(), board: { items: [reviewItem()] } };
    const ctx = { cfg: { repo: 'o/r', assignee: 'takaokouji' }, state, log: () => {}, now: () => 5 };
    const r = await delegateOnce(ctx, { issue: 9, instruction: ' FYI1 は直して ' }, fixIo(calls));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.instruction, { pr: 90, action: 'post' });
    assert.equal(r.body.nextPhase, 'address-review');
    assert.deepEqual(calls.map((c) => c[0]), ['list', 'post', 'labels', 'labels']);
    assert.equal(calls[0][2], 'read');
    assert.equal(calls[1][3], 'bot');
    assert.equal(monitorInstructionText(calls[1][2]), 'FYI1 は直して');
    assert.match(calls[1][2], /takaokouji/);
});

test('delegateOnce with instruction: no duplicate post, rejects empty, non-review, no PR; post failure keeps 🙋', async () => {
    const ctx = (state) => ({ cfg: { repo: 'o/r' }, state, log: () => {}, now: () => 1 });
    const fresh = (over) => ({ running: new Map(), board: { items: [reviewItem(over)] } });
    // 押し直し: 同じ指示がまだ対応されずに残っていれば書かない
    const calls = [];
    const r = await delegateOnce(ctx(fresh()), { issue: 9, instruction: 'a' }, fixIo(calls, { comments: [instr(70, 'a')] }));
    assert.deepEqual(r.body.instruction, { pr: 90, action: 'skip' });
    assert.ok(!calls.some((c) => c[0] === 'post'));
    // 空は送れない
    assert.equal((await delegateOnce(ctx(fresh()), { issue: 9, instruction: '  ' }, fixIo([]))).status, 400);
    // address-review にならない段では指示を受けない
    const sb = { running: new Map(), board: { items: [wait()] } };
    assert.equal((await delegateOnce(ctx(sb), { issue: 9, instruction: 'a' }, fixIo([]))).body.code, 'no-instruction-phase');
    // PR が無い
    const noPr = fresh({ prs: [] });
    assert.equal((await delegateOnce(ctx(noPr), { issue: 9, instruction: 'a' }, fixIo([], { pr: null }))).body.code, 'no-pr');
    // 書けなかったら 🙋 は外さない・秘密は出さない
    const st = fresh();
    const f = await delegateOnce(ctx(st), { issue: 9, instruction: 'a' }, fixIo([], { failPost: true }));
    assert.equal(f.status, 502);
    assert.ok(!f.body.error.includes('ghp_abcdefghijklmnopqrstuvwxyz0123'));
    assert.equal(st.board.items[0].hitlLabel, true);
    assert.equal(st.monitorReleases, undefined);
});

test('findingsOnce: reads PR comments once (read token) and returns the latest findings', async () => {
    const calls = [];
    const body = renderReviewFindingsComment({ round: 1, findings: [{ category: 'Must', text: 'x' }] });
    const state = { board: { items: [reviewItem()] } };
    const r = await findingsOnce({ cfg: { repo: 'o/r' }, state }, '9', fixIo(calls, { comments: [{ id: 4, body, user: BOT }] }));
    assert.equal(r.status, 200);
    assert.equal(r.body.pr, 90);
    assert.equal(r.body.findings.round, 1);
    assert.deepEqual(calls, [['list', 90, 'read']]);
    // board に PR が無ければ GitHub に聞く。PR が無ければ findings なし
    const st2 = { board: { items: [reviewItem({ prs: [] })] } };
    const r2 = await findingsOnce({ cfg: { repo: 'o/r' }, state: st2 }, 9, fixIo([], { pr: null }));
    assert.deepEqual(r2.body, { issue: 9, pr: null, findings: null, pendingInstructions: [] });
    assert.equal((await findingsOnce({ cfg: {}, state }, 'x', fixIo([]))).status, 400);
    assert.equal((await findingsOnce({ cfg: {}, state }, 99, fixIo([]))).status, 404);
});

test('handleDelegateHttp: GET /delegate/findings only; other paths are not handled', async () => {
    const state = { board: { items: [reviewItem()] } };
    const ctx = { cfg: { repo: 'o/r' }, state, deps: fixIo([], { comments: [] }) };
    const res = () => {
        const r = { code: null, body: null };
        r.done = new Promise((resolve) => {
            r.writeHead = (c) => { r.code = c; };
            r.end = (b) => { r.body = JSON.parse(b); resolve(); };
        });
        return r;
    };
    const r1 = res();
    assert.equal(handleDelegateHttp({ method: 'GET' }, r1, new URL('http://x/delegate/findings?issue=9'), ctx), true);
    await r1.done;
    assert.equal(r1.code, 200);
    assert.equal(r1.body.pr, 90);
    const r2 = res();
    assert.equal(handleDelegateHttp({ method: 'POST' }, r2, new URL('http://x/delegate/findings?issue=9'), ctx), true);
    await r2.done;
    assert.equal(r2.code, 405);
    assert.equal(handleDelegateHttp({ method: 'GET' }, res(), new URL('http://x/board'), ctx), false);
});

test('delegateOnce: 上限で失敗したら、コマンド行を入れずに戻る時刻を返す（#2690）', async () => {
    const until = Date.parse('2026-12-01T22:01:00+09:00');
    const state = { running: new Map(), board: { items: [wait()] } };
    const ctx = { cfg: { repo: 'o/r' }, state, log: () => {}, now: () => until - 60_000 };
    const io = {
        ...delegateIo([]),
        getIssueLabels: async () => {
            const e = new Error('Command failed: gh api graphql -f query=... closedByPullRequestsReferences');
            e.stderr = 'gh: API rate limit already exceeded for user ID 52317.';
            e.readFallbackTried = true;
            throw e;
        },
        readExhaustion: () => ({ since: until - 120_000, until }),
    };
    const r = await delegateOnce(ctx, { issue: 9 }, io);
    assert.equal(r.status, 502);
    assert.equal(r.body.error, 'GitHub の読み取りの上限に達しました（22:01 に戻ります）。Bot のトークンで流し直しても通りませんでした');
    assert.doesNotMatch(r.body.error, /gh api|closedByPullRequestsReferences/);
    assert.equal(state.board.items[0].hitlLabel, true);
});

// ---- Backlog の Issue を「AI に始めてもらう」（Sprint Backlog へ・#3167）
test('planDelegate: Backlog Issue without 🙋 moves to Sprint Backlog (start)', () => {
    const it = wait({ status: 'Backlog', hitlLabel: false, labels: [] });
    const p = planDelegate(it);
    assert.deepEqual([p.ok, p.action, p.intents, p.nextPhase], [true, 'start', [{ field: 'Status', value: 'Sprint Backlog' }], 'implement']);
    // Kind が空（triage の前のまま）でも EPIC でなければ同じ
    assert.equal(planDelegate({ ...it, kind: null }).action, 'start');
    // 相談中は discuss の番なので 🙋 が要る・ほかの断りはこれまでどおり
    assert.equal(planDelegate({ ...it, aiStatus: 'Discussing' }).code, 'not-human-wait');
    assert.equal(planDelegate(it, { running: true }).code, 'running');
    assert.equal(planDelegate(it, { openQuestions: true }).code, 'open-questions');
    assert.equal(planDelegate({ ...it, labels: ['🧭 tracking'] }).code, 'tracker');
});

test('planDelegate: Backlog Issue with 🙋 (human work) needs confirmHumanWork', () => {
    const hand = wait({ status: 'Backlog' });
    assert.equal(planDelegate(hand).code, 'human-work');
    const p = planDelegate(hand, { confirmHumanWork: true });
    assert.deepEqual([p.ok, p.action, p.intents, p.nextPhase], [true, 'start', [{ field: 'Status', value: 'Sprint Backlog' }], 'implement']);
    // 確かめは人間の作業の Backlog のためだけ。ほかの断りは外さない
    assert.equal(planDelegate(wait({ hitlLabel: false }), { confirmHumanWork: true }).code, 'not-human-wait');
    assert.equal(planDelegate(wait({ status: 'Icebox' }), { confirmHumanWork: true }).code, 'resting');
});

test('humanWaitRows: Backlog Issue without 🙋 is not a human wait (not counted)', () => {
    const rows = humanWaitRows([wait({ status: 'Backlog', hitlLabel: false, labels: [] }), wait({ issue: 2, status: 'Backlog' })]);
    assert.deepEqual(rows.map((r) => [r.issue, r.delegate.code]), [[2, 'human-work']]);
});

test('delegateOnce: Backlog Issue moves to Sprint Backlog; human work only with confirmHumanWork', async () => {
    const ctx = (state) => ({ cfg: { repo: 'o/r', projectId: 'P', fields: {} }, state, log: () => {}, now: () => 1 });
    const calls = [];
    const plain = { running: new Map(), board: { items: [wait({ status: 'Backlog', hitlLabel: false, labels: [] })] } };
    const r = await delegateOnce(ctx(plain), { issue: 9 }, { ...delegateIo(calls, { pr: null }), getIssueLabels: async () => [] });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.action, r.body.nextPhase], ['start', 'implement']);
    assert.deepEqual(calls, [['intents', 'PVTI_9', [{ field: 'Status', value: 'Sprint Backlog' }]]]);
    assert.equal(plain.board.items[0].status, 'Sprint Backlog');

    const hand = () => ({ running: new Map(), board: { items: [wait({ status: 'Backlog' })] } });
    const refused = await delegateOnce(ctx(hand()), { issue: 9 }, delegateIo([]));
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, 'human-work');
    const calls2 = [];
    const confirmed = hand();
    const ok = await delegateOnce(ctx(confirmed), { issue: 9, confirmHumanWork: true }, delegateIo(calls2, { pr: null }));
    assert.equal(ok.body.action, 'start');
    assert.deepEqual(calls2, [['intents', 'PVTI_9', [{ field: 'Status', value: 'Sprint Backlog' }]], ['labels', 9, 'issue', [HITL_LABEL]]]);
    assert.deepEqual([confirmed.board.items[0].status, confirmed.board.items[0].hitlLabel], ['Sprint Backlog', false]);
});

test('normalizeMonitorAnswerBody: q の代わりに id でも受け、食い違えば断る（#3551）', () => {
    // 質問の JSON は id、答えは q。画面の外から答えるときに取りちがえやすいので、id も受ける
    const byId = normalizeMonitorAnswerBody({ issue: 7, answers: [{ id: 'q1', key: 'a' }], proceed: true });
    assert.deepEqual(byId, { ok: true, issue: 7, answers: [{ q: 'q1', key: 'a', note: null }], proceed: true });
    const same = normalizeMonitorAnswerBody({ issue: 7, answers: [{ q: 'q1', id: 'q1', key: 'a' }], proceed: true });
    assert.deepEqual(same.answers, [{ q: 'q1', key: 'a', note: null }]);
    const diff = normalizeMonitorAnswerBody({ issue: 7, answers: [{ q: 'q1', id: 'q2', key: 'a' }], proceed: true });
    assert.equal(diff.ok, false);
    assert.match(diff.error, /answers\[0\]/);
    assert.match(diff.error, /q1/);
    assert.match(diff.error, /q2/);
});

test('normalizeMonitorAnswerBody: q が無いときの誤りの文で正しい形を示す（#3551）', () => {
    const r = normalizeMonitorAnswerBody({ issue: 7, answers: [{ key: 'a' }], proceed: true });
    assert.equal(r.ok, false);
    assert.ok(r.error.startsWith('answers[0].q (string) required'), r.error);
    assert.ok(r.error.includes('{q: "<質問の id>", key: "<選択肢の key>"}'), r.error);
});

// ---- 「Icebox に置き、N 日後に確かめ直す」（#4299）
const PARK_QS = [{ id: 'q1', text: '外のものを待ちます', options: [
    { key: 'park', label: 'Icebox に置き、7 日後に確かめ直す', recheck: { days: 7, what: 'tap の新しい版' } },
    { key: 'go', label: 'いまの版で進める' }] }];

test('proceedMonitorAnswer: 確かめ直しを選ぶと、本文に日を書き、Icebox へ移し、目印を書いて 🙋 を外す', async () => {
    const calls = [];
    const state = { running: new Map(), board: { items: [{ issue: 7, itemId: 'I7', status: 'In Progress', hitlLabel: true }] } };
    const io = {
        ...fakeIo(calls),
        getIssueBody: async () => '本文',
        updateIssueBody: async (repo, n, body) => { calls.push(['body', n, body]); },
        postIssueComment: async (repo, n, body) => { calls.push(['comment', n, body]); },
        applyIntents: async (c, itemId, intents) => { calls.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`)]); },
    };
    const e = entry({ questions: PARK_QS });
    const plan = { records: [{ q: 'q1', key: 'park', label: 'Icebox に置き、7 日後に確かめ直す', note: null }] };
    const now = () => Date.parse('2026-12-23T00:00:00Z');
    const r = await proceedMonitorAnswer(7, e, plan, { cfg: { repo: 'o/r', projectId: 'P', fields: {} }, state, log: () => {}, now }, io);
    assert.equal(r.status, 200);
    assert.equal(r.body.recheck.at, '2026-12-30');
    assert.deepEqual(calls.map((c) => c[0]), ['comments', 'body', 'comment', 'intents', 'labels', 'labels']);
    assert.match(calls[1][2], /^autopilot-recheck: 2026-12-30$/m);
    assert.match(calls[2][2], /^<!-- autopilot-recheck at=2026-12-30 from=2026-12-30 attempt=0 state=waiting -->/);
    assert.deepEqual(calls[3], ['intents', 'I7', ['Status=Icebox', 'AI Status=null']]);
    assert.equal(state.board.items[0].status, 'Icebox');
});

test('proceedMonitorAnswer: 確かめ直しでも Project の項目が分からなければ書かずに断る', async () => {
    const calls = [];
    const state = { running: new Map(), board: { items: [] } };
    const io = { ...fakeIo(calls), getIssueBody: async () => '', updateIssueBody: async () => { calls.push(['body']); } };
    const plan = { records: [{ q: 'q1', key: 'park', label: 'x', note: null }] };
    const r = await proceedMonitorAnswer(7, entry({ questions: PARK_QS }), plan, { cfg: { repo: 'o/r' }, state, log: () => {}, now: () => 1 }, io);
    assert.equal(r.status, 409);
    assert.deepEqual(calls, []);
});

test('answerOnce: 確かめ直しに置いたら、答えを次の worker に渡さない（置き場から消す）', async () => {
    const store = createAnswerStore();
    store.setQuestions(7, { phase: 'implement', round: 1, questions: PARK_QS });
    const ctx = { store, onProceed: async () => ({ status: 200, body: { released: true, recheck: { at: '2026-12-30' } } }) };
    const r = await answerOnce(ctx, { issue: 7, answers: [{ q: 'q1', key: 'park' }], proceed: true });
    assert.equal(r.status, 200);
    assert.equal(store.get(7), null);
});

test('questions comment: 確かめ直しの選択肢には何が起きるかを書く（#4299）', () => {
    const body = renderMonitorQuestionsComment(7, 1, PARK_QS, { phase: 'implement' });
    assert.match(body, /`park` Icebox に置き、7 日後に確かめ直す（🔁 選ぶと Icebox に置き、7 日後に AI が確かめ直す）/);
    assert.ok(!/`go` .*🔁/.test(body));
});
