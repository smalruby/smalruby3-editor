'use strict';
// 人間がマージしたものの片づけ（#6190・EPIC #6055 の M6・M7）。停止中も進み、途中で失敗しても続きから行う。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.AUTOPILOT_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-merge-tidy-'));
const daemon = require('../src/daemon');
const tidy = require('../src/merge-tidy');
const { getMergeFacts, hasMergedPullRequest } = require('../src/project');
const { keepWords } = require('../src/screen-check-io');

const INFRA = '🧱 infra';
const AUTH = () => new Error('Command failed: /app/bin/bot-token');
const noop = () => {};
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ap-tidy-file-')), 'merge-tidy.json');
const cfgOf = (now = () => 1000) => ({ owner: 'o', project: 4, repo: 'o/r', projectId: 'P', fields: {}, now, statusOrder: [], intervalMs: 300_000 });
const merged = (number = 90) => [{ number, state: 'MERGED', base: 'develop' }];

/** GitHub の代わり。issues[n] = { state, merged, reopened, label }。calls に書いたことを順に残す */
function github(issues, over = {}) {
    const calls = [];
    const of = (n) => issues[n] || (issues[n] = { state: 'OPEN' });
    const deps = {
        token: 't',
        hasMergedPullRequest: async (repo, n) => Boolean(of(n).merged && !of(n).reopened),
        getMergeFacts: async (repo, n) => ({ state: of(n).state, merged: Boolean(of(n).merged), reopened: Boolean(of(n).reopened) }),
        getIssueStates: async (repo, ns) => Object.fromEntries(ns.map((n) => [n, of(n).state])),
        applyIntents: async (ctx, itemId, intents) => { calls.push(`status ${itemId}`); return intents.map((i) => i.field); },
        findItemId: async (o, p, n) => `i${n}`,
        closeIssue: async (repo, n) => { calls.push(`close ${n}`); of(n).state = 'CLOSED'; },
        syncFaces: async (item) => { calls.push(`label ${item.issue}`); return true; },
        cleanupWorktree: async (item) => { calls.push(`worktree ${item.issue}`); },
        keepWords: async (item) => { calls.push(`words ${item.issue}`); return null; },
        ...over,
    };
    return { calls, deps, issues };
}
const item = (issue, more = {}) => ({ issue, itemId: `i${issue}`, status: 'Review', kind: 'Issue', title: 't', labels: [], ...more });
const newState = (more = {}) => ({ running: new Map(), mergeTidy: tidy.loadTidies(tmpFile()), ...more });
const count = (calls, s) => calls.filter((c) => c === s).length;
const ALL = (n) => [`words ${n}`, `status i${n}`, `close ${n}`, `label ${n}`, `worktree ${n}`];

/** 板の読み直しを 1 回（停止中の片づけはここから動く） */
async function refresh(cfg, state, items, enrichment, gh, log = noop, more = {}) {
    await daemon.refreshBoardAndProjectTrackers(cfg, state, log, {
        token: 't', forceFetch: true, noTickAfterEntry: true, upsertMarkedComment: noop,
        listItems: () => items.map((x) => ({ ...x })),
        getBoardEnrichment: () => enrichment, listHeadPrs: () => [], tidy: gh.deps, ...more,
    });
}
const enrich = (state, prs) => ({ issueState: state, subIssues: { total: 0, completed: 0, percent: 0 }, prs });

for (const by of ['human', 'usage']) {
    test(`M6: ${by} の停止中も、マージしたものを片づける（言葉・行・Issue・印・worktree）`, async () => {
        const gh = github({ 1: { state: 'OPEN', merged: true }, 2: { state: 'OPEN' } });
        const state = newState({ paused: true, pausedBy: by });
        await refresh(cfgOf(), state, [item(1), item(2)], { 1: enrich('OPEN', merged()), 2: enrich('OPEN', [{ number: 91, state: 'OPEN' }]) }, gh);
        assert.deepEqual(gh.calls, ALL(1));
        assert.equal(state.board.items.find((x) => x.issue === 1).status, 'Close');
        assert.equal(state.paused, true);
    });
}

test('M6: 停止中に GitHub が閉じた Issue（Closes #N）も、行と印を片づける。閉じる呼び出しはしない', async () => {
    const gh = github({ 1: { state: 'CLOSED', merged: true } });
    const state = newState({ paused: true, pausedBy: 'human' });
    await refresh(cfgOf(), state, [item(1, { status: 'In Progress' })], { 1: enrich('CLOSED', []) }, gh);
    assert.deepEqual(gh.calls, ['words 1', 'status i1', 'label 1', 'worktree 1']);
});

