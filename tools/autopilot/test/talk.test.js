'use strict';
// 話したこと（言葉・画像・AI の返事・様子）の判断（#6130・EPIC #6013 の H2・I2）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../src/talk');

const MIN = 60_000;
const SORTING = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'parts', 'talk-sorting.md'), 'utf8');
const LIMITS = T.talkLimits({});
const talk = (o = {}, c = {}) => T.newTalk({ id: 't1', text: '題名が隠れる', ...o }, { now: 0, waiting: 0, limits: LIMITS, ...c });
const STORY = { who: '先生', when: null, what: '見る', joy: null };
const reply = (o = {}) => ({ kind: 'epic', title: '題', fields: STORY, ...o });
const ok = (o) => { const r = T.checkReply(o); assert.deepEqual(r.errors, []); return r.reply; };
const bad = (o, re) => assert.match(T.checkReply(o).errors.join('\n'), re);

test('めやす: 10 分 ＋ 待っているもの 1 つにつき 5 分、長くて 60 分。設定で変えられ、おかしな値は既定に戻す（D15・D82）', () => {
    assert.deepEqual([0, 1, 2, 10, 11, 100].map((n) => T.etaMinutes(n, LIMITS)), [10, 15, 20, 60, 60, 60]);
    assert.equal(T.etaMinutes(3, T.talkLimits({ talk: { baseMinutes: 1, perWaitingMinutes: 2, maxMinutes: 5 } })), 5);
    assert.deepEqual(T.talkLimits({ talk: { baseMinutes: 'x', perWaitingMinutes: -1, maxMinutes: 0, maxWorkers: 0 } }), LIMITS);
});

test('めやすは渡したときに決め、あとで待ちが減っても増えても変えない。数えるのは返事を待っているものだけ', () => {
    const a = talk({ id: 'a' });
    const b = T.newTalk({ id: 'b', text: 'x' }, { now: 0, waiting: T.waitingCount([a]), limits: LIMITS });
    assert.equal(b.etaAt, 15 * MIN);
    const done = T.takeReply(a, { no: 1, reply: reply(), now: 1 });
    assert.equal(T.waitingCount([done, b]), 1);
    assert.equal(b.etaAt, 15 * MIN);
});

test('めやす: 読めなかったもの・人間が行き先を選んだものは、返事が来ないので待ちに数えない（D82）', () => {
    const failed = T.failTry(talk({ id: 'f' }), { no: 1, error: 'x' });
    const picked = { ...talk({ id: 'p' }), picked: { kind: 'small', at: 1 } };
    assert.equal(T.waitingCount([failed, picked, talk({ id: 'a' })]), 1);
});

test('置き場の表: 話したこと 1 件の欄が、docs/autopilot/talk.md の「だれが書き・だれが読み・いつ変わるか」に全部ある', () => {
    const doc = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'autopilot', 'talk.md'), 'utf8');
    const rows = doc.split('\n| 欄 |')[1].split('\n\n')[0].split('\n').slice(2);
    const named = new Set(rows.flatMap((r) => [...r.split('|')[1].matchAll(/`(\w+)`/g)].map((m) => m[1])));
    assert.deepEqual(Object.keys(talk()).filter((k) => !named.has(k)), []);
});

test('様子: ちょうどの時刻はまだ過ぎていない。過ぎたら late。返事が来れば read に戻る（D9・D15）', () => {
    const t = talk();
    assert.equal(T.talkPhase(t, 10 * MIN), 'reading');
    assert.equal(T.talkPhase(t, 10 * MIN + 1), 'late');
    assert.equal(T.talkPhase(T.takeReply(t, { no: 1, reply: reply(), now: 20 * MIN }), 30 * MIN), 'read');
});

test('様子: 読めなかったら、めやすの前でも late（待っても返事は来ない）', () => {
    const t = T.failTry(talk(), { no: 1, error: '時間切れ' });
    assert.equal(T.talkPhase(t, 1), 'late');
    assert.equal(t.error, '時間切れ');
});

