'use strict';
// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const talkIo = require('../src/talk-io');
const T = require('../src/talk');
const F = require('../src/talk-fix');
const { workHold } = require('../src/monitor-work');
const ret = require('../src/epic-return-io');
const { hasAgreementLine } = require('../src/epic-design-gate');
const W = require('../src/talk-way');
const { humanAction } = require('../src/human-action');

function setup(over = {}, epic = {}) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'talk-way-')) };
    const items = [{ issue: 10, itemId: 'I10', kind: 'EPIC', title: 'E', status: 'In Progress', agreed: true, hitl: false, labels: [], subIssues: { total: 1, completed: 0 }, ...epic },
        { issue: 11, kind: 'Issue', title: 'c', status: 'In Progress', aiStatus: 'Implementing', parent: { number: 10 }, labels: [] }];
    const state = { board: { items }, itemsCache: { items }, returns: {}, running: new Map([[11, { phase: 'implement', session: 's' }]]), talkStore: talkIo.createTalkStore({ dir: path.join(env.AUTOPILOT_STATE_DIR, 'talks') }) };
    const base = T.newTalk({ id: 't-1', text: '人間の言葉', images: [], issue: 10, purpose: 'work', about: null }, { now: 1, waiting: 0, limits: T.DEFAULT_TALK_LIMITS });
    const reply = { kind: 'request', request: '題名を消す', fits: false, changes: '受け入れ基準 3 を変える', saw: [], unsure: [], found: [], plan: [], outside: [] };
    const t = { ...base, state: 'read', readAt: 2, reply };
    state.talkStore.put({ ...t, fix: F.newFix(t, 2, T.DEFAULT_TALK_LIMITS), ...over });
    const gh = { body: '合意: 1/2\n\n本文\n', made: null, down: false };
    gh.revs = [{ body: gh.body }];
    const calls = [];
    const up = () => { if (gh.down) throw new Error('down'); };
    const deps = {
        wait: async () => {}, readToken: async () => 'r', botToken: async () => 'b',
        getIssueMeta: async () => { up(); return { body: gh.body, state: 'OPEN', labels: [] }; },
        getIssueAuthorship: async () => ({ author: { login: 'a' }, edits: [] }), resolvePermissions: async () => ({ a: 'admin' }),
        updateIssueBody: async (r, n, b) => { up(); gh.body = b; gh.revs.unshift({ body: b }); }, getBodyRevisions: async () => gh.revs,
        setField: async () => {}, editLabels: async () => {}, moveItemAfter: async () => {}, check: async () => gh.words || [],
        findMade: async () => gh.made, createIssue: async (r, x) => { calls.push(['create', x]); gh.made = 50; return 50; },
        addToFollowUpEpic: async (e, n) => { calls.push(['followup', e, n]); if (gh.noFollow) throw new Error('x'); return { followUpEpic: 60 }; },
        enroll: async (x) => { calls.push(['enroll', x.followUps]); return { failed: [] }; },
    };
    const killed = [];
    const ctx = { state, env, cfg: { repo: 'o/r', now: () => 500, settings: {}, projectId: 'P', fields: {} }, log: () => {}, killSession: (s) => killed.push(s) };
    const get = () => state.talkStore.get('t-1');
    const go = (fn, x = {}) => fn(ctx, { id: 't-1', rev: T.revOf(get()), text: W.wayTexts(get(), state)[fn === W.laterTalk ? 'later' : 'design'], ...x }, deps);
    return { ctx, state, gh, calls, killed, deps, get, go };
}

test('設計に戻すと、worker が止まり、合意が外れ、見せたまとめが本文に入る。人間の言葉は出さない（H11）', async () => {
    const s = setup();
    const shown = W.wayTexts(s.get()).design;
    const r = await s.go(W.returnTalk);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(s.killed, ['s']);
    assert.equal(hasAgreementLine(s.gh.body), false);
    for (const line of shown.split('\n').filter((l) => l && !l.startsWith('<!--'))) assert.ok(s.gh.body.includes(line), line);
    assert.match(s.gh.body, /受け入れ基準 3 を変える/);
    assert.doesNotMatch(s.gh.body, /人間の言葉/);
    assert.equal(T.talkPhase(s.get(), 600), 'returned');
});