test('M6・D22・D23: 認証の失敗による停止（人間の停止と重なったときも）・起動待ちでは、何も書かない', async () => {
    for (const s of [{ paused: true, pausedBy: 'auth', authError: 'x' }, { paused: true, pausedBy: 'human', authError: 'x' }, { paused: true, pausedBy: 'human', booting: true }]) {
        const gh = github({ 1: { state: 'OPEN', merged: true } });
        // 覚えた topic → develop の PR があるので、止めていなければ EPIC の片づけが GitHub を読みに行く
        const state = newState({ ...s, epicTopicPrs: { 7: { pr: 70 } } });
        let epics = 0;
        await refresh(cfgOf(), state, [item(1), item(7, { kind: 'EPIC', status: 'Release Check', labels: ['🧭 tracking'] })],
            { 1: enrich('OPEN', merged()), 7: enrich('OPEN', []) }, gh, noop,
            { releaseMerged: { readToken: () => { epics += 1; throw new Error('no'); } } });
        assert.deepEqual(gh.calls, [], JSON.stringify(s));
        assert.equal(epics, 0);
    }
    assert.equal(tidy.mayTidy({ paused: true, pausedBy: 'human' }), true);
    assert.equal(tidy.mayTidy({ paused: false }), true);
});

test('M6: 片づけている途中で認証が切れたら、残りには手を付けない', async () => {
    const state = newState({ paused: true, pausedBy: 'human' });
    const gh = github({ 1: { state: 'OPEN', merged: true }, 2: { state: 'OPEN', merged: true } });
    gh.deps.cleanupWorktree = async () => { state.authError = 'x'; };
    await refresh(cfgOf(), state, [item(1), item(2)], { 1: enrich('OPEN', merged()), 2: enrich('OPEN', merged(91)) }, gh);
    assert.equal(count(gh.calls, 'status i2'), 0);
});

test('M6・D9: 停止中の tick は何も始めない（一覧も読まず、自動のマージ・取りこみ・worker に届かない）', async () => {
    const state = newState({ paused: true, pausedBy: 'human' });
    assert.deepEqual(await daemon.tick(cfgOf(), state, noop), { paused: true, picked: [] });
    assert.equal(state.running.size, 0);
    assert.equal(state.itemsCache, undefined);
});

test('M6: API の残りが少ないまま停止しても、残りが戻れば、停止中の tick が気づいて片づけが進む', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const state = newState({ paused: true, pausedBy: 'human', ratePlan: { skipLowPriority: true, minRemaining: 0 } });
    const full = { remaining: 5000, limit: 5000 };
    const run = () => refresh(cfgOf(), state, [item(1)], { 1: enrich('OPEN', merged()) }, gh);
    await run();
    assert.deepEqual(gh.calls, []);
    await daemon.tick(cfgOf(), state, noop, { rate: { token: 't', readToken: 't', readExhaustion: null, getRateLimit: async () => ({ core: full, graphql: full }) } });
    await run();
    assert.deepEqual(gh.calls, ALL(1));
});

test('M6: 停止していないときは、板の読み直しでは片づけない（tick が片づける）', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    await refresh(cfgOf(), newState({ paused: false }), [item(1)], { 1: enrich('OPEN', merged()) }, gh);
    assert.deepEqual(gh.calls, []);
});

test('M6・D7: worker が動いている Issue は、停止中も触らない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const state = newState({ paused: true, pausedBy: 'human', running: new Map([[1, { phase: 'address-review' }]]) });
    await refresh(cfgOf(), state, [item(1)], { 1: enrich('OPEN', merged()) }, gh);
    assert.deepEqual(gh.calls, []);
});

test('M6: 板で、開いている PR があると分かる・マージが無いと分かるものは、GitHub に聞かない', async () => {
    const asked = [];
    const gh = github({}, { hasMergedPullRequest: async (r, n) => { asked.push(n); return false; } });
    await refresh(cfgOf(), newState({ paused: true, pausedBy: 'human' }), [item(1), item(2), item(3), item(4)], {
        1: enrich('OPEN', [{ number: 1, state: 'OPEN' }, { number: 2, state: 'MERGED' }]),
        2: enrich('OPEN', [{ number: 3, state: 'CLOSED' }]), 3: enrich('OPEN', []), 4: enrich('OPEN', merged()),
    }, gh);
    assert.deepEqual(asked, [4]);
});

