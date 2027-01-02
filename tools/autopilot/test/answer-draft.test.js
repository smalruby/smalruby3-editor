'use strict';
/** 答えの書きかけと、1 回だけ届ける決まり（#6129・J7〜J9・D17・D20・D22〜D27）。Mac と iPhone で同じ関数を使う。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const D = require('../src/answer-draft');
const { createAnswerStore, answerOnce, recordHitlQuestions } = require('../src/monitor-answers');
const { planMonitorQuestionsComment, monitorAnswerMarker } = require('../src/phases');
const { mergeSettings, DEFAULT_SETTINGS } = require('../src/settings');

const T = 1_800_000_000_000;
const MIN = 60_000;
const QS = [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] }, { id: 'q2', text: '言葉', options: [] }];
const entry = (o = {}) => ({ issue: 5, round: 1, status: 'open', questions: QS, answers: [], ...o });
const ans = (q, key, note, at) => ({ q, key, note, at });
const write = (d, q, change, now = T, id = 'n1') => D.writeAnswer(d, q, change, now, id);
const fresh = (o) => D.adoptAnswers(null, entry(o), T, 'n0');
/** 置き場と受け口。now は動かせる */
function desk(opts = {}) {
    const clock = { now: T };
    const calls = [];
    const store = createAnswerStore({ now: () => clock.now, ...opts });
    store.setQuestions(5, { phase: 'implement', round: 1, questions: QS });
    const ctx = { store, now: () => clock.now, onProceed: async (n, e, plan) => { calls.push(plan.records.map((r) => [r.q, r.key, r.note])); return { status: 200, body: {} }; } };
    return { clock, calls, store, post: (body) => answerOnce(ctx, { issue: 5, ...body }) };
}
const both = (o = {}) => [{ q: 'q1', key: 'a', note: 'わけ', ...o }, { q: 'q2', key: null, note: '言葉', ...o }];

test('選ぶ・書くたびに、いつ書いたかと新しい番号が付く。送るまで印は付かない', () => {
    let d = write(fresh(), 'q1', { key: 'a' });
    d = write(d, 'q1', { note: 'わけ' }, T + 5, 'n2');
    assert.deepEqual(d.items.q1, { key: 'a', note: 'わけ', wrote: T + 5, at: null });
    assert.deepEqual([d.id, d.pending, d.round], ['n2', false, 1]);
    assert.equal(D.wroteAt(d), T + 5);
});

test('2 つの画面で違う書きかけをしたら、新しいほうを両方に出す（D27）', async () => {
    const { post, clock, store } = desk();
    await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', note: 'Mac', age: 0 }] });
    clock.now = T + 10_000;
    const old = await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'b', note: 'iPhone の前のもの', age: 20_000 }] });
    assert.deepEqual([old.status, old.body.answers.map((a) => a.note)], [200, ['Mac']], '古いほうは受けず、いまの中身を返す');
    const newer = await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'b', note: 'iPhone の新しいもの', age: 1000 }] });
    assert.deepEqual(newer.body.answers, [ans('q1', 'b', 'iPhone の新しいもの', T + 9000)]);
    const d = D.adoptAnswers(D.adoptAnswers(null, entry({ answers: [ans('q1', 'a', 'Mac', T)] }), T, 'x'), store.list()[0], T, 'y');
    assert.equal(d.items.q1.note, 'iPhone の新しいもの');
});

test('消したことも、もう片方に伝わる。置き場に無いだけなら、自分の言葉は消さない', async () => {
    const { post, store } = desk();
    await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', note: 'x', age: 10 }] });
    const d = D.adoptAnswers(null, store.list()[0], T, 'x');
    const cleared = await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: null, note: null, age: 0 }] });
    assert.equal(cleared.status, 200);
    assert.equal(store.list()[0].answered, 0, '空にした答えは数えない');
    assert.equal(D.adoptAnswers(d, store.list()[0], T, 'y').items.q1.key, null);
    assert.equal(D.adoptAnswers(d, entry(), T, 'y').items.q1.note, 'x');
    const r = await post({ round: 1, proceed: true, answers: [{ q: 'q2', key: null, note: 'y', age: 0 }] });
    assert.match(r.body.error, /unanswered: q1/, '空にした答えで先へ進めない');
});

