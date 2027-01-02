'use strict';
/**
 * monitor-desk.test.js — 作業机の「次の 1 件」と「そのあと」（#6028・EPIC #5985 の M1〜M3・M11〜M13）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const {
    deskModel, deskPriority, deskWaiters, deskBehind, deskSize, deskAiCount, deskReadNote, deskDateLabel, undatedNoticePlan, DESK_CLIENT_FNS,
} = require('../src/monitor-desk');
const { inboxModel, INBOX_CLIENT_FNS } = require('../src/monitor-inbox');
const { forYouModel, HUMAN_ACTION_CLIENT_FNS } = require('../src/human-action');

const REPO = 'https://github.com/smalruby/smalruby3-editor';
const TODAY = '2027-01-01';
const item = (issue, o = {}) => ({ issue, title: `t${issue}`, status: 'Sprint Backlog', kind: 'Issue', hitl: true, labels: [], prs: [], ...o });
const go = (issue, o) => item(issue, { waitReason: 'go', ...o });
const review = (issue, pr, o) => item(issue, { status: 'Review', waitReason: 'review', prs: [{ number: pr, state: 'OPEN', url: `${REPO}/pull/${pr}` }], ...o });
const hand = (issue, o) => item(issue, { status: 'Backlog', waitReason: 'hand', ...o });
const waits = (on) => ({ waiting: true, waitReason: 'waiting', waitingOn: on, labels: ['⏳ waiting'] });
/** board（GET /board の形）から作業机を作る */
const desk = (items, o = {}) => {
    const board = { updatedAt: 1, items, running: [], monitorQuestions: [], ...o.board };
    return deskModel({
        board, inbox: inboxModel(board, o.learn || null), forYou: forYouModel(board, { repoUrl: REPO }),
        blocked: o.blocked || [], tasks: o.tasks || null, today: TODAY, query: o.query || '', repoUrl: REPO, aside: o.aside, talks: o.talks,
    });
};
const nums = (rows) => rows.map((r) => r.issue);

test('M1: 次の 1 件は 1 つだけ。済むと次のものに入れかわる', () => {
    const items = [go(3, { priority: 'P2' }), review(2, 20, { priority: 'P1' }), go(1, { priority: 'P3' })];
    const m = desk(items);
    assert.strictEqual(m.next.issue, 2);
    assert.strictEqual(m.next.button, 'PR を見る');
    assert.strictEqual(m.next.now, 'PR #20 の Approve 待ち');
    assert.strictEqual(m.next.reason, 'P1。後ろで待っているものはありません');
    assert.deepStrictEqual(nums(m.after), [3, 1]);
    assert.strictEqual(m.count, 3);
    assert.strictEqual(desk(items.filter((i) => i.issue !== 2)).next.issue, 3);
});

test('M2: 優先度 → 後ろで待っている件数（その先まで） → 番号', () => {
    const m = desk([
        go(10, { priority: 'P2' }), go(11, { priority: 'P2' }), go(12, { priority: 'P2' }), go(13, { priority: 'P1' }),
        item(20, { hitl: false, ...waits([12]) }), item(21, { hitl: false, kind: 'EPIC', ...waits([20]) }), item(22, { hitl: false, ...waits([11]) }),
    ]);
    assert.deepStrictEqual([m.next.issue, ...nums(m.after)], [13, 12, 11, 10]);
    assert.strictEqual(m.after[0].reason, 'P2。済むと、後ろの EPIC 1 つと Issue 1 件が動き出します');
});

test('M2・D7: 子に優先度が無ければ EPIC から引きつぎ、どちらにも無ければ P2', () => {
    const by = { 1: item(1, { kind: 'EPIC', priority: 'P0' }), 2: item(2, { parent: { number: 1 } }), 3: item(3) };
    assert.strictEqual(deskPriority(by[2], by), 'P0');
    assert.strictEqual(deskPriority(by[3], by), 'P2');
    assert.strictEqual(deskPriority(item(4, { effectivePriority: { priority: 'P1', source: 'inherited' } }), by), 'P1');
    assert.strictEqual(deskPriority(item(5, { priority: 'P3', parent: { number: 1 } }), by), 'P3');
});

