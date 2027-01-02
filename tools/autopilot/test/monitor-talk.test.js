'use strict';
/** monitor-talk.test.js — 「新しいアイデアを話す」の行き先・替える先・欄・そろったかの判断（#6133・EPIC #6013 の H2・H12・I1）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const M = require('../src/monitor-talk');
const T = require('../src/talk');

const LIMITS = T.talkLimits({});
const ctx = { now: 1000, waiting: 0, limits: LIMITS };
const STORY = { who: '先生', when: '授業の終わり', what: '一覧を見る', joy: '止まった人が分かる' };
const FULL = { epic: STORY, small: STORY, task: { from: '1/8', every: '毎週金曜', what: '数える' } };
/** AI が読み終えたもの */
const read = (r, o = {}) => {
    const makes = T.MAKE_KINDS.includes(r.kind);
    const c = T.checkReply({ ...(makes ? { title: '題', fields: r.form === 'bug' ? { screen: '設定', act: '押す', happens: '動かない', want: '動く' } : FULL[r.kind] } : {}), ...r });
    assert.deepEqual(c.errors, []);
    return { ...T.takeReply(T.newTalk({ id: 't-1', text: o.text || '言葉' }, ctx), { no: 1, reply: c.reply, now: 2000 }), ...o };
};
const keys = (t) => M.talkChoices(t).map((c) => c.key);
const pick = (t, to) => T.pickPlace(t, to, 3000);

test('欄の名前は、AI の返事の形（talk.js の FIELDS）と同じ', () => {
    for (const [kind, form, name] of [['epic', 'story', 'story'], ['small', 'bug', 'bug'], ['task', null, 'task']]) {
        assert.deepEqual(M.talkFieldDefs(kind, form).map((d) => d[0]), T.FIELDS[name]);
    }
    assert.deepEqual(M.talkFieldDefs('host', null), []);
});

test('D31・D72: どの行き先からも、いまの先のほかの全部に替えられる。「答える」「いまの作業に送る」も選べる', () => {
    const cases = {
        epic: [{ kind: 'epic' }, ['small', 'bug', 'task', 'answer', 'send', 'host']],
        small: [{ kind: 'small' }, ['epic', 'bug', 'task', 'answer', 'send', 'host']],
        bug: [{ kind: 'small', form: 'bug' }, ['epic', 'small', 'task', 'answer', 'send', 'host']],
        task: [{ kind: 'task' }, ['epic', 'small', 'bug', 'answer', 'send', 'host']],
        answer: [{ kind: 'answer' }, ['epic', 'small', 'bug', 'task', 'send', 'host']],
        send: [{ kind: 'send', targets: [5] }, ['epic', 'small', 'bug', 'task', 'answer', 'host']],
        host: [{ kind: 'host' }, ['epic', 'small', 'bug', 'task', 'answer', 'send']],
        unsure: [{ kind: 'unsure' }, ['epic', 'small', 'bug', 'task', 'answer', 'send']],
        which: [{ kind: 'which', ask: 'どの画面ですか' }, ['epic', 'small', 'bug', 'task', 'answer', 'send', 'host']],
        vague: [{ kind: 'vague', options: [1, 2].map((n) => ({ title: `案${n}`, kind: 'small', what: 'x' })) }, ['epic', 'small', 'bug', 'task', 'answer', 'send', 'host']],
        split: [{ kind: 'split', parts: [1, 2].map((n) => ({ text: `頼み${n}`, title: 'x', kind: 'small' })) }, ['epic', 'small', 'bug', 'task', 'answer', 'send', 'host']],
    };
    for (const [name, [r, want]] of Object.entries(cases)) {
        const t = read(r);
        assert.deepEqual(keys(t), want, name);
        for (const c of M.talkChoices(t)) {
            assert.ok(c.ok, name);
            const moved = pick(t, c.key);
            assert.equal(M.talkPlaceKey(M.talkPlace(moved)), c.key, `${name} → ${c.key}`);
        }
        assert.ok(M.talkPlaceWords(M.talkPlace(t)).label && M.talkPlaceWords(M.talkPlace(t)).note, name);
    }
});

