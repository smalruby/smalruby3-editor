'use strict';
/** iPhone で設計の相談のページを開き、答えを 1 回だけ届ける（#6297・EPIC #6007 の J5・J7〜J9）。受け口は本物の design-io.js を使う。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { sharedScript } = require('../phone-gate/turns');
const { planDoor, shapeReply } = require('../phone-gate/allow');
const { limitsFrom } = require('../phone-gate/rules');
const io = require('../src/design-io');
const { designStep } = require('../src/design');
const { renderDesignPage } = require('../src/design-page');
const F = require('./helpers/design-fixture');
const { scriptOf } = require('./helpers/page-script');

const MIN = 60_000;
const START = Date.parse('2027-01-02T03:00:00Z');
const web = (f) => fs.readFileSync(path.join(__dirname, '../phone-gate/web', f), 'utf8');
const form = (o = {}) => ({ rows: {}, choices: { Q1: { choice: 0, words: '' } }, free: '', next: 'again', ...o });

/** 本物の記録・受け口・通す口をつないだ、にせのモニター。AI は動かさない（paused） */
function monitor(t, clock, rec = F.atStory()) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'phone-design-')) };
    t.after(() => fs.rmSync(env.AUTOPILOT_STATE_DIR, { recursive: true, force: true }));
    const item = { issue: 5, title: '題', url: 'https://github.com/o/r/issues/5', kind: 'EPIC', status: 'Backlog', hitl: false, agreed: false, designBlock: 5, labels: [], prs: [] };
    const state = { paused: true, designs: { 5: rec }, board: { updatedAt: clock.now, items: [item] }, running: new Map() };
    const ctx = { cfg: { now: () => clock.now, repoRoot: env.AUTOPILOT_STATE_DIR, repo: 'o/r', settings: {} }, state, log: () => {}, deps: { env } };
    const m = {
        ctx, state, item, up: true, loseReply: null, doors: [],
        rec: () => state.designs[5],
        answers: () => state.designs[5].answers.map((a) => [a.stage, a.form.free]),
        save: (patch, run = m.rec().run) => io.saveDesignDraft(ctx, { issue: 5, run, patch }),
        /** Mac で答える */
        answer(o) { const run = m.rec().run; m.save(form(o), run); const r = io.answerDesign(ctx, { issue: 5, run, seen: form(o), hosts: [], key: `mac-${run}` }); assert.equal(r.status, 200, JSON.stringify(r.body)); },
        /** Mac で設計をやめる・続きから頼む */
        step(ev) { const r = designStep(m.rec(), { at: clock.now, ...ev }); assert.ok(r.ok, r.why); state.designs = { 5: r.rec }; },
        quit: () => m.step({ type: 'quit' }),
        resume: () => m.step({ type: 'ask', epic: 5, title: '題', recs: [] }),
        /** AI が次のページを出す */
        page(draft = F.storyPage) {
            const s = designStep(m.rec(), { type: 'start', at: clock.now }).rec;
            state.designs = { 5: designStep(s, { type: 'result', run: s.run, stage: s.stage, draft, at: clock.now }).rec };
        },
        board() { io.attachDesigns(ctx.cfg, state); return { updatedAt: clock.now, items: [JSON.parse(JSON.stringify(item))], running: [], finished: [], monitorQuestions: [], deliveredAnswers: [], desk: { tasks: { issues: [] }, blocked: [] } }; },
        async send(body) {
            m.doors.push([body.door, body.use]);
            if (!m.up) throw new Error('offline');
            const want = planDoor(JSON.parse(JSON.stringify(body)));
            assert.ok(want.ok, `通さない口・項目: ${JSON.stringify(body)}`);
            let r;
            if (want.door === 'GET /board') r = { status: 200, body: m.board() };
            else if (want.door === 'POST /design/draft') r = io.saveDesignDraft(ctx, want.data);
            else if (want.door === 'POST /design/answer') r = io.answerDesign(ctx, want.data);
            else {
                let html = '';
                const res = { writeHead: (s) => { r = { status: s }; }, end: (x) => { html = x; } };
                io.handleDesignHttp({ method: 'GET' }, res, new URL(want.path, 'http://localhost'), ctx);
                return { state: 'ok', ...shapeReply(want.door, { status: r.status, type: 'text/html; charset=utf-8', body: Buffer.from(html) }) };
            }
            if (m.loseReply === want.door) { m.loseReply = null; m.up = false; throw new Error('lost'); }
            return { state: 'ok', ...shapeReply(want.door, { status: r.status, type: 'application/json', body: Buffer.from(JSON.stringify(r.body)) }) };
        },
    };
    return m;
}
function storage(map = new Map()) {
    return { map, get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => (map.has(k) ? map.get(k) : null), removeItem: (k) => { map.delete(k); }, setItem: (k, v) => { map.set(k, String(v)); } };
}
function open(mon, clock, local = storage()) {
    const element = (tag) => {
        const classes = new Set();
        const e = {
            tag, kids: [], dataset: {}, attrs: {}, on: {}, text: '', hidden: false, value: '', disabled: false, classes,
            classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
            append(...l) { e.kids.push(...l); }, replaceChildren(...l) { e.kids = l; e.text = ''; }, setAttribute(k, v) { e.attrs[k] = v; }, addEventListener(k, run) { e.on[k] = run; }, focus() {},
            querySelectorAll: () => all(e).filter((x) => ['button', 'textarea'].includes(x.tag)), get children() { return e.kids; },
            get textContent() { return e.hidden ? '' : e.text + e.kids.map((k) => k.textContent).join(''); }, set textContent(v) { e.text = String(v); e.kids = []; },
        };
        return e;
    };
    const all = (e) => e.kids.flatMap((k) => [k, ...all(k)]);
    const known = {};
    const byId = (id) => (known[id] = known[id] || element(id));
    const document = { hidden: false, addEventListener() {}, createElement: element, querySelector: () => null, getElementById: (id) => all(byId('desk')).find((x) => x.id === id) || byId(id) };
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
    let seq = 0;
    const timers = new Map();
    const hear = [];
    const told = [];
    const frame = { postMessage: (m) => told.push(JSON.parse(JSON.stringify(m))) };
    byId('relviewframe').contentWindow = frame;
    const page = vm.createContext({
        document, $: (id) => document.getElementById(id), window: { scrollTo() {}, addEventListener: (k, f) => { if (k === 'message') hear.push(f); } }, readKeys: async () => ({}), URLSearchParams, Date: Clock, console,
        setTimeout: (run) => { timers.set(++seq, run); return seq; }, clearTimeout: (n) => timers.delete(n), setInterval() {}, localStorage: local, show: () => { vm.runInContext('leaveDesk()', page); },
        crypto: { randomUUID: () => `id-${clock.now}-${++seq}` }, navigator: { clipboard: { writeText: async (x) => { page.copied = x; } } }, send: (_p, body) => mon.send(body),
    });
    byId('github').href = 'https://github.com/o/r/issues';
    vm.runInContext(`${sharedScript(limitsFrom(null))}\n${['keep.js', 'desk.js', 'design.js', 'talk.js'].map(web).join('\n')}\nstartDesk();`, page);
    const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
    const p = {
        local, told, page,
        run: async (code) => { const r = vm.runInContext(code, page); await settle(); return r; },
        text: () => byId('desk').textContent, title: () => byId('title').textContent, bar: () => byId('relviewoff').textContent,
        shown: () => byId('relview').classes.has('open'),
        find: (words) => all(byId('desk')).concat(all(byId('relviewoff'))).find((x) => x.tag === 'button' && x.textContent.includes(words)),
        press: async (words) => { const b = p.find(words); assert.ok(b, `［${words}］がある: ${p.text()}`); b.on.click(); await settle(); },
        /** 枠の中から届く知らせ */
        say: async (data, source = frame) => { for (const f of hear) f({ source, data }); await settle(); },
        later: async () => { const l = [...timers.values()]; timers.clear(); l.forEach((f) => f()); await settle(); },
        poll: () => p.run('refresh()'),
        last: (type) => told.filter((m) => m.type === type).pop(),
        ready: async () => { await p.say({ type: 'phone:frame' }); await p.say({ type: 'design:ready', rev: (mon.rec().form || { rev: 0 }).rev }); },
        write: (o) => p.say({ type: 'design:draft', patch: o }),
        sendIt: (o) => p.say({ type: 'design:send', hosts: [], seen: form(o) }),
        kept: () => [...local.map.keys()],
    };
    return p;
}
async function start(t, rec) {
    const clock = { now: START };
    const mon = monitor(t, clock, rec);
    const p = open(mon, clock);
    await p.run('enterDesk()');
    return { clock, mon, p };
}
const Q = { choices: { Q1: { choice: 0, words: '' } } };
const openPage = async (p) => { await p.press('答える'); await p.ready(); };

