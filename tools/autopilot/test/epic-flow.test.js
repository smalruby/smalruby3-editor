'use strict';
/** epic-flow.test.js — EPIC 単位の確認（#2385）の純粋関数と、epic-merge.js の I/O のつなぎ */
const { test } = require('node:test');
const assert = require('node:assert');
const ef = require('../src/epic-flow');
const em = require('../src/epic-merge');
const { validateResult } = require('../src/contract');
const { phaseForItem, renderReviewFindingsComment, addressReviewMarker } = require('../src/phases');

const fields = (intents) => Object.fromEntries(intents.map((i) => [i.field, i.value]));

test('isEpicFlowBase: topic/ のブランチだけ', () => {
    assert.equal(ef.isEpicFlowBase('topic/autopilot-redesign-2384'), true);
    assert.equal(ef.isEpicFlowBase('develop'), false);
    assert.equal(ef.isEpicFlowBase('feature/x'), false);
    assert.equal(ef.isEpicFlowBase(null), false);
    assert.equal(ef.isEpicFlowBase('topic/x', 'topic/x'), false);
});

test('altBranchName: topic/<epic>-alt-<番号>', () => {
    assert.equal(ef.altBranchName('topic/autopilot-redesign-2384', 2385), 'topic/autopilot-redesign-2384-alt-2385');
});

test('mustFixPlan: Must 0 はマージ、3 回直すまでは直す、そのあとは止める', () => {
    assert.equal(ef.mustFixPlan({ mustCount: 0, round: 5 }), 'merge');
    assert.equal(ef.mustFixPlan({ mustCount: 2, round: 1 }), 'fix');
    assert.equal(ef.mustFixPlan({ mustCount: 2, round: 3 }), 'fix');
    assert.equal(ef.mustFixPlan({ mustCount: 2, round: 4 }), 'escalate');
});

const review = (extra) => ({ issue: 1, phase: 'review', signal: 'done', summary: 's', hitl: true, nextStatus: 'Review', nextAiStatus: null, ...extra });

test('resolveRunOutcome: EPIC の流れでない結果は従来どおり', () => {
    const o = ef.resolveRunOutcome(review({ mustCount: 0 }), { epicFlow: false });
    assert.equal(o.hitl, true);
    assert.equal(fields(o.intents).Status, 'Review');
    assert.equal(o.plan, null);
});

test('resolveRunOutcome: review の Must 0 は Review + 🙋 なし（自動マージ待ち）', () => {
    const o = ef.resolveRunOutcome(review({ mustCount: 0, round: 1 }), { epicFlow: true });
    assert.deepEqual(fields(o.intents), { Status: 'Review', 'AI Status': null });
    assert.equal(o.hitl, false);
});

test('resolveRunOutcome: review の Must ありは In Progress + Addressing Comments（🙋 なし）', () => {
    const o = ef.resolveRunOutcome(review({ mustCount: 1, round: 2 }), { epicFlow: true });
    assert.deepEqual(fields(o.intents), { Status: 'In Progress', 'AI Status': 'Addressing Comments' });
    assert.equal(o.hitl, false);
    // その状態から address-review が起動する
    assert.equal(phaseForItem({ status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: false, kind: 'Issue', labels: [] }), 'address-review');
});

test('resolveRunOutcome: 3 回直しても Must が残ったら Blocked + 🙋 + escalation', () => {
    const o = ef.resolveRunOutcome(review({ mustCount: 2, round: 4 }), { epicFlow: true });
    assert.equal(fields(o.intents).Status, 'Blocked');
    assert.equal(o.hitl, true);
    assert.deepEqual(o.escalation, { kind: 'must-exhausted', mustCount: 2, round: 4 });
});

test('resolveRunOutcome: mustCount の無い review は従来どおり', () => {
    const o = ef.resolveRunOutcome(review({}), { epicFlow: true });
    assert.equal(o.hitl, true);
    assert.equal(o.plan, null);
});

test('resolveRunOutcome: 自動の直しの address-review は review へ戻す', () => {
    const r = { issue: 1, phase: 'address-review', signal: 'done', summary: 's', hitl: true, nextStatus: 'Review' };
    const o = ef.resolveRunOutcome(r, { epicFlow: true, priorStatus: 'In Progress', priorAiStatus: 'Addressing Comments' });
    assert.deepEqual(fields(o.intents), { Status: 'In Progress', 'AI Status': 'Self-Reviewing' });
    assert.equal(o.hitl, false);
    // 人間ゲートからの address-review は従来どおり
    const h = ef.resolveRunOutcome(r, { epicFlow: true, priorStatus: 'Review', priorAiStatus: null });
    assert.equal(h.hitl, true);
});

test('resolveRunOutcome: checkpoint は 🙋 なしで続ける', () => {
    const r = { issue: 1, phase: 'implement', signal: 'hitl', summary: 's', reason: 'checkpoint', nextAiStatus: 'Awaiting Continuation' };
    const o = ef.resolveRunOutcome(r, { epicFlow: true });
    assert.equal(o.hitl, false);
    assert.equal(fields(o.intents)['AI Status'], 'Awaiting Continuation');
    // 🙋 なしの Awaiting Continuation は元のフェーズへ再開する
    assert.equal(phaseForItem({ status: 'In Progress', aiStatus: 'Awaiting Continuation', hitlLabel: false, kind: 'Issue', labels: [] }), 'implement');
});

