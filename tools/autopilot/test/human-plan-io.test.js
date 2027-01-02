'use strict';
/** human-plan-io.test.js — 予定を板に載せる所・済み・案の口（#6182）。GitHub の I/O は差し替える。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { refreshBoard } = require('../src/daemon');
const { getBoardEnrichment } = require('../src/project');
const P = require('../src/human-plan');
const IO = require('../src/human-plan-io');
const { HITL_LABEL } = require('../src/phases');

const T = Date.parse('2027-01-05T03:00:00Z');
const BOT = { __typename: 'Bot', type: 'Bot', login: 'smalruby3-editor-bot', databaseId: 297607354, id: 297607354 };
const HUMAN = { __typename: 'User', login: 'owner' };
const BODY = '人間がすること: 2027-01-01 人間 a\n人間がすること: 2027-03-20 ホスト b';
const A = P.planId('2027-01-01', 'a');

/** GitHub の代わり。本文・コメント・「次に見る日」を持つ */
function world(o = {}) {
    const gh = { body: BODY, author: HUMAN, editors: [], comments: [], look: null, closed: false, writes: [], fail: {}, enrichDown: false, ...o.gh };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, projectId: 'P', fields: { 次に見る日: { id: 'F' } }, assignee: 'me', statusOrder: [], now: () => w.now, settings: {} };
    const state = { running: new Map(), paused: false, pausedBy: null, ...(o.state || {}) };
    const write = (kind, fn) => async (...a) => { if (gh.fail[kind]) throw new Error(`${kind} down`); gh.writes.push(kind); return fn(...a); };
    const deps = {
        token: 't', forceFetch: true, botToken: async () => 'b', readToken: async () => 'r',
        listItems: async () => [{ issue: 9, itemId: 'I9', status: 'Backlog', kind: 'Issue', hitlLabel: true, labels: [HITL_LABEL], assignees: ['me'], title: 't', lookDate: gh.look }],
        getBoardEnrichment: async (repo, ns, token, d) => {
            if (gh.enrichDown) throw new Error('down');
            assert.ok(d.planOf.includes(9));
            return { 9: { issueState: gh.closed ? 'CLOSED' : 'OPEN', subIssues: { total: 0, completed: 0, percent: 0 }, prs: [], parent: null, agreed: null, turn: null, releaseComments: [],
                plan: { body: gh.body, author: gh.author, editors: gh.editors, editCount: gh.editors.length, comments: gh.comments.map((c) => ({ body: c.body, author: c.user })) } } };
        },
        listHeadPrs: async () => [], getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '',
        resolvePermissions: async () => { if (gh.fail.permissions) throw new Error('permissions down'); return { owner: 'admin', stranger: 'read' }; },
        applyCommentPlans: write('comment', async (repo, n, fn) => {
            for (const p of fn(gh.comments)) {
                if (p.action === 'post') gh.comments.push({ id: gh.comments.length + 1, body: p.body, user: BOT });
                if (p.action === 'patch') gh.comments.find((c) => c.id === p.keepId).body = p.body;
            }
        }),
        setDateField: write('date', async (c, itemId, field, v) => { gh.look = v; }),
        updateIssueBody: write('body', async (repo, n, body) => { gh.body = body; }),
        listIssueComments: async () => gh.comments,
        setTimer: (fn) => { w.timer = fn; return 1; }, clearTimer: () => {},
        runPhase: async (p) => o.worker(p, gh),
    };
    const w = { gh, cfg, state, deps, now: T };
    const ctx = { cfg, state, log: () => {}, deps };
    w.refresh = async () => { await refreshBoard(cfg, state, () => {}, deps); return state.board.items[0]; };
    w.view = () => P.humanPlanView(state.board.items[0], '2027-01-05');
    w.act = (action, body = {}) => IO.humanPlanOnce(ctx, action, 9, body, deps);
    w.reconcile = () => IO.reconcileLook(cfg, state, () => {}, deps);
    return w;
}

