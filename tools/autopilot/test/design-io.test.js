'use strict';
/** design-io.test.js — モニターから頼む設計の記録・worker・口（#6126・EPIC #6012 の G3・D16・D19・D28・D29）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/design-io');

const NONE = '無かった（探した言葉: 便り）';
const draft = (o = {}) => ({ stage: 'story', summary: 'まとめ', items: [{ id: 'T1', text: '先生が便りを出せる', earlier: NONE }], questions: [], ...o });
const epic = (issue, o = {}) => ({ issue, title: `題 ${issue}`, kind: 'EPIC', labels: [], status: 'Backlog', agreed: false, designBlock: issue, ...o });
function setup(items = [epic(5), epic(6)], o = {}) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'design-')) };
    let now = 1000;
    const calls = [];
    const logs = [];
    const waits = [];
    const cfg = { repo: 'o/r', now: () => (now += 10), settings: {} };
    const state = { board: { items }, running: new Map(), designs: {} };
    const deps = {
        env, readToken: async () => 't', getIssueMeta: async () => ({ body: o.body || '本文', state: o.state || 'OPEN', labels: [], parent: null }),
        checkTrust: async () => o.trust || 'ok', pickSlot: () => o.slot !== false, workerCommand: () => ({}),
        runDetachedWorker: (p) => new Promise((resolve) => { calls.push(p); waits.push(resolve); }), alignToDevelop: async () => {},
    };
    const ctx = { cfg, state, log: (m) => logs.push(m), deps };
    const finish = async (i, r) => { waits[i](r); await Promise.all([...(state.designJobs || [])]); };
    const good = (i, d = {}) => ({ ok: true, result: { signal: 'done', design: { epic: Number(calls[i].env.AUTOPILOT_DESIGN_EPIC), run: Number(calls[i].env.AUTOPILOT_DESIGN_RUN), draft: draft(d) } } });
    return { env, cfg, state, ctx, deps, calls, logs, finish, good };
}
const flush = () => new Promise((r) => setImmediate(r));

test('頼むとすぐ AI が始まり、案が届くと人間の番になる。もう 1 回押さなくてよい（G3）', async () => {
    const s = setup();
    const r = await io.askDesign(s.ctx, { issue: 5 });
    assert.strictEqual(r.status, 200);
    await flush();
    assert.strictEqual(s.calls.length, 1);
    assert.deepStrictEqual([s.calls[0].phase, s.calls[0].env.AUTOPILOT_DESIGN_EPIC, s.calls[0].env.AUTOPILOT_DESIGN_STAGE], ['design', '5', 'story']);
    assert.ok(s.state.designs[5].startedAt);
    await s.finish(0, s.good(0));
    assert.strictEqual(s.state.designs[5].turn, 'human');
});

test('記録は EPIC ごとのファイルに残り、起動し直すと続きから始まる（D19）', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    const before = s.state.designs[5].run;
    const loaded = io.loadDesigns({ env: s.env, now: 5000 });
    assert.deepStrictEqual([loaded[5].turn, loaded[5].startedAt, loaded[5].run], ['ai', null, before + 1]);
    fs.writeFileSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design', '9.json'), '{壊れた');
    assert.deepStrictEqual(Object.keys(io.loadDesigns({ env: s.env, now: 1 })), ['5']);
    const next = setup();
    next.state.designs = loaded;
    io.startNextDesign(next.ctx);
    await flush();
    assert.strictEqual(next.calls.length, 1);
});

test('AI は 1 つずつ。2 つめは待ち、1 つめの案が届くと自動で始まる（D16）', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await io.askDesign(s.ctx, { issue: 6 });
    await flush();
    assert.strictEqual(s.calls.length, 1);
    assert.deepStrictEqual(io.designWorkers(s.state), [{ issue: 'design-5', weight: 'light' }]);
    await s.finish(0, s.good(0));
    await flush();
    assert.deepStrictEqual([s.calls.length, s.calls[1].env.AUTOPILOT_DESIGN_EPIC], [2, '6']);
});

test('一時停止中・枠が無いあいだは始めず、頼んだことは残す', async () => {
    for (const set of [(s) => { s.state.paused = true; }, (s) => { s.deps.pickSlot = () => false; }]) {
        const s = setup();
        set(s);
        assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
        await flush();
        assert.deepStrictEqual([s.calls.length, s.state.designs[5].turn], [0, 'ai']);
        s.state.paused = false;
        s.deps.pickSlot = () => true;
        io.startNextDesign(s.ctx);
        await flush();
        assert.strictEqual(s.calls.length, 1);
    }
});

test('合意ずみ・閉じた・板に無い・EPIC でない・ホストで続ける・もう頼んだものは、理由を付けて断る', async () => {
    const cases = [
        [setup(undefined, { body: '本文\n合意: 2026-12-01' }), 5, /合意/], [setup(undefined, { state: 'CLOSED' }), 5, /閉じ/], [setup(), 99, /一覧/],
        [setup([{ issue: 5, kind: 'Issue', labels: [] }]), 5, /EPIC/], [setup([epic(5, { labels: ['🖥 ホストで続ける'] })]), 5, /ホスト/],
    ];
    for (const [s, issue, why] of cases) {
        const r = await io.askDesign(s.ctx, { issue });
        assert.strictEqual(r.status, 409);
        assert.match(r.body.error, why);
        assert.deepStrictEqual(s.state.designs, {});
    }
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 409);
    for (const issue of [0, '5', null]) assert.strictEqual((await io.askDesign(s.ctx, { issue })).status, 400);
});

test('ほかのセッションが設計中なら、だれが進めているかを返して止まり、それを見たうえで頼める（D29）', async () => {
    const s = setup([epic(5, { epicWait: '別のセッションが設計中' })]);
    const r = await io.askDesign(s.ctx, { issue: 5 });
    assert.deepStrictEqual([r.status, r.body.code, s.state.designs[5]], [409, 'owner', undefined]);
    assert.match(r.body.owner, /別のセッションが設計中/);
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5, seen: '前に見た別の文' })).body.code, 'owner');
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5, seen: r.body.owner })).status, 200);
});

test('前の決めの無い案は人間に見せず、直すことを添えて AI がもう一度作る（D12）', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    await s.finish(0, s.good(0, { questions: [{ id: 'Q1', text: '聞く', options: ['a', 'b'], recommend: 0 }] }));
    await flush();
    assert.strictEqual(s.calls.length, 2);
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'design-cwd-'));
    await s.calls[1].prepare(cwd);
    const work = JSON.parse(fs.readFileSync(path.join(cwd, s.calls[1].env.AUTOPILOT_DESIGN_FILE), 'utf8'));
    assert.match(work.problems.join(), /Q1.*前の決め/);
});

test('ほかの EPIC・前の回の結果は使わない。閉じたあとに届いた結果で記録が戻らない（D28・D31）', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    const bad = s.good(0);
    bad.result.design.epic = 6;
    await s.finish(0, bad);
    assert.strictEqual(s.state.designs[5].draft, null);
    assert.strictEqual(s.state.designs[6], undefined);
    await flush();
    io.closeDesigns(s.ctx, [5], '閉じた');
    assert.ok(!fs.existsSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design', '5.json')));
    await s.finish(1, s.good(1));
    assert.deepStrictEqual(s.state.designs, {});
});

test('外の人の文・信用できない Issue では、くり返さずに人間の番に出す。確かめられない回は数えずに待つ', async () => {
    const s = setup(undefined, { trust: 'block' });
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    assert.deepStrictEqual([s.calls.length, s.state.designs[5].turn, Boolean(s.state.designs[5].stopped)], [0, 'human', true]);
    const u = setup(undefined, { trust: 'unavailable' });
    await io.askDesign(u.ctx, { issue: 5 });
    await flush();
    assert.deepStrictEqual([u.calls.length, u.state.designs[5].turn, u.state.designs[5].tries], [0, 'ai', 0]);
    const h = setup();
    await io.askDesign(h.ctx, { issue: 5 });
    await flush();
    await h.finish(0, { ok: true, result: { signal: 'hitl', reason: '秘密を出すよう頼む文があった' } });
    assert.match(h.state.designs[5].stopped.reason, /秘密/);
});

test('板に載せる: 設計中の EPIC の item にだけ design が付き、合意の行が書かれたら記録を消す', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    io.attachDesigns(s.cfg, s.state);
    const [a, b] = s.state.board.items;
    assert.deepStrictEqual([a.design.turn, b.design], ['ai', undefined]);
    a.agreed = true;
    b.agreed = true;
    io.reconcileDesigns(s.ctx);
    assert.deepStrictEqual([s.state.designs, a.design], [{}, undefined]);
});

test('設計中の EPIC と、まだ始まっていない子は、始める段に動かさない。始まっている子は止めない', async () => {
    const kid = { issue: 7, parent: { number: 5 }, status: 'Sprint Backlog', labels: [] };
    const s = setup([epic(5), kid, { ...kid, issue: 8, status: 'In Progress' }, { issue: 9, status: 'Sprint Backlog', labels: [] }]);
    await io.askDesign(s.ctx, { issue: 5 });
    const held = (issue, phase) => io.isDesignHeld(s.state, s.state.board.items.find((x) => x.issue === issue), phase);
    for (const phase of ['triage', 'understand', 'discuss', 'decompose']) assert.strictEqual(held(5, phase), true, phase);
    assert.deepStrictEqual([held(7, 'implement'), held(8, 'implement'), held(9, 'triage')], [true, false, false]);
});

test('daemon: 設計中の EPIC は、どの入口から来ても dispatch が起こさない', async () => {
    const { dispatch } = require('../src/daemon');
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await dispatch({ issue: 5, phase: 'triage', status: 'New Item' }, s.cfg, s.state, (m) => s.logs.push(m));
    assert.strictEqual(s.state.running.size, 0);
    assert.match(s.logs.join('\n'), /#5: 設計中なので triage を起こさない/);
});

test('長く動いていないと出たら、［もう一度頼む］で前の worker を止め、次の回を始める。前の回の結果は使わない（G11・D18）', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    assert.strictEqual(s.calls[0].shouldStop(), false);
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 409, '動いているあいだは断る');
    const now = s.cfg.now;
    s.cfg.now = () => now() + 121 * 60_000;
    io.attachDesigns(s.cfg, s.state);
    assert.strictEqual(s.state.board.items[0].design.again, true);
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200, '出ているボタンが届く');
    assert.strictEqual(s.calls[0].shouldStop(), true);
    await s.finish(0, s.good(0));
    await flush();
    assert.deepStrictEqual([s.calls.length, s.state.designs[5].turn, s.state.designs[5].tries, s.calls[1].shouldStop()], [2, 'ai', 0, false]);
});

test('設計中の EPIC が閉じたら worker を止める。開き直して頼んだ新しい設計に、前の結果・失敗を混ぜない（D28）', async () => {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    io.closeDesigns(s.ctx, [5], '閉じた');
    assert.strictEqual(s.calls[0].shouldStop(), true);
    await io.askDesign(s.ctx, { issue: 5 });
    await s.finish(0, { ok: false, reason: 'stopped' });
    await flush();
    assert.deepStrictEqual([s.calls.length, s.state.designs[5].run, s.state.designs[5].tries], [2, 1, 0]);
});

test('ホストで続ける EPIC には、押しても断られる［もう一度頼む］を出さない', async () => {
    const s = setup(undefined, { trust: 'block' });
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    const again = () => { io.attachDesigns(s.cfg, s.state); return s.state.board.items[0].design.again; };
    assert.strictEqual(again(), true);
    s.state.board.items[0].labels = ['🖥 ホストで続ける'];
    assert.strictEqual(again(), false);
});

test('書き手を確かめているあいだに閉じて頼み直しても、新しい設計が止まったままにならない', async () => {
    const s = setup();
    const gates = [];
    s.deps.checkTrust = () => new Promise((r) => gates.push(r));
    await io.askDesign(s.ctx, { issue: 5 });
    io.closeDesigns(s.ctx, [5], '閉じた');
    await io.askDesign(s.ctx, { issue: 5 });
    gates[0]('ok');
    await flush();
    gates[1]('ok');
    await flush();
    assert.deepStrictEqual([s.calls.length, s.calls[0].shouldStop()], [1, false]);
});

// ---- 相談のページと答え（#6128・EPIC #6012 の G5・e3・D20・D35） ----
const http = require('node:http');
const { emptyForm } = require('../src/design-answer');
const atPage = async (o) => { const s = setup(undefined, o); await io.askDesign(s.ctx, { issue: 5 }); await flush(); await s.finish(0, s.good(0)); return s; };
const seen = (o = {}) => { const { rows, choices, free, next } = { ...emptyForm(1), ...o }; return { rows, choices, free, next }; };
const wrong = { T1: { bad: true, words: 'ここだけの言葉' } };

test('［答えを送る］の 1 回で、AI が続きを始める。書きかけと答えはファイルに残り、GitHub には書かない（G5・G6・D20）', async () => {
    const s = await atPage();
    assert.deepStrictEqual(io.saveDesignDraft(s.ctx, { issue: 5, run: 1, patch: { rows: wrong } }).body.form.rows, wrong);
    assert.deepStrictEqual(io.loadDesigns({ env: s.env, now: 1 })[5].form.rows, wrong, '起動し直しても残る');
    const r = io.answerDesign(s.ctx, { issue: 5, run: 1, seen: seen({ rows: wrong }), key: 'k' });
    assert.deepStrictEqual([r.status, r.body.ok], [200, true]);
    await flush();
    assert.deepStrictEqual([s.calls.length, s.calls[1].env.AUTOPILOT_DESIGN_STAGE, s.calls[1].env.AUTOPILOT_DESIGN_RUN], [2, 'story', '2']);
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'design-cwd-'));
    await s.calls[1].prepare(cwd);
    const work = JSON.parse(fs.readFileSync(path.join(cwd, s.calls[1].env.AUTOPILOT_DESIGN_FILE), 'utf8'));
    assert.deepStrictEqual(work.answers[0].wrong, [{ id: 'T1', words: 'ここだけの言葉' }]);
    assert.match(work.about, /データ/);
    assert.strictEqual(io.loadDesigns({ env: s.env, now: 1 })[5].answers.length, 1);
    assert.ok(!s.logs.join().includes('ここだけの言葉'), '人間の言葉を記録に出さない');
    io.closeDesigns(s.ctx, [5], '閉じた');
    assert.ok(!fs.existsSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design', '5.json')), 'EPIC が閉じたら消す');
});

test('送れない理由・書きかえられていた・先に送られたは、409 と理由で断る。続けて押しても AI は 1 回だけ（D11・D20・D35）', async () => {
    const s = await atPage();
    const ans = (o) => io.answerDesign(s.ctx, { issue: 5, run: 1, seen: seen(), key: 'k', ...o });
    io.saveDesignDraft(s.ctx, { issue: 5, run: 1, patch: { rows: { T1: { bad: true, words: '' } } } });
    const changed = ans();
    assert.deepStrictEqual([changed.status, changed.body.code, changed.body.notNow, changed.body.form.rows.T1.bad], [409, 'changed', true, true]);
    assert.deepStrictEqual([ans({ seen: seen({ rows: { T1: { bad: true, words: '' } } }) }).body.code], ['lacks']);
    io.saveDesignDraft(s.ctx, { issue: 5, run: 1, patch: { rows: { T1: { bad: false, words: '' } } } });
    assert.deepStrictEqual([ans().status, ans().status, ans({ key: 'z' }).body.code], [200, 200, 'sent']);
    await flush();
    assert.strictEqual(s.calls.length, 2);
    assert.strictEqual(s.calls[1].env.AUTOPILOT_DESIGN_STAGE, 'criteria');
    const late = io.saveDesignDraft(s.ctx, { issue: 5, run: 1, patch: { free: 'あとの言葉' } });
    assert.deepStrictEqual([late.status, late.body.late], [200, true]);
    assert.match(late.body.message, /次のページ/);
});

test('閉じて頼み直した設計の回は、前の設計の回と重ならない。開いたままの前のページから、新しい案に答えられない（D28・D35）', async () => {
    const s = await atPage();
    const old = s.state.designs[5].run;
    io.closeDesigns(s.ctx, [5], '閉じた');
    s.cfg.now = () => 3_600_000;
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    await s.finish(1, s.good(1));
    assert.strictEqual(s.state.designs[5].turn, 'human');
    assert.strictEqual(io.answerDesign(s.ctx, { issue: 5, run: old, seen: seen(), key: 'k' }).body.code, 'moved');
    assert.strictEqual(io.saveDesignDraft(s.ctx, { issue: 5, run: old, patch: { free: '前の設計への言葉' } }).status, 409);
    assert.deepStrictEqual([s.state.designs[5].turn, s.state.designs[5].answers.length, s.state.designs[5].form], ['human', 0, null]);
});

test('形の壊れた答え・設計していない EPIC・ホストで続ける EPIC は受け取らない', async () => {
    const s = await atPage();
    for (const b of [null, {}, { issue: '5', run: 1 }, { issue: 5, run: 0 }, { issue: 5, run: 1, seen: seen() }, { issue: 5, run: 1, seen: { rows: 1 }, key: 'k' }, { issue: 5, run: 1, seen: seen(), key: 'x'.repeat(99) }]) assert.strictEqual(io.answerDesign(s.ctx, b).status, 400, JSON.stringify(b));
    for (const b of [null, { issue: 5, run: 1 }, { issue: 5, run: 1, patch: { rows: { '<b>': {} } } }]) assert.strictEqual(io.saveDesignDraft(s.ctx, b).status, 400);
    assert.strictEqual(io.answerDesign(s.ctx, { issue: 6, run: 1, seen: seen(), key: 'k' }).status, 409);
    assert.strictEqual(io.saveDesignDraft(s.ctx, { issue: 6, run: 1, patch: {} }).status, 409);
    s.state.board.items[0].labels = ['🖥 ホストで続ける'];
    assert.match(io.answerDesign(s.ctx, { issue: 5, run: 1, seen: seen(), key: 'k' }).body.error, /ホスト/);
});

test('記録を書けないときは、保存した・届いたと言わない', async () => {
    const s = await atPage();
    fs.rmSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design'), { recursive: true });
    fs.writeFileSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design'), '');
    assert.strictEqual(io.saveDesignDraft(s.ctx, { issue: 5, run: 1, patch: { free: 'x' } }).status, 500);
    assert.strictEqual(io.answerDesign(s.ctx, { issue: 5, run: 1, seen: seen(), key: 'k' }).status, 500);
    await flush();
    assert.deepStrictEqual([s.calls.length, s.state.designs[5].turn], [1, 'human']);
});

test('相談のページの口: 通信も親の画面もさわれない頭を付けて返す。人間の番でなければ、ページを出さない（e3）', async () => {
    const s = await atPage();
    const server = http.createServer((req, res) => { if (!io.handleDesignHttp(req, res, new URL(req.url, 'http://localhost'), s.ctx)) { res.writeHead(404); res.end(); } });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const get = async (p, o) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`, o); return { status: r.status, text: await r.text(), csp: r.headers.get('content-security-policy') || '' }; };
    try {
        const ok = await get('/design/page?issue=5&run=1');
        assert.strictEqual(ok.status, 200);
        assert.match(ok.text, /先生が便りを出せる/);
        for (const part of ["default-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-src 'none'", "frame-ancestors 'self'", 'sandbox allow-scripts']) assert.ok(ok.csp.includes(part), part);
        for (const no of ['connect-src', 'allow-same-origin', 'allow-top-navigation', 'allow-forms', "img-src 'self'"]) assert.ok(!ok.csp.includes(no), no);
        const bad = await Promise.all(['/design/page?issue=6&run=1', '/design/page?issue=5&run=2', '/design/page?issue=x'].map((p) => get(p)));
        assert.deepStrictEqual(bad.map((r) => r.status), [404, 409, 400]);
        assert.ok(bad.every((r) => r.csp.includes('sandbox')));
        assert.strictEqual((await get('/design/page?issue=5&run=1', { method: 'POST' })).status, 405);
        assert.strictEqual((await get('/design/answer')).status, 405);
    } finally { server.close(); }
});

// ---- 相談は 1 つずつ・次は案まで（#6141） ----
const AGREE = { rows: {}, choices: {}, free: '', next: 'again' };
const criteria = (o = {}) => draft({ stage: 'criteria', items: [{ id: 'A1', text: '便りが 1 画面に収まる', earlier: NONE, now: 'x', gone: '無し', check: 'y' }], decided: [], noSample: '画面は変わらない', ...o });
/** #5 の相談中に、#6 の案を頼んで、できたところまで進める */
async function withAhead() {
    const s = setup();
    await io.askDesign(s.ctx, { issue: 5 });
    await flush();
    await s.finish(0, s.good(0));
    const r = await io.askDesign(s.ctx, { issue: 6 });
    await flush();
    await s.finish(1, s.good(1));
    return { s, r, item: (n) => { io.attachDesigns(s.cfg, s.state); return s.state.board.items.find((x) => x.issue === n); } };
}

