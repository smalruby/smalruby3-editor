'use strict';
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const V = require('../src/monitor-task-issues');
const { MONITOR_HTML } = require('../src/monitor');

const jst = (s) => Date.parse(`${s}:00+09:00`);
const NOW = jst('2026-12-28T09:05');
const O = { now: NOW, repoUrl: 'https://github.com/o/r' };
const row = (o = {}) => ({ issue: 5, title: 'T', status: 'Backlog', state: 'scheduled', heldBy: null, waitingOn: [], errors: [],
    type: 'cron', at: null, cron: '0 9 * * 1', where: null, weight: null, builtin: null, run: 3, nextRunAt: jst('2027-01-04T09:00'), last: null, ask: null, ...o });
const ask = { run: 3, text: '1. 数を読む\n2. 書く', cut: false };

test('taskCronLabel: よく使う予定は日本語、ほかは cron のまま', () => {
    for (const [cron, label] of [['0 9 * * *', '毎日 9:00'], ['30 8 * * 1-5', '平日 8:30'], ['0 9 * * 1', '毎週月曜 9:00'], ['0 9 * * 7', '毎週日曜 9:00'],
        ['5 9 1 * *', '毎月 1 日 9:05'], ['20 * * * *', '毎時 20 分'], ['*/15 9 * * *', 'cron */15 9 * * *'], ['0 9 1 * 1', 'cron 0 9 1 * 1'], ['0 9 1 4 *', 'cron 0 9 1 4 *']]) {
        assert.strictEqual(V.taskCronLabel(cron), label);
    }
});

test('taskTime: ブラウザの時間帯によらず日本時間。年が違えば年も出す', () => {
    assert.strictEqual(V.taskTime(jst('2026-12-28T09:05'), NOW), '12/28（月）9:05');
    assert.strictEqual(V.taskTime(jst('2027-01-04T00:00'), NOW), '2027/1/4（月）0:00');
    assert.strictEqual(V.taskTime(null, NOW), '—');
});

