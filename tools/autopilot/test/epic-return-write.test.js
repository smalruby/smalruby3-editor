'use strict';
// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hasAgreementLine } = require('../src/epic-design-gate');
const io = require('../src/epic-return-io');
const { writeReturn, undoReturn, applyReturns } = require('../src/epic-return-write');

const BODY = '合意: 1/2\n\n人間の原文\n';
function setup(over = {}) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'epic-return-')) };
    const items = [{ issue: 10, itemId: 'I10', kind: 'EPIC', status: 'In Progress', aiStatus: null, agreed: true, hitl: false, labels: [], ...over }, { issue: 11, kind: 'Issue', status: 'In Progress', aiStatus: 'Implementing', parent: { number: 10 } }, { issue: 30, itemId: 'I30', kind: 'EPIC', status: 'Backlog' }];
    const state = { board: { items }, itemsCache: { items }, returns: {}, running: new Map(), designOrder: { numbers: [10, 30] } };
    const gh = { body: BODY, revs: [{ body: BODY }], fail: null };
    const calls = [];
    const step = async (name) => { calls.push(name); await new Promise((r) => { setImmediate(r); }); if (gh.fail === name) throw new Error('x'); };
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b', wait: async () => {},
        getIssueMeta: async () => ({ body: gh.body, state: gh.closed ? 'CLOSED' : 'OPEN', labels: ['🤖 autopilot'] }),
        getIssueAuthorship: async () => ({ author: { login: 'a' }, edits: [] }), resolvePermissions: async () => ({ a: 'admin' }),
        updateIssueBody: async (r, n, b) => { await step('body'); gh.body = b; gh.revs.unshift({ body: b }); },
        getBodyRevisions: async () => gh.revs,
        setField: async (c, id, f, v) => { await step(`${f}=${v}`); }, editLabels: async (r, n, k, o) => { await step(JSON.stringify(o)); },
        moveItemAfter: async (p, i, a) => { await step(`${i} after ${a}`); },
    };
    const cfg = { repo: 'o/r', now: () => 500, projectId: 'P', fields: { Status: {}, 'AI Status': {}, '段階': { options: { '✏️ 設計の順番を決める': 'x', '🛠 作っている': 'y' } } } };
    const ctx = { state, cfg, env, log: () => {}, killSession: () => {}, deps };
    io.stopEpic(ctx, { id: 't-1', issue: 10, state: 'read' }, items[0]);
    return { ctx, state, gh, calls, items, rec: () => state.returns[10] };
}

test('本文 → 列 → 🙋 → 並びの順に書き、人間の原文は残る。板もすぐ変わり、子の様子は変えない', async () => {
    const s = setup();
    await writeReturn(s.ctx, 10);
    assert.deepEqual(s.calls, ['body', '段階=✏️ 設計の順番を決める', 'Status=Backlog', '{"add":["🙋 HITL"]}', 'I10 after I30']);
    assert.equal(hasAgreementLine(s.gh.body), false);
    assert.match(s.gh.body, /前の合意: 1\/2\n\n人間の原文/);
    assert.match(s.gh.body, /設計に戻しました/);
    assert.deepEqual([s.items[0].agreed, s.items[0].status, s.items[0].designBlock, s.items[1].designBlock], [false, 'Backlog', 10, 10]);
    assert.deepEqual([s.items[1].status, s.items[1].aiStatus], ['In Progress', 'Implementing']);
});

test('どこで失敗しても止まったままで、やり直すと続きから進み、2 つ書かれない', async () => {
    for (const at of ['body', 'Status=Backlog', '{"add":["🙋 HITL"]}', 'I10 after I30']) {
        const s = setup();
        s.gh.fail = at;
        await assert.rejects(writeReturn(s.ctx, 10));
        assert.equal(io.isReturned(s.state, 11), true, at);
        s.gh.fail = null;
        await writeReturn(s.ctx, 10);
        await writeReturn(s.ctx, 10);
        assert.equal(s.gh.body.split('設計に戻しました').length, 2, at);
        assert.equal(s.calls.filter((c) => c === 'body').length, at === 'body' ? 2 : 1, at);
        assert.deepEqual(s.rec().wrote, { body: true, fields: true, last: true }, at);
    }
});

test('続きから動かすと、合意は前のまま・足した文は残り・止めが外れる', async () => {
    const s = setup();
    await writeReturn(s.ctx, 10);
    s.calls.length = 0;
    await undoReturn(s.ctx, 10);
    assert.match(s.gh.body, /^合意: 1\/2\n\n人間の原文/);
    assert.match(s.gh.body, /設計に戻しました[\s\S]*取り消しました/);
    assert.deepEqual(s.calls, ['body', 'Status=In Progress', '{"remove":["🙋 HITL"]}']);
    assert.equal(io.isReturned(s.state, 11), false);
    assert.deepEqual([s.items[0].agreed, s.items[0].status, s.items[1].designBlock], [true, 'In Progress', null]);
});

