'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const LT = require('../src/learn-tasks');

function setup() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-learn-tasks-'));
    const wt = path.join(root, 'wt');
    fs.mkdirSync(wt, { recursive: true });
    let now = Date.parse('2026-11-26T03:00:00Z');
    const cfg = { repoRoot: root, repo: 'o/r', now: () => now, watchdog: {} };
    const calls = [];
    const deps = {
        await: true,
        execFileP: async (cmd, args) => { calls.push([path.basename(cmd), ...args]); return { stdout: args[0] === 'path' ? wt : '' }; },
        workerCommand: () => ({ command: 'fake', promptDir: '/p' }),
        runPhase: async (o) => {
            calls.push(['runPhase', o.session, o.skill, o.env.AUTOPILOT_PHASE]);
            fs.writeFileSync(o.resultFile, JSON.stringify(deps.result));
            return { ok: true };
        },
        result: { issue: 0, phase: 'task', signal: 'done', summary: 'ok', hitl: false },
    };
    return { root, wt, cfg, deps, calls, setNow: (v) => { now = v; } };
}
const log = () => {};

test('タスク: once はすぐ 1 回だけ走り、記録が残る', async () => {
    const { root, wt, cfg, deps, calls } = setup();
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'now', title: 'いま', prompt: 'hello', schedule: { type: 'once' } },
        { id: 'cron', title: '定期', prompt: 'x', schedule: { type: 'cron', cron: '0 9 * * *' } },
    ] }));
    const state = {};
    assert.deepEqual(await LT.applyDueTasks(cfg, state, log, deps), ['now']);
    assert.ok(calls.some((c) => c[0] === 'runPhase' && c[1] === 'autopilot-task-now' && c[2] === 'autopilot-task'));
    assert.match(fs.readFileSync(path.join(wt, 'tmp/autopilot-task-now.md'), 'utf8'), /hello/);
    const st = LT.loadTaskState(root);
    assert.equal(st.now.lastOutcome, 'done');
    assert.equal(st.now.lastRunAt, cfg.now());
    assert.ok(st.cron.firstSeenAt);
    assert.deepEqual(await LT.applyDueTasks(cfg, state, log, deps), []);
    const rows = LT.tasksResponse(cfg, state).tasks;
    assert.equal(rows.find((r) => r.id === 'now').nextRunAt, null);
});

test('タスク: モニターで作った定義は手元のファイルに入る', () => {
    const { root } = setup();
    LT.addLocalTask(root, { id: 'a', title: 'a', prompt: 'p', schedule: { type: 'once' } });
    LT.addLocalTask(root, { id: 'a', title: 'b', prompt: 'p', schedule: { type: 'once' } });
    const { tasks } = LT.loadTasks(root);
    assert.deepEqual(tasks.map((t) => [t.id, t.title, t.source]), [['a', 'b', 'local']]);
});

test('学び: ためる → PR を作る → CI が通ったらマージして片付ける', async () => {
    const { root, cfg, deps, calls } = setup();
    cfg.learningsThreshold = 2;
    assert.ok(LT.addLearning(root, { kind: 'intent', areas: ['autopilot'], text: 'A' }, cfg.now(), 'a').ok);
    assert.equal(LT.learningsResponse(cfg, {}).action.action, 'none');
    assert.ok(LT.addLearning(root, { kind: 'review', areas: ['scratch-gui'], text: 'B' }, cfg.now(), 'b').ok);
    const state = {};
    assert.equal(LT.learningsResponse(cfg, state).action.action, 'create');
    // もう作っているあいだは「いまはできない」の断り（失敗の一覧に載せない・#3026）
    assert.deepEqual(await LT.startLearningsPr(cfg, { learnTasks: { learningsBusy: 'create' } }, log, deps), { started: false, error: 'busy', notNow: true });
    deps.result = { issue: 0, phase: 'learnings', signal: 'done', summary: 's', hitl: false, pr: 77 };
    const r = await LT.startLearningsPr(cfg, state, log, deps);
    assert.equal(r.started, true);
    assert.ok(calls.some((c) => c[0] === 'runPhase' && c[2] === 'autopilot-learnings'));
    assert.equal(LT.readPrRecord(root).number, 77);
    assert.equal(LT.learningsResponse(cfg, state).action.action, 'merge');

    // develop 宛ての PR は Bot でマージしない（develop は人間の Approve が必須・#3259）。確かめて、人間に頼むだけ
    let prState = 'open';
    let merged = false;
    const proj = {
        readToken: async () => 'r', botToken: async () => { throw new Error('Bot のトークンは使わない'); },
        getPrMergeStatus: async () => ({ state: prState, merged, base: 'develop', head: 'h', files: ['docs/autopilot/learned/autopilot.md'],
            checkRuns: deps.checks }),
        mergePr: async () => { throw new Error('Bot でマージしない'); },
    };
    deps.project = proj;
    deps.checks = [{ status: 'in_progress', conclusion: null }];
    const pending = await LT.checkLearningsPr(cfg, state, log, deps);
    assert.equal(pending.merged, false);
    assert.equal(pending.ready, false);
    assert.match(pending.reason, /CI がまだ終わっていません/);
    assert.equal(pending.url, 'https://github.com/o/r/pull/77');
    deps.checks = [{ status: 'completed', conclusion: 'success' }];
    const ready = await LT.checkLearningsPr(cfg, state, log, deps);
    assert.equal(ready.merged, false);
    assert.equal(ready.ready, true);
    assert.match(ready.reason, /GitHub で Approve してマージしてください/);
    assert.equal(LT.listLearnings(root).length, 2, 'マージされるまで学びは消さない');
    // 人間が GitHub でマージしたら、学びと記録を消す
    prState = 'closed';
    merged = true;
    const done = await LT.checkLearningsPr(cfg, state, log, deps);
    assert.equal(done.merged, true);
    assert.equal(LT.listLearnings(root).length, 0);
    assert.equal(LT.readPrRecord(root), null);
});

