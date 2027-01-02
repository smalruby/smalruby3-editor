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
    assert.deepStrictEqual(d.monitor.sendMax, { note: 2000, alternative: 500 }, '送れる長さは、送る口の値をそのまま渡す（#6104）');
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
    assert.deepStrictEqual([r.button, r.act, r.secondary], ['確かめる', 'review', undefined], '送るのは画面の中の 1 回だけ（#6076）');
    assert.match(deskWords(r, item()).now, /子は全部済み（1\/1）。画面を見て答える/);
    for (const o of [{ releasePageUrl: null }, { aiStatus: 'EPIC Decomposed', releasePageUrl: null }, { aiStatus: 'EPIC Decomposed', hitl: false, subIssues: { total: 2, completed: 1 } }]) assert.notStrictEqual(act(o).button, '確かめる');
});
test('渡すのを取り消すときの説明: もう Issue に書いた答えを、変えられるとは言わない', () => {
    const undo = (read) => humanAction(item({ hitl: false, releaseHandover: { at: 1, read } }), { repoUrl: 'https://github.com/o/r' }).happens;
    assert.match(undo('done'), /次の確認で伝える/);
    assert.match(undo('pending'), /確認の結果を書く/);
});

function monitorPage(it, reply) {
    const els = {};
    const opened = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', src: '', dataset: {}, style: {}, open: false, contains: () => false, focus() { ctx.document.activeElement = this; },
        classList: { add: (c) => { if (c === 'open') el(id).open = true; }, remove: (c) => { if (c === 'open') el(id).open = false; }, toggle() {} }, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {},
        querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, firstChild: { style: {}, getBoundingClientRect: () => ({ width: 1, height: 1 }), querySelector: () => null }, getBoundingClientRect: () => ({}) });
    const ctx = vm.createContext({
        console, getComputedStyle: () => ({ getPropertyValue: () => '0' }), CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, Headers, URL,
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible', documentElement: el('html'), body: el('body'), createElement: () => el('new') },
        localStorage: { getItem: () => null, setItem() {} }, navigator: {}, location: { hash: '', href: 'http://localhost:8787/', origin: 'http://localhost:8787' }, fetch: async (u, o) => { if (!reply || !o || !o.body) throw new Error('offline'); const r = await reply(u, JSON.parse(o.body), o); return { ok: r.status === 200, status: r.status, json: async () => r.body }; },
    });
    ctx.window = ctx; ctx.open = (u) => opened.push(u); ctx.addEventListener = () => {}; ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    const script = scriptOf(MONITOR_HTML);
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nrefresh = async () => {}; placeMenu = () => {}; this.api = { render: (d) => { lastBoard = d; renderInbox(d); }, go: doForYou, close: closeReleaseView, message: releaseViewMessage, sync: (d) => { lastBoard = d; syncReleaseView(d); }, flush: flushReleaseDraft, menu: (n) => { openRowMenu({}, n); return document.getElementById("layer").innerHTML; } };', ctx);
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
    assert.ok(busy.includes('確認の画面を開く') && busy.includes(`href="${PAGE}"`));
    assert.ok(!monitorPage(item({ aiStatus: 'EPIC Decomposed', hitl: false, releasePageUrl: null })).menu(7).includes('確認の画面を開く'));
    // claude.ai のページを作れなかった確認でも、人間の番なら画面は見られる
    const noPage = monitorPage(item({ releasePageUrl: null })).menu(7);
    assert.ok(noPage.includes('確認の画面を開く') && noPage.includes('確認の結果を書く') && !noPage.includes('確認ページを開く'));
    // 設計の順番を待つ EPIC でも、同じ画面を開く項目を 2 つ出さない
    const kept = monitorPage(item({ status: 'Backlog', agreed: false })).menu(7);
    assert.ok(kept.includes('確認の画面を開く') && !kept.includes('確かめる<'));
    // 確認を時間切れで区切った EPIC（🙋 で続きを待つ）でも、いままで開けた確認ページを消さない
    const paused = monitorPage(item({ aiStatus: 'Awaiting Continuation' })).menu(7);
    for (const t of ['確認の画面を開く', `href="${PAGE}"`, '確認ページの答えを AI に渡す']) assert.ok(paused.includes(t), t);
});
test('モニター: claude.ai へのリンク（窓の上・⋯・画面の中）は、行き先が https://claude.ai/ のときだけ出す（#6351）', async () => {
    for (const [url, shown] of [[PAGE, true], ['https://evil.example/artifact/abc', false], ['https://claude.ai.evil.example/abc', false], ['https://claude.ai@evil.example/abc', false]]) {
        const p = monitorPage(item({ releasePageUrl: url }));
        assert.strictEqual(p.menu(7).includes('確認ページを開く'), shown, `⋯ ${url}`);
        assert.strictEqual(p.menu(7).includes(url), shown, url);
        await p.go(7, null);
        assert.deepStrictEqual([p.el('relviewpage').hidden, p.el('relviewpage').href], [!shown, shown ? url : '#'], `窓 ${url}`);
        const d = dataOf((await world({ item: { releasePageUrl: url } }).view()).html);
        assert.strictEqual(d.monitor.pageUrl, shown ? url : null, `画面の中 ${url}`);
    }
});
test('窓の iframe は、モニターの合言葉に届かない（allow-same-origin を付けない）', () => {
    const tag = MONITOR_HTML.slice(MONITOR_HTML.indexOf('<iframe'), MONITOR_HTML.indexOf('</iframe>'));
    assert.match(tag, /sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"/);
});

// ---- 答えを 1 回で届ける（#6076） ----
function answering(reply) {
    const calls = [];
    const p = monitorPage(item(), async (u, b, o) => { calls.push([u, b, o.keepalive]); return (reply && reply(u, b)) || { status: 200, body: { ok: true } }; });
    p.go(7, null);
    const got = [];
    const win = p.el('relviewframe').contentWindow = { postMessage: (m) => got.push(JSON.parse(JSON.stringify(m))) };
    const say = (data, source = win) => p.message({ source, data });
    say({ type: 'autopilot:ready', turn: { key: 'human', open: true } });
    return { ...p, calls, got, say };
}
const tick = () => new Promise((r) => setImmediate(r));
const PATCH = { round: 5, results: { R1: { verdict: 'ng', note: 'a', title: 't' } } };
const SEEN = { results: { R1: { verdict: 'ng', note: 'a' } }, decisions: {}, comment: '' };
test('窓: 送ると、書きかけを先に保存してから、1 回だけ送る。Issue の番号は親が決め、知らない窓と操作は聞かない', async () => {
    const p = answering();
    p.say({ type: 'autopilot:send', round: 5, seen: SEEN }, {});
    p.say({ type: 'autopilot:delegate', issue: 99 });
    await tick();
    assert.strictEqual(p.calls.length, 0);
    p.say({ type: 'autopilot:draft', patch: { ...PATCH, issue: 99 } });
    p.say({ type: 'autopilot:send', issue: 99, round: 5, seen: SEEN });
    p.say({ type: 'autopilot:send', issue: 99, round: 5, seen: SEEN });
    for (let i = 0; i < 6; i++) await tick();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.calls.map(([u, b]) => [u.split('?')[0], b.issue]))), [['/release-check/draft', 7], ['/release-check/review', 7]]);
    assert.deepStrictEqual(p.got.filter((m) => m.type === 'autopilot:sent').map((m) => m.ok), [true]);
});
test('窓: 書きかけを保存できなければ送らない。書いたものは持ち続け、次に保存する', async () => {
    let down = true;
    const p = answering((u) => (down && u.includes('draft') ? { status: 500, body: { message: '保存できませんでした' } } : null));
    p.say({ type: 'autopilot:draft', patch: PATCH });
    p.say({ type: 'autopilot:send', round: 5, seen: SEEN });
    for (let i = 0; i < 6; i++) await tick();
    assert.ok(!p.calls.some(([u]) => u.includes('review')));
    const last = p.got.filter((m) => m.type === 'autopilot:sent').pop();
    assert.deepStrictEqual([last.ok, /送りませんでした/.test(last.message)], [false, true]);
    down = false; p.calls.length = 0;
    p.say({ type: 'autopilot:draft', patch: { round: 5, results: { R2: { verdict: 'ok', note: '' } } } });
    await p.flush(7);
    assert.deepStrictEqual(Object.keys(p.calls[0][1].results).sort(), ['R1', 'R2']);
});
test('窓: 閉じるときは、書きかけをすぐ保存する', async () => {
    const p = answering();
    p.say({ type: 'autopilot:draft', patch: PATCH });
    p.close();
    await tick(); await tick();
    assert.deepStrictEqual([p.calls.length, p.calls[0][1].results.R1.note, p.calls[0][1].event], [1, 'a', 'close']);
});
test('窓: 長い書きかけは keepalive を付けずに保存する（64KB を超えると、ブラウザが送らない）', async () => {
    const p = answering();
    for (const note of ['a', 'あ'.repeat(20000)]) { p.say({ type: 'autopilot:draft', patch: { round: 5, results: { R1: { verdict: 'ng', note } } } }); await p.flush(7); }
    assert.deepStrictEqual(p.calls.map((c) => c[2]), [true, false]);
});
test('窓: 板が AI の番に変わったら中の画面を閉じさせ、人間の番に戻ったら読み直す', () => {
    const p = answering();
    const src = p.el('relviewframe').src; p.el('relviewframe').src = 'x';
    p.sync({ items: [item({ turn: { state: 'fixing', stale: false, at: 1 } })], running: [], finished: [] });
    assert.deepStrictEqual(p.got.filter((m) => m.type === 'autopilot:turn').map((m) => m.turn.key), ['fixing']);
    p.sync({ items: [item({ turn: { state: 'fixing', stale: false, at: 1 } })], running: [], finished: [] });
    assert.strictEqual(p.got.filter((m) => m.type === 'autopilot:turn').length, 1, '同じなら伝えない');
    p.sync({ items: [item()], running: [], finished: [] });
    assert.strictEqual(p.el('relviewframe').src, src);
});

