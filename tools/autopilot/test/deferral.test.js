'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const df = require('../src/deferral');
const ef = require('../src/epic-flow');
const { followUpEnrollPlan, HITL_LABEL, EXISTING_BUG_LABEL, SPEC_CHANGE_LABEL, PRIVACY_LABEL } = require('../src/phases');
const { validateResult } = require('../src/contract');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const stop = (over = {}) => ({ issue: 7, phase: 'review', signal: 'hitl', summary: 's', reason: '動きが変わる', hitlKind: 'behavior',
    questions: [{ id: 'q1', text: '席の記録を残すか', options: [{ key: 'a', label: 'いまのまま' }, { key: 'b', label: '長く残す', desc: '次の授業まで' }], recommended: 'a' }], ...over });
const fields = (intents) => Object.fromEntries(intents.map((i) => [i.field, i.value]));

test('レビューの相談は受け取らず、レビューを続ける（🙋 を付けない）', () => {
    for (const hitlKind of ['behavior', 'diverge', undefined]) {
        const o = ef.resolveRunOutcome(stop({ hitlKind }), { epicFlow: true });
        assert.equal(o.plan, 'defer');
        assert.equal(o.hitl, false);
        assert.deepEqual(fields(o.intents), { Status: 'In Progress', 'AI Status': 'Self-Reviewing' });
    }
});

test('ストーリーが成り立たない・環境・頼みでは止まる。EPIC の流れでなければ今までどおり', () => {
    for (const hitlKind of ['story', 'security', 'environment', 'assist']) {
        const o = ef.resolveRunOutcome(stop({ hitlKind }), { epicFlow: true });
        assert.equal(o.hitl, true, hitlKind);
        assert.deepEqual(o.warnings, []);
    }
    assert.equal(ef.resolveRunOutcome(stop(), { epicFlow: false }).hitl, true);
    assert.equal(validateResult(stop({ hitlKind: 'story', questions: undefined })).ok, true);
});

test('自動の直しの相談も後続へ。人間の指摘への直しの相談は人間に返す', () => {
    const r = stop({ phase: 'address-review' });
    assert.equal(ef.resolveRunOutcome(r, { epicFlow: true, priorStatus: 'In Progress', priorAiStatus: 'Addressing Comments' }).plan, 'defer');
    assert.equal(ef.resolveRunOutcome(r, { epicFlow: true, priorStatus: 'Review', priorAiStatus: null }).hitl, true);
});

test('続けて 3 回後続へ出したら、止まって人間に見せる（終わらないくり返しにしない）', () => {
    assert.equal(ef.resolveRunOutcome(stop(), { epicFlow: true, deferRuns: 2 }).plan, 'defer');
    const o = ef.resolveRunOutcome(stop(), { epicFlow: true, deferRuns: 3 });
    assert.equal(o.hitl, true);
    assert.deepEqual(o.warnings, ['unexpected-hitl']);
});

test('後続へ出したためのレビューのやり直しは、Must の直しの回数に数えない', () => {
    const r = { issue: 7, phase: 'review', signal: 'done', summary: 's', mustCount: 1, round: 4 };
    assert.equal(ef.resolveRunOutcome(r, { epicFlow: true }).plan, 'escalate');
    assert.equal(ef.resolveRunOutcome(r, { epicFlow: true, deferRuns: 1 }).plan, 'fix');
});

test('直っていない Must があれば後続へ出さず、直しへ回す', () => {
    const o = ef.resolveRunOutcome(stop({ mustCount: 1, round: 1 }), { epicFlow: true });
    assert.equal(o.plan, 'fix');
    assert.equal(o.hitl, false);
    assert.equal(fields(o.intents)['AI Status'], 'Addressing Comments');
});

test('相談の評価が足りなくても、レビューの結果は不正にしない（Blocked で止めない）', () => {
    assert.equal(validateResult(stop()).ok, true);
    assert.equal(validateResult(stop({ phase: 'implement' })).ok, false);
});

test('後続の EPIC: Project に入っていれば 🙋 を付け直さない', () => {
    const ctx = { parentIssue: 7, body: '', labels: [], assignees: [] };
    assert.equal(followUpEnrollPlan({ number: 80, mode: 'epic' }, ctx).hitl, true);
    assert.equal(followUpEnrollPlan({ number: 80, mode: 'epic' }, { ...ctx, existing: { status: 'In Progress' } }).hitl, false);
});

