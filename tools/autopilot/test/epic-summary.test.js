'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
    priorityRank, decisionCount, countEpicDecisions, averageIssueDurationMs, epicStage,
    estimateNextInterview, groupItemsByEpic, priorityList, buildStatusMaterial, renderEpicGroupsHtml,
    DEFAULT_ISSUE_DURATION_MS, soloGroupKey,
} = require('../src/epic-summary');

const H = 60 * 60 * 1000;

test('priorityRank: P0〜P3 は数、それ以外は最後', () => {
    assert.equal(priorityRank('P0'), 0);
    assert.equal(priorityRank('p2'), 2);
    assert.equal(priorityRank(null), 9);
    assert.equal(priorityRank('High'), 9);
});

test('decisionCount: 数・{count}・{items}・配列を受ける', () => {
    assert.equal(decisionCount(3), 3);
    assert.equal(decisionCount({ count: 2 }), 2);
    assert.equal(decisionCount({ items: [1, 2, 3, 4] }), 4);
    assert.equal(decisionCount([1]), 1);
    assert.equal(decisionCount(undefined), 0);
    assert.equal(decisionCount(-1), 0);
});

test('countEpicDecisions: マーカーが無ければ 0、count= を優先、次に未チェック・見出し・箇条書き', () => {
    assert.equal(countEpicDecisions('- a\n- b'), 0);
    assert.equal(countEpicDecisions('<!-- autopilot-epic-decisions count=5 -->\n- a'), 5);
    assert.equal(countEpicDecisions('<!-- autopilot-epic-decisions -->\n- [ ] a\n- [x] b\n- [ ] c'), 2);
    assert.equal(countEpicDecisions('<!-- autopilot-epic-decisions -->\n### Q1\n- x\n### Q2'), 2);
    assert.equal(countEpicDecisions('<!-- autopilot-epic-decisions -->\n- a\n- b\n- c'), 3);
});

test('averageIssueDurationMs: Issue ごとに足してから平均・Issue 0 は数えない・無ければ既定', () => {
    const hist = [
        { issue: 1, startedAt: 0, endedAt: H },
        { issue: 1, startedAt: H, endedAt: 2 * H },
        { issue: 2, startedAt: 0, endedAt: H },
        { issue: 0, startedAt: 0, endedAt: 10 * H },
    ];
    assert.equal(averageIssueDurationMs(hist), 1.5 * H);
    assert.equal(averageIssueDurationMs([]), DEFAULT_ISSUE_DURATION_MS);
    assert.equal(averageIssueDurationMs(null, { fallbackMs: 5 }), 5);
});

test('epicStage: 設計 → 実装 → topic の確認 → develop', () => {
    assert.equal(epicStage({ status: 'In Progress' }, { done: 0, total: 0 }), 'design');
    assert.equal(epicStage({ status: 'In Progress' }, { done: 1, total: 3 }), 'implement');
    assert.equal(epicStage({ status: 'In Progress' }, { done: 3, total: 3 }), 'topic-review');
    assert.equal(epicStage({ status: 'Done' }, { done: 3, total: 3 }), 'develop');
    assert.equal(epicStage({ status: 'Review', prs: [{ state: 'MERGED' }] }, { done: 3, total: 3 }), 'develop');
    assert.equal(epicStage(null, { done: 1, total: 2 }), 'implement');
    // 分解の前に付いた子が済んでいても、topic の確認ではない（#5553）
    assert.equal(epicStage({ kind: 'EPIC', labels: [], status: 'Backlog', aiStatus: null }, { done: 1, total: 1 }), 'design');
});

test('estimateNextInterview: 残り × 1 件の時間 ÷ 並列（並列は残りを超えない）', () => {
    const now = 1000;
    assert.deepEqual(estimateNextInterview({ stage: 'implement', remaining: 4, avgDurationMs: H, parallelism: 2, now, questions: 3 }),
        { at: now + 2 * H, remaining: 4, questions: 3, parallelism: 2 });
    // 並列 6 でも残り 1 なら 1 件分
    assert.equal(estimateNextInterview({ stage: 'implement', remaining: 1, avgDurationMs: H, parallelism: 6, now }).at, now + H);
    assert.equal(estimateNextInterview({ stage: 'topic-review', remaining: 0, now, questions: 2 }).at, now);
    assert.equal(estimateNextInterview({ stage: 'design', remaining: 0, now }), null);
    assert.equal(estimateNextInterview({ stage: 'develop', remaining: 0, now }), null);
});

