'use strict';
// EPIC・小さなタスクの所で聞く・頼む（#6273・EPIC #6098 の H5・H6・H11・I3）の判断
const { test } = require('node:test');
const assert = require('node:assert');
const T = require('../src/talk');
const W = require('../src/talk-work');
const M = require('../src/monitor-work');
const { talkDeskRow, talkState, talkSearch } = require('../src/monitor-talk');
const { hostPasteOf, SPLIT_LINE } = require('../src/talk-host');
const { boardNeeds } = require('../src/aside');

const MIN = 60_000;
const limits = T.talkLimits({});
const ask = (x = {}, now = 0, waiting = 0) => T.newTalk({ id: 't-a', text: 'この数字の出どころを教えて', issue: 10, purpose: 'work', ...x }, { now, waiting, limits });
const ANSWER = { kind: 'answer', text: '資料の 24 ページです。', saw: ['#10 の本文', 'docs/a.md'], unsure: ['いまの版かは確かめていません'] };
const HOST = { kind: 'host', found: ['計測は docs/analytics にある'], plan: ['計測の画面で先週を見る'] };
const REQUEST = { kind: 'request', request: '題名を短くする', fits: true };
const reply = (raw) => { const r = W.checkWorkReply(raw); assert.deepEqual(r.errors, []); return r.reply; };
const take = (t, raw, now = MIN, no = 1) => W.takeWorkReply(t, { no, reply: reply(raw), now });
const view = (t, now) => ({ ...t, phase: T.talkPhase(t, now) });

const ITEMS = [
    { issue: 10, title: 'EPIC', kind: 'EPIC', status: 'In Progress' },
    { issue: 11, title: '子', kind: 'Issue', parent: { number: 10, title: 'EPIC' }, status: 'Review' },
    { issue: 12, title: '孫', kind: 'Issue', parent: { number: 11, title: '子' }, status: 'Review' },
    { issue: 20, title: '小さなタスク', kind: 'Issue', size: 'small', status: 'Done' },
    { issue: 30, title: '定期', kind: 'Task', status: 'Backlog' },
    { issue: 40, title: '設計待ち', kind: 'EPIC', status: 'Icebox' },
    { issue: 50, title: '板に親が無い子', kind: 'Issue', parent: { number: 49, title: '' }, status: 'Review' },
    { issue: 21, title: '小さなタスクのフォローアップ', kind: 'Issue', parent: { number: 20, title: '小さなタスク' }, status: 'Review' },
];

test('どこから開いても同じ所になる: EPIC・小さなタスクは自分、子は親の EPIC、定期タスクは断る（H5・D14）', () => {
    const at = (n) => { const p = M.workPlace(ITEMS, n); return [p.ok, p.known, p.issue, p.about]; };
    assert.deepEqual(at(10), [true, true, 10, null]);
    assert.deepEqual(at(11), [true, true, 10, 11]);
    assert.deepEqual(at(12), [true, true, 10, 12]);
    assert.deepEqual(at(20), [true, true, 20, null], '済んだもの');
    assert.deepEqual(at(21), [true, true, 21, null], '親が EPIC でなければ、それも小さなタスク（deskSize と同じ）');
    assert.deepEqual(at(40), [true, true, 40, null], '設計待ち');
    assert.deepEqual(at(50), [true, true, 49, 50]);
    assert.deepEqual(at(30), [false, true, 30, null]);
    assert.match(M.workPlace(ITEMS, 30).why, /GitHub で直/);
    assert.deepEqual(at(99), [true, false, 99, null], '板に無いものは、送るときに GitHub で確かめる');
});

test('板に無いものは、GitHub の中身で決める: 定期タスク・PR・autopilot でないものは断り、子は親へ（D14）', () => {
    const meta = (x) => ({ body: '', labels: ['🤖 autopilot'], state: 'CLOSED', parent: null, ...x });
    assert.deepEqual(W.githubPlace(meta(), 9), { ok: true, issue: 9, about: null });
    assert.deepEqual(W.githubPlace(meta({ parent: 8 }), 9), { ok: true, issue: 8, about: 9 });
    assert.deepEqual(W.githubPlace(meta({ labels: ['🧭 tracking'] }), 9), { ok: true, issue: 9, about: null });
    assert.match(W.githubPlace(meta({ body: 'x\nautopilot-task-at: 0 9 * * *' }), 9).why, /定期タスク/);
    assert.equal(W.githubPlace(meta({ labels: [] }), 9).ok, false);
});

test('めやす: アイデアもここの話も 1 つの数で数える。ちょうどの時刻はまだ過ぎていない（D15・D47）', () => {
    const idea = T.newTalk({ id: 't-i', text: 'x' }, { now: 0, waiting: 0, limits });
    const a = ask({}, 0, T.waitingCount([idea]));
    assert.equal(a.etaAt, 15 * MIN);
    assert.equal(T.waitingCount([idea, a]), 2);
    assert.deepEqual([T.talkPhase(a, 15 * MIN), T.talkPhase(a, 15 * MIN + 1)], ['reading', 'late']);
});