test('AI が「変わらない」と見た頼み・まだ読んでいない頼みでも、戻せる（D19）', async () => {
    for (const over of [{ reply: { kind: 'request', request: 'x', fits: true, saw: [], unsure: [] } }, { state: 'reading', reply: null, fix: undefined }]) {
        const s = setup(over);
        assert.equal((await s.go(W.returnTalk)).status, 200);
        assert.equal(ret.isReturned(s.state, 11), true);
    }
});

test('印が残っていても、GitHub が止まっていても、止めるのはすぐ効く（D61・D91）', async () => {
    const marked = setup({ marks: [{ words: '基準', why: 'x', state: 'open' }] });
    assert.equal((await marked.go(W.returnTalk)).status, 200);
    assert.equal(ret.isReturned(marked.state, 11), true);
    assert.doesNotMatch(marked.gh.body, /受け入れ基準 3/, '印を片づけるまで、まとめは書かない');
    const down = setup();
    down.gh.down = true;
    const r = await down.go(W.returnTalk);
    assert.equal(r.status, 200);
    assert.match(r.body.warn, /止めました/);
    assert.equal(ret.isReturned(down.state, 11), true);
    down.gh.down = false;
    down.gh.words = [{ words: '基準', why: 'x' }];
    assert.equal((await down.go(W.addSummary, { text: W.summaryText(down.get()) })).status, 409, '見直しで印が付いた');
    assert.doesNotMatch(down.gh.body, /受け入れ基準 3/);
});

test('2 つの画面で違うものを押したら、先の 1 つだけが効く（D55）', async () => {
    const s = setup();
    const body = { id: 't-1', rev: T.revOf(s.get()), ...{ text: W.wayTexts(s.get()).design } };
    const [a, b] = await Promise.all([W.returnTalk(s.ctx, body, s.deps), W.laterTalk(s.ctx, { ...body, text: W.wayTexts(s.get(), s.state).later }, s.deps)]);
    assert.deepEqual([a.status, b.status], [200, 409]);
    assert.deepEqual(s.calls, []);
    assert.notEqual((await s.go(W.laterTalk)).status, 200, 'あとから別の道も選べない');
});

test('見ていた文と違えば、何もしない', async () => {
    const s = setup();
    assert.equal((await s.go(W.returnTalk, { text: 'x' })).status, 409);
    assert.equal(ret.isReturned(s.state, 11), false);
});

test('続きから動かすと、もとの頼みも終わりになる（D92）。設計が始まっていれば断る（D45）', async () => {
    const s = setup();
    await s.go(W.returnTalk);
    s.state.designs = { 10: { epic: 10, turn: 'ai' } };
    assert.equal((await W.goOn(s.ctx, { issue: 10 }, s.deps)).status, 409);
    s.state.designs = {};
    assert.equal((await W.goOn(s.ctx, { issue: 10 }, s.deps)).status, 200);
    assert.match(s.gh.body, /^合意: 1\/2/);
    assert.deepEqual([s.get().state, s.get().result.kind], ['done', 'undone']);
    assert.equal(ret.isReturned(s.state, 11), false);
});

test('あとの EPIC に入れると、いまの作業は続き、確かめも待たせなくなる', async () => {
    const s = setup();
    assert.equal(workHold([s.get()], 10, []).length, 1);
    const r = await s.go(W.laterTalk);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(s.calls.map((c) => c[0]), ['create', 'followup', 'enroll']);
    assert.deepEqual(s.calls[1].slice(1), [10, [50]]);
    assert.doesNotMatch(JSON.stringify(s.calls[0]), /人間の言葉/);
    assert.deepEqual([s.killed, ret.isReturned(s.state, 11)], [[], false]);
    assert.deepEqual(s.get().result, { kind: 'later', issue: 50, epic: 60 });
    assert.equal(workHold([s.get()], 10, []).length, 0);
});

