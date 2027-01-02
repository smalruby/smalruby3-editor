'use strict';
/**
 * monitor-work-view.test.js — EPIC・小さなタスクの所で「聞く・頼む」窓の描画（#6273）。ブラウザの代わりに、最小の document で動かす。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { page } = require('./helpers/talk-page');

const EVIL = '<img src=x onerror=alert(1)>';
const NOW = Date.now();
const ITEMS = [
    { issue: 10, kind: 'EPIC', title: '大きな作業', status: 'In Progress', labels: [], prs: [] },
    { issue: 11, kind: 'Issue', title: '子', status: 'In Progress', labels: [], prs: [], parent: { number: 10, title: '大きな作業' } },
    { issue: 20, kind: 'Issue', title: '小さなタスク', status: 'In Progress', labels: [], prs: [] },
    { issue: 30, kind: 'Task', title: '定期', status: 'In Progress', labels: [], prs: [] },
];
const board = (o = {}) => ({ updatedAt: NOW, items: ITEMS, running: [], monitorQuestions: [], aside: [], epicGroups: [], ...o });
const ANSWER = { kind: 'answer', text: '答えの文', saw: ['docs/a.md'], unsure: ['ほかの版'], found: [], plan: [], outside: [], similar: [], targets: [] };
const talk = (o = {}) => ({ id: 't-20270102-aaaa', purpose: 'work', issue: 10, at: NOW - 60000, text: 'この数字の出どころを教えて', images: [], state: 'done', phase: 'done', result: { kind: 'answer' },
    etaAt: NOW + 60000, readAt: NOW, rev: 2, seq: 2, similar: [], reply: ANSWER, answers: [], ...o });

function setup({ talks = [], place = { ok: true, known: true, issue: 10, about: null, title: '大きな作業', why: '' }, post, store = {}, d } = {}) {
    const calls = [];
    const json = (status, body) => ({ ok: status < 400, status, json: async () => body, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(body) });
    const p = page({ store, fetch: async (url, init) => {
        calls.push([String(url), init && init.body ? JSON.parse(init.body) : null]);
        if (!init || !init.method || init.method === 'GET') return json(200, { place: typeof place === 'function' ? place(Number(String(url).split('issue=')[1])) : place, talks });
        return post ? post(String(url), json) : json(200, { ok: true, talk: talk({ id: 't-20270102-bbbb', state: 'reading', phase: 'reading', reply: null, result: null }) });
    } });
    vm.runInContext('this.work = { open: openWork, act: workAction, draw: renderWork, send: () => sendWork(null), close: closeWork, flow: (x) => flowHtml(x), shown: () => wkShown };', p.ctx);
    p.desk(d || board());
    return { ...p, work: p.ctx.work, calls, body: () => p.el('workbody').innerHTML };
}

test('窓の枠に、送る前から「作業は止まりません」と止め方があり、「差し戻す」「設計に戻す」は無い（I3・D86・D95）', () => {
    const { WORK_MODAL_HTML } = require('../src/monitor-work-view');
    const at = (s) => WORK_MODAL_HTML.indexOf(s);
    assert.ok(at('聞く・頼む') < at('作業は止まりません。答えは、ここに付きます。'));
    assert.ok(at('作業は止まりません。答えは、ここに付きます。') < at('id="workbox"') && at('id="workbox"') < at('id="worksend"'));
    assert.match(WORK_MODAL_HTML, /止めたいときは、これまでどおり GitHub で止めます/);
    for (const no of ['差し戻す', '設計に戻す', 'EPIC にする']) assert.ok(!WORK_MODAL_HTML.includes(no), no);
});

test('答えに、見た所と確かめていないことが付き、言葉は HTML にならない（H5・D31）', async () => {
    const p = setup({ talks: [talk({ text: EVIL, reply: { ...ANSWER, text: EVIL + ' #5', saw: [EVIL] } })] });
    await p.work.open(10);
    assert.match(p.body(), /見た所/);
    assert.match(p.body(), /確かめていません/);
    assert.match(p.body(), /issues\/5"/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('答えを待つあいだは「読みました」とめやす。過ぎたら「もう一度頼む」と「ホストに貼る文にする」の両方（D9・D31）', async () => {
    const wait = { state: 'reading', phase: 'reading', reply: null, result: null };
    let p = setup({ talks: [talk(wait)] });
    await p.work.open(10);
    assert.match(p.body(), /読みました/);
    assert.match(p.body(), /ごろ<\/b>までに答えます/);
    assert.ok(!p.body().includes('data-act="tk-again"'));
    p = setup({ talks: [talk({ ...wait, phase: 'late' })] });
    await p.work.open(10);
    assert.match(p.body(), /data-act="tk-again"/);
    assert.match(p.body(), /data-act="wk-pick"/);
});

test('頼みは「受け取りました」までで、まだ直せないと書く。答えられないものは貼る文が出る', async () => {
    const p = setup({ talks: [talk({ state: 'read', phase: 'read', result: null, reply: { ...ANSWER, kind: 'request', text: null, request: '色を替える' } }),
        talk({ id: 't-20270102-cccc', state: 'read', phase: 'read', result: null, paste: '貼る文の中身', reply: { ...ANSWER, kind: 'host', text: null } })] });
    await p.work.open(10);
    assert.match(p.body(), /頼みを受け取りました/);
    assert.match(p.body(), /まだできません/);
    assert.match(p.body(), /貼る文の中身/);
    assert.match(p.body(), /data-act="tk-handed"/);
});

test('アイデアのときの話も、同じ所に見える（D29）', async () => {
    const p = setup({ talks: [talk({ id: 't-20270101-iiii', purpose: 'idea', text: 'はじめの言葉', result: { kind: 'epic', issue: 10 } }), talk()] });
    await p.work.open(10);
    assert.match(p.body(), /アイデアのときに話したこと/);
    assert.match(p.body(), /はじめの言葉/);
});

test('送ると番号と言葉を渡し、欄が空になる。断られたら言葉が残る（H5・D10）', async () => {
    const store = {};
    const p = setup({ store });
    await p.work.open(11);
    p.el('workbox').value = '教えて';
    await p.work.send();
    const [url, body] = p.calls.find((c) => c[0].includes('/talks/ask'));
    assert.ok(url.includes('talks/ask'));
    assert.deepEqual([body.issue, body.text], [11, '教えて']);
    assert.equal(p.el('workbox').value, '');
    const q = setup({ post: (u, json) => json(502, { error: 'issue not read', message: '確かめられなかった' }) });
    await q.work.open(10);
    q.el('workbox').value = '教えて';
    await q.work.send();
    assert.equal(q.el('workbox').value, '教えて');
});

test('書きかけは所ごとに残り、閉じて開き直しても戻る', async () => {
    const store = { 'autopilot:workBox': JSON.stringify({ 10: '書きかけ' }) };
    const p = setup({ store, place: (n) => ({ ok: true, known: true, issue: n === 20 ? 20 : 10, about: n === 11 ? 11 : null, title: '', why: '' }) });
    await p.work.open(11); // 子から開いても、同じ所
    assert.equal(p.el('workbox').value, '書きかけ');
    p.work.close();
    await p.work.open(20);
    assert.equal(p.el('workbox').value, '');
});

test('開いたあとで親の EPIC の所だと分かったら、書いた言葉も、親の所の書きかけも残る', async () => {
    const store = { 'autopilot:workBox': JSON.stringify({ 10: '親の書きかけ', 99: '子の書きかけ' }) };
    const p = setup({ store, place: { ok: true, known: false, issue: 10, about: 99, title: '大きな作業', why: '' } });
    await p.work.open(99);
    assert.match(p.el('workbox').value, /親の書きかけ/);
    assert.match(p.el('workbox').value, /子の書きかけ/);
    assert.deepEqual(Object.keys(JSON.parse(store['autopilot:workBox'])), ['10']);
});

test('描き直しても、書く欄は作り直さない', async () => {
    const p = setup({ talks: [talk()] });
    await p.work.open(10);
    assert.ok(!p.body().includes('<textarea id="workbox"'));
    p.el('workbox').value = '途中';
    p.work.draw();
    assert.equal(p.el('workbox').value, '途中');
});

test('言い直すと、書いた言葉が欄に戻る（D10）', async () => {
    const t = talk({ state: 'reading', phase: 'reading', reply: null, result: null });
    const p = setup({ talks: [t], post: (u, json) => json(200, { ok: true, talk: { ...t, state: 'closed', phase: 'closed', seq: 9 } }) });
    await p.work.open(10);
    await p.work.act('wk-redo', { dataset: { talk: t.id } });
    assert.equal(p.el('workbox').value, 'この数字の出どころを教えて');
});

test('消すのは、確かめてから（D30）', async () => {
    const p = setup({ talks: [talk()] });
    await p.work.open(10);
    await p.work.act('wk-ask-remove', { dataset: { talk: talk().id } });
    assert.ok(!p.calls.some((c) => c[0].includes('talks/remove')));
    assert.match(p.body(), /消すと、戻せません/);
    await p.work.act('wk-remove', { dataset: { talk: talk().id } });
    assert.ok(p.calls.some((c) => c[0].includes('talks/remove')));
});

test('定期タスクでは書けず、GitHub で直すと分かる（D14）', async () => {
    const p = setup({ place: { ok: false, known: true, issue: 30, about: null, title: '定期', why: '定期タスクのことは、ここでは聞けません。GitHub で直してください。' } });
    await p.work.open(30);
    assert.equal(p.el('workask').hidden, true);
    assert.match(p.body(), /GitHub で直してください/);
});

test('作業机に「新しい答え」が出るが、いま動けるものの数に入らない（D48）。見たら消える', () => {
    const p = setup();
    p.set([talk()]);
    const html = p.desk(board());
    assert.match(html, /data-testid="desk-news"/);
    assert.match(html, /data-act="wk-open" data-issue="10"/);
    assert.match(p.el('inboxcount').innerHTML, /<b data-testid="desk-count">0<\/b>/);
    p.set([talk({ seenAt: NOW, seq: 3 })]);
    assert.ok(!p.desk(board()).includes('data-testid="desk-news"'));
});

test('めやすを過ぎたものは人間の番に出て、2 つのボタンがある（D31）', () => {
    const p = setup();
    p.set([talk({ state: 'reading', phase: 'late', reply: null, result: null })]);
    const html = p.desk(board());
    assert.match(html, /data-act="tk-again"/);
    assert.match(html, /data-act="wk-pick"/);
    assert.match(p.el('inboxcount').innerHTML, />1<\/b>/);
});

test('番号で探すと、板に無い作業の所も開ける', () => {
    const p = setup();
    p.el('q').value = '#5786';
    assert.match(p.desk(board()), /data-act="wk-open" data-issue="5786"/);
});

test('流れのカードに「聞く・頼む」と印がある', () => {
    const p = setup();
    p.set([talk()]);
    const html = p.work.flow(board());
    assert.match(html, /data-act="wk-open" data-issue="10"/);
    assert.match(html, /新しい答え/);
});

test('前に話したことから、ここの話を開くと、この窓が開く（D30）', async () => {
    const p = setup({ talks: [talk()] });
    p.set([talk()]);
    await p.open(talk().id);
    assert.equal(p.work.shown(), true);
});
