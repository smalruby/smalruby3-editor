'use strict';
/** monitor-epic-stop.test.js — 止まった EPIC と、始める返事を待つ EPIC を、作業机・流れ・表でそろって人間の番に出す（#6067）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const { boardTurns } = require('../src/monitor-board');
const { inboxModel } = require('../src/monitor-inbox');
const { flowModel } = require('../src/monitor-flow');
const { deskAiCount, deskModel } = require('../src/monitor-desk');
const { forYouModel, restartSteps } = require('../src/human-action');
const { boardNeeds } = require('../src/aside');
const { designBlocks } = require('../src/epic-design-gate');
const { selectReleaseCheckEntries } = require('../src/release-check');
const { attachTurn } = require('../src/epic-turn-http');
const { answerTurn } = require('../src/release-turn');
const { humanWaitRows, isStuckCandidate, phaseForItem, planDelegate, selectStalledInFlightItems } = require('../src/phases');

const TODAY = '2027-01-01';
const PAGE = 'https://x.test/confirm';
const TRACK = '🧭 tracking';
const STOP = '止まった。理由はコメントにある';
const STAY = '止まったまま。🙋 を外すだけでは動かない';
const OFF = { hitl: false, hitlLabel: false, labels: [TRACK] };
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
    const board = { items: its, running: (o.running || []).map((issue) => ({ issue })), humanWait: humanWaitRows(its, { running: o.running || [], questionIssues: (o.questions || []).map((q) => q.issue) }),
        monitorQuestions: o.questions || [], designOrder: { numbers: [] } };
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
    ['Awaiting Continuation・子が残る（分解の途中の区切り）', E(1, { aiStatus: 'Awaiting Continuation', subIssues: LEFT })],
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

test('分解の途中で止まった EPIC（🧭 なし）は、子があっても、説明のとおり 🙋 を外すと分解をやり直す（#6308）', () => {
    for (const aiStatus of ['Decomposing', 'Awaiting Continuation']) for (const subIssues of [LEFT, DONE, { total: 0, completed: 0 }]) {
        const it = fresh(1, { status: 'Blocked', aiStatus, subIssues });
        const m = show([it]);
        const row = m.row(1);
        assert.deepStrictEqual([row.now, row.button, row.w.act, m.card(1).who, m.turns[1].key], [STOP, 'Issue を見る', 'open', 'human', 'stop'], aiStatus);
        assert.strictEqual(row.w.happens, `Issue を開く。${restartSteps(it)}`);
        assert.match(row.w.happens, /🙋 を外す。AI が分解をやり直す/);
        assert.doesNotMatch(row.w.happens, /Status を|リリース確認/);
        const off = { ...it, hitl: false, hitlLabel: false, labels: [] };
        assert.strictEqual(phaseForItem(off), 'decompose');
        // 🙋 を外したら AI の番
        assert.strictEqual(show([off]).row(1), undefined);
        assert.strictEqual(show([off]).card(1).who, 'ai');
    }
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

for (const hitl of [true, false]) test(`見張り: 🙋 ${hitl ? 'の付いた' : 'の無い'}開いている EPIC で、「AI の番」と出すのに AI が動けないものは 0 件`, () => {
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
                    if (!hitl) Object.assign(items[0], { hitl, hitlLabel: hitl, labels: items[0].labels.filter((l) => l === TRACK) });
                    const m = show(items);
                    seen++;
                    if (m.card(1).who !== 'ai' && m.turns[1].key !== 'ai') continue;
                    // 子を作っているあいだの EPIC は、子が AI の番で、済めば daemon がリリース確認へ入れられるときだけ
                    // （本文を読めていないあいだは、子の数も分からないので、この状態なら進んでいるとみなす）
                    const building = status === 'In Progress' && aiStatus === 'EPIC Decomposed' && (agreed === null || (name.startsWith('子が残る') && phaseForItem(items[1])));
                    // 🙋 が無いとき: セッションの AI が進めている形（In Progress・AI Status 空）、daemon が止まったと見て動かすもの、
                    // 子が進んでいるあいだ、子の数をまだ読めていないあいだは、AI の番でよい
                    const moving = !hitl && ((status === 'In Progress' && !aiStatus) || isStuckCandidate(items[0]) || selectStalledInFlightItems([items[0]]).length
                        || selectReleaseCheckEntries(items, {}).length || (items[1] && phaseForItem(items[1]))
                        || (agreed === null && !items[0].subIssues.total));
                    if (!phaseForItem(items[0]) && !building && !moving) bad.push(`${name}: ${status} / ${aiStatus} / 合意 ${agreed}`);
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

for (const [name, it] of STOPPED) {
    test(`止まった EPIC（${name}）は、🙋 だけを外しても人間の番のまま。説明のとおりにすると動き出す`, () => {
        const m = show([{ ...it, ...OFF, releaseMerge: null }]);
        const row = m.row(1);
        assert.ok(row, '作業机に出る');
        assert.deepStrictEqual([row.now, row.button, m.desk.count], [STAY, 'Issue を見る', 1]);
        assert.deepStrictEqual([m.card(1).who, m.card(1).now], ['human', STAY]);
        assert.deepStrictEqual([m.turns[1].key, m.turns[1].now, m.turns[1].human], ['stop', STAY, true]);
        assert.strictEqual(deskAiCount(m.board.items).epics, 0, 'AI が進めている数に入れない');
        // もう外した 🙋 を、外すようには言わない
        assert.doesNotMatch(row.w.happens, /🙋/);
        const set = (re) => (row.w.happens.match(re) || [])[1];
        const next = { ...it, ...OFF, status: set(/Status を (In Progress|Sprint Backlog)/), aiStatus: set(/AI Status を (EPIC Decomposed)/) || it.aiStatus, subIssues: DONE };
        if (next.aiStatus === 'EPIC Decomposed') next.aiStatus = selectReleaseCheckEntries([next], {})[0].intents[0].value;
        assert.strictEqual(phaseForItem(next), 'release-check');
    });
}

test('🙋 の無い止まった EPIC でも、AI の印・worker・ホスト・質問・マージ済みの出方は変わらない', () => {
    const it = E(1, OFF);
    for (const state of ['checking', 'fixing']) assert.strictEqual(show([{ ...it, turn: { state, at: 1, stale: false } }]).card(1).who, 'ai', state);
    assert.deepStrictEqual([show([it], { running: [1] }).row(1), show([it], { running: [1] }).card(1).who], [undefined, 'ai']);
    const host = { kind: 'outside', state: 'working', at: 1, movedAt: 1, findings: [] };
    const h = show([{ ...it, labels: [TRACK, '🖥 ホストで続ける'], host }]);
    assert.deepStrictEqual([h.row(1), h.card(1).now], [undefined, 'ホストで進めています']);
    assert.strictEqual(show([{ ...it, epicCloseOffer: { pr: 9 } }]).row(1).w.act, 'close-epic');
    const q = show([it], { questions: [{ issue: 1, status: 'open', questions: [{ id: 'q1', options: [] }] }] });
    assert.deepStrictEqual([q.row(1).type, q.desk.count], ['question', 1]);
});

test('🙋 を外すと動くもの（EPIC でない Issue・分ける前の EPIC）は、止まったままと出さない', () => {
    const issue = { ...kid(1, null), parent: null, status: 'Blocked' };
    assert.strictEqual(show([issue]).desk.count, 0);
    const epic = fresh(1, { status: 'Blocked', hitl: false, hitlLabel: false, labels: [] });
    assert.strictEqual(show([epic]).desk.count, 0);
    for (const it of [issue, epic]) assert.ok(phaseForItem(it));
});

test('🙋 の無い EPIC で、子が全部済んでもリリース確認へ入れない Status のものは、人間の番', () => {
    for (const status of ['Sprint Backlog', 'Review', 'DoD']) {
        const m = show([E(1, { ...OFF, status, aiStatus: null })]);
        const row = m.row(1);
        assert.ok(row, status);
        assert.deepStrictEqual([row.now, m.card(1).who, m.turns[1].key, m.desk.count], [`${status} / AI Status 空 のままでは、AI が先へ進めない`, 'human', 'human', 1]);
        assert.match(row.w.happens, /In Progress に、AI Status を EPIC Decomposed にする。AI がリリース確認を始める/);
    }
    // セッションの AI が進めている形と、daemon がリリース確認へ入れるもの・始めていないものは、いままでどおり
    for (const o of [{ status: 'In Progress', aiStatus: null }, { status: 'In Progress', aiStatus: 'EPIC Decomposed' }, { status: 'Backlog' }, { status: 'Icebox' }]) {
        assert.strictEqual(show([E(1, { ...OFF, ...o })]).desk.count, 0, JSON.stringify(o));
    }
});

test('「いまはやらない」の用は、🙋 を外しても変わらない', () => {
    for (const status of ['Blocked', 'Sprint Backlog', 'Review', 'DoD']) {
        for (const aiStatus of [null, 'EPIC Decomposed', 'Release Check', 'Awaiting Continuation']) {
            for (const mergeable of ['MERGEABLE', 'CONFLICTING']) {
                const it = E(1, { status, aiStatus, prs: [{ number: 5, state: 'OPEN', mergeable }], releaseMerge: { pr: 5, round: 1 } });
                // 全部 OK の材料と渡した答えは、🙋 の有無で daemon が載せ分ける
                const off = { ...it, ...OFF, releaseMerge: null, releaseHandover: aiStatus === 'Release Check' ? { at: 1 } : null };
                const needs = (x) => boardNeeds(show([x]).board, { marksRead: true })[1];
                assert.ok(needs(it).length, `${status} / ${aiStatus}`);
                assert.deepStrictEqual(needs(off), needs(it), `${status} / ${aiStatus} / ${mergeable}`);
                assert.ok(show([off]).row(1), `${status} / ${aiStatus} の行`);
            }
        }
    }
});

test('設計中・答えを読んでいる印は、子が残るあいだは AI の番、受け入れ確認の段では止まったことを先に出す', () => {
    const at = Date.parse('2027-01-01T00:00:00Z');
    const cfg = { now: () => at + 60_000, settings: {} };
    for (const state of ['designing', 'reading']) {
        for (const [hitl, now] of [[{}, STOP], [OFF, STAY]]) {
            const board = (o) => {
                const it = E(1, { ...o, ...hitl });
                attachTurn(it, { state, at, fixedAt: null, pr: null, url: null, note: null }, cfg, {}, null);
                return show([it]);
            };
            assert.strictEqual(board({ aiStatus: 'EPIC Decomposed', subIssues: LEFT }).card(1).who, 'ai', state);
            for (const o of [{}, { aiStatus: 'EPIC Decomposed' }]) assert.deepStrictEqual([board(o).card(1).who, board(o).row(1).now], ['human', now], state);
        }
    }
});

test('いまの一文が、Status と AI Status の名前だけの行は無い', () => {
    const bad = [];
    for (const kind of ['EPIC', 'Issue']) {
        for (const status of ['New Item', 'Backlog', 'Sprint Backlog', 'In Progress', 'Blocked', 'Review', 'DoD']) {
            for (const aiStatus of [null, 'Triaging', 'Decomposing', 'Implementing', 'EPIC Decomposed', 'Release Check', 'Awaiting Continuation']) {
                for (const labels of [['🙋 HITL'], [TRACK, '🙋 HITL']]) {
                    const row = show([fresh(1, { kind, tracker: kind === 'EPIC', status, aiStatus, labels })]).row(1);
                    if (row && /^[A-Za-z /]*$/.test(row.now)) bad.push(`${kind} ${status} / ${aiStatus}: ${row.now}`);
                }
            }
        }
    }
    assert.deepStrictEqual(bad, []);
    assert.strictEqual(show([fresh(1, { status: 'In Progress' })]).row(1).now, 'AI が止まっている。何を待っているかは Issue にある（In Progress）');
});

test('ツールチップの手順は、止まったときのコメントに書く手順（restartSteps）と同じ', () => {
    for (const [name, it] of STOPPED) assert.strictEqual(show([it]).row(1).w.happens, `Issue を開く。${restartSteps(it)}`, name);
});

test('Status × AI Status × 🙋 のどれでも、作業机・流れ・表・確認の画面で、だれの番かが合う（#6089）', () => {
    const WHO = { human: 'human', ai: 'ai', wait: 'idle' };
    const bad = [];
    for (const status of ['New Item', 'Backlog', 'Icebox', 'Sprint Backlog', 'In Progress', 'Blocked', 'Review', 'DoD']) {
        for (const aiStatus of ['Release Check', 'EPIC Decomposed']) for (const subIssues of [DONE, LEFT]) for (const hitl of [{}, OFF]) {
            const off = Boolean(hitl.labels);
            // 渡した答え・返事の残りは 🙋 の無いときだけ、全部 OK の記録は 🙋 のあるときだけ載る
            const more = off ? [{}, ...(aiStatus === 'Release Check' ? [{ releaseHandover: { at: 1 } }, { releaseHandover: { at: 1, plan: true } }, { releaseHandover: { at: 1, stale: true } }, { releaseHandover: { at: 1, plan: true, stale: true } }] : []),
                { releaseReply: { round: 1, left: ['R1'], fix: [], stale: false } }, { releaseReply: { round: 1, left: ['R1'], fix: [], stale: true } }]
                : [{ releasePageUrl: PAGE }, ...(aiStatus === 'Release Check' ? [{ releasePageUrl: PAGE, releaseMerge: { pr: 9, round: 1 } }] : [])];
            for (const o of more) {
                // 子の残る EPIC は、ふつうは作る段。確認の画面を持つのは、確認のあとに直しの子ができたもの
                const it = E(1, { status, aiStatus, subIssues, ...hitl, ...o });
                const m = show([it]);
                const card = m.card(1);
                const turn = answerTurn(m.board.items[0], {});
                const row = Boolean(m.row(1));
                const name = [status, aiStatus, subIssues.completed, off ? 'なし' : '🙋', JSON.stringify(o)].join(' / ');
                if (WHO[card.who] !== turn.tone || row !== (card.who === 'human') || m.turns[1].human !== row) bad.push(`${name}: 流れ ${card.who} ${card.now}・画面 ${turn.tone} ${turn.key}・行 ${row}・表 ${m.turns[1].human}`);
                if (turn.open && phaseForItem({ ...it, ...OFF }) !== 'release-check') bad.push(`${name}: 答えても AI が動かない`);
                if (row && m.row(1).w.act === 'review' && !turn.open) bad.push(`${name}: ［確かめる］を押しても答えられない`);
            }
        }
    }
    assert.deepStrictEqual(bad, []);
});

test('In Progress でない Status で答えを待っているものは、🙋 を残したまま Status だけを戻してもらう（#6089）', () => {
    // 🙋 まで外すと AI が観点をまとめ直し、「よい」と答え終えた確認もやり直しになる
    for (const status of ['Backlog', 'Review', 'DoD']) for (const releaseMerge of [null, { pr: 9, round: 1 }]) {
        const { happens } = show([E(1, { status, releasePageUrl: PAGE, releaseMerge })]).row(1).w;
        assert.match(happens, /Status を In Progress に戻す。🙋 は外さない/, status);
        assert.doesNotMatch(happens, /🙋 を外す/, status);
        assert.ok(['human', 'approve'].includes(answerTurn(E(1, { status: 'In Progress', releaseMerge }), {}).key));
    }
});

test('設計の順番を待つ EPIC の確認の画面は、作業机と同じ始め方を出す（#6089）', () => {
    const m = show([E(1, { status: 'Backlog', agreed: false, releasePageUrl: PAGE })]);
    const turn = answerTurn(m.board.items[0], {});
    assert.deepStrictEqual([turn.key, turn.open], ['parked', false]);
    assert.match(turn.note, /設計の順番.*「合意:」の行/);
    assert.doesNotMatch(turn.note, /In Progress/);
});

test('案を考え中・答えを読んでいるの言葉が、流れ・表・確認の画面で同じ（worker が動いてからも・#6089）', () => {
    for (const [h, words] of [[{ at: 1 }, 'AI が答えを読んでいます'], [{ at: 1, plan: true }, 'AI が案を考え中']]) {
        const it = E(1, { ...OFF, status: 'In Progress', releaseHandover: h });
        for (const running of [[], [1]]) {
            const m = show([it], { running });
            assert.deepStrictEqual([m.card(1).now, m.turns[1].now, answerTurn(it, { running: running.length ? 'release-check' : null }).label], [words, words, words]);
        }
        const late = show([{ ...it, releaseHandover: { ...h, stale: true } }]);
        assert.deepStrictEqual([late.card(1).who, late.card(1).now], ['human', late.row(1).now]);
        assert.match(late.row(1).now, /止まっているかもしれません/);
    }
});

test('設計がまだの EPIC に先に付いた子が済んでいても、「topic の確認」の札にしない（#5553）', () => {
    const early = fresh(1, { status: 'Backlog', agreed: false, subIssues: { total: 1, completed: 1 } });
    const label = (it) => inboxModel(show([it]).board, null).waits.find((w) => w.issue === 1).tag.label;
    assert.strictEqual(label(early), label({ ...early, subIssues: { total: 0, completed: 0 } }));
    assert.strictEqual(label({ ...early, labels: [TRACK, '🙋 HITL'] }), 'topic の確認');
});