test('途中で失敗しても、押し直すと続きから進み、2 つ作らない', async () => {
    const s = setup();
    s.gh.noFollow = true;
    assert.equal((await s.go(W.laterTalk)).status, 502);
    assert.equal(s.get().state, 'read');
    s.gh.noFollow = false;
    assert.equal((await s.go(W.laterTalk)).status, 200);
    assert.equal(s.calls.filter((c) => c[0] === 'create').length, 1);
});

test('済んだ EPIC では「あとの EPIC に入れる」だけが残る（D20）', async () => {
    const s = setup({}, { status: 'Done' });
    assert.deepEqual(W.waysOf(s.get(), s.state), { design: false, later: true });
    assert.equal((await s.go(W.returnTalk)).status, 409);
    assert.equal((await s.go(W.laterTalk)).status, 200);
});

// topic → develop の PR はマージずみで、［EPIC を閉じる］を待つだけの EPIC（#6347）
const MERGED = { aiStatus: 'EPIC Decomposed', epicCloseOffer: { pr: 9 } };
const kept = (s) => JSON.stringify([s.gh.revs, s.state.board.items, s.state.returns, s.killed, s.calls, s.get()]);

test('マージずみで閉じるのを待つ EPIC では「あとの EPIC に入れる」だけが残り、設計に戻す受け口は何も書かずに断る（D20・#6347）', async () => {
    const s = setup({}, MERGED);
    assert.deepEqual(W.waysOf(s.get(), s.state), { design: false, later: true });
    const before = kept(s);
    assert.equal((await s.go(W.returnTalk)).status, 409);
    assert.equal(kept(s), before);
    assert.equal(humanAction(s.state.board.items[0], {}).act, 'close-epic', '作業机の行は［EPIC を閉じる］のまま');
    assert.equal((await s.go(W.laterTalk)).status, 200);
});

test('話を開いたあとでマージされたら、見えていたボタンを押しても断る（#6347）', async () => {
    const s = setup();
    const { design, designText } = W.wayView(s.get(), s.state);
    assert.equal(design, true);
    Object.assign(s.state.board.items[0], MERGED);
    const before = kept(s);
    assert.equal((await s.go(W.returnTalk, { text: designText })).status, 409);
    assert.equal(kept(s), before);
});

test('設計に戻してある EPIC があとからマージされたら、閉じたときに止めが外れて話が終わる（#6347）', async () => {
    const s = setup();
    assert.equal((await s.go(W.returnTalk)).status, 200);
    s.state.board.items[0].epicCloseOffer = { pr: 9 };
    ret.settleReagreed(s.ctx, s.state.board.items, 900);
    assert.equal(ret.isReturned(s.state, 11), true, '閉じるまでは止まったまま');
    s.state.board.items[0].status = 'Close';
    ret.settleReagreed(s.ctx, s.state.board.items, 901);
    assert.deepEqual([ret.isReturned(s.state, 11), s.get().state, s.get().result], [false, 'done', { kind: 'closed' }]);
});

