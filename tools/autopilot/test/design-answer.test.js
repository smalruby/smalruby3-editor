'use strict';
/** design-answer.test.js — 相談のページの答えと書きかけの判断（#6128・EPIC #6012 の G5・G6、D10・D11・D20・D21・D34・D35・D36）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const a = require('../src/design-answer');
const { designStep, designView, designDraftProblems, designNext } = require('../src/design');

const NONE = '無かった（探した言葉: 便り）';
const item = (id, o = {}) => ({ id, text: `文 ${id}`, earlier: NONE, ...o });
const question = (id, o = {}) => ({ id, text: `問い ${id}`, earlier: NONE, options: ['先生だけ', '生徒にも'], recommend: 0, ...o });
const story = (o = {}) => ({ stage: 'story', summary: 'まとめ', items: [item('T1'), item('T2')], questions: [], ...o });
const criteria = (o = {}) => ({ stage: 'criteria', summary: 'まとめ', items: [item('G1', { now: '無い', gone: '無し', check: '画面を見る' })], questions: [], samples: [{ id: 'S1', text: '一覧の画面', html: '<p>見本</p>' }], ...o });
const form = (o = {}) => ({ ...a.emptyForm(1), ...o });
const bad = (words = '') => ({ bad: true, words });
const ready = (page = story()) => {
    const s = designStep(designStep(null, { type: 'ask', epic: 5, title: '題', at: 1 }).rec, { type: 'start', at: 2 }).rec;
    return designStep({ ...s, stage: page.stage }, { type: 'result', run: 1, stage: page.stage, draft: page, at: 3 }).rec;
};
const save = (rec, patch, run = rec.run) => designStep(rec, { type: 'save', run, patch: a.cleanDesignPatch(patch), at: 5 });
const send = (rec, o = {}) => designStep(rec, { type: 'answer', run: rec.run, seen: rec.form || a.emptyForm(rec.run), key: 'k1', at: 9, ...o });
const next = (rec, page, at = 20) => designStep(designStep(rec, { type: 'start', at }).rec, { type: 'result', run: rec.run, stage: rec.stage, draft: page, at: at + 1 }).rec;

test('G5: 何も書かずに送ると合意。次の段（見本と基準）の AI の番になり、送った答えが段ごとに残る（G6）', () => {
    const r = send(ready());
    assert.deepStrictEqual([r.ok, r.rec.stage, r.rec.turn, r.rec.run, r.rec.draft, r.rec.form], [true, 'criteria', 'ai', 2, null, null]);
    assert.ok(designNext([r.rec]), 'もう 1 回押さなくても、AI が始められる');
    const v = designView(r.rec, { now: 10, staleMs: 1e6 });
    assert.deepStrictEqual(v.history.map((h) => [h.label, h.lines]), [['ストーリー', ['違う所は無し']]]);
    assert.match(v.note, /答えを受け取りました/);
});

test('G5: 「違う」に言葉を付けて送ると、同じ段をもう一度', () => {
    const r = send(save(ready(), { rows: { T1: bad('先生ではなく生徒') } }).rec);
    assert.deepStrictEqual([r.rec.stage, r.rec.turn, r.rec.run, r.rec.answers[0].next], ['story', 'ai', 2, 'again']);
    assert.deepStrictEqual(designView(r.rec, { now: 10, staleMs: 1e6 }).history[0].lines, ['T1 は違う: 先生ではなく生徒']);
    const working = designStep(r.rec, { type: 'start', at: 11 }).rec;
    assert.match(designView(working, { now: 12, staleMs: 1e6 }).note, /答えを読んで、ストーリーの案を直しています/);
});

test('D11: 「違う」に言葉が無い・質問に答えていないあいだは送れず、どこが足りないかが分かる', () => {
    const page = story({ questions: [question('Q1'), question('Q2')] });
    const lacks = (f) => a.designLacks(page, form(f)).join();
    assert.match(lacks({ rows: { T1: bad(' \n') }, choices: { Q2: { choice: 1, words: '' } } }), /T1 .*書いてください.*Q1 に答えて/);
    assert.doesNotMatch(lacks({ choices: { Q2: { choice: 0, words: '' } } }), /Q2/);
    assert.match(lacks({ choices: { Q1: { choice: 'other', words: '' }, Q2: { choice: 0 } } }), /Q1 .*書いてください/);
    assert.match(lacks({ choices: { Q1: { choice: 7 }, Q2: { choice: 0 } } }), /Q1 に答えて/, '無い選択肢は答えに数えない');
    assert.match(lacks({ free: 'あ'.repeat(4001) }), /長すぎ/);
    assert.match(lacks({ rows: { S1: bad() } }), /Q1/);
    const r = send(ready(page));
    assert.deepStrictEqual([r.ok, r.code], [false, 'lacks']);
    assert.match(r.why, /Q1/);
});

test('D10・D34: 「違う」が無くても言葉があれば合意とみなさない。選べば合意して次へ進める', () => {
    const said = save(ready(), { free: '色はあとで' }).rec;
    assert.strictEqual(a.answerNext(said.draft, said.form), 'again');
    assert.deepStrictEqual([send(said).rec.stage, send(said).rec.answers[0].next], ['story', 'again']);
    const agreed = send(save(said, { next: 'agree' }).rec).rec;
    assert.deepStrictEqual([agreed.stage, agreed.answers[0].next], ['criteria', 'agree']);
    assert.match(designView(agreed, { now: 10, staleMs: 1e6 }).history[0].lines.join(), /色はあとで.*合意/);
});

test('D34: 「違う」か、選択肢のどれでもない言葉があるときは、「合意して次へ」を選んでいても同じ段', () => {
    const page = story({ questions: [question('Q1')] });
    assert.strictEqual(a.answerNext(page, form({ rows: { T1: bad('x') }, free: 'y', next: 'agree' })), 'again');
    assert.strictEqual(a.answerNext(page, form({ choices: { Q1: { choice: 'other', words: 'x' } }, next: 'agree' })), 'again');
    assert.strictEqual(a.answerNext(page, form({ choices: { Q1: { choice: 1, words: '' } } })), 'agree');
    assert.strictEqual(a.answerNext(page, form({ rows: { T1: { bad: false, words: '消した' } } })), 'agree', '閉じた「違う」の言葉は送らない');
});

test('G5: 続けて押しても 1 回だけ。同じ押しの送り直しは受け、別の画面からの 2 つめは断る（D20）', () => {
    const once = send(ready()).rec;
    const same = designStep(once, { type: 'answer', run: 1, seen: a.emptyForm(1), key: 'k1', at: 10 });
    assert.deepStrictEqual([same.ok, same.rec], [true, once]);
    const other = designStep(once, { type: 'answer', run: 1, seen: a.emptyForm(1), key: 'k2', at: 10 });
    assert.deepStrictEqual([other.ok, other.code, other.rec], [false, 'sent', once]);
});

test('D35: 見えているものと違う中身に書きかえられていたら、送らずに知らせる。関係ない違い（閉じた言葉）では止めない', () => {
    const rec = save(ready(), { rows: { T1: bad('もう片方で書いた') } }).rec;
    const r = send(rec, { seen: a.emptyForm(1) });
    assert.deepStrictEqual([r.ok, r.code, r.rec], [false, 'changed', rec]);
    const hidden = save(ready(), { rows: { T1: { bad: false, words: '閉じた' } } }).rec;
    assert.ok(send(hidden, { seen: a.emptyForm(1) }).ok);
});

test('D20: 書きかけは欄ごとに重なり、2 つの画面で同じ 1 つ。変わるたびに番号が進む', () => {
    let rec = save(ready(), { rows: { T1: bad('1') } }).rec;
    rec = save(rec, { rows: { T2: bad('2') }, free: 'x' }).rec;
    assert.deepStrictEqual([rec.form.rows.T1.words, rec.form.rows.T2.words, rec.form.free, rec.form.rev], ['1', '2', 'x', 2]);
    const v = designView(rec, { now: 9, staleMs: 1e6 });
    assert.deepStrictEqual([v.form.rev, v.run, v.page], [2, 1, true]);
});

test('D20・D21: 先に送られたあとに届いた言葉は捨てずに残し、次のページの同じ番号に入れる', () => {
    const sent = send(save(ready(), { rows: { T1: bad('先') } }).rec).rec;
    const r = save(sent, { rows: { T2: bad('あとの言葉') } }, 1);
    assert.ok(r.ok);
    assert.strictEqual(r.late, true);
    assert.match(designView(r.rec, { now: 9, staleMs: 1e6 }).left, /T2.*文 T2.*あとの言葉/);
    assert.deepStrictEqual(r.rec.answers, sent.answers, '送った答えには足さない');
    const page2 = next(r.rec, story());
    assert.deepStrictEqual([page2.form.rows.T2, page2.form.rows.T1, page2.form.run], [bad('あとの言葉'), undefined, 2]);
    assert.strictEqual(designView(page2, { now: 30, staleMs: 1e6 }).left, '');
    // もう次のページが出ているときも同じ。いまの書きかけは上書きしない
    const now = save(next(sent, story()), { rows: { T1: bad('いま') } }).rec;
    const late = save(now, { rows: { T1: bad('前の') }, free: '前のほか' }, 1).rec;
    assert.strictEqual(late.form.rows.T1.words, 'いま');
    assert.match(late.form.free, /T1.*前の[\s\S]*前のほか/);
});

test('D36: 項目が無くなったら、書いた言葉は「ほかに伝えたいこと」へ移る。段が変わったときも同じ', () => {
    const was = story({ questions: [question('Q1')] });
    const f = form({ rows: { T1: bad('残る'), T2: bad('移る') }, choices: { Q1: { choice: 1, words: '' } }, free: '元' });
    const g = a.carryForm(f, was, story({ items: [item('T1', { text: '直した文' })], questions: [question('Q1', { options: ['生徒にも', '先生だけ', '全員'] })] }), 2);
    assert.deepStrictEqual(g.rows, { T1: bad('残る') });
    assert.strictEqual(g.free, 'T2「文 T2」: 移る\n元');
    assert.strictEqual(g.choices.Q1.choice, 0, '選択肢は、番号でなく文で当てる');
    const c = a.carryForm(f, was, criteria({ items: [item('T1', { now: 'a', gone: 'b', check: 'c' })] }), 2);
    assert.deepStrictEqual(c.rows, {});
    assert.match(c.free, /残る[\s\S]*移る/);
    const gone = a.carryForm(form({ choices: { Q1: { choice: 'other', words: '別の案' } } }), was, story(), 2);
    assert.match(gone.free, /Q1.*別の案/);
});

test('形の壊れた書きかけは受け取らない。知らない欄は捨てる', () => {
    for (const p of [null, 'x', [], { rows: [] }, { rows: { '<b>': bad() } }, { rows: { __proto__x: bad() } }, { rows: { T1: 'x' } }, { rows: { T1: { bad: 1, words: '' } } }, { rows: { T1: { bad: true, words: 3 } } },
        { choices: { Q1: { choice: -1 } } }, { choices: { Q1: { choice: 'x' } } }, { free: 1 }, { next: 'handoff' }, { free: 'あ'.repeat(20001) },
        { rows: Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`T${i}`, bad()])) }]) assert.strictEqual(a.cleanDesignPatch(p), null, JSON.stringify(p).slice(0, 60));
    assert.deepStrictEqual(a.cleanDesignPatch({ rows: { T1: { bad: true, words: 'x', evil: 1 } }, issue: 9 }), { rows: { T1: bad('x') } });
});

test('e3: 枠の中から受けるのは、形を確かめた決まった知らせだけ。Issue の番号は受け取らない', () => {
    const ok = a.cleanDesignMessage;
    assert.deepStrictEqual(ok({ type: 'design:draft', patch: { free: 'x' }, issue: 9 }), { type: 'design:draft', patch: { free: 'x' } });
    assert.deepStrictEqual(ok({ type: 'design:send', seen: { rows: {}, choices: {}, free: '', next: 'again' }, url: '/pause' }), { type: 'design:send', seen: { rows: {}, choices: {}, free: '', next: 'again' } });
    assert.deepStrictEqual(ok({ type: 'design:height', height: 312.4 }), { type: 'design:height', height: 313 });
    assert.deepStrictEqual(ok({ type: 'design:ready', rev: 3 }), { type: 'design:ready', rev: 3 });
    assert.deepStrictEqual(ok({ type: 'design:narrow', issue: 9 }), { type: 'design:narrow' });
    for (const m of [null, 'x', {}, { type: 'autopilot:send' }, { type: 'design:ask' }, { type: 'design:height', height: 1e9 }, { type: 'design:height', height: '1' }, { type: 'design:ready', rev: -1 }, { type: 'design:draft', patch: { rows: 1 } }, { type: 'design:send' }]) {
        assert.strictEqual(ok(m), null, JSON.stringify(m));
    }
});

test('G7: 見本と基準の案は、いまの動き・消えるもの・確かめ方・見本がそろっていなければ差し戻す', () => {
    const p = (o) => designDraftProblems(criteria(o), 'criteria');
    assert.deepStrictEqual(p(), []);
    assert.deepStrictEqual(p({ samples: [], noSample: '画面は変わらない' }), []);
    assert.deepStrictEqual(p({ decided: [item('E1')] }), []);
    assert.match(p({ items: [item('G1', { now: 'a', gone: 'b' })] }).join(), /G1.*check/);
    assert.match(p({ samples: [] }).join(), /見本/);
    assert.match(p({ samples: [{ id: 'G1', text: 'x', html: '<p>' }] }).join(), /重な/);
    assert.match(p({ samples: [{ id: 'S1', text: 'x', html: 'a'.repeat(200001) }] }).join(), /大きすぎ/);
    assert.match(p({ decided: [item('E1', { earlier: '' })] }).join(), /E1.*前の決め/);
    for (const o of [{ samples: 'x' }, { samples: [null] }, { decided: 'x' }, { decided: [null] }, { handoff: 1 }]) assert.ok(p(o).length, JSON.stringify(o));
    assert.ok(designDraftProblems(story({ samples: [] }), 'story').length, 'ストーリーの段に見本を混ぜない');
});

test('見本と基準に合意したら検証の段へ。人間を待たずに、AI の番になる（G8・#6131）', () => {
    const r = send(ready(criteria()));
    assert.deepStrictEqual([r.rec.stage, r.rec.turn], ['verify', 'ai']);
    assert.ok(designNext([r.rec]));
    const v = designView(r.rec, { now: 10, staleMs: 1e6 });
    assert.match(v.note, /検証/);
    assert.deepStrictEqual([v.page, v.again], [false, false]);
});

test('G7: 検証の場面が指せない番号の基準・決めは、合意の前に差し戻す（#6131）', () => {
    const fields = { now: 'a', gone: 'b', check: 'c' };
    for (const id of ['a1', 'S1', 'H1', 'O1']) assert.match(designDraftProblems(criteria({ items: [item(id, fields)], samples: [], noSample: '無し' }), 'criteria').join(), new RegExp(`${id}: 基準の番号`), id);
    assert.match(designDraftProblems(criteria({ decided: [item('K1')] }), 'criteria').join(), /K1.*D1/);
});

test('ストーリーの番号は T だけ。見本の S1・基準の A1 と重なると、検証で変わる所が別のものを指す（#6131）', () => {
    for (const id of ['S1', 'A1']) assert.match(designDraftProblems(story({ items: [item(id)] }), 'story').join(), new RegExp(`${id}: ストーリーの番号`), id);
});

test('検証に合格しなかったページでは、言葉があれば「合意」を選んでいても見本と基準に戻る（D38）', () => {
    const page = { stage: 'verify', kind: 'failed', items: [], questions: [] };
    assert.deepStrictEqual([a.answerNext(page, a.emptyForm(1)), a.answerNext(page, { ...a.emptyForm(1), free: 'x', next: 'agree' })], ['agree', 'again']);
});

test('D16: 人間の答えを受けた設計を、案を作るほうより先に動かす', () => {
    const fresh = { ...designStep(null, { type: 'ask', epic: 9, title: '', at: 0 }).rec };
    assert.strictEqual(designNext([fresh, send(ready()).rec]).epic, 5);
});

test('AI には、人間の言葉を項目ごとのデータにして渡す。見本の HTML は、いちばん新しい答えの分だけ', () => {
    const first = { stage: 'criteria', run: 1, next: 'again', page: criteria(), form: form({ rows: { G1: bad('小さい') } }) };
    const page = criteria({ questions: [question('Q1')] });
    const out = a.answersForWorker([first, { ...first, run: 2, page, form: form({ choices: { Q1: { choice: 1, words: '' } }, free: 'ほか' }) }]);
    assert.strictEqual(out[0].page.samples[0].html, undefined);
    assert.strictEqual(out[1].page.samples[0].html, '<p>見本</p>');
    assert.deepStrictEqual(out[0].wrong, [{ id: 'G1', words: '小さい' }]);
    assert.deepStrictEqual([out[1].choices, out[1].free], [[{ id: 'Q1', choice: '生徒にも', words: '' }], 'ほか']);
});

test('D10・D34: 前のページで選んだ「合意して、次へ」は、出し直したページに引き継がない。はじめは、いつも「もう一度見る」', () => {
    const sent = send(ready()).rec;
    const late = save(sent, { free: 'あとの言葉', next: 'agree' }, 1).rec;
    const page2 = next(late, criteria());
    assert.deepStrictEqual([page2.form.free, page2.form.next], ['あとの言葉', 'again']);
    assert.strictEqual(a.answerNext(page2.draft, page2.form), 'again', '黙って合意とみなさない');
});

test('項目の番号に余分な空白がある案は差し戻す（そのまま出すと、［違う］の書きかけを受け取れない）', () => {
    for (const id of ['T1 ', ' T1', 'T1\n', 1]) assert.match(designDraftProblems(story({ items: [item(id)] }), 'story').join(), /番号（id）/, JSON.stringify(id));
});

test('あとから届いた iPhone の書きかけは、Mac で新しく書いた欄だけを消さない。端末の時計でなく、書いてからの長さで比べる（#6297）', () => {
    const patch = { rows: { A1: { bad: true, words: 'a' }, A2: { bad: true, words: 'b' } }, free: '古い' };
    const got = a.newerPatch(patch, { A1: 10, A2: 900, free: 500 }, { A1: 600, A2: 600, free: 600 }, 1000);
    assert.deepStrictEqual(got.patch, { rows: { A1: { bad: true, words: 'a' } } });
    assert.deepStrictEqual(got.direct, { A2: 600, free: 600 });
    const mac = a.newerPatch({ free: 'Mac' }, {}, {}, 1000);
    assert.deepStrictEqual(mac, { patch: { free: 'Mac' }, direct: { free: 1000 } }, '長さの無いもの（Mac）は、いつも入る');
});

test('書いてからの長さの形: 決めた欄の、0 以上の数だけ。ほかは受け取らない（#6297）', () => {
    assert.deepStrictEqual([a.cleanAges(undefined), a.cleanAges({ A1: 0, free: 5, next: 1 })], [{}, { A1: 0, free: 5, next: 1 }]);
    for (const v of [null, [], 'x', { A1: -1 }, { A1: '5' }, { A1: NaN }, { __x: 1 }, { rows: 1 }]) assert.strictEqual(a.cleanAges(v), null, JSON.stringify(v));
});
