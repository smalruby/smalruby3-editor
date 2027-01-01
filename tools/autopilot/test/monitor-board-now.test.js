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
    // 作業机・流れと同じ一言（#6060）は、動いているもの（何分か）の次
    assert.deepStrictEqual(boardNow({ turn: 'AI が確かめ中', waitingOn: [1], next: 'x' }, 'auto'), { kind: 'turn', text: 'AI が確かめ中' });
    assert.strictEqual(boardNow({ turn: 'AI が作っています（1 / 4）', eta: '18:30 ごろ' }, 'auto').text, 'AI が作っています（1 / 4） · 18:30 ごろ');
    assert.strictEqual(boardNow({ turn: 'x', phase: 'review' }, 'auto').kind, 'run');
    assert.deepStrictEqual(boardNow({ turn: 'x' }, 'wait'), { kind: 'none', text: '—' });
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

// AI が動いている行を目立たせる（#3263・案 C）。目立たせるのは sub-issue の行（と EPIC に属さない行）だけ
const { boardRowRunning } = require('../src/monitor-inbox');
const { MONITOR_HTML: HTML_3263 } = require('../src/monitor');

test('boardRowRunning: AI の色で、実際に worker が走っている行だけ', () => {
    assert.strictEqual(boardRowRunning('ai', { issue: 1, phase: 'implement', since: 0 }), true);
    assert.strictEqual(boardRowRunning('ai', undefined), false);
    assert.strictEqual(boardRowRunning('ai', null), false);
    assert.strictEqual(boardRowRunning('human', { issue: 1 }), false);
    assert.strictEqual(boardRowRunning('stop', { issue: 1 }), false);
    assert.ok(INBOX_CLIENT_FNS.includes(boardRowRunning));
});

test('MONITOR_HTML: 動いている sub-issue の行に ai-run を付け、EPIC の行は子が見えないときだけ（#3263・#3531）', () => {
    assert.match(HTML_3263, /'<tr class="kid' \+ \(boardRowRunning\(sem\.key, r\) \? ' ai-run' : ''\)/);
    // EPIC の行は boardRows の aiRun（処理中の子が画面に出ていない）のときだけ
    assert.match(HTML_3263, /'<tr class="epic' \+ \(r\.aiRun \? ' ai-run' : ''\) \+ '"'/);
});

test('MONITOR_HTML: 動いている行は淡い AI の地・左の線・流れる光（トークンだけ・#3263）', () => {
    assert.match(HTML_3263, /--ap-ai-row:color-mix\(in oklab, var\(--ap-ai-wash\) 30%, var\(--ap-surface-2\)\);/);
    assert.match(HTML_3263, /--ap-motion-sweep:3s;/);
    assert.match(HTML_3263, /#board tr\.ai-run \{ background-color: var\(--ap-ai-row\);[^}]*color-mix\(in oklab, var\(--ap-ai\) 18%, transparent\)[^}]*background-size: 40% 100%;[^}]*animation: aiSweep calc\(var\(--ap-motion-sweep\) \* 1\.5\) linear infinite;/);
    assert.match(HTML_3263, /#board tr\.ai-run td\.band i \{ background: var\(--ap-ai\); \}/);
    // ⋯ の固定の列とそのぼかしも同じ地。乗せたときの色も崩さない
    assert.match(HTML_3263, /#board tr\.ai-run > td\.mcell \{ background: var\(--ap-ai-row\); \}/);
    assert.match(HTML_3263, /#board tr\.ai-run > td\.mcell::before \{ background: linear-gradient\(to right, transparent, var\(--ap-ai-row\)\); \}/);
    assert.match(HTML_3263, /#board tr\.ai-run:hover > td \{ background: var\(--ap-tint-1\); \}/);
    assert.match(HTML_3263, /#board tr\.ai-run:hover > td\.mcell \{ background: linear-gradient\(var\(--ap-tint-1\), var\(--ap-tint-1\)\) var\(--ap-ai-row\); \}/);
    // 動きを減らす設定では光を流さず、地と線だけ
    assert.match(HTML_3263, /@media \(prefers-reduced-motion: reduce\) \{ #board tr\.ai-run \{ animation: none; background-image: none; \} \}/);
});

// 描き直し（5 秒ごと）で光が左端へ跳ばないよう、時計で位相を決める（#3263 のレビュー）
const { boardSweepDelay } = require('../src/monitor-inbox');

test('boardSweepDelay: --ap-motion-sweep × 1.5 の周期で、時計に合わせた負の遅れを返す', () => {
    assert.strictEqual(boardSweepDelay(10000, '3s'), -(10000 % 4500));
    assert.strictEqual(boardSweepDelay(10000, ' 3s'), -1000); // getPropertyValue は頭に空白が付くことがある
    assert.strictEqual(boardSweepDelay(4600, '3000ms'), -100);
    assert.strictEqual(boardSweepDelay(4500.7, '3s'), -0);
    // 読めないときは最初から流す
    assert.strictEqual(boardSweepDelay(10000, ''), 0);
    assert.strictEqual(boardSweepDelay(10000, undefined), 0);
    assert.strictEqual(boardSweepDelay(10000, 'fast'), 0);
    assert.strictEqual(boardSweepDelay(NaN, '3s'), 0);
    assert.ok(INBOX_CLIENT_FNS.includes(boardSweepDelay));
    // 埋め込むので自己完結（外の名前を参照しない）
    assert.strictEqual(new Function(`${boardSweepDelay.toString()}; return boardSweepDelay(10000, '3s');`)(), -1000);
});

test('MONITOR_HTML: 光の遅れを行に入れ、CSS は --sweep-delay を使う（#3263）', () => {
    assert.match(HTML_3263, /animation: aiSweep calc\(var\(--ap-motion-sweep\) \* 1\.5\) linear infinite;\s*animation-delay: var\(--sweep-delay, 0ms\); \}/);
    assert.match(HTML_3263, /boardSweepDelay\(Date\.now\(\), getComputedStyle\(document\.documentElement\)\.getPropertyValue\('--ap-motion-sweep'\)\)/);
    assert.match(HTML_3263, /querySelectorAll\('#rows tr\.ai-run'\)\.forEach\(\(tr\) => tr\.style\.setProperty\('--sweep-delay', sweepDelay \+ 'ms'\)\)/);
});
