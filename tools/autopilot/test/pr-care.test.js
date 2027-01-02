'use strict';
/**
 * pr-care.test.js — 小さなタスクの PR の行の、CI とぶつかりの理由・自動の直し（#6175・EPIC #6055 の C1〜C3）。GitHub の I/O は差し替える。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const fixIo = require('../src/screen-fix-io');
const { watchScreens } = require('../src/screen-check-io');
const { screenMergeCheck } = require('../src/screen-approve-io');
const human = require('../src/human-action');
const { deskModel, deskAiCount } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { smallModel } = require('../src/monitor-finished');
const { rereadOnce } = require('../src/merged-io');
const project = require('../src/project');
const daemon = require('../src/daemon');
const { MONITOR_HTML } = require('../src/monitor');
const { world: screenWorld, CI } = require('./helpers/screen-world');

const REPO = 'https://github.com/smalruby/smalruby3-editor';
const V = (c) => c.repeat(40);
const SORT = { pr: 10, kind: 'human', shot: 'aaaaaaa', label: 'x', reason: 'r', when: 'w', points: [], check: {} };
const ROWS = {
    'PR を見る': {},
    'PR を見る（AI が確かめた）': { status: 'DoD', screenSort: { ...SORT, kind: 'ai', before: true } },
    画面を見る: { status: 'DoD', screenSort: SORT },
    認める: { status: 'DoD', screenSort: { ...SORT, check: { state: 'ok' } } },
    動作の確認: { status: 'DoD' },
};
const tick = () => new Promise((res) => { setImmediate(res); });

/** 板を読み直すたびに、GitHub の様子（w.pr）を 1 件の行に映す */
function world(row = {}, others = []) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'care-')) };
    const w = { env, clock: 1000, pr: { head: V('a'), mergeable: 'MERGEABLE', ci: 'success' }, fixes: [], result: async () => true };
    w.boot = () => { w.state = { running: new Map(), paused: false, screenFixes: fixIo.loadFixes({ env }), persistScreenFixes: true }; w.ctx = {
        cfg: { now: () => w.clock }, state: w.state, env, log: () => {},
        fixScreen: async (t) => { w.fixes.push(t.kind); return w.result(t); },
    }; };
    w.boot();
    w.read = (o = {}) => {
        Object.assign(w.pr, o);
        w.clock += 1000;
        const it = { issue: 1, itemId: 'x', title: 't1', url: `${REPO}/issues/1`, status: 'Review', kind: 'Issue', hitl: true, labels: [], ...row, prs: [{ number: 10, state: 'OPEN', base: 'develop', url: `${REPO}/pull/10`, ...w.pr }] };
        const items = [it, ...others];
        fixIo.attachCare(items, w.state, { at: w.clock });
        w.state.board = { updatedAt: w.clock, items };
        return it;
    };
    w.watch = async () => { await watchScreens(w.ctx, { changeBetween: async () => ({ own: [], develop: [] }) }); await tick(); await tick(); };
    /** 読んで、見張る */
    w.look = async (o) => { w.read(o); await w.watch(); return w.row(); };
    w.row = () => {
        const board = { ...w.state.board, running: [...w.state.running.keys()].map((issue) => ({ issue })), paused: w.state.paused, monitorQuestions: [] };
        w.desk = deskModel({ board, inbox: inboxModel(board, null), forYou: human.forYouModel(board, { repoUrl: REPO }), blocked: [], tasks: null, today: '2027-01-02', query: '' });
        const r = w.desk.next;
        return r && { button: r.button, now: r.now, why: r.w.why || '', w: r.w };
    };
    return w;
}
const HEAD = { failure: 'CI が落ちています', clash: 'develop とぶつかっています' };

