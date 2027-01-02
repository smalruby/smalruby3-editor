'use strict';
/** github-answers-io.test.js — GitHub の答えの受け取りと、あとの答えへの返事（#6122・D18・D19）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/github-answers-io');
const project = require('../src/project');
const { setAutopilotBot, phaseForItem } = require('../src/phases');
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

/** 止まった実装の質問（Blocked・AI Status は実装のまま）に、GitHub で答えて 🙋 を外した item */
const STOPPED = { issue: 7, status: 'Blocked', aiStatus: 'Implementing', kind: 'Issue', hitlLabel: false, labels: [], assignees: [] };

test('J10: 止まった実装の質問に GitHub で答えたら、モニターで答えたときと同じ段（implement）に戻り、答えはその worker に渡る', async () => {
    const w = world();
    const contexts = { 7: {} };
    assert.strictEqual(phaseForItem(STOPPED, contexts[7]), 'triage', '答えが無ければ、これまでどおり triage');
    await io.resumeAnswered([STOPPED], contexts, w.ctx, w.deps);
    assert.strictEqual(phaseForItem(STOPPED, contexts[7]), 'implement');
    assert.strictEqual(w.store.get(7).via, 'github');
    // 空きが無くて次の tick に回っても・起動し直しても、読み直さずに同じ段へ戻る
    const next = {};
    await io.resumeAnswered([STOPPED], next, w.ctx, w.deps);
    assert.deepStrictEqual([phaseForItem(STOPPED, next[7]), w.reads], ['implement', 1]);
});

test('止まった Issue を元の段へ戻さないとき: 🙋 が付いている・答えが無い・質問が無い・EPIC・動いている・読めない', async () => {
    const run = async (item, change = () => {}) => {
        const w = world();
        change(w);
        const contexts = {};
        await io.resumeAnswered([{ ...STOPPED, ...item }], contexts, w.ctx, w.deps);
        return [contexts, w.reads];
    };
    assert.deepStrictEqual(await run({ hitlLabel: true }), [{}, 0]);
    assert.deepStrictEqual(await run({ status: 'Review' }), [{}, 0]);
    assert.deepStrictEqual(await run({ kind: 'EPIC' }), [{}, 0]);
    assert.deepStrictEqual(await run({ aiStatus: 'Triaging' }), [{}, 0]);
    assert.deepStrictEqual(await run({}, (w) => w.store.take(7)), [{}, 0]);
    assert.deepStrictEqual(await run({}, (w) => w.state.running.set(7, {})), [{}, 0]);
    assert.deepStrictEqual(await run({}, (w) => { w.comments = w.comments.slice(0, 1); }), [{}, 1]);
    assert.deepStrictEqual(await run({}, (w) => { w.deps.listIssueComments = async () => { throw new Error('boom'); }; }), [{}, 0]);
});

test('あとの答えへの返事は、tick の一覧のいまの様子で決める（板は古いことがある）。済んだ Issue には返さない', async () => {
    const reply = async (item) => {
        const w = world();
        io.settle(w.ctx, 7, { round: 1, via: 'monitor' });
        w.store.take(7);
        w.now = T + 10 * MIN;
        w.repoComments = [{ id: '20', issue: 7, body: 'ありがとう', user: ME, createdAt: iso(5) }];
        w.state.itemsCache = { at: w.now, items: item ? [{ issue: 7, hitlLabel: false, ...item }] : [] };
        await io.replyLateAnswers(w.ctx, w.deps);
        return w.posts.length;
    };
    assert.strictEqual(await reply({ status: 'In Progress' }), 1);
    assert.strictEqual(await reply({ status: 'Review', hitlLabel: true }), 0);
    assert.strictEqual(await reply({ status: 'Close' }), 0);
    assert.strictEqual(await reply(null), 0);
});

/**
 * 書いた人の選別（project.js）は本物を通し、GitHub の応答だけを見本にする（公開リポジトリなので、だれでもコメントを書ける・#2900）。
 * @param {object} w world() の戻り値
 * @param {Array<{id:string, body:string, user:object, createdAt:string, issue?:number}>} comments GitHub にあるコメント
 */
