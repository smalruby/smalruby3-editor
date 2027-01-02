'use strict';
/**
 * human-plan.test.js — 人間の作業の予定（#6182・EPIC #6055 の W1〜W6）の判断。基準と決め（D）の番号を名前に入れる。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const P = require('../src/human-plan');
const { deskModel, DESK_CLIENT_FNS } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { forYouModel } = require('../src/human-action');
const { boardNeeds, putAside, asideKeys } = require('../src/aside');

const TODAY = '2027-01-05';
const BOT = { __typename: 'Bot', login: 'smalruby3-editor-bot', databaseId: 297607354 };
const HUMAN = { __typename: 'User', login: 'owner' };
const OUTSIDE = { __typename: 'User', login: 'stranger' };
const PERMS = { owner: 'admin', stranger: 'read' };
const line = (at, who, what) => `人間がすること: ${at} ${who} ${what}`;
const BODY = ['まえがき', line('2027-03-20', 'ホスト', '3 月分を測る'), line('2027-01-01', 'ホスト', '12 月分を測る'), line('2027-01-04', '人間', '結果を読む')].join('\n');
const raw = (body, o = {}) => ({ body, author: HUMAN, editors: [], editCount: 0, comments: [], ...o });
const comment = (rec, author = BOT) => ({ body: P.renderPlanRecord({ done: [], look: null, was: null, draft: null, ...rec }), author });
const plan = (body, rec, o) => P.buildPlan(raw(body, { comments: rec ? [comment(rec)] : [], ...o }), PERMS);
const idOf = (at, what) => P.planId(at, what);
const item = (issue, humanPlan, o = {}) => ({ issue, title: `t${issue}`, url: `https://github.com/o/r/issues/${issue}`, status: 'Backlog', kind: 'Issue', hitl: true, waitReason: 'hand', labels: [], prs: [], lookDate: null, humanPlan, ...o });
const desk = (items, o = {}) => {
    const board = { updatedAt: 1, items, running: [], monitorQuestions: [] };
    return deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, { repoUrl: 'https://github.com/o/r' }), blocked: [], tasks: null, today: o.today || TODAY, query: '', aside: o.aside });
};
const rowsOf = (m) => [m.next, ...m.after].filter(Boolean);

test('D57: 本文の決まった形の行だけを読む。箇条書き・チェックの印は可。コードの囲み・コメントの中・読めない日は読まない', () => {
    const body = ['- 人間がすること: 2027-01-01 人間 a', '- [ ] 人間がすること: 2027-01-02 ホスト b c', '```', line('2027-01-03', '人間', 'x'), '```',
        `<!-- ${line('2027-01-03', '人間', 'y')} -->`, line('2027-02-30', '人間', 'z'), '人間がすること: きょう 人間 w', `文の途中の ${line('2027-01-03', '人間', 'v')}`, line('2027-01-04', 'だれか', 'u')].join('\r\n');
    assert.deepStrictEqual(P.parsePlanLines(body).map((e) => [e.at, e.who, e.what]), [['2027-01-01', 'human', 'a'], ['2027-01-02', 'host', 'b c']]);
});

test('W1・D57: 遅れが 2 つあれば古いほうの 1 つだけを出し、済んだら次を出す。来ていなければ行は出ない', () => {
    const at = (rec) => P.humanPlanView(item(1, plan(BODY, rec)), TODAY);
    assert.deepStrictEqual([at().state, at().show, at().entry.what], ['due', true, '12 月分を測る']);
    const one = { done: [idOf('2027-01-01', '12 月分を測る')] };
    assert.strictEqual(at(one).entry.what, '結果を読む');
    const two = at({ done: [...one.done, idOf('2027-01-04', '結果を読む')] });
    assert.deepStrictEqual([two.show, two.date], [false, '2027-03-20']);
    const m = desk([item(1, plan(BODY, { done: [...one.done, idOf('2027-01-04', '結果を読む')] }))]);
    assert.deepStrictEqual([m.count, m.notYet.map((r) => r.when)], [0, ['3/20 になったら出る']]);
});

test('D84: 同じ日の予定は、書いた順に 1 つずつ', () => {
    const body = [line('2027-01-01', '人間', 'b'), line('2027-01-01', '人間', 'a')].join('\n');
    assert.strictEqual(P.humanPlanView(item(1, plan(body)), TODAY).entry.what, 'b');
    assert.strictEqual(P.humanPlanView(item(1, plan(body, { done: [idOf('2027-01-01', 'b')] })), TODAY).entry.what, 'a');
});

test('W2: ホストの作業は札とボタンが替わり、人間の作業は［Issue を開く］のまま', () => {
    const m = desk([item(1, plan(line('2027-01-01', 'ホスト', '測る'))), item(2, plan(line('2027-01-01', '人間', '読む')))]);
    const [a, b] = rowsOf(m);
    assert.deepStrictEqual([a.tag.label, a.button, a.now], ['🖥 ホストですること', '手順を見て進める', '測る']);
    assert.deepStrictEqual([b.tag.label, b.button, b.now], ['人間の作業', 'Issue を開く', '読む']);
});

test('W2・D86: 1 回で頼むのは、きょうまでに来ているホストの作業の全部。人間の作業・先の分・外した行は入れない', () => {
    const late = [line('2026-12-01', 'ホスト', '遅れ'), line('2027-01-05', 'ホスト', 'きょう'), line('2027-01-06', 'ホスト', 'あした')].join('\n');
    const items = [item(1, plan(late)), item(2, plan(line('2027-01-01', 'ホスト', '測る'))), item(3, plan(line('2027-01-01', '人間', '読む'))), item(4, plan(line('2027-01-01', 'ホスト', '外した')))];
    const batch = P.planBatch(rowsOf(desk(items, { aside: [4] })), 2);
    assert.deepStrictEqual(batch.map((b) => [b.issue, b.what]), [[2, '測る'], [1, '遅れ'], [1, 'きょう']]);
    const text = P.planPasteText(batch);
    assert.match(text, /#1/);
    assert.match(text, /#2/);
    assert.match(text, /人間のログインを使う前に、人間に確かめる/);
    assert.ok(!text.includes('\n'));
    for (const no of ['読む', 'あした', '外した']) assert.ok(!text.includes(no), no);
});

test('W3・D87: なぜいま出たかを日で書く。人間が日を替えた行は、替えた日', () => {
    const why = (look, rec) => P.humanPlanView(item(1, plan(line('2027-01-01', '人間', 'a'), rec), { lookDate: look }), TODAY).why;
    assert.strictEqual(why(null), '1 月 1 日に見る予定でした');
    assert.strictEqual(why('2027-01-04', { look: '2027-01-01' }), '1 月 4 日に見る予定でした');
    assert.strictEqual(P.humanPlanView(item(1, plan(line('2026-12-31', '人間', 'a'))), TODAY).why, '2026 年 12 月 31 日に見る予定でした');
});

test('W4: 最後の予定が済んだら、閉じる案内を出す。D89: 予定が足されたら、また行に出す', () => {
    const body = line('2027-01-01', '人間', 'a');
    const rec = { done: [idOf('2027-01-01', 'a')], was: '2027-01-01' };
    const [r] = rowsOf(desk([item(1, plan(body, rec), { lookDate: '2027-01-01' })]));
    assert.strictEqual(r.now, '予定は全部済みました。Issue を閉じてください');
    const v = P.humanPlanView(item(1, plan(`${body}\n${line('2027-01-05', '人間', 'b')}`, rec), { lookDate: '2027-01-01' }), TODAY);
    assert.deepStrictEqual([v.show, v.entry.what, v.why], [true, 'b', '1 月 5 日に見る予定でした']);
});

test('D58・D88: 人間が替えた日まで、次の予定が来ても出さない。その日が来たら古い予定から。早い日に替えたら、その日に出す', () => {
    const p = plan(BODY, { look: '2027-01-01' });
    const v = (look, today) => P.humanPlanView(item(1, p, { lookDate: look }), today);
    assert.deepStrictEqual([v('2027-02-01', TODAY).show, v('2027-02-01', TODAY).date], [false, '2027-02-01']);
    assert.deepStrictEqual([v('2027-02-01', '2027-02-01').show, v('2027-02-01', '2027-02-01').entry.what], [true, '12 月分を測る']);
    const early = plan(line('2027-03-20', '人間', 'x'), { look: '2027-03-20' });
    assert.deepStrictEqual([P.humanPlanView(item(1, early, { lookDate: '2027-01-05' }), TODAY).show, P.humanPlanView(item(1, early, { lookDate: '2027-03-20' }), TODAY).show], [true, false]);
});

test('D58: 控えが無いとき、先の日は人間の決めとして守り、過ぎた日は予定の日に従う', () => {
    const p = plan(line('2027-03-20', '人間', 'x'));
    assert.strictEqual(P.humanPlanView(item(1, p, { lookDate: '2027-01-01' }), TODAY).show, false);
    assert.strictEqual(P.humanPlanView(item(1, p, { lookDate: '2027-04-01' }), TODAY).date, '2027-04-01');
});

test('D58・D88: 控えが無いうちに人間が早い日へ替えていたら、控えを作り、その日が来ても人間の日として出す', () => {
    const body = line('2027-03-20', '人間', 'x');
    const change = P.planLookChange(plan(body), '2027-01-10', TODAY);
    assert.deepStrictEqual(change, { at: null, record: true, rec: { look: '2027-03-20', was: null } });
    const v = P.humanPlanView(item(1, plan(body, change.rec), { lookDate: '2027-01-10' }), '2027-01-10');
    assert.deepStrictEqual([v.show, v.why], [true, '1 月 10 日に見る予定でした']);
    assert.strictEqual(P.planLookChange(plan(body, change.rec), '2027-01-10', '2027-01-10'), null);
});

test('D58: 予定を書きかえて日を写したあとに、人間が前の予定の日へ戻しても、その日を守る', () => {
    const body = line('2027-03-25', '人間', 'x');
    const moved = P.planLookChange(plan(body, { look: '2027-03-20' }), '2027-03-20', TODAY);
    assert.deepStrictEqual(moved, { at: '2027-03-25', record: true, rec: { look: '2027-03-25', was: '2027-03-20' } });
    // 写し終えたら、前の日を忘れる
    const settled = P.planLookChange(plan(body, moved.rec), '2027-03-25', TODAY);
    assert.deepStrictEqual(settled, { at: '2027-03-25', record: true, rec: { look: '2027-03-25', was: null } });
    const p = plan(body, settled.rec);
    assert.deepStrictEqual([P.planLookChange(p, '2027-03-25', TODAY), P.planLookChange(p, '2027-03-20', TODAY)], [null, null]);
    assert.strictEqual(P.humanPlanView(item(1, p, { lookDate: '2027-03-20' }), TODAY).date, '2027-03-20');
});

test('W4: 予定のある行の「押すと」に、「済んだら GitHub で閉じる」と出さない。閉じるのは、全部済んだときだけ', () => {
    const happens = (p, o) => rowsOf(desk([item(1, p, { lookDate: '2027-01-01', ...o })]))[0].w.happens;
    assert.match(happens(plan(line('2027-01-01', '人間', 'a'))), /今回の分は済んだ.*Issue は閉じない/);
    assert.match(happens(plan(line('2027-01-01', 'ホスト', 'a'))), /貼る 1 行/);
    for (const p of [plan('本文'), plan('本文', { draft: [{ at: '2027-01-01', who: 'human', what: 'a' }] })]) assert.doesNotMatch(happens(p), /閉じる/);
    assert.match(happens(plan(line('2027-01-01', '人間', 'a'), { done: [idOf('2027-01-01', 'a')], was: '2027-01-01' })), /GitHub で閉じる/);
});

test('D57: 1 行に収まった ``` は、コードの囲みの始まりとみなさない', () => {
    const body = ['```npm test``` を流す', line('2027-01-01', '人間', 'a'), '```', '```js', line('2027-01-02', '人間', 'x'), '```', line('2027-01-03', '人間', 'b')].join('\n');
    assert.deepStrictEqual(P.parsePlanLines(body).map((e) => e.what), ['a', 'b']);
});

test('D88: 済んだら、次の予定のもとの日に戻す', () => {
    const p = plan(BODY, { look: '2027-01-01' });
    const r = P.recordDone(p, idOf('2027-01-01', '12 月分を測る'), '2027-01-05');
    assert.deepStrictEqual([r.look, r.was, r.done.length], ['2027-01-04', '2027-01-05', 1]);
    // 「次に見る日」を書く前でも（前の日のままでも）、替えた日とは取りちがえない
    assert.strictEqual(P.humanPlanView(item(1, plan(BODY, r), { lookDate: '2027-01-05' }), TODAY).why, '1 月 4 日に見る予定でした');
});

test('D90: 済みは日と文で見分ける。並べかえただけ・だれかを替えただけなら済みのまま、日か文を直すと済んでいない', () => {
    const rec = { done: [idOf('2027-01-01', 'a')] };
    const first = (body) => { const v = P.humanPlanView(item(1, plan(body, rec)), TODAY); return v.entry && v.entry.what; };
    const b = line('2027-01-01', '人間', 'b');
    assert.strictEqual(first(`${line('2027-01-01', '人間', 'a')}\n${b}`), 'b');
    assert.strictEqual(first(`${b}\n${line('2027-01-01', 'ホスト', 'a')}`), 'b');
    assert.strictEqual(first(`${line('2027-01-02', '人間', 'a')}`), 'a');
    assert.strictEqual(first(`${line('2027-01-01', '人間', 'a を直した')}\n${b}`), 'a を直した');
});

test('W5: することが書いていない Issue は、そう出す。案は「案」と出て、予定にしない', () => {
    const now = (p, o) => rowsOf(desk([item(1, p, { lookDate: '2027-01-01', ...o })]))[0];
    assert.strictEqual(now(plan('本文')).now, 'することがまだ書いてありません');
    assert.strictEqual(now(plan('本文')).button, 'AI に書いてもらう');
    const draft = [{ at: '2027-01-01', who: 'host', what: '測る' }];
    const d = now(plan('本文', { draft }));
    assert.match(d.now, /^案: /);
    assert.strictEqual(d.tag.label, '人間の作業');
    assert.deepStrictEqual(P.planBatch([d], null), []);
    assert.match(now({ ...plan('本文'), drafting: true }).now, /AI が案を書いています/);
    assert.strictEqual(now({ ...plan('本文'), drafting: true }).button, null);
});

test('W5: 日を決めていないものは、いまのまま「まだ出さない作業」に置く。案が来たら作業机に出す', () => {
    const m = desk([item(1, plan('本文'))]);
    assert.deepStrictEqual([m.count, m.undated, m.notYet[0].when, m.notYet[0].button], [0, 1, '日を決めていない', 'AI に書いてもらう']);
    assert.strictEqual(desk([item(1, plan('本文', { draft: [{ at: '2027-01-01', who: 'human', what: 'a' }] }))]).count, 1);
});

test('D92: 人間が予定を書いたら、案は捨てる', () => {
    assert.strictEqual(plan(BODY, { draft: [{ at: '2027-01-01', who: 'human', what: '案の文' }] }).draft, null);
});

test('W6・D95: 書いた人・書きかえた人に外の人が 1 人でもいれば、予定を全部使わない。D94: 「まだ書いてありません」と出す', () => {
    for (const o of [{ author: OUTSIDE }, { editors: [HUMAN, OUTSIDE, HUMAN], editCount: 3 }, { author: null }, { editors: [null], editCount: 1 }, { editors: [HUMAN], editCount: 120 }]) {
        const p = plan(BODY, null, o);
        assert.deepStrictEqual([p.entries, p.outside], [[], true], JSON.stringify(o));
        const [r] = rowsOf(desk([item(1, p, { lookDate: '2027-01-01' })]));
        assert.strictEqual(r.now, 'することがまだ書いてありません');
        assert.ok(!JSON.stringify(r).includes('12 月分'));
    }
    assert.strictEqual(plan(BODY, null, { author: BOT, editors: [HUMAN, BOT], editCount: 2 }).entries.length, 3);
});

test('W6: 控えは Bot のコメントだけを信じる', () => {
    const fake = comment({ done: [idOf('2027-01-01', '12 月分を測る')] }, OUTSIDE);
    assert.strictEqual(P.buildPlan(raw(BODY, { comments: [fake] }), PERMS).entries.filter((e) => e.done).length, 0);
    assert.strictEqual(P.buildPlan(raw(BODY, { comments: [{ ...fake, author: HUMAN }] }), PERMS).entries.filter((e) => e.done).length, 0);
});

test('控えのコメントは、書いて読み直しても同じ。目印を壊す文が入らない', () => {
    const rec = { done: ['abc'], look: '2027-01-01', was: null, draft: [{ at: '2027-01-01', who: 'human', what: 'a --> <!-- b' }] };
    assert.deepStrictEqual(P.parsePlanRecord(P.renderPlanRecord(rec)), rec);
    assert.strictEqual(P.renderPlanRecord(rec).split('-->').length, 2);
});

test('W5: AI の案は、形を確かめてから使う（日・だれ・1 行の文。メンションと目印は消す）', () => {
    const ok = P.normalizeDraft([{ at: '2027-02-01', who: 'host', what: ' 測る\n@owner <!-- x --!> ' }, { at: '2027-01-01', who: 'human', what: 'a' }]);
    assert.deepStrictEqual(ok.map((e) => e.at), ['2027-01-01', '2027-02-01']);
    assert.ok(!/[@<>\n]/.test(ok[1].what));
    for (const bad of [null, [], [{ at: 'x', who: 'host', what: 'a' }], [{ at: '2027-01-01', who: 'ai', what: 'a' }], [{ at: '2027-01-01', who: 'host', what: ' ' }]]) assert.strictEqual(P.normalizeDraft(bad), null);
    const body = P.appendPlanLines('本文', ok);
    assert.deepStrictEqual(P.parsePlanLines(body).map((e) => [e.at, e.who, e.what]), ok.map((e) => [e.at, e.who, e.what]));
});

test('D97: 並びは優先度 → 後ろで待っている件数 → 番号のまま。人間の作業だけをまとめない', () => {
    const p = plan(line('2027-01-01', '人間', 'a'));
    const go = (issue, priority) => item(issue, null, { status: 'Sprint Backlog', waitReason: 'go', priority });
    const m = desk([go(5, 'P2'), item(4, p, { priority: 'P2' }), go(3, 'P2'), item(2, p, { priority: 'P3' }), go(6, 'P3'), item(7, p, { priority: 'P1' })]);
    assert.deepStrictEqual(rowsOf(m).map((r) => r.issue), [7, 3, 4, 5, 2, 6]);
});

test('D77: 前に読んだ予定のまま、時計だけで次の日が来る。予定を読めていないものは、いままでどおり', () => {
    const it = item(1, plan(line('2027-01-06', '人間', 'a')));
    assert.deepStrictEqual([desk([it]).count, desk([it], { today: '2027-01-06' }).count], [0, 1]);
    assert.strictEqual(rowsOf(desk([item(1, null, { lookDate: '2027-01-01' })]))[0].now, '人間が行う作業');
});

test('いまはやらない: 予定ごとに別の用。次の予定が来たら出し直す', () => {
    const need = (p) => boardNeeds({ items: [item(1, p)], running: [], monitorQuestions: [] })[1];
    const a = need(plan(BODY));
    const b = need(plan(BODY, { done: [idOf('2027-01-01', '12 月分を測る')] }));
    const rec = putAside({}, 1, a, 1);
    assert.deepStrictEqual(asideKeys(rec, { 1: a }), [1]);
    assert.deepStrictEqual(asideKeys(rec, { 1: b }), []);
});

test('ブラウザに埋め込む関数は、まわりの関数だけで動く', () => {
    const ctx = vm.createContext({});
    vm.runInContext([...P.HUMAN_PLAN_CLIENT_FNS, ...DESK_CLIENT_FNS].map(String).join('\n'), ctx);
    ctx.it = item(1, plan(BODY));
    assert.strictEqual(vm.runInContext(`humanPlanView(it, '${TODAY}').entry.what`, ctx), '12 月分を測る');
    assert.strictEqual(vm.runInContext(`planHostOf(it, '${TODAY}').kind`, ctx), 'plan');
});