test('J5: 一覧の［答える］で相談のページが開き、書いて送ると、1 回だけ届いて AI の番になる', async (t) => {
    const { mon, p } = await start(t);
    assert.match(p.title(), /人間の番 1 件/);
    assert.match(p.text(), /設計の番が来ています/);
    await openPage(p);
    assert.equal(p.shown(), true);
    assert.match(p.last('phone:page').html, /ストーリー（相談のページ）/);
    await p.write({ ...Q, free: '急がない' });
    await p.later();
    assert.equal(mon.rec().form.free, '急がない', '書きかけが Mac にも写る');
    await p.sendIt({ free: '急がない' });
    assert.deepEqual([mon.answers(), mon.rec().turn], [[['story', '急がない']], 'ai']);
    assert.equal(p.shown(), false);
    assert.match(p.text(), /答えを受け取りました。AI が続きを始めます。/);
    assert.deepEqual(p.kept(), []);
    await p.press('番の一覧へ');
    assert.match(p.title(), /人間の番 0 件/);
});

test('J5: 受け入れ基準・変わる所・合格しなかったページでも、同じように答えられる', async (t) => {
    const change = { id: 'C1', target: 'A1', text: '2 人のときの動きを決める', after: '題は 1 回だけ出る', gone: '2 回めの題', earlier: F.E, why: '2 人だと 2 回出てしまう' };
    const fix = (rec, o, i) => F.work(F.ran(rec, F.bad()), 'fix', o, { 'proto.mjs': `p${i}` });
    const failed = F.ran(fix(fix(F.toRun(), {}, 1), {}, 2), F.bad());
    const pages = [F.atCriteria(), fix(F.toRun(), { changes: [change] }, 1), failed];
    assert.deepEqual(pages.map((r) => [r.turn, r.draft.kind || r.stage]), [['human', 'criteria'], ['human', 'changes'], ['human', 'failed']]);
    for (const rec of pages) {
        const { mon, p } = await start(t, rec);
        const before = mon.answers().length;
        await openPage(p);
        await p.write({ free: '言葉' });
        await p.later();
        await p.write({ free: '' });
        await p.sendIt({ choices: {} });
        assert.deepEqual([mon.answers().length, mon.rec().turn], [before + 1, 'ai'], rec.stage);
    }
});

