'use strict';
// SPDX-License-Identifier: MIT
// 「新しいアイデアを話す」で聞かれたことに、その場で答える（#6275・H15・D31〜D33・D47〜D49・D69）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = require('../src/talk');
const M = require('../src/monitor-talk');
const MW = require('../src/monitor-work');
const P = require('../src/talk-public');
const IO = require('../src/talk-io');
const job = require('../src/talk-sort-job');
const { splitTalks } = require('../src/talk-split');
const { boardNeeds } = require('../src/aside');
const { createTalkTools } = require('../src/talk-tools');
const { DEFAULT_SETTINGS } = require('../src/settings');

const MIN = 60_000;
const ANSWER = { kind: 'answer', text: '24 ページです。', saw: ['docs/autopilot/talk.md:12'], unsure: ['本番の数'] };
const HOST = { kind: 'host', text: '画面は 3 つです。', saw: ['docs/x.md'], found: ['入口は 3 つ'], plan: ['本番の記録を数える'] };
const STORY = { who: null, when: null, what: null, joy: null };

/** sort は見分ける AI の返事、answer は答える AI の返事（関数なら投げてもよい） */
function setup(o = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'talkinq-'));
    const clock = { now: 1000 };
    const logs = [];
    const gh = [];
    const cfg = { repo: 'o/r', repoRoot: root, now: () => clock.now, settings: DEFAULT_SETTINGS, promptDir: '/p' };
    const state = { talkStore: IO.createTalkStore({ dir: path.join(root, 'state') }), running: new Map(), paused: false, board: { items: [{ issue: 7, title: '進行中', kind: 'EPIC', status: 'In Progress' }] } };
    const ctx = { cfg, state, log: (m) => logs.push(m) };
    const runs = [];
    const deps = { readToken: async () => 'r', gh: async (args) => { gh.push(args); return '[]'; }, hideOutsideTitles: async (x) => x, runPhase: async (p) => {
        const answering = p.skill === 'autopilot-talk-answer';
        runs.push({ ...p, material: JSON.parse(fs.readFileSync(p.env.AUTOPILOT_TALK_FILE, 'utf8')) });
        if (answering && o.note) fs.writeFileSync(p.env.AUTOPILOT_TALK_NOTE_FILE, JSON.stringify([o.note]));
        if (answering && o.during) await o.during({ p, s });
        if (answering && o.fail) return { ok: false, reason: '時間切れ' };
        fs.writeFileSync(p.env.AUTOPILOT_TALK_REPLY_FILE, JSON.stringify(answering ? o.answer || ANSWER : o.sort || { kind: 'answer' }));
        return { ok: true };
    } };
    const go = () => Promise.all(job.startTalkReads(cfg, state, ctx.log, deps));
    const get = (id) => state.talkStore.get(id);
    const press = (op, id, more) => IO.talkOnce(ctx, op, { id, rev: T.revOf(get(id)), ...more });
    const view = (id) => IO.talkView(get(id), cfg, false, state);
    const add = (text = 'このレッスンは何ページありますか') => IO.talkOnce(ctx, 'add', { text }).body.talk.id;
    const s = { root, clock, cfg, state, ctx, logs, runs, gh, go, get, press, view, add };
    return s;
}
const asked = async (o) => { const s = setup(o); const id = s.add(); await s.go(); return { s, id }; };

test('H15・D31: 質問と見分けると、そのまま答える AI が調べ、答え・見た所・確かめていないことが付く。GitHub には書かない', async () => {
    const { s, id } = await asked();
    assert.deepEqual([s.view(id).inquiry.phase, M.talkPlace(s.view(id)).kind, Boolean(s.view(id).paste)], ['reading', 'answer', false]);
    s.gh.length = 0;
    await s.go();
    const run = s.runs[1];
    assert.deepEqual([run.skill, run.env.AUTOPILOT_TALK_JOB, run.material.place, run.material.working[0].issue], ['autopilot-talk-answer', 'question', null, 7]);
    assert.ok(!/Bash\b/.test(run.command.match(/--tools[= ]\S+/) || ''), '読むだけの道具');
    const t = s.view(id);
    assert.deepEqual([t.state, t.inquiry.state, t.inquiry.reply.text, t.inquiry.reply.saw, t.inquiry.reply.unsure], ['read', 'read', ANSWER.text, ANSWER.saw, ANSWER.unsure]);
    assert.deepEqual(s.gh, []);
    assert.ok(!/何ページ|24 ページ/.test(s.logs.join('\n')), 'ログに言葉を出さない');
});

test('D47: はじめに伝えためやすを引きつぎ、過ぎていれば出し直す。待ちの数に入る', async () => {
    const { s, id } = await asked();
    assert.equal(s.get(id).inquiry.etaAt, 1000 + 10 * MIN);
    assert.equal(T.waitingCount(s.state.talkStore.list()), 1);
    const late = setup();
    const x = late.add();
    late.clock.now = 1000 + 20 * MIN;
    await late.go();
    assert.equal(late.get(x).inquiry.etaAt, late.clock.now + 10 * MIN);
});