test('学び: worker が PR 番号を返さなければ記録しない', async () => {
    const { root, cfg, deps } = setup();
    cfg.learningsThreshold = 1;
    LT.addLearning(root, { kind: 'intent', areas: [], text: 'A' }, cfg.now(), 'a');
    deps.result = { issue: 0, phase: 'learnings', signal: 'done', summary: 's', hitl: false };
    const state = {};
    await LT.startLearningsPr(cfg, state, log, deps);
    assert.equal(LT.readPrRecord(root), null);
    assert.match(LT.learningsResponse(cfg, state).error, /PR number/);
});

test('タスク: 並列の計画で枠が無ければ始めず、いま実行は次に残す', async () => {
    const { root, cfg, deps, calls } = setup();
    LT.addLocalTask(root, { id: 'a', title: 'a', prompt: 'p', schedule: { type: 'cron', cron: '0 9 * * *' } });
    const state = {};
    let asked = null;
    deps.planSlots = (cands) => { asked = cands; return []; };
    state.learnTasks = undefined;
    await LT.applyDueTasks(cfg, state, log, deps); // 種を足すだけ
    state.learnTasks.forced.push('a');
    assert.deepEqual(await LT.applyDueTasks(cfg, state, log, deps), []);
    assert.deepEqual(asked, [{ issue: 'task:a', weight: 'light' }]);
    assert.deepEqual(state.learnTasks.forced, ['a']);
    assert.ok(!calls.some((c) => c[0] === 'runPhase'));
    deps.planSlots = (cands) => cands.map((c) => c.issue);
    assert.deepEqual(await LT.applyDueTasks(cfg, state, log, deps), ['a']);
    assert.deepEqual(LT.runningWorkers(state), []);
});

