'use strict';
// 形の決まっていない話（#6140・H17）: 何のことかを先に聞く・案から選ぶ・分ける
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const T = require('../src/talk');
const M = require('../src/monitor-talk');
const P = require('../src/talk-public');
const IO = require('../src/talk-io');
const { parseAfterIssues } = require('../src/phases');

const PNG = Buffer.from('89504e470d0a1a0a0001', 'hex');
const limits = T.talkLimits({});
const OPTIONS = [{ title: '題と説明を直す', kind: 'small', what: '検索の結果に出る題を直す' }, { title: '月に 1 つ足す', kind: 'task', what: 'ページを足す' }, { title: '作り直す', kind: 'epic', what: '全体を見直す' }];

function setup() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk-shape-'));
    const clock = { now: 1000 };
    const state = { running: new Map(), board: { items: [] }, talkStore: IO.createTalkStore({ dir }) };
    const cfg = { repo: 'o/r', now: () => clock.now, settings: {} };
    const post = (op, body) => IO.talkOnce({ cfg, state, log() {} }, op, body);
    const get = (id) => state.talkStore.get(id);
    /** 話して、AI が返したところまで */
    const say = (text, reply, o = {}) => {
        const { id } = post('add', { text, images: o.images }).body.talk;
        return answer(id, reply, o);
    };
    const answer = (id, raw, o = {}) => {
        const { errors, reply } = T.checkReply(raw);
        assert.deepEqual(errors, []);
        const t = get(id);
        return state.talkStore.put(T.takeReply(t, { no: o.no || t.try, reply, now: clock.now, searched: o.searched === undefined ? true : o.searched }));
    };
    const press = (op, id, more) => post(op, { id, rev: T.revOf(get(id)), ...more });
    return { dir, clock, state, cfg, post, press, get, say, answer };
}
const story = (o = {}) => ({ kind: 'small', title: '直す', fields: { who: '先生', when: '授業', what: '見る', joy: '分かる' }, ...o });
const WHICH = { kind: 'which', ask: 'どの画面のことですか', secret: [{ words: '青空台中学校', why: '学校の名前' }] };

test('D37: 「何のことですか」に答えると、AI がもう一度読む。答えと画像は残り、印も消えない', () => {
    const s = setup();
    const { id } = s.say('これは必要？ 青空台中学校で聞かれた', WHICH);
    s.clock.now += 60_000;
    const r = s.press('answer', id, { text: 'レッスンの一覧です', images: [{ data: PNG.toString('base64') }] });
    assert.equal(r.status, 200);
    const t = s.get(id);
    assert.deepEqual([t.state, t.reply, t.try, t.etaAt], ['reading', null, 2, s.clock.now + 10 * 60_000]);
    assert.deepEqual(t.answers.map((a) => [a.ask, a.text, a.images]), [['どの画面のことですか', 'レッスンの一覧です', [1]]]);
    assert.ok(fs.existsSync(path.join(s.dir, id, '1.png')));
    s.answer(id, story());
    assert.deepEqual(s.get(id).marks.map((m) => [m.words, m.state]), [['青空台中学校', 'open']]);
    // D52: 公開するのは、はじめの言葉だけ
    assert.ok(!P.talkPublic({ ...s.get(id), imageBase: '' }).body.includes('レッスンの一覧'));
});

test('D37・D81: 答えたあとに、答える前に頼んだ分の返事が来ても使わない', () => {
    const s = setup();
    const { id } = s.post('add', { text: 'これは？' }).body.talk;
    s.clock.now += 11 * 60_000;
    s.press('again', id);
    s.answer(id, WHICH, { no: 1 });
    s.press('answer', id, { text: '一覧' });
    const late = T.takeReply(s.get(id), { no: 2, reply: T.checkReply(WHICH).reply, now: s.clock.now });
    assert.equal(late, s.get(id));
    assert.equal(s.answer(id, story()).reply.kind, 'small');
});

