'use strict';
/** release-timing.test.js — リリース確認の人間の回にかかった時間の記録 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const rt = { ...require('../src/release-timing'), ...require('../src/release-timing-io') };

const MIN = 60000; const T0 = 1800000000000;
const ev = (type, m, from) => ({ type, at: T0 + m * MIN, ...(from == null ? {} : { from: T0 + from * MIN }) });
const build = (events, extra = {}) => rt.buildTimingRecord({
    epic: 10, round: 5, requestedAt: new Date(T0 - 30 * MIN).toISOString(), submittedAt: T0 + 100 * MIN, timing: { items: 4, events }, ng: 0, ...extra,
});

test('buildTimingRecord: 判断の時間は、待っててねと離れた時間を引く。待っているあいだの離れは二重に引かない', () => {
    const r = build([ev('start', 0), ev('first-answer', 5), ev('pause', 10), ev('away', 40, 12), ev('resume', 40), ev('away', 70, 50)]);
    assert.deepEqual([r.pausedMs, r.awayMs, r.pauses, r.workMs, r.items], [30 * MIN, 20 * MIN, 1, 50 * MIN, 4]);
    assert.equal(r.requestedAt, T0 - 30 * MIN);
});

test('buildTimingRecord: 「はじめる」が無い答えは判断の時間を埋めず、形の悪い値・送ったあとの時刻は捨てる', () => {
    assert.equal(build([]).workMs, null);
    assert.equal(rt.buildTimingRecord({ epic: 1, round: 1, submittedAt: T0, timing: 'x' }).workMs, null);
    const r = build([ev('start', 0), { type: '<b>', at: T0 }, { type: 'pause', at: 'x' }, null, ev('first-answer', 200)], { requestedAt: null });
    assert.deepEqual([r.workMs, r.firstAnswerAt, r.pauses, r.requestedAt], [100 * MIN, null, 0, null]);
});

test('estimateMinutes: 1 件あたりの中央値から出し、記録が 3 件に満たなければ出さない', () => {
    const rec = (m, items) => ({ workMs: m * MIN, items });
    assert.equal(rt.estimateMinutes([rec(10, 5), rec(10, 5)], 4), null);
    assert.equal(rt.estimateMinutes([rec(10, 5), rec(12, 4), rec(300, 3), { workMs: null, items: 2 }], 4), 12);
});

test('保存: 同じ round を二重に入れず、往復の数と時間を表にする。壊れたファイルは上書きしない', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-timing-'));
    try {
        const env = {};
        assert.deepEqual(rt.loadTimingRecords(dir, env), []);
        assert.equal(rt.saveTimingRecord(dir, build([]), env), true);
        assert.equal(rt.saveTimingRecord(dir, build([ev('start', 0), ev('first-answer', 5)]), env), true, '時刻のある記録に置きかえる');
        assert.equal(rt.saveTimingRecord(dir, build([ev('start', 1)]), env), false);
        rt.saveTimingRecord(dir, build([ev('start', 0)], { round: 6 }), env);
        const s = rt.summarizeTiming(rt.loadTimingRecords(dir, env));
        assert.deepEqual([s.length, s[0].roundTrips, s[0].rounds[0].toStartMs, s[0].rounds[0].toFirstAnswerMs], [1, 2, 30 * MIN, 35 * MIN]);
        assert.match(rt.renderTimingTable(s), /\| #10 \| 2 \| 5 \| 30 分 \| 35 分 \| 1 時間 40 分 \| 無し/);
        fs.writeFileSync(rt.timingPath(dir, env), '{');
        assert.throws(() => rt.saveTimingRecord(dir, build([]), env));
        assert.equal(fs.readFileSync(rt.timingPath(dir, env), 'utf8'), '{');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
