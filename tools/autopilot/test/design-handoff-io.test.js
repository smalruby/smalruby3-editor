'use strict';
/** design-handoff-io.test.js — 検証に合格した設計を GitHub に書いて autopilot に渡す（#6136・EPIC #6012 の G8・G10、D8・D9・D22・D40・D44）。GitHub は偽物。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/design-io');
const { designStep } = require('../src/design');
const { checkEpicVerification } = require('../src/epic-verify');
const F = require('./helpers/design-fixture');

const HITL = '🙋 HITL';
const until = async (f) => { for (let i = 0; i < 2000 && !f(); i++) await new Promise((r) => setTimeout(r, 2)); assert.ok(f(), '待っても来ない'); };
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), n));

/**
 * 検証に合格したところから。gh は偽の GitHub（body・labels・status・段階・なに待ち）で、fail に入れた名前の書きこみは失敗する。
 * lost に入れた書きこみは、届いたのに返事だけが失われる。
 */
function setup(o = {}) {
    const env = { AUTOPILOT_STATE_DIR: tmp('design-h-') };
    const repoRoot = tmp('design-root-');
    const gh = { body: '> 便りを出したい（原文）', labels: [HITL], state: 'OPEN', status: 'Backlog', stage: '✏️', wait: 'x', after: {}, log: [], fail: new Set(), lost: new Set(), ...o.gh };
    const clock = { now: 1_000_000 };
    const later = [];
    const calls = [];
    const write = (name, f) => async (...a) => {
        gh.log.push(name);
        if (gh.fail.has(name)) throw new Error(`HTTP 502 ${name}`);
        f(...a);
        if (gh.lost.has(name)) throw new Error('ETIMEDOUT');
    };
    const fieldNames = { 段階: 'stage', 'EPIC なに待ち': 'wait', Status: 'status' };
    const cfg = { repo: 'o/r', now: () => clock.now, settings: {}, repoRoot, projectId: 'P', fields: {
        段階: { id: 'f1', options: { '🛠 作っている': 'a', '⏩ 設計ずみ・自動で始まる': 'b' } }, 'EPIC なに待ち': { id: 'f2', options: {} }, Status: { id: 'f3', options: {} } }, ...o.cfg };
    const item = { issue: 5, itemId: 'I5', title: '題', kind: 'EPIC', labels: [HITL], hitl: true, status: 'Backlog', agreed: false, designBlock: 5, ...o.item };
    const state = { board: { items: [item, { issue: 7, title: 'ほかの設計', kind: 'EPIC', status: 'In Progress', agreed: true, labels: [] }, { issue: 8, title: '設計前', kind: 'EPIC', status: 'Backlog', agreed: false, labels: [] }] }, running: new Map(), designs: { 5: o.rec || F.ran(F.toRun(), F.passedOutcome()) } };
    const dir = path.join(env.AUTOPILOT_STATE_DIR, 'design', '5-verify');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'story.md'), F.STORY);
    const deps = {
        env, checkTrust: async () => (o.trust ? o.trust() : 'ok'), pickSlot: () => true, alignToDevelop: async () => {}, readToken: async () => 'r', botToken: async () => 'b',
        later: (f, ms) => later.push({ f, ms }),
        getIssueMeta: async (repo, n) => {
            gh.log.push(`read${n}`);
            if (gh.fail.has('read')) throw new Error('HTTP 503');
            return n === 5 ? { body: gh.body, labels: [...gh.labels], state: gh.state } : { body: '', labels: [], state: gh.after[n] || 'OPEN' };
        },
        setField: (ctx, id, name, value) => write(name, () => { assert.strictEqual(id, 'I5'); gh[fieldNames[name]] = value; })(),
        updateIssueBody: (repo, n, body) => write('body', () => { gh.body = body; })(),
        editLabels: (repo, n, type, d) => write('hitl', () => { gh.labels = gh.labels.filter((l) => !d.remove.includes(l)); })(),
        runDetachedWorker: async (p) => {
            const cwd = tmp('design-cwd-');
            await p.prepare(cwd);
            const material = JSON.parse(fs.readFileSync(path.join(cwd, p.env.AUTOPILOT_DESIGN_FILE), 'utf8'));
            calls.push({ env: p.env, material });
            if (o.during) o.during(gh, calls.length, state);
            const work = o.work ? o.work(calls.length, material) : { apart: [7] };
            return { ok: true, cwd, result: { signal: 'done', design: { epic: 5, run: Number(p.env.AUTOPILOT_DESIGN_RUN), step: p.env.AUTOPILOT_DESIGN_STEP, work } } };
        },
    };
    const ctx = { cfg, state, log: () => {}, deps };
    const go = async () => { io.startNextDesign(ctx); await until(() => !state.designBusy); };
    const writes = () => gh.log.filter((n) => !n.startsWith('read'));
    return { env, gh, clock, later, calls, state, ctx, go, writes, rec: () => state.designs[5], repoRoot, item };
}