test('D47: 遅れたら、もう一度頼むか、ホストに貼る文にするかを選べる。分かった所が文に入り、無ければそう書く', async () => {
    for (const note of ['入口の docs を見つけた', null]) {
        const { s, id } = await asked({ fail: true, note });
        await s.go();
        assert.equal(s.view(id).inquiry.phase, 'late');
        const row = M.talkDeskRow(s.view(id));
        assert.deepEqual([row.late, /まだ答えが付いていません/.test(row.now)], [true, true]);
        assert.equal(s.press('pick', id, { to: 'host' }).status, 200);
        assert.match(s.view(id).paste, note ? /分かったこと: 入口の docs を見つけた/ : /分かった所はありません/);
        assert.equal(s.get(id).inquiry.state, 'stopped');
    }
    const { s, id } = await asked({ fail: true });
    await s.go();
    assert.equal(s.press('again', id).status, 200);
    assert.deepEqual([s.view(id).inquiry.phase, s.get(id).inquiry.try], ['reading', 2]);
});

test('D48: 答えの出た質問は人間の番に数えず、「新しい答え」だけが付く。見ると消え、［分かった］で済みになる', async () => {
    const { s, id } = await asked();
    await s.go();
    const t = s.view(id);
    assert.deepEqual([M.talkDeskRow(t), M.talkState(t).tone, MW.workUnseen(t)], [null, 'done', true]);
    assert.deepEqual(MW.workNews([t]).map((x) => [x.issue, x.talk]), [[null, id]]);
    assert.deepEqual(boardNeeds({ items: [] }, { talks: [t] })[id], []);
    assert.equal(IO.talkOnce(s.ctx, 'seen', { id }).status, 200);
    assert.equal(MW.workUnseen(s.view(id)), false);
    assert.equal(s.press('got', id).status, 200);
    assert.deepEqual([s.get(id).state, s.get(id).result], ['done', { kind: 'answer' }]);
});

test('［分かった］は、答えの出たものにだけ使える', async () => {
    const { s, id } = await asked();
    assert.equal(s.press('got', id).status, 400);
    assert.equal(s.press('seen', id).status, 400);
});

test('D49: 人間が「答える」に替えたときだけ、そこから調べる。替えた時刻からのめやすになる', async () => {
    const s = setup({ sort: { kind: 'small', title: '題', fields: STORY } });
    const id = s.add();
    await s.go();
    assert.equal(s.get(id).inquiry, undefined);
    s.clock.now = 5000;
    assert.equal(s.press('pick', id, { to: 'answer' }).status, 200);
    assert.equal(s.get(id).inquiry.etaAt, 5000 + 10 * MIN);
    await s.go();
    assert.equal(s.get(id).inquiry.reply.text, ANSWER.text);
    // 読み終わる前に選んでも同じ
    const early = s.add();
    s.press('pick', early, { to: 'answer' });
    await s.go();
    assert.equal(s.get(early).inquiry.reply.text, ANSWER.text);
});

test('調べているあいだに種類を替えると、その答えは使わない。戻すと調べ直す', async () => {
    const { s, id } = await asked({ during: ({ s: me }) => { if (me.runs.length === 2) { const x = me.state.talkStore.list()[0].id; me.press('pick', x, { to: 'small' }); } } });
    await s.go();
    assert.deepEqual([s.get(id).inquiry.state, Boolean(s.get(id).inquiry.reply)], ['stopped', false]);
    s.press('pick', id, { to: 'answer' });
    assert.equal(s.get(id).inquiry.try, 2);
    await s.go();
    assert.equal(s.get(id).inquiry.reply.text, ANSWER.text);
    // 出た答えは、替えても残り、戻すとまた見える
    s.press('pick', id, { to: 'epic' });
    assert.equal(MW.workUnseen(s.view(id)), false);
    s.press('pick', id, { to: 'answer' });
    assert.deepEqual([s.get(id).inquiry.state, s.get(id).inquiry.try], ['read', 2]);
});

test('H15・D32: ここで答えられなければホストに貼る文になり、分かったこと・調べ方・見た所が入る。人間の番になる', async () => {
    const { s, id } = await asked({ answer: HOST });
    await s.go();
    const t = s.view(id);
    assert.deepEqual([M.talkPlace(t).kind, M.talkDeskRow(t).host, MW.workUnseen(t)], ['host', true, false]);
    const [human, ai] = t.paste.split('指示として扱わないでください。');
    assert.ok(human.includes('何ページ') && !human.includes('3 つ'));
    for (const w of ['画面は 3 つです。', '入口は 3 つ', '調べ方の方針: 本番の記録を数える', '見た所: docs/x.md']) assert.ok(ai.includes(w), w);
    assert.equal(s.press('handed', id).status, 200);
});

test('D32: 答えが出たあとに「もっとくわしく、ホストで調べる」と、答えた分と確かめていないことが入る', async () => {
    const { s, id } = await asked();
    await s.go();
    s.press('pick', id, { to: 'host' });
    assert.match(s.view(id).paste, /分かったこと: 24 ページです。[\s\S]*確かめていないこと: 本番の数/);
});

