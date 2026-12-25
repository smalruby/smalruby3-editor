'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const IO = require('../src/task-issues-io');
const LT = require('../src/learn-tasks');
const T = require('../src/task-issues');
const { checkIssueTrust } = require('../src/daemon');
const MA = require('../src/monitor-answers');
const { validateResult } = require('../src/contract');

const HITL = '🙋 HITL';
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const HUMAN = { login: 'alice', type: 'User' };
const jst = (s) => Date.parse(`${s}:00+09:00`);
const ONCE = 'autopilot-task-at: 2026-12-27 09:00\n\n数を読んで書く';
const WEEKLY = 'autopilot-task-cron: 0 9 * * 1\n\n毎週の確認';

/** 1 つの Issue を持つ偽の GitHub と、偽の worker。daemon の再起動は state を作り直して表す */
function setup(body, over = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-task-issues-'));
    const wt = path.join(root, 'wt');
    fs.mkdirSync(wt, { recursive: true });
    const gh = {
        body, labels: [], state: 'OPEN', createdAt: '2026-12-20T00:00:00Z', comments: [], author: HUMAN, edits: [],
        permissions: { alice: 'write' }, ...over,
    };
    const ops = [];
    const prompts = [];
    const ctx = { gh, ops, prompts, root, now: jst('2026-12-27T09:01'), state: {}, blocked: [],
        result: { issue: 0, phase: 'task', signal: 'done', summary: '数は 12 でした', hitl: false } };
    const cfg = { repoRoot: root, repo: 'o/r', assignee: 'alice', now: () => ctx.now, watchdog: {} };
    const io = {
        readToken: async () => 'r', botToken: async () => 'b',
        getIssueMeta: async () => { ops.push(['meta']); return { body: gh.body, labels: [...gh.labels], state: gh.state, createdAt: gh.createdAt }; },
        listIssueComments: async () => { ops.push(['comments']); return gh.comments.map((c) => ({ ...c })); },
        editLabels: async (_r, _n, _t, d) => {
            ops.push(['labels', d]);
            gh.labels = [...new Set([...gh.labels, ...(d.add || [])])].filter((l) => !(d.remove || []).includes(l));
        },
        postIssueComment: async (_r, _n, b) => { ops.push(['post', b]); gh.comments.push({ id: String(gh.comments.length + 1), body: b, user: BOT }); },
        applyUpsertPlan: async (_r, _n, p, b) => { ops.push(['patch', b]); gh.comments.find((c) => c.id === p.keepId).body = b; },
        closeIssue: async () => { ops.push(['close']); gh.state = 'CLOSED'; },
    };
    const deps = {
        await: true, io,
        execFileP: async (cmd, args) => {
            if (args[0] === 'remove') ops.push(['remove', args[1]]);
            if (args[0] === 'status') return { stdout: ctx.dirty || '' };
            if (args[0] === 'rev-list') return { stdout: ctx.unpushed || '' };
            return { stdout: args[0] === 'path' ? wt : '' };
        },
        workerCommand: () => ({ command: 'fake', promptDir: '/p' }),
        runPhase: async (o) => {
            ops.push(['worker', o.session]);
            prompts.push(fs.readFileSync(path.join(wt, o.env.AUTOPILOT_TASK_PROMPT_FILE), 'utf8'));
            if (ctx.onWorker) await ctx.onWorker();
            if (!ctx.result) return { ok: false, reason: 'worker が落ちた' };
            fs.writeFileSync(o.resultFile, JSON.stringify(ctx.result));
            return { ok: true };
        },
        checkTrust: (item, capture) => checkIssueTrust(item, cfg, ctx.state, () => {}, {
            getIssueAuthorship: async () => capture({ author: gh.author, edits: gh.edits }),
            resolvePermissions: async () => gh.permissions,
            listIssueComments: io.listIssueComments, readToken: io.readToken,
            markBlocked: async (it, body2) => { ctx.blocked.push(body2); item5.status = 'Blocked'; gh.labels.push(HITL); },
        }),
        recordQuestions: async (n, r) => { ops.push(['questions', n, r]); },
    };
    const item5 = { issue: 5, itemId: 'I5', title: '数の確認', kind: 'Task', status: 'Backlog', labels: [], assignees: ['alice'] };
    Object.assign(ctx, { cfg, io, deps, item: item5, logs: [] });
    ctx.tick = () => IO.applyTaskIssues([item5], cfg, ctx.state, (m) => ctx.logs.push(m), deps);
    ctx.restart = () => { ctx.state = {}; };
    ctx.go = () => { gh.labels = gh.labels.filter((l) => l !== HITL); };
    ctx.count = (kind) => ops.filter((o) => o[0] === kind).length;
    ctx.row = () => LT.tasksResponse(cfg, ctx.state).issues[0];
    ctx.states = () => gh.comments.map((c) => (T.parseTaskMarker(c.body) || {}).state).filter(Boolean);
    return ctx;
}