for (const [name, row] of Object.entries(ROWS)) {
    test(`C1・D15・D67: 「${name}」の行は、4 つの様子のどれでも残り、ボタンはもとのままで、理由が 1 行出る`, () => {
        const w = world(row);
        w.state.paused = false;
        w.read();
        const before = w.row();
        assert.strictEqual(before.why, '');
        const cases = [[{ ci: 'failure' }, 'CI が落ちています。AI が直します'], [{ ci: 'pending' }, 'CI が流れています'],
            [{ ci: 'success', mergeable: 'CONFLICTING' }, 'develop とぶつかっています。AI が直します'], [{ mergeable: 'MERGEABLE', ci: null }, 'CI の様子は分かりません'], [{ ci: 'none' }, 'CI の様子は分かりません']];
        for (const [o, why] of cases) {
            w.read(o);
            const r = w.row();
            assert.deepStrictEqual([r.button, r.w.act, r.why], [before.button, before.w.act, why]);
            assert.doesNotMatch(r.now, /コンフリクト|落ち/, '理由は 1 か所にだけ出す');
        }
    });
}
test('C1・D68: EPIC・EPIC の子・止まった行は変えない（理由を足さず、ぶつかった子は［コンフリクトを解消してもらう］のまま）', async () => {
    const epic = { issue: 6, title: 'e', kind: 'EPIC', tracker: true, status: 'In Progress', hitl: false, labels: [], prs: [] };
    for (const [row, others] of [[{ parent: { number: 6 } }, [epic]], [{ parent: { number: 6, epic: true } }, []], [{ parent: { number: 6 } }, []], [{ status: 'Blocked' }, []], [{ kind: 'EPIC', tracker: true }, []]]) {
        const w = world(row, others);
        assert.strictEqual(w.read({ ci: 'failure' }).care, null, JSON.stringify(row));
        await w.look({ mergeable: 'CONFLICTING' });
        assert.deepStrictEqual(w.fixes, []);
    }
    const w = world({ parent: { number: 6 } }, [epic]);
    w.read({ mergeable: 'CONFLICTING' });
    assert.strictEqual(w.row().button, 'コンフリクトを解消してもらう');
});
test('C1・D37: 親が EPIC でないものは小さなタスク。topic 宛ての PR・ホストで続けるものは相手にしない', () => {
    assert.ok(world({ parent: { number: 6, epic: false } }).read().care);
    assert.strictEqual(world({ labels: ['🖥 ホストで続ける'] }).read().care, null);
    assert.strictEqual(world().read({ base: 'topic/x' }).care, null);
});
test('C1・D5: 停止中の落ちた行は「再開すると AI が直します」。始めず、再開のあとに始める', async () => {
    const w = world();
    w.state.paused = true;
    for (const [o, head] of [[{ ci: 'failure' }, HEAD.failure], [{ mergeable: 'CONFLICTING' }, HEAD.clash]]) {
        assert.strictEqual((await w.look(o)).why, `${head}。再開すると AI が直します`);
    }
    assert.deepStrictEqual(w.fixes, []);
    w.state.paused = false;
    await w.look();
    assert.deepStrictEqual(w.fixes, ['conflict']);
});
test('C2・D66・D79: 直し始める前は「AI が直します」、始まったら「AI が直しています」。直ると理由が消える。直すあいだも AI の数には入れない', async () => {
    const w = world();
    let done;
    w.result = () => { w.state.running.set(1, { phase: 'resolve-conflict' }); return new Promise((r) => { done = (v) => { w.state.running.clear(); r(v); }; }); };
    w.read({ ci: 'failure' });
    assert.match(w.row().why, /AI が直します$/);
    await w.watch();
    const r = w.row();
    assert.deepStrictEqual([r.button, r.why], ['PR を見る', 'CI が落ちています。AI が直しています']);
    const board = { ...w.state.board, running: [{ issue: 1 }] };
    assert.deepStrictEqual(deskAiCount(board.items), { epics: 0, small: 0 });
    assert.deepStrictEqual(smallModel({ board, desk: w.desk, blocked: [], today: '2027-01-02', query: '' }).rows, []);
    // D36: 直している途中に CI を読めなくなっても「AI が直しています」を残す
    w.read({ ci: null });
    assert.match(w.row().why, /AI が直しています$/);
    w.read({ ci: 'failure' });
    done(true);
    await tick(); await tick();
    assert.strictEqual(w.row().why, 'CI が流れています', '読み直すまでのあいだ、落ちているとも直すとも言わない');
    assert.strictEqual((await w.look({ head: V('b'), ci: 'success' })).why, '');
    assert.deepStrictEqual(w.fixes, ['ci']);
});
test('C2・D12: 同じ版のぶつかりを直すのは 1 回。直せなければ、develop だけが進んでも直し直さない。版が変われば、また直す', async () => {
    const w = world();
    w.result = async () => false;
    await w.look({ mergeable: 'CONFLICTING' });
    assert.strictEqual(w.row().why, 'develop とぶつかっています。AI では直せませんでした');
    await w.look({ mergeable: 'UNKNOWN' });
    assert.strictEqual(w.row().why, 'develop とぶつかっています。AI では直せませんでした', '計算し直しのあいだも、ぶつかりのまま');
    await w.look({ mergeable: 'CONFLICTING' });
    assert.deepStrictEqual(w.fixes, ['conflict']);
    await w.look({ head: V('b') });
    assert.deepStrictEqual(w.fixes, ['conflict', 'conflict']);
});
test('C2・D11・D62: CI は 2 回まで。失敗した直しも数える。1 度通ったら数え直し、新しい PR も数え直す', async () => {
    const w = world();
    w.result = async () => false;
    await w.look({ ci: 'failure' });
    await w.look();
    await w.look();
    assert.deepStrictEqual(w.fixes, ['ci', 'ci']);
    assert.strictEqual(w.row().why, 'CI が落ちています。AI では直せませんでした');
    await w.look({ head: V('b') });
    assert.strictEqual(w.fixes.length, 2, '続けて落ちているあいだは、版が変わっても数え直さない');
    await w.look({ ci: 'success' });
    await w.look({ ci: 'failure' });
    assert.strictEqual(w.fixes.length, 3);
    await w.look(); await w.look();
    assert.strictEqual(w.fixes.length, 4);
    await w.look({ number: 11 });
    assert.strictEqual(w.fixes.length, 5);
});
test('C2: 直した push より前に読み始めた板の「落ちた」では、2 回目を始めない', async () => {
    const w = world();
    await w.look({ ci: 'failure' });
    w.clock -= 1000; // 直しが終わる前に読み始めていた回
    w.read();
    w.clock -= 1000;
    await w.watch();
    assert.deepStrictEqual(w.fixes, ['ci']);
});
test('C2: CI がまだ流れているうちは、落ちたものがあっても、そろうまで始めない', async () => {
    const w = world();
    assert.strictEqual((await w.look({ ci: 'failure', ciOpen: true })).why, 'CI が落ちています。AI が直します');
    assert.deepStrictEqual(w.fixes, []);
    await w.look({ ciOpen: false });
    assert.deepStrictEqual(w.fixes, ['ci']);
});
test('C1・C2・D10・D64: 一緒のときは、ぶつかりを先に直し、行にもぶつかりを出す。直せなければ CI の直しに進まない。回数は別', async () => {
    const w = world();
    w.result = async () => false;
    assert.match((await w.look({ mergeable: 'CONFLICTING', ci: 'failure' })).why, /^develop とぶつかっています/);
    await w.look(); await w.look();
    assert.deepStrictEqual(w.fixes, ['conflict']);
    await w.look({ mergeable: 'MERGEABLE' });
    await w.look(); await w.look();
    assert.deepStrictEqual(w.fixes, ['conflict', 'ci', 'ci']);
});
test('C2・D8: 入れ直しで途中で切れた直しは、数えずにやり直す。済んだ回数と、直せなかった版は、入れ直しても覚えている', async () => {
    const w = world();
    w.result = async () => false;
    await w.look({ ci: 'failure' });
    w.result = () => new Promise(() => {});
    await w.look();
    w.boot();
    w.result = async () => false;
    await w.look(); await w.look(); await w.look();
    assert.strictEqual(w.fixes.length, 3, '1 回目 → 切れた回 → やり直し');
    w.boot();
    await w.look();
    assert.strictEqual(w.fixes.length, 3);
    assert.match(w.row().why, /直せませんでした$/);
    const x = world();
    x.result = async () => false;
    await x.look({ mergeable: 'CONFLICTING' });
    x.boot();
    await x.look();
    assert.deepStrictEqual(x.fixes, ['conflict']);
});
test('C2・D69: 認証の停止で切れた直しは、数えずに、再開のあとにやり直す', async () => {
    for (const o of [{ ci: 'failure' }, { mergeable: 'CONFLICTING' }]) {
        const w = world();
        w.result = async () => { Object.assign(w.state, { paused: true, pausedBy: 'auth', authError: { message: 'x' } }); return false; };
        await w.look(o);
        assert.match(w.row().why, /再開すると AI が直します$/);
        Object.assign(w.state, { paused: false, pausedBy: null, authError: null });
        w.result = async () => false;
        await w.look(); await w.look(); await w.look();
        assert.strictEqual(w.fixes.length, o.ci ? 3 : 2);
    }
});
test('C2: 空きが無いときは始めず、数えない。始められなかった回も数えない', async () => {
    const w = world();
    w.ctx.canFix = () => false;
    assert.match((await w.look({ ci: 'failure' })).why, /AI が直します$/);
    assert.deepStrictEqual(w.fixes, []);
    w.ctx.canFix = () => true;
    w.result = async () => null;
    for (let i = 0; i < 4; i++) await w.look();
    assert.strictEqual(w.fixes.length, 4);
});
test('C2: 一度に何本もぶつかっても、空きの分だけ始める（始めた分を、次の 1 本の前に数える）', async () => {
    const other = (issue) => ({ issue, itemId: `x${issue}`, title: `t${issue}`, status: 'Review', kind: 'Issue', hitl: true, labels: [], prs: [{ number: issue * 10, state: 'OPEN', base: 'develop', head: V('a'), mergeable: 'CONFLICTING', ci: 'success' }] });
    const w = world({}, [other(2), other(3), other(4)]);
    // daemon の conflictCapacity と同じく、動いている数（state.running）で決める
    w.ctx.canFix = () => w.state.running.size < 2;
    w.ctx.fixScreen = (t) => { w.fixes.push(t.issue); w.state.running.set(t.issue, { phase: 'resolve-conflict' }); return new Promise(() => {}); };
    await w.look({ mergeable: 'CONFLICTING' });
    assert.deepStrictEqual(w.fixes, [1, 2]);
});
test('C2: 質問の答え待ち・答えたあと 🙋 が残った行では、直し始めない', async () => {
    const w = world();
    w.state.answerStore = { list: () => [{ issue: 1, status: 'open' }] };
    await w.look({ ci: 'failure' });
    const x = world({ hitlAnswered: { kind: 'comment', face: 'pr' } });
    await x.look({ ci: 'failure' });
    assert.deepStrictEqual([w.fixes, x.fixes], [[], []]);
});

