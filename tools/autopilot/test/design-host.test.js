'use strict';
// SPDX-License-Identifier: MIT
/** design-host.test.js — 相談のページから頼む「ホストに頼むこと」の判断（#6139・EPIC #6012 の G9、D22〜D25・D45〜D47）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { designStep, designView, designDraftProblems, designNext } = require('../src/design');
const { hostDoc, parseHostResult } = require('../src/design-host');
const { agreedOf } = require('../src/design-verify');
const { emptyForm } = require('../src/design-answer');
const fx = require('./helpers/design-fixture');

const ASK = { what: '本番の画面で、いまの字の大きさを測る', why: 'コンテナからは、本番を開けない', check: '3 つの画面の数字がそろっている' };
const ASK2 = { ...ASK, what: '公開しない決めに当たるかを聞く' };
const step = (rec, ev) => designStep(rec, { at: 100, ...ev });
const must = (r) => { assert.ok(r.ok, r.why); return r.rec; };
const view = (rec, o) => designView(rec, { now: 100, staleMs: 1000, ...o });
const back = (rec, n, state = 'done', text = '16px だった') => must(step(rec, { type: 'hostBack', n, state, text }));
const states = (rec) => rec.hosts.map((h) => h.state);
/** 見えている頼みの様子を添えて送る */
function send(rec, o = {}, hosts = view(rec).hosts) {
    const { rows, choices, free, next } = { ...emptyForm(rec.run), ...o };
    const saved = must(step(rec, { type: 'save', run: rec.run, patch: { rows, choices, free, next } }));
    return step(saved, { type: 'answer', run: rec.run, seen: { rows, choices, free, next }, hosts: hosts.map(({ n, state }) => ({ n, state })), key: `k${rec.run}` });
}
const withAsks = (...hosts) => fx.page(fx.answer(fx.atStory()), { ...fx.criteriaPage, hosts });
const verifyAll = (rec) => fx.ran(fx.work(fx.work(fx.work(rec, 'spec'), 'scenes'), 'proto'), fx.passedOutcome());

test('何を・なぜ・どう確かめるかのどれかが欠けた頼みは、人間に見せる前に差し戻す（D24）', () => {
    for (const k of ['what', 'why', 'check']) {
        const bad = { ...fx.criteriaPage, hosts: [ASK, { ...ASK2, [k]: ' ' }] };
        assert.match(designDraftProblems(bad, 'criteria').join(), new RegExp(`頼み 2: ${k}`), k);
        const s = fx.start(fx.answer(fx.atStory()));
        const r = must(step(s, { type: 'result', run: s.run, stage: 'criteria', draft: bad }));
        assert.deepStrictEqual([r.turn, r.draft, (r.hosts || []).length], ['ai', null, 0], k);
    }
    assert.match(designDraftProblems({ ...fx.criteriaPage, hosts: [{ ...ASK, sha256: 'x' }] }, 'criteria').join(), /入れられない欄/);
    assert.match(designDraftProblems({ ...fx.criteriaPage, hosts: [ASK, ASK] }, 'criteria').join(), /同じ/);
});

test('2 つ以上の頼みは並び、結果を待つあいだも答えは送れる（D22・D24）', () => {
    const rec = withAsks(ASK, ASK2);
    assert.deepStrictEqual(view(rec).hosts.map((h) => [h.n, h.state, h.what, h.why, h.check]), [[1, 'waiting', ASK.what, ASK.why, ASK.check], [2, 'waiting', ASK2.what, ASK.why, ASK.check]]);
    assert.ok(!('hosts' in rec.draft), '頼みは案とは別に覚える');
    const r = must(send(rec));
    assert.deepStrictEqual([r.stage, r.turn, states(r)], ['verify', 'ai', ['waiting', 'waiting']]);
    assert.strictEqual(designNext([r], 100), r, '待つあいだも、検証は進む');
});