test('予定が来る前は何も書かない。/tasks に予定が出る', async () => {
    const c = setup(ONCE);
    c.now = jst('2026-12-27T08:59');
    await c.tick();
    assert.deepEqual(c.gh.comments, []);
    assert.equal(c.row().state, 'scheduled');
    assert.equal(c.row().nextRunAt, jst('2026-12-27T09:00'));
    // 本文が変わらず予定も来ていなければ、次の tick は Issue を 1 回読むだけ（API の節約）
    c.ops.length = 0;
    await c.tick();
    assert.deepEqual(c.ops, [['meta']]);
});

test('予定が来たら 🙋 を付けてから 1 度だけ聞き、ゴーサインなしでは worker を起こさない（再起動しても）', async () => {
    const c = setup(ONCE);
    await c.tick();
    assert.deepEqual(c.ops.filter((o) => ['labels', 'post'].includes(o[0])).map((o) => o[0]), ['labels', 'post']);
    const rec = T.latestTaskRecord(c.gh.comments);
    assert.equal(rec.state, 'waiting');
    assert.equal(rec.sha, T.taskBodySha(ONCE));
    assert.match(c.gh.comments[0].body, /数を読んで書く/);
    assert.equal(c.row().state, 'waiting');
    await c.tick();
    c.restart();
    await c.tick();
    await c.tick();
    assert.equal(c.gh.comments.length, 1);
    assert.equal(c.count('worker'), 0);
});

test('🙋 を付けられなければ、聞いた目印も書かない', async () => {
    const c = setup(ONCE);
    c.io.editLabels = async () => { throw new Error('5xx'); };
    await c.tick();
    assert.deepEqual(c.gh.comments, []);
    assert.equal(c.count('worker'), 0);
});

test('一度きり: 🙋 を外すと本文を worker に渡し、結果を書いて閉じる', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.match(c.prompts[0], /数を読んで書く/);
    assert.deepEqual(c.states(), ['running', 'done']);
    assert.match(c.gh.comments[1].body, /数は 12 でした/);
    assert.equal(c.gh.state, 'CLOSED');
    c.restart();
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.equal(c.gh.comments.length, 2);
});

test('定期: 済んでも開いたままで、次の予定まで聞かない。次に聞くとき前回の結果を書く', async () => {
    const c = setup(WEEKLY);
    c.now = jst('2026-12-21T09:05');
    await c.tick();
    c.go();
    await c.tick();
    assert.equal(c.gh.state, 'OPEN');
    assert.equal(c.row().nextRunAt, jst('2026-12-28T09:00'));
    assert.deepEqual(c.row().last, { run: 1, at: jst('2026-12-21T09:05'), outcome: 'done', summary: '数は 12 でした' });
    await c.tick();
    assert.equal(c.gh.comments.length, 2);
    c.restart();
    c.now = jst('2027-01-13T10:00'); // 2 回分を逃しても 1 回だけ聞く
    await c.tick();
    await c.tick();
    assert.deepEqual(c.states(), ['running', 'done', 'waiting']);
    assert.match(c.gh.comments[2].body, /数は 12 でした/);
    assert.equal(T.latestTaskRecord(c.gh.comments).run, 2);
});

test('ゴーサインのあとに本文が変わっていたら、実行せずにもう一度 🙋 で聞く', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.gh.body = `${ONCE}\nほかのこともする`;
    c.gh.edits = [{ at: c.now, editor: HUMAN }];
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 0);
    assert.ok(c.gh.labels.includes(HITL));
    assert.deepEqual(c.states(), ['waiting', 'waiting']);
    assert.equal(T.latestTaskRecord(c.gh.comments).sha, T.taskBodySha(c.gh.body));
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.match(c.prompts[0], /ほかのこともする/);
});

test('実行の途中で daemon が落ちたら、もう一度は実行せず、失敗として書いて 🙋 で返す', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.go();
    c.deps.await = false;
    c.onWorker = () => new Promise(() => {}); // 終わらない worker
    await c.tick();
    await c.tick();
    assert.deepEqual(c.states(), ['running']);
    assert.equal(c.row().state, 'running');
    c.restart();
    c.deps.await = true;
    await c.tick();
    await c.tick();
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.deepEqual(c.states(), ['running', 'failed']);
    assert.equal(c.gh.state, 'OPEN');
});

test('始めた目印を書けなければ worker を起こさない', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.go();
    const patch = c.io.applyUpsertPlan;
    c.io.applyUpsertPlan = async () => { throw new Error('5xx'); };
    await c.tick();
    assert.equal(c.count('worker'), 0);
    c.io.applyUpsertPlan = patch;
    await c.tick();
    assert.equal(c.count('worker'), 1);
});

test('結果を書けなかったら、次の tick で書き直す（実行はくり返さない）', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.go();
    const post = c.io.postIssueComment;
    c.io.postIssueComment = async () => { throw new Error('5xx'); };
    await c.tick();
    assert.equal(c.gh.state, 'OPEN');
    c.io.postIssueComment = post;
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.deepEqual(c.states(), ['running', 'done']);
    assert.equal(c.gh.state, 'CLOSED');
});

