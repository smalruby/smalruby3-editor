'use strict';
// SPDX-License-Identifier: MIT
// 小さなタスクのストーリーを変える頼み（#6277・EPIC #6098）: 「EPIC にする」か「別の小さなタスクにする」
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const talkIo = require('../src/talk-io');
const T = require('../src/talk');
const F = require('../src/talk-fix');
const ret = require('../src/epic-return-io');
const write = require('../src/epic-return-write');
const W = require('../src/talk-way');
const { workHold, workState, workDeskRow } = require('../src/monitor-work');
const { talkReady, talkFields } = require('../src/monitor-talk');
const { talkPublic } = require('../src/talk-public');
const { HITL_LABEL, TRACKING_LABEL, healingLabelActions, phaseForItem } = require('../src/phases');
const { humanAction } = require('../src/human-action');

const EPIC_WORDS = /設計に戻|あとの EPIC/;
const STAGE = '✏️ 設計の順番を決める';
const REPLY = { kind: 'request', request: '題名を消す', fits: false, changes: 'うれしいことが変わる', saw: [], unsure: [], found: [], plan: [], outside: [] };

/** 偽の GitHub。列は cols、🙋 は hitl に残す */
function setup({ talk = {}, item = {}, more = [], running = true, body = '人間の原文\n' } = {}) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'small-epic-')) };
    const small = { issue: 10, itemId: 'I10', kind: 'Issue', size: 'S', title: '小', status: 'In Progress', aiStatus: 'Implementing', agreed: null, hitl: false, labels: [], subIssues: { total: 0, completed: 0 }, prs: [{ number: 70, state: 'OPEN' }], ...item };
    const items = [small, { issue: 30, itemId: 'I30', kind: 'EPIC', status: 'Backlog', agreed: false, labels: [] }, ...more];
    const state = { board: { items: items.map((x) => ({ ...x })) }, itemsCache: { items: items.map((x) => ({ ...x })) }, returns: {}, designOrder: { numbers: [30] },
        running: running ? new Map([[10, { phase: 'implement', session: 's' }]]) : new Map(), talkStore: talkIo.createTalkStore({ dir: path.join(env.AUTOPILOT_STATE_DIR, 'talks') }) };
    const base = T.newTalk({ id: 't-1', text: '人間の言葉', issue: 10, purpose: 'work' }, { now: 1, waiting: 0, limits: T.DEFAULT_TALK_LIMITS });
    const t = { ...base, state: 'read', readAt: 2, reply: REPLY };
    state.talkStore.put({ ...t, fix: F.newFix(t, 2, T.DEFAULT_TALK_LIMITS), ...talk });
    const gh = { body, revs: [{ body }], down: false, labels: small.hitl ? [HITL_LABEL] : [], cols: {}, calls: [], fail: null };
    const step = (name) => { if (gh.down || gh.fail === name) throw new Error('down'); gh.calls.push(name); };
    const deps = {
        // 止めた worker は、少し待つと終わる
        wait: async () => { if (gh.stuck) return; state.running.delete(10); }, readToken: async () => 'r', botToken: async () => 'b',
        getIssueMeta: async () => { if (gh.down) throw new Error('down'); return { body: gh.body, state: 'OPEN', labels: gh.labels }; },
        getIssueAuthorship: async () => ({ author: { login: 'a' }, edits: [] }), resolvePermissions: async () => ({ a: 'admin' }),
        updateIssueBody: async (r, n, b) => { step('body'); gh.body = b; gh.revs.unshift({ body: b }); }, getBodyRevisions: async () => gh.revs,
        setField: async (c, id, f, v) => { assert.equal(state.running.has(10), false, '作業が終わりきる前に列を書かない'); step(f); gh.cols[f] = v; },
        editLabels: async (r, n, k, o) => { step('🙋'); gh.labels = [...new Set([...gh.labels.filter((l) => !(o.remove || []).includes(l)), ...(o.add || [])])]; }, moveItemAfter: async () => { step('last'); },
        check: async () => [], findMade: async () => null, createIssue: async () => assert.fail('Issue を作らない'), addToFollowUpEpic: async () => assert.fail('あとの EPIC を使わない'),
        enroll: async () => assert.fail('並びに入れない'),
    };
    const killed = [];
    const ctx = { state, env, deps, cfg: { repo: 'o/r', now: () => 500, settings: {}, projectId: 'P', fields: { '段階': { options: { [STAGE]: 'x' } } } }, log: () => {}, killSession: (s) => killed.push(s) };
    const get = (id = 't-1') => state.talkStore.get(id);
    const view = (id) => talkIo.talkView(get(id), ctx.cfg, false, state);
    const go = (fn, x = {}) => fn(ctx, { id: 't-1', rev: T.revOf(get()), text: W.wayTexts(get(), state)[fn === W.laterTalk ? 'later' : 'design'], ...x }, deps);
    const row = (n = 10) => state.board.items.find((x) => x.issue === n);
    return { ctx, state, gh, deps, killed, get, view, go, row, goOn: () => W.goOn(ctx, { issue: 10 }, deps) };
}