test('もう一度頼む: late のときだけ。めやすは頼みなおしたときから数え、失敗は消える', () => {
    assert.equal(T.askAgain(talk(), { now: 1, waiting: 0, limits: LIMITS }), null);
    const t = T.askAgain(T.failTry(talk(), { no: 1, error: 'x' }), { now: 5 * MIN, waiting: 1, limits: LIMITS });
    assert.deepEqual([t.try, t.etaAt, t.error, T.talkPhase(t, 6 * MIN)], [2, 20 * MIN, null, 'reading']);
});

test('返事が 2 つ来たら先に来たほうを使う。前の回のものでもよい。あと・人間が替えたあと・終えたあとは捨てる（D81）', () => {
    const again = T.askAgain(talk(), { now: 11 * MIN, waiting: 0, limits: LIMITS });
    const first = T.takeReply(again, { no: 1, reply: reply({ title: '前の回' }), now: 12 * MIN });
    assert.equal(first.reply.title, '前の回');
    assert.equal(T.takeReply(first, { no: 2, reply: reply(), now: 13 * MIN }), first);
    const picked = { ...talk(), picked: { kind: 'small', at: 1 } };
    assert.equal(T.takeReply(picked, { no: 1, reply: reply(), now: 2 }), picked);
    for (const s of T.ENDS) {
        const e = T.endTalk(talk(), s, 5);
        assert.equal(T.takeReply(e, { no: 1, reply: reply(), now: 6 }), e);
    }
});

test('前の回の失敗は、いまの回の様子を変えない。済んだ・やめた・閉じたものは、もう変わらない', () => {
    const again = T.askAgain(talk(), { now: 11 * MIN, waiting: 0, limits: LIMITS });
    assert.equal(T.failTry(again, { no: 1, error: 'x' }), again);
    const e = T.endTalk(talk(), 'stopped', 5);
    assert.equal(T.endTalk(e, 'done', 6), e);
    assert.equal(T.askAgain(e, { now: 99 * MIN, waiting: 0, limits: LIMITS }), null);
    assert.equal(T.talkPhase(e, 99 * MIN), 'stopped');
});

test('次に読むもの: 待ちの古い順・同時は上限まで。動いているもの・読めなかったもの・終えたものは始めない', () => {
    const all = [talk({ id: 'c' }, { now: 3 }), talk({ id: 'a' }, { now: 1 }), talk({ id: 'b' }, { now: 2 }),
        T.failTry(talk({ id: 'f' }), { no: 1, error: 'x' }), T.endTalk(talk({ id: 'e' }), 'stopped', 1)];
    assert.deepEqual(T.nextReads(all, [], LIMITS).map((t) => t.id), ['a', 'b']);
    assert.deepEqual(T.nextReads(all, ['a#1'], LIMITS).map((t) => t.id), ['b']);
    assert.deepEqual(T.nextReads(all, ['a#1', 'b#1'], LIMITS), []);
});

test('次に読むもの: もう一度頼んだものは、前の回が動いていても、枠を待たずに始める。再起動のあとは、いまの回だけを始める', () => {
    const again = T.askAgain(talk({ id: 'a' }), { now: 11 * MIN, waiting: 0, limits: LIMITS });
    assert.deepEqual(T.nextReads([again], ['a#1', 'z#1'], LIMITS).map((t) => `${t.id}#${t.try}`), ['a#2']);
    assert.deepEqual(T.nextReads([again], [], LIMITS).map((t) => `${t.id}#${t.try}`), ['a#2']);
});

