'use strict';
// 形の決まっていない話と、案を先に見る所の描画（#6140）
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const T = require('../src/talk');
const { page } = require('./helpers/talk-page');

const EVIL = '<img src=x onerror=alert(1)>';
const NOW = Date.now();
const ID = 't-20270102-aaaa';
const talk = (o = {}) => ({ id: ID, at: NOW - 60000, text: '話した言葉', images: [], state: 'read', phase: 'read', etaAt: NOW + 60000, rev: 2, seq: 2, marks: [], imageBase: 'https://raw.example/x/', ...o });
const reply = (raw) => { const r = T.checkReply(raw); assert.deepEqual(r.errors, []); return r.reply; };
const res = (body) => ({ ok: !body.status, status: body.status || 200, headers: { get: () => null }, json: async () => body, text: async () => '' });
const FIELDS = { who: '先生', when: '授業', what: '見る', joy: '分かる' };
/** ページのスクリプトの中の関数・変数を使う */
const run = (p, code) => vm.runInContext(code, p.ctx);
const has = (p, act) => p.body().includes(`data-act="${act}"`);

test('何のことか分からないときは、聞くことは 1 つだけ。替える・言い直す・やめるはできる', async () => {
    const sent = [];
    const t = talk({ reply: reply({ kind: 'which', ask: `どの画面${EVIL}` }) });
    const p = page({ fetch: async (url, o) => { sent.push([url, JSON.parse(o.body)]); return res({ ok: true, talk: { ...t, state: 'reading', phase: 'reading', reply: null, rev: 3, seq: 3, answers: [{ ask: 'どの画面', text: '一覧', images: [] }] } }); } });
    p.set([t]);
    p.open(ID);
    assert.ok(has(p, 'tk-answer') && has(p, 'tk-more') && has(p, 'tk-redo') && has(p, 'tk-stop'));
    assert.ok(!p.body().includes('data-testid="talk-form"') && !p.body().includes('<img src=x'));
    p.el('tkans').value = '一覧';
    await p.act('tk-answer', { dataset: { talk: ID } });
    assert.deepEqual(sent.at(-1), ['/talks/answer', { id: ID, rev: 2, text: '一覧', images: [] }]);
    assert.match(p.body(), /読みました/);
    assert.match(p.body(), /一覧/, '答えたことが見える');
});

