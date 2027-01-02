'use strict';
// モニターが GitHub の文（題名・コメント・質問・指摘・ログ）を HTML として描かないこと（脅威 T7・#2903）。
// 同じページのスクリプトは合言葉を使えるので、差しこみが 1 か所でもあると 🙋 を外す・マージするなどを動かせる。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { MONITOR_HTML } = require('../src/monitor');
const { safeHref, renderMiniMarkdown, titleTipInfo, boardNow } = require('../src/monitor-inbox');
const { renderHumanWaitsHtml, HUMAN_WAIT_REASONS } = require('../src/phases');
const { linkIssueRefs } = require('../src/human-action');
const { renderEpicGroupsHtml } = require('../src/epic-summary');
const { scriptOf } = require('./helpers/page-script');

const EVIL = '<img src=x onerror=alert(1)>';
const EVIL_ATTR = '"><img src=x onerror=alert(1)>';
const BAD_URLS = ['javascript:alert(1)', ' javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,<b>x</b>',
    'java\tscript:alert(1)', '//evil.example/', '/board', 'http://evil.example/', ''];

/** HTML の文字列に、差しこまれた要素・属性が無いこと（エスケープされた文字は通す） */
function assertInert(html, label) {
    assert.ok(!/<img/i.test(html), `${label}: <img> がそのまま出ている: ${html}`);
    // 本物のタグの属性の名前を拾う（"…" の中の値は飛ばす）。値から抜け出した on… の属性があれば落とす
    for (const [, attrs] of html.matchAll(/<[a-zA-Z][a-zA-Z0-9]*([^>]*)>/g)) {
        for (const [, name] of attrs.matchAll(/\s([^\s="]+)(?:="[^"]*")?/g)) {
            assert.ok(!/^on/i.test(name), `${label}: ${name} が属性になっている: ${html}`);
        }
    }
    assert.ok(!/href="\s*javascript:/i.test(html), `${label}: javascript: のリンク: ${html}`);
    assert.ok(!/href="\s*data:/i.test(html), `${label}: data: のリンク: ${html}`);
}

const script = scriptOf(MONITOR_HTML);
// クライアントの const の 1 行（アロー関数）か function を取り出す
const pickSrc = (name) => {
    const fn = script.match(new RegExp(`\\nfunction ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
    if (fn) return fn[0];
    const block = script.match(new RegExp(`\\nconst ${name} = [^\\n]*=> \\{\\n[\\s\\S]*?\\n\\};`));
    if (block) return block[0];
    const arrow = script.match(new RegExp(`\\nconst ${name} = [\\s\\S]*?;\\n(?=[^ ])`));
    assert.ok(arrow, `${name} exists`);
    return arrow[0];
};
const clientEsc = script.match(/\nconst esc = [^\n]*/)[0];
const clientRepoUrl = script.match(/\nconst repoUrl = [^\n]*/)[0];
// eslint-disable-next-line no-new-func
const client = (names, extra = '') => new Function('safeHref', 'splitPrsForTitle',
    `${clientEsc}\n${clientRepoUrl}\n${extra}\n${names.map(pickSrc).join('\n')}\nreturn { ${names.join(', ')} };`)(
    safeHref, require('../src/phases').splitPrsForTitle);

test('safeHref: https:// だけを通し、ほかは # にする', () => {
    assert.strictEqual(safeHref('https://github.com/smalruby/smalruby3-editor/issues/1'), 'https://github.com/smalruby/smalruby3-editor/issues/1');
    assert.strictEqual(safeHref('https://preview.smalruby.app/topic-x/'), 'https://preview.smalruby.app/topic-x/');
    for (const u of [...BAD_URLS, null, undefined, 12, { toString: () => 'https://x' }]) {
        assert.strictEqual(safeHref(u), '#', `${String(u)} を通さない`);
    }
});

test('safeHref: モニターへ埋め込める（自己完結）', () => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('return (' + safeHref.toString() + ')')();
    assert.strictEqual(fn('javascript:alert(1)'), '#');
    assert.ok(script.includes('function safeHref('), 'モニターのスクリプトに埋め込まれている');
});

test('renderMiniMarkdown: 指摘・観点の本文の HTML とリンクは文字のまま', () => {
    const h = renderMiniMarkdown(`# ${EVIL}\n- ${EVIL_ATTR}\n> ${EVIL}\n**${EVIL}** \`${EVIL}\`\n`
        + '[x](javascript:alert(1)) [y](https://a.example/"onmouseover=alert(1))\n```\n</code><script>alert(1)</script>\n```');
    assertInert(h, 'renderMiniMarkdown');
    assert.ok(!/<script/i.test(h));
    // 属性の値の中の &quot;onmouseover= は文字のまま（assertInert が属性の名前で確かめる）
});

test('renderHumanWaitsHtml: 題名と URL を差しこまない', () => {
    const reasons = HUMAN_WAIT_REASONS;
    for (const u of BAD_URLS) {
        const items = reasons.map((r, i) => ({ issue: i + 1, title: EVIL_ATTR, waitReason: r.key, waitUrl: u, url: u }));
        assertInert(renderHumanWaitsHtml(items, reasons), `waits ${u}`);
    }
    const ok = renderHumanWaitsHtml([{ issue: 1, waitReason: reasons[0].key, url: 'https://github.com/o/r/issues/1' }], reasons);
    assert.match(ok, /href="https:\/\/github\.com\/o\/r\/issues\/1"/);
});

test('linkIssueRefs: 状態の文の HTML は文字のまま、#番号だけリンクにする', () => {
    const h = linkIssueRefs(`${EVIL_ATTR} #12`, 'https://github.com/o/r');
    assertInert(h, 'linkIssueRefs');
    assert.match(h, /<a class="ilink" href="https:\/\/github\.com\/o\/r\/issues\/12"/);
});

test('renderEpicGroupsHtml: EPIC と子の題名・現在地の URL を差しこまない', () => {
    for (const u of BAD_URLS) {
        const h = renderEpicGroupsHtml([{ key: EVIL_ATTR, epic: 1, url: u, title: EVIL, priority: EVIL, stage: EVIL_ATTR, stageLabel: EVIL,
            total: 1, done: 0, items: [{ issue: 2, title: EVIL, running: EVIL }] }], { url: u, lastError: EVIL }, 0);
        assertInert(h, `epic ${u}`);
    }
});

test('titleTipInfo: 題名は文字で持つ（描くときに esc を通す）', () => {
    assert.strictEqual(titleTipInfo({ issue: 1, title: EVIL }).title, EVIL);
    assert.match(script, /const html = esc\(info\.title\)/);
});

test('モニターのクライアント: Issue のリンク・題名の強調・「いま」の一言は HTML を差しこまない', () => {
    const fns = client(['ilink', 'markHit', 'linkNums', 'nowHtml'], `const nowMode = 'auto'; ${boardNow.toString()}`);
    for (const u of BAD_URLS.filter(Boolean)) assertInert(fns.ilink(EVIL_ATTR, u), `ilink ${u}`);
    assert.match(fns.ilink(5), /href="https:\/\/github\.com\/smalruby\/smalruby3-editor\/issues\/5"/);
    assertInert(fns.markHit(EVIL_ATTR, 'img'), 'markHit');
    assertInert(fns.markHit(EVIL_ATTR, ''), 'markHit (空)');
    assertInert(fns.linkNums(EVIL + ' #3'), 'linkNums');
    assertInert(fns.nowHtml({ key: 'ai', label: EVIL }, { human: EVIL }), 'nowHtml (人間待ち)');
    assertInert(fns.nowHtml({ key: 'idle', label: 'x' }, { next: EVIL, status: EVIL }), 'nowHtml (次の動き)');
});

test('モニターのクライアント: 表の Issue・PR のリンクは https だけ', () => {
    const extra = 'const prMenuBtn = () => "";';
    const { boardLinks } = client(['boardLinks'], extra);
    for (const u of BAD_URLS.filter(Boolean)) {
        assertInert(boardLinks({ issue: 7, url: u, prs: [{ number: 8, state: 'OPEN' }] }), `boardLinks ${u}`);
    }
});

test('モニターのクライアント: ⋯ のメニュー・現在地・プレビューの href は safeHref を通す', () => {
    assert.match(pickSrc('openMenu'), /href="' \+ esc\(safeHref\(e\.href\)\)/);
    assert.match(pickSrc('renderCurrentStatus'), /a\.href = safeHref\(s\.url\)/);
    assert.match(script, /href="' \+ esc\(safeHref\(j\.check\.previewUrl\)\)/);
});

test('現在地のページ（テンプレート）: リンクは https だけ', () => {
    const tpl = fs.readFileSync(path.join(__dirname, '../templates/current-status/template.html'), 'utf8');
    const m = tpl.match(/function safeUrl\(u\) \{[^\n]*\}/);
    assert.ok(m, 'safeUrl がある');
    // eslint-disable-next-line no-new-func
    const safeUrl = new Function(`${m[0]}; return safeUrl;`)();
    for (const u of BAD_URLS) assert.strictEqual(safeUrl(u), null, u);
    assert.strictEqual(safeUrl('https://github.com/o/r/issues/1'), 'https://github.com/o/r/issues/1');
    assert.match(tpl, /function link\(href, text\) \{ const u = safeUrl\(href\);/);
});

test('モニターのクライアント: 作業机の「開く」も safeHref を通してから window.open する', () => {
    const src = script.match(/\nasync function doForYou\([^)]*\) \{[\s\S]*?\n\}/)[0];
    assert.match(src, /const wurl = w\.url \? safeHref\(w\.url\) : '#';/);
    assert.ok(!/window\.open\(w\.url/.test(src), 'w.url をそのまま開かない');
});

test('止まっている worker の欄: onclick の中の key は JSON にしてから esc する', () => {
    const { BLOCKED_PANEL_HTML } = require('../src/blocked-panel');
    const panel = scriptOf(BLOCKED_PANEL_HTML, '<script data-panel="blocked">');
    assert.match(panel, /const k = esc\(JSON\.stringify\(String\(x\.key\)\)\);/);
    // &quot; を含む key でも、属性の値を戻したときに JS の文字列から抜け出さない
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const key = 'a&quot;);alert(1);//';
    assert.strictEqual(JSON.parse(unescape(esc(JSON.stringify(key)))), key);
});

test('questionCard: 前の決めを質問の下に出し、HTML として描かない', () => {
    const stub = 'const qPick = {}, qNote = {}; const seedAnswers = (e) => { qPick[e.issue] = {}; qNote[e.issue] = {}; }, renewedQ = () => false;\n'
        + 'const findItem = () => null, tipTitle = () => "", ilink = () => "", goBtn = () => "", optionMark = () => "A";\n'
        + 'const recommendedAnswers = () => ({ ok: false }), chosenAnswers = () => ({ ok: false, answers: [], missing: [] }), recommendedSummary = () => "";';
    const { questionCard } = client(['questionCard'], stub);
    const card = (evaluation) => questionCard({ issue: 1, questions: [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }], evaluation }] }, true);
    const html = card({ earlier: `前の決め: nil は不定とする（2026-12-10・#3141）${EVIL}` });
    assert.match(html, /data-testid="inbox-question-earlier">前の決め: nil は不定とする（2026-12-10・#3141）&lt;img/);
    assertInert(html, 'earlier');
    assert.ok(!card(undefined).includes('inbox-question-earlier')); // 前に出した質問には欄が無い
});