test('J7・J8: 切れて送り、閉じて、開き直して、つなぐと、1 回だけ届く。2 度押しも 1 回', async (t) => {
    const { clock, mon, p } = await start(t);
    await openPage(p);
    mon.up = false;
    await p.write({ ...Q, free: '言葉' });
    await p.sendIt({ free: '言葉' });
    await p.sendIt({ free: '言葉' });
    assert.match(p.last('monitor:sent').message, /まだ送れていません。答えは、このスマホに残っています/);
    assert.match(p.bar(), /まだ送れていません/);
    assert.doesNotMatch(p.bar(), /GitHub/, '設計は、GitHub では答えられない');
    const again = open(mon, clock, p.local);
    mon.up = true;
    await again.run('enterDesk()');
    await again.poll();
    assert.deepEqual(mon.answers(), [['story', '言葉']]);
    assert.deepEqual(again.kept(), []);
});

test('J8: 届いたのに返事だけが来なくても、送り直しで 1 回だけ。片づいて「受け取りました」になる', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: '言葉' });
    mon.loseReply = 'POST /design/answer';
    await p.sendIt({ free: '言葉' });
    assert.equal(mon.answers().length, 1);
    assert.match(p.bar(), /まだ送れていません/);
    await p.sendIt({ free: '言葉' }); // もう一度押しても、同じ答えの送り直し。「ほかで答えずみ」にしない
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.answers(), [['story', '言葉']]);
    assert.match(p.text(), /答えを受け取りました/);
    assert.deepEqual(p.kept(), []);
});