test('選べる道の表。設計待ちの EPIC への頼みは、本文に足すだけなので、どちらの道も出さない（D18）', () => {
    const fits = { kind: 'request', request: '題名を消す', fits: true, saw: [], unsure: [], found: [], plan: [], outside: [] };
    const WAITING = { status: 'Backlog', agreed: false, subIssues: { total: 0, completed: 0 } };
    const small = { kind: 'Issue', subIssues: { total: 0, completed: 0 }, agreed: undefined };
    for (const [name, epic, phases, design, later] of [
        ['設計待ち', WAITING, ['add', 'add'], false, false],
        ['作っている', {}, ['changes', 'fixing'], true, true],
        ['確かめる番', { aiStatus: 'Release Check', hitl: true, subIssues: { total: 1, completed: 1 } }, ['changes', 'fixing'], true, true],
        ['「認める」を押して、マージを待つ', { aiStatus: 'Release Check', releaseMerge: { pr: 9 }, subIssues: { total: 1, completed: 1 } }, ['changes', 'fixing'], true, true],
        ['GitHub で止めた', { status: 'Blocked', hitl: true }, ['changes', 'fixing'], true, true],
        ['マージずみで、閉じるのを待つ', MERGED, ['changes', 'fixing'], false, true],
        ['済んだ', { status: 'Done' }, ['changes', 'late'], false, true],
        ['小さなタスク', small, ['changes', 'fixing'], true, true],
        ['済んだ小さなタスク', { ...small, status: 'Done' }, ['changes', 'late'], false, true],
    ]) {
        for (const [i, over] of [{}, { reply: fits, fix: F.newFix({ reply: fits }, 2, T.DEFAULT_TALK_LIMITS) }].entries()) {
            const s = setup(over, epic);
            require('../src/talk-fix-io').routeTalks(s.state, s.ctx.cfg, () => {});
            const { ways, phase } = talkIo.talkView(s.get(), s.ctx.cfg, false, s.state);
            assert.deepEqual([phase, ways.design, ways.later, Boolean(ways.designText), Boolean(ways.laterText)], [phases[i], design, later, design, later], `${name} ${i}`);
        }
    }
});

test('設計しなおした頼みを、作っている AI が「合意が変わる」と返すと、どちらの道も無い（画面は、ほかの選び方を案内する）', () => {
    const s = setup({ redone: true });
    require('../src/talk-fix-io').routeTalks(s.state, s.ctx.cfg, () => {});
    const { ways, phase } = talkIo.talkView(s.get(), s.ctx.cfg, false, s.state);
    assert.deepEqual([phase, ways.design, ways.later], ['changes', false, false]);
});

test('設計待ちの EPIC への頼みでは、どちらの受け口も断り、GitHub に何も書かない（D18）', async () => {
    const s = setup({}, { status: 'Backlog', agreed: false, subIssues: { total: 0, completed: 0 } });
    require('../src/talk-fix-io').routeTalks(s.state, s.ctx.cfg, () => {});
    const before = s.get();
    for (const fn of [W.laterTalk, W.returnTalk]) assert.equal((await s.go(fn)).status, 409, fn.name);
    assert.deepEqual([s.calls, s.killed, s.gh.revs.length, s.get()], [[], [], 1, before]);
});

test('画面は、選べる道と公開される文を受け取る。印を片づける操作も使える', async () => {
    const s = setup({ marks: [{ words: '基準', why: 'x', state: 'open' }] });
    const view = () => talkIo.talkView(s.get(), s.ctx.cfg, false, s.state);
    assert.deepEqual(view().ways, { design: true, later: true, now: 'going', designText: W.wayTexts(s.get(), s.state).design, laterText: W.wayTexts(s.get(), s.state).later, sumText: '', marks: true });
    const r = talkIo.talkOnce(s.ctx, 'mark', { id: 't-1', rev: T.revOf(s.get()), words: '基準' });
    assert.equal(r.status, 200, JSON.stringify(r.body.message));
    await s.go(W.returnTalk);
    assert.equal(view().ways.design, false);
    assert.equal(view().ways.sumText, '', '足し終えた');
    assert.equal(talkIo.placeOf(s.state, 10).returned.undo, true);
    assert.equal(talkIo.placeOf(s.state, 11).returned.epic, 10);
});

const job = (s) => T.nextReads(s.state.talkStore.list(), [], T.DEFAULT_TALK_LIMITS);
const settle = (s, reply, no) => s.state.talkStore.put(require('../src/talk-work').takeWorkReply(s.get(), { no, reply, now: 700, limits: T.DEFAULT_TALK_LIMITS }));
const REQ = { kind: 'request', request: 'x', saw: [], unsure: [], found: [], plan: [], outside: [] };

