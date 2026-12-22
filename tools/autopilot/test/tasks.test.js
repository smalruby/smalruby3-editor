'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/tasks');

const iso = (s) => Date.parse(s);
const cronTask = (cron, extra = {}) => ({ id: 'c', title: 'c', prompt: 'p', schedule: { type: 'cron', cron, tz: '+09:00' }, ...extra });

test('parseTzOffset', () => {
    assert.equal(T.parseTzOffset('+09:00'), 540);
    assert.equal(T.parseTzOffset('-0530'), -330);
    assert.equal(T.parseTzOffset('Z'), 0);
    assert.equal(T.parseTzOffset(undefined), 540);
    assert.equal(T.parseTzOffset('JST'), null);
});

test('parseCron: 範囲・刻み・一覧・曜日 7', () => {
    const c = T.parseCron('*/15 9-10 * * 1-5,7');
    assert.deepEqual([...c.minute], [0, 15, 30, 45]);
    assert.deepEqual([...c.hour], [9, 10]);
    assert.ok(c.dow.has(0) && !c.dow.has(6));
    assert.equal(T.parseCron('* * *'), null);
    assert.equal(T.parseCron('60 * * * *'), null);
});

test('nextCronRun: JST の平日 8:30', () => {
    const c = T.parseCron('30 8 * * 1-5');
    // 2026-11-27(金) 09:00 JST の次は 11-30(月) 08:30 JST
    assert.equal(T.nextCronRun(c, iso('2026-11-27T09:00:00+09:00'), 540), iso('2026-11-30T08:30:00+09:00'));
    // ちょうどその時刻からは次の日
    assert.equal(T.nextCronRun(c, iso('2026-11-30T08:30:00+09:00'), 540), iso('2026-12-01T08:30:00+09:00'));
});

test('nextCronRun: 日と曜日の両方の指定はどちらか', () => {
    const c = T.parseCron('0 0 1 * 0');
    // 2026-11-24(火) の次は 11-29(日)
    assert.equal(T.nextCronRun(c, iso('2026-11-24T00:00:00Z'), 0), iso('2026-11-29T00:00:00Z'));
});

test('validateTask / mergeTaskDefs: 手元が勝ち、壊れた定義は invalid', () => {
    const repo = [cronTask('0 9 * * *'), { id: 'bad', title: 'x', schedule: { type: 'cron', cron: 'nope' } }];
    const local = [{ id: 'c', enabled: false }, { id: 'n', title: 'n', prompt: 'p', schedule: { type: 'once' } }];
    const r = T.mergeTaskDefs(repo, local);
    assert.deepEqual(r.tasks.map((t) => [t.id, t.enabled, t.source]), [['c', false, 'repo'], ['n', true, 'local']]);
    assert.deepEqual(r.invalid.map((x) => x.id), ['bad']);
    assert.equal(T.validateTask({ id: 'a', title: 'a', promptFile: '../x', schedule: { type: 'once' } }).ok, false);
});

test('taskNextRunAt: once（いま・時刻）と cron', () => {
    const once = { id: 'o', title: 'o', prompt: 'p', schedule: { type: 'once' } };
    assert.equal(T.taskNextRunAt(once, { firstSeenAt: 5 }), 5);
    assert.equal(T.taskNextRunAt(once, { firstSeenAt: 5, lastRunAt: 6 }), null);
    const at = { ...once, schedule: { type: 'once', at: '2026-11-25T09:00:00+09:00' } };
    assert.equal(T.taskNextRunAt(at, {}), iso('2026-11-25T09:00:00+09:00'));
    const c = cronTask('0 9 * * *');
    assert.equal(T.taskNextRunAt(c, {}), null); // まだ見ていない
    assert.equal(T.taskNextRunAt(c, { firstSeenAt: iso('2026-11-25T10:00:00+09:00') }), iso('2026-11-26T09:00:00+09:00'));
    assert.equal(T.taskNextRunAt({ ...c, enabled: false }, { firstSeenAt: 0 }), null);
});

