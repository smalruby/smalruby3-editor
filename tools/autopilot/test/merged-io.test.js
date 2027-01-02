'use strict';
/** merged-io.test.js — マージの受け取りの置き場・戻ったときの読み直し（#6166・M1・M4・M5・B1）。GitHub の I/O は差し替える。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadMerged, rereadOnce, handleMergedHttp } = require('../src/merged-io');
const { refreshBoard, boardResponse, applyMergeProgression } = require('../src/daemon');
const { trackFinished, loadFinished } = require('../src/finished-io');

const T = Date.parse('2027-01-02T03:00:00Z');
const pr = (number, state, o = {}) => ({ number, state, base: 'develop', ...o });
const LIST = { status: 'Review', kind: 'Issue', title: 't', hitlLabel: true, labels: ['🙋 HITL'], assignees: ['me'] };
function world(items = [{ issue: 1, ...LIST }]) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'merged-')) };
    const w = { env, now: T, items, enrich: { 1: { prs: [pr(10, 'OPEN')], parent: null } }, head: () => [], asked: [], logs: [] };
    w.cfg = { repo: 'o/r', owner: 'o', project: 1, statusOrder: [], assignee: 'me', now: () => w.now };
    w.state = { running: new Map(), merged: loadMerged({ env }), paused: false };
    w.log = (m) => w.logs.push(m);
    w.deps = {
        env, token: 't', forceFetch: true, listItems: async () => w.items, getHitlActivity: async () => ({}), listIssueComments: async () => [],
        getBoardEnrichment: async (repo, nums) => { w.asked.push(nums); if (w.fail) throw new Error('down'); return structuredClone(w.enrich); },
        listHeadPrs: async (repo, n) => w.head(n),
    };
    w.refresh = () => refreshBoard(w.cfg, w.state, w.log, w.deps);
    w.reread = (n = 1) => rereadOnce({ cfg: w.cfg, state: w.state, log: w.log }, n, w.deps);
    w.row = (n = 1) => w.state.board.items.find((x) => x.issue === n);
    w.board = () => boardResponse(w.cfg, w.state);
    return w;
}

test('M1: 板の読み直しでマージを知ると、知らせが載り、入れ直しても残る', async () => {
    const w = world();
    await w.refresh();
    assert.deepStrictEqual(w.board().merged, []);
    w.enrich[1].prs = [pr(10, 'MERGED')];
    await w.refresh();
    assert.deepStrictEqual(w.board().merged, [{ issue: 1 }]);
    assert.ok(loadMerged({ env: w.env }).items[1]);
});
test('M1: 板より先に tick が片づけても、知らせは出る', async () => {
    const w = world();
    await w.refresh();
    await applyMergeProgression([{ issue: 1, itemId: 'I1', ...LIST }], w.cfg, w.state, w.log, {
        env: w.env, token: 't', hasMergedPullRequest: async () => true, applyIntents: async () => ['x'], closeIssue: async () => {},
        syncFaces: async () => {}, cleanupWorktree: async () => {}, keepWords: async () => false,
    });
    assert.strictEqual(w.row().status, 'Close');
    assert.deepStrictEqual(w.board().merged, [{ issue: 1 }]);
    w.now += 10 * 60_000;
    assert.deepStrictEqual(w.board().merged, []);
});
test('M1（D73）: 本番へのデプロイが止まったことが、板の知らせに載る', async () => {
    const w = world();
    w.enrich[1].prs = [pr(10, 'MERGED')];
    await w.refresh();
    w.state.finished = { items: { 1: { issue: 1, pr: 10, doneAt: null, targets: { site: false, infra: ['a'] }, deployed: {}, failed: { 'infra/a': { at: T, url: 'u' } } } } };
    assert.deepStrictEqual(w.board().merged, [{ issue: 1, stopped: true }]);
});
test('M1（D27）: 片づけが Issue を 3 回続けて閉じられなければ、知らせを替える。閉じられたら戻る', async () => {
    const w = world();
    await w.refresh();
    let closes = 0;
    const deps = { env: w.env, token: 't', hasMergedPullRequest: async () => true, applyIntents: async () => ['x'], syncFaces: async () => {}, cleanupWorktree: async () => {},
        keepWords: async () => false, getIssueStates: async () => ({ 1: 'OPEN' }), getMergeFacts: async () => ({ state: 'OPEN', merged: true, reopened: false }),
        closeIssue: async () => { closes++; if (closes <= 3) throw new Error('down'); } };
    const tick = () => applyMergeProgression([{ issue: 1, itemId: 'I1', ...LIST, status: closes ? 'Close' : 'Review' }], w.cfg, w.state, w.log, deps);
    await tick();
    assert.deepStrictEqual(w.board().merged, [{ issue: 1 }]);
    await tick();
    await tick();
    w.items = [{ issue: 1, ...LIST, status: 'Close' }];
    w.now += 60 * 60_000;
    await w.refresh();
    assert.deepStrictEqual(w.board().merged, [{ issue: 1, stuck: true }]);
    await tick();
    await w.refresh();
    assert.deepStrictEqual(w.board().merged, []);
});
test('M1: Refs #N の infra（板の問い合わせに PR が出ない）も、枝の PR から分かる', async () => {
    const w = world();
    w.enrich[1].prs = [];
    w.head = () => [pr(10, 'MERGED')];
    await w.refresh();
    assert.deepStrictEqual(w.board().merged, [{ issue: 1 }]);
});
test('M1（D32）: close リンクにマージずみだけが見えても、枝に開いている PR があれば片づいたと言わない', async () => {
    const w = world();
    w.enrich[1].prs = [pr(10, 'MERGED')];
    w.head = () => [pr(12, 'OPEN'), pr(10, 'MERGED')];
    await w.refresh();
    assert.deepStrictEqual(w.row().prs.map((p) => p.number), [12, 10]);
    assert.deepStrictEqual(w.board().merged, []);
});

test('M4: 読めないあいだは前の様子のまま。読めたら直る', async () => {
    const w = world();
    await w.refresh();
    w.enrich[1].prs = [pr(10, 'MERGED')];
    w.fail = true;
    await w.refresh();
    assert.strictEqual(w.row().prs[0].state, 'OPEN');
    assert.deepStrictEqual(w.board().merged, []);
    w.fail = false;
    await w.refresh();
    assert.deepStrictEqual(w.board().merged, [{ issue: 1 }]);
});
test('M4: 枝の PR だけを読めないときも、前の様子のまま', async () => {
    const w = world();
    w.enrich[1].prs = [];
    w.head = () => [pr(10, 'OPEN')];
    await w.refresh();
    w.head = () => { throw new Error('down'); };
    await w.refresh();
    assert.deepStrictEqual(w.row().prs.map((p) => [p.number, p.state]), [[10, 'OPEN']]);
});
test('M4（D34）: 入れ直して一度も読めなければ、行を出さない', async () => {
    const w = world();
    w.fail = true;
    await w.refresh();
    assert.deepStrictEqual(w.board().items, []);
    assert.strictEqual(w.board().updatedAt, null);
    assert.ok(w.board().boardError);
});

test('M5: 戻ると 1 件だけ読み直し、表示を直す。30 秒は読まず、Issue は閉じない（D17〜D19）', async () => {
    const w = world();
    await w.refresh();
    w.asked.length = 0;
    w.enrich[1].prs = [pr(10, 'MERGED')];
    assert.deepStrictEqual(await w.reread(), { read: true });
    assert.deepStrictEqual(w.asked, [[1]]);
    assert.strictEqual(w.row().prs[0].state, 'MERGED');
    assert.strictEqual(w.row().status, 'Review');
    assert.deepStrictEqual(w.board().merged, [{ issue: 1 }]);
    w.now += 29_999;
    assert.strictEqual((await w.reread()).read, false);
    w.now += 1;
    assert.strictEqual((await w.reread()).read, true);
});
test('M5（D18）: 読めなかった回も 30 秒に数え、前の様子のまま', async () => {
    const w = world();
    await w.refresh();
    w.fail = true;
    assert.strictEqual((await w.reread()).read, false);
    w.fail = false;
    assert.strictEqual((await w.reread()).read, false);
    assert.strictEqual(w.row().prs[0].state, 'OPEN');
});
test('M5（D20・D21）: 閉じた PR の行でも読み、新しい PR に気づく。知らない番号・PR の無い行は読まない', async () => {
    const w = world([{ issue: 1, ...LIST }, { issue: 2, ...LIST, status: 'Backlog' }]);
    w.enrich[1].prs = [pr(10, 'CLOSED')];
    await w.refresh();
    w.asked.length = 0;
    assert.strictEqual((await w.reread(2)).read, false);
    assert.strictEqual((await w.reread(99)).read, false);
    assert.deepStrictEqual(w.asked, []);
    w.head = () => [pr(12, 'OPEN')];
    await w.reread();
    assert.deepStrictEqual(w.row().prs.map((p) => p.number), [12, 10]);
});
test('M5（D22）: 認証の失敗で止まっているあいだは読まない', async () => {
    const w = world();
    await w.refresh();
    w.asked.length = 0;
    Object.assign(w.state, { paused: true, pausedBy: 'auth' });
    assert.strictEqual((await w.reread()).read, false);
    assert.deepStrictEqual(w.asked, []);
});
test('M5: 先に頼んだ板の読み直しがあとから届いても、読み直した様子を古い板で戻さない', async () => {
    const w = world();
    await w.refresh();
    let release;
    const old = structuredClone(w.enrich);
    const slow = refreshBoard(w.cfg, w.state, w.log, { ...w.deps, getBoardEnrichment: () => new Promise((r) => { release = () => r(old); }) });
    while (!release) await new Promise((r) => setImmediate(r));
    w.now += 1000;
    w.enrich[1].prs = [pr(10, 'MERGED')];
    await w.reread();
    release();
    await slow;
    assert.strictEqual(w.row().prs[0].state, 'MERGED');
});
test('M5: 口は POST だけで、番号の形を確かめる', async () => {
    const call = async (method, url) => {
        const res = { writeHead(s) { this.status = s; }, end(b) { this.body = JSON.parse(b); this.done(); } };
        const p = new Promise((r) => { res.done = r; });
        assert.strictEqual(handleMergedHttp({ method, resume() {} }, res, new URL(url, 'http://x'), { cfg: {}, state: {}, log() {} }), true);
        await p;
        return res.status;
    };
    assert.strictEqual(await call('GET', '/desk/reread?issue=1'), 405);
    assert.strictEqual(await call('POST', '/desk/reread?issue=x'), 400);
    assert.strictEqual(await call('POST', '/desk/reread?issue=1'), 200);
    assert.strictEqual(handleMergedHttp({}, {}, new URL('/x', 'http://x'), {}), false);
});

test('B1（D35）: 親のラベルを読めない回は、前に分かった答えを使う。入れ直しても残る', async () => {
    const w = world();
    w.enrich[1].parent = { number: 9, title: 'p', epic: false };
    await w.refresh();
    assert.strictEqual(w.row().parent.epic, false);
    w.state.merged = loadMerged({ env: w.env });
    w.enrich[1].parent = { number: 9, title: 'p' };
    await w.refresh();
    assert.strictEqual(w.row().parent.epic, false);
});
test('B1: 親がアーカイブずみの小さなタスクも、マージのあと「本番待ち・済み」に載る', async () => {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'merged-')) };
    const run = async (epic) => {
        const state = { finished: { ...loadFinished({ env }), items: {} }, itemsCache: { items: [{ issue: 1, ...LIST, status: 'Close', closedAt: new Date(T).toISOString() }], at: T } };
        await trackFinished({ repo: 'o/r', assignee: 'me', repoRoot: '/none', now: () => T }, state, () => {}, {
            env, token: 't', getBoardEnrichment: async () => ({ 1: { prs: [pr(10, 'MERGED')], parent: { number: 9, epic } } }), listHeadPrs: async () => [],
            getMergedPr: async () => ({ sha: 'a', mergedAt: T, changedFiles: 1 }), listPrFiles: async () => ['docs/a.md'], siteFileTest: async () => () => false,
        });
        return Object.keys(state.finished.items);
    };
    assert.deepStrictEqual(await run(false), ['1']);
    assert.deepStrictEqual(await run(true), []);
});