test('C3・D1・D3: Approve ずみの版では、落ちてもぶつかっても直し始めず、両方を出す', async () => {
    const w = world();
    const cases = [[{ ci: 'failure', review: 'APPROVED' }, 'Approve ずみですが、CI が落ちています'], [{ ci: 'pending' }, 'Approve ずみ。CI が流れています'], [{ ci: null }, 'Approve ずみ。CI の様子は分かりません'],
        [{ ci: 'success' }, 'Approve ずみ。マージを待っています'], [{ ci: 'failure', mergeable: 'CONFLICTING' }, 'Approve ずみですが、develop とぶつかっています']];
    for (const [o, now] of cases) {
        const r = await w.look(o);
        assert.deepStrictEqual([r.button, r.now, r.why], ['PR を見る', now, '']);
    }
    assert.deepStrictEqual(w.fixes, []);
    await w.look({ review: 'REVIEW_REQUIRED' });
    assert.deepStrictEqual(w.fixes, ['conflict'], '外れたら、C2 のとおり始める');
});
test('C3: Approve のレビューだけが見えている（判定がまだ無い）ときも、始めない', async () => {
    const w = world({ hitlAnswered: { kind: 'review', state: 'APPROVED', face: 'pr' } });
    await w.look({ ci: 'failure' });
    assert.deepStrictEqual(w.fixes, []);
});
test('C2・C3・D2: 直している途中で Approve されたら、止めずに「直すと Approve が外れます」と出す', async () => {
    const w = world();
    w.result = () => { w.state.running.set(1, {}); return new Promise(() => {}); };
    await w.look({ ci: 'failure' });
    w.read({ review: 'APPROVED' });
    assert.strictEqual(w.row().now, 'AI が直しています。直すと Approve が外れます');
});
test('C3・D1・D13・D63: ⋯ から頼める。直せなかったあとも、頼んだ 1 回ずつ始める。Approve ずみなら、入れ直しのあとに自動でやり直さない', async () => {
    const w = world();
    w.result = async () => false;
    await w.look({ ci: 'failure', review: 'APPROVED' });
    assert.strictEqual(human.fixOffer(w.state.board.items[0], []), 'ci');
    for (let n = 1; n <= 3; n++) {
        assert.strictEqual(fixIo.askFix(w.ctx, 1).status, 202);
        await tick(); await tick();
        assert.strictEqual(w.fixes.length, n);
        await w.look();
        assert.strictEqual(w.fixes.length, n);
    }
    assert.strictEqual(w.row().now, 'Approve ずみですが、CI が落ちています。AI では直せませんでした');
    w.result = () => new Promise(() => {});
    fixIo.askFix(w.ctx, 1);
    w.boot();
    await w.look();
    assert.strictEqual(w.fixes.length, 4);
    await w.look({ mergeable: 'CONFLICTING' });
    assert.strictEqual(human.fixOffer(w.state.board.items[0], []), 'conflict');
});
test('C3・D6・D69: 停止中（認証の停止も）に ⋯ から頼むと「一時停止中です」と断る', () => {
    for (const pausedBy of ['human', 'usage', 'auth']) {
        const w = world();
        w.read({ ci: 'failure' });
        Object.assign(w.state, { paused: true, pausedBy });
        const r = fixIo.askFix(w.ctx, 1);
        assert.deepStrictEqual([r.status, r.body.message, r.body.notNow, w.fixes], [409, '一時停止中です', true, []]);
    }
});
test('C3・D14: 直すものが無い行では ⋯ に出さず、頼んでも「直すものがありません」と断る', () => {
    const w = world();
    for (const ci of ['success', 'pending', null]) {
        w.read({ ci });
        assert.strictEqual(human.fixOffer(w.state.board.items[0], []), null);
        assert.deepStrictEqual([fixIo.askFix(w.ctx, 1).status, fixIo.askFix(w.ctx, 1).body.message], [409, '直すものがありません']);
    }
    w.read({ ci: 'failure' });
    assert.strictEqual(human.fixOffer(w.state.board.items[0], [1]), null, '動いているあいだは出さない');
});
test('C1・C3: 小さなタスクでない行（EPIC の子・止まった行）の ⋯ は、いままでどおりコンフリクトのときだけ', () => {
    const it = (mergeable) => ({ issue: 1, status: 'Blocked', prs: [{ number: 1, state: 'OPEN', mergeable }] });
    assert.deepStrictEqual([human.fixOffer(it('CONFLICTING'), []), human.fixOffer(it('MERGEABLE'), []), human.fixOffer(it('CONFLICTING'), [1])], ['conflict', null, null]);
    const w = world({ status: 'Blocked' });
    w.read({ mergeable: 'CONFLICTING' });
    assert.strictEqual(fixIo.askFix(w.ctx, 1), null, '小さなタスクの口では受けない');
});
test('C3: 「認める」で押したときも、Approve ずみなら直し始めず、頼み方を言う', async () => {
    const w = screenWorld();
    await w.approve();
    w.facts = { statusCheckRollup: CI('COMPLETED', 'FAILURE'), reviewDecision: 'APPROVED' };
    const r = await screenMergeCheck(w.ctx, 7, w.deps);
    assert.match(r.body.message, /CI が落ちています。Approve ずみなので、AI は自動では直しません.*⋯/);
    assert.deepStrictEqual(w.fixes, []);
});

