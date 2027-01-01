'use strict';
/** release-view-http.test.js — `GET /release-check/page`・`/release-check/shot` と、モニターの中で開く窓（#6075・B1・B2）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const rc = require('../src/release-check');
const { releaseViewOnce, releaseShotOnce } = require('../src/release-view-http');
const shotsIo = require('../src/release-shots-io');
const { humanWaitRows } = require('../src/phases');
const { humanAction } = require('../src/human-action');
const { deskWords } = require('../src/monitor-desk');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const PAGE = 'https://claude.ai/artifact/abc';
const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const CHECK = [rc.releaseCheckMarker(5), '### R1. 1 行が出る', '- OK: 出る', '- 合意した絵: `human-pc.png`', '### R2. 音が鳴る', '- OK: 鳴る'].join('\n');
const BODY = '## 合意した画面の絵\n\n| 絵 | 中身 |\n|---|---|\n| `human-pc.png` | 人間の番 |\n';
const item = (o = {}) => ({ issue: 7, title: '</script><b>題', kind: 'EPIC', status: 'In Progress', aiStatus: 'Release Check', hitl: true, labels: ['🧭 tracking'],
    subIssues: { total: 1, completed: 1 }, url: 'https://github.com/o/r/issues/7', releasePageUrl: PAGE, prs: [{ number: 9, state: 'OPEN' }], ...o });
function world(o = {}) {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'release-view-http-'));
    const env = { AUTOPILOT_STATE_DIR: path.join(repoRoot, 'state') };
    fs.mkdirSync(path.join(repoRoot, 'notes', 'epic-7', 'screens'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'notes', 'epic-7', 'screens', 'human-pc.png'), PNG);
    const ctx = { cfg: { repo: 'o/r', repoRoot }, state: { board: { items: [item(o.item)] }, running: new Map() }, log: () => {}, now: () => 1000, env };
    const calls = [];
    const deps = {
        readToken: async () => 't', listIssueComments: async () => { calls.push('comments'); return o.comments || [{ id: 1, body: CHECK, user: bot }]; },
        getIssueMeta: async () => { calls.push('body'); if (o.bodyError) throw new Error('boom'); return { body: BODY }; },
        getPrInfo: async () => { calls.push('pr'); return { headSha: 'abcdef1234567890' }; },
    };
    return { ctx, deps, calls, root: shotsIo.shotsRoot(repoRoot, env), view: (q = {}) => releaseViewOnce(ctx, { issue: '7', ...q }, deps) };
}
const dataOf = (html) => { const m = html.split('\n').find((l) => l.startsWith('const DATA = ')); return JSON.parse(m.slice('const DATA = '.length, -1)); };

test('確認の画面: 観点ごとに合意した絵といまの画面が入り、見ている版が出る。GitHub を読むのは 3 回だけ', async () => {
    const w = world();
    const src = path.join(w.ctx.cfg.repoRoot, 'a.png');
    fs.writeFileSync(src, PNG);
    shotsIo.addShot({ root: w.root, issue: 7, round: 5, version: '1234567', point: 'R1', file: src, caption: '出たところ', now: 1 });
    const r = await w.view({ theme: 'dark' });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(w.calls.sort(), ['body', 'comments', 'pr']);
    const d = dataOf(r.html);
    assert.deepStrictEqual([d.monitor.version, d.monitor.theme, d.monitor.turn.label, d.monitor.pageUrl], ['abcdef1', 'dark', '人間の番', PAGE]);
    const p1 = d.monitor.points.R1;
    assert.match(p1.agreed.shots[0].src, /^\/release-check\/shot\?/);
    assert.deepStrictEqual([p1.now.version, p1.now.shots[0].caption], ['1234567', '出たところ']);
    assert.strictEqual(d.monitor.points.R2.agreed.why, '合意した絵は無い');
    assert.strictEqual(d.monitor.points.R2.agreed.look, '鳴る');
    assert.match(d.monitor.points.R2.now.why, /まだ撮れていません/);
    assert.ok(!r.html.includes('</script><b>題'), '題名で script を閉じられない');
    for (const s of [p1.agreed.shots[0], p1.now.shots[0]]) {
        const shot = releaseShotOnce(w.ctx, new URL(s.src, 'http://localhost').searchParams);
        assert.deepStrictEqual([shot.status, shot.type], [200, 'image/png']);
    }
});
test('確認の画面: 始まっていない・板に無い・番号でないものは断る。本文を読めなくても、画面は出る', async () => {
    assert.strictEqual((await world({ comments: [] }).view()).status, 409);
    assert.strictEqual((await world().view({ issue: '8' })).status, 404);
    assert.strictEqual((await world().view({ issue: '../7' })).status, 400);
    const r = await world({ bodyError: true }).view();
    assert.strictEqual(r.status, 200);
    assert.match(dataOf(r.html).monitor.points.R1.agreed.why, /読めません/);
});
test('絵の口: 決めた場所の外と知らない種類は 404', () => {
    const w = world();
    const get = (q) => releaseShotOnce(w.ctx, new URLSearchParams(q)).status;
    assert.strictEqual(get('issue=7&kind=agreed&file=human-pc.png'), 200);
    for (const q of ['issue=7&kind=agreed&file=../../../a.png', 'issue=7&kind=agreed&file=/etc/passwd', 'issue=..&kind=agreed&file=human-pc.png',
        'issue=7&kind=x&file=human-pc.png', 'issue=7&kind=now&round=1&version=..&file=human-pc.png', '']) assert.strictEqual(get(q), 404, q);
});
test('HTTP: 合言葉を渡さず、外を読まない頭を付ける。POST は受けない', async () => {
    const { startHttp } = require('../src/daemon');
    const w = world({ comments: [] });
    const server = startHttp({ ...w.ctx.cfg, port: 0, now: () => 1, httpToken: 'secret-token' }, { ...w.ctx.state, actionLog: undefined }, () => {});
    await new Promise((r) => { if (server.listening) r(); else server.once('listening', r); });
    try {
        const base = `http://127.0.0.1:${server.address().port}`;
        const shot = await fetch(`${base}/release-check/shot?issue=7&kind=agreed&file=human-pc.png`);
        assert.deepStrictEqual([shot.status, shot.headers.get('content-type'), shot.headers.get('x-content-type-options')], [200, 'image/png', 'nosniff']);
        const page = await fetch(`${base}/release-check/page?issue=x`);
        const csp = page.headers.get('content-security-policy');
        assert.strictEqual(page.status, 400);
        assert.match(csp, /default-src 'none'/);
        assert.match(csp, /sandbox allow-scripts/);
        assert.ok(!/allow-same-origin/.test(csp));
        assert.ok(!(await page.text()).includes('secret-token'));
        assert.strictEqual((await fetch(`${base}/release-check/page?issue=7`, { method: 'POST', headers: { 'x-autopilot-token': 'secret-token' } })).status, 405);
    } finally { server.close(); }
});

test('作業机: 確認ページがある EPIC は［確かめる］でモニターの中に開く。始まっていない EPIC には出さない（B1・D28）', () => {
    const act = (o) => humanAction(item(o), { repoUrl: 'https://github.com/o/r' });
    const r = act();
    assert.deepStrictEqual([r.button, r.act, r.secondary.button], ['確かめる', 'review', '答えを AI に渡す']);
    assert.match(deskWords(r, item()).now, /確認ページ/);
    for (const o of [{ releasePageUrl: null }, { aiStatus: 'EPIC Decomposed', releasePageUrl: null }, { aiStatus: 'EPIC Decomposed', hitl: false, subIssues: { total: 2, completed: 1 } }]) assert.notStrictEqual(act(o).button, '確かめる');
});

function monitorPage(it) {
    const els = {};
    const opened = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', src: '', dataset: {}, style: {}, open: false, contains: () => false, focus() { ctx.document.activeElement = this; },
        classList: { add: (c) => { if (c === 'open') el(id).open = true; }, remove: (c) => { if (c === 'open') el(id).open = false; }, toggle() {} }, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {},
        querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, firstChild: { style: {}, getBoundingClientRect: () => ({ width: 1, height: 1 }), querySelector: () => null }, getBoundingClientRect: () => ({}) });
    const ctx = vm.createContext({
        console, getComputedStyle: () => ({ getPropertyValue: () => '0' }), CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, Headers, URL,
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible', documentElement: el('html'), body: el('body'), createElement: () => el('new') },
        localStorage: { getItem: () => null, setItem() {} }, navigator: {}, location: { hash: '', href: 'http://localhost:8787/', origin: 'http://localhost:8787' }, fetch: async () => { throw new Error('offline'); },
    });
    ctx.window = ctx; ctx.open = (u) => opened.push(u); ctx.addEventListener = () => {}; ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    const script = scriptOf(MONITOR_HTML);
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nrefresh = async () => {}; placeMenu = () => {}; this.api = { render: (d) => { lastBoard = d; renderInbox(d); }, go: doForYou, close: closeReleaseView, message: releaseViewMessage, menu: (n) => { openRowMenu({}, n); return document.getElementById("layer").innerHTML; } };', ctx);
    ctx.api.render({ updatedAt: 1, items: [it], running: [], monitorQuestions: [], humanWait: humanWaitRows([it]) });
    return { ...ctx.api, el, opened };
}
test('モニター: ［確かめる］は別のタブを開かず、窓の中に出す。閉じると中身を捨てる。中の画面からの「閉じる」は、その窓のものだけ聞く', async () => {
    const p = monitorPage(item());
    await p.go(7, null);
    assert.deepStrictEqual([p.opened.length, p.el('relview').open], [0, true]);
    assert.match(p.el('relviewframe').src, /^\/release-check\/page\?issue=7/);
    const win = p.el('relviewframe').contentWindow = {};
    p.message({ source: {}, data: { type: 'autopilot:close' } });
    assert.strictEqual(p.el('relview').open, true);
    p.message({ source: win, data: { type: 'autopilot:close' } });
    assert.deepStrictEqual([p.el('relview').open, p.el('relviewframe').src], [false, 'about:blank']);
});
test('モニター: ⋯ から claude.ai の確認ページと、確認の結果を書く予備を、いままでどおり開ける。AI が確かめ中でも画面は見られる（B1・B4）', () => {
    const html = monitorPage(item()).menu(7);
    assert.ok(html.includes(`href="${PAGE}"`));
    for (const t of ['確認の画面を開く', '確認ページの答えを AI に渡す', 'AI の回からやり直す']) assert.ok(html.includes(t), t);
    const busy = monitorPage(item({ turn: { state: 'checking' } })).menu(7);
    assert.ok(busy.includes('確認の画面を開く') && busy.includes(PAGE));
    assert.ok(!monitorPage(item({ aiStatus: 'EPIC Decomposed', hitl: false, releasePageUrl: null })).menu(7).includes('確認の画面を開く'));
    // claude.ai のページを作れなかった確認でも、人間の番なら画面は見られる
    const noPage = monitorPage(item({ releasePageUrl: null })).menu(7);
    assert.ok(noPage.includes('確認の画面を開く') && noPage.includes('確認の結果を書く') && !noPage.includes('確認ページを開く'));
    // 設計の順番を待つ EPIC でも、同じ画面を開く項目を 2 つ出さない
    const kept = monitorPage(item({ status: 'Backlog', agreed: false })).menu(7);
    assert.ok(kept.includes('確認の画面を開く') && !kept.includes('確かめる<'));
    // 確認を時間切れで区切った EPIC（🙋 で続きを待つ）でも、いままで開けた確認ページを消さない
    const paused = monitorPage(item({ aiStatus: 'Awaiting Continuation' })).menu(7);
    for (const t of ['確認の画面を開く', PAGE, '確認ページの答えを AI に渡す']) assert.ok(paused.includes(t), t);
});
test('窓の iframe は、モニターの合言葉に届かない（allow-same-origin を付けない）', () => {
    const tag = MONITOR_HTML.slice(MONITOR_HTML.indexOf('<iframe'), MONITOR_HTML.indexOf('</iframe>'));
    assert.match(tag, /sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"/);
});
