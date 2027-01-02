'use strict';
/**
 * monitor-click.test.js — モニターの「まとめてクリックを受ける」所を、本物の文のまま動かす（#6295）。
 * data-act の無いボタン・リンクは別の受け口（data-away・onclick・id）で動くので、ここでは何もせず戻る。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { AWAY_EVENTS, AWAY_SCRIPT } = require('../src/monitor-away');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptsOf } = require('./helpers/page-script');

const START = "// まとめてクリックを受ける（行は 5 秒ごとに作り直すので、要素ごとに付けない）\ndocument.addEventListener('click', ";

/** まとめて受ける関数の文を、画面のスクリプトから切り出す */
function clickSource() {
    const from = MONITOR_HTML.indexOf(START);
    assert.ok(from >= 0, 'まとめて受ける所が見つからない');
    return MONITOR_HTML.slice(from + START.length, MONITOR_HTML.indexOf('\n});', from) + 2);
}

/** 押すもの（ボタン・リンク）の代わり。attrs は HTML の属性 */
function pressable(tag, attrs) {
    const dataset = {};
    for (const [k, v] of Object.entries(attrs)) {
        if (k.startsWith('data-')) dataset[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = v;
    }
    const hit = (one) => one === tag || (one[0] === '#' && one.slice(1) === attrs.id) || (one[0] === '[' && one.slice(1, -1) in attrs);
    const el = { tagName: tag.toUpperCase(), id: attrs.id || '', dataset, setAttribute() {}, getAttribute: (k) => (k in attrs ? attrs[k] : null) };
    el.closest = (sel) => (sel.split(', ').some(hit) ? el : null);
    return el;
}

/**
 * 画面のスクリプトの一部を、知らない名前を「呼ばれたことを残すだけの関数」にして動かす
 * @param {string} body 動かす文
 * @param {object} known 本物の代わりに渡す名前
 * @returns {{result:*, calls:Array}}
 */
function run(body, known) {
    const calls = [];
    const node = () => ({ hidden: true, open: false, disabled: false, focus() {}, setAttribute() {}, contains: () => true, addEventListener() {} });
    const names = { document: { getElementById: node, addEventListener() {} }, tipState: { open: false }, ...known };
    const scope = new Proxy(names, {
        has: (t, k) => typeof k === 'string' && (k in t || !(k in globalThis)),
        get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : (...args) => { calls.push([k, ...args]); }),
    });
    return { result: new Function('scope', 'with (scope) {\n' + body + '\n}')(scope), calls };
}

const clickWith = () => { const r = run('return ' + clickSource(), {}); return { click: r.result, calls: r.calls }; };
const press = (click, target) => click({ target, stopPropagation() {} });

/** 画面の HTML にはじめからある、data-act の無いボタンとリンク */
function plainOnes() {
    const body = MONITOR_HTML.slice(MONITOR_HTML.indexOf('<body'));
    const scripts = ['<script>', '<script data-panel="blocked">'].flatMap((open) => scriptsOf(body, open));
    const html = scripts.reduce((rest, script) => rest.split(script).join(''), body);
    return Array.from(html.matchAll(/<(button|a)\b([^>]*)>/g), (m) => {
        const attrs = {};
        for (const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] || '';
        return { html: m[0], el: pressable(m[1], attrs), attrs };
    }).filter((x) => !('data-act' in x.attrs));
}

test('data-act の無いボタン・リンクを押しても、ページのエラーにならない（全部を 1 つずつ）', () => {
    const all = plainOnes();
    for (const k of ['mac', 'phone']) assert.ok(all.some((x) => x.attrs['data-away'] === k), k + ' の切りかえを見ている');
    assert.ok(all.some((x) => x.attrs.id === 'drawerclose') && all.some((x) => x.el.tagName === 'A'), 'ほかの窓のボタンとリンクも見ている');
    const broken = [];
    for (const x of all) {
        try { press(clickWith().click, x.el); } catch (e) { broken.push(x.html + ' → ' + e.message); }
    }
    assert.deepStrictEqual(broken, []);
});

test('［お知らせ］の 2 つの切りかえは、いままでどおり保存の口へ届く（J3）', async () => {
    for (const [k, body] of [['mac', { mac: false }], ['phone', { phone: false }]]) {
        const sent = [];
        let onAway = null;
        const away = { open: true, contains: () => true, addEventListener: (type, fn) => { if (type === 'click') onAway = fn; } };
        run(AWAY_SCRIPT + AWAY_EVENTS, {
            document: { getElementById: () => away, addEventListener() {} },
            opKey: (...a) => a.join(':'),
            runOp: async (o) => { sent.push([o.op, o.body]); },
        });
        const btn = pressable('button', { 'data-away': k, 'aria-pressed': 'true' });
        // 本物と同じ順: 切りかえの受け口 → ページ全体の受け口
        onAway({ target: btn });
        const { click, calls } = clickWith();
        press(click, btn);
        await null;
        assert.deepStrictEqual(sent, [['away', body]], k);
        assert.deepStrictEqual(calls.map((c) => c[0]), ['closeMenus'], 'ページ全体の受け口は、ほかの操作を始めない');
    }
});

test('話す画面（tk-）の操作は、いままでどおり talkAction に渡る。書く欄は渡さない', () => {
    for (const [act, want] of [['tk-open', 1], ['tk-send', 1], ['tk-field', 0]]) {
        const { click, calls } = clickWith();
        const el = pressable('button', { 'data-act': act });
        press(click, el);
        assert.deepStrictEqual(calls.filter((c) => c[0] === 'talkAction'), want ? [['talkAction', act, el]] : [], act);
    }
});