test('タスク: 組み込みの credential-expiry は worker を起こさず、Issue を 1 度だけ作り、段が進んだらコメントする', async () => {
    const { root, cfg, deps, calls, setNow } = setup();
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'credential-expiry-check', title: '期限', builtin: 'credential-expiry', schedule: { type: 'once' } },
    ] }));
    let days = 10;
    const io = [];
    deps.collectCredentialExpiry = async () => ({ credentials: [
        { id: 'bot-key', name: 'Bot の鍵', status: 'ok', source: 'rotated-at', expiresAt: '2026-12-20', daysLeft: days },
    ] });
    let open = true;
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async (repo, issue) => { io.push(['create', issue.title, issue.labels, issue.assignees]); return 77; },
        addIssue: async (...a) => { io.push(['addIssue', a[3]]); return 'ITEM'; },
        applyIntents: async (ctx, itemId, intents) => { io.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`)]); },
        postIssueComment: async (repo, n, body) => { io.push(['comment', n, body.split('\n')[0]]); },
        getIssueMeta: async () => ({ state: open ? 'OPEN' : 'CLOSED' }),
        listOpenIssuesByLabel: async () => { io.push(['list']); return listed; },
    };
    let listed = [];
    const state = {};
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.ok(!calls.some((c) => c[0] === 'runPhase'));
    assert.deepEqual(io, [
        ['list'],
        ['create', 'chore(security): Bot の鍵を取り替える（2026-12）', ['🙋 HITL'], ['alice']],
        ['addIssue', 77],
        ['intents', 'ITEM', ['Status=Backlog', 'Kind=Issue']],
    ]);
    let st = LT.loadTaskState(root)['credential-expiry-check'];
    assert.equal(st.lastOutcome, 'done');
    assert.deepEqual(st.credentialAlert, { issue: 77, stage: 'notice', ids: ['bot-key'] });
    assert.match(st.lastSummary, /人間待ちの Issue を作った/);

    // 同じ段ではもう書かない・7 日を切ったら 1 度だけコメント
    const run = async () => { await LT.runTask(LT.loadTasks(root).tasks[0], 'forced', cfg, state, log, deps); };
    io.length = 0;
    await run();
    assert.deepEqual(io, []);
    days = 5;
    await run();
    await run();
    assert.deepEqual(io, [['comment', 77, 'Bot の鍵の期限まで 7 日を切りました。']]);
    st = LT.loadTaskState(root)['credential-expiry-check'];
    assert.deepEqual(st.credentialAlert, { issue: 77, stage: 'week', ids: ['bot-key'] });
    // 閉じられたら作り直す
    open = false;
    io.length = 0;
    setNow(cfg.now() + 1000);
    await run();
    assert.deepEqual(io.map((x) => x[0]), ['list', 'create', 'addIssue', 'intents']);

    // 記録が消えても、Bot が作った開いた Issue があれば作らない
    const P = require('../src/phases');
    const st2 = LT.loadTaskState(root);
    delete st2['credential-expiry-check'].credentialAlert;
    fs.writeFileSync(path.join(root, 'tmp/autopilot-tasks-state.json'), JSON.stringify(st2));
    listed = [{ number: 90, firstLine: '<!-- autopilot-credential-rotation assignee=alice -->',
        user: { login: P.getAutopilotBot().login, type: 'Bot' } }];
    io.length = 0;
    await run();
    assert.deepEqual(io, [['list']]);
    assert.deepEqual(LT.loadTaskState(root)['credential-expiry-check'].credentialAlert, { issue: 90, stage: 'week', ids: ['bot-key'] });
});

test('タスク: 組み込みの judgment-check は、台帳がたまったら確かめの Issue と質問を 1 度だけ出し、聞いた印を残す（#4281）', async () => {
    const { root, cfg, deps, calls } = setup();
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'judgment-check', title: '迷った判断', builtin: 'judgment-check', schedule: { type: 'once' } },
    ] }));
    const Jio = require('../src/judgment-ledger-io');
    for (const ref of ['Q1', 'Q2', 'Q3']) {
        Jio.addJudgment(root, { kind: 'unsure', area: 'scratch-gui', category: 'wording', title: `札 ${ref}`, pr: 5, ref }, 1);
    }
    const io = [];
    let open = true;
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async (repo, issue) => { io.push(['create', issue.labels, issue.assignees, issue.body.split('\n')[0]]); return 88; },
        addIssue: async (...a) => { io.push(['addIssue', a[3]]); return 'ITEM'; },
        applyIntents: async (ctx, itemId, intents) => { io.push(['intents', intents.map((i) => `${i.field}=${i.value}`)]); },
        getIssueMeta: async () => ({ state: open ? 'OPEN' : 'CLOSED' }),
    };
    deps.recordQuestions = async (n, r) => { io.push(['questions', n, r.questions.length, r.signal]); };
    const state = {};
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.ok(!calls.some((c) => c[0] === 'runPhase'));
    assert.deepEqual(io, [
        ['create', ['🙋 HITL'], ['alice'], '<!-- autopilot-judgment-check keys=scratch-gui/wording -->'],
        ['addIssue', 88],
        ['intents', ['Status=Sprint Backlog', 'Kind=Issue']],
        ['questions', 88, 1, 'hitl'],
    ]);
    const st = LT.loadTaskState(root)['judgment-check'];
    assert.deepEqual(st.judgmentCheck, { issue: 88, keys: ['scratch-gui/wording'] });
    assert.equal(Jio.readJudgments(root).filter((e) => e.type === 'asked').length, 1);
    // 開いているあいだも、聞いた印のあとも、もう出さない
    io.length = 0;
    await LT.runTask(LT.loadTasks(root).tasks[0], 'forced', cfg, state, log, deps);
    open = false;
    await LT.runTask(LT.loadTasks(root).tasks[0], 'forced', cfg, state, log, deps);
    assert.deepEqual(io, []);
});

test('タスク: 組み込みの seo-monthly は worker を起こさず、その月の人間待ちの Issue を 1 度だけ作る', async () => {
    const { root, cfg, deps, calls, setNow } = setup();
    const S = require('../src/seo-monthly');
    const P = require('../src/phases');
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'seo-monthly', title: 'SEO の月次', builtin: 'seo-monthly', schedule: { type: 'once' } },
    ] }));
    setNow(Date.parse('2026-12-31T15:00:00Z')); // 2027-01-01 0:00 JST
    const io = [];
    let listed = [{ number: 4300, firstLine: S.seoMonthlyMarker('2026-12'), title: S.seoMonthlyTitle('2026-12'),
        user: { login: P.getAutopilotBot().login, type: 'Bot' } }];
    let nextNumber = 4400;
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async (repo, issue) => { io.push(['create', issue.title, issue.labels, issue.assignees, issue.body]); return nextNumber; },
        addIssue: async (...a) => { io.push(['addIssue', a[3]]); return 'ITEM'; },
        applyIntents: async (ctx, itemId, intents) => { io.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`)]); },
        listOpenIssuesByLabel: async (repo, q) => { io.push(['list', q.label, q.assignee]); return listed; },
        searchIssuesByTitle: async () => [],
    };
    const state = {};
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.ok(!calls.some((c) => c[0] === 'runPhase'));
    assert.deepEqual(io.map((x) => x.slice(0, 4)), [
        ['list', '🙋 HITL', undefined],
        ['create', 'chore(seo): SEO の月次（2027-01）', ['🙋 HITL'], ['alice']],
        ['addIssue', 4400],
        ['intents', 'ITEM', ['Status=Backlog', 'Kind=Issue']],
    ]);
    assert.match(io[1][4], /^<!-- autopilot-seo-monthly month=2027-01 -->/);
    assert.match(io[1][4], /#4300/);
    let st = LT.loadTaskState(root)['seo-monthly'];
    assert.equal(st.lastOutcome, 'done');
    assert.deepEqual(st.seoMonthly, { issues: { '2027-01': 4400 } });
    assert.match(st.lastSummary, /#4400/);

    // 同じ月にもう一度動いても作らない（閉じられていても）
    const run = async () => { await LT.runTask(LT.loadTasks(root).tasks[0], 'forced', cfg, state, log, deps); };
    io.length = 0;
    listed = [];
    await run();
    assert.deepEqual(io, []);

    // 記録が消えても、Bot が作ったその月の開いた Issue があれば作らない（ほかの開発者の daemon が作ったものも）
    fs.writeFileSync(path.join(root, 'tmp/autopilot-tasks-state.json'), '{}');
    listed = [{ number: 4401, firstLine: S.seoMonthlyMarker('2027-01'), title: S.seoMonthlyTitle('2027-01'),
        user: { login: P.getAutopilotBot().login, type: 'Bot' } }];
    await run();
    assert.deepEqual(io.map((x) => x[0]), ['list']);
    assert.deepEqual(LT.loadTaskState(root)['seo-monthly'].seoMonthly, { issues: { '2027-01': 4401 } });

    // 次の月は作る（先月の Issue を本文に入れる）
    io.length = 0;
    listed = [];
    nextNumber = 4500;
    setNow(Date.parse('2027-01-31T15:00:00Z'));
    await run();
    assert.deepEqual(io.map((x) => x[0]), ['list', 'create', 'addIssue', 'intents']);
    assert.match(io[1][4], /先月（2027-01）の月次: #4401/);
    st = LT.loadTaskState(root)['seo-monthly'];
    assert.deepEqual(st.seoMonthly, { issues: { '2027-01': 4401, '2027-02': 4500 } });
});

test('タスク: seo-monthly は、閉じた・🙋 を外したその月の Issue も search で見つけて作らない（ほかの daemon が作ったもの）', async () => {
    const { root, cfg, deps } = setup();
    const S = require('../src/seo-monthly');
    const P = require('../src/phases');
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'seo-monthly', title: 'SEO の月次', builtin: 'seo-monthly', schedule: { type: 'once' } },
    ] }));
    const bot = { login: P.getAutopilotBot().login, type: 'Bot' };
    const io = [];
    let searched = [
        // その月（2026-11）の閉じた Issue。本文の目印は人間が消したが、題で分かる
        { number: 4310, state: 'closed', firstLine: '', title: S.seoMonthlyTitle('2026-11'), user: bot },
        // Bot でない人が同じ題で作ったものは信じない
        { number: 4320, state: 'open', firstLine: S.seoMonthlyMarker('2026-11'), title: S.seoMonthlyTitle('2026-11'),
            user: { login: 'mallory', type: 'User' } },
    ];
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async () => { io.push(['create']); return 9; },
        addIssue: async () => 'ITEM',
        applyIntents: async () => {},
        listOpenIssuesByLabel: async () => { io.push(['list']); return []; },
        searchIssuesByTitle: async (repo, phrase, token) => { io.push(['search', phrase, token]); return searched; },
    };
    await LT.applyDueTasks(cfg, {}, log, deps);
    assert.deepEqual(io, [['list'], ['search', S.SEO_MONTHLY_SEARCH_PHRASE, 'read']]);
    assert.deepEqual(LT.loadTaskState(root)['seo-monthly'].seoMonthly, { issues: { '2026-11': 4310 } });

    // 次の月は作り、先月の閉じた Issue を本文に入れる。search が落ちても、開いた一覧だけで進める
    const run = async () => { await LT.runTask(LT.loadTasks(root).tasks[0], 'forced', cfg, {}, log, deps); };
    io.length = 0;
    fs.writeFileSync(path.join(root, 'tmp/autopilot-tasks-state.json'), '{}');
    cfg.now = () => Date.parse('2026-12-01T00:00:00Z');
    deps.io.createIssue = async (repo, issue) => { io.push(['create', issue.body]); return 4400; };
    await run();
    assert.deepEqual(io.map((x) => x[0]), ['list', 'search', 'create']);
    assert.match(io[2][1], /先月（2026-11）の月次: #4310/);

    io.length = 0;
    fs.writeFileSync(path.join(root, 'tmp/autopilot-tasks-state.json'), '{}');
    deps.io.searchIssuesByTitle = async () => { io.push(['search']); throw new Error('search limited'); };
    deps.io.listOpenIssuesByLabel = async () => { io.push(['list']); return [
        { number: 4400, firstLine: S.seoMonthlyMarker('2026-12'), title: S.seoMonthlyTitle('2026-12'), user: bot }]; };
    await run();
    assert.deepEqual(io.map((x) => x[0]), ['list', 'search']);
    assert.deepEqual(LT.loadTaskState(root)['seo-monthly'].seoMonthly, { issues: { '2026-12': 4400 } });
});

