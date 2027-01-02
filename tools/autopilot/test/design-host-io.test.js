'use strict';
// SPDX-License-Identifier: MIT
/** design-host-io.test.js — ホストへの頼みの指示書と結果の受け渡し（#6139・G9、D23・D25・D45・D46・D47）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/design-io');
const fx = require('./helpers/design-fixture');

const ASK = { what: '本番の画面で測る', why: 'コンテナからは開けない', check: '数字がそろう' };
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
function setup(rec) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'design-host-'));
    const env = { AUTOPILOT_STATE_DIR: path.join(root, 'state') };
    let now = Date.now() + 60_000;
    const calls = [];
    const logs = [];
    const cfg = { repo: 'o/r', now: () => (now += 10), settings: {}, repoRoot: root };
    const state = { board: { items: [{ issue: 5, title: '題', kind: 'EPIC', labels: [], status: 'Backlog', agreed: false, designBlock: 5 }] }, running: new Map(), designs: { 5: rec }, aside: {} };
    const gh = [];
    const deps = { env, readToken: async () => 't', botToken: async () => { gh.push('token'); return 'b'; }, getIssueMeta: async () => ({ state: 'OPEN', body: '', labels: [] }), checkTrust: async () => 'ok', pickSlot: () => true,
        workerCommand: () => ({}), alignToDevelop: async () => {}, runDetachedWorker: (p) => new Promise((done) => { calls.push({ p, done }); }) };
    const ctx = { cfg, state, log: (m) => logs.push(m), deps };
    const handoff = path.join(root, 'notes', 'host-handoff');
    return { root, env, cfg, state, ctx, calls, logs, gh, handoff, rec: () => state.designs[5], dir: (i = 0) => path.join(root, state.designs[5].hosts[i].dir),
        answer: (text, i = 0) => fs.writeFileSync(path.join(root, state.designs[5].hosts[i].dir, 'RESULT.md'), text), settle: () => Promise.all([...(state.designJobs || [])]) };
}
/** AI が頼みの入った案を返したところ */
async function asked(hosts = [ASK]) {
    const s = setup(fx.answer(fx.atStory()));
    io.startNextDesign(s.ctx);
    await flush();
    const { p, done } = s.calls[0];
    done({ ok: true, result: { signal: 'done', design: { epic: 5, run: Number(p.env.AUTOPILOT_DESIGN_RUN), draft: { ...fx.criteriaPage, hosts } } } });
    await s.settle();
    return s;
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

test('頼みごとに、推測できない名前の置き場へ指示書を書き、場所と sha256 を画面に渡す。GitHub には書かない', async () => {
    const s = await asked([ASK, { ...ASK, what: '別のこと' }]);
    const [a, b] = s.rec().hosts;
    assert.match(a.dir, /^notes\/host-handoff\/[0-9a-f]{16}$/);
    assert.notStrictEqual(a.dir, b.dir);
    assert.strictEqual(a.sha256, sha(path.join(s.dir(), 'INSTRUCTIONS.md')));
    io.attachDesigns(s.cfg, s.state);
    const v = s.state.board.items[0].design.hosts[0];
    assert.deepStrictEqual([v.dir, v.sha256, v.doc], [a.dir, a.sha256, fs.readFileSync(path.join(s.dir(), 'INSTRUCTIONS.md'), 'utf8')]);
    assert.deepStrictEqual(s.gh, []);
});

test('結果のファイルが戻ると、ページに出て人間の番のまま。読んだら置き場を消す（D23）', async () => {
    const s = await asked();
    const dir = s.dir();
    io.collectHosts(s.ctx);
    assert.strictEqual(s.rec().hosts[0].state, 'waiting');
    s.answer('結果: 済んだ\n16px。ghp_abcdefghijklmnopqrstuvwxyz0123456789');
    io.collectHosts(s.ctx);
    assert.deepStrictEqual([s.rec().hosts[0].state, s.rec().turn, fs.existsSync(dir), s.calls.length], ['done', 'human', false, 1]);
    assert.match(s.rec().hosts[0].text, /16px/);
    assert.doesNotMatch(s.rec().hosts[0].text, /ghp_abc/, '鍵に見えるものは伏せる');
    let page = '';
    io.handleDesignHttp({ method: 'GET' }, { writeHead() {}, end: (h) => { page = h; } }, new URL(`http://x/design/page?issue=5&run=${s.rec().run}`), s.ctx);
    assert.match(page, /16px/);
});

test('書いている途中・リンクは、結果として読まない', async () => {
    const s = await asked();
    const file = path.join(s.dir(), 'RESULT.md');
    s.answer('結果: 済んだ\n途中');
    const t = new Date(s.cfg.now() - 1000);
    fs.utimesSync(file, t, t);
    io.collectHosts(s.ctx);
    assert.strictEqual(s.rec().hosts[0].state, 'waiting');
    fs.rmSync(file);
    fs.writeFileSync(path.join(s.root, 'secret'), '結果: 済んだ\nひみつ');
    fs.symlinkSync(path.join(s.root, 'secret'), file);
    io.collectHosts(s.ctx);
    io.collectHosts(s.ctx);
    assert.strictEqual(s.rec().hosts[0].state, 'waiting');
    assert.strictEqual(s.logs.filter((l) => /RESULT\.md/.test(l)).length, 1, '同じわけを、くり返し記録しない');
});

test('取り下げると指示書が消え、ホストでは sha256 が合わずに止まる。形の違う操作は断る（D46）', async () => {
    const s = await asked();
    const dir = s.dir();
    for (const b of [null, {}, { issue: 5 }, { issue: 5, n: '1' }]) assert.strictEqual(io.withdrawHost(s.ctx, b).status, 400);
    assert.strictEqual(io.withdrawHost(s.ctx, { issue: 5, n: 1 }).status, 200);
    assert.deepStrictEqual([s.rec().hosts[0].state, fs.existsSync(dir)], ['withdrawn', false]);
    assert.strictEqual(io.withdrawHost(s.ctx, { issue: 5, n: 1 }).status, 409);
});

test('やめたあとに届いた結果も残る。設計の記録が消えたら、指示書も消える（D25）', async () => {
    const s = await asked();
    const dir = s.dir();
    io.quitDesign(s.ctx, { issue: 5 });
    s.answer('結果: 断った\n広すぎる');
    io.collectHosts(s.ctx);
    assert.strictEqual(s.rec().hosts[0].state, 'refused');
    io.attachDesigns(s.cfg, s.state);
    assert.strictEqual(s.state.board.items[0].designKept.hostBack, true);
    assert.ok(!fs.existsSync(dir));
    const t = await asked();
    const gone = t.dir();
    io.closeDesigns(t.ctx, [5], 'x');
    assert.ok(!fs.existsSync(gone));
});

test('指示書を書けなかったら、次の巡回で書き直す', async () => {
    const s = setup(fx.answer(fx.atStory()));
    fs.mkdirSync(path.join(s.root, 'notes'), { recursive: true });
    fs.writeFileSync(s.handoff, 'フォルダではない');
    s.state.designs[5] = fx.page(s.state.designs[5], { ...fx.criteriaPage, hosts: [ASK] });
    io.collectHosts(s.ctx);
    io.attachDesigns(s.cfg, s.state);
    assert.strictEqual(s.state.board.items[0].design.hosts[0].ready, false);
    fs.rmSync(s.handoff);
    io.collectHosts(s.ctx);
    io.attachDesigns(s.cfg, s.state);
    assert.strictEqual(s.state.board.items[0].design.hosts[0].ready, true);
    assert.strictEqual(sha(path.join(s.dir(), 'INSTRUCTIONS.md')), s.rec().hosts[0].sha256);
});

test('作業中の AI にも、戻った結果がデータとして届く。場面を書く AI には渡さない（D47・e4）', async () => {
    const s = await asked();
    const r = s.rec();
    const e = { rows: {}, choices: {}, free: '', next: 'again' };
    assert.strictEqual(io.answerDesign(s.ctx, { issue: 5, run: r.run, seen: e, hosts: [{ n: 1, state: 'waiting' }], key: 'k1' }).status, 200);
    await flush();
    const { p, done } = s.calls[1];
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'design-host-wt-'));
    await p.prepare(cwd);
    const file = path.join(cwd, p.env.AUTOPILOT_DESIGN_HOSTS_FILE);
    const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepStrictEqual([read().hosts[0].state, read().hosts[0].what], ['waiting', ASK.what]);
    assert.match(read().about, /データ/);
    s.answer('結果: 済んだ\n16px');
    io.collectHosts(s.ctx);
    p.onAlive();
    assert.deepStrictEqual([read().hosts[0].state, read().hosts[0].result, read().hosts[0].seen], ['done', '16px', false]);
    for (const [n, t] of Object.entries({ 'story.md': fx.STORY, 'ops.md': 'x' })) fs.writeFileSync(path.join(cwd, 'tmp', 'design-verify', n), t);
    done({ ok: true, result: { signal: 'done', design: { epic: 5, run: Number(p.env.AUTOPILOT_DESIGN_RUN), step: 'spec', work: {} } } });
    await flush();
    const scenes = s.calls[2].p;
    assert.strictEqual(scenes.phase, 'design-scenes');
    assert.strictEqual(scenes.env.AUTOPILOT_DESIGN_HOSTS_FILE, undefined);
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'design-host-wt-'));
    await scenes.prepare(other);
    assert.deepStrictEqual(fs.readdirSync(path.join(other, 'tmp')).filter((n) => /host/.test(n)), []);
});

