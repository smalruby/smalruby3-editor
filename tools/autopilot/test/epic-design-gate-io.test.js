'use strict';
/**
 * 設計がまだの EPIC を始めさせない口（/delegate・/answer・/inject）と、板に載せる材料（#6029・M8・D1・D17・D19）。
 * GitHub の I/O は差し替える（実 GitHub に触らない）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { delegateOnce, proceedMonitorAnswer, createAnswerStore, answerOnce } = require('../src/monitor-answers');
const { refreshBoard, boardResponse, startHttp } = require('../src/daemon');
const { getBoardEnrichment, getViewOrder } = require('../src/project');
const { normalizeBoardEnrichment, HITL_LABEL } = require('../src/phases');

const AGREED = '## 受け入れ基準\n\n合意: 2026-12-30 決定ページ\n';
const PLAIN = '## 受け入れ基準\n\nまだ\n';
const cfg = { repo: 'o/r', owner: 'o', project: 4, projectId: 'P', fields: {}, statusOrder: [], now: () => 1 };
const epic = (over = {}) => ({ issue: 9, itemId: 'I9', status: 'Backlog', aiStatus: null, kind: 'EPIC', hitlLabel: false, labels: [], ...over });
/** 本文・親を GitHub の代わりに返す I/O。書いたものは calls に残す */
const io = (calls, bodies, parents = {}, labels = {}, states = {}) => ({
    botToken: async () => 'b', readToken: async () => 'r',
    getIssueMeta: async (repo, n) => { calls.push(['read', n]); return { state: states[n] || 'OPEN', body: bodies[n] || '', labels: labels[n] || [], parent: parents[n] || null }; },
    getIssueLabels: async (repo, n) => labels[n] || [],
    findPrForIssue: async () => null,
    applyCommentPlans: async () => [{ action: 'post' }],
    editLabels: async (repo, n) => { calls.push(['labels', n]); },
    applyIntents: async (c, id, intents) => { calls.push(['intents', id, intents[0].value]); },
});
const writes = (calls) => calls.filter((c) => c[0] !== 'read');
const delegate = async (items, issue, ...rest) => {
    const calls = [];
    const state = { running: new Map(), board: { items } };
    const r = await delegateOnce({ cfg, state, log: () => {}, now: () => 1 }, { issue }, io(calls, ...rest));
    return { r, calls, state };
};

test('delegateOnce: 合意の行が無い EPIC は、何も書かずに断る', async () => {
    const { r, calls, state } = await delegate([epic({ agreed: false, designBlock: 9 })], 9, { 9: PLAIN });
    assert.deepStrictEqual([r.status, r.body.code], [409, 'undesigned']);
    assert.match(r.body.message, /合意/);
    assert.deepStrictEqual(writes(calls), []);
    assert.strictEqual(state.board.items[0].status, 'Backlog');
});

test('delegateOnce: 板が古くても、押したときの本文で決める（D1）', async () => {
    // 板では設計がまだ → 本文に合意の行が書かれていた
    const now = await delegate([epic({ agreed: false, designBlock: 9 })], 9, { 9: AGREED });
    assert.deepStrictEqual([now.r.status, now.r.body.action], [200, 'decompose']);
    assert.strictEqual(now.state.board.items[0].agreed, true);
    assert.strictEqual(now.state.board.items[0].designBlock, null);
    // 板では合意ずみ → 本文から消されていた
    const gone = await delegate([epic({ agreed: true, designBlock: null })], 9, { 9: PLAIN });
    assert.strictEqual(gone.r.body.code, 'undesigned');
    assert.strictEqual(gone.state.board.items[0].designBlock, 9);
    assert.deepStrictEqual(writes(gone.calls), []);
});

