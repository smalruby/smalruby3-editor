'use strict';
/**
 * monitor-talk-view.test.js — 「新しいアイデアを話す」の窓の描画（#6133）。ブラウザの代わりに、最小の document で動かす。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const T = require('../src/talk');
const P = require('../src/talk-public');
const { page } = require('./helpers/talk-page');

const EVIL = '<img src=x onerror=alert(1)>';
const NOW = Date.now();
const ID = 't-20270102-aaaa';

const talk = (o = {}) => ({ id: ID, at: NOW - 60000, text: '話した言葉', images: [], state: 'read', phase: 'read', etaAt: NOW + 60000, readAt: NOW, rev: 2, seq: 2, similar: [], reply: { kind: 'epic', fields: {}, similar: [] }, ...o });
const board = (o = {}) => ({ updatedAt: NOW, items: [], running: [], monitorQuestions: [], aside: [], ...o });

test('書く前に 6 つの行き先が見え、「まだできない」の札は無い', () => {
    const p = page();
    p.open(null);
    assert.strictEqual(p.body().match(/<li>/g).length, 6);
    assert.ok(!p.body().includes('まだできない'));
});

test('渡した直後に「読みました」とめやすが見え、過ぎると「もう一度頼む」が出る（I2・D9）', () => {
    const p = page();
    p.set([talk({ state: 'reading', phase: 'reading', reply: null })]);
    p.open(ID);
    assert.match(p.body(), /読みました/);
    assert.match(p.body(), /ごろ<\/b>までに読み終わります/);
    assert.ok(!p.body().includes('data-act="tk-again"'));
    p.set([talk({ state: 'reading', phase: 'late', reply: null, error: EVIL, seq: 3 })]);
    p.draw();
    assert.match(p.body(), /data-act="tk-again"/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('替えるボタンに「答える」「いまの作業に送る」があり、言葉は HTML にならない', () => {
    const p = page();
    p.set([talk({ text: EVIL, reply: { kind: 'epic', second: 'small', fields: { trouble: EVIL }, similar: [{ issue: 12, why: EVIL }], mismatch: EVIL } })]);
    p.open(ID);
    assert.ok(p.body().includes('data-act="tk-pick"'), '迷っているときは、はじめから開く（D41）');
    for (const to of ['answer', 'send']) assert.ok(p.body().includes(`data-to="${to}"`), to);
    assert.ok(!p.body().includes('<img src=x'));
});

const FULL = { who: '生徒', when: '授業', what: '文字を読む', joy: '迷わない' };
const small = (o = {}) => talk({ imageBase: 'https://raw.example/x/', reply: { kind: 'small', form: 'story', title: 'ボタンを大きく', fields: FULL, similar: [] }, ...o });
const MARK = { words: '青空台中学校', why: '学校の名前', instead: 'ある学校', state: 'open' };
const res = (body) => ({ ok: !body.status, status: body.status || 200, headers: { get: () => null }, json: async () => body, text: async () => '' });

test('欄がそろうまで作るボタンは押せず、わけが見える', () => {
    const p = page();
    p.set([talk()]);
    p.open(ID);
    assert.match(p.el('talkready').textContent, /「教えてください」の所（.+）を書くと、押せます/);
    assert.match(p.body(), /まだ分からない（設計で決める）/);
    assert.match(p.body(), /id="tkmake"/);
    assert.strictEqual(p.el('tkmake').disabled, true);
    assert.ok(!p.body().includes('AI の案'), '案が無いのに、案と言わない');
});

test('GitHub に出る文の全部が見え、書きかけるとその場で変わる。人間の言葉は HTML にならない（H3）', () => {
    const p = page();
    p.set([small({ text: EVIL })]);
    p.open(ID);
    const out = () => p.el('tkout').innerHTML;
    for (const w of ['feat: ボタンを大きく', '上は、人間がモニターで話した言葉です。', 'だれが', '文字を読む', '1 つの PR で終える']) assert.ok(out().includes(w), w);
    assert.ok(!out().includes('<img src=x'));
    assert.strictEqual(p.el('tkmake').disabled, false);
    p.input({ dataset: { talk: ID, field: 'what' }, value: '大きな文字を読む' });
    assert.ok(out().includes('大きな文字を読む'));
});

test('印が残っていると押せず、言い換えるか出してよいを選べる。書きかけの言い換えは描き直しても残る', async () => {
    const sent = [];
    const p = page({ fetch: async (url, init) => { sent.push([String(url), JSON.parse(init.body)]); return res({ ok: true, talk: small({ text: '青空台中学校の授業', rev: 3, seq: 3, marks: [{ ...MARK, state: 'reworded', to: 'ある中学校' }] }) }); } });
    p.set([small({ text: '青空台中学校の授業', marks: [MARK, { words: EVIL, why: EVIL, state: 'open' }] })]);
    p.open(ID);
    assert.match(p.body(), /data-testid="talk-marks"/);
    assert.ok(p.body().includes('ある学校'), '代わりの言葉の案');
    assert.ok(!p.body().includes('<img src=x'));
    assert.strictEqual(p.el('tkmake').disabled, true);
    p.word({ dataset: { talk: ID, words: MARK.words }, value: 'ある中学校' });
    await p.act('tk-reword', { dataset: { talk: ID, words: MARK.words } });
    assert.deepStrictEqual(sent[0], ['/talks/mark', { id: ID, rev: 2, words: MARK.words, to: 'ある中学校' }]);
    assert.ok(p.el('tkout').innerHTML.includes('ある中学校の授業'));
    await p.act('tk-okword', { dataset: { talk: ID, words: MARK.words } });
    assert.deepStrictEqual(sent[1], ['/talks/mark', { id: ID, rev: 3, words: MARK.words }]);
});

test('画像ははじめ公開しない。選んだものだけが、出る文に入る（k12）', async () => {
    const images = [{ n: 1, type: 'png' }, { n: 2, type: 'png' }];
    const sent = [];
    const p = page({ fetch: async (url, init) => { sent.push([String(url), JSON.parse(init.body)]); return res({ ok: true, talk: small({ images, publish: [2], rev: 3, seq: 3 }) }); } });
    p.set([small({ images })]);
    p.open(ID);
    assert.strictEqual(p.body().match(/data-act="tk-image"/g).length, 2);
    assert.ok(!p.el('tkout').innerHTML.includes('人間が付けた画像'));
    assert.match(p.el('tkout').innerHTML, /画像は出しません/);
    await p.act('tk-image', { dataset: { talk: ID, n: '2', on: '1' } });
    assert.deepStrictEqual(sent[0], ['/talks/images', { id: ID, rev: 2, n: 2, on: true }]);
    assert.match(p.el('tkout').innerHTML, /人間が付けた画像 2/);
});

test('作るボタンは、見えていた題と文と番号を送り、できたものへのリンクを出す', async () => {
    const sent = [];
    const done = small({ state: 'done', phase: 'done', rev: 4, seq: 9, result: { issue: 70, kind: 'small' } });
    const p = page({ fetch: async (url, init) => { sent.push([String(url), JSON.parse(init.body)]); assert.match(p.body(), /data-testid="talk-making"/, '押した直後から、作っていると見える'); return res({ ok: true, talk: done }); } });
    p.set([small()]);
    p.open(ID);
    const seen = P.talkPublic(small());
    await p.act('tk-make', { dataset: { talk: ID } });
    assert.deepStrictEqual(sent, [['/talks/make', { id: ID, rev: 2, title: seen.title, text: seen.body }]]);
    assert.match(p.body(), /issues\/70"/);
    assert.match(p.body(), /すぐ作り始めます/);
});

test('D11: 書きかけを送った応答に、ほかの画面の変更が混ざっていても、見えていた文のほうを送る', async () => {
    const sent = [];
    const p = page({ fetch: async (url, init) => {
        const body = JSON.parse(init.body);
        sent.push([String(url), body]);
        return String(url).endsWith('/talks/draft') ? res({ ok: true, talk: small({ seq: 3, fields: { ...body.fields, who: 'ほかの画面で書いた言葉' } }) }) : res({ status: 409, notNow: true, message: '文が変わりました', talk: small({ seq: 3 }) });
    } });
    p.set([small()]);
    p.open(ID);
    p.input({ dataset: { talk: ID, field: 'what' }, value: '大きな文字を読む' });
    await p.act('tk-make', { dataset: { talk: ID } });
    const made = sent.find((x) => x[0].endsWith('/talks/make'))[1];
    assert.ok(made.text.includes('大きな文字を読む'));
    assert.ok(!made.text.includes('ほかの画面'), '見ていない文を、見えていた文として送らない');
});

test('見直しで印が付いたら、作らずに印を見せる', async () => {
    const p = page({ fetch: async () => res({ status: 409, notNow: true, message: '公開しないほうがよい言葉があるので、作っていません', talk: small({ rev: 3, seq: 3, text: '青空台中学校', marks: [MARK], making: false }) }) });
    p.set([small()]);
    p.open(ID);
    await p.act('tk-make', { dataset: { talk: ID } });
    assert.match(p.toasts.join(), /作っていません/);
    assert.match(p.body(), /data-testid="talk-marks"/);
    assert.strictEqual(p.el('tkmake').disabled, true);
});

test('作っているあいだは何も押せず、途中で止まったものは続きから進められる', () => {
    const p = page();
    p.set([small({ making: true })]);
    p.open(ID);
    assert.match(p.body(), /data-testid="talk-making"/);
    assert.ok(!/tk-pick|tk-field|tk-stop|tk-redo|tk-make/.test(p.body()));
    p.set([small({ seq: 3, made: { issue: 70, kind: 'small' } })]);
    p.draw();
    assert.match(p.body(), /issues\/70"/);
    assert.match(p.body(), /data-act="tk-make"[^>]*>続きをする</);
    assert.ok(!/tk-pick|tk-field|tk-redo/.test(p.body()));
    assert.match(p.desk(board()), /#70(<\/a>)? はできました/);
});

test('終えたものの中は見られるが、替える・欄を直すことはできない', () => {
    const p = page();
    p.set([talk({ state: 'stopped', phase: 'stopped' })]);
    p.open(ID);
    assert.ok(!/tk-pick|tk-field|tk-stop/.test(p.body()));
    assert.match(p.body(), /data-act="tk-copy"/);
});

test('欄の書きかけは、届くまでブラウザに残り、届いたら消える', async () => {
    const sent = [];
    const p = page({ fetch: async (url, init) => { sent.push([String(url), JSON.parse(init.body)]); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, talk: talk({ seq: 3, fields: { trouble: '困る' } }) }), text: async () => '' }; } });
    p.set([talk()]);
    p.open(ID);
    p.input({ dataset: { talk: ID, field: 'trouble' }, value: '困る' });
    assert.match(p.store['autopilot:talkFields'], /困る/);
    await p.flush();
    assert.deepStrictEqual(sent[0], ['/talks/draft', { id: ID, fields: { trouble: '困る' } }]);
    assert.strictEqual(p.store['autopilot:talkFields'], '{}');
});

test('ほかの画面で先に押されていたら、知らせて、いまの中身を見せる（D64）', async () => {
    const now = talk({ rev: 5, seq: 9, state: 'stopped', phase: 'stopped' });
    const p = page({ fetch: async () => ({ ok: false, status: 409, headers: { get: () => null }, json: async () => ({ ok: false, notNow: true, message: '様子が変わりました', talk: now }), text: async () => '' }) });
    p.set([talk()]);
    p.open(ID);
    await p.act('tk-pick', { dataset: { talk: ID, to: 'small' } });
    assert.match(p.toasts.join(), /様子が変わりました/);
    assert.strictEqual(p.get(ID).rev, 5);
    assert.match(p.body(), /やめました/);
});

test('先に頼んだ古い一覧が届いても、押したあとの中身を戻さない', () => {
    const p = page();
    p.set([talk({ rev: 3, seq: 8 })]);
    p.set([talk({ rev: 2, seq: 7 })]);
    assert.strictEqual(p.get(ID).seq, 8);
});

test('作業机の人間の番に、読み終わったもの・過ぎたものが出て、「いまはやらない」の鍵は話の id', () => {
    const p = page();
    p.set([talk({ text: EVIL })]);
    const html = p.desk(board());
    assert.match(html, /data-testid="inbox-talk"/);
    assert.ok(html.includes('data-act="tk-show"') && html.includes('data-talk="' + ID + '"'));
    assert.ok(html.includes('data-key="' + ID + '"'));
    assert.ok(!html.includes('<img src=x'));
    p.set([talk({ state: 'reading', phase: 'late', reply: null, seq: 3 })]);
    assert.match(p.desk(board()), /data-act="tk-again"/);
});

/** 決まった返事を順に返す fetch。GET /talks は list() の中身 */
const answers = (list, post) => async (url, init) => {
    const body = init && init.method === 'POST' ? await post(JSON.parse(init.body)) : { talks: list(), broken: [] };
    return { ok: !body.status, status: body.status || 200, headers: { get: () => null }, json: async () => body, text: async () => '' };
};

