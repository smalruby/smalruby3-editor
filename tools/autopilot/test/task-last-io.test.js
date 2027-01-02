'use strict';
// SPDX-License-Identifier: MIT
// 定期タスクの用意ができてから、人間が済ませるまで（#6138）。GitHub を読む回数が増えないことも見る
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const IO = require('../src/task-issues-io');
const LT = require('../src/learn-tasks');
const talkIo = require('../src/talk-io');

const HITL = '🙋 HITL';
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const jst = (s) => Date.parse(`${s}:00+09:00`);
const WEEKLY = 'autopilot-task-cron: 0 9 * * 1\nautopilot-task-last: human 読んで決める\n\n数を読む';
const ONCE = 'autopilot-task-at: 2027-01-04 09:00\nautopilot-task-last: host 送る\n\n数を読む';

/** 1 つのタスクの Issue と、用意して done を返す worker */
function setup(body) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-task-last-'));
    const ops = [];
    const gh = { body, labels: [], state: 'OPEN', comments: [], fail: null };
    const c = { gh, ops, now: jst('2027-01-02T12:00'), state: {}, trust: 'ok', summary: '用意 1' };
    const cfg = { repoRoot: root, repo: 'o/r', assignee: 'alice', now: () => c.now, watchdog: {} };
    const io = {
        readToken: async () => 'r', botToken: async () => 'b',
        getIssueMeta: async () => { ops.push('meta'); if (c.onMeta) await c.onMeta(); return { body: gh.body, labels: [...gh.labels], state: gh.state, createdAt: '2027-01-02T00:00:00Z' }; },
        listIssueComments: async () => { ops.push('comments'); return gh.comments.map((x) => ({ ...x })); },
        editLabels: async (_r, _n, _t, d) => { ops.push('labels'); if (d.add) gh.labels = [HITL]; },
        getHitlEvents: async () => [{ type: 'unlabeled', label: HITL, login: 'alice', actor: 'alice', human: true, write: true }],
        postIssueComment: async (_r, _n, b) => { if (gh.fail === 'post') throw new Error('boom'); ops.push('post'); gh.comments.push({ id: String(gh.comments.length + 1), body: b, user: BOT }); },
        applyUpsertPlan: async (_r, _n, p, b) => { gh.comments.find((x) => x.id === p.keepId).body = b; },
        closeIssue: async () => { if (gh.fail === 'close') throw new Error('boom'); ops.push('close'); gh.state = 'CLOSED'; },
        ...c.io,
    };
    const deps = {
        await: true, io, execFileP: async (cmd, args) => ({ stdout: args[0] === 'path' ? root : '' }), workerCommand: () => ({ command: 'fake', promptDir: '/p' }),
        runPhase: async (o) => { if (c.onWorker) await c.onWorker(); fs.writeFileSync(o.resultFile, JSON.stringify({ issue: 0, phase: 'task', signal: 'done', summary: c.summary, hitl: false })); return { ok: true }; },
        checkTrust: async () => c.trust,
    };
    const item = { issue: 5, itemId: 'I5', title: '数', kind: 'Task', status: 'Backlog', labels: [], assignees: ['alice'] };
    Object.assign(c, { cfg, deps, io, tick: () => IO.applyTaskIssues([item], cfg, c.state, () => {}, deps), row: () => LT.tasksResponse(cfg, c.state).issues[0],
        finish: (run) => IO.finishLast({ issue: 5, run }, cfg, c.state, () => {}, deps), runs: () => ((c.row().lasts || {}).rows || []).map((r) => r.run) });
    /** 始める直前の「🙋 を外した人」の確かめは、ここでは通す */
    c.go = async (at) => { c.now = jst(at); gh.labels = []; await c.tick(); };
    return c;
}
const phases = require('../src/phases');
const { normalizeHitlEvents } = phases;
const released = () => normalizeHitlEvents({ timelineItems: { nodes: [{ __typename: 'LabeledEvent', createdAt: '2027-01-02T00:00:00Z', label: { name: HITL }, actor: BOT },
    { __typename: 'UnlabeledEvent', createdAt: '2027-01-02T00:01:00Z', label: { name: HITL }, actor: { login: 'alice', type: 'User' } }] } }, { alice: 'write' });
const start = async (body) => { const c = setup(body); c.io.getHitlEvents = async () => released(); await c.tick(); return c; };

