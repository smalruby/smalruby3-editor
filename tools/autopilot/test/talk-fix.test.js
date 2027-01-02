'use strict';
// 合意の中に収まる頼みを、作っている AI が切れ目で直す（#6274・EPIC #6098 の H5・H7・I3）の判断
const { test } = require('node:test');
const assert = require('node:assert');
const T = require('../src/talk');
const W = require('../src/talk-work');
const F = require('../src/talk-fix');
const M = require('../src/monitor-work');
const { talkDeskRow, talkState } = require('../src/monitor-talk');
const { hostPasteOf } = require('../src/talk-host');
const { boardNeeds } = require('../src/aside');
const { talkNeedFacts } = require('../src/aside-io');
const { selectReleaseCheckEntries } = require('../src/release-check');
const { phaseForItem } = require('../src/phases');

const MIN = 60_000;
const limits = T.talkLimits({});
const FIX = { kind: 'request', request: '題名を短くする', fits: true };
const ask = (x = {}) => T.newTalk({ id: 't-a', text: '題名を短くして', issue: 10, purpose: 'work', ...x }, { now: 0, waiting: 0, limits });
const take = (t, raw, now = MIN) => {
    const r = W.checkWorkReply(raw);
    assert.deepEqual(r.errors, []);
    return W.takeWorkReply(t, { no: 1, reply: r.reply, now, limits });
};
const request = (x, raw) => take(ask(x), { ...FIX, ...raw });
const view = (t, now = MIN) => ({ ...t, phase: T.talkPhase(t, now) });