test('delegateOnce: 設計がまだの EPIC の子は、親の本文を読んで断る（板に親が無くても）', async () => {
    const kid = { issue: 10, itemId: 'I10', status: 'Sprint Backlog', kind: 'Issue', hitlLabel: true, labels: [HITL_LABEL] };
    const labels = { 10: [HITL_LABEL], 9: ['🧭 tracking'] };
    const no = await delegate([kid], 10, { 9: PLAIN }, { 10: 9 }, labels);
    assert.strictEqual(no.r.body.code, 'undesigned');
    assert.deepStrictEqual(writes(no.calls), []);
    const ok = await delegate([{ ...kid }], 10, { 9: AGREED }, { 10: 9 }, labels);
    assert.strictEqual(ok.r.status, 200);
});

test('delegateOnce: 親の EPIC がもう閉じていれば、残った子は始められる', async () => {
    const kid = { issue: 10, itemId: 'I10', status: 'Sprint Backlog', kind: 'Issue', hitlLabel: true, labels: [HITL_LABEL] };
    const { r } = await delegate([kid], 10, { 9: PLAIN }, { 10: 9 }, { 10: [HITL_LABEL], 9: ['🧭 tracking'] }, { 9: 'CLOSED' });
    assert.strictEqual(r.status, 200);
});

test('delegateOnce: 相談中（Discussing）でも、設計がまだの EPIC は断る。承認で分解まで進むため', async () => {
    const it = epic({ aiStatus: 'Discussing', hitlLabel: true, labels: [HITL_LABEL] });
    const { r, calls } = await delegate([it], 9, { 9: PLAIN }, {}, { 9: [HITL_LABEL] });
    assert.strictEqual(r.body.code, 'undesigned');
    assert.deepStrictEqual(writes(calls), []);
});

test('delegateOnce: 合意ずみで Backlog に置いてある分解済みの EPIC を、「進んでいる」と言わない', async () => {
    const { r, calls } = await delegate([epic({ labels: ['🧭 tracking'], agreed: true })], 9, { 9: AGREED });
    assert.deepStrictEqual([r.status, r.body.unchanged, calls], [200, true, []]);
    assert.doesNotMatch(r.body.message, /進んでいます/);
    assert.match(r.body.message, /Backlog/);
});

test('delegateOnce: 合意ずみで、もう進んでいる EPIC は、何も変えずに 200 で知らせる（D19）', async () => {
    const it = epic({ status: 'In Progress', aiStatus: 'EPIC Decomposed', labels: ['🧭 tracking'], agreed: true, subIssues: { total: 3, completed: 1 } });
    const { r, calls } = await delegate([it], 9, { 9: AGREED });
    assert.deepStrictEqual([r.status, r.body.ok, r.body.unchanged], [200, true, true]);
    assert.match(r.body.message, /#9/);
    assert.deepStrictEqual(calls, []);
    // 子が 1 つも無いものは止まっているので、「もう進んでいる」と言わない（#6089）
    const none = await delegate([{ ...it, subIssues: { total: 0, completed: 0 } }], 9, { 9: AGREED });
    assert.deepStrictEqual([none.r.status, none.r.body.code, none.calls], [409, 'halted', []]);
});

test('proceedMonitorAnswer: 設計がまだの EPIC は、答えを書くだけで 🙋 を外さない', async () => {
    const qs = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' }];
    const run = async (body) => {
        const calls = [];
        const store = createAnswerStore({ now: () => 0 });
        store.setQuestions(9, { phase: 'triage', round: 1, questions: qs });
        const state = { running: new Map(), answerStore: store, board: { items: [epic({ status: 'Sprint Backlog', hitlLabel: true, labels: [HITL_LABEL] })] } };
        const deps = io(calls, { 9: body }, {}, { 9: [HITL_LABEL] });
        const r = await answerOnce({ store, now: () => 1, onProceed: (n, e, plan) => proceedMonitorAnswer(n, e, plan, { cfg, state, log: () => {}, now: () => 1 }, deps) },
            { issue: 9, answers: [{ q: 'q1', key: 'a' }], proceed: true });
        return { r, calls, store };
    };
    const held = await run(PLAIN);
    assert.deepStrictEqual([held.r.status, held.r.body.held], [200, 9]);
    assert.deepStrictEqual(writes(held.calls), []);
    assert.strictEqual(held.store.get(9), null);
    const go = await run(AGREED);
    assert.strictEqual(go.r.body.released, true);
    assert.deepStrictEqual(writes(go.calls), [['labels', 9]]);
});

test('proceedMonitorAnswer: 俯瞰ボードにまだ無い Issue は、tick の一覧で見分けて止める', async () => {
    const calls = [];
    const state = { running: new Map(), itemsCache: { items: [epic({ status: 'Sprint Backlog', hitlLabel: true, labels: [HITL_LABEL] })] } };
    const r = await proceedMonitorAnswer(9, { round: 1, questions: [] }, { records: [] }, { cfg, state, log: () => {}, now: () => 1 }, io(calls, { 9: PLAIN }, {}, { 9: [HITL_LABEL] }));
    assert.strictEqual(r.body.held, 9);
    assert.deepStrictEqual(writes(calls), []);
});

const post = (port, p) => new Promise((resolve, reject) => {
    const req = http.request({ port, host: '127.0.0.1', method: 'POST', path: p, headers: { 'x-autopilot-token': 'tok' } }, (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; }).on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    });
    req.on('error', reject).end();
});