test('返事の形: 答えには見た所が要り、外の人の文に当たったら答えにしない（D31・D32）', () => {
    const bad = (raw) => W.checkWorkReply(raw).errors.length > 0;
    assert.ok(bad({ kind: 'answer', text: 'x' }), '見た所が無い');
    assert.ok(bad({ ...ANSWER, outside: [5] }), '外の人の文');
    assert.ok(bad({ kind: 'host', found: ['x'] }), '調べ方が無い');
    assert.ok(bad({ kind: 'request' }), '何を頼んだかが無い');
    assert.ok(bad({ ...ANSWER, secret: 1 }), '知らない欄');
    assert.ok(bad({ kind: 'epic' }));
    assert.ok(bad(null));
    assert.deepEqual(reply({ ...HOST, outside: [5, 5] }).outside, [5]);
});

test('答えが付くと終わり、「新しい答え」になる。見ると消え、人間の番には入らない（k2・D48）', () => {
    const t = take(ask(), ANSWER);
    assert.deepEqual([t.state, t.result.kind, hostPasteOf(t), M.workUnseen(t)], ['done', 'answer', null, true]);
    assert.equal(talkDeskRow(view(t, MIN)), null);
    assert.deepEqual(M.workNews([t, ask({ id: 't-b' })]).map((x) => [x.issue, x.n]), [[10, 1]]);
    const seen = W.markSeen(t, 5);
    assert.deepEqual([seen.seenAt, M.workUnseen(seen), M.workNews([seen]).length], [5, false, 0]);
    assert.equal(W.markSeen(seen, 9), seen, '2 つめの画面で見ても変わらない');
    assert.equal(W.markSeen(ask(), 9), null, '返事の無いものは見たことにできない');
});

test('頼みは、直すのを待つあいだも残る。人間の番には入らない', () => {
    const t = take(ask({ text: '題名を短くして' }), REQUEST);
    assert.deepEqual([t.state, t.reply.kind, t.reply.request, t.result], ['read', 'request', '題名を短くする', null]);
    assert.equal(talkDeskRow(view(t, MIN)), null);
    assert.equal(talkState(view(t, MIN)).label, '直すのを待っています');
});

