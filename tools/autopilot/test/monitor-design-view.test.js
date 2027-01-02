'use strict';
/** monitor-design-view.test.js — 作業机の「設計中」の枠と［設計を頼む］の描画（#6126・EPIC #6012 の G1・G3・G4・D27・D29）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');
const { designStep, designView } = require('../src/design');

const script = scriptOf(MONITOR_HTML);
function page(reply) {
    const els = {};
    const posts = [];
    const toasts = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false,
        attrs: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {},
        getComputedStyle: () => ({ getPropertyValue: () => '2s' }),
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null,
            visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: () => null, setItem() {} },
        navigator: {}, location: { hash: '' }, fetch: async () => { throw new Error('offline'); }, posts, toasts, reply: reply || (() => ({ ok: true })),
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\ntoast = (m) => { toasts.push(m); }; refresh = async () => {}; opPost = async (path, body) => { posts.push([path, JSON.parse(JSON.stringify(body))]); return reply(body); };'
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); }, ask: askDesign, askSeen: askDesignSeen, cancel: cancelDesignAsk };', ctx);
    const plain = () => JSON.parse(JSON.stringify(posts));
    return { ...ctx.api, html: () => el('inbox-wait').innerHTML, posts: plain, toasts, el };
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
    assert.ok(!/<button|<textarea/.test(card), '押せるのに届かないボタンを置かない');
    assert.ok(p.html().indexOf('design-card') < p.html().indexOf('"design-queue"'));
});

test('済んだ段には ✓、いまの段には aria-current を付ける（色だけで伝えない）', () => {
    const p = page();
    p.render(board([epic(3, { design: view({ ...working(), stage: 'verify' }) })]));
    const card = part(p.html(), 'design-card');
    assert.match(card, /✓ ストーリー[\s\S]*✓ 見本と基準/);
    assert.match(card, /aria-current="step"[^>]*>検証/);
});

test('人間の番では案を読める。文はエスケープし、まだ送れないことを書く。送るボタンは置かない', () => {
    const p = page();
    p.render(board([epic(3, { design: view(human()) })]));
    const card = part(p.html(), 'design-card');
    assert.match(card, /人間の番[\s\S]*まとめの文[\s\S]*T1[\s\S]*&lt;b&gt;便り[\s\S]*前の決め[\s\S]*Q1[\s\S]*だれに見せますか[\s\S]*生徒にも（おすすめ）/);
    assert.match(card, /ここから答えを送ることは、まだできません/);
    assert.ok(!/<button|<textarea/.test(card));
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
