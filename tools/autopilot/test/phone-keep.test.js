'use strict';
/** iPhone で書いた答えが、切れても・閉じても残り、つながったら 1 回だけ届く（#6129・J7〜J9・f10）。受け口は本物の置き場を使う。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { sharedScript } = require('../phone-gate/turns');
const { planDoor, shapeReply } = require('../phone-gate/allow');
const { limitsFrom } = require('../phone-gate/rules');
const { createAnswerStore, answerOnce } = require('../src/monitor-answers');

const MIN = 60_000;
const START = Date.parse('2027-01-02T03:00:00Z');
const QS = [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: '案A' }, { key: 'b', label: '案B' }] }];
const web = (f) => fs.readFileSync(path.join(__dirname, '../phone-gate/web', f), 'utf8');

/** 本物の置き場・受け口・通す口をつないだ、にせのモニター */
function monitor(clock) {
    const store = createAnswerStore({ now: () => clock.now });
    const got = [];
    const m = {
        store, got, up: true, loseReply: false, doors: [], failWith: null,
        ask: (round, issue = 5) => store.setQuestions(issue, { phase: 'implement', round, questions: QS }),
        post: (body) => answerOnce({ store, now: () => clock.now, onProceed: async (n, e, plan) => {
            if (m.failWith) return m.failWith;
            got.push([n, e.round, plan.records[0].key, plan.records[0].note]);
            return { status: 200, body: {} };
        } }, body),
        board: () => ({ updatedAt: clock.now, items: store.list().map((q) => ({ issue: q.issue, title: `題 ${q.issue}`, url: `https://github.com/o/r/issues/${q.issue}`, status: 'Blocked', hitl: q.status === 'open', labels: [], prs: [] })),
            running: [], finished: [], monitorQuestions: store.list(), deliveredAnswers: store.deliveredView(), desk: { tasks: { issues: [] }, blocked: [] } }),
        async send(body) {
            m.doors.push([body.door, body.use, Boolean(body.data && body.data.proceed)]);
            if (!m.up) throw new Error('offline');
            const want = planDoor(JSON.parse(JSON.stringify(body)));
            assert.ok(want.ok, `通さない口・項目: ${JSON.stringify(body)}`);
            const r = want.door === 'GET /board' ? { status: 200, body: m.board() } : await m.post(want.data);
            if (m.loseReply) throw new Error('lost');
            return { state: 'ok', ...shapeReply(want.door, { status: r.status, type: 'application/json', body: Buffer.from(JSON.stringify(r.body)) }) };
        },
    };
    m.ask(1);
    return m;
}
/** localStorage のまね。limit を超えると書けない */
function storage(map = new Map()) {
    return { map, full: false, get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => (map.has(k) ? map.get(k) : null), removeItem: (k) => { map.delete(k); },
        setItem(k, v) { if (this.full) throw new Error('quota'); map.set(k, String(v)); } };
}
function open(mon, clock, local = storage()) {
    const element = (tag) => {
        const e = {
            tag, kids: [], dataset: {}, attrs: {}, on: {}, text: '', hidden: false, value: '', disabled: false, contentWindow: { postMessage() {} }, classList: { add() {}, remove() {} },
            append(...l) { e.kids.push(...l); }, replaceChildren(...l) { e.kids = l; e.text = ''; }, setAttribute(k, v) { e.attrs[k] = v; }, addEventListener(t, run) { e.on[t] = run; }, focus() {},
            querySelectorAll: () => all(e).filter((x) => ['button', 'textarea'].includes(x.tag)), get children() { return e.kids; },
            get textContent() { return e.hidden ? '' : e.text + e.kids.map((k) => (k.textContent)).join(''); }, set textContent(v) { e.text = String(v); e.kids = []; },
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
    const shown = [];
    const page = vm.createContext({
        document, $: (id) => document.getElementById(id), window: { scrollTo() {}, addEventListener() {} }, readKeys: async () => ({}), URLSearchParams, Date: Clock, console,
        setTimeout: (run) => { timers.set(++seq, run); return seq; }, clearTimeout: (n) => timers.delete(n), setInterval() {}, localStorage: local, show: (s) => { shown.push(s); vm.runInContext('leaveDesk()', page); },
        crypto: { randomUUID: () => `id-${clock.now}-${++seq}` }, navigator: { clipboard: { writeText: async (t) => { page.copied = t; } } }, send: (_p, body) => mon.send(body),
    });
    byId('github').href = 'https://github.com/o/r/issues';
    vm.runInContext(`${sharedScript(limitsFrom(null))}\n${web('keep.js')}\n${web('desk.js')}\n${web('design.js')}\n${web('talk.js')}`, page);
    const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((ok) => setImmediate(ok)); };
    const t = {
        local, shown, page,
        run: async (code) => { const r = vm.runInContext(code, page); await settle(); return r; },
        text: () => byId('desk').textContent, title: () => byId('title').textContent, net: () => byId('net').textContent,
        find: (tag, words) => all(byId('desk')).find((x) => x.tag === tag && !x.hidden && (words == null || x.textContent.includes(words))),
        press: async (words) => { const b = t.find('button', words); assert.ok(b, `［${words}］がある: ${t.text()}`); assert.ok(!b.disabled, `［${words}］を押せる`); b.on.click(); await settle(); },
        type: async (words) => { const x = t.find('textarea'); x.value = words; x.on.input(); await settle(); },
        later: async () => { const l = [...timers.values()]; timers.clear(); l.forEach((f) => f()); await settle(); },
        poll: () => t.run('refresh()'),
        area: () => t.find('textarea').value,
        chosen: () => all(byId('desk')).filter((x) => x.attrs['aria-pressed'] === 'true').map((x) => x.textContent),
    };
    return t;
}
async function start(o = {}) {
    const clock = { now: START };
    const mon = monitor(clock);
    const p = open(mon, clock, o.local);
    await p.run('enterDesk()');
    return { clock, mon, p };
}
/** 質問を開いて、選んで、書く */
async function write(p, words = '急がない', pick = '案A') {
    await p.press('答える');
    if (pick) await p.press(pick);
    if (words) await p.type(words);
}

test('J7: 書いている途中で切れても、閉じて開き直しても、選んだものと言葉が残る', async () => {
    const { clock, mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.poll();
    assert.equal(p.net(), 'つながっていません');
    assert.match(p.text(), /つながっていません。書いた言葉は、このスマホに残っています。つながったら、送る前に確かめます。/);
    assert.match(p.text(), /このスマホに残しました（送ると消えます）/);
    assert.equal(p.area(), '急がない');
    const again = open(mon, clock, p.local);
    mon.up = true;
    await again.run('enterDesk()');
    await again.press('答える');
    assert.deepEqual([again.area(), again.chosen()], ['急がない', ['案A']]);
    await again.press('答えて、先へ進める');
    assert.deepEqual(mon.got, [[5, 1, 'a', '急がない']]);
    assert.equal(p.local.map.size, 0, '届いたと分かったら消す');
});

test('J7: つながっていれば、書きかけは Mac のモニターにも出る。Mac で直した新しいほうが、iPhone にも出る', async () => {
    const { clock, mon, p } = await start();
    await write(p, 'iPhone で書いた');
    await p.later();
    assert.deepEqual(mon.store.list()[0].answers.map((a) => [a.key, a.note]), [['a', 'iPhone で書いた']]);
    clock.now += MIN;
    await mon.post({ issue: 5, round: 1, proceed: false, answers: [{ q: 'q1', key: 'b', note: 'Mac で直した', age: 0 }] });
    await p.poll();
    assert.deepEqual([p.area(), p.chosen()], ['Mac で直した', ['案B']]);
});

test('J7: 送る直前に中身が違っていたら、送らずに見せる', async () => {
    const { clock, mon, p } = await start();
    await write(p, 'iPhone で書いた');
    await p.later();
    clock.now += MIN;
    await mon.post({ issue: 5, round: 1, proceed: false, answers: [{ q: 'q1', key: 'b', note: 'Mac で直した', age: 0 }] });
    await p.press('答えて、先へ進める');
    assert.equal(mon.got.length, 0);
    assert.match(p.text(), /まだ送っていません/);
    assert.equal(p.area(), 'Mac で直した');
    await p.press('答えて、先へ進める');
    assert.deepEqual(mon.got, [[5, 1, 'b', 'Mac で直した']]);
});

test('J8: 返事だけが戻らなくても、つながると「届いた」と分かり、2 回は届かない。次の質問にも当てない', async () => {
    const { mon, p } = await start();
    await write(p);
    mon.loseReply = true;
    await p.press('答えて、先へ進める');
    assert.deepEqual([p.title(), p.net()], ['#5', 'つながっていません']);
    for (const w of ['まだ送れていません。答えは、このスマホに残っています。', '送っていない答え 1 件', '案A', '急がない', 'つなぎ直して送る', 'GitHub で答える', '書き直す']) assert.ok(p.text().includes(w), w);
    mon.loseReply = false;
    mon.store.take(5);
    mon.ask(2);
    await p.poll();
    assert.equal(mon.got.length, 1);
    assert.equal(p.local.map.size, 0);
    assert.match(p.text(), /答えを受け取りました/);
    await p.press('次の番へ');
    await p.press('答える');
    assert.deepEqual([p.area(), p.chosen()], ['', []]);
});

test('J8: 続けて 2 回押しても 1 回だけ届く。切れたまま押した答えは、つながると自動で 1 回だけ届く', async () => {
    const { mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.press('答えて、先へ進める');
    await p.press('つなぎ直して送る');
    mon.up = true;
    await Promise.all([p.poll(), p.poll()]);
    await p.poll();
    assert.deepEqual(mon.got, [[5, 1, 'a', '急がない']]);
    assert.match(p.text(), /答えを受け取りました/);
});

test('J8: 切れているあいだに質問が替わったら、前の答えは当てず、言葉だけを残して選び直してもらう。送ってよいかは聞かない', async () => {
    const { clock, mon, p } = await start();
    await write(p, '既定のほうが分かりやすいです');
    mon.up = false;
    await p.press('答えて、先へ進める');
    clock.now += 60 * MIN;
    mon.store.take(5);
    mon.ask(2); // 同じ文の出し直し
    mon.up = true;
    await p.poll();
    assert.equal(mon.got.length, 0);
    assert.match(p.text(), /質問が新しくなりました。前の答えは送っていません。書いた言葉は、下に残しました。/);
    assert.ok(!p.text().includes('送ってよいですか'));
    assert.deepEqual([p.area(), p.chosen()], ['既定のほうが分かりやすいです', []]);
    await p.press('案B');
    await p.press('答えて、先へ進める');
    assert.deepEqual(mon.got, [[5, 2, 'b', '既定のほうが分かりやすいです']]);
});

test('D22〜D24: 自動の送り直しは、10 分を超えた答えだけ聞く。［いいえ］なら送らずに残し、もう聞かない', async () => {
    for (const [ms, asks] of [[10 * MIN, false], [10 * MIN + 1, true]]) {
        const { clock, mon, p } = await start();
        await write(p);
        mon.up = false;
        await p.press('答えて、先へ進める');
        clock.now += ms;
        mon.up = true;
        await p.poll();
        assert.equal(mon.got.length, asks ? 0 : 1, `${ms}`);
        if (!asks) continue;
        assert.match(p.text(), /送ってよいですか/);
        await p.press('いいえ');
        for (let i = 0; i < 3; i++) await p.poll();
        assert.equal(mon.got.length, 0);
        assert.equal(p.area(), '急がない', '書きかけに戻る');
        assert.ok(!p.text().includes('送ってよいですか'));
        await p.press('答えて、先へ進める');
        assert.equal(mon.got.length, 1, '人間が押したら、聞かずに送る（D23）');
    }
    const { clock, mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.press('答えて、先へ進める');
    clock.now += 30 * MIN;
    mon.up = true;
    await p.poll();
    await p.press('送る');
    assert.equal(mon.got.length, 1);
});

test('D17: ほかで答えずみなら、そう出して言葉を残す。写せる・消せる。言葉が無ければ、手元からも消す', async () => {
    const { mon, p } = await start();
    await write(p, '残したい言葉');
    mon.up = false;
    await p.press('答えて、先へ進める');
    await mon.post({ issue: 5, round: 1, id: 'mac', proceed: true, answers: [{ q: 'q1', key: 'b', note: 'Mac で答えた' }] });
    mon.up = true;
    await p.poll();
    assert.deepEqual(mon.got, [[5, 1, 'b', 'Mac で答えた']]);
    assert.match(p.text(), /ほかで答えずみです/);
    await p.press('言葉を写す');
    assert.equal(p.page.copied, '残したい言葉');
    await p.press('番の一覧へ');
    assert.match(p.text(), /ほかで答えずみです/, '消すまで、一覧から開ける');
    await p.press('見る');
    await p.press('消す');
    assert.equal(p.local.map.size, 0);

    const two = await start();
    await write(two.p, '');
    two.mon.up = false;
    await two.p.press('答えて、先へ進める');
    await two.mon.post({ issue: 5, round: 1, id: 'mac', proceed: true, answers: [{ q: 'q1', key: 'b', note: null }] });
    two.mon.up = true;
    await two.p.poll();
    assert.match(two.p.text(), /ほかで答えずみです/);
    assert.equal(two.p.local.map.size, 0);
});

test('D17: worker が答えを取り出したあとでも、「ほかで答えずみ」と、もう待っていないだけの質問を言い分ける', async () => {
    for (const [how, words] of [['answer', 'ほかで答えずみです'], ['close', 'もう答えを待っていません']]) {
        const { mon, p } = await start();
        await write(p);
        mon.up = false;
        await p.poll();
        if (how === 'answer') await mon.post({ issue: 5, round: 1, proceed: true, answers: [{ q: 'q1', key: 'b' }] });
        mon.store.take(5);
        mon.up = true;
        await p.poll();
        assert.ok(p.text().includes(words), `${how}: ${p.text()}`);
        assert.ok(p.text().includes('急がない'));
    }
});

test('J9: 一覧を見ている途中で切れたら、何時何分の様子かを出して、一覧を残す。切れたまま開いたら、前の画面は出さない（D28・D30）', async () => {
    const { clock, mon, p } = await start();
    mon.up = false;
    await p.poll();
    const d = new Date(START);
    const at = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    assert.ok(p.text().includes(`Mac につながりません。見えているのは ${at} の様子です。GitHub でなら、いま答えられます。`), p.text());
    assert.ok(p.find('button', '答える'), '一覧はそのまま');
    assert.equal(await p.run('keepDesk()'), true, 'ほかのアプリから戻っても残る');
    await write(p);
    const saved = JSON.stringify([...p.local.map]);
    for (const w of ['どちら', '題 5', '案A']) assert.ok(!saved.includes(w), `画面の中身（${w}）は残さない`);
    const again = open(mon, clock, p.local);
    assert.equal(await again.run('keepDesk()'), false);
    assert.equal(await again.run('unsentWords()'), '書きかけの答えが 1 件、このスマホに残っています。つながると出ます。');
});

test('D29・D31: 忘れさせた iPhone の書きかけは、次につながったときに消す。期限が切れただけなら残す', async () => {
    const { mon, p } = await start();
    await write(p);
    mon.send = async () => ({ state: 'unknown' });
    await p.poll();
    assert.deepEqual([p.shown, p.local.map.size], [['unknown'], 1]);
    const q = open(mon, { now: START }, p.local);
    mon.send = async () => ({ state: 'unknown', wipe: true });
    await q.run('enterDesk()');
    assert.equal(q.local.map.size, 0);
});

test('このスマホに残せないときは、そう知らせる。書いている途中の画面は消さない', async () => {
    const local = storage();
    const { mon, p } = await start({ local });
    local.full = true;
    await write(p);
    assert.match(p.text(), /このスマホに残せません。閉じると消えます/);
    await p.press('答えて、先へ進める');
    assert.equal(mon.got.length, 1);
});

test('GitHub に書けなかったときは、届かなかったと出し、勝手に送り直さない。壊れた残り方・ほかのキーは読まない', async () => {
    const local = storage(new Map([['autopilot:answer:9', '{"issue":9'], ['autopilot:answer:8', '[]'], ['ほか', 'x']]));
    const { mon, p } = await start({ local });
    mon.failWith = { status: 502, body: { error: 'x', message: 'GitHub に書けませんでした' } };
    await write(p);
    await p.press('答えて、先へ進める');
    assert.match(p.text(), /送れませんでした/);
    for (let i = 0; i < 3; i++) await p.poll();
    assert.equal(mon.doors.filter((x) => x[2]).length, 1);
    assert.equal(p.area(), '急がない');
});

test('自動の送り直しは、人間が使ったことにしない（D32）。10 分は、設定で変えられる', async () => {
    const { mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.press('答えて、先へ進める');
    mon.up = true;
    mon.doors.length = 0;
    await p.poll();
    assert.deepEqual(mon.doors.map((x) => x[1]).slice(0, 2), ['auto', 'auto']);
    assert.equal(limitsFrom({ askAgainMinutes: 3 }).askAgainMs, 3 * MIN);
    assert.equal(limitsFrom({ askAgainMinutes: -1 }).askAgainMs, 10 * MIN);
    assert.match(sharedScript(limitsFrom({ askAgainMinutes: 3 })), /const ASK_AGAIN_MS = 180000;/);
});

// ---- 確認の画面（#6006）の答え ----
/** 確認の受け口のまね。書きかけ・答えの決まりそのものは release-once.test.js が本物の受け口で見る */
function lookMonitor(clock) {
    const m = monitor(clock);
    m.store.take(5);
    const ask = m.send;
    Object.assign(m, { drafts: [], reviews: [], kept: null, refuse: null });
    const post = async (body) => {
        if (m.refuse) return { status: 409, body: { code: m.refuse, message: `断り: ${m.refuse}`, notNow: true, ...(m.turn ? { turn: m.turn } : {}) } };
        if (body.late) return { status: 409, body: { code: 'late', message: '時間がたった答えです', notNow: true } };
        if (!m.reviews.some((x) => x.id === body.id)) { m.reviews.push(body); m.store.markDelivered(7, `look:${body.round}`, body.id); }
        return { status: 200, body: { ok: true, issue: 7, turn: { key: 'reading', open: false } } };
    };
    m.send = async (body) => {
        if (!body.door.includes('release-check')) return ask(body);
        m.doors.push([body.door, body.use]);
        if (!m.up) throw new Error('offline');
        const want = planDoor(JSON.parse(JSON.stringify(body)));
        assert.ok(want.ok, `通さない口・項目: ${JSON.stringify(body)}`);
        if (want.door.endsWith('/page?issue=7') || want.door === 'GET /release-check/page') return { state: 'ok', status: 200, data: { html: '' } };
        if (want.door === 'POST /release-check/draft' && m.draftStatus) { m.drafts.push(want.data); return { state: 'ok', status: m.draftStatus, data: { message: '保存できませんでした。' } }; }
        const r = want.door === 'POST /release-check/draft' ? (m.drafts.push(want.data), { status: 200, body: { ok: true, ...(m.kept ? { kept: m.kept } : {}) } }) : await post(want.data);
        if (m.loseReply) throw new Error('lost');
        return { state: 'ok', ...shapeReply(want.door, { status: r.status, type: 'application/json', body: Buffer.from(JSON.stringify(r.body)) }) };
    };
    return m;
}
const SEEN = { results: { R1: { verdict: 'ng', note: '鳴らない' } }, decisions: {}, comment: '' };
async function look() {
    const clock = { now: START };
    const mon = lookMonitor(clock);
    const p = open(mon, clock);
    await p.run('enterDesk()');
    await p.run('openReleaseView(7)');
    await p.run("frameMessage({ source: document.getElementById('relviewframe').contentWindow, data: { type: 'phone:frame' } })"); // 枠の入れ物が、中身を頼む
    const tell = (m) => p.run(`releaseViewMessage({ source: document.getElementById('relviewframe').contentWindow, data: ${JSON.stringify(m)} })`);
    await tell({ type: 'autopilot:ready', round: 5, turn: { key: 'answer', open: true, tone: 'human' } });
    return { clock, mon, p, tell, draft: () => tell({ type: 'autopilot:draft', patch: { round: 5, results: { R1: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } } } }),
        press: () => tell({ type: 'autopilot:send', round: 5, seen: SEEN }) };
}

test('J7: 確認の画面の書きかけも、切れたら残り、開き直すと戻って Mac にも写る。観点の題は残さない', async () => {
    const { clock, mon, p, draft } = await look();
    mon.up = false;
    await draft();
    await p.later();
    const saved = JSON.stringify([...p.local.map]);
    assert.ok(saved.includes('鳴らない') && !saved.includes('音が鳴る'), saved);
    mon.up = true;
    clock.now += 5000;
    mon.draftStatus = 500; // 開き直したときには、まだ写せなかった
    const again = open(mon, clock, p.local);
    await again.run('enterDesk()');
    assert.match(again.text(), /書きかけの確認があります/);
    mon.draftStatus = 0;
    await again.press('見る');
    await again.run("releaseViewMessage({ source: document.getElementById('relviewframe').contentWindow, data: { type: 'autopilot:ready', round: 5, turn: { key: 'answer', open: true } } })");
    const last = mon.drafts[mon.drafts.length - 1];
    assert.deepEqual([last.results.R1.note, last.ages.R1], ['鳴らない', 5000]);
    assert.equal(p.local.map.size, 0);
});

test('J8: 確認の答えも、切れたまま押すと、つながったときに自動で 1 回だけ届く。返事だけが戻らなくても 2 回は届かない', async () => {
    for (const lost of ['up', 'loseReply']) {
        const { mon, p, draft, press } = await look();
        await draft();
        await p.later();
        mon[lost] = lost !== 'up';
        await press();
        assert.equal(p.local.map.size, 1);
        mon[lost] = lost === 'up';
        mon.doors.length = 0;
        for (let i = 0; i < 3; i++) await p.poll();
        assert.equal(mon.reviews.length, 1, lost);
        assert.equal(p.local.map.size, 0);
        assert.ok(mon.doors.filter(([d]) => d.startsWith('POST')).every(([, use]) => use === 'auto'), '人間が使ったことにしない');
    }
});

test('D22〜D25: 確認の答えも、10 分を超えたら聞く。断られたら、訳を出して送り直さない', async () => {
    const late = await look();
    late.mon.up = false;
    await late.press();
    await late.p.run('closeReleaseView(); openList()');
    late.clock.now += 11 * MIN;
    late.mon.up = true;
    for (let i = 0; i < 3; i++) await late.p.poll();
    assert.equal(late.mon.reviews.length, 0);
    assert.match(late.p.text(), /送ってよいですか/);
    await late.p.press('見る');
    assert.ok(late.p.text().includes('鳴らない'));
    await late.p.press('送る');
    assert.equal(late.mon.reviews.length, 1);
    assert.match(late.p.text(), /答えを受け取りました/);

    const no = await look();
    no.mon.up = false;
    await no.press();
    await no.p.run('closeReleaseView(); openList()');
    no.mon.up = true;
    no.mon.refuse = 'stale-round';
    for (let i = 0; i < 3; i++) await no.p.poll();
    assert.match(no.p.text(), /断り: stale-round/);
    assert.equal(no.mon.doors.filter(([d]) => d === 'POST /release-check/review').length, 2);
});

test('D24: 確認の答えの［いいえ］は、送らずに書きかけへ戻し、もう聞かない', async () => {
    const { clock, mon, p, press } = await look();
    mon.up = false;
    await press();
    await p.run('closeReleaseView(); openList()');
    clock.now += 11 * MIN;
    mon.up = true;
    await p.poll();
    await p.press('見る');
    await p.press('いいえ');
    await p.run('closeReleaseView(); openList()');
    for (let i = 0; i < 3; i++) await p.poll();
    assert.equal(mon.reviews.length, 0);
    assert.ok(!p.text().includes('送ってよいですか'));
});

test('D27: 確認の書きかけで、ほかの画面のほうが新しければ、画面を読み直して見せる', async () => {
    const { mon, p, draft } = await look();
    mon.kept = ['R1'];
    const pages = () => mon.doors.filter(([d]) => d === 'GET /release-check/page').length;
    const before = pages();
    await draft();
    await p.later();
    assert.equal(pages(), before + 1);
});

test('J7・f10: 確認の書きかけは、画面を閉じたあとでも、つながると Mac に写る。断られたものは送り続けない', async () => {
    const { mon, p, draft } = await look();
    mon.up = false;
    await draft();
    await p.later();
    await p.run('closeReleaseView(); openList()');
    mon.up = true;
    await p.poll();
    assert.equal(mon.drafts.filter((d) => d.results && d.results.R1 && d.results.R1.note === '鳴らない').length, 1);
    assert.equal(p.local.map.size, 0);
    assert.ok(mon.doors.filter(([d]) => d === 'POST /release-check/draft').slice(-1).every(([, use]) => use === 'auto'));

    const no = await look();
    no.mon.up = false;
    await no.draft();
    await no.p.later();
    await no.p.run('closeReleaseView(); openList()');
    no.mon.up = true;
    no.mon.draftStatus = 500;
    for (let i = 0; i < 3; i++) await no.p.poll();
    assert.equal(no.mon.drafts.length, 1);
    assert.match(no.p.text(), /書きかけの確認があります/);
});

test('D17: 確認の画面も、ほかで答えずみなら、そう出して、書いた言葉を写せるように残す', async () => {
    const { mon, p, press } = await look();
    mon.up = false;
    await press();
    await p.run('closeReleaseView(); openList()');
    mon.up = true;
    mon.refuse = 'ai-turn';
    mon.turn = { key: 'reading', open: false };
    for (let i = 0; i < 3; i++) await p.poll();
    assert.match(p.text(), /ほかで答えずみです/);
    await p.press('見る');
    assert.ok(p.text().includes('この答えは送っていません') && p.text().includes('鳴らない'), p.text());
    await p.press('言葉を写す');
    assert.equal(p.page.copied, '鳴らない');
    await p.press('消す');
    assert.equal(p.local.map.size, 0);
});

test('読み直しの途中で［送る］を押しても、次の読み直しで送る', async () => {
    const { clock, mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.press('答えて、先へ進める');
    clock.now += 11 * MIN;
    mon.up = true;
    await p.poll();
    assert.match(p.text(), /送ってよいですか/);
    // 先に始まっていた読み直しが、この答えを見終わったところで押した
    await p.run('globalThis.freed = null; reading = new Promise((ok) => { freed = ok; }).then(() => { reading = null; }); 0');
    await p.press('送る');
    await p.run('freed()');
    assert.equal(mon.got.length, 1);
});

test('きのう書いた答えは、日も付けて聞く', async () => {
    const { clock, mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.press('答えて、先へ進める');
    clock.now += 24 * 60 * MIN;
    mon.up = true;
    await p.poll();
    const d = new Date(START);
    assert.ok(p.text().includes(`${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:`), p.text());
});

// ---- 返事が来ないまま（#6202）。待つのをやめるまでの時間は phone-wait.test.js ----
/** 次の 1 回だけ、届いたあとの返事を止める。@returns {(r?: Error) => void} 離す */
function hold(mon, door) {
    const real = mon.send;
    let free;
    const gate = new Promise((ok) => { free = ok; });
    mon.send = async (body) => {
        if (body.door !== door) return real(body);
        mon.send = real;
        const out = await real(body);
        const e = await gate;
        if (e) throw e;
        return out;
    };
    return free;
}
const hhmm = (ms) => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

test('J9: 質問の画面でも、切れたら何時何分の様子かを出す', async () => {
    const { mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.poll();
    assert.ok(p.text().includes(`見えているのは ${hhmm(START)} の様子です。`), p.text());
});

test('送っているあいだは「送っています」と出す。待つのをやめると「まだ送れていません」と、つなぎ直す・GitHub で答えるが出る', async () => {
    const { mon, p } = await start();
    await write(p);
    assert.ok(!p.text().includes('送っています'));
    const free = hold(mon, 'POST /answer');
    await p.press('答えて、先へ進める');
    assert.match(p.text(), /送っています/);
    await p.poll();
    assert.match(p.text(), /送っています/, '読み直しても消えない');
    await p.run('0', free(new Error('timeout')));
    for (const w of ['まだ送れていません', 'つなぎ直して送る', 'GitHub で答える']) assert.ok(p.text().includes(w), w);
    await p.poll();
    assert.equal(mon.got.length, 1, '本当は届いていた答えを、もう一度は届けない');
    assert.match(p.text(), /答えを受け取りました/);
});

test('J8: 待つのをやめたあとで、daemon がまだ書いている途中でも、つながると 1 回だけ届く', async () => {
    const { mon, p } = await start();
    await write(p);
    let wrote;
    const real = mon.store.get;
    const slow = new Promise((ok) => { wrote = ok; });
    const got = [];
    const post = (body) => answerOnce({ store: mon.store, onProceed: async (n) => { got.push(n); await slow; return { status: 200, body: {} }; } }, body);
    const send = mon.send;
    let first = true;
    mon.send = async (body) => {
        if (body.door !== 'POST /answer' || !body.data.proceed) return send(body);
        const reply = post(JSON.parse(JSON.stringify(body.data)));
        if (first) { first = false; throw new Error('timeout'); } // 受けたあとで、返事が来ない
        const r = await reply;
        return { state: 'ok', status: r.status, data: r.body };
    };
    await p.press('答えて、先へ進める');
    await p.poll();
    assert.match(p.text(), /まだ送れていません/, '書いている途中は、二重に受けない');
    wrote();
    await p.poll();
    await p.poll();
    assert.equal(got.length, 1);
    assert.match(p.text(), /答えを受け取りました/);
    assert.equal(p.local.map.size, 0);
    assert.equal(mon.store.get, real);
});

test('［つなぎ直して送る］・［もう一度つなぐ］は、待つあいだ押せない形にし、だめなら戻す', async () => {
    const { mon, p } = await start();
    await write(p);
    mon.up = false;
    await p.press('答えて、先へ進める');
    const free = hold(mon, 'GET /board');
    mon.up = true;
    await p.press('つなぎ直して送る');
    assert.equal(p.find('button', '送っています…').disabled, true);
    mon.up = false;
    await p.run('0', free(new Error('timeout')));
    assert.equal(p.find('button', 'つなぎ直して送る').disabled, false);
    await p.press('番の一覧へ');
    mon.up = true;
    const again = hold(mon, 'GET /board');
    await p.press('もう一度つなぐ');
    assert.equal(p.find('button', 'つないでいます…').disabled, true);
    await p.run('0', again(new Error('timeout')));
    assert.equal(p.find('button', 'もう一度つなぐ').disabled, false);
});

test('J9: 確認の画面でも、切れたら帯の下に、いつの様子かと、つなぎ直す道・GitHub を出す。つながると消えて 1 回だけ届く', async () => {
    const { mon, p, draft, press } = await look();
    const bar = () => p.page.document.getElementById('relviewoff');
    assert.equal(bar().hidden, true);
    await draft();
    await p.later();
    mon.up = false;
    await p.poll();
    assert.ok(bar().textContent.includes(`つながっていません。見えているのは ${hhmm(START)} の様子です。`), bar().textContent);
    for (const w of ['もう一度つなぐ', 'GitHub で答える']) assert.ok(bar().textContent.includes(w), w);
    await press();
    for (const w of ['まだ送れていません', 'つなぎ直して送る', 'GitHub で答える']) assert.ok(bar().textContent.includes(w), `${w}: ${bar().textContent}`);
    mon.up = true;
    for (let i = 0; i < 3; i++) await p.poll();
    assert.equal(mon.reviews.length, 1);
    assert.equal(bar().hidden, true);
    mon.up = false;
    await p.run('closeReleaseView()');
    await p.poll();
    assert.equal(bar().hidden, true, '閉じたあとは出さない');
});

test('切れたと分かったら、残りの答えを 1 つずつ試さない（つながらない時間が、答えの数だけ延びない）', async () => {
    const { mon, p } = await start();
    mon.ask(1, 6);
    await p.poll();
    for (const n of [5, 6]) {
        await p.run(`openAsk(${n})`);
        await p.press('案A');
        mon.up = false;
        await p.press('答えて、先へ進める');
        await p.press('番の一覧へ');
        if (n === 5) { await p.run(`keepPut('answer', 5, { ...keepGet('answer', 5) }); online = true`); }
    }
    const real = mon.send;
    mon.doors.length = 0;
    mon.up = true;
    mon.send = async (body) => { if (body.door === 'POST /answer') mon.up = false; return real(body); };
    await p.poll();
    assert.equal(mon.doors.filter(([d]) => d === 'POST /answer').length, 1);
});

test('確認の画面の絵は 2 枚ずつ読む（一度に頼むと、ほかの通信が順番待ちになり、つながっているのに「返事が無い」とまちがえて絵が欠ける）。閉じたら、残りは頼まない', async () => {
    const { mon, p } = await look();
    const real = mon.send;
    const waiting = [];
    mon.send = (body) => (body.door === 'GET /release-check/shot' ? new Promise((ok) => { waiting.push(() => ok({ state: 'ok', status: 200, data: { type: 'image/png', base64: 'AA==' } })); }) : real(body));
    p.page.pics = [];
    await p.run("document.getElementById('relviewframe').contentWindow.postMessage = (m) => { if (m.type === 'phone:shot') pics.push(m.url); }");
    const want = (n) => p.run(`for (let i = 0; i < ${n}; i++) frameMessage({ source: document.getElementById('relviewframe').contentWindow, data: { type: 'phone:shot', src: '/release-check/shot?issue=7&file=' + i } }); 0`); // 終わりの 0: 絵の返事を待たない
    await want(7);
    let asked = 0;
    while (waiting.length) {
        assert.ok(waiting.length <= 2, `同時に ${waiting.length} 枚`);
        asked += 1;
        waiting.shift()();
        await p.run('0');
    }
    assert.equal(asked, 7);
    assert.deepEqual([p.page.pics.length, p.page.pics.every((u) => u.startsWith('data:image/png'))], [7, true]);
    await want(7);
    await p.run('closeReleaseView()');
    for (const free of waiting.splice(0)) free();
    await p.run('0');
    assert.equal(waiting.length, 0);
});

test('切れたまま別の確認の画面を開くと、［つなぎ直して送る］は、いま開いている画面の答えを送る', async () => {
    const { mon, p, draft, press } = await look();
    await draft();
    await p.later();
    mon.up = false;
    await press();
    await p.run("keepPut('look', 8, keepGet('look', 7)); relViewIssue = 8; tellView()");
    mon.send = () => new Promise(() => {});
    const bar = p.page.document.getElementById('relviewoff');
    bar.kids.flatMap((k) => k.kids).find((b) => b.textContent === 'つなぎ直して送る').on.click();
    assert.deepEqual([await p.run('pressed.has(7)'), await p.run('pressed.has(8)')], [false, true]);
});

test('残した確認の答えを送る途中で切れても、もう届いていた分の画面は「受け取りました」に替わる', async () => {
    const { mon, p, draft, press } = await look();
    await draft();
    await p.later();
    mon.up = false;
    await press();
    await p.run("closeReleaseView(); for (const n of [8, 9]) keepPut('look', n, { ...keepGet('look', 7), id: 'x' + n }); openLook(7)");
    assert.match(p.text(), /まだ送れていません/);
    mon.up = true;
    const real = mon.send;
    const id = await p.run("keepGet('look', 7).id");
    mon.send = async (body) => {
        if (body.door !== 'GET /board') throw new Error('offline');
        const out = await real(body);
        out.data.deliveredAnswers = [{ issue: 7, round: 5, ids: [id] }];
        return out;
    };
    await p.poll();
    assert.match(p.text(), /答えを受け取りました/);
});

test('待つボタンは、途中で失敗しても、押せる形に戻る', async () => {
    const { p } = await start();
    const b = await p.run("waitButton('', 'つなぐ', 'つないでいます…', async () => { throw new Error('x'); })");
    await assert.rejects(b.on.click());
    assert.deepEqual([b.disabled, b.textContent], [false, 'つなぐ']);
});

// ---- 届いたあとの残りの数（#6203） ----
/** 番を n 件にして、1 件目の質問に答えるところまで */
async function turns(n) {
    const s = await start();
    for (let i = 1; i < n; i++) s.mon.ask(1, 5 + i);
    await s.p.poll();
    assert.equal(s.p.title(), `人間の番 ${n} 件`);
    await write(s.p);
    return s;
}
const nextWords = (p) => p.find('button', '番').textContent;

for (const [n, words] of [[1, '番の一覧へ'], [2, '次の番へ（あと 1 件）'], [3, '次の番へ（あと 2 件）']]) {
    test(`J8: 切れて、自動の送り直しで届いたあとの残りの数は、一覧へ進んだときの件数と同じ（番 ${n} 件）`, async () => {
        const { mon, p } = await turns(n);
        mon.up = false;
        await p.press('答えて、先へ進める');
        mon.up = true;
        await p.poll();
        assert.match(p.text(), /答えを受け取りました/);
        assert.equal(nextWords(p), words);
        await p.press(words);
        assert.equal(p.title(), `人間の番 ${n - 1} 件`);
        assert.equal(mon.got.length, 1);
    });
}

test('じかに送ったときの残りの数は、板を 1 回読むだけで出る', async () => {
    const { mon, p } = await turns(3);
    mon.doors.length = 0;
    await p.press('答えて、先へ進める');
    assert.equal(nextWords(p), '次の番へ（あと 2 件）');
    assert.deepEqual(mon.doors.map((d) => d[0]), ['POST /answer', 'GET /board']);
});

test('10 秒ごとの読み直しの途中で、じかに送って届いても、答えた番を数えない', async () => {
    const { mon, p } = await turns(3);
    const free = hold(mon, 'GET /board');
    await p.run('refresh(); 0');
    await p.press('答えて、先へ進める');
    assert.equal(nextWords(p), '番の一覧へ', 'まだ読めていないあいだ');
    await p.run('0', free());
    assert.equal(nextWords(p), '次の番へ（あと 2 件）');
});

test('残した答えが 2 件とも自動で届いたら、2 件とも数えない', async () => {
    const { mon, p } = await turns(3);
    mon.up = false;
    await p.press('答えて、先へ進める');
    await p.run('openAsk(6)');
    await p.press('案B');
    await p.press('答えて、先へ進める');
    await p.run('openAsk(5)');
    mon.up = true;
    await p.poll();
    assert.equal(mon.got.length, 2);
    assert.equal(nextWords(p), '次の番へ（あと 1 件）');
});

test('一覧を見ているあいだに自動で届いたら、答えた番は、次の読み直しを待たずに一覧から消える', async () => {
    const { mon, p } = await turns(2);
    mon.up = false;
    await p.press('答えて、先へ進める');
    await p.run('openList()');
    mon.up = true;
    await p.poll();
    assert.equal(mon.got.length, 1);
    assert.equal(p.title(), '人間の番 1 件');
});

test('届いたあとの読み直しで切れたら、古い板では数えず「番の一覧へ」のままにする', async () => {
    const { mon, p } = await turns(2);
    mon.up = false;
    await p.press('答えて、先へ進める');
    mon.up = true;
    const real = mon.send;
    mon.send = async (body) => {
        const out = await real(body);
        if (body.door === 'POST /answer') mon.up = false;
        return out;
    };
    await p.poll();
    assert.match(p.text(), /答えを受け取りました/);
    assert.equal(nextWords(p), '番の一覧へ');
    assert.equal(p.net(), 'つながっていません');
});

test('確認の画面の答えが自動で届いたあとも、届いたあとの板を読む', async () => {
    const { mon, p, draft, press } = await look();
    await draft();
    mon.up = false;
    await press();
    mon.up = true;
    mon.doors.length = 0;
    await p.poll();
    assert.equal(mon.reviews.length, 1);
    const doors = mon.doors.map((d) => d[0]);
    assert.ok(doors.lastIndexOf('GET /board') > doors.indexOf('POST /release-check/review'), doors.join());
});

for (const [how, words] of [['ほかで答えずみ', /ほかで答えずみです。この答えは送っていません。/], ['質問が替わった', /質問が新しくなりました。前の答えは送っていません。/]]) {
    test(`10 秒ごとの読み直しの途中で、じかに送って「${how}」だったら、そう分かったあとの板で出す`, async () => {
        const { mon, p } = await turns(3);
        const free = hold(mon, 'GET /board');
        await p.run('refresh(); 0');
        if (how === 'ほかで答えずみ') await mon.post({ issue: 5, round: 1, id: 'mac', proceed: true, answers: [{ q: 'q1', key: 'b', note: 'Mac で答えた' }] });
        else {
            mon.store.take(5);
            mon.ask(2);
        }
        await p.press('答えて、先へ進める');
        await p.run('0', free());
        assert.match(p.text(), words);
        assert.equal(how === '質問が替わった' ? p.area() : p.find('p', '急がない').textContent, '急がない', '書いた言葉は残る');
    });
}

// ---- iPhone で質問を開いたまま、Mac で答える（#6237）。数・ボタン・送る中身は、いま出ているものと同じ ----
/** 選ぶ質問 2 つと、言葉だけの質問 1 つを開いた iPhone。mac(...) は Mac で書いて、iPhone が読み直すまで */
async function both() {
    const s = await start();
    const { clock, mon, p } = s;
    mon.store.setQuestions(5, { phase: 'implement', round: 2, questions: [QS[0], { ...QS[0], id: 'q2' }, { id: 'q3', text: 'ほかに', options: [] }] });
    await p.poll();
    await p.press('答える');
    const save = async (...answers) => {
        clock.now += MIN;
        const r = await mon.post({ issue: 5, round: 2, proceed: false, answers: answers.map(([q, key, note]) => ({ q, key, note, age: 0 })) });
        assert.equal(r.status, 200);
    };
    return {
        ...s, save, mac: async (...answers) => { await save(...answers); await p.poll(); },
        left: () => [Number((/あと (\d+) つの質問/.exec(p.text()) || [0, 0])[1]), p.find('button', '答えて、先へ進める').disabled],
        sent: () => mon.doors.filter(([door, , proceed]) => door === 'POST /answer' && proceed).length,
    };
}

test('D21: Mac で全部答えると、iPhone の「あと N つ」が消え、そのまま送れて 1 回だけ届く', async () => {
    const { mon, p, mac, left, sent } = await both();
    assert.deepEqual(left(), [3, true]);
    await mac(['q1', 'a', null], ['q2', 'b', null], ['q3', null, 'Mac の言葉']);
    assert.deepEqual([p.chosen(), left()], [['案A', '案B'], [0, false]]);
    await p.press('答えて、先へ進める');
    await p.poll();
    assert.deepEqual([mon.got, sent()], [[[5, 2, 'a', null]], 1]);
    assert.match(p.text(), /答えを受け取りました/);
});

test('D21: Mac で 1 つだけ選ぶ・言葉だけを書く・消すと、iPhone の残りの数もそのとおりに変わる', async () => {
    const { p, mac, left } = await both();
    await mac(['q1', 'a', null]);
    assert.deepEqual(left(), [2, true]);
    await mac(['q3', null, 'Mac の言葉']);
    assert.deepEqual(left(), [1, true]);
    await mac(['q3', null, null]);
    assert.deepEqual([p.chosen(), left()], [['案A'], [2, true]]);
});

test('J7: Mac で選んだ質問に、iPhone で言葉だけを足しても、Mac で選んだものは消えない', async () => {
    const { mon, p, mac, left } = await both();
    await mac(['q1', 'b', null]);
    await p.type('iPhone で足した');
    await p.later();
    assert.deepEqual(mon.store.list()[0].answers.map((a) => [a.q, a.key, a.note]), [['q1', 'b', 'iPhone で足した']]);
    assert.deepEqual([p.chosen(), left()], [['案B'], [2, true]]);
});

test('D27: 書いている途中の言葉は、Mac で書かれても消えない。まだ出ていない Mac の答えがあれば、送らずに見せる', async () => {
    const { clock, mon, p, mac, save, left, sent } = await both();
    await save(['q1', null, 'Mac が先に書いた']);
    clock.now += MIN;
    await p.type('書いている途中');
    await mac(['q2', 'a', null], ['q3', null, 'Mac の言葉']);
    assert.deepEqual([p.area(), p.chosen(), left()], ['書いている途中', ['案A'], [1, true]]);
    await p.press('案B');
    await p.later();
    assert.deepEqual(left(), [0, false]);
    await save(['q2', 'b', null]); // iPhone は、まだ読み直していない
    await p.press('答えて、先へ進める');
    assert.deepEqual([mon.got.length, sent()], [0, 1]);
    assert.match(p.text(), /まだ送っていません/);
    assert.deepEqual([p.chosen(), left()], [['案B', '案B'], [0, false]]);
    await p.press('答えて、先へ進める');
    assert.equal(mon.got.length, 1);
});
