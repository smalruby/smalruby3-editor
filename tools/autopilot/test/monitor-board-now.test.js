'use strict';
/**
 * monitor-board-now.test.js — Issues の「いま」の列の一言（#2934）。
 * 行ごとにいちばん大事な一言を自動で選ぶ（人間待ち → 動いている → 依存待ち → それ以外）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { boardNow, NOW_MODES, INBOX_CLIENT_FNS } = require('../src/monitor-inbox');

test('boardNow: 自動は 人間待ち → 動いている → 依存待ち → 次の動き → Status の順', () => {
    const all = { human: '分解案の確認', phase: 'review', minutes: 6, waitingOn: [2867], next: '設計', status: 'In Progress' };
    assert.deepStrictEqual(boardNow(all, 'auto'), { kind: 'human', text: '人間: 分解案の確認' });
    assert.deepStrictEqual(boardNow(Object.assign({}, all, { human: null }), 'auto'), { kind: 'run', text: 'review · 6 分' });
    assert.deepStrictEqual(boardNow({ waitingOn: [2867, 2868], next: 'Sprint Backlog' }, 'auto'), { kind: 'wait', text: '#2867・#2868 のあと' });
    assert.deepStrictEqual(boardNow({ next: '残り 3 件', eta: '18:30 ごろ' }, 'auto'), { kind: 'next', text: '残り 3 件 · 18:30 ごろ' });
    assert.deepStrictEqual(boardNow({ status: 'Sprint Backlog' }, 'auto'), { kind: 'status', text: 'Sprint Backlog' });
    assert.deepStrictEqual(boardNow({}, 'auto'), { kind: 'none', text: '—' });
});

test('boardNow: 動いているのに分が無いときは phase だけ・知らない mode は自動', () => {
    assert.strictEqual(boardNow({ phase: '#1 review・#2 implement' }, 'auto').text, '#1 review・#2 implement');
    assert.strictEqual(boardNow({ human: 'レビュー' }, 'xxx').text, '人間: レビュー');
    assert.strictEqual(boardNow({ human: 'レビュー' }).text, '人間: レビュー');
});

test('boardNow: 人間が選んだ中身（次の動き / 時刻 / 人間待ち）', () => {
    const n = { human: 'DoD の確認', phase: 'verify', minutes: 3, next: 'DoD', status: 'DoD', eta: null };
    assert.deepStrictEqual(boardNow(n, 'next'), { kind: 'run', text: 'verify' });
    assert.deepStrictEqual(boardNow({ next: 'Backlog' }, 'next'), { kind: 'next', text: 'Backlog' });
    assert.deepStrictEqual(boardNow({ status: 'Backlog' }, 'next'), { kind: 'status', text: 'Backlog' });
    assert.deepStrictEqual(boardNow(n, 'time'), { kind: 'time', text: '3 分' });
    assert.deepStrictEqual(boardNow({ eta: '18:30 ごろ' }, 'time'), { kind: 'time', text: '18:30 ごろ' });
    assert.deepStrictEqual(boardNow({}, 'time'), { kind: 'none', text: '—' });
    assert.deepStrictEqual(boardNow(n, 'wait'), { kind: 'human', text: '人間: DoD の確認' });
    assert.deepStrictEqual(boardNow({ phase: 'review' }, 'wait'), { kind: 'none', text: '—' });
});

test('NOW_MODES: 既定は自動・4 つ。boardNow はブラウザへ埋め込む', () => {
    assert.deepStrictEqual(NOW_MODES.map((m) => m[0]), ['auto', 'next', 'time', 'wait']);
    assert.ok(INBOX_CLIENT_FNS.includes(boardNow));
    // 埋め込むので自己完結（外の名前を参照しない）
    assert.doesNotThrow(() => new Function(`${boardNow.toString()}; return boardNow({ phase: 'a', minutes: 1 }, 'auto');`)());
});