test('渡すもの: 言葉も画像も無ければ渡せない。画像だけなら渡せる（D8）。EPIC の番号にも結べる', () => {
    assert.match(T.checkTalkInput({ text: '  \n' }).error, /言葉か画像/);
    assert.equal(T.checkTalkInput({ text: '', images: [{}] }).ok, true);
    assert.equal(T.checkTalkInput({ text: 'x', issue: 6013 }).issue, 6013);
    for (const issue of [0, -1, 1.5, '6013']) assert.equal(T.checkTalkInput({ text: 'x', issue }).ok, false);
    assert.equal(T.checkTalkInput({ text: 'x'.repeat(T.TEXT_MAX + 1) }).ok, false);
    assert.equal(T.checkTalkInput({ text: 'x', images: Array(T.IMAGES_MAX + 1).fill({}) }).ok, false);
    assert.equal(T.checkTalkInput({ text: 5 }).ok, false);
    assert.equal(T.checkTalkInput(null).ok, false);
});

test('画像の種類は、名前でなく中身の頭で決める', () => {
    assert.equal(T.imageTypeOf(Buffer.from('89504e470d0a1a0a00', 'hex')), 'png');
    assert.equal(T.imageTypeOf(Buffer.from('ffd8ffe000', 'hex')), 'jpg');
    assert.equal(T.imageTypeOf(Buffer.from('GIF89a..')), 'gif');
    assert.equal(T.imageTypeOf(Buffer.from('RIFF0000WEBPVP8 ')), 'webp');
    assert.equal(T.imageTypeOf(Buffer.from('<svg onload=alert(1)>')), null);
    assert.equal(T.imageTypeOf(Buffer.alloc(0)), null);
});

// ---- AI の返事 ----

test('手本: 決まりのファイルから全部読め、どれも知っている行き先で、行き先ごとに 1 つ以上ある', () => {
    const ex = T.parseSortingExamples(SORTING);
    assert.equal(ex.length, 15);
    for (const e of ex) { assert.ok(T.KINDS.includes(e.kind), e.text); assert.ok(e.text && e.why, e.text); }
    for (const k of T.KINDS.filter((x) => x !== 'unsure')) assert.ok(ex.some((e) => e.kind === k), k);
    assert.deepEqual(ex.filter((e) => e.form === 'bug').map((e) => e.text), ['題名が隠れる件を Issue にして']);
    assert.deepEqual(ex.filter((e) => e.first).map((e) => e.text), ['小さい直しだけど、AI も意見して']);
});

test('決まりのファイルの「見分けの決まり」の表は、コードの知っている行き先と同じ', () => {
    const table = SORTING.split('### 迷いやすい境目')[0];
    for (const k of T.KINDS) assert.ok(table.includes(`\`${k}\``), k);
});

test('返事: 欄は種類ごとに決まった形。分からない欄は null（教えてください）', () => {
    assert.deepEqual(ok(reply()).fields, STORY);
    assert.deepEqual(ok(reply({ kind: 'small', form: 'bug', fields: { screen: 'a', act: null, happens: 'b', want: 'c' } })).form, 'bug');
    assert.deepEqual(ok({ kind: 'task', title: 't', fields: { from: null, every: '毎週', what: 'x' }, last: { who: 'human', what: '投稿する' } }).last.who, 'human');
    bad(reply({ fields: { who: 'x' } }), /fields/);
    bad(reply({ fields: { ...STORY, extra: 'x' } }), /extra/);
    bad(reply({ fields: { ...STORY, who: 3 } }), /who/);
    bad(reply({ title: '' }), /title/);
    bad(reply({ kind: 'nope' }), /kind/);
    bad(null, /object/);
});

test('返事: form は EPIC と小さなタスクだけ、first は小さなタスクと定期タスクだけ、last は定期タスクだけ', () => {
    bad({ kind: 'host', form: 'bug', found: ['x'] }, /form/);
    bad(reply({ first: true }), /first/);
    bad({ kind: 'answer', first: true }, /first/);
    bad(reply({ last: { who: 'human', what: 'x' } }), /last/);
    bad({ kind: 'task', title: 't', fields: { from: null, every: null, what: null }, last: { who: 'robot', what: 'x' } }, /last/);
});

