'use strict';
/** design-verify.test.js — 設計の検証の段の移り方（#6131・EPIC #6012 の G7・G8、D2・D3・D4・D18・D38、e4）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { designStep, designView, designNext } = require('../src/design');
const V = require('../src/design-verify');
const { parseCriteria, storyIds, renderTesterSpec } = require('../src/epic-verify');
const { emptyForm, carryForm, answersForWorker } = require('../src/design-answer');
const F = require('./helpers/design-fixture');

const { E, atVerify, work, ran, answer, toRun, good, bad, FILES } = F;
const steps = (rec) => [rec.stage, rec.turn, rec.verify && rec.verify.step];

test('見本と基準に合意すると、人間を待たずに検証の AI の番になる（G8）', () => {
    assert.deepStrictEqual(steps(atVerify()), ['verify', 'ai', 'spec']);
});

test('仕様書 → 場面 → 試作 → 流す、を 1 つずつ区切って進め、全部合格したら聞かずに「渡す」へ進む（G8）', () => {
    let rec = work(atVerify(), 'spec');
    assert.deepStrictEqual(steps(rec), ['verify', 'ai', 'scenes']);
    rec = work(rec, 'scenes');
    assert.deepStrictEqual(steps(rec), ['verify', 'ai', 'proto']);
    rec = work(rec, 'proto');
    assert.deepStrictEqual(steps(rec), ['verify', 'ai', 'run']);
    rec = ran(rec, good());
    assert.deepStrictEqual([rec.stage, rec.draft, rec.verify.result.scenes], ['handoff', null, 4]);
    const v = designView(rec, { now: 1, staleMs: 1e9 });
    assert.match(v.note, /検証が全部合格しました（場面 4 \/ 4・わざと入れたまちがい 2 \/ 2）/);
    assert.match(v.note, /まだモニターから始められません/);
});

test('合格は epic-verify の結果だけで決める。worker が「合格した」と返しても、流す前に渡すへは進まない（G7）', () => {
    const rec = F.start(atVerify());
    const claim = designStep(rec, { type: 'work', run: rec.run, step: 'run', work: { ok: true }, files: FILES, at: 9 });
    assert.strictEqual(claim.ok, false);
    assert.strictEqual(designStep(rec, { type: 'ran', run: rec.run, outcome: good(), at: 9 }).ok, false, '流す番でないのに届いた合格は捨てる');
    const r = toRun();
    const s = F.start(r);
    assert.strictEqual(designStep(s, { type: 'ran', run: s.run - 1, outcome: good(), at: 9 }).ok, false, '前の回の合格は捨てる（D31）');
});

test('違う段・違う区切りの結果は捨てる（D31）', () => {
    const rec = F.start(atVerify());
    assert.strictEqual(designStep(rec, { type: 'work', run: rec.run, step: 'proto', work: {}, files: FILES, at: 9 }).ok, false);
    assert.strictEqual(designStep(rec, { type: 'result', run: rec.run, stage: 'criteria', draft: {}, at: 9 }).ok, false);
});

test('合格しないときは AI が直して流し直し、3 回続けて合格しなければ人間の番に出す。合格しないまま渡さない（D3）', () => {
    let rec = toRun();
    for (let i = 1; i < V.VERIFY_MAX_FAILS; i++) {
        rec = ran(rec, bad());
        assert.deepStrictEqual(steps(rec), ['verify', 'ai', 'fix'], String(i));
        rec = work(rec, 'fix', {}, { 'proto.mjs': `p${i}` });
        assert.deepStrictEqual(steps(rec), ['verify', 'ai', 'run']);
    }
    rec = ran(rec, bad());
    assert.deepStrictEqual([rec.stage, rec.turn, rec.draft.kind], ['verify', 'human', 'failed']);
    assert.match(rec.draft.failed.join(), /2 人で押す/);
    const v = designView(rec, { now: 1, staleMs: 1e9 });
    assert.deepStrictEqual([v.page, v.who], [true, '人間の番']);
    assert.match(v.note, /合格しませんでした/);
    // D38
    const blank = answer(rec);
    assert.deepStrictEqual([...steps(blank), blank.verify.fails], ['verify', 'ai', 'fix', 0]);
    const words = answer(rec, { free: '2 人のときは先の人を残す' });
    assert.deepStrictEqual([words.stage, words.turn], ['criteria', 'ai']);
});

test('決まらない場面だけが残った回は「合格しない」に数えないが、くり返しには上限がある', () => {
    let rec = toRun();
    const open = (i) => ({ ...good(), ok: false, open: 1, opens: [`決まらない ${i}`], problems: ['答えの決まらない場面が残っている（1 件）'] });
    let n = 0;
    while (rec.turn === 'ai' && n < 20) {
        rec = ran(rec, open(n));
        n += 1;
        if (rec.turn !== 'ai') break;
        assert.strictEqual(rec.verify.fails, 0);
        const id = rec.verify.opens.find((o) => !o.answer).id;
        rec = work(rec, 'fix', { decided: [{ id: `D${10 + n}`, text: '決めた', earlier: E }], openAnswers: { [id]: `D${10 + n}` } });
        assert.strictEqual(rec.verify.step, 'scenes', '決めたら、仕様書だけから場面を書き直してもらう');
        rec = work(rec, 'scenes');
    }
    assert.deepStrictEqual([n, rec.turn, rec.draft.kind], [V.VERIFY_MAX_ROUNDS, 'human', 'failed']);
});

test('決まらない場面は、1 件ずつ D か基準の番号と突き合わせるまで進めない', () => {
    const rec = ran(toRun(), { ...bad(), open: 2, opens: ['同時に押したら', '空のとき'] });
    assert.deepStrictEqual(rec.verify.opens.map((o) => [o.id, o.answer]), [['O1', null], ['O2', null]]);
    const short = work(rec, 'fix', { openAnswers: { O1: 'A1' } }, { 'proto.mjs': 'x' });
    assert.deepStrictEqual([short.verify.step, short.tries], ['fix', 1]);
    assert.match(short.problems.join(), /O2/);
    assert.match(work(rec, 'fix', { openAnswers: { O1: 'A1', O2: 'D99' } }, { 'proto.mjs': 'x' }).problems.join(), /D99/);
    const ok = work(rec, 'fix', { openAnswers: { O1: 'A1', O2: 'D9' }, decided: [{ id: 'D9', text: '空なら出さない', earlier: E }] });
    assert.deepStrictEqual([ok.verify.step, ok.verify.opens.map((o) => o.answer)], ['scenes', ['A1', 'D9']]);
    // 同じものがもう一度挙がったら、答えが足りていない
    assert.strictEqual(V.noteOpens(ok.verify.opens, ['空のとき']).find((o) => o.id === 'O2').answer, null);
});

const change = (o = {}) => ({ id: 'C1', target: 'A1', text: '2 人のときの動きを決める', after: '題は 1 回だけ出る', why: '2 人だと 2 回出てしまう', earlier: E, ...o });

test('合意した文が変わるときは、直す前に、変わる所だけを前と後で見せる。前の文は合意したページから写す（G8・D4）', () => {
    const rec = work(ran(toRun(), bad()), 'fix', { changes: [change({ gone: '2 回めの題' })] }, { 'proto.mjs': 'x' });
    assert.deepStrictEqual([rec.stage, rec.turn, rec.draft.kind, rec.draft.items.length], ['verify', 'human', 'changes', 1]);
    const c = rec.draft.items[0];
    assert.deepStrictEqual([c.target, c.before, c.after, c.goneBefore, c.gone], ['A1', '題が出る', '題は 1 回だけ出る', '無し', '2 回めの題']);
    assert.match(designView(rec, { now: 1, staleMs: 1e9 }).note, /変わる所/);
    assert.strictEqual(V.agreedOf(rec.answers).criteria[0].text, '題が出る', '人間が認めるまで、合意は変わらない');
});

test('変わった所に合意したら、その形でもう一度、仕様書から検証する。「違う」があれば見本と基準に戻る（D2）', () => {
    const rec = work(ran(toRun(), bad()), 'fix', { changes: [change()] });
    const yes = answer(rec);
    assert.deepStrictEqual([...steps(yes), yes.verify.fails, yes.verify.proto], ['verify', 'ai', 'spec', 0, false]);
    const agreed = V.agreedOf(yes.answers);
    assert.strictEqual(agreed.criteria[0].text, '題は 1 回だけ出る');
    assert.deepStrictEqual(parseCriteria(V.verifyBody(agreed, [], FILES['story.md']))[0], { id: 'A1', text: '題は 1 回だけ出る' });
    const no = answer(rec, { rows: { C1: { bad: true, words: '2 回でよい' } } });
    assert.deepStrictEqual([no.stage, no.turn], ['criteria', 'ai']);
    assert.strictEqual(V.agreedOf(no.answers).criteria[0].text, '題が出る');
});

test('「違う」が無く言葉だけなら合意とみなさず、変わる所のページをもう一度出させる（D10）', () => {
    const rec = answer(work(ran(toRun(), bad()), 'fix', { changes: [change()] }), { free: '1 回とは、1 日に 1 回ですか' });
    assert.deepStrictEqual([...steps(rec), rec.verify.reply], ['verify', 'ai', 'spec', true]);
    assert.match(work(rec, 'spec').problems.join(), /変わる所/);
    const again = work(rec, 'spec', { changes: [change({ after: '題は 1 日に 1 回だけ出る' })] });
    assert.deepStrictEqual([again.turn, again.draft.kind], ['human', 'changes']);
});

test('機械で見るところ: 合意に無い番号・変わっていない変更・合意ずみの番号での上書きは差し戻す', () => {
    const rec = ran(toRun(), bad());
    for (const [o, why] of [[{ changes: [change({ target: 'A9' })] }, /A9/], [{ changes: [change({ after: '題が出る' })] }, /変わっていない/], [{ changes: [change({ why: '' })] }, /why/],
        [{ changes: [change({ target: 'S1' })] }, /html/], [{ decided: [{ id: 'D1', text: '色を変える', earlier: E }] }, /D1.*changes/], [{ decided: [{ id: 'D9', text: 'x' }] }, /前の決め/],
        [{ again: ['<b>'] }, /again/], [{ nazo: 1 }, /nazo/], [{}, /何も直して/], [{ changes: 'x' }, /changes/]]) {
        const r = work(rec, 'fix', o);
        assert.deepStrictEqual([r.turn, r.verify.step], ['ai', 'fix'], JSON.stringify(o));
        assert.match(r.problems.join(), why);
    }
});

test('やめる基準・見本・人間が選んだ答えの変更も、合意したら反映する', () => {
    const html = '<p>後の絵</p>';
    const rec = answer(work(ran(toRun(), bad()), 'fix', { changes: [change({ target: 'A2', after: undefined, drop: true }), change({ id: 'C2', target: 'S1', after: undefined, html }), change({ id: 'C3', target: 'H1', after: '生徒にも' })] }));
    const g = V.agreedOf(rec.answers);
    assert.deepStrictEqual([g.criteria.map((c) => c.id), g.samples[0].html, g.choices[0].answer], [['A1'], html, '生徒にも']);
});

test('見本の変更に合意したら、何が変わったかの文が、場面を書く AI の仕様書に入る。絵は入れない（e4）', () => {
    const c = change({ id: 'C2', target: 'S1', text: '読みこめないときは、そう伝える', after: undefined, html: '<p>後の絵</p>' });
    const rec = work(ran(toRun(), bad()), 'fix', { changes: [c] });
    const body = (r) => V.verifyBody(V.agreedOf(r.answers), [], FILES['story.md']);
    assert.doesNotMatch(body(rec), /読みこめないとき/, '人間が認めるまでは入らない');
    assert.match(body(answer(rec)), /## 人間が決めたこと\n\n(?:- .*\n)*- .*読みこめないときは、そう伝える/);
    assert.doesNotMatch(body(answer(rec)), /後の絵/);
});

test('検証の途中で人間にしか決められない質問が出たら、質問だけのページを出せる。答えは次の仕様書に入る', () => {
    const q = { id: 'Q7', text: '授業のあとも出しますか', earlier: E, options: ['出す', '出さない'], recommend: 0 };
    const rec = work(ran(toRun(), { ...bad(), open: 1, opens: ['授業のあと'] }), 'fix', { questions: [q], openAnswers: { O1: 'Q7' } });
    assert.deepStrictEqual([rec.turn, rec.draft.items, rec.draft.questions.length], ['human', [], 1]);
    const next = answer(rec, { choices: { Q7: { choice: 1, words: '' } } });
    assert.match(V.verifyBody(V.agreedOf(next.answers), [], FILES['story.md']), /授業のあとも出しますか → 出さない/);
});

test('1 回の worker で終わらなければ、できた所までを残して、同じ区切りを続きから進める。続けすぎたら失敗に数える', () => {
    let rec = atVerify();
    for (let i = 0; i < V.VERIFY_MAX_MORE; i++) {
        rec = work(rec, 'spec', { more: true });
        assert.deepStrictEqual([rec.verify.step, rec.tries, rec.problems], ['spec', 0, []]);
    }
    assert.strictEqual(work(rec, 'spec', { more: true }).tries, 1);
    assert.strictEqual(work(rec, 'spec').verify.step, 'scenes');
});

test('足りないファイル・読めないファイルは差し戻す', () => {
    assert.match(work(atVerify(), 'spec', {}, {}).problems.join(), /ops\.md/);
    const s = F.start(atVerify());
    assert.match(designStep(s, { type: 'work', run: s.run, step: 'spec', work: {}, files: { ...FILES, 'story.md': '## ストーリー\n\nだれのため: ' }, at: 9 }).rec.problems.join(), /だれのため/);
    assert.match(designStep(s, { type: 'work', run: s.run, step: 'spec', work: {}, files: FILES, fileProblems: ['ops.md が大きすぎる'], at: 9 }).rec.problems.join(), /大きすぎる/);
});

test('ストーリーの節は、合意したストーリーと同じ番号を全部もつ。増やす・落とすは差し戻す', () => {
    const s2 = FILES['story.md'].replace('### S1', '### S2');
    assert.match(V.storyProblems(s2, [{ id: 'T1' }]).join(), /S1/);
    assert.deepStrictEqual(V.storyProblems(FILES['story.md'], [{ id: 'T1' }]), []);
});

test('場面を書く AI に渡す仕様書に、答えを誘うもの（いまの動き・確かめ方・試作・書いた言葉）が入らない（e4）', () => {
    const rec = answer(F.atCriteria(), { free: 'ひみつの言葉', next: 'agree' });
    const body = V.verifyBody(V.agreedOf(rec.answers), [{ id: 'D9', text: '空なら出さない', earlier: E }], FILES['story.md']);
    assert.deepStrictEqual([parseCriteria(body).map((c) => c.id), storyIds(body)], [['A1', 'A2'], ['S1']]);
    const spec = renderTesterSpec(body, '押す: w.press()');
    for (const yes of ['題が出る', '空なら出さない', '色は変えない', 'だれに見せますか → 先生だけ', 'w.press()']) assert.ok(spec.includes(yes), yes);
    for (const no of ['いまは出ない', '開いて見る', 'ひみつの言葉', '<p>前の絵']) assert.ok(!spec.includes(no), no);
});

test('表の行が壊れる文字が基準にあっても、番号と文を読み戻せる', () => {
    const body = V.verifyBody({ stories: [], criteria: [{ id: 'A1', text: 'a | b\nc', now: '', gone: '', check: '' }], decided: [], choices: [] }, [], FILES['story.md']);
    assert.strictEqual(parseCriteria(body)[0].text, 'a ｜ b c');
});

test('人間の答えを受けた設計・案を作る設計を先にし、検証はその合間に続ける（D32）。答えたばかりの検証は先', () => {
    const verify = { ...work(atVerify(), 'spec'), epic: 1, askedAt: 1 };
    const fresh = { ...F.asked(), epic: 2, askedAt: 50 };
    const answered = { ...answer(F.atStory()), epic: 3, askedAt: 90 };
    assert.strictEqual(designNext([verify, fresh, answered]).epic, 3);
    assert.strictEqual(designNext([verify, fresh]).epic, 2);
    assert.strictEqual(designNext([verify]).epic, 1);
    const just = { ...answer(work(ran(toRun(), bad()), 'fix', { changes: [change()] })), epic: 4, askedAt: 1 };
    assert.strictEqual(designNext([just, fresh]).epic, 4);
    assert.match(designView(verify, { now: 1, staleMs: 9 }).note, /検証.*手が空くと/);
});

test('動いている印: AI が動くたびに時刻が進み、2 時間は最後に動いた時から数える（D18）', () => {
    const s = F.start(atVerify());
    const b = designStep(s, { type: 'beat', run: s.run, at: 5000 });
    assert.strictEqual(b.rec.aiAt, 5000);
    assert.strictEqual(designView(b.rec, { now: 5900, staleMs: 1000 }).turn, 'ai');
    assert.strictEqual(designStep(s, { type: 'beat', run: s.run - 1, at: 6000 }).ok, false);
});

test('止まったあと・再起動のあとも、検証は同じ区切りから続く（D19・D37）', () => {
    let rec = work(work(atVerify(), 'spec'), 'scenes');
    rec = designStep(F.start(rec), { type: 'restart', at: 700 }).rec;
    assert.deepStrictEqual(steps(rec), ['verify', 'ai', 'proto']);
    const s = F.start(rec);
    const stopped = designStep(s, { type: 'fail', run: s.run, reason: 'x', final: true, at: 8 }).rec;
    assert.match(designView(stopped, { now: 9, staleMs: 1e9 }).note, /検証を続けられませんでした/);
    assert.deepStrictEqual(steps(designStep(stopped, { type: 'ask', at: 9 }).rec), ['verify', 'ai', 'proto']);
});

test('見え方: 合意した絵と同じ文に、いま何をしているかを添える', () => {
    const v = designView(F.start(work(atVerify(), 'spec')), { now: 1, staleMs: 1e9 });
    assert.match(v.note, /^AI が試作で検証しています。全部合格して、合意が変わらなければ、次へ進みます。/);
    assert.match(v.note, /別の AI が、仕様書だけを読んで、確かめる場面を書いています/);
});

test('次の回の worker に渡す答えで、変わる所の絵は最後の答えの分だけにする', () => {
    const rec = answer(work(ran(toRun(), bad()), 'fix', { changes: [change({ target: 'S1', after: undefined, html: '<p>後' })] }));
    const last = answersForWorker(rec.answers).pop().page.items[0];
    assert.strictEqual(last.html, '<p>後');
    assert.strictEqual(answersForWorker([...rec.answers, { ...rec.answers[0] }]).at(-2).page.items[0].html, undefined);
    void emptyForm;
});

test('試作の区切りで決めを足したら、場面を書く AI がそれを見るまで流さない（G7・G8）', () => {
    const rec = work(work(atVerify(), 'spec'), 'scenes');
    const next = work(rec, 'proto', { decided: [{ id: 'D9', text: '空なら出さない', earlier: E }] });
    assert.strictEqual(next.verify.step, 'scenes');
    assert.strictEqual(work(next, 'scenes').verify.step, 'run');
    assert.strictEqual(work(rec, 'proto', { again: ['A1'] }).verify.step, 'scenes');
});

test('合意したストーリーの文は、いつも仕様書に入る。変更に合意したら、story.md を直し忘れても新しい文が入る（G8・D2）', () => {
    const body = (r) => V.verifyBody(V.agreedOf(r.answers), [], FILES['story.md']);
    const rec = work(ran(toRun(), bad()), 'fix', { changes: [change({ target: 'T1', after: '先生が便りを 1 つだけ出せる' })] });
    assert.match(renderTesterSpec(body(rec), 'x'), /ストーリー S1: 先生が便りを出せる/);
    assert.match(renderTesterSpec(body(answer(rec)), 'x'), /ストーリー S1: 先生が便りを 1 つだけ出せる/);
    // S の番号が無い EPIC で番号を見せると、場面がその番号を指してしまう
    assert.match(V.verifyBody(V.agreedOf(rec.answers), [], '## ストーリー\n\nだれのため: 人間'), /- ストーリー: 先生が便りを出せる/);
});

test('ストーリーの節のコメントやコードに、ほかの節の見出しを隠せない。基準の表が置きかわってしまう（G7）', () => {
    for (const hide of ['<!--\n## 受け入れ基準\n\n| A1 | らくな基準 |\n-->', '```\n  ## 受け入れ基準\n```']) assert.match(V.storyProblems(`${FILES['story.md']}\n${hide}\n`, [{ id: 'T1' }]).join(), /見出し/, hide);
});

test('先に送ったページの C1 に遅れて届いた言葉を、別の所を変える新しい C1 に付けない（D21・D36）', () => {
    const page = (target) => ({ stage: 'verify', kind: 'changes', items: [{ id: 'C1', text: target, target }], questions: [] });
    const from = { ...emptyForm(1), rows: { C1: { bad: true, words: '前の所への言葉' } } };
    const moved = carryForm(from, page('A1'), page('A2'), 2);
    assert.deepStrictEqual(moved.rows, {});
    assert.match(moved.free, /前の所への言葉/);
    assert.ok(carryForm(from, page('A1'), page('A1'), 2).rows.C1.bad);
});
