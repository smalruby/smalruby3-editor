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
    { issue: 10, kind: 'EPIC', title: '大きな作業', status: 'In Progress', agreed: true, labels: [], prs: [] },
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

test('窓の枠に、送る前から「作業は止まりません」と止め方があり、「差し戻す」は無い（I3・D86・D95）', () => {
    const { WORK_MODAL_HTML } = require('../src/monitor-work-view');
    const at = (s) => WORK_MODAL_HTML.indexOf(s);
    assert.ok(at('聞く・頼む') < at('作業は止まりません。答えは、ここに付きます。'));
    assert.ok(at('作業は止まりません。答えは、ここに付きます。') < at('id="workbox"') && at('id="workbox"') < at('id="worksend"'));
    assert.match(WORK_MODAL_HTML, /止めたいときは、頼みを送ってから［設計に戻す］を選びます。これまでどおり GitHub で止めることもできます/);
    for (const no of ['差し戻す', 'EPIC にする']) assert.ok(!WORK_MODAL_HTML.includes(no), no);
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

test('頼みを受け取ったと出る。答えられないものは貼る文が出る', async () => {
    const p = setup({ talks: [talk({ state: 'read', phase: 'read', result: null, reply: { ...ANSWER, kind: 'request', text: null, request: '色を替える' } }),
        talk({ id: 't-20270102-cccc', state: 'read', phase: 'read', result: null, paste: '貼る文の中身', reply: { ...ANSWER, kind: 'host', text: null } })] });
    await p.work.open(10);
    assert.match(p.body(), /頼みを受け取りました/);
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

const FIX = (o = {}) => ({ state: 'waiting', add: false, try: 1, misses: 0, askedAt: NOW, etaAt: NOW + 7200000, error: null, to: null, child: null, ...o });
const asked = (o = {}, fix = {}) => talk({ state: 'read', phase: 'fixing', result: null, seenAt: NOW, text: '題名を短くして', reply: { ...ANSWER, kind: 'request', text: null, saw: [], unsure: [], request: '題名を短くする', fits: true }, fix: FIX(fix), ...o });

test('頼みは、作業を止めずに切れ目で直すと出る。直ると「直しました」が同じ所に付く（H5・k3・I3）', async () => {
    let p = setup({ talks: [asked()] });
    await p.work.open(10);
    assert.match(p.body(), /作業は止めずに/);
    assert.match(p.body(), /data-testid="work-hold"/);
    assert.ok(!p.body().includes('data-act="tk-again"'));
    p = setup({ talks: [asked({ state: 'done', phase: 'done', seenAt: null, result: { kind: 'fixed', by: 11 } }, { state: 'done', did: 'fixed', said: `短くした${EVIL}` })] });
    await p.work.open(10);
    assert.match(p.body(), /直しました: 短くした/);
    assert.match(p.body(), /issues\/11"/);
    assert.match(p.body(), /新しい答え/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('合意を変える頼みは、変わることを出し、選ぶまで確かめに進まないと書く。ホストに貼る文にはできる（k3）', async () => {
    const t = asked({ phase: 'changes' }, { state: 'changes' });
    const p = setup({ talks: [{ ...t, reply: { ...t.reply, fits: false, changes: '基準 A1 が変わる' } }] });
    await p.work.open(10);
    for (const s of ['合意した内容を変えます', '基準 A1 が変わる', '選ぶまで、確かめには進みません', 'data-act="wk-pick"']) assert.ok(p.body().includes(s), s);
    assert.ok(!p.body().includes('data-act="tk-again"'));
});

test('めやすを過ぎた・直せなかった頼みは、わけと 2 つのボタンが出る（D87・D95）', async () => {
    const p = setup({ talks: [asked({ phase: 'late' }, { error: '画面が別の所にある' })] });
    await p.work.open(10);
    for (const s of ['画面が別の所にある', 'data-act="tk-again"', 'data-act="wk-pick"']) assert.ok(p.body().includes(s), s);
});

test('設計待ちの EPIC は、出る文をそのまま見せてから足す。印が残れば押せない（D18・D53）', async () => {
    const add = asked({ phase: 'add', addText: `足す文${EVIL}`, marks: [] }, { add: true });
    let p = setup({ talks: [add] });
    await p.work.open(10);
    assert.match(p.body(), /足す文&lt;img/);
    assert.ok(!/data-act="wk-add"[^>]* disabled/.test(p.body()));
    assert.ok(!p.body().includes('data-testid="work-hold"'));
    await p.work.act('wk-add', { dataset: { talk: add.id } });
    const [, body] = p.calls.find(([u]) => u === '/talks/add');
    assert.deepEqual([body.issue, body.text, body.rev], [10, add.addText, 2]);
    p = setup({ talks: [{ ...add, marks: [{ words: '山田', why: '名前', state: 'open' }] }] });
    await p.work.open(10);
    assert.match(p.body(), /data-act="wk-add"[^>]* disabled/);
    assert.match(p.body(), /data-act="tk-reword"/);
});

const WAYS = { design: true, later: true, designText: '戻す文 ' + EVIL, laterText: 'あとの文', sumText: '', marks: false, now: 'going' };
const wayTalk = (o = {}) => asked({ phase: 'changes', ways: WAYS, ...o }, { state: 'changes' });

test('合意を変える頼みに、2 つのボタンと公開される文・押すと起きることが出る（#6276）', async () => {
    const p = setup({ talks: [wayTalk()] });
    await p.work.open(10);
    for (const s of ['data-act="wk-return"', 'data-act="wk-later"', '戻す文', 'あとの文', 'すぐ止まります', 'できている所は残ります', 'いまの作業は続きます']) assert.ok(p.body().includes(s), s);
    assert.ok(!p.body().includes('<img src=x'));
    assert.ok(!p.body().includes('差し戻す'));
});

test('印が残っていても「設計に戻す」は押せて、「あとの EPIC に入れる」は押せない（D61・D91）', async () => {
    const p = setup({ talks: [wayTalk({ ways: { ...WAYS, marks: true }, marks: [{ words: 'x', why: 'y', state: 'open' }] })] });
    await p.work.open(10);
    const btn = (act) => p.body().match(new RegExp('<button[^>]*data-act="' + act + '"[^>]*>'))[0];
    assert.doesNotMatch(btn('wk-return'), /disabled/);
    assert.match(btn('wk-later'), /disabled/);
});

test('済んだ EPIC では「あとの EPIC に入れる」だけ。AI が変わらないと見た頼みでは「設計に戻す」をたたんで出す（D19・D20）', async () => {
    let p = setup({ talks: [wayTalk({ ways: { ...WAYS, design: false, designText: '' } })] });
    await p.work.open(10);
    assert.ok(!p.body().includes('data-act="wk-return"') && p.body().includes('data-act="wk-later"'));
    p = setup({ talks: [asked({ phase: 'fixing', ways: WAYS }, { state: 'waiting' })] });
    await p.work.open(10);
    assert.match(p.body(), /<details[^>]*data-testid="work-ways"/);
    assert.ok(p.body().includes('data-act="wk-return"'));
});

test('たたんだ欄の見出しと、決めてもらう文は、選べる道の名前だけで作る（D18・D20）', async () => {
    const DESIGN = { ...WAYS, later: false, laterText: '' };
    const LATER = { ...WAYS, design: false, designText: '' };
    const show = async (t) => { const p = setup({ talks: [t] }); await p.work.open(10); return p.body(); };
    for (const [ways, title] of [[WAYS, '作業を止めて設計に戻す・あとの EPIC に入れる'], [DESIGN, '作業を止めて設計に戻す'], [LATER, 'あとの EPIC に入れる']]) {
        const html = await show(asked({ phase: 'fixing', ways }, { state: 'waiting' }));
        assert.equal((html.match(/data-testid="work-ways"[^>]*><summary>([^<]*)</) || [])[1], title);
    }
    assert.match(await show(wayTalk()), /設計に戻すか、あとの EPIC に入れるかを選んでください/);
    const only = await show(wayTalk({ ways: LATER }));
    assert.doesNotMatch(only, /設計に戻す/);
    assert.match(only, /あとの EPIC に入れるかを選んでください/);
    const add = await show(asked({ phase: 'add', addText: '足す文', marks: [], ways: { ...LATER, later: false, laterText: '' } }, { add: true }));
    assert.doesNotMatch(add, /work-ways|work-later|work-return/);
    assert.match(add, /data-act="wk-add"/);
});

test('マージずみで閉じるのを待つ EPIC では、daemon が渡す道のまま描いても「設計に戻す」のボタンも名前も出ない（#6347）', async () => {
    const { wayView } = require('../src/talk-way');
    const show = async (item, t) => {
        const state = { board: { items: [item] }, returns: {} };
        const p = setup({ talks: [{ ...t, ways: wayView({ ...t, state: 'read' }, state) }], d: board({ items: [item] }) });
        await p.work.open(10);
        return p.body();
    };
    const merged = { ...ITEMS[0], epicCloseOffer: { pr: 9 } };
    for (const t of [wayTalk({ result: null }), asked({ phase: 'fixing', result: null }, { state: 'waiting' })]) {
        assert.match(await show(ITEMS[0], t), /設計に戻す/);
        const html = await show(merged, t);
        assert.doesNotMatch(html, /設計に戻す|wk-return/);
        assert.match(html, /data-act="wk-later"/);
    }
});

test('選べる道が無い合意を変える頼みでは、いまある 2 つのボタンを案内する。止めているあいだも、選べないものの名前を出さない（D20・D55）', async () => {
    const NONE = { ...WAYS, design: false, later: false, designText: '', laterText: '' };
    const show = async (ways, place, o = {}) => { const p = setup({ ...(place ? { place } : {}), talks: [wayTalk({ ways, ...o })] }); await p.work.open(10); return p.body(); };
    const none = await show(NONE);
    assert.match(none, /<p class="tk-sub">言い直すか、ホストに貼る文にするかを選んでください。選ぶまで/);
    for (const s of ['data-act="wk-redo"', 'data-act="wk-pick"']) assert.ok(none.includes(s), s);
    const place = { ok: true, known: true, issue: 10, about: null, title: '大きな作業', why: '', returned: { epic: 10, at: NOW, undo: true, wrote: true } };
    const back = (x) => show({ ...NONE, ...x }, place);
    assert.match(await back({ later: true, laterText: 'あと', sumText: 'まとめ' }), /もう設計に戻してあります。まとめを本文に足すか、あとの EPIC に入れるかを選んでください/);
    assert.match(await back({ sumText: 'まとめ' }), /もう設計に戻してあります。まとめを本文に足すかを選んでください/);
    const small = { ...place, returned: { ...place.returned, small: true } };
    assert.match(await show({ ...NONE, later: true, laterText: 'あと', sumText: 'まとめ' }, small, { small: true }), /もう EPIC にしてあります。まとめを本文に足すか、別の小さなタスクにするかを選んでください/);
});

test('止まった EPIC の所に、止まっていることと「続きから動かす」が出て、番号と文を送る', async () => {
    const place = { ok: true, known: true, issue: 10, about: null, title: '大きな作業', why: '', returned: { epic: 10, at: NOW, undo: true, wrote: false } };
    const p = setup({ place, talks: [wayTalk({ phase: 'returned', ways: { ...WAYS, design: false, later: false, sumText: 'まとめの文' } })] });
    await p.work.open(10);
    for (const s of ['設計に戻したので、作業は止まっています', 'data-act="wk-go-on"', 'まとめの文', 'data-act="wk-summary"', 'まだ GitHub に書けていません']) assert.ok(p.body().includes(s), s);
    await p.work.act('wk-go-on', Object.assign(p.el('go'), { dataset: { issue: '10' } }));
    const sent = p.calls.find((c) => c[0].startsWith('/talks/go-on'));
    assert.equal(sent[1].issue, 10);
    const q = setup({ place: { ...place, returned: { ...place.returned, undo: false } } });
    await q.work.open(10);
    assert.ok(!q.body().includes('data-act="wk-go-on"') && q.body().includes('設計の相談が始まっています'));
});

test('まとめを待っているあいだの文と、前の答え・壊れた記録の戻し方が出る（D54・D94）', async () => {
    const place = { ok: true, known: true, issue: 10, about: null, title: '大きな作業', why: '', returned: { epic: 10, at: NOW, undo: true, wrote: true } };
    const t = asked({ phase: 'reading', state: 'reading', way: 'design', reply: null, before: '前の答え' + EVIL, ways: { ...WAYS, design: false, later: false } }, { state: 'waiting' });
    let p = setup({ place, talks: [t] });
    await p.work.open(10);
    assert.match(p.body(), /合意の何が変わるかを、AI がまとめています/);
    assert.match(p.body(), /前の答え&lt;img/);
    p = setup({ place: { ...place, returned: { epic: 10, at: null, undo: false, broken: true, wrote: true } } });
    await p.work.open(10);
    assert.match(p.body(), /止めた記録が壊れています/);
    assert.ok(!p.body().includes('設計の相談が始まっています'));
});

test('止まった EPIC の所では、いつ直るか・どう選ぶかの文も、止まっているものにする', async () => {
    const place = { ok: true, known: true, issue: 10, about: null, title: '大きな作業', why: '', returned: { epic: 10, at: NOW, undo: true, wrote: true } };
    const ways = { ...WAYS, design: false };
    for (const phase of ['fixing', 'late']) {
        const p = setup({ place, talks: [asked({ phase, ways }, { state: 'waiting' })] });
        await p.work.open(10);
        assert.match(p.body(), /もう一度合意するまで待ってから直します/, phase);
        assert.doesNotMatch(p.body(), /作業は止めずに|過ぎても/, phase);
    }
    const p = setup({ place, talks: [wayTalk({ ways: { ...ways, sumText: 'まとめの文' } })] });
    await p.work.open(10);
    assert.match(p.body(), /まとめを本文に足すか、あとの EPIC に入れるか/);
    assert.ok(p.body().includes('data-act="wk-summary"'));
});

const SMALL_WAYS = { design: true, later: true, designText: '## EPIC にした記録', laterText: '題名を消す', sumText: '', marks: false };
const SMALL_PLACE = { ok: true, known: true, issue: 20, about: null, title: '小さなタスク', why: '', small: true };
const smallTalk = (o = {}) => talk({ issue: 20, small: true, state: 'read', phase: 'changes', result: null, reply: { ...ANSWER, kind: 'request', text: null, request: '題名を消す', fits: false, changes: 'うれしいことが変わる' },
    fix: { state: 'changes', etaAt: NOW + 60000, error: null }, ways: SMALL_WAYS, ...o });
const EPIC_WORDS = /設計に戻|あとの EPIC/;

test('小さなタスクの所では、止め方と 2 つのボタンが「EPIC にする」「別の小さなタスクにする」になり、EPIC の言葉が出ない（#6277・D17・I3）', async () => {
    const p = setup({ place: SMALL_PLACE, talks: [smallTalk()] });
    await p.work.open(20);
    assert.match(p.el('workstop').textContent, /［EPIC にする］を選びます。これまでどおり GitHub で止めることもできます/);
    assert.match(p.body(), /data-act="wk-return"[^>]*>EPIC にする</);
    assert.match(p.body(), /data-act="wk-later"[^>]*>別の小さなタスクにする</);
    assert.match(p.body(), /## EPIC にした記録/);
    assert.match(p.body(), /まだ GitHub には出ません/);
    for (const over of [{}, { phase: 'fixing', fix: { state: 'waiting', etaAt: NOW } }, { phase: 'returned', way: 'design' }, { phase: 'reading', state: 'reading', way: 'design', reply: null }, { phase: 'late', state: 'reading', way: 'design', reply: null }]) {
        for (const returned of [undefined, { epic: 20, small: true, undo: true, wrote: true }]) {
            const q = setup({ place: { ...SMALL_PLACE, returned }, talks: [smallTalk(over)] });
            await q.work.open(20);
            assert.doesNotMatch(q.body() + q.el('workstop').textContent, EPIC_WORDS, JSON.stringify([over, returned]));
            assert.doesNotMatch(q.body(), /差し戻/);
        }
    }
    const e = setup({});
    await e.work.open(10);
    assert.match(e.el('workstop').textContent, /［設計に戻す］/, 'EPIC の所では、これまでどおり');
});

test('済んだ小さなタスクでは「別の小さなタスクにする」だけが、たたまずに出る（D90）', async () => {
    const p = setup({ place: SMALL_PLACE, talks: [smallTalk({ phase: 'late', fix: { state: 'waiting', etaAt: NOW, error: '#20 はもう済んでいます' }, ways: { ...SMALL_WAYS, design: false, designText: '' } })] });
    await p.work.open(20);
    assert.ok(!p.body().includes('data-act="wk-return"'));
    assert.match(p.body(), /data-act="wk-later"/);
    assert.ok(!p.body().includes('data-testid="work-ways"'));
    assert.ok(!p.body().includes('data-act="tk-again"'), 'もう一度頼んでも直らない');
});

test('「別の小さなタスクにする」を押すと、まとめの入った新しいアイデアの窓が開く（D56）', async () => {
    const opened = talk({ id: 't-20270102-aaaa-s', purpose: 'idea', issue: null, state: 'read', phase: 'read', result: null, reply: null, text: '題名を消す', picked: { kind: 'small', form: 'story', at: NOW }, fields: { what: '題名を消す' }, from: { issue: 20, talk: 't-20270102-aaaa' } });
    const p = setup({ place: SMALL_PLACE, talks: [smallTalk()], post: (url, json) => json(200, { ok: true, talk: smallTalk({ state: 'done', phase: 'done', result: { kind: 'small', talk: opened.id }, ways: undefined, rev: 3 }), open: opened.id, opened }) });
    await p.work.open(20);
    await p.work.act('wk-later', { dataset: { talk: 't-20270102-aaaa' } });
    const [, sent] = p.calls.find((c) => c[0].includes('/talks/later'));
    assert.equal(sent.text, '題名を消す');
    assert.equal(p.work.shown(), false);
    const html = p.el('talkbody').innerHTML;
    assert.match(html, /AI のまとめ/);
    assert.match(html, /issues\/20"/);
    assert.match(html, /小さなタスク/);
});

test('済んだ小さなタスクで合意を変える頼みと分かったら、選べない「EPIC にする」を文に出さない（D90）', async () => {
    const p = setup({ place: SMALL_PLACE, talks: [smallTalk({ ways: { ...SMALL_WAYS, design: false, designText: '' } })] });
    await p.work.open(20);
    assert.doesNotMatch(p.body(), /EPIC にする/);
    assert.doesNotMatch(p.body(), /選ぶまで、確かめには進みません/);
    assert.match(p.body(), /もう済んでいるので、別の小さなタスクにするか/);
});

// 一覧は 3 つある（5 秒ごとの lastTalks・全部の talkAll・窓の wkTalks）。画面に見えているいちばん新しいものの番号を送る（#6329・T8）
const CHANGES = { state: 'read', phase: 'changes', result: null, small: false, reply: { ...ANSWER, kind: 'request', text: null, request: '色を替える', changes: '色' }, fix: { state: 'changes' } };
const ways = (o = {}) => ({ design: true, later: true, designText: '戻す文', laterText: '入れる文', marks: false, ...o });
const LISTS = (p, o) => vm.runInContext(`lastTalks = ${JSON.stringify(o.last || [])}; talkAll = ${JSON.stringify(o.all || null)}; wkTalks = ${JSON.stringify(o.win || [])};`, p.ctx);

test('同じ話が 2 つ以上の一覧にあれば、いちばん新しいものを使う（#6329）', () => {
    const p = setup();
    const [old, now] = [talk({ rev: 2, seq: 2 }), talk({ rev: 3, seq: 5 })];
    for (const [name, lists] of Object.entries({
        '窓のほうが新しい': { last: [old], win: [now] },
        '5 秒ごとの一覧のほうが新しい': { last: [now], win: [old] },
        '全部の一覧のほうが新しい': { last: [old], all: [now], win: [old] },
        '窓にだけある': { win: [now] },
        '5 秒ごとの一覧にだけある': { last: [now] },
        '全部の一覧にだけある': { all: [now] },
    })) {
        LISTS(p, lists);
        assert.equal(p.get(now.id).rev, 3, name);
    }
    LISTS(p, {});
    assert.equal(p.get(now.id), null);
});

test('返事が付いた直後に押すと、窓に見えている番号を送り、1 回で通る（#6329・T8）', async () => {
    const wait = talk({ state: 'reading', phase: 'reading', reply: null, result: null });
    const t = talk({ ...CHANGES, rev: 3, seq: 5, ways: ways() });
    const p = setup({ talks: [t], post: (u, json) => json(200, { ok: true, talk: { ...t, rev: 4, seq: 6 } }) });
    p.set([wait]); // 5 秒ごとの一覧は、まだ返事の前
    await p.work.open(10);
    assert.match(p.body(), /data-act="wk-later"/);
    await p.work.act('wk-later', { dataset: { talk: t.id } });
    const sent = p.calls.find((c) => c[0].includes('talks/later'))[1];
    assert.deepEqual([sent.rev, sent.text], [3, '入れる文']);
});

test('別の画面で様子が変わっていたら断られ、いまの様子に替わる（#6329）', async () => {
    const t = talk({ ...CHANGES, rev: 3, seq: 5, ways: ways() });
    const now = { ...t, state: 'stopped', phase: 'stopped', rev: 4, seq: 6 };
    const p = setup({ talks: [t], post: (u, json) => json(409, { error: 'the talk has changed', message: '様子が変わりました。いまの様子を見てください。', notNow: true, talk: now }) });
    await p.work.open(10);
    await p.work.act('wk-pick', { dataset: { talk: t.id } });
    assert.equal(p.calls.find((c) => c[0].includes('talks/pick'))[1].rev, 3);
    assert.match(p.toasts.join(), /様子が変わりました/);
    assert.match(p.body(), /data-phase="stopped"/);
});

test('窓で新しい答えが届いたら、作業机の印もすぐ出る（#6329・D48）', async () => {
    const p = setup({ talks: [talk({ rev: 3, seq: 5 })] });
    p.set([talk({ state: 'reading', phase: 'reading', reply: null, result: null })]);
    p.desk(board());
    assert.ok(!p.el('inbox-wait').innerHTML.includes('desk-news-row'));
    await p.work.open(10);
    assert.match(p.el('inbox-wait').innerHTML, /desk-news-row/);
});

test('5 秒ごとの一覧のほうが新しければ、窓もすぐ描き直す。見えていない文を送らない（#6329）', async () => {
    const t = talk({ ...CHANGES, rev: 3, seq: 5, ways: ways() });
    const p = setup({ talks: [t] });
    await p.work.open(10);
    p.set([{ ...t, rev: 4, seq: 6, ways: ways({ laterText: '新しい文' }) }]);
    assert.match(p.body(), /新しい文/);
    // 同じ新しさなら、窓に見えているほうを使う（道の文は、話の番号が変わらずに変わることがある）
    p.set([{ ...t, rev: 4, seq: 6, ways: ways({ laterText: 'まだ見えていない文' }) }]);
    assert.equal(p.get(t.id).ways.laterText, '新しい文');
});

// ---- 道を選んだあとの結果・作業の様子に合う文（#6327・H7・T8） ----
const RESULTS = [
    ['あとの EPIC に入れた', { kind: 'later', issue: 50, epic: 60 }, {}, 'あとの EPIC に入れました', [50, 60]],
    ['別の小さなタスクにした', { kind: 'small', talk: 't-20270102-aaaa-s' }, { small: true }, '別の小さなタスクにしました', []],
    ['続きから動かした', { kind: 'undone' }, {}, '設計に戻すのを取り消しました', []],
    ['続きから動かした（小さなタスク）', { kind: 'undone' }, { small: true }, 'EPIC にするのを取り消しました', []],
    ['本文に足した', { kind: 'added', issue: 10 }, {}, '本文に足しました', [10]],
    ['設計しなおした', { kind: 'returned' }, {}, '設計しなおしました', []],
    ['閉じた', { kind: 'closed' }, {}, 'EPIC が閉じたので終わりました', []],
];

test('済んだ話に、「前に話したこと」と同じ結果と、入った先の番号が出る（#6327・T8）', async () => {
    for (const [name, result, o, label, links] of RESULTS) {
        const t = asked({ state: 'done', phase: 'done', result, ...o }, { state: 'changes' });
        const p = setup({ talks: [t] });
        await p.work.open(10);
        const end = (p.body().match(/<div class="tk-note end" data-testid="work-result">.*?<\/p>/) || [''])[0];
        vm.runInContext(`talkAll = ${JSON.stringify([t])}; document.getElementById('talklog').open = true; renderTalkRows();`, p.ctx);
        const row = p.el('talkrows').innerHTML;
        for (const [where, html] of [['窓', end], ['一覧', row]]) {
            assert.ok(html.includes(label), `${name}: ${where}`);
            for (const n of links) assert.match(html, new RegExp(`href="[^"]*issues/${n}"`), `${name}: ${where} #${n}`);
        }
        if (result.kind === 'added') assert.equal(row.match(/issues\/10"/g).length, 1, '一覧に同じ番号を 2 つ出さない');
    }
});

test('答え・直したものには、結果の札を重ねて出さない（#6327）', async () => {
    const p = setup({ talks: [talk(), asked({ id: 't-20270102-cccc', state: 'done', phase: 'done', result: { kind: 'fixed', by: 11 } }, { state: 'done', did: 'fixed', said: '短くした' })] });
    await p.work.open(10);
    assert.doesNotMatch(p.body(), /work-result/);
});

test('「あとの EPIC に入れる」の説明は、作業の様子に合わせる。続くと書くのは、動いているときだけ（#6327）', async () => {
    for (const [now, has] of [['going', /いまの作業は続きます/], ['returned', /設計に戻したので、作業は止まったままです/], ['over', /もう済んでいます/], ['design', null], ['stopped', null], ['', null]]) {
        const p = setup({ talks: [wayTalk({ ways: { ...WAYS, design: false, designText: '', now } })] });
        await p.work.open(10);
        const later = p.body().match(/data-testid="work-later">.*?<h4>/)[0];
        if (has) assert.match(later, has, now);
        if (now !== 'going') assert.doesNotMatch(later, /続きます/, now);
        assert.match(later, /あとの EPIC の子になります/, now);
        const q = setup({ place: SMALL_PLACE, talks: [smallTalk({ ways: { ...SMALL_WAYS, now } })] });
        await q.work.open(20);
        assert.equal(/いまの作業は続きます/.test(q.body()), now === 'going', `小さなタスク: ${now}`);
        assert.doesNotMatch(q.body(), EPIC_WORDS);
    }
});

test('「確かめには進みません」は、確かめがこれからある所だけに、窓にも流れのカードにも出る（#6327）', async () => {
    const reading = { state: 'reading', phase: 'reading', reply: null, result: null };
    const [epic, small] = [ITEMS[0], ITEMS[2]];
    for (const [name, item, shown, o = {}] of [
        ['作っている EPIC', epic, true],
        ['確かめる番の EPIC', { ...epic, aiStatus: 'Release Check' }, true],
        ['作っている小さなタスク', small, true],
        ['確かめる番の小さなタスク', { ...small, status: 'Review', hitl: true }, true],
        ['設計待ちの EPIC', { ...epic, status: 'Backlog', agreed: false }, false],
        ['設計に戻した EPIC', { ...epic, returned: 10 }, false],
        ['済んだ EPIC', { ...epic, status: 'Done' }, false],
        ['マージずみで、閉じるのを待つ EPIC', { ...epic, epicCloseOffer: { pr: 9 } }, false],
        ['済んだ小さなタスク', { ...small, status: 'Done' }, false],
        ['済んで一覧から外れた小さなタスク', small, false, { off: true }],
    ]) {
        const t = talk({ ...reading, issue: item.issue });
        const p = setup({ place: { ...SMALL_PLACE, issue: item.issue, small: item.kind !== 'EPIC' }, talks: [t], d: board({ items: o.off ? [] : [item] }) });
        await p.work.open(item.issue);
        assert.equal(/確かめには進みません/.test(p.body()), shown, `窓: ${name}`);
        p.set([t]);
        vm.runInContext(`this.hold = workHoldHtml(${item.issue});`, p.ctx);
        assert.equal(/確かめには進みません/.test(p.ctx.hold), shown, `カード: ${name}`);
        const c = setup({ place: { ...SMALL_PLACE, issue: item.issue, small: false }, talks: [wayTalk({ issue: item.issue })], d: board({ items: o.off ? [] : [item] }) });
        await c.work.open(item.issue);
        assert.equal(/選ぶまで、確かめには進みません/.test(c.body()), shown, `決めてもらう文: ${name}`);
    }
});
