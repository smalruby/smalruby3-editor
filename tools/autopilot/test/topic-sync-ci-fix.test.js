'use strict';
/** topic-sync-ci-fix.test.js — develop の取りこみを重い作業として待たせる・CI の失敗を AI が 2 回まで直す（#5086） */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ep = require('../src/epic-pr');
const em = require('../src/epic-merge');
const scheduler = require('../src/scheduler');
const daemon = require('../src/daemon');

const cfg = { repo: 'o/r', now: () => Date.parse('2026-12-26T01:00:00Z'), concurrency: 6 };
const quiet = () => {};
const TOPIC = 'topic/koshien-3138';
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const check = (name, conclusion) => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion });
const running = (name) => ({ __typename: 'CheckRun', name, status: 'IN_PROGRESS' });
const failing = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [check('unit', 'FAILURE')] };
const roomy = () => ({ memAvailableMb: 6000, load1: 0.5, cpus: 5 });

test('コンフリクトの解消は重い作業に数える（本文の言葉では軽くならない）', () => {
    const content = scheduler.analyzeContent('docs(autopilot): tools/autopilot の docs', '');
    assert.equal(scheduler.estimateWeight({ phase: 'resolve-conflict', content }).weight, 'heavy');
});

test('conflictCapacity: 重いものの上限・空きメモリ・負荷で断り、同じ巡回で始めた分のメモリを見込む', () => {
    const make = (n, resources) => daemon.conflictCapacity(cfg, {
        // 前のフェーズの軽い重さが残っていても、解消中は重いと数える
        running: new Map(Array.from({ length: n }, (_, i) => [i + 1, { phase: 'resolve-conflict' }])),
        weights: new Map([[1, 'light'], [2, 'light']]),
    }, 'sync', { readResources: () => resources });
    assert.equal(make(0, roomy())(), true);
    assert.equal(make(2, roomy())(), false);
    assert.equal(make(0, { memAvailableMb: 1500, load1: 0.5, cpus: 5 })(), false);
    assert.equal(make(0, { memAvailableMb: 6000, load1: 6, cpus: 5 })(), false);
    const tight = make(0, { memAvailableMb: 3000, load1: 0.5, cpus: 5 });
    assert.deepEqual([tight(), tight()], [true, false]);
});

test('待っている取りこみがあれば、重い枠を 1 つ残す（実装に先を越され続けない）', () => {
    const state = { running: new Map([[9, { phase: 'implement' }], [8, { phase: 'implement' }]]) };
    const cap = daemon.conflictCapacity(cfg, state, 'sync', { readResources: roomy });
    assert.equal(cap(), false);
    state.running.delete(8);
    const limits = scheduler.resolveSchedulerLimits();
    const item = [{ issue: 1, phase: 'implement', title: 'x' }];
    const plan = () => daemon.planDispatch(item, new Map(), [], limits, cfg, state, quiet, { readResources: roomy });
    assert.deepEqual(plan(), []);
    // 待ちが無くなれば（次の巡回で作り直す）、もとの上限に戻る
    daemon.conflictCapacity(cfg, state, 'sync', { readResources: roomy });
    assert.deepEqual(plan().map((i) => i.issue), [1]);
});

test('topicSyncPlan: CI の失敗は 2 回まで fix。結果が出そろうまで待つ。渡したあとは直さない', () => {
    assert.equal(ep.topicSyncPlan({ syncPr: failing, fixes: 0 }).action, 'fix');
    assert.equal(ep.topicSyncPlan({ syncPr: failing, fixes: 1 }).action, 'fix');
    assert.equal(ep.topicSyncPlan({ syncPr: failing, fixes: 2 }).action, 'hitl');
    const partial = { ...failing, statusCheckRollup: [...failing.statusCheckRollup, running('lint')] };
    assert.equal(ep.topicSyncPlan({ syncPr: partial, fixes: 0 }).action, 'wait');
});

test('countTopicSyncFixes: Bot の目印だけを数える', () => {
    const body = ep.topicSyncFixMarker(5070, 1);
    assert.equal(ep.countTopicSyncFixes([{ body, user: BOT }, { body, user: { login: 'x', type: 'User' } },
        { body: ep.topicSyncFixMarker(1, 1), user: BOT }], 5070), 1);
});

