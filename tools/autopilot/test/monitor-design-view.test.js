'use strict';
/** monitor-design-view.test.js — 作業机の「設計中」の枠と［設計を頼む］の描画（#6126・EPIC #6012 の G1・G3・G4・D27・D29。相談のページの枠は #6128 の G5・e3・D20・D35）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');
const { designStep, designView } = require('../src/design');

const script = scriptOf(MONITOR_HTML);
function page(reply) {
    const els = {};
    const frames = [];
    const posts = [];
    const toasts = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false,
        attrs: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {},
        getComputedStyle: () => ({ getPropertyValue: () => '2s' }),
        document: { getElementById: el, querySelector: () => null, querySelectorAll: (q) => (q.startsWith('iframe[data-design-frame') ? frames : []), addEventListener() {}, activeElement: null,
            visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: () => null, setItem() {} },
        navigator: {}, location: { hash: '' }, fetch: async () => { throw new Error('offline'); }, posts, toasts, reply: reply || (() => ({ ok: true })),
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\ntoast = (m) => { toasts.push(m); }; refresh = async () => {}; opPost = async (path, body) => { posts.push([path, JSON.parse(JSON.stringify(body))]); return reply(body); };'
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); }, ask: askDesign, askSeen: askDesignSeen, cancel: cancelDesignAsk, message: designMessage, sync: syncDesignPages, patch: patchKeep };', ctx);
    const plain = () => JSON.parse(JSON.stringify(posts));
    return { ...ctx.api, html: () => el('inbox-wait').innerHTML, posts: plain, toasts, el, frames };
}
const part = (html, testid) => { const i = html.indexOf(`data-testid="${testid}"`); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
const epic = (issue, o = {}) => ({ issue, title: `epic(x): 題 ${issue}`, url: `https://x/${issue}`, status: 'Backlog', kind: 'EPIC', labels: [], prs: [], agreed: false, designBlock: issue, ...o });
const board = (items) => ({ updatedAt: 1, items, running: [], monitorQuestions: [], epicGroups: [], aside: [], deskNeeds: {},
    designOrder: { view: 5, url: 'https://x/v', numbers: [3, 2, 1], at: 1, error: null, failedAt: null } });
const draft = { stage: 'story', summary: 'まとめの文', items: [{ id: 'T1', text: '先生が <b>便り</b> を出せる', earlier: '1 画面に収める（2026-12-10・#3141）' }],
    questions: [{ id: 'Q1', text: 'だれに見せますか', earlier: '無かった（探した言葉: 便り）', options: ['先生だけ', '生徒にも'], recommend: 1 }] };
const asked = () => designStep(null, { type: 'ask', epic: 3, title: '題', at: 1 }).rec;
const working = () => designStep(asked(), { type: 'start', at: 2 }).rec;
const human = () => designStep(working(), { type: 'result', run: 1, stage: 'story', draft, at: 3 }).rec;
const stopped = () => designStep(working(), { type: 'fail', run: 1, reason: '外の人の文', final: true, at: 3 }).rec;
const view = (rec, o) => designView(rec, { now: 4, staleMs: 1e6, ...o });

test('どの行にも［設計を頼む］を出し、いちばん上だけ目立つ形にする（G1・D27）', () => {
    const p = page();
    p.render(board([epic(1), epic(2), epic(3)]));
    const buttons = [...part(p.html(), 'design-queue').matchAll(/<button type="button" class="([^"]*)" data-act="design-ask" data-issue="(\d+)"/g)].map((m) => [Number(m[2]), /a-check/.test(m[1])]);
    assert.deepStrictEqual(buttons, [[3, true], [2, false], [1, false]]);
});

test('頼んだ EPIC は並びから外れ、「設計中」の枠に、番・4 つの段・いまの様子が出る（G3・G4）', () => {
    const p = page();
    p.render(board([epic(2), epic(3, { design: view(working()) })]));
    assert.ok(!part(p.html(), 'design-queue').includes('data-issue="3"'));
    const card = part(p.html(), 'design-card');
    assert.match(card, /AI の番[\s\S]*#3[\s\S]*題 3/);
    assert.deepStrictEqual([...card.matchAll(/data-stage="(\w+)" data-state="(\w+)"/g)].map((m) => m.slice(1)), [['story', 'now'], ['criteria', 'todo'], ['verify', 'todo'], ['handoff', 'todo']]);
    assert.match(card, /ストーリーの案を作っています/);
    assert.deepStrictEqual([...card.matchAll(/<button [^>]*data-act="([\w-]+)"/g)].map((m) => m[1]), ['design-quit', 'design-later'], '押せるのに届かないボタンを置かない');
    assert.ok(!card.includes('<textarea'));
    assert.ok(p.html().indexOf('design-card') < p.html().indexOf('"design-queue"'));
});

test('済んだ段には ✓、いまの段には aria-current を付ける（色だけで伝えない）', () => {
    const p = page();
    p.render(board([epic(3, { design: view({ ...working(), stage: 'verify' }) })]));
    const card = part(p.html(), 'design-card');
    assert.match(card, /✓ ストーリー[\s\S]*✓ 見本と基準/);
    assert.match(card, /aria-current="step"[^>]*>検証/);
});

test('人間の番では、相談のページを別の起源の枠で開く。モニターの HTML に案の文を混ぜない（e3）', () => {
    const p = page();
    p.render(board([epic(3, { design: view(human()) })]));
    const card = part(p.html(), 'design-card');
    assert.match(card, /人間の番[\s\S]*<iframe /);
    const frame = card.slice(card.indexOf('<iframe'), card.indexOf('</iframe>'));
    assert.match(frame, /src="\/design\/page\?issue=3&amp;run=1"/);
    assert.match(frame, / sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" /);
    for (const no of ['allow-same-origin', 'allow-top-navigation', 'allow-forms', 'allow-modals', ' allow=']) assert.ok(!frame.includes(no), no);
    assert.ok(!card.includes('便り'), '案の文は枠の中だけ');
    assert.ok(!card.includes('data-act="design-wide"'), '見本が無ければ、広げるボタンは要らない');
});

test('ここまでの答えは段ごとに並び、先を越された言葉は画面に残る。どちらもエスケープする（G6・D20）', () => {
    const p = page();
    const v = { ...view(working()), history: [{ label: 'ストーリー', lines: ['違う所は無し'] }, { label: '見本と基準', lines: ['G1 は違う: <b>x', 'ほかに: y'] }], left: 'T1「題」: <i>残る言葉' };
    p.render(board([epic(3, { design: v })]));
    const card = part(p.html(), 'design-card');
    assert.match(card, /ここまでの答え[\s\S]*ストーリー[\s\S]*違う所は無し[\s\S]*見本と基準[\s\S]*&lt;b&gt;x[\s\S]*ほかに: y/);
    assert.match(card, /data-testid="design-left"[\s\S]*次のページ[\s\S]*&lt;i&gt;残る言葉/);
    assert.ok(!card.includes('ここまで戻す'), '戻すボタンは、作る子が足す');
});

// ---- 枠とのやりとり ----
const SEEN = { rows: {}, choices: {}, free: '', next: 'again' };
async function framed(reply) {
    const p = page(reply);
    const told = [];
    const frame = { dataset: { designFrame: '3', run: '1' }, style: {}, contentWindow: { postMessage: (m) => told.push(JSON.parse(JSON.stringify(m))) } };
    p.frames.push(frame);
    p.render(board([epic(3, { design: view(human()) })]));
    const say = async (data, source = frame.contentWindow) => { p.message({ source, data }); for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
    await say({ type: 'design:ready', rev: 0 });
    return { ...p, frame, told, say };
}

test('枠からの答えは、自分の枠の・決めた形のものだけを通す。EPIC の番号は枠から決める（e3）', async () => {
    const f = await framed(() => ({ ok: true, form: null }));
    await f.say({ type: 'design:send', seen: SEEN }, {});
    await f.say({ type: 'design:send', seen: { rows: 1 } });
    await f.say({ type: 'autopilot:send', round: 1 });
    await f.say({ type: 'design:ask', issue: 2 });
    assert.deepStrictEqual(f.posts(), []);
    await f.say({ type: 'design:height', height: 500 });
    assert.strictEqual(f.frame.style.height, '500px');
    await f.say({ type: 'design:send', seen: SEEN, issue: 9 });
    const [[path, body]] = f.posts();
    assert.deepStrictEqual([path, body.issue, body.run, body.seen], ['/design/answer', 3, 1, SEEN]);
    assert.match(body.key, /^[\w-]{8,64}$/);
    assert.deepStrictEqual(f.told.at(-1), { type: 'monitor:sent', ok: true });
    assert.match(f.toasts.join(), /#3 の答えが届きました/);
});

test('送る前に書きかけを保存する。断られたら理由といまの書きかけを枠に渡し、失敗の知らせにしない（D20・D35）', async () => {
    const now = { run: 1, rev: 4, rows: {}, choices: {}, free: 'もう片方', next: 'again' };
    const f = await framed((body) => { if (body.patch) return { ok: true, form: { ...now, rev: 1 } }; throw Object.assign(new Error('別の画面で書きかえられていた'), { status: 409, body: { code: 'changed', notNow: true, form: now } }); });
    await f.say({ type: 'design:draft', patch: { free: 'a' } });
    await f.say({ type: 'design:draft', patch: { free: 'ab', rows: { T1: { bad: true, words: 'x' } } } });
    await f.say({ type: 'design:send', seen: SEEN });
    assert.deepStrictEqual(f.posts().map(([p, b]) => [p, b.patch]), [['/design/draft', { free: 'ab', rows: { T1: { bad: true, words: 'x' } }, choices: {} }], ['/design/answer', undefined]]);
    assert.deepStrictEqual(f.told.at(-1), { type: 'monitor:sent', ok: false, over: false, message: '別の画面で書きかえられていた', form: now });
    const first = f.posts().at(-1)[1].key;
    await f.say({ type: 'design:send', seen: SEEN });
    assert.strictEqual(f.posts().at(-1)[1].key, first, '同じページの送り直しは、同じ印');
});

test('書きかけを保存できないときは送らず、書いたものを持ち続けて、次に一緒に送る', async () => {
    let down = true;
    const f = await framed(() => { if (down) throw new Error('offline'); return { ok: true, form: { ...SEEN, run: 1, rev: 1 } }; });
    await f.say({ type: 'design:draft', patch: { free: 'だいじ' } });
    await f.say({ type: 'design:send', seen: SEEN });
    assert.deepStrictEqual(f.posts().map(([p]) => p), ['/design/draft']);
    assert.strictEqual(f.told.at(-1).ok, false);
    assert.match(f.told.at(-1).message, /送りませんでした/);
    down = false;
    await f.say({ type: 'design:send', seen: SEEN });
    assert.deepStrictEqual(f.posts().slice(1).map(([p, b]) => [p, b.patch && b.patch.free]), [['/design/draft', 'だいじ'], ['/design/answer', undefined]]);
});

test('もう片方の画面で書いたものは、板の読み直しでこの画面にも出る。まだ送っていない書きかけがあるあいだは上書きしない（D20）', async () => {
    const f = await framed(() => { throw new Error('offline'); });
    const form = { ...SEEN, run: 1, rev: 2, free: 'もう片方' };
    f.sync(board([epic(3, { design: { ...view(human()), form } })]));
    assert.deepStrictEqual(f.told, [{ type: 'monitor:form', form }]);
    f.sync(board([epic(3, { design: { ...view(human()), form } })]));
    assert.strictEqual(f.told.length, 1, '同じものを 2 度渡さない');
    await f.say({ type: 'design:draft', patch: { free: 'いま書いている' } });
    f.sync(board([epic(3, { design: { ...view(human()), form: { ...form, rev: 3 } } })]));
    assert.strictEqual(f.told.filter((m) => m.type === 'monitor:form').length, 1);
});

test('保存しているあいだに続きを書いていても、もう片方の画面で書いたものは、次の保存のあとに出る（D20）', async () => {
    const wait = [];
    const f = await framed(() => new Promise((r) => wait.push(r)));
    const form = (rev, free) => ({ ok: true, form: { ...SEEN, run: 1, rev, free } });
    await f.say({ type: 'design:draft', patch: { rows: { T1: { bad: true, words: 'a' } } } });
    await f.say({ type: 'design:send', seen: SEEN });
    await f.say({ type: 'design:draft', patch: { rows: { T1: { bad: true, words: 'ab' } } } });
    wait.shift()(form(2, 'もう片方')); // 番号が 2 つ進んだ = もう片方の画面が書いた
    await f.say({ type: 'design:height', height: 10 });
    assert.ok(!f.told.some((m) => m.type === 'monitor:form'), '書いている途中は上書きしない');
    wait.shift()({ ok: true }); // 答え
    await f.say({ type: 'design:height', height: 10 });
    await f.say({ type: 'design:send', seen: SEEN });
    wait.shift()(form(3, 'もう片方'));
    await f.say({ type: 'design:height', height: 10 });
    assert.strictEqual(f.told.filter((m) => m.type === 'monitor:form').at(-1).form.free, 'もう片方');
});

test('作業机を描き直しても、開いている枠を作り直さない（書いている途中の欄と、見本の動きが消えない）', () => {
    // 最小の木。patchKeep が使うものだけを持つ
    const node = (name, kids = [], keep) => {
        const n = { nodeType: 1, name, childNodes: [], dataset: keep ? { keep } : {}, attributes: [], parent: null,
            querySelector: () => { for (const k of n.childNodes) { if (k.dataset.keep) return k; const r = k.querySelector(); if (r) return r; } return null; },
            insertBefore(x, at) { if (x.parent) x.remove(); const i = at ? n.childNodes.indexOf(at) : n.childNodes.length; n.childNodes.splice(i, 0, x); x.parent = n; },
            remove() { n.parent.childNodes.splice(n.parent.childNodes.indexOf(n), 1); n.parent = null; n.removed = true; },
            setAttribute() {}, removeAttribute() {} };
        Object.defineProperty(n, 'firstChild', { get: () => n.childNodes[0] || null });
        Object.defineProperty(n, 'nextSibling', { get: () => n.parent.childNodes[n.parent.childNodes.indexOf(n) + 1] || null });
        for (const k of kids) n.insertBefore(k, null);
        return n;
    };
    const names = (n) => n.childNodes.map((k) => (k.childNodes.length ? [k.name, names(k)] : k.name));
    const p = page();
    const frame = node('frame-old', [], '3:1');
    const live = node('desk', [node('next-old'), node('card-old', [node('head-old'), frame, node('foot-old')]), node('queue-old')]);
    p.patch(live, node('desk', [node('next-new'), node('after-new'), node('card-new', [node('head-new'), node('frame-new', [], '3:1')]), node('queue-new')]));
    assert.deepStrictEqual(names(live), ['next-new', 'after-new', ['card-old', ['head-new', 'frame-old']], 'queue-new']);
    assert.ok(!frame.removed);
    p.patch(live, node('desk', [node('card-new', [node('frame-2', [], '3:2')])]));
    assert.deepStrictEqual(names(live), [['card-new', ['frame-2']]], '次の回のページは、新しい枠で開く');
});

test('「次の 1 件」・EPIC の流れ・設計中の枠が、同じ番になる（G4）', () => {
    const p = page();
    p.render(board([epic(3, { design: view(human()) })]));
    const next = p.html().slice(p.html().indexOf('data-testid="desk-next"'), p.html().indexOf('design-card'));
    assert.match(next, /data-act="design-open" data-issue="3"/);
    assert.match(next, /ストーリーの案/);
    p.render(board([epic(3, { design: view(working()) })]));
    assert.ok(!p.html().includes('data-testid="desk-next"'));
});

test('止まったら、理由と［もう一度頼む］を出す。次の 1 件にも出る', () => {
    const p = page();
    p.render(board([epic(3, { design: view(stopped()) })]));
    assert.match(part(p.html(), 'design-card'), /外の人の文[\s\S]*data-act="design-ask" data-issue="3"[\s\S]*もう一度頼む/);
    assert.match(p.html(), /data-testid="desk-next"[\s\S]*もう一度頼む/);
});

test('頼むと 1 回だけ送る', async () => {
    const p = page();
    p.render(board([epic(3)]));
    await Promise.all([p.ask(3), p.ask(3)]);
    assert.deepStrictEqual(p.posts(), [['/design/ask', { issue: 3 }]]);
    assert.match(p.toasts[0], /#3.*頼みました/);
});

test('ほかのセッションが設計中なら、だれが進めているかを行の中に出し、見たうえで頼むか、やめるかを選べる（D29）', async () => {
    const owner = 'EPIC なに待ち <まとめ役>';
    const p = page((body) => { if (body.seen === owner) return { ok: true }; throw Object.assign(new Error('ほかで設計が進んでいます'), { status: 409, body: { code: 'owner', owner } }); });
    p.render(board([epic(3), epic(2)]));
    await p.ask(3);
    const q = part(p.html(), 'design-queue');
    assert.match(q, /data-testid="design-ask-confirm"[\s\S]*&lt;まとめ役&gt;[\s\S]*data-act="design-ask-seen" data-issue="3"[\s\S]*data-act="design-ask-cancel"/);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.toasts)), [], '失敗とは言わない');
    p.cancel();
    assert.ok(!p.html().includes('design-ask-confirm'));
    await p.ask(3);
    await p.askSeen(3);
    assert.deepStrictEqual(p.posts().at(-1), ['/design/ask', { issue: 3, seen: owner }]);
    assert.ok(!p.html().includes('design-ask-confirm'));
});

/** 渡した設計（#6136） */
const handed = (at) => view({ ...working(), stage: 'handoff', turn: 'done', startedAt: null, doneAt: at, answers: [{ stage: 'story', run: 1, at: 1, next: 'agree', page: draft, form: { rows: {}, choices: { Q1: { choice: 0, words: '' } }, free: '', next: 'agree' } }] });

