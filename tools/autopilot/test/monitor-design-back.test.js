'use strict';
// SPDX-License-Identifier: MIT
/** monitor-design-back.test.js — 設計を戻す・やめる・あとで・もう一度頼む・閉じた知らせの画面（#6137・G11・G12、D1・D13・D19・D26・D28）。最小の document で動かす。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');
const { designStep, designView, designKeptView } = require('../src/design');
const { boardNeeds } = require('../src/aside');
const { boardTurns } = require('../src/monitor-board');
const fx = require('./helpers/design-fixture');

const script = scriptOf(MONITOR_HTML);
function page(reply = () => ({ ok: true })) {
    const els = {};
    const posts = [];
    const toasts = [];
    const copied = [];
    const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', hidden: false, value: '', dataset: {}, style: { setProperty() {} }, contains: () => false,
        classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], addEventListener() {}, scrollIntoView() {}, focus() {} });
    const ctx = vm.createContext({
        console, CSS: { escape: String }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class {}, getComputedStyle: () => ({ getPropertyValue: () => '2s' }),
        document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible', documentElement: el('html'), body: el('body') },
        localStorage: { getItem: () => null, setItem() {} }, navigator: {}, location: { hash: '' }, fetch: async () => { throw new Error('offline'); }, posts, toasts, copied, reply,
    });
    ctx.window = ctx;
    ctx.addEventListener = () => {};
    ctx.matchMedia = () => ({ matches: true, addEventListener() {} });
    vm.runInContext(script.slice(0, script.indexOf('// ---- イベント ----'))
        + '\ntoast = (m) => { toasts.push(m); }; refresh = async () => {}; copyText = async (t) => { copied.push(t); return true; }; opPost = async (path, body) => { posts.push([path, JSON.parse(JSON.stringify(body))]); return reply(body); };'
        + '\nthis.api = { render: (d) => { lastBoard = d; renderInbox(d); renderBoard(d); }, askBack: askDesignBack, back: backDesign, quit: quitDesign, ask: askDesign, seen: seenDesign, onHost: continueDesignOnHost };', ctx);
    return { ...ctx.api, html: () => el('inbox-wait').innerHTML, posts: () => JSON.parse(JSON.stringify(posts)), toasts, copied };
}
const part = (html, testid) => { const i = html.indexOf(`data-testid="${testid}"`); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
const epic = (issue, o = {}) => ({ issue, title: `題 ${issue}`, url: `https://x/${issue}`, status: 'Backlog', kind: 'EPIC', labels: [], prs: [], agreed: false, designBlock: issue, ...o });
const board = (items, o = {}) => {
    const b = { updatedAt: 1, items, running: [], monitorQuestions: [], epicGroups: [], aside: [], designOrder: { view: 5, url: 'https://x/v', numbers: [5, 2, 1], at: 1, error: null, failedAt: null }, ...o };
    return { ...b, deskNeeds: boardNeeds(b) };
};
const view = (rec, o) => designView(rec, { now: 10, staleMs: 1e6, ...o });
const on = (rec, o) => board([epic(5, { design: view(rec, o) }), epic(2)]);

test('「ここまでの答え」の行ごとに［ここまで戻す］を置く。押すと、取り消す答えと次に起きることを確かめてから戻す（D13）', async () => {
    const p = page();
    const rec = fx.atCriteria();
    const run = rec.answers[0].run;
    p.render(on(rec));
    assert.match(part(p.html(), 'design-history'), new RegExp(`ストーリー[\\s\\S]*data-act="design-back" data-issue="5" data-run="${run}"[\\s\\S]*ここまで戻す`));
    p.askBack(5, run);
    assert.deepStrictEqual(p.posts(), [], 'まだ送らない');
    assert.match(part(p.html(), 'design-back-confirm'), /ストーリー[\s\S]*取り消[\s\S]*もう一度/);
    await p.back(5, run);
    assert.deepStrictEqual(p.posts(), [['/design/back', { issue: 5, run, count: 1 }]]);
    assert.match(p.toasts.join(), /#5.*戻しました/);
});

test('戻したあとは、出し直したページだと分かる文が出る。取り消した答えは印だけで、ボタンは無い（D13）', () => {
    const p = page();
    const was = fx.atCriteria();
    p.render(on(designStep(was, { type: 'back', run: was.answers[0].run, count: 1, at: 9 }).rec));
    const card = part(p.html(), 'design-card');
    assert.match(part(card, 'design-redo'), /送った中身が入っています/);
    assert.match(part(card, 'design-history'), /取り消した/);
    assert.ok(!card.includes('data-act="design-back"'));
});

test('渡したあとは、戻す・やめる・あとで を出さず、止めたいときの道を文で出す（D1）', () => {
    const p = page();
    p.render(on({ ...fx.ran(fx.toRun(), fx.passedOutcome()), turn: 'done', doneAt: 50 }));
    const card = part(p.html(), 'design-card');
    assert.ok(!/data-act="design-(back|quit|later)"/.test(card));
    assert.match(part(card, 'design-locked'), /GitHub/);
});

test('［設計をやめる］で並びに戻り、作りかけがあること・続きから頼めることが分かる（G12・D26）', async () => {
    const p = page();
    const rec = fx.atCriteria();
    p.render(on(rec));
    assert.match(part(p.html(), 'design-card'), /data-act="design-quit"[\s\S]*設計をやめる[\s\S]*data-act="design-later"[\s\S]*あとで/);
    await p.quit(5, false);
    assert.deepStrictEqual(p.posts(), [['/design/quit', { issue: 5, later: false }]]);
    assert.match(p.toasts.join(), /並びに戻し[\s\S]*残/);
    p.render(board([epic(5, { designKept: designKeptView(designStep(rec, { type: 'quit', at: 9 }).rec) }), epic(2)]));
    const queue = part(p.html(), 'design-queue');
    assert.match(queue, /data-issue="5"[\s\S]*作りかけ[\s\S]*見本と基準[\s\S]*続きから頼む/);
});

test('並びの行にも［あとで］がある。外すと並びと右の流れの番から消え、「いまはやらない」から戻せる（G12）', () => {
    const p = page();
    const items = [epic(5), epic(2)];
    p.render(board(items));
    assert.match(part(p.html(), 'design-queue'), /data-act="aside" data-key="5"[^>]*>あとで/);
    p.render(board(items, { aside: [5] }));
    const queue = part(p.html(), 'design-queue');
    assert.ok(!queue.includes('data-issue="5"') && queue.includes('data-issue="2"'));
    assert.match(queue, /data-issue="2"[\s\S]*ビューのいちばん上/);
    assert.match(part(p.html(), 'desk-aside'), /題 5[\s\S]*data-act="aside-back" data-key="5"/);
});

test('並びから外した EPIC は、表と右の流れで人間の番にしない', () => {
    const { deskModel } = require('../src/monitor-desk');
    const { flowModel } = require('../src/monitor-flow');
    const { inboxModel } = require('../src/monitor-inbox');
    const { forYouModel } = require('../src/human-action');
    const b = board([epic(5), epic(2)], { aside: [5] });
    const desk = deskModel({ board: b, inbox: inboxModel(b, null), forYou: forYouModel(b, {}), blocked: [], tasks: null, today: '2027-01-02', aside: [5] });
    const o = { board: b, desk, blocked: [], today: '2027-01-02' };
    const flow = flowModel(o);
    assert.deepStrictEqual([desk.count, flow.design.map((c) => c.issue), flow.stages[0].on.length], [0, [2], 0]);
    assert.match(flow.stages[0].wait.find((c) => c.issue === 5).now, /いまはやらない/);
    assert.strictEqual(boardTurns(o)[5].human, false);
});

test('止まったら［もう一度頼む］で続きからと分かる。3 回続けて止まったら「ホストで続ける」道も並べる（G11・D19）', async () => {
    const p = page(() => ({ ok: true, waiting: false }));
    const s = fx.start(fx.answer(fx.atStory()));
    p.render(on({ ...s, stalls: 1, stalledAt: 9 }, { now: 1e7 }));
    let card = part(p.html(), 'design-card');
    assert.match(card, /答えを残したまま続きから[\s\S]*もう一度頼む/);
    assert.ok(!card.includes('design-host'));
    p.render(on({ ...s, stalls: 3, stalledAt: 9 }, { now: 1e7 }));
    card = part(p.html(), 'design-card');
    assert.match(part(card, 'design-host'), /3 回続けて[\s\S]*ホスト[\s\S]*data-act="design-host-continue"/);
    await p.onHost(5);
    assert.deepStrictEqual(p.posts(), [['/design/host', { issue: 5 }]]);
});

test('設計中に閉じられた EPIC は、板に無くても知らせ、［続きから頼む］と［分かった］を出す（D28・D48）', async () => {
    const p = page();
    const kept = { ...designKeptView(designStep(fx.atCriteria(), { type: 'closed', at: 9 }).rec), title: '<b>題' };
    p.render(board([epic(2)], { designClosed: [kept] }));
    const note = part(p.html(), 'design-closed');
    assert.match(note, /#5[\s\S]*閉じられ[\s\S]*開き直[\s\S]*続きから頼む[\s\S]*分かった/);
    assert.ok(!note.includes('<b>題'));
    await p.seen(5);
    assert.deepStrictEqual(p.posts(), [['/design/seen', { issue: 5 }]]);
});

test('閉じられた設計の続きを、ほかの相談中で頼めないときは、ボタンと同じ言葉と理由を文で出す（D43）', () => {
    const p = page();
    const ask = { label: 'ストーリーの案まで頼む', why: '見本と基準まで進んだ設計なので、いまの相談（#3）のあとで頼めます', code: 'later' };
    const kept = { ...designKeptView(designStep(fx.atCriteria(), { type: 'closed', at: 9 }).rec), ask };
    p.render(board([epic(2)], { designClosed: [kept] }));
    const note = part(p.html(), 'design-closed');
    assert.match(note, /［ストーリーの案まで頼む］を押してください。見本と基準まで進んだ設計なので、いまの相談（#3）のあとで頼めます。/);
    assert.ok(!note.includes('続きから頼む'));
});

test('続きから頼んだときは、ページが出たか・AI が始めたかを言い分ける', async () => {
    for (const [reply, want] of [[{ ok: true, page: true }, /途中だったページ/], [{ ok: true, waiting: false }, /続き|始め/]]) {
        const p = page(() => reply);
        p.render(board([epic(5)]));
        await p.ask(5, null);
        assert.match(p.toasts.join(), want);
    }
});

test('［分かった］を押した閉じられた設計は、たたんだ中に残り、そこから続きを頼める（D48）', () => {
    const p = page();
    const kept = { ...designKeptView(designStep(fx.atCriteria(), { type: 'closed', at: 9 }).rec), seen: true };
    p.render(board([epic(2)], { designClosed: [kept] }));
    assert.ok(!p.html().includes('data-testid="design-closed"'), '知らせは出さない');
    const fold = p.html().slice(p.html().indexOf('data-testid="design-closed-seen"'));
    assert.match(fold, /閉じられた設計 · 1[\s\S]*data-act="design-ask" data-issue="5"[\s\S]*続きから頼む/);
});

test('閉じられた設計の続きを頼んで、ほかで設計が進んでいるときは、その場に知らせを出す（D29）', async () => {
    const p = page(() => { throw Object.assign(new Error('x'), { status: 409, body: { code: 'owner', owner: 'AI のセッションが進めています' } }); });
    const kept = designKeptView(designStep(fx.atCriteria(), { type: 'closed', at: 9 }).rec);
    p.render(board([epic(2)], { designClosed: [kept] }));
    await p.ask(5, null);
    assert.match(part(p.html(), 'design-closed'), /data-testid="design-ask-confirm"[\s\S]*AI のセッション[\s\S]*それでも頼む/);
});