test('タスク: seo-monthly は開いた Issue を探せなくても作る（月 1 回なので逃さない）', async () => {
    const { root, cfg, deps } = setup();
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'seo-monthly', title: 'SEO の月次', builtin: 'seo-monthly', schedule: { type: 'once' } },
    ] }));
    const io = [];
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async () => { io.push('create'); return 9; },
        addIssue: async () => { throw new Error('project down'); },
        applyIntents: async () => { io.push('intents'); },
        listOpenIssuesByLabel: async () => { throw new Error('rate limited'); },
        searchIssuesByTitle: async () => { throw new Error('rate limited'); },
    };
    const lines = [];
    await LT.applyDueTasks(cfg, {}, (l) => lines.push(l), deps);
    assert.deepEqual(io, ['create']);
    assert.ok(lines.some((l) => /探せませんでした（作ります）/.test(l)), lines.join('\n'));
    assert.deepEqual(LT.loadTaskState(root)['seo-monthly'].seoMonthly, { issues: { '2026-11': 9 } });
});

// ---------------------------------------------------------------- 確かめ直し（#4287）

function recheckSetup(opts = {}) {
    const ctx = setup();
    const P = require('../src/phases');
    const R = require('../src/recheck');
    Object.assign(ctx.cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    ctx.setNow(Date.parse('2026-12-23T00:00:00Z')); // 2026-12-23 9:00 JST
    fs.mkdirSync(path.join(ctx.root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(ctx.root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'recheck', title: '確かめ直し', builtin: 'recheck', schedule: { type: 'once' } },
    ] }));
    const bot = { login: P.getAutopilotBot().login, type: 'Bot' };
    const io = [];
    const body = 'autopilot-recheck: 2026-12-23\nautopilot-recheck-what: 直った tar を同梱した npm が出ているか';
    ctx.comments = opts.comments || [];
    ctx.deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        searchOpenIssuesByText: async (repo, text) => { io.push(['search', text]); return [
            { number: 4266, title: 'tar', body },
            { number: 4267, title: '本文に日が無い', body: 'autopilot-recheck の説明だけ' },
            { number: 4268, title: 'Sprint Backlog のもの', body },
        ]; },
        listIssueComments: async (repo, n) => { io.push(['comments', n]); return ctx.comments; },
        getIssueAuthorship: async () => ({ author: { login: 'alice', type: 'User' }, edits: [] }),
        resolvePermissions: async () => ({ alice: 'admin' }),
        postIssueComment: async (repo, n, b) => { io.push(['comment', n, b]); },
        applyIntents: async (ctx2, itemId, intents) => { io.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`)]); },
        editLabels: async (repo, n, type, diff) => { io.push(type === 'pr' ? ['labels', n, diff.add, 'pr'] : ['labels', n, diff.add]); },
        findPrForIssue: async (repo, n) => { ctx.prLookups.push(n); if (opts.prError) throw new Error(opts.prError); return opts.pr ? { number: opts.pr, labels: [] } : null; },
    };
    ctx.prLookups = [];
    ctx.deps.result = { issue: 4266, phase: 'recheck', signal: 'done', summary: 's', hitl: false,
        recheck: { outcome: opts.outcome || 'not-yet', findings: 'npm 11.7 のまま' } };
    ctx.state = { itemsCache: { items: [
        { issue: 4266, itemId: 'I4266', status: 'Icebox', assignees: ['alice'] },
        { issue: 4267, itemId: 'I4267', status: 'Icebox', assignees: ['alice'] },
        { issue: 4268, itemId: 'I4268', status: 'Sprint Backlog', assignees: ['alice'] },
    ] } };
    return { ...ctx, io, bot, R };
}

test('確かめ直し: 日が来た Icebox の Issue を worker で確かめ、まだなら次の日の目印を書く', async () => {
    const { root, cfg, deps, calls, io, state, wt } = recheckSetup();
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.deepEqual(calls.filter((c) => c[0] === 'runPhase'), [['runPhase', 'autopilot-recheck-4266', 'autopilot-recheck', 'recheck']]);
    assert.match(fs.readFileSync(path.join(wt, 'tmp/autopilot-recheck-4266.md'), 'utf8'), /直った tar を同梱した npm/);
    assert.deepEqual(io.map((x) => x.slice(0, 2)), [['search', 'autopilot-recheck'], ['comments', 4266], ['comment', 4266]]);
    assert.match(io[2][2], /^<!-- autopilot-recheck at=2026-12-26 from=2026-12-23 attempt=1 state=waiting -->/);
    assert.match(LT.loadTaskState(root).recheck.lastSummary, /#4266 まだ（次は 2026-12-26）/);
});

test('確かめ直し: 進められるなら Sprint Backlog に戻す', async () => {
    const { cfg, deps, io, state } = recheckSetup({ outcome: 'ready' });
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.deepEqual(io.slice(2).map((x) => x.slice(0, 3)), [
        ['comment', 4266, io[2][2]],
        ['intents', 'I4266', ['Status=Sprint Backlog', 'AI Status=null']],
    ]);
});

test('確かめ直し: 開いた PR がある Issue は、進められるとき Blocked（AI Status 空）に戻す（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'ready', pr: 4320 });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(ctx.prLookups, [4266]);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'intents'), ['intents', 'I4266', ['Status=Blocked', 'AI Status=null']]);
    assert.match(ctx.io.find((x) => x[0] === 'comment')[2], /PR #4320/);
    assert.match(LT.loadTaskState(ctx.root).recheck.lastSummary, /#4266 進められる（PR #4320 の続きへ）/);
});

test('確かめ直し: まだのときは PR を調べない（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'not-yet', pr: 4320 });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(ctx.prLookups, []);
});

test('確かめ直し: PR を調べられなければ書かずに次の回へ回す（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'ready', prError: 'rate limit' });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.io.some((x) => x[0] === 'comment' || x[0] === 'intents'));
    assert.match(LT.loadTaskState(ctx.root).recheck.lastSummary, /#4266 確かめられなかった/);
});

test('確かめ直し: 確かめられなければ 🙋 を付け、Icebox なら Backlog へ移す', async () => {
    const { cfg, deps, io, state } = recheckSetup({ outcome: 'unknown' });
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.deepEqual(io.slice(2).map((x) => x[0]), ['comment', 'labels', 'intents']); // 🙋 を先に付けてから動かす
    assert.deepEqual(io.find((x) => x[0] === 'intents'), ['intents', 'I4266', ['Status=Backlog', 'AI Status=null']]);
    assert.deepEqual(io.find((x) => x[0] === 'labels'), ['labels', 4266, ['🙋 HITL']]);
});

test('確かめ直し: 開いた PR がある Issue を人間に返すときは、Issue と PR の両方に 🙋 を付けてから Blocked へ移す（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'unknown', pr: 4320 });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(ctx.io.slice(2).map((x) => x.slice(0, 2)), [['comment', 4266], ['labels', 4266], ['labels', 4320], ['intents', 'I4266']]);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'labels' && x[3] === 'pr'), ['labels', 4320, ['🙋 HITL'], 'pr']);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'intents'), ['intents', 'I4266', ['Status=Blocked', 'AI Status=null']]);
});

test('確かめ直し: Bot の目印の次の日がまだ来ていなければ worker を起こさない', async () => {
    const ctx = recheckSetup();
    ctx.comments.push({ body: ctx.R.recheckMarker({ at: '2026-12-26', from: '2026-12-23', attempt: 1, state: 'waiting' }), user: ctx.bot });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.calls.some((c) => c[0] === 'runPhase'));
    assert.ok(!ctx.io.some((x) => x[0] === 'comment'));
    assert.match(LT.loadTaskState(ctx.root).recheck.lastSummary, /来た Issue は無い/);
});

test('確かめ直し: 書き手を信用できない Issue は worker に渡さない', async () => {
    const ctx = recheckSetup();
    ctx.deps.io.getIssueAuthorship = async () => ({ author: { login: 'stranger', type: 'User' }, edits: [] });
    ctx.deps.io.resolvePermissions = async () => ({ stranger: 'read' });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.calls.some((c) => c[0] === 'runPhase'));
    assert.ok(!ctx.io.some((x) => x[0] === 'comment'));
});

test('確かめ直し: worker が続けて失敗したら 3 回目で人間に返す', async () => {
    const ctx = recheckSetup();
    ctx.deps.runPhase = async () => ({ ok: false, reason: 'usage limit' });
    const run = () => LT.runTask(LT.loadTasks(ctx.root).tasks[0], 'forced', ctx.cfg, ctx.state, log, ctx.deps);
    await run();
    await run();
    assert.ok(!ctx.io.some((x) => x[0] === 'comment'));
    assert.match(LT.loadTaskState(ctx.root).recheck.lastSummary, /#4266 確かめられなかった/);
    await run();
    assert.match(ctx.io.find((x) => x[0] === 'comment')[2], /state=unknown/);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'labels'), ['labels', 4266, ['🙋 HITL']]);
});

test('学びの見直し（#4488）: Issue を作ってページを作らせ、答えで見直し、合意したら PR、マージで片づける', async () => {
    const { root, cfg, deps, calls } = setup();
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice', learningsThreshold: 2 });
    LT.addLearning(root, { kind: 'intent', areas: ['autopilot'], text: 'A #3139' }, cfg.now(), 'a');
    LT.addLearning(root, { kind: 'persona', areas: ['general'], text: 'B' }, cfg.now(), 'b');
    const ids = LT.listLearnings(root).map((e) => e.id);
    const did = [];
    let issueState = 'OPEN';
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'r',
        createIssue: async (repo, issue) => { did.push(['createIssue', issue.title, issue.labels.join(','), issue.assignees.join(',')]); return 501; },
        addIssue: async () => 'ITEM',
        applyIntents: async (_c, itemId, intents) => { did.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`).join(',')]); },
        postIssueComment: async (_r, n, body) => { did.push(['comment', n, body.split('\n')[0]]); },
        editLabels: async (_r, n, _t, diff) => { did.push(['labels', n, diff.add.join(',')]); },
        getIssueMeta: async () => ({ state: issueState }),
        closeIssue: async (_r, n) => { did.push(['close', n]); },
    };
    const state = {};
    deps.result = { issue: 0, phase: 'learnings-review', signal: 'done', summary: 's', hitl: false, next: 'drafted', artifactUrl: 'https://claude.ai/artifact/abc' };
    const r = await LT.startLearningsReview(cfg, state, log, deps);
    assert.equal(r.started, true);
    assert.deepEqual(did[0], ['createIssue', 'docs(autopilot): ためた学び 2 件を見直す', '🤖 autopilot,🙋 HITL', 'alice']);
    assert.deepEqual(did[1], ['intents', 'ITEM', 'Status=Backlog,Kind=Issue']);
    assert.ok(calls.some((c) => c[0] === 'runPhase' && c[1] === 'autopilot-learnings-review-501' && c[2] === 'autopilot-learnings-review'));
    assert.ok(did.some((d) => d[0] === 'comment' && /round=1/.test(d[2])));
    let rec = LT.readReviewRecord(root);
    assert.equal(rec.stage, 'waiting');
    assert.equal(rec.url, 'https://claude.ai/artifact/abc');
    assert.deepEqual(rec.ids, ids);
    const resp = LT.learningsResponse(cfg, state);
    assert.equal(resp.action.action, 'review-continue');
    assert.equal(resp.plan.ready, false);

    // 「考え直して」があった: 同じページを直して 2 回目
    deps.result = { ...deps.result, next: 'revise', round: 2 };
    await LT.continueLearningsReview(cfg, state, log, deps);
    rec = LT.readReviewRecord(root);
    assert.equal(rec.round, 2);
    assert.equal(rec.url, 'https://claude.ai/artifact/abc');

    // 全部決まった: 合意した文だけで PR を作る
    deps.result = { ...deps.result, next: 'pr', agreed: [{ row: 'L1', learningId: ids[0], target: 'docs/autopilot/learned/autopilot.md', text: '合意した文' }], pr: 88 };
    await LT.continueLearningsReview(cfg, state, log, deps);
    assert.equal(LT.readPrRecord(root).number, 88);
    assert.equal(LT.readPrRecord(root).review, 501);
    const wf = require('fs').readdirSync(root, { recursive: true }).find((f) => String(f).endsWith('autopilot-learnings-work.md'));
    assert.ok(wf);
    const work = fs.readFileSync(path.join(root, wf), 'utf8');
    assert.match(work, /合意した文/);
    assert.match(work, /Closes #501/);
    assert.equal(LT.learningsResponse(cfg, state).action.action, 'merge');

    // マージで、捨てた学びも含めて片づける
    deps.project = { readToken: async () => 'r', getPrMergeStatus: async () => ({ state: 'closed', merged: true }) };
    await LT.checkLearningsPr(cfg, state, log, deps);
    assert.equal(LT.listLearnings(root).length, 0);
    assert.equal(LT.readReviewRecord(root), null);
});

