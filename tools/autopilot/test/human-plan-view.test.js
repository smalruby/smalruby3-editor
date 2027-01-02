'use strict';
/** human-plan-view.test.js — 人間の作業の行と、手順の案内の見た目（#6182）。最小の document でページのスクリプトを動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');
const P = require('../src/human-plan');

const script = scriptOf(MONITOR_HTML);
const EVIL = '<img src=x onerror=alert(1)>';
const DAY = new Date();
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TODAY = key(DAY);
const USER = { __typename: 'User', login: 'owner' };
const plan = (body, o) => ({ ...P.buildPlan({ body, author: USER, editors: [], editCount: 0, comments: [] }, { owner: 'admin' }, { done: [], look: null, was: null, draft: null, ...o }), drafting: false, draftFailed: false });
const line = (who, what) => `人間がすること: ${TODAY} ${who} ${what}`;
const item = (issue, humanPlan, o) => ({ issue, title: `題 ${issue}`, url: `https://github.com/smalruby/smalruby3-editor/issues/${issue}`, status: 'Backlog', kind: 'Issue', hitl: true, waitReason: 'hand', labels: [], prs: [], lookDate: null, humanPlan, ...o });

function page(items) {
    const els = {};
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: {}, scrollTop: 0, contains: () => false,
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, focus() {}, scrollIntoView() {} });
    const sent = [];
    const copied = [];
    const ctx = vm.createContext({
        console, Headers, URL, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {},
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: () => null, setItem() {} }, navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } },
        location: { hash: '', href: 'http://127.0.0.1/', origin: 'http://127.0.0.1' }, fetch: async () => { throw new Error('offline'); },
        addEventListener() {}, open: () => null, getComputedStyle: () => ({ getPropertyValue: () => '0' }), matchMedia: () => ({ matches: true, addEventListener() {} }),
    });
    ctx.window = ctx;
    ctx.sent = sent;
    ctx.copied = copied;
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\nrunOp = async (o) => { sent.push([o.op, o.query.issue, o.body]); }; refresh = async () => {}; toast = () => {}; copyText = async (t) => { copied.push(t); return true; };'
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); }, guide: (n) => hostGuideHtml(n), act: planAction, host: hostAction };', ctx);
    ctx.api.render({ updatedAt: 1, items, running: [], monitorQuestions: [], aside: [] });
    return { ...ctx.api, html: () => el('inbox-wait').innerHTML, sent, copied };
}

test('W1・W3・W4: 人間がする行に、すること・いま出たわけ・［Issue を開く］［今回の分は済んだ］が出る。文はそのまま HTML にしない', () => {
    const h = page([item(1, plan(line('人間', `結果を読む ${EVIL}`)))]).html();
    assert.match(h, /結果を読む/);
    assert.match(h, /data-testid="desk-plan-why"><b>いま出たわけ:<\/b> [^<]*に見る予定でした/);
    assert.match(h, />Issue を開く</);
    assert.match(h, new RegExp(`data-act="hp-done" data-issue="1" data-id="${P.planId(TODAY, `結果を読む ${EVIL}`)}"`));
    assert.ok(!h.includes('<img'));
});

test('W2・D86: ホストがする行は［手順を見て進める］。案内に、まとめて頼む番号と貼る 1 行が出て、コピーできる', async () => {
    const p = page([item(1, plan(line('ホスト', `測る ${EVIL}`))), item(2, plan(line('ホスト', '写す'))), item(3, plan(line('人間', '読む')))]);
    assert.match(p.html(), /🖥 ホストですること/);
    assert.match(p.html(), /data-act="hg-open" data-issue="1"[^>]*>手順を見て進める</);
    const g = p.guide(1);
    assert.match(g, /2 件を、1 回で頼めます/);
    assert.match(g, /人間のログインを使う前に、人間に確かめる/);
    assert.ok(!g.includes('<img') && !g.includes('読む」'));
    await p.host('hg-paste', 1, { dataset: {} });
    assert.match(p.copied[0], /#1「測る .*#2「写す」/);
});

test('W5: 書いていない・案・書いている途中の見た目。案は「AI の案」と出て、［これでよい］［違う］がある', () => {
    assert.match(page([item(1, plan('x'), { lookDate: TODAY })]).html(), /することがまだ書いてありません[\s\S]*AI に書いてもらう/);
    const h = page([item(1, plan('x', { draft: [{ at: TODAY, who: 'host', what: `測る${EVIL}` }] }))]).html();
    assert.match(h, /data-testid="desk-plan-draft"><b>AI の案<\/b>（まだ予定ではありません/);
    assert.match(h, /これでよい[\s\S]*違う/);
    assert.ok(!h.includes('<img') && !h.includes('hp-done'));
    const d = page([item(1, { ...plan('x'), drafting: true })]).html();
    assert.match(d, /AI が案を書いています/);
    assert.ok(!d.includes('hp-draft'));
});

test('W5: 書けなかったときは、AI が書いた理由も出す。文はそのまま HTML にしない', () => {
    const h = page([item(1, { ...plan('x'), draftFailed: true, draftWhy: `日がありません${EVIL}` }, { lookDate: TODAY })]).html();
    assert.match(h, /data-testid="desk-plan-failed">AI は案を書けませんでした（日がありません/);
    assert.ok(!h.includes('<img'));
});

test('W4: 予定のある行のツールチップに「済んだら GitHub で閉じる」と出さない', () => {
    assert.doesNotMatch(page([item(1, plan(line('人間', 'a'))), item(2, plan(line('ホスト', 'b')))]).html(), /済んだら GitHub で閉じる/);
});

test('D85: 送るのは、その行に出ている予定の印', async () => {
    const p = page([item(1, plan(line('人間', 'a')))]);
    await p.act('done', 1, { dataset: { id: 'abc' } });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.sent)), [['human-plan/done', 1, { id: 'abc' }]]);
});

test('AI に渡す確かめは、予定のある人間の作業でも出せる', () => {
    assert.match(script, /if \(r\.plan\) \{ const p = planParts\(r\); return \{ btn: p\.btn \+ moreBtn\(w\.issue\), below: p\.below \+ handOver \}; \}/);
});

test('W2: 予定の案内を開いても、GitHub を読み直さない（コメントを探す手順が無いため・問い合わせを増やさない）', async () => {
    const p = page([item(1, plan(line('ホスト', '測る')))]);
    await p.host('hg-open', 1, { focus() {} });
    assert.deepStrictEqual(p.sent, []);
});