const check = (name, status, conclusion) => ({ __typename: 'CheckRun', name, status, conclusion, startedAt: '2027-01-02T00:00:00Z' });
const prNode = (rollup) => ({ number: 10, state: 'OPEN', mergeable: 'MERGEABLE', headRefOid: V('a'), commits: { nodes: [{ commit: { statusCheckRollup: rollup } }] } });
const answer = (pr) => ({ data: { repository: { i1: { number: 1, state: 'OPEN', closedByPullRequestsReferences: { nodes: [pr] } } } } });
test('C1: CI の様子は、板の 1 回の問い合わせに、頼んだ Issue の分だけ足して読む', async () => {
    const calls = [];
    const read = async (pr, ciOf = [1]) => (await project.getBoardEnrichment('o/r', [1, 2], 't', { ciOf, gh: async (args) => { calls.push(args.join(' ')); return JSON.stringify(answer(pr)); } }))[1].prs[0];
    const all = (...nodes) => ({ contexts: { nodes } });
    assert.strictEqual((await read(prNode(all(check('a', 'COMPLETED', 'SUCCESS'))))).ci, 'success');
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].split('statusCheckRollup').length - 1, 1, '#2 の分は頼まない');
    let p = await read(prNode(all(check('a', 'COMPLETED', 'FAILURE'), check('b', 'IN_PROGRESS', null))));
    assert.deepStrictEqual([p.ci, p.ciOpen], ['failure', true]);
    p = await read(prNode(all(check('a', 'IN_PROGRESS', null))));
    assert.deepStrictEqual([p.ci, Boolean(p.ciOpen)], ['pending', false]);
    assert.strictEqual((await read(prNode(null))).ci, 'none');
    assert.ok(!('ci' in await read({ number: 10, state: 'OPEN' }, [])));
});
test('C1・D36: CI だけを読めないときは、PR の様子はそのまま使い、CI だけを「分からない」にする。ほかの失敗は、いままでどおり失敗', async () => {
    const bad = (paths, body = answer(prNode(null))) => Object.assign(new Error('gh failed'), { stdout: JSON.stringify({ ...body, errors: paths.map((p) => ({ message: 'x', path: p })) }) });
    const at = ['repository', 'i1', 'closedByPullRequestsReferences', 'nodes', 0, 'commits', 'nodes', 0, 'commit', 'statusCheckRollup'];
    const read = (e) => project.getBoardEnrichment('o/r', [1], 't', { ciOf: [1], gh: async () => { throw e; } });
    const p = (await read(bad([at])))[1].prs[0];
    assert.deepStrictEqual([p.mergeable, p.ci], ['MERGEABLE', null]);
    await assert.rejects(read(bad([at, ['repository', 'i1', 'parent']])));
    await assert.rejects(read(new Error('HTTP 502')));
});
test('C1: close リンクに出ない PR（infra など）も、枝から探す同じ 1 回で、版と CI を読む', async () => {
    let args;
    const prs = await project.listHeadPrs('o/r', 1, 't', { ci: true, gh: async (a) => { args = a.join(' '); return JSON.stringify([{ number: 10, state: 'OPEN', headRefOid: V('a'), statusCheckRollup: CI('COMPLETED', 'FAILURE') }]); } });
    assert.match(args, /headRefOid,statusCheckRollup/);
    assert.deepStrictEqual([prs[0].ci, prs[0].head], ['failure', V('a')]);
});

