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

// ---------------------------------------------------------------- 組みこみのタスク

const P = require('../src/phases');
const BOT = { login: P.getAutopilotBot().login, type: 'Bot' };

/**
 * Issue とコメントを持つ偽の GitHub。組みこみのタスクは手元に記録を持たないので（#4646）、
 * 「もう一度動かす」は同じ GitHub に対して新しい state で動かすだけで表せる（daemon の再起動と同じ）。
 */
function builtinSetup() {
    const ctx = setup();
    Object.assign(ctx.cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    const issues = [];
    const io = [];
    const summary = (i) => ({ number: i.number, title: i.title, state: i.state, firstLine: i.body.split('\n')[0], user: i.user });
    ctx.deps.io = {
        botToken: async () => 'bot', readToken: async () => 'read',
        createIssue: async (repo, issue) => {
            const number = 100 + issues.length;
            issues.push({ user: BOT, state: 'open', comments: [], ...issue, number });
            io.push(['create', number, issue.title, issue.labels, issue.assignees]);
            return number;
        },
        addIssue: async (...a) => { io.push(['addIssue', a[3]]); return 'ITEM'; },
        applyIntents: async (c, itemId, intents) => { io.push(['intents', itemId, intents.map((i) => `${i.field}=${i.value}`)]); },
        postIssueComment: async (repo, n, body) => {
            io.push(['comment', n, body]);
            issues.find((i) => i.number === n).comments.push({ id: 'c', body, user: BOT });
        },
        getIssueMeta: async (repo, n) => { const i = issues.find((x) => x.number === n); return { state: i.state.toUpperCase(), body: i.body, labels: i.labels }; },
        listIssueComments: async (repo, n) => issues.find((i) => i.number === n).comments,
        listOpenIssuesByLabel: async (repo, q) => issues.filter((i) => i.state === 'open' && i.labels.includes(q.label)
            && (!q.assignee || i.assignees.includes(q.assignee))).map(summary),
        searchIssuesByTitle: async (repo, phrase) => issues.filter((i) => i.title.includes(phrase)).map(summary),
    };
    const lines = [];
    const run = (name, state = {}) => LT.runBuiltinTask(name, ctx.cfg, state, (l) => lines.push(l), ctx.deps);
    return { ...ctx, issues, io, lines, run, kinds: () => io.map((x) => x[0]) };
}

test('組みこみ: 知らない名前は失敗にする', async () => {
    const c = builtinSetup();
    assert.equal((await c.run('nope')).signal, 'error');
});

test('組みこみ: credential-expiry は、Issue を 1 度だけ作り、段が進んだらコメントする。記録は Issue の目印だけ（#4646）', async () => {
    const c = builtinSetup();
    let days = 10;
    c.deps.collectCredentialExpiry = async () => ({ credentials: [
        { id: 'bot-key', name: 'Bot の鍵', status: 'ok', source: 'rotated-at', expiresAt: '2026-12-20', daysLeft: days },
    ] });
    const r = await c.run('credential-expiry');
    assert.equal(r.signal, 'done');
    assert.match(r.summary, /人間待ちの Issue を作った/);
    assert.deepEqual(c.io, [
        ['create', 100, 'chore(security): Bot の鍵を取り替える（2026-12）', ['🙋 HITL'], ['alice']],
        ['addIssue', 100],
        ['intents', 'ITEM', ['Status=Backlog', 'Kind=Issue']],
    ]);
    assert.ok(!c.calls.some((x) => x[0] === 'runPhase'));
    c.io.length = 0;
    await c.run('credential-expiry');
    assert.deepEqual(c.io, []);
    days = 5;
    await c.run('credential-expiry');
    await c.run('credential-expiry');
    assert.deepEqual(c.kinds(), ['comment']);
    assert.match(c.io[0][2], /Bot の鍵の期限まで 7 日を切りました。/);
    // 🙋 を外してあっても、開いていれば題で見つける
    c.issues[0].labels = [];
    await c.run('credential-expiry');
    assert.deepEqual(c.kinds(), ['comment']);
    // 閉じられたら作り直す
    c.issues[0].state = 'closed';
    await c.run('credential-expiry');
    assert.deepEqual(c.kinds(), ['comment', 'create', 'addIssue', 'intents']);
});

test('組みこみ: credential-expiry は、期限が近くなければ GitHub に聞かない。探せなくても知らせは止めない', async () => {
    const c = builtinSetup();
    let days = 60;
    c.deps.collectCredentialExpiry = async () => ({ credentials: [
        { id: 'bot-key', name: 'Bot の鍵', status: 'ok', source: 'rotated-at', expiresAt: '2026-12-20', daysLeft: days },
    ] });
    const fail = async () => { c.io.push(['lookup']); throw new Error('rate limited'); };
    c.deps.io.listOpenIssuesByLabel = fail;
    c.deps.io.searchIssuesByTitle = fail;
    await c.run('credential-expiry');
    assert.deepEqual(c.io, []);
    days = 3;
    await c.run('credential-expiry');
    assert.deepEqual(c.kinds(), ['lookup', 'lookup', 'create', 'addIssue', 'intents']);
});

test('組みこみ: judgment-check は、台帳がたまったら確かめの Issue と質問を 1 度だけ出し、聞いた印を残す（#4281）', async () => {
    const c = builtinSetup();
    const Jio = require('../src/judgment-ledger-io');
    const add = (refs) => { for (const ref of refs) Jio.addJudgment(c.root, { kind: 'unsure', area: 'scratch-gui', category: 'wording', title: `札 ${ref}`, pr: 5, ref }, 1); };
    c.deps.recordQuestions = async (n, r) => { c.io.push(['questions', n, r.questions.length, r.signal]); };
    await c.run('judgment-check');
    assert.deepEqual(c.io, []); // たまっていなければ何も聞かない
    add(['Q1', 'Q2', 'Q3']);
    await c.run('judgment-check');
    assert.deepEqual(c.io, [
        ['create', 100, c.issues[0].title, ['🙋 HITL'], ['alice']],
        ['addIssue', 100],
        ['intents', 'ITEM', ['Status=Sprint Backlog', 'Kind=Issue']],
        ['questions', 100, 1, 'hitl'],
    ]);
    assert.equal(Jio.readJudgments(c.root).filter((e) => e.type === 'asked').length, 1);
    // 開いているあいだは、新しくたまっても重ねて聞かない（🙋 が外れていても）。閉じたら聞く
    c.io.length = 0;
    add(['Q4', 'Q5', 'Q6']);
    c.issues[0].labels = [];
    assert.match((await c.run('judgment-check')).summary, /#100 の答え待ち/);
    assert.deepEqual(c.io, []);
    c.issues[0].state = 'closed';
    await c.run('judgment-check');
    assert.deepEqual(c.kinds(), ['create', 'addIssue', 'intents', 'questions']);
});

test('組みこみ: judgment-check は、開いた確かめを探せなければ聞かずに失敗にする（二重に聞かない）', async () => {
    const c = builtinSetup();
    const Jio = require('../src/judgment-ledger-io');
    for (const ref of ['Q1', 'Q2', 'Q3']) Jio.addJudgment(c.root, { kind: 'unsure', area: 'a', category: 'wording', title: ref, pr: 5, ref }, 1);
    c.deps.io.listOpenIssuesByLabel = async () => { throw new Error('rate limited'); };
    c.deps.io.searchIssuesByTitle = async () => { throw new Error('rate limited'); };
    assert.equal((await c.run('judgment-check')).signal, 'error');
    assert.deepEqual(c.io, []);
});

test('組みこみ: seo-monthly は、その月の人間待ちの Issue を 1 度だけ作る（閉じても・🙋 を外しても作り直さない）', async () => {
    const c = builtinSetup();
    const S = require('../src/seo-monthly');
    c.setNow(Date.parse('2026-12-31T15:00:00Z')); // 2027-01-01 0:00 JST
    const r = await c.run('seo-monthly');
    assert.match(r.summary, /#100/);
    assert.deepEqual(c.io, [
        ['create', 100, S.seoMonthlyTitle('2027-01'), ['🙋 HITL'], ['alice']],
        ['addIssue', 100],
        ['intents', 'ITEM', ['Status=Backlog', 'Kind=Issue']],
    ]);
    c.io.length = 0;
    // 人間が閉じ、🙋 を外し、本文を書きかえても、題で見つける
    Object.assign(c.issues[0], { state: 'closed', labels: [], body: '書きかえた' });
    await c.run('seo-monthly');
    assert.deepEqual(c.io, []);
    // 次の月は作る（先月の Issue を本文に入れる）
    c.setNow(Date.parse('2027-01-31T15:00:00Z'));
    await c.run('seo-monthly');
    assert.deepEqual(c.kinds(), ['create', 'addIssue', 'intents']);
    assert.match(c.issues[1].body, /先月（2027-01）の月次: #100/);
});

test('組みこみ: seo-monthly は、片方の探し方が落ちても見つける。Bot でない人の Issue は信じない', async () => {
    const c = builtinSetup();
    const S = require('../src/seo-monthly');
    c.issues.push({ number: 100, state: 'open', labels: ['🙋 HITL'], assignees: ['bob'], comments: [],
        title: S.seoMonthlyTitle('2026-11'), body: S.seoMonthlyMarker('2026-11'), user: { login: 'mallory', type: 'User' } });
    await c.run('seo-monthly');
    assert.deepEqual(c.kinds(), ['create', 'addIssue', 'intents']);
    c.io.length = 0;
    c.deps.io.searchIssuesByTitle = async () => { throw new Error('search limited'); };
    await c.run('seo-monthly');
    assert.deepEqual(c.io, []);
});

test('組みこみ: seo-monthly は Issue を探せなくても作る（月 1 回なので逃さない）', async () => {
    const c = builtinSetup();
    c.deps.io.listOpenIssuesByLabel = async () => { throw new Error('rate limited'); };
    c.deps.io.searchIssuesByTitle = async () => { throw new Error('rate limited'); };
    c.deps.io.addIssue = async () => { throw new Error('project down'); };
    assert.equal((await c.run('seo-monthly')).signal, 'done');
    assert.deepEqual(c.kinds(), ['create']);
    assert.ok(c.lines.some((l) => /探せませんでした（作ります）/.test(l)), c.lines.join('\n'));
});

// ---------------------------------------------------------------- 確かめ直し（#4287）

function recheckSetup(opts = {}) {
    const ctx = setup();
    const R = require('../src/recheck');
    Object.assign(ctx.cfg, { owner: 'o', project: 4, projectId: 'P', fields: {}, assignee: 'alice' });
    ctx.setNow(Date.parse('2026-12-23T00:00:00Z')); // 2026-12-23 9:00 JST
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
    const { cfg, deps, calls, io, state, wt } = recheckSetup();
    const { summary } = await LT.runBuiltinTask('recheck', cfg, state, log, deps);
    assert.deepEqual(calls.filter((c) => c[0] === 'runPhase'), [['runPhase', 'autopilot-recheck-4266', 'autopilot-recheck', 'recheck']]);
    assert.match(fs.readFileSync(path.join(wt, 'tmp/autopilot-recheck-4266.md'), 'utf8'), /直った tar を同梱した npm/);
    assert.deepEqual(io.map((x) => x.slice(0, 2)), [['search', 'autopilot-recheck'], ['comments', 4266], ['comment', 4266]]);
    assert.match(io[2][2], /^<!-- autopilot-recheck at=2026-12-26 from=2026-12-23 attempt=1 state=waiting -->/);
    assert.match(summary, /#4266 まだ（次は 2026-12-26）/);
});

test('確かめ直し: 進められるなら Sprint Backlog に戻す', async () => {
    const { cfg, deps, io, state } = recheckSetup({ outcome: 'ready' });
    await LT.runBuiltinTask('recheck', cfg, state, log, deps);
    assert.deepEqual(io.slice(2).map((x) => x.slice(0, 3)), [
        ['comment', 4266, io[2][2]],
        ['intents', 'I4266', ['Status=Sprint Backlog', 'AI Status=null']],
    ]);
});

test('確かめ直し: 開いた PR がある Issue は、進められるとき Blocked（AI Status 空）に戻す（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'ready', pr: 4320 });
    const { summary } = await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(ctx.prLookups, [4266]);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'intents'), ['intents', 'I4266', ['Status=Blocked', 'AI Status=null']]);
    assert.match(ctx.io.find((x) => x[0] === 'comment')[2], /PR #4320/);
    assert.match(summary, /#4266 進められる（PR #4320 の続きへ）/);
});

test('確かめ直し: まだのときは PR を調べない（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'not-yet', pr: 4320 });
    await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(ctx.prLookups, []);
});

test('確かめ直し: PR を調べられなければ書かずに次の回へ回す（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'ready', prError: 'rate limit' });
    const { summary } = await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.io.some((x) => x[0] === 'comment' || x[0] === 'intents'));
    assert.match(summary, /#4266 確かめられなかった/);
});

test('確かめ直し: 確かめられなければ 🙋 を付け、Icebox なら Backlog へ移す', async () => {
    const { cfg, deps, io, state } = recheckSetup({ outcome: 'unknown' });
    await LT.runBuiltinTask('recheck', cfg, state, log, deps);
    assert.deepEqual(io.slice(2).map((x) => x[0]), ['comment', 'labels', 'intents']); // 🙋 を先に付けてから動かす
    assert.deepEqual(io.find((x) => x[0] === 'intents'), ['intents', 'I4266', ['Status=Backlog', 'AI Status=null']]);
    assert.deepEqual(io.find((x) => x[0] === 'labels'), ['labels', 4266, ['🙋 HITL']]);
});

test('確かめ直し: 開いた PR がある Issue を人間に返すときは、Issue と PR の両方に 🙋 を付けてから Blocked へ移す（#4313）', async () => {
    const ctx = recheckSetup({ outcome: 'unknown', pr: 4320 });
    await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(ctx.io.slice(2).map((x) => x.slice(0, 2)), [['comment', 4266], ['labels', 4266], ['labels', 4320], ['intents', 'I4266']]);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'labels' && x[3] === 'pr'), ['labels', 4320, ['🙋 HITL'], 'pr']);
    assert.deepEqual(ctx.io.find((x) => x[0] === 'intents'), ['intents', 'I4266', ['Status=Blocked', 'AI Status=null']]);
});