test('D20: 回が替わったら、切れて送った前の答えを当てない。そう出て、言葉が残る', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    mon.up = false;
    await p.write({ ...Q, rows: { T1: { bad: true, words: 'ちがう' } } });
    await p.sendIt({ rows: { T1: { bad: true, words: 'ちがう' } } });
    mon.answer({ free: 'Mac の言葉' });
    mon.page();
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.answers(), [['story', 'Mac の言葉']]);
    assert.equal((mon.rec().form || { rows: {} }).rows.T1, undefined, '新しいページに、前の答えを入れない');
    assert.equal(p.shown(), false);
    assert.match(p.text(), /ページが新しくなりました[\s\S]*送っていません[\s\S]*ちがう/);
    await p.press('言葉を写す');
    assert.equal(p.page.copied, 'ちがう');
    await p.press('新しいページを開く');
    await p.ready();
    await p.write(Q);
    await p.sendIt({});
    assert.equal(mon.answers().length, 2);
    assert.deepEqual(p.kept(), ['autopilot:design:5'], '消すまで、残した言葉は消えない');
    await p.press('番の一覧へ');
    assert.match(p.text(), /ほかで答えずみです[\s\S]*ちがう/, '前のページの言葉は、次のページに答えても、書き足しにしない');
    assert.doesNotMatch(p.text(), /書き足した/);
});

test('D17: 板が古いうちに、Mac で先に答えられていたら、「ほかで答えずみ」と出て、言葉が残る', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: 'iPhone の言葉' });
    await p.later();
    mon.answer({ free: 'Mac の言葉' });
    await p.sendIt({ free: 'iPhone の言葉' });
    assert.deepEqual(mon.answers(), [['story', 'Mac の言葉']]);
    assert.match(p.text(), /ほかで答えずみです。この答えは送っていません。書いた言葉は、下に残しました。[\s\S]*iPhone の言葉/);
    assert.match(p.find('言葉を写す').textContent, /写す/);
});

test('J7: 答えを送っているあいだに書いた言葉は、届いたあとも、このスマホに残る', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: '言葉' });
    await p.later();
    const { send } = mon;
    mon.send = async (body) => {
        const out = await send(body);
        if (body.door === 'POST /design/answer') p.write({ free: '言葉と、書き足し' });
        return out;
    };
    await p.sendIt({ free: '言葉' });
    assert.deepEqual(mon.answers(), [['story', '言葉']]);
    assert.match(p.text(), /答えを受け取りました/);
    await p.press('番の一覧へ');
    assert.match(p.text(), /書き足した言葉は送っていません[\s\S]*言葉と、書き足し/);
    assert.doesNotMatch(p.text(), /ページが新しくなりました|ほかで答えずみ/, '新しいページはまだ無く、答えたのは自分');
    await p.press('見る');
    assert.match(p.text(), /答えは届いています。あとから書き足した言葉は、送っていません。/);
    assert.equal(p.find('ページを開く'), undefined);
    mon.page();
    await p.poll();
    assert.match(p.text(), /ページが新しくなりました。書き足した言葉は送っていません。/);
    assert.ok(p.find('新しいページを開く'));
});