test('まとめの無い頼みで戻すと、すぐ止まり、AI がまとめを書き、見せてから本文に足す（D54）', async () => {
    const s = setup({ reply: { ...REQ, fits: true } });
    assert.equal((await s.go(W.returnTalk)).status, 200);
    assert.equal(ret.isReturned(s.state, 11), true);
    assert.deepEqual([s.get().state, T.talkPhase(s.get(), 600)], ['reading', 'reading']);
    assert.equal(job(s).length, 1, '答える worker に頼む');
    assert.equal(s.get().etaAt, 500 + 10 * 60_000, 'めやすがある');
    assert.equal(T.talkPhase(s.get(), s.get().etaAt + 1), 'late');
    settle(s, { ...REQ, fits: false, changes: '基準 3 が変わる' }, s.get().try);
    assert.equal(T.talkPhase(s.get(), 800), 'returned');
    assert.doesNotMatch(s.gh.body, /基準 3/, '見せる前に足さない');
    const view = talkIo.talkView(s.get(), s.ctx.cfg, false, s.state);
    assert.match(view.ways.sumText, /基準 3 が変わる/);
    assert.equal((await s.go(W.addSummary, { text: view.ways.sumText })).status, 200);
    assert.match(s.gh.body, /基準 3 が変わる/);
    assert.equal(ret.isReturned(s.state, 11), true);
});

test('戻す前に頼んだ答えがあとから届いても、同じ所に付くだけで、作業は動かない（D94）', async () => {
    const s = setup({ state: 'reading', reply: null, fix: undefined });
    const first = s.get().try;
    await s.go(W.returnTalk);
    settle(s, { ...REQ, kind: 'answer', text: 'できます', saw: ['a'] }, first);
    assert.equal(s.get().before, 'できます', '答えは残る');
    assert.equal(s.get().state, 'reading', 'まとめは、まだ要る');
    assert.ok(s.get().try > first);
    assert.equal(ret.isReturned(s.state, 11), true);
    const m = setup({ state: 'reading', reply: null, fix: undefined });
    await m.go(W.returnTalk);
    settle(m, { ...REQ, fits: false, changes: '変わる' }, m.get().try);
    assert.equal(m.get().fix, undefined, '直す人に渡さない');
    assert.match(W.summaryText(m.get()), /変わる/);
});

test('作っている AI の返事があとから届いても、合意の中の直しとして終わらせない（D94）', async () => {
    const s = setup({ reply: { ...REQ, fits: true } });
    s.state.talkStore.put({ ...s.get(), fix: { ...F.newFix(s.get(), 2, T.DEFAULT_TALK_LIMITS), state: 'given', to: 11 } });
    await s.go(W.returnTalk);
    require('../src/talk-fix-io').takeReplies(s.state, 11, { signal: 'done', talkReplies: [{ id: 't-1', did: 'fixed', text: '直した' }] }, s.ctx.cfg, () => {});
    assert.equal(s.get().state, 'reading');
    assert.equal(s.get().before, '直した');
    assert.equal(ret.isReturned(s.state, 11), true);
});

test('合意しなおすと、止めが外れ、頼みは直しの子で進む。前の子は作り直さない', async () => {
    const s = setup();
    await s.go(W.returnTalk);
    ret.settleReagreed(s.ctx, [{ issue: 10, agreed: true, subIssues: { total: 1, completed: 0 } }], 900);
    assert.equal(ret.isReturned(s.state, 11), false);
    const t = s.get();
    assert.deepEqual([t.state, t.way, t.reply.fits, T.talkPhase(t, 600)], ['read', undefined, true, 'fixing']);
    assert.equal(F.wantsFix(t), true);
    assert.deepEqual(W.waysOf(t, s.state), { design: false, later: false }, '別の道は選べない（D55）');
    s.state.board.items[0].status = 'In Progress';
    assert.equal(F.fixRoute(t, { items: s.state.board.items }).to, 'child');
});

test('止めているあいだは、確認もマージの前の確かめも進まない', async () => {
    const s = setup({}, { aiStatus: 'Release Check', hitl: true });
    await s.go(W.returnTalk);
    const io = require('../src/talk-fix-io');
    s.state.talkStore.remove('t-1');
    assert.match(io.mergeCheckHeld(s.state, 10), /設計に戻した/);
    assert.equal(io.isHeld(s.state, { issue: 10 }, 'release-check'), true);
});