test('dueTasks: いま実行を先に、上限と実行中を守る', () => {
    const now = iso('2026-11-26T12:00:00+09:00');
    const tasks = [cronTask('0 9 * * *'), { id: 'o', title: 'o', prompt: 'p', schedule: { type: 'once' } }];
    const st = { c: { firstSeenAt: iso('2026-11-25T10:00:00+09:00') }, o: { firstSeenAt: now - 1000 } };
    assert.deepEqual(T.dueTasks(tasks, st, { nowMs: now, limit: 2 }).map((x) => x.id), ['c', 'o']);
    assert.deepEqual(T.dueTasks(tasks, st, { nowMs: now, limit: 1, forced: ['o'] }), [{ id: 'o', reason: 'forced' }]);
    assert.deepEqual(T.dueTasks(tasks, st, { nowMs: now, limit: 1, running: ['c'] }), []);
    assert.deepEqual(T.dueTasks(tasks, st, { nowMs: now, limit: 2, running: ['c'] }).map((x) => x.id), ['o']);
    assert.deepEqual(T.dueTasks(tasks, st, { nowMs: now, forced: ['nope'] }).map((x) => x.id), ['c']);
});

test('seedTaskState / recordTaskRun: 手の実行は cron の予定を動かさず、once は済む', () => {
    const s = T.seedTaskState([cronTask('0 9 * * *')], {}, 100);
    assert.equal(s.changed, true);
    assert.equal(T.seedTaskState([cronTask('0 9 * * *')], s.state, 200).changed, false);
    const c = cronTask('0 9 * * *');
    const r1 = T.recordTaskRun({ firstSeenAt: 1 }, { def: c, reason: 'forced', startedAt: 10, endedAt: 20, outcome: 'done' });
    assert.equal(r1.lastRunAt, undefined);
    assert.equal(r1.lastManualRunAt, 10);
    const once = { id: 'o', title: 'o', prompt: 'p', schedule: { type: 'once' } };
    assert.equal(T.recordTaskRun({}, { def: once, reason: 'forced', startedAt: 10, endedAt: 20, outcome: 'done' }).lastRunAt, 10);
});

test('taskFromInput / taskRows', () => {
    const now = iso('2026-11-25T01:02:00Z');
    const r = T.taskFromInput({ title: ' 確認 ', prompt: 'do', cron: '0 9 * * 1' }, now);
    assert.ok(r.ok);
    assert.equal(r.task.id, 't202611250102');
    assert.equal(r.task.schedule.type, 'cron');
    assert.equal(T.taskFromInput({ title: '', prompt: '' }, now).ok, false);
    const rows = T.taskRows([{ ...r.task, enabled: true }], {}, { running: [r.task.id] });
    assert.equal(rows[0].running, true);
    assert.match(rows[0].schedule, /^定期/);
});

test('taskWeight: 指定が先、無ければ中身、手がかりが無ければ軽い', () => {
    const t = { id: 'a', title: 'a', prompt: 'p', schedule: { type: 'once' } };
    assert.equal(T.taskWeight(t), 'light');
    assert.equal(T.taskWeight({ ...t, prompt: 'jest と webpack のビルドを流す' }), 'heavy');
    assert.equal(T.taskWeight({ ...t, prompt: 'jest', weight: 'light' }), 'light');
});

test('validateTask: 組み込みのタスクは prompt が無くてよい。知らない builtin は不正', () => {
    const base = { id: 'b', title: 'b', schedule: { type: 'cron', cron: '30 8 * * 1', tz: '+09:00' } };
    assert.equal(T.validateTask({ ...base, builtin: 'credential-expiry' }).ok, true);
    assert.equal(T.validateTask({ ...base, builtin: 'seo-monthly' }).ok, true);
    assert.equal(T.validateTask({ ...base, builtin: 'weekly-x-post' }).ok, true);
    assert.equal(T.validateTask({ ...base, builtin: 'nope' }).ok, false);
    assert.equal(T.validateTask(base).ok, false);
});

