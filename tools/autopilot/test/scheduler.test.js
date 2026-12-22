'use strict';
const test = require('node:test');
const assert = require('node:assert');
const s = require('../src/scheduler');

test('parseWeightDirective: 行頭のみ・コメント・バッククォート可', () => {
    assert.equal(s.parseWeightDirective('autopilot-weight: heavy'), 'heavy');
    assert.equal(s.parseWeightDirective('x\n<!-- autopilot-weight: `light` -->'), 'light');
    assert.equal(s.parseWeightDirective('- `autopilot-weight: heavy`'), null);
    assert.equal(s.parseWeightDirective(''), null);
});

test('estimateWeight: フェーズの既定', () => {
    assert.equal(s.estimateWeight({ phase: 'implement' }).weight, 'heavy');
    assert.equal(s.estimateWeight({ phase: 'verify' }).weight, 'heavy');
    // リリース確認は headless の Playwright でプレビューを確かめるので既定で重い（#4370）
    assert.equal(s.estimateWeight({ phase: 'release-check' }).weight, 'heavy');
    assert.equal(s.estimateWeight({ phase: 'release-check' }).source, 'phase');
    for (const p of ['triage', 'understand', 'decompose', 'review', 'address-review', 'discuss']) {
        assert.equal(s.estimateWeight({ phase: p }).weight, 'light', p);
    }
    assert.equal(s.estimateWeight({ phase: 'unknown' }).weight, 'light');
});

test('estimateWeight: ディレクティブが最優先', () => {
    const c = s.analyzeContent('jest webpack', 'autopilot-weight: light');
    assert.deepEqual(s.estimateWeight({ phase: 'implement', content: c }),
        { weight: 'light', source: 'directive', reasons: ['autopilot-weight'] });
    // リリース確認も本文の autopilot-weight: light で軽くできる（#4370）
    assert.equal(s.estimateWeight({ phase: 'release-check', content: c }).weight, 'light');
    const h = s.analyzeContent('docs', 'autopilot-weight: heavy');
    assert.equal(s.estimateWeight({ phase: 'triage', content: h }).weight, 'heavy');
});

test('estimateWeight: 中身から推測（中身で変わるフェーズだけ）', () => {
    const gui = s.analyzeContent('fix(gui): ボタン', 'packages/scratch-gui の jest を足す');
    assert.equal(s.estimateWeight({ phase: 'address-review', content: gui }).weight, 'heavy');
    assert.equal(s.estimateWeight({ phase: 'address-review', content: gui }).source, 'content');
    // triage は中身に関係なく軽い
    assert.equal(s.estimateWeight({ phase: 'triage', content: gui }).weight, 'light');
    const docs = s.analyzeContent('docs: README を直す', 'docs/autopilot/README.md');
    assert.equal(s.estimateWeight({ phase: 'implement', content: docs }).weight, 'light');
    const ap = s.analyzeContent('feat(autopilot): x', 'tools/autopilot の node --test');
    assert.equal(s.estimateWeight({ phase: 'implement', content: ap }).weight, 'light');
    // 「テスト」だけでは重くしない（既定に戻る）
    const plain = s.analyzeContent('x', 'テストを足す');
    assert.equal(s.estimateWeight({ phase: 'address-review', content: plain }).weight, 'light');
    assert.equal(s.estimateWeight({ phase: 'implement', content: plain }).source, 'phase');
});

test('LOAD_PATTERNS: どのパターンも cpu/mem の説明を持つ', () => {
    for (const p of s.LOAD_PATTERNS) {
        assert.ok(p.re instanceof RegExp && p.note && Array.isArray(p.resources), p.id);
    }
});

test('resolveSchedulerLimits: 既定・上書き・不正値', () => {
    assert.equal(s.resolveSchedulerLimits().maxTotal, 6);
    assert.equal(s.resolveSchedulerLimits().maxHeavy, 2);
    const l = s.resolveSchedulerLimits({ maxTotal: 4, maxHeavy: 'x', foo: 1 }, { maxHeavy: 9 });
    assert.equal(l.maxTotal, 4);
    assert.equal(l.maxHeavy, 4); // 全体を超えない
    assert.equal(l.foo, undefined);
    assert.equal(s.resolveSchedulerLimits({ maxTotal: -1 }).maxTotal, 6);
});