const OVERS = { 答えた: ['ほかで答えずみです', (mon) => mon.answer({ free: 'Mac の言葉' })], やめた: ['もう答えを待っていません', (mon) => mon.quit()] };
for (const [what, [words, run]] of Object.entries(OVERS)) {
    for (const wrote of [true, false]) {
        test(`R21: 開いているあいだに Mac で${what}ら、そう出す。新しいページが出るまで「新しくなった」と言わない（言葉${wrote ? 'あり' : 'なし'}）`, async (t) => {
            const { mon, p } = await start(t);
            await openPage(p);
            if (wrote) {
                mon.up = false;
                await p.write({ free: 'iPhone の言葉' });
                await p.later();
            }
            run(mon);
            mon.up = true;
            await p.poll();
            assert.equal(p.shown(), false);
            assert.match(p.text(), new RegExp(`^${words}。この答えは送っていません。`));
            assert.equal(/iPhone の言葉/.test(p.text()), wrote);
            assert.equal(/設計の相談の答え/.test(p.text()), wrote, '出すものが無い枠は出さない');
            assert.equal(p.find('ページを開く'), undefined);
            await p.poll();
            assert.match(p.text(), new RegExp(`^${words}`), '読み直しても替わらない');
            if (what !== '答えた') return;
            mon.page();
            await p.poll();
            assert.match(p.text(), /^ページが新しくなりました。この答えは送っていません。/);
            await p.press('新しいページを開く');
            assert.equal(p.shown(), true);
            assert.equal(mon.answers().length, 1, '前の答えを当てない');
        });
    }
    test(`R21: 板が古いうちに、Mac で${what}あとで書いて送っても、一覧の言葉まで起きたことに合う`, async (t) => {
        const { mon, p } = await start(t);
        await openPage(p);
        run(mon);
        await p.write({ free: 'iPhone の言葉' });
        await p.sendIt({ free: 'iPhone の言葉' });
        assert.match(p.text(), new RegExp(`^${words}。この答えは送っていません。[\\s\\S]*iPhone の言葉`));
        await p.press('番の一覧へ');
        assert.match(p.text(), new RegExp(`送っていない答え 1 件[\\s\\S]*${words}[\\s\\S]*iPhone の言葉`));
        assert.doesNotMatch(p.text(), /ページが新しくなりました/);
        assert.equal(mon.answers().length, what === '答えた' ? 1 : 0);
    });
}

test('R21: 届いたか分からないまま書き直した言葉は、自分の答えが届いていても「ほかで答えずみ」と言わない', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: '言葉' });
    mon.loseReply = 'POST /design/answer';
    await p.sendIt({ free: '言葉' });
    await p.write({ free: '言葉と、書き足し' });
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.answers(), [['story', '言葉']]);
    assert.match(p.text(), /^もう答えを待っていません。この答えは送っていません。[\s\S]*言葉と、書き足し/);
});

test('R21: Mac でやめた設計を、続きから頼んで同じページが出たら、そこから開ける。切れたまま開き直しても、わけは残る', async (t) => {
    const { clock, mon, p } = await start(t);
    await openPage(p);
    mon.up = false;
    await p.write({ free: 'iPhone の言葉' });
    mon.quit();
    mon.up = true;
    await p.poll();
    const again = open(mon, clock, p.local);
    await again.run('enterDesk()');
    assert.match(again.text(), /もう答えを待っていません/);
    mon.resume();
    await again.poll();
    assert.match(again.text(), /同じページが、また出ています[\s\S]*iPhone の言葉/);
    await again.press('見る');
    await again.press('ページを開く');
    assert.equal(again.shown(), true);
});