test('学びの見直し: 人間が Issue を閉じていたら記録を消し、学びは残す', async () => {
    const { root, cfg, deps } = setup();
    LT.addLearning(root, { kind: 'intent', areas: ['autopilot'], text: 'A' }, cfg.now(), 'a');
    fs.writeFileSync(path.join(root, 'tmp/autopilot-learnings/.review.json'), JSON.stringify({ issue: 7, ids: ['x'], key: 'k', stage: 'waiting', round: 1, url: 'https://claude.ai/artifact/a' }));
    deps.io = { readToken: async () => 'r', getIssueMeta: async () => ({ state: 'CLOSED' }) };
    const r = await LT.continueLearningsReview(cfg, {}, log, deps);
    assert.equal(r.started, false);
    assert.equal(LT.readReviewRecord(root), null);
    assert.equal(LT.listLearnings(root).length, 1);
});

test('学びの見直し: Issue を読むあいだに続きをもう一度押しても、worker は 1 つだけ', async () => {
    const { root, cfg, deps, calls } = setup();
    LT.addLearning(root, { kind: 'intent', areas: ['autopilot'], text: 'A' }, cfg.now(), 'a');
    const id = LT.listLearnings(root)[0].id;
    fs.writeFileSync(path.join(root, 'tmp/autopilot-learnings/.review.json'),
        JSON.stringify({ issue: 7, ids: [id], key: 'learnings-review-7', stage: 'waiting', round: 1, url: 'https://claude.ai/artifact/a' }));
    let release;
    deps.io = {
        readToken: async () => 'r', botToken: async () => 'bot',
        getIssueMeta: () => new Promise((r) => { release = () => r({ state: 'OPEN' }); }),
        postIssueComment: async () => {}, editLabels: async () => {},
    };
    deps.result = { issue: 0, phase: 'learnings-review', signal: 'done', summary: 's', hitl: false, next: 'wait' };
    const state = {};
    const first = LT.continueLearningsReview(cfg, state, log, { ...deps, await: true });
    await new Promise((r) => setImmediate(r));
    const second = await LT.continueLearningsReview(cfg, state, log, deps);
    assert.equal(second.error, 'busy');
    release();
    await first;
    assert.equal(calls.filter((c) => c[0] === 'runPhase').length, 1);
    assert.equal(LT.readReviewRecord(root).stage, 'waiting');
});