const EPIC = { issue: 10, kind: 'EPIC', title: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', labels: ['🧭 tracking'], agreed: true, subIssues: { total: 2, completed: 0 } };
const kid = (issue, x = {}) => ({ issue, kind: 'Issue', title: '子', status: 'In Progress', aiStatus: 'Implementing', labels: [], parent: { number: 10 }, ...x });
const small = (x = {}) => ({ issue: 20, kind: 'Issue', title: '小', status: 'In Progress', aiStatus: 'Implementing', labels: [], ...x });
const route = (t, items, finished = []) => F.fixRoute(t, { items, finished });

test('頼みの返事には、合意に収まるか（fits）が要る。収まらないなら、何が変わるか（changes）も要る（k3）', () => {
    const bad = (raw) => W.checkWorkReply(raw).errors.length > 0;
    assert.ok(bad({ kind: 'request', request: 'x' }));
    assert.ok(bad({ kind: 'request', request: 'x', fits: false }));
    assert.ok(!bad({ kind: 'request', request: 'x', fits: false, changes: '基準 A1 が変わる' }));
    assert.ok(bad({ kind: 'answer', text: 'x', saw: ['a'], fits: true }), '頼みでないものには付けない');
    assert.ok(bad({ kind: 'maker' }), '作っている AI に聞くことが要る');
    assert.ok(!bad({ kind: 'maker', request: 'なぜこの形にしたか', child: 11 }));
    assert.ok(bad({ ...FIX, child: 'x' }));
});

test('合意に収まる頼みは直すのを待ち、人間の番には入らない。めやすを過ぎたら人間の番（D9・D87）', () => {
    const t = request();
    assert.deepEqual([t.state, t.fix.state, T.talkPhase(t, MIN)], ['read', 'waiting', 'fixing']);
    assert.equal(talkDeskRow(view(t)), null);
    assert.equal(talkState(view(t)).tone, 'ai');
    assert.equal(T.talkPhase(t, t.fix.etaAt), 'fixing', 'ちょうどは過ぎていない');
    const late = view(t, t.fix.etaAt + 1);
    assert.deepEqual([late.phase, talkDeskRow(late).late], ['late', true]);
    assert.match(talkDeskRow(late).now, /直っていません/);
});

test('めやすを過ぎた頼みは、もう一度頼むのも、ホストに貼る文にするのもできる（D95）', () => {
    const t = request();
    const at = t.fix.etaAt + 1;
    assert.equal(F.askFixAgain(t, MIN, limits), null, 'まだ過ぎていない');
    const again = F.askFixAgain(t, at, limits);
    assert.deepEqual([T.talkPhase(again, at), again.fix.try, again.rev > t.rev], ['fixing', 2, true]);
    assert.ok(W.refuseWorkOp(t, 'pick', { to: 'host' }, MIN));
    assert.equal(W.refuseWorkOp(t, 'pick', { to: 'host' }, at), null);
    const host = T.pickPlace(t, 'host', at);
    assert.match(hostPasteOf(host), /題名を短くする/);
    assert.deepEqual([T.talkPhase(host, at), talkDeskRow(view(host, at)).host], ['read', true]);
});

test('直しかけているあいだに「もう一度頼む」を押しても、2 つめは始まらない', () => {
    const given = F.giveFix(request(), 11);
    const again = F.askFixAgain(given, given.fix.etaAt + 1, limits);
    assert.deepEqual([again.fix.state, again.fix.to], ['given', 11]);
});

test('合意を変える頼みは直さず、何が変わるかを出して人間の番に出す。頼みは残り、ホストに貼る文にもできる（k3）', () => {
    const t = request({}, { fits: false, changes: '基準 A1 の「3 件まで」が変わる' });
    assert.equal(T.talkPhase(t, MIN), 'changes');
    assert.equal(T.talkPhase(t, 9e9), 'changes', 'めやすは関係が無い');
    const row = talkDeskRow(view(t));
    assert.match(row.now, /合意した内容を変えます/);
    assert.equal(M.workNews([view(t)]).length, 0, '人間の番の行と 2 つに出さない');
    assert.deepEqual([row.late, row.ready], [false, true]);
    assert.equal(W.refuseWorkOp(t, 'pick', { to: 'host' }, MIN), null);
    assert.match(hostPasteOf(T.pickPlace(t, 'host', MIN)), /A1/);
    assert.equal(M.workHold([t], 10, []).length, 1, '決めるまでは確かめに進まない（D20）');
});

test('だれが直すか: 子のことはその子、済んだ子のこと・EPIC 全体のことは直しの子、小さなタスクは自分', () => {
    const items = [EPIC, kid(11), kid(12, { status: 'Close' })];
    assert.deepEqual(route(request({ about: 11 }), items), { to: 'worker', issue: 11, pull: false });
    assert.deepEqual(route(request({}, { child: 11 }), items), { to: 'worker', issue: 11, pull: false }, 'AI が見分けた子');
    assert.deepEqual(route(request({}, { child: 99 }), items), { to: 'child' }, 'この EPIC の子でない番号は使わない');
    assert.deepEqual(route(request({ about: 12 }), items), { to: 'child' });
    assert.deepEqual(route(request(), items), { to: 'child' });
    assert.deepEqual(route(request({ issue: 20 }), [small()]), { to: 'worker', issue: 20, pull: false });
    assert.equal(route(request({ issue: 20 }), [small({ status: 'Done' })]).to, 'none');
    assert.equal(route(request(), [{ ...EPIC, status: 'Close' }]).to, 'none');
    assert.equal(route(request(), [], [{ issue: 10 }]).to, 'none');
});

test('直しの子がもう動いていれば合流し、閉じたら次の子を作る', () => {
    const t = request();
    const made = { ...t, fix: { ...t.fix, child: 13 } };
    assert.deepEqual(F.fixRoute(made, { items: [EPIC, kid(13)], finished: [] }), { to: 'worker', issue: 13, pull: false });
    assert.equal(F.fixRoute(made, { items: [EPIC], finished: [] }).to, 'hold', '作ってすぐは、板にまだ無い');
    const b = request({ id: 't-b' });
    assert.deepEqual(F.fixRoute(b, { items: [EPIC, kid(13)], finished: [], talks: [made, b] }), { to: 'worker', issue: 13, pull: false });
    assert.deepEqual(F.fixRoute(made, { items: [EPIC, kid(13, { status: 'Close' })], finished: [] }), { to: 'child' });
});

test('確かめの番で止まっているものは引き戻す。人間が GitHub で止めたものは動かさない（D96）', () => {
    const at = (x) => route(request({ issue: 20 }), [small(x)]);
    for (const x of [{ status: 'Review', hitl: true }, { status: 'DoD', hitl: true }, { status: 'DoD', aiStatus: 'Running DoD' }, { status: 'In Progress', aiStatus: 'Running DoD' }]) assert.deepEqual(at(x), { to: 'worker', issue: 20, pull: true });
    for (const x of [{ status: 'Blocked' }, { status: 'Icebox' }, { hitl: true }, { hitlLabel: true }, { labels: ['🙋 HITL'] }]) assert.equal(at(x).to, 'hold', JSON.stringify(x));
    const child = (x) => route(request({ about: 11 }), [EPIC, kid(11, x)]);
    assert.deepEqual(child({ status: 'Review' }), { to: 'worker', issue: 11, pull: true }, '自動マージの前に引き戻す');
    assert.equal(child({ status: 'Review', hitl: true }).to, 'hold');
    assert.equal(route(request(), [{ ...EPIC, status: 'Blocked' }]).to, 'hold');
});

test('小さなタスクで人間が差し戻した（🙋 を外した・［気になる］を送った）ときは、引き戻さずに address-review に渡す（差し戻しを読み落とさない）', () => {
    for (const status of ['Review', 'DoD']) {
        const item = small({ status, aiStatus: null });
        assert.equal(phaseForItem(item, {}), 'address-review');
        assert.deepEqual(route(request({ issue: 20 }), [item]), { to: 'worker', issue: 20, pull: false });
        assert.equal(route(take(ask({ issue: 20 }), { kind: 'maker', request: 'x' }), [item]).to, 'worker');
    }
});

test('小さなタスクのフォローアップ（親が EPIC でない）も、小さなタスクと同じに引き戻す', () => {
    const items = [small(), small({ issue: 21, status: 'Review', hitl: true, parent: { number: 20 } })];
    assert.deepEqual(route(request({ issue: 21 }), items), { to: 'worker', issue: 21, pull: true });
});

test('前の直しの子が済んで一覧から消えたあとの頼みも、次の直しの子を作る', () => {
    const a = request({ id: 't-a' });
    const done = F.settleFix(F.giveFix({ ...a, fix: { ...a.fix, child: 13 } }, 13), { did: 'fixed', text: 'x' }, { issue: 13, now: 9 });
    const b = request({ id: 't-b' });
    assert.deepEqual(F.fixRoute(b, { items: [EPIC], talks: [done, b] }), { to: 'child' });
    // 自分の直しの子が、直さないまま閉じた
    const mine = F.sawChild({ ...b, fix: { ...b.fix, child: 14 } }, [EPIC, kid(14)]);
    assert.deepEqual(F.fixRoute(mine, { items: [EPIC], talks: [mine] }), { to: 'child' });
    // 一度も一覧に出ないまま閉じた子も、もう一度頼むと外れる
    const lost = F.askFixAgain({ ...b, fix: { ...b.fix, child: 14 } }, b.fix.etaAt + 1, limits);
    assert.equal(lost.fix.child, null);
    assert.equal(F.askFixAgain(mine, mine.fix.etaAt + 1, limits).fix.child, 14, '動いている子は外さない');
});

test('公開しない言葉の印が残っていても、作っている AI には渡す。印の言葉を GitHub に書かないことを添える（D53）', () => {
    const t = { ...request({ about: 11, text: '山田さんの題名を短く' }), marks: [{ words: '山田さん', why: '名前', state: 'open' }] };
    assert.ok(F.canGiveFix(t));
    const text = W.talksForWorker([t], 10, null, [t]);
    assert.match(text, /公開しないほうがよい言葉[^\n]*「山田さん」/);
    assert.equal(W.talksForWorker([t], 10), null, '直す worker のほかには渡さない');
});

test('設計待ちの EPIC は、合意に収まるかを問わず、本文に足す文を見せる（D18）', () => {
    const epic = { issue: 10, kind: 'EPIC', title: 'E', status: 'Backlog', labels: [], agreed: false };
    assert.equal(route(request(), [epic]).to, 'add');
    const t = F.placeFix(request({}, { fits: false, changes: 'x' }), { to: 'add' });
    assert.equal(T.talkPhase(t, 9e9), 'add');
    assert.match(talkDeskRow(view(t)).now, /本文に足す/);
    for (const op of ['addTo', 'mark', 'images']) assert.equal(W.refuseWorkOp(t, op, {}, MIN), null, op);
    assert.ok(W.refuseWorkOp(t, 'make', {}, MIN));
    assert.ok(W.refuseWorkOp(request(), 'addTo', {}, MIN));
    assert.equal(route(request(), [{ ...epic, agreed: undefined }]).to, 'hold', '合意したかを読めていない');
    assert.equal(route(request(), [{ ...epic, status: 'In Progress', agreed: true }]).to, 'hold', '分けるのを待つ');
});

test('作っている AI に聞くことは、その worker に渡す。もういなければ、わけを出して人間の番（e1）', () => {
    const q = (x) => take(ask(x), { kind: 'maker', request: 'なぜこの形か' });
    assert.deepEqual(route(q({ about: 11 }), [EPIC, kid(11)]), { to: 'worker', issue: 11, pull: false });
    const gone = route(q({ about: 11 }), [EPIC, kid(11, { status: 'Close' })]);
    assert.equal(gone.to, 'none');
    assert.equal(route(q({ issue: 20 }), [small({ status: 'Review', hitl: true })]).to, 'none', '答えるためだけに、確かめの番から引き戻さない');
    const t = F.placeFix(q({ about: 11 }), gone);
    assert.equal(T.talkPhase(t, MIN), 'late');
});

test('「直しました」は同じ話に付き、新しい答えになる。見たあとでも、もう一度知らせる（k3・I3）', () => {
    const t = { ...F.giveFix(request({ about: 11 }), 11), seenAt: 5 };
    const done = F.settleFix(t, { did: 'fixed', text: '題名を 20 字にした' }, { issue: 11, now: 9 });
    assert.deepEqual([done.state, done.result, done.fix.did, done.fix.said], ['done', { kind: 'fixed', by: 11 }, 'fixed', '題名を 20 字にした']);
    assert.ok(M.workUnseen(done));
    assert.equal(M.workNews([done])[0].at, 9);
    assert.equal(talkState(view(done)).label, '直しました');
    assert.equal(F.settleFix(done, { did: 'fixed', text: 'x' }, { issue: 11, now: 10 }), done, '2 回めは受けない');
});

test('作っている AI が合意を変えると見たら直さず人間へ。直せないときはわけを出す', () => {
    const t = F.giveFix(request(), 11);
    const c = F.settleFix(t, { did: 'changes', text: '基準 A1 が変わる' }, { issue: 11, now: 9 });
    assert.deepEqual([T.talkPhase(c, 9), c.reply.changes], ['changes', '基準 A1 が変わる']);
    const n = F.settleFix(t, { did: 'not-fixed', text: '画面が別の所にある' }, { issue: 11, now: 9 });
    assert.deepEqual([T.talkPhase(n, 9), n.fix.error], ['late', '画面が別の所にある']);
});

test('返事が無いまま終わっても頼みは消えない。2 回続いたら人間の番。失敗した回は数えない', () => {
    const t = F.giveFix(request(), 11);
    const failed = F.settleFix(t, null, { issue: 11, now: 9, finished: false });
    assert.deepEqual([failed.fix.state, failed.fix.misses], ['waiting', 0]);
    const once = F.settleFix(t, null, { issue: 11, now: 9, finished: true });
    assert.deepEqual([once.fix.state, T.talkPhase(once, 9)], ['waiting', 'fixing']);
    const twice = F.settleFix(F.giveFix(once, 11), null, { issue: 11, now: 9, finished: true });
    assert.equal(T.talkPhase(twice, 9), 'late');
    assert.equal(F.settleFix(t, null, { issue: 12, now: 9, finished: true }), t, 'ほかの作業の終わりは関係が無い');
});

test('worker の返事は、形の悪いものだけを捨てる', () => {
    assert.deepEqual(F.readTalkReplies([{ id: 't-a', did: 'fixed', text: ' 直した ' }, { id: 't-b', did: 'merged', text: 'x' }, { id: 't-c', did: 'fixed', text: '' }, null, 5]), [{ id: 't-a', did: 'fixed', text: '直した' }]);
    assert.deepEqual(F.readTalkReplies('x'), []);
    assert.deepEqual(F.readTalkReplies(undefined), []);
});

test('確かめに進まないのは、読まれていない話・直しを待つ頼み・直した子がまだ入っていないあいだ。出口がある（D87）', () => {
    const held = (t, items = []) => M.workHold([t], 10, items).length;
    assert.equal(held(ask()), 1, 'まだ読まれていない');
    assert.equal(held(request()), 1);
    assert.equal(held(take(ask(), { kind: 'answer', text: 'x', saw: ['a'] })), 0);
    assert.equal(held(T.endTalk(request(), 'stopped', 1)), 0);
    assert.equal(held(T.endTalk(request(), 'closed', 1)), 0);
    assert.equal(held(T.pickPlace(request(), 'host', 9e9)), 0, 'ホストに貼る文にしたら待たない');
    const fixed = F.settleFix(F.giveFix(request(), 13), { did: 'fixed', text: 'x' }, { issue: 13, now: 9 });
    assert.equal(held(fixed, [kid(13)]), 1);
    assert.equal(held(fixed, [kid(13, { status: 'Close' })]), 0);
    assert.equal(held(fixed, [kid(13, { status: 'Icebox' })]), 0);
    assert.equal(M.workHold([ask()], 20, []).length, 0, 'ほかの作業は止めない');
    assert.equal(held(fixed, null), 1, '板をまだ読んでいなければ、入ったとみなさない');
    assert.match(M.workHoldText(M.workHold([ask()], 10, [])), /確かめ/);
    assert.equal(M.workHoldText([]), '');
});

test('子が全部済んでも、頼みが残っていればリリースの確認に入れない', () => {
    const epic = { ...EPIC, itemId: 'I', subIssues: { total: 1, completed: 1 } };
    assert.equal(selectReleaseCheckEntries([epic], {}).length, 1);
    assert.equal(selectReleaseCheckEntries([epic], { held: (n) => n === 10 }).length, 0);
});

test('worker に渡す文: 番号（id）と頼みを入れ、GitHub に写さないこと・先に差分を見ることを書く（H11）', () => {
    const t = F.giveFix(request({ about: 11 }), 11);
    const text = W.talksForWorker([t], 10, null, [t]);
    for (const s of ['t-a', '題名を短くして', 'GitHub に写さ', 'talkReplies', '差分']) assert.ok(text.includes(s), s);
    assert.ok(!W.talksForWorker([t], 10).includes('talkReplies'), '直す頼みが無い段には書かない');
});

test('直しの子の文: 人間の言葉も、置きかえられる目印も入れない', () => {
    const t = request({ text: '山田さんの画面を直して' }, { request: '題名 <!-- x --> を @someone の形にする' });
    const c = F.fixChild(t, { epic: 10, base: 'topic/x', words: t.reply.request });
    assert.equal(c.body.split('\n')[0], '<!-- autopilot-talk id=t-a -->');
    assert.match(c.body, /^autopilot-base: topic\/x$/m);
    assert.ok(!c.body.includes('山田') && !c.body.includes('<!-- x') && !/@someone/.test(c.body + c.title));
    const plain = F.fixChild(t, { epic: 10, base: 'topic/x', words: null });
    assert.ok(!/題名/.test(plain.title + plain.body), '公開してよいか確かめられないときは、中身を書かない');
});

test('前からある頼み（fits も fix も無い）は、そのまま直すのを待つものとして読める', () => {
    const { fix: _, ...old } = request();
    const t = { ...old, reply: { ...old.reply, fits: undefined } };
    assert.equal(T.talkPhase(t, MIN), 'read');
    assert.equal(F.adoptFix(t, 5 * MIN, limits).fix.state, 'waiting');
    const answered = take(ask(), { kind: 'answer', text: 'x', saw: ['a'] });
    assert.equal(F.adoptFix(answered, 5, limits), answered);
});

test('「いまはやらない」の用は、作業机に出る行と同じ', () => {
    const need = (t, now) => boardNeeds({ items: [] }, { talks: [talkNeedFacts(t, now)] })['t-a'];
    const t = request();
    assert.deepEqual(need(t, MIN), []);
    assert.equal(need(t, t.fix.etaAt + 1).length, 1);
    assert.equal(need(request({}, { fits: false, changes: 'x' }), MIN).length, 1);
    assert.equal(need(F.placeFix(t, { to: 'add' }), MIN).length, 1);
});
