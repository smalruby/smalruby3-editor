'use strict';
/** design-verify-io.test.js — 設計の検証の worker・ファイルの置き場・流し方（#6131・EPIC #6012 の G8・G7、D18・D28、e4）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/design-io');
const { runDetachedWorker } = require('../src/learn-tasks');
const { buildClaudeCommand, DEFAULT_SETTINGS } = require('../src/settings');
const F = require('./helpers/design-fixture');

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), n));
const flush = () => new Promise((r) => setImmediate(r));
const until = async (f) => { for (let i = 0; i < 2000 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(f(), '待っても来ない'); };
const PROTO = `export const BUGS = ['題を出さない', '数を出さない'];
export const createWorld = (bug) => { let on = 0; return { press() { on += 1; }, get title() { return bug === '題を出さない' ? 0 : on; }, get count() { return bug === '数を出さない' ? 0 : on; } }; };`;
const SCENES = (want = 1, more = '') => `import assert from 'node:assert/strict';
export const SCENES = [{ name: '押すと出る', from: ['S1', 'A1'], run(w) { w.press(); assert.equal(w.title, ${want}); } }, { name: '数', from: ['A2'], run(w) { w.press(); assert.equal(w.count, 1); } }];${more}`;

/** 見本と基準に合意したところから。worker は、書くファイルと work を返す関数 */
function setup(worker, rec = F.atVerify()) {
    const env = { AUTOPILOT_STATE_DIR: tmp('design-v-') };
    let now = 1000;
    const calls = [];
    const logs = [];
    const cfg = { repo: 'o/r', now: () => (now += 10), settings: {} };
    const state = { board: { items: [{ issue: 5, title: '題', kind: 'EPIC', labels: [], status: 'Backlog' }] }, running: new Map(), designs: { 5: rec } };
    const deps = {
        // 渡す段は design-handoff-io.test.js。ここでは、EPIC を読めずにその手前で待つ
        readToken: async () => 't', getIssueMeta: async () => { throw new Error('読まない'); },
        env, checkTrust: async () => 'ok', pickSlot: () => true, alignToDevelop: async () => {},
        runDetachedWorker: async (p) => {
            const cwd = tmp('design-cwd-');
            await p.prepare(cwd);
            const step = p.env.AUTOPILOT_DESIGN_STEP;
            const dir = path.join(cwd, 'tmp', 'design-verify');
            const call = { ...p, cwd, step, files: fs.readdirSync(dir).sort(), read: (n) => fs.readFileSync(path.join(dir, n), 'utf8'), material: fs.readFileSync(path.join(cwd, p.env.AUTOPILOT_DESIGN_FILE), 'utf8') };
            call.spec = call.files.includes('spec.md') ? call.read('spec.md') : '';
            calls.push(call);
            const r = worker(step, calls.length, call);
            for (const [n, text] of Object.entries(r.files || {})) fs.writeFileSync(path.join(dir, n), text);
            if (r.fail) return { ok: false, reason: r.fail, cwd };
            return { ok: true, cwd, result: { signal: 'done', design: { epic: step === 'scenes' ? undefined : 5, run: Number(p.env.AUTOPILOT_DESIGN_RUN), step, work: r.work || {} } } };
        },
    };
    return { env, cfg, state, calls, logs, deps, ctx: { cfg, state, log: (m) => logs.push(m), deps }, dir: path.join(env.AUTOPILOT_STATE_DIR, 'design', '5-verify') };
}
const usual = { spec: { files: { 'story.md': F.STORY, 'ops.md': '- w.press(): 押す' } }, scenes: { files: { 'scenes.mjs': SCENES() } }, proto: { files: { 'proto.mjs': PROTO } } };
const idle = (s) => until(() => !s.state.designBusy);

