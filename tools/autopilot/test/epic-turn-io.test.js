'use strict';
/** epic-turn-io.test.js — 印を板に載せる所と、「答えた」を受ける口（#6030）。GitHub の I/O は差し替える。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { refreshBoard } = require('../src/daemon');
const { getBoardEnrichment } = require('../src/project');
const { turnAnsweredOnce, writeTurnMark, dropCheckMarks } = require('../src/epic-turn-http');
const { delegateOnce } = require('../src/monitor-answers');
const { renderTurnComment, parseTurnComment } = require('../src/epic-turn');
const { releaseMergeCheckOnce, setReleaseHandover } = require('../src/release-check-http');
const { HITL_LABEL } = require('../src/phases');

const MIN = 60_000;
const T = Date.parse('2027-01-01T00:00:00Z');
const PAGE = 'https://claude.ai/artifact/abc';
const mark = (state, at = T, o = {}) => ({ state, at, fixedAt: null, pr: null, url: null, note: null, ...o });
const epic = (o = {}) => ({ issue: 9, itemId: 'I9', status: 'In Progress', aiStatus: 'Release Check', kind: 'EPIC', hitlLabel: true, labels: [HITL_LABEL], assignees: ['me'], title: 't', ...o });
const extra = (turn, o = {}) => ({ 9: { subIssues: { total: 2, completed: 2, percent: 100 }, prs: [{ number: 5, state: 'OPEN' }], parent: null, agreed: true, turn, ...o } });
function daemon(o = {}) {
    const env = { now: T, item: epic(o.item), enrich: async () => ({}) };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: 'me', statusOrder: [], now: () => env.now, settings: { turnStaleMinutes: 120 } };
    const state = { running: new Map(), ...(o.state || {}) };
    env.state = state;
    env.refresh = async () => {
        await refreshBoard(cfg, state, () => {}, { token: 't', forceFetch: true, listItems: async () => [env.item], getBoardEnrichment: (...a) => env.enrich(...a),
            listHeadPrs: async () => [], getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '' });
        return state.board.items[0];
    };
    return env;
}

test('板に印が載り、2 時間たつと止まった印になる。読めないあいだは、時計では変えない（D38）', async () => {
    const d = daemon();
    d.enrich = async () => extra(mark('checking'));
    assert.deepStrictEqual([(await d.refresh()).turn.state, d.state.board.items[0].turn.stale], ['checking', false]);
    d.now = T + 200 * MIN;
    d.enrich = async () => { throw new Error('down'); };
    assert.strictEqual((await d.refresh()).turn.stale, false);
    d.enrich = async () => extra(mark('checking'));
    assert.strictEqual((await d.refresh()).turn.stale, true);
});

test('コメントが増えて印が読み取りの範囲から外れても、前に見た印を使う', async () => {
    const d = daemon();
    d.enrich = async () => extra(mark('asking', T, { url: PAGE }));
    await d.refresh();
    d.enrich = async () => extra(null);
    assert.strictEqual((await d.refresh()).turn.state, 'asking');
});

test('作る段で見た印は、受け入れ確認の段に進んでも使わない（D23）', async () => {
    const d = daemon({ item: { aiStatus: 'EPIC Decomposed' } });
    d.enrich = async () => extra(mark('checking'), { subIssues: { total: 2, completed: 1, percent: 50 } });
    assert.strictEqual((await d.refresh()).turn, null);
    d.item = epic();
    d.enrich = async () => extra(mark('checking'));
    assert.strictEqual((await d.refresh()).turn, null);
    d.enrich = async () => extra(mark('checking', T + 1));
    assert.strictEqual((await d.refresh()).turn.state, 'checking');
});

test('全部 OK のあとで直し中になると、マージの材料を板に出さない（D48）', async () => {
    const d = daemon({ state: { releaseMerges: { 9: { round: 2, pr: 5, head: 'abcdef1', at: T } } } });
    d.enrich = async () => extra(null);
    assert.strictEqual((await d.refresh()).releaseMerge.pr, 5);
    d.enrich = async () => extra(mark('fixing', T + 1, { fixedAt: T + 1 }));
    assert.strictEqual((await d.refresh()).releaseMerge, null);
});

test('渡した答えを AI が 2 時間読まなければ、止まった印が付く（D38）', async () => {
    const d = daemon({ item: { hitlLabel: false, labels: [] }, state: { releaseHandovers: { 9: { at: T } } } });
    d.enrich = async () => extra(null);
    assert.strictEqual((await d.refresh()).releaseHandover.stale, false);
    d.now = T + 120 * MIN;
    assert.strictEqual((await d.refresh()).releaseHandover.stale, true);
});

test('getBoardEnrichment: コメントは EPIC の分だけ、更新の新しい順に頼む', async () => {
    let q = '';
    await getBoardEnrichment('o/r', [1, 9], 't', { bodyOf: [9], gh: async (args) => { q = args.join(' '); return '{"data":{"repository":{}}}'; } });
    assert.match(q, /i9: issue\(number:9\)\{[^}]*body comments\(first:10,orderBy:\{field:UPDATED_AT,direction:DESC\}\)/);
    assert.strictEqual(q.match(/comments\(/g).length, 1);
});

const answered = async (turn, comments) => {
    const posted = [];
    const item = { issue: 9, kind: 'EPIC', turn };
    const state = { running: new Map(), board: { items: [item] } };
    const r = await turnAnsweredOnce({ cfg: { repo: 'o/r' }, state, log: () => {}, now: () => T + 5 }, 9, { botToken: async () => 'b', readToken: async () => 'r',
        applyCommentPlans: async (repo, n, planFn) => { const p = planFn(comments); posted.push(...p); return p; } });
    return { r, posted, item, state };
};
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };

test('「答えた」を押すと、印が「答えを読んでいます」に替わる（M7）', async () => {
    const ask = mark('asking', T, { url: PAGE });
    const { r, posted, item, state } = await answered({ ...ask, stale: false }, [{ id: '1', user: BOT, body: renderTurnComment(ask) }]);
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual([posted[0].action, posted[0].keepId, parseTurnComment(posted[0].body).state], ['patch', '1', 'reading']);
    assert.strictEqual(item.turn.state, 'reading');
    assert.strictEqual(state.turnMarks.get(9).state, 'reading');
});

test('「答えた」を押したときに、もう AI が先へ進めていたら、書かずにいまの姿に直す（D1）', async () => {
    const { r, posted, item } = await answered(mark('asking', T, { url: PAGE }), [{ id: '1', user: BOT, body: renderTurnComment(mark('designing', T + 1)) }]);
    assert.deepStrictEqual([r.status, r.body.unchanged, posted.length, item.turn.state], [200, true, 0, 'designing']);
    assert.strictEqual((await answered(null, [])).r.status, 409);
});

test('writeTurnMark: 前の印を 1 つのコメントで書きかえる', async () => {
    const plans = [];
    const io = { applyCommentPlans: async (repo, n, f) => { const p = f([{ id: '4', user: BOT, body: renderTurnComment(mark('fixing', T, { fixedAt: T })) }]); plans.push(...p); return p; } };
    const m = await writeTurnMark('o/r', 9, { state: 'done' }, T + 3, 'b', io);
    assert.deepStrictEqual([plans.length, plans[0].action, m.state, m.fixedAt], [1, 'patch', 'done', T + 3]);
});

test('マージの確かめ: 直し中・直したあと確かめ直していないなら断る（D48・D1）', async () => {
    const run = (state) => releaseMergeCheckOnce({ cfg: { repo: 'o/r' }, log: () => {}, state: { running: new Map(), releaseMerges: { 9: { pr: 5, head: 'abcdef1', at: T } },
        board: { items: [{ issue: 9, status: 'In Progress', aiStatus: 'Release Check', hitl: true }] } } }, 9,
    { readToken: async () => 'r', listIssueComments: async () => [{ id: '1', user: BOT, body: renderTurnComment(mark(state, T + 1, { fixedAt: T + 1 })) }] });
    assert.deepStrictEqual([(await run('fixing')).status, (await run('fixing')).body.code], [409, 'fixing']);
    assert.strictEqual((await run('done')).body.code, 'fixed-after-ok');
});

test('POST /epic-turn/answered の口: GET は 405、番号が無ければ 400、ほかの道は扱わない', async () => {
    const { handleEpicTurnHttp } = require('../src/epic-turn-http');
    const call = (method, target) => new Promise((resolve) => {
        let status = null;
        const res = { writeHead: (s) => { status = s; }, end: () => resolve(status) };
        const handled = handleEpicTurnHttp({ method, resume() {} }, res, new URL(target, 'http://x.test'), { cfg: {}, state: {}, log() {} });
        if (!handled) resolve('not-handled');
    });
    assert.strictEqual(await call('GET', '/epic-turn/answered?issue=3'), 405);
    assert.strictEqual(await call('POST', '/epic-turn/answered'), 400);
    assert.strictEqual(await call('POST', '/epic-turn/other'), 'not-handled');
});

test('答えを渡したら、それより前の確かめの印では人間の番に戻さない。新しい印は使う（D22）', async () => {
    const d = daemon();
    d.enrich = async () => extra(mark('checking'));
    d.now = T + 200 * MIN;
    assert.strictEqual((await d.refresh()).turn.stale, true);
    setReleaseHandover(d.state, 9, { at: d.now, read: null });
    assert.strictEqual(d.state.board.items[0].turn, null, '押した行は、すぐ変わる（D2）');
    d.item = epic({ hitlLabel: false, labels: [] });
    const x = await d.refresh();
    assert.deepStrictEqual([x.turn, x.releaseHandover.stale], [null, false]);
    d.enrich = async () => extra(mark('fixing', d.now + 1));
    assert.strictEqual((await d.refresh()).turn.state, 'fixing');
});

test('daemon を再起動しても、全部 OK・渡した答えより前の確かめの印は使わない', async () => {
    const ok = daemon({ state: { releaseMerges: { 9: { round: 2, pr: 5, head: 'abcdef1', at: T + 1 } } } });
    ok.enrich = async () => extra(mark('checking'));
    const x = await ok.refresh();
    assert.deepStrictEqual([x.turn, x.releaseMerge.pr], [null, 5]);
});

test('worker の結果が出たら、古い確かめの印を板からもすぐ外す', async () => {
    const d = daemon();
    d.enrich = async () => extra(mark('checking'));
    await d.refresh();
    dropCheckMarks(d.state, 9, T + 1);
    assert.strictEqual(d.state.board.items[0].turn, null);
});

test('確認の番があるあいだは、設計の印を載せない（D18）。合意の行が無い Backlog の EPIC には載せる（D38）', async () => {
    const d = daemon();
    d.enrich = async () => extra(mark('reading'));
    assert.strictEqual((await d.refresh()).turn, null);
    d.item = epic({ status: 'Backlog' });
    d.enrich = async () => extra(mark('designing', T + 1), { agreed: false });
    assert.strictEqual((await d.refresh()).turn.state, 'designing');
});

test('「答えた」を待つあいだに板が読み直されても、新しい板の行が変わる', async () => {
    const ask = mark('asking', T, { url: PAGE });
    const state = { running: new Map(), board: { items: [{ issue: 9, kind: 'EPIC', turn: ask }] } };
    await turnAnsweredOnce({ cfg: { repo: 'o/r' }, state, log: () => {}, now: () => T + 5 }, 9, { botToken: async () => 'b', readToken: async () => 'r',
        applyCommentPlans: async (repo, n, f) => { state.board = { items: [{ issue: 9, kind: 'EPIC', turn: ask }] }; return f([{ id: '1', user: BOT, body: renderTurnComment(ask) }]); } });
    assert.strictEqual(state.board.items[0].turn.state, 'reading');
});

test('答えを渡すとき、板を読んだあとで AI が直し始めていたら、渡さずにいまの姿に直す（D1・M5）', async () => {
    const run = async (turn, comments) => {
        const edits = [];
        const item = { issue: 9, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true, labels: [HITL_LABEL, '🧭 tracking'], prs: [], agreed: true, turn };
        const state = { running: new Map(), board: { items: [item] } };
        const r = await delegateOnce({ cfg: { repo: 'o/r' }, state, log: () => {}, now: () => T + 5 }, { issue: 9 }, { botToken: async () => 'b', readToken: async () => 'r',
            getIssueMeta: async () => ({ state: 'OPEN', labels: [HITL_LABEL], body: '合意: x', parent: null }), listIssueComments: async () => comments,
            editLabels: async (...a) => { edits.push(a); }, findPrForIssue: async () => null, postIssueComment: async () => {}, readExhaustion: () => null });
        return { r, item, edits };
    };
    const now = [{ id: '1', user: BOT, body: renderTurnComment(mark('fixing', T + 1, { fixedAt: T + 1 })) }];
    const a = await run(null, now);
    assert.deepStrictEqual([a.r.status, a.r.body.code, a.r.body.notNow, a.item.turn.state, a.edits.length], [409, 'ai-turn', true, 'fixing', 0]);
    // 直し中と分かっていて ⋯ から渡すのは、いままでどおり受ける（印の付けっぱなしから抜ける道・M11）
    const b = await run(mark('fixing', T + 1), now);
    assert.deepStrictEqual([b.r.status, b.edits.length], [200, 1]);
    assert.strictEqual((await run(null, [])).r.status, 200);
});

test('マージの確かめで断ったら、板の材料も消す（D1・D48）', async () => {
    const item = { issue: 9, kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', hitl: true, releaseMerge: { pr: 5 } };
    await releaseMergeCheckOnce({ cfg: { repo: 'o/r' }, log: () => {}, now: () => T + 5, state: { running: new Map(), releaseMerges: { 9: { pr: 5, head: 'abcdef1', at: T } }, board: { items: [item] } } }, 9,
        { readToken: async () => 'r', listIssueComments: async () => [{ id: '1', user: BOT, body: renderTurnComment(mark('fixing', T + 1, { fixedAt: T + 1 })) }] });
    assert.deepStrictEqual([item.releaseMerge, item.turn.state], [null, 'fixing']);
});
