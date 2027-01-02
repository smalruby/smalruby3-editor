'use strict';
/** page-script.test.js — テスト用の取り出し（helpers/page-script.js）が、始めと終わりをまちがえないことと、
 * 同じ役目の正規表現をテストに書き足していないこと（#6062・#6068）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { scriptsOf, scriptOf, withoutComments, textBetween, htmlRegexpLines } = require('./helpers/page-script');

test('scriptsOf: 属性の無い <script> の中身を、前から順に全部取り出す', () => {
    assert.deepStrictEqual(scriptsOf('<p>x</p><script>\na < b;\n</script><script data-panel="p">c</script><script>d</script>'), ['\na < b;\n', 'd']);
    assert.deepStrictEqual(scriptsOf('<p>x</p>'), []);
});

test('scriptOf: 始めのタグを選べる。無い・閉じていないときは、空で通さずに落とす', () => {
    const html = '<script data-panel="p">c</script><script>d</script>';
    assert.strictEqual(scriptOf(html), 'd');
    assert.strictEqual(scriptOf(html, '<script data-panel="p">'), 'c');
    assert.throws(() => scriptOf('<p>x</p>'), /が無い/);
    assert.throws(() => scriptOf('<script>d'), /閉じていない/);
});

test('withoutComments: コメントを改行に替える。閉じていないコメントは、残りを見えるままにする', () => {
    assert.strictEqual(withoutComments('<!-- a\nb -->c<!-- d -->e'), '\nc\ne');
    assert.strictEqual(withoutComments('x<!-- y'), 'x<!-- y');
});

test('textBetween: はさまれた所の、タグの外の文だけ。無い・閉じていないときは、空で通さずに落とす', () => {
    const cell = '<td><span class="t"><b class="who">人間:</b> <a href="#1">見る</a> &lt;x&gt;</span></td>';
    assert.strictEqual(textBetween(cell, '<span class="t">', '</span></td>'), '人間: 見る &lt;x&gt;');
    assert.strictEqual(textBetween('<i>文だけ</i>', '<i>', '</i>'), '文だけ');
    assert.throws(() => textBetween(cell, '<p>', '</p>'), /が無い/);
    assert.throws(() => textBetween('<i>x', '<i>', '</i>'), /閉じていない/);
    assert.throws(() => textBetween('<i>x<b</i>', '<i>', '</i>'), /閉じていない/);
});

test('htmlRegexpLines: <script> の取り出し・タグやコメントの取りのぞきの形だけを見つける', () => {
    const bad = [
        String.raw`const a = html.match(/<script>([\s\S]*?)<\/script>/g);`,
        String.raw`const b = html.match(/<SCRIPT data-panel="p">([\s\S]*)<\/SCRIPT>/)[1];`,
        String.raw`const c = cell.replace(/<[^>]+>/g, '');`,
        String.raw`const d = cell.replaceAll(/<\/?[^<>]*>/g, ' ');`,
        "assert.strictEqual(line.match(/-->/g).length, 1);",
        String.raw`const e = body.split(/<!--[\s\S]*?-->/).join('\n');`,
    ];
    const good = [
        String.raw`assert.ok(!/<script/i.test(h));`,
        String.raw`assert.doesNotMatch(html, /<script[^>]+src=/);`,
        "const html = '<script>d</script>';",
        String.raw`cmd.replace(/\$\{?\w+\}?|<[^>]*>/g, '5');`,
        "text.replace(/</g, '&lt;');",
        'assert.match(body, /^<!-- autopilot-mark round=1 -->/);',
        "body.split('-->').length",
    ];
    assert.deepStrictEqual(htmlRegexpLines([...good, ...bad].join('\n')), [8, 9, 10, 11, 12, 13]);
});

test('テストの中で、<script> の取り出しや、タグ・コメントの取りのぞきに正規表現を使わない（使うと CodeQL で PR が止まる）', () => {
    const files = fs.readdirSync(__dirname, { recursive: true }).filter((f) => /\.[cm]?js$/.test(f) && f !== path.basename(__filename)); // このファイルには、悪い例がある
    assert.ok(files.includes(path.join('helpers', 'page-script.js')) && files.length > 50, 'テストを読めている');
    const found = files.flatMap((f) => htmlRegexpLines(fs.readFileSync(path.join(__dirname, f), 'utf8')).map((n) => `${f}:${n}`));
    assert.deepStrictEqual(found, [], 'test/helpers/page-script.js の scriptsOf・textBetween・withoutComments を使う');
});