test('D51: 何のことか聞いているあいだも、替える・やめるはできる。空の答え・ホストに相談に替えたあとの答えは受けない', () => {
    const s = setup();
    const { id } = s.say('これは？', WHICH);
    assert.equal(s.press('answer', id, { text: ' ' }).status, 400);
    assert.equal(s.press('answer', id, { text: 'x', images: [{ data: 'bm8=' }] }).status, 400);
    assert.equal(s.press('pick', id, { to: 'host' }).status, 200);
    assert.equal(s.press('answer', id, { text: '一覧' }).status, 400);
    assert.equal(s.press('pick', id, { to: 'which' }).status, 200, 'AI の見立てに戻せる');
    assert.equal(M.talkPlace(s.get(id)).kind, 'which');
    assert.equal(s.press('stop', id).status, 200);
});

test('D79: 答えは、ホストに貼る文に入る。AI の聞いた文は、参考の側に置く', () => {
    const s = setup();
    const { id } = s.say('これを調べて', WHICH);
    s.press('answer', id, { text: '先週の数です' });
    const { paste } = s.answer(id, { kind: 'host', found: ['docs にある'] });
    const [human, ai] = paste.split('ここから下は');
    assert.ok(human.includes('先週の数です') && !human.includes('どの画面のことですか'));
    assert.ok(ai.includes('どの画面のことですか'));
});

test('D36: 案を選ぶと、その種類の欄を聞く。もとの言葉は残り、選んだ案は欄と題の案になる', () => {
    const s = setup();
    const { id } = s.say('もっと見つかるといいな', { kind: 'vague', options: OPTIONS });
    assert.equal(s.press('choose', id, { n: 3 }).status, 400);
    assert.equal(s.press('choose', id, { n: 0 }).status, 200);
    const t = s.get(id);
    assert.deepEqual([t.text, M.talkPlaceKey(M.talkPlace(t))], ['もっと見つかるといいな', 'small']);
    assert.deepEqual(M.talkFields(t).map((f) => [f.name, f.value, f.missing]), [['who', '', true], ['when', '', true], ['what', '検索の結果に出る題を直す', false], ['joy', '', true]]);
    assert.equal(P.talkPublic({ ...t, imageBase: '' }).title, 'feat: 題と説明を直す');
    // 替えても、欄の案は引きつぐ（D6）。案の一覧にも戻れる
    s.press('pick', id, { to: 'epic' });
    assert.equal(M.talkFields(s.get(id))[2].value, '検索の結果に出る題を直す');
    assert.equal(s.press('pick', id, { to: 'vague' }).status, 200);
    assert.equal(s.press('choose', id, { n: 1 }).status, 200);
    assert.deepEqual(M.talkFields(s.get(id)).map((f) => f.name), ['from', 'every', 'what']);
});

test('D36・D73: 案がどれも違えば、ホストに貼る文にできる。入るのは書いた言葉だけ', () => {
    const s = setup();
    const { id } = s.say('もっと楽しく', { kind: 'vague', options: OPTIONS });
    s.press('pick', id, { to: 'host' });
    const { paste } = s.get(id);
    assert.ok(paste.includes('もっと楽しく') && !paste.includes('題と説明を直す'));
});

const SPLIT = {
    kind: 'split', secret: [{ words: '青空台中学校', why: '学校の名前' }, { words: '山田', why: '人の名前' }], similar: [{ issue: 9, why: '同じ' }],
    parts: [
        { text: 'ヘルプを直して（山田）', title: 'ヘルプを直す', kind: 'small', fields: { who: '生徒', when: null, what: '読む', joy: null } },
        { text: '青空台中学校の先週の数を調べて', title: '先週の数', kind: 'host', found: ['docs/analytics にある'], plan: ['GA を見る'] },
        { text: 'そのあとで、リンクも入れて', title: 'リンクを入れる', kind: 'epic', after: 1 },
    ],
};
const WHOLE = 'ヘルプを直して（山田）。青空台中学校の先週の数を調べて。そのあとで、リンクも入れて';