/** 言葉を残したまま Mac でやめ、続きから頼んで出た同じページを開き直す */
async function openAgain(t) {
    const { mon, p } = await start(t);
    await openPage(p);
    mon.up = false;
    await p.write({ free: 'iPhone の言葉' });
    mon.quit();
    mon.up = true;
    await p.poll();
    mon.resume();
    await p.poll();
    await p.press('ページを開く');
    await p.ready();
    return { mon, p };
}
test('R21: また出た同じページに自分で答えたら、残した言葉を「ほかで答えずみ」と言わない。送った言葉は残さない', async (t) => {
    const same = await openAgain(t);
    await same.p.write({ ...Q, free: 'iPhone の言葉' });
    await same.p.sendIt({ free: 'iPhone の言葉' });
    assert.deepEqual(same.mon.answers(), [['story', 'iPhone の言葉']]);
    await same.p.press('番の一覧へ');
    assert.doesNotMatch(same.p.text(), /送っていない答え|iPhone の言葉/);
    const other = await openAgain(t);
    await other.p.write({ ...Q, free: '別の言葉' });
    await other.p.sendIt({ free: '別の言葉' });
    await other.p.press('番の一覧へ');
    assert.match(other.p.text(), /もう答えを待っていません[\s\S]*iPhone の言葉/);
    assert.doesNotMatch(other.p.text(), /ほかで答えずみ/);
});

test('R21: 返事だけが来なかった答えを［書き直す］で開いて、もう届いていたら、「ほかで答えずみ」「送っていません」と言わない', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: '言葉' });
    mon.loseReply = 'POST /design/answer';
    await p.sendIt({ free: '言葉' });
    await p.run('closeDesign(); openList()');
    await p.press('見る');
    mon.up = true;
    await p.press('書き直す');
    assert.deepEqual(mon.answers(), [['story', '言葉']]);
    assert.match(p.text(), /^もう答えを待っていません。前に送った答えは、届いていることがあります。/);
    assert.doesNotMatch(p.text(), /ほかで答えずみ|送っていません/);
    mon.page();
    await p.poll();
    await p.press('新しいページを開く');
    await p.ready();
    mon.answer({ free: 'Mac の言葉' });
    await p.poll();
    assert.match(p.text(), /^ほかで答えずみです。この答えは送っていません。/, '次のページには引きつがない');
});

test('J7: 答えを送っているあいだに書いた言葉は、送った答えが断られても消えない', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: '言葉' });
    await p.later();
    const real = mon.send;
    let go;
    mon.send = async (b) => { if (b.door === 'POST /design/answer') await new Promise((ok) => { go = ok; }); return real(b); };
    await p.sendIt({ free: '言葉' });
    mon.save({ free: 'Mac の言葉' });
    await p.write({ free: '言葉と、書き足し' });
    go();
    await p.poll();
    assert.match(p.last('monitor:sent').message, /別の画面で書きかえられていた/);
    const after = p.told.slice(p.told.indexOf(p.last('monitor:sent')));
    assert.equal(after.find((m) => m.type === 'monitor:pending').patch.free, '言葉と、書き足し', '出し直した書きかけの上に、書いた言葉を戻す');
    await p.later();
    assert.equal(mon.rec().form.free, '言葉と、書き足し');
    assert.equal(mon.answers().length, 0);
});

test('D20: 板が古いうちに書いた言葉も、次のページに入れない。このスマホにだけ残す', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    mon.answer({ free: 'Mac の言葉' });
    mon.page();
    await p.write({ rows: { T1: { bad: true, words: 'ちがう' } } });
    await p.later();
    await p.poll();
    assert.deepEqual((mon.rec().form || { rows: {} }).rows, {});
    assert.match(p.text(), /ページが新しくなりました[\s\S]*ちがう/);
});

test('何も書かずに開いているあいだに回が替わったら、閉じて、そう出す', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    mon.answer({ free: 'もう一度' });
    mon.page();
    await p.poll();
    assert.equal(p.shown(), false);
    assert.match(p.text(), /ページが新しくなりました/);
    assert.doesNotMatch(p.text(), /書いた言葉は、下に/);
    await p.poll();
    assert.match(p.text(), /ページが新しくなりました/, '読み直しても「受け取りました」に替わらない');
    await p.press('新しいページを開く');
    assert.equal(p.shown(), true);
});