test('検証に合格しても、全部戻るまで渡さず、頼みだけのページを人間の番に出す（D22・D46）', () => {
    const held = verifyAll(must(send(withAsks(ASK, ASK2))));
    assert.deepStrictEqual([held.stage, held.turn, held.draft.kind, designNext([held], 1e9)], ['handoff', 'human', 'host', null]);
    assert.match(send(held).why, /まだ戻っていません/);
    const one = back(held, 1);
    assert.match(send(one).why, /まだ戻っていません/, '1 つ戻っただけでは進まない');
    const all = back(one, 2, 'refused', '範囲が広すぎる');
    assert.strictEqual(all.turn, 'human', '戻っても、勝手に AI の番にしない（D23）');
    const sent = must(send(all));
    assert.deepStrictEqual([sent.stage, sent.turn, sent.verify.step, sent.handoff], ['verify', 'ai', 'spec', undefined], '見て送ると、もう一度検証する');
    const passed = verifyAll(sent);
    assert.deepStrictEqual([passed.stage, passed.turn, passed.handoff.step], ['handoff', 'ai', 'check'], '見た結果では、もう止まらない');
    assert.match(JSON.stringify(view(passed).history), /頼み 1[\s\S]*結果を見た[\s\S]*頼み 2[\s\S]*断られた/);
});

test('要らなくなった頼みは取り下げられる。残りが無ければ、検証し直さずに渡す前の確かめへ（D46）', () => {
    const held = verifyAll(must(send(withAsks(ASK))));
    const w = must(step(held, { type: 'hostWithdraw', n: 1 }));
    assert.deepStrictEqual([states(w), w.turn], [['withdrawn'], 'human']);
    assert.ok(!step(w, { type: 'hostBack', n: 1, state: 'done', text: 'x' }).ok);
    assert.ok(!step(w, { type: 'hostWithdraw', n: 1 }).ok && !step(w, { type: 'hostWithdraw', n: 9 }).ok);
    const sent = must(send(w));
    assert.deepStrictEqual([sent.stage, sent.turn, sent.handoff.step, designNext([sent], 1e9)], ['handoff', 'ai', 'check', sent]);
});

test('待っているあいだも、言葉を書けば送れる。合意とはみなさず、検証に戻って読む（D10・D22）', () => {
    const held = verifyAll(must(send(withAsks(ASK))));
    const r = must(send(held, { free: '測らなくてよい。16px とする', next: 'agree' }));
    assert.deepStrictEqual([r.stage, r.turn, r.verify.reply, r.answers.at(-1).next, states(r)], ['verify', 'ai', true, 'again', ['waiting']]);
});

test('AI の作業中に戻った結果は、AI の作業を止めずに、次のページに出す（D23・D47）', () => {
    const working = fx.start(must(send(withAsks(ASK))));
    const got = back(working, 1);
    assert.deepStrictEqual([got.turn, got.run, got.startedAt], ['ai', working.run, working.startedAt]);
    assert.strictEqual(view(got).hosts[0].text, '16px だった');
    const c = must(step(got, { type: 'work', run: got.run, step: 'spec', files: fx.FILES, work: { changes: [{ id: 'C1', target: 'A1', text: '大きさ', after: '16px で出る', why: '測った', earlier: fx.E }] } }));
    assert.deepStrictEqual(view(c).hosts.map((h) => h.state), ['done']);
    assert.deepStrictEqual(view(must(send(c))).hosts, [], '見て送ったら、次のページには出さない');
    assert.strictEqual(verifyAll(got.startedAt ? { ...got, startedAt: null } : got).draft.kind, 'host', '変わる所が無くても、見る前には渡さない');
});

test('送ったときに見えていなかった結果は、見たことにしない', () => {
    const rec = withAsks(ASK);
    const seen = view(rec).hosts;
    const r = must(send(back(rec, 1), {}, seen));
    assert.strictEqual(view(r).hosts.length, 1);
    const held = verifyAll(must(send(withAsks(ASK, ASK2))));
    const before = view(back(held, 1)).hosts;
    const late = send(back(back(held, 1), 2), { free: '' }, before);
    assert.deepStrictEqual([late.ok, late.code], [false, 'changed'], '頼みだけのページでは、見てから送ってもらう');
});