test('G8: 確かめてから、段階 → なに待ち → 本文 → 🙋 → Status の順に 1 回だけ書き、渡したことにする', async () => {
    const s = setup();
    await s.go();
    assert.deepStrictEqual(s.writes(), ['段階', 'EPIC なに待ち', 'body', 'hitl', 'Status']);
    assert.deepStrictEqual([s.rec().turn, s.gh.status, s.gh.stage, s.gh.wait, s.gh.labels], ['done', 'Sprint Backlog', '🛠 作っている', null, []]);
    assert.match(s.gh.body, /コンテナでは `\/app\/`[\s\S]*`notes\/epic-5\/samples\/S1\.html`/, '子の worktree には notes/ が無い');
    assert.match(s.gh.body, /^合意: モニターの相談のページ（1970-01-01）\n\n> 便りを出したい（原文）/);
    assert.deepStrictEqual([checkEpicVerification({ body: s.gh.body }).mode, checkEpicVerification({ body: s.gh.body }).ok], ['verified', true]);
    assert.strictEqual(fs.readFileSync(path.join(s.repoRoot, 'notes', 'epic-5', 'samples', 'S1.html'), 'utf8'), '<p>前の絵</p>');
    // 板も、読み直すまで古いままにしない
    const it = s.state.board.items.find((x) => x.issue === 5);
    assert.deepStrictEqual([it.status, it.agreed, it.designBlock, it.hitl, it.labels], ['Sprint Backlog', true, null, false, []]);
});

test('書いた段階と「合意:」の行を、書けたその時に、最後に読んだ組へ写す。読んだ時刻は変えない（#6356・D30）', async () => {
    const s = setup();
    const row = { issue: 5, title: '題', stage: '✏️ 設計の順番を決める', pending: false, agreed: false, epic: true, mine: true, wait: null };
    s.state.designOrder = { view: 5, numbers: [5], queue: [5], epics: [row], at: 7 };
    const seen = [];
    const { setField, updateIssueBody } = s.ctx.deps;
    const look = () => { const o = s.state.designOrder; seen.push([o.queue.length, o.epics[0].stage, o.epics[0].agreed, o.at]); };
    s.ctx.deps.setField = async (...a) => { look(); return setField(...a); };
    s.ctx.deps.updateIssueBody = async (...a) => { look(); return updateIssueBody(...a); };
    await s.go();
    assert.deepStrictEqual(seen, [[1, '✏️ 設計の順番を決める', false, 7], [0, '🛠 作っている', false, 7], [0, '🛠 作っている', false, 7], [0, '🛠 作っている', true, 7]]);
});