test('合意から、仕様書・場面・試作を別々の worker が書き、daemon が本物の epic-verify で流して、合格まで自動で進む（G8）', async () => {
    const s = setup((step) => usual[step]);
    io.startNextDesign(s.ctx);
    await idle(s);
    const rec = s.state.designs[5];
    assert.deepStrictEqual(s.calls.map((c) => c.step), ['spec', 'scenes', 'proto']);
    assert.deepStrictEqual([rec.stage, rec.turn, rec.verify.result.scenes, rec.verify.result.found], ['handoff', 'ai', 2, 2], JSON.stringify(rec.verify.last));
    assert.match(rec.verify.result.section, /## 試作での検証[\s\S]*<!-- epic-verify/);
    assert.strictEqual(s.calls[0].env.AUTOPILOT_DESIGN_STAGE, 'verify');
});

test('場面を書く worker には、仕様書と自分の場面だけを渡す。EPIC の番号・試作・設計の記録は、どこにも入らない（e4）', async () => {
    let round = 0;
    const s = setup((step) => {
        if (step === 'scenes') { round += 1; return { files: { 'scenes.mjs': SCENES(round === 1 ? 9 : 1) } }; }
        return step === 'fix' ? { work: { again: ['A1'] } } : usual[step];
    });
    io.startNextDesign(s.ctx);
    await idle(s);
    const scenes = s.calls.filter((c) => c.step === 'scenes');
    assert.deepStrictEqual(scenes.map((c) => c.files), [['spec.md'], ['scenes.mjs', 'spec.md']]);
    for (const c of scenes) {
        assert.deepStrictEqual([c.key, c.phase, c.skill], ['design-scenes', 'design-scenes', 'autopilot-design-scenes']);
        assert.ok(!('AUTOPILOT_DESIGN_EPIC' in c.env));
        assert.ok(!/"epic"|answers|agreed|いまは出ない|題を出さない/.test(c.material), c.material);
        assert.match(c.spec, /題が出る/);
        assert.doesNotMatch(c.spec, /いまは出ない|開いて見る/);
        assert.ok(c.deny.some((d) => /bot-gh/.test(d)) && c.deny.some((d) => d.includes(s.env.AUTOPILOT_STATE_DIR)) && c.deny.includes('WebFetch'));
    }
    assert.deepStrictEqual(JSON.parse(scenes[1].material).again, ['A1']);
    assert.strictEqual(s.state.designs[5].stage, 'handoff');
});

test('試作を書く worker には、場面を見せない。直す worker には、全部と流した結果を渡す', async () => {
    const s = setup((step) => (step === 'scenes' ? { files: { 'scenes.mjs': SCENES(2) } } : step === 'fix' ? { work: {}, files: { 'proto.mjs': PROTO.replace('on += 1', 'on += 2') } } : usual[step]));
    io.startNextDesign(s.ctx);
    await idle(s);
    const at = (step) => s.calls.find((c) => c.step === step);
    assert.deepStrictEqual(at('proto').files, ['ops.md', 'spec.md', 'story.md']);
    assert.deepStrictEqual(at('fix').files, ['ops.md', 'proto.mjs', 'scenes.mjs', 'spec.md', 'story.md']);
    const m = JSON.parse(at('fix').material);
    assert.strictEqual(m.verify.last.failed[0].name, '押すと出る');
    assert.strictEqual(m.agreed.samples[0].html, '<p>前の絵</p>');
});

test('書いたファイルは、終わるたびに worktree から消し、状態の置き場だけに残る。EPIC が閉じたら全部消す（D28）', async () => {
    const s = setup((step) => (step === 'scenes' ? { fail: '時間切れ', files: { 'scenes.mjs': '// 途中' } } : usual[step]));
    io.startNextDesign(s.ctx);
    await idle(s);
    for (const c of s.calls) assert.ok(!fs.existsSync(path.join(c.cwd, 'tmp', 'design-verify')) && !fs.existsSync(path.join(c.cwd, c.env.AUTOPILOT_DESIGN_FILE)));
    assert.strictEqual(fs.readFileSync(path.join(s.dir, 'scenes.mjs'), 'utf8'), '// 途中', '止まっても、できた所までは残る');
    assert.strictEqual(s.state.designs[5].turn, 'human');
    assert.match(s.state.designs[5].stopped.reason, /時間切れ/);
    io.closeDesigns(s.ctx, [5], '閉じた');
    assert.ok(!fs.existsSync(s.dir));
});

test('場面のファイルが読めないときは、書いた AI に理由を返して書き直してもらう', async () => {
    let n = 0;
    const s = setup((step) => (step === 'scenes' ? { files: { 'scenes.mjs': (n += 1) === 1 ? SCENES().replace("'A2'", "'Z9'") : SCENES() } } : usual[step]));
    io.startNextDesign(s.ctx);
    await idle(s);
    const scenes = s.calls.filter((c) => c.step === 'scenes');
    assert.strictEqual(scenes.length, 2);
    assert.match(JSON.parse(scenes[1].material).problems.join(), /Z9/);
    assert.strictEqual(s.state.designs[5].stage, 'handoff');
});

test('流す場面と試作には、daemon の環境（トークン）も、置き場の外のファイルも見えない', async () => {
    process.env.DESIGN_VERIFY_TEST_SECRET = 'dummy-secret';
    const peek = "\nSCENES.push({ name: 'のぞく', from: ['A1'], run() { const fs = process.getBuiltinModule('fs'); let r = 'env=' + (process.env.DESIGN_VERIFY_TEST_SECRET || '無い'); try { fs.readFileSync('/etc/hosts'); r += ' 読めた'; } catch (e) { r += ' ' + e.code; } throw new Error(r); } });";
    const s = setup((step) => (step === 'scenes' ? { files: { 'scenes.mjs': SCENES(1, peek) } } : step === 'fix' ? { fail: '止める' } : usual[step]));
    try { io.startNextDesign(s.ctx); await idle(s); } finally { delete process.env.DESIGN_VERIFY_TEST_SECRET; }
    assert.match(s.state.designs[5].verify.last.failed[0].why, /env=無い ERR_ACCESS_DENIED/);
});

test('道具が終わらない・壊れたときも、合格とみなさない（G7）', async () => {
    const s = setup((step) => (step === 'fix' ? { fail: '止める' } : usual[step]));
    s.deps.execVerify = async () => { const e = new Error('killed'); e.stdout = '{"ok":true}\n途中'; throw e; };
    io.startNextDesign(s.ctx);
    await idle(s);
    const rec = s.state.designs[5];
    assert.deepStrictEqual([rec.stage, rec.verify.last.ok], ['verify', false]);
});

test('AI が動いているあいだ、動いている印を付け続ける。書くのは 1 分に 1 回まで（D18）', async () => {
    const s = setup(() => ({ fail: 'x' }));
    let beat;
    s.deps.runDetachedWorker = (p) => { beat = p.onAlive; return new Promise(() => {}); };
    io.startNextDesign(s.ctx);
    await until(() => beat);
    const at = s.state.designs[5].aiAt;
    beat();
    assert.strictEqual(s.state.designs[5].aiAt, at);
    const now = s.cfg.now;
    s.cfg.now = () => now() + 61_000;
    beat();
    assert.ok(s.state.designs[5].aiAt >= at + 61_000);
    await flush();
});

test('runDetachedWorker: 動いている印の口と、見せない所（deny）を worker の起動に渡す', async () => {
    const got = {};
    const cwd = tmp('design-w-');
    const r = await runDetachedWorker({ key: 'k', phase: 'design-scenes', skill: 's', cfg: { repo: 'o/r', repoRoot: cwd }, log() {}, onAlive: () => 'alive', deny: ['WebFetch'] }, {
        execFileP: async () => ({ stdout: cwd }), workerCommand: (c, p, d, o) => { got.o = o; return { command: 'x' }; },
        runPhase: async (o) => { got.alive = o.onAlive(); return { ok: false, reason: 'x' }; },
    });
    assert.deepStrictEqual([r.ok, r.cwd, got.alive, got.o], [false, cwd, 'alive', { deny: ['WebFetch'] }]);
    const cmd = buildClaudeCommand(DEFAULT_SETTINGS, 'design-scenes', { deny: ['WebFetch'] });
    assert.match(cmd, /"deny":\["Read\([^\]]*memory[^\]]*"WebFetch"\]/);
});

test('流しているあいだに EPIC が閉じたら、終わらない場面もすぐ止める。ほかの設計を待たせない（D13・D28）', async () => {
    const s = setup((step) => (step === 'scenes' ? { files: { 'scenes.mjs': SCENES().replace('w.press();', 'for (;;) w.press();') } } : usual[step]));
    const listeners = process.listenerCount('exit');
    io.startNextDesign(s.ctx);
    await until(() => s.state.designs[5].verify.step === 'run' && s.state.designs[5].startedAt);
    assert.strictEqual(process.listenerCount('exit'), listeners + 1, 'daemon が止まるときも、流しているものを残さない');
    io.closeDesigns(s.ctx, [5], '閉じた');
    await idle(s);
    assert.ok(!s.state.designs[5] && !fs.existsSync(s.dir));
    assert.strictEqual(process.listenerCount('exit'), listeners);
});

test('道具の失敗の文に、EPIC の番号の入った置き場の場所を残さない（e4。場面を書く AI に渡るため）', async () => {
    const s = setup((step) => (step === 'fix' ? { fail: '止める' } : usual[step]));
    s.deps.execVerify = async (dir) => JSON.stringify({ ok: false, broken: 'proto', problems: [`${dir}/scenes.mjs を読めない`] });
    io.startNextDesign(s.ctx);
    await idle(s);
    assert.doesNotMatch(s.state.designs[5].verify.last.problems.join(), /5-verify/);
});

test('EPIC の所で話したことは、設計の worker にだけ渡し、場面を書く worker には渡さない（#6273・e4）', async () => {
    const seen = [];
    const s = setup((step, n, call) => { const f = call.env.AUTOPILOT_TALKS_FILE; seen.push([step, f ? fs.readFileSync(path.join(call.cwd, f), 'utf8').includes('数字の出どころ') : null, fs.readdirSync(path.join(call.cwd, 'tmp')).some((x) => x.includes('talks'))]); return usual[step]; });
    const talk = { id: 't-20270102-aaaa', at: 1, purpose: 'work', issue: 5, text: '数字の出どころは?', images: [], state: 'done', result: { kind: 'answer' }, answers: [], reply: { kind: 'answer', text: 'ここ', saw: ['a.md'], unsure: [] } };
    s.state.talkStore = { list: () => [talk] };
    io.startNextDesign(s.ctx);
    await idle(s);
    assert.deepStrictEqual(seen, [['spec', true, true], ['scenes', null, false], ['proto', true, true]]);
});