test('案を出す: 2〜3 個の案と種類が見え、どれも違えば言い直す・ホストに相談', () => {
    const p = page();
    p.set([talk({ reply: reply({ kind: 'vague', options: [{ title: EVIL, kind: 'small', what: 'a' }, { title: '案2', kind: 'epic', what: 'b' }] }) })]);
    p.open(ID);
    assert.equal(p.body().match(/data-act="tk-choose"/g).length, 2);
    assert.match(p.body(), /EPIC（大きいこと）/);
    assert.match(p.body(), /どれも違う。言い直す/);
    assert.match(p.body(), /data-to="host"/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('分ける: 1 つずつの言葉と種類・順番が見え、分ける・1 つの EPIC にする・言い直す', () => {
    const p = page();
    const t = talk({ marks: [{ words: '山田', why: '名前', state: 'open' }], reply: reply({ kind: 'split', parts: [{ text: 'ヘルプを直して', title: 'ヘルプ', kind: 'small' }, { text: EVIL, title: 'リンク', kind: 'epic', after: 1 }] }) });
    p.set([t]);
    p.open(ID);
    assert.ok(has(p, 'tk-split') && has(p, 'tk-okword'));
    assert.match(p.body(), /1 つの EPIC にする/);
    assert.match(p.body(), /1 つめのあとで/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('分けたもの: もとの言葉の全部と、ほかの分へのリンクが見える', () => {
    const p = page();
    const family = [{ id: ID, n: 1, title: 'ヘルプ', label: '小さなタスク', state: '決めるのを待っています', issue: null }, { id: 't-20270102-aaaa-2', n: 2, title: EVIL, label: 'ホストに相談', state: '済みました', issue: null }];
    p.set([talk({ text: 'ヘルプを直して', split: { from: 't-x', n: 1, of: 2, whole: `全部の言葉${EVIL}`, after: null }, family, afterNote: '', reply: reply({ kind: 'small', title: 'ヘルプ', fields: FIELDS }) })]);
    p.open(ID);
    assert.match(p.body(), /全部の言葉/);
    assert.match(p.body(), /data-talk="t-20270102-aaaa-2"/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('案を先に: 頼む → 待つ → 案が見えて「よい」。待つあいだは作れず、「案を待たない」がある', () => {
    const p = page();
    const t = talk({ reply: reply({ kind: 'small', title: '直す', first: true, fields: FIELDS }) });
    p.set([t]);
    p.open(ID);
    assert.ok(has(p, 'tk-propose') && !has(p, 'tk-make') && has(p, 'tk-first'));
    const proposal = { state: 'reading', phase: 'reading', try: 1, since: 1, askedAt: NOW, etaAt: NOW + 600000, error: null, text: null, basis: null };
    p.set([{ ...t, seq: 3, proposal }]);
    p.draw();
    assert.ok(!has(p, 'tk-make') && !has(p, 'tk-propose'));
    assert.match(p.body(), /案を待たない/);
    p.set([{ ...t, seq: 4, proposal: { ...proposal, phase: 'late' } }]);
    p.draw();
    assert.ok(has(p, 'tk-again'));
    p.set([{ ...t, seq: 5, proposal: { ...proposal, state: 'read', phase: 'read', text: `案です${EVIL}`, basis: p.ctx.talkBasis(t) } }]);
    p.draw();
    assert.ok(has(p, 'tk-make'));
    assert.match(p.body(), /よい。この案で/);
    assert.match(p.el('tkout').innerHTML, /案です/);
    assert.equal(p.el('tkedited').hidden, true);
    p.input({ dataset: { talk: ID, field: 'what' }, value: '読む' });
    assert.equal(p.el('tkedited').hidden, false, '案のあとで欄を直したと、その場で分かる');
    assert.ok(!p.body().includes('<img src=x') && !p.el('tkout').innerHTML.includes('<img src=x'));
});

test('作業机: 案がめやすを過ぎたら、その場でもう一度頼めるボタンが出る', () => {
    const p = page();
    const proposal = { state: 'reading', phase: 'late', try: 1, since: 1, askedAt: 1, etaAt: 2, error: null, text: null, basis: null };
    p.set([talk({ proposal, reply: reply({ kind: 'small', title: '直す', first: true, fields: FIELDS }) })]);
    assert.match(p.desk({ items: [], running: [] }), /data-act="tk-again"[^>]*>もう一度頼む/);
});

test('答えを渡しているあいだに足した画像は、黙って消えず、上の書く欄に残る。渡した答えの書きかけは残らない', async () => {
    const t = talk({ reply: reply({ kind: 'which', ask: 'どの画面' }) });
    let p;
    const image = (data) => ({ type: 'image/png', data });
    p = page({ fetch: async () => {
        run(p, `tkAnswerImages['${ID}'].push({ type: 'image/png', data: 'bGF0ZQ==' })`);
        return res({ ok: true, talk: { ...t, state: 'reading', phase: 'reading', reply: null, rev: 3, seq: 3 } });
    } });
    p.set([t]);
    p.open(ID);
    p.ctx.first = image('Zmlyc3Q=');
    run(p, `tkAnswerImages['${ID}'] = [first]; tkKeepAnswer('${ID}', '一覧')`);
    p.el('tkans').value = '一覧';
    await p.act('tk-answer', { dataset: { talk: ID } });
    assert.deepEqual(p.images().map((x) => x.data), ['bGF0ZQ==']);
    assert.equal(p.store['autopilot:talkAnswers'], '{}');
});

test('話を消すと、渡す前の答えもブラウザに残らない', async () => {
    const t = talk({ reply: reply({ kind: 'which', ask: 'どの画面' }) });
    const p = page({ fetch: async () => res({ ok: true, id: ID }) });
    p.set([t]);
    run(p, `tkKeepAnswer('${ID}', '書きかけ')`);
    await p.act('tk-remove', { dataset: { talk: ID } });
    assert.equal(p.store['autopilot:talkAnswers'], '{}');
});

const askSmall = (o = {}) => talk({ reply: reply({ kind: 'small', title: '直す', fields: FIELDS, ask: `どのページ${EVIL}`, ...o }) });

test('#6232: 行き先が分かっていて聞くことがあるときも、欄より上に答える欄が出る。答えるまで押せず、わけが出る', async () => {
    const sent = [];
    const t = askSmall();
    const p = page({ fetch: async (url, o) => { sent.push([url, JSON.parse(o.body)]); return res({ ok: true, talk: { ...t, state: 'reading', phase: 'reading', reply: null, rev: 3, seq: 3 } }); } });
    p.set([t]);
    p.open(ID);
    const at = (x) => p.body().indexOf(`data-testid="${x}"`);
    assert.ok(at('talk-answer') > 0 && at('talk-answer') < at('talk-form'));
    assert.ok(has(p, 'tk-ansattach') && !p.body().includes('<img src=x'));
    assert.equal(p.el('tkmake').disabled, true);
    assert.match(p.el('talkready').textContent, /答える/);
    run(p, `tkImagesFor('${ID}').push({ type: 'image/png', data: 'YQ==' })`);
    assert.equal(p.images().length, 0, '答えに付けた画像は、答えに付く');
    p.el('tkans').value = '一覧';
    await p.act('tk-answer', { dataset: { talk: ID } });
    assert.deepEqual(sent.at(-1), ['/talks/answer', { id: ID, rev: 2, text: '一覧', images: [{ data: 'YQ==' }] }]);
    assert.match(p.body(), /読みました/);
});

test('#6232: 聞いているあいだは「案を見せてもらう」を出さない（先に聞く → 案）', () => {
    const p = page();
    p.set([askSmall({ first: true })]);
    p.open(ID);
    assert.ok(!has(p, 'tk-propose') && has(p, 'tk-make') && has(p, 'tk-answer'));
});

test('#6232: EPIC では答える欄が出るが、答えなくても押せる。書きかけの答えは、作ったあと上の書く欄に残る', async () => {
    const t = talk({ reply: reply({ kind: 'epic', title: '直す', fields: FIELDS, ask: 'どのページ' }) });
    const p = page({ fetch: async () => res({ ok: true, talk: { ...t, state: 'done', phase: 'done', rev: 3, seq: 3, result: { issue: 9, kind: 'epic' } } }) });
    p.set([t]);
    p.open(ID);
    assert.ok(has(p, 'tk-answer'));
    assert.equal(p.el('tkmake').disabled, false);
    run(p, `tkKeepAnswer('${ID}', '書きかけ')`);
    await p.act('tk-make', { dataset: { talk: ID } });
    assert.equal(p.store['autopilot:talkAnswers'], '{}');
    assert.match(p.el('talkbox').value, /書きかけ/);
    assert.ok(p.toasts.some((m) => /渡していません/.test(m)));
});