test('taskIssueView: /tasks のどの state にも札と、することの説明がある', () => {
    for (const state of ['scheduled', 'waiting', 'queued', 'running', 'asked', 'finished', 'invalid']) {
        assert.ok(V.taskIssueView(row({ state })).chip, state);
    }
    const held = (heldBy, o) => V.taskIssueView(row({ state: 'held', heldBy, ...o }));
    const chips = ['hitl', 'after', 'after-release', 'blocked', 'untrusted', 'unavailable'].map((h) => { assert.ok(held(h).note, h); return held(h).chip; });
    assert.ok(new Set(chips).size >= 4);
    assert.match(held('after', { waitingOn: [7, 8] }).note, /#7・#8/);
    assert.match(V.taskIssueView(row({ state: 'invalid', errors: ['予定がありません。'] })).note, /予定がありません。/);
});

test('renderTaskIssuesHtml: 人間の番 → 直す → 実行中 → 予定の近い順に並べる', () => {
    const html = V.renderTaskIssuesHtml([
        row({ issue: 1, state: 'finished', nextRunAt: null }), row({ issue: 2, nextRunAt: 900 }), row({ issue: 3, nextRunAt: 100 }),
        row({ issue: 4, state: 'running' }), row({ issue: 6, state: 'invalid' }), row({ issue: 7, state: 'waiting', ask }),
    ], O);
    assert.deepStrictEqual([...html.matchAll(/data-testid="task-issue-row" data-issue="(\d+)"/g)].map((m) => Number(m[1])), [7, 6, 4, 3, 2, 1]);
});

test('renderTaskIssuesHtml: ゴーサイン待ちだけに、行うことと GitHub で 🙋 を外すリンクを出す。押して外すボタンは無い（#5042）', () => {
    const html = V.renderTaskIssuesHtml([row({ state: 'waiting', ask })], O);
    assert.match(html, /1\. 数を読む\n2\. 書く/);
    assert.match(html, /<a [^>]*data-testid="task-go"[^>]*href="https:\/\/github\.com\/o\/r\/issues\/5"/);
    assert.match(html, /聞かずに予定どおり/);
    assert.doesNotMatch(html, /途中まで/);
    assert.match(V.renderTaskIssuesHtml([row({ state: 'waiting', ask: { ...ask, cut: true } })], O), /途中まで/);
    for (const state of ['scheduled', 'asked', 'invalid', 'queued', 'running', 'held']) {
        assert.doesNotMatch(V.renderTaskIssuesHtml([row({ state })], O), /task-go/, state);
    }
    assert.doesNotMatch(MONITOR_HTML, /data-task-go|tasks\/go/);
});

test('renderTaskIssuesHtml: 過ぎた予定を「次」と出さず、🙋 を外すとどうなるかを書く', () => {
    const past = jst('2026-12-27T21:20');
    const html = (o) => V.renderTaskIssuesHtml([row({ nextRunAt: past, ...o })], O);
    for (const o of [{ state: 'waiting', ask }, { state: 'held', heldBy: 'hitl' }]) {
        assert.doesNotMatch(html(o), /次 12\/27/, o.state);
        assert.match(html(o), /12\/27（日）21:20 の予定を過ぎている/, o.state);
        assert.match(html(o), /🙋 を外すと、まもなく 1 回行います/, o.state);
    }
    // 動いている・答えを待つ回の予定は、その回のものなので出さない
    for (const state of ['running', 'asked', 'queued', 'scheduled']) assert.doesNotMatch(html({ state }), /12\/27/, state);
    // これから来る予定は、これまでどおり
    assert.match(V.renderTaskIssuesHtml([row({ state: 'held', heldBy: 'hitl' })], O), /次 2027\/1\/4（月）9:00/);
    assert.match(V.taskIssueView(row({ state: 'held', heldBy: 'hitl' }), NOW).note, /次の予定から/);
});

test('taskIssueView: 書き手で止めたときは、だれが書いたかを出す（#5042）', () => {
    assert.match(V.taskIssueView(row({ state: 'held', heldBy: 'untrusted', why: '作った人: x[bot]' })).note, /x\[bot\]/);
});

test('renderTaskIssuesHtml: 題・行うこと・前回の結果・誤りの文の HTML を効かせない', () => {
    const x = '<img src=x onerror=alert(1)>"\'';
    const html = V.renderTaskIssuesHtml([
        row({ title: x, state: 'waiting', ask: { ...ask, text: x }, last: { run: 1, at: NOW, outcome: 'done', summary: x } }),
        row({ title: x, state: 'invalid', errors: [x], cron: x }),
    ], O);
    assert.doesNotMatch(html, /<img/);
});

test('renderTaskIssuesHtml: 0 件のとき、まだ読んでいないのか、無いのかを分ける', () => {
    assert.match(V.renderTaskIssuesHtml([], { ...O, ready: false }), /次の tick/);
    assert.match(V.renderTaskIssuesHtml([], { ...O, ready: true }), /タスクはありません/);
});

test('taskInputFrom: 「いつ」の選び方を at / cron にする', () => {
    const f = { title: 't', prompt: 'p', kind: 'once', at: '2026-12-27T09:00', time: '08:05', dow: '3', dom: '15', cron: '1 2 3 4 5', host: false };
    assert.deepStrictEqual(V.taskInputFrom(f), { title: 't', prompt: 'p', at: '2026-12-27T09:00' });
    const cron = (kind) => V.taskInputFrom({ ...f, kind }).cron;
    assert.deepStrictEqual(['daily', 'weekday', 'weekly', 'monthly', 'cron'].map(cron), ['5 8 * * *', '5 8 * * 1-5', '5 8 * * 3', '5 8 15 * *', '1 2 3 4 5']);
    assert.strictEqual(V.taskInputFrom({ ...f, host: true }).where, 'host');
    assert.strictEqual(V.taskInputFrom({ ...f, kind: 'daily', time: '' }).cron, ''); // 時刻が空なら daemon が断る
});

test('taskBadge: 数はタスクの Issue。人間の番・直すものがあれば目立たせる', () => {
    assert.deepStrictEqual(V.taskBadge({ issues: [row(), row({ state: 'waiting' })] }), { count: 2, attention: 1 });
    assert.deepStrictEqual(V.taskBadge({ issues: [row({ state: 'invalid' }), row({ state: 'held', heldBy: 'hitl' })] }), { count: 2, attention: 1 });
    assert.deepStrictEqual(V.taskBadge(null), { count: 0, attention: 0 });
});

test('MONITOR_HTML: 埋め込む関数はモジュールの外を参照しない', () => {
    const ctx = vm.createContext({});
    vm.runInContext(V.TASK_ISSUE_CLIENT_FNS.map(String).join('\n'), ctx);
    for (const fn of V.TASK_ISSUE_CLIENT_FNS) assert.ok(MONITOR_HTML.includes(String(fn)), fn.name);
    ctx.rows = [row({ state: 'waiting', ask, last: { run: 2, at: NOW, outcome: 'failed', summary: 's' } })];
    ctx.o = O;
    assert.match(vm.runInContext('renderTaskIssuesHtml(rows, o)', ctx), /GitHub で 🙋 を外す/);
});
