'use strict';
/** monitor-design-queue-view.test.js — 作業机の「次に設計する EPIC」の描画と［同期］（#6124・EPIC #6012 の G1・G2）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { opKeyForControl } = require('../src/monitor-ops');
const { scriptOf } = require('./helpers/page-script');

const script = scriptOf(MONITOR_HTML);
const VIEW = 'https://github.com/orgs/o/projects/4/views/5';
function page() {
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
        navigator: {}, location: { hash: '' }, fetch: async () => { throw new Error('offline'); }, posts, toasts,
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); }, sync: (reply) => { toast = (m) => { toasts.push(m); }; refresh = async () => {}; opPost = async (path) => { posts.push(path); return reply || { ok: true }; }; return syncDesignQueue(null); } };', ctx);
    // 欄の中だけを取り出す（作業机のほかの行と混ざらないように）
    const queue = () => { const h = el('inbox-wait').innerHTML; const i = h.indexOf('data-testid="design-queue"'); return i < 0 ? '' : h.slice(i, h.indexOf('</section>', i)); };
    return { ...ctx.api, el, posts, toasts, queue };
}
const epic = (issue, o = {}) => ({ issue, title: `epic(x): 題 ${issue}`, url: `https://x/${issue}`, status: 'Backlog', kind: 'EPIC', labels: [], prs: [], agreed: false, designBlock: issue, ...o });
const at = new Date(2027, 0, 1, 23, 40).getTime();
const board = (items, order = {}) => ({ updatedAt: 1, items, running: [], monitorQuestions: [], epicGroups: [],
    designOrder: { view: 5, url: VIEW, numbers: [3, 2], at, error: null, failedAt: null, ...order } });
const issues = (html) => [...html.matchAll(/data-testid="design-queue-row" data-issue="(\d+)"/g)].map((m) => Number(m[1]));

test('題・番号・順番を 1 行ずつ、ビューの順に出す。どの行にも［設計を頼む］を置く（G1）', () => {
    const p = page();
    p.render(board([epic(2), epic(3), epic(1)]));
    assert.match(p.queue(), /次に設計する EPIC/);
    assert.deepStrictEqual(issues(p.queue()), [3, 2, 1]);
    assert.match(p.queue(), /題 3[\s\S]*#3[\s\S]*ビューのいちばん上[\s\S]*題 2[\s\S]*上から 2 番め[\s\S]*題 1[\s\S]*ビューに無い/);
    assert.strictEqual(p.queue().split('>設計を頼む</button>').length - 1, 3);
});

test('［同期］と、設定したビューを新しいタブで開く［GitHub で並べかえる］、読んだ時刻を出す（G2）', () => {
    const p = page();
    p.render(board([epic(2)]));
    const link = (view) => `href="${view}" target="_blank" rel="noopener"`;
    assert.ok(p.queue().includes(link(VIEW)));
    assert.match(p.queue(), /GitHub で並べかえる/);
    assert.match(p.queue(), /23:40 に読んだ順番/);
    assert.match(p.queue(), /data-act="design-sync"[^>]*data-op-key="design-order\/sync"/);
    assert.strictEqual(opKeyForControl({ opKey: 'design-order/sync' }), 'design-order/sync');
    const other = VIEW.replace('/5', '/7');
    p.render(board([epic(2)], { view: 7, url: other }));
    assert.ok(p.queue().includes(link(other)) && !p.queue().includes(VIEW + '"'));
});

test('［同期］は POST /design-order/sync を 1 回送る', async () => {
    const p = page();
    await Promise.all([p.sync(), p.sync()]);
    assert.deepStrictEqual(p.posts, ['/design-order/sync']);
});

test('読み直していないときは、読み直したと言わず、もう一度押せばよいことを伝える', async () => {
    const p = page();
    await p.sync({ ok: true, recent: false });
    await p.sync({ ok: true, recent: true });
    assert.match(p.toasts[0], /読み直しました/);
    assert.ok(!p.toasts[1].includes('読み直しました'));
    assert.match(p.toasts[1], /もう一度/);
});

test('4 件めからは、たたんで数を見せる。黙って消さない', () => {
    const p = page();
    p.render(board([1, 2, 3, 4, 5].map((n) => epic(n)), { numbers: [1, 2, 3, 4, 5] }));
    const [head, rest] = p.queue().split('<details');
    assert.deepStrictEqual(issues(head), [1, 2, 3]);
    assert.match(rest, /このあと · 2/);
    assert.deepStrictEqual(issues(rest), [4, 5]);
});

test('読めなかったとき・並びが空のとき・設計前の EPIC が無いときも、欄と入口を残して知らせる（D28・D30）', () => {
    const p = page();
    p.render(board([epic(2)], { error: 'HTTP 502 <b>', failedAt: at }));
    assert.match(p.queue(), /data-testid="design-queue-problem"[^>]*>[^<]*読めませんでした/);
    assert.ok(!p.queue().includes('<b>"'));
    p.render(board([epic(2)], { numbers: [] }));
    assert.match(p.queue(), /data-testid="design-queue-empty"/);
    p.render(board([]));
    assert.match(p.queue(), /設計を待っている EPIC はありません/);
    assert.match(p.queue(), /GitHub で並べかえる/);
});

test('板をまだ読めていないあいだは出さない。探す文字で絞っても、順番の言葉は変わらない', () => {
    const p = page();
    p.render({ ...board([]), updatedAt: null });
    assert.strictEqual(p.queue(), '');
    p.el('q').value = '題 2';
    p.render(board([epic(2), epic(3)]));
    assert.deepStrictEqual(issues(p.queue()), [2]);
    assert.match(p.queue(), /上から 2 番め/);
    // 当たった行があるのに「当たるものはありません」と言わない
    assert.ok(!p.el('inbox-wait').innerHTML.includes('当たるものはありません'));
    p.el('q').value = '無い言葉';
    p.render(board([epic(2), epic(3)]));
    assert.strictEqual(p.queue(), '');
    assert.match(p.el('inbox-wait').innerHTML, /当たるものはありません/);
});

test('設定 designView が無ければ、［同期］とリンクを出さず、そう書く', () => {
    const p = page();
    p.render({ ...board([epic(2)]), designOrder: null });
    assert.ok(!p.queue().includes('design-sync') && !p.queue().includes('GitHub で並べかえる'));
    assert.match(p.queue(), /designView/);
});

// ---- 相談中は、ストーリーの案まで（#6141） ----
const TALK = { label: 'ストーリーの案まで頼む', why: '', code: '' };
const aheadOf = (o = {}) => ({ state: 'ready', human: false, again: false, note: 'ストーリーの案ができています', ask: { label: '設計を頼む', why: 'いまの相談（#5）のあとで開けます', code: 'talk' }, ...o });

test('相談中は、ほかの行のボタンが［ストーリーの案まで頼む］になる（G3）', () => {
    const p = page();
    p.render(board([epic(2, { designAsk: TALK }), epic(3, { designAsk: TALK })]));
    assert.strictEqual(p.queue().split('>ストーリーの案まで頼む</button>').length - 1, 2);
    assert.ok(!p.queue().includes('>設計を頼む</button>'));
});

test('案を 1 つ頼んであるあいだは、ほかの行は押せない形で、理由を 1 回だけ文で出す（D42）', () => {
    const p = page();
    const slot = { ...TALK, why: '案を頼めるのは 1 つずつです。#3 の案ができています', code: 'slot' };
    p.render(board([epic(1, { designAsk: slot }), epic(2, { designAsk: slot }), epic(3, { designAhead: aheadOf() })]));
    assert.strictEqual(p.queue().split('>案を頼めるのは 1 つずつです。').length - 1, 1);
    assert.match(p.queue(), /data-issue="2"[^>]* disabled title="案を頼めるのは/);
});

test('案だけを頼んだ EPIC は並びに残り、できていること・待っていることが出る。人間の番には数えない（D15・D42）', () => {
    const p = page();
    p.render(board([epic(2, { designAsk: TALK }), epic(3, { designAhead: aheadOf() })]));
    assert.deepStrictEqual(issues(p.queue()), [3, 2]);
    assert.match(p.queue(), /ストーリーの案ができています/);
    assert.match(p.queue(), /いまの相談（#5）のあとで開けます/);
    assert.ok(!p.el('inbox-wait').innerHTML.includes('data-testid="inbox-action"'));
    p.render(board([epic(3, { designAhead: aheadOf({ state: 'making', note: 'AI が、ストーリーの案を作っています', ask: null }) })]));
    assert.match(p.queue(), /ストーリーの案を作っています/);
    assert.ok(!p.queue().includes('data-act="design-ask"'));
    assert.match(p.queue(), /data-act="design-quit"/);
});

test('相談が終わると、案ができた EPIC は並びから人間の番の行に移り、［設計を頼む］で開ける（D42）', () => {
    const p = page();
    p.render(board([epic(2), epic(3, { designAhead: aheadOf({ human: true, ask: { label: '設計を頼む', why: '', code: '' } }) })]));
    assert.deepStrictEqual(issues(p.queue()), [2]);
    const desk = p.el('inbox-wait').innerHTML.split('data-testid="design-queue"')[0];
    assert.match(desk, /ストーリーの案ができています/);
    assert.match(desk, /data-act="design-ask" data-issue="3"/);
});

test('右の流れのカードも、並びと同じことを言う。作っているあいだは AI の番（D15）', () => {
    const { flowModel } = require('../src/monitor-flow');
    const desk = { next: null, after: [], aside: [], hosting: [] };
    const card = (ahead) => { const m = flowModel({ board: board([epic(3, { designAhead: ahead })]), desk, blocked: [], today: '2027-01-02' }); return { design: m.design.length, c: [...m.stages[0].on, ...m.stages[0].wait][0] }; };
    const making = card(aheadOf({ state: 'making', note: 'AI が、ストーリーの案を作っています', ask: null }));
    assert.deepStrictEqual([making.design, making.c.who], [1, 'ai']);
    const done = card(aheadOf());
    assert.deepStrictEqual([done.design, done.c.who], [1, 'wait']);
    assert.match(done.c.now, /設計の順番 1 番め。ストーリーの案ができています/);
});

test('案だけを頼んだ行の文は、枠の中で折り返す。いつ始まるかを切らない。ほかの短い札の形は変えない（#6229）', () => {
    const p = page();
    const note = 'ストーリーの案を頼んであります。いまは #5 の「見本と基準」を進めています。その区切りが済むと、自動で始まります。';
    p.render(board([epic(2, { designAhead: { state: 'making', note, ask: null } }), epic(3, { designKept: { label: 'ストーリー' } })]));
    const [, cls] = p.queue().match(/<span class="([^"]*)" data-testid="design-ahead"/);
    assert.deepStrictEqual(cls.split(' '), ['kind', 'dq-ahead', 'c-ai']);
    assert.ok(p.queue().includes(note));
    assert.strictEqual(p.queue().split('dq-ahead').length - 1, 1);
    // 作業机の札の「折り返さない」（.dk-meta > .kind）より強い指定で、折り返す
    const [, rule] = MONITOR_HTML.match(/\.dk-meta > \.kind\.dq-ahead \{([^}]*)\}/) || [null, ''];
    for (const d of ['flex: 0 1 auto', 'min-width: 0', 'white-space: normal', 'overflow-wrap: anywhere']) assert.ok(rule.includes(d), d);
});