const ITEMS = [
    { issue: 10, title: 'EPIC A', kind: 'EPIC', tracker: true, status: 'In Progress', subIssues: { total: 4, completed: 1 }, priority: 'P1', url: 'u10' },
    { issue: 11, title: 'a1', status: 'In Progress', parent: { number: 10, title: 'EPIC A' }, waitReason: null },
    { issue: 12, title: 'a2', status: 'Review', parent: { number: 10, title: 'EPIC A' }, waitReason: 'review', hitl: true },
    { issue: 20, title: 'b1', status: 'Ready', parent: { number: 99, title: 'EPIC B（ボードに無い）' }, priority: 'P0' },
    { issue: 30, title: 'solo', status: 'Ready' },
    { issue: 40, title: 'EPIC C 未分解', kind: 'EPIC', status: 'In Progress', subIssues: { total: 0, completed: 0 } },
];

test('groupItemsByEpic: EPIC ごと・ボードに無い親・単独のまとまり（単独は優先度の位置）', () => {
    const groups = groupItemsByEpic(ITEMS, {
        running: [{ issue: 11, phase: 'implement', since: 5 }], concurrency: 2, now: 0,
        history: [{ issue: 1, startedAt: 0, endedAt: H }], decisionsByEpic: { 10: { count: 2 } },
    });
    // 単独 #30 は Priority 無し → 既定の P2。Priority の無い EPIC #40 も P2 とみなし、同じ優先度なので EPIC が上
    assert.deepEqual(groups.map((g) => g.key), ['99', '10', '40', 'solo-P2']);
    assert.equal(groups.find((g) => g.key === '40').priority, null);
    const a = groups.find((g) => g.key === '10');
    assert.equal(a.stage, 'implement');
    assert.equal(a.done, 1);
    assert.equal(a.total, 4);
    assert.equal(a.pendingDecisions, 2);
    assert.deepEqual(a.running.map((r) => r.issue), [11]);
    assert.deepEqual(a.waitingHuman.map((w) => w.issue), [12]);
    assert.equal(a.eta.at, Math.round((3 * H) / 2));
    const b = groups.find((g) => g.key === '99');
    assert.equal(b.title, 'EPIC B（ボードに無い）');
    assert.equal(b.priority, 'P0');
    assert.equal(b.total, 1);
    assert.equal(groups.find((g) => g.key === '40').stage, 'design');
    const solo = groups.find((g) => g.solo);
    assert.equal(solo.stage, null);
    assert.equal(solo.eta, null);
    assert.deepEqual(solo.items.map((i) => i.issue), [30]);
    assert.equal(solo.priority, 'P2');
    assert.equal(solo.title, 'EPIC に属さない · P2');
});

test('groupItemsByEpic: EPIC に属さない Issue は実際に効く優先度ごとのまとまりにする（#2411）', () => {
    const items = [
        { issue: 1, title: 'EPIC P1', kind: 'EPIC', status: 'In Progress', priority: 'P1', subIssues: { total: 1, completed: 0 } },
        { issue: 2, title: 'EPIC P2', kind: 'EPIC', status: 'In Progress', priority: 'P2', subIssues: { total: 1, completed: 0 } },
        { issue: 3, title: 'EPIC P3', kind: 'EPIC', status: 'In Progress', priority: 'P3', subIssues: { total: 1, completed: 0 } },
        { issue: 50, title: 's P2', status: 'Ready', priority: 'P2' },
        { issue: 51, title: 's 無し', status: 'Ready' },
        { issue: 52, title: 's P3', status: 'Ready', priority: 'P3' },
        { issue: 53, title: 's P0 高', status: 'Ready', priority: 'P0 高' },
    ];
    const groups = groupItemsByEpic(items);
    // EPIC に属さない P2 は EPIC の P3 より上・同じ優先度では EPIC が上・0 件の P1 のまとまりは出ない
    assert.deepEqual(groups.map((g) => g.key), ['solo-P0', '1', '2', 'solo-P2', '3', 'solo-P3']);
    const p2 = groups.find((g) => g.key === 'solo-P2');
    assert.equal(p2.solo, true);
    assert.equal(p2.epic, null);
    assert.equal(p2.priority, 'P2');
    // Priority 無しは既定の P2 に入る
    assert.deepEqual(p2.items.map((i) => i.issue), [50, 51]);
    assert.equal(groups.find((g) => g.key === 'solo-P0').priority, 'P0');
    assert.ok(!groups.some((g) => g.key === 'solo-P1'));
    assert.equal(soloGroupKey('P3'), 'solo-P3');
});

