'use strict';
// SPDX-License-Identifier: MIT
/** 答え・いまの作業に送る の画面（#6275） */
const { test } = require('node:test');
const assert = require('node:assert');
const { page } = require('./helpers/talk-page');

const EVIL = '<img src=x onerror=alert(1)>';
const ID = 't-20270102-aaaa';
const NOW = Date.now();
const res = (body) => ({ ok: !body.status, status: body.status || 200, headers: { get: () => null }, json: async () => body, text: async () => '' });
const talk = (o = {}) => ({ id: ID, purpose: 'idea', at: NOW, text: EVIL, images: [], state: 'read', phase: 'read', etaAt: NOW, readAt: NOW, rev: 2, seq: 2, near: [], marks: [], fields: {}, reply: { kind: 'answer', similar: [] }, ...o });
const q = (o = {}) => ({ state: 'read', phase: 'read', try: 1, since: 1, etaAt: NOW + 60000, readAt: NOW, error: null, reply: { kind: 'answer', text: `24 ${EVIL} #12`, saw: [`docs/x.md ${EVIL}`], unsure: ['数'], found: [], plan: [], outside: [] }, ...o });
const sendTo = { first: [{ issue: 10, to: 11, title: `題 ${EVIL}`, label: '作っている途中', spokeAt: NOW }, { issue: 20, to: 20, title: 'x', label: '設計待ち', spokeAt: null }], others: [{ issue: 30, to: 30, title: `他 ${EVIL}`, label: '作っている途中', spokeAt: null }] };
const STOP = /送っても作業は止まりません。止めたいときは、送ったあとで、その作業の所の［設計に戻す］（小さなタスクでは［EPIC にする］）を選びます。これまでどおり GitHub で止めることもできます（Status と 🙋）。/;
const capture = (reply) => { const sent = []; return { sent, fetch: async (u, o) => { sent.push([String(u), o && o.body && JSON.parse(o.body)]); return res(reply || { ok: true, talk: talk({ rev: 3, seq: 9 }) }); } }; };

test('待っているあいだはめやすが出て、過ぎると［もう一度頼む］と［ホストに貼る文にする］の両方が出る', () => {
    const p = page();
    p.set([talk({ inquiry: q({ state: 'reading', phase: 'reading', reply: null }) })]);
    p.open(ID);
    assert.match(p.body(), /data-testid="talk-inquiry-reading"[\s\S]*ごろ/);
    assert.ok(!p.body().includes('data-act="tk-again"'));
    p.set([talk({ seq: 3, inquiry: q({ state: 'reading', phase: 'late', reply: null, error: EVIL }) })]);
    p.draw();
    assert.match(p.body(), /data-act="tk-again"/);
    assert.match(p.body(), /data-act="tk-pick"[^>]*data-to="host"[^>]*>ホストに貼る文にする/);
    assert.ok(!p.body().includes('<img src=x'));
    assert.match(p.desk({ updatedAt: NOW, items: [], running: [], monitorQuestions: [], aside: [] }), /data-act="tk-again"[\s\S]*ホストに貼る文にする/);
});

test('答え・見た所・確かめていないことと、3 つのボタンが出る。作業机には「新しい答え」だけ（D48）', async () => {
    const c = capture();
    const p = page(c);
    p.set([talk({ inquiry: q() })]);
    p.open(ID);
    assert.match(p.body(), /data-testid="talk-inquiry-answer"[\s\S]*見た所[\s\S]*確かめていません/);
    assert.match(p.body(), /data-act="tk-got"[^>]*>分かった<[\s\S]*data-to="small"[^>]*>ここから、作ってもらう<[\s\S]*data-to="host"[^>]*>もっとくわしく、ホストで調べる</);
    assert.match(p.body(), new RegExp(`data-wk-end="${ID}"`));
    assert.ok(!p.body().includes('<img src=x'));
    const desk = p.desk({ updatedAt: NOW, items: [], running: [], monitorQuestions: [], aside: [] });
    assert.match(desk, /data-testid="desk-news"[\s\S]*data-act="tk-show"/);
    assert.ok(!desk.includes('desk-talk-open'));
    assert.ok(!desk.includes('<img src=x'));
    await p.act('tk-got', { dataset: { talk: ID } });
    assert.ok(c.sent.some((x) => x[0].includes('talks/got')));
});

test('一度見た答えを聞き直したら、次の答えも、見ると「新しい答え」が消える（D48）', async () => {
    const c = capture({ ok: true, talk: talk({ seq: 9, seenAt: NOW, inquiry: q() }) });
    const p = page(c);
    const mark = { dataset: { wkEnd: ID }, getBoundingClientRect: () => ({ top: 10, bottom: 10 }) };
    p.el('talkscroll').getBoundingClientRect = () => ({ top: 0, bottom: 100 });
    p.ctx.document.querySelectorAll = (s) => (s === '#talkbody [data-wk-end]' ? [mark] : []);
    let now = NOW;
    p.ctx.Date = class extends Date { static now() { return now; } };
    const look = async () => { for (let i = 0; i < 2; i++) { p.ctx.lookAtAnswers('talkscroll', '#talkbody'); now += 1100; await new Promise((r) => setImmediate(r)); } };
    const seen = () => c.sent.filter((x) => x[0].includes('talks/seen')).length;
    p.set([talk({ inquiry: q() })]);
    p.open(ID);
    await look();
    assert.strictEqual(seen(), 1);
    p.set([talk({ seq: 12, inquiry: q({ try: 2 }) })]);
    await look();
    assert.strictEqual(seen(), 2);
});

