'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
    DAEMON_LOG_MAX_LINES,
    formatDaemonLogLine,
    pushDaemonLogLine,
    daemonLogSince,
    daemonLogClock,
    teeDaemonLog,
} = require('../src/daemon-log');

const AT = Date.parse('2026-12-01T03:04:05.000Z');

test('formatDaemonLogLine: 時刻・通し番号・1 行にまとめた本文', () => {
    assert.deepStrictEqual(formatDaemonLogLine('tick:  3 items\n  dispatch #12', AT, 7), {
        seq: 7, at: '2026-12-01T03:04:05.000Z', text: 'tick: 3 items dispatch #12',
    });
});

test('formatDaemonLogLine: 空のメッセージは null', () => {
    assert.strictEqual(formatDaemonLogLine('', AT, 1), null);
    assert.strictEqual(formatDaemonLogLine('  \n ', AT, 1), null);
    assert.strictEqual(formatDaemonLogLine(undefined, AT, 1), null);
    assert.strictEqual(formatDaemonLogLine(null, AT, 1), null);
});

test('formatDaemonLogLine: 機密を伏せる（sanitizeForSurface）', () => {
    const e = formatDaemonLogLine('gh failed: token ghp_abcdefghijklmnopqrstuvwxyz0123 https://x.example/a?sig=zzz', AT, 1);
    assert.doesNotMatch(e.text, /ghp_abcdefghijklmnop/);
    assert.doesNotMatch(e.text, /sig=zzz/);
    assert.match(e.text, /\[REDACTED\]/);
});

test('formatDaemonLogLine: 長すぎる行は切り詰める', () => {
    const e = formatDaemonLogLine('x'.repeat(5000), AT, 1);
    assert.ok(e.text.length < 700);
});

test('pushDaemonLogLine: 古い行から捨てる', () => {
    let lines = [];
    for (let i = 1; i <= DAEMON_LOG_MAX_LINES + 5; i++) {
        lines = pushDaemonLogLine(lines, formatDaemonLogLine(`m${i}`, AT, i));
    }
    assert.strictEqual(lines.length, DAEMON_LOG_MAX_LINES);
    assert.strictEqual(lines[0].text, 'm6');
    assert.strictEqual(lines.at(-1).text, `m${DAEMON_LOG_MAX_LINES + 5}`);
});

test('pushDaemonLogLine: null は足さない・元の配列を変えない', () => {
    const lines = [formatDaemonLogLine('a', AT, 1)];
    assert.strictEqual(pushDaemonLogLine(lines, null), lines);
    const next = pushDaemonLogLine(lines, formatDaemonLogLine('b', AT, 2), 3);
    assert.strictEqual(lines.length, 1);
    assert.deepStrictEqual(next.map((l) => l.text), ['a', 'b']);
    assert.deepStrictEqual(pushDaemonLogLine(undefined, formatDaemonLogLine('c', AT, 3)).map((l) => l.text), ['c']);
});

test('daemonLogSince: since より新しい行だけ', () => {
    const lines = [1, 2, 3].map((i) => formatDaemonLogLine(`m${i}`, AT, i));
    assert.deepStrictEqual(daemonLogSince(lines, 1).map((l) => l.seq), [2, 3]);
    assert.deepStrictEqual(daemonLogSince(lines, 3), []);
    assert.strictEqual(daemonLogSince(lines, NaN).length, 3);
    assert.strictEqual(daemonLogSince(lines).length, 3);
    assert.deepStrictEqual(daemonLogSince(null, 0), []);
});

test('daemonLogClock: HH:MM:SS（ローカル時刻）・壊れた値は空', () => {
    assert.match(daemonLogClock('2026-12-01T03:04:05.000Z'), /^\d{2}:\d{2}:\d{2}$/);
    assert.strictEqual(daemonLogClock('nope'), '');
});

test('teeDaemonLog: 元の log に渡し、行をバッファにも残す', () => {
    const out = [];
    const holder = {};
    let t = AT;
    const log = teeDaemonLog((m) => out.push(m), holder, () => t);
    log('tick start');
    t += 1000;
    log('');
    log('dispatch #5 implement');
    assert.deepStrictEqual(out, ['tick start', '', 'dispatch #5 implement']);
    assert.strictEqual(holder.daemonLog.seq, 2);
    assert.deepStrictEqual(holder.daemonLog.lines.map((l) => [l.seq, l.text]), [[1, 'tick start'], [2, 'dispatch #5 implement']]);
});

test('teeDaemonLog: 写しの失敗で log を止めない', () => {
    const out = [];
    const log = teeDaemonLog((m) => out.push(m), {}, () => { throw new Error('clock'); });
    assert.doesNotThrow(() => log('x'));
    assert.deepStrictEqual(out, ['x']);
});