test('D95: 板の 1 回の問い合わせに、本文・書いた人・書きかえた人の全部・控えを足す。合意の行（EPIC だけ）は読まない', async () => {
    let query = '';
    const r = await getBoardEnrichment('o/r', [9], 't', { planOf: [9], gh: async (args) => {
        query = args.join(' ');
        return JSON.stringify({ data: { repository: { i9: { number: 9, state: 'OPEN', body: BODY, author: HUMAN, userContentEdits: { totalCount: 2, nodes: [{ editor: HUMAN }, { editor: null }] }, comments: { nodes: [{ body: 'x', author: BOT }] } } } } });
    } });
    assert.match(query, /userContentEdits\(first:100\)/);
    assert.deepStrictEqual([r[9].agreed, r[9].plan.editors, r[9].plan.editCount, r[9].plan.comments.length], [null, [HUMAN, null], 2, 1]);
});

test('W1・W6: 板に予定が載る。権限を確かめられない回は、前の予定を残す', async () => {
    const w = world();
    assert.strictEqual((await w.refresh()).humanPlan.entries.length, 2);
    w.gh.fail.permissions = true;
    assert.strictEqual((await w.refresh()).humanPlan.entries.length, 2);
    w.gh.fail = {}; w.gh.enrichDown = true;
    assert.strictEqual((await w.refresh()).humanPlan.entries.length, 2);
    const first = world({ gh: { fail: { permissions: true } } });
    assert.strictEqual((await first.refresh()).humanPlan, null);
});

test('W4: ［今回の分は済んだ］で、済みを Issue に残し、次の予定の日を写し、行が消える。入れ直しても同じ。Issue は閉じない', async () => {
    const w = world({ gh: { look: '2027-01-01' } });
    await w.refresh();
    const r = await w.act('done', { id: A });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(w.view().show, false);
    assert.strictEqual(w.gh.look, '2027-03-20');
    assert.deepStrictEqual(w.gh.writes, ['comment', 'date']);
    w.state.board = null; w.state.itemsCache = null;
    await w.refresh();
    assert.deepStrictEqual([w.view().show, w.view().date], [false, '2027-03-20']);
});

test('D85: 続けて押した 2 回目・前の行から押したものは受けない', async () => {
    const w = world();
    await w.refresh();
    const [a, b] = await Promise.all([w.act('done', { id: A }), w.act('done', { id: A })]);
    assert.deepStrictEqual([a.status, b.status], [200, 409]);
    assert.strictEqual((await w.act('done', { id: A })).status, 409);
    assert.strictEqual(P.parsePlanRecord(w.gh.comments[0].body).done.length, 1);
});

test('D61・D96: 人間の停止中でも済みは効く。認証の停止中は断る。GitHub に書けないときは断り、行は残る', async () => {
    const w = world({ state: { paused: true, pausedBy: 'human' } });
    await w.refresh();
    w.gh.fail.comment = true;
    assert.strictEqual((await w.act('done', { id: A })).status, 502);
    assert.strictEqual(w.view().show, true);
    w.gh.fail = {};
    w.state.pausedBy = 'auth';
    assert.strictEqual((await w.act('done', { id: A })).status, 409);
    w.state.pausedBy = 'human';
    assert.strictEqual((await w.act('done', { id: A })).status, 200);
});

test('W4: 済みを書けて「次に見る日」を書けなかったら、行は消し、次の読み直しで日を書く', async () => {
    const w = world({ gh: { look: '2027-01-01', fail: { date: true } } });
    await w.refresh();
    assert.strictEqual((await w.act('done', { id: A })).status, 200);
    await w.refresh();
    assert.strictEqual(w.view().show, false);
    w.gh.fail = {};
    await w.reconcile();
    assert.strictEqual(w.gh.look, '2027-03-20');
});

test('D58: 予定の日を「次に見る日」へ写す。人間が替えた日は戻さない。同じなら書かない', async () => {
    const w = world();
    await w.refresh(); await w.reconcile();
    assert.strictEqual(w.gh.look, '2027-01-01');
    await w.refresh(); w.gh.writes = [];
    await w.reconcile();
    assert.deepStrictEqual(w.gh.writes, []);
    w.gh.look = '2027-02-01';
    await w.refresh(); await w.reconcile();
    assert.deepStrictEqual([w.gh.look, w.gh.writes.length, w.view().show], ['2027-02-01', 0, false]);
});