function applyDeps(over = {}) {
    const calls = { fixes: [], posts: [] };
    return { calls, deps: {
        token: 'b', readToken: 'r', hasCapacity: () => true, getPrMergeFacts: async () => failing,
        listIssueComments: async () => [], postIssueComment: async (r, n, body) => calls.posts.push({ n, body }),
        startFix: (t) => calls.fixes.push(t), ...over,
    } };
}
const tracked = (over = {}) => ({ running: new Map(), topicSyncs: { 3138: { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 5070, ...over } } });

test('applyEpicTopicSync: CI が落ちたら直す worker を始め、空きが無ければ追跡を残して待つ', async () => {
    const a = applyDeps();
    const s1 = tracked();
    await em.applyEpicTopicSync([], cfg, s1, quiet, a.deps);
    assert.deepEqual(a.calls.fixes, [{ epic: 3138, topic: TOPIC, base: 'develop', syncPr: 5070, fixes: 0, fixNotes: [] }]);
    assert.equal(s1.topicSyncs[3138].running, true);
    const b = applyDeps({ hasCapacity: () => false });
    const s2 = tracked();
    await em.applyEpicTopicSync([], cfg, s2, quiet, b.deps);
    assert.deepEqual([b.calls.fixes.length, s2.topicSyncs[3138].syncPr, !!s2.topicSyncs[3138].running], [0, 5070, false]);
});

test('applyEpicTopicSync: 1 つ落ちてもほかのチェックが走っているあいだは、人間に渡さずに待ち、そろったら直し始める', async () => {
    let facts = { ...failing, statusCheckRollup: [check('lint', 'FAILURE'), running('unit')] };
    const a = applyDeps({ getPrMergeFacts: async () => facts });
    const s = tracked();
    await em.applyEpicTopicSync([], cfg, s, quiet, a.deps);
    assert.deepEqual([a.calls.fixes.length, a.calls.posts.length, !!s.topicSyncs[3138].handedOff], [0, 0, false]);
    facts = failing;
    await em.applyEpicTopicSync([], cfg, s, quiet, a.deps);
    assert.deepEqual([a.calls.fixes.length, a.calls.posts.length], [1, 0]);
});

test('applyEpicTopicSync: 再起動しても回数を PR の目印から数え、2 回済みなら分かったことを添えて渡す', async () => {
    const a = applyDeps({ listIssueComments: async (r, n) => (n === 5070
        ? [1, 2].map((k) => ({ body: ep.topicSyncFixMarker(5070, k), user: BOT })) : []) });
    await em.applyEpicTopicSync([], cfg, tracked({ fixNotes: ['期待値が違う'] }), quiet, a.deps);
    assert.equal(a.calls.fixes.length, 0);
    assert.equal(a.calls.posts[0].n, 3138);
    assert.match(a.calls.posts[0].body, /期待値が違う/);
});

test('applyEpicTopicSync: 人間に渡した PR は、再起動しても AI が直し始めない', async () => {
    const a = applyDeps({ listIssueComments: async (r, n) => (n === 3138
        ? [{ body: ep.topicSyncHandoffMarker(5070, 'ci'), user: BOT }] : []) });
    const s = tracked();
    await em.applyEpicTopicSync([], cfg, s, quiet, a.deps);
    assert.deepEqual([a.calls.fixes.length, a.calls.posts.length, s.topicSyncs[3138].handedOff], [0, 0, true]);
});

function fixDeps(result, { heads = ['aaa', 'bbb'], ...over } = {}) {
    const calls = { exec: [], posts: [], resolver: null };
    let n = 0;
    return { calls, deps: {
        token: 'b', readToken: 'r', worktreeBin: 'wt', botGitBin: 'bot-git', abortMerge: async () => 'none',
        followBaseBranch: async () => ({ status: 'current' }), deliverCiFailures: async () => '/wt/tmp/ci.md',
        postIssueComment: async (r, num, body) => calls.posts.push({ num, body }),
        runConflictResolver: async (p) => { calls.resolver = p; return result; },
        execFileP: async (bin, args) => {
            calls.exec.push([bin, ...args].join(' '));
            if (args[0] === 'path') return { stdout: '/wt\n' };
            if (args[0] === 'rev-parse') return { stdout: `${heads[Math.min(n++, heads.length - 1)]}\n` };
            return { stdout: '' };
        }, ...over,
    } };
}
const target = { epic: 3138, topic: TOPIC, base: 'develop', syncPr: 5070, fixes: 0, fixNotes: [] };

