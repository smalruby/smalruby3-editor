'use strict';
// 行き先は分かるが、先に聞くこと（ask）がある話（#6232・H12・H17）: 答えるまで小さなタスク・定期タスクを作れない
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = require('../src/talk');
const M = require('../src/monitor-talk');
const P = require('../src/talk-public');
const K = require('../src/talk-task');
const IO = require('../src/talk-io');
const { makeTalk } = require('../src/talk-make');
const { openTaskPage } = require('../src/talk-task-io');

const NOW = Date.parse('2027-01-02T00:00:00Z');
const ASK = '「ここ」は、どのページのどの部分のことですか';
const WORDS = 'ここはレッスンへのリンクにして、実際に試せるようにしたい';
const STORY = { who: '生徒', when: '授業', what: 'リンクを押す', joy: '試せる' };
const KINDS = {
    small: { kind: 'small', title: 'リンクにする', fields: STORY, ask: ASK },
    bug: { kind: 'small', form: 'bug', title: '動かない', fields: { screen: '設定', act: '押す', happens: '動かない', want: '動く' }, ask: 'どのブラウザですか' },
    task: { kind: 'task', title: '数える', fields: { from: '2027-01-08 17:00', every: '毎週金曜', what: '数える' }, ask: ASK },
    epic: { kind: 'epic', title: '作り直す', fields: STORY, ask: ASK },
};
const without = (r) => ({ ...r, ask: null });

function setup() {
    const clock = { now: NOW };
    const state = { running: new Map(), board: { items: [] }, talkStore: IO.createTalkStore({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'talk-ask-')) }) };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, assignee: 'me', now: () => clock.now, settings: {} };
    const ctx = { cfg, state, log() {} };
    const get = (id) => state.talkStore.get(id);
    const post = (op, body) => IO.talkOnce(ctx, op, body);
    const press = (op, id, more) => post(op, { id, rev: T.revOf(get(id)), ...more });
    const reply = (id, raw) => {
        const { errors, reply: r } = T.checkReply(raw);
        assert.deepEqual(errors, []);
        return state.talkStore.put(T.takeReply(get(id), { no: get(id).try, reply: r, now: clock.now, searched: true }));
    };
    const say = (raw, text = WORDS) => reply(post('add', { text }).body.talk.id, raw).id;
    const wrote = [];
    const io = { check: async () => [], botToken: async () => 'tok', createIssue: async (_r, x) => { wrote.push(x); return 70; }, addIssue: async () => 'i', applyIntents: async () => {}, addAssignees: async () => {}, editLabels: async () => {} };
    /** 見えている文のまま、受け口へ直接頼む */
    const make = (id) => { const d = IO.publicOf(get(id), cfg, state); return makeTalk(ctx, { id, rev: T.revOf(get(id)), title: d.title, text: d.body }, io); };
    const task = (id) => { const d = K.talkTaskPublic(get(id)); return openTaskPage(ctx, { id, rev: T.revOf(get(id)), title: d.title, text: d.body }, io); };
    const view = (id) => IO.talkView(get(id), cfg, false, state);
    return { clock, state, cfg, get, post, press, reply, say, make, task, view, wrote };
}

test('小さなタスク・不具合・定期タスクは、欄が全部そろっていても、答えるまで作れない。受け口も同じわけで断る', async () => {
    for (const [name, call] of [['small', 'make'], ['bug', 'make'], ['task', 'task']]) {
        const s = setup();
        const id = s.say(KINDS[name]);
        const mk = name === 'task' ? K.talkTaskMake(s.get(id), NOW) : P.talkMake(s.get(id));
        assert.deepEqual([mk.ok, /答える/.test(mk.why), M.talkReady(s.get(id)).ok], [false, true, false], name);
        const r = await s[call](id);
        assert.deepEqual([r.status, r.body.message.includes(mk.why), s.wrote.length, s.get(id).opening], [400, true, 0, undefined], name);
        assert.equal(s.press('answer', id, { text: 'トップの「はじめる」です' }).status, 200, name);
        const t = s.get(id);
        assert.deepEqual([t.state, t.reply, t.try, t.etaAt], ['reading', null, 2, NOW + 10 * 60_000], name);
        s.reply(id, without(KINDS[name]));
        assert.ok(!JSON.stringify(IO.publicOf(s.get(id), s.cfg, s.state)).includes('はじめる'), 'D52: 答えの言葉は公開しない');
        assert.equal((await s[call](id)).status, 200, name);
    }
});

