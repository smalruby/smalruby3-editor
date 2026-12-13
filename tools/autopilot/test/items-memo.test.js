'use strict';
// Project の一覧の使い回し（#2705）: 判断（phases.js）と project.listItemsMemoized の I/O
const { test } = require('node:test');
const assert = require('node:assert');
const { listItemsMemoAction, itemsMemoTtlMs, ITEMS_MEMO_TTL_MS } = require('../src/phases');
const { listItemsMemoized, invalidateItemsMemo } = require('../src/project');

test('listItemsMemoAction: 覚えが無ければ取りに行く', () => {
    assert.strictEqual(listItemsMemoAction({ now: 1000, memo: null, maxAgeMs: 60000 }), 'fetch');
});

test('listItemsMemoAction: 60 秒より新しければ使い回し、ちょうど 60 秒からは取り直す', () => {
    const memo = { at: 0, items: [] };
    assert.strictEqual(listItemsMemoAction({ now: 59999, memo, maxAgeMs: 60000 }), 'reuse');
    assert.strictEqual(listItemsMemoAction({ now: 60000, memo, maxAgeMs: 60000 }), 'fetch');
});

test('listItemsMemoAction: 取りに行っている最中なら、force でも結果を分け合う', () => {
    const memo = { inflight: Promise.resolve([]) };
    assert.strictEqual(listItemsMemoAction({ now: 0, memo, maxAgeMs: 60000 }), 'join');
    assert.strictEqual(listItemsMemoAction({ now: 0, memo, maxAgeMs: 60000, force: true }), 'join');
});

test('listItemsMemoAction: force と 0 秒は使い回さない', () => {
    const memo = { at: 0, items: [] };
    assert.strictEqual(listItemsMemoAction({ now: 1, memo, maxAgeMs: 60000, force: true }), 'fetch');
    assert.strictEqual(listItemsMemoAction({ now: 1, memo, maxAgeMs: 0 }), 'fetch');
});

test('itemsMemoTtlMs: 既定は 60 秒・0 は使い回さない・不正な値は既定', () => {
    assert.strictEqual(itemsMemoTtlMs(undefined), ITEMS_MEMO_TTL_MS);
    assert.strictEqual(itemsMemoTtlMs(''), ITEMS_MEMO_TTL_MS);
    assert.strictEqual(itemsMemoTtlMs('0'), 0);
    assert.strictEqual(itemsMemoTtlMs('30000'), 30000);
    assert.strictEqual(itemsMemoTtlMs('-1'), ITEMS_MEMO_TTL_MS);
    assert.strictEqual(itemsMemoTtlMs('abc'), ITEMS_MEMO_TTL_MS);
});

const ITEMS = [{ issue: 1, itemId: 'I1', status: 'Sprint Backlog', labels: ['a'], assignees: ['x'] }];

function harness() {
    let t = 0;
    let calls = 0;
    const memo = new Map();
    const deps = {
        memo,
        ttlMs: 60000,
        now: () => t,
        fetch: async () => { calls++; return ITEMS.map((i) => ({ ...i })); },
    };
    return { deps, memo, advance: (ms) => { t += ms; }, calls: () => calls };
}

test('listItemsMemoized: 60 秒以内に続けて呼んでも 1 回だけ取る（tick・inject・delegate・ボード）', async () => {
    const h = harness();
    await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    h.advance(10_000);
    await listItemsMemoized('smalruby', 4, 'other-token', {}, h.deps);
    h.advance(49_000);
    await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    assert.strictEqual(h.calls(), 1);
    h.advance(1_000);
    await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    assert.strictEqual(h.calls(), 2);
});

test('listItemsMemoized: 同じ時に 2 つの道から呼んでも 1 回だけ取る', async () => {
    const h = harness();
    const [a, b] = await Promise.all([
        listItemsMemoized('smalruby', 4, 'tok', {}, h.deps),
        listItemsMemoized('smalruby', 4, 'tok', {}, h.deps),
    ]);
    assert.strictEqual(h.calls(), 1);
    assert.deepStrictEqual(a, b);
    assert.notStrictEqual(a, b); // 呼び出しごとに別の配列（daemon が書きかえても覚えを汚さない）
});

test('listItemsMemoized: force（モニターの「更新」）は使い回さない', async () => {
    const h = harness();
    await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    await listItemsMemoized('smalruby', 4, 'tok', { force: true }, h.deps);
    assert.strictEqual(h.calls(), 2);
});

test('listItemsMemoized: 返した一覧を書きかえても覚えは変わらない', async () => {
    const h = harness();
    const first = await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    first[0].status = 'Close';
    first[0].labels.push('b');
    const second = await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    assert.strictEqual(second[0].status, 'Sprint Backlog');
    assert.deepStrictEqual(second[0].labels, ['a']);
});

test('listItemsMemoized: daemon が Project を書いたら（invalidateItemsMemo）取り直す', async () => {
    const h = harness();
    await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    invalidateItemsMemo(h.memo);
    await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    assert.strictEqual(h.calls(), 2);
});

test('listItemsMemoized: 取りに行っている最中に書き込みがあれば、その結果は覚えない', async () => {
    const h = harness();
    let release;
    h.deps.fetch = async () => { await new Promise((r) => { release = r; }); return ITEMS.map((i) => ({ ...i })); };
    const p = listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    await Promise.resolve();
    invalidateItemsMemo(h.memo);
    release();
    await p;
    assert.strictEqual(h.memo.has('smalruby/4'), false);
});

test('listItemsMemoized: 取るのに失敗したら覚えを残さず、次は取り直す', async () => {
    const h = harness();
    let fail = true;
    h.deps.fetch = async () => { if (fail) throw new Error('boom'); return ITEMS.map((i) => ({ ...i })); };
    await assert.rejects(listItemsMemoized('smalruby', 4, 'tok', {}, h.deps), /boom/);
    assert.strictEqual(h.memo.has('smalruby/4'), false);
    fail = false;
    const items = await listItemsMemoized('smalruby', 4, 'tok', {}, h.deps);
    assert.strictEqual(items.length, 1);
});