// ---------------------------------------------------------------- 今週のスモウルビー（#4420）

test('タスク: 組み込みの weekly-x-post は軽い worker に文案を書かせ、その週の人間待ちの Issue を 1 度だけ作る', async () => {
    const { root, wt, cfg, deps, calls } = setup();
    const W = require('../src/weekly-x-post');
    const P = require('../src/phases');
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'weekly-x-post', title: '今週のスモウルビー', builtin: 'weekly-x-post', schedule: { type: 'once' } },
    ] }));
    cfg.now = () => Date.parse('2026-12-21T00:00:00Z'); // 月曜 9:00 JST
    const bot = { login: P.getAutopilotBot().login, type: 'Bot' };
    const io = [];
    let listed = [];
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async (repo, issue) => { io.push(['create', issue.title, issue.labels, issue.assignees, issue.body]); return 4500; },
        addIssue: async (...a) => { io.push(['addIssue', a[3]]); return 'ITEM'; },
        applyIntents: async (ctx, itemId, intents) => { io.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`)]); },
        listOpenIssuesByLabel: async () => { io.push(['list']); return listed; },
        searchIssuesByTitle: async (repo, phrase) => { io.push(['search', phrase]); return []; },
        listMergedPullRequests: async (repo, q, token) => {
            io.push(['prs', q.base, q.from, q.to, token]);
            return [
                { number: 4490, title: 'feat(lessons): レッスンを足す', url: 'u', mergedAt: 'm',
                    files: [{ path: 'packages/scratch-gui/src/lib/lessons/a.js', changeType: 'ADDED' }] },
                { number: 4491, title: 'chore(autopilot): x', url: 'u', mergedAt: 'm',
                    files: [{ path: 'tools/autopilot/src/a.js', changeType: 'MODIFIED' }] },
            ];
        },
    };
    const text = '今週のスモウルビー：新しいレッスンを試せるようになりました。';
    deps.result = { issue: 0, phase: 'weekly-x-post', signal: 'done', summary: 's', hitl: false,
        weeklyXPost: { outcome: 'post', text, path: '/', pr: 4490 } };
    const state = {};
    await LT.applyDueTasks(cfg, state, log, deps);
    assert.deepEqual(calls.filter((c) => c[0] === 'runPhase'),
        [['runPhase', 'autopilot-weekly-x-post', 'autopilot-weekly-x-post', 'weekly-x-post']]);
    assert.match(fs.readFileSync(path.join(wt, 'tmp/autopilot-weekly-x-post.md'), 'utf8'), /- #4490 /);
    assert.deepEqual(io.map((x) => x.slice(0, 5)), [
        ['list'],
        ['search', W.WEEKLY_X_POST_SEARCH_PHRASE],
        ['prs', 'develop', '2026-12-14T00:00:00+09:00', '2026-12-20T23:59:59+09:00', 'read'],
        ['create', 'chore(sns): 今週のスモウルビー（2026-12-21）', ['🙋 HITL'], ['alice'], io[3][4]],
        ['addIssue', 4500],
        ['intents', 'ITEM', ['Status=Backlog', 'Kind=Issue']],
    ]);
    assert.match(io[3][4], /^<!-- autopilot-weekly-x-post week=2026-12-21 -->/);
    assert.ok(io[3][4].includes(text));
    assert.match(io[3][4], /- #4490 /);
    assert.ok(!/#4491/.test(io[3][4]));
    let st = LT.loadTaskState(root)['weekly-x-post'];
    assert.equal(st.lastOutcome, 'done');
    assert.deepEqual(st.weeklyXPost, { issues: { '2026-12-21': 4500 } });

    // 同じ週にもう一度動いても作らない
    const run = async () => { await LT.runTask(LT.loadTasks(root).tasks[0], 'forced', cfg, {}, log, deps); };
    io.length = 0;
    await run();
    assert.deepEqual(io, []);

    // 記録が消えても、Bot が作ったその週の Issue があれば作らない（ほかの開発者の daemon が作ったもの）
    fs.writeFileSync(path.join(root, 'tmp/autopilot-tasks-state.json'), '{}');
    listed = [{ number: 4501, firstLine: W.weeklyXPostMarker('2026-12-21'), title: W.weeklyXPostTitle('2026-12-21'), user: bot }];
    await run();
    assert.deepEqual(io.map((x) => x[0]), ['list', 'search']);
    st = LT.loadTaskState(root)['weekly-x-post'];
    assert.deepEqual(st.weeklyXPost, { issues: { '2026-12-21': 4501 } });
});

test('タスク: weekly-x-post は先週の PR を取れなくても、決まった文案で Issue を作る（週 1 回なので逃さない）', async () => {
    const { root, cfg, deps } = setup();
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
    fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
        { id: 'weekly-x-post', title: '今週のスモウルビー', builtin: 'weekly-x-post', schedule: { type: 'once' } },
    ] }));
    cfg.now = () => Date.parse('2026-12-21T00:00:00Z');
    const bodies = [];
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async (repo, issue) => { bodies.push(issue.body); return 9; },
        addIssue: async () => 'ITEM', applyIntents: async () => {},
        listOpenIssuesByLabel: async () => { throw new Error('rate limited'); },
        searchIssuesByTitle: async () => { throw new Error('rate limited'); },
        listMergedPullRequests: async () => { throw new Error('rate limited'); },
    };
    const lines = [];
    await LT.applyDueTasks(cfg, {}, (l) => lines.push(l), deps);
    assert.equal(bodies.length, 1);
    assert.match(bodies[0], /先週の PR を取れませんでした/);
    assert.match(bodies[0], /```text\n今週のスモウルビー：/);
    assert.ok(lines.some((l) => /PR を取れませんでした/.test(l)), lines.join('\n'));
    assert.deepEqual(LT.loadTaskState(root)['weekly-x-post'].weeklyXPost, { issues: { '2026-12-21': 9 } });
});