test('確かめる worker には、書く文の全体・進行中の EPIC・公開しないことの種類を渡す。設計前の EPIC は比べない（D5・D44）', async () => {
    const s = setup();
    await s.go();
    const { env, material } = s.calls[0];
    assert.deepStrictEqual([env.AUTOPILOT_DESIGN_STAGE, env.AUTOPILOT_DESIGN_STEP], ['handoff', 'check']);
    assert.deepStrictEqual(material.handoff.others, [{ issue: 7, title: 'ほかの設計' }]);
    assert.match(material.handoff.text, /## 受け入れ基準[\s\S]*題が出る/);
    assert.deepStrictEqual(material.handoff.kinds, ['値段', '相手', '時期', '人や学校の名前']);
    assert.ok(material.agreed.criteria.length);
});

test('D44: 合意したかを読めていない EPIC も比べる。一覧を読めるまでは、確かめを始めない', async () => {
    const s = setup({ work: () => ({ apart: [7, 9] }) });
    s.state.board.items.push({ issue: 9, title: '読めていない', kind: 'EPIC', status: 'In Progress', agreed: null, labels: [] });
    const { board } = s.state;
    s.state.board = null;
    await s.go();
    assert.deepStrictEqual([s.calls.length, s.rec().turn, s.rec().tries], [0, 'ai', 0]);
    s.state.board = board;
    await s.go();
    assert.deepStrictEqual(s.calls[0].material.handoff.others.map((x) => x.issue), [7, 9]);
});

test('設計を 1 つも頼んでいなければ、何も読まずに戻る', () => {
    assert.strictEqual(io.startNextDesign({ cfg: {}, state: { designs: {} }, log: () => {} }), false);
});

test('🧭 の付いた分解ずみの EPIC は In Progress に、待つ相手が開いていれば段階を「自動で始まる」にする', async () => {
    const a = setup({ gh: { labels: ['🧭 tracking', HITL] } });
    await a.go();
    assert.strictEqual(a.gh.status, 'In Progress');
    const b = setup({ gh: { body: 'autopilot-after: #3 #4\n\n原文', after: { 3: 'CLOSED' } } });
    await b.go();
    assert.deepStrictEqual([b.gh.stage, b.gh.wait, b.gh.status], ['⏩ 設計ずみ・自動で始まる', '#4 が終わるのを待つ', 'Sprint Backlog']);
});

test('段階の列や選択肢が無い Project でも、渡すところまで進む', async () => {
    const s = setup({ cfg: { fields: { Status: { id: 'f3', options: {} } } } });
    await s.go();
    assert.deepStrictEqual([s.writes(), s.rec().turn], [['body', 'hitl', 'Status'], 'done']);
});

for (const [name, log] of [['段階', ['段階']], ['EPIC なに待ち', ['段階', 'EPIC なに待ち']], ['body', ['段階', 'EPIC なに待ち', 'body']], ['hitl', ['段階', 'EPIC なに待ち', 'body', 'hitl']], ['Status', ['段階', 'EPIC なに待ち', 'body', 'hitl', 'Status']]]) {
    test(`D40: ${name} で失敗しても始まらず、次に続きから書ける。本文は 1 回しか書かない`, async () => {
        const s = setup();
        s.gh.fail.add(name);
        await s.go();
        assert.deepStrictEqual(s.writes(), log);
        assert.deepStrictEqual([s.rec().turn, s.rec().handoff.fails, s.gh.status], ['ai', 1, 'Backlog']);
        assert.ok(io.isDesignHeld(s.state, { ...s.item, agreed: true }, 'decompose'), '渡し終わるまで、始めない');
        s.state.board.items[0].agreed = /^合意:/m.test(s.gh.body); // 板が読み直された
        io.reconcileDesigns(s.ctx);
        assert.ok(s.rec(), '自分の書いた合意の行で、記録を消さない');
        s.gh.fail.clear();
        s.clock.now += 60_000;
        await s.go();
        assert.deepStrictEqual([s.rec().turn, s.gh.status, s.writes().filter((n) => n === 'body').length], ['done', 'Sprint Backlog', name === 'body' ? 2 : 1]);
        assert.strictEqual(s.gh.body.match(/^## 受け入れ基準/gm).length, 1);
    });
}

test('届いたのに返事が失われた書きこみを、重ねて書かない。そのあとの人間の直しも消さない', async () => {
    const s = setup();
    s.gh.lost.add('body');
    await s.go();
    assert.strictEqual(s.rec().handoff.fails, 1);
    s.gh.lost.clear();
    s.gh.body += '\n人間の一言';
    s.clock.now += 60_000;
    await s.go();
    assert.deepStrictEqual([s.rec().turn, s.writes().filter((n) => n === 'body').length], ['done', 1]);
    assert.match(s.gh.body, /人間の一言$/);
});

test('D9・D40: GitHub が落ちているあいだ、1 分・5 分・15 分をあけて自分で書き直し、3 回めで人間の番。戻ったら自動で渡す', async () => {
    const s = setup({ trust: () => (s && s.down ? 'unavailable' : 'ok') });
    await io.startNextDesign(s.ctx);
    s.down = true; // 確かめているあいだに落ちる
    await until(() => !s.state.designBusy);
    for (const [ms, turn] of [[60_000, 'ai'], [300_000, 'ai'], [900_000, 'human'], [900_000, 'human']]) {
        if (!s.later.length || s.later.at(-1).ms !== ms || s.rec().turn !== turn) { s.clock.now = s.rec().handoff.nextAt || s.clock.now; await s.go(); }
        assert.deepStrictEqual([s.later.at(-1).ms, s.rec().turn], [ms, turn]);
        s.clock.now = s.rec().handoff.nextAt;
        if (turn === 'ai') await s.go();
    }
    assert.deepStrictEqual(s.writes(), []);
    s.down = false;
    s.clock.now = s.rec().handoff.nextAt;
    s.later.at(-1).f(); // 時刻が来ると、だれも押さなくても動く
    await until(() => !s.state.designBusy);
    assert.strictEqual(s.rec().turn, 'done');
});

test('確かめているあいだ・書く直前に人間が本文を直したら、消さずに、もう一度確かめてから書く', async () => {
    const s = setup({ during: (gh, n) => { if (n === 1) gh.body += '\n人間が足した行'; } });
    await s.go();
    assert.deepStrictEqual([s.calls.length, s.rec().turn], [2, 'done']);
    assert.match(s.gh.body, /人間が足した行/);
});

test('会話の設計で合意の行が書かれたら記録を消し、閉じたら休ませる。どちらも GitHub に書かない', async () => {
    for (const gh of [{ body: '原文\n合意: https://x（2027-01-01）' }, { state: 'CLOSED' }]) {
        const s = setup({ gh });
        await s.go();
        assert.deepStrictEqual([s.rec() && s.rec().rest.why, s.writes()], [gh.state ? 'closed' : undefined, []]);
    }
});

test('書いている途中で閉じたら、残りを書かない（D28）', async () => {
    const s = setup();
    const set = s.ctx.deps.setField;
    s.ctx.deps.setField = async (...a) => { await set(...a); io.closeDesigns(s.ctx, [5], '閉じた'); };
    await s.go();
    assert.deepStrictEqual([s.writes(), s.rec()], [['段階'], undefined]);
});

test('D5: 当たりがあれば、GitHub に何も書かずに人間の番。「出してよい」と答えると、確かめ直さずに渡す', async () => {
    const s = setup({ work: () => ({ apart: [7], hits: [{ word: '便りを出せる', say: '知らせを出せる', kind: '時期', where: 'T1' }] }) });
    await s.go();
    assert.deepStrictEqual([s.rec().turn, s.writes()], ['human', []]);
    const seen = { rows: {}, choices: { Q1: { choice: 1, words: '' } }, free: '', next: 'again' };
    io.saveDesignDraft(s.ctx, { issue: 5, run: s.rec().run, patch: seen });
    assert.strictEqual(io.answerDesign(s.ctx, { issue: 5, run: s.rec().run, seen, key: 'k' }).status, 200);
    await until(() => !s.state.designBusy);
    assert.deepStrictEqual([s.rec().turn, s.calls.length], ['done', 1]);
});

test('外の人の文が見つかった・書く文がそろわないときは、自動で書き直さずに人間の番', async () => {
    let n = 0;
    const s = setup({ trust: () => ((n += 1) > 1 ? 'untrusted' : 'ok') });
    await s.go();
    assert.deepStrictEqual([s.rec().turn, s.rec().handoff.nextAt, s.writes()], ['human', null, []]);
    assert.match(s.rec().stopped.reason, /外の人/);
});

test('D22・D46: ホストの結果を待つあいだは渡さず、人間の番にする。取り下げて送ると渡す', async () => {
    const s = setup();
    s.state.designs[5] = { ...s.rec(), hosts: [{ n: 1, what: '測る', why: '開けない', check: 'そろう', stage: 'criteria', run: 1, at: 1, state: 'waiting' }] };
    await s.go();
    assert.deepStrictEqual([s.calls.length, s.writes()], [0, []]);
    assert.deepStrictEqual([s.rec().turn, s.rec().draft.kind], ['human', 'host']);
    assert.strictEqual(io.withdrawHost(s.ctx, { issue: 5, n: 1 }).status, 200);
    const seen = { rows: {}, choices: {}, free: '', next: 'again' };
    assert.strictEqual(io.answerDesign(s.ctx, { issue: 5, run: s.rec().run, seen, hosts: [{ n: 1, state: 'withdrawn' }], key: 'k' }).status, 200);
    await until(() => !s.state.designBusy);
    assert.strictEqual(s.rec().turn, 'done');
});

test('渡したあと: 合意ずみなので頼み直せない。答えは残り、EPIC が終わると記録が消える。合意の行が消えたら新しく頼める', async () => {
    const s = setup();
    await s.go();
    io.reconcileDesigns(s.ctx);
    assert.ok(s.rec() && s.item);
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 409);
    const loaded = io.loadDesigns({ env: s.env, now: 1 });
    assert.strictEqual(loaded[5].turn, 'done');
    s.gh.body = '原文';
    s.state.paused = true;
    assert.strictEqual((await io.askDesign(s.ctx, { issue: 5 })).status, 200);
    assert.strictEqual(s.rec().stage, 'story');
    assert.ok(!fs.existsSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design', '5-verify')), '前の設計の仕様書を、新しい設計に混ぜない');
    const t = setup();
    await t.go();
    t.state.board.items[0].status = 'Done';
    io.reconcileDesigns(t.ctx);
    assert.strictEqual(t.rec(), undefined);
});

test('書いている途中で daemon が止まっても、起動し直すと続きから書く（D19）', async () => {
    const s = setup();
    s.gh.fail.add('hitl');
    await s.go();
    const at = designStep(s.rec(), { type: 'start', at: s.rec().handoff.nextAt }).rec;
    fs.writeFileSync(path.join(s.env.AUTOPILOT_STATE_DIR, 'design', '5.json'), JSON.stringify(at));
    s.state.designs = io.loadDesigns({ env: s.env, now: s.clock.now });
    s.gh.fail.clear();
    s.clock.now += 60_000;
    await s.go();
    assert.deepStrictEqual([s.rec().turn, s.writes().filter((n) => n === 'body').length], ['done', 1]);
});
