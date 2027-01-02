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
test('書きかけ: 形の悪いものは受けない', () => {
    for (const bad of [null, {}, { issue: 7 }, { issue: 7, round: 5, results: { '<b>': { verdict: 'ok' } } }, { issue: 7, round: 5, results: { R1: { verdict: 'x' } } },
        { issue: 7, round: 5, results: { __proto__x: {} } }, { issue: 7, round: 5, results: [] }, { issue: 7, round: 5, comment: 3 },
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
test('送る中身: ［よい］のときの言葉は届けない（D15）。引き継いだ観点は届けない（D13）。足りないものを挙げる（D3）', () => {
    const src = data({ points: [{ id: 'R1', title: 'a' }, { id: 'R2', title: 'b' }, { id: 'R3', title: 'c', carriedFrom: 4 }], prefill: { results: { R3: { verdict: 'ok', note: 'round 4 で OK・引き継ぎ', resolved: true } }, decisions: {} } });
    const a = patch({ results: { R1: { verdict: 'ok', note: '隠れた言葉' }, R2: { verdict: 'ng' } } });
    const v = d.visibleAnswers(a, src);
    const body = d.answersToSend(v, src);
    assert.deepStrictEqual(body.results, [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '' }]);
    const only = { ...src, points: [src.points[2]] };
    assert.deepStrictEqual(d.answersToSend(d.visibleAnswers(null, only), only).results.map((r) => r.id), ['R3'], '全部が引き継ぎの回だけは、空にしない');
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

// ---- 絵の印（#6077） ----
const mark = (o = {}) => ({ n: 1, round: 5, version: 'abcdef1', file: 'R2-0123456789ab.png', x: 88, y: 42, ...o });
test('印 × 言葉: 印だけ・言葉だけ・両方なら送れ、どちらも無ければ足りない（D3）', () => {
    for (const [note, marks, lack] of [['', [], ['R2']], ['', [mark()], []], ['言葉', [], []], ['言葉', [mark()], []], ['  ', [], ['R2']]]) {
        const v = d.visibleAnswers(patch({ results: { R1: { verdict: 'ok' }, R2: { verdict: 'ng', note, marks } } }), data());
        assert.deepStrictEqual(d.lacking(v, data()).words, lack, JSON.stringify([note, marks.length]));
        assert.deepStrictEqual(d.answersToSend(v, data()).results[1].marks, marks.length ? marks : undefined);
    }
});
test('印: ［よい］に替えると届かず、書きかけには残る。戻すとまた届く（D15）', () => {
    const a = patch({ results: { R2: { verdict: 'ok', note: '言葉', marks: [mark()] } } });
    const v = d.visibleAnswers(a, data());
    assert.deepStrictEqual([v.results.R2.marks.length, d.answersToSend(v, data()).results[0].marks], [1, undefined]);
    const back = patch({ results: { R2: { verdict: 'ng', note: '言葉', marks: [mark()] } } }, 200, a);
    assert.strictEqual(d.answersToSend(d.visibleAnswers(back, data()), data()).results[0].marks.length, 1);
});
test('印: 形の悪いものは書きかけでも受けない。見えている印と違えば、違う答えと見る（D30）', () => {
    assert.strictEqual(d.cleanPatch({ issue: 7, round: 5, results: { R2: { verdict: 'ng', note: '', marks: [mark({ x: 300 })] } } }, 1).ok, false);
    const v = d.visibleAnswers(patch({ results: { R2: { verdict: 'ng', note: '', marks: [mark()] } } }), data());
    const seen = (marks) => ({ results: { R2: { verdict: 'ng', note: '', marks } }, decisions: {}, comment: '' });
    assert.deepStrictEqual([d.sameAnswers(seen([mark()]), v, data()), d.sameAnswers(seen([]), v, data()), d.sameAnswers(seen([mark({ x: 1 })]), v, data()), d.sameAnswers(seen('x'), v, data())], [true, false, false, false]);
});
test('印: AI の番に変わったあと・閉じているあいだに付けたものも残り、選んだ答えだけが消える（D19）', () => {
    const a = patch({ results: { R2: { verdict: 'ng', note: '', marks: [mark()] } } }, 300);
    const s = d.settleDraft(a, 200);
    assert.deepStrictEqual([s.results.R2.verdict, s.results.R2.marks.length], [null, 1]);
    const c = d.cleanPatch({ issue: 7, round: 5, results: { R2: { verdict: 'ng', note: '', marks: [mark(), mark({ n: 2 })] } } }, 400);
    assert.strictEqual(d.applyPatch(a, c, { now: 400, shut: true }).results.R2.marks.length, 2);
});
test('印: 送り終えたら消え、届いていない印は残る（D20・D26）', () => {
    const a = patch({ results: { R2: { verdict: 'ng', note: '', marks: [mark()] } } });
    const sent = (r) => ({ results: [{ id: 'R2', note: '', ...r }], comment: '', decisions: [] });
    assert.strictEqual(d.dropSent(a, sent({ verdict: 'ng', marks: [mark()] })), null);
    assert.strictEqual(d.dropSent(a, sent({ verdict: 'ng', marks: [] })).results.R2.marks.length, 1);
    assert.strictEqual(d.dropSent(a, sent({ verdict: 'ok' })).results.R2.marks.length, 1);
    const both = patch({ results: { R2: { verdict: 'ng', note: '言葉', marks: [mark()] } } });
    assert.strictEqual(d.dropSent(both, sent({ verdict: 'ng', note: '言葉' })).results.R2.marks.length, 1, '言葉だけ届いても、印は残る');
});
test('印: 次の回へ持ち越す。観点が無くなったら、気づきの欄に場所を書いて残す', () => {
    const a = patch({ results: { R2: { verdict: 'ng', note: '', marks: [mark()], title: '音が鳴る' } } });
    const same = data({ round: 6, points: [{ id: 'R3', title: '音が鳴る' }] });
    assert.deepStrictEqual(d.visibleAnswers(d.carryDraft(a, same, { answered: false }), same).results.R3.marks, [mark()]);
    const gone = data({ round: 6, points: [{ id: 'R1', title: '別' }] });
    assert.match(d.carryDraft(a, gone, { answered: false }).comment, /「音が鳴る」: .*印 1: 左から 88%・上から 42%（右の中ほど）/);
});
test('印が全部で多すぎるときは、送る前に知らせる', () => {
    const many = (k, f) => Array.from({ length: k }, (_, i) => mark({ n: i + 1, file: f(i) }));
    const half = many(60, (i) => `R2-${String(Math.floor(i / 20)).repeat(12)}.png`);
    const v = d.visibleAnswers(patch({ results: { R1: { verdict: 'ng', note: '', marks: half }, R2: { verdict: 'ng', note: '', marks: half } } }), data());
    assert.match(d.tooLongText(v), /印が多すぎ/);
});
test('版が変わって見直す観点は、選んだ答えだけを戻す。印と言葉は残り、書いた版が付く。書き直すと消える（D6・D37）', () => {
    const mark = { n: 1, round: 5, version: 'aaaaaaa', file: 'R2-0123456789ab.png', x: 1, y: 2 };
    const a = patch({ results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '鳴らない', marks: [mark] } } });
    const b = d.resetPoints(a, ['R2', 'R9'], 'aaaaaaa');
    assert.deepStrictEqual([b.results.R1, b.results.R2.verdict, b.results.R2.note, b.results.R2.marks, b.results.R2.wordsFrom], [a.results.R1, null, '鳴らない', [mark], 'aaaaaaa']);
    assert.strictEqual(d.resetPoints(a, ['R9'], 'aaaaaaa'), a);
    const again = patch({ results: { R2: { verdict: 'ng', note: '鳴らない', marks: [mark] } } }, 300, b);
    assert.deepStrictEqual(d.answersToSend(d.visibleAnswers(again, data()), data()).results[1], { id: 'R2', verdict: 'ng', note: '鳴らない', marks: [mark], wordsFrom: 'aaaaaaa' });
    assert.strictEqual(patch({ results: { R2: { verdict: 'ng', note: '新しい言葉' } } }, 400, again).results.R2.wordsFrom, undefined);
});
test('観点の文が変わったら未回答に戻し、無くなった観点と引き継いだ観点の言葉は気づきの欄へ移す（D12・D28）', () => {
    const pts = [{ id: 'R1', title: 'a', sig: '11111111' }, { id: 'R2', title: 'b', sig: '22222222' }, { id: 'R3', title: 'c', sig: '33333333' }, { id: 'R4', title: 'd', sig: '44444444' }];
    const res = (verdict, note, p) => ({ verdict, note, title: p.title, sig: p.sig });
    const a = patch({ results: { R1: res('ok', '', pts[0]), R2: res('ng', '変', pts[1]), R3: res('ng', '消える', pts[2]), R4: res('ng', '引き継ぐ', pts[3]) } });
    assert.strictEqual(d.carryDraft(a, { round: a.round, points: pts, decisions: [] }, { answered: false }), a, '同じ回で、何も変わっていない');
    for (const round of [a.round, a.round + 1]) {
        const now = { round, decisions: [], points: [{ ...pts[0], id: 'R2' }, { ...pts[1], id: 'R1', sig: '99999999' }, { ...pts[3], carriedFrom: 4 }] };
        const b = d.carryDraft(a, now, { answered: false });
        assert.deepStrictEqual([b.results.R2.verdict, b.results.R1.verdict, b.results.R1.note, Object.keys(b.results).sort()], ['ok', null, '変', ['R1', 'R2']], `round ${round}`);
        assert.match(b.comment, /「c」: 消える\n「d」: 引き継ぐ/);
    }
});

test('長すぎる言葉だけを外して、ほかは保存できる。どこが何字かが分かる文になる', () => {
    const long = 'x'.repeat(d.MAX_DRAFT_TEXT + 1);
    const p = d.cleanPatch({ issue: 7, round: 5, comment: long, notYet: long, results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: long } }, decisions: { D1: { choice: 'comment', note: long } } }, 1);
    assert.deepStrictEqual([p.ok, p.long.map((x) => x.id)], [true, ['R2', 'D1', 'comment', 'notYet']]);
    const rest = d.withoutLong(p);
    assert.deepStrictEqual([Object.keys(rest.results), Object.keys(rest.decisions), rest.comment, rest.notYet], [['R1'], [], null, undefined]);
    const at = (max) => `（送れるのは ${max} 字まで。いま ${d.MAX_DRAFT_TEXT + 1} 字）`;
    assert.ok(d.longText(p.long).startsWith(`言葉が長すぎて保存できません: R2${at(2000)}・決定待ちの D1${at(2000)}・ほかに気づいたこと${at(4000)}・［まだ出さない］の理由${at(2000)}。短くしてください。`), d.longText(p.long));
    const alt = d.cleanPatch({ issue: 7, round: 5, decisions: { D1: { choice: 'alternative', alternative: long, note: long } } }, 1);
    assert.ok(d.longText(alt.long).includes(`決定待ちの D1${at(2000)}・決定待ちの D1 の別の案${at(500)}`), d.longText(alt.long));
    const edge = d.cleanPatch({ issue: 7, round: 5, comment: 'x'.repeat(d.MAX_DRAFT_TEXT) }, 1);
    assert.deepStrictEqual([edge.long, d.longText(edge.long)], [[], '']);
});