test('parseMemAvailableMb', () => {
    assert.equal(s.parseMemAvailableMb('MemTotal: 8000000 kB\nMemAvailable:    3145728 kB\n'), 3072);
    assert.equal(s.parseMemAvailableMb('nothing'), null);
});

const limits = s.resolveSchedulerLimits();
const heavy = (issue) => ({ issue, weight: 'heavy' });
const light = (issue) => ({ issue, weight: 'light' });

test('planSlots: 重いは 2 まで、残りは軽いで埋める', () => {
    const r = s.planSlots({
        candidates: [heavy(1), heavy(2), heavy(3), light(4), light(5)],
        running: [],
        limits,
        resources: { memAvailableMb: 8000, load1: 1, cpus: 5 },
    });
    assert.deepEqual(r.picked, [1, 2, 4, 5]);
    assert.deepEqual(r.waiting, [{ issue: 3, why: '重いものの上限 2' }]);
    assert.match(r.reason, /4 件開始（重い 2・軽い 2）/);
});

test('planSlots: 全体の上限（実行中を数える）', () => {
    const r = s.planSlots({
        candidates: [light(10), light(11), light(12)],
        running: [heavy(1), light(2), light(3), light(4)],
        limits,
        resources: {},
    });
    assert.deepEqual(r.picked, [10, 11]);
    assert.equal(r.waiting[0].why, '全体の上限 6');
});

test('planSlots: 空きメモリ 2.5GB 未満で重いを始めない・1GB 未満で何も始めない', () => {
    const r = s.planSlots({ candidates: [heavy(1), light(2)], running: [], limits, resources: { memAvailableMb: 2000 } });
    assert.deepEqual(r.picked, [2]);
    assert.match(r.waiting[0].why, /重い/);
    const z = s.planSlots({ candidates: [light(1)], running: [], limits, resources: { memAvailableMb: 900 } });
    assert.deepEqual(z.picked, []);
    assert.match(z.reason, /新しい作業を止める/);
});

test('planSlots: 同じ tick で始めた分を空きから引く', () => {
    // 4000MB: 重い 1 件で 2500 → 2 件目は 2.5GB 未満なので待ち
    const r = s.planSlots({ candidates: [heavy(1), heavy(2)], running: [], limits, resources: { memAvailableMb: 4000 } });
    assert.deepEqual(r.picked, [1]);
});

test('planSlots: CPU の負荷', () => {
    const hi = s.planSlots({ candidates: [heavy(1), light(2)], running: [], limits, resources: { load1: 6, cpus: 5 } });
    assert.deepEqual(hi.picked, [2]);
    const over = s.planSlots({ candidates: [light(1)], running: [], limits, resources: { load1: 11, cpus: 5 } });
    assert.deepEqual(over.picked, []);
});

test('normalizePriority / shiftPriority', () => {
    assert.equal(s.normalizePriority('P1'), 'P1');
    assert.equal(s.normalizePriority('p0 urgent'), 'P0');
    assert.equal(s.normalizePriority(null), null);
    assert.equal(s.shiftPriority('P2', 'up'), 'P1');
    assert.equal(s.shiftPriority('P0', 'up'), 'P0');
    assert.equal(s.shiftPriority('P3', 'down'), 'P3');
    assert.equal(s.shiftPriority(null, 'down'), 'P3');
});

test('effectivePriority: 自分 → 親 → 既定・循環に耐える', () => {
    const ctx = { priorityByIssue: { 1: 'P0', 3: 'P3' }, parentByIssue: { 2: 1, 3: 1, 4: 5, 5: 4 } };
    assert.deepEqual(s.effectivePriority(1, ctx), { priority: 'P0', source: 'own', from: null });
    assert.deepEqual(s.effectivePriority(2, ctx), { priority: 'P0', source: 'inherited', from: 1 });
    assert.equal(s.effectivePriority(3, ctx).priority, 'P3');
    assert.equal(s.effectivePriority(4, ctx).source, 'default');
    const m = { priorityByIssue: new Map([[9, 'P1']]), parentByIssue: new Map([[8, 9]]) };
    assert.equal(s.effectivePriority(8, m).priority, 'P1');
});