const near = (o = {}) => ({ issue: 5822, talk: null, title: '一覧の EPIC', label: '設計待ち', why: '同じ一覧', can: true, note: '', ...o });
const posted = (sent, reply) => async (url, init) => { sent.push([String(url), JSON.parse(init.body)]); return res(reply(JSON.parse(init.body))); };

test('D3・I1・D67: 設計待ちの EPIC にだけ「#N に足す」が出る。作っている途中は知らせるだけで、新しく作るボタンは残る', () => {
    const p = page();
    const busy = near({ issue: 7, label: '作っている途中', can: false, note: '合意ずみなので、まだ足せません。' });
    p.set([small({ near: [near(), busy, near({ issue: null, talk: 't-0', label: 'まだ GitHub に出していません', can: false })] })]);
    p.open(ID);
    assert.match(p.body(), />#5822 に足す</);
    assert.ok(!p.body().includes('#7 に足す'));
    for (const w of ['作っている途中', '合意ずみなので、まだ足せません。', 'まだ GitHub に出していません', '同じ一覧']) assert.ok(p.body().includes(w), w);
    p.set([small({ near: [busy], seq: 3 })]);
    p.draw();
    assert.ok(!p.body().includes('tk-addto'));
    assert.match(p.body(), /id="tkmake"/);
    assert.strictEqual(p.el('tkmake').disabled, false);
});

test('D75・D11: 足す前に出る文の全部が見え、欄が空でも押せて、見えていた文を送る', async () => {
    const sent = [];
    const p = page({ fetch: posted(sent, () => ({ ok: true, warn: '確かめてください', talk: talk({ state: 'done', phase: 'done', rev: 3, seq: 3, result: { issue: 5822, kind: 'added' } }) })) });
    p.set([talk({ near: [near()] })]);
    p.open(ID);
    assert.strictEqual(p.el('tkmake').disabled, true, '欄が空なので、新しくは作れない');
    await p.act('tk-addto', { dataset: { talk: ID, to: '5822' } });
    assert.deepStrictEqual(sent, [], '見せるだけで、まだ何も書かない');
    assert.match(p.body(), /#5822<\/a> に足す文（公開されます）/);
    assert.ok(p.el('tkout').innerHTML.includes('話した言葉') && p.el('tkout').innerHTML.includes('人間があとから話したこと'));
    assert.ok(!p.body().includes('id="tkmake"'), '押すボタンを 2 つ並べて迷わせない');
    assert.strictEqual(p.el('tkadd').disabled, false);
    await p.act('tk-add', { dataset: { talk: ID, to: '5822' } });
    const [url, body] = sent.at(-1);
    assert.match(url, /\/talks\/add$/);
    assert.deepStrictEqual([body.issue, body.rev, body.text], [5822, 2, P.talkAddition(talk()).body]);
    assert.match(p.body(), /に足しました/);
    assert.match(p.toasts.join(), /確かめてください/);
});

test('D75: 種類が定期タスクのときも、足す文が見えて、その文を送る', async () => {
    const sent = [];
    const task = talk({ near: [near()], reply: { kind: 'task', form: null, title: '題', fields: { what: '毎週の片づけ' }, similar: [] } });
    const p = page({ fetch: posted(sent, () => ({ ok: true, talk: { ...task, state: 'done', phase: 'done', rev: 3, seq: 3, result: { issue: 5822, kind: 'added' } } })) });
    p.set([task]);
    p.open(ID);
    await p.act('tk-addto', { dataset: { talk: ID, to: '5822' } });
    assert.match(p.body(), /#5822<\/a> に足す文（公開されます）/);
    assert.ok(p.el('tkout').innerHTML.includes('毎週の片づけ'));
    assert.strictEqual(p.body().split('id="talkready"').length, 2, '同じ id を 2 つ出さない');
    assert.strictEqual(p.el('tkadd').disabled, false);
    await p.act('tk-add', { dataset: { talk: ID, to: '5822' } });
    assert.strictEqual(sent.at(-1)[1].text, P.talkAddition(task).body);
});

test('H3: 印が残っているあいだは足せない。足す所から戻れる。足せなくなったら、ふつうの形に戻る', async () => {
    const p = page();
    p.set([small({ near: [near()], marks: [MARK] })]);
    p.open(ID);
    await p.act('tk-addto', { dataset: { talk: ID, to: '5822' } });
    assert.strictEqual(p.el('tkadd').disabled, true);
    assert.match(p.el('talkready').textContent, /印の付いた言葉/);
    await p.act('tk-addback', { dataset: { talk: ID } });
    assert.match(p.body(), /id="tkmake"/);
    await p.act('tk-addto', { dataset: { talk: ID, to: '5822' } });
    p.set([small({ near: [near({ can: false, label: '作っている途中' })], seq: 3 })]);
    p.draw();
    assert.ok(!p.body().includes('id="tkadd"'));
    assert.match(p.body(), /id="tkmake"/);
});

test('D7・D62: 探せなかったこと・まだ探していないことを、隠さずに見せる', () => {
    const p = page();
    p.set([small({ searched: false })]);
    p.open(ID);
    assert.match(p.body(), /似たものを探せませんでした/);
    p.set([small({ reply: null, picked: { kind: 'small', form: 'story' }, seq: 3 })]);
    p.draw();
    assert.match(p.body(), /作る直前に探します/);
    p.set([small({ searched: true, seq: 4 })]);
    p.draw();
    assert.ok(!p.body().includes('talk-not-searched'));
});

test('種類の横のボタンは、並びが開いているあいだ「替えない」。迷った話・迷っていない話・人間が替えたあとで同じ', async () => {
    const more = (p) => p.body().match(/<button[^>]*data-act="tk-more"[^>]*>[^<]*/)[0].replace(/<button[^>]*?( aria-expanded="\w+")[^>]*>/, '$1 ').trim();
    const shut = 'aria-expanded="false" 種類を替える';
    const wide = 'aria-expanded="true" 替えない';
    const cases = [
        ['迷った話', small({ reply: { kind: 'small', form: 'story', second: 'epic', title: '題', fields: FULL, similar: [] } }), [wide, shut, wide]],
        ['迷っていない話', small(), [shut, wide, shut]],
        ['人間が替えたあと', small({ picked: { kind: 'epic' } }), [shut, wide, shut]],
    ];
    for (const [name, t, want] of cases) {
        const p = page();
        p.set([t]);
        p.open(ID);
        const seen = [];
        for (let i = 0; i < 3; i++) {
            seen.push(more(p));
            assert.strictEqual(p.body().includes('data-testid="talk-choices"'), seen[i] === wide, name);
            await p.act('tk-more', { dataset: { talk: ID } });
        }
        assert.deepStrictEqual(seen, want, name);
        assert.ok(!p.body().includes('>閉じる<'), name);
    }
});

test('「似ているもの」は見出しにし、探せなかったときの知らせもその下に出す。何も無ければ見出しも出さない', () => {
    const p = page();
    let seq = 2;
    const body = (o) => { p.set([small({ ...o, seq: ++seq })]); p.open(ID); return p.body(); };
    const HEAD = '<h4>似ているもの</h4>';
    const heads = (html) => html.split(HEAD).length - 1;
    assert.strictEqual(heads(body({ near: [], searched: true })), 0);
    for (const o of [{ near: [near()] }, { near: [near(), near({ issue: 5823 })] }, { near: [near()], searched: false }]) {
        const html = body(o);
        assert.strictEqual(heads(html), 1);
        assert.strictEqual(html.split('data-testid="talk-near"').length - 1, o.near.length);
    }
    for (const o of [{ near: [], searched: false }, { near: [], reply: null, picked: { kind: 'small', form: 'story' } }]) {
        const html = body(o);
        assert.strictEqual(heads(html), 1);
        assert.ok(html.indexOf(HEAD) < html.indexOf('data-testid="talk-not-searched"'));
    }
});

test('似ているものの id は AI の返事なので、HTML にならない', () => {
    const p = page();
    p.set([talk({ near: [near({ issue: null, talk: 't-1">' + EVIL, title: EVIL, label: EVIL, why: EVIL, note: EVIL })] })]);
    p.open(ID);
    assert.match(p.body(), /data-testid="talk-similar"/);
    assert.ok(!p.body().includes('<img src=x'));
});

test('開いている話が、ほかの画面でやめた・終えたものになったら、いまの様子に替わる（前に話したことを読んだあとも）', async () => {
    let all = [talk()];
    const p = page({ fetch: answers(() => all) });
    p.set(all);
    p.open(ID);
    await p.log();
    all = [talk({ state: 'stopped', phase: 'stopped', rev: 3, seq: 3 })];
    p.set([]);
    await p.sync();
    assert.match(p.body(), /data-phase="stopped"/);
});

test('終えた話も、似ているものの［見る］からすぐに開く。消えていれば知らせる', async () => {
    const old = 't-20270101-bbbb';
    let all = [talk(), talk({ id: old, text: '前の話', state: 'stopped', phase: 'stopped' })];
    const p = page({ fetch: answers(() => all) });
    p.set([talk()]);
    p.open(ID);
    await p.act('tk-show', { dataset: { talk: old } });
    assert.match(p.body(), /前の話/);
    all = [talk()];
    const q = page({ fetch: answers(() => all) });
    q.set([talk()]);
    await q.act('tk-show', { dataset: { talk: old } });
    assert.match(q.toasts.join(), /もうありません/);
});

test('渡しているあいだに足した画像は、消えずに残る', async () => {
    const p = page({ fetch: answers(() => [], async () => { p.attach({ type: 'image/png', data: 'b' }); return { ok: true, talk: talk({ state: 'reading', phase: 'reading', reply: null }) }; }) });
    p.attach({ type: 'image/png', data: 'a' });
    await p.send();
    assert.strictEqual(p.images().map((im) => im.data).join(), 'b');
});

test('書いた欄を置けなかったら、このブラウザにだけあると伝え、書きかけは残す', async () => {
    const p = page({ fetch: answers(() => [], async () => ({ status: 500, message: '書いた所を保存できませんでした。' })) });
    p.set([talk()]);
    p.open(ID);
    p.input({ dataset: { talk: ID, field: 'who' }, value: '先生' });
    await p.flush();
    assert.match(p.el('talkready').textContent, /このブラウザにだけ残しています/);
    assert.match(p.store['autopilot:talkFields'], /先生/);
});

test('「前に話したこと」で新しい中身を読んだら、開いている話もすぐ描き直す（#6329）', async () => {
    const p = page({ fetch: async () => res({ talks: [talk({ text: '新しい中身', rev: 3, seq: 5 })] }) });
    p.set([talk()]);
    p.open(ID);
    assert.ok(!p.body().includes('新しい中身'));
    await p.log();
    assert.match(p.body(), /新しい中身/);
    assert.strictEqual(p.get(ID).rev, 3);
});