test('autopilot ではできない見こみのときは、［ここから、作ってもらう］で、選べる EPIC に進む', () => {
    const p = page();
    p.set([talk({ picked: { kind: 'answer', form: null }, reply: { kind: 'epic', cannot: '本番の操作が要る', fields: {}, similar: [] }, inquiry: q() })]);
    p.open(ID);
    assert.match(p.body(), /data-to="epic"[^>]*>ここから、作ってもらう</);
});

test('ホストに渡すとなった質問は、分かった所の入った貼る文が 1 つだけ見える', () => {
    const p = page();
    p.set([talk({ paste: '分かったこと: b', inquiry: q({ reply: { kind: 'host', text: '', saw: ['a'], unsure: [], found: ['b'], plan: ['c'], outside: [] } }) })]);
    p.open(ID);
    assert.match(p.body(), /data-testid="talk-paste-text">分かったこと: b</);
    assert.ok(!p.body().includes('talk-inquiry-answer'), '同じことを 2 度出さない');
    assert.match(p.body(), /data-act="tk-handed"/);
});

test('H16・D86・I3: 候補とほかの作業を選べて、ボタンのそばに、止まらないことと止め方がいつも同じ文で出る。「差し戻す」は出ない', async () => {
    const c = capture({ ok: true, talk: talk({ purpose: 'work', issue: 10, about: 11, state: 'reading', phase: 'reading', reply: null, rev: 3, seq: 9 }) });
    const p = page(c);
    p.set([talk({ text: 'やり直して', reply: { kind: 'send', targets: [11], similar: [] }, sendTo })]);
    p.open(ID);
    assert.match(p.body(), /どの作業への言葉ですか/);
    assert.match(p.body(), STOP);
    assert.ok(p.body().search(STOP) < p.body().indexOf('data-act="tk-sendto"'), '送るボタンより前');
    assert.match(p.body(), /data-to="11"[^>]*>#10 題/);
    assert.match(p.body(), /<select id="tkother"[\s\S]*#30/);
    assert.match(p.body(), /data-to="epic"[^>]*>新しいアイデアとして話す/);
    assert.ok(!p.body().includes('差し戻'));
    assert.ok(!p.body().includes('<img src=x'));
    await p.act('tk-sendto', { dataset: { talk: ID, to: '11' } });
    assert.deepStrictEqual(c.sent.find((x) => x[0].includes('talks/send'))[1], { id: ID, rev: 2, issue: 11 });
    assert.match(p.toasts.join(), /#10 に送りました/);
    assert.match(p.body(), /data-testid="talk-sent"[\s\S]*data-act="tk-show"/);
});

test('ほかの作業から選んで送る。選んでいなければ送らない', async () => {
    const c = capture();
    const p = page(c);
    p.set([talk({ reply: { kind: 'send', targets: [], similar: [] }, sendTo: { first: [], others: sendTo.others } })]);
    p.open(ID);
    p.el('tkother').value = '';
    await p.act('tk-sendother', { dataset: { talk: ID } });
    assert.strictEqual(c.sent.filter((x) => x[0].includes('talks/send')).length, 0);
    p.el('tkother').value = '30';
    await p.act('tk-sendother', { dataset: { talk: ID } });
    assert.strictEqual(c.sent.find((x) => x[0].includes('talks/send'))[1].issue, 30);
});

test('k10: 似た EPIC が作っている途中なら、頼みとして届くこと・止まらないことと［#N に足す］が出る', () => {
    const p = page();
    p.set([talk({ text: 'x', reply: { kind: 'epic', fields: {}, similar: [] }, near: [{ issue: 10, talk: null, title: 'y', label: '作っている途中', why: 'z', can: false, send: true, note: '' }] })]);
    p.open(ID);
    assert.match(p.body(), /頼みとして届きます/);
    assert.match(p.body(), STOP);
    assert.match(p.body(), /data-act="tk-sendto"[^>]*data-to="10"[^>]*>#10 に足す/);
});

test('「まだできない」は、どこにも残っていない', () => {
    const p = page();
    p.open(null);
    assert.ok(!/まだできな|まだできません/.test(p.body()));
    assert.match(p.body(), /ここで答える[\s\S]*その作業に届く/);
    for (const f of ['src/monitor-talk.js', 'src/monitor-talk-view.js', 'prompts/parts/talk-sorting.md', '../../docs/autopilot/talk.md', '../../docs/autopilot/screens/talk.md']) {
        assert.ok(!/まだでき(?:ない|ません)|#6098 ができる|I1）/.test(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8')), f);
    }
});
