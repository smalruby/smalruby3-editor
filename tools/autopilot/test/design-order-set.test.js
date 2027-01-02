'use strict';
/** design-order-set.test.js — 並び・段階・本文を GitHub から 1 組で読む（#6356・EPIC #6314 の A7〜A9）。GitHub は偽物。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { syncDesignOrder, noteDesignWrite, SYNC_GAP_MS } = require('../src/design-order-io');
const { refreshBoard, boardResponse } = require('../src/daemon');
const { STAGE_ORDER } = require('../src/design-order');
const project = require('../src/project');

const WAIT = '⏸ まだ設計できない';
const LATER = '💤 あとで';
const BUILD = '🛠 作っている';

/** gh は GitHub のいま。stage・order・agreed・closed を替えると、次に読んだときに見える。fail に入れた読み取りは失敗する */
function setup() {
    const clock = { t: 1000 };
    const gh = { stage: { 1: STAGE_ORDER, 2: STAGE_ORDER, 3: WAIT }, order: [2, 1, 3], agreed: new Set(), closed: new Set(), fail: new Set(), log: [], during: {} };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: 'me', statusOrder: [], now: () => clock.t, intervalMs: 300000, settings: { designView: 5 }, fields: { 段階: { id: 'f', options: {} } } };
    const state = { running: new Map() };
    const read = (name, f) => async (...a) => {
        gh.log.push(name);
        const out = f(...a);
        if (gh.during[name]) { const d = gh.during[name]; delete gh.during[name]; await d(); }
        if (gh.fail.has(name)) throw new Error(`HTTP 502 ${name}`);
        return out;
    };
    const bodyOf = (n) => ({ issueState: gh.closed.has(n) ? 'CLOSED' : 'OPEN', agreed: gh.agreed.has(n) });
    const opts = [];
    const deps = {
        token: 't',
        listItems: read('list', (o, p, t, x) => { opts.push(x); return Object.keys(gh.stage).map(Number).map((n) => ({ issue: n, itemId: `I${n}`, title: `題${n}`, kind: 'EPIC', labels: [], assignees: ['me'], status: 'Backlog',
            contentState: gh.closed.has(n) ? 'closed' : 'open', epicStage: gh.stage[n], epicWait: null })); }),
        getViewOrder: read('view', () => gh.order.filter((n) => [STAGE_ORDER, BUILD].includes(gh.stage[n]) && !gh.closed.has(n)).map((n) => ({ issue: n, stage: gh.stage[n], open: true }))),
        getEpicBodies: read('body', (repo, ns) => Object.fromEntries(ns.map((n) => [n, bodyOf(n)]))),
        getBoardEnrichment: read('board', (repo, ns) => Object.fromEntries(ns.map((n) => [n, { ...bodyOf(n), subIssues: { total: 0, completed: 0, percent: 0 }, prs: [], parent: null }]))),
        listHeadPrs: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '',
    };
    const order = () => boardResponse(cfg, state).designOrder;
    return { clock, gh, cfg, state, deps, opts, order,
        board: () => refreshBoard(cfg, state, () => {}, { ...deps, forceFetch: true }),
        sync: (more = {}) => syncDesignOrder({ cfg, state, log: () => {} }, { ...deps, ...more }),
        stage: (n) => { const e = (order().epics || []).find((x) => x.issue === n); return e && [e.stage, e.pending, e.agreed]; },
        item: (n) => state.board.items.find((x) => x.issue === n) };
}

test('A7: GitHub で替えたあと、［同期］1 回で並び・段階・「合意:」の行が全部そろう', async () => {
    const s = setup();
    await s.board();
    assert.deepStrictEqual([s.order().queue, s.stage(3), s.order().at], [[2, 1], [WAIT, false, false], 1000]);
    const go = async (change) => { change(s.gh); s.clock.t += SYNC_GAP_MS; assert.strictEqual((await s.sync()).status, 200); assert.strictEqual(s.order().at, s.clock.t); };
    await go((g) => { g.stage[3] = STAGE_ORDER; });
    assert.deepStrictEqual(s.order().queue, [2, 1, 3]);
    await go((g) => { g.stage[2] = LATER; });
    assert.deepStrictEqual([s.order().queue, s.stage(2)], [[1, 3], [LATER, false, false]]);
    await go((g) => { g.order = [3, 1, 2]; });
    assert.deepStrictEqual(s.order().queue, [3, 1]);
    await go((g) => { g.agreed.add(1); });
    assert.deepStrictEqual([s.stage(1)[2], s.item(1).agreed, s.item(1).designBlock], [true, true, null]); // 板の item にも、古いまま残さない
    await go((g) => { g.agreed.delete(1); });
    assert.deepStrictEqual([s.stage(1)[2], s.item(1).agreed, s.item(1).designBlock], [false, false, 1]);
});

