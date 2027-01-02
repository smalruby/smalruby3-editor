'use strict';
// SPDX-License-Identifier: MIT
/** 定期タスクの作成の画面・ホストに貼る文・最後に人間かホストがすることの番の画面（#6138） */
const { test } = require('node:test');
const assert = require('node:assert');
const { page } = require('./helpers/talk-page');
const T = require('../src/talk');
const K = require('../src/talk-task');
const TI = require('../src/task-issues');
const M = require('../src/monitor-talk');
const { deskModel } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { boardNeeds, putAside, asideKeys } = require('../src/aside');

const EVIL = '<img src=x onerror=alert(1)>';
const ID = 't-20270102-aaaa';
const res = (body) => ({ ok: !body.status, status: body.status || 200, headers: { get: () => null }, json: async () => body, text: async () => '' });
const talk = (o = {}) => ({ id: ID, at: Date.now(), text: EVIL, images: [], state: 'read', phase: 'read', rev: 2, seq: 2, near: [], marks: [], fields: {}, searched: true,
    reply: { kind: 'task', title: '毎週の数を書く', fields: { from: '2099-01-02 17:00', every: '毎週金曜', what: `数を読む ${EVIL}` }, last: { who: 'human', what: `直す所を決める ${EVIL}` }, similar: [] }, ...o });
const host = (o = {}) => { const t = T.takeReply({ ...talk(), state: 'reading', reply: null }, { no: 1, reply: { kind: 'host', found: [`日は無い ${EVIL} #12`], plan: [], outside: [], targets: [], similar: [] }, now: 1, searched: true }); return { ...t, phase: 'read', seq: 3, near: [], ...o }; };
const BOARD = (items = [], o = {}) => ({ updatedAt: Date.now(), items, running: [], monitorQuestions: [], aside: [], ...o });

test('H13: 読めた予定・だれがするか・作る画面に入る文が、開く前に見える', () => {
    const p = page();
    p.set([talk()]);
    p.open(ID);
    assert.match(p.body(), /GitHub で作る画面を開く/);
    assert.match(p.body(), /data-testid="talk-last"[\s\S]*autopilot:[\s\S]*人間:[\s\S]*直す所を決める/);
    assert.match(p.el('tkwhen').textContent, /毎週金曜 17:00/);
    assert.match(p.el('tkout').innerHTML, /autopilot-task-cron: 0 17 \* \* 5/);
    assert.match(p.el('tkout').innerHTML, /数を読む/);
    assert.strictEqual(p.el('tktask').disabled, false);
    assert.ok(!(p.body() + p.el('tkout').innerHTML).includes('<img src=x'));
    p.input({ dataset: { talk: ID, field: 'every' }, value: '隔週' });
    assert.strictEqual(p.el('tktask').disabled, true);
    assert.match(p.el('talkready').textContent, /読めません/);
});

test('見えている文を送り、返った画面を新しいタブで開く。断られたら、空のタブを残さない', async () => {
    for (const ok of [true, false]) {
        const sent = [];
        const tab = { closed: false, close() { this.closed = true; }, document: { write() {} }, location: { href: '' } };
        const p = page({ open: () => tab, fetch: async (u, o) => {
            sent.push([String(u), o && o.body && JSON.parse(o.body)]);
            const t = talk({ rev: 3, seq: 9 });
            return res(ok ? { ok: true, talk: { ...t, opening: { url: 'https://github.com/o/r/issues/new?title=x', hasBody: true, title: K.talkTaskPublic(t).title, body: K.talkTaskPublic(t).body } } } : { status: 409, error: 'x', message: 'だめ', talk: t });
        } });
        p.set([talk()]);
        p.open(ID);
        await p.act('tk-task', { dataset: { talk: ID } });
        const [url, body] = sent.find((x) => x[0].includes('talks/task'));
        assert.ok(url);
        assert.strictEqual(body.text, K.talkTaskPublic(talk()).body);
        assert.strictEqual(tab.closed, !ok);
        assert.strictEqual(tab.location.href, ok ? 'https://github.com/o/r/issues/new?title=x' : '');
        if (ok) assert.match(p.body(), /data-testid="talk-opened"[\s\S]*Kind/);
    }
});

test('長くて画面に入らない本文は、貼る文として出す', () => {
    const p = page();
    const d = K.talkTaskPublic(talk());
    p.set([talk({ opening: { url: 'https://github.com/o/r/issues/new', hasBody: false, title: d.title, body: d.body } })]);
    p.open(ID);
    assert.match(p.body(), /本文をコピーする/);
});