test('「EPIC にする」を押すと、作業が止まり、同じ Issue が設計を待つ EPIC になる（D17）', async () => {
    const s = setup();
    const shown = W.wayTexts(s.get(), s.state).design;
    assert.doesNotMatch(shown, EPIC_WORDS);
    assert.match(shown, /PR #70/, 'できている所が残ることを書く');
    const r = await s.go(W.returnTalk);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(s.killed, ['s']);
    assert.deepEqual(s.gh.cols, { '段階': STAGE, Status: 'Backlog', Kind: 'EPIC', Size: null, 'AI Status': null });
    assert.deepEqual(s.gh.labels, [HITL_LABEL]);
    assert.ok(s.gh.body.startsWith('人間の原文'));
    for (const line of shown.split('\n').filter((l) => l && !l.startsWith('<!--'))) assert.ok(s.gh.body.includes(line), line);
    assert.doesNotMatch(s.gh.body, /人間の言葉/);
    assert.equal(ret.isReturned(s.state, 10), true);
    assert.deepEqual([s.row().kind, s.row().agreed, s.row().designBlock], ['EPIC', false, 10], '合意するまで始まらない');
});

test('AI の見立てによらず、どの様子の小さなタスクでも「EPIC にする」を選べる（D84）。済んだもの・EPIC の子・定期タスク・フォローアップの EPIC の子には出さない', () => {
    const parent = (kind) => [{ issue: 5, kind, status: 'In Progress', labels: [] }];
    const rows = [
        [{}, {}, [], true],
        [{ reply: { ...REPLY, fits: true, changes: undefined } }, {}, [], true],
        [{ state: 'reading', reply: null, fix: undefined }, {}, [], true],
        ...['Backlog', 'Sprint Backlog', 'Review', 'DoD', 'Blocked', 'Icebox'].map((status) => [{}, { status }, [], true]),
        [{}, { parent: { number: 5 } }, parent('Issue'), true], // 小さなタスクのフォローアップも小さなタスク
        [{}, { parent: { number: 5 } }, parent('EPIC'), false],
        [{}, { parent: { number: 5 } }, [], false], // 親が板に無ければ EPIC とみなす
        [{}, { kind: 'Task' }, [], false],
        [{}, { status: 'Done' }, [], false], [{}, { status: 'Close' }, [], false],
        [{ way: 'later' }, {}, [], false], [{ state: 'stopped' }, {}, [], false],
    ];
    for (const [talk, item, more, want] of rows) {
        const s = setup({ talk, item, more });
        assert.equal(W.waysOf(s.get(), s.state).design, want, JSON.stringify([talk, item]));
    }
});

test('印が残っていても・GitHub に書けなくても止まり、書く分はあとから（D61・D85・D91）', async () => {
    const marked = setup({ talk: { marks: [{ words: '題名', why: 'x', state: 'open' }] } });
    assert.equal((await marked.go(W.returnTalk)).status, 200);
    assert.equal(ret.isReturned(marked.state, 10), true);
    assert.doesNotMatch(marked.gh.body, /設計しなおすこと/);
    const s = setup();
    s.gh.down = true;
    const r = await s.go(W.returnTalk);
    assert.deepEqual([r.status, /止めました/.test(r.body.warn)], [200, true]);
    assert.deepEqual([s.killed, ret.isReturned(s.state, 10)], [['s'], true]);
    s.gh.down = false;
    await write.applyReturns(s.ctx);
    assert.equal(s.gh.cols.Kind, 'EPIC');
});

test('止めた worker が終わりきるまで列を書かない。終わったら、次の巡回が書く', async () => {
    const s = setup();
    s.gh.stuck = true;
    assert.equal((await s.go(W.returnTalk)).status, 200);
    assert.deepEqual(s.gh.cols, {});
    // 止める直前に、worker の結果が入った
    Object.assign(s.row(), { status: 'Review', aiStatus: null });
    s.gh.labels = [HITL_LABEL];
    s.state.running.delete(10);
    await write.applyReturns(s.ctx);
    assert.equal(s.gh.cols.Kind, 'EPIC');
    assert.equal((await s.goOn()).status, 200);
    assert.deepEqual([s.gh.cols.Status, s.gh.labels], ['Review', [HITL_LABEL]], '終わりぎわの様子に戻る');
});

test('「続きから動かす」で、どの様子からでも全部もとに戻る（D93）', async () => {
    const rows = [
        { status: 'In Progress', aiStatus: 'Implementing', hitl: false },
        { status: 'Review', aiStatus: null, hitl: true },
        { status: 'DoD', aiStatus: 'Running DoD', hitl: false },
        { status: 'Backlog', aiStatus: null, hitl: true },
        { status: 'Blocked', aiStatus: null, hitl: true, size: null },
    ];
    for (const item of rows) {
        const s = setup({ item });
        const before = { ...s.row() };
        s.gh.cols = { '段階': null, Status: before.status, Kind: 'Issue', Size: before.size, 'AI Status': before.aiStatus };
        const was = { ...s.gh.cols };
        const labels = s.gh.labels;
        await s.go(W.returnTalk);
        assert.equal((await s.goOn()).status, 200);
        assert.deepEqual(s.gh.cols, was, JSON.stringify(item));
        assert.deepEqual(s.gh.labels, labels);
        for (const k of ['kind', 'size', 'status', 'aiStatus', 'agreed']) assert.equal(s.row()[k] ?? null, before[k] ?? null, k);
        assert.equal(s.row().hitl, before.hitl);
        assert.deepEqual([ret.isReturned(s.state, 10), s.row().designBlock, s.get().result.kind], [false, null, 'undone']);
        assert.match(s.gh.body, /EPIC にするのを取り消しました/);
    }
});

test('書いている途中で取り消しても戻り、人間が GitHub で変えた列は上書きしない', async () => {
    for (const fail of ['段階', 'Status', 'Kind', 'Size', 'AI Status', '🙋']) {
        const s = setup();
        s.gh.fail = fail;
        await s.go(W.returnTalk);
        s.gh.fail = null;
        assert.equal((await s.goOn()).status, 200, fail);
        assert.deepEqual(['kind', 'size', 'status', 'aiStatus'].map((k) => s.row()[k]), ['Issue', 'S', 'In Progress', 'Implementing'], fail);
        assert.deepEqual(s.gh.labels, [], fail);
    }
    const s = setup();
    await s.go(W.returnTalk);
    for (const c of [s.state.board, s.state.itemsCache]) Object.assign(c.items[0], { status: 'Icebox', size: 'L' });
    await s.goOn();
    assert.deepEqual([s.row().status, s.row().size, s.row().kind], ['Icebox', 'L', 'Issue']);
});

test('設計の相談が始まったら取り消せない（D93）。記録が壊れていても、Kind を Issue に戻せば出口がある', async () => {
    const s = setup();
    await s.go(W.returnTalk);
    s.state.designs = { 10: { epic: 10, turn: 'ai' } };
    assert.equal((await s.goOn()).status, 409);
    const b = setup({ running: false });
    b.state.returns = { 10: { epic: 10, state: 'broken' } };
    assert.equal((await b.goOn()).status, 200);
    assert.equal(ret.isReturned(b.state, 10), false);
});

test('合意しなおすと止めが外れ、分けるところから始まる。頼みは終わりになる', async () => {
    const s = setup();
    await s.go(W.returnTalk);
    s.row().agreed = true;
    ret.settleReagreed(s.ctx, s.state.board.items, 400);
    assert.equal(ret.isReturned(s.state, 10), true, '書く前に読んだ板では外さない');
    ret.settleReagreed(s.ctx, s.state.board.items, 600);
    assert.deepEqual([ret.isReturned(s.state, 10), s.get().result.kind, s.row().aiStatus], [false, 'returned', null]);
});

test('まとめがまだ無ければ、止めてから AI に書いてもらう。あとで届いた返事は付けるだけ（D54・D94）', async () => {
    const s = setup({ talk: { reply: { ...REPLY, fits: true, changes: undefined } } });
    await s.go(W.returnTalk);
    assert.deepEqual([s.get().state, s.get().way], ['reading', 'design']);
    assert.equal(F.settleFix({ ...s.get(), fix: { ...s.get().fix, state: 'given', to: 10 } }, { did: 'fixed', text: '直した' }, { issue: 10, now: 600 }).state, 'reading');
});

test('「別の小さなタスクにする」は、作業を止めず、GitHub に書かず、まとめの入った新しいアイデアを開く（D17・D56）', async () => {
    const s = setup();
    const r = await s.go(W.laterTalk);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([s.killed, s.gh.calls, ret.isReturned(s.state, 10)], [[], [], false]);
    const t = s.get(r.body.open);
    assert.deepEqual([t.purpose, t.state, t.picked.kind, t.picked.form], ['idea', 'read', 'small', 'story']);
    assert.match(t.text, /題名を消す[\s\S]*うれしいことが変わる/);
    assert.doesNotMatch(JSON.stringify(t), /人間の言葉/, '人間の言葉は写さない（H11）');
    assert.equal(talkFields(t).find((f) => f.name === 'what').value, '題名を消す');
    assert.equal(talkReady(t).ok, false, '欄がそろうまで作れない');
    assert.equal(talkReady({ ...t, fields: { ...t.fields, who: 'a', when: 'b', joy: 'c' } }).ok, true);
    const { body } = talkPublic(t);
    assert.match(body, /#10 について人間がモニターで頼んだことを、AI がまとめたものです/);
    assert.doesNotMatch(body, /人間がモニターで話した言葉/);
    assert.deepEqual([s.get().state, s.get().result], ['done', { kind: 'small', talk: r.body.open }]);
    assert.equal(workHold([s.get()], 10, []).length, 0, '確かめを待たせない');
    assert.match(workState(s.view()).label, /別の小さなタスク/);
});

test('印は新しいアイデアに引きつぐ（D53）', async () => {
    const s = setup({ talk: { marks: [{ words: '題名', why: 'x', state: 'open' }, { words: '消す', why: 'x', state: 'reworded', to: '外す' }] } });
    const r = await s.go(W.laterTalk);
    assert.equal(r.status, 200);
    const t = s.get(r.body.open);
    assert.equal(talkReady(t).marks, 1);
    assert.doesNotMatch(talkPublic(t).body, /消す/);
});

test('済んだ小さなタスクへの頼みは「別の小さなタスクにする」だけ（D90）。板から外れたものも同じ', async () => {
    const fin = (s) => { s.state.board.items = s.state.board.items.filter((x) => x.issue !== 10); };
    for (const s of [setup({ item: { status: 'Done' } }), (() => { const x = setup(); fin(x); x.state.finished = { items: { 10: { issue: 10, size: 'small' } } }; return x; })(),
        (() => { const x = setup({ talk: { size: 'small' } }); fin(x); return x; })()]) {
        const { ways } = s.view();
        assert.deepEqual([ways.design, ways.later], [false, true]);
        assert.equal((await s.go(W.returnTalk)).status, 409);
        const r = await s.go(W.laterTalk);
        assert.equal(r.status, 200);
        assert.equal(s.get(r.body.open || 'none').purpose, 'idea');
    }
});

test('1 つの頼みで、2 つの道のどちらか 1 つだけ（D55）。続けて押しても新しいアイデアは 1 つ', async () => {
    const s = setup();
    const body = (k) => ({ id: 't-1', rev: T.revOf(s.get()), text: W.wayTexts(s.get(), s.state)[k] });
    const [a, b] = await Promise.all([W.returnTalk(s.ctx, body('design'), s.deps), W.laterTalk(s.ctx, body('later'), s.deps)]);
    assert.deepEqual([a.status, b.status], [200, 409]);
    const x = setup();
    const twice = { id: 't-1', rev: T.revOf(x.get()), text: W.wayTexts(x.get(), x.state).later };
    const got = await Promise.all([W.laterTalk(x.ctx, twice, x.deps), W.laterTalk(x.ctx, twice, x.deps)]);
    assert.deepEqual(got.map((r) => r.status), [200, 409]);
    assert.equal(x.state.talkStore.list().length, 2);
});

test('小さなタスクのフォローアップも一緒に止まり、取り消すと動く', async () => {
    const s = setup({ item: { subIssues: { total: 1, completed: 0 } }, more: [{ issue: 12, itemId: 'I12', kind: 'Issue', status: 'In Progress', labels: [], parent: { number: 10 } }] });
    assert.match(W.wayTexts(s.get(), s.state).design, /フォローアップ/);
    await s.go(W.returnTalk);
    assert.equal(ret.isReturned(s.state, 12), true);
    assert.equal(s.gh.cols['AI Status'], 'EPIC Decomposed', '合意しなおしたあと、確認に入れる値');
    await s.goOn();
    assert.equal(ret.isReturned(s.state, 12), false);
    assert.equal(s.row().aiStatus, 'Implementing');
});

test('小さなタスクの所では、どの様子でも EPIC の言葉が出ない', async () => {
    const s = setup();
    const words = () => { const v = s.view(); return [workState(v).label, (workDeskRow(v) || {}).now, v.ways && v.ways.designText, v.ways && v.ways.laterText, humanAction(s.row(), {}).now].join(' '); };
    assert.doesNotMatch(words(), EPIC_WORDS);
    s.gh.down = true;
    await s.go(W.returnTalk);
    assert.equal(talkIo.placeOf(s.state, 10).returned.small, true);
    assert.doesNotMatch(words(), EPIC_WORDS, '書けていないあいだ');
    assert.match(workState(s.view()).label, /EPIC にしました/);
    const route = F.fixRoute({ issue: 10, reply: REPLY }, { items: s.state.board.items });
    assert.equal(route.to, 'hold');
    assert.doesNotMatch(route.why, EPIC_WORDS);
    assert.doesNotMatch(require('../src/talk-fix-io').mergeCheckHeld(s.state, 10), EPIC_WORDS);
    s.gh.down = false;
    await write.applyReturns(s.ctx);
    assert.doesNotMatch(words() + s.gh.body, EPIC_WORDS, '書けたあと');
    await s.goOn();
    assert.match(workState(s.view()).label, /取り消しました/);
    assert.doesNotMatch(words() + s.gh.body, EPIC_WORDS, '取り消したあと');
});

test('EPIC にしたあとの、ほかの頼みも「別の小さなタスクにする」を選べる', async () => {
    const s = setup();
    s.state.talkStore.put({ ...s.get(), id: 't-2' });
    await s.go(W.returnTalk);
    assert.deepEqual([s.view('t-2').ways.design, s.view('t-2').ways.later, s.view('t-2').small], [false, true, true]);
});

test('板に無い小さなタスクで聞くと、大きさを話と一緒に覚える。EPIC では覚えない', async () => {
    const { askWork } = require('../src/talk-work-io');
    for (const [labels, subTotal, want] of [[['🤖 autopilot'], 0, 'small'], [['🤖 autopilot', '🧭 tracking'], 3, undefined], [['🤖 autopilot'], 2, undefined]]) {
        const s = setup();
        const r = await askWork(s.ctx, { issue: 99, text: 'x', images: [] }, { readToken: async () => 'r', getIssueMeta: async () => ({ body: '', labels, parent: null, subTotal, state: 'CLOSED' }) });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.talk.size, want);
    }
});

test('済んだ小さなタスクへの頼みは、作業机で「別の小さなタスクにするか」を聞く（もう一度頼んでも直らない）', () => {
    const s = setup({ item: { status: 'Done' } });
    s.state.talkStore.put({ ...s.get(), fix: { ...s.get().fix, state: 'waiting', error: '#10 はもう済んでいます' } });
    const row = workDeskRow(s.view());
    assert.deepEqual([row.late, row.ready], [false, true]);
    assert.match(row.now, /もう済んでいます · 別の小さなタスクにするか/);
});

test('別の小さなタスクにした頼みは、見たことになり、「新しい答え」に残らない', async () => {
    const { workUnseen } = require('../src/monitor-work');
    const s = setup();
    await s.go(W.laterTalk);
    assert.equal(workUnseen(s.view()), false);
});

test('画面の確認の途中で EPIC にすると、GitHub に書けないあいだも答えを受けず、撮り直しも始めない。取り消すと続きから答えられる', async () => {
    const { world, ok } = require('./helpers/screen-world');
    const { turnFor } = require('../src/release-draft-io');
    const { watchScreens } = require('../src/screen-check-io');
    const w = world();
    await w.board();
    const page = await w.page(); // 開いたままの画面
    assert.equal(turnFor(w.state, 7).key, 'screen');
    w.facts = { mergeable: 'CONFLICTING' };
    Object.assign(await w.board(), { returned: 7, returnedSmall: true });
    assert.deepEqual([turnFor(w.state, 7).open, turnFor(w.state, 7).code], [false, 'returned']);
    assert.match(turnFor(w.state, 7).note, /EPIC にした/);
    assert.equal((await w.send({ R1: ok, R2: ok }, '', { page })).status, 409);
    await watchScreens(w.ctx, w.deps);
    assert.deepEqual(w.fixes, []);
    w.facts = {};
    Object.assign(await w.board(), { returned: null, returnedSmall: false });
    assert.equal(turnFor(w.state, 7).key, 'screen');
});

test('フォローアップがあれば、どの Status から押しても、分け直さない EPIC になる', () => {
    const { startReturn } = require('../src/epic-return');
    const { smallExtra } = require('../src/small-epic');
    for (const status of ['Backlog', 'Sprint Backlog', 'In Progress', 'Review', 'DoD', 'Blocked']) for (const total of [0, 1]) {
        const item = { issue: 10, kind: 'Issue', status, aiStatus: null, labels: [], subIssues: { total } };
        assert.equal(startReturn({ id: 't' }, item, 1, smallExtra(item)).ai, total ? 'EPIC Decomposed' : null, `${status} ${total}`);
    }
});

test('フォローアップのある小さなタスクに、止めているあいだ巡回が付けた 🧭 は、取り消すと外れる（残ると、二度と動かない）', async () => {
    const s = setup({ item: { status: 'Sprint Backlog', aiStatus: null, subIssues: { total: 1, completed: 0 } } });
    await s.go(W.returnTalk);
    const { add } = healingLabelActions({ ...s.row(), labels: s.gh.labels }, s.gh.labels);
    assert.ok(add.includes(TRACKING_LABEL), '合意しなおしたあと、リリースの確認に入るのに要る');
    s.gh.labels = [...s.gh.labels, TRACKING_LABEL];
    Object.assign(s.row(), { labels: s.gh.labels, tracker: true }); // 板を読み直した
    s.gh.fail = '🙋';
    assert.equal((await s.goOn()).status, 502);
    s.gh.fail = null;
    await write.applyReturns(s.ctx);
    assert.deepEqual([ret.isReturned(s.state, 10), s.gh.labels, s.row().tracker], [false, [], false]);
    assert.equal(phaseForItem(s.row(), {}), 'implement');
    assert.equal(W.smallOf(s.get(), s.state), true, 'また小さなタスクとして扱う');
});

test('小さな PR の CI・コンフリクトの直しを止めても、失敗にしない。取り消すと、同じ版をまた直しに行く（#6276 の M3 と同じ原因）', async () => {
    const { runCiFix } = require('../src/screen-fix-io');
    const { fixScreenPr } = require('../src/daemon');
    const fix = async (byReturn) => {
        const posted = [];
        const state = { running: new Map(), returnStops: new Set() };
        const done = await runCiFix({ issue: 7, pr: 9 }, { repo: 'o/r', now: () => 1 }, state, () => {}, {
            ensureWorktree: async () => '/w', botGitBin: 'g', readToken: async () => 'r', botToken: async () => 'b', deliverCiFailures: async () => '/w/ci.md',
            execFileP: async (bin, args) => ({ stdout: args[0] === 'status' ? '' : 'aaa' }),
            runConflictResolver: async () => { if (byReturn) state.returnStops.add(7); return { ok: false, stopped: true, reason: '人間が止めました' }; },
            postIssueComment: async (r, n, body) => { posted.push(body); },
        });
        return [done, posted.length, state.returnStops.size];
    };
    assert.deepEqual(await fix(true), [null, 0, 0]);
    assert.deepEqual(await fix(false), [false, 1, 0], '人間が止めたものは、これまでどおり');

    const state = { board: { items: [{ issue: 7, labels: [] }] }, history: [], running: new Map(), returns: {}, returnStops: new Set() };
    const conflict = (returned) => fixScreenPr({ issue: 7, pr: 9, kind: 'conflict' }, { now: () => 5 }, state, () => {}, { dispatch: async () => {
        state.returns = returned ? { 7: { epic: 7, from: 'small' } } : {};
        state.history = [{ issue: 7, phase: 'resolve-conflict', startedAt: 5, outcome: 'stopped' }];
    } });
    assert.deepEqual([await conflict(true), await conflict(false)], [null, false]);
    // 前に止めたときの印が残っていても、次の直しの失敗と取り違えない
    state.returns = {};
    state.returnStops.add(7);
    await fixScreenPr({ issue: 7, pr: 9, kind: 'ci' }, { now: () => 5 }, state, () => {}, { checkOutsideText: async () => 'ok', runCiFix: async () => false });
    assert.equal(state.returnStops.size, 0);
});

// ---- 板からも記録からも消えたあと（#6362） ----
const { askWork, sendTalk } = require('../src/talk-work-io');
/** マージせずに閉じた・記録から外れた */
const vanish = (s, n = 10) => { s.state.board.items = s.state.board.items.filter((x) => x.issue !== n); s.state.finished = { items: {} }; };
/** AI が頼みだと読んだ */
const read = (s, id) => { const t = { ...s.get(id), state: 'read', readAt: 3, reply: REPLY }; s.state.talkStore.put({ ...t, fix: F.newFix(t, 3, T.DEFAULT_TALK_LIMITS) }); return id; };
const ask = async (s, issue = 10) => { const r = await askWork(s.ctx, { issue, text: '頼む', images: [] }, s.deps); assert.equal(r.status, 200, JSON.stringify(r.body)); return read(s, r.body.talk.id); };
const send = async (s, issue = 10) => {
    const t = T.newTalk({ id: 't-9', text: '頼む' }, { now: 1, waiting: 0, limits: T.DEFAULT_TALK_LIMITS });
    s.state.talkStore.put({ ...t, state: 'read', readAt: 2, reply: { kind: 'send', targets: [issue] } });
    const r = await sendTalk(s.ctx, { id: 't-9', rev: T.revOf(s.get('t-9')), issue }, s.deps);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return read(s, 't-9');
};
/** 「別の小さなタスクにする」だけが出て、押すと小さなタスクのアイデアが 1 つできる。あとの EPIC・Issue を作ると、偽の GitHub が落とす */
async function onlySeparate(s, id) {
    const v = s.view(id);
    assert.deepEqual([v.small, v.ways.design, v.ways.later], [true, false, true]);
    assert.doesNotMatch([workState(v).label, (workDeskRow(v) || {}).now, v.ways.laterText].join(' '), EPIC_WORDS);
    assert.equal(talkIo.placeOf(s.state, 10).small, true, '窓の下の文も、小さなタスクの言葉');
    const before = s.state.talkStore.list().length;
    const r = await s.go(W.laterTalk, { id, rev: T.revOf(s.get(id)), text: v.ways.laterText });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([s.get(id).result.kind, s.get(r.body.open).picked.kind, s.state.talkStore.list().length], ['small', 'small', before + 1]);
}

test('小さなタスクで頼んだあと、マージせずに閉じても「別の小さなタスクにする」だけが出る。送ったものも同じ（#6362）', async () => {
    for (const put of [ask, send]) {
        const s = setup();
        const id = await put(s);
        vanish(s);
        await onlySeparate(s, id);
    }
});

test('マージして記録から外れたあとも同じ。マージしたあとに頼んだものも（#6362）', async () => {
    for (const late of [false, true]) {
        const s = setup();
        const first = late ? null : await ask(s);
        vanish(s);
        s.state.finished = { items: { 10: { issue: 10, title: '小', size: 'small' } } };
        const id = first || await ask(s);
        assert.equal(s.view(id).small, true);
        vanish(s);
        await onlySeparate(s, id);
    }
});

test('大きさを覚えていない前の版の話は、板を読み直したときに覚える。変わらなければ書かない（#6362）', async () => {
    const s = setup();
    assert.equal(s.get().size, undefined);
    ret.settleReagreed(s.ctx, s.state.board.items, 400);
    const { seq, rev } = s.get();
    assert.equal(rev, 1, '開いている画面の操作を断らない');
    ret.settleReagreed(s.ctx, s.state.board.items, 401);
    assert.equal(s.get().seq, seq);
    vanish(s);
    await onlySeparate(s, 't-1');
});

test('EPIC にして合意しなおしたあとは、板から消えても EPIC として扱う（#6362）', async () => {
    const s = setup();
    const id = await ask(s);
    await s.go(W.returnTalk);
    const during = await ask(s);
    s.row().agreed = true;
    ret.settleReagreed(s.ctx, s.state.board.items, 600);
    for (const gone of [false, true]) {
        if (gone) vanish(s);
        for (const x of [id, during]) {
            assert.deepEqual([s.view(x).small, s.view(x).ways.later], [undefined, true]);
            assert.match(s.view(x).ways.laterText, /Refs #10/, 'あとの EPIC の子になる Issue');
        }
    }
});

test('「続きから動かす」で小さなタスクに戻ったら、板を読み直す前に閉じても小さなタスクのまま（#6362）', async () => {
    const s = setup();
    await s.go(W.returnTalk);
    const id = await ask(s);
    assert.equal((await s.goOn()).status, 200);
    vanish(s);
    assert.match(workState(s.view()).label, /EPIC にするのを取り消しました/);
    await onlySeparate(s, id);
});

test('EPIC とその子の所で頼んだものは、大きさを覚えず、EPIC の道が出る（#6362）', async () => {
    const more = [{ issue: 20, itemId: 'I20', kind: 'EPIC', status: 'In Progress', agreed: true, labels: [], subIssues: { total: 1, completed: 0 } }, { issue: 21, itemId: 'I21', kind: 'Issue', status: 'In Progress', labels: [], parent: { number: 20 } }];
    for (const put of [ask, send]) for (const n of [20, 21]) {
        const s = setup({ more });
        const id = await put(s, n);
        ret.settleReagreed(s.ctx, s.state.board.items, 1);
        assert.deepEqual([s.get(id).issue, s.get(id).size, s.view(id).ways.design, s.view(id).ways.later], [20, undefined, true, true]);
        vanish(s, 20);
        assert.match(s.view(id).ways.laterText, /Refs #20/);
    }
});