test('D1・D50: autopilot でできないと見たものは、小さなタスクと定期タスクには替えられず、理由が出る。作らない行き先は止めない。替えたあとも同じ', () => {
    for (const t of [read({ kind: 'host', cannot: '本番のデータは見られない' }), pick(read({ kind: 'host', cannot: '本番のデータは見られない' }), 'epic'), read({ kind: 'epic', cannot: '本番のデータは見られない' })]) {
        for (const c of M.talkChoices(t)) {
            const ok = !['small', 'bug', 'task'].includes(c.key);
            assert.equal(c.ok, ok, c.key);
            if (!ok) { assert.match(c.why, /本番のデータは見られない/); assert.equal(pick(t, c.key), null); }
        }
    }
});

test('D41: 迷ったら、2 番めの候補が先頭に並ぶ。「いまの作業に送る」も同じで、何と迷ったかが出る', () => {
    assert.equal(keys(read({ kind: 'epic', second: 'task' }))[0], 'task');
    assert.equal(keys(read({ kind: 'epic', second: 'small', form: 'bug' }))[0], 'bug');
    assert.equal(M.talkDoubt(read({ kind: 'epic' })), '');
    const t = read({ kind: 'epic', second: 'send' });
    assert.equal(keys(t)[0], 'send');
    assert.match(M.talkDoubt(t), /いまの作業に送る/);
    // 人間が選んだあとは、もう迷いではない
    assert.equal(M.talkDoubt(pick(t, 'small')), '');
});

test('D6・D40・D51: 替えると同じ名前の欄は引きつぎ、残りは「教えてください」。人間の書いた欄は変わらない', () => {
    let t = T.writeFields(read({ kind: 'epic' }), { what: '人間が直した' });
    t = pick(t, 'task');
    assert.deepEqual(M.talkFields(t).map((f) => [f.name, f.value, f.missing]), [['from', '', true], ['every', '', true], ['what', '人間が直した', false]]);
    // EPIC と小さなタスクの行き来では、不具合の形を保つ
    assert.equal(M.talkPlace(pick(read({ kind: 'small', form: 'bug' }), 'epic')).form, 'bug');
    // 「まだ分からない」は EPIC だけ。替えるとまた「教えてください」になり、戻しても残らない
    const u = T.setUnknown(T.writeFields(read({ kind: 'epic' }), { joy: ' ' }), 'joy');
    assert.deepEqual([M.talkReady(u).ok, M.talkFields(u)[3].unknown], [true, true]);
    const small = pick(u, 'small');
    assert.deepEqual([M.talkReady(small).ok, M.talkFields(small)[3].missing], [false, true]);
    assert.equal(M.talkFields(pick(small, 'epic'))[3].missing, true);
    assert.equal(T.setUnknown(small, 'joy'), null, '小さなタスクでは選べない');
    assert.equal(T.setUnknown(read({ kind: 'epic' }), 'who'), null, '書いてある欄では選べない');
    assert.equal(T.setUnknown(read({ kind: 'epic' }), 'from'), null, '無い欄');
    // 言葉を書くと「まだ分からない」は消える
    const wrote = T.writeFields(u, { joy: 'うれしい' });
    assert.deepEqual([M.talkFields(wrote)[3].unknown, M.talkFields(T.writeFields(wrote, { joy: '' }))[3].missing], [false, true]);
});