test('後続へ出すものの選び方: 相談・見送った Question・根拠の無い「合意のとおり」', () => {
    const result = { issue: 7, phase: 'review', signal: 'done', decisions: [
        { kind: 'follow-up', ref: 'Q1', title: 'A', recommendation: 'r' },
        { kind: 'question', ref: 'Q2', title: 'B' },
        { kind: 'not-adopted', ref: 'Q3', title: 'C' },
        { kind: 'as-agreed', ref: 'Q4', title: 'D' },
        { kind: 'as-agreed', ref: 'Q5', title: 'E', basis: '受け入れ基準 A3' },
        { kind: 'not-adopted', ref: 'FYI1', title: 'F' },
        { kind: 'ai-decision', title: 'G' },
    ] };
    assert.deepEqual(df.deferralsFromResult(result, { plan: null }).map((d) => d.title), ['A', 'B', 'C', 'D']);
    assert.deepEqual(df.deferralsFromResult({ ...result, phase: 'implement' }, { plan: null }), []);
    const s = df.deferralsFromResult(stop(), { plan: 'defer' });
    assert.equal(s.length, 1);
    assert.equal(s[0].title, '席の記録を残すか');
    assert.match(df.renderDeferredIssueBody(s[0], { epic: 5, issue: 7, pr: 8 }), /長く残す/);
    // 質問が無くても理由を後続へ出す（黙って捨てない）
    assert.equal(df.deferralsFromResult(stop({ questions: undefined }), { plan: 'defer' })[0].title, '動きが変わる');
});

test('PR の記録: 閉じた折りたたみで「人間の判断は要りません」と書き、同じものを二度出さない', () => {
    const items = [{ key: 'Q1', title: 'A', issue: 90 }, { key: 'x', title: 'B', issue: null }];
    const body = df.renderDeferredComment(items, { epic: 5, stopped: true });
    assert.match(body, /<details>/);
    assert.doesNotMatch(body, /<details open/);
    assert.match(body, /記録[\s\S]*人間の判断は要りません/);
    const comments = [{ body, user: bot }, { body: df.renderDeferredComment([{ key: 'Z', title: 'z', issue: 1 }], { stopped: true }), user: { login: 'x', type: 'User' } }];
    const st = df.deferredState(comments);
    assert.equal(st.runs, 1); // 外の人が写した目印は数えない
    assert.equal(st.byKey.get('Q1'), 90);
    assert.equal(st.byKey.has('Z'), false);
    assert.equal(st.byKey.has('x'), false); // Issue を作れなかったものは、次にもう一度試す
});

test('後続の Issue は 🙋 を付けずに Icebox に置く', () => {
    const p = followUpEnrollPlan({ number: 90, mode: 'deferred' }, { parentIssue: 7, parentBase: 'topic/x', body: 'autopilot-base: topic/y\nautopilot-after: #5', labels: [], assignees: [] });
    assert.equal(p.hitl, false);
    assert.ok(!p.addLabels.includes(HITL_LABEL));
    assert.equal(fields(p.intents).Status, 'Icebox');
});