test('M2・D8・D46: 後ろの件数は閉じたものと自分を数えず、輪の中のものは数える', () => {
    const items = [item(1, { waitingLoop: [3] }), item(2, waits([1])), item(3, waits([2])), item(4, { status: 'Close', ...waits([1]) })];
    const by = Object.fromEntries(items.map((i) => [i.issue, i]));
    assert.deepStrictEqual(deskBehind(1, deskWaiters(items, null), by), { count: 2, epics: 0, issues: 2 });
});

test('M3・D12・D44: 人間の作業は日が来たものだけ。ほかは「まだ出さない作業」に、いつ出るかを書く', () => {
    const m = desk([
        hand(1, { lookDate: '2027-01-01' }), hand(2, { lookDate: '2027-01-04' }), hand(3), hand(4, { ...waits([1]), lookDate: '2026-12-01' }),
        hand(5, { lookDate: '2028-03-31' }),
    ]);
    assert.strictEqual(m.count, 1);
    assert.strictEqual(m.next.issue, 1);
    assert.strictEqual(m.next.tag.label, '人間の作業');
    assert.deepStrictEqual(m.notYet.map((r) => [r.issue, r.when]), [
        [2, '1/4 になったら出る'], [5, '2028/3/31 になったら出る'], [4, '#1 のあと'], [3, '日を決めていない'],
    ]);
    assert.strictEqual(m.undated, 1);
});

test('M3: AI が作業中の人間の作業を「ほかの Issue のあと」と言わない', () => {
    const m = desk([hand(1, { waitingOn: [] })], { board: { running: [{ issue: 1 }] } });
    assert.deepStrictEqual([m.count, nums(m.notYet), nums(m.idle)], [0, [], [1]]);
});

test('M3: 設計の順番を待つ EPIC は数えず、たたんだ所に残す', () => {
    const m = desk([item(1, { kind: 'EPIC', status: 'Backlog', waitReason: 'decompose' })]);
    assert.strictEqual(m.count, 0);
    assert.strictEqual(m.next, null);
    assert.deepStrictEqual(nums(m.design), [1]);
});

test('D14: 始めてよいかの返事は、待っているあいだ出さない。PR は待つ相手があっても出す', () => {
    const m = desk([go(1, waits([9])), review(2, 20, { waitingOn: [9], waiting: true, labels: ['⏳ waiting'] }), item(9, { hitl: false })]);
    assert.strictEqual(m.next.issue, 2);
    assert.strictEqual(m.count, 1);
    assert.deepStrictEqual(nums(m.idle), [1]);
});

test('D36・D45: 定期のタスクは、案ができたら「答える」、始める前は「返事」、用意の前は「まだ出さない作業」。見張りは出さない', () => {
    const task = (issue, o) => item(issue, { kind: 'Task', status: 'Backlog', waitReason: 'hand', ...o });
    const row = (issue, state, o) => ({ issue, title: `t${issue}`, state, type: 'cron', builtin: null, waitingOn: [], nextRunAt: new Date(2027, 0, 4, 9).getTime(), ...o });
    const m = desk([
        task(1), task(2), task(3, { hitl: false, waitReason: null }), task(4, { hitl: false, waitReason: null }), task(5, waits([9])), task(6, waits([9])), item(9, { hitl: false }),
    ], { tasks: { issuesReady: true, issues: [row(1, 'asked'), row(2, 'waiting'), row(3, 'scheduled'), row(4, 'scheduled', { builtin: 'recheck' }), row(5, 'asked'), row(6, 'waiting')] } });
    assert.deepStrictEqual([m.next, ...m.after].map((r) => [r.issue, r.tag.label]), [[1, '答える'], [2, '返事'], [5, '答える']]);
    assert.deepStrictEqual(m.notYet.map((r) => [r.issue, r.when]), [[3, '1/4 に AI の用意ができたら出る']]);
});

