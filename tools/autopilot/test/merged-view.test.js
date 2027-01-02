'use strict';
/** merged-view.test.js — マージの知らせ・戻ったときの読み直し・読めないあいだの作業机の描画（#6166・M1・M4・M5）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf, textBetween } = require('./helpers/page-script');

const script = scriptOf(MONITOR_HTML);
function page(answer) {
    const els = {};
    const posts = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false,
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, URL, Headers,
        getComputedStyle: () => ({ getPropertyValue: () => '0' }),
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null,
            visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: () => null, setItem() {} }, navigator: {}, location: { hash: '', origin: 'http://x', href: 'http://x/' },
        fetch: async (p, o) => {
            const body = await answer(String(p), o && o.method === 'POST');
            if (o && o.method === 'POST') posts.push(String(p));
            return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => '' };
        },
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.dispatchEvent = () => true;
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + `\nfor (const f of ['renderStatus', 'renderUsage', 'renderRate', 'renderVersion', 'renderCurrentStatus', 'renderAlerts', 'renderSchedule', 'renderBoard', 'renderHistory', 'renderFailures', 'renderTabs', 'renderFresh', 'syncReleaseView', 'applyBusy', 'settleJobs']) globalThis[f] = () => {};
        this.api = { render: (d) => { lastBoard = d; renderInbox(d); }, back: deskReturn, refresh, shown: () => lastBoard, clock: (ms) => { const real = Date.now; Date.now = () => real() + ms; } };`, ctx);
    return { ...ctx.api, posts, html: () => el('inbox-wait').innerHTML, count: () => el('inboxcount').innerHTML, note: () => el('desknote').textContent, query: (q) => { el('q').value = q; } };
}
const item = (issue, state) => ({ issue, title: `題 ${issue}`, status: 'Review', kind: 'Issue', hitl: true, labels: [], prs: [{ number: issue * 10, state, base: 'develop' }] });
const board = (items, o = {}) => ({ updatedAt: 1, items, running: [], monitorQuestions: [], ...o });

test('M1: 知らせは作業机の上に 1 行だけ。2 件以上もまとめ、件数に入れない', () => {
    const p = page(async () => ({}));
    p.render(board([item(1, 'MERGED'), item(2, 'MERGED'), item(3, 'OPEN')], { merged: [{ issue: 1 }, { issue: 2 }] }));
    assert.strictEqual(p.html().match(/data-testid="desk-merged"/g).length, 1);
    assert.strictEqual(textBetween(p.html(), 'data-testid="desk-merged">', '</div>'), '#1・#2 のマージを受け取りました。することはありません');
    assert.ok(p.html().indexOf('desk-merged') < p.html().indexOf('desk-next'));
    assert.match(p.count(), /いま動けるもの <b[^>]*>1</);
    p.render(board([item(3, 'OPEN')], { merged: [] }));
    assert.ok(!p.html().includes('desk-merged'));
});
test('M1（D27・D73）: 閉じられないもの・サーバーの本番への作業が失敗したものは、知らせの文を替える。ほかの知らせはそのまま', () => {
    const p = page(async () => ({}));
    p.render(board([item(3, 'OPEN')], { merged: [{ issue: 1 }, { issue: 2, stopped: true }, { issue: 4, stuck: true }] }));
    assert.strictEqual(textBetween(p.html(), 'data-testid="desk-merged">', '</div>'), '#1 のマージを受け取りました。することはありません');
    assert.strictEqual(textBetween(p.html(), 'data-testid="desk-merged-stopped">', '</div>'), '#2 は、本番へのデプロイが止まっているかもしれません');
    assert.strictEqual(textBetween(p.html(), 'data-testid="desk-merged-stuck">', '</div>'), '#4 を閉じられません。GitHub で閉じてください');
    p.render(board([item(3, 'OPEN')], { merged: [{ issue: 2, stopped: true }] }));
    assert.ok(!p.html().includes('data-testid="desk-merged"'));
});
test('M4（D34・D76・D77）: 一度も読めていないあいだは、知らせも、質問の行も出さない', () => {
    const p = page(async () => ({}));
    p.render(board([], { updatedAt: null, boardError: { at: 1 }, merged: [{ issue: 1 }], monitorQuestions: [{ issue: 5, status: 'open', questions: [{ id: 'a', text: 't', options: [] }] }] }));
    assert.ok(!/desk-merged|desk-next|desk-after/.test(p.html()));
    assert.strictEqual(p.note(), 'まだ GitHub を読めていません');
    assert.match(p.count(), />—</);
});
test('M5: 戻ると次の 1 件を読み直し、番が変わるあいだだけ続ける（5 件まで）', async () => {
    const merged = new Set();
    const now = () => board([1, 2, 3, 4, 5, 6, 7].map((n) => item(n, merged.has(n) ? 'MERGED' : 'OPEN')));
    let until = 2;
    const p = page(async (url, post) => {
        const n = Number((/reread\?issue=(\d+)/.exec(url) || [])[1]);
        if (post) { if (n <= until) merged.add(n); return { read: true }; }
        return url === '/board' ? now() : null;
    });
    p.render(now());
    await Promise.all([p.back(), p.back()]); // visibilitychange と focus が続けて来る
    assert.deepStrictEqual(p.posts.map((u) => Number(/\d+/.exec(u)[0])), [1, 2, 3]);
    p.posts.length = 0; merged.clear(); until = 9;
    p.render(now());
    await p.back();
    assert.strictEqual(p.posts.length, 5);
});
test('M5: 読まなかった（30 秒たっていない）ときは、そこで終わる', async () => {
    const p = page(async (url, post) => (post ? { read: false } : null));
    p.render(board([item(1, 'OPEN')]));
    await p.back();
    assert.strictEqual(p.posts.length, 1);
});
test('M5: 先に頼んだ板の返事があとから届いても、新しい板を古い板で戻さない', async () => {
    const wait = [];
    const p = page((url) => (url === '/board' ? new Promise((r) => { wait.push(r); }) : Promise.resolve(null)));
    const old = p.refresh();
    await new Promise((r) => setTimeout(r, 5));
    const fresh = p.refresh();
    wait[1](board([item(2, 'OPEN')]));
    await fresh;
    wait[0](board([item(1, 'OPEN')]));
    await old;
    assert.deepStrictEqual(p.shown().items.map((x) => x.issue), [2]);
});
test('M5: パソコンの時計が戻っても、板の読み直しは止まらない', async () => {
    let n = 1;
    const p = page(async (url) => (url === '/board' ? board([item(n, 'OPEN')]) : null));
    await p.refresh();
    p.clock(-3_600_000);
    n = 2;
    await p.refresh();
    assert.deepStrictEqual(p.shown().items.map((x) => x.issue), [2]);
});