test('runTopicSyncFix: 回数の目印を先に書き、CI のまとめを渡して直させ、push して CI を待つ', async () => {
    const { calls, deps } = fixDeps({ ok: true, summary: '期待値を直した' });
    const state = { running: new Map(), topicSyncs: {} };
    await em.runTopicSyncFix(target, cfg, state, quiet, deps);
    assert.equal(calls.posts[0].num, 5070);
    assert.ok(calls.posts[0].body.includes(ep.topicSyncFixMarker(5070, 1)));
    assert.deepEqual(calls.resolver.ciFix, { pr: 5070, file: '/wt/tmp/ci.md' });
    assert.ok(calls.exec.some((c) => c.startsWith('bot-git push origin HEAD:refs/heads/')));
    assert.deepEqual([state.topicSyncs[3138].fixes, state.topicSyncs[3138].fixNotes], [1, ['期待値を直した']]);
    assert.equal(state.running.size, 0);
});

test('runTopicSyncFix: 直せなければ手元を戻し、残りの回数を使わずに理由を持って人間へ', async () => {
    const { calls, deps } = fixDeps({ ok: false, reason: '3 ファイルのテストを流してよいか' });
    const state = { running: new Map(), topicSyncs: {} };
    await em.runTopicSyncFix(target, cfg, state, quiet, deps);
    assert.ok(calls.exec.includes('git reset --hard aaa'));
    assert.ok(!calls.exec.some((c) => c.includes('push')));
    assert.equal(ep.topicSyncPlan({ syncPr: failing, fixes: state.topicSyncs[3138].fixes }).action, 'hitl');
    assert.match(state.topicSyncs[3138].fixNotes[0], /流してよいか/);
});

test('runTopicSyncFix: 目印を書けなければ始めず、次の巡回でやり直す', async () => {
    const { calls, deps } = fixDeps({ ok: true }, { postIssueComment: async () => { throw new Error('502'); } });
    const state = { running: new Map(), topicSyncs: {} };
    await em.runTopicSyncFix(target, cfg, state, quiet, deps);
    assert.equal(calls.resolver, null);
    assert.deepEqual([state.topicSyncs[3138].fixes, state.running.size], [0, 0]);
});

test('runConflictResolver: CI の直しでは base の取りこみを見ず、未コミットの変更が残れば失敗にする', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-cifix-'));
    const run = (dirty) => {
        let env;
        return daemon.runConflictResolver({
            issue: 1, cwd, baseBranch: 'develop', baseRef: 'origin/develop', files: [], pr: null, cfg: { ...cfg, project: 4 }, log: quiet,
            ciFix: { pr: 5070, file: '/x.md' },
            deps: {
                workerCommand: () => ({ command: 'c', promptDir: 'p' }),
                runPhase: async (o) => { env = o.env; return { ok: true }; },
                readResultFile: () => ({ ok: true, result: { signal: 'done', summary: 's' } }),
                execFileP: async (bin, args) => {
                    if (args.includes('MERGE_HEAD') || args.includes('--is-ancestor')) throw new Error('no');
                    return { stdout: args[0] === 'status' && dirty ? ' M a.js\n' : '' };
                },
            },
        }).then((r) => ({ r, env }));
    };
    const clean = await run(false);
    assert.equal(clean.r.ok, true);
    assert.deepEqual([clean.env.AUTOPILOT_CONFLICT_MODE, clean.env.AUTOPILOT_CI_FAILURES_FILE, clean.env.AUTOPILOT_SYNC_PR, clean.env.AUTOPILOT_PR],
        ['ci-fix', '/x.md', '5070', '']);
    assert.match((await run(true)).r.reason, /コミット/);
});

test('#6276 runTopicSyncFix: 設計に戻したので止めたときは、直した回数に数えない', async () => {
    const { calls, deps } = fixDeps({ ok: false, stopped: true, reason: 'x' }, { stoppedByReturn: () => true });
    const state = { running: new Map(), topicSyncs: {} };
    await em.runTopicSyncFix(target, cfg, state, quiet, deps);
    assert.ok(calls.exec.includes('git reset --hard aaa'));
    assert.deepEqual([state.topicSyncs[3138].fixes, state.topicSyncs[3138].fixNotes], [0, []]);
});