test('記録が壊れていて合意の行が残っていれば、続きから動かせる。無ければ、戻し方を伝える', async () => {
    const s = setup();
    s.state.returns = { 10: { epic: 10, state: 'broken' } };
    assert.equal(W.returnedView(s.state, 11).undo, true);
    assert.equal((await W.goOn(s.ctx, { issue: 10 }, s.deps)).status, 200);
    assert.equal(ret.isReturned(s.state, 11), false);
    s.state.returns = { 10: { epic: 10, state: 'broken' } };
    s.state.board.items[0].agreed = false;
    assert.deepEqual([W.returnedView(s.state, 11).undo, W.returnedView(s.state, 11).broken], [false, true]);
    const r = await W.goOn(s.ctx, { issue: 10 }, s.deps);
    assert.deepEqual([r.status, /合意:/.test(r.body.message)], [409, true]);
});

test('止まっている EPIC に新しく頼んでも、合意しなおすまで待つ', () => {
    const t = { id: 't-2', purpose: 'work', issue: 10, state: 'read', reply: { ...REQ, fits: true } };
    const r = F.fixRoute({ ...t, fix: F.newFix(t, 1, T.DEFAULT_TALK_LIMITS) }, { items: [{ issue: 10, kind: 'EPIC', status: 'Backlog', agreed: false, returned: 10, subIssues: { total: 0 } }] });
    assert.deepEqual([r.to, /設計に戻した/.test(r.why)], ['hold', true]);
});

test('あとの EPIC の Issue は、直しの子と取り違えない（目印が違う）', () => {
    const t = setup().get();
    const first = (x) => x.body.split('\n')[0];
    const words = W.wayTexts(t).later.split('\n\n').slice(1).join('\n\n');
    assert.notEqual(first({ body: words }), first(F.fixChild(t, { epic: 10, base: 'topic/x', words: null })));
});

test('あとの EPIC の Issue を探すときも、同じ目印を使う', async () => {
    const s = setup();
    const ids = [];
    s.deps.findMade = async (t) => { ids.push(t.id); return null; };
    await s.go(W.laterTalk);
    assert.ok(s.calls[0][1].body.startsWith(`<!-- autopilot-talk id=${ids[0]} -->`));
});

test('作っている AI・直しの子が直しているあいだは、「あとの EPIC に入れる」を選べない（同じことを 2 回作らない）', () => {
    const fix = F.newFix({ reply: { ...REQ, fits: true } }, 2, T.DEFAULT_TALK_LIMITS);
    const later = (x) => { const s = setup({ reply: { ...REQ, fits: true }, fix: { ...fix, ...x } }); return W.waysOf(s.get(), s.state).later; };
    assert.deepEqual([later({}), later({ state: 'given', to: 11 }), later({ child: 12 }), later({ state: 'changes', child: 12 }), later({ child: 12, error: 'x' })], [true, false, false, true, true]);
});

test('言葉を見直しているあいだに worker へ渡ったら、あとの EPIC に入れない', async () => {
    const s = setup({ reply: { ...REQ, fits: true } });
    s.state.talkStore.put({ ...s.get(), fix: F.newFix(s.get(), 2, T.DEFAULT_TALK_LIMITS) });
    s.deps.check = async () => { s.state.talkStore.put(F.giveFix(s.get(), 11)); return []; };
    assert.equal((await s.go(W.laterTalk)).status, 409);
    assert.deepEqual([s.calls, s.get().fix.state, s.get().way], [[], 'given', undefined]);
});

test('戻したあとで、ほかの頼みが合意を変えると分かったら、そのまとめも本文に足せる（D94）', async () => {
    const s = setup();
    await s.go(W.returnTalk);
    s.state.talkStore.put({ ...s.get(), id: 't-2', way: undefined, summed: undefined, reply: { ...REQ, fits: false, changes: '基準 7 も変わる' } });
    const t2 = () => s.state.talkStore.get('t-2');
    const view = () => talkIo.talkView(t2(), s.ctx.cfg, false, s.state);
    assert.match(view().ways.sumText, /基準 7 も変わる/);
    const r = await W.addSummary(s.ctx, { id: 't-2', rev: T.revOf(t2()), text: view().ways.sumText }, s.deps);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.match(s.gh.body, /基準 7 も変わる/);
    assert.deepEqual([view().ways.sumText, view().ways.later, T.talkPhase(t2(), 600)], ['', false, 'returned']);
    ret.settleReagreed(s.ctx, [{ issue: 10, agreed: true, subIssues: { total: 1, completed: 0 } }], 900);
    assert.deepEqual([t2().redone, t2().reply.fits], [true, true], '合意しなおすと、いっしょに進む');
});