test('D46: 用意ができると番が出て、🙋 は付けず、次の回も止まらない。番は 1 つのまま新しいほうが先', async () => {
    const c = await start(WEEKLY);
    await c.go('2027-01-04T09:01');
    assert.deepStrictEqual([c.runs(), c.gh.labels, c.row().state], [[1], [], 'scheduled']);
    c.summary = '用意 2';
    await c.go('2027-01-11T09:01');
    assert.deepStrictEqual(c.runs(), [2, 1]);
    c.state = {}; // 起動し直しても、コメントから読める
    await c.tick();
    assert.deepStrictEqual(c.runs(), [2, 1]);
    assert.strictEqual((await c.finish(2)).status, 200);
    assert.deepStrictEqual(c.runs(), []);
    c.state = {};
    await c.tick();
    assert.deepStrictEqual([c.runs(), c.gh.state, c.row().state], [[], 'OPEN', 'scheduled']);
});

test('押すあいだに次の用意ができたら、見ていない用意は残る。動いている回が書き終えても、済んだ番は戻らない', async () => {
    const c = await start(WEEKLY);
    await c.go('2027-01-04T09:01');
    c.onWorker = async () => { assert.strictEqual((await c.finish(1)).status, 200); };
    await c.go('2027-01-11T09:01');
    assert.deepStrictEqual(c.runs(), [2]);
    assert.strictEqual((await c.finish(1)).status, 409);
});

test('daemon が読みなおしているあいだに済ませても、番は戻らない', async () => {
    const c = await start(WEEKLY);
    await c.go('2027-01-04T09:01');
    assert.deepStrictEqual(c.runs(), [1]);
    c.onMeta = async () => { c.onMeta = null; assert.strictEqual((await c.finish(1)).status, 200); };
    await c.tick();
    assert.deepStrictEqual(c.runs(), []);
    await c.tick();
    assert.deepStrictEqual(c.runs(), []);
});

test('本文が変わって聞き直しているあいだに済ませても、番は戻らない', async () => {
    const c = await start(WEEKLY);
    await c.go('2027-01-04T09:01');
    c.gh.body = WEEKLY.replace('数を読む', '数を全部読む');
    const post = c.io.postIssueComment;
    c.io.postIssueComment = async (...a) => { c.io.postIssueComment = post; await post(...a); assert.strictEqual((await c.finish(1)).status, 200); };
    await c.tick();
    assert.deepStrictEqual([c.runs(), c.row().state], [[], 'waiting']);
});

test('1 回だけのタスクは、済ませたときに閉じる。書けなければ番が残り、もう一度押すと、コメントを重ねずに閉じる', async () => {
    const c = await start(ONCE);
    await c.go('2027-01-04T09:01');
    assert.deepStrictEqual([c.runs(), c.gh.state], [[1], 'OPEN']);
    c.gh.fail = 'close';
    assert.strictEqual((await c.finish(1)).status, 502);
    assert.deepStrictEqual(c.runs(), [1]);
    const n = c.gh.comments.length;
    c.gh.fail = null;
    assert.strictEqual((await c.finish(1)).status, 200);
    assert.deepStrictEqual([c.gh.comments.length, c.gh.state], [n, 'CLOSED']);
});

test('D65: 人間が作ったタスクを読むと話が済み、読む回数は変わらない。Bot が作ったものでは済まない', async () => {
    const bodyWith = (mark) => `autopilot-task-cron: 0 9 * * 1\n\n${mark}\n## 何をする\n\n> 数を読む\n`;
    const body = bodyWith('<!-- autopilot-talk-task id=t-a-1 -->\n');
    const run = async (text, trust) => {
        const c = setup(text);
        c.trust = trust;
        c.state.talkStore = talkIo.createTalkStore({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'talk-')) });
        c.state.talkStore.put({ id: 't-a-1', text: 'x', images: [], state: 'read', rev: 1, fields: {}, reply: { kind: 'task', fields: {}, similar: [] }, opening: { at: 1 } });
        await c.tick();
        await c.tick();
        return { ops: c.ops, t: c.state.talkStore.get('t-a-1') };
    };
    const ok = await run(body, 'ok');
    assert.deepStrictEqual([ok.t.state, ok.t.result], ['done', { issue: 5, kind: 'task' }]);
    assert.deepStrictEqual(ok.ops, (await run(bodyWith(''), 'ok')).ops);
    assert.strictEqual((await run(body, 'block')).t.state, 'read');
});