test('まだ届けていない書きかけは、読み直しで消えない。あとから届いた古い板でも戻らない', () => {
    const mine = write(fresh(), 'q1', { note: '書いている' }, T);
    assert.equal(D.adoptAnswers(mine, entry({ answers: [ans('q1', 'b', '前のもの', T + 99)] }), T, 'x').items.q1.note, '書いている');
    const saved = D.applySaved(mine, mine, [ans('q1', null, '書いている', T + 5)]);
    assert.equal(saved.items.q1.at, T + 5);
    assert.equal(D.adoptAnswers(saved, entry({ answers: [ans('q1', null, '途中', T + 1)] }), T, 'x').items.q1.note, '書いている');
});

test('保存の返事を待つあいだに書いた言葉と、うしろの空白は、返事で消えない', () => {
    const sent = write(fresh(), 'q1', { note: 'あ' }, T);
    const later = write(sent, 'q1', { note: 'あい' }, T + 1, 'n9');
    assert.deepEqual(D.applySaved(later, sent, [ans('q1', null, 'あ', T)]).items.q1, later.items.q1);
    const space = write(fresh(), 'q1', { note: 'あ\n' }, T);
    assert.deepEqual(D.applySaved(space, space, [ans('q1', null, 'あ', T)]).items.q1, { key: null, note: 'あ\n', wrote: T, at: T });
});

test('送る直前に中身が違っていたら、送らずに新しい中身を返す（D27）', async () => {
    const { post, clock, calls } = desk();
    await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', note: 'わけ', age: 0 }] });
    clock.now = T + 5000;
    await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'b', note: 'Mac で直した', age: 0 }] });
    const r = await post({ round: 1, proceed: true, answers: both({ at: T }) });
    assert.deepEqual([r.status, r.body.code, r.body.notNow], [409, 'draft-changed', true]);
    assert.deepEqual(r.body.answers[0], ans('q1', 'b', 'Mac で直した', T + 5000));
    assert.equal(calls.length, 0);
    assert.equal((await post({ round: 1, proceed: true, answers: [{ q: 'q1', key: 'b', note: 'Mac で直した', at: T }, both()[1]] })).status, 200, '中身が同じなら送る');
});

test('続けて押しても、返事だけが戻らずに送り直しても、届くのは 1 回だけ（J8・D26）', async () => {
    const { post, calls, store } = desk();
    const body = { round: 1, id: 'same', proceed: true, answers: both({ age: 0 }) };
    const [a, b] = await Promise.all([post(body), post(body)]);
    assert.deepEqual([a.status, b.status], [200, 409]);
    const again = await post(body);
    assert.deepEqual([again.status, again.body.delivered], [200, true]);
    store.take(5);
    assert.equal((await post(body)).body.delivered, true, 'worker が始まったあとでも分かる');
    store.setQuestions(5, { phase: 'implement', round: 2, questions: QS });
    assert.equal((await post(body)).body.delivered, true);
    assert.equal(store.get(5).status, 'open', '次の質問には当てない');
    assert.equal(calls.length, 1);
});

test('答え待ちに戻った同じ回の質問にも、前の送り直しを当てない。人間が新しく押したものは通る', async () => {
    const { post, calls, store } = desk();
    await post({ round: 1, id: 'one', proceed: true, answers: both() });
    store.reopen(5);
    assert.equal((await post({ round: 1, id: 'one', proceed: true, answers: both() })).body.delivered, true);
    assert.equal(calls.length, 1);
    assert.equal((await post({ round: 1, id: 'two', proceed: true, answers: both() })).status, 200);
    assert.equal(calls.length, 2);
});

test('質問が替わっていたら、同じ文でも古い答えを当てない（J8・D20）。Mac からの答えも同じ', async () => {
    const { post, calls, store } = desk();
    store.setQuestions(5, { phase: 'implement', round: 2, questions: QS });
    for (const proceed of [true, false]) {
        const r = await post({ round: 1, proceed, answers: both({ age: 0 }) });
        assert.deepEqual([r.status, r.body.code, r.body.round], [409, 'new-round', 2]);
        assert.match(r.body.message, /質問が新しくなりました/);
    }
    assert.deepEqual([calls.length, store.list()[0].answers], [0, []]);
    assert.equal((await post({ round: 2, proceed: true, answers: both() })).status, 200);
});

test('ほかで答えずみなら、そう返す（D17）', async () => {
    const { post } = desk();
    await post({ round: 1, id: 'mac', proceed: true, answers: both() });
    const r = await post({ round: 1, id: 'phone', proceed: true, answers: both() });
    assert.deepEqual([r.status, r.body.error, r.body.code], [409, 'already answered', 'answered']);
});