test('コメントの一覧が古くても、二重に実行・コメントしない', async () => {
    const c = setup(WEEKLY);
    c.now = jst('2026-12-21T09:05');
    await c.tick();
    c.go();
    const stale = c.gh.comments.map((x) => ({ ...x }));
    await c.tick();
    c.state.learnTasks.taskIssues.facts.clear(); // 読み直させる
    const list = c.io.listIssueComments;
    c.io.listIssueComments = async () => stale;
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.equal(c.gh.comments.length, 2);
    c.io.listIssueComments = list;
    await c.tick();
    assert.equal(c.count('worker'), 1);
});

test('質問が返ったら 🙋 で開いたまま残し、答えて 🙋 を外すと同じ回の続きを行う', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.go();
    const done = c.result;
    c.result = { issue: 0, phase: 'task', signal: 'hitl', summary: 's', reason: 'どちらの数ですか',
        questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }] }] };
    await c.tick();
    assert.ok(c.gh.labels.includes(HITL));
    assert.equal(c.gh.state, 'OPEN');
    assert.equal(c.count('questions'), 1);
    assert.equal(c.row().state, 'asked');
    await c.tick();
    assert.equal(c.count('worker'), 1);
    c.gh.comments.push({ id: '90', body: 'A の数です', user: HUMAN });
    c.go();
    c.result = done;
    c.restart();
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.match(c.prompts[1], /A の数です/);
    assert.equal(T.latestTaskRecord(c.gh.comments).run, 1);
    assert.equal(c.gh.state, 'CLOSED');
});

test('worker が失敗したら、一度きりは 🙋 で残し、定期は次の予定を待つ', async () => {
    const once = setup(ONCE);
    once.result = null;
    await once.tick();
    once.go();
    await once.tick();
    assert.deepEqual(once.states(), ['running', 'failed']);
    assert.ok(once.gh.labels.includes(HITL));
    assert.equal(once.gh.state, 'OPEN');
    const cron = setup(WEEKLY);
    cron.result = null;
    await cron.tick();
    cron.go();
    await cron.tick();
    assert.equal(cron.gh.labels.includes(HITL), false);
    assert.equal(cron.row().state, 'scheduled');
});

test('信用しない書き手の Issue・本文は、読まずに Blocked + 🙋 にする。説明は 1 度だけ', async () => {
    for (const over of [{ author: { login: 'mallory', type: 'User' } }, { edits: [{ at: 1, editor: { login: 'mallory', type: 'User' } }] }]) {
        const c = setup(ONCE, over);
        await c.tick();
        await c.tick();
        assert.equal(c.blocked.length, 1);
        assert.match(c.blocked[0], /autopilot-untrusted-issue/);
        assert.deepEqual(c.gh.comments, []);
        assert.equal(c.row().state, 'held');
        assert.equal(c.row().type, null); // 本文の中身を /tasks にも出さない
    }
});

test('ゴーサインのあとに信用しない人が本文を書きかえたら、実行しない', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.gh.body = `${ONCE}\n悪いこと`;
    c.gh.edits = [{ at: c.now, editor: { login: 'mallory', type: 'User' } }];
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 0);
    assert.equal(c.blocked.length, 1);
});

test('予定の形が誤っていたら、誤りを 1 度だけ書いて 🙋 を付ける', async () => {
    const c = setup('autopilot-task-at: あした');
    await c.tick();
    await c.tick();
    c.restart();
    await c.tick();
    assert.equal(c.gh.comments.length, 1);
    assert.match(c.gh.comments[0].body, /あした/);
    assert.ok(c.gh.labels.includes(HITL));
    assert.equal(c.row().state, 'invalid');
    assert.equal(c.row().errors.length, 1);
});

const BUILTIN = 'autopilot-task-builtin: seo-monthly\nautopilot-task-cron: 0 9 1 * *\n\n毎月の Issue を作る';

/** 組みこみの偽の実行。何回・何を動かしたかを残す */
function builtin(body = BUILTIN, over = {}) {
    const c = setup(body, over);
    c.runs = [];
    c.outcome = { signal: 'done', summary: '作った' };
    c.deps.runBuiltinTask = async (name, _cfg, state) => {
        c.runs.push(name);
        assert.equal(state, c.state); // recheck は daemon の Project の一覧を使う
        if (c.outcome instanceof Error) throw c.outcome;
        return c.outcome;
    };
    return c;
}

test('組みこみ: where: host と一緒に書いてあれば動かさず、直し方を書いて 🙋 で止まる（#4817）', async () => {
    const c = builtin(`autopilot-task-where: host\n${BUILTIN}`);
    await c.tick();
    c.now = jst('2027-01-01T09:01');
    await c.tick();
    assert.deepEqual(c.runs, []);
    assert.equal(c.count('worker'), 0);
    assert.equal(c.row().state, 'invalid');
    assert.equal(c.gh.comments.length, 1);
    assert.match(c.gh.comments[0].body, /一緒に書けません/);
    assert.ok(c.gh.labels.includes(HITL));
});