test('D88: 予定を書く前に人間が決めていた早い日は、その日が来ても、予定の日で上書きしない', async () => {
    const w = world({ gh: { body: '人間がすること: 2027-03-20 人間 a', look: '2027-01-10' } });
    await w.refresh(); await w.reconcile();
    assert.strictEqual(w.gh.look, '2027-01-10');
    w.now = Date.parse('2027-01-10T03:00:00Z');
    await w.refresh(); await w.reconcile();
    assert.strictEqual(w.gh.look, '2027-01-10');
    assert.strictEqual(P.humanPlanView(w.state.board.items[0], '2027-01-10').show, true);
});

test('D58: ほかの担当の Issue・認証の停止中は、日を書かない', async () => {
    const w = world();
    await w.refresh();
    w.state.board.items[0].owner = 'other';
    await w.reconcile();
    w.state.board.items[0].owner = 'me';
    w.state.pausedBy = 'auth';
    await w.reconcile();
    assert.deepStrictEqual(w.gh.writes, []);
});

const DRAFT = [{ at: '2027-01-01', who: 'host', what: '測る' }];
const good = (p) => { fs.writeFileSync(p.env.AUTOPILOT_ANSWER_FILE, JSON.stringify({ plan: DRAFT })); fs.writeFileSync(p.resultFile, JSON.stringify({ issue: 0, phase: 'human-plan', signal: 'done', summary: 's', hitl: false })); return { ok: true }; };
const settle = async (w) => { await Promise.all([...(w.state.humanPlanJobs || new Map()).values()].map((j) => j.promise)); };

test('W5・D94: AI に渡すのは、信じてよい人の文だけ。案は Issue の本文にはまだ書かない', async () => {
    let material;
    const w = world({ gh: { body: '本文' }, worker: (p) => { material = JSON.parse(fs.readFileSync(path.join(p.cwd, 'material.json'), 'utf8')); return good(p); } });
    await w.refresh();
    assert.strictEqual((await w.act('draft')).status, 200);
    assert.strictEqual(w.view().state, 'drafting');
    assert.strictEqual((await w.act('draft')).status, 409); // D93
    await settle(w);
    assert.strictEqual(material.body, '本文');
    assert.deepStrictEqual([w.view().state, w.gh.body], ['draft', '本文']);
});

test('W5: ［これでよい］で本文に予定を書く。［違う］で案を消す（D60）。停止中でも効き、書けなければ案は残る（D91）', async () => {
    const start = async () => { const w = world({ gh: { body: '本文' }, worker: good }); await w.refresh(); await w.act('draft'); await settle(w); w.state.paused = true; w.state.pausedBy = 'human'; return w; };
    const w = await start();
    const id = () => w.state.board.items[0].humanPlan.draftId;
    w.gh.fail.body = true;
    assert.strictEqual((await w.act('accept', { id: id() })).status, 502);
    assert.strictEqual(w.view().state, 'draft');
    w.gh.fail = {};
    assert.strictEqual((await w.act('accept', { id: 'old' })).status, 409);
    assert.strictEqual((await w.act('accept', { id: id() })).status, 200);
    assert.deepStrictEqual([w.view().state, w.view().entry.what], ['due', '測る']);
    assert.match(w.gh.body, /^本文\n[\s\S]*人間がすること: 2027-01-01 ホスト 測る/);
    const x = await start();
    assert.strictEqual((await x.act('reject', { id: x.state.board.items[0].humanPlan.draftId })).status, 200);
    assert.deepStrictEqual([x.view().state, x.gh.body], ['empty', '本文']);
});

test('D92: 案のあいだに人間が予定を書いたら、［これでよい］でも人間のものを使う', async () => {
    const w = world({ gh: { body: '本文' }, worker: good });
    await w.refresh(); await w.act('draft'); await settle(w);
    const id = w.state.board.items[0].humanPlan.draftId;
    w.gh.body = BODY;
    assert.strictEqual((await w.act('accept', { id })).status, 409);
    assert.deepStrictEqual([w.gh.body, w.view().entry.what], [BODY, 'a']);
});