test('回・番号・書いた時刻の無い前の形の答えは、いままでどおり受ける', async () => {
    const { post, calls } = desk();
    await post({ proceed: false, answers: [{ q: 'q1', key: 'b' }] });
    assert.equal((await post({ proceed: true, answers: both() })).status, 200);
    assert.equal(calls.length, 1);
});

test('形の違う回・番号・時刻は断る', async () => {
    const { post } = desk();
    for (const bad of [{ round: 0 }, { round: '1' }, { id: 5 }, { id: 'x'.repeat(65) }, { id: 'a b' }]) assert.equal((await post({ proceed: false, answers: both(), ...bad })).status, 400, JSON.stringify(bad));
    for (const bad of [{ age: -1 }, { age: 'x' }, { at: null, age: NaN }, { at: -1 }]) assert.equal((await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', ...bad }] })).status, 400, JSON.stringify(bad));
    assert.equal((await post({ proceed: false, answers: [{ q: 'q1' }] })).status, 400, '時刻の無い空の答えは、いままでどおり断る');
});

test('届いた番号は、起動し直しても覚えていて、決めた日数を過ぎたら忘れる', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'answer-draft-'));
    const file = path.join(dir, 'a.json');
    const keepMs = D.keepDeliveredMs({ keepDeliveredDays: 2 });
    const one = desk({ file, keepMs });
    await one.post({ round: 1, id: 'x1', proceed: true, answers: both() });
    const at = (ms) => createAnswerStore({ file, keepMs, now: () => T + ms });
    assert.equal(at(0).delivered(5, 'x1'), true);
    assert.equal(at(2 * 86400000).delivered(5, 'x1'), true, 'ちょうどは、まだ覚えている');
    assert.equal(at(2 * 86400000 + 1).delivered(5, 'x1'), false);
    assert.deepEqual(at(0).deliveredView(), [{ issue: 5, round: 1, ids: ['x1'] }]);
    fs.rmSync(dir, { recursive: true });
    assert.equal(D.keepDeliveredMs({ keepDeliveredDays: -1 }), D.keepDeliveredMs(DEFAULT_SETTINGS.answers), 'おかしな値は既定');
    assert.equal(mergeSettings(DEFAULT_SETTINGS, { answers: { keepDeliveredDays: 3 } }).answers.keepDeliveredDays, 3);
});

test('書きかけの次の一手: 質問が同じ / 替わった / 答えずみ / 無い × 10 分の前・ちょうど・あと × 人間 / 自動（D22〜D26）', () => {
    const limit = 10 * MIN;
    const draft = (o = {}) => ({ ...write(fresh(), 'q1', { key: 'a', note: '言葉' }, T, 'mine'), pending: true, ...o });
    const same = [entry()];
    const replaced = [entry({ round: 2 })];
    const answered = [entry({ status: 'answered' })];
    const step = (questions, delivered, ms, byHand, d = draft()) => D.draftStep(d, { monitorQuestions: questions, deliveredAnswers: delivered }, { now: T + ms, limitMs: limit, byHand });
    const other = [{ issue: 5, round: 1, ids: ['someone'] }];
    const arrived = [{ issue: 5, round: 1, ids: ['mine'] }];
    for (const byHand of [true, false]) {
        for (const [ms, late] of [[limit - 1, false], [limit, false], [limit + 1, true], [-1, true]]) {
            const say = `${byHand ? '人間' : '自動'} ${ms}`;
            assert.equal(step(same, [], ms, byHand), late && !byHand ? 'confirm' : 'send', say);
            assert.equal(step(replaced, [], ms, byHand), 'replaced', `${say}: 送ってよいかは聞かない（D25）`);
            assert.equal(step(answered, other, ms, byHand), 'elsewhere', say);
            assert.equal(step([], other, ms, byHand), 'elsewhere', say);
            assert.equal(step([], [], ms, byHand), 'gone', say);
            for (const q of [same, replaced, answered, []]) assert.equal(step(q, arrived, ms, byHand), 'delivered', say);
        }
    }
    const idle = draft({ pending: false });
    assert.equal(step(same, [], limit + 1, false, idle), 'keep', '押していない書きかけは送らない。［いいえ］のあとも聞かない（D24）');
    assert.equal(step(replaced, [], 0, false, idle), 'replaced');
    const empty = { ...fresh(), items: {} };
    assert.equal(step(answered, other, 0, false, empty), 'drop', '言葉が無ければ消す（D17）');
    assert.equal(step(answered, other, 0, false, { ...empty, items: { q1: { key: 'a', note: '', wrote: T, at: null } } }), 'drop');
    assert.equal(D.draftStep(draft(), { monitorQuestions: [] }, { now: T, limitMs: limit }), 'keep', '前の daemon の板では、消したとみなさない');
});