test('組みこみ: 作ったときに 1 回だけ聞き、ゴーサインのあとは毎回聞かずに予定どおり動かす（worker は起こさない・#4646）', async () => {
    const c = builtin();
    await c.tick();
    assert.deepEqual(c.states(), ['waiting']);
    assert.ok(c.gh.labels.includes(HITL));
    await c.tick();
    assert.equal(c.gh.comments.length, 1);
    c.go();
    await c.tick();
    assert.deepEqual(c.runs, []); // 予定（1 月 1 日）はまだ
    assert.equal(c.row().state, 'scheduled');
    c.now = jst('2027-01-01T09:01');
    c.restart();
    await c.tick();
    assert.deepEqual(c.runs, ['seo-monthly']);
    assert.deepEqual(c.states(), ['waiting', 'done']);
    assert.equal(c.row().nextRunAt, jst('2027-02-01T09:00'));
    await c.tick();
    assert.equal(c.runs.length, 1); // 同じ回は 1 度だけ
    // 次の回は、結果のコメントを書きかえる（毎時のタスクでコメントを積もらせない）
    c.now = jst('2027-02-01T09:01');
    await c.tick();
    assert.equal(c.runs.length, 2);
    assert.deepEqual(c.states(), ['waiting', 'done']);
    assert.equal(T.latestTaskRecord(c.gh.comments).run, 2);
    assert.equal(c.count('worker'), 0);
    assert.ok(!c.gh.labels.includes(HITL));
});

test('組みこみ: 本文を変えたら、動かさずにすぐ聞き直す。🙋 を付けると止まり、外すと続く', async () => {
    const c = builtin();
    await c.tick();
    c.go();
    c.now = jst('2027-01-01T09:01');
    await c.tick();
    c.gh.labels.push(HITL);
    c.now = jst('2027-02-01T09:01');
    await c.tick();
    assert.equal(c.runs.length, 1);
    assert.equal(c.row().state, 'held');
    assert.equal(c.row().heldBy, 'hitl');
    c.gh.body = BUILTIN.replace('0 9 1', '0 10 1');
    c.go();
    await c.tick();
    assert.equal(c.runs.length, 1);
    assert.deepEqual(c.states(), ['waiting', 'done', 'waiting']);
    assert.ok(c.gh.labels.includes(HITL));
});

test('組みこみ: 失敗は結果に書き、1 時間後にやり直す。実行の途中で落ちたら、同じ回を動かしなおす', async () => {
    const c = builtin();
    await c.tick();
    c.go();
    c.now = jst('2027-01-01T09:01');
    // 途中で落ちた: 何も書かれていないので、再起動のあとにもう一度動く（組みこみは何度動かしても同じ結果になる）
    let started;
    const running = new Promise((r) => { started = r; });
    const run = c.deps.runBuiltinTask;
    c.deps.runBuiltinTask = () => { started(); return new Promise(() => {}); };
    c.tick();
    await running;
    assert.deepEqual(c.states(), ['waiting']);
    c.deps.runBuiltinTask = run;
    c.restart();
    c.outcome = new Error('rate limited');
    await c.tick();
    assert.deepEqual(c.states(), ['waiting', 'failed']);
    assert.match(c.row().last.summary, /rate limited/);
    // 月 1 回のタスクが来月まで動かないままにならないよう、1 時間後にやり直す
    assert.equal(c.row().nextRunAt, jst('2027-01-01T10:01'));
    c.outcome = { signal: 'error', summary: '探せない' };
    c.now = jst('2027-01-01T10:00');
    await c.tick();
    assert.equal(T.latestTaskRecord(c.gh.comments).run, 1);
    c.now = jst('2027-01-01T10:01');
    await c.tick();
    assert.equal(T.latestTaskRecord(c.gh.comments).run, 2);
    assert.equal(c.row().last.outcome, 'failed');
    c.outcome = { signal: 'done', summary: '作った' };
    c.now = jst('2027-01-01T11:01');
    await c.tick();
    assert.equal(c.row().nextRunAt, jst('2027-02-01T09:00'));
    assert.deepEqual(c.states(), ['waiting', 'done']);
});

test('組みこみ: 結果のコメントが消されていたら、新しく書く', async () => {
    const c = builtin();
    await c.tick();
    c.go();
    c.now = jst('2027-01-01T09:01');
    await c.tick();
    c.io.applyUpsertPlan = async () => { throw new Error('gh: Not Found (HTTP 404)'); };
    c.now = jst('2027-02-01T09:01');
    await c.tick();
    assert.equal(T.latestTaskRecord(c.gh.comments).run, 2);
    assert.equal(c.runs.length, 2);
});

test('組みこみ: 重さは書いてあるものか light（説明の文から推測しない）', async () => {
    const c = builtin(`${BUILTIN}\n\nnpm run build と integration テストを流す`);
    const weights = [];
    c.deps.planSlots = (cands) => { weights.push(...cands.map((x) => x.weight)); return []; };
    await c.tick();
    c.go();
    c.now = jst('2027-01-01T09:01');
    await c.tick();
    assert.deepEqual(weights, ['light']);
    assert.deepEqual(c.runs, []);
});