test('D20: 札の言葉', () => {
    const epic = (issue, o) => item(issue, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', waitReason: 'release', subIssues: { total: 2, completed: 2 }, ...o });
    const m = desk([
        go(1), review(2, 20), review(3, 30, { prs: [{ number: 30, state: 'OPEN', mergeable: 'CONFLICTING' }] }), item(4, { status: 'Blocked', waitReason: 'blocked' }),
        item(5, { aiStatus: 'Discussing', waitReason: 'spike' }), epic(6, { releasePageUrl: 'https://claude.ai/artifact/x' }), epic(7, { releaseMerge: { pr: 70, head: 'abcdef012' } }),
    ]);
    assert.deepStrictEqual(Object.fromEntries([m.next, ...m.after].map((r) => [r.issue, r.tag.label])),
        { 1: '返事', 2: '確かめる', 3: '確かめる', 4: '確かめる', 5: '答える', 6: '確かめる', 7: '認める' });
    const of = (n) => [m.next, ...m.after].find((r) => r.issue === n);
    assert.strictEqual(of(1).button, '始めてもらう');
    assert.strictEqual(of(1).now, '始めてよいかの返事待ち');
    assert.strictEqual(of(6).now, '子は全部済み（2/2）。画面を見て答える');
});

test('#6060: 子が残っている EPIC に「全部済み」「全部 topic に入りました」と言わない', () => {
    const epic = (completed, o) => desk([item(6, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', waitReason: 'release',
        subIssues: { total: 8, completed }, ...o })]).next;
    const page = { releasePageUrl: 'https://claude.ai/artifact/x' };
    assert.strictEqual(epic(7, page).now, '子は 7/8 済み。画面を見て答える');
    assert.strictEqual(epic(8, page).now, '子は全部済み（8/8）。画面を見て答える');
    // 確認ページがまだ無いときと、行の元の説明
    for (const o of [page, {}]) {
        assert.match(epic(7, o).w.state, /^子は 7\/8 済み。/);
        assert.match(epic(8, o).w.state, /^子は全部 topic に入りました（8\/8 済み）。/);
    }
});

test('M13・D37: EPIC でないものに「小さなタスク」、EPIC の子に「EPIC の子」。Issue の子は小さなタスク', () => {
    const by = { 1: item(1, { kind: 'EPIC' }), 2: item(2, { parent: { number: 1 } }), 3: item(3, { parent: { number: 2 } }), 4: item(4) };
    assert.deepStrictEqual([1, 2, 3, 4].map((n) => deskSize(by[n], by).key), ['epic', 'kid', 'small', 'small']);
    assert.strictEqual(deskSize(by[2], by).parent, 1);
    // 板に無い親は、EPIC とみなす（閉じた Issue の子を小さなタスクと言い切れない）
    assert.strictEqual(deskSize(item(5, { parent: { number: 99 } }), by).key, 'kid');
});

test('D20: 札が「返事」の行は、一文でも「返事」と言う（前の名前「ゴーサイン」を出さない・#6061）', () => {
    const epic = (issue, aiStatus, o) => item(issue, { kind: 'EPIC', status: 'In Progress', aiStatus, hasAgreement: true, ...o });
    const all = [
        go(1),
        item(2, { status: 'In Progress', aiStatus: 'Awaiting Continuation' }),
        epic(3, 'Decomposing'),
        epic(4, 'Awaiting Continuation', { tracker: true, subIssues: { total: 2, completed: 1 } }),
        epic(5, 'EPIC Decomposed', { tracker: true, subIssues: { total: 2, completed: 1 } }),
        go(6, { parent: { number: 5 } }),
    ];
    const m = desk(all);
    const rows = [m.next, ...m.after];
    assert.deepStrictEqual(nums(rows).sort(), [1, 2, 3, 4, 5]);
    for (const r of rows) {
        assert.strictEqual(r.tag.label, '返事', `#${r.issue}`);
        assert.match(r.now, /返事/, `#${r.issue}`);
        assert.doesNotMatch(r.now, /ゴーサイン/, `#${r.issue}`);
    }
});