test('D2・H12: 全部そろうまで作れない。組み合わせの表', () => {
    const empty = (t, ...names) => T.writeFields(t, Object.fromEntries(names.map((n) => [n, ''])));
    const rows = [
        // 行き先, 空の欄, 分からないとした欄, 作ってよいか, 足りない欄
        [{ kind: 'epic' }, [], [], true, []],
        [{ kind: 'epic' }, ['joy'], [], false, ['うれしいこと']],
        [{ kind: 'epic' }, ['who', 'joy'], ['joy'], false, ['だれが']],
        [{ kind: 'epic' }, ['who', 'when', 'what', 'joy'], ['who', 'when', 'what', 'joy'], true, []],
        [{ kind: 'small' }, [], [], true, []],
        [{ kind: 'small' }, ['who', 'when', 'what', 'joy'], [], false, ['だれが', 'いつ', '何をする', 'うれしいこと']],
        [{ kind: 'small', form: 'bug' }, ['screen'], [], false, ['どの画面で']],
        [{ kind: 'task' }, ['every'], [], false, ['どんな間隔で']],
        [{ kind: 'task' }, [], [], true, []],
        [{ kind: 'host' }, [], [], false, []],
        [{ kind: 'answer' }, [], [], false, []],
    ];
    for (const [r, blank, unknown, ok, missing] of rows) {
        let t = blank.length ? empty(read(r), ...blank) : read(r);
        for (const n of unknown) t = T.setUnknown(t, n);
        const got = M.talkReady(t);
        assert.deepEqual([got.ok, got.missing], [ok, missing], JSON.stringify([r, blank, unknown]));
    }
    // 公開しない言葉の印が残る・終えた・まだ読んでいないものは、そろっていても作れない
    const secret = read({ kind: 'small', secret: [{ words: '〇〇中学校', why: '学校の名前' }] });
    assert.deepEqual([M.talkReady(secret).ok, M.talkReady(secret).marks], [false, 1]);
    assert.equal(M.talkReady(T.endTalk(read({ kind: 'epic' }), 'stopped', 9)).ok, false);
    assert.equal(M.talkReady(T.newTalk({ id: 't', text: 'x' }, ctx)).ok, false);
});

test('D81: 読み終わる前に人間が選ぶと、欄が全部「教えてください」で始まり、あとから来た返事は使わない', () => {
    const t = pick(T.newTalk({ id: 't-1', text: 'x' }, ctx), 'small');
    assert.deepEqual(M.talkFields(t).map((f) => f.missing), [true, true, true, true]);
    assert.equal(T.talkPhase(t, 9e12), 'read', 'めやすを過ぎても、読めていないとは出さない');
    assert.equal(T.takeReply(t, { no: 1, reply: { kind: 'epic' }, now: 1 }), t);
    assert.equal(T.askAgain(t, { ...ctx, now: 9e12 }), null);
});

test('D43: 替えた先を、話したことと一緒にためる。同じ先・終えたもの・知らない先は受けない', () => {
    const t = pick(pick(read({ kind: 'epic' }), 'bug'), 'task');
    assert.deepEqual(t.moves.map((m) => [m.from, m.to, m.at]), [['epic', 'bug', 3000], ['bug', 'task', 3000]]);
    for (const to of ['task', 'x', undefined, '__proto__']) assert.equal(pick(t, to), null, String(to));
    assert.equal(pick(T.endTalk(t, 'closed', 1), 'epic'), null);
});

test('D64: 押すたびに rev が進む。書いているだけでは進まない', () => {
    const t = read({ kind: 'epic' });
    assert.ok(t.rev > T.newTalk({ id: 't', text: 'x' }, ctx).rev, '返事が来ると進む');
    assert.equal(T.writeFields(t, { who: 'x' }).rev, t.rev);
    assert.equal(pick(t, 'small').rev, t.rev + 1);
    assert.equal(T.endTalk(t, 'stopped', 1).rev, t.rev + 1);
    assert.equal(T.setUnknown(T.writeFields(t, { joy: '' }), 'joy').rev, t.rev + 1);
});

test('書いた欄の形: 知らない欄・長すぎる文・文でないもの・終えたものは受けない', () => {
    const t = read({ kind: 'epic' });
    for (const bad of [{ x: 'a' }, { who: 1 }, { who: 'a'.repeat(T.TEXT_MAX + 1) }, null, [], {}]) assert.equal(T.writeFields(t, bad), null, JSON.stringify(bad && Object.keys(bad)));
    assert.equal(T.writeFields(T.endTalk(t, 'stopped', 1), { who: 'a' }), null);
});