test('［同期］の一覧は、押す前に始まっていた読み取りに相乗りしない。本文の読み直しは 1 回', async () => {
    const s = setup();
    await s.sync();
    assert.deepStrictEqual([s.opts[0], [...s.gh.log].sort()], [{ fresh: true }, ['body', 'list', 'view']]);
});

test('A8: 板の読み直しでも同じ組がそろい、問い合わせを増やさない（一覧・まとめ読み・ビューの 1 回ずつ）', async () => {
    const s = setup();
    await s.board();
    s.gh.stage[3] = STAGE_ORDER; s.gh.agreed.add(2);
    s.gh.log.length = 0; s.clock.t += 300000;
    await s.board();
    assert.deepStrictEqual(s.gh.log, ['list', 'board', 'view']);
    assert.deepStrictEqual([s.order().queue, s.stage(2)[2], s.order().at], [[2, 1, 3], true, s.clock.t]);
});

test('板に出ない Icebox の EPIC も、板の読み直しと［同期］で同じように組に残る。本文は同じまとめ読みで頼む（A10 の材料）', async () => {
    const s = setup();
    const list = s.deps.listItems;
    s.deps.listItems = async (...a) => (await list(...a)).map((it) => (it.issue === 3 ? { ...it, status: 'Icebox' } : it));
    await s.board();
    const byBoard = s.order().epics;
    assert.deepStrictEqual([s.stage(3), s.item(3), s.gh.log], [[WAIT, false, false], undefined, ['list', 'board', 'view']]);
    await s.sync();
    assert.deepStrictEqual(s.order().epics, byBoard);
});

test('A9: どれか 1 つでも読めなければ、全部を前の組のまま残し、読めるようになったらそろう（［同期］・板の読み直し）', async () => {
    for (const [how, parts] of [['sync', ['list', 'view', 'body']], ['board', ['list', 'view', 'board']]]) for (const part of parts) {
        const s = setup();
        await s.board();
        const before = s.order();
        s.gh.stage[1] = LATER; s.gh.stage[3] = STAGE_ORDER; s.gh.stage[4] = WAIT; s.gh.agreed.add(2); s.gh.order = [3, 2, 1, 4];
        s.gh.fail.add(part); s.clock.t = 9000;
        await s[how]();
        const now = s.order();
        assert.deepStrictEqual([now.numbers, now.queue, now.epics, now.at], [before.numbers, before.queue, before.epics, 1000], `${how} ${part}`);
        assert.match(now.error, /502/);
        assert.strictEqual(now.failedAt, 9000);
        // 前の組に無い新しい EPIC は、一覧を読めたときだけ分かる（D34）
        assert.deepStrictEqual(now.fresh, part === 'list' ? [] : [{ issue: 4, title: '題4' }], `${how} ${part}`);
        s.gh.fail.clear(); s.clock.t = 20000;
        await s[how]();
        assert.deepStrictEqual([s.order().queue, s.order().error, s.order().failedAt, s.order().fresh, s.order().at], [[3, 2], null, null, [], 20000]);
    }
});

test('起動してから 1 度もそろって読めていないあいだは、並びも段階も無いと分かる（D24）', async () => {
    const s = setup();
    assert.deepStrictEqual([s.order().numbers, s.order().queue, s.order().epics, s.order().at, s.order().error], [null, null, null, null, null]);
    s.gh.fail.add('board');
    await s.board();
    assert.deepStrictEqual([s.order().numbers, s.order().epics, s.order().at, s.order().fresh], [null, null, null, []]);
    assert.match(s.order().error, /502/);
});

test('D35: そろって読めないあいだに閉じた EPIC は残し、次にそろって読めたときに消す', async () => {
    const s = setup();
    await s.board();
    s.gh.closed.add(2); s.gh.fail.add('view'); s.clock.t += SYNC_GAP_MS;
    await s.sync();
    assert.deepStrictEqual(s.order().queue, [2, 1]);
    s.gh.fail.clear(); s.clock.t += SYNC_GAP_MS;
    await s.sync();
    assert.deepStrictEqual([s.order().queue, s.stage(2)], [[1], undefined]);
});

test('D39: 読めなかった［同期］のあと 5 秒たたずに押すと、前と同じ「読めませんでした」。ちょうど 5 秒からは読み直す', async () => {
    const s = setup();
    s.gh.fail.add('body');
    const first = await s.sync();
    assert.strictEqual(first.status, 502);
    s.gh.fail.clear(); s.gh.log.length = 0;
    await s.board(); // あいだに板が読めても、［同期］はできたと言わない
    s.gh.log.length = 0; s.clock.t += SYNC_GAP_MS - 1;
    assert.deepStrictEqual([await s.sync(), s.gh.log], [first, []]);
    s.clock.t += 1;
    assert.strictEqual((await s.sync()).status, 200);
});