test('D60: 停止中は AI に頼めない。D95: 外の人が本文に書いた Issue は、理由を添えて断る', async () => {
    const w = world({ gh: { body: '本文' }, worker: good, state: { paused: true, pausedBy: 'human' } });
    await w.refresh();
    const r = await w.act('draft');
    assert.deepStrictEqual([r.status, /一時停止中です/.test(r.body.error)], [409, true]);
    const x = world({ gh: { body: '本文', author: { __typename: 'User', login: 'stranger' } }, worker: () => assert.fail('起こさない') });
    await x.refresh();
    const o = await x.act('draft');
    assert.deepStrictEqual([o.status, /外の人/.test(o.body.error)], [409, true]);
});

test('D93: 30 分たっても案が来なければ、頼む前に戻す。遅れて届いた案は使わない', async () => {
    let done;
    const w = world({ gh: { body: '本文' }, worker: (p) => new Promise((ok) => { done = () => ok(good(p)); }) });
    await w.refresh(); await w.act('draft');
    await new Promise((r) => setImmediate(r));
    const jobs = [...w.state.humanPlanJobs.values()].map((j) => j.promise);
    w.timer();
    assert.strictEqual(w.view().state, 'empty');
    done(); await Promise.all(jobs);
    assert.strictEqual(w.view().state, 'empty');
});

test('D93: 時間切れのあとは前の worker を止め、頼み直した worker と端末を取り合わない', async () => {
    const runs = [];
    const w = world({ gh: { body: '本文' }, worker: (p) => new Promise((ok) => { runs.push({ p, ok }); }) });
    const tick = () => new Promise((r) => setTimeout(r, 5));
    await w.refresh(); await w.act('draft'); await tick();
    assert.strictEqual(runs[0].p.shouldStop(), false);
    w.timer();
    assert.strictEqual(runs[0].p.shouldStop(), true);
    await w.act('draft'); await tick();
    assert.deepStrictEqual([runs.length, runs[1].p.shouldStop(), runs[0].p.session === runs[1].p.session], [2, false, false]);
    runs[0].ok({ ok: false }); runs[1].ok(good(runs[1].p));
    await settle(w);
    assert.strictEqual(w.view().state, 'draft');
});

test('W5: AI が「足りないこと」や「あやしい文」を返したら、その文を行に出す', async () => {
    for (const r of [{ signal: 'error', summary: 's', error: '日が書いてありません' }, { signal: 'hitl', hitl: true, summary: 's', reason: '日が書いてありません' }]) {
        const w = world({ gh: { body: '本文' }, worker: (p) => { fs.writeFileSync(p.resultFile, JSON.stringify({ issue: 0, phase: 'human-plan', hitl: false, ...r })); return { ok: true }; } });
        await w.refresh(); await w.act('draft'); await settle(w);
        assert.strictEqual(w.state.board.items[0].humanPlan.draftWhy, '日が書いてありません');
    }
});

test('GitHub の失敗の文に、gh のコマンド行を出さない。上限なら戻る時刻を出す', async () => {
    const w = world({ gh: { body: '本文' } });
    await w.refresh();
    w.deps.getBoardEnrichment = async () => { throw new Error('Command failed: gh api --method PATCH -f body=本文'); };
    const r = await w.act('draft');
    assert.deepStrictEqual([r.status, /Command failed|body=/.test(r.body.error)], [502, false]);
    w.deps.getBoardEnrichment = async () => { throw new Error('gh: API rate limit exceeded for installation ID 1'); };
    assert.match((await w.act('draft')).body.error, /上限に達しました/);
});

test('W5: AI が書けなかったら、頼む前に戻して、そう出す', async () => {
    const w = world({ gh: { body: '本文' }, worker: () => ({ ok: false, reason: 'x' }) });
    await w.refresh(); await w.act('draft'); await settle(w);
    assert.deepStrictEqual([w.view().state, w.state.board.items[0].humanPlan.draftFailed], ['empty', true]);
});