test('H14: 見えている文とコピーした中身が同じ。コピーしなくても［渡した］が押せ、コピーしても残る', async () => {
    const p = page();
    const t = host();
    p.set([t]);
    p.open(ID);
    const shown = () => /data-testid="talk-paste-text"[^>]*>([\s\S]*?)<\/pre>/.exec(p.body())[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    assert.strictEqual(shown(), t.paste);
    assert.ok(!p.body().includes('<img src=x'));
    assert.match(p.body(), /data-act="tk-handed"[^>]*>渡した</);
    await p.act('tk-copytext', { dataset: { talk: ID } });
    assert.deepStrictEqual(p.copied, [t.paste]);
    assert.match(p.body(), /もう一度コピーする/);
    assert.match(p.body(), /「渡した」を押すまで、ここに残ります/);
    p.set([{ ...t, state: 'done', phase: 'done', seq: 9, result: { kind: 'host' } }]);
    p.draw();
    assert.strictEqual(shown(), t.paste, '渡したあとも、もう一度コピーできる');
    assert.match(p.body(), /data-act="tk-copytext"/);
});

test('作業机: ホストに渡すもの・GitHub で作るのを待つものが、そう見える', () => {
    assert.match(M.talkDeskRow(host()).now, /ホストの Claude に渡す/);
    assert.match(M.talkDeskRow(talk({ opening: { url: 'x' } })).now, /GitHub で作るのを待っています/);
});

// ---- 最後に人間かホストがすること ----
const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const prepared = (run, who = 'host') => ({ user: BOT, body: TI.renderTaskResultComment({ run, at: 1e12 + run, next: null, state: 'done', sha: 'a'.repeat(64) },
    { type: 'cron', summary: `用意 ${run} ${EVIL}`, links: ['https://github.com/o/r/pull/9'], last: { who, what: `送る ${EVIL}` } }) });
const row = (runs, who) => ({ issue: 5, title: '数', type: 'cron', state: 'scheduled', nextRunAt: 4e12, lasts: TI.taskLasts(runs.map((n) => prepared(n, who))) });
const item = { issue: 5, title: '数', kind: 'Task', status: 'Backlog', hitl: false, labels: [], prs: [], parent: null };
const model = (tasks, o = {}) => { const b = BOARD([item]); return deskModel({ board: b, inbox: inboxModel(b, null), forYou: forYouModel(b, {}), blocked: [], tasks: { issues: tasks }, today: '2027-01-02', ...o }); };

test('D46: 用意ができた番は作業机に 1 行だけ出て、「まだ出さない作業」には重ねない', () => {
    const m = model([row([1, 2])]);
    assert.deepStrictEqual([m.total, m.next.type, m.next.issue], [1, 'last', 5]);
    assert.match(m.next.now, /送る/);
    assert.deepStrictEqual(m.notYet, []);
    assert.strictEqual(model([{ ...row([1]), lasts: undefined }]).total, 0);
});

test('「いまはやらない」に外せて、次の用意ができたら戻ってくる', () => {
    const needs = (runs) => boardNeeds(BOARD([item]), { tasks: { issues: [row(runs)] } });
    const store = putAside({}, 5, needs([1])[5], 1);
    assert.deepStrictEqual(asideKeys(store, needs([1])), [5]);
    assert.deepStrictEqual(asideKeys(store, needs([1, 2])), []);
    assert.strictEqual(model([row([1])], { aside: [5] }).total, 0);
});

test('窓: する人・すること・用意できたもの（新しい順）が見え、ホストなら見えている文をコピーできる。済ませた回を送る', async () => {
    const sent = [];
    const p = page({ fetch: async (u, o) => { sent.push([String(u), o && o.body && JSON.parse(o.body)]); return res({ ok: true }); } });
    p.tasks({ issues: [row([1, 2])] });
    assert.match(p.desk(BOARD([item])), /data-act="tl-open"/);
    await p.last('tl-open', 5, null);
    const body = () => p.el('tasklastbody').innerHTML;
    assert.ok(body().indexOf('用意 2') < body().lastIndexOf('用意 1'));
    assert.match(body(), /ホストの Claude/);
    assert.ok(!body().includes('<img src=x'));
    await p.last('tl-copy', 5, null);
    assert.ok(p.copied[0].includes('送る'));
    await p.last('tl-done', 5, null);
    assert.deepStrictEqual(sent.find((x) => x[0].includes('tasks/last-done'))[1], { issue: 5, run: 2 });
    p.tasks({ issues: [row([1], 'human')] });
    await p.last('tl-open', 5, null);
    assert.match(body(), /済ませた/);
    assert.ok(!body().includes('tl-copy'));
});

test('描いたあとに次の用意が届いても、見えていた文をコピーし、見えていた回までを済みにする', async () => {
    const sent = [];
    const p = page({ fetch: async (u, o) => { sent.push([String(u), o && o.body && JSON.parse(o.body)]); return res({ ok: true }); } });
    p.tasks({ issues: [row([1])] });
    await p.last('tl-open', 5, null);
    p.tasks({ issues: [row([1, 2])] }); // 読み終えたが、まだ描いていない
    await p.last('tl-copy', 5, null);
    assert.ok(!p.copied[0].includes('用意 2'));
    p.desk(BOARD([item]));
    p.tasks({ issues: [row([1, 2, 3])] });
    await p.last('tl-done', 5, null);
    assert.deepStrictEqual(sent.find((x) => x[0].includes('tasks/last-done'))[1], { issue: 5, run: 2 });
});

test('EPIC に足しかけて止まったものを渡したときは、GitHub に残っているかもしれないと伝える', async () => {
    for (const adding of [null, 9]) {
        const t = host({ adding });
        const p = page({ fetch: async () => res({ ok: true, talk: { ...t, rev: 9, seq: 9, state: 'done', phase: 'done', result: { kind: 'host' } } }) });
        p.set([t]);
        p.open(ID);
        await p.act('tk-handed', { dataset: { talk: ID } });
        assert.strictEqual(p.toasts.some((m) => /#9.*残っているかもしれません/.test(m)), Boolean(adding));
    }
});