test('D35: 分けると別のアイデアになり、公開される文には、その分だけが入る。もとの言葉はどれからも見える', () => {
    const s = setup();
    const { id } = s.say(WHOLE, SPLIT, { images: [{ data: PNG.toString('base64') }] });
    s.press('mark', id, { words: '山田' });
    const r = s.press('split', id);
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.talk.state, r.body.talk.result.kind, r.body.talks.length], ['done', 'split', 3]);
    const [a, b, c] = r.body.talks.map((x) => s.get(x.id));
    assert.deepEqual([a, b, c].map((t) => [t.state, M.talkPlace(t).kind, t.split.whole]), [['read', 'small', WHOLE], ['read', 'host', WHOLE], ['read', 'epic', WHOLE]]);
    for (const t of [a, c]) {
        const doc = P.talkPublic({ ...t, imageBase: '' });
        assert.ok(!/青空台|先週の数/.test(doc.title + doc.body), 'ホストに回した分が、ほかから公開されない');
    }
    assert.ok(b.paste.includes('docs/analytics にある') && !b.paste.includes('リンクも入れて'));
    // AI の分かった欄は入り、分からない欄だけ聞く
    assert.deepEqual(M.talkFields(a).map((f) => f.missing), [false, true, false, true]);
    // 印: 当たる分にだけ。「出してよい」も引きつぐ
    assert.deepEqual([a, b, c].map((t) => t.marks.map((m) => `${m.words}:${m.state}`)), [['山田:ok'], ['青空台中学校:open', '山田:ok'], ['山田:ok']]);
    // 画像はどれにもあり、どれも公開しない
    for (const t of [a, b, c]) assert.deepEqual([t.images.length, t.publish, fs.existsSync(path.join(s.dir, t.id, '1.png'))], [1, [], true]);
    assert.deepEqual(a.reply.similar.map((x) => x.issue), [9]);
});

test('D35: もとのもの・分けたものの片方をやめる・消す・作っても、もう片方はそのまま。順番は、できたものの番号で書く', () => {
    const s = setup();
    const { id } = s.say(WHOLE, SPLIT);
    const [a, b, c] = s.press('split', id).body.talks.map((x) => x.id);
    const view = (x) => IO.talkView(s.get(x), s.cfg, false, s.state);
    assert.deepEqual([view(c).afterIssue, /先に/.test(view(c).afterNote)], [null, true]);
    assert.ok(!/autopilot-after/.test(IO.publicOf(s.get(c), s.cfg, s.state).body));
    // 1 つめを作ると、3 つめの公開される文に順番が入る。画面が見せる文と同じ
    s.state.talkStore.put({ ...T.endTalk(s.get(a), 'done', 5), result: { issue: 71, kind: 'small' } });
    const doc = IO.publicOf(s.get(c), s.cfg, s.state).body;
    assert.deepEqual([view(c).afterIssue, parseAfterIssues(doc), doc], [71, [71], P.talkPublic(view(c)).body]);
    s.press('stop', b);
    assert.deepEqual(view(c).family.map((x) => x.state), ['済みました', 'やめました', '決めるのを待っています']);
    s.post('remove', { id });
    assert.equal(view(c).split.whole, WHOLE, 'もとを消しても、言葉の全部が見える');
    s.post('remove', { id: a });
    assert.deepEqual([view(c).afterIssue, view(c).family.length], [null, 2]);
    assert.match(view(c).afterNote, /もうありません/);
});

test('定期タスクになった 1 つめは待たない（閉じないので、ずっと始まらない）。やめた・ホストに渡したときも待たない', () => {
    const s = setup();
    const { id } = s.say(WHOLE, SPLIT);
    const [a, , c] = s.press('split', id).body.talks.map((x) => x.id);
    const base = s.get(a);
    for (const end of [{ state: 'done', result: { issue: 80, kind: 'task' } }, { state: 'stopped' }, { state: 'closed' }, { state: 'done', result: { kind: 'host' } }]) {
        s.state.talkStore.put({ ...base, ...end });
        const v = IO.talkView(s.get(c), s.cfg, false, s.state);
        assert.deepEqual([v.afterIssue, Boolean(v.afterNote)], [null, true], JSON.stringify(end));
    }
});