test('相談中に次を頼むと案までを作り、並びに出す。3 つめは断る。相談中は、ページも開かない（G3・D15・D42）', async () => {
    const { s, r, item } = await withAhead();
    assert.deepStrictEqual([r.status, r.body.ahead, r.body.page], [200, true, false]);
    assert.deepStrictEqual([item(6).design, item(6).designAhead.state, item(6).designAhead.human], [undefined, 'ready', false]);
    s.state.board.items.push(epic(7));
    assert.strictEqual(item(7).designAsk.code, 'slot');
    const no = await io.askDesign(s.ctx, { issue: 7 });
    assert.match(no.body.error, /1 つずつ/);
    assert.match((await io.askDesign(s.ctx, { issue: 6 })).body.error, /相談（#5）のあと/);
    let sent = null;
    io.handleDesignHttp({ method: 'GET' }, { writeHead: (c) => { sent = c; }, end() {} }, new URL(`http://x/design/page?issue=6&run=${s.state.designs[6].run}`), s.ctx);
    assert.strictEqual(sent, 409);
});

test('先の相談で決まると、AI が案を直してから人間の番に出す。答えの届いたほうが先（D16・D17）', async () => {
    const { s, item } = await withAhead();
    const answer = (stage) => io.answerDesign(s.ctx, { issue: 5, run: s.state.designs[5].run, seen: AGREE, key: `k-${stage}` });
    assert.strictEqual(answer('story').status, 200);
    await flush();
    assert.deepStrictEqual([s.calls.length, s.calls[2].env.AUTOPILOT_DESIGN_EPIC], [3, '5']);
    await s.finish(2, s.good(2, criteria()));
    assert.strictEqual(answer('criteria').status, 200);
    await flush();
    assert.strictEqual(s.calls[3].env.AUTOPILOT_DESIGN_EPIC, '6', '検証より先に、案を直す');
    assert.match(item(6).designAhead.note, /先の相談で決まったこと/);
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'design-cwd-'));
    await s.calls[3].prepare(cwd);
    const work = JSON.parse(fs.readFileSync(path.join(cwd, s.calls[3].env.AUTOPILOT_DESIGN_FILE), 'utf8'));
    assert.strictEqual(work.recheck.items[0].id, 'T1');
    assert.match(JSON.stringify(work.others), /便りが 1 画面に収まる/);
    await s.finish(3, s.good(3));
    assert.deepStrictEqual([item(6).designAhead.human, item(6).designAhead.ask.label], [true, '設計を頼む']);
    const r = await io.askDesign(s.ctx, { issue: 6 });
    assert.deepStrictEqual([r.status, r.body.page, item(6).design.page], [200, true, true]);
});

