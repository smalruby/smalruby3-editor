'use strict';
// モニターの優先度（⋯ の P0〜P3・#2934）と並列の計画の行（EPIC #2384）
const test = require('node:test');
const assert = require('node:assert');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');

const script = scriptOf(MONITOR_HTML);
const pick = (name) => {
    const m = script.match(new RegExp(`function ${name}\\(it\\) \\{[\\s\\S]*?\\n\\}`));
    assert.ok(m, `${name} exists`);
    const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    return new Function('esc', `${m[0]}; return ${name};`)(esc);
};

test('MONITOR_HTML: 並列の上限の窓と script の構文（負荷の行は上の帯の worker の札へ・#2935）', () => {
    assert.match(MONITOR_HTML, /data-testid="limit-pop"/);
    assert.doesNotThrow(() => new Function(script));
});

test('prioInfo: 自分の値・継いだ値・EPIC の説明（#2934）', () => {
    const prioInfo = pick('prioInfo');
    const own = prioInfo({ issue: 5, priority: 'P1', effectivePriority: { priority: 'P1', source: 'own', from: null } });
    assert.deepStrictEqual(own, { priority: 'P1', source: 'own', tip: '優先度 P1', epic: false });
    const inh = prioInfo({ issue: 6, effectivePriority: { priority: 'P0', source: 'inherited', from: 2384 } });
    assert.strictEqual(inh.priority, 'P0');
    assert.match(inh.tip, /#2384 から継いだ/);
    const epic = prioInfo({ issue: 7, kind: 'EPIC', effectivePriority: { priority: 'P2', source: 'default', from: null } });
    assert.strictEqual(epic.epic, true);
    assert.match(epic.tip, /未設定/);
    assert.strictEqual(prioInfo({ issue: 8 }).priority, 'P2');
});

test('⋯ のメニューの優先度: 見出し・P0〜P3・いまの値を押した形・EPIC の添え書き（#2934）', () => {
    const src = script.match(/function openMenu\(anchor, entries\) \{[\s\S]*?\n\}/)[0];
    const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let html = '';
    const layer = { set innerHTML(v) { html = v; }, firstChild: {} };
    const env = { closeMenus: () => {}, placeMenu: () => {}, safeHref: (u) => u, esc,
        document: { getElementById: () => layer }, setPriority: () => {} };
    // eslint-disable-next-line no-new-func
    const run = new Function(...Object.keys(env), `let menuActs = []; ${src}; return (a, e) => { openMenu(a, e); return menuActs; };`)(...Object.values(env));
    const acts = run({}, [{ prio: { priority: 'P1', source: 'own', tip: '優先度 P1', epic: true }, issue: 9 }]);
    assert.match(html, /<div class="menu-hd">優先度（継いでいる sub-issue にも効く）<\/div>/);
    assert.match(html, /data-testid="row-menu-priority"/);
    for (const p of ['P0', 'P1', 'P2', 'P3']) assert.match(html, new RegExp('>' + p + '</button>'));
    assert.match(html, /aria-checked="true" data-mi="1"[^>]*>P1</);
    assert.strictEqual((html.match(/aria-checked="true"/g) || []).length, 1);
    // いまの自分の値は押しても何もしない。ほかは setPriority
    assert.strictEqual(acts[1], null);
    assert.strictEqual(typeof acts[0], 'function');
    run({}, [{ prio: { priority: 'P2', source: 'inherited', tip: 'x', epic: false }, issue: 9 }]);
    assert.doesNotMatch(html, /sub-issue にも効く/);
});

test('setPriority: 成功したら読み直さずに帯と ⋯ の値を変え、EPIC を継ぐ sub-issue の帯も変える（#3025）', async () => {
    const src = script.match(/async function setPriority\(issue, priority\) \{[\s\S]*?\n\}/)[0];
    const { withPriorityChange, settlePriorityPending } = require('../src/scheduler');
    let rerendered = 0;
    const board = { items: [
        { issue: 10, kind: 'EPIC', priority: 'P2', effectivePriority: { priority: 'P2', source: 'own', from: null } },
        { issue: 11, parent: { number: 10 }, priority: null, effectivePriority: { priority: 'P2', source: 'inherited', from: 10 } },
    ] };
    // eslint-disable-next-line no-new-func
    const make = new Function('runOp', 'withPriorityChange', 'rerender', 'lastBoard',
        `let prioPending = {}; ${src}; return { setPriority, pending: () => prioPending };`);
    const env = make(async (o) => { o.onOk({ issue: 10, priority: 'P0' }); }, withPriorityChange, () => { rerendered++; }, board);
    await env.setPriority(10, 'P0');
    const prioInfo = pick('prioInfo');
    assert.strictEqual(prioInfo(board.items[0]).priority, 'P0');
    assert.strictEqual(prioInfo(board.items[0]).source, 'own');
    assert.strictEqual(prioInfo(board.items[1]).priority, 'P0');
    assert.strictEqual(rerendered, 1);
    assert.deepStrictEqual(env.pending(), { 10: 'P0' });
    // 5 秒ごとの読み込みが古いキャッシュを返しても、保留で新しい値を保つ
    assert.match(script, /const pr = settlePriorityPending\(prioPending, d\.items \|\| \[\]\);\n {4}prioPending = pr\.pending;\n {4}d\.items = pr\.items;/);
    assert.ok(script.includes(String(settlePriorityPending)), '純粋関数を verbatim で埋め込む');
});
