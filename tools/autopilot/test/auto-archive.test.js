'use strict';
// 終わってから日がたった Project の項目の自動のアーカイブ（#2706）
const { test } = require('node:test');
const assert = require('node:assert');
const {
    selectArchivableItems, archiveBookkeeping, archiveAfterDays, unresolvedAfterIssues,
    ARCHIVE_AFTER_DAYS, ARCHIVE_RESTORE_SKIP_DAYS,
} = require('../src/phases');
const { applyAutoArchive } = require('../src/daemon');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-10T00:00:00Z');
const daysAgo = (d) => new Date(NOW - d * DAY).toISOString();
const item = (issue, over = {}) => ({
    issue, itemId: `PVTI_${issue}`, status: 'Close', contentState: 'closed', closedAt: daysAgo(10), labels: [], assignees: [], ...over,
});

test('selectArchivableItems: Close / Done で閉じてから 7 日以上たったものだけ', () => {
    const items = [
        item(1),
        item(2, { status: 'Done', contentState: 'merged' }),
        item(3, { closedAt: daysAgo(6.9) }), // 7 日未満
        item(4, { status: 'Review' }), // 終端でない
        item(5, { contentState: 'open' }), // GitHub で開いている（Close でも外す）
        item(6, { closedAt: null }), // 閉じた時刻が分からない（gh の item-list で読んだ）
        item(7, { closedAt: daysAgo(7) }), // ちょうど 7 日
    ];
    assert.deepStrictEqual(selectArchivableItems(items, { now: NOW }).map((i) => i.issue), [1, 2, 7]);
});

test('selectArchivableItems: 古く閉じたものから、多くても max 件', () => {
    const items = [item(1, { closedAt: daysAgo(8) }), item(2, { closedAt: daysAgo(30) }), item(3, { closedAt: daysAgo(9) })];
    assert.deepStrictEqual(selectArchivableItems(items, { now: NOW, max: 2 }).map((i) => i.issue), [2, 3]);
});

test('selectArchivableItems: 実行中・戻された項目（期限の前）は選ばない。0 日はアーカイブしない', () => {
    const items = [item(1), item(2), item(3)];
    const skipUntil = new Map([[2, NOW + DAY], [3, NOW - 1]]);
    assert.deepStrictEqual(selectArchivableItems(items, { now: NOW, running: new Set([1]), skipUntil }).map((i) => i.issue), [3]);
    assert.deepStrictEqual(selectArchivableItems(items, { now: NOW, afterDays: 0 }), []);
});

test('archiveAfterDays: 既定は 7 日・0 はアーカイブしない・不正な値は既定', () => {
    assert.strictEqual(archiveAfterDays(undefined), ARCHIVE_AFTER_DAYS);
    assert.strictEqual(archiveAfterDays('0'), 0);
    assert.strictEqual(archiveAfterDays('14'), 14);
    assert.strictEqual(archiveAfterDays('x'), ARCHIVE_AFTER_DAYS);
});

test('archiveBookkeeping: アーカイブした項目が一覧に戻ったら、30 日は外す。期限の過ぎた外しは捨てる', () => {
    const archived = new Map([[1, NOW - DAY], [2, NOW - DAY]]);
    const skipUntil = new Map([[9, NOW - 1], [8, NOW + DAY]]);
    const r = archiveBookkeeping([item(1)], { now: NOW, archived, skipUntil });
    assert.deepStrictEqual(r.restored, [1]);
    assert.deepStrictEqual([...r.archived.keys()], [2]);
    assert.strictEqual(r.skipUntil.get(1), NOW + ARCHIVE_RESTORE_SKIP_DAYS * DAY);
    assert.strictEqual(r.skipUntil.has(9), false);
    assert.strictEqual(r.skipUntil.has(8), true);
});

test('アーカイブして一覧から消えても、先行 Issue（autopilot-after）の判定は GitHub で閉じているかで決まる', () => {
    // アーカイブした #1 は statusByIssue に無いが、closedSet（GitHub で閉じている）にあれば解決済み
    assert.deepStrictEqual(unresolvedAfterIssues([1], { closedSet: new Set([1]), statusByIssue: {} }), []);
});

function setup() {
    const calls = [];
    const logs = [];
    const state = { running: new Map(), archivedItems: new Map(), archiveSkipUntil: new Map() };
    const cfg = { now: () => NOW, projectId: 'PVT_x', archiveAfterDays: 7 };
    const deps = { token: 'bot', archiveItem: async (p, i) => { calls.push([p, i]); } };
    return { calls, logs, state, cfg, deps, log: (m) => logs.push(m) };
}

test('applyAutoArchive: 選んだ項目をアーカイブして覚え、件数をログに出す', async () => {
    const h = setup();
    const done = await applyAutoArchive([item(1), item(2, { closedAt: daysAgo(1) })], h.cfg, h.state, h.log, h.deps);
    assert.deepStrictEqual(done, [1]);
    assert.deepStrictEqual(h.calls, [['PVT_x', 'PVTI_1']]);
    assert.strictEqual(h.state.archivedItems.has(1), true);
    assert.match(h.logs.join('\n'), /1 項目を Project でアーカイブした/);
});

test('applyAutoArchive: 1 件失敗したら、その tick はそこでやめる', async () => {
    const h = setup();
    h.deps.archiveItem = async (p, i) => { h.calls.push(i); throw new Error('API rate limit exceeded'); };
    const done = await applyAutoArchive([item(1), item(2)], h.cfg, h.state, h.log, h.deps);
    assert.deepStrictEqual(done, []);
    assert.strictEqual(h.calls.length, 1);
});

test('applyAutoArchive: 戻された項目はアーカイブし直さない', async () => {
    const h = setup();
    h.state.archivedItems.set(1, NOW - DAY);
    const done = await applyAutoArchive([item(1)], h.cfg, h.state, h.log, h.deps);
    assert.deepStrictEqual(done, []);
    assert.match(h.logs.join('\n'), /#1: Project のアーカイブが戻された/);
});

test('applyAutoArchive: 設計の途中で閉じられ、作りかけを残している EPIC は外す（#6137）', async () => {
    const h = setup();
    h.state.designs = { 1: { epic: 1, rest: { why: 'closed', at: 1 } }, 2: { epic: 2, turn: 'done' } };
    assert.deepStrictEqual(await applyAutoArchive([item(1), item(2)], h.cfg, h.state, h.log, h.deps), [2]);
});