test('D30: autopilot が書いた段階と「合意:」の行は、読み直しを待たずに組へ写す。読んだ時刻は変えない', async () => {
    const s = setup();
    await s.board();
    s.clock.t = 5000;
    noteDesignWrite(s.state, 2, { stage: BUILD });
    assert.deepStrictEqual([s.order().queue, s.stage(2), s.order().at], [[1], [BUILD, false, false], 1000]);
    noteDesignWrite(s.state, 2, { agreed: true });
    assert.deepStrictEqual(s.stage(2), [BUILD, false, true]);
});

test('D44・D59: 読んでいる途中に autopilot が書き、さらに人間が替える', async () => {
    const wrote = (s) => { s.gh.stage[2] = BUILD; s.gh.agreed.add(2); noteDesignWrite(s.state, 2, { stage: BUILD, agreed: true }); };
    for (const how of ['sync', 'board']) {
        const s = setup();
        s.gh.during.view = () => wrote(s); // ビューは、書く前の ✏️ を返す
        await s[how]();
        assert.deepStrictEqual([s.order().queue, s.stage(2)], [[1], [BUILD, false, true]], how);
        if (how === 'board') assert.deepStrictEqual([s.item(2).agreed, s.item(2).designBlock], [true, null]);
    }
    // 読めなければ前の組に、書いた値が写ったまま残る
    const s = setup();
    await s.board();
    s.gh.during.view = () => wrote(s); s.gh.fail.add('view'); s.clock.t += SYNC_GAP_MS;
    await s.sync();
    assert.deepStrictEqual([s.order().queue, s.stage(2)], [[1], [BUILD, false, true]]);
    // そのあと人間が ✏️ に戻し、次にそろって読めたら、読んだとおりになる
    s.gh.fail.clear(); s.gh.stage[2] = STAGE_ORDER; s.gh.agreed.delete(2); s.clock.t += SYNC_GAP_MS;
    await s.sync();
    assert.deepStrictEqual([s.order().queue, s.stage(2), s.item(2).agreed], [[2, 1], [STAGE_ORDER, false, false], false]);
});

test('［同期］より前に一覧を読み始めた板の読み直しが、あとから終わっても、新しい組と「合意:」の行を古く戻さない', async () => {
    for (const fail of [false, true]) {
        const s = setup();
        await s.board();
        s.clock.t += SYNC_GAP_MS;
        s.gh.during.board = async () => { s.gh.stage[1] = LATER; s.gh.agreed.add(2); assert.strictEqual((await s.sync()).status, 200); if (fail) s.gh.fail.add('board'); };
        await s.board();
        assert.deepStrictEqual([s.order().queue, s.stage(1), s.stage(2)[2], s.item(2).agreed, s.order().error], [[2], [LATER, false, false], true, true, null], `fail=${fail}`);
    }
});

test('［同期］のあとの板の読み直しは、［同期］より古い一覧の覚えを使わない', async () => {
    const s = setup();
    await s.board();
    s.gh.stage[1] = LATER; s.clock.t += SYNC_GAP_MS;
    await s.sync();
    await refreshBoard(s.cfg, s.state, () => {}, s.deps);
    assert.deepStrictEqual([s.order().queue, s.stage(1)], [[2], [LATER, false, false]]);
});

test('［同期］で読めたら、設計の記録を合わせる所を呼ぶ。読めなければ呼ばない', async () => {
    const s = setup();
    await s.board();
    let n = 0;
    await s.sync({ onSynced: () => { n++; } });
    s.gh.fail.add('view'); s.clock.t += SYNC_GAP_MS;
    await s.sync({ onSynced: () => { n++; } });
    assert.strictEqual(n, 1);
});

test('D13: 列「段階」の無い Project では、いままでどおりビューだけを読む', async () => {
    const s = setup();
    s.cfg.fields = {};
    await s.sync();
    assert.deepStrictEqual(s.gh.log, ['view']);
    assert.deepStrictEqual(Object.keys(s.order()).sort(), ['at', 'error', 'failedAt', 'numbers', 'url', 'view']);
    s.gh.fail.add('board'); s.clock.t = 7000;
    await s.board();
    assert.deepStrictEqual([s.order().at, s.order().error], [7000, null]);
});

test('A6: 読み直しと［同期］は、GitHub に書く関数を呼ばない', async () => {
    const names = ['setField', 'updateIssueBody', 'editLabels', 'applyIntents'];
    const kept = names.map((n) => project[n]);
    names.forEach((n) => { project[n] = () => assert.fail(`${n} を呼んだ`); });
    try {
        const s = setup();
        await s.board();
        s.gh.stage[1] = LATER; s.gh.agreed.add(2); s.clock.t += SYNC_GAP_MS;
        assert.strictEqual((await s.sync()).status, 200);
        assert.strictEqual(s.state.boardError, null);
    } finally { names.forEach((n, i) => { project[n] = kept[i]; }); }
});

