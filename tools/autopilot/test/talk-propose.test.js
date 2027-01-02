'use strict';
// 作る前に案を見せる（#6140・H18・D38・D44・D63・D78）
const { test } = require('node:test');
const assert = require('node:assert');
const T = require('../src/talk');
const M = require('../src/monitor-talk');
const P = require('../src/talk-public');
const TT = require('../src/talk-task');
const R = require('../src/talk-propose');

const limits = T.talkLimits({});
const MIN = 60_000;
const read = (raw, text = '直して') => {
    const { errors, reply } = T.checkReply(raw);
    assert.deepEqual(errors, []);
    return { ...T.takeReply(T.newTalk({ id: 't-1', text }, { now: 0, waiting: 0, limits }), { no: 1, reply, now: 1 }), imageBase: '' };
};
const FIELDS = { who: '先生', when: '授業', what: '見る', joy: '分かる' };
const small = (o, text) => read({ kind: 'small', title: '直す', fields: FIELDS, ...o }, text);
const ask = (t, now = 0) => R.askProposal(t, { now, waiting: 0, limits });
const got = (t, o = {}) => R.takeProposal(t, { no: t.proposal.try, text: '「先生へ」にします。', basis: M.talkBasis(t), now: 5, ...o });

test('H18・D78: 「意見して」とあれば、案を先に見せる。書いていなくても選べる。EPIC では出さない', () => {
    assert.equal(M.talkFirst(small({ first: true })).on, true);
    assert.equal(M.talkFirst(small()).on, false);
    assert.equal(M.talkFirst(R.setFirst(small(), true)).on, true);
    for (const w of ['AI も意見して', '提案してください', '意見をください', '意見も聞かせて']) assert.equal(M.talkAsks({ text: w }), true, w);
    for (const w of ['先生の意見を集める欄', '提案の一覧を直す']) assert.equal(M.talkAsks({ text: w }), false, w);
    // 質問や EPIC と見たものも、小さなタスクに替えたら案を先に
    const t = read({ kind: 'answer', found: ['x'] }, 'これでよいか意見して');
    assert.deepEqual([M.talkFirst(t).can, M.talkFirst(T.pickPlace(t, 'small', 2)).on, M.talkFirst(T.pickPlace(t, 'epic', 2)).can], [false, true, false]);
});

test('D38: 案が出て「よい」を押すまで、作れない。「案を待たない」を選べば作れる（D63）', () => {
    const t = small({ first: true });
    assert.equal(P.talkMake(t).ok, false);
    const w = ask(t);
    assert.deepEqual([w.proposal.state, w.proposal.etaAt, P.talkMake(w).ok], ['reading', 10 * MIN, false]);
    const r = got(w);
    assert.deepEqual([P.talkMake(r).ok, /^よい。/.test(P.talkMake(r).label)], [true, true]);
    const skip = R.setFirst(w, false);
    assert.deepEqual([skip.proposal, P.talkMake(skip).ok, /^よい。/.test(P.talkMake(skip).label)], [null, true, false]);
    assert.equal(P.talkMake(R.setFirst(small({ first: true, fields: { ...FIELDS, joy: null } }), false)).ok, false, '欄がそろっていなければ作れない');
});

test('D44: 「よい」とする案は、公開される文に入り、押す前に見える。使わないと決めた案は入らない', () => {
    const r = got(ask(small({ first: true })));
    const doc = P.talkPublic(r);
    assert.ok(doc.body.includes('> 「先生へ」にします。') && doc.plain.includes('「先生へ」にします。'));
    assert.ok(P.talkBodyView(doc.body).some((x) => x.text.includes('「先生へ」にします。')));
    assert.ok(!P.talkPublic(R.setFirst(r, false)).body.includes('「先生へ」'));
    // 言い換えは、案の中の言葉にも効く
    assert.ok(P.talkPublic({ ...r, marks: [{ words: '先生へ', state: 'reworded', to: '案内' }] }).body.includes('> 「案内」にします。'));
});

test('定期タスクでも、案を待ち、よいとした案が作る画面の文に入る', () => {
    const t = read({ kind: 'task', title: 'まとめ', first: true, fields: { from: '2027-01-08 17:00', every: '毎週金曜', what: 'まとめる' } });
    assert.equal(TT.talkTaskMake(t, 0).ok, false);
    const r = got(ask(t));
    assert.equal(TT.talkTaskMake(r, 0).ok, true);
    assert.ok(TT.talkTaskPublic(r).body.includes('> 「先生へ」にします。') && TT.talkTaskPublic(r).plain.includes('「先生へ」'));
});

