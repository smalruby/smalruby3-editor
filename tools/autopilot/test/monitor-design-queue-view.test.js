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