test('groupItemsByEpic: Priority の無い EPIC は既定の P2 の位置（単独の P3 より上）', () => {
    const items = [
        { issue: 4, title: 'EPIC 無し', kind: 'EPIC', status: 'In Progress', subIssues: { total: 1, completed: 0 } },
        { issue: 5, title: 'EPIC P1 高', kind: 'EPIC', status: 'In Progress', priority: 'P1 高', subIssues: { total: 1, completed: 0 } },
        { issue: 60, title: 's P3', status: 'Ready', priority: 'P3' },
        { issue: 61, title: 's P2', status: 'Ready', priority: 'P2' },
    ];
    assert.deepEqual(groupItemsByEpic(items).map((g) => g.key), ['5', '4', 'solo-P2', 'solo-P3']);
});

test('priorityList: 優先度 → 指定の並び → 番号。EPIC・終端・あとで は除く', () => {
    const items = [...ITEMS, { issue: 50, status: 'Done' }, { issue: 51, status: 'Ready', later: true }, { issue: 5, status: 'Ready' }];
    assert.deepEqual(priorityList(items).map((p) => p.issue), [20, 5, 11, 12, 30]);
    assert.deepEqual(priorityList(items, { order: [30, 12] }).map((p) => p.issue), [20, 30, 12, 5, 11]);
});

test('buildStatusMaterial: 材料の形（次の確認はいちばん早いもの）', () => {
    const m = buildStatusMaterial({
        items: ITEMS, running: [{ issue: 11, phase: 'implement', since: 1000 }], history: [], concurrency: 2,
        now: Date.UTC(2026, 10, 24), decisionsByEpic: { 10: 1 }, blocked: [{ issue: 11, reason: 'prompt' }],
        repo: 'o/r', currentStatus: { url: 'x' },
    });
    assert.equal(m.schema, 1);
    assert.equal(m.generatedAt, '2026-11-24T00:00:00.000Z');
    assert.equal(m.pendingDecisionsTotal, 1);
    assert.equal(m.running[0].epic, 10);
    assert.equal(m.running[0].title, 'a1');
    assert.deepEqual(m.waitingHuman.map((w) => w.issue), [12]);
    assert.equal(m.nextInterview.epic, 99); // 残り 1 件のほうが早い
    assert.ok(m.nextInterview.atIso);
    assert.equal(m.blocked[0].reason, 'prompt');
    assert.deepEqual(m.currentStatus, { url: 'x' });
});

test('renderEpicGroupsHtml: ボタン・リンク・最終更新・エスケープ。自己完結（ブラウザへ埋め込める）', () => {
    const groups = groupItemsByEpic([{ ...ITEMS[0], title: '<b>x</b>' }, ITEMS[1]], { now: 0 });
    const html = renderEpicGroupsHtml(groups, { url: 'https://claude.ai/artifact/abc', updatedAt: Date.UTC(2026, 0, 1) }, 0);
    assert.match(html, /data-testid="current-status-make"/);
    assert.match(html, /data-testid="current-status-link"/);
    assert.match(html, /最終更新/);
    assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
    const running = renderEpicGroupsHtml([], { running: true }, 0);
    assert.match(running, /disabled/);
    assert.match(renderEpicGroupsHtml([], null, 0), /まだ作っていません/);
    // fn.toString() を単独で評価できる（モジュールの外を参照しない）
    // eslint-disable-next-line no-new-func
    const standalone = new Function(`return (${renderEpicGroupsHtml.toString()})`)();
    assert.equal(standalone(groups, null, 0), renderEpicGroupsHtml(groups, null, 0));
});

