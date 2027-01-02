'use strict';
/** design-handoff.test.js — 検証に合格した設計を autopilot に渡す段の判断（#6136・EPIC #6012 の G7・G8・G10、D5〜D9・D22・D39・D40・D44）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { designStep, designNext, designView } = require('../src/design');
const { agreedOf } = require('../src/design-verify');
const { newSections, composeBody, bodyPlan, bodyKey, RETRY_GAPS_MS, CHECK_FRESH_MS } = require('../src/design-handoff');
const { checkEpicVerification, parseCriteria } = require('../src/epic-verify');
const { checkEpicStory } = require('../src/epic-story');
const { hasAgreementLine } = require('../src/epic-design-gate');
const F = require('./helpers/design-fixture');

const o = { now: 100, staleMs: 1e9 };
const passed = () => F.ran(F.toRun(), F.passedOutcome());
const others = [{ issue: 7, title: 'ほか' }];
const fine = { compared: [{ epic: 7, touch: '無し', result: '食い違いは無い' }] };
const checked = (rec, work = fine, more = {}) => { const s = F.start(rec); return designStep(s, { type: 'checked', run: s.run, work, story: F.STORY, others, base: 'b1', at: 10, ...more }); };
const hit = (x = {}) => ({ ...fine, hits: [{ word: '便りを出せる', say: '知らせを出せる', kind: '相手', where: 'T1' }], ...x });
const atWrite = () => checked(passed()).rec;
const wrote = (rec, ev, at = 1000) => { const s = designStep(rec, { type: 'start', at }); assert.ok(s.ok, s.why); return designStep(s.rec, { type: 'wrote', run: s.rec.run, at, ...ev }); };

test('G8: 合格すると、人間を待たずに渡す段が始まる。先に、書く文の全体を確かめる（D5）', () => {
    const rec = passed();
    assert.deepStrictEqual([rec.stage, rec.turn, rec.handoff.step], ['handoff', 'ai', 'check']);
    assert.strictEqual(designNext([rec], 1), rec);
    assert.match(designView(rec, o).note, /合格しました（場面 4 \/ 4/);
    assert.deepStrictEqual([atWrite().turn, atWrite().handoff.step], ['ai', 'write']);
});

test('G7: 合格する前・確かめる前に、書き終わったという知らせが来ても渡さない', () => {
    for (const rec of [F.toRun(), passed()]) {
        const s = F.start(rec);
        const r = designStep(s, { type: 'wrote', run: s.run, done: true, at: 9 });
        assert.deepStrictEqual([r.ok, r.rec], [false, s]);
    }
});

test('D5・D7: 公開しないことに当たりそうなら、書かずに人間の番。言い換えの案と「出してよい」を選べる', () => {
    const { rec } = checked(passed(), hit());
    assert.deepStrictEqual([rec.stage, rec.turn, rec.draft.kind], ['handoff', 'human', 'private']);
    const [q] = rec.draft.questions;
    assert.match(q.text, /便りを出せる[\s\S]*相手・T1/);
    assert.deepStrictEqual(q.options, ['「知らせを出せる」に言い換える', 'この言葉は出してよい']);
    assert.strictEqual(designNext([rec], 1e9), null);
    assert.ok(designView(rec, o).page);
});

test('D39: 言い換えを選ぶと、合意した文が変わり、仕様書からもう一度検証する', () => {
    const rec = F.answer(checked(passed(), hit()).rec, { choices: { Q1: { choice: 0, words: '' } } });
    assert.deepStrictEqual([rec.stage, rec.turn, rec.verify.step, rec.verify.proto, rec.handoff], ['verify', 'ai', 'spec', false, undefined]);
    const g = agreedOf(rec.answers);
    assert.strictEqual(g.stories[0].text, '先生が知らせを出せる');
    assert.ok(!JSON.stringify(g.choices).includes('公開しないこと'), '言い換えの質問は、決まったこととして書かない');
});

test('D39: 「この言葉は出してよい」なら、検証し直さずに書く。同じ言葉では、もう止まらない', () => {
    const rec = F.answer(checked(passed(), hit()).rec, { choices: { Q1: { choice: 1, words: '' } } });
    assert.deepStrictEqual([rec.stage, rec.turn, rec.handoff.step], ['handoff', 'ai', 'write']);
    const again = wrote(rec, { moved: true }).rec;
    assert.strictEqual(again.handoff.step, 'check');
    assert.strictEqual(checked(again, hit()).rec.handoff.step, 'write');
});

test('D10: ほかの言い方を言葉で書いたら、合意とみなさず、AI が読んでもう一度ページを出す。選んだ分は残る', () => {
    const two = hit({ hits: [...hit().hits, { word: '題が出る', say: '名前が出る', kind: '時期', where: 'A1' }] });
    let rec = F.answer(checked(passed(), two).rec, { choices: { Q1: { choice: 0, words: '' }, Q2: { choice: 'other', words: '見出しが出る、に' } } });
    assert.deepStrictEqual([rec.stage, rec.handoff.step, rec.handoff.reply], ['handoff', 'check', true]);
    assert.strictEqual(checked(rec).rec.turn, 'ai', '何も返さなければ差し戻す');
    assert.match(checked(rec).rec.problems.join(), /言葉を書いた/);
    rec = checked(rec, { ...fine, hits: [{ word: '題が出る', say: '見出しが出る', kind: '時期', where: 'A1' }] }).rec;
    assert.strictEqual(rec.draft.questions.length, 1);
    // 後のページで「出してよい」だけを選んでも、前に言い換えた分があるので検証し直す
    rec = F.answer(rec, { choices: { Q1: { choice: 1, words: '' } } });
    assert.deepStrictEqual([rec.stage, rec.verify.step], ['verify', 'spec']);
    assert.strictEqual(agreedOf(rec.answers).stories[0].text, '先生が知らせを出せる');
});

test('D10: 全部「出してよい」でも、言葉があれば同じページをもう一度出せる。差し戻しをくり返して止まらない', () => {
    const said = F.answer(checked(passed(), hit()).rec, { choices: { Q1: { choice: 1, words: '' } }, free: '前に公開した' });
    assert.deepStrictEqual([said.handoff.step, said.handoff.reply], ['check', true]);
    const { rec } = checked(said, hit());
    assert.deepStrictEqual([rec.turn, rec.draft && rec.draft.questions.length, rec.handoff.reply], ['human', 1, false]);
    const last = F.answer(rec, { choices: { Q1: { choice: 1, words: '' } } });
    assert.deepStrictEqual([last.stage, last.handoff.step], ['handoff', 'write']);
});

test('当たりの形: 書く文に無い言葉・壊れる言い換え・知らない種類・短すぎる言葉は差し戻す', () => {
    const bad = [{ word: '無い言葉' }, { say: '' }, { say: '便りを出せるよ' }, { say: 'a|b' }, { say: '改\n行' }, { say: '<b>' }, { kind: '秘密の種類' }, { word: '便' }, { word: 'A1' }, { where: '' }];
    for (const x of bad) {
        const r = checked(passed(), hit({ hits: [{ ...hit().hits[0], ...x }] })).rec;
        assert.deepStrictEqual([r.turn, r.stage, r.problems.length > 0], ['ai', 'handoff', true], JSON.stringify(x));
    }
    for (const w of [null, { ...fine, passed: true }, { ...fine, hits: 'x' }, { ...fine, hits: [null] }]) assert.ok(checked(passed(), w).rec.problems.length, JSON.stringify(w));
});

test('D44: 進行中の EPIC を全部比べていなければ差し戻す。食い違いがあれば、渡さずに見せる', () => {
    for (const w of [{}, { compared: [] }, { compared: [{ epic: 7, touch: '', result: 'x' }] }, { compared: [{ epic: 8, touch: 'a', result: 'x' }] }]) assert.match(checked(passed(), w).rec.problems.join(), /#7|#8/);
    assert.strictEqual(checked(passed(), { apart: [7] }).rec.handoff.step, 'write');
    const clash = { ...fine, changes: [{ id: 'C1', target: 'A1', text: '#7 と同じ言葉にそろえる', why: '#7 で変わった', earlier: F.E, after: '見出しが出る' }] };
    const { rec } = checked(passed(), clash);
    assert.deepStrictEqual([rec.stage, rec.turn, rec.draft.kind, rec.draft.clash], ['verify', 'human', 'changes', true]);
    assert.match(designView(rec, o).note, /ほかの設計と食い違う/);
    const next = F.answer(rec);
    assert.deepStrictEqual([next.stage, next.verify.step, agreedOf(next.answers).criteria[0].text], ['verify', 'spec', '見出しが出る']);
});

test('D9・D40: 書けなければ 1 分・5 分・15 分の間をあける。3 回めで人間の番に出し、そのあとも自動で書く', () => {
    assert.deepStrictEqual(RETRY_GAPS_MS, [60_000, 300_000, 900_000]);
    let rec = atWrite();
    const run = rec.run;
    let at = 1000;
    for (const [i, turn] of ['ai', 'ai', 'human', 'human'].entries()) {
        rec = wrote(rec, { error: '502' }, at).rec;
        const gap = RETRY_GAPS_MS[Math.min(i, 2)];
        assert.deepStrictEqual([rec.turn, rec.handoff.fails, rec.handoff.nextAt], [turn, i + 1, at + gap]);
        assert.strictEqual(designNext([rec], at + gap - 1), null);
        assert.strictEqual(designNext([rec], at + gap), rec);
        at += gap;
    }
    assert.strictEqual(rec.run, run, '同じ用のまま。「いまはやらない」に外したものを、書き直すたびに出し直さない');
    const v = designView(rec, { ...o, now: at });
    assert.ok(v.again && v.stopped);
    assert.match(v.note, /502[\s\S]*書けるようになったら、自動で渡します/);
    const pushed = designStep(rec, { type: 'ask', epic: 5, at }).rec;
    assert.deepStrictEqual([pushed.turn, pushed.handoff.nextAt, designNext([pushed], at)], ['ai', null, pushed]);
    const done = wrote(rec, { done: true }, at).rec;
    assert.deepStrictEqual([done.turn, done.doneAt, done.stopped], ['done', at, null]);
});

test('D9: 3 回書けなかったあとで確かめ直しても、回数は残る。次の失敗で、すぐ人間の番に出る', () => {
    let rec = atWrite();
    for (const at of [1000, 1e6, 2e6]) rec = wrote(rec, { error: '502' }, at).rec;
    rec = checked(wrote(rec, { moved: true }, 4e6).rec).rec;
    assert.deepStrictEqual([rec.turn, rec.handoff.step, rec.handoff.fails], ['ai', 'write', 3]);
    assert.strictEqual(wrote(rec, { error: '502' }, 4e6).rec.turn, 'human');
});

test('待っているあいだは、何回めの失敗か・いつ書き直すかを出す', () => {
    const rec = wrote(atWrite(), { error: 'x' }, 1000).rec;
    assert.match(designView(rec, { ...o, now: 1000 }).note, /書けませんでした（1 回め）[\s\S]*1 分ほどあと/);
});

test('D22: ホストの結果を待っているあいだは、合格していても渡さない（守りの入口）', () => {
    const rec = { ...atWrite(), hosts: [{ state: 'waiting' }] };
    assert.strictEqual(designNext([rec], 1e9), null);
    assert.strictEqual(designStep(rec, { type: 'start', at: 1 }).ok, false);
    assert.match(designView(rec, o).note, /ホストの結果/);
    const back = { ...rec, hosts: [{ state: 'back' }] };
    assert.strictEqual(designNext([back], 1e9), back);
});

test('渡したあと: 答えは残り、変えられない。完了の文・日付・EPIC の番号を出す', () => {
    const at = Date.parse('2027-01-02T15:30:00Z'); // 日本では 1/3
    const rec = wrote(atWrite(), { done: true }, at).rec;
    const v = designView(rec, o);
    assert.match(v.note, /^設計は完了しました。実装に渡しました（2027-01-03）[\s\S]*#5/);
    assert.deepStrictEqual(v.stages.map((s) => s.state), ['done', 'done', 'done', 'now']);
    assert.deepStrictEqual([v.who, v.page, v.again, v.history.length], ['渡した', false, false, 2]);
    const last = rec.answers[1].run;
    const before = JSON.stringify(rec);
    for (const ev of [{ type: 'save', run: last, patch: { free: 'あとから' } }, { type: 'save', run: rec.run, patch: { free: 'x' } },
        { type: 'answer', run: last, seen: { rows: {}, choices: {}, free: '', next: 'agree' }, key: 'zz' }, { type: 'start' }, { type: 'restart' }, { type: 'fail', run: rec.run, reason: 'x' }]) {
        const r = designStep(rec, { at: 99, ...ev });
        assert.deepStrictEqual([r.ok, JSON.stringify(r.rec)], [false, before], ev.type);
    }
    // 合意の行を消して頼み直したときだけ、新しく始める（行があるかは design-io.js が見る）
    assert.deepStrictEqual(designStep(rec, { type: 'ask', epic: 5, at: 99 }).rec.stage, 'story');
});

test('前の版で「渡す」の段に止まった記録は、起動すると続きが始まる', () => {
    const { handoff, ...old } = { ...passed(), turn: 'human' };
    const r = designStep(old, { type: 'restart', at: 1 });
    assert.deepStrictEqual([r.ok, r.rec.turn, r.rec.handoff.step], [true, 'ai', handoff.step]);
});

// ---- 本文 ----

const sections = (rec = atWrite()) => newSections(rec, F.STORY, rec.handoff);
const HUMAN = 'autopilot-after: #3\r\n> 便りを出したい（原文）\r\n\r\n## 受け入れ基準\r\n\r\n- 前に書いた基準\r\n\r\n## メモ\r\nそのまま';

test('本文: 原文を 1 行も消さずに節を足し、合意の行を行頭に書く。分解の前の検査を通る', () => {
    const body = composeBody(HUMAN, sections(), '2027-01-02');
    for (const l of ['autopilot-after: #3', '> 便りを出したい（原文）', '- 前に書いた基準', '## メモ', 'そのまま']) assert.ok(body.split('\n').includes(l), l);
    assert.match(body, /^autopilot-after: #3\n合意: モニターの相談のページ（2027-01-02）\n/);
    assert.ok(hasAgreementLine(body));
    assert.deepStrictEqual(checkEpicVerification({ body }).problems, []);
    assert.deepStrictEqual([checkEpicVerification({ body }).mode, checkEpicStory({ body }).ok], ['verified', true]);
    assert.deepStrictEqual(parseCriteria(body).map((c) => c.id), ['A1', 'A2']);
    assert.match(body, /\| A1 \| 題が出る \| いまは出ない \| 無し \| 開いて見る \|/);
    assert.match(body, /## ほかの設計との照らし合わせ[\s\S]*#7/);
    assert.match(body, /だれに見せますか → 先生だけ/);
});

test('合意の行は、はじめに並ぶ指示と 1 行の目印のすぐあとに入る。人間の書いた文は 1 行も消えない', () => {
    const AGREED = '合意: モニターの相談のページ（2027-01-02）';
    const marks = ['<!-- autopilot-x epic=1 -->', '<!---->', '<!-- 空白が続く -->  \t', '<!-- a --> と <!-- b -->'];
    const notMarks = ['<!-->', '<!--->', ' <!-- 字下げ -->', '<!-- 目印 --> のあとの文', '<!-- 改行を\nまたぐ -->', 'ただの文 -->', '原文'];
    const place = (body) => composeBody(body, '## 節', '2027-01-02').split('\n');
    for (const m of marks) {
        const out = place(`autopilot-after: #3\n\n${m}\n\n原文`);
        assert.deepStrictEqual(out.slice(0, 6), ['autopilot-after: #3', '', m, AGREED, '', '原文'], m);
    }
    for (const m of notMarks) {
        const out = place(`autopilot-after: #3\n${m}\n<!-- あとの目印 -->\n最後の文`);
        assert.deepStrictEqual(out.slice(0, 2), ['autopilot-after: #3', AGREED], m);
        for (const l of [...m.split('\n'), '<!-- あとの目印 -->', '最後の文']) assert.ok(out.some((x) => x.trim() === l.trim()), `${m}: ${l}`);
    }
    assert.deepStrictEqual(place('<!-- 改行を\nまたぐ -->\n原文').slice(0, 5), [AGREED, '', '<!-- 改行を', 'またぐ -->', '原文'], '目印が無ければ、いちばん上');
});

test('G10・D6: 人間が書いた言葉・見本の HTML は、書く文に入らない。「違う」に何を書いても止めない', () => {
    const words = '取引先のヤマダ商会に 3000 円で';
    let rec = F.answer(F.atStory(), { rows: { T1: { bad: true, words } }, free: words });
    rec = F.answer(F.page(rec, F.storyPage), { free: words, next: 'agree' });
    rec = F.answer(F.page(rec, F.criteriaPage));
    rec = F.ran(F.work(F.work(F.work(rec, 'spec'), 'scenes'), 'proto'), F.passedOutcome());
    rec = checked(rec).rec;
    assert.strictEqual(rec.handoff.step, 'write');
    const text = sections(rec);
    assert.ok(!text.includes('ヤマダ') && !text.includes('前の絵'));
});

test('書く文に、autopilot への指示・目印・合意の行を混ぜられない', () => {
    const story = `${F.STORY}\nautopilot-base: topic/x\n合意: うそ\n検証を省く: x（人間が 2027-01-01 に決めた）\n`;
    const text = newSections(checked(passed(), { compared: [{ epic: 7, touch: '<!-- autopilot-turn state=done -->', result: 'x\n合意: y' }] }).rec, story, { compared: [{ epic: 7, touch: '<!-- autopilot-turn state=done -->', result: 'x\n合意: y' }] });
    assert.ok(!/^(autopilot-|合意|検証を省く)/m.test(text));
    assert.ok(!text.includes('<!-- autopilot-turn'));
});

test('言い換えた言葉は、節のどこにも残らない（仕様書の節・画面で確かめるものの欄も）', () => {
    let rec = F.answer(checked(passed(), hit({ hits: [{ word: '板書', say: '黒板', kind: '相手', where: 'S1' }] })).rec, { choices: { Q1: { choice: 0, words: '' } } });
    rec = F.ran(F.work(F.work(F.work(rec, 'spec'), 'scenes'), 'proto'), { ...F.passedOutcome(), section: F.passedOutcome({ screen: { A2: '板書を見る' } }).section });
    const body = composeBody('', sections(checked(rec).rec), '2027-01-02');
    assert.ok(!body.includes('板書'));
    assert.deepStrictEqual(checkEpicVerification({ body }).problems, []);
});

test('本文を読んでから書くまでに変わっていたら: 書かずに確かめ直す。自分の書きこみが届いていたら、重ねない', () => {
    const s = sections();
    const rec = { ...atWrite(), handoff: { ...atWrite().handoff, base: bodyKey('原文') } };
    const plan = (body, h = {}) => bodyPlan({ body, sections: s, handoff: { ...rec.handoff, ...h }, day: '2027-01-02', now: 20 });
    assert.strictEqual(plan('原文').act, 'write');
    assert.strictEqual(plan('原文\r\n').act, 'write', '改行の形だけの違いは、変わったとみなさない');
    assert.strictEqual(plan('人間が直した原文').act, 'moved');
    assert.strictEqual(plan('原文\n合意: https://x（2027-01-01）').act, 'agreed');
    const text = plan('原文').text;
    assert.strictEqual(plan(text, { sent: true }).act, 'landed');
    assert.strictEqual(plan(`${text}\n人間の一言`, { sent: true }).act, 'landed', '届いたあとの人間の直しも、消さない');
    assert.strictEqual(plan(text.replace('## 試作での検証', '## 消した'), { sent: true }).act, 'bad');
    assert.strictEqual(plan('原文', { sent: true }).act, 'write');
    assert.strictEqual(bodyPlan({ body: '原文', sections: s, handoff: { ...rec.handoff, checkedAt: 0 }, day: 'x', now: CHECK_FRESH_MS + 1 }).act, 'moved', '照らし合わせが古い（D44）');
    assert.strictEqual(plan('あ'.repeat(70_000), { base: bodyKey('あ'.repeat(70_000)) }).act, 'bad');
    assert.strictEqual(bodyPlan({ body: '原文', sections: `${s}\nghp_${'a'.repeat(36)}`, handoff: rec.handoff, day: 'x', now: 20 }).act, 'bad');
});