test('D27: 切れているあいだに書いた言葉が、あとから Mac で書いた新しい言葉を消さない', async (t) => {
    const { clock, mon, p } = await start(t);
    await openPage(p);
    mon.up = false;
    await p.write({ free: '古い言葉', rows: { T1: { bad: true, words: 'iPhone だけ' } } });
    clock.now += MIN;
    mon.save({ free: 'Mac の新しい言葉' });
    mon.up = true;
    await p.poll();
    assert.deepEqual([mon.rec().form.free, mon.rec().form.rows.T1.words], ['Mac の新しい言葉', 'iPhone だけ']);
    assert.equal(p.last('monitor:form').form.free, 'Mac の新しい言葉', '枠にも、新しいほうを出す');
    clock.now += MIN;
    mon.save({ free: 'もう一度 Mac' });
    await p.poll();
    assert.equal(p.last('monitor:form').form.free, 'もう一度 Mac', 'Mac で書くと、開いたままの iPhone にも出る');
});

test('送る直前に Mac で書きかえられていたら、送らずに、いまの書きかけを見せる', async (t) => {
    const { clock, mon, p } = await start(t);
    await openPage(p);
    await p.write({ ...Q, free: 'iPhone' });
    await p.later();
    clock.now += MIN;
    mon.save({ free: 'Mac' });
    await p.sendIt({ free: 'iPhone' });
    assert.equal(mon.answers().length, 0);
    const m = p.last('monitor:sent');
    assert.deepEqual([m.ok, m.form.free], [false, 'Mac']);
    assert.match(m.message, /別の画面で書きかえられていた/);
    await p.poll();
    assert.equal(mon.answers().length, 0, '断られた答えを、自動で送り直さない');
});

test('D22: 書いてから 10 分を過ぎた答えは、送ってよいかを聞く。「いいえ」なら書きかけに戻る', async (t) => {
    const { clock, mon, p } = await start(t);
    await openPage(p);
    mon.up = false;
    await p.write({ ...Q, free: '言葉' });
    await p.sendIt({ free: '言葉' });
    clock.now += 11 * MIN;
    const again = open(mon, clock, p.local);
    mon.up = true;
    await again.run('enterDesk()');
    await again.poll();
    assert.equal(mon.answers().length, 0);
    assert.match(again.text(), /送ってよいですか/);
    await again.press('見る');
    await again.press('いいえ');
    assert.equal(again.shown(), true);
    await again.poll();
    assert.equal(mon.answers().length, 0);
    await again.ready();
    await again.sendIt({ free: '言葉' });
    assert.deepEqual(mon.answers(), [['story', '言葉']]);
});

test('枠の守り: 決めた知らせだけを聞く。ほかの窓・確認の画面の絵・ホストの操作・ほかの EPIC は通さない', async (t) => {
    const { mon, p } = await start(t);
    await openPage(p);
    mon.doors.length = 0;
    for (const data of [{ type: 'phone:shot', src: '/release-check/shot?issue=5' }, { type: 'autopilot:send', round: 1, seen: {} }, { type: 'design:host', n: 1 }, { type: 'design:height', height: 9 },
        { type: 'design:draft', patch: { rows: { x: 1 } } }, { type: 'design:send', seen: {} }, { type: 'design:quit' }, null, 'x']) await p.say(data);
    await p.say({ type: 'design:send', hosts: [], seen: form() }, {});
    assert.deepEqual(mon.doors, []);
    await p.say({ type: 'design:draft', issue: 9, patch: { free: 'x' } });
    await p.later();
    assert.equal(mon.rec().form.free, 'x', '番号は枠から受け取らず、開いている EPIC に書く');
});