test('まだ GitHub に書いていないうちに取り消すと、何も書かない', async () => {
    const s = setup();
    await undoReturn(s.ctx, 10);
    assert.deepEqual(s.calls, []);
    assert.equal(s.gh.body, BODY);
    assert.equal(io.isReturned(s.state, 11), false);
});

test('本文は書けたのに返事が届かなかったときも、取り消すと合意が戻る', async () => {
    const s = setup();
    s.ctx.deps.updateIssueBody = async (r, n, b) => { s.gh.body = b; s.gh.revs.unshift({ body: b }); throw new Error('timeout'); };
    s.ctx.deps.getBodyRevisions = async () => { throw new Error('x'); };
    const put = s.ctx.deps.updateIssueBody;
    await writeReturn(s.ctx, 10).catch(() => {});
    s.ctx.deps.updateIssueBody = async (...a) => { await put(...a).catch(() => {}); };
    await undoReturn(s.ctx, 10);
    assert.match(s.gh.body, /^合意: 1\/2/);
});

test('取り消しの途中で失敗したら、止めたままで、もう一度できる', async () => {
    const s = setup();
    await writeReturn(s.ctx, 10);
    s.gh.fail = 'Status=In Progress';
    await assert.rejects(undoReturn(s.ctx, 10));
    assert.equal(io.isReturned(s.state, 11), true);
    s.gh.fail = null;
    await undoReturn(s.ctx, 10);
    assert.equal(s.gh.body.split('取り消しました').length, 2);
    assert.match(s.gh.body, /^合意: 1\/2/);
});

test('巡回は、書けていない分だけを続きから書く。1 つの失敗で、ほかを止めない', async () => {
    const s = setup();
    s.state.returns[40] = { epic: 40, state: 'broken' };
    s.gh.fail = 'Status=Backlog';
    await applyReturns(s.ctx);
    assert.deepEqual(s.rec().wrote, { body: true, fields: false, last: false });
    s.gh.fail = null;
    await applyReturns(s.ctx);
    assert.deepEqual(s.rec().wrote, { body: true, fields: true, last: true });
    const n = s.calls.length;
    await applyReturns(s.ctx);
    assert.equal(s.calls.length, n, '書き終えたら、GitHub に触らない');
});

test('取り消しの途中で daemon が止まっても、巡回が最後まで取り消す', async () => {
    const s = setup();
    await writeReturn(s.ctx, 10);
    s.gh.fail = 'Status=In Progress';
    await assert.rejects(undoReturn(s.ctx, 10));
    s.gh.fail = null;
    await applyReturns(s.ctx);
    assert.equal(io.isReturned(s.state, 11), false);
});

test('合意しなおしたら止めを外す。戻す前に読んだ古い板の「合意ずみ」では外さない', async () => {
    const s = setup();
    const agreed = [{ issue: 10, agreed: true }];
    io.settleReagreed(s.ctx, agreed, 900);
    assert.equal(io.isReturned(s.state, 11), true, '本文をまだ書いていない');
    await writeReturn(s.ctx, 10);
    io.settleReagreed(s.ctx, agreed, 500);
    assert.equal(io.isReturned(s.state, 11), true, '書く前に読んだ板');
    io.settleReagreed(s.ctx, [{ issue: 10, agreed: false }], 900);
    io.settleReagreed(s.ctx, [], 900);
    assert.equal(io.isReturned(s.state, 11), true);
    io.settleReagreed(s.ctx, agreed, 900);
    assert.equal(io.isReturned(s.state, 11), false);
});

test('押した直後の書きこみ・巡回・取り消しが重なっても、順に 1 つずつ書く', async () => {
    const s = setup();
    await Promise.all([writeReturn(s.ctx, 10), applyReturns(s.ctx)]);
    assert.equal(s.calls.filter((c) => c === 'body').length, 1);
    assert.equal(s.calls.filter((c) => c === 'Status=Backlog').length, 1);
    const t = setup();
    await Promise.all([writeReturn(t.ctx, 10), undoReturn(t.ctx, 10), applyReturns(t.ctx)]);
    assert.match(t.gh.body, /^合意: 1\/2/);
    assert.ok(t.calls.lastIndexOf('Status=In Progress') > t.calls.lastIndexOf('Status=Backlog'), t.calls.join());
    assert.equal(t.calls.filter((c) => c === 'body').length, 2);
    assert.equal(io.isReturned(t.state, 11), false);
    assert.equal(t.items[0].status, 'In Progress');
});

test('確認の途中で戻すと、AI Status を外して確認の番から下ろし、取り消すと段階も 🙋 も元に戻す', async () => {
    const s = setup({ aiStatus: 'Release Check', hitl: true, hitlLabel: true, epicStage: '🛠 作っている' });
    await writeReturn(s.ctx, 10);
    assert.deepEqual([s.items[0].aiStatus, s.items[0].epicStage], [null, '✏️ 設計の順番を決める']);
    s.calls.length = 0;
    await undoReturn(s.ctx, 10);
    assert.deepEqual(s.calls, ['body', '段階=🛠 作っている', 'AI Status=Release Check', 'Status=In Progress']);
    assert.deepEqual([s.items[0].aiStatus, s.items[0].hitl, s.items[0].hitlLabel, s.items[0].epicStage], ['Release Check', true, true, '🛠 作っている']);
});

