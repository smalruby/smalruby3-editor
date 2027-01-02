'use strict';
/**
 * merged.test.js — 人間がマージしたあとの作業机（#6166・EPIC #6055 の M1〜M5）と、親が閉じた小さなタスクの印（B1・#6149）の判断。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { humanAction, forYouModel, prFate } = require('../src/human-action');
const { deskModel, deskSize, deskAiCount, deskReadNote, deskRereadTarget } = require('../src/monitor-desk');
const { inboxModel } = require('../src/monitor-inbox');
const { smallModel } = require('../src/monitor-finished');
const { flowModel } = require('../src/monitor-flow');
const { boardTurns } = require('../src/monitor-board');
const { answerTurn } = require('../src/release-turn');
const { boardNeeds } = require('../src/aside');
const { hasMergedHeadPr, normalizeBoardEnrichment } = require('../src/phases');
const { NOTICE_MS, SETTLE_MS, REREAD_MS, emptyMerged, noteMerged, reconcileMerged, settledPr, mergedNotices, parentIsEpic, canReread } = require('../src/merged');

const REPO = 'https://github.com/smalruby/smalruby3-editor';
const TODAY = '2027-01-02';
const T = Date.parse('2027-01-02T03:00:00Z');
const MIN = 60_000;
const pr = (number, state, o = {}) => ({ number, state, base: 'develop', url: `${REPO}/pull/${number}`, head: 'abcdef1234', ...o });
const item = (issue, o = {}) => ({ issue, title: `t${issue}`, url: `${REPO}/issues/${issue}`, status: 'Review', kind: 'Issue', hitl: true, labels: [], prs: [], ...o });
const view = (items, o = {}) => {
    const board = { updatedAt: 1, items, running: [], monitorQuestions: [], ...o.board };
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, { repoUrl: REPO }), blocked: [], tasks: null, today: TODAY, query: '' });
    const ctx = { board, desk, blocked: [], today: TODAY, query: '' };
    return { board, desk, small: smallModel(ctx), flow: flowModel(ctx), turns: boardTurns(ctx), rows: [desk.next, ...desk.after].filter(Boolean) };
};
const SORT = { pr: 10, kind: 'human', shot: 'abcdef1', label: 'x', reason: 'r', when: 'w', check: {} };
/** M1 の 6 つの行。p は小さな PR・topic → develop の PR */
const ROWS = {
    'PR を見る': (p) => item(1, { prs: [p] }),
    画面を見る: (p) => item(1, { status: 'DoD', prs: [p], screenSort: SORT }),
    認める: (p) => item(1, { status: 'DoD', prs: [p], screenSort: { ...SORT, check: { state: 'ok' } } }),
    動作の確認: (p) => item(1, { status: 'DoD', prs: [p] }),
    止まった: (p) => item(1, { status: 'Blocked', prs: [p] }),
    'EPIC の認める': (p) => item(1, { kind: 'EPIC', tracker: true, agreed: true, status: 'In Progress', aiStatus: 'Release Check', subIssues: { total: 2, completed: 2 },
        releaseMerge: { pr: 10, round: 1, head: 'abcdef1' }, topicPr: p }),
};

for (const [name, row] of Object.entries(ROWS)) {
    test(`M1: 「${name}」の行は、マージしたら次の 1 件にも並びにも残らず、数に入らない（D26）`, () => {
        assert.strictEqual(view([row(pr(10, 'OPEN'))]).rows.length, 1);
        const v = view([row(pr(10, 'MERGED')), item(2, { prs: [pr(20, 'OPEN')] })]);
        assert.deepStrictEqual(v.rows.map((r) => r.issue), [2]);
        assert.strictEqual(v.desk.count, 1);
        assert.ok(!v.desk.idle.some((r) => r.issue === 1));
        assert.strictEqual(v.turns[1].human, false);
    });
    test(`M3: 「${name}」の行は、マージせずに閉じたら残り、次にどうするかが出る（D30）`, () => {
        const r = view([row(pr(10, 'CLOSED'))]).desk.next;
        assert.strictEqual(r.now, 'PR #10 は、マージせずに閉じました。やめるなら Issue を閉じる。続けるなら 🙋 を外す');
        assert.strictEqual(r.button, 'Issue を見る');
        assert.strictEqual(r.w.url, `${REPO}/issues/1`);
    });
    test(`M2: 「${name}」の行は、Approve だけなら残り、ボタンを替えずに「マージを待っています」（D4）`, () => {
        const before = view([row(pr(10, 'OPEN'))]).desk.next;
        const after = view([row(pr(10, 'OPEN', { review: 'APPROVED' }))]).desk.next;
        assert.strictEqual(after.button, before.button);
        assert.strictEqual(after.now, 'Approve ずみ。マージを待っています');
    });
}

