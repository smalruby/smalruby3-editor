'use strict';
// モニターの上の帯を 1 行にする（#2935）。札の文字とツールチップの純粋関数
const test = require('node:test');
const assert = require('node:assert');
const { workerChip, usageChip, apiChip, apiPopModel, stateTitle, limitPopNote } = require('../src/monitor-topline');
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

test('usageChip: Ultra（セッション無し・週間あり）は札に週間の % を「週」付きで出す（#3076）', () => {
    const now = 1_000_000;
    const c = usageChip({ session: null, weekly: { percent: 42.4 }, updatedAt: now - 10_000 }, now);
    assert.strictEqual(c.text, '週 42%');
    assert.strictEqual(c.warn, false);
    assert.match(c.title, /セッション —/);
    assert.match(c.title, /週間 42%/);
    // percent が null のセッションも「無い」として扱う
    assert.strictEqual(usageChip({ session: { percent: null }, weekly: { percent: 7 } }, now).text, '週 7%');
    // 注意の色・据え置きは出している週間の値に効く
    const w = usageChip({ weekly: { percent: 85 }, updatedAt: now - 200_000 }, now);
    assert.strictEqual(w.text, '週 85%');
    assert.strictEqual(w.warn, true);
    assert.strictEqual(w.stale, true);
});

test('usageChip: 両方あるときはセッションの %、両方無いときは —（#3076）', () => {
    const now = 1_000_000;
    assert.strictEqual(usageChip({ session: { percent: 20 }, weekly: { percent: 60 } }, now).text, '20%');
    const none = usageChip({ session: null, weekly: { percent: null } }, now);
    assert.strictEqual(none.text, '—');
    assert.strictEqual(none.warn, false);
});

test('apiChip: 残りの数と、少ないほうのトークン・更新の時刻をツールチップへ', () => {
    const c = apiChip({ minRemaining: 4666, minAt: 'bot' }, { updatedAt: 1_000_000 - 2000, now: 1_000_000 });
    assert.strictEqual(c.text, '4666');
    assert.strictEqual(c.warn, false);
    assert.match(c.title, /GitHub API の残りの回数/);
    assert.match(c.title, /1 時間に 5000 回の枠/);
    assert.match(c.title, /Bot と読み取り用のトークンのうち少ないほうの残り/);
    assert.match(c.title, /少なくなると、優先度の低い確認を休む/);
    assert.match(c.title, /押すと使いかた/);
    assert.match(c.title, /少ないほう: bot/);
    assert.match(c.title, /更新 2 秒前/);
    assert.strictEqual(apiChip({ minRemaining: 100, warn: true }).warn, true);
    assert.strictEqual(apiChip({ minRemaining: 100, skipLowPriority: true }).warn, true);
    assert.strictEqual(apiChip(null).text, '—');
});

test('apiPopModel: トークンごとの用途・残り・枠・戻る時刻と、少ないときに休むこと（#3076）', () => {
    const m = apiPopModel(
        { minRemaining: 150, minAt: 'read/graphql', warn: true, skipLowPriority: true },
        {
            bot: { core: { remaining: 4900, limit: 5000, reset: 1700 }, graphql: { remaining: 4800, limit: 5000, reset: 1800 } },
            read: { graphql: { remaining: 150, limit: 5000, reset: 1900 } },
        },
        { skip: 200, warn: 500 },
    );
    assert.deepStrictEqual(m.tokens.map((t) => t.key), ['bot', 'read']);
    assert.match(m.tokens[0].label, /Bot/);
    assert.match(m.tokens[0].use, /書きこみ/);
    assert.match(m.tokens[1].use, /読み取り/);
    assert.deepStrictEqual(m.tokens[0].resources, [
        { key: 'core', label: 'REST', remaining: 4900, limit: 5000, reset: 1700, min: false },
        { key: 'graphql', label: 'GraphQL', remaining: 4800, limit: 5000, reset: 1800, min: false },
    ]);
    assert.strictEqual(m.tokens[1].resources[0].min, true);
    assert.strictEqual(m.skipping, true);
    assert.match(m.lowNote, /200 を切ると/);
    assert.match(m.lowNote, /PR への状態の書き写し/);
    assert.match(m.lowNote, /500 を切ると注意の色/);
    assert.match(m.status, /休んでいます/);
});

test('apiPopModel: 読み取りも Bot のとき・値が無いとき（#3076）', () => {
    const same = apiPopModel({ minRemaining: 4000, minAt: 'bot/core' }, { bot: { core: { remaining: 4000, limit: 5000 } } }, null);
    assert.deepStrictEqual(same.tokens.map((t) => t.key), ['bot']);
    assert.match(same.tokens[0].use, /読み取りも/);
    assert.strictEqual(same.skipping, false);
    assert.match(same.lowNote, /200 を切ると/);
    assert.doesNotMatch(same.status, /休んでいます/);
    const empty = apiPopModel(null, null, null);
    assert.deepStrictEqual(empty.tokens, []);
    assert.match(empty.status, /まだ取れていません/);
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
    assert.match(MONITOR_HTML, /id="ghapi"[^>]*aria-controls="apipop"/);
    assert.match(MONITOR_HTML, /id="apipop"[^>]*data-testid="api-pop"/);
    assert.match(MONITOR_HTML, /id="menuassignee"/);
    // 1 行に収める（狭いスマホの幅では折り返してよい）
    assert.match(MONITOR_HTML, /\.topline \{[^}]*flex-wrap: nowrap/);
});
