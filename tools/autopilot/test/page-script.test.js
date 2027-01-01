'use strict';
/** page-script.test.js — テスト用の取り出し（helpers/page-script.js）が、始めと終わりをまちがえないこと（#6062）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { scriptsOf, scriptOf, withoutComments } = require('./helpers/page-script');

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