test('タスク: weekly-x-post は、worker が落ちた・決まりに合わない文案を返したら決まった文案で作り、紹介するものが無ければ休む', async () => {
    const run = async ({ result, workerOk = true, files }) => {
        const { root, cfg, deps } = setup();
        Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
        fs.mkdirSync(path.join(root, 'tools/autopilot'), { recursive: true });
        fs.writeFileSync(path.join(root, LT.TASKS_REPO_FILE), JSON.stringify({ tasks: [
            { id: 'weekly-x-post', title: '今週のスモウルビー', builtin: 'weekly-x-post', schedule: { type: 'once' } },
        ] }));
        cfg.now = () => Date.parse('2026-12-21T00:00:00Z');
        const bodies = [];
        let workers = 0;
        deps.runWeeklyXPostWorker = async () => { workers += 1; return workerOk ? { ok: true, result } : { ok: false, reason: 'timeout' }; };
        deps.io = {
            botToken: async () => 'bot', readToken: async () => 'read',
            createIssue: async (repo, issue) => { bodies.push(issue.body); return 9; },
            addIssue: async () => 'ITEM', applyIntents: async () => {},
            listOpenIssuesByLabel: async () => [], searchIssuesByTitle: async () => [],
            listMergedPullRequests: async () => [{ number: 1, title: 'x', files: [{ path: files, changeType: 'MODIFIED' }] }],
        };
        await LT.applyDueTasks(cfg, {}, log, deps);
        return { bodies, workers, st: LT.loadTaskState(root)['weekly-x-post'] };
    };
    const lesson = 'packages/scratch-gui/src/lib/lessons/a.js';
    const res = (weeklyXPost) => ({ issue: 0, phase: 'weekly-x-post', signal: 'done', summary: 's', hitl: false, weeklyXPost });

    let r = await run({ workerOk: false, files: lesson });
    assert.match(r.bodies[0], /決まった文案/);
    r = await run({ result: res({ outcome: 'post', text: 'Scratch', path: '/', pr: 1 }), files: lesson });
    assert.match(r.bodies[0], /決まった文案/);

    r = await run({ result: res({ outcome: 'skip', reason: '内部の整理だけ' }), files: lesson });
    assert.deepEqual(r.bodies, []);
    assert.equal(r.st.lastOutcome, 'done');
    assert.match(r.st.lastSummary, /休む/);

    r = await run({ files: 'tools/autopilot/src/a.js' });
    assert.deepEqual([r.bodies, r.workers], [[], 0], '使う人に見える PR が無ければ worker も起こさない');
});

test('確かめ直し: 確かめ直しを待つ Issue と次の日をタスクの記録に残し、/tasks で返す（#4299）', async () => {
    const ctx = recheckSetup();
    ctx.deps.io.searchOpenIssuesByText = async () => [
        { number: 4266, title: 'tar', body: 'autopilot-recheck: 2026-12-23\nautopilot-recheck-what: npm' },
        { number: 4269, title: '先のもの', body: 'autopilot-recheck: 2027-01-10' },
    ];
    ctx.state.itemsCache.items.push({ issue: 4269, itemId: 'I4269', status: 'Backlog', assignees: ['alice'] });
    await LT.applyDueTasks(ctx.cfg, ctx.state, log, ctx.deps);
    const waiting = LT.loadTaskState(ctx.root).recheck.recheckWaiting;
    assert.deepEqual(waiting, [
        { issue: 4266, title: 'tar', status: 'Icebox', at: '2026-12-26', attempt: 1, what: 'npm' },
        { issue: 4269, title: '先のもの', status: 'Backlog', at: '2027-01-10', attempt: 0, what: null },
    ]);
    assert.deepEqual(LT.tasksResponse(ctx.cfg, ctx.state).rechecks, waiting);
});
