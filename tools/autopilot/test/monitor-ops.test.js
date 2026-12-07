'use strict';
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const { MONITOR_HTML } = require('../src/monitor');
const { BACKGROUND_ACTION_PATHS } = require('../src/monitor-actions');
const ops = require('../src/monitor-ops');
const { FAILURE_CLIENT_FNS } = require('../src/monitor-failures');
const { delegateTargets } = require('../src/human-action');

const {
    TOAST_OK_MS, TOAST_ERR_MS, MONITOR_OPERATIONS, OP_LABELS,
    opKey, opUrl, opKeyForControl, settleWatchedJobs, runningJobKeys, runningJobsByIssue, jobToast, isNotNowError, markNoResponse, isNoResponseError, NO_RESPONSE_MESSAGE, OPS_CLIENT_FNS,
} = ops;

// ---- 操作の一覧（漏れの検出） ----

/** HTML の中で操作の部品に渡している op の名前（runOp と、EPIC の子をまとめて任せる opUrl・学びの 2 つの口） */
function opsUsedInHtml() {
    const used = new Set();
    for (const m of MONITOR_HTML.matchAll(/runOp\(\{ op: '([^']+)'/g)) used.add(m[1]);
    for (const m of MONITOR_HTML.matchAll(/opUrl\('([^']+)'/g)) used.add(m[1]);
    // 学びの欄は押したときの状態で口を選ぶ（op を変数で渡す）
    for (const m of MONITOR_HTML.matchAll(/'(learnings\/(?:pr|merge))'/g)) used.add(m[1]);
    return used;
}

test('操作の一覧: モニターの POST はすべて一覧にあり、一覧の操作はすべてモニターで使う（#2874）', () => {
    const listed = new Set(MONITOR_OPERATIONS.map((o) => o.op));
    assert.strictEqual(listed.size, MONITOR_OPERATIONS.length, '一覧に重複が無い');
    const used = opsUsedInHtml();
    for (const op of used) assert.ok(listed.has(op), `${op} が MONITOR_OPERATIONS に無い`);
    for (const op of listed) assert.ok(used.has(op), `${op} をモニターのどこでも使っていない`);
    // 人間の言葉がそろっている
    for (const o of MONITOR_OPERATIONS) assert.ok(o.label && OP_LABELS[o.op] === o.label, o.op);
});

test('操作の一覧: POST は opPost の 1 か所だけで送る（部品を通らない操作を作らない）', () => {
    const posts = MONITOR_HTML.match(/method:\s*['"]POST['"]/g) || [];
    assert.strictEqual(posts.length, 1, 'POST を書くのは opPost だけ');
    assert.match(MONITOR_HTML, /async function opPost\(path, body\) \{\n {2}const r = await fetch\(path, \{ method: 'POST'/);
    // 古い送り方（postJson・その場の fetch().then(refresh)・alert）を残さない
    assert.doesNotMatch(MONITOR_HTML, /postJson\(/);
    assert.doesNotMatch(MONITOR_HTML, /\balert\(/);
    // opPost を直に呼ぶのは runOp の中と、EPIC の子をまとめて任せるところ（runOp の run の中）だけ
    const direct = (MONITOR_HTML.match(/await opPost\(/g) || []).length;
    assert.strictEqual(direct, 2);
});

test('操作の一覧: 後ろで続ける操作は daemon が後ろへ回せる口だけ（#2873 の BACKGROUND_ACTION_PATHS）', () => {
    for (const o of MONITOR_OPERATIONS.filter((x) => x.background)) {
        assert.ok(BACKGROUND_ACTION_PATHS.has('/' + o.op), o.op);
    }
    // HTML で background: true を付けた操作は、一覧でも background
    for (const m of MONITOR_HTML.matchAll(/runOp\(\{ op: '([^']+)'[^}]*?background: true/g)) {
        assert.ok(MONITOR_OPERATIONS.find((o) => o.op === m[1]).background, m[1]);
    }
});

test('MONITOR_HTML: 部品の純粋関数を verbatim で埋め込み、トーストの長さは 4 秒 / 10 秒（design-system.md 11 節）', () => {
    for (const fn of OPS_CLIENT_FNS) assert.ok(MONITOR_HTML.includes(String(fn)), fn.name);
    assert.strictEqual(TOAST_OK_MS, 4000);
    assert.strictEqual(TOAST_ERR_MS, 10000);
    assert.ok(MONITOR_HTML.includes('const TOAST_OK_MS = 4000;'));
    assert.ok(MONITOR_HTML.includes('const TOAST_ERR_MS = 10000;'));
    assert.match(MONITOR_HTML, /setTimeout\(\(\) => t\.remove\(\), isErr \? TOAST_ERR_MS : TOAST_OK_MS\);/);
    // fetch の包みの「daemon とつながりません」も同じ長さ
    assert.match(MONITOR_HTML, /setTimeout\(\(\) => t\.remove\(\), TOAST_ERR_MS\);/);
    assert.doesNotMatch(MONITOR_HTML, /2600|6000\)/);
    // 回る印は 14px・0.8 秒、動きを減らす設定では止めずに 2.4 秒
    assert.match(MONITOR_HTML, /button\.op-busy::after \{[^}]*width: 14px; height: 14px;[^}]*animation: spin \.8s linear infinite; \}/);
    assert.match(MONITOR_HTML, /button\.op-busy::after \{ animation-duration: 2\.4s; \}/);
    // 行の「処理中」の札は AI の色
    assert.match(MONITOR_HTML, /\.opbusy \{[^}]*color: var\(--ap-ai\); background: var\(--ap-ai-wash\);/);
    for (const where of ['observing + busyBadge(it.issue)', 'busyBadge(e ? e.issue : null)', 'ilink(w.issue, w.url) + busyBadge(w.issue)']) {
        assert.ok(MONITOR_HTML.includes(where), where);
    }
});

// ---- 純粋関数 ----

test('opKey: Issue があれば op:番号、無ければ op だけ', () => {
    assert.strictEqual(opKey('delegate', 7), 'delegate:7');
    assert.strictEqual(opKey('tick'), 'tick');
    assert.strictEqual(opKey('tick', null), 'tick');
});

test('opUrl: 後ろで続ける操作は async=1 と issue を付ける（URL に issue があれば重ねない）', () => {
    assert.strictEqual(opUrl('delegate', { background: true, issue: 7 }), '/delegate?async=1&issue=7');
    assert.strictEqual(opUrl('release-check/merge', { background: true, issue: 9, query: { issue: 9 } }), '/release-check/merge?issue=9&async=1');
    assert.strictEqual(opUrl('tick', { background: true }), '/tick?async=1');
    assert.strictEqual(opUrl('tasks/run', { query: { id: 'a b' } }), '/tasks/run?id=a%20b');
    assert.strictEqual(opUrl('answer', { background: false, issue: 3 }), '/answer');
    assert.strictEqual(opUrl('pause'), '/pause');
});

test('opKeyForControl: 描き直したボタンから操作の鍵を決める', () => {
    assert.strictEqual(opKeyForControl({ opKey: 'priority:5' }), 'priority:5');
    assert.strictEqual(opKeyForControl({ id: 'ticknow' }), 'tick');
    assert.strictEqual(opKeyForControl({ id: 'refreshboard' }), 'refresh');
    assert.strictEqual(opKeyForControl({ act: 'delegate', issue: '7' }), 'delegate:7');
    assert.strictEqual(opKeyForControl({ act: 'rel-collect', issue: '7' }), 'delegate:7');
    assert.strictEqual(opKeyForControl({ act: 'ans-go', issue: '8' }), 'answer:8');
    assert.strictEqual(opKeyForControl({ act: 'ans-save', issue: '8' }), 'answer:8');
    assert.strictEqual(opKeyForControl({ act: 'fy-do', issue: '9', fyAct: 'merge-epic' }), 'release-check/merge:9');
    assert.strictEqual(opKeyForControl({ act: 'fy-ask', issue: '9', fyAct: 'resolve' }), 'resolve-conflict:9');
    assert.strictEqual(opKeyForControl({ act: 'fy-do', issue: '9', fyAct: 'open' }), null);
    assert.strictEqual(opKeyForControl({ act: 'exp' }), null);
    assert.strictEqual(opKeyForControl({}), null);
});

test('settleWatchedJobs: 済んだ・走っている・記録に無い（再起動）に分ける', () => {
    const watched = [{ jobId: 'a' }, { jobId: 'b' }, { jobId: 'c' }, { jobId: 'd' }];
    const jobs = [
        { id: 'a', status: 'done' }, { id: 'b', status: 'failed', error: 'x' }, { id: 'c', status: 'running' },
    ];
    const r = settleWatchedJobs(watched, jobs);
    assert.deepStrictEqual(r.settled.map((x) => [x.watch.jobId, x.job.status]), [['a', 'done'], ['b', 'failed']]);
    assert.deepStrictEqual(r.pending.map((x) => x.jobId), ['c']);
    assert.deepStrictEqual(r.lost.map((x) => x.jobId), ['d']);
    assert.deepStrictEqual(settleWatchedJobs([], null), { settled: [], lost: [], pending: [] });
    // 受け付けより前に読み始めた /board に無いのは、まだ載っていないだけ（消えたとみなさない）
    const late = settleWatchedJobs([{ jobId: 'x', at: 2000 }, { jobId: 'y', at: 1000 }], [], 1500);
    assert.deepStrictEqual(late.pending.map((x) => x.jobId), ['x']);
    assert.deepStrictEqual(late.lost.map((x) => x.jobId), ['y']);
});

test('runningJobKeys / runningJobsByIssue: 走っている操作だけ（行の「処理中」の札）', () => {
    const jobs = [
        { action: 'answer', issue: 7, status: 'running' }, { action: 'delegate', issue: 7, status: 'running' },
        { action: 'delegate', issue: 7, status: 'running' }, { action: 'tick', issue: null, status: 'running' },
        { action: 'delegate', issue: 8, status: 'done' },
    ];
    assert.deepStrictEqual(runningJobKeys(jobs), ['answer:7', 'delegate:7', 'delegate:7', 'tick']);
    assert.deepStrictEqual(runningJobsByIssue(jobs, OP_LABELS), { 7: '質問に答える・AI に任せる' });
    assert.deepStrictEqual(runningJobKeys(undefined), []);
});

test('jobToast: 既定の文は Issue の番号を先に置く', () => {
    assert.deepStrictEqual(jobToast({ action: 'delegate', issue: 7, status: 'done' }, OP_LABELS), { text: '#7 の「AI に任せる」が済みました', isErr: false });
    assert.deepStrictEqual(jobToast({ action: 'tick', issue: null, status: 'failed', error: 'boom' }, OP_LABELS),
        { text: '「tick を走らせる」ができませんでした: boom', isErr: true });
    assert.deepStrictEqual(jobToast({ action: 'answer', issue: 3, status: 'failed', code: 502 }, OP_LABELS).text, '#3 の「質問に答える」ができませんでした: HTTP 502');
});

// ---- runOp（モニターの中の部品）を vm で動かす ----

/** classList・dataset を持つ小さなボタン */
function fakeButton() {
    const classes = new Set();
    const attrs = {};
    return {
        disabled: false, dataset: {}, isConnected: true, offsetWidth: 10, title: '',
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
        setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, getAttribute: (k) => attrs[k],
        classes, attrs,
    };
}

/** getElementById が返す小さな要素（失敗の一覧の札・引き出し・ダイアログ） */
function fakeElements() {
    const els = {};
    return (id) => {
        if (!els[id]) {
            const classes = new Set();
            els[id] = { id, hidden: true, innerHTML: '', textContent: '', value: '', focus() {}, select() {},
                classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) } };
        }
        return els[id];
    };
}

function loadRunOp({ fetchImpl, buttons = [], navigator = {}, doc = {}, extraSrc = '' }) {
    const start = MONITOR_HTML.indexOf('// ---- 操作の部品（#2874）');
    const end = MONITOR_HTML.indexOf('\n// Size（triage', start);
    assert.ok(start > 0 && end > start);
    const toasts = [];
    const getElementById = fakeElements();
    const ctx = vm.createContext({
        OP_LABELS, esc: (x) => String(x), setTimeout, toasts, navigator, lastBoard: null,
        ilink: (n) => '#' + n, goBtn: (label, attrs) => '<button ' + attrs + '>' + label + '</button>', findItem: () => null,
        toast: (text, isErr, opts) => toasts.push(opts ? { text, isErr: Boolean(isErr), opts } : { text, isErr: Boolean(isErr) }),
        fetch: fetchImpl, delegateTargets, refresh: () => {},
        // doc: テストが activeElement などを足して、あとから書きかえられるよう、同じ物を document にする
        document: Object.assign(doc, {
            getElementById,
            querySelectorAll: (sel) => {
                if (sel === 'button.op-busy') return buttons.filter((b) => b.classList.contains('op-busy'));
                if (sel === 'button.op-held') return buttons.filter((b) => b.classList.contains('op-held'));
                return buttons;
            },
        }),
    });
    const fns = [...OPS_CLIENT_FNS, ...FAILURE_CLIENT_FNS].map(String).join('\n');
    vm.runInContext(fns + '\n' + MONITOR_HTML.slice(start, end) + '\n' + extraSrc
        + '\nthis.api = { runOp, delegateMany: typeof delegateMany === \'function\' ? delegateMany : null, settleJobs, busyOps, get heldOps() { return heldOps; }, get watched() { return watchedJobs; }, get busyByIssue() { return busyByIssue; },'
        + ' get localFailures() { return localFailures; }, get copied() { return copiedFailures; }, setBoard(d) { lastBoard = d; },'
        + ' renderFailures, currentFailures, openFailureRequest, copyFailureRequest, dismissFailure, clearFailures, runMenuAct, applyBusy, menuOps };', ctx);
    return { api: ctx.api, toasts, el: getElementById, ctx };
}

function jsonResponse(status, body) {
    return { ok: status < 400, status, json: async () => body };
}

test('runOp: 押した直後（通信の前）に回る印にし、二度押しを受け付けず、済んだら戻して成功のトースト', async () => {
    let release;
    const calls = [];
    const fetchImpl = (url, opt) => { calls.push([url, opt.method, opt.body]); return new Promise((r) => { release = () => r(jsonResponse(200, { priority: 'P1' })); }); };
    const btn = fakeButton();
    const { api, toasts } = loadRunOp({ fetchImpl, buttons: [btn] });
    const p = api.runOp({ op: 'priority', issue: 5, btn, body: { issue: 5, direction: 'up' }, ok: (j) => '#5 の優先度を ' + j.priority + ' にしました' });
    // 同じフレームのうちに: 押せない・aria-busy・回る印
    assert.strictEqual(btn.disabled, true);
    assert.strictEqual(btn.attrs['aria-busy'], 'true');
    assert.ok(btn.classes.has('op-busy'));
    // 二度押しは何もしない
    assert.strictEqual(await api.runOp({ op: 'priority', issue: 5, btn, body: {} }), null);
    await new Promise((r) => setImmediate(r));
    assert.strictEqual(calls.length, 1);
    assert.deepStrictEqual(calls[0].slice(0, 2), ['/priority', 'POST']);
    release();
    await p;
    assert.strictEqual(btn.disabled, false);
    assert.ok(!btn.classes.has('op-busy'));
    assert.ok(btn.classes.has('op-ok'), '成功したら地を一瞬光らせる');
    assert.deepStrictEqual(toasts, [{ text: '#5 の優先度を P1 にしました', isErr: false }]);
});

test('runOp: 失敗したらボタンを戻してもう一度押せるようにし、失敗のトースト（message を先に）', async () => {
    const fetchImpl = async () => jsonResponse(409, { error: 'busy', message: '#4 は処理中です' });
    const btn = fakeButton();
    const { api, toasts } = loadRunOp({ fetchImpl, buttons: [btn] });
    let seen = null;
    const r = await api.runOp({ op: 'later', issue: 4, btn, body: {}, onErr: (e) => { seen = e; } });
    assert.strictEqual(r, null);
    assert.strictEqual(btn.disabled, false);
    assert.ok(!btn.classes.has('op-busy'));
    assert.ok(!btn.classes.has('op-ok'));
    assert.strictEqual(seen.status, 409);
    assert.deepStrictEqual(toasts, [{ text: '#4 の「あとでやるを切りかえる」ができませんでした: #4 は処理中です', isErr: true }]);
});

// ---- 「いまはできない」の断り（#3026）: トーストだけ（「一覧で見る」なし）・失敗の一覧に載せない ----

test('isNotNowError: その場の応答の本文か、後ろの処理の job の notNow が true のときだけ', () => {
    assert.strictEqual(isNotNowError({ status: 409, body: { error: 'busy', notNow: true } }), true);
    assert.strictEqual(isNotNowError({ status: 'failed', code: 409, notNow: true }), true);
    assert.strictEqual(isNotNowError({ status: 409, body: { error: 'no open PR' } }), false);
    assert.strictEqual(isNotNowError({ notNow: 'yes' }), false);
    assert.strictEqual(isNotNowError(null), false);
    assert.strictEqual(isNotNowError(new Error('Failed to fetch')), false);
});

test('runOp: 「いまはできない」の断りは、失敗のトーストに「一覧で見る」を付けず、このページの一覧にも足さない', async () => {
    const fetchImpl = async () => jsonResponse(409, { ran: false, busy: true, error: 'tick already running', notNow: true });
    const btn = fakeButton();
    const { api, toasts } = loadRunOp({ fetchImpl, buttons: [btn] });
    assert.strictEqual(await api.runOp({ op: 'tick', btn }), null);
    // opts はページの中（vm）の物なので、JSON にして比べる
    assert.deepStrictEqual(JSON.parse(JSON.stringify(toasts)), [{ text: '「tick を走らせる」ができませんでした: tick already running', isErr: true, opts: { list: false } }]);
    assert.strictEqual(api.localFailures.length, 0);
    assert.strictEqual(btn.disabled, false, 'もう一度押せる');
});

test('settleJobs: 後ろの処理が「いまはできない」の断りで済んだら、「一覧で見る」なしの失敗のトースト', async () => {
    const fetchImpl = async () => jsonResponse(202, { accepted: true, jobId: 'j1' });
    const { api, toasts } = loadRunOp({ fetchImpl });
    await api.runOp({ op: 'tick', background: true, err: (m, x) => (x && x.code === 409 ? 'tick はもう走っています' : 'tick を走らせられませんでした: ' + m) });
    toasts.length = 0;
    api.settleJobs({ actions: { jobs: [{ id: 'j1', action: 'tick', issue: null, status: 'failed', code: 409, error: 'tick already running', notNow: true }] } });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(toasts)), [{ text: 'tick はもう走っています', isErr: true, opts: { list: false } }]);
    assert.strictEqual(api.localFailures.length, 0);
});

/** ⋯ のボタン（行の ⋯ は data-menu-key="row:<issue>"） */
function fakeMenuButton(menuKey) {
    const b = fakeButton();
    b.dataset.menuKey = menuKey;
    return b;
}

test('⋯ の項目: 押した項目ではなく ⋯ のボタンを回し、描き直した ⋯ も回したまま、成功したら ⋯ を光らせる（#3025）', async () => {
    let release;
    const fetchImpl = () => new Promise((r) => { release = () => r(jsonResponse(200, { priority: 'P0' })); });
    const more = fakeMenuButton('row:5');
    const other = fakeMenuButton('row:6');
    const buttons = [more, other];
    const { api } = loadRunOp({ fetchImpl, buttons });
    // メニューの項目（setPriority など）は btn を渡さずに runOp を呼ぶ。⋯ の鍵は runMenuAct が渡す
    let p;
    api.runMenuAct(() => { p = api.runOp({ op: 'priority', issue: 5, body: { issue: 5, priority: 'P0' } }); }, 'row:5');
    assert.strictEqual(more.disabled, true, '押した直後に ⋯ を押せなくする');
    assert.ok(more.classes.has('op-busy'), '⋯ の中に回る印');
    assert.ok(!other.classes.has('op-busy'), 'ほかの行の ⋯ はそのまま');
    // 5 秒ごとの描き直しで ⋯ が作り直されても、通信中は回したまま
    const fresh = fakeMenuButton('row:5');
    buttons.splice(0, 1, fresh);
    api.applyBusy();
    assert.ok(fresh.classes.has('op-busy'));
    assert.strictEqual(fresh.disabled, true);
    release();
    await p;
    assert.ok(!fresh.classes.has('op-busy'));
    assert.strictEqual(fresh.disabled, false);
    assert.ok(fresh.classes.has('op-ok'), '成功したら ⋯ を光らせる');
    assert.deepStrictEqual(Object.keys(api.menuOps), [], '済んだら ⋯ の覚えを消す');
});

test('⋯ の項目: 失敗したら ⋯ を元に戻して押せるようにし、光らせない（#3025）', async () => {
    const fetchImpl = async () => jsonResponse(500, { error: 'boom' });
    const more = fakeMenuButton('row:4');
    const { api } = loadRunOp({ fetchImpl, buttons: [more] });
    let p;
    api.runMenuAct(() => { p = api.runOp({ op: 'later', issue: 4, body: {} }); }, 'row:4');
    assert.ok(more.classes.has('op-busy'));
    await p;
    assert.strictEqual(more.disabled, false);
    assert.ok(!more.classes.has('op-busy'));
    assert.ok(!more.classes.has('op-ok'));
});

test('上の ⋯ の項目（tick）: ⋯ を回し、受け付けたら ⋯ を戻して光らせる（後ろの処理のあいだ ⋯ は押せる・#3025）', async () => {
    const fetchImpl = async () => jsonResponse(202, { accepted: true, jobId: 'j9', action: 'tick' });
    const more = fakeMenuButton('global');
    const { api } = loadRunOp({ fetchImpl, buttons: [more] });
    const p = api.runOp({ op: 'tick', menu: 'global', background: true });
    assert.ok(more.classes.has('op-busy'));
    assert.strictEqual(more.disabled, true);
    await p;
    assert.ok(api.heldOps.has('tick'));
    assert.ok(!more.classes.has('op-busy'));
    assert.ok(!more.classes.has('op-held'), '⋯ はほかの項目のために押せるまま');
    assert.strictEqual(more.disabled, false);
    assert.ok(more.classes.has('op-ok'));
});

test('上の ⋯ の項目: 済んだら、外れていたフォーカスを ⋯ へ戻す。ほかへ動いたフォーカスは奪わない（#2525・#3025）', async () => {
    const body = { tag: 'body' };
    const doc = { body, activeElement: body };
    const fetchImpl = async () => jsonResponse(200, {});
    const more = fakeMenuButton('global');
    const focused = [];
    more.focus = () => { focused.push(more.disabled); doc.activeElement = more; };
    const { api } = loadRunOp({ fetchImpl, buttons: [more], doc });
    await api.runOp({ op: 'refresh', menu: 'global' });
    assert.deepStrictEqual(focused, [false], '押せるようにしてから ⋯ へ戻す');
    // 人間がほかの所へフォーカスを動かしていたら奪わない
    doc.activeElement = { tag: 'input' };
    await api.runOp({ op: 'refresh', menu: 'global' });
    assert.deepStrictEqual(focused, [false]);
});

test('⋯ の項目の配線: 行の ⋯ と上の ⋯ に鍵、メニューの項目は runMenuAct を通し、上の ⋯ の項目は menu を渡す（#3025）', () => {
    assert.match(MONITOR_HTML, /data-act="rowmenu" data-issue="' \+ issue \+ '" data-menu-key="row:' \+ issue \+ '"/);
    assert.match(MONITOR_HTML, /id="globalmenubtn" data-menu-key="global"/);
    assert.match(MONITOR_HTML, /const mk = openMenuKey; closeMenus\(\); if \(fn\) runMenuAct\(fn, mk\);/);
    for (const op of ['tick', 'refresh', 'current-status']) {
        assert.match(MONITOR_HTML, new RegExp("runOp\\(\\{ op: '" + op + "', menu: 'global'"), op);
    }
});

test('runOp: 後ろで続ける操作は受け付けたら戻し、処理中のあいだは押せず、/board で済んだらトースト', async () => {
    const calls = [];
    const fetchImpl = async (url) => { calls.push(url); return jsonResponse(202, { accepted: true, jobId: 'j1', action: 'delegate' }); };
    const btn = fakeButton();
    btn.dataset.act = 'delegate';
    btn.dataset.issue = '7';
    const { api, toasts } = loadRunOp({ fetchImpl, buttons: [btn] });
    const done = (j) => '#7 を AI に任せました（次は ' + j.nextPhase + '）';
    await api.runOp({ op: 'delegate', issue: 7, btn, background: true, body: { issue: 7 }, accepted: '#7 を受け付けました', done });
    assert.deepStrictEqual(calls, ['/delegate?async=1&issue=7']);
    assert.deepStrictEqual(toasts, [{ text: '#7 を受け付けました', isErr: false }]);
    assert.ok(!btn.classes.has('op-busy'), '受け付けたら回る印をやめる');
    assert.ok(btn.classes.has('op-held') && btn.disabled, '処理中のあいだは押せない');
    assert.ok(api.heldOps.has('delegate:7'));
    // 同じ操作は daemon に送らない
    assert.strictEqual(await api.runOp({ op: 'delegate', issue: 7, background: true, body: {} }), null);
    assert.strictEqual(calls.length, 1);
    // まだ走っている
    api.settleJobs({ actions: { jobs: [{ id: 'j1', action: 'delegate', issue: 7, status: 'running' }] } });
    assert.strictEqual(api.busyByIssue[7], 'AI に任せる');
    assert.strictEqual(toasts.length, 1);
    // 済んだ
    api.settleJobs({ actions: { jobs: [{ id: 'j1', action: 'delegate', issue: 7, status: 'done', result: { nextPhase: 'implement' } }] } });
    assert.deepStrictEqual(toasts[1], { text: '#7 を AI に任せました（次は implement）', isErr: false });
    assert.strictEqual(api.watched.length, 0);
    assert.ok(!api.heldOps.has('delegate:7'));
    assert.deepStrictEqual({ ...api.busyByIssue }, {});
});

test('runOp: 後ろの処理が失敗したら失敗のトースト、daemon の記録から消えたら「分かりませんでした」', async () => {
    let n = 0;
    const fetchImpl = async () => jsonResponse(202, { accepted: true, jobId: 'j' + (++n) });
    const { api, toasts } = loadRunOp({ fetchImpl });
    await api.runOp({ op: 'answer', issue: 3, background: true, body: {}, err: (m) => '#3 に答えられませんでした: ' + m });
    await api.runOp({ op: 'tick', background: true });
    toasts.length = 0;
    api.settleJobs({ actions: { jobs: [{ id: 'j1', action: 'answer', issue: 3, status: 'failed', error: 'github down', code: 502 }] } });
    assert.deepStrictEqual(toasts, [
        { text: '#3 に答えられませんでした: github down', isErr: true },
        { text: '「tick を走らせる」ができませんでした: daemon が再起動したため、結果が分かりませんでした', isErr: true },
    ]);
    assert.strictEqual(api.watched.length, 0);
});

// ---- daemon につながらない（#3027）: ブラウザの生の「Failed to fetch」ではなく「daemon とつながりません」 ----

test('markNoResponse / isNoResponseError: fetch が投げた TypeError（状態なし）にだけ印を付ける', () => {
    assert.strictEqual(NO_RESPONSE_MESSAGE, 'daemon とつながりません');
    for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']) {
        assert.strictEqual(isNoResponseError(markNoResponse(new TypeError(m))), true, m);
    }
    // ページの中（vm）の TypeError は別の realm なので、名前で見る
    assert.strictEqual(isNoResponseError(markNoResponse({ name: 'TypeError', message: 'Failed to fetch' })), true);
    // 印の無い TypeError（後ろの処理のバグ）は取り違えない
    assert.strictEqual(isNoResponseError(new TypeError('Cannot read properties of undefined')), false);
    const http = new Error('boom');
    http.status = 500;
    assert.strictEqual(isNoResponseError(markNoResponse(http)), false);
    assert.strictEqual(isNoResponseError(markNoResponse(new Error('Failed to fetch'))), false);
    assert.strictEqual(markNoResponse(null), null);
    assert.strictEqual(isNoResponseError(null), false);
    assert.strictEqual(isNoResponseError('Failed to fetch'), false);
});

test('runOp: daemon につながらないときは、トーストも一覧の行も「daemon とつながりません」にする（#3027）', async () => {
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const { api, el, toasts } = loadRunOp({ fetchImpl });
    await api.runOp({ op: 'refresh', err: (m) => 'GitHub から読み直せませんでした: ' + m });
    await api.runOp({ op: 'later', issue: 4, body: {} });
    assert.deepStrictEqual(toasts.map((t) => [t.text, t.isErr]), [
        ['GitHub から読み直せませんでした: daemon とつながりません', true],
        ['#4 の「あとでやるを切りかえる」ができませんでした: daemon とつながりません', true],
    ]);
    // 一覧には載るので「一覧で見る」を付ける
    assert.strictEqual(toasts[0].opts, undefined);
    // ブラウザの元の文は、一覧の行（と依頼文）に補足として残す
    assert.deepStrictEqual(JSON.parse(JSON.stringify(api.localFailures.map((f) => f.error))), [
        'daemon とつながりません（ブラウザの文: Failed to fetch）',
        'daemon とつながりません（ブラウザの文: Failed to fetch）',
    ]);
    assert.ok(el('pane-fail').innerHTML.includes('daemon とつながりません（ブラウザの文: Failed to fetch）'));
});

test('runOp: 後ろの処理（onOk）のバグの TypeError は「daemon とつながりません」にしない（#3027）', async () => {
    const fetchImpl = async () => jsonResponse(200, {});
    const { api, toasts } = loadRunOp({ fetchImpl });
    await api.runOp({ op: 'refresh', err: (m) => 'GitHub から読み直せませんでした: ' + m,
        onOk: () => { throw new TypeError('Cannot read properties of undefined'); } });
    // 送信は済んでいる（成功のトーストのあと onOk で落ちる）。失敗のトーストはブラウザの元の文のまま
    assert.strictEqual(toasts.length, 2);
    assert.deepStrictEqual([toasts[1].text, toasts[1].isErr],
        ['GitHub から読み直せませんでした: Cannot read properties of undefined', true]);
    assert.ok(!toasts[1].text.includes('daemon とつながりません'));
});

test('delegateMany: 子に届かなかったときも「daemon とつながりません」にし、失敗の一覧に足す（#3027）', async () => {
    const start = MONITOR_HTML.indexOf('let delegateGroupSeq = 0;');
    const end = MONITOR_HTML.indexOf('// 「AI に任せる」（人間待ちの行）', start);
    assert.ok(start > 0 && end > start);
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const { api, toasts } = loadRunOp({ fetchImpl, extraSrc: MONITOR_HTML.slice(start, end) });
    await api.delegateMany({ issue: 10, targets: [11, 12] }, null);
    assert.deepStrictEqual(toasts.map((t) => [t.text, t.isErr]), [
        ['#10: 0 件を任せ、#11・#12 は任せられませんでした: daemon とつながりません', true],
    ]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(api.localFailures.map((f) => [f.action, f.issue, f.error]))), [
        ['delegate', 12, 'daemon とつながりません（ブラウザの文: Failed to fetch）'],
        ['delegate', 11, 'daemon とつながりません（ブラウザの文: Failed to fetch）'],
    ]);
});

test('delegateMany: 子の 403（合言葉が古い）も、ふつうの操作と同じく失敗の一覧に足し、「一覧で見る」を付ける（#3202）', async () => {
    const start = MONITOR_HTML.indexOf('let delegateGroupSeq = 0;');
    const end = MONITOR_HTML.indexOf('// 「AI に任せる」（人間待ちの行）', start);
    const fetchImpl = async (url) => (url.includes('issue=11')
        ? jsonResponse(403, { error: 'forbidden: token' })
        : jsonResponse(500, { error: 'boom' }));
    const { api, toasts } = loadRunOp({ fetchImpl, extraSrc: MONITOR_HTML.slice(start, end) });
    await api.delegateMany({ issue: 10, targets: [11, 12] }, null);
    assert.deepStrictEqual(toasts.map((t) => [t.text, t.isErr, t.opts]), [
        ['#10: 0 件を任せ、#11・#12 は任せられませんでした: forbidden: token', true, undefined],
    ]);
    // 403 の子だけを足す（500 は daemon が記録するので足さない。runOp の catch と同じ）
    assert.deepStrictEqual(JSON.parse(JSON.stringify(api.localFailures.map((f) => [f.action, f.issue, f.status, f.error]))), [
        ['delegate', 11, 403, 'forbidden: token'],
    ]);
});

test('学びの PR のマージの断り（200 で merged:false）は失敗の一覧に載らないので、「一覧で見る」を付けない（#3202）', async () => {
    const start = MONITOR_HTML.indexOf("document.getElementById('lt-learn-btn').onclick");
    const end = MONITOR_HTML.indexOf("document.getElementById('lt-task-form').onsubmit", start);
    assert.ok(start > 0 && end > start);
    const fetchImpl = async () => jsonResponse(200, { merged: false, error: 'CI が通っていません' });
    const { api, toasts, el } = loadRunOp({ fetchImpl,
        extraSrc: 'let ltLearnAction = \'merge\'; function ltRefresh() {}\n' + MONITOR_HTML.slice(start, end) });
    await el('lt-learn-btn').onclick({ currentTarget: null });
    // opts はページの中（vm）の物なので、JSON にして比べる
    assert.deepStrictEqual(JSON.parse(JSON.stringify(toasts)), [
        { text: '学びの PR をマージできませんでした: CI が通っていません', isErr: true, opts: { list: false } },
    ]);
    assert.strictEqual(el('lt-learn-msg').textContent, 'CI が通っていません');
    assert.strictEqual(api.localFailures.length, 0);
});

test('EPIC のマージのあとに閉じきれなかった（200 で closed:false）ときは失敗のトーストにするが、一覧に載らないので「一覧で見る」を付けない（#3202）', async () => {
    const start = MONITOR_HTML.indexOf('const epicMergedMessage');
    const end = MONITOR_HTML.indexOf('// 「EPIC を閉じる」', start);
    assert.ok(start > 0 && end > start);
    const fetchImpl = async () => jsonResponse(200, { ok: true, issue: 9, pr: 90, closed: false, failed: ['close: boom'] });
    const { api, toasts, ctx } = loadRunOp({ fetchImpl, extraSrc: MONITOR_HTML.slice(start, end) });
    await ctx.mergeEpic({ issue: 9 }, null);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(toasts)), [
        { text: 'EPIC #9: PR #90 はマージしましたが、EPIC を閉じきれませんでした（「EPIC を閉じる」でやり直せます）: close: boom', isErr: true, opts: { list: false } },
    ]);
    assert.strictEqual(api.localFailures.length, 0);
});

// ---- 失敗の一覧と「AI に調べてもらう」（#2875） ----

test('runOp: daemon に届かなかった失敗（つながらない・合言葉が古い）は、このページの失敗の一覧に足す', async () => {
    let mode = 'net';
    const fetchImpl = async () => {
        if (mode === 'net') throw new TypeError('Failed to fetch');
        if (mode === '403') return jsonResponse(403, { error: 'forbidden: token' });
        return jsonResponse(500, { error: 'boom' });
    };
    const { api, el } = loadRunOp({ fetchImpl });
    await api.runOp({ op: 'later', issue: 4, body: {} });
    mode = '403';
    await api.runOp({ op: 'tick' });
    mode = '500';
    await api.runOp({ op: 'priority', issue: 5, body: {} });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(api.localFailures.map((f) => [f.action, f.issue, f.status, f.error, f.local]))), [
        ['tick', null, 403, 'forbidden: token', true],
        ['later', 4, 0, 'daemon とつながりません（ブラウザの文: Failed to fetch）', true],
    ], 'daemon が記録する失敗（500）は足さない');
    // 札に数を出す
    assert.strictEqual(el('failpill').hidden, false);
    assert.strictEqual(el('cnt-fail').textContent, '2');
    assert.ok(el('pane-fail').innerHTML.includes('daemon に届かなかった失敗'));
});