test('POST /inject: 設計がまだの EPIC は、始める段だけ断る。読めないときも始めない', async () => {
    const state = { paused: false, running: new Map(), board: { items: [epic()] } };
    const reads = [];
    let fail = false;
    const server = await new Promise((resolve) => {
        startHttp({ ...cfg, port: 0, concurrency: 1, httpToken: 'tok' }, state, () => {}, {
            onListening: resolve, readToken: async () => 'r',
            getIssueMeta: async (repo, n) => { reads.push(n); if (fail) throw new Error('boom'); return { body: PLAIN, labels: [], parent: null }; },
        });
    });
    try {
        const { port } = server.address();
        const r = await post(port, '/inject?issue=9&phase=decompose');
        assert.deepStrictEqual([r.status, r.body.code], [409, 'undesigned']);
        fail = true;
        assert.strictEqual((await post(port, '/inject?issue=9&phase=implement')).status, 502);
        assert.deepStrictEqual(reads, [9, 9]);
        assert.strictEqual(state.running.size, 0);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

const boardDeps = (over = {}) => ({
    token: 't',
    listItems: () => [
        { issue: 1, status: 'Backlog', kind: 'EPIC', title: 'e', labels: [] },
        { issue: 2, status: 'Sprint Backlog', kind: 'EPIC', title: 'f', labels: [] },
        { issue: 3, status: 'Sprint Backlog', kind: 'Issue', title: 'k', labels: [] },
    ],
    getBoardEnrichment: () => ({
        1: { subIssues: { total: 1, completed: 0, percent: 0 }, prs: [], parent: null, agreed: false },
        2: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [], parent: null, agreed: true },
        3: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [], parent: { number: 1, title: 'e' }, agreed: null },
    }),
    listHeadPrs: () => [], getHitlActivity: () => ({}), ...over,
});

test('refreshBoard: 合意の行と、始められない理由の EPIC を板に載せる。読めなければ前の値を残す', async () => {
    const state = { running: new Map() };
    const asked = [];
    const deps = boardDeps();
    await refreshBoard(cfg, state, () => {}, { ...deps, getBoardEnrichment: (repo, nums, token, o) => { asked.push(o.bodyOf); return deps.getBoardEnrichment(); } });
    const view = () => state.board.items.map((x) => [x.issue, x.agreed, x.designBlock]);
    const want = [[1, false, 1], [2, true, null], [3, null, 1]];
    assert.deepStrictEqual(view().sort((a, b) => a[0] - b[0]), want);
    assert.deepStrictEqual(asked, [[1, 2]]); // 本文は EPIC の分だけ頼む
    await refreshBoard(cfg, state, () => {}, boardDeps({ getBoardEnrichment: () => { throw new Error('x'); } }));
    assert.deepStrictEqual(view().sort((a, b) => a[0] - b[0]), want);
});

test('refreshBoard: 設計の順番は、設定のビューから読む。読めなければ前の並びと理由を残す（D17）', async () => {
    const state = { running: new Map() };
    const c = { ...cfg, settings: { designView: 5 } };
    const asked = [];
    await refreshBoard(c, state, () => {}, boardDeps({ getViewOrder: async (...a) => { asked.push(a.slice(0, 3)); return [2, 1].map((issue) => ({ issue, stage: null, open: true })); } }));
    assert.deepStrictEqual(asked, [['o', 4, 5]]);
    assert.deepStrictEqual(boardResponse(c, state).designOrder, { view: 5, url: 'https://github.com/orgs/o/projects/4/views/5', numbers: [2, 1], at: 1, error: null, failedAt: null });
    await refreshBoard(c, state, () => {}, boardDeps({ getViewOrder: async () => { throw new Error('HTTP 404'); } }));
    const after = boardResponse(c, state).designOrder;
    assert.deepStrictEqual(after.numbers, [2, 1]);
    assert.match(after.error, /404/);
    assert.strictEqual(state.boardError, null); // 並びだけ読めないことで、板の全部を古いと言わない
    // 設定が無ければ読みに行かない
    const none = { running: new Map() };
    await refreshBoard(cfg, none, () => {}, boardDeps({ getViewOrder: async () => assert.fail('読まない') }));
    assert.strictEqual(boardResponse(cfg, none).designOrder, null);
});

test('getBoardEnrichment: EPIC の分だけ本文を頼み、合意の行の有無だけを残す', async () => {
    let query = '';
    const gh = async (args) => { query = args[args.length - 1]; return JSON.stringify({ data: { repository: { i1: { number: 1, body: AGREED }, i2: { number: 2 } } } }); };
    const r = await getBoardEnrichment('o/r', [1, 2], 't', { gh, bodyOf: [1] });
    assert.match(query, /i1: issue\(number:1\)\{ number state body /);
    assert.doesNotMatch(query, /i2: issue\(number:2\)\{ number state body /);
    assert.deepStrictEqual([r[1].agreed, r[2].agreed], [true, null]);
    assert.strictEqual('body' in r[1], false);
    assert.strictEqual(normalizeBoardEnrichment({ body: PLAIN }).agreed, false);
});

test('getViewOrder: ビューの並びを REST で読み、変わっていなければ前の並びを使う', async () => {
    const first = 'orgs/o/projectsV2/4/views/5/items?per_page=100';
    const calls = [];
    const page = (nums, link) => `HTTP/2.0 200 OK\nEtag: W/"${nums[0]}"\n${link ? `Link: <https://api.github.com/${link}>; rel="next"\n` : ''}\n`
        + JSON.stringify(nums.map((n) => ({ content: n ? { number: n } : null })));
    const gh = async (args, o) => {
        calls.push(o.caller);
        if (args.some((a) => a.startsWith('If-None-Match'))) throw Object.assign(new Error('304'), { stdout: 'HTTP/2.0 304 Not Modified\n\n' });
        return args[args.length - 1] === first ? page([30, 10], 'next') : page([20, 0]);
    };
    const cache = new Map();
    assert.deepStrictEqual((await getViewOrder('o', 4, 5, 't', { gh, cache })).map((x) => x.issue), [30, 10, 20]);
    assert.deepStrictEqual((await getViewOrder('o', 4, 5, 't', { gh, cache })).map((x) => x.issue), [30, 10, 20]);
    assert.deepStrictEqual(calls, ['getViewOrder', 'getViewOrder', 'getViewOrder', 'getViewOrder']);
    await assert.rejects(getViewOrder('o', 4, 9, 't', { gh: async () => { throw Object.assign(new Error('x'), { stdout: 'HTTP/2.0 404 Not Found\n\n' }); }, cache: new Map() }), /404/);
});