test('AI の番のあいだに返事が増えたら、開いたままの画面を読み直す。人間の番では読み直さない（#6079・D18）', () => {
    const start = MONITOR_HTML.indexOf('let relViewIssue');
    assert.ok(start > 0);
    const src = scriptOf(MONITOR_HTML);
    const cut = (name) => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
    const ctx = vm.createContext({ loads: [], told: [] });
    vm.runInContext(['let relViewIssue = 7, relPageTurn, relSending = false, relReply, relSig;', cut('epicHalted'), cut('answerTurn'), cut('approveSig'), cut('seenOnGithub'), cut('reloadForApprove'), cut('syncReleaseView'), cut('replySeen'), 'function loadReleaseView(n) { loads.push(n); } function showReleaseTurn(t) { told.push(t.key); relPageTurn = t; }',
        'this.sync = (item) => syncReleaseView({ items: [item], running: [] }); this.start = (t, item) => { relPageTurn = t; relReply = replySeen({ items: [item] }, 7); loads.length = 0; };'].join('\n'), ctx);
    const reading = (left) => item({ hitl: false, aiStatus: 'EPIC Decomposed', releaseReply: { round: 5, left, fix: [], stale: false } });
    ctx.start({ key: 'reading', open: false, note: 'x' }, reading(['R1', 'R2']));
    ctx.sync(reading(['R1', 'R2']));
    assert.strictEqual(ctx.loads.length, 0);
    ctx.sync(reading(['R2']));
    ctx.sync(reading(['R2']));
    assert.strictEqual(ctx.loads.length, 1);
    const human = (left) => item({ releaseReply: { round: 5, left, fix: [], stale: false } });
    ctx.start({ key: 'human', open: true, note: '' }, human(['R1']));
    ctx.sync(human([]));
    assert.strictEqual(ctx.loads.length, 0);
});