test('M6: 板の PR の様子を読めなかった回は、片づけない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const state = newState({ paused: true, pausedBy: 'human', board: { updatedAt: 0, items: [{ issue: 1, prs: merged() }] } });
    await refresh(cfgOf(), state, [item(1)], {}, gh, noop, { getBoardEnrichment: () => { throw new Error('502'); } });
    assert.deepEqual(gh.calls, []);
});

test('M6・D24・D74: サーバー（infra）は行と印だけを片づけ、Issue は閉じない（本番に出てから Deploy Infra が閉じる）', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const state = newState({ paused: true, pausedBy: 'human' });
    await refresh(cfgOf(), state, [item(1, { labels: [INFRA] })], { 1: enrich('OPEN', merged()) }, gh);
    assert.deepEqual(gh.calls, ['words 1', 'status i1', 'label 1', 'worktree 1']);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M6・D25・D74: EPIC は、ここでは片づけない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    await refresh(cfgOf(), newState({ paused: true, pausedBy: 'human' }), [item(1, { kind: 'EPIC' })], { 1: enrich('OPEN', merged()) }, gh);
    assert.deepEqual(gh.calls, []);
});

test('M6・M7: 停止中に片づけたあと、前に取った一覧のまま再開した tick が来ても、二重に行わない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const state = newState({ paused: true, pausedBy: 'human' });
    await refresh(cfgOf(() => 1000), state, [item(1)], { 1: enrich('OPEN', merged()) }, gh);
    await daemon.applyMergeProgression([item(1)], cfgOf(() => 1001), state, noop, { ...gh.deps, itemsAt: 900 });
    await daemon.applyClosedReconcile([item(1)], cfgOf(() => 1001), state, noop, { ...gh.deps, closedSet: new Set([1]), itemsAt: 900 });
    assert.deepEqual(gh.calls, ALL(1));
});

test('M6・M7: 停止中の片づけが長引くあいだに再開し、書く前の一覧を持った tick が来ても、二重に行わない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    let clock = 1000;
    // 前の Issue の片づけが長引いて、Status を書けたのは、tick が一覧を取った（5000）よりあと
    gh.deps.keepWords = async () => { clock = 9000; return null; };
    const state = newState({ paused: true, pausedBy: 'human' });
    await refresh(cfgOf(() => clock), state, [item(1)], { 1: enrich('OPEN', merged()) }, gh);
    Object.assign(state, { paused: false, pausedBy: null });
    await daemon.applyMergeProgression([item(1)], cfgOf(() => clock), state, noop, { ...gh.deps, itemsAt: 5000 });
    assert.equal(count(gh.calls, 'close 1'), 1);
    // 一覧を読み始めたのが書く前で、読み終えたのが書いたあとのときも
    await daemon.applyMergeProgression([item(1)], cfgOf(() => clock), state, noop, { ...gh.deps, itemsAt: 9000 + 30_000 });
    assert.equal(count(gh.calls, 'close 1'), 1);
});

test('M7: 2 つの片づけが重なっても、1 つの Issue は 1 回だけ片づける', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const state = newState();
    const run = () => daemon.applyMergeProgression([item(1)], cfgOf(), state, noop, { ...gh.deps, itemsAt: 900 });
    await Promise.all([run(), run()]);
    assert.deepEqual(gh.calls, ALL(1));
});

test('M6: 起動した直後の板の読み直しでも、topic にマージした子を片づける（板はもう読めている）', async () => {
    const state = { boardBooting: true, board: { items: [{ issue: 1, prs: [{ number: 5, state: 'MERGED', base: 'topic/x' }] }] } };
    assert.equal(await keepWords({ cfg: cfgOf(), state, log: noop }, item(1)), null);
    // 板の PR の様子を読めていなければ、残った言葉があるか分からないので、まだ閉じない
    assert.ok(await keepWords({ cfg: cfgOf(), state: { boardBooting: true, board: { items: [{ issue: 1, prs: [] }] }, boardError: { kind: 'partial' } }, log: noop }, item(1)));
});