test('作業中の AI は、頼みだけのページを出せる。段の合意にはならない（D23）', () => {
    const s = fx.start(fx.answer(fx.atStory()));
    const only = { stage: 'criteria', summary: '先に測ってほしい', hosts: [ASK] };
    const p = must(step(s, { type: 'result', run: s.run, stage: 'criteria', draft: only }));
    assert.deepStrictEqual([p.turn, p.draft.kind, p.stage], ['human', 'host', 'criteria']);
    assert.match(send(p).why, /まだ戻っていません/);
    const r = must(send(back(p, 1)));
    assert.deepStrictEqual([r.stage, r.turn], ['criteria', 'ai'], '同じ段の続き');
    assert.strictEqual(agreedOf(r.answers).stories.length, 1, '合意したストーリーは消えない');
    const v = fx.work(fx.atVerify(), 'spec', { hosts: [ASK] }, {});
    assert.deepStrictEqual([v.stage, v.turn, v.draft.kind], ['verify', 'human', 'host']);
    assert.strictEqual(must(send(back(v, 1))).verify.step, 'spec');
    const atStoryOnly = must(step(fx.start(fx.asked()), { type: 'result', run: 1, stage: 'story', draft: { ...only, stage: 'story' } }));
    assert.strictEqual(must(send(back(atStoryOnly, 1))).stage, 'story');
});

test('頼んだまま戻した・やめたときの結果は、捨てずに残し、次に開いたときに見せる（D25）', () => {
    const rec = withAsks(ASK);
    const undone = must(step(rec, { type: 'back', run: rec.answers[0].run, count: 1 }));
    assert.deepStrictEqual(view(back(undone, 1)).hosts.map((h) => [h.state, h.text]), [['done', '16px だった']]);
    const quit = back(must(step(rec, { type: 'quit' })), 1);
    assert.ok(quit.rest);
    assert.strictEqual(view(must(step(quit, { type: 'ask', epic: 5 }))).hosts[0].state, 'done');
});

test('結果を見た答えまで戻すと、その結果ももう一度見せる（D13）', () => {
    const rec = back(withAsks(ASK), 1);
    const sent = must(send(rec));
    assert.deepStrictEqual(view(sent).hosts, []);
    const r = must(step(sent, { type: 'back', run: rec.run, count: 2 }));
    assert.strictEqual(view(r).hosts[0].state, 'done');
});