test('定期タスクの予定が読めないときも、先に聞いていることのわけを出す', () => {
    const s = setup();
    const id = s.say({ ...KINDS.task, fields: { ...KINDS.task.fields, every: '隔週' } });
    assert.match(K.talkTaskMake(s.get(id), NOW).why, /答える/);
});

test('EPIC は、答えなくても作れる。答えることもできる', async () => {
    const s = setup();
    const id = s.say(KINDS.epic);
    assert.equal(M.talkAsk(s.get(id)), ASK);
    assert.equal(P.talkMake(s.get(id)).ok, true);
    const other = s.say(KINDS.epic);
    assert.equal(s.press('answer', other, { text: 'トップ' }).status, 200);
    assert.equal((await s.make(id)).status, 200);
});

test('［#N に足す］は、答えていなくても止めない（D75）', () => {
    const s = setup();
    const t = { ...s.get(s.say(KINDS.small)), near: [{ issue: 5, can: true }] };
    assert.deepEqual(P.talkAdds(t), [{ issue: 5, ok: true, why: '' }]);
});

test('行き先を替えてから答えても、もう一度読んだあとに、選んだ行き先と書いた欄が残る', () => {
    for (const to of ['epic', 'bug', 'task']) {
        const s = setup();
        const id = s.say(KINDS.small);
        s.post('draft', { id, fields: { who: '先生' } });
        assert.equal(s.press('pick', id, { to }).status, 200);
        assert.equal(M.talkAsk(s.get(id)), ASK, '替えても、聞いていることは残る');
        assert.equal(s.press('answer', id, { text: 'トップ' }).status, 200);
        assert.equal(T.waitingCount(s.state.talkStore.list()), 1, 'AI が読む番になる');
        const t = s.reply(id, without(KINDS.small));
        assert.deepEqual([t.state, M.talkPlaceKey(M.talkPlace(t)), M.talkPlace(t).by, t.fields.who], ['read', to, 'human', '先生']);
    }
});

test('読み直した AI が、選んだ行き先では autopilot にできないと見たら、選びを戻して AI の見立てを見せる', () => {
    const s = setup();
    const id = s.say(KINDS.epic);
    s.press('pick', id, { to: 'small' });
    s.press('answer', id, { text: '本番の数です' });
    const t = s.reply(id, { kind: 'host', cannot: '本番のデータは見られない' });
    assert.deepEqual([M.talkPlace(t).kind, Boolean(t.paste)], ['host', true]);
});

test('「何のことですか」から小さなタスクに替えたときも、聞いたことは残り、答えるまで作れない', () => {
    const s = setup();
    const id = s.say({ kind: 'which', ask: ASK });
    s.press('pick', id, { to: 'small' });
    s.post('draft', { id, fields: STORY });
    assert.equal(P.talkMake(s.get(id)).ok, false);
    assert.equal(s.press('answer', id, { text: 'トップ' }).status, 200);
    assert.equal(P.talkMake(s.reply(id, without(KINDS.small))).ok, true);
});

test('ホストに相談に替えると聞かない（D73）。戻すと、また聞く', () => {
    const s = setup();
    const id = s.say(KINDS.small);
    s.press('pick', id, { to: 'host' });
    assert.equal(M.talkAsk(s.get(id)), '');
    assert.equal(s.press('answer', id, { text: 'x' }).status, 400);
    assert.equal(s.press('handed', id).status, 200);
});

test('案・分けた形を出しているときの ask には、答える欄を出さず、選んだあとも止めない', () => {
    const s = setup();
    const id = s.say({ kind: 'vague', ask: 'どれが近いですか', options: [{ title: 'a', kind: 'small', what: 'b' }, { title: 'c', kind: 'epic', what: 'd' }] });
    assert.equal(s.press('answer', id, { text: 'x' }).status, 400);
    s.press('choose', id, { n: 0 });
    s.post('draft', { id, fields: STORY });
    assert.equal(P.talkMake(s.get(id)).ok, true);
});

test('もう一度読んだ AI がまた聞いたら、また答えるまで作れない。答える前に頼んだ返事は使わない', () => {
    const s = setup();
    const id = s.say(KINDS.small);
    s.press('answer', id, { text: 'トップ' });
    const cur = s.get(id);
    assert.equal(T.takeReply(cur, { no: 1, reply: T.checkReply(without(KINDS.small)).reply, now: NOW }), cur);
    const t = s.reply(id, { ...KINDS.small, ask: 'どのボタンですか' });
    assert.deepEqual([M.talkAsk(t), P.talkMake(t).ok], ['どのボタンですか', false]);
});