test('作業机の行: めやすを過ぎたものと、読み終わったものだけ。読んでいる途中と終えたものは出さない', () => {
    const at = (t, phase) => ({ ...t, phase });
    const row = (t) => M.talkDeskRow(t);
    assert.equal(row(at(T.newTalk({ id: 't', text: 'x' }, ctx), 'reading')), null);
    assert.equal(row(at(T.endTalk(read({ kind: 'epic' }), 'stopped', 1), 'stopped')), null);
    const late = row(at(T.newTalk({ id: 't', text: '題名が隠れる' }, ctx), 'late'));
    assert.match(late.now, /まだ読み終わっていません/);
    assert.ok(late.late);
    assert.equal(late.title, '題名が隠れる');
    const asked = row(at(T.writeFields(read({ kind: 'epic' }), { joy: '' }), 'read'));
    assert.match(asked.now, /EPIC（大きいこと）.*教えてほしいこと 1 つ/);
    assert.match(row(at(read({ kind: 'small' }), 'read')).now, /小さなタスク.*そろ/);
    assert.match(row(at(read({ kind: 'which', ask: 'どの画面ですか' }), 'read')).now, /どの画面ですか/);
    assert.equal(row(at(read({ kind: 'epic' }, { text: '' }), 'read')).title, '（画像だけ）');
});

test('探す: 言葉・題・欄・番号で当たる。済んだもの・やめたものも出る。新しい順', () => {
    const a = { ...read({ kind: 'epic' }, { text: 'ヒントの ＡＢＣ が見えない' }), id: 't-a', at: 1 };
    const b = { ...T.endTalk(read({ kind: 'small' }, { text: '別の話' }), 'stopped', 1), id: 't-b', at: 2, issue: 6013 };
    const ids = (q) => M.talkSearch([a, b], q).map((t) => t.id);
    assert.deepEqual(ids(''), ['t-b', 't-a']);
    assert.deepEqual(ids('abc'), ['t-a']);
    assert.deepEqual(ids('#6013'), ['t-b']);
    assert.deepEqual(ids('別 一覧'), ['t-b'], '空白で区切ると、全部に当たるもの');
    assert.deepEqual(ids('無い'), []);
});

test('めやすの時刻は、今日なら時刻だけ、ほかの日なら日も出す', () => {
    const now = new Date(2027, 0, 2, 23, 55).getTime();
    assert.equal(M.talkClock(new Date(2027, 0, 2, 9, 5).getTime(), now), '9:05');
    assert.equal(M.talkClock(new Date(2027, 0, 3, 0, 5).getTime(), now), '1/3 0:05');
});

test('書く前の説明: 6 つの行き先。質問はここで答え、作業への返事はその作業に届く', () => {
    const places = M.talkIntro();
    assert.equal(places.length, 6);
    const to = (title) => places.find((p) => p.title === title).to;
    assert.deepEqual([to('質問'), to('作業への返事')], ['ここで答える', 'その作業に届く']);
});

test('ブラウザに埋め込む関数は、モジュールの外を参照しない', () => {
    const c = vm.createContext({ t: { ...read({ kind: 'epic', second: 'send' }), phase: 'read' } });
    vm.runInContext(M.TALK_CLIENT_FNS.map(String).join('\n'), c);
    assert.ok(M.TALK_CLIENT_FNS.length > 10);
    const call = { talkFieldDefs: "talkFieldDefs('task', null)", talkIntro: 'talkIntro()', talkClock: 'talkClock(1, 2)', talkSearch: "talkSearch([t], 'x')" };
    for (const fn of M.TALK_CLIENT_FNS) {
        const arg = /^talkPlace(Key|Words)$/.test(fn.name) ? 'talkPlace(t)' : 't';
        assert.doesNotThrow(() => vm.runInContext(call[fn.name] || `${fn.name}(${arg})`, c), fn.name);
    }
});