test('M1: 開いている質問があっても、マージしたら「答える」の行も残さない', () => {
    const q = { issue: 1, status: 'open', questions: [{ id: 'a', text: 't', options: [] }] };
    assert.strictEqual(view([item(1, { status: 'Blocked', prs: [pr(10, 'MERGED')] })], { board: { monitorQuestions: [q] } }).rows.length, 0);
});
test('M1: 🙋 だけ先に外れても、画面を撮る段の「止まっているかもしれません」を出さない', () => {
    assert.strictEqual(view([item(1, { status: 'DoD', hitl: false, shotStale: true, prs: [pr(10, 'MERGED')] })]).rows.length, 0);
});
test('M1: マージした EPIC は、流れのリリースの段で待ちになる', () => {
    const card = view([ROWS['EPIC の認める'](pr(10, 'MERGED'))]).flow.stages[3].wait[0];
    assert.deepStrictEqual([card.issue, card.now], [1, 'マージを受け取りました']);
});
test('M1: 入れ子の EPIC をマージしたら、親の行も「人間の番」と言わない', () => {
    const parent = item(5, { kind: 'EPIC', tracker: true, agreed: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 3, completed: 1 } });
    const now = (state) => view([parent, { ...ROWS['EPIC の認める'](pr(10, state)), parent: { number: 5 } }]).desk.idle.find((r) => r.issue === 5).now;
    assert.match(now('OPEN'), /#1（入れ子の EPIC）/);
    assert.doesNotMatch(now('MERGED'), /#1（入れ子の EPIC）/);
});
test('M1: 子が残った EPIC の［EPIC を閉じる］は、マージしても残す', () => {
    const r = view([{ ...ROWS['EPIC の認める'](pr(10, 'MERGED')), epicCloseOffer: { pr: 10 } }]).desk.next;
    assert.strictEqual(r.button, 'EPIC を閉じる');
});
test('M1: 「いまはやらない」に外した行も、マージしたら用が済む。閉じたら新しい用として出し直す', () => {
    const need = (p) => boardNeeds({ items: [item(1, { prs: [p] })] })[1];
    assert.deepStrictEqual(need(pr(10, 'MERGED')), []);
    assert.deepStrictEqual(need(pr(10, 'CLOSED')), ['closed#10']);
});

test('M2: Approve のレビューだけでは［🙋 を外して再開する］を出さない。コメントなら、いままでどおり出す', () => {
    const answered = (x) => item(1, { prs: [pr(10, 'OPEN')], hitlAnswered: { face: 'pr', ...x }, delegate: { ok: true } });
    const a = view([answered({ kind: 'review', state: 'APPROVED' })]).desk.next;
    assert.deepStrictEqual([a.button, a.now], ['PR を見る', 'Approve ずみ。マージを待っています']);
    assert.strictEqual(view([answered({ kind: 'comment' })]).desk.next.button, '🙋 を外して再開する');
});
test('M2: push で外れた Approve（REVIEW_REQUIRED）では、Approve ずみと言わない', () => {
    const r = view([item(1, { prs: [pr(10, 'OPEN', { review: 'REVIEW_REQUIRED' })], hitlAnswered: { kind: 'review', state: 'APPROVED', face: 'pr' } })]).desk.next;
    assert.strictEqual(r.now, 'PR #10 の Approve 待ち');
});
test('M2: Approve だけ → マージで、行が消える', () => {
    const o = { hitlAnswered: { kind: 'review', state: 'APPROVED', face: 'pr' } };
    assert.strictEqual(view([item(1, { ...o, prs: [pr(10, 'OPEN')] })]).rows.length, 1);
    assert.strictEqual(view([item(1, { ...o, prs: [pr(10, 'MERGED')] })]).rows.length, 0);
});
test('M2: topic 宛ての PR は Bot がマージするので、Approve しても［🙋 を外して再開する］のまま', () => {
    const r = view([item(1, { prs: [pr(10, 'OPEN', { base: 'topic/x' })], hitlAnswered: { kind: 'review', state: 'APPROVED', face: 'pr' }, delegate: { ok: true } })]).desk.next;
    assert.strictEqual(r.button, '🙋 を外して再開する');
});
test('M2（D2）: 直している途中で Approve されたら、直すと外れると伝える', () => {
    const r = view([{ ...ROWS.認める(pr(10, 'OPEN', { review: 'APPROVED' })), screenSort: { ...SORT, check: { state: 'ok' } }, care: { pr: 10, ci: 'failure', clash: false, fix: 'running', fixKind: 'ci' } }],
        { board: { running: [{ issue: 1 }] } }).desk.next;
    assert.strictEqual(r.now, 'AI が直しています。直すと Approve が外れます');
});
test('M2（D3）: Approve ずみでぶつかっているときは、両方を出す', () => {
    const r = view([item(1, { prs: [pr(10, 'OPEN', { review: 'APPROVED', mergeable: 'CONFLICTING' })] })]).desk.next;
    assert.strictEqual(r.now, 'Approve ずみですが、develop とぶつかっています');
});

test('M3（D31・D32）: 開いている PR があれば、いちばん新しいものを出す。無ければ、いちばん新しい PR で決める', () => {
    const now = (prs) => view([item(1, { prs })]).desk.next;
    assert.strictEqual(now([pr(10, 'CLOSED'), pr(11, 'OPEN'), pr(12, 'OPEN')]).now, 'PR #12 の Approve 待ち');
    assert.match(now([pr(10, 'CLOSED'), pr(11, 'OPEN'), pr(12, 'OPEN')]).w.url, /\/12$/);
    assert.strictEqual(now([pr(10, 'MERGED'), pr(11, 'OPEN')]).button, 'PR を見る');
    assert.match(now([pr(10, 'MERGED'), pr(11, 'CLOSED')]).now, /^PR #11 は、マージせずに閉じました/);
    assert.strictEqual(view([item(1, { prs: [pr(10, 'CLOSED'), pr(11, 'MERGED')] })]).rows.length, 0);
});
test('M3（D33）: 閉じた PR を開き直したら、もとの［PR を見る］に戻る', () => {
    assert.strictEqual(view([item(1, { prs: [pr(10, 'OPEN')] })]).desk.next.button, 'PR を見る');
});
test('D32: 片づけも同じ決まり。いちばん新しい PR を閉じていれば、前のマージで片づけない', () => {
    assert.strictEqual(hasMergedHeadPr([{ number: 1, state: 'MERGED' }, { number: 2, state: 'CLOSED' }]), false);
    assert.strictEqual(hasMergedHeadPr([{ number: 1, state: 'CLOSED' }, { number: 2, state: 'MERGED' }]), true);
    assert.strictEqual(hasMergedHeadPr([{ number: 3, state: 'OPEN' }, { number: 2, state: 'MERGED' }]), false);
});
test('確認の画面の番も同じ決まりで、マージ・閉じたを言う', () => {
    assert.strictEqual(answerTurn(ROWS['EPIC の認める'](pr(10, 'MERGED')), {}).code, 'merged');
    assert.strictEqual(answerTurn(item(1, { status: 'DoD', prs: [pr(10, 'MERGED'), pr(11, 'CLOSED')] }), {}).code, 'closed');
});

test('M4: PR の様子が分からなければ、マージしたとも閉じたとも言わない', () => {
    assert.strictEqual(prFate(item(1)).state, null);
    assert.strictEqual(prFate(ROWS['EPIC の認める']({ number: 10, state: null })).state, null);
    assert.strictEqual(view([item(1, { prsUnread: true })]).rows.length, 0);
});
test('M4（D34・D75）: 入れ直してまだ読めていないときの文。認証で止まったままでも同じ', () => {
    const text = (b) => deskReadNote({ updatedAt: null, ...b });
    assert.deepStrictEqual(text({ boardError: { at: 1 } }), { text: 'まだ GitHub を読めていません', blind: true });
    assert.strictEqual(text({ pausedBy: 'auth' }).text, 'まだ GitHub を読めていません');
    assert.strictEqual(text({ bootWait: { at: 1 } }).text, 'まだ GitHub を読めていません');
    assert.strictEqual(text({}).text, 'GitHub を読んでいます');
});

test('M5（D21）: 戻ったときに読む相手は、次の 1 件に PR があるときだけ。閉じた PR でも読む', () => {
    const t = (it) => { const v = view([it]); return deskRereadTarget(v.desk, v.board); };
    assert.strictEqual(t(item(1, { prs: [pr(10, 'OPEN')] })), 1);
    assert.strictEqual(t(item(1, { prs: [pr(10, 'CLOSED')] })), 1);
    assert.strictEqual(t(ROWS['EPIC の認める'](pr(10, 'OPEN'))), 1);
    assert.strictEqual(t(item(1, { status: 'Backlog', lookDate: TODAY, waitReason: 'hand' })), null);
    assert.strictEqual(deskRereadTarget({ next: null }, { items: [] }), null);
});
test('M5: 同じ PR を読むのは 30 秒に 1 回まで。認証の停止・残りが少ないときは読まない（D22）', () => {
    assert.strictEqual(REREAD_MS, 30_000);
    const ok = (o) => canReread({ now: T, last: null, pausedBy: null, skipLowPriority: false, ...o });
    assert.strictEqual(ok({}), true);
    assert.strictEqual(ok({ last: T - REREAD_MS + 1 }), false);
    assert.strictEqual(ok({ last: T - REREAD_MS }), true);
    assert.strictEqual(ok({ pausedBy: 'auth' }), false);
    assert.strictEqual(ok({ pausedBy: 'human' }), true);
    assert.strictEqual(ok({ skipLowPriority: true }), false);
});

const merged = (issue, o = {}) => item(issue, { prs: [pr(issue * 10, 'MERGED')], ...o });
const list = (issue, status, o = {}) => ({ issue, status, kind: 'Issue', labels: [], ...o });
test('M1（D16・D71）: 知らせは、片づくまでと、マージを読んでから 10 分のあいだ出す', () => {
    let s = reconcileMerged(emptyMerged(), { rows: [merged(1)], items: [list(1, 'Review')], now: T });
    const issues = (now) => mergedNotices(s, [], now).map((n) => n.issue);
    assert.deepStrictEqual(issues(T), [1]);
    assert.deepStrictEqual(issues(T + 60 * MIN), [1]); // 片づいていない
    s = reconcileMerged(s, { rows: [], items: [list(1, 'Close')], now: T + 3 * MIN });
    assert.deepStrictEqual(issues(T + NOTICE_MS - 1), [1]);
    assert.deepStrictEqual(issues(T + NOTICE_MS), []);
});
test('M1: 板がまだ古くても、片づけたばかりの行（Close）は片づいたとみなす', () => {
    const s = noteMerged(emptyMerged(), merged(1), { now: T });
    assert.deepStrictEqual(mergedNotices(s, [merged(1, { status: 'Close' })], T + NOTICE_MS), []);
});
test('M1（D24・D74）: 🧱 infra の小さなタスクの知らせは、Issue が閉じる（本番に出る）まで。EPIC の子はいまと同じ', () => {
    const infra = { labels: ['🧱 infra'] };
    const go = (o, it) => {
        const s = reconcileMerged(emptyMerged(), { rows: [merged(1, { ...infra, ...o })], items: [list(1, 'Review', infra)], now: T });
        return mergedNotices(reconcileMerged(s, { rows: [], items: [list(1, 'Close', { ...infra, ...it })], now: T + 60 * MIN }), [], T + 60 * MIN).length;
    };
    assert.strictEqual(go({}, {}), 1);
    assert.strictEqual(go({}, { closedAt: '2027-01-02T04:00:00Z' }), 0);
    assert.strictEqual(go({ parent: { number: 9, epic: true } }, {}), 0);
});
test('M1: Bot が topic にマージした子（🙋 なし）では知らせを出さない', () => {
    const s = reconcileMerged(emptyMerged(), { rows: [merged(1, { hitl: false })], items: [list(1, 'Review')], now: T });
    assert.deepStrictEqual(mergedNotices(s, [], T), []);
});
test('M1（D73）: サーバーの本番への作業が失敗したら、知らせに止まっている印を付ける。出たら外れる。エディタだけの失敗・別の PR では付けない', () => {
    const s = reconcileMerged(emptyMerged(), { rows: [merged(1, { labels: ['🧱 infra'] })], items: [list(1, 'Close')], now: T });
    const notice = (f) => mergedNotices(s, [], T + 60 * MIN, { finished: [{ issue: 1, pr: 10, doneAt: null, ...f }] });
    assert.deepStrictEqual(notice({ failed: [{ where: 'infra', projects: ['a'], url: 'u' }] }), [{ issue: 1, stopped: true }]);
    assert.deepStrictEqual(notice({ failed: [{ where: 'site', projects: [], url: 'u' }] }), [{ issue: 1 }]);
    assert.deepStrictEqual(notice({ pr: 9, failed: [{ where: 'infra', projects: ['a'], url: 'u' }] }), [{ issue: 1 }]);
    assert.deepStrictEqual(notice({}), [{ issue: 1 }]);
});
test('M1（D27・D71）: 閉じられないあいだは知らせを残し、3 回続いたら stuck を付ける。閉じられたら、10 分を過ぎていれば消える', () => {
    const tidy = (stuck) => [{ issue: 1, kind: 'merged', left: ['close'], stuck }];
    const at = T + 60 * MIN;
    const o = { rows: [], items: [list(1, 'Close')], now: at };
    let s = reconcileMerged(emptyMerged(), { rows: [merged(1)], items: [list(1, 'Review')], now: T });
    s = reconcileMerged(s, { ...o, tidies: tidy(false) });
    assert.deepStrictEqual(mergedNotices(s, [], at, { tidies: tidy(false) }), [{ issue: 1 }]);
    assert.deepStrictEqual(mergedNotices(s, [merged(1, { status: 'Close' })], at, { tidies: tidy(true) }), [{ issue: 1, stuck: true }]);
    assert.deepStrictEqual(mergedNotices(reconcileMerged(s, o), [], at), []);
});
test('M1（D72）: 開き直した Issue は、前のマージでは知らせも行の消えも起こさない。次のマージは受け取る', () => {
    let s = reconcileMerged(emptyMerged(), { rows: [merged(1)], items: [list(1, 'Review')], now: T });
    s = reconcileMerged(s, { rows: [], items: [list(1, 'Close')], now: T + MIN });
    // 一覧への反映の遅れを、開き直したとみなさない
    assert.strictEqual(settledPr(s, merged(1), T + 2 * MIN), 0);
    const at = T + MIN + SETTLE_MS;
    const back = merged(1, { settledPr: settledPr(s, merged(1), at) });
    assert.strictEqual(back.settledPr, 10);
    assert.strictEqual(prFate(back).state, null);
    s = reconcileMerged(s, { rows: [back], items: [list(1, 'New Item')], now: at });
    assert.deepStrictEqual(mergedNotices(s, [back], at), []);
    const again = { ...back, prs: [pr(10, 'MERGED'), pr(12, 'MERGED')] };
    s = reconcileMerged(s, { rows: [again], items: [list(1, 'Review')], now: at + MIN });
    assert.deepStrictEqual(mergedNotices(s, [again], at + MIN).map((n) => n.issue), [1]);
});

test('B1（D37）: 親が EPIC でなければ小さなタスク。閉じた EPIC の子は EPIC の子のまま。読めていなければ EPIC とみなす', () => {
    const size = (epic) => deskSize(item(1, { parent: { number: 9, ...(epic == null ? {} : { epic }) } }), {});
    assert.strictEqual(size(false).label, '小さなタスク');
    assert.strictEqual(size(true).label, 'EPIC #9 の子');
    assert.strictEqual(size(null).label, 'EPIC #9 の子');
    // 板にある親は、板の種類が正
    assert.strictEqual(deskSize(item(1, { parent: { number: 9, epic: false } }), { 9: { kind: 'EPIC' } }).key, 'kid');
});
test('B1: 親のラベルを、板の 1 回の問い合わせから読む', () => {
    const parent = (labels) => normalizeBoardEnrichment({ parent: { number: 9, title: 'x', ...(labels ? { labels: { nodes: labels.map((name) => ({ name })) } } : {}) } }).parent;
    assert.deepStrictEqual(parent(['🧭 tracking']), { number: 9, title: 'x', epic: true });
    assert.deepStrictEqual(parent(['🤖 autopilot']), { number: 9, title: 'x', epic: false });
    assert.deepStrictEqual(parent(null), { number: 9, title: 'x' });
});
test('B1（D35）: 親の種類は Project の一覧 → ラベル → 控えの順に決める', () => {
    const p = (o) => parentIsEpic({ number: 9 }, { item: null, kept: {}, ...o });
    assert.strictEqual(p({ item: { kind: 'EPIC' }, label: false }), true);
    assert.strictEqual(p({ item: { kind: 'Issue', labels: [] }, label: true }), false);
    assert.strictEqual(p({ label: false, kept: { 9: true } }), false);
    assert.strictEqual(p({ kept: { 9: false } }), false);
    assert.strictEqual(p({}), null);
});
test('B1（D38・D78・D79）: 小さなタスクのいまと、AI が進めている数', () => {
    const parent = { number: 9, epic: false };
    const ai = item(1, { status: 'In Progress', hitl: false, parent });
    const v = view([ai, item(2, { parent, prs: [pr(20, 'OPEN')] }), merged(3, { parent, hitl: false })]);
    assert.deepStrictEqual(v.small.rows.map((r) => [r.issue, r.who]), [[1, 'ai'], [3, 'wait']]); // 人間の番の #2 は作業机にだけ
    assert.deepStrictEqual(deskAiCount(v.board.items), { epics: 0, small: 1 });
});
test('マージしたあとの行は humanAction も「することは無い」と言う', () => {
    const a = humanAction(merged(1), {});
    assert.deepStrictEqual([a.kind, a.button], ['merged', null]);
});
