'use strict';
// Issues の左端の Issue のリンクと PR の印（#2471 / #2934）
const test = require('node:test');
const assert = require('node:assert');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');
const { splitPrsForTitle } = require('../src/phases');
const { safeHref } = require('../src/monitor-inbox');

const script = scriptOf(MONITOR_HTML);
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pickFn = (name, args) => {
    const m = script.match(new RegExp(`function ${name}\\(${args}\\) \\{[\\s\\S]*?\\n\\}`));
    assert.ok(m, `${name} exists`);
    const repoUrl = 'https://github.com/smalruby/smalruby3-editor';
    const prMenuBtn = () => '<button class="prmenu-btn">▼</button>';
    return new Function('esc', 'repoUrl', 'splitPrsForTitle', 'prMenuBtn', 'ICON_EXT', 'safeHref',
        `${m[0]}; return ${name};`)(esc, repoUrl, splitPrsForTitle, prMenuBtn, '<svg class="ext"></svg>', safeHref);
};

test('Issues の見出し: 優先度の帯・開閉・Issue・題名・いま・⋯ の 6 列（#2934）', () => {
    assert.match(MONITOR_HTML, /<th class="band"><\/th><th><\/th><th>Issue<\/th><th>題名<\/th><th class="now">いま<select[^>]*>[\s\S]*?<\/select><\/th><th class="mcell"><\/th>/);
    assert.doesNotMatch(MONITOR_HTML, /<th>優先<\/th>|<th>状態<\/th>|<th>進み<\/th>|<th>人間待ち<\/th>/);
    // 「いま」の中身の切りかえ（自動 / 次の動き / 時刻 / 人間待ち）。既定は自動
    assert.match(MONITOR_HTML, /<option value="auto">自動<\/option><option value="next">次の動き<\/option><option value="time">時刻<\/option><option value="wait">人間待ち<\/option>/);
});

test('優先度の ▲▼ は無くし、⋯ のメニューで P0〜P3 を選ぶ（#2934）', () => {
    assert.doesNotMatch(MONITOR_HTML, /#board \.prio button/);
    assert.doesNotMatch(script, /movePriority|board-priority-up/);
    assert.match(script, /entries\.push\('-', \{ prio: prioInfo\(it\), issue \}\)/);
    assert.match(script, /body: \{ issue, priority \}/);
});

test('外部リンクのアイコンは自己完結のインライン SVG（currentColor・aria-hidden）', () => {
    const m = MONITOR_HTML.match(/const ICON_EXT = ("[^\n]*");/);
    assert.ok(m, 'ICON_EXT exists');
    const svg = JSON.parse(m[1]);
    assert.match(svg, /^<svg /);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /currentColor/);
    assert.doesNotMatch(svg, /https?:/);
});