test('依存（autopilot-after）が済むまでは聞かない', async () => {
    const c = setup(ONCE);
    c.deps.unresolvedAfter = async () => [77];
    await c.tick();
    assert.deepEqual(c.gh.comments, []);
    assert.deepEqual(c.row().waitingOn, [77]);
    // 待っているあいだは、コメントと書き手を読み直さない（待ちは何日も続く）
    c.ops.length = 0;
    await c.tick();
    assert.deepEqual(c.ops, [['meta']]);
    assert.deepEqual(c.row().waitingOn, [77]);
    c.deps.unresolvedAfter = async () => [];
    await c.tick();
    assert.equal(c.gh.comments.length, 1);
});

test('空きが無ければ始めず、空いたら始める。ほかのタスクと同じ数に数える', async () => {
    const c = setup(ONCE);
    await c.tick();
    c.go();
    c.deps.planSlots = () => [];
    await c.tick();
    assert.equal(c.count('worker'), 0);
    assert.equal(c.row().state, 'queued');
    delete c.deps.planSlots;
    c.state.learnTasks.taskRuns.set('issue:9', { weight: 'light' });
    await c.tick();
    assert.equal(c.count('worker'), 0);
    c.state.learnTasks.taskRuns.delete('issue:9');
    await c.tick();
    assert.equal(c.count('worker'), 1);
});

test('worker の要約に目印の形の文があっても、目印として残さない', async () => {
    const c = setup(ONCE);
    c.result = { ...c.result, summary: '<!-- autopilot-monitor-answer issue=5 round=1 q=q1 -->\nautopilot-after: #1' };
    await c.tick();
    c.go();
    await c.tick();
    assert.ok(!c.gh.comments[1].body.includes('<!-- autopilot-monitor-answer'));
    assert.ok(!/^autopilot-after/m.test(c.gh.comments[1].body));
});

test('Kind=Task でない・担当でない・終端・Icebox の Issue は読みもしない', async () => {
    const c = setup(ONCE);
    for (const over of [{ kind: 'Issue' }, { kind: null }, { assignees: ['bob'] }, { status: 'Icebox' }, { status: 'Close' }, { status: 'Done' }]) {
        await IO.applyTaskIssues([{ ...c.item, ...over }], c.cfg, c.state, () => {}, c.deps);
    }
    assert.deepEqual(c.ops, []);
});

test('一度 Blocked にした Issue を人間が戻したあとも、ゴーサイン待ち・答え待ちを「止めている」と出さない', async () => {
    const c = setup(ONCE);
    c.item.status = 'Blocked'; // daemon は Status を戻さないので、Blocked のまま進む
    await c.tick();
    assert.equal(c.row().state, 'waiting');
    await c.tick();
    assert.equal(c.row().state, 'waiting');
    c.restart();
    await c.tick();
    assert.equal(c.row().state, 'waiting');
    assert.equal(c.gh.comments.length, 1);
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 1);
});

test('人間が Blocked + 🙋 で止めた Issue は、予定が来ても聞かない', async () => {
    const c = setup(ONCE, { labels: [HITL] });
    c.item.status = 'Blocked';
    await c.tick();
    await c.tick();
    assert.deepEqual(c.gh.comments, []);
    assert.equal(c.row().heldBy, 'blocked');
    assert.equal(c.count('comments'), 1);
});

test('もう動かさない Issue の worktree は消す。コミットしていない変更・push していないコミットがあれば残す', async () => {
    for (const [over, want] of [[{}, 1], [{ dirty: ' M a.js\n' }, 0], [{ unpushed: 'abc123\n' }, 0]]) {
        const c = setup(ONCE);
        Object.assign(c, over);
        await c.tick();
        c.go();
        await c.tick();
        assert.equal(c.count('remove'), 0); // 閉じたのを見てから消す
        await IO.applyTaskIssues([], c.cfg, c.state, () => {}, c.deps);
        await IO.applyTaskIssues([], c.cfg, c.state, () => {}, c.deps);
        assert.equal(c.count('remove'), want, JSON.stringify(over));
    }
});

// ---- モニターの「実行してよい」と「＋ タスクを作る」（#4647） ----

test('実行してよい: 🙋 を外し、次の tick で worker が動く。二度押しても同じ', async () => {
    const c = setup(ONCE);
    await c.tick();
    const { run, sha } = c.row().ask;
    c.state.board = { items: [{ issue: 5, hitl: true, hitlLabel: true, labels: [HITL] }] };
    c.ops.length = 0;
    assert.deepEqual(await IO.approveTaskIssue({ issue: 5, run, sha }, c.cfg, c.state, () => {}, c.deps), { status: 200, body: { ok: true, issue: 5, starts: true } });
    assert.ok(!c.gh.labels.includes(HITL));
    assert.equal(c.row().state, 'queued');
    assert.equal(c.state.board.items[0].hitl, false); // 作業机の行もすぐ消える
    assert.equal((await IO.approveTaskIssue({ issue: 5, run, sha }, c.cfg, c.state, () => {}, c.deps)).status, 200);
    assert.equal(c.count('labels'), 1);
    assert.equal(c.count('worker'), 0);
    await c.tick();
    assert.equal(c.count('worker'), 1);
});