test('「認める」のあいだにコンフリクトの様子だけが変わったら、画面を作り直さずに確かめ直す（打っている理由のフォーカスを取らない）。版が変わったら読み直す', async () => {
    const src = scriptOf(MONITOR_HTML);
    const cut = (name) => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
    const ctx = vm.createContext({ loads: [], checks: [] });
    vm.runInContext(['let relViewIssue = 7, relPageTurn, relSending = false, relReply, relSig;', cut('epicHalted'), cut('answerTurn'), cut('approveSig'), cut('seenOnGithub'), cut('reloadForApprove'), cut('syncReleaseView'), cut('replySeen'),
        'function loadReleaseView(n) { loads.push(n); } function checkReleaseApprove(n) { checks.push(n); } function showReleaseTurn(t) { relPageTurn = t; } function flushReleaseDraft() { return Promise.resolve(true); }',
        'this.start = (it) => { const d = { items: [it], running: [] }; relPageTurn = answerTurn(it, {}); relReply = replySeen(d, 7); relSig = approveSig(d, 7); }; this.sync = (it) => syncReleaseView({ items: [it], running: [] });'].join('\n'), ctx);
    const wait = (head, mergeable) => item({ releaseMerge: { round: 5, pr: 9, head: 'a' }, prs: [{ number: 9, state: 'OPEN', head, mergeable }] });
    ctx.start(wait('a', 'MERGEABLE'));
    ctx.sync(wait('a', 'UNKNOWN'));
    ctx.sync(wait('a', 'UNKNOWN'));
    await new Promise(setImmediate);
    assert.deepStrictEqual([ctx.loads.length, ctx.checks.length], [0, 1]);
    ctx.sync(wait('b', 'UNKNOWN'));
    await new Promise(setImmediate);
    assert.deepStrictEqual([ctx.loads.length, ctx.checks.length], [1, 1]);
});