test('質問が替わったら、選んだものは戻し、言葉は残す。2 つの画面が同じ言葉を足さない（D20・D25）', () => {
    let d = write(write(fresh(), 'q1', { key: 'a', note: 'わけ' }), 'q2', { note: 'ほか' });
    d = { ...d, pending: true };
    const next = D.adoptAnswers(d, entry({ round: 2, questions: [{ id: 'q1', text: '別', options: QS[0].options }] }), T + 9, 'n2');
    assert.deepEqual(next.items, { q1: { key: null, note: 'わけ\nほか', wrote: T + 9, at: null } });
    assert.deepEqual([next.round, next.pending, next.carried, next.id], [2, false, true, 'n2']);
    const there = entry({ round: 2, answers: [ans('q1', 'b', '新しい質問への言葉\nわけ\nほか', T)] });
    assert.deepEqual(D.adoptAnswers(d, there, T, 'n3').items.q1, { key: 'b', note: '新しい質問への言葉\nわけ\nほか', wrote: T, at: T });
});

test('質問が置きかわったとき、置き場の言葉も次の質問に残る。選んだものは残さない', async () => {
    const { post, store } = desk();
    await post({ round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', note: 'わけ', age: 0 }] });
    store.setQuestions(5, { phase: 'implement', round: 2, questions: QS });
    assert.deepEqual(store.list()[0].answers.map((a) => [a.q, a.key, a.note]), [['q1', null, 'わけ']]);
});

test('答えが届いたあとに同じ文で聞き直したら、新しい回になる。同じ結果を 2 回処理しただけなら、そのまま（D20）', async () => {
    const posted = [];
    const deps = {
        botToken: async () => 't', readToken: async () => 't',
        applyCommentPlans: async (_r, _i, plan) => { for (const p of plan(posted)) posted.push({ id: posted.length + 1, body: p.body }); return []; },
    };
    const store = createAnswerStore({ now: () => T });
    const ctx = { cfg: { repo: 'o/r' }, store, log: () => {} };
    const ask = () => recordHitlQuestions(5, { signal: 'hitl', phase: 'implement', questions: QS }, ctx, deps);
    assert.deepEqual([(await ask()).round, (await ask()).round], [1, 1]);
    store.take(5); // worker を起こし直した
    assert.equal((await ask()).round, 2);
    store.take(5);
    const broken = await recordHitlQuestions(5, { signal: 'hitl', phase: 'implement', questions: QS }, ctx, { ...deps, applyCommentPlans: async () => { throw new Error('x'); } });
    assert.equal(broken.round, 3, 'Issue に書けなくても、前の回の番号を使い回さない');
    store.take(5);
    assert.equal((await ask()).round, 4);
    const body = planMonitorQuestionsComment([], 5, QS, {}).body;
    assert.equal(planMonitorQuestionsComment([{ id: 1, body }], 5, QS, {}).action, 'skip');
    assert.equal(planMonitorQuestionsComment([{ id: 1, body }, { id: 2, body: monitorAnswerMarker(5, 1, 'q1') }], 5, QS, {}).round, 2);
});

test('自動で写した書きかけが、終わった質問に届いても、失敗の一覧に載せない断りにする', async () => {
    const store = createAnswerStore({ now: () => 1000 });
    store.setQuestions(5, { phase: 'implement', round: 1, questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }] }] });
    const ctx = { store, now: () => 1000, onProceed: async () => ({ status: 200, body: {} }) };
    const save = () => answerOnce(ctx, { issue: 5, round: 1, proceed: false, answers: [{ q: 'q1', key: 'a', age: 0 }] });
    await answerOnce(ctx, { issue: 5, round: 1, id: 'x', proceed: true, answers: [{ q: 'q1', key: 'a', age: 0 }] });
    for (const taken of [false, true]) {
        if (taken) store.take(5);
        const r = await save();
        assert.deepEqual([r.status, r.body.code, r.body.notNow], [409, 'answered', true], `worker が取り出した: ${taken}`);
        assert.match(r.body.message, /送っていません/);
    }
});
