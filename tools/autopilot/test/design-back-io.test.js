'use strict';
// SPDX-License-Identifier: MIT
/** design-back-io.test.js — 設計を戻す・やめる・あとで・止まった・閉じた、の記録と口（#6137・G11・G12、D1・D13・D18・D19・D26・D28・D37・D41・D48）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/design-io');
const { asideView } = require('../src/aside-io');
const fx = require('./helpers/design-fixture');

const epic = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'EPIC', labels: [], status: 'Backlog', agreed: false, designBlock: issue, ...o });
const flush = () => new Promise((r) => setImmediate(r));
function setup(rec, items = [epic(5), epic(6)]) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'design-back-')) };
    let now = 1000;
    const calls = [];
    const fields = [];
    const meta = { state: 'OPEN', body: '本文', labels: [] };
    const cfg = { repo: 'o/r', now: () => (now += 10), settings: {}, repoRoot: env.AUTOPILOT_STATE_DIR };
    const state = { board: { items }, running: new Map(), designs: rec ? { 5: rec } : {}, aside: {} };
    const deps = {
        env, readToken: async () => 't', botToken: async () => 'b', getIssueMeta: async () => meta, checkTrust: async () => 'ok', pickSlot: () => true, workerCommand: () => ({}),
        setField: async (...a) => { fields.push(a.slice(1, 4)); }, alignToDevelop: async () => {},
        runDetachedWorker: (p) => new Promise((done) => { calls.push({ p, done }); }),
    };
    const ctx = { cfg, state, log: () => {}, deps };
    const file = path.join(env.AUTOPILOT_STATE_DIR, 'design', '5.json');
    return { env, cfg, state, ctx, deps, calls, fields, meta, file, saved: () => JSON.parse(fs.readFileSync(file, 'utf8')), wait: (ms) => { now += ms; },
        settle: () => Promise.all([...(state.designJobs || [])]) };
}
const verifyFile = (s, name) => path.join(s.env.AUTOPILOT_STATE_DIR, 'design', '5-verify', name);
const put = (s, name, text) => { fs.mkdirSync(path.dirname(verifyFile(s, name)), { recursive: true }); fs.writeFileSync(verifyFile(s, name), text); };

test('戻すと、作業中の AI がすぐ止まり、途中の結果は使わない。記録にも残る（D13）', async () => {
    const s = setup(fx.answer(fx.atStory()));
    io.startNextDesign(s.ctx);
    await flush();
    const run = s.state.designs[5].answers[0].run;
    assert.strictEqual(s.calls[0].p.shouldStop(), false);
    const r = io.backDesign(s.ctx, { issue: 5, run, count: 1 });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(s.calls[0].p.shouldStop(), true);
    s.calls[0].done({ ok: true, result: { signal: 'done', design: { epic: 5, run: Number(s.calls[0].p.env.AUTOPILOT_DESIGN_RUN), draft: fx.criteriaPage } } });
    await s.settle();
    assert.deepStrictEqual([s.state.designs[5].turn, s.state.designs[5].stage, s.saved().undone.length], ['human', 'story', 1]);
    assert.strictEqual(s.calls.length, 1, '人間の番なので、次の AI を始めない');
});

test('ファイルに書けなければ、戻したことにしない', () => {
    const s = setup(fx.answer(fx.atStory()));
    fs.writeFileSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design'), 'フォルダではない');
    const was = s.state.designs[5];
    assert.strictEqual(io.backDesign(s.ctx, { issue: 5, run: was.answers[0].run, count: 1 }).status, 500);
    assert.strictEqual(s.state.designs[5], was);
});

test('検証の途中のファイルも、答えたときのものに戻る（D41）', () => {
    const change = { id: 'C1', target: 'A1', text: '日付を足す', after: '題と日付が出る', why: '足りない', earlier: fx.E };
    const page = fx.work(fx.ran(fx.toRun(), fx.bad()), 'fix', { changes: [change] });
    const s = setup(page);
    put(s, 'proto.mjs', '答える前');
    const { rows, choices, free, next } = require('../src/design-answer').emptyForm(page.run);
    assert.strictEqual(io.answerDesign({ ...s.ctx, state: Object.assign(s.state, { paused: true }) }, { issue: 5, run: page.run, seen: { rows, choices, free, next }, key: 'k1' }).status, 200);
    put(s, 'proto.mjs', '答えたあと');
    put(s, 'scenes.mjs', '答えたあとに書いた');
    const count = s.state.designs[5].answers.length;
    assert.strictEqual(io.backDesign(s.ctx, { issue: 5, run: page.run, count }).status, 200);
    assert.strictEqual(fs.readFileSync(verifyFile(s, 'proto.mjs'), 'utf8'), '答える前');
    assert.ok(!fs.existsSync(verifyFile(s, 'scenes.mjs')), 'あとから書いたものは混ぜない');
    assert.strictEqual(io.backDesign(s.ctx, { issue: 5, run: page.answers[1].run, count: count - 1 }).status, 200);
    assert.ok(!fs.existsSync(verifyFile(s, 'proto.mjs')), '検証の前まで戻せば、検証のファイルは無い');
});

test('やめると並びに戻り、作りかけが分かる。もう一度頼むと、続きのページから（G12・D26）', async () => {
    const s = setup(fx.atCriteria());
    assert.strictEqual(io.quitDesign(s.ctx, { issue: 5 }).status, 200);
    io.attachDesigns(s.cfg, s.state);
    const it = s.state.board.items[0];
    assert.strictEqual(it.design, undefined);
    assert.deepStrictEqual([it.designKept.label, it.designKept.why], ['見本と基準', 'quit']);
    assert.ok(!io.isDesignHeld(s.state, it, 'triage'));
    const r = await io.askDesign(s.ctx, { issue: 5 });
    assert.deepStrictEqual([r.status, r.body.page, s.state.designs[5].turn, s.calls.length], [200, true, 'human', 0]);
});

test('［あとで］は、設計中なら止めてから「いまはやらない」に外す。頼み直すと、外したことは消える（G12・D26）', async () => {
    const s = setup(fx.answer(fx.atStory()));
    io.startNextDesign(s.ctx);
    await flush();
    const r = io.quitDesign(s.ctx, { issue: 5, later: true });
    assert.deepStrictEqual([r.status, r.body.aside, s.calls[0].p.shouldStop()], [200, true, true]);
    assert.deepStrictEqual(asideView(s.cfg, s.state).aside, [5]);
    assert.ok((await io.askDesign(s.ctx, { issue: 5 })).status === 200);
    assert.deepStrictEqual(s.state.aside, {});
});

test('渡したあとは、戻す・やめる・あとで を断り、どうすればよいかを返す（D1）', () => {
    const s = setup({ ...fx.ran(fx.toRun(), fx.passedOutcome()), turn: 'done', doneAt: 50 });
    const { answers } = s.state.designs[5];
    for (const r of [io.backDesign(s.ctx, { issue: 5, run: answers[0].run, count: answers.length }), io.quitDesign(s.ctx, { issue: 5 }), io.quitDesign(s.ctx, { issue: 5, later: true })]) {
        assert.strictEqual(r.status, 409);
        assert.match(r.body.error, /GitHub/);
    }
    for (const body of [null, {}, { issue: '5' }, { issue: 5, run: 'x' }]) assert.strictEqual(io.backDesign(s.ctx, body).status, 400);
    assert.strictEqual(io.quitDesign(s.ctx, { issue: 9 }).status, 409);
});

test('2 時間動かなければ巡回で 1 回と数え、起動し直しても回数が残る。一時停止中も数える（G11・D18・D37）', async () => {
    const s = setup(fx.answer(fx.atStory()));
    io.startNextDesign(s.ctx);
    await flush();
    s.wait(121 * 60_000);
    s.state.paused = true;
    io.startNextDesign(s.ctx);
    io.startNextDesign(s.ctx);
    assert.strictEqual(s.saved().stalls, 1);
    const loaded = io.loadDesigns({ env: s.env, now: s.cfg.now() })[5];
    assert.deepStrictEqual([loaded.stalls, loaded.turn, loaded.startedAt, loaded.answers.length], [1, 'ai', null, 1]);
});

test('設計中に閉じられたら AI を止めて知らせる。開き直して頼むと続きから。Status も並びに戻す（D28・D48）', async () => {
    const s = setup(fx.answer(fx.atStory()));
    io.startNextDesign(s.ctx);
    await flush();
    io.designsClosed(s.ctx, new Set([5]));
    assert.strictEqual(s.calls[0].p.shouldStop(), true);
    assert.deepStrictEqual(io.closedDesigns(s.state).map((x) => [x.epic, x.label]), [[5, '見本と基準']]);
    s.meta.state = 'CLOSED';
    const no = await io.askDesign(s.ctx, { issue: 5 });
    assert.match(no.body.error, /閉じ[\s\S]*開き直/);
    s.meta.state = 'OPEN';
    Object.assign(s.state.board.items[0], { status: 'Close', itemId: 'I5' });
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
    assert.deepStrictEqual([s.fields, s.state.board.items[0].status, s.state.designs[5].answers.length], [[['I5', 'Status', 'Backlog']], 'Backlog', 1]);
    assert.deepStrictEqual(io.closedDesigns(s.state), []);
});

test('閉じた知らせは［分かった］で消える。作りかけは残り、合意の行が書かれたら消す', () => {
    const s = setup(fx.atCriteria());
    io.designsClosed(s.ctx, [5]);
    assert.strictEqual(io.seenDesign(s.ctx, { issue: 5 }).status, 200);
    // ［分かった］のあとも、たたんだ一覧から続きを頼める。並びに戻ったもの（Status が Close でない）は、並びの行から頼む
    assert.deepStrictEqual(io.closedDesigns(s.state), []);
    s.state.board.items[0].status = 'Close';
    assert.deepStrictEqual(io.closedDesigns(s.state).map((x) => [x.epic, x.seen]), [[5, true]]);
    s.state.board.items.shift();
    assert.strictEqual(io.closedDesigns(s.state).length, 1, '板に出なくなっても、続きを頼む所が残る');
    s.state.board.items.unshift(epic(5));
    assert.ok(s.state.designs[5].draft);
    s.state.board.items[0].agreed = true;
    io.reconcileDesigns(s.ctx);
    assert.deepStrictEqual(s.state.designs, {});
    assert.ok(!fs.existsSync(s.file));
});

test('板で閉じたと分かったときも、渡す前なら休ませ、渡したあとなら記録を消す', () => {
    for (const [rec, left] of [[fx.atCriteria(), 1], [{ ...fx.ran(fx.toRun(), fx.passedOutcome()), turn: 'done', doneAt: 50 }, 0]]) {
        const s = setup(rec, [epic(5, { status: 'Close' })]);
        io.reconcileDesigns(s.ctx);
        assert.strictEqual(Object.keys(s.state.designs).length, left);
    }
});

test('閉じて休んでいる設計は、30 日たったら、板に出なくなっていても記録を消す。それまでは Project のアーカイブから外す（D48）', () => {
    const s = setup(fx.atCriteria(), [epic(5, { status: 'Close' })]);
    io.reconcileDesigns(s.ctx);
    assert.deepStrictEqual(io.closedEpics(s.state), [5]);
    s.state.board.items = [epic(6)];
    io.reconcileDesigns(s.ctx);
    assert.ok(s.state.designs[5], '30 日までは残す');
    s.wait(31 * 24 * 3600_000);
    io.reconcileDesigns(s.ctx);
    assert.deepStrictEqual([s.state.designs, fs.existsSync(s.file), io.closedEpics(s.state)], [{}, false, []]);
});

test('開き直して頼むときは、Status を戻してから始める。戻しているあいだの巡回で、また閉じたことにしない（D48）', async () => {
    const s = setup(fx.answer(fx.atStory()), [epic(5, { status: 'Close', itemId: 'I5' })]);
    io.reconcileDesigns(s.ctx);
    s.deps.setField = async () => { io.reconcileDesigns(s.ctx); };
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
    assert.strictEqual(s.state.designs[5].rest, undefined);
});