test('先に聞いてから案: 聞いているあいだは案を頼めない。前に頼んだ案は、答えると使わない', () => {
    const s = setup();
    const id = s.say({ ...KINDS.small, first: true });
    const r = s.press('propose', id);
    assert.deepEqual([r.status, /答える/.test(r.body.message)], [400, true]);
    assert.match(P.talkMake(s.get(id)).why, /答える/);
    s.state.talkStore.put({ ...s.get(id), proposed: 1, proposal: { state: 'reading', try: 1, since: 1, askedAt: NOW, etaAt: NOW + 1, error: null } });
    s.press('answer', id, { text: 'トップ' });
    assert.equal(s.get(id).proposal, null);
    s.reply(id, { ...without(KINDS.small), first: true });
    assert.equal(s.press('propose', id).status, 200);
});

test('聞かれているあいだに、言い直す・やめるができる。起動し直しても、答えられる', () => {
    for (const op of ['close', 'stop']) { const s = setup(); assert.equal(s.press(op, s.say(KINDS.small)).status, 200); }
    const s = setup();
    const t = JSON.parse(JSON.stringify(s.get(s.say(KINDS.small))));
    assert.equal(M.talkAsk(t), ASK);
});

test('分けたものの 1 つに答えて読み直しているあいだも、一覧を返せる', () => {
    const s = setup();
    const part = (o) => ({ text: WORDS, title: 'x', kind: 'small', fields: STORY, ...o });
    const id = s.say({ kind: 'split', parts: [part({ ask: ASK }), part()] });
    const [a, b] = s.press('split', id).body.talks.map((x) => x.id);
    assert.equal(P.talkMake(s.get(a)).ok, false);
    assert.equal(s.press('answer', a, { text: 'トップ' }).status, 200);
    for (const x of [a, b, id]) assert.equal(s.view(x).family.length, 2);
    assert.equal(s.view(s.reply(a, without(KINDS.small)).id).split.whole, WORDS);
});

test('作業机の行に、聞いていることが出る。答えると AI の番になる', () => {
    for (const name of Object.keys(KINDS)) {
        const s = setup();
        const id = s.say(KINDS[name]);
        assert.ok(M.talkDeskRow(s.view(id)).now.includes(KINDS[name].ask), name);
        s.press('answer', id, { text: 'トップ' });
        assert.equal(M.talkDeskRow(s.view(id)), null);
    }
});

test('分けたもののうち、あとでする分に答えて読み直しているあいだは、「順番を待ちません」と言わない', () => {
    const s = setup();
    const part = (o) => ({ text: WORDS, title: 'x', kind: 'small', fields: STORY, ...o });
    const id = s.say({ kind: 'split', parts: [part(), part({ after: 1, ask: ASK })] });
    const b = s.press('split', id).body.talks[1].id;
    s.press('answer', b, { text: 'トップ' });
    assert.match(s.view(b).afterNote, /1 つめのあとで.*種類が決まる/);
    assert.match(s.view(s.reply(b, without(KINDS.small)).id).afterNote, /先に 1 つめを GitHub に出すと/);
});

test('答えたあとにもう一度分かれても、順番は失われず、分けたものへ行ける', () => {
    const s = setup();
    const part = (o) => ({ text: WORDS, title: 'x', kind: 'small', fields: STORY, ...o });
    const id = s.say({ kind: 'split', parts: [part(), part({ after: 1, ask: ASK })] });
    const [a, b] = s.press('split', id).body.talks.map((x) => x.id);
    s.press('answer', b, { text: 'トップと一覧' });
    s.reply(b, { kind: 'split', parts: [part(), part({ after: 1 })] });
    const [c, d] = s.press('split', b).body.talks.map((x) => x.id);
    assert.deepEqual(s.view(b).family.map((x) => x.id), [c, d], '分けた先を開ける');
    assert.deepEqual(s.view(id).family.map((x) => x.id), [a, b]);
    s.state.talkStore.put({ ...s.get(a), made: { issue: 70, kind: 'small' } });
    assert.equal(s.view(c).afterIssue, 70, 'はじめに分けたときの順番を引きつぐ');
    assert.match(s.view(d).afterNote, /先に 1 つめを GitHub に出すと/, '自分の順番があれば、そちら');
});