test('M11: いまある行の種類が全部残る（質問・頼み・学び・コンフリクト・答えを渡す・渡したあと・任せる前の EPIC・続き・始めてもらえる）', () => {
    const board = {
        monitorQuestions: [
            { issue: 1, status: 'open', questions: [{ id: 'q', text: 'x', options: [{ key: 'a', label: 'A' }], recommended: 'a' }] },
            { issue: 2, status: 'open', assist: { kind: 'human', what: 'w' }, questions: [{ id: 'assist', options: [] }] },
            { issue: 3, status: 'answered', questions: [] },
        ],
        humanWait: undefined,
    };
    const items = [
        item(1), item(2), item(3, { hitl: false }),
        review(4, 40, { prs: [{ number: 40, state: 'OPEN', mergeable: 'CONFLICTING' }] }),
        item(5, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', waitReason: 'release', releasePageUrl: 'https://claude.ai/artifact/x', subIssues: { total: 1, completed: 1 } }),
        item(6, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: false, releaseHandover: { at: 1, read: 'done' }, subIssues: { total: 1, completed: 1 } }),
        item(7, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', waitReason: 'epic', subIssues: { total: 2, completed: 0 } }),
        go(8, { parent: { number: 7 } }), go(9, { parent: { number: 7 } }),
        item(10, { status: 'In Progress', aiStatus: 'Awaiting Continuation', waitReason: 'continue', delegate: { ok: true } }),
        item(11, { status: 'Backlog', hitl: false }),
        item(12, { hitlAnswered: { kind: 'comment', face: 'issue' }, waitReason: 'go', delegate: { ok: true, nextPhase: 'implement' } }),
    ];
    const m = desk(items, { board, learn: { count: 3, action: { action: 'create', label: '学びの PR を作る' } } });
    const rows = [m.next, ...m.after];
    const of = (n) => rows.find((r) => r.issue === n);
    assert.deepStrictEqual(rows.map((r) => r.type).sort(), ['assist', 'learn', 'question', 'wait', 'wait', 'wait', 'wait', 'wait']);
    assert.strictEqual(of(1).now, '質問 1 つ · AI の推奨 A A');
    assert.strictEqual(of(2).tag.label, '🤝 人間の手が要る');
    assert.strictEqual(of(4).button, 'コンフリクトを解消してもらう');
    assert.deepStrictEqual([of(5).button, of(5).w.secondary], ['確かめる', undefined]);
    assert.strictEqual(of(7).button, 'この EPIC を AI に任せる');
    assert.deepStrictEqual(of(7).w.targets, [8, 9]);
    assert.strictEqual(of(10).button, '続きを始めてもらう');
    assert.strictEqual(of(12).button, '🙋 を外して再開する');
    assert.deepStrictEqual(nums(m.handed), [6]);
    assert.deepStrictEqual(nums(m.answered), [3]);
    assert.deepStrictEqual(nums(m.start), [11]);
    assert.strictEqual(m.count, rows.length);
});

test('M13: 途中の相談は、EPIC の行にまとめず、子の行として出す（同じ用を 2 回出さない）', () => {
    const m = desk([
        item(1, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', waitReason: 'epic', subIssues: { total: 3, completed: 0 } }),
        item(2, { status: 'Blocked', waitReason: 'blocked', parent: { number: 1 } }), item(3, { status: 'Blocked', waitReason: 'blocked', parent: { number: 1 } }),
    ]);
    assert.deepStrictEqual([m.next, ...m.after].map((r) => [r.issue, r.size.key]), [[2, 'kid'], [3, 'kid']]);
});

test('d2・D5: 止まっている worker は数に入れ、同じ Issue の行を重ねない', () => {
    const m = desk([go(1), go(2)], { blocked: [{ key: 'a', issue: 1 }, { key: 'b' }] });
    assert.strictEqual(m.blocked, 2);
    assert.strictEqual(m.count, 3);
    assert.strictEqual(m.next.issue, 2);
});

test('M12・D35: AI が進めている数は、EPIC と小さなタスクだけ', () => {
    const ai = (n, o) => item(n, { hitl: false, status: 'In Progress', ...o });
    const items = [
        ai(1, { kind: 'EPIC' }), ai(2, { parent: { number: 1 } }), ai(3), ai(4, { kind: 'Task' }), ai(5, { status: 'Backlog' }), ai(6, waits([3])),
        ai(7, { labels: ['🖥 ホストで続ける'] }), ai(8, { kind: 'EPIC', status: 'Backlog' }), ai(9, { status: 'Icebox' }), go(10),
    ];
    assert.deepStrictEqual(deskAiCount(items), { epics: 1, small: 1 });
});

test('D26: 読めないときは、いつの時点かを出す。一度も読めていなければ「ありません」と言わない', () => {
    const at = new Date(2027, 0, 1, 10, 0).getTime();
    assert.strictEqual(deskReadNote({ updatedAt: at }), null);
    assert.deepStrictEqual(deskReadNote({ updatedAt: at, boardError: { at: 1, kind: 'github' } }), { text: '10:00 の時点（いま GitHub を読めません）', blind: false });
    assert.deepStrictEqual(deskReadNote({ updatedAt: at }, true), { text: '10:00 の時点（いま autopilot につながりません）', blind: false });
    assert.deepStrictEqual(deskReadNote({ updatedAt: null, boardError: { at: 1 } }), { text: 'まだ GitHub を読めていません', blind: true });
    assert.deepStrictEqual(deskReadNote({ updatedAt: null }), { text: 'GitHub を読んでいます', blind: true });
});

test('D11・d6: 「日を決めてください」は、その月に初めて見た日のあいだだけ', () => {
    const a = undatedNoticePlan(null, '2027-01-05');
    assert.deepStrictEqual(a, { show: true, save: '2027-01-05' });
    assert.deepStrictEqual(undatedNoticePlan('2027-01-05', '2027-01-05'), { show: true, save: null });
    assert.deepStrictEqual(undatedNoticePlan('2027-01-05', '2027-01-06'), { show: false, save: null });
    assert.deepStrictEqual(undatedNoticePlan('2027-01-05', '2027-02-01'), { show: true, save: '2027-02-01' });
});

test('探す欄で絞ったときは、次の 1 件を決めず、当たった行だけを並べる', () => {
    const m = desk([go(1, { priority: 'P1' }), go(23), go(24)], { query: '#2' });
    assert.strictEqual(m.next, null);
    assert.deepStrictEqual(nums(m.after), [23, 24]);
    assert.strictEqual(m.count, 2);
    assert.strictEqual(m.filtered, true);
});

test('deskDateLabel: 同じ年は月/日、違う年は年も', () => {
    assert.strictEqual(deskDateLabel('2027-01-04', TODAY), '1/4');
    assert.strictEqual(deskDateLabel('2026-12-31', TODAY), '2026/12/31');
});

test('ブラウザへ埋め込んでも動く（モジュールの外を参照しない）', () => {
    const ctx = vm.createContext({});
    const board = { updatedAt: 1, items: [go(1), hand(2)], running: [], monitorQuestions: [] };
    vm.runInContext([...INBOX_CLIENT_FNS, ...HUMAN_ACTION_CLIENT_FNS, ...require('../src/monitor-assist').ASSIST_CLIENT_FNS, ...require('../src/monitor-host').HOST_CLIENT_FNS, ...require('../src/human-plan').HUMAN_PLAN_CLIENT_FNS, ...require('../src/monitor-task-last').TASK_LAST_CLIENT_FNS, ...DESK_CLIENT_FNS].map(String).join('\n')
        + `\nconst b = ${JSON.stringify(board)}; this.out = deskModel({ board: b, inbox: inboxModel(b, null), forYou: forYouModel(b, {}), blocked: [], tasks: null, today: '${TODAY}', query: '' }).count;`, ctx);
    assert.strictEqual(ctx.out, 1);
});

test('M10・D27: 外したものは次の 1 件・そのあと・数に入れず、「いまはやらない」に移る。優先度は変わらない', () => {
    const items = [go(1, { priority: 'P0' }), go(2, { priority: 'P1' }), hand(3, { lookDate: '2027-02-01' })];
    const m = desk(items, { aside: [1, 3] });
    assert.deepStrictEqual([m.next.issue, nums(m.after), nums(m.aside), nums(m.notYet)], [2, [], [1, 3], []]);
    assert.deepStrictEqual([m.count, m.total, m.aside[0].priority], [1, 1, 'P0']);
    const back = desk(items, { aside: [] });
    assert.deepStrictEqual([back.next.issue, nums(back.after), nums(back.aside)], [1, [2], []]);
    const all = desk(items, { aside: [1, 2, 3] });
    assert.deepStrictEqual([all.next, all.count, all.total], [null, 0, 0]);
});

test('M10: 質問・学びも外せる。探すと、外したものも当たる。止まっている worker は外れない（D5）', () => {
    const board = { monitorQuestions: [{ issue: 2, status: 'open', questions: [{ id: 'q', options: [] }] }] };
    const learn = { count: 2, action: { action: 'create', label: 'PR にする' } };
    const m = desk([go(1), go(2)], { board, learn, aside: [2, 'learn'] });
    assert.deepStrictEqual([m.next.issue, m.after.length, m.aside.map((r) => r.type).sort()], [1, 0, ['learn', 'question']]);
    assert.deepStrictEqual(nums(desk([go(1), go(2)], { aside: [2], query: '#2' }).aside), [2]);
    const stop = desk([go(1)], { aside: [1], blocked: [{ key: 'a', issue: 1 }] });
    assert.deepStrictEqual([stop.count, stop.aside], [1, []]);
});

test('話したこと（#6133）: めやすを過ぎたものと聞かれているものが、人間の番に数えられる。番号の無い行どうしの順も決まる', () => {
    const talk = (id, at, phase) => ({ id, at, phase, state: phase === 'late' ? 'reading' : phase, text: `話 ${id}`, try: 1, etaAt: 1, images: [] });
    const talks = [talk('t-2', 20, 'late'), talk('t-1', 10, 'late'), talk('t-3', 5, 'reading'), talk('t-4', 1, 'stopped')];
    const m = desk([go(3)], { talks, learn: { count: 2, action: { action: 'create', label: 'PR にする' } } });
    assert.deepStrictEqual([m.next, ...m.after].map((r) => (r.talk ? r.talk.id : r.issue || r.type)), [3, 't-1', 't-2', 'learn']);
    assert.strictEqual(m.total, 4);
    const out = desk([go(3)], { talks, aside: ['t-1'] });
    assert.deepStrictEqual(out.aside.map((r) => r.talk.id), ['t-1']);
    assert.strictEqual(out.total, 2);
    assert.deepStrictEqual(desk([], { talks, query: 't-2' }).after.map((r) => r.talk.id), ['t-2']);
});

test('C6: 「PR を見る」の行に、分けた先・理由・いつ本番に出るかを足す。札とボタンは変えない（#6117）', () => {
    const screenSort = { pr: 20, kind: 'human', label: '人間が先に見る', reason: '1 行を足す', when: '授業の時間の外に本番に出る', points: [] };
    const m = desk([review(2, 20, { screenSort })]);
    assert.deepStrictEqual([m.next.tag.label, m.next.button], ['確かめる', 'PR を見る']);
    assert.match(m.next.now, /画面の確認はまだ/); // 画面を見る前なので、Approve を頼まない（#6215）
    assert.deepStrictEqual(m.next.sort, screenSort);
    // 始める前からある PR（D27）・別の PR の分け・EPIC の子（D25・D45）には足さない
    assert.strictEqual(desk([review(2, 20)]).next.sort, null);
    assert.strictEqual(desk([review(2, 21, { screenSort })]).next.sort, null);
    const kid = desk([review(2, 20, { screenSort, parent: { number: 1 } }), item(1, { kind: 'EPIC', hitl: false, status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 2, completed: 0 } })]);
    assert.strictEqual([kid.next, ...kid.after].find((r) => r && r.issue === 2).sort, null);
    // 親が閉じて板に無い後続の PR には出す（EPIC の子なら、daemon が分けを書かない）
    assert.deepStrictEqual(desk([review(2, 20, { screenSort, parent: { number: 1 } })]).next.sort, screenSort);
});