/** 1 回ぶんの片づけ（tick の形）。items は GitHub の Project をまねて、書けた Status を次の回に持ちこす */
async function round(gh, state, items, now = 1000) {
    await daemon.applyMergeProgression(items, cfgOf(() => now), state, noop, gh.deps);
}
const restart = (state) => ({ running: new Map(), mergeTidy: tidy.loadTidies(state.mergeTidy.file) });

test('M7: 途中のどこで失敗しても、残りだけを次の回で続ける。入れ直しのあとでも同じ', async () => {
    const fails = {
        applyIntents: [1, 'status i1'], closeIssue: [1, 'close 1'], syncFaces: [1, 'label 1'],
    };
    for (const [name, [, mark]] of Object.entries(fails)) {
        for (const again of [(s) => s, restart]) {
            const gh = github({ 1: { state: 'OPEN', merged: true } });
            const ok = gh.deps[name];
            let broken = true;
            gh.deps[name] = async (...a) => { if (!broken) return ok(...a); if (name === 'syncFaces') return false; throw new Error('502'); };
            let state = newState();
            const items = [item(1)];
            await round(gh, state, items);
            assert.equal(count(gh.calls, mark), 0, name);
            assert.equal(tidy.tidyView(state).length, 1, name);
            broken = false;
            state = again(state);
            await round(gh, state, items);
            await round(gh, state, items);
            for (const c of ['status i1', 'close 1', 'label 1', 'worktree 1']) assert.equal(count(gh.calls, c), 1, `${name}: ${c}`);
            assert.deepEqual(tidy.tidyView(state), [], name);
        }
    }
});

test('M7: 停止中に途中で失敗しても、次の板の読み直しで続ける（行はもう板に無い）', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const close = gh.deps.closeIssue;
    gh.deps.closeIssue = async () => { throw new Error('502'); };
    const state = newState({ paused: true, pausedBy: 'usage' });
    await refresh(cfgOf(), state, [item(1)], { 1: enrich('OPEN', merged()) }, gh);
    gh.deps.closeIssue = close;
    await refresh(cfgOf(() => 2000), state, [item(1, { status: 'Close' })], {}, gh);
    assert.equal(count(gh.calls, 'close 1'), 1);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M7・D28: 閉じる呼び出しの返事だけが切れたら、閉じているかを読んで、もう一度は呼ばない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    let n = 0;
    gh.deps.closeIssue = async () => { n += 1; gh.issues[1].state = 'CLOSED'; throw new Error('EOF'); };
    const state = newState();
    await round(gh, state, [item(1)]);
    assert.deepEqual(tidy.tidyView(state), [], '同じ回に読んで、済みと分かる');
    await round(gh, state, [item(1, { status: 'Close' })]);
    assert.equal(n, 1);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M7・D28・D70: 返事が切れて様子も読めなければ、数えずに待ち、次の回で閉じていると分かれば呼ばない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    let n = 0;
    gh.deps.closeIssue = async () => { n += 1; gh.issues[1].state = 'CLOSED'; throw new Error('EOF'); };
    const states = gh.deps.getIssueStates;
    gh.deps.getIssueStates = async () => { throw new Error('502'); };
    const state = newState();
    await round(gh, state, [item(1)]);
    assert.equal(tidy.tidyView(state)[0].closeFails, 0);
    gh.deps.getIssueStates = states;
    await round(gh, state, []);
    assert.equal(n, 1);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M7・D27・D70: 3 回続けて閉じられなければ stuck。入れ直しても続きから数え、くり返しは続ける', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const close = gh.deps.closeIssue;
    gh.deps.closeIssue = async () => { throw new Error('403'); };
    let state = newState();
    const items = [item(1)];
    await round(gh, state, items);
    await round(gh, state, items);
    assert.deepEqual(tidy.tidyView(state).map((x) => [x.closeFails, x.stuck]), [[2, false]]);
    state = restart(state);
    await round(gh, state, items);
    assert.deepEqual(tidy.tidyView(state).map((x) => [x.closeFails, x.stuck]), [[3, true]]);
    assert.deepEqual(daemon.boardResponse({ ...cfgOf(), settings: {} }, state).mergeTidies.map((x) => [x.issue, x.stuck]), [[1, true]]);
    gh.deps.closeIssue = close;
    await round(gh, state, items);
    assert.equal(count(gh.calls, 'close 1'), 1);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M7・D70: GitHub を読めない回・認証の失敗の回は、閉じられなかった数に入れない', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    gh.deps.closeIssue = async () => { throw new Error('403'); };
    const state = newState();
    await round(gh, state, [item(1)]);
    const facts = gh.deps.getMergeFacts;
    gh.deps.getMergeFacts = async () => { throw new Error('502'); };
    await round(gh, state, []);
    gh.deps.getMergeFacts = facts;
    gh.deps.closeIssue = async () => { throw AUTH(); };
    await round(gh, state, []);
    assert.equal(tidy.tidyView(state)[0].closeFails, 1);
});