test('settleJobs: daemon の記録から消えた後ろの処理（再起動）も、このページの失敗の一覧に足す', async () => {
    const fetchImpl = async () => jsonResponse(202, { accepted: true, jobId: 'j1' });
    const { api } = loadRunOp({ fetchImpl });
    await api.runOp({ op: 'tick', background: true });
    api.settleJobs({ actions: { jobs: [] } });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(api.localFailures.map((f) => [f.action, f.error]))), [['tick', 'daemon が再起動したため、結果が分かりませんでした']]);
});

test('失敗の一覧: daemon の失敗を並べ、0 件なら札を出さない。AI に調べてもらう → コピーで行に印を残す', async () => {
    let written = null;
    const { api, el, toasts } = loadRunOp({ fetchImpl: async () => jsonResponse(200, {}), navigator: { clipboard: { writeText: async (t) => { written = t; } } } });
    api.setBoard({ actions: { failures: [] } });
    api.renderFailures();
    assert.strictEqual(el('failpill').hidden, true);
    assert.ok(el('pane-fail').innerHTML.includes('失敗した操作はありません'));
    const f = { id: 'f1', at: '2026-12-04T04:00:05.000Z', action: 'answer', issue: 2814, status: 500, error: 'boom', logLines: [{ at: '2026-12-04T04:00:04.000Z', text: 'answer start' }] };
    api.setBoard({ actions: { failures: [f] } });
    api.renderFailures();
    assert.strictEqual(el('failpill').hidden, false);
    const row = el('pane-fail').innerHTML;
    assert.ok(row.includes('2026-12-04 13:00:05 JST') && row.includes('#2814') && row.includes('質問に答える') && row.includes('POST /answer') && row.includes('boom'));
    assert.ok(row.includes('data-act="fail-ask" data-failure="f1"'));
    api.openFailureRequest('f1');
    assert.ok(el('failmodal').classList.contains('open'));
    assert.ok(el('failreq').value.includes('13:00:04 answer start'));
    await api.copyFailureRequest();
    assert.strictEqual(written, el('failreq').value);
    assert.ok(!el('failmodal').classList.contains('open'));
    assert.ok(api.copied.has('f1'));
    assert.ok(el('pane-fail').innerHTML.includes('✓ 依頼文をコピーしました'));
    assert.deepStrictEqual(toasts.at(-1), { text: '依頼文をコピーしました。Claude Code のセッションに貼ってください', isErr: false });
});