test('通す口: 相談の 3 つだけ。ほかの /design の口と、書いていない項目は断る', () => {
    const ok = (door, more) => planDoor({ door, ...more }).ok;
    assert.equal(ok('GET /design/page', { query: { issue: '5', run: '1', phone: '1' } }), true);
    assert.equal(ok('POST /design/draft', { data: { issue: 5, run: 1, patch: {}, ages: {} } }), true);
    assert.equal(ok('POST /design/answer', { data: { issue: 5, run: 1, seen: {}, hosts: [], key: 'k' } }), true);
    for (const p of ['ask', 'back', 'quit', 'seen', 'withdraw', 'host']) assert.equal(ok(`POST /design/${p}`, { data: { issue: 5 } }), false, p);
    assert.equal(ok('POST /design-order/sync', { data: {} }), false);
    assert.equal(ok('POST /design/answer', { data: { issue: 5, force: true } }), false);
    assert.equal(ok('GET /design/page', { query: { issue: '5', path: 'x' } }), false);
});

test('返す項目: 書きかけは、相談の口とページの出ている設計だけ。止まった理由・これまでの答えは渡さない', () => {
    const f = { run: 1, rev: 2, rows: {}, choices: {}, free: 'x', next: 'again', later: 'x' };
    const json = (door, body) => shapeReply(door, { status: 200, type: 'application/json', body: Buffer.from(JSON.stringify(body)) }).data;
    assert.deepEqual(json('POST /design/draft', { ok: true, form: f, late: true, other: 1 }), { ok: true, form: { run: 1, rev: 2, rows: {}, choices: {}, free: 'x', next: 'again' }, late: true });
    assert.deepEqual(json('POST /answer', { ok: true, form: f, late: true }), { ok: true });
    const host = { n: 1, state: 'waiting', what: 'a', why: 'b', check: 'c', text: '', dir: '/root/x', sha256: 'f', doc: 'd' };
    const d = (page) => json('GET /board', { items: [{ issue: 5, design: { turn: 'human', page, run: 1, note: '/root/x', history: ['x'], form: f, hosts: [host] } }] }).items[0].design;
    assert.deepEqual(d(true), { turn: 'human', page: true, run: 1, form: { run: 1, rev: 2, rows: {}, choices: {}, free: 'x', next: 'again' }, hosts: [{ n: 1, state: 'waiting', what: 'a', why: 'b', check: 'c', text: '' }] });
    assert.deepEqual(d(false), { turn: 'human', page: false, run: 1 });
});

test('iPhone の相談のページ: 見本に［大きくする］、段とここまでの答え。ホストの手順は「Mac でします」。Mac のページは変わらない', () => {
    const o = { page: F.criteriaPage, form: { run: 1, rev: 0, rows: {}, choices: {}, free: '', next: 'again' }, repo: 'o/r', hosts: [{ n: 1, state: 'waiting', what: 'a', why: 'b', check: 'c', text: '' }] };
    const phone = { stages: [{ key: 'story', label: 'ストーリー', state: 'done' }, { key: 'criteria', label: '見本と基準', state: 'now' }], history: [{ label: 'ストーリー', lines: ['違う所は<b>無し'] }] };
    const [mac, h] = [renderDesignPage(o), renderDesignPage({ ...o, phone })];
    assert.match(h, /<html lang="ja" data-phone/);
    assert.match(h, /✓ ストーリー[\s\S]*aria-current="step"[^>]*>見本と基準[\s\S]*data-big[\s\S]*大きくする[\s\S]*Mac でします[\s\S]*ここまでの答え[\s\S]*違う所は&lt;b&gt;無し/);
    assert.doesNotMatch(h.split('<script>')[0], /手順を見る</);
    assert.doesNotMatch(mac.slice(0, mac.indexOf('<style>')) + mac.slice(mac.indexOf('</style>')).split('<script>')[0], /data-phone|data-big|Mac でします|ここまでの答え/);
    assert.match(mac, /手順を見る/);
    assert.doesNotThrow(() => new vm.Script(scriptOf(h)));
});