test('D63 の組み合わせ: 待つあいだ・案のあとに、替える・直す・言い直す・やめる', () => {
    const wait = ask(small({ first: true }));
    for (const [name, t] of [['待つあいだ', wait], ['案のあと', got(wait)]]) {
        // 行き先を替える → 案は取り消し。遅れて来た案も使わない
        for (const to of ['epic', 'bug', 'task', 'host']) {
            const p = T.pickPlace(t, to, 9);
            assert.equal(p.proposal, null, `${name} ${to}`);
            assert.equal(R.takeProposal(p, { no: 1, text: 'x', basis: '', now: 9 }), p);
        }
        assert.equal(P.talkMake(T.pickPlace(t, 'epic', 9)).ok, true, 'EPIC に替えれば、案を待たない');
        // 欄を直す → 案は残り、直したと分かる。公開される文にも書く
        const e = T.writeFields(t, { what: '読む' });
        const r = e.proposal.state === 'read' ? e : R.takeProposal(e, { no: 1, text: '案', basis: M.talkBasis(t), now: 9 });
        assert.equal(M.talkFirst(r).edited, true, name);
        assert.match(P.talkPublic(r).body, /案のあとで、人間が欄を直しました/);
        assert.equal(M.talkFirst(T.writeFields(r, { what: '見る' })).edited, false, 'もとに戻せば、直したことにならない');
        // 言い直す・やめる → 来ても使わない
        for (const end of ['closed', 'stopped']) { const x = T.endTalk(t, end, 9); assert.equal(R.takeProposal(x, { no: 1, text: 'x', basis: '', now: 9 }), x); }
    }
    // 小さなタスク → EPIC → 小さなタスク: 前の案は戻らず、もう一度頼む
    const back = T.pickPlace(T.pickPlace(wait, 'epic', 9), 'small', 10);
    assert.deepEqual([M.talkFirst(back).on, M.talkFirst(back).state], [true, 'none']);
    const again = ask(back, 20);
    assert.equal(R.takeProposal(again, { no: 1, text: '古い案', basis: '', now: 30 }), again, '取り消した回の案は使わない');
});

test('めやす・もう一度頼む・返事が 2 つ来たときは、読むときと同じしくみ', () => {
    const w = ask(small({ first: true }));
    assert.equal(T.waitingCount([w]), 1);
    assert.deepEqual(T.nextReads([w], [], limits).map((x) => [T.runKey(x), x.job]), [['t-1/p#1', 'propose']]);
    assert.deepEqual(T.nextReads([w], ['t-1/p#1'], limits), []);
    assert.equal(M.talkDeskRow({ ...w, phase: 'read', proposal: { ...w.proposal, phase: 'reading' } }), null, '待つあいだは人間の番でない');
    assert.equal(R.askProposal(w, { now: 1, waiting: 0, limits }), null, '続けて押しても 1 つ');
    assert.equal(R.againProposal(w, { now: 10 * MIN, waiting: 0, limits }), null, 'ちょうどは、まだ過ぎていない');
    const late = { ...w, phase: 'read', proposal: { ...w.proposal, phase: T.talkPhase(w.proposal, 11 * MIN) } };
    assert.equal(M.talkDeskRow(late).late, true);
    const a = R.againProposal(w, { now: 11 * MIN, waiting: 0, limits });
    assert.equal(a.proposal.try, 2);
    const first = R.takeProposal(a, { no: 1, text: '前の回', basis: '', now: 12 * MIN });
    assert.equal(first.proposal.text, '前の回');
    assert.equal(R.takeProposal(first, { no: 2, text: 'あと', basis: '', now: 13 * MIN }), first);
    const failed = R.failProposal(w, { no: 1, error: '時間切れ' });
    assert.equal(T.talkPhase(failed.proposal, 1), 'late');
});

test('案の形: 長すぎる・空・知らない欄は受けない', () => {
    assert.deepEqual(R.checkProposal({ text: ' 案 ', outside: [5, 5] }), { errors: [], reply: { text: '案', outside: [5] } });
    for (const x of [{}, { text: '' }, { text: 'あ'.repeat(4001) }, { text: 'a', more: 1 }, { text: 'a', outside: ['x'] }, null]) assert.ok(R.checkProposal(x).errors.length, JSON.stringify(x));
});

test('D9: 「いまはやらない」に外した話も、案が届く・めやすを過ぎると、作業机に戻る。案を待つあいだは用が無い', () => {
    const { boardNeeds, asideKeys, putAside } = require('../src/aside');
    const { talkNeedFacts } = require('../src/aside-io');
    const needs = (t, now) => boardNeeds({ items: [] }, { talks: [talkNeedFacts(t, now)] });
    const t = small({ first: true });
    const store = putAside({}, 't-1', needs(t, 1)['t-1'], 1);
    assert.deepEqual(asideKeys(store, needs(t, 1)), ['t-1']);
    const w = ask(t);
    assert.deepEqual(needs(w, 1)['t-1'], []);
    assert.match(M.talkDeskRow({ ...t, phase: 'read' }).now, /案を見せてもらう/, '作れない様子を「全部そろいました」と言わない');
    assert.deepEqual(asideKeys(store, needs(w, 11 * MIN)), [], 'めやすを過ぎた');
    assert.deepEqual(asideKeys(store, needs(got(w), 6)), [], '案が届いた');
    const late = putAside({}, 't-1', needs(w, 11 * MIN)['t-1'], 1);
    assert.deepEqual(asideKeys(late, needs(w, 12 * MIN)), ['t-1'], '同じ用なら、外したまま');
});
