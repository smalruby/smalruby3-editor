'use strict';
/** github-answers-io.test.js — GitHub の答えの受け取りと、あとの答えへの返事（#6122・D18・D19）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/github-answers-io');
const { setAutopilotBot } = require('../src/phases');
const { createAnswerStore, answerOnce, deliverMonitorAnswers } = require('../src/monitor-answers');

const MIN = 60_000;
const T = Date.parse('2027-01-02T03:00:00Z');
const iso = (m) => new Date(T + m * MIN).toISOString();
setAutopilotBot({ login: 'smalruby3-editor-bot[bot]', id: 297607354 });
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
const ME = { login: 'me', type: 'User' };
const Q = [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] }];

function world() {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'gha-')) };
    const w = { now: T, reads: 0, posts: [], unlabels: [{ at: T + 3 * MIN }], labels: [], repoComments: [],
        comments: [{ id: '1', body: '<!-- autopilot-monitor-questions issue=7 round=1 -->', user: BOT, createdAt: iso(0) }, { id: '2', body: 'b にします', user: ME, createdAt: iso(2) }] };
    const cfg = { repo: 'o/r', now: () => w.now, settings: {} };
    const store = createAnswerStore({ now: () => w.now });
    store.setQuestions(7, { phase: 'implement', round: 1, questions: Q });
    const state = { answerStore: store, running: new Map(), board: { updatedAt: T, items: [{ issue: 7, status: 'Blocked', hitl: false }] }, settledAnswers: io.loadSettled({ env }) };
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: async () => { w.reads += 1; return w.comments; },
        getIssueHitlUnlabels: async () => w.unlabels, getIssueLabels: async () => w.labels,
        listRepoCommentsSince: async (repo, since) => { w.since = since; return w.repoComments; },
        postIssueComment: async (repo, issue, body) => { w.posts.push([issue, body]); return '9'; },
    };
    Object.assign(w, { cfg, store, state, deps, env, ctx: { cfg, state, log: () => {}, env } });
    return w;
}

test('J10: GitHub でコメントを書いて 🙋 を外すと、答えとして受け取り、worker に渡す', async () => {
    const w = world();
    await io.receiveGithubAnswers(w.ctx, w.deps);
    assert.strictEqual(w.store.get(7).status, 'answered');
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'gha-cwd-'));
    const file = deliverMonitorAnswers(7, cwd, w.state);
    assert.match(fs.readFileSync(file, 'utf8'), /> b にします/);
});

test('🙋 が付いているあいだは、GitHub を読まない。外れていても、答えが無ければ開いたまま（何度も読まない）', async () => {
    const w = world();
    w.state.board.items[0].hitl = true;
    await io.receiveGithubAnswers(w.ctx, w.deps);
    assert.strictEqual(w.reads, 0);
    w.state.board.items[0].hitl = false;
    w.unlabels = [];
    await io.receiveGithubAnswers(w.ctx, w.deps);
    await io.receiveGithubAnswers(w.ctx, w.deps);
    assert.deepStrictEqual([w.reads, w.store.get(7).status], [1, 'open']);
});

test('D18: GitHub の答えが先なら、モニターの答えは受け取らず、そう伝える', async () => {
    const w = world();
    const r = await answerOnce({ store: w.store, now: () => w.now, onProceed: (issue) => io.githubCameFirst(issue, w.ctx, w.deps) }, { issue: 7, answers: [{ q: 'q1', key: 'a' }], proceed: true });
    assert.deepStrictEqual([r.status, r.body.notNow], [409, true]);
    assert.match(r.body.message, /GitHub/);
    assert.strictEqual(w.store.get(7).via, 'github');
    const again = await answerOnce({ store: w.store, now: () => w.now }, { issue: 7, answers: [{ q: 'q1', key: 'a' }], proceed: true });
    assert.deepStrictEqual([again.status, /GitHub/.test(again.body.message)], [409, true]);
});

test('D18: 🙋 が付いたままなら、コメントがあってもモニターの答えを使う', async () => {
    const w = world();
    w.labels = ['🙋 HITL'];
    assert.strictEqual(await io.githubCameFirst(7, w.ctx, w.deps), null);
    assert.strictEqual(w.reads, 0);
});

test('D18: モニターで答えたあとに GitHub に書いたら、「先の答えで進めています」と 1 回返す。起動し直しても覚えている', async () => {
    const w = world();
    io.settle(w.ctx, 7, { round: 1, via: 'monitor' });
    w.store.take(7);
    w.state.settledAnswers = io.loadSettled({ env: w.env });
    w.now = T + 10 * MIN;
    w.repoComments = [{ id: '20', issue: 7, body: 'やっぱり b', user: ME, createdAt: iso(5) }];
    await io.replyLateAnswers(w.ctx, w.deps);
    assert.strictEqual(w.posts.length, 1);
    assert.match(w.posts[0][1], /先の答えで進めています/);
    w.now = T + 20 * MIN;
    await io.replyLateAnswers(w.ctx, w.deps);
    assert.strictEqual(w.posts.length, 1);
});

test('先の答えが無ければ GitHub を読まない。日がたった記録は片づける', async () => {
    const w = world();
    await io.replyLateAnswers(w.ctx, w.deps);
    assert.strictEqual(w.since, undefined);
    io.settle(w.ctx, 7, { round: 1, via: 'monitor' });
    w.now = T + 25 * 60 * MIN;
    await io.replyLateAnswers(w.ctx, w.deps);
    assert.deepStrictEqual(w.state.settledAnswers.items, {});
});

test('worker を起こす直前にも受け取る。PR の 🙋 を外したときのように、Issue の記録に無くても', async () => {
    const w = world();
    w.unlabels = [];
    await io.receiveBeforeStart(7, w.ctx, w.deps);
    assert.strictEqual(w.store.get(7).status, 'answered');
});