function withRealScreening(w, comments) {
    const permissions = { writer: 'write', owner: 'admin', reader: 'read', triager: 'triage' };
    const gh = async (args, { caller }) => {
        if (caller === 'getRepoPermission') {
            const login = args[1].split('/')[4];
            if (!permissions[login]) throw new Error('HTTP 404: Not Found');
            return `${permissions[login]}\n`;
        }
        if (caller === 'listRepoCommentsSince') return comments.map((c) => JSON.stringify({ issue: 7, ...c })).join('\n');
        assert.strictEqual(caller, 'listIssueComments');
        return comments.map((c) => [c.id, c.user.login, c.user.type, Buffer.from(c.body).toString('base64'), c.user.id || '', c.createdAt].join('\t')).join('\n');
    };
    const ghDeps = { gh, cache: new Map(), now: () => 1000, botToken: async () => 'b', log: () => {} };
    w.deps.listIssueComments = (repo, n, token) => project.listIssueComments(repo, n, token, ghDeps);
    w.deps.listRepoCommentsSince = (repo, since, token) => project.listRepoCommentsSince(repo, since, token, ghDeps);
    return w;
}
const ASK = { id: '1', body: '<!-- autopilot-monitor-questions issue=7 round=1 -->', user: BOT, createdAt: iso(0) };
const by = (id, login, body, type = 'User') => ({ id, body, user: { login, type }, createdAt: iso(2) });
const OUTSIDERS = [by('2', 'outsider', '外の人の答え'), by('3', 'reader', '読むだけの人の答え'), by('4', 'triager', 'triage の人の答え'), by('5', 'other-app[bot]', 'ほかの App の答え', 'Bot')];

test('書きこみの権限が無い人のコメントだけなら、🙋 が外れていても、どの入口でも答えにしない', async () => {
    const periodic = withRealScreening(world(), [ASK, ...OUTSIDERS]);
    await io.receiveGithubAnswers(periodic.ctx, periodic.deps);
    assert.strictEqual(periodic.store.get(7).status, 'open');

    const beforeStart = withRealScreening(world(), [ASK, ...OUTSIDERS]);
    await io.receiveBeforeStart(7, beforeStart.ctx, beforeStart.deps);
    assert.strictEqual(beforeStart.store.get(7).status, 'open');

    const stopped = withRealScreening(world(), [ASK, ...OUTSIDERS]);
    const contexts = {};
    await io.resumeAnswered([STOPPED], contexts, stopped.ctx, stopped.deps);
    assert.deepStrictEqual([stopped.store.get(7).status, contexts], ['open', {}]);

    const fromMonitor = withRealScreening(world(), [ASK, ...OUTSIDERS]);
    assert.strictEqual(await io.githubCameFirst(7, fromMonitor.ctx, fromMonitor.deps), null);
    assert.strictEqual(fromMonitor.store.get(7).status, 'open');
});

test('書きこみの権限がある人（write・admin）の答えだけを worker に渡し、外の人の文は 1 文字も渡さない', async () => {
    const w = withRealScreening(world(), [ASK, ...OUTSIDERS, by('6', 'writer', 'b にします'), by('7', 'owner', '足して c も')]);
    await io.receiveGithubAnswers(w.ctx, w.deps);
    assert.deepStrictEqual(w.store.get(7).githubAnswers.map((c) => c.id), ['6', '7']);
    const text = fs.readFileSync(deliverMonitorAnswers(7, fs.mkdtempSync(path.join(os.tmpdir(), 'gha-cwd-')), w.state), 'utf8');
    assert.match(text, /> b にします/);
    assert.match(text, /> 足して c も/);
    assert.doesNotMatch(text, /の人の答え|App の答え/);
});

test('外の人が質問のコメントをまねても、新しい質問とは見ない（人間の答えを取りこぼさない）', async () => {
    const fake = { ...by('8', 'outsider', '<!-- autopilot-monitor-questions issue=7 round=9 -->'), createdAt: iso(2.5) };
    const w = withRealScreening(world(), [ASK, by('6', 'writer', 'b にします'), fake]);
    await io.receiveGithubAnswers(w.ctx, w.deps);
    assert.deepStrictEqual([w.store.get(7).status, w.store.get(7).round], ['answered', 1]);
});

test('先の答えのあとのコメントも、書きこみの権限がある人のものにだけ返事をする', async () => {
    const late = (c) => ({ ...c, createdAt: iso(5) });
    const w = withRealScreening(world(), OUTSIDERS.map(late));
    io.settle(w.ctx, 7, { round: 1, via: 'monitor' });
    w.store.take(7);
    w.now = T + 10 * MIN;
    await io.replyLateAnswers(w.ctx, w.deps);
    assert.deepStrictEqual(w.posts, []);
    withRealScreening(w, [...OUTSIDERS, by('6', 'writer', 'やっぱり b')].map(late));
    await io.replyLateAnswers(w.ctx, w.deps);
    assert.strictEqual(w.posts.length, 1);
});

test('ふだんの読み取りは、書いた人を選別する project.js の関数を使う', () => {
    const d = io.defaultDeps();
    assert.strictEqual(d.listIssueComments, project.listIssueComments);
    assert.strictEqual(d.listRepoCommentsSince, project.listRepoCommentsSince);
});