test('resolveRunOutcome: EPIC の子の想定外の 🙋 は残して警告する。diverge / environment は警告しない', () => {
    const r = { issue: 1, phase: 'triage', signal: 'hitl', summary: 's', reason: 'どちらにしますか' };
    const o = ef.resolveRunOutcome(r, { epicFlow: true });
    assert.equal(o.hitl, true);
    assert.deepEqual(o.warnings, ['unexpected-hitl']);
    assert.deepEqual(ef.resolveRunOutcome({ ...r, hitlKind: 'diverge' }, { epicFlow: true }).warnings, []);
    assert.deepEqual(ef.resolveRunOutcome({ ...r, phase: 'implement' }, { epicFlow: true }).warnings, []);
});

test('決定待ち: 正規化・重複の置きかえ・まとめコメントの往復', () => {
    const d1 = ef.normalizeDecision({ kind: 'question', ref: 'Q1', title: '名前', recommendation: 'A', alternatives: ['B'] }, { issue: 10, pr: 20 });
    assert.equal(d1.issue, 10);
    assert.equal(d1.pr, 20);
    assert.equal(ef.normalizeDecision({ kind: 'nope', title: 'x' }), null);
    assert.equal(ef.normalizeDecision({ kind: 'question', title: ' ' }), null);
    const d2 = ef.normalizeDecision({ kind: 'two-way', title: '並べ方', recommendation: '縦', alternatives: ['横'], adopted: '縦', altPr: 21, preview: 'https://p/a/', altPreview: 'https://p/b/' }, { issue: 11, pr: 22 });
    const body = ef.nextEpicDecisionsBody(null, [d1, d2]);
    assert.ok(body.startsWith(`${ef.EPIC_DECISIONS_MARKER} count=2 -->`));
    // EPIC の欄の「決定待ち」の数（epic-summary.js）が読める
    assert.equal(require('../src/epic-summary').countEpicDecisions(body), 2);
    assert.equal(ef.findEpicDecisionsComment([{ id: 1, body: 'x' }, { id: 2, body }]).id, 2);
    assert.equal(ef.findEpicDecisionsComment([{ id: 3, body: '<!-- autopilot-epic-decisions -->' }]).id, 3);
    assert.match(body, /### #10 \/ PR #20/);
    assert.match(body, /別案 #21（draft）/);
    assert.match(body, /プレビュー https:\/\/p\/a\//);
    assert.deepEqual(ef.parseEpicDecisionsData(body), [d1, d2]);
    // 同じものを足しても変わらない → 書かない
    assert.equal(ef.nextEpicDecisionsBody({ id: 1, body }, [d1]), null);
    // 同じ題の新しい内容は置きかえる
    const changed = ef.nextEpicDecisionsBody({ id: 1, body }, [{ ...d1, recommendation: 'C' }]);
    const parsed = ef.parseEpicDecisionsData(changed);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].recommendation, 'C');
    assert.equal(ef.nextEpicDecisionsBody(null, []), null);
});

test('決定待ち: 止めているものを先に出す', () => {
    const a = ef.normalizeDecision({ kind: 'ai-decision', title: 'a' }, { issue: 1 });
    const b = ef.daemonDecision({ kind: 'must-exhausted', mustCount: 2, round: 4 }, { issue: 1, pr: 5 });
    const body = ef.renderEpicDecisionsComment([a, b]);
    assert.ok(body.indexOf('直しが上限') < body.indexOf('AI が決めたこと'));
    assert.match(body, /止めているもの 1 件/);
});

test('mustExhaustedBody / daemonDecision: Must が残ったときの文は変わらない (#2720)', () => {
    const e = { kind: 'must-exhausted', mustCount: 2, round: 4 };
    const body = ef.mustExhaustedBody(e, 9);
    assert.match(body, /^<!-- autopilot-must-exhausted -->/);
    assert.match(body, /🛑 Must の直しを 3 回しても、Must が 2 件残りました。この sub-issue だけ止めます。/);
    assert.match(body, /PR のレビューのまとめコメントを見て/);
    assert.equal(ef.daemonDecision(e, { issue: 1 }).title, '3 回直しても Must が 2 件残りました');
});

test('mustExhaustedBody / daemonDecision: CI だけが理由なら CI の check の名前を書く (#2720)', () => {
    const e = { kind: 'must-exhausted', cause: 'ci', mustCount: 0, round: 4, failedChecks: ['integration-test-gui (2)', 'lint'] };
    const body = ef.mustExhaustedBody(e, 9);
    assert.match(body, /^<!-- autopilot-must-exhausted -->/);
    assert.match(body, /🛑 直しを 3 回しても CI が落ちたままです（`integration-test-gui \(2\)`、`lint`）。レビューの指摘は残っていません。/);
    assert.doesNotMatch(body, /Must が/);
    assert.match(body, /EPIC #9 の「決定待ち」に載せました。/);
    const d = ef.daemonDecision(e, { issue: 1, pr: 5 });
    assert.equal(d.kind, 'must-exhausted');
    assert.equal(d.title, '3 回直しても CI が落ちたままです（`integration-test-gui (2)`、`lint`）');
    assert.match(d.recommendation, /レビューの指摘は残っていません/);
    // 名前が取れないときも CI と分かる
    assert.match(ef.mustExhaustedBody({ ...e, failedChecks: [] }, null), /直しを 3 回しても CI が落ちたままです。レビューの指摘/);
});

test('failedCheckNames: 落ちた check の名前（重複なし）', () => {
    assert.deepEqual(ef.failedCheckNames([
        { __typename: 'CheckRun', name: 'unit', status: 'COMPLETED', conclusion: 'SUCCESS' },
        { __typename: 'CheckRun', name: 'integration-test-gui (2)', status: 'COMPLETED', conclusion: 'FAILURE' },
        { __typename: 'CheckRun', name: 'integration-test-gui (2)', status: 'COMPLETED', conclusion: 'FAILURE' },
        { __typename: 'CheckRun', name: 'build', status: 'IN_PROGRESS' },
        { __typename: 'StatusContext', context: 'deploy', state: 'ERROR' },
        { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'TIMED_OUT' },
    ]), ['integration-test-gui (2)', 'deploy', '(名前なし)']);
    assert.deepEqual(ef.failedCheckNames(null), []);
    // コメントのバッククォートを壊さない
    assert.deepEqual(ef.failedCheckNames([{ __typename: 'CheckRun', name: 'a`b', status: 'COMPLETED', conclusion: 'FAILURE' }]), ["a'b"]);
});

test('fixExhaustedEscalation: CI と Request changes で理由を分ける (#2720)', () => {
    assert.deepEqual(ef.fixExhaustedEscalation({ action: 'fix', cause: 'ci', failedChecks: ['a'] }, 4),
        { kind: 'must-exhausted', cause: 'ci', mustCount: 0, round: 4, failedChecks: ['a'] });
    assert.deepEqual(ef.fixExhaustedEscalation({ action: 'fix', cause: 'review' }, 4),
        { kind: 'must-exhausted', mustCount: 1, round: 4 });
});

test('ciStateFromRollup', () => {
    assert.equal(ef.ciStateFromRollup([]), 'none');
    assert.equal(ef.ciStateFromRollup([{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }, { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SKIPPED' }]), 'success');
    assert.equal(ef.ciStateFromRollup([{ __typename: 'CheckRun', status: 'IN_PROGRESS' }]), 'pending');
    assert.equal(ef.ciStateFromRollup([{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' }, { __typename: 'CheckRun', status: 'IN_PROGRESS' }]), 'failure');
    assert.equal(ef.ciStateFromRollup([{ __typename: 'StatusContext', state: 'PENDING' }]), 'pending');
    assert.equal(ef.ciStateFromRollup([{ __typename: 'StatusContext', state: 'ERROR' }]), 'failure');
});

const facts = (extra) => ({
    number: 5, state: 'OPEN', isDraft: false, baseRefName: 'topic/x-1', mergeable: 'MERGEABLE',
    reviewDecision: '', statusCheckRollup: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }],
    updatedAt: '2026-11-24T00:00:00Z', ...extra,
});

test('autoMergePlan', () => {
    const now = Date.parse('2026-11-24T01:00:00Z');
    assert.equal(ef.autoMergePlan(facts(), { nowMs: now }).action, 'merge');
    assert.equal(ef.autoMergePlan(facts({ baseRefName: 'develop' }), { nowMs: now }).action, 'skip');
    assert.equal(ef.autoMergePlan(facts({ state: 'MERGED' }), { nowMs: now }).action, 'skip');
    assert.equal(ef.autoMergePlan(facts({ mergeable: 'CONFLICTING' }), { nowMs: now }).action, 'conflict');
    assert.equal(ef.autoMergePlan(facts({ mergeable: 'UNKNOWN' }), { nowMs: now }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts({ isDraft: true }), { nowMs: now }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts({ reviewDecision: 'CHANGES_REQUESTED' }), { nowMs: now }).action, 'fix');
    // 対応済みの Request changes だけなら（reviewDecision が残っていても）マージ
    assert.equal(ef.autoMergePlan(facts({ reviewDecision: 'CHANGES_REQUESTED', unhandledRequestedReviews: 0 }), { nowMs: now }).action, 'merge');
    const ciFail = ef.autoMergePlan(facts({ statusCheckRollup: [{ __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE' }] }), { nowMs: now });
    assert.equal(ciFail.action, 'fix');
    assert.equal(ciFail.cause, 'ci');
    assert.deepEqual(ciFail.failedChecks, ['lint']);
    assert.equal(ef.autoMergePlan(facts({ reviewDecision: 'CHANGES_REQUESTED' }), { nowMs: now }).cause, 'review');
    assert.equal(ef.autoMergePlan(facts({ statusCheckRollup: [{ __typename: 'CheckRun', status: 'QUEUED' }] }), { nowMs: now }).action, 'wait');
    // チェックが無い PR は、変えたファイルが全部 CI の対象外のときだけ、push 直後の猶予のあとでマージ（#2838）
    const ignore = ['docs/**', 'tools/**', '.claude/**'];
    const docsOnly = { statusCheckRollup: [], files: [{ path: 'docs/a.md' }, { path: 'tools/autopilot/x.js' }], changedFiles: 2 };
    assert.equal(ef.autoMergePlan(facts({ ...docsOnly, updatedAt: '2026-11-24T00:55:00Z' }), { nowMs: now, ciIgnorePatterns: ignore }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts(docsOnly), { nowMs: now, ciIgnorePatterns: ignore }).action, 'merge');
    // CI の対象のファイルがあるのにチェックが 0 件 → Actions が起動していない。猶予の前でも後でも待つ
    const gui = { statusCheckRollup: [], files: [{ path: 'docs/a.md' }, { path: 'packages/scratch-gui/src/a.js' }], changedFiles: 2 };
    const early = ef.autoMergePlan(facts({ ...gui, updatedAt: '2026-11-24T00:55:00Z' }), { nowMs: now, ciIgnorePatterns: ignore });
    assert.equal(early.action, 'wait');
    assert.equal(early.reason, 'CI がまだ起動していません');
    assert.equal(early.ciNotStarted, false);
    const after = ef.autoMergePlan(facts({ ...gui, updatedAt: '2026-11-24T00:45:00Z' }), { nowMs: now, ciIgnorePatterns: ignore });
    assert.equal(after.action, 'wait');
    assert.equal(after.ciNotStarted, false);
    // 長く（30 分）続いたら、Actions が起動していないかもしれないと知らせる
    const stale = ef.autoMergePlan(facts(gui), { nowMs: now, ciIgnorePatterns: ignore });
    assert.equal(stale.action, 'wait');
    assert.equal(stale.ciNotStarted, true);
    assert.match(stale.reason, /Actions が起動していないかもしれない。GitHub の状態を見る/);
    // 一覧が読めない（paths-ignore・変えたファイル・件数の不一致）→ マージしない
    assert.equal(ef.autoMergePlan(facts(docsOnly), { nowMs: now }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts(docsOnly), { nowMs: now, ciIgnorePatterns: null }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts({ statusCheckRollup: [] }), { nowMs: now, ciIgnorePatterns: ignore }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts({ ...docsOnly, changedFiles: 150 }), { nowMs: now, ciIgnorePatterns: ignore }).action, 'wait');
    assert.equal(ef.autoMergePlan(facts({ ...docsOnly, files: [] , changedFiles: 0 }), { nowMs: now, ciIgnorePatterns: ignore }).action, 'wait');
    // CI/CD の対象外でも、ほかの workflow（Test autopilot）の paths に当たるファイルがあれば待つ
    const targets = ['tools/autopilot/**'];
    const ap = ef.autoMergePlan(facts(docsOnly), { nowMs: now, ciIgnorePatterns: ignore, ciTargetPatterns: targets });
    assert.equal(ap.action, 'wait');
    assert.equal(ap.ciNotStarted, true);
    const docsOnly2 = { statusCheckRollup: [], files: [{ path: 'docs/a.md' }, { path: 'tools/other/x.js' }], changedFiles: 2 };
    assert.equal(ef.autoMergePlan(facts(docsOnly2), { nowMs: now, ciIgnorePatterns: ignore, ciTargetPatterns: targets }).action, 'merge');
    assert.equal(ef.autoMergePlan(null).action, 'skip');
});

test('phaseForItem: Review + 🙋 なしは autoMerge のとき動かない（daemon の自動マージ待ち）', () => {
    const item = { status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] };
    assert.equal(phaseForItem(item, { autoMerge: true }), null);
    assert.equal(phaseForItem(item, {}), 'address-review');
    // 🙋 が付いていれば従来どおり待つ
    assert.equal(phaseForItem({ ...item, hitlLabel: true }, { autoMerge: true }), null);
});

test('markAutoMergeContexts / selectAutoMergeCandidates', () => {
    const ctx = ef.markAutoMergeContexts({ 1: { pr: 5, prBase: 'topic/x' }, 2: { pr: 6, prBase: 'develop' }, 3: { pr: null } });
    assert.equal(ctx[1].autoMerge, true);
    assert.equal(ctx[2].autoMerge, undefined);
    const items = [
        { issue: 1, status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 2, status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 4, status: 'Review', hitlLabel: true, kind: 'Issue', labels: [] },
    ];
    assert.deepEqual(ef.selectAutoMergeCandidates(items, new Set(), ctx).map((i) => i.issue), [1]);
    assert.deepEqual(ef.selectAutoMergeCandidates(items, new Set([1]), ctx), []);
});

test('contract: mustCount / round / hitlKind / decisions を検証する', () => {
    const base = { issue: 1, phase: 'review', signal: 'done', summary: 's', hitl: false };
    assert.equal(validateResult({ ...base, mustCount: 0, round: 1, decisions: [{ kind: 'question', title: 'x', alternatives: ['a'], pr: 3 }] }).ok, true);
    assert.equal(validateResult({ ...base, mustCount: -1 }).ok, false);
    assert.equal(validateResult({ ...base, round: 0 }).ok, false);
    assert.equal(validateResult({ ...base, decisions: {} }).ok, false);
    assert.equal(validateResult({ ...base, decisions: [{ kind: 'x', title: 'y' }] }).ok, false);
    assert.equal(validateResult({ ...base, decisions: [{ kind: 'question', title: 'y', alternatives: [1] }] }).ok, false);
    const hitl = { issue: 1, phase: 'implement', signal: 'hitl', summary: 's', reason: 'r' };
    assert.equal(validateResult({ ...hitl, hitlKind: 'diverge' }).ok, true);
    assert.equal(validateResult({ ...hitl, hitlKind: 'other' }).ok, false);
});

const cfg = { repo: 'o/r', owner: 'o', project: 4, projectId: 'P', fields: {}, now: () => Date.parse('2026-11-24T01:00:00Z') };
const quiet = () => {};

test('applyEpicRunSideEffects: decisions と escalation を EPIC のまとめコメントに書く', async () => {
    const calls = [];
    const counts = {};
    const deps = {
        token: 'b', readToken: 'r', onDecisions: (epic, n) => { counts[epic] = n; },
        getParentIssueNumber: async () => 100,
        listIssueComments: async () => [],
        upsertMarkedComment: async (repo, n, markers, body) => calls.push({ kind: 'upsert', n, body }),
        postIssueComment: async (repo, n, body) => calls.push({ kind: 'post', n, body }),
    };
    const result = { issue: 7, phase: 'review', signal: 'done', summary: 's', hitl: false, mustCount: 2, round: 4,
        decisions: [{ kind: 'not-adopted', ref: 'FYI1', title: '名前を変える', recommendation: '見送り' }] };
    const outcome = ef.resolveRunOutcome(result, { epicFlow: true });
    await em.applyEpicRunSideEffects({ issue: 7 }, result, outcome, { pr: 8 }, cfg, quiet, deps);
    const up = calls.find((c) => c.kind === 'upsert');
    assert.equal(up.n, 100);
    const data = ef.parseEpicDecisionsData(up.body);
    assert.deepEqual(data.map((d) => d.kind), ['not-adopted', 'must-exhausted']);
    assert.deepEqual(counts, { 100: 2 });
    const post = calls.find((c) => c.kind === 'post');
    assert.equal(post.n, 7);
    assert.match(post.body, /EPIC #100/);
});

test('applyEpicRunSideEffects: 親が無ければ書かない・何も無ければ問い合わせない', async () => {
    let asked = 0;
    const deps = { token: 'b', readToken: 'r', getParentIssueNumber: async () => { asked++; return null; },
        upsertMarkedComment: async () => { throw new Error('書いてはいけない'); } };
    await em.applyEpicRunSideEffects({ issue: 7 }, { decisions: [] }, { warnings: [] }, {}, cfg, quiet, deps);
    assert.equal(asked, 0);
    await em.applyEpicRunSideEffects({ issue: 7 }, { decisions: [{ kind: 'ai-decision', title: 'x' }] }, { warnings: [] }, {}, cfg, quiet, deps);
    assert.equal(asked, 1);
});

test('parsePathsIgnore: pull_request の paths-ignore だけを読む (#2838)', () => {
    const yml = [
        'name: CI/CD', '', 'on:', '  pull_request:', '    paths-ignore:', "      - '.claude/**'", '      - "docs/**"',
        '      - README.md  # comment', '  push:', '    branches: [develop]', '    paths-ignore:', "      - 'packages/**'",
        'jobs:', '  a:', '    runs-on: ubuntu-24.04',
    ].join('\n');
    assert.deepEqual(ef.parsePathsIgnore(yml), ['.claude/**', 'docs/**', 'README.md']);
    assert.equal(ef.parsePathsIgnore('on:\n  pull_request:\n    branches: [develop]\n'), null);
    assert.equal(ef.parsePathsIgnore(''), null);
    assert.equal(ef.parsePathsIgnore(null), null);
});

test('parsePullRequestPaths: pull_request の paths だけを読む (#2838)', () => {
    const yml = [
        'name: Test autopilot', 'on:', '  pull_request:', '    types: [labeled, synchronize]', '    paths:',
        "      - 'tools/autopilot/**'", "      - '.github/workflows/test-autopilot.yml'", '  push:', '    paths:', "      - 'x/**'",
    ].join('\n');
    assert.deepEqual(ef.parsePullRequestPaths(yml), ['tools/autopilot/**', '.github/workflows/test-autopilot.yml']);
    // paths-ignore は paths ではない
    assert.equal(ef.parsePullRequestPaths("on:\n  pull_request:\n    paths-ignore:\n      - 'docs/**'\n"), null);
    // paths の無い workflow（commitlint など）
    assert.equal(ef.parsePullRequestPaths('on: [pull_request]\n'), null);
});

test('readCiPathRules の材料: 実際の workflow で docs は対象外、tools/autopilot と packages は対象 (#2838)', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '..', '..', '..', '.github', 'workflows');
    const names = fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n));
    const ignore = ef.parsePathsIgnore(fs.readFileSync(path.join(dir, 'ci-cd.yml'), 'utf8'));
    const targets = names.filter((n) => n !== 'ci-cd.yml')
        .flatMap((n) => ef.parsePullRequestPaths(fs.readFileSync(path.join(dir, n), 'utf8')) || []);
    assert.equal(ef.allFilesCiIgnored(['docs/autopilot/README.md', '.claude/rules/a.md'], ignore, targets), true);
    assert.equal(ef.allFilesCiIgnored(['docs/a.md', 'tools/autopilot/src/a.js'], ignore, targets), false);
    assert.equal(ef.allFilesCiIgnored(['docs/a.md', 'infra/x/a.ts'], ignore, targets), false);
    assert.equal(ef.allFilesCiIgnored(['docs/a.md', 'packages/scratch-gui/src/a.js'], ignore, targets), false);
});

test('isCiIgnoredPath / allFilesCiIgnored: GitHub の glob (#2838)', () => {
    const ignore = ['.claude/**', 'docs/**', 'README.md', 'Dockerfile', 'bin/**'];
    assert.equal(ef.isCiIgnoredPath('docs/autopilot/README.md', ignore), true);
    assert.equal(ef.isCiIgnoredPath('.claude/rules/a.md', ignore), true);
    assert.equal(ef.isCiIgnoredPath('README.md', ignore), true);
    // README.md はルートだけ（* と違い / をまたがない）
    assert.equal(ef.isCiIgnoredPath('packages/scratch-gui/README.md', ignore), false);
    assert.equal(ef.isCiIgnoredPath('docsx/a.md', ignore), false);
    assert.equal(ef.isCiIgnoredPath('packages/scratch-gui/src/a.js', ignore), false);
    assert.equal(ef.isCiIgnoredPath('a.md', ['*.md']), true);
    assert.equal(ef.isCiIgnoredPath('x/a.md', ['*.md']), false);
    assert.equal(ef.isCiIgnoredPath('x/a.md', ['**/*.md']), true);
    assert.equal(ef.allFilesCiIgnored([{ path: 'docs/a.md' }, 'bin/x'], ignore), true);
    assert.equal(ef.allFilesCiIgnored([{ path: 'docs/a.md' }, { path: 'packages/a.js' }], ignore), false);
    assert.equal(ef.allFilesCiIgnored([], ignore), false);
    assert.equal(ef.allFilesCiIgnored(null, ignore), false);
    assert.equal(ef.allFilesCiIgnored([{ path: 'docs/a.md' }], []), false);
    assert.equal(ef.allFilesCiIgnored([{ path: 'docs/a.md' }], null), false);
});

test('applyEpicAutoMerge: CI の対象があるのにチェック 0 件はマージせず、長いと一度だけ知らせる (#2838)', async () => {
    const items = [
        { issue: 1, itemId: 'I1', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 2, itemId: 'I2', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
    ];
    const contexts = ef.markAutoMergeContexts({ 1: { pr: 11, prBase: 'topic/x' }, 2: { pr: 12, prBase: 'topic/x' } });
    const byPr = {
        11: facts({ statusCheckRollup: [], files: [{ path: 'packages/scratch-gui/src/a.js' }], changedFiles: 1 }),
        12: facts({ statusCheckRollup: [], files: [{ path: 'docs/a.md' }], changedFiles: 1 }),
    };
    const merged = [];
    const lines = [];
    const state = { running: new Map() };
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async (repo, pr) => byPr[pr],
        readCiPathRules: async () => ({ ignore: ['docs/**'], targets: [] }),
        mergePr: async (repo, pr) => merged.push(pr),
    };
    const c = { ...cfg, now: () => Date.parse('2026-11-24T01:00:00Z') };
    await em.applyEpicAutoMerge(items, contexts, c, state, (l) => lines.push(l), deps);
    assert.deepEqual(merged, [12]);
    assert.equal(lines.filter((l) => /Actions が起動していないかもしれない/.test(l)).length, 1);
    // 次の tick では同じ知らせを繰り返さない
    await em.applyEpicAutoMerge(items, contexts, c, state, (l) => lines.push(l), { ...deps, mergePr: async () => {} });
    assert.equal(lines.filter((l) => /Actions が起動していないかもしれない/.test(l)).length, 1);
    // paths-ignore が読めないときは docs だけでもマージしない
    const merged2 = [];
    await em.applyEpicAutoMerge(items, contexts, c, { running: new Map() }, quiet, {
        ...deps, readCiPathRules: async () => { throw new Error('ENOENT'); }, mergePr: async (repo, pr) => merged2.push(pr),
    });
    assert.deepEqual(merged2, []);
});

test('applyEpicAutoMerge: merge / conflict / fix / 直しの上限', async () => {
    const items = [
        { issue: 1, itemId: 'I1', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 2, itemId: 'I2', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 3, itemId: 'I3', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 4, itemId: 'I4', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 5, itemId: 'I5', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
    ];
    const contexts = ef.markAutoMergeContexts({
        1: { pr: 11, prBase: 'topic/x' }, 2: { pr: 12, prBase: 'topic/x' },
        3: { pr: 13, prBase: 'topic/x' }, 4: { pr: 14, prBase: 'topic/x' }, 5: { pr: 15, prBase: 'topic/x' },
    });
    const byPr = {
        11: facts(), 12: facts({ mergeable: 'CONFLICTING' }),
        13: facts({ reviewDecision: 'CHANGES_REQUESTED' }), 14: facts({ reviewDecision: 'CHANGES_REQUESTED' }),
        15: facts({ reviewDecision: 'CHANGES_REQUESTED' }),
    };
    const findings = (round) => ({ id: round, body: renderReviewFindingsComment({ round, findings: [] }) });
    // #15 の Request changes（id 900）は address-review が対応済み（マーカーあり）→ マージしてよい
    const comments = {
        13: [findings(1)], 14: [findings(1), findings(2), findings(3), findings(4)],
        15: [{ id: 1, body: addressReviewMarker([900]) }],
    };
    const human = { login: 'h', type: 'User' };
    const reviews = (pr) => [{ id: pr === 15 ? 900 : 800 + pr, state: 'CHANGES_REQUESTED', user: human }];
    const merged = [];
    const resolved = [];
    const intentsBy = {};
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async (repo, pr) => byPr[pr],
        mergePr: async (repo, pr) => merged.push(pr),
        listIssueComments: async (repo, n) => comments[n] || [],
        listPrReviews: async (repo, pr) => reviews(pr),
        applyIntents: async (ctx, itemId, intents) => { intentsBy[itemId] = fields(intents); return []; },
        resolveConflict: (it) => resolved.push(it.issue),
        hasCapacity: () => true,
        syncFaces: async () => {},
        getParentIssueNumber: async () => null,
        postIssueComment: async () => {},
    };
    const done = await em.applyEpicAutoMerge(items, contexts, cfg, { running: new Map() }, quiet, deps);
    assert.deepEqual(merged, [11, 15]);
    assert.deepEqual(resolved, [2]);
    assert.deepEqual(intentsBy.I3, { Status: 'In Progress', 'AI Status': 'Addressing Comments' });
    assert.deepEqual(intentsBy.I4, { Status: 'Blocked', 'AI Status': null });
    assert.deepEqual(done.map((d) => d.action), ['merge', 'conflict', 'fix', 'escalate', 'merge']);
});

// #2721: 人間が 🙋 を外したあと（PR の面だけでも）topic 宛ての PR が止まらない
test('selectAutoMergeCandidates: PR の 🙋 だけを外しても候補になる（isGateReleased）', () => {
    const ctx = ef.markAutoMergeContexts({
        1: { pr: 5, prBase: 'topic/x', hitlSignals: { issueLabel: true, prLabel: false } },
        2: { pr: 6, prBase: 'topic/x', hitlSignals: { issueLabel: true, prLabel: true } },
        3: { pr: 7, prBase: 'topic/x', hitlSignals: { issueLabel: false, prLabel: true } },
    });
    const items = [1, 2, 3].map((issue) => ({ issue, status: 'Review', hitlLabel: issue !== 3, kind: 'Issue', labels: [] }));
    assert.deepEqual(ef.selectAutoMergeCandidates(items, new Set(), ctx).map((i) => i.issue), [1, 3]);
});

test('isHumanRelease: 🙋 の残る面がある解除・モニターの解除・Blocked の解除だけ', () => {
    const review = { status: 'Review', hitlLabel: true };
    assert.equal(ef.isHumanRelease(review, { hitlSignals: { issueLabel: true, prLabel: false } }), true);
    assert.equal(ef.isHumanRelease({ ...review, hitlLabel: false }, { hitlSignals: { issueLabel: false, prLabel: true } }), true);
    assert.equal(ef.isHumanRelease(review, { hitlSignals: { issueLabel: true, prLabel: true } }), false);
    // 自動マージ待ち（どちらの面にも 🙋 が無い）は人間の解除ではない
    assert.equal(ef.isHumanRelease({ ...review, hitlLabel: false }, { hitlSignals: { issueLabel: false, prLabel: false } }), false);
    assert.equal(ef.isHumanRelease({ ...review, hitlLabel: false }, { monitorReleased: true }), true);
    assert.equal(ef.isHumanRelease({ status: 'Blocked', hitlLabel: false }, { hitlSignals: { issueLabel: false, prLabel: false } }), true);
    assert.equal(ef.isHumanRelease({ status: 'Blocked', hitlLabel: true }, { hitlSignals: { issueLabel: true, prLabel: true } }), false);
});

test('fixResetRound / fixResetPlan / roundSinceReset: 人間の解除で直しの回数を数え直す', () => {
    const findings = (round) => ({ body: renderReviewFindingsComment({ round, findings: [] }) });
    assert.equal(ef.fixResetRound([]), 0);
    assert.deepEqual(ef.fixResetPlan([]), { action: 'skip' });
    const four = [findings(1), findings(2), findings(3), findings(4)];
    assert.deepEqual(ef.fixResetPlan(four), { action: 'post', round: 4 });
    const reset = { body: ef.renderFixResetComment(4) };
    assert.equal(ef.fixResetRound([...four, reset]), 4);
    assert.deepEqual(ef.fixResetPlan([...four, reset]), { action: 'skip' });
    assert.deepEqual(ef.fixResetPlan([...four, reset, findings(5)]), { action: 'post', round: 5 });
    // 印の round が 1 回目。直せる回数は最初と同じ 3 回（round 4 相当で止める）
    assert.equal(ef.roundSinceReset(4, 4), 1);
    assert.equal(ef.roundSinceReset(5, 4), 2);
    assert.equal(ef.roundSinceReset(6, 4), 3);
    assert.equal(ef.roundSinceReset(7, 4), 4);
    assert.equal(ef.roundSinceReset(3, 0), 3);
    assert.equal(ef.roundSinceReset(2, 4), 1);
});

test('resolveRunOutcome: 数え直したあとの review は直しに戻る（fixBaseRound）', () => {
    const result = { issue: 7, phase: 'review', signal: 'done', summary: 's', hitl: false, mustCount: 1, round: 5 };
    assert.equal(ef.resolveRunOutcome(result, { epicFlow: true }).plan, 'escalate');
    assert.equal(ef.resolveRunOutcome(result, { epicFlow: true, fixBaseRound: 4 }).plan, 'fix');
    // 数え直したあとも 3 回直して残れば止める
    assert.equal(ef.resolveRunOutcome({ ...result, round: 7 }, { epicFlow: true, fixBaseRound: 4 }).plan, 'escalate');
    assert.equal(ef.resolveRunOutcome({ ...result, round: 6 }, { epicFlow: true, fixBaseRound: 4 }).plan, 'fix');
});

test('applyEpicHumanReleases: 解除で数え直しの印を書き、二度は書かない', async () => {
    const findings = (round) => ({ body: renderReviewFindingsComment({ round, findings: [] }) });
    const comments = { 21: [findings(1), findings(2), findings(3), findings(4)] };
    const posted = [];
    const items = [
        { issue: 1, status: 'Review', hitlLabel: true, kind: 'Issue', labels: [] },
        { issue: 2, status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
    ];
    const contexts = ef.markAutoMergeContexts({
        1: { pr: 21, prBase: 'topic/x', hitlSignals: { issueLabel: true, prLabel: false } },
        2: { pr: 22, prBase: 'topic/x', hitlSignals: { issueLabel: false, prLabel: false } },
    });
    const deps = {
        token: 'b', readToken: 'r',
        listIssueComments: async (repo, n) => comments[n] || [],
        postIssueComment: async (repo, n, body) => { posted.push(n); (comments[n] = comments[n] || []).push({ body }); },
    };
    await em.applyEpicHumanReleases(items, contexts, cfg, quiet, deps);
    assert.deepEqual(posted, [21]);
    assert.equal(contexts[1].fixBaseRound, 4);
    assert.equal(contexts[2].fixBaseRound, undefined);
    await em.applyEpicHumanReleases(items, contexts, cfg, quiet, deps);
    assert.deepEqual(posted, [21]);
});

test('applyEpicAutoMerge: 人間の解除のあとは、直しの回数が尽きていても直しに入る', async () => {
    const findings = (round) => ({ body: renderReviewFindingsComment({ round, findings: [] }) });
    const four = [findings(1), findings(2), findings(3), findings(4)];
    const items = [
        // PR の 🙋 だけを外した（Issue の 🙋 は残る）・CI が落ちている
        { issue: 1, itemId: 'I1', status: 'Review', hitlLabel: true, kind: 'Issue', labels: [] },
        // 人間の Request changes がまだ対応されていない
        { issue: 2, itemId: 'I2', status: 'Review', hitlLabel: true, kind: 'Issue', labels: [] },
    ];
    const contexts = ef.markAutoMergeContexts({
        1: { pr: 31, prBase: 'topic/x', hitlSignals: { issueLabel: true, prLabel: false } },
        2: { pr: 32, prBase: 'topic/x', hitlSignals: { issueLabel: true, prLabel: false } },
    });
    const failing = [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' }];
    const byPr = { 31: facts({ statusCheckRollup: failing }), 32: facts({ reviewDecision: 'CHANGES_REQUESTED' }) };
    const comments = { 31: [...four], 32: [...four] };
    const intentsBy = {};
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async (repo, pr) => byPr[pr],
        mergePr: async () => { throw new Error('マージしてはいけない'); },
        listIssueComments: async (repo, n) => comments[n] || [],
        postIssueComment: async (repo, n, body) => comments[n].push({ body }),
        listPrReviews: async () => [{ id: 1, state: 'CHANGES_REQUESTED', user: { login: 'h', type: 'User' } }],
        applyIntents: async (ctx, itemId, intents) => { intentsBy[itemId] = fields(intents); return []; },
        syncFaces: async () => {},
        getParentIssueNumber: async () => null,
    };
    await em.applyEpicHumanReleases(items, contexts, cfg, quiet, deps);
    const done = await em.applyEpicAutoMerge(items, contexts, cfg, { running: new Map() }, quiet, deps);
    assert.deepEqual(done.map((d) => d.action), ['fix', 'fix']);
    assert.deepEqual(intentsBy.I1, { Status: 'In Progress', 'AI Status': 'Addressing Comments' });
    assert.deepEqual(intentsBy.I2, { Status: 'In Progress', 'AI Status': 'Addressing Comments' });
});

test('applyEpicAutoMerge: CI が落ちたまま直しが上限 → CI の check の名前を書く (#2720)', async () => {
    const items = [{ issue: 6, itemId: 'I6', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] }];
    const contexts = ef.markAutoMergeContexts({ 6: { pr: 16, prBase: 'topic/x' } });
    const failing = facts({ statusCheckRollup: [{ __typename: 'CheckRun', name: 'integration-test-gui (2)', status: 'COMPLETED', conclusion: 'FAILURE' }] });
    const findings = (round) => ({ id: round, body: renderReviewFindingsComment({ round, findings: [] }) });
    const posted = [];
    const intentsBy = {};
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => failing,
        mergePr: async () => { throw new Error('マージしない'); },
        listIssueComments: async () => [findings(1), findings(2), findings(3), findings(4)],
        listPrReviews: async () => [],
        applyIntents: async (ctx, itemId, intents) => { intentsBy[itemId] = fields(intents); return []; },
        syncFaces: async () => {},
        getParentIssueNumber: async () => null,
        postIssueComment: async (repo, n, body) => posted.push({ n, body }),
    };
    const done = await em.applyEpicAutoMerge(items, contexts, cfg, { running: new Map() }, quiet, deps);
    assert.deepEqual(done.map((d) => d.action), ['escalate']);
    assert.deepEqual(intentsBy.I6, { Status: 'Blocked', 'AI Status': null });
    assert.equal(posted.length, 1);
    assert.match(posted[0].body, /CI が落ちたままです（`integration-test-gui \(2\)`）。レビューの指摘は残っていません/);
    assert.doesNotMatch(posted[0].body, /Must が 1 件/);
});