test('GitHub で閉じていた EPIC には、まとめを書かない', async () => {
    const s = setup();
    s.deps.getIssueMeta = async () => ({ body: s.gh.body, state: 'CLOSED', labels: [] });
    const before = s.gh.body;
    await s.go(W.returnTalk);
    assert.equal(s.gh.body, before);
    assert.equal(s.get().result.kind, 'closed');
});

test('止まっているあいだは、めやすを過ぎても「まだ直っていません」にしない。続きから動くと、いつもどおり出る', () => {
    const s = setup({ reply: { ...REQ, fits: true } });
    s.state.talkStore.put({ ...s.get(), fix: { ...F.newFix(s.get(), 2, T.DEFAULT_TALK_LIMITS), etaAt: 100 } });
    const phase = () => talkIo.talkView(s.get(), s.ctx.cfg, false, s.state).phase;
    assert.equal(phase(), 'late');
    s.state.returns = { 10: { epic: 10, state: 'stopped' } };
    assert.equal(phase(), 'fixing');
});

// 作業の様子ごとの、GitHub に出る文（#6327）。画面の説明は monitor-work-view.test.js
const KIDS = { subIssues: { total: 1, completed: 1 } };
const NOW_TABLE = [
    ['作っている', {}, 'going', /#10 の作業はそのまま続けます。/],
    ['確かめる番', { ...KIDS, aiStatus: 'Release Check', hitl: true }, 'going', /#10 の作業はそのまま続けます。/],
    ['設計に戻した', { back: true }, 'returned', /#10 は設計に戻したので、もう一度合意するまで止まっています。/],
    ['済んだ', { status: 'Done' }, 'over', /#10 はもう済んでいます。/],
    ['済んで一覧から外れた', { off: true }, 'over', /#10 はもう済んでいます。/],
    ['GitHub で止めた', { status: 'Blocked' }, 'stopped', null],
];

test('「あとの EPIC に入れる」で出る文は、作業の様子に合う。見せた文がそのまま書かれる（#6327）', async () => {
    for (const [name, { back, off, ...epic }, now, words] of NOW_TABLE) {
        const s = setup({}, epic);
        if (back) s.state.returns[10] = { epic: 10, talk: 't-0', at: 1, state: 'stopped', was: {}, wrote: {} };
        if (off) { s.state.board.items.shift(); s.state.finished = { items: { 10: { issue: 10, size: 'epic' } } }; }
        const ways = W.wayView(s.get(), s.state);
        assert.equal(ways.now, now, name);
        if (words) assert.match(ways.laterText, words, name);
        if (now !== 'going') assert.doesNotMatch(ways.laterText, /続けます/, name);
        const r = await s.go(W.laterTalk, { text: ways.laterText });
        assert.equal(r.status, 200, `${name}: ${JSON.stringify(r.body)}`);
        const made = s.calls.find((c) => c[0] === 'create')[1];
        assert.equal(`${made.title}\n\n${made.body}`, ways.laterText, name);
    }
});

test('言葉を見直しているあいだに様子が変わり、見せた文と違ったら、作らない（#6327）', async () => {
    const s = setup();
    const { laterText } = W.wayView(s.get(), s.state);
    s.deps.check = async () => { s.state.board.items[0].status = 'Done'; return []; };
    assert.equal((await s.go(W.laterTalk, { text: laterText })).status, 409);
    assert.deepEqual(s.calls, []);
    assert.equal(s.get().way, undefined, '道は、まだ選べる');
});