test('返事: 案は 2〜3 個で、作れる種類だけ（D78）。分けるのは 2 つ以上。先に聞くときは聞くことが要る', () => {
    const op = (kind) => ({ title: 'a', kind, what: 'b' });
    assert.equal(ok({ kind: 'vague', options: [op('epic'), op('small')] }).options.length, 2);
    bad({ kind: 'vague', options: [op('epic')] }, /options/);
    bad({ kind: 'vague', options: [op('epic'), op('host')] }, /options\[1\]/);
    bad({ kind: 'vague' }, /options/);
    const pt = (text, kind, o) => ({ text, title: text, kind, ...o });
    assert.equal(ok({ kind: 'split', parts: [pt('a', 'small'), pt('b', 'host', { after: 1 })] }).parts[1].after, 1);
    bad({ kind: 'split', parts: [pt('a', 'small')] }, /parts/);
    bad({ kind: 'split', parts: [pt('a', 'small', { after: 1 }), pt('b', 'epic')] }, /after/);
    bad({ kind: 'split', parts: [pt('a', 'split'), pt('b', 'epic')] }, /kind/);
    // 分けた言葉は人間の言葉そのもの。短く切らせない
    const long = 'あ'.repeat(T.TEXT_MAX);
    assert.equal(ok({ kind: 'split', parts: [{ ...pt('a', 'small'), text: long }, pt('b', 'host')] }).parts[0].text, long);
    bad({ kind: 'split', parts: [{ ...pt('a', 'small'), text: `${long}あ` }, pt('b', 'host')] }, /parts\[0\]\.text/);
    bad({ kind: 'which' }, /ask/);
    assert.equal(ok({ kind: 'which', ask: 'どの画面のことですか' }).ask, 'どの画面のことですか');
});

test('返事: 2 番めの候補・番号・公開しない言葉・できない理由・食い違いの形を確かめ、知らない欄は受け取らない', () => {
    const r = ok(reply({ second: 'small', similar: [{ issue: 5, why: '同じ画面' }, { talk: 't9', why: '同じ話' }], targets: [7, 7], outside: [3],
        secret: [{ words: '山田', why: '名前' }], cannot: '本番の数が要る', mismatch: '小さく済みそうです', found: ['a'], plan: ['b'] }));
    assert.deepEqual([r.second, r.targets, r.outside, r.secret[0].words, r.cannot], ['small', [7], [3], '山田', '本番の数が要る']);
    bad(reply({ second: 'epic' }), /second/);
    bad(reply({ second: 'vague' }), /second/);
    bad(reply({ similar: [{ why: 'x' }] }), /similar/);
    bad(reply({ targets: ['#7'] }), /targets/);
    bad(reply({ secret: ['山田'] }), /secret/);
    bad(reply({ found: 'x' }), /found/);
    bad(reply({ command: 'rm' }), /command/);
    bad(reply({ found: ['x'.repeat(5000)] }), /found/);
});

// ---- 次の AI が読むもの ----

const readTalk = (id, text, o = {}) => ({ ...T.takeReply(T.newTalk({ id, text, issue: o.issue }, { now: o.at || 1, waiting: 0, limits: LIMITS }), { no: 1, reply: ok(reply(o.reply)), now: 2 }), ...o.patch });

test('前に話したこと: 同じ作業の話と似ているものだけ。まだ読んでいないもの・印の残ったものは渡さない（D83）', () => {
    const all = [readTalk('same', '全然ちがう話', { issue: 9 }), readTalk('near', 'レッスンの題名が隠れて読めない'), readTalk('far', '毎週の投稿を作る'),
        readTalk('mark', 'レッスンの題名が隠れる 山田', { reply: { secret: [{ words: '山田', why: '名前' }] } }), talk({ id: 'unread', text: 'レッスンの題名が隠れる' })];
    const now = talk({ id: 'me', text: 'レッスンの題名が隠れるのを直して', issue: 9 }, { now: 50 });
    assert.deepEqual(T.relatedTalks(now, [...all, now]).map((x) => [x.id, x.because]), [['same', 'same-issue'], ['near', 'similar']]);
});