/** 本物の板の読み直し */
function board(w) {
    const LIST = { issue: 1, status: 'Review', kind: 'Issue', title: 't', hitlLabel: true, labels: ['🙋 HITL'], assignees: ['me'] };
    const cfg = { repo: 'o/r', owner: 'o', project: 1, statusOrder: [], assignee: 'me', now: () => w.clock, settings: {} };
    w.ctx.cfg = cfg;
    const p = () => ({ number: 10, state: 'OPEN', base: 'develop', ...w.pr });
    const deps = { token: 't', env: w.env, listItems: async () => [LIST], listHeadPrs: async () => [], getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '',
        listIssueComments: async () => [], getBoardEnrichment: async (r, nums, t, d) => { w.ciOf = d.ciOf; if (w.down) throw new Error('HTTP 502'); return { 1: { prs: [p()], parent: null, subIssues: {} } }; } };
    return { cfg, deps, refresh: async () => { w.clock += 1000; await daemon.refreshBoard(cfg, w.state, () => {}, deps); return w.state.board.items[0]; } };
}
test('C1・M5: 板の読み直しと、戻ったときの 1 件の読み直しが、行に CI の様子を載せる。読めない回は前の様子のまま', async () => {
    const w = world();
    const b = board(w);
    w.pr.ci = 'failure';
    assert.strictEqual((await b.refresh()).care.ci, 'failure');
    assert.deepStrictEqual(w.ciOf, [1]);
    w.pr.ci = 'pending';
    w.clock += 60_000;
    assert.deepStrictEqual(await rereadOnce({ cfg: b.cfg, state: w.state, log: () => {} }, 1, b.deps), { read: true });
    assert.deepStrictEqual([w.ciOf, w.state.board.items[0].care.ci], [[1], 'pending']);
    w.down = true;
    assert.strictEqual((await b.refresh()).care.ci, 'pending');
    assert.deepStrictEqual(w.fixes, [], 'D19: 読むだけでは始めない');
});
test('C2・C3: POST /resolve-conflict は、小さなタスクなら CI の直しも受け、断る理由を返す', async () => {
    const w = world();
    w.read({ ci: 'success' });
    const cfg = { port: 0, now: () => w.clock, httpToken: 'dummy', settings: {}, limits: {} };
    const server = daemon.startHttp(cfg, w.state, () => {});
    await new Promise((res) => { server.on('listening', res); });
    try {
        const res = await fetch(`http://127.0.0.1:${server.address().port}/resolve-conflict?issue=1`, { method: 'POST', headers: { 'x-autopilot-token': 'dummy', 'content-type': 'application/json' }, body: '{}' });
        assert.deepStrictEqual([res.status, (await res.json()).message], [409, '直すものがありません']);
    } finally { server.close(); server.closeAllConnections(); }
});
test('C1: モニターは理由を行に出し、⋯ の項目を fixOffer で決める', () => {
    assert.ok(MONITOR_HTML.includes('data-testid="desk-pr-why"'));
    assert.ok(MONITOR_HTML.includes('fixOffer(it, running)'));
    assert.ok(MONITOR_HTML.includes('CI の失敗を直してもらう'));
});