// ---- project.js の読み取り ----

const ok = (body, h = {}) => `HTTP/2.0 200 OK\n${Object.entries(h).map(([k, v]) => `${k}: ${v}\n`).join('')}\n${JSON.stringify(body)}`;

test('getViewOrder: 段階の欄を頼んで覚え、変わっていなければ 304 だけで済む。欄の一覧は一覧の読み取りと分け合う（A8・D1）', async () => {
    const calls = [];
    const stage = (raw) => [{ name: '段階', data_type: 'single_select', value: raw && { name: { raw, html: raw } } }];
    const gh = async (args) => {
        const path = args[args.length - 1];
        const cond = args.some((a) => a.startsWith('If-None-Match'));
        calls.push([path, cond]);
        if (cond) throw Object.assign(new Error('304'), { stdout: 'HTTP/2.0 304 Not Modified\n\n' });
        if (path.endsWith('/fields')) return ok([{ id: 16, name: 'Status' }, { id: 77, name: '段階' }]);
        if (path.includes('/views/')) return ok([{ content: { number: 2, state: 'open' }, fields: stage(STAGE_ORDER) }, { content: { number: 1, state: 'closed' }, fields: stage(null) }], { Etag: 'W/"v"' });
        return ok([{ node_id: 'I1', content: { number: 1, title: 'a' }, fields: stage(WAIT) }], { Etag: 'W/"i"' });
    };
    const itemsCache = new Map();
    const cache = new Map();
    const items = await project.listItemsRest('o', 4, 't', { gh, cache: itemsCache });
    assert.strictEqual(items[0].epicStage, WAIT);
    const view = () => project.getViewOrder('o', 4, 5, 't', { gh, cache, itemsCache, stage: true });
    const want = [{ issue: 2, stage: STAGE_ORDER, open: true }, { issue: 1, stage: null, open: false }];
    assert.deepStrictEqual(await view(), want);
    assert.deepStrictEqual(calls.map((c) => c[0]), ['orgs/o/projectsV2/4/fields', 'orgs/o/projectsV2/4/items?per_page=100&fields=16,77', 'orgs/o/projectsV2/4/views/5/items?per_page=100&fields=77']);
    calls.length = 0;
    await project.listItemsRest('o', 4, 't', { gh, cache: itemsCache });
    assert.deepStrictEqual(await view(), want);
    assert.deepStrictEqual(calls.map((c) => c[1]), [true, true]); // 304 は上限に数えない
});

test('getEpicBodies: 50 件ずつまとめて読み、合意の行の有無と開閉だけを返す。消えた Issue は抜ける', async () => {
    const queries = [];
    const gh = async (args, o) => {
        assert.strictEqual(o.caller, 'getEpicBodies');
        const q = args[args.length - 1];
        queries.push(q);
        const repository = {};
        for (const m of q.matchAll(/i(\d+): issue/g)) repository[`i${m[1]}`] = Number(m[1]) === 3 ? null : { state: 'OPEN', body: Number(m[1]) === 1 ? '合意: x' : 'y' };
        const text = JSON.stringify({ data: { repository }, errors: [{ type: 'NOT_FOUND' }] });
        if (repository.i3 === null) throw Object.assign(new Error('x'), { stdout: text });
        return text;
    };
    const r = await project.getEpicBodies('o/r', Array.from({ length: 58 }, (_, i) => i + 1), 't', { gh });
    assert.deepStrictEqual([queries.length, r[1], r[2], r[3], r[58]], [2, { issueState: 'OPEN', agreed: true }, { issueState: 'OPEN', agreed: false }, undefined, { issueState: 'OPEN', agreed: false }]);
});

test('listItems の fresh: 前から取りに行っている最中なら待ってから取り直し、そのあとに始まったものは分け合う', async () => {
    const memo = new Map();
    let n = 0;
    const waits = [];
    const fetch = () => { const me = ++n; return new Promise((r) => waits.push(() => r([{ issue: me }]))); };
    const list = (opts) => project.listItemsMemoized('o', 4, 't', opts, { memo, fetch, now: () => 0, ttlMs: 1000 });
    const tick = () => new Promise((r) => setImmediate(r));
    const old = list({});
    const a = list({ fresh: true });
    const b = list({ fresh: true });
    waits[0](); await tick();
    waits[1](); await tick();
    assert.deepStrictEqual((await Promise.all([old, a, b])).map((x) => x[0].issue), [1, 2, 2]);
});
