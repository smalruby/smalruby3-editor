'use strict';
/** epic-flow.test.js — EPIC 単位の確認（#2385）の純粋関数と、epic-merge.js の I/O のつなぎ */
const { test } = require('node:test');
const assert = require('node:assert');
const ef = require('../src/epic-flow');
const em = require('../src/epic-merge');
const { validateResult } = require('../src/contract');
const { phaseForItem, renderReviewFindingsComment, addressReviewMarker } = require('../src/phases');

// 目印は autopilot の Bot が書いたものだけを読む（#2900）
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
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

test('resolveRunOutcome: トラッカーのリリース確認の checkpoint は、EPIC の流れの base でなくても 🙋 なしで続ける（#4353）', () => {
    const r = { issue: 1, phase: 'release-check', signal: 'hitl', summary: 's', reason: 'checkpoint', nextAiStatus: 'Awaiting Continuation' };
    // トラッカー自身の base は develop（autopilot-base: が無い）なので epicFlow は false
    const o = ef.resolveRunOutcome(r, { epicFlow: false, priorStatus: 'In Progress', priorAiStatus: 'Release Check' });
    assert.equal(o.hitl, false);
    assert.equal(o.plan, 'continue');
    assert.equal(fields(o.intents)['AI Status'], 'Awaiting Continuation');
    // ほかのフェーズの checkpoint は、EPIC の流れでなければ今までどおり 🙋
    const i = ef.resolveRunOutcome({ ...r, phase: 'implement' }, { epicFlow: false });
    assert.equal(i.hitl, true);
    // release-check の checkpoint でない 🙋（人間の確認の番）は今までどおり
    const h = ef.resolveRunOutcome({ issue: 1, phase: 'release-check', signal: 'hitl', summary: 's', reason: '人間の確認' }, { epicFlow: false });
    assert.equal(h.hitl, true);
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

/**
 * 決まった種から、ふつうの日本語くらい縮みにくい文を作る（#5335）。2 文字の語 60 個から選ぶと、評価を上限まで付けた 300 件の
 * データが約 248 KB になり、docs の日本語の文で作ったとき（245〜254 KB）と同じくらいになる。乱数は 32 ビットの整数で回す
 * （`seed * 大きい数` は数の精度を超え、すぐ一周して同じ文がくり返され、実際よりずっと縮む）。
 */
function textMaker() {
    let seed = 5335;
    const rand = (n) => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
    };
    const words = Array.from({ length: 60 }, () => String.fromCharCode(0x4e00 + rand(3000), 0x4e00 + rand(3000)));
    return (chars) => Array.from({ length: chars / 2 }, () => words[rand(words.length)]).join('');
}

/** 決定待ちを n 件作る。evaluationChars があれば、3 つの評価の欄をその字数で埋める */
function manyDecisions(n, kindOf, evaluationChars = 0) {
    const text = textMaker();
    return Array.from({ length: n }, (_, i) => ef.normalizeDecision({
        kind: kindOf(i), ref: `Q${i}`, title: `題${i} ${text(40)}`, recommendation: text(80), alternatives: [text(40)], adopted: text(40),
        ...(evaluationChars ? { evaluation: { teacher: text(evaluationChars), student: text(evaluationChars), basis: text(evaluationChars) } } : {}),
    }, { issue: 1000 + (i % 40), pr: 2000 + (i % 40) }));
}

test('決定待ち: 300 件あって評価が上限まで付いていても、上限に収まり、全部を同じ並びで読み戻せる (#5335)', () => {
    const list = manyDecisions(300, () => 'question', 300);
    const body = ef.renderEpicDecisionsComment(list);
    assert.ok(Buffer.byteLength(body) <= ef.MAX_EPIC_DECISIONS_BYTES, `${Buffer.byteLength(body)} バイト`);
    assert.ok(ef.MAX_EPIC_DECISIONS_BYTES < 262144);
    assert.deepEqual(ef.parseEpicDecisionsData(body), list);
    assert.equal(require('../src/epic-summary').countEpicDecisions(body), 300);
    // 収まらない長さのものに足しても、前の分が残る
    const next = ef.nextEpicDecisionsBody({ id: 1, body }, [ef.normalizeDecision({ kind: 'ai-decision', title: '新しい' }, { issue: 9 })]);
    assert.deepEqual(ef.parseEpicDecisionsData(next).map((d) => d.title), [...list.map((d) => d.title), '新しい']);
});

test('決定待ち: テストの文は、ふつうの日本語くらい縮みにくい (#5335)', () => {
    const t = textMaker()(100000);
    const perChar = require('node:zlib').brotliCompressSync(Buffer.from(t)).length / t.length;
    assert.ok(perChar > 0.5 && perChar < 0.7, `1 文字 ${perChar} バイト`);
});

test('決定待ち: 止めているものが多くて並べきれないときも、データが入るなら書ける (#5335)', () => {
    for (const kinds of [['must-exhausted'], ['ai-decision', 'question', 'two-way', 'diverge']]) {
        const list = manyDecisions(280, (i) => kinds[i % kinds.length], 300);
        const body = ef.renderEpicDecisionsComment(list);
        assert.ok(Buffer.byteLength(body) <= ef.MAX_EPIC_DECISIONS_BYTES, `${Buffer.byteLength(body)} バイト`);
        assert.match(body, /省いて/);
        assert.deepEqual(ef.parseEpicDecisionsData(body), list);
    }
});

test('決定待ち: 上限に近づいたら、人間が選ぶもの・止めているものを残して、読める文を短くする (#5335)', () => {
    const kinds = ['ai-decision', 'ai-decision', 'question', 'must-exhausted'];
    const list = manyDecisions(400, (i) => kinds[i % 4]);
    const small = ef.renderEpicDecisionsComment(list.slice(0, 8));
    assert.match(small, /autopilot-epic-decisions-data:[A-Za-z0-9+/=]+ -->$/, '短いうちは今までの形のまま');
    assert.doesNotMatch(small, /省いて/);
    const body = ef.renderEpicDecisionsComment(list);
    assert.ok(Buffer.byteLength(body) <= ef.MAX_EPIC_DECISIONS_BYTES);
    assert.match(body, /省いて/);
    const ai = list.find((d) => d.kind === 'ai-decision');
    assert.ok(body.includes(ai.title) && !body.includes(ai.recommendation));
    for (const d of list.filter((x) => x.kind !== 'ai-decision')) assert.ok(body.includes(d.recommendation), d.title);
    assert.deepEqual(ef.parseEpicDecisionsData(body), list);
});

test('決定待ち: どう短くしても入らない・前の分を読めないときは、黙って捨てずに投げる (#5335)', () => {
    const noise = require('node:crypto').createHash('shake256', { outputLength: 300000 }).update('5335').digest('base64');
    const huge = ef.normalizeDecision({ kind: 'question', title: 'x', recommendation: noise });
    assert.throws(() => ef.renderEpicDecisionsComment([huge]), /長さの上限/);
    // 別に残すコメントも上限に収める（題だけは残る）
    const unsaved = ef.renderUnsavedDecisionsComment([huge]);
    assert.ok(Buffer.byteLength(unsaved) <= ef.MAX_EPIC_DECISIONS_BYTES);
    assert.match(unsaved, /題だけを残します[\s\S]*\*\* x$/);
    const d = ef.normalizeDecision({ kind: 'question', title: 'y' });
    const broken = ef.renderEpicDecisionsComment([d]).replace(/data:.*? -->/, 'data:zz:AAAA -->');
    assert.throws(() => ef.nextEpicDecisionsBody({ id: 1, body: broken }, [d]), /読めない/);
});

test('applyEpicRunSideEffects: まとめコメントに書けなかったら、中身を EPIC の別のコメントに残す (#5335)', async () => {
    const posts = [];
    const logs = [];
    const deps = {
        token: 'b', readToken: 'r', getParentIssueNumber: async () => 100, listIssueComments: async () => [],
        upsertMarkedComment: async () => { throw new Error('HTTP 422: body is too long'); },
        postIssueComment: async (repo, n, body) => posts.push({ n, body }),
    };
    const result = { issue: 7, phase: 'review', signal: 'done', summary: 's', hitl: false, mustCount: 2, round: 4,
        decisions: [{ kind: 'question', ref: 'Q1', title: 'カードの順', recommendation: '新しい順' }] };
    await em.applyEpicRunSideEffects({ issue: 7 }, result, ef.resolveRunOutcome(result, { epicFlow: true }), { pr: 8 }, cfg, (m) => logs.push(m), deps);
    // 直しの上限の説明（#7）も、今までどおり書く
    assert.deepEqual(posts.map((p) => p.n), [100, 7]);
    assert.ok(posts[0].body.startsWith(ef.UNSAVED_DECISIONS_MARKER));
    assert.match(posts[0].body, /カードの順[\s\S]*AI の案: 新しい順/);
    // まとめコメントと取りちがえない（重複として消されない・まとめコメントとして読まれない）
    assert.ok(!posts[0].body.includes(ef.EPIC_DECISIONS_MARKER));
    assert.equal(ef.findEpicDecisionsComment([{ id: 1, body: posts[0].body }]), null);
    assert.match(logs.join('\n'), /too long/);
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
    // 書いた人の権限を確かめられない Request changes は、飛ばしてマージせずに待つ（#2900）
    assert.equal(ef.autoMergePlan(facts({ reviewDecision: 'CHANGES_REQUESTED', unhandledRequestedReviews: 0, unknownRequestedReviews: 1 }),
        { nowMs: now }).action, 'wait');
    const ciFail = ef.autoMergePlan(facts({ statusCheckRollup: [{ __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE' }] }), { nowMs: now });
    assert.equal(ciFail.action, 'fix');
    assert.equal(ciFail.cause, 'ci');
    assert.deepEqual(ciFail.failedChecks, ['lint']);
    assert.equal(ef.autoMergePlan(facts({ reviewDecision: 'CHANGES_REQUESTED' }), { nowMs: now }).cause, 'review');
    assert.equal(ef.autoMergePlan(facts({ statusCheckRollup: [{ __typename: 'CheckRun', status: 'QUEUED' }] }), { nowMs: now }).action, 'wait');
    // チェックが 0 件 → Actions が起動していない。CI を 1 度も走らせずにマージしない（#2838）
    const early = ef.autoMergePlan(facts({ statusCheckRollup: [], updatedAt: '2026-11-24T00:55:00Z' }), { nowMs: now });
    assert.equal(early.action, 'wait');
    assert.equal(early.reason, 'CI がまだ起動していません');
    assert.equal(early.ciNotStarted, false);
    const after = ef.autoMergePlan(facts({ statusCheckRollup: [], updatedAt: '2026-11-24T00:45:00Z' }), { nowMs: now });
    assert.equal(after.action, 'wait');
    assert.equal(after.ciNotStarted, false);
    // 長く（30 分）続いたら、Actions が起動していないかもしれないと知らせる
    const stale = ef.autoMergePlan(facts({ statusCheckRollup: [] }), { nowMs: now });
    assert.equal(stale.action, 'wait');
    assert.equal(stale.ciNotStarted, true);
    assert.match(stale.reason, /Actions が起動していないかもしれない。GitHub の状態を見る/);
    // 時刻が無くてもマージしない
    assert.equal(ef.autoMergePlan(facts({ statusCheckRollup: [] })).action, 'wait');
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

test('applyEpicAutoMerge: チェック 0 件はマージせず、長いと一度だけ知らせる (#2838)', async () => {
    const items = [
        { issue: 1, itemId: 'I1', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 2, itemId: 'I2', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
    ];
    const contexts = ef.markAutoMergeContexts({ 1: { pr: 11, prBase: 'topic/x' }, 2: { pr: 12, prBase: 'topic/x' } });
    const byPr = {
        11: facts({ statusCheckRollup: [] }),
        12: facts({ statusCheckRollup: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS', name: 'Secrets, education content and rule paths' }] }),
    };
    const merged = [];
    const lines = [];
    const state = { running: new Map() };
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async (repo, pr) => byPr[pr],
        mergePr: async (repo, pr) => merged.push(pr),
    };
    const c = { ...cfg, now: () => Date.parse('2026-11-24T01:00:00Z') };
    await em.applyEpicAutoMerge(items, contexts, c, state, (l) => lines.push(l), deps);
    assert.deepEqual(merged, [12]);
    assert.equal(lines.filter((l) => /Actions が起動していないかもしれない/.test(l)).length, 1);
    // 次の tick では同じ知らせを繰り返さない
    await em.applyEpicAutoMerge(items, contexts, c, state, (l) => lines.push(l), { ...deps, mergePr: async () => {} });
    assert.equal(lines.filter((l) => /Actions が起動していないかもしれない/.test(l)).length, 1);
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
    const findings = (round) => ({ id: round, body: renderReviewFindingsComment({ round, findings: [] }), user: BOT });
    // #15 の Request changes（id 900）は address-review が対応済み（マーカーあり）→ マージしてよい
    const comments = {
        13: [findings(1)], 14: [findings(1), findings(2), findings(3), findings(4)],
        15: [{ id: 1, body: addressReviewMarker([900]), user: BOT }],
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
        resolvePermissions: async () => ({ h: 'write' }),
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
    const findings = (round) => ({ body: renderReviewFindingsComment({ round, findings: [] }), user: BOT });
    assert.equal(ef.fixResetRound([]), 0);
    assert.deepEqual(ef.fixResetPlan([]), { action: 'skip' });
    const four = [findings(1), findings(2), findings(3), findings(4)];
    assert.deepEqual(ef.fixResetPlan(four), { action: 'post', round: 4 });
    const reset = { body: ef.renderFixResetComment(4), user: BOT };
    assert.equal(ef.fixResetRound([...four, reset]), 4);
    assert.deepEqual(ef.fixResetPlan([...four, reset]), { action: 'skip' });
    assert.deepEqual(ef.fixResetPlan([...four, reset, findings(5)]), { action: 'post', round: 5 });
    // 目印は autopilot の Bot が書いたものだけ（人間・ほかの書き手が写した印・書き手の無い形は数えない・#2900）
    const copied = { body: ef.renderFixResetComment(4), user: { login: 'takaokouji', type: 'User' } };
    assert.equal(ef.fixResetRound([...four, copied, { body: ef.renderFixResetComment(4) }]), 0);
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
    const findings = (round) => ({ body: renderReviewFindingsComment({ round, findings: [] }), user: BOT });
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
        postIssueComment: async (repo, n, body) => { posted.push(n); (comments[n] = comments[n] || []).push({ body, user: BOT }); },
    };
    await em.applyEpicHumanReleases(items, contexts, cfg, quiet, deps);
    assert.deepEqual(posted, [21]);
    assert.equal(contexts[1].fixBaseRound, 4);
    assert.equal(contexts[2].fixBaseRound, undefined);
    await em.applyEpicHumanReleases(items, contexts, cfg, quiet, deps);
    assert.deepEqual(posted, [21]);
});

test('applyEpicAutoMerge: 人間の解除のあとは、直しの回数が尽きていても直しに入る', async () => {
    const findings = (round) => ({ body: renderReviewFindingsComment({ round, findings: [] }), user: BOT });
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
        postIssueComment: async (repo, n, body) => comments[n].push({ body, user: BOT }),
        listPrReviews: async () => [{ id: 1, state: 'CHANGES_REQUESTED', user: { login: 'h', type: 'User' } }],
        resolvePermissions: async () => ({ h: 'write' }),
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
    const findings = (round) => ({ id: round, body: renderReviewFindingsComment({ round, findings: [] }), user: BOT });
    const posted = [];
    const intentsBy = {};
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => failing,
        mergePr: async () => { throw new Error('マージしない'); },
        listIssueComments: async () => [findings(1), findings(2), findings(3), findings(4)],
        listPrReviews: async () => [],
        resolvePermissions: async () => ({ h: 'write' }),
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

// #2725: 🙋 を Issue と PR の両方から外した解除は、Review + 🙋 なし（自動マージ待ち）と見分けがつかない。
// 直しの回数が尽きたときだけ timeline の「🙋 を外した」を読み、人間が外していれば数え直す
const at = (s) => `2026-12-01T${s}:00Z`;
const findingsAt = (round, time) => ({ body: renderReviewFindingsComment({ round, findings: [] }), user: BOT, createdAt: at(time) });

test('normalizeHitlUnlabels: 🙋 を外した人と時刻を取り出す（書きこみの権限がある人だけ人間）', () => {
    const { normalizeHitlUnlabels, HITL_LABEL } = require('../src/phases');
    const node = { timelineItems: { nodes: [
        { __typename: 'UnlabeledEvent', createdAt: at('10:00'), label: { name: HITL_LABEL }, actor: { __typename: 'User', login: 'h' } },
        { __typename: 'UnlabeledEvent', createdAt: at('10:05'), label: { name: HITL_LABEL }, actor: { __typename: 'Bot', login: 'smalruby3-editor-bot' } },
        { __typename: 'UnlabeledEvent', createdAt: at('10:06'), label: { name: '🤖 autopilot' }, actor: { __typename: 'User', login: 'h' } },
        { __typename: 'UnlabeledEvent', createdAt: at('10:07'), label: { name: HITL_LABEL }, actor: { __typename: 'User', login: 'outsider' } },
        null,
    ] } };
    assert.deepEqual(normalizeHitlUnlabels(node, { h: 'write' }).map((e) => [e.at, e.human]), [
        [Date.parse(at('10:00')), true], [Date.parse(at('10:05')), false], [Date.parse(at('10:07')), false],
    ]);
    assert.deepEqual(normalizeHitlUnlabels(null), []);
});

test('fixResetRoundFromUnlabels: 最後の数え直しの印より後に人間が外していれば、そのときの round', () => {
    const comments = [findingsAt(1, '09:00'), findingsAt(2, '10:00'), findingsAt(3, '11:00'), findingsAt(4, '12:00')];
    const human = (time) => ({ at: Date.parse(at(time)), human: true });
    // round 4 のあとに外した → round 4 で数え直す
    assert.equal(ef.fixResetRoundFromUnlabels(comments, [human('12:30')]), 4);
    // round 2 のあとに外した → round 2 で数え直す（そのあとの直しは数える）
    assert.equal(ef.fixResetRoundFromUnlabels(comments, [human('10:30')]), 2);
    // 人間ではない（Bot が外した）・外していない・review の前に外した
    assert.equal(ef.fixResetRoundFromUnlabels(comments, [{ at: Date.parse(at('12:30')), human: false }]), 0);
    assert.equal(ef.fixResetRoundFromUnlabels(comments, []), 0);
    assert.equal(ef.fixResetRoundFromUnlabels(comments, [human('08:00')]), 0);
    // 数え直しの印より前に外したものは使い済み
    const reset = { body: ef.renderFixResetComment(4), user: BOT, createdAt: at('12:40') };
    assert.equal(ef.fixResetRoundFromUnlabels([...comments, reset], [human('12:30')]), 0);
    // 印のあとにもう一度外した（round は印と同じ）→ 印を書いても数え直しにならないので 0
    assert.equal(ef.fixResetRoundFromUnlabels([...comments, reset], [human('12:50')]), 0);
    // 印のあとに review が進み、また外した → 新しい round
    assert.equal(ef.fixResetRoundFromUnlabels([...comments, reset, findingsAt(5, '13:00')], [human('13:30')]), 5);
    // Bot でない書き手が写した印は、印の時刻にも使わない（#2900）
    const copiedReset = { body: ef.renderFixResetComment(4), user: { login: 'takaokouji', type: 'User' }, createdAt: at('12:40') };
    assert.equal(ef.fixResetRoundFromUnlabels([...comments, copiedReset], [human('12:30')]), 4);
    // 時刻の無いコメント（古い形）は印の時刻に使わない・round にも数えない
    assert.equal(ef.fixResetRoundFromUnlabels([{ body: ef.renderFixResetComment(1), user: BOT }, ...comments], [human('12:30')]), 4);
});

test('applyEpicAutoMerge: 🙋 を両方の面から外した解除も、直しの回数が尽きていれば timeline を読んで数え直す (#2725)', async () => {
    const four = [findingsAt(1, '09:00'), findingsAt(2, '10:00'), findingsAt(3, '11:00'), findingsAt(4, '12:00')];
    const items = [
        { issue: 1, itemId: 'I1', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 2, itemId: 'I2', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
        { issue: 3, itemId: 'I3', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] },
    ];
    const contexts = ef.markAutoMergeContexts({
        1: { pr: 41, prBase: 'topic/x', hitlSignals: { issueLabel: false, prLabel: false } },
        2: { pr: 42, prBase: 'topic/x', hitlSignals: { issueLabel: false, prLabel: false } },
        3: { pr: 43, prBase: 'topic/x', hitlSignals: { issueLabel: false, prLabel: false } },
    });
    const failing = facts({ statusCheckRollup: [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }] });
    const comments = { 41: [...four], 42: [...four], 43: [findingsAt(1, '09:00')] };
    const unlabels = {
        1: { issue: [{ at: Date.parse(at('12:30')), human: true }], pr: [{ at: Date.parse(at('12:31')), human: true }] },
        2: { issue: [{ at: Date.parse(at('12:30')), human: false }], pr: [] },
    };
    const asked = [];
    const posted = [];
    const intentsBy = {};
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => failing,
        mergePr: async () => { throw new Error('マージしない'); },
        listIssueComments: async (repo, n) => comments[n] || [],
        postIssueComment: async (repo, n, body) => { posted.push({ n, body }); (comments[n] = comments[n] || []).push({ body, user: BOT }); },
        getHitlUnlabels: async (repo, t) => { asked.push(t.issue); return unlabels[t.issue] || { issue: [], pr: [] }; },
        listPrReviews: async () => [],
        resolvePermissions: async () => ({}),
        applyIntents: async (ctx, itemId, intents) => { intentsBy[itemId] = fields(intents); return []; },
        syncFaces: async () => {},
        getParentIssueNumber: async () => null,
    };
    await em.applyEpicHumanReleases(items, contexts, cfg, quiet, deps);
    assert.deepEqual(posted, [], '両方の面を外した形は、ふだんの解除の検出では印を書かない');
    const done = await em.applyEpicAutoMerge(items, contexts, cfg, { running: new Map() }, quiet, deps);
    // 直しの回数が尽きていないもの（#3）は timeline を読まない（API の予算）
    assert.deepEqual(asked, [1, 2]);
    assert.deepEqual(done.map((d) => d.action), ['fix', 'escalate', 'fix']);
    assert.deepEqual(intentsBy.I1, { Status: 'In Progress', 'AI Status': 'Addressing Comments' });
    assert.deepEqual(intentsBy.I2, { Status: 'Blocked', 'AI Status': null });
    assert.equal(posted.filter((p) => p.n === 41).length, 1);
    assert.equal(ef.fixResetRound(comments[41]), 4);
    assert.equal(posted.filter((p) => p.n === 42 && p.body.includes(ef.FIX_RESET_MARKER)).length, 0);
});

test('applyEpicAutoMerge: timeline が読めなければ従来どおり止める (#2725)', async () => {
    const four = [findingsAt(1, '09:00'), findingsAt(2, '10:00'), findingsAt(3, '11:00'), findingsAt(4, '12:00')];
    const items = [{ issue: 1, itemId: 'I1', status: 'Review', hitlLabel: false, kind: 'Issue', labels: [] }];
    const contexts = ef.markAutoMergeContexts({ 1: { pr: 41, prBase: 'topic/x' } });
    const failing = facts({ statusCheckRollup: [{ __typename: 'CheckRun', name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }] });
    const intentsBy = {};
    const lines = [];
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => failing,
        mergePr: async () => { throw new Error('マージしない'); },
        listIssueComments: async () => [...four],
        postIssueComment: async () => {},
        getHitlUnlabels: async () => { throw new Error('boom'); },
        listPrReviews: async () => [],
        resolvePermissions: async () => ({}),
        applyIntents: async (ctx, itemId, intents) => { intentsBy[itemId] = fields(intents); return []; },
        syncFaces: async () => {},
        getParentIssueNumber: async () => null,
    };
    const done = await em.applyEpicAutoMerge(items, contexts, cfg, { running: new Map() }, (l) => lines.push(l), deps);
    assert.deepEqual(done.map((d) => d.action), ['escalate']);
    assert.deepEqual(intentsBy.I1, { Status: 'Blocked', 'AI Status': null });
    assert.ok(lines.some((l) => /🙋 を外した記録の読み取りに失敗/.test(l)));
});

// 同じ head に同じ check の run が 2 つ付いたとき（流し直し・PR の開き直し）、新しいものだけで判定する（#2712）
const run = (name, conclusion, startedAt, extra = {}) => ({ __typename: 'CheckRun', name, workflowName: 'CI/CD',
    status: 'COMPLETED', conclusion, startedAt, completedAt: startedAt, ...extra });

test('latestChecks: workflow 名 + check 名ごとに、いちばん新しいものだけを残す (#2712)', () => {
    const oldFail = run('integration-test-gui (2)', 'FAILURE', '2026-11-24T00:00:00Z');
    const newOk = run('integration-test-gui (2)', 'SUCCESS', '2026-11-24T01:00:00Z');
    const lint = run('lint', 'SUCCESS', '2026-11-24T00:00:00Z');
    assert.deepEqual(ef.latestChecks([oldFail, lint, newOk]), [lint, newOk]);
    assert.deepEqual(ef.latestChecks([newOk, oldFail]), [newOk]);
    // 新しいほうが落ちていれば落ちたまま
    const newFail = run('integration-test-gui (2)', 'FAILURE', '2026-11-24T02:00:00Z');
    assert.deepEqual(ef.latestChecks([newOk, newFail]), [newFail]);
    // 走っている最中（completedAt が無い）の新しい run も残す
    const running = { ...run('integration-test-gui (2)', null, '2026-11-24T03:00:00Z'), status: 'IN_PROGRESS', completedAt: null };
    assert.deepEqual(ef.latestChecks([oldFail, running]), [running]);
    // startedAt が無ければ completedAt で比べる
    const a = { ...run('x', 'FAILURE', null), completedAt: '2026-11-24T00:00:00Z' };
    const b = { ...run('x', 'SUCCESS', null), completedAt: '2026-11-24T01:00:00Z' };
    assert.deepEqual(ef.latestChecks([b, a]), [b]);
    // workflow が違えば同じ check 名でも別のもの
    const other = run('integration-test-gui (2)', 'FAILURE', '2026-11-24T00:00:00Z', { workflowName: 'Other' });
    assert.deepEqual(ef.latestChecks([other, newOk]), [other, newOk]);
    // StatusContext は context 名ごと
    const s1 = { __typename: 'StatusContext', context: 'ci/x', state: 'FAILURE', startedAt: '2026-11-24T00:00:00Z' };
    const s2 = { __typename: 'StatusContext', context: 'ci/x', state: 'SUCCESS', startedAt: '2026-11-24T01:00:00Z' };
    assert.deepEqual(ef.latestChecks([s1, s2]), [s2]);
    // 時刻がどれにも無ければ、決めずに全部残す（従来どおり 1 つでも落ちていれば failure）
    const n1 = { __typename: 'CheckRun', name: 'y', status: 'COMPLETED', conclusion: 'FAILURE' };
    const n2 = { __typename: 'CheckRun', name: 'y', status: 'COMPLETED', conclusion: 'SUCCESS' };
    assert.deepEqual(ef.latestChecks([n1, n2]), [n1, n2]);
    assert.deepEqual(ef.latestChecks(null), []);
    assert.deepEqual(ef.latestChecks([null, lint]), [lint]);
});

test('ciStateFromRollup / failedCheckNames: 流し直して通った古い失敗を数えない (#2712)', () => {
    const rollup = [
        run('integration-test-gui (2)', 'FAILURE', '2026-11-24T00:00:00Z'),
        run('integration-test-gui (2)', 'SUCCESS', '2026-11-24T01:00:00Z'),
        run('lint', 'SUCCESS', '2026-11-24T00:00:00Z'),
    ];
    assert.equal(ef.ciStateFromRollup(rollup), 'success');
    assert.deepEqual(ef.failedCheckNames(rollup), []);
    assert.equal(ef.autoMergePlan(facts({ statusCheckRollup: rollup }), { nowMs: Date.parse('2026-11-24T02:00:00Z') }).action, 'merge');
    // 流し直しが走っている最中なら待つ
    const rerunning = [rollup[0], { ...rollup[1], status: 'IN_PROGRESS', conclusion: null, completedAt: null }];
    assert.equal(ef.ciStateFromRollup(rerunning), 'pending');
});

test('latestChecks: gh のゼロの時刻は「無い」とみなし、待ち行列にいる流し直しをいちばん新しいとする (#2712)', () => {
    const ZERO = '0001-01-01T00:00:00Z';
    const oldFail = run('integration-test-gui (2)', 'FAILURE', '2026-11-24T00:00:00Z');
    // 流し直しが待ち行列にいる（gh は startedAt / completedAt をゼロの時刻で返す）
    const queued = { ...run('integration-test-gui (2)', '', ZERO), status: 'QUEUED', completedAt: ZERO };
    assert.deepEqual(ef.latestChecks([oldFail, queued]), [queued]);
    assert.equal(ef.ciStateFromRollup([oldFail, queued]), 'pending');
    assert.deepEqual(ef.failedCheckNames([oldFail, queued]), []);
    // 走っている最中（completedAt だけゼロ）は startedAt で比べる
    const running = { ...run('integration-test-gui (2)', '', '2026-11-24T01:00:00Z'), status: 'IN_PROGRESS', completedAt: ZERO };
    assert.deepEqual(ef.latestChecks([running, oldFail]), [running]);
    // 終わっていて時刻がゼロのものは、時刻のあるものに負ける
    const doneZero = { ...run('integration-test-gui (2)', 'SUCCESS', ZERO) };
    assert.deepEqual(ef.latestChecks([doneZero, oldFail]), [oldFail]);
});

test('resolveRunOutcome: 振る舞いを変える直しで止まる 🙋（hitlKind: behavior）は EPIC の子でも警告しない（#4281）', () => {
    const r = { issue: 1, phase: 'review', signal: 'hitl', summary: 's', reason: '振る舞いが変わるので確かめたい', hitlKind: 'behavior' };
    const o = ef.resolveRunOutcome(r, { epicFlow: true });
    assert.equal(o.hitl, true);
    assert.deepEqual(o.warnings, []);
    assert.ok(ef.HITL_KINDS.includes('behavior'));
    const { validateResult } = require('../src/contract');
    assert.equal(validateResult({ ...r, questions: [{ id: 'q1', text: 't', request: '実機でしか確かめられない', options: [{ key: 'done', label: 'A' }], recommended: 'done' }] }).ok, true);
});