test('失敗の一覧: 自動でコピーできないときは、依頼文を開いたままにして手でコピーしてもらう', async () => {
    const { api, el, toasts } = loadRunOp({ fetchImpl: async () => jsonResponse(200, {}), navigator: {} });
    api.setBoard({ actions: { failures: [{ id: 'f1', at: '2026-12-04T04:00:05.000Z', action: 'tick', issue: null, status: 500, error: 'e', logLines: [] }] } });
    api.openFailureRequest('f1');
    await api.copyFailureRequest();
    assert.ok(el('failmodal').classList.contains('open'));
    assert.ok(!api.copied.has('f1'));
    assert.strictEqual(toasts.at(-1).isErr, true);
    // 失敗の一覧に載らないので「一覧で見る」を付けない
    assert.strictEqual(toasts.at(-1).opts.list, false);
});

test('失敗の一覧: 片づける（daemon の失敗は POST /failures/dismiss、手元の失敗はページだけ）・すべて片づける', async () => {
    const calls = [];
    const { api, el } = loadRunOp({ fetchImpl: async (url, opt) => { calls.push([url, opt.body]); return jsonResponse(200, { dismissed: 1 }); } });
    api.setBoard({ actions: { failures: [{ id: 'f1', at: '2026-12-04T04:00:05.000Z', action: 'tick', issue: null, status: 500, error: 'e', logLines: [] }] } });
    await api.dismissFailure('f1', fakeButton());
    assert.deepStrictEqual(calls, [['/failures/dismiss', JSON.stringify({ id: 'f1' })]]);
    assert.strictEqual(api.currentFailures().length, 0);
    assert.strictEqual(el('failpill').hidden, true);
    // 手元の失敗は daemon に送らない
    const net = loadRunOp({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
    await net.api.runOp({ op: 'tick' });
    const id = net.api.localFailures[0].id;
    await net.api.dismissFailure(id, fakeButton());
    assert.strictEqual(net.api.localFailures.length, 0);
    // すべて片づける
    api.setBoard({ actions: { failures: [{ id: 'f2', at: '2026-12-04T04:00:05.000Z', action: 'tick', issue: null, status: 500, error: 'e', logLines: [] }] } });
    await api.clearFailures(fakeButton());
    assert.deepStrictEqual(calls.at(-1), ['/failures/clear', '{}']);
    assert.strictEqual(api.currentFailures().length, 0);
});