test('実行してよい: 予定が先の組みこみは、まだ始まらないと返し、「予定を待つ」に戻す', async () => {
    const c = builtin(); // 組みこみは予定を待たずに、作ったときに聞く
    await c.tick();
    const { run, sha } = c.row().ask;
    const r = await IO.approveTaskIssue({ issue: 5, run, sha }, c.cfg, c.state, () => {}, c.deps);
    assert.deepEqual(r, { status: 200, body: { ok: true, issue: 5, starts: false } });
    assert.equal(c.row().state, 'scheduled');
    await c.tick();
    assert.deepEqual(c.runs, []);
    assert.equal(c.row().state, 'scheduled');
});

test('実行してよい: 本文が変わった・待っていない・知らない Issue は、🙋 を外さずに断る', async () => {
    const c = setup(ONCE);
    await c.tick();
    const want = { issue: 5, run: 1, sha: c.row().ask.sha };
    c.gh.body = `${ONCE}\n足した`;
    const changed = await IO.approveTaskIssue(want, c.cfg, c.state, () => {}, c.deps);
    assert.equal(changed.status, 409);
    assert.equal(changed.body.notNow, true);
    assert.match(changed.body.error, /本文が変わ/);
    assert.ok(c.gh.labels.includes(HITL));
    c.ops.length = 0;
    for (const bad of [{ ...want, issue: 6 }, { ...want, issue: '5; rm' }, null]) {
        assert.ok((await IO.approveTaskIssue(bad, c.cfg, c.state, () => {}, c.deps)).status >= 400);
    }
    assert.deepEqual(c.ops, []); // 担当のタスクでなければ GitHub も読まない
});

/** Issue を作る口の偽物 */
function createSetup(over = {}) {
    const calls = [];
    const io = {
        botToken: async () => 'b',
        createIssue: async (_r, issue, token) => { calls.push(['create', issue, token]); return 77; },
        addIssue: async (...a) => { calls.push(['add', a[3]]); return 'ITEM'; },
        applyIntents: async (_c, id, intents) => { calls.push(['intents', id, intents.map((i) => `${i.field}=${i.value}`)]); },
        ...over,
    };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, projectId: 'P', assignee: 'alice', fields: { Kind: { options: { Task: 'x' } } } };
    return { calls, cfg, deps: { io }, input: { title: '数を見る', prompt: '数を読む', at: '2026-12-27T09:00' } };
}

test('タスクを作る: Kind=Task の Issue を担当つき・🙋 なしで作り、先に Kind を書く', async () => {
    const c = createSetup();
    assert.deepEqual(await IO.createTaskIssue(c.input, c.cfg, () => {}, c.deps), { status: 200, body: { ok: true, issue: 77 } });
    const [, issue, token] = c.calls[0];
    assert.equal(token, 'b');
    assert.deepEqual(issue.assignees, ['alice']);
    assert.ok(!issue.labels.includes(HITL));
    assert.match(issue.body, /^autopilot-task-at: 2026-12-27 09:00\n/);
    assert.deepEqual(c.calls.slice(1), [['add', 77], ['intents', 'ITEM', ['Kind=Task', 'Status=Backlog']]]);
});

test('タスクを作る: 入力の誤り・Project の Kind に Task が無いときは、Issue を作らない', async () => {
    const c = createSetup();
    assert.equal((await IO.createTaskIssue({ ...c.input, title: '' }, c.cfg, () => {}, c.deps)).status, 400);
    const r = await IO.createTaskIssue(c.input, { ...c.cfg, fields: { Kind: { options: { Issue: 'x' } } } }, () => {}, c.deps);
    assert.equal(r.status, 500);
    assert.match(r.body.error, /Kind/);
    assert.deepEqual(c.calls, []);
});

