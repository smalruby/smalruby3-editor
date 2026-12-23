'use strict';
/**
 * issue-links.test.js — 人間の確認のページで、Issue / PR の番号を GitHub へのリンクにする（#4485）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const il = require('../src/issue-links');

const REPO = 'https://github.com/smalruby/smalruby3-editor';
const A = (kind, n, text) => `<a href="${REPO}/${kind}/${n}" target="_blank" rel="noopener">${text}</a>`;

test('issueRefParts: #N は issues、PR #N は pull へのリンクに分ける', () => {
    assert.deepEqual(il.issueRefParts('（#4421）と PR #4065 を見る', REPO), [
        { text: '（' },
        { text: '#4421', href: `${REPO}/issues/4421` },
        { text: '）と ' },
        { text: 'PR #4065', href: `${REPO}/pull/4065` },
        { text: ' を見る' },
    ]);
    assert.deepEqual(il.issueRefParts('PR#12', REPO), [{ text: 'PR#12', href: `${REPO}/pull/12` }]);
});

test('issueRefParts: 番号でないもの（色・id・URL の #・文字の参照）は変えない', () => {
    for (const s of ['#fff', '#1a2b3c', '#Q1', 'page#12', 'a/#3', '&#35;', 'x#5', '#0', '##5', '#12abc', 'D12', '']) {
        assert.deepEqual(il.issueRefParts(s, REPO), s ? [{ text: s }] : [], s);
    }
});

test('issueRefParts: repo を省くと smalruby/smalruby3-editor、末尾の / は無視する', () => {
    assert.deepEqual(il.issueRefParts('#7'), [{ text: '#7', href: `${REPO}/issues/7` }]);
    assert.deepEqual(il.issueRefParts('#7', 'https://github.com/o/r/'), [{ text: '#7', href: 'https://github.com/o/r/issues/7' }]);
    // https の GitHub のほかは使わず既定にする（ページに変な URL を出さない）
    assert.deepEqual(il.issueRefParts('#7', 'javascript:alert(1)'), [{ text: '#7', href: `${REPO}/issues/7` }]);
});

test('linkifyIssueRefs: 本文の #N と PR #N をリンクにする', () => {
    assert.equal(il.linkifyIssueRefs('<p>#4421 と PR #4065</p>'),
        `<p>${A('issues', 4421, '#4421')} と ${A('pull', 4065, 'PR #4065')}</p>`);
    assert.equal(il.linkifyIssueRefs('<li><b>#1</b> x</li>', { repo: 'o/r' }),
        '<li><b><a href="https://github.com/o/r/issues/1" target="_blank" rel="noopener">#1</a></b> x</li>');
});

test('linkifyIssueRefs: コードの中・リンクの中・色・id・属性・script・style・コメントは変えない', () => {
    const keep = [
        '<code>#12</code>',
        '<pre>PR #12\n#13</pre>',
        '<a href="https://example.com">#12</a>',
        '<a href="x"><span>PR #12</span></a>',
        '<p style="color:#123">x</p>',
        '<div id="q" data-ref="#12" title="#12">#Q1 #fff</div>',
        '<style>.a{color:#333}</style>',
        '<script>const s = "#12"; if (a < b) x("#13");</script>',
        '<!-- #12 -->',
        '<textarea>#12</textarea>',
        '<p>&#35;12 page#12</p>',
    ];
    for (const s of keep) assert.equal(il.linkifyIssueRefs(s), s, s);
});

test('linkifyIssueRefs: コードやリンクを閉じたあとの本文は変える。何度通しても同じ', () => {
    const src = '<p><code>#1</code> #2 <a href="u">#3</a> #4</p>';
    const once = il.linkifyIssueRefs(src);
    assert.equal(once, `<p><code>#1</code> ${A('issues', 2, '#2')} <a href="u">#3</a> ${A('issues', 4, '#4')}</p>`);
    assert.equal(il.linkifyIssueRefs(once), once);
});

test('linkifyIssueRefs: 属性の値の中の > で、属性の中にリンクを差しこまない', () => {
    for (const s of ['<p title="a > #12">x</p>', "<button onclick='if (a > b) go(\"#3\")'>#4</button>"]) {
        assert.equal(il.linkifyIssueRefs(s), s, s);
    }
    assert.equal(il.linkifyIssueRefs('<p data-x="a>b">#5</p>'), `<p data-x="a>b">${A('issues', 5, '#5')}</p>`);
});

test('linkifyIssueRefs: 閉じない <option> のあとの本文もリンクにする', () => {
    assert.equal(il.linkifyIssueRefs('<select><option>#1<option>#2</select><p>#5</p>'),
        `<select><option>#1<option>#2</select><p>${A('issues', 5, '#5')}</p>`);
});

test('linkifyIssueRefs: 大文字のタグ・閉じていない < もこわさない', () => {
    assert.equal(il.linkifyIssueRefs('<CODE>#1</CODE> a < b #2'), `<CODE>#1</CODE> a < b ${A('issues', 2, '#2')}`);
});

// テンプレートは Node の require を使えないので、同じ決まりの関数を 1 行で持つ。モジュールと同じに分けるかを確かめる
for (const name of ['release-check', 'current-status']) {
    test(`テンプレート（${name}）の issueRefParts はモジュールと同じに分ける`, () => {
        const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', name, 'template.html'), 'utf8');
        const line = tpl.split('\n').find((l) => l.startsWith('function issueRefParts('));
        assert.ok(line, 'テンプレートに issueRefParts がある');
        const ctx = {};
        vm.runInNewContext(`${line}\nthis.f = issueRefParts;`, ctx);
        const cases = ['（#4421）と PR #4065 を見る', 'PR#12', '#fff #1a2b3c #Q1 page#12 &#35; x#5 #0 ##5', '#7 です', ''];
        for (const s of cases) {
            assert.deepEqual(JSON.parse(JSON.stringify(ctx.f(s, REPO))), il.issueRefParts(s, REPO), s);
            assert.deepEqual(JSON.parse(JSON.stringify(ctx.f(s, 'https://github.com/o/r'))), il.issueRefParts(s, 'https://github.com/o/r'), s);
        }
    });
}
