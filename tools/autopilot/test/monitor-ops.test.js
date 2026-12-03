'use strict';
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const { MONITOR_HTML } = require('../src/monitor');
const { BACKGROUND_ACTION_PATHS } = require('../src/monitor-actions');
const ops = require('../src/monitor-ops');

const {
    TOAST_OK_MS, TOAST_ERR_MS, MONITOR_OPERATIONS, OP_LABELS,
    opKey, opUrl, opKeyForControl, settleWatchedJobs, runningJobKeys, runningJobsByIssue, jobToast, OPS_CLIENT_FNS,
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
    for (const where of ["pill(sem) + busyBadge(it.issue)", "pill(r.sem) + (e ? busyBadge(e.issue) : '')", 'ilink(w.issue, w.url) + busyBadge(w.issue)']) {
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

function loadRunOp({ fetchImpl, buttons = [] }) {
    const start = MONITOR_HTML.indexOf('// ---- 操作の部品（#2874）');
    const end = MONITOR_HTML.indexOf('\n// Size（triage', start);
    assert.ok(start > 0 && end > start);
    const toasts = [];
    const ctx = vm.createContext({
        OP_LABELS, esc: (x) => String(x), setTimeout, toasts,
        toast: (text, isErr) => toasts.push({ text, isErr: Boolean(isErr) }),
        fetch: fetchImpl,
        document: {
            querySelectorAll: (sel) => {
                if (sel === 'button.op-busy') return buttons.filter((b) => b.classList.contains('op-busy'));
                if (sel === 'button.op-held') return buttons.filter((b) => b.classList.contains('op-held'));
                return buttons;
            },
        },
    });
    const fns = OPS_CLIENT_FNS.map(String).join('\n');
    vm.runInContext(fns + '\n' + MONITOR_HTML.slice(start, end)
        + '\nthis.api = { runOp, settleJobs, busyOps, get heldOps() { return heldOps; }, get watched() { return watchedJobs; }, get busyByIssue() { return busyByIssue; } };', ctx);
    return { api: ctx.api, toasts };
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