test('取り消すとき、人間が GitHub で変えた列は上書きしない', async () => {
    const s = setup({ aiStatus: 'Release Check', epicStage: '🛠 作っている' });
    await writeReturn(s.ctx, 10);
    Object.assign(s.items[0], { status: 'Icebox', epicStage: '⏸ まだ設計できない' });
    s.calls.length = 0;
    await undoReturn(s.ctx, 10);
    assert.deepEqual(s.calls.filter((c) => /Status=|段階=/.test(c)), []);
    assert.equal(s.items[0].status, 'Icebox');
});

test('止めたまま EPIC が閉じたら、止めを外して話を終わりにし、閉じた EPIC の列を書きかえない', async () => {
    const s = setup();
    s.gh.fail = 'body';
    await applyReturns(s.ctx);
    s.items[0].status = 'Close';
    s.calls.length = 0;
    const ended = [];
    s.state.talkStore = { list: () => [{ id: 't-1', issue: 10, way: 'design', purpose: 'work', state: 'read' }], put: (t) => ended.push(t) };
    await applyReturns(s.ctx);
    assert.deepEqual(s.calls, []);
    assert.equal(io.isReturned(s.state, 11), false);
    assert.deepEqual([ended[0].state, ended[0].result.kind], ['done', 'closed']);
    const t = setup();
    io.settleReagreed(t.ctx, [{ issue: 10, status: 'Done', agreed: false }], 900);
    assert.equal(io.isReturned(t.state, 11), false);
});

test('書いている途中で GitHub で閉じていると分かったら、列は書かない', async () => {
    const s = setup();
    s.gh.closed = true;
    await applyReturns(s.ctx);
    assert.deepEqual(s.calls, []);
    assert.equal(io.isReturned(s.state, 11), false);
});

test('書いている途中は、合意しなおしたとみなさない', async () => {
    const s = setup();
    const p = writeReturn(s.ctx, 10);
    while (!s.rec().wrote.body) await new Promise((r) => { setImmediate(r); });
    io.settleReagreed(s.ctx, [{ issue: 10, agreed: true }], 900);
    assert.equal(io.isReturned(s.state, 11), true);
    await p;
});

test('止まっていることを、EPIC と子の板の項目に載せる。外すと消える', async () => {
    const s = setup();
    assert.deepEqual(s.items.map((x) => x.returned || null), [10, 10, null]);
    await writeReturn(s.ctx, 10);
    await undoReturn(s.ctx, 10);
    assert.deepEqual(s.items.map((x) => x.returned || null), [null, null, null]);
});

test('並びのいちばん下に入れたら、読み直すまでの番号も下げる', async () => {
    const s = setup();
    await writeReturn(s.ctx, 10);
    assert.deepEqual(s.state.designOrder.numbers, [30, 10]);
});

test('分けた EPIC を確認の途中で戻すと、分解ずみの値に下ろす。合意しなおしたあと、また確認に入れる', async () => {
    const { releaseCheckReady } = require('../src/release-check');
    for (const aiStatus of ['Release Check', 'EPIC Decomposed']) {
        const s = setup({ aiStatus, labels: ['🧭 tracking'], subIssues: { total: 2, completed: 2 } });
        await writeReturn(s.ctx, 10);
        assert.equal(s.items[0].aiStatus, 'EPIC Decomposed', aiStatus);
        assert.equal(releaseCheckReady(s.items[0], s.items), false, '止めているあいだは入らない');
        // 設計を渡す側（design-handoff-io.js）が書くのは Status だけ
        assert.equal(releaseCheckReady({ ...s.items[0], status: 'In Progress' }, s.items), true, aiStatus);
        await undoReturn(s.ctx, 10);
        assert.deepEqual([s.items[0].status, s.items[0].aiStatus], ['In Progress', aiStatus]);
    }
});

test('取り消しを巡回が済ませても、もとの頼みは終わりになる（D92）', async () => {
    const s = setup();
    const t = { id: 't-1', issue: 10, way: 'design', purpose: 'work', state: 'read' };
    const ended = [];
    s.state.talkStore = { list: () => [t], put: (x) => ended.push(x) };
    await writeReturn(s.ctx, 10);
    s.gh.fail = 'Status=In Progress';
    await assert.rejects(undoReturn(s.ctx, 10));
    assert.deepEqual(ended, []);
    s.gh.fail = null;
    await applyReturns(s.ctx);
    assert.deepEqual(ended.map((x) => [x.state, x.result.kind]), [['done', 'undone']]);
});
