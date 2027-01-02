'use strict';
/**
 * monitor-flow-view.test.js — 右の「EPIC の流れ」の描画と、表との切りかえ（#6029・M4・M8・M11）。最小の document で動かす。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');

const script = scriptOf(MONITOR_HTML);
const EVIL = '<img src=x onerror=alert(1)>';
function page({ store = {} } = {}) {
    const els = {};
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false,
        attrs: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {},
        getComputedStyle: () => ({ getPropertyValue: () => '2s' }),
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null,
            visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
        navigator: {}, location: { hash: '' }, fetch: async () => { throw new Error('offline'); },
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); }, view: setRightView, start: canStartBacklog };', ctx);
    return { ...ctx.api, store, el, flow: () => el('flow').innerHTML };
}
const epic = (issue, o = {}) => ({ issue, title: `題 ${issue}`, url: `https://x/${issue}`, status: 'Sprint Backlog', kind: 'EPIC', labels: [], prs: [], agreed: true, ...o });
const board = (items, o = {}) => ({ updatedAt: 1, items, running: [], monitorQuestions: [], epicGroups: [],
    designOrder: { view: 5, url: 'https://github.com/orgs/o/projects/4/views/5', numbers: [3, 2], error: null }, ...o });
const items = () => [
    epic(1, { tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 4, completed: 1 }, title: EVIL }),
    epic(2, { status: 'Backlog', agreed: false, designBlock: 2 }), epic(3, { status: 'Backlog', agreed: false, designBlock: 3 }),
    { issue: 11, title: '子', status: 'Review', kind: 'Issue', hitl: true, waitReason: 'review', labels: [], prs: [{ number: 90, state: 'OPEN' }], parent: { number: 1 } },
];

test('4 つの段の列に、番・番号・題名・いまの様子のカードを出す', () => {
    const p = page();
    p.render(board(items()));
    assert.deepStrictEqual(p.flow().match(/data-stage="\d"/g), ['data-stage="0"', 'data-stage="1"', 'data-stage="2"', 'data-stage="3"']);
    assert.match(p.flow(), /設計[\s\S]*作る[\s\S]*受け入れ確認[\s\S]*リリース/);
    assert.match(p.flow(), /data-testid="flow-card" data-issue="1" data-who="human"/);
    assert.match(p.flow(), /人間の番/);
    assert.match(p.flow(), /子の <a[^>]*>#11<\/a> が Approve 待ち（1 \/ 4）/);
    assert.ok(!p.flow().includes('<img'));
});

test('設計を待つ EPIC は、ビューの順に開いて出し、始めるボタンをどこにも出さない（M8）', () => {
    const p = page();
    p.render(board(items()));
    assert.match(p.flow(), /data-fold="flow0"[^>]* open><summary>設計を待っている（ビューの順） · 2/);
    assert.ok(p.flow().indexOf('data-issue="3"') < p.flow().indexOf('data-issue="2"'));
    assert.match(p.flow(), /設計の順番 1 番め/);
    // 「聞く・頼む」（#6273）だけは置く。設計を始めるボタンは、どこにも出さない
    assert.ok(!/<button/.test(p.flow().replace(/<button type="button" class="ibtn wk-ask"[^>]*>聞く・頼む<\/button>/g, '')));
    // 作業机では「次に設計する EPIC」の欄だけに出て、始めるボタンは付かない（#6124）。付くのは、設計を頼むボタンだけ（#6126）
    const desk = p.el('inbox-wait').innerHTML;
    const from = desk.indexOf('<section class="dq"');
    assert.ok(!/data-issue="[23]"/.test(desk.slice(0, from) + desk.slice(desk.indexOf('</section>', from))));
    const acts = [...desk.matchAll(/<button[^>]*data-act="([^"]*)" data-issue="[23]"/g)].map((m) => m[1]);
    assert.deepStrictEqual(acts, ['design-ask', 'design-ask']);
    assert.strictEqual((desk.match(/<button[^>]*data-issue="[23]"/g) || []).length, acts.length);
    assert.strictEqual(p.start({ issue: 4, status: 'Backlog', kind: 'Issue', labels: [], designBlock: 2 }, []), false);
    assert.strictEqual(p.start({ issue: 4, status: 'Backlog', kind: 'Issue', labels: [], designBlock: null }, []), true);
});

test('順番を読めないときは、ほかの順に見せかけず、読めていないと出す（D17）', () => {
    const p = page();
    const order = { view: 5, url: 'https://github.com/orgs/o/projects/4/views/5', numbers: null, error: 'HTTP 404' };
    p.render(board(items(), { designOrder: order }));
    assert.match(p.flow(), /data-testid="flow-order-note"[^>]*>設計の順番を読めていません/);
    assert.ok(!p.flow().includes('ビューの順） ·'));
    p.render(board(items(), { designOrder: { ...order, numbers: [3, 2] } }));
    assert.match(p.flow(), /前に読めた順/);
});

test('流れと表を切りかえ、選んだほうを覚える。探す文字があるあいだは表を出す（M11）', () => {
    const p = page();
    p.render(board(items()));
    assert.deepStrictEqual([p.el('flow').hidden, p.el('boardview').hidden], [false, true]);
    p.view('table');
    assert.deepStrictEqual([p.el('flow').hidden, p.el('boardview').hidden, p.store['autopilot:rightView']], [true, false, 'table']);
    assert.strictEqual(page({ store: { 'autopilot:rightView': 'table' } }).render(board(items())), undefined);
    p.view('flow');
    p.el('q').value = '#11';
    p.render(board(items()));
    assert.deepStrictEqual([p.el('flow').hidden, p.el('boardview').hidden], [true, false]);
    // ［流れ］を押すと、探す文字を消して流れに戻る
    p.view('flow');
    assert.deepStrictEqual([p.el('q').value, p.el('flow').hidden], ['', false]);
});

test('切りかえと、表のいまある入口（絞り込み・「いま」の中身・凡例）が残っている', () => {
    for (const s of ['data-right="flow"', 'data-right="table"', 'id="chips"', 'id="nowmode"', 'data-testid="board-legend"', 'EPIC の流れ', '紫が、人間の番']) {
        assert.ok(MONITOR_HTML.includes(s), s);
    }
});