test('M7・D29: 途中のものを人間が開き直していたら、もう閉じず、覚えも消す', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const close = gh.deps.closeIssue;
    gh.deps.closeIssue = async () => { throw new Error('502'); };
    const state = newState();
    await round(gh, state, [item(1)]);
    gh.deps.closeIssue = close;
    gh.issues[1].reopened = true;
    await round(gh, state, [item(1, { status: 'In Progress' })]);
    assert.equal(count(gh.calls, 'close 1'), 0);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M7: 途中で新しい PR が開いていたら、閉じずに待つ', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    const close = gh.deps.closeIssue;
    gh.deps.closeIssue = async () => { throw new Error('502'); };
    const state = newState();
    await round(gh, state, [item(1)]);
    gh.deps.closeIssue = close;
    gh.issues[1].merged = false;
    await round(gh, state, []);
    assert.equal(count(gh.calls, 'close 1'), 0);
    assert.equal(tidy.tidyView(state).length, 1);
});

test('M7: 印だけがいつまでも外せないときは、決めた回数でやめる', async () => {
    const gh = github({ 1: { state: 'OPEN', merged: true } });
    let n = 0;
    gh.deps.syncFaces = async () => { n += 1; return false; };
    const state = newState();
    for (let i = 0; i < 9; i++) await round(gh, state, i ? [] : [item(1)]);
    assert.equal(n, tidy.LABEL_TRIES);
    assert.deepEqual(tidy.tidyView(state), []);
});

test('M7: 覚えのファイルが壊れている・無いときは、空で始める', () => {
    const file = tmpFile();
    assert.deepEqual(tidy.loadTidies(file).entries, {});
    fs.writeFileSync(file, '{"entries":{"1":{"left":"x"},"2":{"kind":"merged","left":["close"],"itemId":"i2"}');
    assert.deepEqual(tidy.loadTidies(file).entries, {});
    fs.writeFileSync(file, '{"entries":{"1":{"left":"x"},"2":{"kind":"merged","left":["close"],"itemId":"i2"}}}');
    assert.deepEqual(Object.keys(tidy.loadTidies(file).entries), ['2']);
});

const fakeGh = ({ state = 'OPEN', reopenedAt = null, prs = [], head = [] }) => (args) => (args.includes('graphql')
    ? JSON.stringify({ data: { repository: { issue: {
        state, timelineItems: { nodes: reopenedAt ? [{ createdAt: reopenedAt }] : [] }, closedByPullRequestsReferences: { nodes: prs } } } } })
    : JSON.stringify(head));

test('D29: マージのあとで人間が開き直した Issue は、片づける相手にしない。開き直しのあとにマージしたら、片づける', async () => {
    const pr = (mergedAt) => ({ merged: true, state: 'MERGED', mergedAt });
    const early = fakeGh({ reopenedAt: '2027-01-02T05:00:00Z', prs: [pr('2027-01-02T04:00:00Z')] });
    assert.equal(await hasMergedPullRequest('o/r', 1, 't', { gh: early }), false);
    assert.deepEqual(await getMergeFacts('o/r', 1, 't', { gh: early }), { state: 'OPEN', merged: true, reopened: true });
    const late = fakeGh({ reopenedAt: '2027-01-02T05:00:00Z', prs: [pr('2027-01-02T04:00:00Z')], head: [{ number: 9, state: 'MERGED', mergedAt: '2027-01-02T06:00:00Z' }] });
    assert.equal(await hasMergedPullRequest('o/r', 1, 't', { gh: late }), true);
    const closed = fakeGh({ state: 'CLOSED', reopenedAt: '2027-01-02T05:00:00Z', prs: [pr('2027-01-02T04:00:00Z')] });
    assert.equal((await getMergeFacts('o/r', 1, 't', { gh: closed })).reopened, false);
});
