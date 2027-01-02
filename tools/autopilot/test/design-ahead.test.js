'use strict';
/** design-ahead.test.js — 相談は 1 つずつ・次の EPIC はストーリーの案まで（#6141・EPIC #6012 の G3、D14〜D17・D32・D33・D42・D43）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { designStep, designNext, designView, designIsOpen } = require('../src/design');
const { talksOf, aheadView, askView, recheckDue, othersFor } = require('../src/design-ahead');
const { newVerify } = require('../src/design-verify');

const NONE = '無かった（探した言葉: 便り）';
const draft = (o = {}) => ({ stage: 'story', summary: 'まとめ', items: [{ id: 'T1', text: '先生が便りを出せる', earlier: NONE }], questions: [], ...o });
const agree = (stage, run) => ({ stage, run, at: run, next: 'agree', page: { ...draft(), stage, items: [{ id: stage === 'story' ? 'T1' : 'A1', text: `合意した ${stage}`, earlier: NONE }] }, form: { rows: {}, choices: {}, free: '人間の言葉' } });
const rec = (epic, o = {}) => ({ epic, title: `題 ${epic}`, stage: 'story', turn: 'ai', run: 1, tries: 0, askedAt: epic, startedAt: null, aiAt: null, draft: null, problems: [], answers: [], form: null, stopped: null, ...o });
const page = (epic, o = {}) => rec(epic, { turn: 'human', draft: draft(), ...o });
const verifying = (epic, o = {}) => rec(epic, { stage: 'verify', verify: newVerify(), answers: [agree('story', 1), agree('criteria', 2)], run: 3, ...o });
const ask = (was, recs, o = {}) => designStep(was, { type: 'ask', epic: was ? was.epic : 9, title: '題 9', at: 100, recs, ...o });
const start = (r, recs = []) => designStep(r, { type: 'start', at: 200, recs }).rec;
const result = (r, recs = [], o = {}) => designStep(r, { type: 'result', run: r.run, stage: 'story', draft: draft(), at: 300, recs, ...o }).rec;
const ready = (epic, o = {}) => page(epic, { ahead: true, basis: [], ...o });
const V = { now: 400, staleMs: 1e6 };

test('ほかの相談中に頼むと、ストーリーの案までになる。相談が無ければ、ふつうの設計（G3）', () => {
    for (const talk of [rec(5), page(5), rec(5, { stage: 'criteria', answers: [agree('story', 1)] }), verifying(5, { turn: 'human', draft: draft() })]) {
        assert.strictEqual(ask(null, [talk]).rec.ahead, true);
    }
    assert.strictEqual(ask(null, []).rec.ahead, undefined);
});

test('検証に入ったら・渡したら・やめたら、次の EPIC の相談を始められる（D14）', () => {
    for (const r of [verifying(5), { ...verifying(5), stage: 'handoff' }, { ...verifying(5), stage: 'handoff', turn: 'done' }, page(5, { rest: { at: 1, why: 'quit' } }), ready(5)]) {
        assert.strictEqual(ask(null, [r]).rec.ahead, undefined);
    }
});

test('案は 1 つずつ。作っているあいだも、できたあとも、2 つめは理由を付けて断る（D15・D42）', () => {
    for (const [b, why] of [[rec(6, { ahead: true }), /#6 の案を作っています/], [ready(6), /#6 の案ができています/], [rec(6, { ahead: true, turn: 'human', stopped: { at: 1, reason: 'x' } }), /#6 の案が止まっています/]]) {
        const r = ask(null, [page(5), b]);
        assert.strictEqual(r.ok, false);
        assert.match(r.why, why);
    }
    assert.ok(ask(null, [page(5), ready(6, { rest: { at: 1, why: 'quit' } })]).ok, 'やめた案は数えない');
});

test('案ができた EPIC は、相談が終わってから頼むと、AI を待たずにページが開く。相談中は開かない（D15・D42）', () => {
    const b = ready(9);
    const no = ask(b, [page(5), b]);
    assert.match(no.why, /いまの相談（#5）のあと/);
    const r = ask(b, [verifying(5, { answers: [] }), b]);
    assert.ok(r.ok);
    assert.deepStrictEqual([r.rec.ahead, r.rec.turn, Boolean(r.rec.draft), r.rec.run], [undefined, 'human', true, b.run]);
});

test('案を作っているあいだに相談が終わったら、作業を止めずに、ふつうの設計に変える', () => {
    const b = start(rec(9, { ahead: true }));
    assert.strictEqual(ask(b, [page(5), b]).ok, false);
    const r = ask(b, [b]).rec;
    assert.deepStrictEqual([r.ahead, r.turn, r.run, r.startedAt], [undefined, 'ai', b.run, b.startedAt]);
});

test('案だけの EPIC は、［設計を頼む］を押すまで、答えも書きかけも受け取らない', () => {
    const b = ready(9);
    const seen = { rows: {}, choices: {}, free: '', next: 'again' };
    assert.strictEqual(designStep(b, { type: 'answer', run: 1, seen, key: 'k', at: 1 }).ok, false);
    assert.strictEqual(designStep(b, { type: 'save', run: 1, patch: { free: 'x' }, at: 1 }).ok, false);
});

test('見本と基準まで進んでやめた設計は、相談中は頼み直せない。ストーリーの段なら、案として頼み直せる（D43）', () => {
    const rest = { at: 1, why: 'quit' };
    const late = page(9, { stage: 'criteria', answers: [agree('story', 1)], rest });
    assert.match(ask(late, [page(5), late]).why, /いまの相談（#5）のあとで/);
    assert.ok(ask(late, [late]).ok);
    const early = page(9, { rest });
    const r = ask(early, [page(5), early]).rec;
    assert.deepStrictEqual([r.ahead, r.turn, r.rest], [true, 'human', undefined]);
});

test('AI が動く順: 書く・答えが届いたもの → はじめの案 → 先の案 → 検証（D16・D32）', () => {
    const answered = rec(1, { stage: 'criteria', answers: [agree('story', 1)], askedAt: 90 });
    const first = rec(2, { askedAt: 80 });
    const ahead = rec(3, { ahead: true, askedAt: 70 });
    const verify = verifying(4, { askedAt: 10 });
    const order = [];
    let left = [verify, ahead, first, answered];
    while (left.length) { const n = designNext(left, 0); order.push(n.epic); left = left.filter((r) => r !== n); }
    assert.deepStrictEqual(order, [1, 2, 3, 4]);
    assert.strictEqual(designNext([start(verify), answered], 0), null, '動いている区切りは止めない。やり直しにしない');
});

test('先の相談で見本と基準が決まったら、できていた案を AI が直してから出す（D17）', () => {
    const a = page(5, { stage: 'criteria', answers: [agree('story', 1)] });
    const b = result(start(rec(9, { ahead: true }), [a]), [a]);
    assert.strictEqual(b.turn, 'human');
    assert.strictEqual(recheckDue(b, [a, b]), false, '相談中は、まだ直さない');
    const done = verifying(5);
    assert.strictEqual(recheckDue(b, [done, b]), true);
    const r = designStep(b, { type: 'recheck', at: 400, recs: [done, b] }).rec;
    assert.deepStrictEqual([r.turn, r.run, r.draft, r.seed.draft.items[0].id], ['ai', b.run + 1, null, 'T1']);
    const fixed = result(start(r, [done]), [done]);
    assert.deepStrictEqual([fixed.turn, fixed.seed], ['human', undefined]);
    assert.strictEqual(recheckDue(fixed, [done, fixed]), false, 'くり返さない');
    assert.strictEqual(designStep(fixed, { type: 'recheck', at: 1, recs: [done, fixed] }).ok, false);
});

test('先の相談が、何も決まらずに終わった・もう知っている決めだけなら、直さずに出す', () => {
    assert.strictEqual(recheckDue(ready(9), [page(5, { rest: { at: 1, why: 'quit' } })]), false);
    assert.strictEqual(recheckDue(ready(9, { basis: ['5:2'] }), [verifying(5)]), false);
});

test('案を作っているあいだに先の相談で決まったら、届いた古い案を出さずに直す。直しが 3 回失敗しても、元の案を失わない', () => {
    const b = start(rec(9, { ahead: true }), [page(5)]);
    let r = result(b, [verifying(5)]);
    assert.deepStrictEqual([r.turn, Boolean(r.seed)], ['ai', true]);
    for (let i = 0; i < 3; i++) r = designStep(start(r, [verifying(5)]), { type: 'fail', run: r.run, reason: 'x', at: 1 }).rec;
    assert.deepStrictEqual([Boolean(r.stopped), Boolean(r.seed)], [true, true]);
    assert.ok(ask(r, [verifying(5), r]).rec.seed);
});

test('直す回が失敗して、やり直すまでに先の設計を渡し終えても、決まったことを AI に渡す（D17）', () => {
    const b = designStep(ready(9), { type: 'recheck', at: 1, recs: [verifying(5)] }).rec;
    const again = designStep(start(b, [verifying(5)]), { type: 'fail', run: b.run, reason: 'x', at: 1 }).rec;
    const handed = verifying(5, { turn: 'done', stage: 'handoff' });
    assert.deepStrictEqual(othersFor(again, [handed]).map((x) => x.epic), [5]);
    const fixed = result(start(again, [handed]), [handed]);
    assert.deepStrictEqual([fixed.turn, othersFor(fixed, [handed])], ['human', []], '渡したあとは、もう知っている');
});

test('直した案に、前の案で書いた言葉が移る', () => {
    const form = { run: 1, rev: 1, rows: { T1: { bad: true, words: '違うわけ' } }, choices: {}, free: '', next: 'again' };
    const b = ready(9, { form });
    const r = designStep(b, { type: 'recheck', at: 1, recs: [verifying(5)] }).rec;
    assert.match(JSON.stringify(result(start(r, [verifying(5)]), [verifying(5)]).form), /違うわけ/);
});

test('案を作る AI に渡すのは、ほかの設計で合意したことだけ。人間の言葉と見本の HTML は入れない（D17）', () => {
    const a = verifying(5);
    a.answers[1].page.samples = [{ id: 'S1', text: '見本の題', html: '<p>絵</p>' }];
    const text = JSON.stringify(othersFor(rec(9), [a, page(6), verifying(7, { turn: 'done', stage: 'handoff' })]));
    assert.match(text, /合意した criteria/);
    assert.ok(!/人間の言葉|<p>絵/.test(text));
    assert.deepStrictEqual(othersFor(rec(9, { basis: ['7:2'] }), [a, page(6), verifying(7, { turn: 'done', stage: 'handoff' })]).map((x) => x.epic), [5], '渡したもので、もう知っているものは入れない');
});

test('見え方: 相談中にできた案は人間の番に数えず、終わると人間の番に出す（D42）', () => {
    const b = ready(9);
    const held = aheadView(b, { ...V, recs: [page(5), b] });
    assert.deepStrictEqual([held.human, held.state, held.ask.why !== ''], [false, 'ready', true]);
    assert.match(held.note, /ストーリーの案ができています/);
    const free = aheadView(b, { ...V, recs: [verifying(5), b] });
    assert.deepStrictEqual([free.human, free.ask.label, free.ask.why], [true, '設計を頼む', '']);
});

test('待っているあいだは、何を待っているかを出し、2 時間に数えない（D32・D42）', () => {
    const busy = { epic: 5, label: '検証' };
    const b = rec(9, { ahead: true });
    const v = aheadView(b, { now: 1e9, staleMs: 10, recs: [page(5), b], busy });
    assert.deepStrictEqual([v.human, v.again], [false, false]);
    assert.match(v.note, /#5 の「検証」/);
    for (const r of [verifying(7), rec(7, { stage: 'criteria', answers: [agree('story', 1)] })]) {
        const x = designView(r, { now: 1e9, staleMs: 10, busy });
        assert.deepStrictEqual([x.turn, x.stale], ['ai', false]);
        assert.match(x.note, /いまは #5 の「検証」を進めています/);
    }
    const stopped = aheadView(start(b), { now: 1e9, staleMs: 10, recs: [page(5)] });
    assert.deepStrictEqual([stopped.human, stopped.again], [true, true]);
});

test('並びのボタン: 相談が無ければ何も変えず、相談中は［ストーリーの案まで頼む］。押せないときは理由（G3）', () => {
    assert.strictEqual(askView(null, 9, []), null);
    assert.deepStrictEqual(askView(null, 9, [page(5)]), { label: 'ストーリーの案まで頼む', why: '', code: '' });
    assert.deepStrictEqual([askView(null, 9, [page(5), ready(6)]).code, askView(page(9, { stage: 'criteria', rest: { at: 1, why: 'quit' } }), 9, [page(5)]).code], ['slot', 'later']);
});

test('2 つめの相談が始まったあとで 1 つめが戻ると、2 つとも人間の番になる（D33）', () => {
    const a = verifying(5, { turn: 'human', draft: draft({ stage: 'verify', kind: 'changes' }) });
    const b = page(6);
    assert.deepStrictEqual([a, b].map((r) => designView(r, V).turn), ['human', 'human']);
    assert.deepStrictEqual(talksOf([a, b], 9), [5, 6]);
    assert.ok(designIsOpen(ready(9)), '案だけでも、分解などからは止めておく');
});

test('人間の番に出た案は、Icebox の EPIC でも作業机に出て、［いまはやらない］で外せる。相談中は、並びの用のまま（D42）', () => {
    const { humanAction } = require('../src/human-action');
    const { boardNeeds } = require('../src/aside');
    const item = (recs) => ({ issue: 9, title: '題', kind: 'EPIC', status: 'Icebox', labels: [], agreed: false, designBlock: 9, designAhead: aheadView(ready(9), { ...V, recs }) });
    const free = item([verifying(5), ready(9)]);
    const held = item([page(5), ready(9)]);
    assert.deepStrictEqual([humanAction(free).act, humanAction(free).button, humanAction(held)], ['design-ask', '設計を頼む', null]);
    assert.deepStrictEqual(boardNeeds({ items: [free] })[9], ['design-ahead-ready#1']);
    assert.ok(!(boardNeeds({ items: [held] })[9] || []).some((n) => n.startsWith('design-ahead')));
});

test('AI が進めている数: 案を作っているあいだだけ数える', () => {
    const { deskAiCount } = require('../src/monitor-desk');
    const it = (r) => ({ issue: 9, title: '題', kind: 'EPIC', status: 'Backlog', labels: [], designBlock: 9, designAhead: aheadView(r, { ...V, recs: [page(5), r] }) });
    assert.strictEqual(deskAiCount([it(start(rec(9, { ahead: true })))]).epics, 1);
    assert.strictEqual(deskAiCount([it(ready(9))]).epics, 0);
});
