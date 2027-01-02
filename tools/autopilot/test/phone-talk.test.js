'use strict';
/** iPhone で新しいアイデアを話し、作るところまで進める（#6298・EPIC #6007 の J5・J7〜J9）。受け口は本物の talk-io.js・talk-make.js を使い、GitHub と AI だけを差し替える。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { sharedScript } = require('../phone-gate/turns');
const { planDoor, shapeReply } = require('../phone-gate/allow');
const { limitsFrom } = require('../phone-gate/rules');
const io = require('../src/talk-io');
const T = require('../src/talk');
const { makeTalk } = require('../src/talk-make');

const MIN = 60_000;
const START = Date.parse('2027-01-02T03:00:00Z');
const web = (f) => fs.readFileSync(path.join(__dirname, '../phone-gate/web', f), 'utf8');
const STORY = { who: '先生', when: '授業の終わり', what: '止まった人を見る', joy: 'すぐ声をかけられる' };
const WORDS = '授業の終わりに、だれが止まったかを見たい';

function monitor(t, clock) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-talk-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const state = { paused: false, board: { items: [] }, running: new Map(), talkStore: io.createTalkStore({ dir }) };
    const ctx = { cfg: { now: () => clock.now, repo: 'o/r', owner: 'o', project: 1, assignee: 'me', settings: {} }, state, log: () => {} };
    const made = [];
    const deps = {
        check: async (_c, text) => (m.secret && text.includes(m.secret) ? [{ words: m.secret, why: '学校の名前です', instead: 'ある学校' }] : []),
        findSimilar: async () => ({ similar: [], seen: [] }), botToken: async () => 'tok', createIssue: async (_r, x) => { made.push(x); return 70; }, listOpenIssuesByLabel: async () => [],
        putImagesOnBranch: async () => {}, deleteBranch: async () => {}, updateIssueText: async () => {}, editLabels: async () => {}, addIssue: async () => 'item', applyIntents: async () => {}, addAssignees: async () => {},
    };
    const m = {
        ctx, state, made, up: true, loseReply: null, secret: null, doors: [], raw: [],
        talks: () => state.talkStore.list(), only: () => { assert.equal(m.talks().length, 1); return m.talks()[0]; },
        op: (op, body) => io.talkOnce(ctx, op, body),
        reply(r, id = m.talks().at(-1).id) {
            const c = T.checkReply(r); assert.deepEqual(c.errors, []);
            const x = state.talkStore.get(id);
            state.talkStore.put(T.takeReply(x, { no: x.try, reply: c.reply, now: clock.now, searched: true }));
        },
        board: () => ({ updatedAt: clock.now, items: [], running: [], finished: [], monitorQuestions: [], deliveredAnswers: [], desk: { tasks: { issues: [] }, blocked: [], talks: io.deskTalks(ctx.cfg, state) } }),
        async send(body) {
            m.doors.push([body.door, body.use]);
            if (!m.up) throw new Error('offline');
            const want = planDoor(JSON.parse(JSON.stringify(body)));
            assert.ok(want.ok, `通さない口・項目: ${JSON.stringify(body)}`);
            let r;
            if (want.door === 'GET /board') r = { status: 200, body: m.board() };
            else if (want.door === 'POST /talks/make') r = await makeTalk(ctx, want.data, deps);
            else if (want.method === 'GET') {
                const res = { writeHead: (s) => { r = { status: s }; }, end: (x) => { r.body = JSON.parse(x); } };
                io.handleTalkHttp({ method: 'GET', resume() {} }, res, new URL(want.path, 'http://localhost'), ctx);
            } else r = io.talkOnce(ctx, want.path === '/talks' ? 'add' : want.path.split('/')[2], want.data);
            if (m.loseReply === want.door) { m.loseReply = null; m.up = false; throw new Error('lost'); }
            const shaped = shapeReply(want.door, { status: r.status, type: 'application/json', body: Buffer.from(JSON.stringify(r.body)) });
            m.raw.push(JSON.stringify(shaped));
            return { state: 'ok', ...shaped };
        },
    };
    return m;
}
function storage(map = new Map()) {
    return { map, get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => (map.has(k) ? map.get(k) : null), removeItem: (k) => { map.delete(k); }, setItem: (k, v) => { map.set(k, String(v)); } };
}
function open(mon, clock, local = storage()) {
    const element = (tag) => {
        const e = {
            tag, kids: [], dataset: {}, attrs: {}, on: {}, text: '', hidden: false, value: '', disabled: false, contentWindow: { postMessage() {} }, classList: { add() {}, remove() {} },
            append(...l) { e.kids.push(...l); }, replaceChildren(...l) { e.kids = l; e.text = ''; }, setAttribute(k, v) { e.attrs[k] = v; }, addEventListener(k, run) { e.on[k] = run; }, focus() {},
            querySelectorAll: () => all(e).filter((x) => ['button', 'textarea'].includes(x.tag)), get children() { return e.kids; },
            get textContent() { return e.hidden ? '' : e.text + e.kids.map((k) => k.textContent).join(''); }, set textContent(v) { e.text = String(v); e.kids = []; },
        };
        return e;
    };
    const all = (e) => (e.hidden ? [] : e.kids.flatMap((k) => (k.hidden ? [] : [k, ...all(k)])));
    const known = {};
    const byId = (id) => (known[id] = known[id] || element(id));
    const document = { hidden: false, addEventListener() {}, createElement: element, querySelector: () => null, getElementById: (id) => all(byId('desk')).find((x) => x.id === id) || byId(id) };
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
    let seq = 0;
    const timers = new Map();
    const page = vm.createContext({
        document, $: (id) => document.getElementById(id), window: { scrollTo() {}, addEventListener() {} }, readKeys: async () => ({}), URLSearchParams, Date: Clock, console,
        setTimeout: (run) => { timers.set(++seq, run); return seq; }, clearTimeout: (n) => timers.delete(n), setInterval() {}, localStorage: local, show: () => { vm.runInContext('leaveDesk()', page); },
        crypto: { randomUUID: () => `id-${clock.now}-${++seq}` }, navigator: { clipboard: { writeText: async (x) => { page.copied = x; } } }, send: (_p, body) => mon.send(body),
    });
    byId('github').href = 'https://github.com/o/r/issues?q=x';
    vm.runInContext(`${sharedScript(limitsFrom(null))}\n${['keep.js', 'desk.js', 'design.js', 'talk.js'].map(web).join('\n')}\nstartDesk();`, page);
    const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((ok) => setImmediate(ok)); };
    const desk = () => all(byId('desk'));
    const p = {
        local, page, text: () => byId('desk').textContent, title: () => byId('title').textContent,
        run: async (code) => { const r = vm.runInContext(code, page); await settle(); return r; },
        box: (id) => desk().find((x) => ['textarea', 'input'].includes(x.tag) && x.dataset.field === id),
        write: async (id, words) => { const b = p.box(id); assert.ok(b, `欄 ${id} がある: ${p.text()}`); b.value = words; b.on.input(); await settle(); },
        find: (words) => { const l = desk().filter((x) => x.tag === 'button'); return l.find((x) => x.textContent === words) || l.find((x) => x.textContent.includes(words)); },
        press: async (words) => { const b = p.find(words); assert.ok(b, `［${words}］がある: ${p.text()}`); assert.ok(!b.disabled, `［${words}］を押せる: ${p.text()}`); b.on.click(); await settle(); },
        later: async () => { const l = [...timers.values()]; timers.clear(); l.forEach((f) => f()); await settle(); },
        poll: () => p.run('refresh()'), kept: () => [...local.map.keys()],
    };
    return p;
}
async function start(t) {
    const clock = { now: START };
    const mon = monitor(t, clock);
    const p = open(mon, clock);
    await p.run('enterDesk()');
    return { clock, mon, p };
}
const tell = async (p, words = WORDS) => { await p.write('idea', words); await p.press('AI に渡す'); };
const small = (o = {}) => ({ kind: 'small', title: '止まった人を見る', fields: STORY, ...o });

test('J5: 欄に書いて渡す → 聞き返しに答える → 公開される文を見る → 作る、が iPhone だけで通り、1 つだけできる', async (t) => {
    const { mon, p } = await start(t);
    assert.match(p.text(), /新しいアイデアを話す[\s\S]*スマホでは出さないもの/);
    assert.equal(p.find('AI に渡す').disabled, true, '書くまで押せない');
    await tell(p);
    assert.equal(mon.only().text, WORDS);
    assert.match(p.text(), /AI が、行き先と[\s\S]*ごろまでに読み終わります/);
    assert.deepEqual(p.kept(), []);
    mon.reply({ kind: 'which', ask: 'どの画面のことですか' });
    await p.press('番の一覧へ');
    assert.match(p.title(), /1 件/);
    await p.press('答える');
    await p.write('answer', 'クラス管理の画面');
    await p.press('答えを渡す');
    assert.equal(mon.only().answers[0].text, 'クラス管理の画面');
    mon.reply(small({ fields: { ...STORY, joy: null } }));
    await p.poll();
    assert.match(p.text(), /小さなタスク[\s\S]*GitHub に出る文（公開されます）[\s\S]*授業の終わりに、だれが止まったかを見たい/);
    assert.equal(p.find('小さなタスクにして、作ってもらう').disabled, true);
    await p.write('joy', 'すぐ声をかけられる');
    assert.match(p.text(), /feat: 止まった人を見る[\s\S]*うれしいこと[\s\S]*すぐ声をかけられる/);
    await p.press('小さなタスクにして、作ってもらう');
    assert.equal(mon.made.length, 1);
    assert.match(mon.made[0].body, /すぐ声をかけられる/);
    assert.match(p.text(), /#70（小さなタスク）を作りました/);
    assert.deepEqual(p.kept(), []);
});

test('J7・J8: 切れて渡し、閉じて、開き直して、つなぐと、1 回だけ届く。10 分を過ぎたら、渡す前に聞く', async (t) => {
    const { clock, mon, p } = await start(t);
    mon.up = false;
    await p.poll();
    await tell(p);
    assert.match(p.text(), /まだ渡せていません。言葉は、このスマホに残っています/);
    let again = open(mon, clock, p.local);
    clock.now += 11 * MIN;
    mon.up = true;
    await again.run('enterDesk()');
    assert.equal(mon.talks().length, 0);
    assert.match(again.text(), /に書いたアイデアが、まだ渡せていません。渡してよいですか/);
    await again.press('渡す');
    assert.equal(mon.only().text, WORDS);
    assert.deepEqual(again.kept(), []);
});

test('J8: 届いたのに返事だけが来なくても、話は 1 つ、答えも 1 つ、Issue も 1 つ', async (t) => {
    const { mon, p } = await start(t);
    mon.loseReply = 'POST /talks';
    await tell(p);
    assert.equal(mon.talks().length, 1);
    mon.up = true;
    await p.poll();
    mon.only();
    assert.deepEqual(p.kept(), []);
    mon.reply({ kind: 'which', ask: 'どの画面のことですか' });
    await p.run(`openTalk('${mon.only().id}')`);
    await p.write('answer', '答え');
    mon.loseReply = 'POST /talks/answer';
    await p.press('答えを渡す');
    assert.match(p.text(), /まだ渡せていません/);
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.only().answers.map((a) => a.text), ['答え']);
    assert.deepEqual(p.kept(), []);
    mon.reply(small());
    await p.poll();
    mon.loseReply = 'POST /talks/make';
    await p.press('作ってもらう');
    assert.match(p.text(), /返事がありません/);
    mon.up = true;
    await p.poll();
    assert.equal(mon.made.length, 1);
    assert.match(p.text(), /#70（小さなタスク）を作りました/);
});

test('切れて渡したアイデアは、つながると自分で届き、そう出る。断られたら、言葉が欄に戻る', async (t) => {
    const { mon, p } = await start(t);
    mon.up = false;
    await p.poll();
    await tell(p);
    mon.up = true;
    await p.poll();
    assert.equal(mon.only().text, WORDS);
    assert.match(p.text(), /渡しました。AI が読み終わると、上の一覧に出ます/);
    const real = mon.send;
    mon.send = async (b) => (b.door === 'POST /talks' ? { state: 'ok', status: 500, data: { message: '保存できなかったので、渡せませんでした。' } } : real(b));
    await tell(p, '2 つめ');
    assert.equal(p.box('idea').value, '2 つめ');
    assert.match(p.text(), /まだ渡していません。保存できなかったので/);
});

test('J8: 2 度押しても 1 回だけ。渡しているあいだは押せない', async (t) => {
    const { mon, p } = await start(t);
    await p.write('idea', WORDS);
    const b = p.find('AI に渡す');
    b.on.click(); b.on.click();
    await p.poll();
    mon.only();
});

test('J9: Mac でも同じ話を開いているとき、新しいほうが両方に出る。古い書きかけで、新しいものを消さない', async (t) => {
    const { clock, mon, p } = await start(t);
    await tell(p);
    mon.reply(small());
    const { id } = mon.only();
    await p.poll();
    await p.write('who', 'iPhone の言葉');
    await p.later();
    assert.equal(mon.only().fields.who, 'iPhone の言葉');
    mon.op('draft', { id, fields: { who: 'Mac の言葉' } });
    await p.poll();
    assert.equal(p.box('who').value, 'Mac の言葉');
    mon.up = false;
    await p.write('who', '古い書きかけ');
    await p.write('joy', '切れて書いた');
    clock.now += MIN;
    mon.op('draft', { id, fields: { who: 'あとから Mac で' } });
    mon.up = true;
    await p.poll();
    assert.deepEqual([mon.only().fields.who, mon.only().fields.joy], ['あとから Mac で', '切れて書いた']);
    assert.equal(p.box('who').value, 'あとから Mac で');
});

test('送っているあいだに書き足した言葉は、残る', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply(small());
    await p.poll();
    const real = mon.send;
    await p.write('who', '先');
    mon.send = async (b) => { const r = await real(b); if (b.door === 'POST /talks/draft') { mon.send = real; const x = p.box('who'); x.value = '先とあと'; x.on.input(); } return r; };
    await p.later();
    assert.equal(p.box('who').value, '先とあと');
    await p.later();
    assert.equal(mon.only().fields.who, '先とあと');
});

test('Mac で先に答えた・やめたときは、当てずに、書いた言葉を写せる', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply({ kind: 'which', ask: 'どの画面のことですか' });
    await p.poll();
    await p.write('answer', 'iPhone の答え');
    const { id } = mon.only();
    mon.up = false;
    await p.press('答えを渡す');
    mon.op('answer', { id, text: 'Mac の答え' });
    mon.reply({ kind: 'which', ask: '別のことを聞きます' });
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.only().answers.map((a) => a.text), ['Mac の答え'], '別の聞き返しに、前の答えを当てない');
    assert.match(p.text(), /渡していません/);
    mon.op('stop', { id });
    await p.poll();
    assert.match(p.text(), /やめました[\s\S]*渡していない言葉[\s\S]*iPhone の答え/);
    await p.press('言葉を写す');
    assert.equal(p.page.copied, 'iPhone の答え');
    await p.press('消す');
    assert.deepEqual(p.kept(), []);
});

test('開いていない話が Mac で終わっていたら、残した答えは一覧に出て、言葉を写せる', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply({ kind: 'which', ask: 'どの画面のことですか' });
    await p.poll();
    await p.write('answer', '書きかけ');
    await p.press('番の一覧へ');
    mon.op('stop', { id: mon.only().id });
    await p.poll();
    assert.match(p.text(), /話の様子が変わりました[\s\S]*書きかけ/);
    await p.press('見る');
    assert.match(p.text(), /渡していない言葉[\s\S]*書きかけ/);
});

test('公開しない言葉の印は、言い換えるか選ぶまで作れない。中継の口へじかに送っても作れない', async (t) => {
    const { mon, p } = await start(t);
    mon.secret = '山田中学校';
    await tell(p, '山田中学校の授業で、止まった人を見たい');
    mon.reply(small());
    await p.poll();
    await p.press('作ってもらう');
    assert.equal(mon.made.length, 0);
    assert.match(p.text(), /公開しないほうがよい言葉があります[\s\S]*山田中学校[\s\S]*学校の名前です/);
    assert.equal(p.find('作ってもらう').disabled, true);
    const x = mon.only();
    const doc = io.publicOf(x, mon.ctx.cfg, mon.state);
    const r = await mon.send({ door: 'POST /talks/make', data: { id: x.id, rev: x.rev, title: doc.title, text: doc.body }, use: 'act' });
    assert.deepEqual([r.status, mon.made.length], [400, 0]);
    await p.press('言い換える');
    assert.equal(mon.only().marks[0].to, 'ある学校');
    assert.match(p.text(), /ある学校の授業で/);
    await p.press('作ってもらう');
    assert.equal(mon.made.length, 1);
    assert.ok(!JSON.stringify(mon.made).includes('山田中学校'));
});

test('見分けの形ごとに進める: 案から選ぶ・分ける・種類を替える・まだ分からない・案を先に見る', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply({ kind: 'vague', title: '題', options: [{ title: '案 1', what: '色で見せる', kind: 'small' }, { title: '案 2', what: '音で知らせる', kind: 'epic' }] });
    await p.poll();
    await p.press('案 2');
    assert.match(p.text(), /EPIC（大きいこと）[\s\S]*教えてください/);
    await p.press('まだ分からない（設計で決める）');
    assert.equal(mon.only().unknown.length, 1);
    await p.press('種類を替える');
    await p.press('小さなタスク');
    assert.equal(mon.only().picked.kind, 'small');
    for (const [k, v] of Object.entries(STORY)) await p.write(k, v);
    await p.press('作る前に、案を見せてもらう');
    assert.equal(p.find('作ってもらう'), undefined, '案を待つあいだは、作るボタンを出さない');
    await p.press('案を見せてもらう');
    assert.match(p.text(), /AI が案を書いています/);
    await p.press('案を待たない');
    assert.ok(p.find('作ってもらう'));
});

test('2 つ以上の頼みは、分けた形を見てから分け、1 つめが開く', async (t) => {
    const { mon, p } = await start(t);
    await tell(p, '色を変えたい。音も直したい');
    const part = (text, title) => ({ text, title, kind: 'small', after: null, reply: small({ title }) });
    mon.reply({ kind: 'split', title: '2 つ', parts: [part('色を変えたい', '色'), part('音も直したい', '音')] });
    await p.poll();
    assert.match(p.text(), /分けるとこうなります[\s\S]*色[\s\S]*音/);
    await p.press('分けて、1 つずつ進める');
    assert.equal(mon.talks().length, 3);
    assert.match(p.text(), /feat: 色/);
    assert.ok(!mon.raw.some((x) => x.includes('"whole"')), '分ける前の言葉の全部は渡さない');
});

test('画像・ホストに貼る文・定期タスクの決まりは「Mac でします」。種類は iPhone で替えられる', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply({ kind: 'host' });
    await p.poll();
    assert.match(p.text(), /ホストに相談[\s\S]*Mac でします/);
    await p.press('番の一覧へ');
    assert.match(p.text(), /Mac でします/);
    await p.press('見る');
    await p.press('種類を替える');
    await p.press('定期タスク');
    assert.match(p.text(), /定期タスク[\s\S]*Mac でします/);
    assert.equal(p.box('every'), undefined);
});

test('言い直すと、言葉が一覧の欄に戻る。書きかけがあれば、うしろに足す', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply(small());
    await p.press('番の一覧へ');
    await p.write('idea', '別の書きかけ');
    await p.press('開く');
    await p.press('言い直す');
    assert.equal(mon.only().state, 'closed');
    assert.equal(p.box('idea').value, `別の書きかけ\n\n${WORDS}`);
});

test('一覧を読み直しても、書いている欄を作り直さない', async (t) => {
    const { mon, p } = await start(t);
    await p.write('idea', '途中');
    const before = p.box('idea');
    mon.op('add', { text: '別の話' });
    mon.reply({ kind: 'which', ask: 'どれ' });
    await p.poll();
    assert.match(p.title(), /1 件/);
    assert.equal(p.box('idea'), before);
    assert.equal(before.value, '途中');
});

test('足した口のほかの /talks は断る。送れる項目も、決めたものだけ', () => {
    for (const d of ['GET /talks', 'GET /talks/image', 'POST /talks/images', 'POST /talks/handed', 'POST /talks/task', 'POST /talks/remove']) assert.equal(planDoor({ door: d, ...(d.startsWith('POST') ? { data: { id: 't-1' } } : {}) }).ok, false, d);
    assert.equal(planDoor({ door: 'POST /talks', data: { text: 'a', images: [] } }).ok, false);
    assert.equal(planDoor({ door: 'POST /talks/answer', data: { id: 't-1', rev: 1, text: 'a', images: [] } }).ok, false);
});

test('返事に、手元の場所・貼る文・失敗のわけ・ほかの話の中身・AI の材料が無い', () => {
    const S = 'himitsu';
    const talk = { id: 't-1', text: 'a', error: S, paste: S, opening: { url: S }, images: [{ n: 1, type: 'png', bytes: 3, path: S }], seen: [S], searched: true, checked: S, family: [{ title: S }], split: { n: 1, of: 2, whole: S, from: S },
        near: [{ talk: 't-2', title: S, why: S, label: 'まだ' }, { issue: 5, title: '題', why: 'w', label: 'l', can: true, x: S }], reply: { kind: 'split', found: S, plan: S, targets: [1], similar: [{ why: S }], parts: [{ title: 'p', text: 'q', kind: 'small', reply: { form: 'bug', plan: S } }] }, proposal: { text: 'p', error: S }, result: { kind: 'split', talks: ['t-3'], url: S } };
    const r = shapeReply('GET /talks/one', { status: 200, type: 'application/json', body: Buffer.from(JSON.stringify({ talk, talks: [S], broken: [S] })) });
    assert.ok(!JSON.stringify(r).includes(S), JSON.stringify(r));
    assert.equal(r.data.talk.host, true);
    assert.deepEqual(r.data.talk.near.map((x) => x.issue || null), [null, 5]);
});

test('忘れさせたら、書きかけのアイデアと答えも消える', async (t) => {
    const { mon, p } = await start(t);
    await p.write('idea', '途中');
    assert.equal(p.kept().length, 1);
    mon.send = async () => ({ state: 'unknown', wipe: true });
    await p.poll();
    assert.deepEqual(p.kept(), []);
});

test('GitHub に書いているあいだに別の話を開いても、その話を「書いています」と言わず、ボタンも押せる', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply(small());
    const first = mon.only().id;
    await p.poll();
    const other = mon.op('add', { text: '別の話' }).body.talk.id;
    mon.reply(small({ title: '別の題' }), other);
    const real = mon.send;
    let end;
    mon.send = async (b) => { if (b.door === 'POST /talks/make') await new Promise((ok) => { end = ok; }); return real(b); };
    await p.press('作ってもらう');
    assert.match(p.text(), /GitHub に書いています/);
    await p.press('番の一覧へ');
    await p.run(`openTalk('${other}')`);
    assert.doesNotMatch(p.text(), /GitHub に書いています/);
    assert.match(p.text(), /feat: 別の題/);
    await p.press('やめる');
    assert.equal(mon.state.talkStore.get(other).state, 'stopped');
    await p.run(`openTalk('${first}')`);
    assert.match(p.text(), /GitHub に書いています/, '書いている話は、開き直しても押せない');
    end();
    await p.run('0');
    assert.match(p.text(), /#70（小さなタスク）を作りました/);
});

test('Issue ができたあと途中で止まった話は、iPhone に書きかけが残っていても、続きもやめるもできる。言葉は写せる', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply(small());
    await p.poll();
    mon.up = false;
    await p.write('who', '切れて書いた');
    const { id } = mon.only();
    mon.state.talkStore.put({ ...mon.state.talkStore.get(id), made: { issue: 70, kind: 'small' } });
    mon.up = true;
    await p.poll();
    assert.match(p.text(), /#70 はできましたが[\s\S]*渡していない言葉[\s\S]*切れて書いた/);
    await p.press('続きをする');
    assert.match(p.text(), /#70（小さなタスク）を作りました/);
});

/** Issue はできたが、並びに入れる所で止まった話 */
async function halfMade(t, more = { made: { issue: 70, kind: 'small' } }) {
    const s = await start(t);
    await tell(s.p);
    s.mon.reply(small({ ask: 'どの画面のことですか' }));
    const { id } = s.mon.only();
    s.mon.state.talkStore.put({ ...s.mon.state.talkStore.get(id), ...more });
    await s.p.press('番の一覧へ');
    return { ...s, id };
}

