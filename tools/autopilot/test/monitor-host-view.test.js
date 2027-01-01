'use strict';
/** monitor-host-view.test.js — 「🖥 ホストですること」の行と手順の案内の描画（#6032・M9）。ページのスクリプトを最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');

const script = scriptOf(MONITOR_HTML);
const EVIL = '<img src=x onerror=alert(1)>';
function page(store = {}) {
    const els = {};
    const opened = [];
    const copied = [];
    const posts = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: {}, contains: () => false, focus() {},
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, Headers, URL,
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible',
            documentElement: el('html'), body: el('body'), createElement: () => el('new') },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
        navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } }, location: { hash: '', href: 'http://localhost:8787/', origin: 'http://localhost:8787' },
        fetch: async (u) => { posts.push(u); throw new Error('offline'); },
    });
    ctx.window = ctx;
    ctx.open = (u) => { opened.push(u); };
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nrefresh = async () => {}; this.api = { render: (d) => { lastBoard = d; renderInbox(d); }, act: hostAction, type: hostInput, close: closeHostGuide };', ctx);
    return { ...ctx.api, store, opened, copied, posts, desk: () => el('inbox-wait').innerHTML, guide: () => el('hostbody').innerHTML, head: () => el('inboxcount').innerHTML };
}
const host = (o = {}) => ({ kind: 'outside', state: 'stopped', at: 100, findings: [{ number: 50, login: 'dependabot[bot]', what: '本文', pr: true }], comment: null, outsideAt: 0, reread: false, movedAt: 100, pr: null, readUrl: null, ...o });
const item = (o = {}) => ({ issue: 7, title: '題 7', url: 'https://github.com/smalruby/smalruby3-editor/issues/7', status: 'Blocked', kind: 'Issue', hitl: true, waitReason: 'blocked', labels: [], prs: [], host: host(), ...o });
const board = (items, o = {}) => ({ updatedAt: 1, items, running: [], monitorQuestions: [], ...o });
const button = (html, act) => (html.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`)) || [''])[0];

test('行に札とボタンが出て、押すと 4 つの手順が出る。題名・書いた人の名前は、そのまま HTML にしない', async () => {
    const p = page();
    p.render(board([item({ title: EVIL, host: host({ findings: [{ number: null, login: EVIL, what: EVIL }] }) })]));
    assert.match(p.desk(), /data-testid="inbox-host"/);
    assert.match(p.desk(), />🖥 ホストですること</);
    assert.match(p.desk(), /data-act="hg-open" data-issue="7"[^>]*>手順を見て進める</);
    await p.act('hg-open', 7, {});
    assert.deepStrictEqual([...p.guide().matchAll(/data-step="(\w+)"/g)].map((m) => m[1]), ['read', 'decide', 'write', 'paste']);
    assert.match(p.guide(), /原文は写さないでください/);
    assert.match(p.guide(), /続けない（Issue を閉じに行く）/);
    assert.ok(!(p.desk() + p.guide()).includes('<img'));
    assert.ok(p.posts.map(String).some((u) => /\/host-turn\/check\?issue=7/.test(u)));
});

test('読む → 書く: 開いた印が残り、書いた文をそのままコピーして GitHub のコメント欄を開く。モニターからは送らない', async () => {
    const p = page();
    p.render(board([item()]));
    await p.act('hg-open', 7, {});
    await p.act('hg-read', 7, { dataset: { i: '0' } });
    assert.strictEqual(p.opened[0], 'https://github.com/smalruby/smalruby3-editor/pull/50');
    assert.match(p.guide(), /data-step="read" data-done="1"/);
    assert.match(button(p.guide(), 'hg-comment'), /disabled/);
    assert.match(button(p.guide(), 'hg-paste'), /disabled/);
    p.type('部品を上げる PR を作って');
    await p.act('hg-comment', 7, {});
    assert.strictEqual(p.copied[0], '部品を上げる PR を作って');
    assert.strictEqual(p.opened[1], 'https://github.com/smalruby/smalruby3-editor/issues/7#new_comment_field');
    assert.ok(p.posts.every((u) => /host-turn\/check/.test(u)));
    // ほかのページで開き直しても残る（D4）
    const q = page(p.store);
    q.render(board([item()]));
    await q.act('hg-open', 7, {});
    assert.match(q.guide(), /部品を上げる PR を作って<\/textarea>/);
});

test('コメントに気づくと、貼る 1 行が押せる。引き取られても案内は閉じず、そう伝える（D16）', async () => {
    const p = page();
    p.render(board([item({ host: host({ comment: { at: 200, url: 'https://x/1', text: EVIL } }) })]));
    await p.act('hg-open', 7, {});
    assert.ok(!/disabled/.test(button(p.guide(), 'hg-paste')));
    assert.ok(!p.guide().includes('<img'));
    await p.act('hg-paste', 7, {});
    assert.strictEqual(p.copied[0], '#7 を引き継いでください。やりたいことは、Issue の人間のコメントに書きました。');
    assert.match(p.guide(), /data-step="paste" data-done="1"/);
    p.render(board([item({ status: 'In Progress', hitl: false, host: host({ state: 'working' }) })]));
    assert.match(p.guide(), /ホストで進めています/);
    assert.match(p.desk(), /data-testid="desk-hosting"/);
    assert.match(p.head(), />0</);
});

test('ホストへの頼み: 指示書と sha256・済んだ・AI のおすすめ・全部の引き継ぎの文が、案内から使える（M11）', async () => {
    const p = page();
    const assist = { kind: 'host', what: '数を読む', steps: ['開く'], instructions: 'notes/host-handoff/a/INSTRUCTIONS.md', sha256: 'f'.repeat(64), fallback: '読まずに進める' };
    p.render(board([item({ host: null })], { monitorQuestions: [{ issue: 7, status: 'open', assist, questions: [{ id: 'assist', options: [] }] }] }));
    await p.act('hg-open', 7, {});
    assert.deepStrictEqual([...p.guide().matchAll(/data-step="(\w+)"/g)].map((m) => m[1]), ['read', 'paste']);
    for (const re of [/notes\/host-handoff\/a\/INSTRUCTIONS\.md/, /f{64}/, /data-act="as-done"/, /data-act="as-fb"/, /data-act="as-sess"/]) assert.match(p.guide(), re);
});

test('案内の途中で Issue が板から消えても、閉じずに、もう無いと伝える', async () => {
    const p = page();
    p.render(board([item()]));
    await p.act('hg-open', 7, {});
    p.render(board([]));
    assert.match(p.guide(), /もうホストですることはありません/);
});

test('書いている途中は、書く欄を作り直さない（元に戻す操作が効くように）。押せるかが変わるときだけ描き直す', async () => {
    const p = page();
    p.render(board([item()]));
    await p.act('hg-open', 7, {});
    p.type('直');
    assert.ok(!/disabled/.test(button(p.guide(), 'hg-comment')));
    const before = p.guide();
    p.type('直して');
    assert.strictEqual(p.guide(), before);
    assert.match(p.store['autopilot:hostGuide'], /直して/);
    p.type('');
    assert.match(button(p.guide(), 'hg-comment'), /disabled/);
});
