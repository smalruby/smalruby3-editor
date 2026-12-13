'use strict';
/**
 * monitor-split.test.js — モニターの左右のペインの仕切りと「時点」の印の純粋関数（#2681）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    DESK_DEFAULT_FRAC, clampDeskFrac, parseDeskFrac, deskDragPlan, deskKeyPlan, freshnessMark,
    FRESH_SPIN_AFTER_MS, FRESH_SPIN_HOLD_MS, freshSpinPlan, SPLIT_CLIENT_FNS,
} = require('../src/monitor-split');

test('DESK_DEFAULT_FRAC: 既定はいまの 9 : 16（約 36%）', () => {
    assert.strictEqual(DESK_DEFAULT_FRAC, 9 / 25);
});

test('clampDeskFrac: 左は 300px、右は 420px より狭くしない', () => {
    // 1200px の舞台: 左 300px = 0.25、右 420px を残すと左は最大 (1200-420-10)/1200
    assert.strictEqual(clampDeskFrac(0.1, 1200), 300 / 1200);
    assert.strictEqual(clampDeskFrac(0.9, 1200), (1200 - 420 - 12) / 1200);
    assert.strictEqual(clampDeskFrac(0.4, 1200), 0.4);
});

test('clampDeskFrac: 狭すぎる舞台では左の最小を優先し、数でないものは既定に戻す', () => {
    assert.strictEqual(clampDeskFrac(0.5, 600), 300 / 600);
    assert.strictEqual(clampDeskFrac(NaN, 1200), 9 / 25);
    assert.strictEqual(clampDeskFrac(0.4, 0), 0.4);
});

test('parseDeskFrac: 覚えた値を読む。壊れた値・範囲の外は既定', () => {
    assert.strictEqual(parseDeskFrac('0.42'), 0.42);
    assert.strictEqual(parseDeskFrac(null), 9 / 25);
    assert.strictEqual(parseDeskFrac(''), 9 / 25);
    assert.strictEqual(parseDeskFrac('abc'), 9 / 25);
    assert.strictEqual(parseDeskFrac('1.5'), 9 / 25);
    assert.strictEqual(parseDeskFrac('0'), 9 / 25);
});

test('deskDragPlan: 左端から 160px 以内まで引くと閉じる', () => {
    assert.deepStrictEqual(deskDragPlan(100, 1200), { open: false });
    assert.deepStrictEqual(deskDragPlan(159, 1200), { open: false });
    assert.deepStrictEqual(deskDragPlan(160, 1200), { open: true, frac: 300 / 1200 });
    assert.deepStrictEqual(deskDragPlan(480, 1200), { open: true, frac: 0.4 });
    assert.deepStrictEqual(deskDragPlan(1100, 1200), { open: true, frac: (1200 - 420 - 12) / 1200 });
});

test('deskKeyPlan: ← → で 16px、Enter で開け閉め、Home で既定の幅', () => {
    const s = { open: true, frac: 0.4 };
    assert.deepStrictEqual(deskKeyPlan('ArrowLeft', s, 1000), { open: true, frac: 0.384 });
    assert.deepStrictEqual(deskKeyPlan('ArrowRight', s, 1000), { open: true, frac: 0.416 });
    assert.deepStrictEqual(deskKeyPlan('Enter', s, 1000), { open: false, frac: 0.4 });
    assert.deepStrictEqual(deskKeyPlan('Enter', { open: false, frac: 0.4 }, 1000), { open: true, frac: 0.4 });
    assert.deepStrictEqual(deskKeyPlan('Home', { open: false, frac: 0.5 }, 1000), { open: true, frac: 9 / 25 });
    assert.strictEqual(deskKeyPlan('a', s, 1000), null);
    // 閉じているときの ← → は開いてから動かす。はみ出しは抑える
    assert.deepStrictEqual(deskKeyPlan('ArrowLeft', { open: false, frac: 0.3 }, 1000), { open: true, frac: 0.3 });
});

test('freshnessMark: 回る印のあいだも文は「HH:MM 時点」のまま（#2691）。印の場所だけが spin になる', () => {
    const at = new Date(2026, 11, 1, 21, 51).getTime();
    assert.deepStrictEqual(freshnessMark({ busy: true, at, now: at + 1000, intervalMs: 60000 }),
        { state: 'ok', text: '21:51 時点', spin: true });
    // 「（古い）」は回る印のあいだも文に残す
    assert.deepStrictEqual(freshnessMark({ busy: true, at, now: at + 120001, intervalMs: 60000 }),
        { state: 'stale', text: '21:51 時点（古い）', spin: true });
});

test('freshnessMark: 時刻がまだ無いときだけ「更新中…」', () => {
    assert.deepStrictEqual(freshnessMark({ busy: true, at: null, now: 2000, intervalMs: 60000 }),
        { state: 'busy', text: '更新中…', spin: true });
});

test('freshnessMark: 止まっていれば「✓ HH:MM 時点」、interval の 2 倍より古いと「（古い）」', () => {
    const at = new Date(2026, 11, 1, 9, 5).getTime();
    assert.deepStrictEqual(freshnessMark({ busy: false, at, now: at + 60000, intervalMs: 60000 }),
        { state: 'ok', text: '09:05 時点', spin: false });
    assert.deepStrictEqual(freshnessMark({ busy: false, at, now: at + 120000, intervalMs: 60000 }),
        { state: 'ok', text: '09:05 時点', spin: false });
    assert.deepStrictEqual(freshnessMark({ busy: false, at, now: at + 120001, intervalMs: 60000 }),
        { state: 'stale', text: '09:05 時点（古い）', spin: false });
});

test('freshnessMark: まだ一度も取っていなければ何も出さない。interval が無ければ 5 分とみなす', () => {
    assert.deepStrictEqual(freshnessMark({ busy: false, at: null, now: 1, intervalMs: 60000 }), { state: 'none', text: '', spin: false });
    const at = new Date(2026, 11, 1, 13, 0).getTime();
    assert.strictEqual(freshnessMark({ busy: false, at, now: at + 600000 }).state, 'ok');
    assert.strictEqual(freshnessMark({ busy: false, at, now: at + 600001 }).state, 'stale');
});

test('FRESH_SPIN_*: 1 秒を超えたら回し、出したら 0.6 秒は残す（#2691）', () => {
    assert.strictEqual(FRESH_SPIN_AFTER_MS, 1000);
    assert.strictEqual(FRESH_SPIN_HOLD_MS, 600);
    // freshSpinPlan は埋め込むために値を自前で持つので、境目が定数とずれていないかを確かめる
    assert.strictEqual(freshSpinPlan({ busySince: 0, now: FRESH_SPIN_AFTER_MS - 1 }).spin, false);
    assert.strictEqual(freshSpinPlan({ busySince: 0, now: FRESH_SPIN_AFTER_MS }).spin, true);
    assert.strictEqual(freshSpinPlan({ busySince: null, shownSince: 0, now: FRESH_SPIN_HOLD_MS - 1 }).spin, true);
    assert.strictEqual(freshSpinPlan({ busySince: null, shownSince: 0, now: FRESH_SPIN_HOLD_MS }).spin, false);
});

test('freshSpinPlan: 読み直していなければ回さない', () => {
    assert.deepStrictEqual(freshSpinPlan({ busySince: null, shownSince: null, now: 5000 }),
        { spin: false, shownSince: null, recheckInMs: null });
});

test('freshSpinPlan: 1 秒の手前は回さず、1 秒になったら見直す', () => {
    assert.deepStrictEqual(freshSpinPlan({ busySince: 1000, shownSince: null, now: 1999 }),
        { spin: false, shownSince: null, recheckInMs: 1 });
    assert.deepStrictEqual(freshSpinPlan({ busySince: 1000, shownSince: null, now: 1000 }),
        { spin: false, shownSince: null, recheckInMs: 1000 });
});

test('freshSpinPlan: ちょうど 1 秒・超えたら回す（出した時刻を覚える）', () => {
    assert.deepStrictEqual(freshSpinPlan({ busySince: 1000, shownSince: null, now: 2000 }),
        { spin: true, shownSince: 2000, recheckInMs: null });
    assert.deepStrictEqual(freshSpinPlan({ busySince: 1000, shownSince: 2000, now: 4000 }),
        { spin: true, shownSince: 2000, recheckInMs: null });
});

test('freshSpinPlan: 終わっても、出してから 0.6 秒までは残し、そのあと消す', () => {
    assert.deepStrictEqual(freshSpinPlan({ busySince: null, shownSince: 2000, now: 2100 }),
        { spin: true, shownSince: 2000, recheckInMs: 500 });
    assert.deepStrictEqual(freshSpinPlan({ busySince: null, shownSince: 2000, now: 2599 }),
        { spin: true, shownSince: 2000, recheckInMs: 1 });
    assert.deepStrictEqual(freshSpinPlan({ busySince: null, shownSince: 2000, now: 2600 }),
        { spin: false, shownSince: null, recheckInMs: null });
});

test('freshSpinPlan: 残しているあいだに次の読み直しが始まったら、残りと 1 秒の早いほうで見直す', () => {
    assert.deepStrictEqual(freshSpinPlan({ busySince: 2500, shownSince: 2000, now: 2500 }),
        { spin: true, shownSince: 2000, recheckInMs: 100 });
    // 残りが切れたら、次の読み直しの 1 秒を待つ
    assert.deepStrictEqual(freshSpinPlan({ busySince: 2500, shownSince: 2000, now: 2600 }),
        { spin: false, shownSince: null, recheckInMs: 900 });
});

test('freshSpinPlan: 時刻がまだ無いときも同じ規則（1 秒を超えたら回す）', () => {
    const p = freshSpinPlan({ busySince: 0, shownSince: null, now: 1500 });
    assert.strictEqual(p.spin, true);
    assert.deepStrictEqual(freshnessMark({ busy: p.spin, at: null, now: 1500 }), { state: 'busy', text: '更新中…', spin: true });
});

test('SPLIT_CLIENT_FNS: どれも自己完結（モジュールの外を参照せずにブラウザで動く）', () => {
    const src = SPLIT_CLIENT_FNS.map(String).join('\n');
    // eslint-disable-next-line no-new-func
    const fns = new Function(`${src}; return { clampDeskFrac, parseDeskFrac, deskDragPlan, deskKeyPlan, freshnessMark, freshSpinPlan };`)();
    assert.strictEqual(fns.parseDeskFrac('x'), 9 / 25);
    assert.deepStrictEqual(fns.deskDragPlan(10, 1200), { open: false });
    assert.strictEqual(fns.deskKeyPlan('Home', { open: false, frac: 0.5 }, 1000).frac, 9 / 25);
    assert.strictEqual(fns.clampDeskFrac(0.1, 1200), 0.25);
    assert.strictEqual(fns.freshnessMark({ busy: true }).state, 'busy');
    assert.strictEqual(fns.freshSpinPlan({ busySince: 0, shownSince: null, now: 1000 }).spin, true);
});
