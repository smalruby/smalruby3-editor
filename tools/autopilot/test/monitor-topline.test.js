'use strict';
// モニターの上の帯を 1 行にする（#2935）。札の文字とツールチップの純粋関数
const test = require('node:test');
const assert = require('node:assert');
const { workerChip, usageChip, apiChip, stateTitle, limitPopNote } = require('../src/monitor-topline');
const { MONITOR_HTML } = require('../src/monitor');

test('workerChip: 動いている数・重い・空きメモリを短く出す', () => {
    const c = workerChip({
        running: [{ weight: 'heavy' }, { weight: 'light' }, {}],
        limits: { maxTotal: 3, maxHeavy: 1 },
        summary: { memAvailableMb: 5530, loadPerCpu: 0.44 },
    });
    assert.deepStrictEqual(c.parts, { run: '3/3', heavy: '1/1', mem: '5.4GB' });
    assert.match(c.title, /worker 3\/3（重い 1\/1）/);
    assert.match(c.title, /空き 5\.4GB/);
    assert.match(c.title, /負荷 0\.44\/CPU/);
    assert.match(c.title, /押すと並列の上限を変える/);
});

test('workerChip: 上限や計画が無いときは concurrency と — で埋める', () => {
    const c = workerChip({ running: [], limits: {}, concurrency: 2, summary: null });
    assert.deepStrictEqual(c.parts, { run: '0/2', heavy: null, mem: null });
    assert.doesNotMatch(c.title, /空き/);
    const z = workerChip({});
    assert.deepStrictEqual(z.parts, { run: '0/?', heavy: null, mem: null });
});

test('usageChip: セッションの % を出し、週間・更新の経過はツールチップへ', () => {
    const now = 1_000_000;
    const c = usageChip({ session: { percent: 35.6 }, weekly: { percent: 12 }, updatedAt: now - 30_000 }, now);
    assert.strictEqual(c.text, '36%');
    assert.strictEqual(c.warn, false);
    assert.strictEqual(c.stale, false);
    assert.match(c.title, /セッション 36%/);
    assert.match(c.title, /週間 12%/);
    assert.match(c.title, /更新 30 秒前/);
});

test('usageChip: 80% 以上は注意、90 秒以上古いと据え置き、値が無いと —', () => {
    const now = 1_000_000;
    const w = usageChip({ session: { percent: 85 }, weekly: { percent: 91 }, updatedAt: now - 200_000 }, now);
    assert.strictEqual(w.warn, true);
    assert.strictEqual(w.stale, true);
    assert.match(w.title, /据え置き/);
    const n = usageChip(null, now);
    assert.strictEqual(n.text, '—');
    assert.strictEqual(n.warn, false);
    // 週間だけが 80% を超えても注意にする（どちらかが近ければ止まりうる）
    assert.strictEqual(usageChip({ session: { percent: 10 }, weekly: { percent: 80 } }, now).warn, true);
});

test('apiChip: 残りの数と、少ないほうのトークン・更新の時刻をツールチップへ', () => {
    const c = apiChip({ minRemaining: 4666, minAt: 'bot' }, { updatedAt: 1_000_000 - 2000, now: 1_000_000 });
    assert.strictEqual(c.text, '4666');
    assert.strictEqual(c.warn, false);
    assert.match(c.title, /GitHub API 残り 4666 \/ 5000/);
    assert.match(c.title, /少ないほう: bot/);
    assert.match(c.title, /更新 2 秒前/);
    assert.strictEqual(apiChip({ minRemaining: 100, warn: true }).warn, true);
    assert.strictEqual(apiChip({ minRemaining: 100, skipLowPriority: true }).warn, true);
    assert.strictEqual(apiChip(null).text, '—');
});

test('stateTitle: 担当の名前と更新の時刻はツールチップへ', () => {
    assert.strictEqual(stateTitle({ text: '動いている', assignee: 'someone', updatedAt: 1000, now: 6000 }),
        '動いている · 担当 someone · 更新 5 秒前');
    assert.strictEqual(stateTitle({ text: '一時停止中' }), '一時停止中');
});

test('limitPopNote: 計画の理由をそのまま 1 文で出し、無ければまだ計画していない', () => {
    assert.strictEqual(limitPopNote({ reason: '空き 5.4GB・実行中 3（重い 1） → 開始なし（上限 全体 3・重い 1）' }),
        '空き 5.4GB・実行中 3（重い 1） → 開始なし（上限 全体 3・重い 1）');
    assert.strictEqual(limitPopNote(null), 'まだ計画していません');
});

test('MONITOR_HTML: 上の帯は 1 行の札で、Issues の欄に負荷の行が無い', () => {
    assert.match(MONITOR_HTML, /id="workerchip"[^>]*data-testid="monitor-workers"/);
    assert.match(MONITOR_HTML, /id="limitpop"[^>]*data-testid="limit-pop"/);
    assert.doesNotMatch(MONITOR_HTML, /data-testid="schedule-plan"/);
    assert.doesNotMatch(MONITOR_HTML, /id="meta"/);
    assert.match(MONITOR_HTML, /id="ghapi"/);
    assert.match(MONITOR_HTML, /id="menuassignee"/);
    // 1 行に収める（狭いスマホの幅では折り返してよい）
    assert.match(MONITOR_HTML, /\.topline \{[^}]*flex-wrap: nowrap/);
});