test('確かめ直し: Bot の目印の次の日がまだ来ていなければ worker を起こさない', async () => {
    const ctx = recheckSetup();
    ctx.comments.push({ body: ctx.R.recheckMarker({ at: '2026-12-26', from: '2026-12-23', attempt: 1, state: 'waiting' }), user: ctx.bot });
    const { summary } = await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.calls.some((c) => c[0] === 'runPhase'));
    assert.ok(!ctx.io.some((x) => x[0] === 'comment'));
    assert.match(summary, /来た Issue は無い/);
});

test('確かめ直し: 書き手を信用できない Issue は worker に渡さない', async () => {
    const ctx = recheckSetup();
    ctx.deps.io.getIssueAuthorship = async () => ({ author: { login: 'stranger', type: 'User' }, edits: [] });
    ctx.deps.io.resolvePermissions = async () => ({ stranger: 'read' });
    await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.calls.some((c) => c[0] === 'runPhase'));
    assert.ok(!ctx.io.some((x) => x[0] === 'comment'));
});

test('確かめ直し: worker が続けて失敗したら 3 回目で人間に返す', async () => {
    const ctx = recheckSetup();
    ctx.deps.runPhase = async () => ({ ok: false, reason: 'usage limit' });
    const run = () => LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    await run();
    const { summary } = await run();
    assert.ok(!ctx.io.some((x) => x[0] === 'comment'));
    assert.match(summary, /#4266 確かめられなかった/);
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
        editLabels: async (_r, n, t, diff) => { did.push(['labels', n, diff.add.join(','), t]); },
        listIssueComments: async () => [],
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
    // PR ができたら、address-review が 🙋 を外したときに動ける形（Review・🙋）に渡す（#5055）
    assert.deepEqual(did.slice(-4), [
        ['labels', 501, '🙋 HITL', 'issue'], ['labels', 88, '🙋 HITL', 'pr'],
        ['comment', 88, '<!-- autopilot-learnings-reason-request issue=501 -->'], // 渡し忘れの学び（b）の理由を頼む
        ['intents', 'ITEM', 'Status=Review,AI Status=null'],
    ]);
    const rm = calls.filter((c) => c[0] === 'autopilot-worktree' && c[1] === 'remove');
    assert.deepEqual(rm, [['autopilot-worktree', 'remove', LT.readPrRecord(root).key]], 'address-review が同じブランチを取り出せるよう、PR を作った worktree を片づける（ブランチは残す）');

    // マージで、捨てた学びも含めて片づける
    deps.project = { readToken: async () => 'r', getPrMergeStatus: async () => ({ state: 'closed', merged: true }) };
    await LT.checkLearningsPr(cfg, state, log, deps);
    assert.equal(LT.listLearnings(root).length, 0);
    assert.equal(LT.readReviewRecord(root), null);
});

test('学びの PR の引き渡し（#5055）: 頼みは 1 回だけ。途中で失敗したら、PR を確かめるときに続きをする', async () => {
    const { root, cfg, deps } = setup();
    Object.assign(cfg, { owner: 'o', project: 4, projectId: 'P', fields: {} });
    LT.addLearning(root, { kind: 'intent', areas: ['autopilot'], text: 'A' }, cfg.now(), 'a');
    const id = LT.listLearnings(root)[0].id;
    const review = { issue: 7, ids: [id], key: 'learnings-review-7', stage: 'pr', round: 1, url: 'https://claude.ai/artifact/a',
        agreed: [], rejected: [{ row: 'L1', learningId: id, answer: 'drop', text: 'A', note: '', gap: '' }] };
    fs.writeFileSync(path.join(root, 'tmp/autopilot-learnings/.review.json'), JSON.stringify(review));
    const comments = [];
    const intents = [];
    let broken = true;
    deps.io = {
        botToken: async () => 'bot', readToken: async () => 'r', getIssueMeta: async () => ({ state: 'OPEN' }),
        editLabels: async () => {}, addIssue: async () => 'ITEM',
        listIssueComments: async () => comments,
        postIssueComment: async (_r, n, body) => { comments.push({ id: 1, body, user: BOT }); },
        applyIntents: async (_c, _i, list) => { if (broken) throw new Error('boom'); intents.push(list.map((x) => x.value)); },
    };
    deps.result = { issue: 0, phase: 'learnings', signal: 'done', summary: 's', hitl: false, pr: 90 };
    const state = {};
    await LT.continueLearningsReview(cfg, state, log, deps);
    assert.equal(LT.readPrRecord(root).number, 90, '引き渡しに失敗しても、作った PR は覚えておく');
    assert.equal(LT.readPrRecord(root).handedOff, false);
    assert.match(LT.learningsResponse(cfg, state).error, /boom/);
    assert.equal(comments.length, 1);
    broken = false;
    deps.project = { readToken: async () => 'r', getPrMergeStatus: async () => ({ state: 'open', merged: false, base: 'develop', files: ['docs/adr/0014-x.ja.md'], checkRuns: [] }) };
    await LT.checkLearningsPr(cfg, state, log, deps);
    assert.deepEqual(intents, [['Review', null]]);
    assert.equal(comments.length, 1, '理由は 2 回頼まない');
    assert.equal(LT.readPrRecord(root).handedOff, true);
    await LT.checkLearningsPr(cfg, state, log, deps);
    assert.equal(intents.length, 1, '渡し終えたら、確かめるだけで何も書かない');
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

test('組みこみ: weekly-x-post は、軽い worker に文案を書かせ、その週の人間待ちの Issue を 1 度だけ作る', async () => {
    const c = builtinSetup();
    c.setNow(Date.parse('2026-12-21T00:00:00Z')); // 月曜 9:00 JST
    c.deps.io.listMergedPullRequests = async (repo, q, token) => {
        c.io.push(['prs', q.base, q.from, q.to, token]);
        return [
            { number: 4490, title: 'feat(lessons): レッスンを足す', url: 'u', mergedAt: 'm',
                files: [{ path: 'packages/scratch-gui/src/lib/lessons/a.js', changeType: 'ADDED' }] },
            { number: 4491, title: 'chore(autopilot): x', url: 'u', mergedAt: 'm',
                files: [{ path: 'tools/autopilot/src/a.js', changeType: 'MODIFIED' }] },
        ];
    };
    const text = '今週のスモウルビー：新しいレッスンを試せるようになりました。';
    c.deps.result = { issue: 0, phase: 'weekly-x-post', signal: 'done', summary: 's', hitl: false,
        weeklyXPost: { outcome: 'post', text, path: '/', pr: 4490 } };
    // 前の週の Issue（閉じてある）は、記録が無くても Issue の一覧から見つけて worker に渡す
    const W = require('../src/weekly-x-post');
    const search = c.deps.io.searchIssuesByTitle;
    c.deps.io.searchIssuesByTitle = async (...a) => [...await search(...a),
        { number: 90, state: 'closed', title: W.weeklyXPostTitle('2026-12-14'), firstLine: W.weeklyXPostMarker('2026-12-14'), user: BOT }];
    await c.run('weekly-x-post');
    assert.deepEqual(c.calls.filter((x) => x[0] === 'runPhase'),
        [['runPhase', 'autopilot-weekly-x-post', 'autopilot-weekly-x-post', 'weekly-x-post']]);
    const given = fs.readFileSync(path.join(c.wt, 'tmp/autopilot-weekly-x-post.md'), 'utf8');
    assert.match(given, /- #4490 /);
    assert.match(given, /- #90（2026-12-14）/);
    assert.deepEqual(c.io, [
        ['prs', 'develop', '2026-12-14T00:00:00+09:00', '2026-12-20T23:59:59+09:00', 'read'],
        ['create', 100, 'chore(sns): 今週のスモウルビー（2026-12-21）', ['🙋 HITL'], ['alice']],
        ['addIssue', 100],
        ['intents', 'ITEM', ['Status=Backlog', 'Kind=Issue']],
    ]);
    assert.match(c.issues[0].body, /^<!-- autopilot-weekly-x-post week=2026-12-21 -->/);
    assert.ok(c.issues[0].body.includes(text));
    assert.match(c.issues[0].body, /- #4490 /);
    assert.ok(!/#4491/.test(c.issues[0].body));
    // 同じ週にもう一度動いても作らない（投稿して閉じたあとも）
    c.io.length = 0;
    Object.assign(c.issues[0], { state: 'closed', labels: [] });
    await c.run('weekly-x-post');
    assert.deepEqual(c.io, []);
});

test('組みこみ: weekly-x-post は先週の PR を取れなくても、決まった文案で Issue を作る（週 1 回なので逃さない）', async () => {
    const c = builtinSetup();
    c.setNow(Date.parse('2026-12-21T00:00:00Z'));
    const fail = async () => { throw new Error('rate limited'); };
    Object.assign(c.deps.io, { listOpenIssuesByLabel: fail, searchIssuesByTitle: fail, listMergedPullRequests: fail });
    await c.run('weekly-x-post');
    assert.equal(c.issues.length, 1);
    assert.match(c.issues[0].body, /先週の PR を取れませんでした/);
    assert.match(c.issues[0].body, /```text\n今週のスモウルビー：/);
    assert.ok(c.lines.some((l) => /PR を取れませんでした/.test(l)), c.lines.join('\n'));
});

test('組みこみ: weekly-x-post は、worker が落ちた・決まりに合わない文案を返したら決まった文案で作り、紹介するものが無ければ休む', async () => {
    const run = async ({ result, workerOk = true, files }) => {
        const c = builtinSetup();
        c.setNow(Date.parse('2026-12-21T00:00:00Z'));
        let workers = 0;
        c.deps.runWeeklyXPostWorker = async () => { workers += 1; return workerOk ? { ok: true, result } : { ok: false, reason: 'timeout' }; };
        c.deps.io.listMergedPullRequests = async () => [{ number: 1, title: 'x', files: [{ path: files, changeType: 'MODIFIED' }] }];
        const r = await c.run('weekly-x-post');
        return { bodies: c.issues.map((i) => i.body), workers, r };
    };
    const lesson = 'packages/scratch-gui/src/lib/lessons/a.js';
    const res = (weeklyXPost) => ({ issue: 0, phase: 'weekly-x-post', signal: 'done', summary: 's', hitl: false, weeklyXPost });

    let r = await run({ workerOk: false, files: lesson });
    assert.match(r.bodies[0], /決まった文案/);
    r = await run({ result: res({ outcome: 'post', text: 'Scratch', path: '/', pr: 1 }), files: lesson });
    assert.match(r.bodies[0], /決まった文案/);

    r = await run({ result: res({ outcome: 'skip', reason: '内部の整理だけ' }), files: lesson });
    assert.deepEqual(r.bodies, []);
    assert.equal(r.r.signal, 'done');
    assert.match(r.r.summary, /休む/);

    r = await run({ files: 'tools/autopilot/src/a.js' });
    assert.deepEqual([r.bodies, r.workers], [[], 0], '使う人に見える PR が無ければ worker も起こさない');
});

test('確かめ直し: 確かめ直しを待つ Issue と次の日を控え、/tasks で返す（#4299。控えはメモリだけ・#4646）', async () => {
    const ctx = recheckSetup();
    ctx.deps.io.searchOpenIssuesByText = async () => [
        { number: 4266, title: 'tar', body: 'autopilot-recheck: 2026-12-23\nautopilot-recheck-what: npm' },
        { number: 4269, title: '先のもの', body: 'autopilot-recheck: 2027-01-10' },
    ];
    ctx.state.itemsCache.items.push({ issue: 4269, itemId: 'I4269', status: 'Backlog', assignees: ['alice'] });
    await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.deepEqual(LT.tasksResponse(ctx.cfg, ctx.state).rechecks, [
        { issue: 4266, title: 'tar', status: 'Icebox', at: '2026-12-26', attempt: 1, what: 'npm' },
        { issue: 4269, title: '先のもの', status: 'Backlog', at: '2027-01-10', attempt: 0, what: null },
    ]);
    assert.deepEqual(Object.keys(LT.tasksResponse(ctx.cfg, ctx.state)).sort(), ['issues', 'issuesReady', 'rechecks']);
});

test('確かめ直し: Kind=Task の Issue は確かめず、Status も書かない（#4642）', async () => {
    const ctx = recheckSetup({ outcome: 'ready' });
    ctx.state.itemsCache.items[0].kind = 'Task';
    await LT.runBuiltinTask('recheck', ctx.cfg, ctx.state, log, ctx.deps);
    assert.ok(!ctx.calls.some((c) => c[0] === 'runPhase'));
    assert.ok(!ctx.io.some((x) => x[0] === 'comment' || x[0] === 'intents'));
});