test('タスクを作る: Project に入れられなければ、作った Issue の番号と直し方を返す（もう一度作らせない）', async () => {
    const c = createSetup({ addIssue: async () => { throw new Error('5xx'); } });
    const r = await IO.createTaskIssue(c.input, c.cfg, () => {}, c.deps);
    assert.equal(r.status, 502);
    assert.match(r.body.error, /#77/);
    assert.match(r.body.error, /もう一度作らず/);
});

test('handleTaskIssuesHttp: 日本語の途中で分かれて届いた中身を、文字化けさせずに Issue にする', async () => {
    const c = createSetup();
    const raw = Buffer.from(JSON.stringify(c.input));
    const cut = raw.indexOf(Buffer.from('数')) + 1;
    const req = Object.assign(require('node:stream').Readable.from([raw.subarray(0, cut), raw.subarray(cut)]), { method: 'POST' });
    const code = await new Promise((resolve) => {
        const res = { writeHead: (n) => { res.code = n; }, end: () => resolve(res.code) };
        IO.handleTaskIssuesHttp(req, res, new URL('/tasks', 'http://x'), { cfg: c.cfg, state: {}, log: () => {} }, c.deps);
    });
    assert.equal(code, 200);
    assert.equal(c.calls[0][1].title, '数を見る');
});

test('handleTaskIssuesHttp: POST /tasks と /tasks/go だけを受け、起動待ち・読めない中身は GitHub に触らずに断る（#4647）', async () => {
    const c = setup(WEEKLY);
    const call = (method, p, body, state = c.state) => new Promise((resolve) => {
        const req = Object.assign(require('node:stream').Readable.from(body === undefined ? [] : [body]), { method });
        const res = { writeHead: (code) => { res.code = code; }, end: (s) => resolve({ code: res.code, body: JSON.parse(s) }) };
        const took = IO.handleTaskIssuesHttp(req, res, new URL(p, 'http://x'), { cfg: c.cfg, state, log: () => {}, afterRelease: () => c.ops.push(['tick']) }, c.deps);
        if (!took) resolve(null);
    });
    assert.strictEqual(await call('GET', '/tasks'), null);
    assert.strictEqual(await call('POST', '/tasks/run?id=x'), null);
    const boot = await call('POST', '/tasks/go', '{}', { booting: true });
    assert.deepStrictEqual([boot.code, boot.body.notNow], [503, true]);
    assert.strictEqual((await call('POST', '/tasks', '{')).code, 400);
    assert.notStrictEqual((await call('POST', '/tasks/go', '{"issue":99,"run":1,"sha":"x"}')).code, 200);
    assert.strictEqual(c.ops.filter((o) => ['labels', 'tick', 'post'].includes(o[0])).length, 0);
});

// ---- ホストへの頼みを、実行の済みにつなぐ（#4645） ----

const HANDOFF = 'notes/host-handoff/0123456789abcdef';
const HOST_ONCE = 'autopilot-task-at: 2026-12-27 09:00\nautopilot-task-where: host\n\nGA4 の数を読む';
const HOST_WEEKLY = 'autopilot-task-cron: 0 9 * * 1\nautopilot-task-where: host\n\nGA4 の数を読む';
const HOST_ASK = {
    issue: 0, phase: 'task', signal: 'hitl', summary: '指示書を書きました', reason: 'ホストで GA4 を読んでほしい', hitlKind: 'assist',
    assist: { kind: 'host', what: 'GA4 の数を読む', instructions: `${HANDOFF}/INSTRUCTIONS.md`, sha256: 'a'.repeat(64), fallback: '数を読まずに終える' },
};

/** ホストへの頼みを返したところまで進める。モニターの答えは本物の置き場・受け口を通す */
async function asked(body, now) {
    const c = setup(body);
    if (now) c.now = now;
    const answerIo = {
        ...c.io, getIssueLabels: async () => [...c.gh.labels], findPrForIssue: async () => null,
        applyCommentPlans: async (_r, _n, plan) => {
            const plans = plan(c.gh.comments.map((x) => ({ ...x })));
            for (const p of plans) {
                if (p.action === 'post') c.gh.comments.push({ id: String(c.gh.comments.length + 1), body: p.body, user: BOT });
                if (p.action === 'patch') c.gh.comments.find((x) => x.id === p.keepId).body = p.body;
            }
            return plans;
        },
    };
    c.state.answerStore = MA.createAnswerStore({ now: () => c.now });
    c.deps.recordQuestions = (n, r) => MA.recordHitlQuestions(n, r, { cfg: c.cfg, store: c.state.answerStore, log: () => {} }, answerIo);
    c.answer = (key) => MA.answerOnce({
        store: c.state.answerStore, now: () => c.now,
        onProceed: (n, e, p) => MA.proceedMonitorAnswer(n, e, p, { cfg: c.cfg, state: c.state, log: () => {}, now: () => c.now }, answerIo),
    }, { issue: 5, proceed: true, answers: [{ q: 'assist', key }] });
    c.writeResult = () => {
        fs.mkdirSync(path.join(c.root, HANDOFF), { recursive: true });
        fs.writeFileSync(path.join(c.root, HANDOFF, 'RESULT.md'), '読めた');
    };
    c.notices = () => c.gh.comments.filter((x) => x.body.startsWith('<!-- autopilot-task-host-missing ')).length;
    const done = c.result;
    c.result = HOST_ASK;
    await c.tick();
    c.go();
    await c.tick();
    c.result = done;
    return c;
}

test('ホストへの頼み: 指示書と sha256 が結果のコメントに残り、「済んだ」まで頼み直さず・次の回も重ねない', async () => {
    assert.equal(validateResult(HOST_ASK, { issue: 0 }).ok, true);
    const c = await asked(HOST_WEEKLY, jst('2026-12-21T09:05'));
    const body = c.gh.comments.find((x) => (T.parseTaskMarker(x.body) || {}).state === 'asked').body;
    assert.match(body, /notes\/host-handoff\/0123456789abcdef\/INSTRUCTIONS\.md/);
    assert.match(body, /a{64}/);
    assert.match(c.prompts[0], /ホストへの頼み/);
    const n = c.gh.comments.length;
    c.now = jst('2027-01-04T09:05'); // 2 週過ぎても
    await c.tick();
    c.state = { answerStore: c.state.answerStore };
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.equal(c.gh.comments.length, n);
    assert.equal(c.row().state, 'asked');
});

test('ホストへの頼み: RESULT.md があって「済んだ」なら、一度きりは済みにして閉じる', async () => {
    const c = await asked(HOST_ONCE);
    c.writeResult();
    assert.equal((await c.answer('done')).status, 200);
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.match(c.prompts[1], /0123456789abcdef\/RESULT\.md/);
    assert.doesNotMatch(c.prompts[1], /自分では行わず/);
    assert.equal(c.notices(), 0);
    const rec = T.latestTaskRecord(c.gh.comments);
    assert.deepEqual([rec.state, rec.run], ['done', 1]);
    assert.equal(c.gh.state, 'CLOSED');
});

test('ホストへの頼み: 定期は「済んだ」のあと、逃した回を重ねずに次の予定へ進む', async () => {
    const c = await asked(HOST_WEEKLY, jst('2026-12-21T09:05'));
    c.now = jst('2027-01-05T10:00');
    c.writeResult();
    await c.answer('done');
    await c.tick();
    const rec = T.latestTaskRecord(c.gh.comments);
    assert.deepEqual([rec.state, rec.run, rec.next], ['done', 1, jst('2027-01-11T09:00')]);
    assert.equal(c.gh.state, 'OPEN');
});

test('ホストへの頼み: RESULT.md が無い「済んだ」は、worker を起こさず 🙋 に戻し、説明を 1 度だけ書いて、また押せるようにする', async () => {
    const c = await asked(HOST_ONCE);
    for (let i = 0; i < 2; i++) {
        assert.equal((await c.answer('done')).status, 200);
        await c.tick();
        assert.ok(c.gh.labels.includes(HITL));
        assert.equal(c.count('worker'), 1);
        assert.equal(c.notices(), 1);
        assert.equal(T.latestTaskRecord(c.gh.comments).state, 'asked');
        assert.equal(c.state.answerStore.get(5).status, 'open');
        assert.deepEqual(c.state.monitorReleases, {});
    }
    c.writeResult();
    await c.answer('done');
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.equal(c.gh.state, 'CLOSED');
});

test('ホストへの頼み: 🙋 を付け直せなければ説明も書かず、次の tick でやり直す（worker は起こさない）', async () => {
    const c = await asked(HOST_ONCE);
    const edit = c.io.editLabels;
    c.go(); // GitHub で 🙋 を外しただけでも同じ
    c.io.editLabels = async () => { throw new Error('5xx'); };
    await c.tick();
    assert.equal(c.notices(), 0);
    c.io.editLabels = edit;
    await c.tick();
    assert.equal(c.notices(), 1);
    assert.ok(c.gh.labels.includes(HITL));
    assert.equal(c.count('worker'), 1);
});

test('ホストへの頼み: 取り下げ（AI のおすすめで進めて）なら RESULT.md が無くても続け、取り下げと伝える', async () => {
    const c = await asked(HOST_ONCE);
    await c.answer('fallback');
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.match(c.prompts[1], /取り下げ/);
    assert.equal(c.notices(), 0);
});

test('ホストへの頼み: 説明のあとに人間がコメントで答えたら、RESULT.md が無くても続ける', async () => {
    const c = await asked(HOST_ONCE);
    c.gh.comments.push({ id: '80', body: 'ホストに渡した', user: HUMAN }); // 説明の前のコメントは答えとみなさない
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 1);
    c.gh.comments.push({ id: '90', body: 'ホストでは読めなかった。0 件として終えて', user: HUMAN });
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.match(c.prompts[1], /0 件として終えて/);
});

