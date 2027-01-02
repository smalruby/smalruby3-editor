'use strict';
/** design.test.js — 設計の段・番の状態の機械（#6126・EPIC #6012 の G3・G4・G7、D12・D18・D19・D28・D29・D31・D42）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    DESIGN_STAGES, DESIGN_MAX_TRIES, designStep, designDraftProblems, designResultErrors, designView, designOwner, designIsOpen, designHolds, designNext, normalizeDesignRecord,
} = require('../src/design');

const NONE = '無かった（探した言葉: 便りの題・お知らせ）';
const EARLIER = '便りは 1 画面に収める（2026-12-10・#3141）';
const item = (id, o = {}) => ({ id, text: `先生が便りを ${id} 通り出せる`, earlier: EARLIER, ...o });
const question = (id, o = {}) => ({ id, text: 'だれに見せますか', earlier: NONE, options: ['先生だけ', '生徒にも'], recommend: 0, ...o });
const draft = (o = {}) => ({ stage: 'story', summary: '先生が便りを出せるようにする', items: [item('T1')], questions: [question('Q1')], ...o });
const ask = (rec = null, at = 100) => designStep(rec, { type: 'ask', epic: 5, title: '題', at });
const started = () => designStep(ask().rec, { type: 'start', at: 200 }).rec;
const result = (rec, o = {}) => designStep(rec, { type: 'result', run: rec.run, stage: rec.stage, draft: draft(), at: 300, ...o });

test('頼むと、ストーリーの段の AI の番で始まる。頼み直しても回が進まない（G3）', () => {
    const r = ask();
    assert.ok(r.ok);
    assert.deepStrictEqual([r.rec.epic, r.rec.stage, r.rec.turn, r.rec.run, r.rec.askedAt], [5, 'story', 'ai', 1, 100]);
    assert.ok(designNext([r.rec]));
    const again = ask(r.rec, 999);
    assert.strictEqual(again.ok, false);
    assert.strictEqual(again.rec, r.rec);
});

test('案が届くと人間の番になり、案と AI が動いた時刻が残る', () => {
    const r = result(started());
    assert.ok(r.ok);
    assert.deepStrictEqual([r.rec.turn, r.rec.stage, r.rec.aiAt], ['human', 'story', 300]);
    assert.strictEqual(r.rec.draft.items[0].id, 'T1');
    assert.strictEqual(designNext([r.rec]), null);
});

test('いまの回・いまの段に合わない結果、AI の番でない結果は、使わずに捨てる（G7・D31）', () => {
    const s = started();
    for (const o of [{ run: s.run - 1 }, { run: s.run + 1 }, { stage: 'criteria' }, { stage: 'handoff' }]) {
        const r = result(s, o);
        assert.strictEqual(r.ok, false, JSON.stringify(o));
        assert.strictEqual(r.rec, s);
    }
    const human = result(s).rec;
    assert.strictEqual(result(human).ok, false);
    assert.strictEqual(designStep(null, { type: 'result', run: 1, stage: 'story', draft: draft(), at: 1 }).ok, false);
});

test('ストーリーに合意する前に、見本・基準・検証・渡すの中身が混ざった案は差し戻す（G7）', () => {
    for (const o of [{ stage: 'criteria' }, { criteria: [{ id: 'G1' }] }, { mock: '<html>' }, { handoff: true }]) {
        assert.ok(designDraftProblems(draft(o), 'story').length, JSON.stringify(o));
    }
    assert.deepStrictEqual(designDraftProblems(draft(), 'story'), []);
});

test('前の決めの無い質問・項目は、人間に見せずに AI へ差し戻す。理由を次の回に渡す（D12）', () => {
    for (const earlier of [undefined, '', '無かった', '前に決めた']) {
        const r = result(started(), { draft: draft({ questions: [question('Q1', { earlier })] }) });
        assert.ok(r.ok);
        assert.deepStrictEqual([r.rec.turn, r.rec.run, r.rec.draft], ['ai', 2, null], String(earlier));
        assert.match(r.rec.problems.join(), /Q1.*前の決め/);
        assert.ok(designNext([r.rec]));
    }
    assert.match(designDraftProblems(draft({ items: [item('T1', { earlier: '' })] }), 'story').join(), /T1.*前の決め/);
});

test('案の形: 項目が無い・番号が重なる・選択肢が 1 つの質問は差し戻す。形の壊れた値でも落ちない', () => {
    const bad = [{ items: [] }, { items: [item('T1'), item('T1')] }, { questions: [question('T1')] }, { questions: [question('Q1', { options: ['1 つ'] })] },
        { questions: [question('Q1', { recommend: 5 })] }, { summary: '' }, { items: [null] }, { questions: 'x' }, { items: [item('<b>')] }];
    for (const o of bad) assert.ok(designDraftProblems(draft(o), 'story').length, JSON.stringify(o));
    for (const v of [null, 'x', []]) assert.ok(designDraftProblems(v, 'story').length);
});

test(`AI が失敗・差し戻しを ${DESIGN_MAX_TRIES} 回続けたら、人間の番に出して止まる。黙って回り続けない`, () => {
    for (const fail of [(r) => designStep(r, { type: 'fail', run: r.run, reason: '時間切れ', at: 400 }).rec, (r) => result(r, { draft: draft({ items: [] }) }).rec]) {
        let rec = started();
        for (let i = 1; i < DESIGN_MAX_TRIES; i++) {
            rec = fail(rec);
            assert.strictEqual(rec.turn, 'ai');
            rec = designStep(rec, { type: 'start', at: 500 }).rec;
        }
        rec = fail(rec);
        assert.deepStrictEqual([rec.turn, Boolean(rec.stopped)], ['human', true]);
        assert.strictEqual(designNext([rec]), null);
        const again = designStep(rec, { type: 'ask', epic: 5, title: '題', at: 600 });
        assert.ok(again.ok);
        assert.deepStrictEqual([again.rec.turn, again.rec.stopped, again.rec.tries], ['ai', null, 0]);
        assert.ok(again.rec.run > rec.run);
    }
});

test('起動し直すと、動いていた回を捨てて同じ段をもう一度始める。答えと案は残す（D19）', () => {
    const s = { ...started(), answers: [{ stage: 'story' }] };
    const r = designStep(s, { type: 'restart', at: 500 });
    assert.ok(r.ok);
    assert.deepStrictEqual([r.rec.turn, r.rec.stage, r.rec.run, r.rec.startedAt, r.rec.answers.length, r.rec.tries], ['ai', 'story', s.run + 1, null, 1, s.tries]);
    assert.strictEqual(result(r.rec, { run: s.run }).ok, false); // 前の回の結果
    const human = result(s).rec;
    assert.strictEqual(designStep(human, { type: 'restart', at: 500 }).rec, human);
    const waiting = ask().rec;
    assert.strictEqual(designStep(waiting, { type: 'restart', at: 500 }).rec, waiting);
});

test('EPIC が閉じたら記録を消す。あとから届いた結果は捨てる（D28）', () => {
    const r = designStep(started(), { type: 'close', at: 1 });
    assert.deepStrictEqual([r.ok, r.rec], [true, null]);
});

test('まだ作っていない操作（戻す・やめる・検証・渡す）と知らない操作は、何も変えない', () => {
    const rec = result(started()).rec;
    for (const type of ['back', 'quit', 'verified', 'handoff', 'nazo']) {
        const r = designStep(rec, { type, at: 1 });
        assert.deepStrictEqual([r.ok, r.rec], [false, rec], type);
    }
});

test('AI は 1 つずつ。頼んだ順に始め、動いているものがあれば始めない（D16）', () => {
    const a = { ...ask(null, 200).rec, epic: 1 };
    const b = { ...ask(null, 100).rec, epic: 2 };
    assert.strictEqual(designNext([a, b]).epic, 2);
    assert.strictEqual(designNext([a, designStep(b, { type: 'start', at: 300 }).rec]), null);
});

test('見え方: 4 つの段の済み・いま・先と、番の言葉（G4）', () => {
    const v = designView(ask().rec, { now: 200, staleMs: 1000, running: false });
    assert.deepStrictEqual(v.stages.map((s) => [s.label, s.state]), [['ストーリー', 'now'], ['見本と基準', 'todo'], ['検証', 'todo'], ['autopilot に渡す', 'todo']]);
    assert.deepStrictEqual([v.turn, v.who], ['ai', 'AI の番']);
    assert.match(v.note, /始まります|待って/);
    assert.match(designView(started(), { now: 250, staleMs: 1000, running: true }).note, /ストーリーの案を作っています/);
    assert.deepStrictEqual(designView(result(started()).rec, { now: 400, staleMs: 1000 }).who, '人間の番');
    const verify = designView({ ...started(), stage: 'verify' }, { now: 250, staleMs: 1000, running: true });
    assert.deepStrictEqual(verify.stages.map((s) => s.state), ['done', 'done', 'now', 'todo']);
    const done = designView({ ...started(), stage: 'handoff', turn: 'done' }, { now: 250, staleMs: 1000 });
    assert.deepStrictEqual([done.who, done.stages.map((s) => s.state)], ['渡した', ['done', 'done', 'done', 'now']]);
    assert.strictEqual(DESIGN_STAGES.length, 4);
});

test('AI が最後に動いてから長く止まったら人間の番に見せる。始まるのを待つあいだは数えない（G11・D18・D42）', () => {
    const o = { now: 200 + 1001, staleMs: 1000, running: true };
    assert.deepStrictEqual([designView(started(), o).turn, designView(started(), o).stale], ['human', true]);
    assert.strictEqual(designView(started(), { ...o, now: 1200 }).turn, 'ai');
    assert.strictEqual(designView(ask().rec, { ...o, now: 1e9 }).turn, 'ai');
});

test('だれかが設計中なら、だれが進めているかを返す。止まった印・済んだ印では聞かない（D29）', () => {
    assert.strictEqual(designOwner({ issue: 5 }), null);
    for (const state of ['designing', 'asking', 'reading']) assert.match(designOwner({ issue: 5, turn: { state, note: 'まとめ役' } }).text, /セッション/);
    assert.match(designOwner({ issue: 5, turn: { state: 'designing', note: 'まとめ役が設計中' } }).text, /まとめ役が設計中/);
    assert.match(designOwner({ issue: 5, epicWait: '別のセッションが設計中' }).text, /EPIC なに待ち.*別のセッションが設計中/);
    assert.strictEqual(designOwner({ issue: 5, turn: { state: 'done' }, epicWait: ' ' }), null);
    assert.strictEqual(designOwner({ issue: 5, turn: { state: 'checking' } }), null);
});

test('設計中の EPIC と、その子は、ほかの段に動かさない', () => {
    const rec = ask().rec;
    const items = [{ issue: 5, kind: 'EPIC' }, { issue: 6, parent: { number: 5 } }, { issue: 7, parent: { number: 6 } }, { issue: 8 }];
    assert.deepStrictEqual(designHolds(items, [rec]), { 5: 5, 6: 5, 7: 5 });
    assert.deepStrictEqual(designHolds(items, [{ ...rec, turn: 'done', stage: 'handoff' }]), {});
    assert.ok(designIsOpen(rec) && !designIsOpen(null));
});

test('結果の design の検証: 案か、段・回の欠けた結果を読み分ける', () => {
    assert.deepStrictEqual(designResultErrors({ run: 1, epic: 5, draft: draft() }), []);
    for (const v of [null, {}, { run: '1', epic: 5, draft: draft() }, { run: 1, draft: draft() }, { run: 1, epic: 5 }]) assert.ok(designResultErrors(v).length, JSON.stringify(v));
});

test('ファイルから読んだ記録は、形の合うものだけ使う', () => {
    const rec = result(started()).rec;
    assert.deepStrictEqual(normalizeDesignRecord(JSON.parse(JSON.stringify(rec))), rec);
    for (const v of [null, [], {}, { ...rec, stage: 'x' }, { ...rec, turn: 'x' }, { ...rec, epic: '5' }, { ...rec, run: 0 }]) assert.strictEqual(normalizeDesignRecord(v), null);
});
