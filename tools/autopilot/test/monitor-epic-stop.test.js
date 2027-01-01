'use strict';
/** monitor-epic-stop.test.js — 止まった EPIC と、始める返事を待つ EPIC を、作業机・流れ・表でそろって人間の番に出す（#6067）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { boardTurns } = require('../src/monitor-board');
const { inboxModel } = require('../src/monitor-inbox');
const { flowModel } = require('../src/monitor-flow');
const { deskModel } = require('../src/monitor-desk');
const { forYouModel } = require('../src/human-action');
const { boardNeeds } = require('../src/aside');
const { designBlocks } = require('../src/epic-design-gate');
const { selectReleaseCheckEntries } = require('../src/release-check');
const { humanWaitRows, phaseForItem, planDelegate } = require('../src/phases');

const TODAY = '2027-01-01';
const PAGE = 'https://x.test/confirm';
const TRACK = '🧭 tracking';
const STOP = '止まった。理由はコメントにある';
const DONE = { total: 8, completed: 8 };
const LEFT = { total: 8, completed: 3 };
const E = (issue, o = {}) => ({ issue, itemId: `i${issue}`, title: `題 ${issue}`, kind: 'EPIC', status: 'Blocked', aiStatus: 'Release Check', tracker: true, agreed: true,
    hitl: true, hitlLabel: true, labels: [TRACK, '🙋 HITL'], prs: [], subIssues: DONE, ...o });
const fresh = (issue, o = {}) => E(issue, { status: 'Sprint Backlog', aiStatus: null, labels: ['🙋 HITL'], subIssues: { total: 0, completed: 0 }, ...o });
const kid = (issue, parent, o = {}) => ({ issue, title: `子 ${issue}`, kind: 'Issue', status: 'Sprint Backlog', aiStatus: null, hitl: false, hitlLabel: false,
    parent: { number: parent }, labels: [], prs: [], ...o });

function show(items, o = {}) {
    const blocks = designBlocks(items);
    const its = items.map((it) => ({ ...it, designBlock: blocks[it.issue] || null }));
    const board = { items: its, running: (o.running || []).map((issue) => ({ issue })), humanWait: humanWaitRows(its, { running: o.running || [] }),
        monitorQuestions: [], designOrder: { numbers: [] } };
    const desk = deskModel({ board, inbox: inboxModel(board, null), forYou: forYouModel(board, {}), today: TODAY });
    const flow = flowModel({ board, desk, today: TODAY });
    return { board, desk, turns: boardTurns({ board, desk, today: TODAY }),
        row: (n) => [desk.next].concat(desk.after).find((r) => r && r.issue === n),
        card: (n) => flow.stages.flatMap((s) => s.on.concat(s.wait)).find((c) => c.issue === n) };
}

const STOPPED = [
    ['Release Check・確認ページあり', E(1, { releasePageUrl: PAGE })],
    ['Release Check・確認ページなし', E(1)],
    ['Release Check・全部 OK のあと', E(1, { releasePageUrl: PAGE, releaseMerge: { pr: 9, round: 2 } })],
    ['Awaiting Continuation', E(1, { aiStatus: 'Awaiting Continuation' })],
    ['EPIC Decomposed・子が残る', E(1, { aiStatus: 'EPIC Decomposed', subIssues: LEFT })],
    ['EPIC Decomposed・子は全部済み', E(1, { aiStatus: 'EPIC Decomposed' })],
    ['分解の途中', E(1, { aiStatus: 'Decomposing', subIssues: LEFT })],
];
for (const [name, it] of STOPPED) {
    test(`止まった EPIC（${name}）は、作業机・流れ・表で「止まった」`, () => {
        const m = show([it]);
        const row = m.row(1);
        assert.ok(row, '作業机に出る');
        assert.deepStrictEqual([row.now, row.button, row.w.act, row.w.secondary, m.desk.count], [STOP, 'Issue を見る', 'open', undefined, 1]);
        assert.deepStrictEqual([m.card(1).who, m.card(1).now], ['human', STOP]);
        assert.deepStrictEqual([m.turns[1].key, m.turns[1].now, m.turns[1].human], ['stop', STOP, true]);
    });

    test(`止まった EPIC（${name}）は、説明のとおりにすると AI が動き出す`, () => {
        const { happens } = show([it]).row(1).w;
        const set = (re) => (happens.match(re) || [])[1];
        const next = { ...it, status: set(/Status を (In Progress|Sprint Backlog)/), aiStatus: set(/AI Status を (EPIC Decomposed)/) || it.aiStatus,
            hitl: false, hitlLabel: false, labels: [TRACK] };
        assert.ok(next.status, happens);
        assert.match(happens, /🙋 を外す/);
        // 子が残るものは、EPIC 自身ではなく残りの子が進み、済んだところで daemon がリリース確認へ入れる
        if (next.aiStatus === 'EPIC Decomposed') {
            if (it.subIssues === LEFT) assert.match(happens, /残りの子/);
            const entry = selectReleaseCheckEntries([{ ...next, subIssues: DONE }], {});
            assert.strictEqual(entry.length, 1);
            next.aiStatus = entry[0].intents[0].value;
        }
        assert.strictEqual(phaseForItem(next), 'release-check');
    });
}

test('🧭 が付いたまま子の無い EPIC が止まったら、説明のとおりにすると分解から始まる', () => {
    const it = fresh(1, { status: 'Blocked', aiStatus: 'Decomposing', labels: [TRACK, '🙋 HITL'] });
    const row = show([it]).row(1);
    assert.strictEqual(row.now, STOP);
    assert.match(row.w.happens, /Status を Sprint Backlog に.*🧭 tracking と 🙋 を外す/);
    assert.strictEqual(phaseForItem({ ...it, status: 'Sprint Backlog', hitl: false, hitlLabel: false, labels: [] }), 'decompose');
});

test('止まっていても、AI が動いている印か worker があれば AI の番', () => {
    for (const [, it] of STOPPED) {
        for (const state of ['checking', 'fixing', 'designing', 'reading']) {
            const m = show([{ ...it, turn: { state, at: 1, stale: false } }]);
            assert.deepStrictEqual([m.row(1), m.card(1).who, m.turns[1].key], [undefined, 'ai', 'ai'], `${it.aiStatus} ${state}`);
        }
        const w = show([it], { running: [1] });
        assert.deepStrictEqual([w.row(1), w.card(1).who], [undefined, 'ai']);
    }
});

test('マージ済みで開いたままの EPIC は、止まっていても閉じられる', () => {
    assert.strictEqual(show([E(1, { epicCloseOffer: { pr: 9 } })]).row(1).w.act, 'close-epic');
});

test('「いまはやらない」に外した確認のあとで止まったら、別の用として出し直す', () => {
    const needs = (it) => boardNeeds(show([it]).board, { marksRead: true })[1];
    const before = needs(E(1, { status: 'In Progress', releasePageUrl: PAGE }));
    assert.deepStrictEqual(needs(E(1, { releasePageUrl: PAGE })), ['blocked']);
    assert.ok(!before.includes('blocked'));
});

test('🙋 の付いた Sprint Backlog の EPIC は「始めてよいかの返事待ち」。押すと分解が始まる', () => {
    const it = fresh(1);
    const m = show([it]);
    const row = m.row(1);
    assert.deepStrictEqual([row.tag.label, row.now, row.button, row.w.act, row.w.targets], ['返事', '始めてよいかの返事待ち', '分解を始めてもらう', 'delegate', [1]]);
    assert.match(row.w.happens, /sub-issue に分け/);
    assert.deepStrictEqual([m.card(1).who, m.card(1).now, m.turns[1].key, m.turns[1].now, m.desk.count], ['human', row.now, 'human', row.now, 1]);
    assert.strictEqual(planDelegate(it).nextPhase, 'decompose');
});

test('🙋 の無い Sprint Backlog・Backlog・設計がまだの EPIC の出方は変わらない', () => {
    const off = { hitl: false, hitlLabel: false, labels: [] };
    const m = show([fresh(1, off), fresh(2, { status: 'Backlog' }), fresh(3, { agreed: false })]);
    assert.deepStrictEqual([1, 2, 3].map((n) => [m.card(n).who, m.card(n).now]),
        [['ai', 'AI が始める順番を待っています'], ['wait', 'まだ始めていません'], ['wait', '設計の順番待ち（ビューに無い）']]);
    assert.strictEqual(m.desk.count, 0);
});

test('見張り: 🙋 の付いた開いている EPIC で、「AI の番」と出すのに AI が動けないものは 0 件', () => {
    const statuses = [null, 'New Item', 'Backlog', 'Sprint Backlog', 'In Progress', 'Blocked', 'Review', 'DoD', 'Icebox'];
    const ais = [null, 'Triaging', 'Understanding', 'Discussing', 'Decomposing', 'EPIC Decomposed', 'Implementing', 'Self-Reviewing', 'Addressing Comments',
        'Verifying', 'Resolving Conflict', 'Awaiting Continuation', 'Release Check'];
    const shapes = [
        ['分解前', () => [fresh(1)]],
        ['分解前・🧭', () => [fresh(1, { labels: [TRACK, '🙋 HITL'] })]],
        ['子が残る', () => [E(1, { subIssues: LEFT }), kid(2, 1)]],
        ['子が残る・🧭 がまだ無い', () => [E(1, { subIssues: LEFT, labels: ['🙋 HITL'] }), kid(2, 1)]],
        ['子は全部済み', () => [E(1)]],
        ['親の設計がまだ', () => [fresh(1, { parent: { number: 9 } }), E(9, { agreed: false, subIssues: LEFT })]],
    ];
    const bad = [];
    let seen = 0;
    for (const [name, make] of shapes) {
        for (const status of statuses) {
            for (const aiStatus of ais) {
                for (const agreed of [true, false, null]) {
                    const items = make();
                    Object.assign(items[0], { status, aiStatus, agreed });
                    const m = show(items);
                    seen++;
                    if (m.card(1).who !== 'ai' && m.turns[1].key !== 'ai') continue;
                    // 子を作っているあいだの EPIC は、子が AI の番で、済めば daemon がリリース確認へ入れられるときだけ
                    // （本文を読めていないあいだは、子の数も分からないので、この状態なら進んでいるとみなす）
                    const building = status === 'In Progress' && aiStatus === 'EPIC Decomposed' && (agreed === null || (name.startsWith('子が残る') && phaseForItem(items[1])));
                    if (!phaseForItem(items[0]) && !building) bad.push(`${name}: ${status} / ${aiStatus} / 合意 ${agreed}`);
                }
            }
        }
    }
    assert.strictEqual(seen, shapes.length * statuses.length * ais.length * 3);
    assert.deepStrictEqual(bad, []);
});

test('設計がまだの EPIC が子の無いまま止まったら、合意の行を書いてから始めるよう案内する', () => {
    for (const aiStatus of ['Decomposing', 'EPIC Decomposed']) {
        const { happens } = show([fresh(1, { status: 'Blocked', aiStatus, agreed: false, labels: [TRACK, '🙋 HITL'] })]).row(1).w;
        assert.match(happens, /「合意:」の行を書いてから.*Sprint Backlog/, aiStatus);
        assert.doesNotMatch(happens, /残りの子/, aiStatus);
    }
});

test('分解の途中で止まった EPIC に子があれば、子がそろっているかを先に確かめてもらう', () => {
    assert.match(show([E(1, { aiStatus: 'Decomposing', subIssues: LEFT })]).row(1).w.happens, /子がそろっているか.*足りなければ/);
    assert.doesNotMatch(show([E(1, { aiStatus: 'EPIC Decomposed', subIssues: LEFT })]).row(1).w.happens, /足りなければ/);
});

test('子が全部済んでも daemon がリリース確認へ入れられない状態では、動き出す手順を出す', () => {
    const row = show([E(1, { status: 'Sprint Backlog', aiStatus: null })]).row(1);
    assert.deepStrictEqual([row.button, row.now], ['Issue を見る', 'Sprint Backlog / AI Status 空 のままでは、AI が先へ進めない']);
    assert.match(row.w.happens, /In Progress に、AI Status を EPIC Decomposed にして/);
    assert.strictEqual(show([E(1, { status: 'In Progress', aiStatus: 'EPIC Decomposed' })]).row(1).button, 'プレビューで確かめる');
});
