'use strict';
/** release-draft.test.js — 確認の画面の書きかけの決まり（#6076・B12・D15・D19・D20・D27・D30・D34）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const d = require('../src/release-draft');

const data = (o = {}) => ({ round: 5, points: [{ id: 'R1', title: '1 行が出る' }, { id: 'R2', title: '音が鳴る', needsReal: '本物' }], decisions: [{ id: 'D1', tier: 'now', title: '決めて' }],
    prefill: { results: {}, decisions: {} }, ...o });
const patch = (o, now = 100, base = null) => {
    const c = d.cleanPatch({ issue: 7, round: 5, ...o }, now);
    assert.ok(c.ok, c.error);
    return d.applyPatch(base, c, { now });
};

test('書きかけ: 変えた観点だけを重ね、ほかの画面で書いたものを消さない', () => {
    const a = patch({ results: { R1: { verdict: 'ok', title: '1 行が出る' } } });
    const b = patch({ results: { R2: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } }, comment: '気づき' }, 200, a);
    const v = d.visibleAnswers(b, data());
    assert.deepStrictEqual([v.results.R1.verdict, v.results.R2.verdict, v.results.R2.note, v.comment], ['ok', 'ng', '鳴らない', '気づき']);
});
test('書きかけ: 形の悪いもの・長すぎるものは受けない', () => {
    for (const bad of [null, {}, { issue: 7 }, { issue: 7, round: 5, results: { '<b>': { verdict: 'ok' } } }, { issue: 7, round: 5, results: { R1: { verdict: 'x' } } },
        { issue: 7, round: 5, results: { __proto__x: {} } }, { issue: 7, round: 5, results: [] }, { issue: 7, round: 5, comment: 3 }, { issue: 7, round: 5, comment: 'x'.repeat(d.MAX_DRAFT_TEXT + 1) },
        { issue: 7, round: 5, decisions: { D1: { choice: 'x' } } }, { issue: 7, round: 5, event: 'x' }]) assert.strictEqual(d.cleanPatch(bad, 1).ok, false, JSON.stringify(bad).slice(0, 80));
});
test('AI の番に変わったあとに選んだ答えだけを消す。言葉と、前から選んでいた答えは残る（D19）', () => {
    const a = patch({ results: { R1: { verdict: 'ok' } } }, 100);
    const b = patch({ results: { R2: { verdict: 'ng', note: '鳴らない' } }, decisions: { D1: { choice: 'comment', note: 'こうして' } } }, 300, a);
    const s = d.settleDraft(b, 200);
    const v = d.visibleAnswers(s, data());
    assert.deepStrictEqual([v.results.R1.verdict, v.results.R2.verdict, v.results.R2.note, v.decisions.D1.choice, v.decisions.D1.note], ['ok', null, '鳴らない', null, 'こうして']);
    assert.strictEqual(d.settleDraft(a, 200), a, '変わらなければ同じもの');
    // 言葉だけを書き足しても、選んだ時刻は変わらない
    const typed = patch({ results: { R1: { verdict: 'ok', note: 'x' } } }, 300, a);
    assert.strictEqual(d.visibleAnswers(d.settleDraft(typed, 200), data()).results.R1.verdict, 'ok');
    // 閉じているあいだに届いたもの: 言葉だけを残す
    const c = d.cleanPatch({ issue: 7, round: 5, results: { R2: { verdict: 'ok', note: '追記' } } }, 400);
    const shut = d.applyPatch(a, c, { now: 400, shut: true });
    assert.deepStrictEqual([shut.results.R2.verdict, shut.results.R2.note], [null, '追記']);
});
test('次の回: 題が同じ観点に引き継ぐ。無くなった観点の言葉は「ほかに気づいたこと」へ移す。答え済みの回なら、選んだ答えは消す', () => {
    const a = patch({ results: { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ng', note: '鳴らない', title: '音が鳴る' } }, comment: '気づき' });
    const next = data({ round: 6, points: [{ id: 'R1', title: '別' }, { id: 'R3', title: '1 行が出る' }] });
    const c = d.carryDraft(a, next, { answered: false });
    const v = d.visibleAnswers(c, next);
    assert.strictEqual(c.round, 6);
    assert.deepStrictEqual([v.results.R3.verdict, v.results.R1.verdict], ['ok', null]);
    assert.strictEqual(v.comment, '気づき\n「音が鳴る」: 鳴らない');
    assert.strictEqual(d.visibleAnswers(d.carryDraft(a, next, { answered: true }), next).results.R3.verdict, null);
    assert.strictEqual(d.carryDraft(a, data(), { answered: false }), a, '同じ回なら、そのまま');
});
test('送る中身: ［よい］のときの言葉は届けない（D15）。引き継いだ観点の印はそのまま。足りないものを挙げる（D3）', () => {
    const src = data({ points: [{ id: 'R1', title: 'a' }, { id: 'R2', title: 'b' }, { id: 'R3', title: 'c', carriedFrom: 4 }], prefill: { results: { R3: { verdict: 'ok', note: 'round 4 で OK・引き継ぎ', resolved: true } }, decisions: {} } });
    const a = patch({ results: { R1: { verdict: 'ok', note: '隠れた言葉' }, R2: { verdict: 'ng' } } });
    const v = d.visibleAnswers(a, src);
    const body = d.answersToSend(v, src);
    assert.deepStrictEqual(body.results, [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '' }, { id: 'R3', verdict: 'ok', note: 'round 4 で OK・引き継ぎ', resolved: true }]);
    assert.deepStrictEqual(d.lacking(v, src), { points: [], words: ['R2'], decisions: ['D1'] });
    assert.deepStrictEqual(d.lacking(d.visibleAnswers(null, src), src).points, ['R1', 'R2'], '引き継いだ観点は数えない');
    const full = patch({ results: { R2: { verdict: 'ng', note: '変' } }, decisions: { D1: { choice: 'recommended' } } }, 1, a);
    assert.strictEqual(d.lackingText(d.lacking(d.visibleAnswers(full, src), src)), '');
});
test('見えているものと保存したものを比べる（D30）。空と無しは同じに見る', () => {
    const a = patch({ results: { R1: { verdict: 'ng', note: 'x' } } });
    const v = d.visibleAnswers(a, data());
    assert.strictEqual(d.sameAnswers({ results: { R1: { verdict: 'ng', note: 'x' } }, decisions: {}, comment: '' }, v, data()), true);
    assert.strictEqual(d.sameAnswers({ results: { R1: { verdict: 'ng', note: 'y' } }, decisions: {}, comment: '' }, v, data()), false);
    assert.strictEqual(d.sameAnswers({ results: { R1: { verdict: 'ng', note: 'x' } }, decisions: {}, comment: 'z' }, v, data()), false);
});
test('送り終えた言葉は消え、送っていない言葉だけが残る（D20）', () => {
    const a = patch({ results: { R1: { verdict: 'ok', note: '隠れた' }, R2: { verdict: 'ng', note: '鳴らない' } }, comment: '気づき' });
    const review = { results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '鳴らない' }], comment: '気づき', decisions: [] };
    assert.strictEqual(d.dropSent(a, review), null);
    const more = patch({ results: { R2: { verdict: 'ng', note: '鳴らない。もう 1 つ' } } }, 300, a);
    const left = d.dropSent(more, review);
    assert.deepStrictEqual([left.results.R2.verdict, left.results.R2.note, left.comment], [null, '鳴らない。もう 1 つ', '']);
});
test('片づけ: 閉じた Issue の書きかけは 30 日残してから消す。開いているものは消さない', () => {
    const day = 86400000;
    const drafts = { 1: { updatedAt: 0 }, 2: { updatedAt: 0 }, 3: { updatedAt: 20 * day } };
    assert.deepStrictEqual(Object.keys(d.pruneDrafts(drafts, [{ issue: 1, status: 'In Progress' }, { issue: 2, status: 'Close' }, { issue: 3, status: 'Close' }], 31 * day)), ['1', '3']);
});
test('時刻: 開く・閉じる・離れるを、確認ページと同じ種類で残す。最初の答えの時刻も付く', () => {
    let x = patch({ event: 'open' }, 1000);
    x = patch({ event: 'open' }, 1100, x);
    x = patch({ results: { R1: { verdict: 'ok' } } }, 2000, x);
    x = patch({ event: 'close' }, 3000, x);
    x = patch({ event: 'open' }, 5000, x);
    x = patch({ event: 'away', from: 5500 }, 5500 + 16 * 60000, x);
    assert.deepStrictEqual(x.events.map((e) => e.type), ['start', 'first-answer', 'pause', 'resume', 'away']);
});
test('claude.ai のページの答えが先に届いても、モニターで書きかけた言葉は消さない（D26）', () => {
    const a = patch({ results: { R1: { verdict: 'ng', note: 'ボタンが小さい' } }, comment: '気づき' });
    const page = { results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '' }], comment: '', decisions: [] };
    const left = d.dropSent(a, page);
    assert.deepStrictEqual([left.results.R1.verdict, left.results.R1.note, left.comment], [null, 'ボタンが小さい', '気づき']);
    // AI の番に変わって選んだ答えが消えたあとでも同じ
    assert.strictEqual(d.dropSent(d.settleDraft(a, 50), page).results.R1.note, 'ボタンが小さい');
});
test('送る中身: 決定待ちで、替えたあとに隠れた言葉・別の案は届けず、送り終えたら消える（D15）', () => {
    const src = data({ decisions: [{ id: 'D1', tier: 'now', title: '決めて' }, { id: 'D2', tier: 'now', title: 'もう 1 つ' }] });
    const a = patch({ results: { R1: { verdict: 'ok' }, R2: { verdict: 'ok' } }, decisions: { D1: { choice: 'recommended', note: 'やめた言葉', alternative: '案 B' }, D2: { choice: 'comment', note: 'こうして', alternative: '案 B' } } });
    const sent = d.answersToSend(d.visibleAnswers(a, src), src);
    assert.deepStrictEqual(sent.decisions.map((x) => [x.choice, x.note, x.alternative]), [['recommended', '', ''], ['comment', 'こうして', '']]);
    assert.strictEqual(d.dropSent(a, sent), null);
});