// ---- 認める（#6080）: 確かめてから GitHub を開く。画面と作業机の行が同じ道を通る ----
function mergeWindow(answer) {
    const src = scriptOf(MONITOR_HTML);
    const cut = (name) => { const i = src.indexOf('async function ' + name + '('); assert.ok(i > 0, name); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
    const tab = { closed: 0, location: {}, document: { body: {} }, close() { this.closed++; } };
    const ctx = vm.createContext({ tab, ops: [], queries: [], opened: 0 });
    vm.runInContext(['const window = { open: () => { opened++; return tab; } }; function safeHref(u) { return /^https:/.test(u) ? u : "#"; }',
        'async function runOp(o) { ops.push(o.op); queries.push(o.query); const a = ' + JSON.stringify(answer) + '; if (!a) return null; if (a.ok) o.onOk(a); else o.onErr({ status: 409, body: a, message: "raw" }); }',
        cut('askMergeCheck'), cut('openMergePr'), cut('checkReleaseApprove'), 'let relCheckTimer, relViewIssue = 7; const document = { hidden: false }; const seenOnGithub = () => false; const findItem = () => null; const tellApprove = () => {}; function clearTimeout() {}', 'this.go = () => openMergePr(7); this.auto = () => checkReleaseApprove(7);'].join('\n'), ctx);
    return ctx;
}
test('GitHub を開く: 確かめが通ったときだけ、先に開いたタブが PR に移る。通らなければタブを閉じて理由を返す（B10）', async () => {
    const ok = mergeWindow({ ok: true, url: 'https://github.com/o/r/pull/9' });
    const r = await ok.go();
    assert.deepStrictEqual([ok.opened, ok.tab.location.href, ok.tab.closed, r.blocked, ok.ops[0]], [1, 'https://github.com/o/r/pull/9', 0, false, 'release-check/merge-check']);
    const no = mergeWindow({ message: '版が変わりました' });
    const x = await no.go();
    assert.deepStrictEqual([no.tab.location.href, no.tab.closed, x.result.ok, x.result.message], [undefined, 1, false, '版が変わりました']);
    const busy = mergeWindow(null);
    assert.match((await busy.go()).result.message, /いま確かめています/);
    assert.strictEqual(busy.tab.closed, 1);
    const blocked = mergeWindow({ ok: true, url: 'https://github.com/o/r/pull/9' });
    blocked.tab = null;
    assert.strictEqual((await blocked.go()).blocked, true);
});
test('画面を開いているあいだの自動の確かめだけが、自動の印を付けて頼む（#6214）', async () => {
    const w = mergeWindow({ ok: true, url: 'https://github.com/o/r/pull/9' });
    await w.auto();
    await w.go();
    assert.strictEqual(JSON.stringify(w.queries), '[{"issue":7,"auto":1},{"issue":7}]');
});
test('確かめのボタンは無い。作業机の行も、押したその場で確かめて開く（B10 の「消えるもの」）', () => {
    for (const t of ['🔄 もう一度確かめる', 'inbox-merge-open"']) assert.ok(!MONITOR_HTML.includes(t), t);
    assert.match(MONITOR_HTML, /await openMergePr\(w\.issue, btn\)/);
    const a = humanAction(item({ agreed: true, tracker: true, releaseMerge: { pr: 9, head: 'a'.repeat(40), round: 5 } }), { now: 1 });
    assert.deepStrictEqual([a.act, a.secondary.act], ['merge-epic', 'open-review']);
});

// ---- 送れなかったとき（R4・R10） ----
const tick6 = async () => { for (let i = 0; i < 8; i++) await tick(); };
const SHUT = (key, boardAt) => ({ key, label: 'x', tone: key === 'checking' ? 'ai' : 'idle', note: '訳', open: false, boardAt });
test('窓: GitHub を読んで断った番は、板が古いあいだ戻さない。板が新しくなっても人間の番なら 1 回だけ読み直し、板も同じ番なら読み直さない（R4）', async () => {
    const closed = { ...require('../src/release-turn').answerTurn(null, {}), boardAt: 100 };
    const checking = { ...require('../src/release-turn').answerTurn(item({ hitl: false }), {}), boardAt: 100 };
    for (const [turn, after] of [[closed, item({ status: 'Close' })], [closed, null], [checking, item({ hitl: false })]]) {
        const p = answering((u) => (u.includes('review') ? { status: 409, body: { message: '送りませんでした。', turn } } : null));
        p.say({ type: 'autopilot:send', round: 5, seen: SEEN }); await tick6();
        assert.strictEqual(p.got.filter((m) => m.type === 'autopilot:sent').pop().turn.key, turn.key);
        const frame = p.el('relviewframe'); frame.src = 'x'; p.got.length = 0;
        const sync = (it, updatedAt) => p.sync({ updatedAt, items: it ? [it] : [], running: [], finished: [] });
        sync(item(), 100); sync(item(), 100);
        assert.deepStrictEqual([frame.src, p.got.length], ['x', 0], `${turn.key}: 板が古い`);
        sync(after, 200); sync(after, 200);
        assert.deepStrictEqual([frame.src, p.got.length], ['x', 0], `${turn.key}: 板も同じ番。理由を消さない`);
        sync(item(), 300); sync(item(), 300);
        assert.match(frame.src, /issue=7/, `${turn.key}: 板が人間の番に戻った`);
        frame.src = 'x'; p.say({ type: 'autopilot:ready', turn: { ...turn, boardAt: 300 } }); sync(item(), 300);
        assert.strictEqual(frame.src, 'x', 'GitHub では、まだ閉じている。同じ板では繰り返さない');
    }
});
test('窓: 断ったあとで AI が進んだら、板が古くても、その番を伝える', async () => {
    const p = answering((u) => (u.includes('review') ? { status: 409, body: { message: 'x', turn: SHUT('checking', 100) } } : null));
    p.say({ type: 'autopilot:send', round: 5, seen: SEEN }); await tick6(); p.got.length = 0;
    p.sync({ updatedAt: 100, items: [item({ turn: { state: 'fixing', stale: false, at: 1 } })], running: [], finished: [] });
    assert.deepStrictEqual(p.got.filter((m) => m.type === 'autopilot:turn').map((m) => m.turn.key), ['fixing']);
});
test('窓: ［まだ出さない］を断った番も、板が古いあいだ「認める」に戻さない（R4）', async () => {
    const it = item({ releaseMerge: { round: 5, pr: 9, head: 'a' }, prs: [{ number: 9, state: 'OPEN', head: 'a' }] });
    const p = answering((u) => (u.includes('review') ? { status: 409, body: { message: 'x', turn: SHUT('closed', 100) } } : null));
    p.sync({ updatedAt: 100, items: [it], running: [], finished: [] }); p.say({ type: 'autopilot:ready', turn: { key: 'approve', open: false, note: '' } });
    p.say({ type: 'autopilot:notyet', round: 5, reason: 'まだ', version: 'a' }); await tick6();
    p.got.length = 0; p.el('relviewframe').src = 'x';
    p.sync({ updatedAt: 100, items: [it], running: [], finished: [] });
    assert.deepStrictEqual([p.got.length, p.el('relviewframe').src], [0, 'x']);
});
test('窓: 長すぎて断られた言葉だけを持ち続ける。ほかの保存が通っても「保存しました」と言わず、送らない。短くすると送れる（R10）', async () => {
    const MAX = 20000;
    const p = answering((u, b) => {
        if (!u.includes('draft')) return null;
        const long = Object.entries(b.results || {}).filter(([, r]) => r.note.length > MAX).map(([id]) => id).concat(['comment', 'notYet'].filter((k) => (b[k] || '').length > MAX));
        return long.length ? { status: 400, body: { code: 'too-long', long, message: long.join('・') + ' が長すぎて保存できません。' } } : null;
    });
    const drafts = () => p.calls.filter(([u]) => u.includes('draft')).map(([, b]) => b);
    p.say({ type: 'autopilot:draft', patch: { round: 5, event: 'open', comment: 'c', results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: 'x'.repeat(MAX + 1) } } } });
    await p.flush(7);
    p.say({ type: 'autopilot:draft', patch: { round: 5, results: { R1: { verdict: 'ng', note: 'b' } } } });
    await p.flush(7);
    assert.deepStrictEqual([Object.keys(drafts()[1].results).sort(), drafts()[1].comment, drafts()[1].event], [['R1', 'R2'], undefined, undefined], '保存できたものは、もう一度送らない');
    assert.ok(p.got.filter((m) => m.type === 'autopilot:saved').every((m) => m.ok === false));
    p.say({ type: 'autopilot:send', round: 5, seen: SEEN }); await tick6();
    const last = p.got.filter((m) => m.type === 'autopilot:sent').pop();
    assert.deepStrictEqual([last.ok, last.message, p.calls.some(([u]) => u.includes('review'))], [false, '送りませんでした。R2 が長すぎて保存できません。', false]);
    // 画面を読み直したら、持っている言葉を戻す
    p.say({ type: 'autopilot:ready', turn: { key: 'human', open: true } });
    assert.strictEqual(p.got.filter((m) => m.type === 'autopilot:pending').pop().patch.results.R2.note.length, MAX + 1);
    await tick6();
    // 届いている答えの続きは、送っていない言葉に止められない
    p.say({ type: 'autopilot:resume', round: 5 }); await tick6();
    assert.ok(p.calls.some(([u, b]) => u.includes('review') && b.resume));
    p.calls.length = 0;
    p.say({ type: 'autopilot:draft', patch: { round: 5, results: { R2: { verdict: 'ng', note: '短く' } } } });
    p.say({ type: 'autopilot:send', round: 5, seen: SEEN }); await tick6();
    assert.deepStrictEqual(p.calls.map(([u]) => u.split('?')[0]), ['/release-check/draft', '/release-check/review']);
});
test('窓: 断られても人間の番のまま（次の回になった・GitHub を読めない）・マージ済みなら、板が古くても新しくても、画面を作り直さない（R4）', async () => {
    const human = { key: 'human', label: '人間の番', tone: 'human', note: '', open: true };
    const merged = require('../src/release-turn').answerTurn(null, { finished: {} });
    for (const [status, turn, later] of [[409, human, null], [502, human, null], [409, merged, { issue: 7, toProd: true, doneAt: null }]]) {
        const p = answering((u) => (u.includes('review') ? { status, body: { message: '送りませんでした。', turn } } : null));
        p.say({ type: 'autopilot:send', round: 5, seen: SEEN }); await tick6();
        p.got.length = 0; p.el('relviewframe').src = 'x';
        for (const at of [100, 200]) p.sync({ updatedAt: at, items: [item()], running: [], finished: [] });
        if (later) p.sync({ updatedAt: 300, items: [], running: [], finished: [later] });
        assert.deepStrictEqual([p.got.length, p.el('relviewframe').src], [0, 'x'], `${status} ${turn.key}`);
    }
});
test('窓: 「認める」では、直す欄の無い長すぎる言葉が［まだ出さない］を止めない。理由そのものが長すぎるときだけ止める（R10・D41）', async () => {
    for (const [patch, sent] of [[{ round: 5, results: { R2: { verdict: 'ng', note: 'x' } } }, true], [{ round: 5, notYet: 'x' }, false]]) {
        const long = patch.notYet ? ['notYet'] : ['R2'];
        const p = answering((u) => (u.includes('draft') ? { status: 400, body: { code: 'too-long', long, message: '長すぎて保存できません。' } } : null));
        p.say({ type: 'autopilot:draft', patch });
        p.say({ type: 'autopilot:notyet', round: 5, reason: 'まだ早い', version: 'a' }); await tick6();
        assert.strictEqual(p.calls.some(([u, b]) => u.includes('review') && b.notYet.reason === 'まだ早い'), sent, long[0]);
        if (!sent) assert.match(p.got.filter((m) => m.type === 'autopilot:notyet-sent').pop().message, /送りませんでした。長すぎて/);
    }
});
test('窓: 前の回の長すぎる言葉は、新しい回の画面が開いたら、いまの回を添えて渡し、移った言葉が見えるように 1 回だけ読み直す（R10）', async () => {
    const p = answering((u, b) => (!u.includes('draft') || b.round === 6 ? null
        : b.current === 6 ? { status: 409, body: { code: 'stale-round', message: '観点が新しくなりました。' } } : { status: 400, body: { code: 'too-long', long: ['R2'], message: '長すぎて保存できません。' } }));
    p.say({ type: 'autopilot:draft', patch: { round: 5, results: { R2: { verdict: 'ng', note: 'x' } } } }); await p.flush(7);
    const frame = p.el('relviewframe'); frame.src = 'x'; p.calls.length = 0;
    const open6 = async () => { p.say({ type: 'autopilot:ready', round: 6, turn: { key: 'human', open: true } }); await tick(); p.say({ type: 'autopilot:draft', patch: { round: 6, event: 'open' } }); await tick6(); await p.flush(7); };
    await open6();
    assert.deepStrictEqual(p.calls.map(([, b]) => [b.round, b.current]), [[5, 6], [6, 6]]);
    assert.match(frame.src, /issue=7/);
    frame.src = 'x'; await open6();
    assert.strictEqual(frame.src, 'x');
});