test('渡した日は、完了の文と EPIC へのリンクを緑の地で出し、答えは読むだけにする。ボタン・欄を置かない（G8）', () => {
    const p = page();
    p.render(board([epic(3, { agreed: true, designBlock: null, status: 'Sprint Backlog', design: handed(Date.now()) })]));
    const card = part(p.html(), 'design-card');
    assert.match(card, /渡した<\/span>/);
    assert.match(card, /class="dsg-note done"[^>]*>設計は完了しました。実装に渡しました（\d{4}-\d\d-\d\d）[\s\S]*issues\/3"[\s\S]*ここまでの答え[\s\S]*違う所は無し/);
    assert.match(card, /aria-current="step"[^>]*>autopilot に渡す/);
    assert.ok(!/<button type="button" class="vbtn|<textarea|<iframe/.test(card));
});

test('渡した次の日からは、たたんで数だけを出す。設計中のものの場所を取らない', () => {
    const p = page();
    p.render(board([epic(3, { agreed: true, designBlock: null, status: 'In Progress', design: handed(Date.parse('2026-12-01T00:00:00Z')) }), epic(2, { design: view({ ...working(), epic: 2 }) })]));
    const html = p.html();
    const fold = html.slice(html.indexOf('data-testid="design-handed"'));
    assert.match(fold, /^[^>]*><summary>渡した設計 · 1<\/summary>[\s\S]*data-issue="3"/);
    assert.ok(html.indexOf('data-testid="design-card" data-issue="2"') < html.indexOf('design-handed'));
    assert.ok(!/^[^>]* open/.test(fold));
});

test('書けずに止まったら、理由と［もう一度頼む］を出す（D40）', () => {
    const p = page();
    const rec = { ...working(), stage: 'handoff', turn: 'human', startedAt: null, stopped: { at: 1, reason: 'HTTP 502' }, handoff: { step: 'write', fails: 3, nextAt: 9 } };
    p.render(board([epic(3, { design: view(rec) })]));
    assert.match(part(p.html(), 'design-card'), /書けませんでした（3 回め）[\s\S]*HTTP 502[\s\S]*もう一度頼む/);
});

test('2 つとも人間の番なら、2 つあることと番号を出し、どのページにも番号と題を入れる（D33）', () => {
    const p = page();
    const second = { ...human(), epic: 2 };
    p.render(board([epic(3, { design: view(human()) })]));
    assert.ok(!p.html().includes('data-testid="design-both"'));
    p.render(board([epic(2, { design: view(second) }), epic(3, { design: view(human()) })]));
    assert.match(part(p.html(), 'design-both'), /相談のページが 2 つ[\s\S]*data-act="design-open" data-issue="2"[\s\S]*data-issue="3"/);
    const html = require('../src/design-page').renderDesignPage({ page: draft, form: require('../src/design-answer').emptyForm(1), repo: 'o/r', epic: { issue: 3, title: '題 <b>' } });
    assert.match(html, /#3[\s\S]*題 &lt;b&gt;/);
    assert.match(html, /#3 の続きを始めます/);
});