test('boardLinks: いつも #Issue を出し、PR は番号の右の小さな「PR」の印（#2934）', () => {
    const boardLinks = pickFn('boardLinks', 'it');
    const h = boardLinks({ issue: 2455, url: 'https://github.com/smalruby/smalruby3-editor/issues/2455',
        prs: [{ number: 2465, state: 'OPEN', isDraft: true }] });
    assert.match(h, /href="https:\/\/github\.com\/smalruby\/smalruby3-editor\/issues\/2455"/);
    assert.match(h, /aria-label="Issue #2455 を GitHub で開く"/);
    assert.match(h, /title="#2455"/);
    assert.match(h, />#2455<\/a>/);
    assert.match(h, /class="lk prmark" href="https:\/\/github\.com\/smalruby\/smalruby3-editor\/pull\/2465"/);
    assert.match(h, /aria-label="PR #2465 を GitHub で開く"/);
    assert.match(h, /title="PR #2465 draft"/);
    assert.match(h, />PR<\/a>/);
    assert.doesNotMatch(h, />PR #2465</);
    assert.strictEqual((h.match(/target="_blank" rel="noopener"/g) || []).length, 2);
    assert.doesNotMatch(h, /prmenu-btn/);
});

test('boardLinks: PR が無ければ Issue だけ・番号の無い行は空', () => {
    const boardLinks = pickFn('boardLinks', 'it');
    const h = boardLinks({ issue: 7, prs: [] });
    assert.match(h, /issues\/7"/);
    assert.doesNotMatch(h, />PR /);
    assert.strictEqual(boardLinks(null), '');
    assert.strictEqual(boardLinks({}), '');
});

test('boardLinks: merged / closed の PR があれば ▼ のメニューを添える・コンフリクトは印を残す', () => {
    const boardLinks = pickFn('boardLinks', 'it');
    const h = boardLinks({ issue: 9, prs: [
        { number: 10, state: 'MERGED', isDraft: false },
        { number: 11, state: 'OPEN', isDraft: false, mergeable: 'CONFLICTING' },
    ] });
    assert.match(h, /pull\/11"/);
    assert.doesNotMatch(h, /pull\/10"/);
    assert.match(h, /prmenu-btn/);
    assert.match(h, /data-testid="board-pr-conflict"/);
    assert.match(h, /class="lk prmark pr-conflict"/);
    assert.match(h, /コンフリクト/);
});

test('linkNums: 次の動きの #番号を別のタブで開くリンクにする（ほかの文字はエスケープ）', () => {
    const linkNums = pickFn('linkNums', 's');
    const h = linkNums('#2455 review・<b>');
    assert.match(h, /<a class="ilink" href="https:\/\/github\.com\/smalruby\/smalruby3-editor\/issues\/2455" target="_blank" rel="noopener">#2455<\/a>/);
    assert.match(h, /&lt;b&gt;/);
});

test('探す欄: 上の行に置き、Issues の中の絞り込み欄は無い（#2601）', () => {
    const top = MONITOR_HTML.match(/<header class="panel topline"[\s\S]*?<\/header>/)[0];
    assert.match(top, /<input id="q" type="search"[^>]*data-testid="monitor-find"/);
    assert.match(top, /placeholder="#番号・題名"/); // 1 行に収めるため短くした（#2935）
    assert.doesNotMatch(MONITOR_HTML, /data-testid="board-filter"/);
    // `/` で欄へ・URL の #番号 で開く
    assert.match(script, /e\.key === '\/' && !inInput/);
    assert.match(script, /addEventListener\('hashchange', findFromHash\)/);
});

test('markHit: 当たった文字に印を付け、ほかはエスケープする（#2601）', () => {
    const markHit = pickFn('markHit', 'text, q');
    assert.strictEqual(markHit('fix <b> rainbow', 'rain'), 'fix &lt;b&gt; <mark class="hit">rain</mark>bow');
    assert.strictEqual(markHit('abc', ''), 'abc');
    assert.strictEqual(markHit('abc', 'zz'), 'abc');
});

test('行の ⋯ のリンクの項目（GitHub で開く）を押すと、メニューを閉じる', () => {
    assert.match(script, /inMenu\.id === 'rowmenu' && t\.tagName === 'A'\) \{ setTimeout\(closeMenus, 0\); return; \}/);
});

test('「いま」の人間待ちの一言は、人間が答えるところ（waitUrl）へのリンク。https だけ・文字は escape（#2934 のレビュー）', () => {
    const { boardNow } = require('../src/monitor-inbox');
    const m = script.match(/function nowHtml\(sem, n\) \{[\s\S]*?\n\}/);
    assert.ok(m, 'nowHtml exists');
    const linkNums = (s) => esc(s);
    const nowHtml = new Function('esc', 'safeHref', 'boardNow', 'linkNums', 'nowMode', `${m[0]}; return nowHtml;`)(esc, safeHref, boardNow, linkNums, 'auto');
    const sem = { key: 'human', label: '人間の番' };
    const h = nowHtml(sem, { human: '分解案の確認', humanUrl: 'https://github.com/o/r/issues/1#issuecomment-9' });
    assert.match(h, /<span class="who">人間:<\/span> <a class="ilink" data-testid="board-now-wait" href="https:\/\/github\.com\/o\/r\/issues\/1#issuecomment-9" target="_blank" rel="noopener">分解案の確認<\/a>/);
    // https でない URL は # にし、言葉は escape する
    const bad = nowHtml(sem, { human: '<b>x</b>', humanUrl: 'javascript:alert(1)' });
    assert.match(bad, /href="#"/);
    assert.doesNotMatch(bad, /<b>x<\/b>|javascript:/);
    // waitUrl が無ければリンクにしない
    assert.doesNotMatch(nowHtml(sem, { human: '分解案の確認' }), /board-now-wait/);
    // 人間待ちでない一言にはリンクを付けない
    assert.doesNotMatch(nowHtml({ key: 'ai', label: 'AI が作業中' }, { phase: 'review', minutes: 6, humanUrl: 'https://github.com/o/r' }), /board-now-wait/);
});
