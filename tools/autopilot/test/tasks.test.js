'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/tasks');

const iso = (s) => Date.parse(s);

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

test('taskWeight: 指定が先、無ければ中身、手がかりが無ければ軽い', () => {
    const t = { id: 'a', title: 'a', prompt: 'p', schedule: { type: 'once' } };
    assert.equal(T.taskWeight(t), 'light');
    assert.equal(T.taskWeight({ ...t, prompt: 'jest と webpack のビルドを流す' }), 'heavy');
    assert.equal(T.taskWeight({ ...t, prompt: 'jest', weight: 'light' }), 'light');
});
