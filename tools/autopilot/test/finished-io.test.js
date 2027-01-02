'use strict';
/** finished-io.test.js — マージから本番に出るまでの追いかけと、「見た日」の置き場（#6031）。GitHub の I/O は差し替える。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { trackFinished, loadFinished, noteMergedEpic, finishedSeenOnce } = require('../src/finished-io');
const { refreshBoardAndProjectTrackers, boardResponse } = require('../src/daemon');
const { finishEpicMerge } = require('../src/release-check-http');
const project = require('../src/project');

const T = Date.parse('2027-01-01T03:00:00Z');
const HOUR = 3_600_000;
const iso = (t) => new Date(t).toISOString();
const item = (issue, o = {}) => ({ issue, itemId: 'I' + issue, title: `題 ${issue}`, status: 'Close', kind: 'Issue', labels: [], assignees: ['me'], contentState: 'closed', closedAt: iso(T), ...o });
const siteJobs = (upload) => [{ name: 'build-and-deploy', conclusion: 'success', completed_at: iso(T + HOUR), steps: [{ name: 'Upload to the S3 site bucket', conclusion: upload }] }];
function world(o = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finished-'));
    const env = { AUTOPILOT_STATE_DIR: dir };
    const w = {
        calls: [], logs: [], now: T, items: [item(1)], runs: [], jobs: {}, files: ['packages/a.js'], merged: { 90: { sha: 'aaa', mergedAt: T - 60_000 } },
        enrich: { 1: { prs: [{ number: 90, state: 'MERGED', base: 'develop' }], parent: null } }, contains: true, ...o,
    };
    const cfg = { repo: 'o/r', assignee: 'me', repoRoot: path.join(__dirname, '..', '..', '..'), now: () => w.now };
    w.cfg = cfg; w.env = env;
    w.state = { finished: loadFinished({ env }), itemsCache: {} };
    const call = (name, fn) => async (...a) => { w.calls.push(name); return fn(...a); };
    w.deps = {
        env, token: 't',
        getBoardEnrichment: call('enrich', async () => w.enrich), listHeadPrs: call('head', async () => w.headPrs || []),
        getMergedPr: call('pr', async (r, n) => (w.merged[n] ? { changedFiles: w.files.length, ...w.merged[n] } : null)),
        listPrFiles: call('files', async () => w.files),
        listDeployRuns: call('runs', async () => w.runs), listRunJobs: call('jobs', async (r, id) => w.jobs[id]), isCommitIn: call('in', async () => w.contains),
        siteFileTest: async () => (f) => !f.startsWith('docs/') && !f.startsWith('infra/'),
    };
    w.track = async () => { w.state.itemsCache.items = w.items; w.calls.length = 0; await trackFinished(cfg, w.state, (m) => w.logs.push(m), w.deps); return w.state.finished.items[1]; };
    return w;
}
const failJobs = (name = 'build-and-deploy', conclusion = 'failure') => [{ name, conclusion, completed_at: iso(T + HOUR), steps: [] }];
const shown = (w) => boardResponse(w.cfg, { ...w.state, running: new Map() }).finished[0];
const run = (id, o = {}) => ({ id, attempt: 1, sha: 'bbb', event: 'push', status: 'completed', createdAt: T, ...o });

test('マージ → 本番待ち → 授業の時間の run では変わらない → 上げた run で済み（M6・M14）', async () => {
    const w = world();
    assert.strictEqual((await w.track()).doneAt, null);
    w.runs = [run(1)]; w.jobs[1] = siteJobs('skipped');
    assert.strictEqual((await w.track()).doneAt, null);
    w.runs = [run(2, { event: 'schedule' }), run(1)]; w.jobs[2] = siteJobs('success');
    assert.strictEqual((await w.track()).doneAt, T + HOUR);
    // 読んだ run・PR は読み直さず、済んだら何も読まない
    assert.deepStrictEqual(w.calls, ['runs', 'jobs', 'in']);
    await w.track();
    assert.deepStrictEqual(w.calls, []);
});

test('マージした commit が入っていない run では、済みにしない', async () => {
    const w = world({ runs: [run(1)], jobs: { 1: siteJobs('success') }, contains: false });
    assert.strictEqual((await w.track()).doneAt, null);
});

test('本番へ出ない変更は、マージしたらすぐ済み。デプロイは読まない', async () => {
    const w = world({ files: ['docs/a.md'] });
    assert.strictEqual((await w.track()).doneAt, T - 60_000);
    assert.ok(!w.calls.includes('runs'));
});

test('マージせずに閉じたもの・EPIC の子は載せず、次からは読まない（D9・D10）', async () => {
    const w = world({ enrich: { 1: { prs: [{ number: 90, state: 'CLOSED' }], parent: null } } });
    assert.strictEqual(await w.track(), undefined);
    await w.track();
    assert.deepStrictEqual(w.calls, []);
    const kid = world({ enrich: { 1: { prs: [{ number: 90, state: 'MERGED' }], parent: { number: 50 } } } });
    assert.strictEqual(await kid.track(), undefined);
});

test('読めなかったときは、前の中身を残して、次にまた見る（D26）', async () => {
    const w = world({ runs: [run(1)], jobs: { 1: siteJobs('success') } });
    const runs = w.deps.listDeployRuns;
    w.deps.listDeployRuns = async () => { throw new Error('HTTP 502'); };
    assert.strictEqual((await w.track()).doneAt, null);
    w.deps.listDeployRuns = runs;
    assert.strictEqual((await w.track()).doneAt, T + HOUR);
    const pr = world();
    const ok = pr.deps.getMergedPr;
    pr.deps.getMergedPr = async () => { throw new Error('HTTP 502'); };
    // PR の中身を読めないあいだも、待っているものとして残す
    assert.deepStrictEqual([(await pr.track()).sha, pr.state.finished.items[1].doneAt], [null, null]);
    pr.deps.getMergedPr = ok;
    assert.strictEqual((await pr.track()).sha, 'aaa');
});

test('再起動しても、済みの表示と「見た日」が残る', async () => {
    const w = world({ files: ['docs/a.md'] });
    await w.track();
    assert.strictEqual(finishedSeenOnce({ cfg: w.cfg, state: w.state, log: () => {}, env: w.env }, { issues: '1', date: '2027-01-01' }).status, 200);
    const again = loadFinished({ env: w.env });
    assert.deepStrictEqual([again.items[1].seenOn, again.items[1].doneAt, again.first], ['2027-01-01', T - 60_000, false]);
    assert.strictEqual(finishedSeenOnce({ cfg: w.cfg, state: w.state, log: () => {}, env: w.env }, { issues: 'x', date: '2027-01-01' }).status, 400);
    fs.writeFileSync(path.join(w.env.AUTOPILOT_STATE_DIR, 'finished.json'), '{broken');
    assert.deepStrictEqual(loadFinished({ env: w.env }).items, {});
});

test('EPIC を閉じたら、次の読み直しを待たずに、本番待ちとして載る', async () => {
    const w = world({ items: [] });
    const it = { issue: 1, title: '題 1', kind: 'EPIC', labels: [], hitl: false };
    const io = { closeIssue: async () => {}, applyIntents: async () => {}, editLabels: async () => {}, readToken: async () => 'r', listIssueComments: async () => [], env: w.env };
    await finishEpicMerge({ cfg: w.cfg, state: w.state, log: () => {} }, it, io, 't', 90);
    assert.deepStrictEqual([w.state.finished.items[1].size, w.state.finished.items[1].pr, w.state.finished.items[1].doneAt], ['epic', 90, null]);
    w.items = [item(1, { kind: 'EPIC' })];
    assert.strictEqual((await w.track()).sha, 'aaa');
    // 閉じられなかったときは載せない
    const bad = world();
    await finishEpicMerge({ cfg: bad.cfg, state: bad.state, log: () => {} }, { ...it }, { ...io, closeIssue: async () => { throw new Error('x'); } }, 't', 90);
    assert.deepStrictEqual(bad.state.finished.items, {});
    noteMergedEpic({}, it, 90, T); // 置き場が無くても落ちない
});

test('人間が自分で閉じた EPIC は、覚えた topic → develop の PR で見つける', async () => {
    const w = world({ items: [item(1, { kind: 'EPIC' })], enrich: { 1: { prs: [], parent: null } } });
    w.state.epicTopicPrs = { 1: { pr: 90, topic: 't' } };
    assert.strictEqual((await w.track()).pr, 90);
});

test('板の読み直しのあとに追いかけ、GET /board に載る', async () => {
    const w = world({ files: ['docs/a.md'] });
    const state = { ...w.state, running: new Map() };
    const cfg = { ...w.cfg, owner: 'o', project: 4, statusOrder: [] };
    await refreshBoardAndProjectTrackers(cfg, state, () => {}, { token: 't', forceFetch: true, listItems: async () => w.items, getBoardEnrichment: async () => ({}),
        listHeadPrs: async () => [], noTickAfterEntry: true, finished: w.deps });
    assert.deepStrictEqual(boardResponse(cfg, state).finished.map((x) => [x.issue, x.toProd, x.doneAt]), [[1, false, T - 60_000]]);
});

test('project: 読む口は REST の単発で、要る所だけを受ける', async () => {
    const seen = [];
    const gh = (out) => async (args, o) => { seen.push([args.join(' '), o.caller]); return out; };
    assert.deepStrictEqual(await project.getMergedPr('o/r', 9, 't', { gh: gh('{"merged_at":"2027-01-01T00:00:00Z","merge_commit_sha":"abc","changed_files":2}') }),
        { sha: 'abc', mergedAt: Date.parse('2027-01-01T00:00:00Z'), changedFiles: 2 });
    assert.strictEqual(await project.getMergedPr('o/r', 9, 't', { gh: gh('{"merged_at":null}') }), null);
    assert.deepStrictEqual(await project.listPrFiles('o/r', 9, 't', { gh: gh('a.js\nb.js\n') }), ['a.js', 'b.js']);
    const r = await project.listDeployRuns('o/r', 'ci-cd.yml', 't', { gh: gh('[{"id":1,"attempt":1,"sha":"a","event":"push","status":"completed","createdAt":"2027-01-01T00:00:00Z"}]') });
    assert.strictEqual(r[0].createdAt, Date.parse('2027-01-01T00:00:00Z'));
    assert.strictEqual(await project.isCommitIn('o/r', 'a', 'b', 't', { gh: gh('ahead\n') }), true);
    assert.strictEqual(await project.isCommitIn('o/r', 'a', 'b', 't', { gh: gh('diverged\n') }), false);
    assert.ok(seen.every(([a, c]) => a.startsWith('api ') && !a.includes('graphql') && c));
});

test('P1・P2・D39: 失敗 → 取り消し・飛ばしでは失敗のまま → 出たら済みになり、失敗は消える', async () => {
    const w = world({ runs: [run(1)], jobs: { 1: failJobs(), 2: failJobs('build-and-deploy', 'cancelled'), 3: siteJobs('skipped'), 4: siteJobs('success') } });
    await w.track();
    const failed = [{ where: 'site', projects: [], url: 'https://github.com/o/r/actions/runs/1' }];
    assert.deepStrictEqual(shown(w).failed, failed);
    w.runs = [run(3), run(2), run(1)];
    await w.track();
    assert.deepStrictEqual([shown(w).failed, shown(w).doneAt], [failed, null]);
    w.runs = [run(4), ...w.runs];
    await w.track();
    assert.deepStrictEqual([shown(w).failed, shown(w).doneAt], [undefined, T + HOUR]);
});

test('P1: 取り消し・飛ばしだけ、マージした commit の入っていない run の失敗では、失敗にしない', async () => {
    const w = world({ runs: [run(2), run(1)], jobs: { 1: failJobs('build-and-deploy', 'cancelled'), 2: failJobs('preview-deploy') } });
    await w.track();
    assert.strictEqual(shown(w).failed, undefined);
    assert.ok(!w.calls.includes('in')); // 関係の無い run では、GitHub への問い合わせを増やさない
    const other = world({ runs: [run(1)], jobs: { 1: failJobs() }, contains: false });
    await other.track();
    assert.strictEqual(shown(other).failed, undefined);
});

test('P2: 同じ run を流し直して出たら、済みになる', async () => {
    const w = world({ runs: [run(1)], jobs: { 1: failJobs() } });
    await w.track();
    w.runs = [run(1, { attempt: 2, status: 'in_progress' })];
    await w.track();
    assert.ok(shown(w).failed);
    w.runs = [run(1, { attempt: 2 })]; w.jobs[1] = siteJobs('success');
    await w.track();
    assert.deepStrictEqual([shown(w).failed, shown(w).doneAt], [undefined, T + HOUR]);
});

test('P1・D73: infra の失敗は、どのプロジェクトかと run を画面に渡す', async () => {
    const w = world({ files: ['infra/smalruby-api/a.ts'], runs: [run(1)], jobs: { 1: failJobs('[smalruby-api] deploy prod') } });
    await w.track();
    assert.deepStrictEqual(shown(w).failed, [{ where: 'infra', projects: ['smalruby-api'], url: 'https://github.com/o/r/actions/runs/1' }]);
});

test('P2・D76: 読めないあいだも、入れ直しても、前に分かった失敗を残す', async () => {
    const w = world({ runs: [run(1)], jobs: { 1: failJobs() } });
    await w.track();
    const before = shown(w).failed;
    w.state.finished = loadFinished({ env: w.env });
    delete w.state.finishedRuns;
    w.deps.listDeployRuns = async () => { throw new Error('HTTP 502'); };
    await w.track();
    assert.ok(before);
    assert.deepStrictEqual(shown(w).failed, before);
});

test('D43: 人間の停止・使用量の停止のあいだも、本番の様子を読む', async () => {
    for (const pausedBy of ['human', 'usage']) {
        const w = world({ runs: [run(1)], jobs: { 1: failJobs() } });
        const state = { ...w.state, running: new Map(), paused: true, pausedBy };
        await refreshBoardAndProjectTrackers({ ...w.cfg, owner: 'o', project: 4, statusOrder: [] }, state, () => {}, { token: 't', forceFetch: true,
            listItems: async () => w.items, getBoardEnrichment: async () => ({}), listHeadPrs: async () => [], noTickAfterEntry: true, finished: w.deps });
        assert.ok(boardResponse(w.cfg, state).finished[0].failed, pausedBy);
    }
});