test('分けるのは 1 回だけ。分けない「1 つの EPIC にする」も選べ、分ける所にも戻れる', () => {
    const s = setup();
    const { id } = s.say(WHOLE, SPLIT);
    assert.equal(s.press('pick', id, { to: 'epic' }).status, 200);
    assert.ok(P.talkPublic({ ...s.get(id), imageBase: '' }).body.includes('先週の数を調べて'), '1 つにしたときは、言葉の全部');
    assert.equal(s.press('split', id).status, 400);
    assert.equal(s.press('pick', id, { to: 'split' }).status, 200);
    const { rev } = s.get(id);
    assert.equal(s.post('split', { id, rev }).status, 200);
    assert.equal(s.post('split', { id, rev }).status, 409);
    assert.equal(s.state.talkStore.list().length, 4);
});

test('分ける途中で書けなければ、何も増えず、もとのものが残る', () => {
    const s = setup();
    const { id } = s.say(WHOLE, SPLIT);
    const { put } = s.state.talkStore;
    s.state.talkStore.put = (t, b) => { if (t.split && t.split.n === 2) throw new Error('ENOSPC'); return put.call(s.state.talkStore, t, b); };
    assert.equal(s.press('split', id).status, 500);
    assert.deepEqual([s.state.talkStore.list().map((t) => t.id), s.get(id).state], [[id], 'read']);
});

test('分けたあとの親は、似たもの・作業机に出ない（分けたものが代わりに出る）', () => {
    const s = setup();
    const { id } = s.say(WHOLE, SPLIT);
    s.press('split', id);
    const other = s.say('ヘルプを直して', story({ similar: [{ talk: id, why: '同じ' }] }));
    assert.deepEqual(IO.talkView(other, s.cfg, false, s.state).near, []);
});

test('返事の形: 分けたものの中身（欄・分かったこと）も、ふつうの返事と同じ決まりで確かめる', () => {
    const bad = (part, re) => assert.match(T.checkReply({ kind: 'split', parts: [{ text: 'a', title: 'a', kind: 'small', ...part }, { text: 'b', title: 'b', kind: 'host' }] }).errors.join('\n'), re);
    bad({ fields: { where: 'x' } }, /parts\[0\].*where/);
    bad({ last: { who: 'host', what: 'x' } }, /parts\[0\].*last/);
    bad({ options: OPTIONS }, /parts\[0\]/);
    bad({ kind: 'which' }, /kind/);
});

test('D83: 分けた直後の「本件」には、分けたものを全部渡す。1 つでも渡せないものがあれば、どれも渡さない', () => {
    const s = setup();
    const { id } = s.say(WHOLE, { ...SPLIT, secret: [] });
    s.press('split', id);
    s.clock.now += 1;
    const me = s.get(s.post('add', { text: '本件、急ぎで' }).body.talk.id);
    assert.deepEqual(T.relatedTalks(me, s.state.talkStore.list()).map((x) => [x.id, x.because]), [1, 2, 3].map((n) => [`${id}-${n}`, 'just-before']));
    s.state.talkStore.put({ ...s.get(`${id}-2`), marks: [{ words: 'x', why: 'y', state: 'open' }] });
    assert.deepEqual(T.relatedTalks(me, s.state.talkStore.list()), []);
});

test('D32: 読まなかった外の人の番号は、どの分か書かれていなければ、分けたもの全部に引きつぐ', () => {
    const s = setup();
    const parts = SPLIT.parts.map((p, i) => (i === 0 ? { ...p, outside: [7] } : p));
    const { id } = s.say(WHOLE, { ...SPLIT, parts, outside: [7, 8] });
    const talks = s.press('split', id).body.talks.map((x) => s.get(x.id));
    assert.deepEqual(talks.map((t) => t.reply.outside), [[7, 8], [8], [8]]);
    assert.match(talks[1].paste, /#8/);
});

test('返事の形: 分けたものの種類は、中身でも同じ', () => {
    const nested = { kind: 'split', parts: [{ text: 'a', title: 'a', kind: 'host', reply: story({ kind: 'epic' }) }, { text: 'b', title: 'b', kind: 'host' }] };
    const r = T.checkReply(nested);
    assert.ok(r.errors.length || r.reply.parts.every((p) => p.reply.kind === p.kind));
});