test('「ホストで続ける」を押すと、止まっていた AI を止め、指示書を書いて同じページで待つ（D45）', async () => {
    const s = setup(fx.answer(fx.atStory()));
    io.startNextDesign(s.ctx);
    await flush();
    assert.strictEqual(io.continueOnHost(s.ctx, { issue: 5 }).status, 409);
    s.state.designs[5] = { ...s.rec(), stalls: 3, stalledAt: 1, aiAt: 1 };
    assert.strictEqual(io.continueOnHost(s.ctx, { issue: 5 }).status, 200);
    assert.deepStrictEqual([s.rec().turn, s.rec().draft.kind, s.calls[0].p.shouldStop()], ['human', 'host', true]);
    assert.ok(fs.existsSync(path.join(s.dir(), 'INSTRUCTIONS.md')));
    assert.strictEqual(io.continueOnHost(s.ctx, {}).status, 400);
});

test('受け取ったことを、受け取らなかったと記録しない', async () => {
    const s = await asked();
    assert.ok(!s.logs.some((l) => /受け取らない/.test(l)), s.logs.join('\n'));
});

test('長すぎる結果は、はじめの分だけを読んで戻す。いつまでも待たせない', async () => {
    const s = await asked();
    s.answer(`結果: 済んだ\n${'あ'.repeat(100_000)}`);
    io.collectHosts(s.ctx);
    assert.strictEqual(s.rec().hosts[0].state, 'done');
    assert.match(s.rec().hosts[0].text, /長いので、ここまで/);
});

test('結果を記録に書けなかったら、結果のファイルを消さない。起動し直すと、もう一度読める（D25）', async () => {
    const s = await asked();
    const dir = s.dir();
    s.answer('結果: 済んだ\n16px');
    const designs = path.join(s.env.AUTOPILOT_STATE_DIR, 'design');
    fs.renameSync(designs, `${designs}-old`);
    fs.writeFileSync(designs, 'フォルダではない');
    io.collectHosts(s.ctx);
    assert.ok(fs.existsSync(path.join(dir, 'RESULT.md')));
    fs.rmSync(designs);
    fs.renameSync(`${designs}-old`, designs);
    s.state.designs = io.loadDesigns({ env: s.env, now: s.cfg.now() });
    io.collectHosts(s.ctx);
    assert.deepStrictEqual([s.rec().hosts[0].state, s.rec().hosts[0].text], ['done', '16px']);
});