test('groupItemsByEpic: 親から継いだ優先度だけの子のまとまりは、その優先度の位置に並ぶ（#3550）', () => {
    const inh = (p, from) => ({ priority: p, source: 'inherited', from });
    const items = [
        { issue: 1, title: 'EPIC P2', kind: 'EPIC', status: 'In Progress', priority: 'P2', subIssues: { total: 1, completed: 0 } },
        // 親 #2817 はボードに無い。子は P1 を継いでいる
        { issue: 3063, title: 'p1 を継ぐ', status: 'Ready', parent: { number: 2817, title: '閉じた親' }, effectivePriority: inh('P1', 2817) },
        // 親 #2113 はボードに無い。子は P3 を継いでいる
        { issue: 3505, title: 'p3 を継ぐ', status: 'Ready', parent: { number: 2113, title: '閉じた親 2' }, effectivePriority: inh('P3', 2113) },
        { issue: 70, title: 's P2', status: 'Ready', priority: 'P2', effectivePriority: { priority: 'P2', source: 'own', from: null } },
    ];
    const groups = groupItemsByEpic(items);
    assert.deepEqual(groups.map((g) => g.key), ['2817', '1', 'solo-P2', '2113']);
    assert.equal(groups.find((g) => g.key === '2817').priority, 'P1');
    assert.equal(groups.find((g) => g.key === '2113').priority, 'P3');
});

test('groupItemsByEpic: EPIC の行の優先度（継いだものも）があればそれを使う。既定の値は使わない（#3550）', () => {
    const items = [
        { issue: 1, title: 'EPIC 継ぐ', kind: 'EPIC', status: 'In Progress', subIssues: { total: 1, completed: 0 },
            effectivePriority: { priority: 'P0', source: 'inherited', from: 9 } },
        { issue: 2, title: 'EPIC 既定', kind: 'EPIC', status: 'In Progress', subIssues: { total: 1, completed: 0 },
            effectivePriority: { priority: 'P2', source: 'default', from: null } },
    ];
    const groups = groupItemsByEpic(items);
    assert.equal(groups.find((g) => g.key === '1').priority, 'P0');
    assert.equal(groups.find((g) => g.key === '2').priority, null);
});

test('groupItemsByEpic: まとまりの中の子は、実際に効く優先度の順に並ぶ（#3550）', () => {
    const items = [
        { issue: 1, title: 'EPIC', kind: 'EPIC', status: 'In Progress', priority: 'P2', subIssues: { total: 4, completed: 0 } },
        { issue: 11, title: '既定', status: 'Ready', parent: { number: 1 }, effectivePriority: { priority: 'P2', source: 'inherited', from: 1 } },
        { issue: 12, title: 'P3', status: 'Ready', parent: { number: 1 }, priority: 'P3' },
        { issue: 13, title: 'P0 高', status: 'Ready', parent: { number: 1 }, priority: 'P0 高' },
        { issue: 14, title: 'P1 を継ぐ', status: 'Ready', parent: { number: 1 }, effectivePriority: { priority: 'P1', source: 'inherited', from: 5 } },
    ];
    const g = groupItemsByEpic(items).find((x) => x.key === '1');
    assert.deepEqual(g.items.map((i) => i.issue), [13, 14, 11, 12]);
});

test('priorityList: 継いだ優先度でも並べる（#3550）', () => {
    const items = [
        { issue: 1, status: 'Ready', priority: 'P2' },
        { issue: 2, status: 'Ready', effectivePriority: { priority: 'P1', source: 'inherited', from: 9 } },
    ];
    assert.deepEqual(priorityList(items).map((p) => p.issue), [2, 1]);
});

test('priorityList: Kind=Task は autopilot が着手しないので、進める順に出さない（#4642）', () => {
    const items = [{ issue: 1, title: 'a', kind: 'Issue', status: 'Sprint Backlog' }, { issue: 2, title: 'b', kind: 'Task', status: 'Sprint Backlog' }];
    assert.deepStrictEqual(priorityList(items).map((x) => x.issue), [1]);
});