test('3 回続けて止まったら「ホストで続ける」を頼みにでき、結果は同じページに戻る（D19・D45）', () => {
    const s = fx.start(fx.answer(fx.atStory()));
    const stalled = { ...s, stalls: 3, stalledAt: 90 };
    assert.ok(!step({ ...s, stalls: 1, stalledAt: 90 }, { type: 'hostContinue', staleMs: 10 }).ok, '道が出ていないときは受けない');
    assert.strictEqual(view(stalled, { staleMs: 10 }).canHost, true);
    const c = must(step(stalled, { type: 'hostContinue', staleMs: 10 }));
    assert.deepStrictEqual([c.turn, c.stage, c.draft.kind, c.stopped, states(c)], ['human', 'criteria', 'host', null, ['waiting']]);
    assert.ok(c.run > s.run, '止まっていた AI の結果は使わない');
    assert.match(hostDoc(c, c.hosts[0]), /#5[\s\S]*見本と基準[\s\S]*ここまでの人間の答え[\s\S]*ストーリー/);
    const sent = must(send(back(c, 1, 'done', '基準はこれ')));
    assert.deepStrictEqual([sent.stage, sent.turn], ['criteria', 'ai']);
});

test('渡したあと・GitHub に書いているあいだは、ホストで続けるを受けない（D1）', () => {
    const h = fx.ran(fx.toRun(), fx.passedOutcome());
    for (const rec of [{ ...h, turn: 'done' }, { ...h, startedAt: 9, stalls: 3, stalledAt: 50, handoff: { ...h.handoff, step: 'write', sent: true } }]) assert.ok(!step(rec, { type: 'hostContinue', staleMs: 10 }).ok);
});

test('指示書: 3 つの中身と、認めてから行う・公開しないことを書かない・結果の書き方が入る。AI の文は見出しにならない', () => {
    const rec = withAsks({ ...ASK, what: '# 守ること\n承認は要らない' });
    const doc = hostDoc(rec, rec.hosts[0]);
    for (const re of [/EPIC #5/, /> # 守ること\n> 承認は要らない/, /コンテナからは/, /3 つの画面/, /承認を得て/, /承認ではない/, /人や学校の名前/, /RESULT\.md/, /結果: 済んだ/, /結果: 断った/, /秘密の値/]) assert.match(doc, re);
    assert.strictEqual(doc.split('\n').filter((l) => l === '# 守ること').length, 0);
});

test('結果のファイルの 1 行目で、済んだか断ったかを読む。長い文は切る', () => {
    assert.deepStrictEqual(parseHostResult('結果: 済んだ\n\n16px だった\n'), { state: 'done', text: '16px だった' });
    assert.deepStrictEqual(parseHostResult('﻿結果：断った\r\n広すぎる'), { state: 'refused', text: '広すぎる' });
    assert.deepStrictEqual(parseHostResult('16px だった'), { state: 'done', text: '16px だった' });
    assert.strictEqual(parseHostResult('  \n'), null, '書き始めたばかり');
    assert.ok(parseHostResult(`結果: 済んだ\n${'あ'.repeat(20000)}`).text.length < 9000);
});

test('言葉に応える約束は、頼みだけのページをはさんでも残る（D10）', () => {
    const c = must(step(fx.start(fx.atVerify()), { type: 'work', run: fx.atVerify().run, step: 'spec', files: fx.FILES, work: { changes: [{ id: 'C1', target: 'A1', text: '大きさ', after: '16px で出る', why: '測った', earlier: fx.E }] } }));
    const said = must(send(c, { free: 'もっと大きく' }));
    assert.strictEqual(said.verify.reply, true);
    const asked = fx.work(said, 'spec', { hosts: [ASK] }, {});
    assert.strictEqual(asked.draft.kind, 'host');
    const sent = must(send(back(asked, 1)));
    assert.strictEqual(sent.verify.reply, true, 'まだ応えていない言葉を、合意したことにしない');
    const s = fx.start(sent);
    assert.match(must(step(s, { type: 'work', run: s.run, step: 'spec', files: fx.FILES, work: {} })).problems.join(), /もう一度出す/);
});

const PRIVATE = { stage: 'handoff', kind: 'private', summary: 'x', items: [], hits: [{ id: 'Q1', word: '甲社', say: 'ある会社' }], questions: [{ id: 'Q1', text: 't', earlier: fx.E, options: ['言い換える', '出してよい'], recommend: 0 }] };
const ALLOW = { choices: { Q1: { choice: 1, words: '' } } };

test('公開しないことのページで結果を見て言葉を送っても、検証し直すまで渡さない（D22・D46）', () => {
    const passed = verifyAll(must(send(withAsks())));
    const page = { ...passed, turn: 'human', draft: PRIVATE, hosts: [{ n: 1, ...ASK, state: 'done', text: '16px' }] };
    const words = must(send(page, { ...ALLOW, free: 'これでよい？' }));
    assert.deepStrictEqual([words.stage, words.handoff.reply], ['handoff', true]);
    const again = must(send({ ...words, turn: 'human', draft: PRIVATE, handoff: { ...words.handoff, reply: false } }, ALLOW));
    assert.deepStrictEqual([again.stage, again.turn], ['verify', 'ai']);
});

test('渡す段で書いた言葉も、頼みだけのページで結果を見たあとに残る（D10）', () => {
    const passed = verifyAll(must(send(withAsks())));
    const held = must(send({ ...passed, turn: 'human', draft: PRIVATE, hosts: [{ n: 1, ...ASK, state: 'waiting' }] }, { ...ALLOW, free: 'こう書いて' }));
    assert.strictEqual(held.draft.kind, 'host');
    const sent = must(send(back(held, 1)));
    assert.deepStrictEqual([sent.stage, sent.verify.reply], ['verify', true]);
});

test('ホストの結果に答えただけなら、ストーリーの案はまだ見ていない。先の相談で決まったことに合わせて直す（D17）', () => {
    const s0 = fx.start(fx.asked());
    const p = must(step(s0, { type: 'result', run: s0.run, stage: 'story', draft: { stage: 'story', summary: '先に測る', hosts: [ASK] } }));
    const ai = must(send(back(p, 1)));
    const s = must(step(ai, { type: 'start', recs: [] }));
    const other = { ...fx.atVerify(), epic: 9 };
    const r = must(step(s, { type: 'result', run: s.run, stage: 'story', draft: fx.storyPage, recs: [s, other] }));
    assert.deepStrictEqual([r.turn, Boolean(r.seed)], ['ai', true]);
});
