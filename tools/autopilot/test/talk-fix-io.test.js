'use strict';
// 頼みを作っている AI に渡し、返事を受け取る I/O（#6274）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const io = require('../src/talk-io');
const workIo = require('../src/talk-work-io');
const fixIo = require('../src/talk-fix-io');
const W = require('../src/talk-work');
const T = require('../src/talk');
const { addTalk } = require('../src/talk-add');
const { mergeCheckHeld } = require('../src/talk-fix-io');
const { DEFAULT_SETTINGS } = require('../src/settings');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'talkfix-'));
const EPIC = { issue: 10, itemId: 'E', kind: 'EPIC', title: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', labels: ['🧭 tracking'], agreed: true, subIssues: { total: 1, completed: 0 } };
const kid = (x = {}) => ({ issue: 11, itemId: 'K', kind: 'Issue', title: '子', status: 'In Progress', aiStatus: 'Implementing', labels: [], parent: { number: 10 }, ...x });

function setup(items) {
    const clock = { now: 1000 };
    const logs = [];
    const calls = [];
    const cfg = { repo: 'o/r', now: () => clock.now, settings: DEFAULT_SETTINGS, projectId: 'P', fields: {} };
    const state = { talkStore: io.createTalkStore({ dir: path.join(tmp(), 's') }), running: new Map(), board: { items }, directives: new Map([[11, { base: 'topic/autopilot-epic-10' }]]) };
    const say = (n) => (...a) => { calls.push([n, ...a]); };
    const deps = { botToken: async () => 'b', readToken: async () => 'r', applyIntents: async (...a) => say('intents')(...a.slice(1, 3)), syncFaces: async (it) => say('faces')(it.issue, it.hitlLabel),
        createIssue: async (repo, x) => { say('create')(x); return 77; }, addSubIssue: async (r, p, c) => say('link')(p, c), listOpenIssuesByLabel: async () => [],
        getIssueMeta: async () => ({ parent: null }), enroll: async (r, p) => { say('enroll')(r.followUps[0].number, p.parentBase); return { failed: [] }; }, check: async () => [] };
    const put = (x = {}, reply = { kind: 'request', request: '題名を短くする', fits: true }) => {
        const t = T.newTalk({ id: 't-a', text: '人間の言葉', issue: 10, purpose: 'work', ...x }, { now: 0, waiting: 0, limits: T.talkLimits({}) });
        return state.talkStore.put(W.takeWorkReply(t, { no: 1, reply: W.checkWorkReply(reply).reply, now: 1, limits: T.talkLimits({}) }));
    };
    const tick = () => fixIo.applyTalkFixes(cfg, state, state.board.items, (m) => logs.push(m), deps);
    return { clock, logs, calls, cfg, state, deps, put, tick, get: (id = 't-a') => state.talkStore.get(id), names: () => calls.map((c) => c[0]) };
}

test('切れ目で渡り、結果の talkReplies で「直しました」が同じ所に付く。作業は動いたまま（k3・I3）', async () => {
    const s = setup([EPIC, kid()]);
    s.put({ about: 11 });
    s.state.running.set(11, { phase: 'implement' });
    await s.tick();
    assert.deepEqual(s.calls, [], '走っている作業には触らない');
    const cwd = tmp();
    const file = workIo.deliverTalks(s.state, 11, cwd, { phase: 'review' });
    assert.match(fs.readFileSync(file, 'utf8'), /t-a/);
    assert.deepEqual([s.get().fix.state, s.get().fix.to], ['given', 11]);
    fixIo.takeReplies(s.state, 11, { signal: 'done', talkReplies: [{ id: 't-a', did: 'fixed', text: '短くした' }] }, s.cfg, () => {});
    assert.deepEqual([s.get().state, s.get().fix.said], ['done', '短くした']);
});

test('設計・確かめの段には渡さない。やめた頼みも渡さない', () => {
    const s = setup([EPIC, kid()]);
    s.put({ about: 11 });
    for (const phase of ['verify', undefined]) workIo.deliverTalks(s.state, 11, tmp(), { phase });
    assert.equal(s.get().fix.state, 'waiting');
    s.state.talkStore.put(T.endTalk(s.get(), 'stopped', 1));
    workIo.deliverTalks(s.state, 11, tmp(), { phase: 'review' });
    assert.equal(s.get().fix.state, 'waiting');
});

test('渡したまま worker がいなくなったら、待ちに戻る（daemon の起動し直し）', async () => {
    const s = setup([EPIC, kid()]);
    s.put({ about: 11 });
    workIo.deliverTalks(s.state, 11, tmp(), { phase: 'review' });
    await s.tick();
    assert.equal(s.get().fix.state, 'waiting');
});

test('自動マージを待つ子・人間の確かめを待つ小さなタスクは、レビューの段へ引き戻して 🙋 を外す', async () => {
    const s = setup([EPIC, kid({ status: 'Review', aiStatus: null }), { issue: 20, itemId: 'S', kind: 'Issue', title: '小', status: 'Review', aiStatus: null, hitl: true, labels: ['🙋 HITL'] }]);
    s.put({ about: 11 });
    s.put({ id: 't-b', issue: 20 });
    await s.tick();
    assert.deepEqual(s.state.board.items.slice(1).map((x) => [x.status, x.aiStatus, Boolean(x.hitl)]), [['In Progress', 'Self-Reviewing', false], ['In Progress', 'Self-Reviewing', false]]);
    assert.deepEqual(s.names(), ['intents', 'faces', 'intents', 'faces']);
});

test('人間が GitHub で止めたものは動かさず、頼みは残る（D96）', async () => {
    const s = setup([EPIC, kid({ status: 'Blocked', hitl: true })]);
    s.put({ about: 11 });
    await s.tick();
    assert.deepEqual([s.calls, s.get().fix.state], [[], 'waiting']);
});

test('EPIC 全体の頼みは、直しの子を 1 つだけ作る。2 つめの頼みは合流する', async () => {
    const s = setup([EPIC, kid({ status: 'Close' })]);
    s.put();
    s.put({ id: 't-b' });
    await s.tick();
    await s.tick();
    assert.deepEqual(s.names(), ['create', 'link', 'enroll']);
    assert.ok(!JSON.stringify(s.calls).includes('人間の言葉'));
    assert.ok(!s.logs.join('').includes('題名') && !s.logs.join('').includes('人間の言葉'));
    assert.equal(s.get().fix.child, 77);
    assert.deepEqual(s.calls[2], ['enroll', 77, 'topic/autopilot-epic-10']);
});

test('子が全部済んで板から外れていても（確かめの前・途中）、覚えてある topic の枝で直しの子を作る', async () => {
    const s = setup([{ ...EPIC, aiStatus: 'Release Check', subIssues: { total: 1, completed: 1 } }]);
    s.state.epicTopicPrs = { 10: { pr: 5, topic: 'topic/autopilot-epic-10' } };
    s.put();
    await s.tick();
    assert.deepEqual(s.names(), ['create', 'link', 'enroll']);
    assert.match(s.calls[0][1].body, /^autopilot-base: topic\/autopilot-epic-10$/m);
});

test('モニターで差し戻したばかり（一覧の 🙋 がまだ古い）の小さなタスクは、引き戻さない', async () => {
    const s = setup([{ issue: 20, itemId: 'S', kind: 'Issue', title: '小', status: 'Review', aiStatus: null, hitl: true, labels: ['🙋 HITL'] }]);
    s.state.monitorReleases = { 20: { at: 1, seenGone: false } };
    s.put({ issue: 20 });
    await s.tick();
    assert.deepEqual(s.calls, []);
});

test('起動し直して板をまだ読んでいないあいだは、直した子が入ったとみなして確認に進まない', () => {
    const s = setup([EPIC, kid()]);
    s.put({ about: 11 });
    workIo.deliverTalks(s.state, 11, tmp(), { phase: 'review' });
    fixIo.takeReplies(s.state, 11, { signal: 'done', talkReplies: [{ id: 't-a', did: 'fixed', text: 'x' }] }, s.cfg, () => {});
    s.state.board = null;
    assert.equal(fixIo.isHeld(s.state, { issue: 10 }, 'release-check'), true);
});

test('作る途中で止まっても、2 つ作らない', async () => {
    const s = setup([EPIC, kid({ status: 'Close' })]);
    s.put();
    s.deps.addSubIssue = async () => { throw new Error('x'); };
    await s.tick();
    s.deps.addSubIssue = async () => s.calls.push(['link']);
    await s.tick();
    assert.deepEqual(s.names(), ['create', 'link', 'enroll']);
});

test('公開しない言葉がありそう・確かめられないときは、直しの子に中身を書かない（D53・H11）', async () => {
    for (const check of [async () => [{ words: '題名', why: 'x' }], async () => { throw new Error('x'); }]) {
        const s = setup([EPIC, kid({ status: 'Close' })]);
        s.deps.check = check;
        s.put();
        await s.tick();
        assert.ok(!/題名を短く/.test(JSON.stringify(s.calls[0])));
    }
});

test('リリースの確認と、小さなタスクの画面の確かめには進ませない。子の段は止めない', () => {
    const s = setup([EPIC, kid(), { issue: 20, kind: 'Issue', status: 'In Progress', labels: [] }]);
    s.put({ about: 11 });
    s.put({ id: 't-b', issue: 20 });
    const held = (issue, phase) => fixIo.isHeld(s.state, { issue }, phase);
    assert.deepEqual([held(10, 'release-check'), held(20, 'verify'), held(20, 'review'), held(11, 'review'), held(11, 'verify')], [true, true, false, false, false]);
    assert.match(mergeCheckHeld(s.state, 10), /確かめ/);
    assert.equal(mergeCheckHeld(s.state, 99), '');
});

test('設計待ちの EPIC への頼みは、見せた文のまま本文に足せる。公開しない言葉の印も使う（D18・D53）', async () => {
    const s = setup([{ issue: 10, kind: 'EPIC', title: 'E', status: 'Backlog', labels: [], agreed: false }]);
    s.put();
    fixIo.routeTalks(s.state, s.cfg, () => {});
    const shown = io.talkView(s.get(), s.cfg, false, s.state);
    assert.equal(shown.phase, 'add');
    assert.match(shown.addText, /人間の言葉/);
    let body = 'もとの本文';
    const deps = { ...s.deps, getIssueMeta: async () => ({ state: 'OPEN', labels: ['🤖 autopilot'], body, subTotal: 0 }), getIssueAuthorship: async () => ({ author: { login: 'a' }, editors: [] }),
        resolvePermissions: async () => ({ a: 'admin' }), updateIssueBody: async (r, n, b) => { body = b; }, getBodyRevisions: async () => [{ body }, { body: 'もとの本文' }], wait: async () => {}, deleteBranch: async () => {}, putImagesOnBranch: async () => {} };
    const go = () => addTalk({ cfg: s.cfg, state: s.state, log: () => {} }, { id: 't-a', rev: T.revOf(s.get()), issue: 10, text: io.additionOf(s.get(), s.cfg).body }, deps);
    const marked = await addTalk({ cfg: s.cfg, state: s.state, log: () => {} }, { id: 't-a', rev: T.revOf(s.get()), issue: 11, text: '' }, deps);
    assert.equal(marked.status, 400, 'ほかの EPIC には足さない');
    const r = await go();
    assert.equal(body.startsWith('もとの本文'), true, JSON.stringify(r.body));
    assert.match(body, /人間の言葉/);
    assert.deepEqual([s.get().state, s.get().result.kind], ['done', 'added']);
});