test('R19: Issue はできたのに途中で止まった話の行は、Mac と同じ意味の言葉。続きをすると、Issue は 1 つのまま並びに入る', async (t) => {
    const { mon, p } = await halfMade(t);
    assert.match(p.text(), /#70 はできましたが、途中で止まっています[\s\S]*開いて［続きをする］を押すと、並びに入ります/);
    assert.doesNotMatch(p.text(), /決める番です|AI が聞いています/);
    assert.deepEqual(Object.keys(mon.board().desk.talks[0].row).sort(), ['asks', 'host', 'late', 'made', 'ready', 'task', 'title']);
    assert.equal(mon.board().desk.talks[0].row.made, 70, '番号だけ');
    await p.press('開く');
    await p.press('続きをする');
    assert.match(p.text(), /#70（小さなタスク）を作りました/);
    assert.deepEqual([mon.made.length, mon.only().result.issue], [0, 70]);
});

test('R21: 途中で止まった話をやめると、GitHub に残るものを伝える。何も書いていない話では言わない', async (t) => {
    const one = await halfMade(t);
    await one.p.press('開く');
    await one.p.press('やめる');
    assert.match(one.p.text(), /やめました[\s\S]*#70 は GitHub に残っています。[\s\S]*#70 を GitHub で見る/);
    const two = await halfMade(t, { adding: 12 });
    await two.p.press('答える');
    await two.p.press('やめる');
    assert.match(two.p.text(), /やめました[\s\S]*#12 に足した文か、選んだ画像が、GitHub に残っているかもしれません。[\s\S]*#12 を GitHub で見る/);
    const three = await halfMade(t, {});
    await three.p.press('答える');
    await three.p.press('やめる');
    assert.match(three.p.text(), /やめました/);
    assert.doesNotMatch(three.p.text(), /GitHub に残って|GitHub で見る/);
});

test('iPhone で自分でやめた話に、書きかけが残っていても、「ほかで進んだ」と言わない', async (t) => {
    const { p } = await halfMade(t, {});
    await p.press('答える');
    await p.write('answer', '渡す前の答え');
    await p.press('やめる');
    assert.match(p.text(), /渡していない言葉[\s\S]*渡す前の答え/);
    assert.doesNotMatch(p.text(), /ほかで進/);
    await p.press('番の一覧へ');
    assert.match(p.text(), /話の様子が変わりました[\s\S]*渡す前の答え/);
    assert.doesNotMatch(p.text(), /ほかで進/);
});

test('返事だけが届かなかったあと、［書き直す］から同じ言葉をもう一度渡しても、1 つだけ', async (t) => {
    const { mon, p } = await start(t);
    mon.loseReply = 'POST /talks';
    await tell(p);
    await p.press('書き直す');
    assert.equal(p.box('idea').value, WORDS);
    mon.up = true;
    await p.press('AI に渡す');
    const { id } = mon.only();
    mon.reply({ kind: 'which', ask: 'どの画面のことですか' });
    await p.run(`openTalk('${id}')`);
    await p.write('answer', '答え');
    mon.loseReply = 'POST /talks/answer';
    await p.press('答えを渡す');
    await p.press('書き直す');
    mon.up = true;
    await p.press('答えを渡す');
    assert.deepEqual(mon.only().answers.map((a) => a.text), ['答え']);
    assert.doesNotMatch(p.text(), /渡していません/);
    assert.deepEqual(p.kept(), []);
    // 書き直しているあいだにつながり、前のが届いていたと分かったとき
    mon.reply({ kind: 'which', ask: 'だれのことですか' });
    await p.poll();
    await p.write('answer', '先生');
    mon.loseReply = 'POST /talks/answer';
    await p.press('答えを渡す');
    await p.press('書き直す');
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.only().answers.map((a) => a.text), ['答え', '先生']);
    assert.doesNotMatch(p.text(), /渡していない/);
    assert.deepEqual(p.kept(), []);
});

test('AI が種類に迷ったときは、替える先をはじめから開いておく（Mac と同じ）', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply(small({ second: 'epic' }));
    await p.poll();
    assert.match(p.text(), /とも迷いました/);
    assert.ok(p.find('EPIC（大きいこと）'));
    await p.press('替えない');
    assert.equal(p.find('EPIC（大きいこと）'), undefined);
});

test('［言い直す］の返事を待たずに一覧へ戻っても、言葉は欄に戻る', async (t) => {
    const { mon, p } = await start(t);
    await tell(p);
    mon.reply(small());
    await p.poll();
    const real = mon.send;
    let end;
    mon.send = async (b) => { if (b.door === 'POST /talks/close') await new Promise((ok) => { end = ok; }); return real(b); };
    await p.press('言い直す');
    await p.press('番の一覧へ');
    end();
    await p.run('0');
    assert.equal(mon.only().state, 'closed');
    await p.poll();
    assert.equal(p.box('idea').value, WORDS);
});