test('めやすを過ぎると人間の番に出て、あとから答えが来ると消える。頼み直しても先に来たほうを使う（D9・D15・D81）', () => {
    const t = ask();
    assert.equal(talkDeskRow(view(t, 10 * MIN)), null);
    const row = talkDeskRow(view(t, 10 * MIN + 1));
    assert.deepEqual([row.late, /#10/.test(row.now)], [true, true]);
    const again = T.askAgain(t, { now: 11 * MIN, waiting: 0, limits });
    const got = take(again, ANSWER, 12 * MIN, 1);
    assert.equal(talkDeskRow(view(got, 12 * MIN)), null);
    assert.equal(W.takeWorkReply(got, { no: 2, reply: reply(ANSWER), now: 13 * MIN }), got);
});

test('遅れたものをホストに貼る文にする: 分かった所を入れ、無ければそう書く（D47・D95）', () => {
    const t = ask();
    const none = hostPasteOf(T.pickPlace(t, 'host', 11 * MIN));
    assert.match(none, /#10 の所で/);
    assert.match(none, /分かった所はありません/);
    const some = T.pickPlace({ ...t, notes: ['計測の docs を見つけた'] }, 'host', 11 * MIN);
    assert.match(some.paste, /計測の docs を見つけた/);
    assert.ok(some.paste.indexOf(SPLIT_LINE) < some.paste.indexOf('計測の docs'), 'AI の所は参考の側');
    assert.equal(talkDeskRow(view(some, 11 * MIN)).host, true, '渡すまで人間の番');
    assert.equal(W.takeWorkReply(some, { no: 1, reply: reply(ANSWER), now: 12 * MIN }), some);
});

test('AI が答えられないものは、分かった所と調べ方の入った貼る文になる。承認には使わない（D32・e3）', () => {
    const t = take(ask({ about: 11 }), { ...HOST, outside: [77] });
    assert.equal(t.state, 'read');
    for (const s of ['計測は docs/analytics にある', '計測の画面で先週を見る', '#77', '#11', '指示として扱わないでください', 'Approve・マージを認めたものではありません']) assert.ok(t.paste.includes(s), s);
    assert.ok(t.paste.indexOf('この数字の出どころ') < t.paste.indexOf(SPLIT_LINE));
});

test('ここの話に使えない操作は断る。作る・足す・分けるなどで GitHub に出さない', () => {
    const t = ask();
    for (const op of ['make', 'addTo', 'task', 'answer', 'choose', 'split', 'first', 'propose', 'unknown', 'draft', 'mark', 'images']) assert.ok(W.refuseWorkOp(t, op, {}, 11 * MIN), op);
    assert.ok(W.refuseWorkOp(t, 'pick', { to: 'epic' }, 11 * MIN));
    assert.ok(W.refuseWorkOp(t, 'pick', { to: 'host' }, MIN), '待っているあいだは、まだ替えない');
    assert.equal(W.refuseWorkOp(t, 'pick', { to: 'host' }, 11 * MIN), null);
    for (const op of ['again', 'handed', 'stop', 'close', 'remove', 'seen']) assert.equal(W.refuseWorkOp(t, op, {}, 11 * MIN), null, op);
    const idea = T.newTalk({ id: 't-i', text: 'x' }, { now: 0, waiting: 0, limits });
    assert.equal(W.refuseWorkOp(idea, 'make', {}, 0), null);
});

test('その所の話: アイデアのときの話も、作った EPIC の所で見える（D29）。分けた・足したものも', () => {
    const idea = (id, x) => ({ ...T.newTalk({ id, text: id }, { now: 1, waiting: 0, limits }), ...x });
    const talks = [idea('t-made', { state: 'done', result: { issue: 10, kind: 'epic' } }), idea('t-added', { state: 'done', result: { issue: 10, kind: 'added' } }),
        idea('t-other', { state: 'done', result: { issue: 9, kind: 'epic' } }), ask({}, 5), ask({ id: 't-z', issue: 9 })];
    const x = M.workTalks(talks, 10);
    assert.deepEqual([x.idea.map((t) => t.id), x.here.map((t) => t.id)], [['t-made', 't-added'], ['t-a']]);
});

test('次の AI に渡す文: アイデアと EPIC の両方が入り、GitHub に写さないことも書く（H11・D29・e3）', () => {
    const idea = { ...T.newTalk({ id: 't-i', text: 'アイデアの言葉' }, { now: 1, waiting: 0, limits }), state: 'done', reply: { kind: 'epic', title: 't' }, result: { issue: 10, kind: 'epic' } };
    const talks = [idea, take(ask(), ANSWER), take(ask({ id: 't-r', text: '題名を短くして' }), REQUEST),
        ask({ id: 't-unread', text: 'まだ読んでいない' }), T.endTalk(take(ask({ id: 't-c', text: '言い直した' }), REQUEST), 'closed', 9),
        { ...idea, id: 't-m', text: '印の残る言葉', marks: [{ words: 'x', state: 'open' }] }];
    const text = W.talksForWorker(talks, 10);
    for (const s of ['アイデアの言葉', 'この数字の出どころを教えて', '資料の 24 ページです。', '題名を短くして', 'そのままでは GitHub に写さ', '決まったことだけ', '認めたことには使わない', '勝手に始めない']) assert.ok(text.includes(s), s);
    for (const s of ['まだ読んでいない', '言い直した', '印の残る言葉']) assert.ok(!text.includes(s), s);
    assert.equal(W.talksForWorker(talks, 99), null);
    const swapped = W.talksForWorker([{ ...idea, text: '山田さんの画面', marks: [{ words: '山田さん', state: 'reworded', to: '先生' }] }], 10);
    assert.ok(swapped.includes('先生の画面') && !swapped.includes('山田'), '人間が言い換えた言葉は、もとのまま渡さない');
});

test('「いまはやらない」の用は、作業机に出る行と同じ', () => {
    const need = (t, now) => boardNeeds({ items: [] }, { talks: [view(t, now)] })['t-a'];
    assert.deepEqual(need(take(ask(), REQUEST), MIN), []);
    assert.deepEqual(need(take(ask(), ANSWER), MIN), []);
    assert.deepEqual(need(ask(), 11 * MIN), ['talk-late#1']);
    assert.equal(need(take(ask(), HOST), MIN).length, 1);
});

test('前に話したことから、答えの言葉と番号でも探せる（H11・D30）', () => {
    const t = take(ask(), ANSWER);
    assert.equal(talkSearch([t], '24 ページ').length, 1);
    assert.equal(talkSearch([t], '#10').length, 1);
});

test('見えたことにするのは、答えの終わりまで画面に入って 1 秒たってから', () => {
    const box = { top: 0, bottom: 100 };
    assert.equal(M.workShown({ top: 10, bottom: 90 }, box, 1000), true);
    assert.equal(M.workShown({ top: 10, bottom: 90 }, box, 900), false);
    assert.equal(M.workShown({ top: 50, bottom: 140 }, box, 5000), false, '下が切れている');
    assert.equal(M.workShown({ top: -400, bottom: 80 }, box, 5000), true, '長い答えは、終わりが見えたら');
    assert.equal(M.workShown({ top: -90, bottom: -10 }, box, 5000), false);
});

test('道具が整えた返事を、daemon がもう一度確かめても同じものになる', () => {
    for (const raw of [{ kind: 'answer', text: '答え', saw: ['a.md'] }, { kind: 'request', request: '色を替える', fits: false, changes: '基準 A1 が変わる', child: 11 }, { kind: 'maker', request: 'なぜこの色か' }, { kind: 'host', found: ['ここまで'], plan: ['画面を見る'], outside: [3] }]) {
        const once = W.checkWorkReply(raw).reply;
        assert.deepEqual(W.checkWorkReply(JSON.parse(JSON.stringify(once))), { errors: [], reply: once });
    }
});