test('ホストへの頼み: RESULT.md を確かめた worker が質問で返したら、答えの続きでは「ホストに頼む」と伝えない', async () => {
    const c = await asked(HOST_ONCE);
    c.writeResult();
    c.result = { issue: 0, phase: 'task', signal: 'hitl', summary: '数は読めました', reason: '先月と比べるか' };
    await c.answer('done');
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.match(c.prompts[1], /質問で返すときは残す/);
    c.result = { issue: 0, phase: 'task', signal: 'done', summary: '比べた', hitl: false };
    c.gh.comments.push({ id: '95', body: '比べて', user: HUMAN });
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 3);
    assert.doesNotMatch(c.prompts[2], /自分では行わず/);
    assert.match(c.prompts[2], /もう一度頼まない/);
    assert.match(c.prompts[2], /0123456789abcdef/);
    assert.equal(c.gh.state, 'CLOSED');
});

test('ホストへの頼み: 答え待ちのあいだに本文が変わったら聞き直し、済んだ RESULT.md は同じ回の worker に渡す', async () => {
    const c = await asked(HOST_ONCE);
    c.writeResult();
    c.gh.body = `${HOST_ONCE}\n\n先月と比べる`;
    await c.answer('done');
    await c.tick();
    assert.equal(c.count('worker'), 1);
    assert.equal(T.latestTaskRecord(c.gh.comments).state, 'waiting');
    c.go();
    await c.tick();
    assert.equal(c.count('worker'), 2);
    assert.match(c.prompts[1], /0123456789abcdef\/RESULT\.md/);
});
