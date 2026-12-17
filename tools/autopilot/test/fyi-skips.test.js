'use strict';
/**
 * fyi-skips.test.js — 見送った FYI の台帳と、くり返しの数え方（#3911 の P6）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const F = require('../src/fyi-skips');
const io = require('../src/fyi-skips-io');

const NOW = Date.parse('2026-12-17T00:00:00Z');
const add = (over) => F.newFyiSkipEntry({ area: 'scratch-gui', category: 'wording', text: '札の言葉', epic: 2704, pr: 3901, ...over }, { nowMs: NOW });

test('fyiSkipKey: 分野と種類で鍵を作り、知らない種類は other・分野が無ければ general', () => {
    assert.equal(F.fyiSkipKey({ area: 'scratch-gui', category: 'wording' }), 'scratch-gui/wording');
    assert.equal(F.fyiSkipKey({ area: 'Scratch-GUI', category: 'Layout' }), 'scratch-gui/layout');
    assert.equal(F.fyiSkipKey({ area: 'scratch-gui', category: '言葉' }), 'scratch-gui/other');
    assert.equal(F.fyiSkipKey({ category: 'test' }), 'general/test');
    assert.equal(F.fyiSkipKey({ areas: ['autopilot', 'scratch-gui'], category: 'docs' }), 'autopilot/docs');
});

test('newFyiSkipEntry / validateFyiSkip: 1 件を作って検証する', () => {
    const e = add({ text: '  札の\n言葉が  長い ', ref: 'FYI2', reason: '振る舞いが変わる' });
    assert.equal(e.key, 'scratch-gui/wording');
    assert.equal(e.text, '札の 言葉が 長い');
    assert.equal(e.ref, 'FYI2');
    assert.equal(e.createdAt, '2026-12-17T00:00:00.000Z');
    assert.deepEqual(F.validateFyiSkip(e), { ok: true, errors: [] });
    assert.equal(F.validateFyiSkip(add({ text: '' })).ok, false);
    assert.equal(F.validateFyiSkip(add({ epic: null, pr: null })).ok, false, 'どこで見送ったかが要る');
    assert.equal(add({ ref: '<script>' }).ref, null);
});

test('countFyiSkips: 鍵ごとに数え、同じ PR の同じ指摘の二重の記録は 1 回に数える', () => {
    const entries = [
        add({ ref: 'FYI1' }), add({ ref: 'FYI1' }), add({ pr: 3950, epic: 3000, ref: 'FYI3' }),
        add({ category: 'layout', ref: 'FYI2' }),
    ];
    const c = F.countFyiSkips(entries);
    assert.deepEqual(c.map((g) => [g.key, g.count]), [['scratch-gui/wording', 2], ['scratch-gui/layout', 1]]);
    assert.deepEqual(c[0].epics, [2704, 3000]);
});

test('recurringFyiSkips: 2 回目からくり返しとし、EPIC で絞れる', () => {
    const entries = [add({ ref: 'FYI1' }), add({ pr: 3950, epic: 3000, ref: 'FYI3' }), add({ category: 'layout', ref: 'FYI2' })];
    assert.deepEqual(F.recurringFyiSkips(entries).map((g) => g.key), ['scratch-gui/wording']);
    assert.deepEqual(F.recurringFyiSkips(entries, { threshold: 3 }), []);
    assert.deepEqual(F.recurringFyiSkips(entries, { epic: 3000 }).map((g) => g.key), ['scratch-gui/wording']);
    assert.deepEqual(F.recurringFyiSkips(entries, { epic: 4000 }), []);
});

test('parseFyiSkips: 壊れた行・形の悪い行は読まない', () => {
    const text = [JSON.stringify(add({})), '{broken', JSON.stringify({ key: 'x', text: '' }), ''].join('\n');
    assert.equal(F.parseFyiSkips(text).length, 1);
});

test('fyi-skips-io: 追記して読み戻す', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fyi-skips-'));
    try {
        assert.deepEqual(io.readFyiSkips(root), []);
        assert.equal(io.addFyiSkip(root, { area: 'scratch-gui', category: 'state', text: '空のとき', issue: 1 }, NOW).ok, true);
        assert.equal(io.addFyiSkip(root, { area: 'scratch-gui', category: 'state', text: '' }, NOW).ok, false);
        const list = io.readFyiSkips(root);
        assert.deepEqual(list.map((e) => e.key), ['scratch-gui/state']);
        assert.equal(io.fyiSkipsPath(root), path.join(root, 'tmp', 'autopilot-fyi-skips.jsonl'));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