test('前に話したこと: 印を片づけたもの・済んだもの・やめたものは渡す', () => {
    const marked = readTalk('m', 'レッスンの題名が隠れる 山田', { reply: { secret: [{ words: '山田', why: '名前' }] } });
    assert.equal(T.openMarks(marked).length, 1);
    const cleared = { ...marked, marks: marked.marks.map((m) => ({ ...m, state: 'ok' })) };
    const me = talk({ id: 'me', text: 'レッスンの題名が隠れる' }, { now: 50 });
    assert.deepEqual(T.relatedTalks(me, [T.endTalk(cleared, 'stopped', 9)]).map((x) => [x.id, x.state]), [['m', 'stopped']]);
});

test('似ているもの: AI に見せなかった話（まだ読んでいない・印が残る）も、中身を出さずに知らせる（D7・D83）', () => {
    const marked = readTalk('m', 'レッスンの題名が隠れる 山田', { reply: { secret: [{ words: '山田', why: '名前' }] } });
    const me = talk({ id: 'me', text: 'レッスンの題名が隠れる' }, { now: 50 });
    const all = [marked, talk({ id: 'unread', text: 'レッスンの題名が隠れるよ' }), readTalk('shown', 'レッスンの題名が隠れて困る'), talk({ id: 'far', text: '毎週の投稿を作る' }),
        talk({ id: 'later', text: 'レッスンの題名が隠れる' }, { now: 60 }), me];
    const r = T.addUnshownSimilar(ok(reply({ similar: [{ issue: 5, why: '同じ画面' }] })), me, all, ['shown']);
    assert.deepEqual(r.similar.map((x) => x.issue || x.talk), [5, 'm', 'unread']);
    assert.ok(!JSON.stringify(r).includes('山田'));
});

test('前に話したこと: 「これ」「本件」で始まる続きの言葉には、すぐ前の 1 つも渡す', () => {
    const all = [readTalk('old', '検索の画面', { at: 1 }), readTalk('prev', '毎週の投稿', { at: 5 })];
    assert.deepEqual(T.relatedTalks(talk({ id: 'me', text: '本件、進めて' }, { now: 50 }), all).map((x) => [x.id, x.because]), [['prev', 'just-before']]);
    assert.deepEqual(T.relatedTalks(talk({ id: 'me', text: '進めて' }, { now: 50 }), all), []);
});

test('前に話したこと: すぐ前の話を渡せないときは、もっと前の話を「すぐ前」として渡さない', () => {
    const old = readTalk('old', '検索の画面', { at: 1 });
    const me = talk({ id: 'me', text: '本件、進めて' }, { now: 50 });
    const marked = readTalk('prev', '山田さんの件', { at: 5, reply: { secret: [{ words: '山田', why: '名前' }] } });
    for (const prev of [talk({ id: 'prev', text: '毎週の投稿' }, { now: 5 }), marked]) assert.deepEqual(T.relatedTalks(me, [old, prev, me]), []);
});

test('いま進んでいる作業: 済み・はじめていないもの・タスクは除き、題・様子・動いている段を渡す', () => {
    const items = [{ issue: 1, title: 'a', status: 'In Progress', aiStatus: 'Reviewing', hitl: true, kind: 'EPIC' }, { issue: 2, title: 'b', status: 'Done' },
        { issue: 3, title: 'c', status: 'Backlog' }, { issue: 4, title: 'd', status: 'Blocked' }, { issue: 5, title: 'e', status: 'In Progress', kind: 'Task' }, { issue: 6, title: 'f', status: 'Backlog' }];
    const r = T.workingNow(items, new Map([[6, { phase: 'triage' }]]));
    assert.deepEqual(r.map((x) => x.issue), [1, 4, 6]);
    assert.deepEqual(r[0], { issue: 1, title: 'a', epic: true, status: 'In Progress', aiStatus: 'Reviewing', waitingForHuman: true, running: null });
});