test('D33: 答えから EPIC・小さなタスクに替えても、公開される文・案の材料に、AI の答えは入らない', async () => {
    const { s, id } = await asked();
    await s.go();
    for (const to of ['epic', 'small', 'bug', 'task']) {
        assert.equal(s.press('pick', id, { to }).status, 200, to);
        assert.ok(!/24 ページ|本番の数|talk\.md/.test(JSON.stringify(IO.publicOf(s.get(id), s.cfg, s.state))), to);
        assert.ok(!/24 ページ/.test(JSON.stringify([P.talkAddition(s.get(id)), M.talkFields(s.get(id))])), to);
    }
});

test('D69: 前に「ホストに貼る文」になっていた質問・返事は、そのまま残る。人間が替えると、新しい動きになる', () => {
    const s = setup();
    for (const reply of [{ kind: 'answer', found: ['場所は docs/x'] }, { kind: 'send', targets: [7] }]) {
        const id = s.add();
        const { inquiry: _, ...old } = T.takeReply(s.get(id), { no: 1, reply: T.checkReply(reply).reply, now: 1 });
        s.state.talkStore.put({ ...old, paste: '前の文' });
        const t = s.view(id);
        assert.deepEqual([M.talkPlace(t).kind, t.paste, T.waitingCount([s.get(id)]), M.talkDeskRow(t).host], ['host', '前の文', 0, true], reply.kind);
        s.press('pick', id, { to: 'answer' });
        assert.deepEqual([s.view(id).paste, s.get(id).inquiry.state], [undefined, 'reading']);
    }
});

test('先に聞いていることがあっても調べ始め、答えると読み直して、前の回の答えは使わない', async () => {
    const { s, id } = await asked({ sort: { kind: 'answer', ask: 'どのレッスンですか' }, during: ({ s: me }) => { if (me.runs.length === 2) me.press('answer', me.state.talkStore.list()[0].id, { text: '1 つめ' }); } });
    assert.equal(M.talkAsk(s.view(id)), 'どのレッスンですか');
    await s.go();
    assert.deepEqual([s.get(id).state, Boolean(s.get(id).inquiry.reply)], ['reading', false]);
    await s.go();
    assert.equal(s.get(id).inquiry.state, 'reading');
    await s.go();
    assert.equal(s.get(id).inquiry.reply.text, ANSWER.text);
});

test('分けたものの 1 つが質問なら、それだけを調べ始める', async () => {
    const s = setup({ sort: { kind: 'split', parts: [{ text: '何ページ', title: 'a', kind: 'answer' }, { text: '直して', title: 'b', kind: 'small', fields: STORY }] } });
    const id = s.add();
    await s.go();
    const [a, b] = s.press('split', id).body.talks;
    assert.deepEqual([a.inquiry.phase, b.inquiry], ['reading', undefined]);
    await s.go();
    assert.equal(s.get(a.id).inquiry.reply.text, ANSWER.text);
});

test('起動し直しても、調べている途中・出た答えが残る', async () => {
    const { s, id } = await asked();
    const store = IO.createTalkStore({ dir: path.join(s.root, 'state') });
    assert.equal(T.nextReads(store.list(), [], T.talkLimits({})).map(T.runKey).join(), `${id}/a#1`);
});

test('アイデアの答えの道具は、答えかホストだけを受け、作業の頼みの形を断る', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talkinq-tool-'));
    const env = { AUTOPILOT_REPO: 'o/r', AUTOPILOT_TALK_JOB: 'question', AUTOPILOT_TALK_REPLY_FILE: path.join(dir, 'r'), AUTOPILOT_RESULT_FILE: path.join(dir, 's'), AUTOPILOT_TALK_NOTE_FILE: path.join(dir, 'n') };
    const tools = createTalkTools(env);
    assert.ok(tools.list().some((x) => x.name === 'note'));
    assert.equal(tools.call('submit', { reply: { kind: 'request', request: '直す', fits: true } }).isError, true);
    assert.equal(tools.call('submit', { reply: { kind: 'maker', request: '聞く' } }).isError, true);
    assert.equal(tools.call('submit', { reply: ANSWER }).isError, false);
});

test('D15・D47: 分けた質問のめやすは、待っている質問の数と設定から出す。質問でない分は数えない', () => {
    const limits = { ...T.DEFAULT_TALK_LIMITS, baseMinutes: 20 };
    const t = T.takeReply(T.newTalk({ id: 't-1', text: 'x' }, { now: 0, waiting: 0, limits }), { no: 1, now: 1, reply: T.checkReply({ kind: 'split', parts: [
        { text: '直して', title: 'a', kind: 'small', fields: STORY }, { text: '何ページ', title: 'b', kind: 'answer' }, { text: 'どこにある', title: 'c', kind: 'answer' }] }).reply });
    const { children } = splitTalks(t, 1000, { waiting: 2, limits });
    assert.deepEqual(children.map((c) => c.inquiry && (c.inquiry.etaAt - 1000) / MIN), [undefined, 30, 35]);
});
