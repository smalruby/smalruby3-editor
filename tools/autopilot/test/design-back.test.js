'use strict';
// SPDX-License-Identifier: MIT
/** design-back.test.js — 設計を前の答えまで戻す・やめる・止まった回数・閉じた EPIC（#6137・EPIC #6012 の G11・G12、D1・D13・D18・D19・D26・D28・D31・D37・D41・D48）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { designStep, designView, designIsOpen, designNext, designHolds } = require('../src/design');
const fx = require('./helpers/design-fixture');

const step = (rec, ev) => designStep(rec, { at: 100, ...ev });
const back = (rec, run, o) => step(rec, { type: 'back', run, count: rec.answers.length, ...o });
const view = (rec, o) => designView(rec, { now: 100, staleMs: 1000, ...o });
const wrong = { rows: { T1: { bad: true, words: '便りは 2 通り' } } };
/** ストーリーを 1 度直してから合意し、見本と基準の案を見ているところ */
function twice() {
    const again = fx.page(fx.answer(fx.atStory(), wrong), fx.storyPage);
    return fx.page(fx.answer(again), fx.criteriaPage);
}

test('戻すと、その答えも取り消して、そのときのページが、書いた「違う」と言葉の入った形で人間の番に出る（D13）', () => {
    const rec = twice();
    const first = rec.answers[0].run;
    const r = back(rec, first);
    assert.ok(r.ok, r.why);
    assert.deepStrictEqual([r.rec.turn, r.rec.stage, r.rec.draft, r.rec.answers.length], ['human', 'story', rec.answers[0].page, 0]);
    assert.deepStrictEqual(r.rec.form.rows.T1, { bad: true, words: '便りは 2 通り' });
    assert.strictEqual(r.rec.form.choices.Q1.choice, 0);
    assert.ok(r.rec.run > rec.run, '前のページ・前の AI と見分けられる、新しい回');
    assert.deepStrictEqual(r.rec.undone.map((a) => a.stage), ['story', 'story']);
    const sent = fx.answer(r.rec, { rows: { T1: { bad: false, words: '' } } });
    assert.deepStrictEqual([sent.stage, sent.turn], ['criteria', 'ai'], '直して送ると、先へ進む');
});

test('途中の答えまで戻すと、その前の答えは残る。取り消した答えは印だけで、ボタンは出さない（D13）', () => {
    const rec = twice();
    assert.ok(view(rec).history.every((h) => h.canBack && !h.undone));
    const r = back(rec, rec.answers[1].run).rec;
    assert.deepStrictEqual(r.answers.map((a) => a.run), [rec.answers[0].run]);
    assert.deepStrictEqual(view(r).history.map((h) => [h.canBack, h.undone]), [[true, false], [false, true]]);
    assert.ok(!step(r, { type: 'back', run: rec.answers[1].run, count: 1 }).ok, '取り消した答えには戻せない');
});

test('AI が作業中でも、止まっていても戻せる。作業中だった AI の結果・失敗は使わない（D13・D31）', () => {
    const working = fx.start(fx.answer(fx.atStory()));
    const r = back(working, working.answers[0].run).rec;
    assert.strictEqual(r.turn, 'human');
    for (const ev of [{ type: 'result', stage: 'criteria', draft: fx.criteriaPage }, { type: 'result', stage: 'story', draft: fx.storyPage }, { type: 'fail', reason: 'x' }, { type: 'beat' }]) {
        assert.ok(!step(r, { ...ev, run: working.run }).ok, ev.type);
    }
    const stopped = step(working, { type: 'fail', run: working.run, reason: 'x', final: true }).rec;
    assert.deepStrictEqual([back(stopped, working.answers[0].run).rec.stopped, back(stopped, working.answers[0].run).rec.stalls], [null, 0]);
});

test('検証で変わった所への答えまで戻すと、変わった所のページと、そのときの検証の途中が戻る（D41）', () => {
    const change = { id: 'C1', target: 'A1', text: '日付を足す', after: '題と日付が出る', why: '場面で足りなかった', earlier: fx.E };
    const page = fx.work(fx.ran(fx.toRun(), fx.bad()), 'fix', { changes: [change] });
    assert.strictEqual(page.turn, 'human');
    const after = fx.answer(page);
    const r = back(after, page.run).rec;
    assert.deepStrictEqual([r.stage, r.turn, r.draft, r.verify], ['verify', 'human', page.draft, page.verify]);
    const criteria = back(after, page.answers[1].run).rec;
    assert.deepStrictEqual([criteria.stage, criteria.verify], ['criteria', undefined], '検証の前まで戻せば、検証の途中は残らない');
});

