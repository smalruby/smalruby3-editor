'use strict';
// SPDX-License-Identifier: MIT
/** monitor-design-host.test.js — 相談のページの「ホストに頼むこと」と手順の案内の画面（#6139・G9、D22・D23・D45・D46・D47）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');
const { designStep, designView, designKeptView } = require('../src/design');
const { renderDesignPage } = require('../src/design-page');
const { cleanDesignMessage, emptyForm } = require('../src/design-answer');
const { boardNeeds } = require('../src/aside');
const fx = require('./helpers/design-fixture');

const EVIL = '<img src=x onerror=alert(1)>';
const ASK = { what: `本番で測る${EVIL}`, why: 'コンテナからは開けない', check: '数字がそろう' };
const must = (r) => { assert.ok(r.ok, r.why); return r.rec; };
const step = (rec, ev) => must(designStep(rec, { at: 9, ...ev }));
const issued = (rec) => rec.hosts.reduce((r, h) => step(r, { type: 'hostIssued', n: h.n, dir: 'notes/host-handoff/0123456789abcdef', sha256: 'a'.repeat(64), doc: `全文 ${EVIL}` }), rec);
const criteria = () => issued(fx.page(fx.answer(fx.atStory()), { ...fx.criteriaPage, hosts: [ASK] }));
const view = (rec, o) => designView(rec, { now: 10, staleMs: 1e6, ...o });
const script = scriptOf(MONITOR_HTML);
function page() {
    const els = {}; const frames = []; const posts = []; const toasts = []; const copied = []; const opened = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false, focus() {},
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} });
    const store = {};
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, getComputedStyle: () => ({ getPropertyValue: () => '2s' }), URL,
        document: { getElementById: el, querySelector: () => null, querySelectorAll: (q) => (q.startsWith('iframe[data-design-frame') ? frames : []), addEventListener() {}, activeElement: null, visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } }, navigator: {}, location: { hash: '', href: 'http://localhost:8787/' }, fetch: async () => { throw new Error('offline'); }, posts, toasts, copied, opened,
    });
    ctx.window = ctx;
    ctx.open = (u) => opened.push(u);
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\ntoast = (m) => { toasts.push(m); }; refresh = async () => {}; copyText = async (t) => { copied.push(t); return true; }; opPost = async (path, body) => { posts.push([path, JSON.parse(JSON.stringify(body))]); return { ok: true }; };'
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); syncDesignPages(d); renderHostGuide(); }, act: hostAction, message: designMessage, onHost: continueDesignOnHost };', ctx);
    return { ...ctx.api, html: () => el('inbox-wait').innerHTML, guide: () => el('hostbody').innerHTML, posts: () => JSON.parse(JSON.stringify(posts)), toasts, copied, opened, frames };
}
const board = (rec, o) => { const b = { updatedAt: 1, items: [{ issue: 5, title: '題 5', url: 'https://x/5', status: 'Backlog', kind: 'EPIC', labels: [], prs: [], agreed: false, designBlock: 5, design: view(rec, o) }], running: [], monitorQuestions: [], epicGroups: [], aside: [],
    designOrder: { view: 5, url: 'https://x/v', numbers: [5], at: 1, error: null, failedAt: null } }; return { ...b, deskNeeds: boardNeeds(b) }; };
const part = (html, testid) => { const i = html.indexOf(`data-testid="${testid}"`); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
// 見えている所だけ（スクリプトに埋めた関数の文に当たらないように）
const shown = (html) => html.slice(0, html.indexOf('<script>'));
const pageHtml = (rec) => shown(renderDesignPage({ page: rec.draft, form: emptyForm(rec.run), hosts: view(rec).hosts, repo: 'o/r' }));

test('ページの「ホストに頼むこと」に、何を・なぜ・どう確かめるかと［手順を見る］が、項目のあと・言葉の欄の前に出る（G9）', () => {
    const h = pageHtml(criteria());
    assert.match(h, /数が出る[\s\S]*ホストに頼むこと[\s\S]*本番で測る[\s\S]*なぜ[\s\S]*コンテナからは開けない[\s\S]*どう確かめるか[\s\S]*数字がそろう[\s\S]*手順を見る[\s\S]*ほかに伝えたいこと/);
    assert.match(h, /結果を待つあいだも、答えは送れます/);
    assert.ok(!h.includes('<img'));
    assert.match(h, /data-host="1"/);
    assert.ok(!/ホストに頼むこと/.test(shown(renderDesignPage({ page: fx.atCriteria().draft, form: emptyForm(1), hosts: [], repo: 'o/r' }))), '頼みが無ければ、見出しも出さない');
});

test('戻った結果・断り・取り下げの 3 つの姿。だれが書いたかを確かめてもらう文を添える', () => {
    const rec = criteria();
    const done = pageHtml(step(rec, { type: 'hostBack', n: 1, state: 'done', text: `16px ${EVIL}` }));
    assert.match(done, /結果が戻りました[\s\S]*16px[\s\S]*ホストの Claude の報告と同じか/);
    assert.ok(!done.includes('<img'));
    assert.match(pageHtml(step(rec, { type: 'hostBack', n: 1, state: 'refused', text: '広すぎる' })), /断られました[\s\S]*広すぎる/);
    const gone = pageHtml(step(rec, { type: 'hostWithdraw', n: 1 }));
    assert.match(gone, /取り下げました/);
    assert.ok(!/data-host="1"/.test(gone));
});

test('枠から届くのは「手順を見る」だけで、番号の形を確かめる。取り下げなどの操作は枠から受けない（e3）', () => {
    assert.deepStrictEqual(cleanDesignMessage({ type: 'design:host', n: 1, x: 2 }), { type: 'design:host', n: 1 });
    for (const m of [{ type: 'design:host' }, { type: 'design:host', n: '1' }, { type: 'design:host', n: -1 }, { type: 'design:withdraw', n: 1 }]) assert.strictEqual(cleanDesignMessage(m), null);
    const seen = { rows: {}, choices: {}, free: '', next: 'again' };
    assert.deepStrictEqual(cleanDesignMessage({ type: 'design:send', seen, hosts: [{ n: 1, state: 'done', x: 1 }] }).hosts, [{ n: 1, state: 'done' }]);
    assert.strictEqual(cleanDesignMessage({ type: 'design:send', seen, hosts: [{ n: 'x' }] }), null);
});

const plain = (x) => JSON.parse(JSON.stringify(x));
async function opened(rec = criteria()) {
    const p = page();
    const told = [];
    const frame = { dataset: { designFrame: '5', run: String(rec.run) }, style: {}, focus() {}, contentWindow: { postMessage: (m) => told.push(JSON.parse(JSON.stringify(m))) } };
    p.frames.push(frame);
    p.render(board(rec));
    p.message({ source: frame.contentWindow, data: { type: 'design:host', n: 1 } });
    await new Promise((r) => setImmediate(r));
    return { ...p, frame, told };
}

test('［手順を見る］は #5985 の案内を開く。中身を見て、指示書の場所と sha256 の入った文を貼る。認めたことにはしない', async () => {
    const p = await opened();
    assert.deepStrictEqual([...p.guide().matchAll(/data-step="(\w+)"/g)].map((m) => m[1]), ['read', 'paste']);
    assert.match(p.guide(), /🖥 ホストですること[\s\S]*#5[\s\S]*本番で測る[\s\S]*なぜ[\s\S]*どう確かめるか/);
    assert.match(p.guide(), /認めたことにはなりません/);
    assert.ok(!p.guide().includes('<img') && !p.guide().includes('全文 &lt;img'));
    await p.act('hg-read', 5, { dataset: {} });
    assert.match(p.guide(), /全文 &lt;img/);
    assert.deepStrictEqual(p.opened, [], 'GitHub には何も無いので、開かない');
    await p.act('hg-paste', 5, { dataset: {} });
    assert.match(p.copied[0], /notes\/host-handoff\/0123456789abcdef\/INSTRUCTIONS\.md[\s\S]*a{64}[\s\S]*承認を得て[\s\S]*RESULT\.md/);
    assert.match(p.guide(), /data-step="paste" data-done="1"/);
    assert.deepStrictEqual(p.posts(), [], 'コピーしても、何も送らない');
});

test('取り下げは、案内の中で確かめてから行う（D46）', async () => {
    const p = await opened();
    await p.act('hg-drop', 5, { dataset: {} });
    assert.deepStrictEqual(p.posts(), []);
    assert.match(p.guide(), /取り下げると[\s\S]*data-act="hg-drop-do"/);
    await p.act('hg-drop-do', 5, null);
    assert.deepStrictEqual(p.posts(), [['/design/withdraw', { issue: 5, n: 1 }]]);
});

test('開いているあいだに結果が戻ったら、案内は閉じずに伝え、枠を作り直さずにページへ渡す（D23）', async () => {
    const rec = criteria();
    const p = await opened(rec);
    const was = p.html().match(/data-keep="design[^"]*"/)[0];
    p.render(board(step(rec, { type: 'hostBack', n: 1, state: 'done', text: '16px' })));
    assert.match(p.guide(), /結果が戻りました[\s\S]*16px/);
    assert.strictEqual(p.html().match(/data-keep="design[^"]*"/)[0], was);
    const m = p.told.filter((x) => x.type === 'monitor:hosts').at(-1);
    assert.deepStrictEqual([m.hosts[0].state, m.hosts[0].text], ['done', '16px']);
});

test('AI の番のあいだは、枠の中に頼みの様子を出す。戻ったら「次のページに出ます」（D22・D47）', () => {
    const p = page();
    const rec = criteria();
    const seen = { rows: {}, choices: {}, free: '', next: 'again' };
    const sent = step(rec, { type: 'answer', run: rec.run, seen, hosts: [], key: 'k' });
    p.render(board(sent));
    assert.match(part(p.html(), 'design-hosts'), /本番で測る&lt;img[\s\S]*結果を待っています[\s\S]*data-act="hg-open" data-issue="5" data-ask="1"[\s\S]*手順を見る/);
    p.render(board(step(sent, { type: 'hostBack', n: 1, state: 'done', text: '16px' })));
    assert.match(part(p.html(), 'design-hosts'), /次のページに出ます/);
});

test('3 回続けて止まったら［ホストで続ける］。押すと頼みになる（D45）', async () => {
    const p = page();
    p.render(board({ ...fx.start(fx.answer(fx.atStory())), stalls: 3, stalledAt: 9 }, { now: 1e7 }));
    assert.match(part(p.html(), 'design-host'), /3 回続けて[\s\S]*data-act="design-host-continue"[\s\S]*ホストで続ける/);
    await p.onHost(5);
    assert.deepStrictEqual(p.posts(), [['/design/host', { issue: 5 }]]);
});

test('結果が戻ると別の用になり、「いまはやらない」から戻ってくる。やめた設計の行にも、届いたことが出る（D25）', () => {
    const rec = criteria();
    const got = step(rec, { type: 'hostBack', n: 1, state: 'done', text: 'x' });
    assert.notDeepStrictEqual(boardNeeds(board(rec)), boardNeeds(board(got)));
    const p = page();
    const b = board(rec);
    delete b.items[0].design;
    b.items[0].designKept = designKeptView(step(got, { type: 'quit' }));
    p.render(b);
    assert.match(part(p.html(), 'design-queue'), /ホストの結果が届いています/);
});