test('tasks.json: credential-expiry-check は週 1 回（月曜 8:30 JST）の軽い組み込みのタスク', () => {
    const defs = require('../tasks.json').tasks;
    const { tasks, invalid } = T.mergeTaskDefs(defs, []);
    assert.deepEqual(invalid, []);
    const t = tasks.find((d) => d.id === 'credential-expiry-check');
    assert.equal(t.builtin, 'credential-expiry');
    assert.equal(T.taskWeight(t), 'light');
    // 2026-12-10（木）の次は 2026-12-14（月）8:30 JST
    assert.equal(T.nextCronRun(T.parseCron(t.schedule.cron), Date.parse('2026-12-10T00:00:00Z'), 540),
        Date.parse('2026-12-13T23:30:00Z'));
});

test('tasks.json: judgment-check は平日 16:30 JST（放課後）の軽い組み込みのタスク（#4281）', () => {
    const { tasks, invalid } = T.mergeTaskDefs(require('../tasks.json').tasks, []);
    assert.deepEqual(invalid, []);
    const t = tasks.find((d) => d.id === 'judgment-check');
    assert.equal(t.builtin, 'judgment-check');
    assert.equal(T.taskWeight(t), 'light');
    assert.equal(T.nextCronRun(T.parseCron(t.schedule.cron), Date.parse('2026-12-18T08:00:00Z'), 540),
        Date.parse('2026-12-21T07:30:00Z'), '金曜の 17:00 JST の次は月曜の 16:30 JST');
});

test('tasks.json: seo-monthly は毎月 1 日（JST）の軽い組み込みのタスク', () => {
    const defs = require('../tasks.json').tasks;
    const { tasks, invalid } = T.mergeTaskDefs(defs, []);
    assert.deepEqual(invalid, []);
    const t = tasks.find((d) => d.id === 'seo-monthly');
    assert.equal(t.builtin, 'seo-monthly');
    assert.equal(T.taskWeight(t), 'light');
    // 2026-12-19 の次は 2027-01-01 9:00 JST
    assert.equal(T.nextCronRun(T.parseCron(t.schedule.cron), Date.parse('2026-12-19T00:00:00Z'), 540),
        Date.parse('2027-01-01T00:00:00Z'));
});

test('tasks.json: weekly-x-post は毎週月曜 9:00（JST）の軽い組み込みのタスク（#4420）', () => {
    const defs = require('../tasks.json').tasks;
    const { tasks, invalid } = T.mergeTaskDefs(defs, []);
    assert.deepEqual(invalid, []);
    const t = tasks.find((d) => d.id === 'weekly-x-post');
    assert.equal(t.builtin, 'weekly-x-post');
    assert.equal(T.taskWeight(t), 'light');
    // 2026-12-20（日）の次は 2026-12-21（月）9:00 JST
    assert.equal(T.nextCronRun(T.parseCron(t.schedule.cron), Date.parse('2026-12-20T00:00:00Z'), 540),
        Date.parse('2026-12-21T00:00:00Z'));
});

test('tasks.json: recheck は毎時 20 分の軽い組み込みのタスク（#4287）', () => {
    const defs = require('../tasks.json').tasks;
    const { tasks, invalid } = T.mergeTaskDefs(defs, []);
    assert.deepEqual(invalid, []);
    const t = tasks.find((d) => d.id === 'recheck');
    assert.equal(t.builtin, 'recheck');
    assert.equal(T.taskWeight(t), 'light');
    assert.equal(T.nextCronRun(T.parseCron(t.schedule.cron), Date.parse('2026-12-19T00:00:00Z'), 540),
        Date.parse('2026-12-19T00:20:00Z'));
});