test('まだ送っていない言葉は、戻しても「ここまでの答え」に残る（D20）', () => {
    const at = fx.atCriteria();
    const typed = step(at, { type: 'save', run: at.run, patch: { free: '色を変えたい' } }).rec;
    const r = back(typed, at.answers[0].run).rec;
    assert.match(JSON.stringify(view(r).history), /色を変えたい/);
    const late = step(r, { type: 'save', run: at.run, patch: { free: '遅れて届いた' } });
    assert.ok(late.ok && late.late);
    assert.match(late.rec.form.free, /遅れて届いた/);
});

test('言葉だけで「合意して、次へ」を選んだ答えは、その選びも戻る。ほかは「もう一度見る」から（D34）', () => {
    const agreed = fx.answer(fx.atStory(), { free: '題は短く', next: 'agree' });
    assert.strictEqual(back(agreed, agreed.answers[0].run).rec.form.next, 'agree');
    const plain = fx.answer(fx.atStory());
    assert.strictEqual(back(plain, plain.answers[0].run).rec.form.next, 'again');
});

test('別の画面で答えが進んでいたら戻さない（見ていない答えを取り消さない）', () => {
    const rec = twice();
    const r = back(rec, rec.answers[0].run, { count: 1 });
    assert.deepStrictEqual([r.ok, r.code], [false, 'moved']);
});

const handed = (o = {}) => ({ ...fx.ran(fx.toRun(), fx.passedOutcome()), ...o });
test('渡したあと・GitHub に書いているあいだは、戻す・やめるを断り、GitHub で止めることを伝える（D1）', () => {
    const h = handed();
    const write = { ...h, startedAt: 9, handoff: { ...h.handoff, step: 'write' } };
    for (const rec of [{ ...h, turn: 'done', doneAt: 50 }, write, { ...write, startedAt: null, turn: 'human', handoff: { ...write.handoff, sent: true } }]) {
        for (const ev of [{ type: 'back', run: rec.answers[0].run, count: rec.answers.length }, { type: 'quit' }]) {
            const r = step(rec, ev);
            assert.ok(!r.ok && /GitHub/.test(r.why), `${ev.type}: ${r.why}`);
        }
        assert.ok(view(rec).history.every((x) => !x.canBack) && !view(rec).canQuit);
        assert.match(view(rec).locked, /GitHub/, 'ボタンが無いわけを、画面にも出す');
    }
    assert.ok(back(h, h.answers[0].run).ok, '渡す前の確かめのあいだは戻せる');
});

test('やめると設計中でなくなり、作りかけは残る。もう一度頼むと、見ていたページから続けられる（G12・D26）', () => {
    const rec = twice();
    const q = step(rec, { type: 'quit' }).rec;
    assert.deepStrictEqual([designIsOpen(q), designNext([q], 100), designHolds([{ issue: 5 }], [q])], [false, null, {}]);
    assert.deepStrictEqual([q.draft, q.answers], [rec.draft, rec.answers]);
    assert.ok(!step(q, { type: 'answer', run: q.run, seen: {}, key: 'k' }).ok);
    assert.ok(step(q, { type: 'save', run: q.run, patch: { free: '残る' } }).ok, 'やめる直前の言葉は捨てない');
    const again = step(q, { type: 'ask', epic: 5 }).rec;
    assert.deepStrictEqual([again.turn, again.draft, again.answers.length, designIsOpen(again)], ['human', rec.draft, 2, true]);
});

test('AI が作業中にやめると、その結果は使わない。もう一度頼むと、次の回から続ける（D26・D31）', () => {
    const working = fx.start(fx.answer(fx.atStory()));
    const q = step(working, { type: 'quit' }).rec;
    assert.ok(!step(q, { type: 'result', run: working.run, stage: 'criteria', draft: fx.criteriaPage }).ok);
    assert.ok(!step(q, { type: 'start' }).ok);
    const again = step(q, { type: 'ask', epic: 5 }).rec;
    assert.deepStrictEqual([again.turn, again.stage, again.startedAt, designNext([again], 100)], ['ai', 'criteria', null, again]);
    assert.ok(again.run > working.run);
});