test('orderByPriority: 優先度 → 渡された順（安定）', () => {
    const ctx = { priorityByIssue: { 10: 'P1', 30: 'P0' }, parentByIssue: { 21: 10 } };
    const out = s.orderByPriority([{ issue: 20 }, { issue: 21 }, { issue: 10 }, { issue: 30 }, { issue: 40 }], ctx);
    assert.deepEqual(out.map((c) => c.issue), [30, 21, 10, 20, 40]);
    assert.equal(out[1].prioritySource, 'inherited');
});

test('workStage: 直し → PR の続き → 新しく始める', () => {
    assert.equal(s.workStage({ phase: 'address-review' }), 'fix');
    assert.equal(s.workStage({ phase: 'review' }), 'pr');
    assert.equal(s.workStage({ phase: 'verify' }), 'pr');
    assert.equal(s.workStage({ phase: 'implement', pr: 12 }), 'pr');
    assert.equal(s.workStage({ phase: 'implement' }), 'new');
    assert.equal(s.workStage({ phase: 'triage' }), 'new');
    assert.equal(s.workStage({}), 'new');
});

test('orderByPriority: 同じ P1 なら address-review を implement より先に（2026-11-26 の #2466 / #2471）', () => {
    const ctx = { priorityByIssue: { 2471: 'P1', 2466: 'P1' } };
    const out = s.orderByPriority([
        { issue: 2471, phase: 'implement' },
        { issue: 2466, phase: 'address-review', pr: 2468 },
    ], ctx);
    assert.deepEqual(out.map((c) => c.issue), [2466, 2471]);
    assert.equal(out[0].stage, 'fix');
    assert.equal(out[1].stage, 'new');
});

test('orderByPriority: 優先度が最優先（P0 の implement は P1 の address-review より先）', () => {
    const ctx = { priorityByIssue: { 1: 'P0', 2: 'P1', 3: 'P1', 4: 'P1' } };
    const out = s.orderByPriority([
        { issue: 4, phase: 'triage' },
        { issue: 3, phase: 'verify' },
        { issue: 2, phase: 'address-review' },
        { issue: 1, phase: 'implement' },
    ], ctx);
    assert.deepEqual(out.map((c) => c.issue), [1, 2, 3, 4]);
});

test('orderByPriority: 同じ優先度・同じ段は渡された順のまま', () => {
    const out = s.orderByPriority([
        { issue: 5, phase: 'implement' },
        { issue: 6, phase: 'review' },
        { issue: 7, phase: 'triage' },
        { issue: 8, phase: 'verify' },
    ], {});
    assert.deepEqual(out.map((c) => c.issue), [6, 8, 5, 7]);
});

test('describeOrder: 同じ優先度で段が分かれたときだけ理由を出す', () => {
    const ordered = s.orderByPriority([
        { issue: 2471, phase: 'implement' },
        { issue: 2466, phase: 'address-review' },
        { issue: 9, phase: 'implement' },
    ], { priorityByIssue: { 2471: 'P1', 2466: 'P1', 9: 'P2' } });
    assert.equal(s.describeOrder(ordered), '同じ P1 で、直しを先に');
    const three = s.orderByPriority([
        { issue: 1, phase: 'implement' }, { issue: 2, phase: 'review' }, { issue: 3, phase: 'address-review' },
    ], {});
    assert.equal(s.describeOrder(three), '同じ P2 で、直し → PR の続きを先に');
    assert.equal(s.describeOrder(s.orderByPriority([{ issue: 1, phase: 'implement' }], {})), '');
    assert.equal(s.describeOrder([]), '');
});

