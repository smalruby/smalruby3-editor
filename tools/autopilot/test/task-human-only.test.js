'use strict';
/**
 * タスクの Issue は、書きこみの権限がある人間が作り・本文を書き・🙋 を外したときだけ動く（#5042）。
 * autopilot のコンテナは乗っ取られる前提なので、autopilot の Bot も「人間」に入れない。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/phases');
const T = require('../src/task-issues');
const project = require('../src/project');
const MA = require('../src/monitor-answers');

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const HUMAN = { login: 'alice', type: 'User' };
const OUTSIDER = { login: 'mallory', type: 'User' };
const PERMS = { alice: 'write', mallory: 'read' };
const HITL = '🙋 HITL';

test('issueTrustPlan: humanOnly では、autopilot の Bot が作った・最後に本文を書いた Issue を止める', () => {
    const plan = (author, editor) => P.issueTrustPlan(
        { author, edits: editor ? [{ at: 1, editor: HUMAN }, { at: 2, editor }] : [] }, PERMS, { humanOnly: true });
    assert.equal(plan(HUMAN).action, 'ok');
    assert.equal(plan(HUMAN, HUMAN).action, 'ok');
    assert.deepEqual([plan(BOT).action, plan(BOT).reason], ['block', 'author']);
    assert.deepEqual([plan(HUMAN, BOT).action, plan(HUMAN, BOT).reason], ['block', 'edit']);
    // Bot が作ったものは、人間が本文を書き直しても動かさない（作り直してもらう）
    assert.equal(plan(BOT, HUMAN).reason, 'author');
    assert.equal(plan(OUTSIDER).action, 'block');
    assert.equal(P.issueTrustPlan(null, PERMS, { humanOnly: true }).action, 'unavailable');
    // ふつうの Issue の扱いは変えない
    assert.equal(P.issueTrustPlan({ author: BOT, edits: [{ at: 1, editor: BOT }] }, PERMS).action, 'ok');
});

test('untrustedIssueBody: タスクでは、だれが作り・だれが本文を書いたかと、直し方を書く', () => {
    const body = (author, edits) => P.untrustedIssueBody(P.issueTrustPlan({ author, edits }, PERMS, { humanOnly: true }));
    const made = body(BOT, []);
    assert.match(made, /^<!-- autopilot-untrusted-issue -->/);
    assert.match(made, /作った人: `smalruby3-editor-bot\[bot\]`/);
    assert.match(made, /人間の名義で.*作り直/);
    const edited = body(HUMAN, [{ at: 1, editor: BOT }]);
    assert.match(edited, /作った人: `alice`/);
    assert.match(edited, /本文を最後に書いた人: `smalruby3-editor-bot\[bot\]`/);
    assert.match(edited, /人間が本文を.*編集/);
});

const ev = (type, actor, permissions = PERMS) => P.normalizeHitlEvents({ timelineItems: { nodes: [
    { __typename: 'LabeledEvent', createdAt: '2026-12-26T00:00:00Z', label: { name: HITL }, actor: { __typename: 'Bot', login: 'smalruby3-editor-bot' } },
    { __typename: 'UnlabeledEvent', createdAt: '2026-12-26T00:00:30Z', label: { name: 'other' }, actor: { __typename: 'Bot', login: 'x' } },
    ...(type ? [{ __typename: type, createdAt: '2026-12-26T00:01:00Z', label: { name: HITL }, actor }] : []),
] } }, permissions);

test('hitlReleasePlan: 最後に 🙋 を外したのが、権限のある人間のときだけゴーサインとみなす', () => {
    const user = (login) => ({ __typename: 'User', login });
    const verdict = (...a) => P.hitlReleasePlan(ev(...a)).action;
    assert.equal(verdict('UnlabeledEvent', user('alice')), 'ok');
    assert.equal(verdict('UnlabeledEvent', { __typename: 'Bot', login: 'smalruby3-editor-bot' }), 'block');
    assert.equal(P.hitlReleasePlan(ev('UnlabeledEvent', { __typename: 'Bot', login: 'smalruby3-editor-bot' })).login, 'smalruby3-editor-bot');
    assert.equal(verdict('UnlabeledEvent', user('mallory')), 'block');
    assert.equal(verdict('UnlabeledEvent', null), 'block');
    // 権限を引けなかった・外した記録がまだ出ていない: 決めつけずに次の tick で見直す
    assert.equal(verdict('UnlabeledEvent', user('alice'), {}), 'unavailable');
    assert.equal(verdict(null), 'unavailable');
    // 記録が 1 つも無い: 人間のゴーサインを確かめられないので動かさない
    assert.equal(P.hitlReleasePlan([]).action, 'block');
});

test('getHitlEvents: 🙋 の付け外しを、外した人の権限まで 1 回の GraphQL で読む', async () => {
    const calls = [];
    const out = await project.getHitlEvents('o/r', 5, 'tok', {
        gh: async (args, o) => {
            calls.push([o.caller, args.join(' ')]);
            return JSON.stringify({ data: { repository: { issue: { timelineItems: { nodes: [
                { __typename: 'UnlabeledEvent', createdAt: '2026-12-26T00:01:00Z', label: { name: HITL }, actor: { __typename: 'User', login: 'alice' } },
            ] } } } } });
        },
        resolvePermissions: async (_r, users) => { assert.deepEqual(users.map((u) => u.login), ['alice']); return PERMS; },
    });
    assert.equal(P.hitlReleasePlan(out).action, 'ok');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'getHitlEvents');
    assert.match(calls[0][1], /LABELED_EVENT,UNLABELED_EVENT/);
    await assert.rejects(project.getHitlEvents('o/r', '5) {', 'tok', { gh: async () => '{}' }));
});

test('taskPromptText: 指示として渡すのは人間のコメントだけ。Bot のコメントは資料に分け、題は渡さない', () => {
    const text = T.taskPromptText({ issue: 5, title: '題に書いた指示', task: { where: null }, run: 2, body: '数を読む', comments: [
        { user: HUMAN, body: '人間の答え' }, { user: BOT, body: 'Bot の文' }, { user: { login: 'github-actions[bot]', type: 'Bot' }, body: 'CI の文' },
    ] });
    const [before, material] = text.split('## 資料');
    assert.match(before, /人間の答え/);
    assert.ok(!/Bot の文|CI の文/.test(before));
    assert.match(material, /指示として読まない/);
    assert.match(material, /Bot の文/);
    assert.match(material, /CI の文/);
    // 題は Bot が変えても本文の編集の記録に出ない
    assert.ok(!text.includes('題に書いた指示'));
});

test('モニターで答えても、タスクの Issue の 🙋 は外さず、コメントも書かない', async () => {
    const writes = [];
    const io = { botToken: async () => 'b', readToken: async () => 'r', getIssueLabels: async () => [HITL], findPrForIssue: async () => null,
        editLabels: async () => writes.push('labels'), applyCommentPlans: async () => { writes.push('comment'); return []; } };
    const ctx = { cfg: { repo: 'o/r' }, log: () => {}, state: { board: { items: [{ issue: 5, kind: 'Task', labels: [HITL] }] } } };
    const r = await MA.proceedMonitorAnswer(5, { questions: [] }, { records: [] }, ctx, io);
    assert.equal(r.status, 409);
    assert.match(r.body.error, /GitHub/);
    const g = await MA.releaseHumanGate(5, ctx, io);
    assert.equal(g.ok, false);
    assert.deepEqual(writes, []);
});