test('止まったと出たあとの結果は、［もう一度頼む］の前なら受け取り、あとなら捨てる（D18）', () => {
    const s = fx.start(fx.answer(fx.atStory()));
    const stalled = step(s, { type: 'stall', staleMs: 10 }).rec;
    const got = step(stalled, { type: 'result', run: s.run, stage: 'criteria', draft: fx.criteriaPage });
    assert.deepStrictEqual([got.ok, got.rec.turn, got.rec.stalls], [true, 'human', 0]);
    const again = step(stalled, { type: 'ask', epic: 5, stale: true }).rec;
    assert.deepStrictEqual([again.answers.length, again.stage], [1, 'criteria']);
    assert.ok(!step(again, { type: 'result', run: s.run, stage: 'criteria', draft: fx.criteriaPage }).ok);
});

test('止まった回数は、起動し直しても残る。3 回続けて止まったら「ホストで続ける」道を出す（D19・D37）', () => {
    let rec = fx.answer(fx.atStory());
    for (let i = 1; i <= 3; i++) {
        rec = step(fx.start(rec), { type: 'stall', staleMs: 10 }).rec;
        assert.strictEqual(rec.stalls, i);
        assert.ok(!step(rec, { type: 'stall', staleMs: 10 }).ok, '同じ止まりを 2 度数えない');
        assert.strictEqual(Boolean(view(rec, { staleMs: 10 }).hostText), i === 3, String(i));
        if (i === 1) { rec = step(rec, { type: 'restart' }).rec; assert.deepStrictEqual([rec.turn, rec.startedAt, rec.stalls], ['ai', null, 1]); }
        else if (i < 3) rec = step(rec, { type: 'ask', epic: 5, stale: true }).rec;
    }
    assert.match(view(rec, { staleMs: 10 }).hostText, /#5[\s\S]*ストーリー/);
    const alive = step(rec, { type: 'beat', run: rec.run }).rec;
    assert.strictEqual(alive.stalls, 2, '動いていたと分かったら、数えたことを取り消す');
});

test('案を作れずに止まったことも、1 回と数える。まだ止まっていないものは数えない', () => {
    const s = fx.start(fx.answer(fx.atStory()));
    assert.ok(!step(s, { type: 'stall', staleMs: 1e6 }).ok);
    const stopped = step(s, { type: 'fail', run: s.run, reason: 'x', final: true }).rec;
    assert.strictEqual(stopped.stalls, 1);
    assert.strictEqual(step(stopped, { type: 'ask', epic: 5 }).rec.stalls, 1);
});

test('閉じられた EPIC の設計は、消さずに休む。知らせを見たあとも、開き直せば続きから（D28・D48）', () => {
    const s = fx.start(fx.answer(fx.atStory()));
    const c = step(s, { type: 'closed' }).rec;
    assert.deepStrictEqual([c.rest.why, designIsOpen(c), c.answers.length], ['closed', false, 1]);
    assert.ok(!step(c, { type: 'result', run: s.run, stage: 'criteria', draft: fx.criteriaPage }).ok);
    assert.ok(!step(c, { type: 'closed' }).ok, '巡回ごとに書き直さない');
    const seen = step(c, { type: 'seen' }).rec;
    assert.ok(seen.rest.seen);
    assert.strictEqual(step(seen, { type: 'ask', epic: 5 }).rec.stage, 'criteria');
    assert.strictEqual(step({ ...s, turn: 'done' }, { type: 'closed' }).rec, null, '渡したあとの記録は、閉じたら要らない');
});

test('止まったあとに失敗で次の回へ進んだら、次の止まりは別に数え、動いている印で前の回の分を取り消さない（D19・D37）', () => {
    const s = fx.start(fx.answer(fx.atStory()));
    const stalled = step(s, { type: 'stall', staleMs: 10 }).rec;
    const next = fx.start(step(stalled, { type: 'fail', run: s.run, reason: 'x' }).rec);
    assert.strictEqual(step(next, { type: 'beat', run: next.run }).rec.stalls, 1);
    assert.strictEqual(step(next, { type: 'stall', staleMs: 10 }).rec.stalls, 2);
});