// ---- 優先度を変えたあと、読み直さずに見た目を変える（#3025） ----
const own = (p) => ({ priority: p, source: 'own', from: null });
const boardItems = () => [
    { issue: 10, kind: 'EPIC', priority: 'P2', effectivePriority: own('P2') },
    { issue: 11, parent: { number: 10 }, priority: null, effectivePriority: { priority: 'P2', source: 'inherited', from: 10 } },
    { issue: 12, parent: { number: 11 }, priority: null, effectivePriority: { priority: 'P2', source: 'inherited', from: 10 } },
    { issue: 13, parent: { number: 10 }, priority: 'P3', effectivePriority: own('P3') },
    { issue: 14, priority: null, effectivePriority: { priority: 'P2', source: 'inherited', from: 10 } },
    { issue: 20, priority: null, effectivePriority: { priority: 'P2', source: 'default', from: null } },
];

test('withPriorityChange: 自分の値・継いでいる sub-issue の帯を変え、元の配列は変えない（#3025）', () => {
    const items = boardItems();
    const out = s.withPriorityChange(items, 10, 'P0');
    const by = Object.fromEntries(out.map((x) => [x.issue, x]));
    assert.deepEqual([by[10].priority, by[10].effectivePriority], ['P0', own('P0')]);
    // 子・孫（自分の値が無い）は EPIC から継ぐ
    assert.deepEqual(by[11].effectivePriority, { priority: 'P0', source: 'inherited', from: 10 });
    assert.deepEqual(by[12].effectivePriority, { priority: 'P0', source: 'inherited', from: 10 });
    // 自分の値がある子は変えない
    assert.deepEqual(by[13].effectivePriority, own('P3'));
    // 親がボードに無くても、継いだ元が同じなら変える
    assert.deepEqual(by[14].effectivePriority, { priority: 'P0', source: 'inherited', from: 10 });
    assert.deepEqual(by[20].effectivePriority, { priority: 'P2', source: 'default', from: null });
    assert.equal(items[0].priority, 'P2');
    assert.equal(items[1].effectivePriority.priority, 'P2');
});

test('withPriorityChange: 既定だった子は、親に値が付いたら継ぐ。不正な値・無い Issue はそのまま（#3025）', () => {
    const items = [
        { issue: 1, priority: null, effectivePriority: { priority: 'P2', source: 'default', from: null } },
        { issue: 2, parent: { number: 1 }, priority: null, effectivePriority: { priority: 'P2', source: 'default', from: null } },
    ];
    const out = s.withPriorityChange(items, 1, 'p1');
    assert.deepEqual(out[1].effectivePriority, { priority: 'P1', source: 'inherited', from: 1 });
    assert.equal(out[0].priority, 'P1');
    assert.deepEqual(s.withPriorityChange(items, 1, 'P9'), items);
    assert.deepEqual(s.withPriorityChange(items, 99, 'P0'), items);
});

test('settlePriorityPending: ボードが追いつくまで見た目を保ち、追いついたら保留を外す（#3025）', () => {
    const stale = boardItems();
    const r1 = s.settlePriorityPending({ 10: 'P0' }, stale);
    assert.deepEqual(r1.pending, { 10: 'P0' });
    assert.equal(r1.items.find((x) => x.issue === 11).effectivePriority.priority, 'P0');
    const fresh = s.withPriorityChange(stale, 10, 'P0');
    const r2 = s.settlePriorityPending({ 10: 'P0' }, fresh);
    assert.deepEqual(r2.pending, {});
    assert.deepEqual(r2.items, fresh);
    // ボードから消えた Issue の保留も外す
    assert.deepEqual(s.settlePriorityPending({ 99: 'P1' }, stale).pending, {});
});

test('優先度の見た目の関数はモニターへ埋め込めるよう自己完結（#3025）', () => {
    for (const fn of s.PRIORITY_CLIENT_FNS) {
        // eslint-disable-next-line no-new-func
        const f = new Function(s.PRIORITY_CLIENT_FNS.map(String).join('\n') + `\nreturn ${fn.name};`)();
        assert.equal(typeof f, 'function');
    }
    const f = new Function(s.PRIORITY_CLIENT_FNS.map(String).join('\n') + '\nreturn settlePriorityPending;')();
    assert.equal(f({ 10: 'P0' }, boardItems()).items[0].priority, 'P0');
});