test('相談中の EPIC がホストに移ったら、次の相談を待たせない', async () => {
    const { s, item } = await withAhead();
    s.state.board.items.find((x) => x.issue === 5).labels.push('🖥 ホストで続ける');
    assert.strictEqual(item(6).designAhead.human, true);
});

test('案ができた EPIC のほうがホストに移っても、作業机を描ける。押せない［設計を頼む］を人間の番に出さない', async () => {
    const { humanAction } = require('../src/human-action');
    const { s, item } = await withAhead();
    await io.quitDesign(s.ctx, { issue: 5 });
    assert.strictEqual(item(6).designAhead.human, true);
    item(6).labels.push('🖥 ホストで続ける');
    assert.strictEqual(item(6).designAhead.human, false);
    assert.doesNotThrow(() => humanAction(item(6)));
});

test('案作りが続けて止まったら、ふつうの設計と同じ枠で、やめる・ホストで続ける道も出す（D19）', async () => {
    const { s, item } = await withAhead();
    s.state.designs[6] = { ...s.state.designs[6], draft: null, stalls: 3, stopped: { at: 1, reason: '理由' } };
    const it = item(6);
    assert.strictEqual(it.designAhead, undefined);
    assert.deepStrictEqual([it.design.turn, it.design.again, it.design.canQuit, it.design.hostText !== ''], ['human', true, true, true]);
    const r = await io.askDesign(s.ctx, { issue: 6 });
    assert.deepStrictEqual([r.status, r.body.ahead], [200, true], '頼み直しても、相談中は案まで');
});

test('断るときは、前の設計の記録も、GitHub の Status も変えない（D42・D43）', async () => {
    const { s } = await withAhead();
    const set = [];
    s.deps.setField = async (...a) => { set.push(a); };
    s.deps.botToken = async () => 't';
    s.state.board.items.push(epic(7), epic(8, { status: 'Close' }));
    s.state.designs[7] = { ...s.state.designs[5], epic: 7, stage: 'handoff', turn: 'done', draft: null };
    s.state.designs[8] = { ...s.state.designs[5], epic: 8, stage: 'criteria', rest: { at: 1, why: 'closed' } };
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 7 })).body.code, 'slot');
    assert.strictEqual(s.state.designs[7].turn, 'done', '渡した設計の答えを消さない');
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 8 })).body.code, 'later');
    assert.deepStrictEqual([set.length, s.state.board.items.find((x) => x.issue === 8).status], [0, 'Close']);
});