test('EPIC のまとめ: 記録は閉じた折りたたみに入れ、決定待ちの数に数えない', () => {
    const list = [
        ef.normalizeDecision({ kind: 'follow-up', title: 'A', followUp: 90 }, { issue: 7 }),
        ef.normalizeDecision({ kind: 'as-agreed', title: 'B', basis: 'A3' }, { issue: 7 }),
        ef.normalizeDecision({ kind: 'must-exhausted', title: 'C' }, { issue: 7 }),
    ];
    const body = ef.renderEpicDecisionsComment(list);
    assert.equal(require('../src/epic-summary').countEpicDecisions(body), 1);
    assert.deepEqual(ef.parseEpicDecisionsData(body), list);
    const cut = body.indexOf('<details>');
    assert.ok(body.indexOf('C') < cut && body.indexOf('後続の EPIC へ出したもの') > cut);
    assert.match(body, /#90/);
    assert.match(body, /人間の判断は要りません/);
});

const io = () => {
    const calls = { created: [], added: [], enrolled: [], posts: [] };
    return { calls, deps: {
        token: 'b', readToken: 'r', listIssueComments: async () => [], getParentIssueNumber: async () => 5,
        createIssue: async (repo, i) => { calls.created.push(i); return 90 + calls.created.length; },
        addToFollowUpEpic: async (epic, ns) => { calls.added.push([epic, ns]); return { followUpEpic: 80, created: true }; },
        enroll: async (r) => calls.enrolled.push(r), postIssueComment: async (repo, n, body) => calls.posts.push({ n, body }),
    } };
};
const cfg = { repo: 'o/r' };

test('applyDeferrals: Issue を作って後続の EPIC に足し、PR に記録を残す', async () => {
    const { calls, deps } = io();
    const out = await df.applyDeferrals({ issue: 7, title: 'feat(classroom): x' }, stop(), { plan: 'defer' }, { pr: 8 }, cfg, () => {}, deps);
    assert.equal(calls.created.length, 1);
    assert.match(calls.created[0].title, /席の記録を残すか/);
    assert.deepEqual(calls.added, [[5, [91]]]);
    assert.deepEqual(calls.enrolled[0].followUps, [{ number: 80, mode: 'epic' }, { number: 91, mode: 'deferred' }]);
    assert.equal(calls.posts[0].n, 8);
    assert.deepEqual(out.map((d) => [d.kind, d.followUp]), [['follow-up', 91]]);
});

test('applyDeferrals: 失敗しても止めず、記録を残す', async () => {
    const { calls, deps } = io();
    deps.createIssue = async () => { throw new Error('boom'); };
    const out = await df.applyDeferrals({ issue: 7 }, stop(), { plan: 'defer' }, { pr: 8 }, cfg, () => {}, deps);
    assert.equal(calls.posts.length, 1);
    assert.equal(out[0].followUp, null);
});

test('applyDeferrals: 後続の EPIC に足せなかったものは、次の回で足し直す', async () => {
    const { calls, deps } = io();
    const add = deps.addToFollowUpEpic;
    deps.addToFollowUpEpic = async () => { throw new Error('push failed'); };
    await df.applyDeferrals({ issue: 7 }, stop(), { plan: 'defer' }, { pr: 8 }, cfg, () => {}, deps);
    assert.deepEqual(df.deferredState([{ body: calls.posts[0].body, user: bot }]).unlinked, [91]);
    deps.listIssueComments = async () => [{ body: calls.posts[0].body, user: bot }];
    deps.addToFollowUpEpic = add;
    await df.applyDeferrals({ issue: 7 }, stop(), { plan: 'defer' }, { pr: 8 }, cfg, () => {}, deps);
    assert.equal(calls.created.length, 1); // Issue は作り直さない
    assert.deepEqual(calls.added, [[5, [91]]]);
    assert.deepEqual(calls.enrolled.at(-1).followUps[0], { number: 80, mode: 'epic' });
    assert.deepEqual(df.deferredState(calls.posts.map((p) => ({ body: p.body, user: bot }))).unlinked, []);
});

test('後続の Issue に、既存の不具合か仕様の変更かを付ける。根拠が無ければ仕様の変更', async () => {
    const { calls, deps } = io();
    const decisions = [
        { kind: 'follow-up', ref: 'Q1', title: 'A', bugBasis: 'docs の「席の数」に 50 と書いてあるのに 40 になる。本番でも起きる' },
        { kind: 'follow-up', ref: 'Q2', title: 'B' },
        { kind: 'follow-up', ref: 'Q3', title: 'C', bugBasis: '  ' },
        { kind: 'follow-up', ref: 'Q4', title: 'D', bugBasis: { x: 1 } },
    ];
    await df.applyDeferrals({ issue: 7, title: 'feat(classroom): x' }, { issue: 7, phase: 'review', signal: 'done', decisions }, { plan: null }, { pr: 8 }, cfg, () => {}, deps);
    assert.deepEqual(calls.created.map((i) => i.title), ['fix(classroom): A', 'feat(classroom): B', 'feat(classroom): C', 'feat(classroom): D']);
    assert.deepEqual(calls.created.map((i) => i.labels.at(-1)), [EXISTING_BUG_LABEL, SPEC_CHANGE_LABEL, SPEC_CHANGE_LABEL, SPEC_CHANGE_LABEL]);
    assert.match(calls.created[0].body, /## 種類\n\n既存の不具合[\s\S]*本番でも起きる/);
    assert.match(calls.created[1].body, /## 種類\n\n仕様の変更/);
    assert.match(calls.posts[0].body, /A（既存の不具合） → #91\n- B（仕様の変更） → #92/);
});

test('個人情報に関わるものには、種類と別に印を付ける。理由が無ければ付けない', async () => {
    const { calls, deps } = io();
    const decisions = [
        { kind: 'follow-up', ref: 'Q1', title: 'A', privacy: 'ログアウトのあとも、共用の PC に先生のメールアドレスが残る' },
        { kind: 'follow-up', ref: 'Q2', title: 'B', bugBasis: 'docs と違う', privacy: '生徒の名前が次の先生に見える' },
        { kind: 'follow-up', ref: 'Q3', title: 'C', privacy: ' ' },
        { kind: 'follow-up', ref: 'Q4', title: 'D', privacy: true },
    ];
    await df.applyDeferrals({ issue: 7, title: 'feat(classroom): x' }, { issue: 7, phase: 'review', signal: 'done', decisions }, { plan: null }, { pr: 8 }, cfg, () => {}, deps);
    assert.deepEqual(calls.created.map((i) => i.labels.slice(1)), [
        [SPEC_CHANGE_LABEL, PRIVACY_LABEL], [EXISTING_BUG_LABEL, PRIVACY_LABEL], [SPEC_CHANGE_LABEL], [SPEC_CHANGE_LABEL]]);
    assert.match(calls.created[0].body, /## 個人情報\n\n.*先生のメールアドレスが残る/);
    assert.doesNotMatch(calls.created[2].body, /## 個人情報/);
    assert.match(calls.posts[0].body, /A（仕様の変更・個人情報に関わる） → #91/);
});
