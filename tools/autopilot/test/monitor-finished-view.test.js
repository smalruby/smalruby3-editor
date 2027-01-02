'use strict';
/** monitor-finished-view.test.js — 「小さなタスクのいま」・本番待ち・済みの描画と、「見た日」の送り方（#6031）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');

const script = scriptOf(MONITOR_HTML);
function page({ store = {}, visibility = 'visible', ok = true, edit = (s) => s } = {}) {
    const els = {};
    const posts = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false,
        attrs: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, URL, Headers, querySelectorAll: () => [],
        getComputedStyle: () => ({ getPropertyValue: () => '2s' }),
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null,
            visibilityState: visibility, documentElement: el('html'), body: el('body') },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
        navigator: {}, location: { hash: '', origin: 'http://x', href: 'http://x/' },
        fetch: async (p, o) => { if (o && o.method === 'POST') posts.push(String(p)); return { ok, status: ok ? 200 : 500, json: async () => ({}) }; },
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(edit(script.slice(0, script.indexOf('// ---- イベント ----')))
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); }, view: setRightView, folds: deskFolds, today: deskToday };', ctx);
    return { ...ctx.api, el, posts, flow: () => el('flow').innerHTML, desk: () => el('inbox-wait').innerHTML };
}
const DAY = 86400000;
const fin = (issue, o = {}) => ({ issue, title: '<img src=x onerror=alert(1)>', url: `https://x/${issue}`, size: 'small', priority: null, pr: 90, mergedAt: Date.now(), doneAt: null, toProd: true, seenOn: null, ...o });
const board = (finished, items = []) => ({ updatedAt: 1, items, running: [], monitorQuestions: [], epicGroups: [], designOrder: { numbers: [], url: 'https://x' }, finished });

test('小さなタスクのいま: 作業机の下に開いて出し、題名はそのまま HTML にしない', () => {
    const p = page();
    p.render(board([fin(30), fin(31, { doneAt: Date.now() })], [{ issue: 1, title: '小', kind: 'Issue', status: 'In Progress', labels: [], prs: [] }]));
    assert.match(p.desk(), /data-testid="desk-small" open><summary>小さなタスクのいま · 3</);
    assert.match(p.desk(), /data-issue="1" data-who="ai"[\s\S]*data-issue="30" data-who="wait"[\s\S]*本番へ出るのを待っています[\s\S]*data-issue="31" data-who="done"[\s\S]*本番に出ました（きょう /);
    assert.ok(!p.desk().includes('<img'));
    // 数には入れない
    assert.match(p.el('inboxcount').innerHTML, /<b[^>]*>0</);
});

test('流れ: リリースの待ちは開いて出し、前に済んだものはたたむ', () => {
    const p = page();
    p.render(board([fin(1, { size: 'epic' }), fin(2, { size: 'epic', doneAt: Date.now() }), fin(3, { doneAt: Date.now() - 2 * DAY, seenOn: '2020-01-01' })]));
    assert.match(p.flow(), /data-issue="2" data-who="done"[\s\S]*>済み</);
    assert.match(p.flow(), /data-fold="flow3" data-testid="flow-wait" open>/);
    assert.match(p.flow(), /data-testid="flow-past"><summary>前に済んだもの · 1 </);
    assert.ok(!p.flow().includes('<img'));
});

test('見た日: 見えている画面に出した済みだけを、1 回だけ送る（D3）', async () => {
    const done = [fin(1, { size: 'epic', doneAt: Date.now() }), fin(2, { doneAt: Date.now() }), fin(3)];
    const p = page();
    p.render(board(done));
    p.render(board(done));
    await new Promise(setImmediate);
    assert.deepStrictEqual(p.posts, [`/finished/seen?issues=1%2C2&date=${p.today()}`]);
    const hidden = page({ visibility: 'hidden' });
    hidden.render(board(done));
    const table = page({ store: { 'autopilot:rightView': 'table' } }); // 流れを出していなければ、EPIC は見ていない
    table.render(board(done));
    const closed = page({ store: { 'autopilot:inboxOpen': 'false', 'autopilot:rightView': 'table' } });
    closed.render(board(done));
    await new Promise(setImmediate);
    assert.deepStrictEqual([hidden.posts, table.posts, closed.posts], [[], [`/finished/seen?issues=2&date=${p.today()}`], []]);
});

test('D76: 板をまだ読めていないあいだも、控えにあるマージしたものは流れに出し、見たことにする。ほかの段は出さない', async () => {
    const p = page();
    p.render({ ...board([fin(1, { size: 'epic', doneAt: Date.now() }), fin(2, { size: 'epic', failed: [{ where: 'site', projects: [], url: 'https://x/run' }] })]), updatedAt: null });
    await new Promise(setImmediate);
    assert.match(p.flow(), /GitHub を読んでいます[\s\S]*data-issue="1" data-who="done"[\s\S]*止まっているかもしれません/);
    assert.deepStrictEqual(p.flow().match(/data-stage="\d"/g), ['data-stage="3"']);
    assert.match(p.flow(), /<h3>リリース<span>—<\/span>/); // 板の EPIC は読めていないので、数を言い切らない
    assert.strictEqual(p.posts.length, 1);
    const none = page();
    none.render({ ...board([]), updatedAt: null });
    assert.ok(!none.flow().includes('data-stage'));
});

test('P1: 失敗の文の横に、run へのリンクが出る。行き先は HTML として効かない', () => {
    const failed = [{ where: 'site', projects: [], url: 'https://github.com/o/r/actions/runs/1' }, { where: 'infra', projects: ['a'], url: '"><img src=x>' }];
    const p = page();
    p.render(board([fin(1, { size: 'epic', failed }), fin(2, { failed })]));
    for (const html of [p.flow(), p.desk()]) {
        assert.match(html, /止まっているかもしれません[\s\S]*<a[^>]*href="https:\/\/github\.com\/o\/r\/actions\/runs\/1"[^>]*target="_blank" rel="noopener"[^>]*>エディタのデプロイを見る<\/a>/);
        assert.match(html, />サーバーのデプロイを見る<\/a>/);
        assert.ok(!html.includes('<img'));
    }
});

test('G1: 見出しと済みだけの日の文。日数を 1 か所で変えると、文も、消える日も変わる', () => {
    const now = Date.now();
    const done = [fin(1, { size: 'epic', doneAt: now }), fin(2, { doneAt: now })];
    const past = (d) => fin(3, { doneAt: now - d * DAY, seenOn: '2020-01-01' });
    const p = page();
    p.render(board([...done, past(2)]));
    assert.match(p.flow(), /前に済んだもの · 1[^]*?済んでから 7 日で消えます[^]*?<\/summary>/);
    assert.ok(!/あしたから|きょうの終わりに/.test(p.flow() + p.desk()));
    p.render(board(done));
    for (const html of [p.flow(), p.desk()]) assert.match(html, /あしたからたたみ、済んでから 7 日で消えます/);
    p.render(board([fin(4), fin(5, { size: 'epic' })]));
    assert.ok(!/消えます/.test(p.flow() + p.desk()));
    p.render(board([past(9)]));
    assert.ok(!p.flow().includes('前に済んだもの'));
    const ten = page({ edit: (s) => { const t = s.replace(/(function finishedDays\(\) \{\s*return )7;/, '$110;'); assert.notStrictEqual(t, s); return t; } });
    ten.render(board([past(9)]));
    assert.match(ten.flow(), /前に済んだもの · 1[^]*?済んでから 10 日で消えます/);
});

test('見た日: 開き直してもう一度済んだものは、同じ画面でも送り直す', async () => {
    const p = page();
    p.render(board([fin(2, { doneAt: Date.now() - 60000 })]));
    await new Promise(setImmediate);
    p.render(board([fin(2, { pr: 95, doneAt: Date.now() })]));
    await new Promise(setImmediate);
    assert.strictEqual(p.posts.length, 2);
});
