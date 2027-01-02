'use strict';
/** monitor-away.test.js — タブの題・Mac の通知・入切の画面（#6122・J3・D14）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { tabTitle, macNews, AWAY_HTML } = require('../src/monitor-away');
const { MONITOR_HTML } = require('../src/monitor');

const TURNS = [{ key: '1', issue: 1, at: 10 }, { key: '2', issue: 2, at: 20 }];

test('J3: タブの題に件数を出す。0 件・読めていないときは、いままでの題', () => {
    assert.strictEqual(tabTitle(3, false), '(3) 人間の番 — autopilot');
    assert.strictEqual(tabTitle(0, false), 'autopilot monitor');
    assert.strictEqual(tabTitle(3, true), 'autopilot monitor');
});

test('D14: 番ごとに出す。開いたときにあった番・タブが前に出ているあいだに来た番は出さない', () => {
    const first = macNews(null, TURNS.slice(0, 1), true);
    assert.deepStrictEqual(first.show, []);
    const r = macNews(first.known, TURNS, true);
    assert.deepStrictEqual(r.show.map((t) => t.issue), [2]);
    assert.deepStrictEqual(macNews(r.known, TURNS, true).show, []);
    const front = macNews(first.known, TURNS, false);
    assert.deepStrictEqual(front.show, []);
    assert.deepStrictEqual(macNews(front.known, TURNS, true).show, [], '前に出ているあいだに見た番を、あとから出さない');
    assert.deepStrictEqual(macNews(r.known, [{ ...TURNS[1], at: 30 }], true).show.length, 1, '質問が替わったら新しい番');
});

test('入切の画面: 合意した絵の文言。モニターに組みこまれている', () => {
    for (const s of ['ほかの仕事をしていても、タブの数字で気づけます。', 'Mac の通知を出す', '席を離れたら、スマホに知らせる']) assert.ok(AWAY_HTML.includes(s), s);
    assert.ok(MONITOR_HTML.includes(AWAY_HTML));
    assert.match(MONITOR_HTML, /document\.title = tabTitle\(/);
});

test('［スマホの入口］: 1 回押すと別のタブで開く。なくしたときの手順と、秘密の値を聞かないことを書く（J11・D1・f2）', () => {
    assert.match(MONITOR_HTML, /<a class="ibtn phone-door" href="http:\/\/localhost:8790\/" target="_blank" rel="noopener noreferrer"/);
    for (const s of ['［忘れさせる］', '［入口を閉じる］', 'パスワードや秘密の値を聞きません']) assert.ok(AWAY_HTML.includes(s), s);
});
