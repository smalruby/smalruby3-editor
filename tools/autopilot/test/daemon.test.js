'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
// POST /pause が人間の pause をファイルに残す（#2384）。開発者の ~/.config/autopilot を汚さないよう、
// このテストの置き場は使い捨ての tmpdir にする。
process.env.AUTOPILOT_STATE_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'ap-daemon-test-'));
const {
    applyMergeProgression, applyClosedReconcile, isIssueClosedAfterRun, triageParentItem, applyPrProjection, applyDodHandoffs, runTickOnce,
    detectStuck, recoverOrphanedWorkers, recoverStalledInFlightWorkers, rememberHandOff, markBlocked, getDirectives, forgetDirectives, populateAssigneeDirectives,
    applyLabelHealing, applyAfterWaitLabels, collectGateContexts, collectHitlAfterWaits, collectStaleWaits,
    applyDecomposeSubIssueSetup,
    updateClaudeUsage, boardResponse, statusResponse,
    checkForUpdate, startUpdateChecks, checkDepsDrift,
    patchBoardCache, patchLaterCache, setLaterLabel,
    ensureCheckpointCommit, readContinuationFromWorktree, applyCheckpointHandling,
    collectContinuationContexts, checkpointEscalationBody, trackerCheckpointEscalationBody,
    applyTrackerStickies, refreshBoardAndProjectTrackers,
    followBaseBranch,
} = require('../src/daemon');
const { EventEmitter } = require('node:events');
const { HITL_LABEL, AUTOPILOT_LABEL, LATER_LABEL, continuationMarker, TRACKER_STICKY_MARKER, directivesBlockDispatch, TRACKING_LABEL: TRACKING_LABEL_CP } = require('../src/phases');

/** Build an injectable double for markBlocked/detectStuck that records side effects. */
function makeBlockDeps() {
    const calls = { setField: [], comments: [], syncFaces: [] };
    return {
        calls,
        token: 't',
        findItemId: () => 'x',
        setField: (ctx, itemId, field, value) => calls.setField.push({ itemId, field, value }),
        postIssueComment: (repo, number, body) => calls.comments.push({ number, body }),
        syncFaces: (item) => calls.syncFaces.push(item),
    };
}

function makeCfg() {
    return { owner: 'smalruby', project: 4, repo: 'smalruby/smalruby3-editor', projectId: 'P', fields: {} };
}

/** Build an injectable I/O double that records every side effect. */
function makeProjectionDeps({ prByIssue = {}, prInfo = {}, issueLabels = {} } = {}) {
    const calls = { editLabels: [], setPrDraft: [], sticky: [] };
    return {
        calls,
        token: 't',
        findPrForIssue: (repo, issue) => prByIssue[issue] || null,
        getPrInfo: (repo, prNumber) => prInfo[prNumber] || { isDraft: true, labels: [] },
        getIssueLabels: (repo, issue) => issueLabels[issue] || [],
        editLabels: (repo, number, type, diff) => calls.editLabels.push({ number, type, ...diff }),
        setPrDraft: (repo, prNumber, action) => calls.setPrDraft.push({ prNumber, action }),
        upsertStickyComment: (repo, prNumber, body) => calls.sticky.push({ prNumber, hasMarker: /autopilot-sticky-status/.test(body) }),
    };
}

test('applyMergeProgression: closes leaf with merged PR; skips not-merged/EPIC/terminal', async () => {
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue' }, // merged -> Close
        { issue: 2, itemId: 'i2', status: 'DoD', kind: 'Issue' }, // not merged -> skip
        { issue: 3, itemId: 'i3', status: 'Review', kind: 'EPIC' }, // EPIC -> not a candidate
        { issue: 4, itemId: 'i4', status: 'Close', kind: 'Issue' }, // terminal -> not a candidate
    ];
    const mergedMap = { 1: true, 2: false };
    const applied = [];
    const state = { running: new Map() };
    await applyMergeProgression(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: (repo, issue) => mergedMap[issue],
        applyIntents: (ctx, itemId, intents) => {
            applied.push({ itemId, intents });
            return intents.map((i) => `${i.field}=${i.value}`);
        },
        findItemId: () => 'x',
        syncFaces: () => {},
    });
    assert.equal(applied.length, 1);
    assert.equal(applied[0].itemId, 'i1');
    const m = Object.fromEntries(applied[0].intents.map((i) => [i.field, i.value]));
    assert.equal(m.Status, 'Close');
    assert.equal(m['AI Status'], null);
});

test('マージされた・閉じた Issue は、残った言葉を Issue にしてから閉じる。できなければ、閉じずに次の回で（#6119）', async () => {
    for (const [name, apply] of [['merge', applyMergeProgression], ['closed', applyClosedReconcile]]) {
        const done = [];
        const deps = {
            token: 't', cleanupWorktree: async () => {}, syncFaces: () => {}, findItemId: () => 'x', closeIssue: async () => {},
            hasMergedPullRequest: () => true, listClosedIssueNumbers: () => new Set([1, 2]),
            applyIntents: (ctx, itemId) => { done.push(itemId); return []; },
            keepWords: async (item) => { done.push(`keep${item.issue}`); return item.issue === 1 ? 'まだ書けない' : null; },
        };
        await apply([{ issue: 1, itemId: 'i1', status: 'DoD', kind: 'Issue' }, { issue: 2, itemId: 'i2', status: 'DoD', kind: 'Issue' }], makeCfg(), { running: new Map() }, () => {}, deps);
        assert.deepEqual(done, ['keep1', 'keep2', 'i2'], name);
    }
});

// #1934 の形: 前の PR #1997 は同じ head ブランチからマージ済み、今の PR #2490 は open でレビュー待ち。
// 本物の hasMergedPullRequest を gh の差し替えで動かし、Close に進まないことと、open が無ければ
// これまでどおり Close に進むことを確かめる（#2498）。
test('applyMergeProgression: 同じブランチに open の PR が残る Issue は Close に進めない（#2498）', async () => {
    const { hasMergedPullRequest } = require('../src/project');
    const headPrs = {
        1934: [{ number: 2490, state: 'OPEN' }, { number: 1997, state: 'MERGED' }],
        1935: [{ number: 1998, state: 'MERGED' }],
    };
    const fakeGh = (args) => {
        if (args.includes('graphql')) {
            return JSON.stringify({ data: { repository: { issue: { closedByPullRequestsReferences: { nodes: [] } } } } });
        }
        const issue = Number(args[args.indexOf('--head') + 1].replace('topic/autopilot-', ''));
        return JSON.stringify(headPrs[issue] || []);
    };
    const items = [
        { issue: 1934, itemId: 'i1934', status: 'Review', kind: 'Issue' },
        { issue: 1935, itemId: 'i1935', status: 'Review', kind: 'Issue' },
    ];
    const applied = [];
    const closed = [];
    await applyMergeProgression(items, makeCfg(), { running: new Map() }, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: (repo, issue, tok) => hasMergedPullRequest(repo, issue, tok, { gh: fakeGh }),
        applyIntents: (ctx, itemId, intents) => { applied.push(itemId); return []; },
        closeIssue: (repo, issue) => closed.push(issue),
        findItemId: () => 'x',
        syncFaces: () => {},
    });
    assert.deepEqual(applied, ['i1935']);
    assert.deepEqual(closed, [1935]);
    assert.equal(items[0].status, 'Review');
});

test('applyMergeProgression: Blocked + 🙋 の leaf も merge で Close へ進み 🙋 を外す（#1351）', async () => {
    // PR 本文に Closes が無い（GitHub が Issue を閉じない）ケース: merge-progression だけが出口
    const items = [{ issue: 1, itemId: 'i1', status: 'Blocked', kind: 'Issue', hitlLabel: true, aiStatus: 'Implementing' }];
    const applied = [];
    const closed = [];
    const synced = [];
    await applyMergeProgression(items, makeCfg(), { running: new Map() }, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: () => true,
        applyIntents: (ctx, itemId, intents) => {
            applied.push({ itemId, intents });
            return intents.map((i) => `${i.field}=${i.value}`);
        },
        closeIssue: (repo, issue) => closed.push(issue),
        findItemId: () => 'x',
        syncFaces: (item) => synced.push(item),
    });
    assert.equal(applied.length, 1);
    const m = Object.fromEntries(applied[0].intents.map((i) => [i.field, i.value]));
    assert.equal(m.Status, 'Close');
    assert.equal(m['AI Status'], null);
    assert.deepEqual(closed, [1]);
    assert.equal(synced.length, 1);
    assert.equal(synced[0].hitlLabel, false);
    assert.equal(items[0].status, 'Close');
});

test('applyMergeProgression: also closes the GitHub issue (Fix A, #843)', async () => {
    // 非デフォルト base 宛て PR では GitHub の `Closes #N` 自動 close が効かないので、
    // leaf を Close へ前進させたら GitHub issue も明示 close する（冪等）。
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue' }, // merged -> Close + gh close
        { issue: 2, itemId: 'i2', status: 'Review', kind: 'Issue' }, // not merged -> no close
    ];
    const mergedMap = { 1: true, 2: false };
    const closed = [];
    const state = { running: new Map() };
    await applyMergeProgression(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: (repo, issue) => mergedMap[issue],
        applyIntents: (ctx, itemId, intents) => intents.map((i) => `${i.field}=${i.value}`),
        findItemId: () => 'x',
        closeIssue: (repo, issue) => closed.push(issue),
        syncFaces: () => {},
    });
    assert.deepEqual(closed, [1]);
});

test('applyMergeProgression: 🧱 infra Issue は merge では閉じない（prod デプロイ後に workflow が閉じる）', async () => {
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue', labels: ['🧱 infra'] },
        { issue: 2, itemId: 'i2', status: 'Review', kind: 'Issue', labels: [] },
    ];
    const closed = [];
    const applied = [];
    const state = { running: new Map() };
    await applyMergeProgression(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: () => true,
        applyIntents: (ctx, itemId, intents) => {
            applied.push(itemId);
            return intents.map((i) => `${i.field}=${i.value}`);
        },
        findItemId: () => 'x',
        closeIssue: (repo, issue) => closed.push(issue),
        syncFaces: () => {},
    });
    // Project はどちらも Close へ進めるが、GitHub の Issue を閉じるのは infra 以外だけ
    assert.deepEqual(applied, ['i1', 'i2']);
    assert.deepEqual(closed, [2]);
});

test('applyMergeProgression: a failing gh close does not abort the loop (#843)', async () => {
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue' },
        { issue: 2, itemId: 'i2', status: 'Review', kind: 'Issue' },
    ];
    const applied = [];
    const state = { running: new Map() };
    await applyMergeProgression(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: () => true,
        applyIntents: (ctx, itemId) => { applied.push(itemId); return []; },
        findItemId: () => 'x',
        closeIssue: (repo, issue) => { if (issue === 1) throw new Error('boom'); },
        syncFaces: () => {},
    });
    assert.deepEqual(applied, ['i1', 'i2']);
});

test('triageParentItem: 要るときだけ親を読み、Project の項目を返す。失敗しても run を止めない', async () => {
    const result = { phase: 'triage', signal: 'done', nextStatus: 'Backlog', nextAiStatus: null, kind: 'Issue' };
    const calls = [];
    const deps = (parent) => ({
        readToken: () => 't',
        getParentIssueNumber: (repo, n) => { calls.push(n); return parent; },
        listItems: () => [{ issue: 5706, status: 'In Progress', kind: 'EPIC' }],
    });
    const item = { issue: 5762, status: null };
    assert.equal((await triageParentItem(item, result, makeCfg(), () => {}, deps(5706))).issue, 5706);
    assert.equal(await triageParentItem(item, result, makeCfg(), () => {}, deps(null)), null);
    assert.equal(await triageParentItem(item, result, makeCfg(), () => {}, deps(1)), null);
    calls.length = 0;
    assert.equal(await triageParentItem(item, { ...result, phase: 'implement' }, makeCfg(), () => {}, deps(5706)), null);
    assert.deepEqual(calls, []);
    const logs = [];
    const failing = { ...deps(5706), getParentIssueNumber: () => { throw new Error('boom'); } };
    assert.equal(await triageParentItem(item, result, makeCfg(), (m) => logs.push(m), failing), null);
    assert.match(logs[0], /boom/);
});

test('isIssueClosedAfterRun: done run on a closed issue -> true; open / non-done / failure -> false (#2540)', async () => {
    const cfg = { repo: 'o/r' };
    const calls = [];
    const deps = (states) => ({
        getIssueStates: async (repo, nums) => { calls.push([repo, nums]); return states; },
        readToken: async () => 'r',
    });
    assert.equal(await isIssueClosedAfterRun({ issue: 1916 }, { signal: 'done' }, cfg, () => {}, deps({ 1916: 'CLOSED' })), true);
    assert.deepEqual(calls[0], ['o/r', [1916]]);
    assert.equal(await isIssueClosedAfterRun({ issue: 1916 }, { signal: 'done' }, cfg, () => {}, deps({ 1916: 'OPEN' })), false);
    // hitl / error は確かめない（GitHub を読まない）
    calls.length = 0;
    assert.equal(await isIssueClosedAfterRun({ issue: 1916 }, { signal: 'hitl' }, cfg, () => {}, deps({ 1916: 'CLOSED' })), false);
    assert.equal(calls.length, 0);
    // 確かめられないときは false（従来どおり反映する）
    const failing = { getIssueStates: async () => { throw new Error('boom'); }, readToken: async () => 'r' };
    assert.equal(await isIssueClosedAfterRun({ issue: 1 }, { signal: 'done' }, cfg, () => {}, failing), false);
});

test('applyClosedReconcile: closed non-terminal items -> Status=Close + clear AI Status (incl. EPIC)', async () => {
    const items = [
        { issue: 738, itemId: 'e1', status: 'Review', kind: 'EPIC' }, // closed EPIC -> reconcile
        { issue: 839, itemId: 'i1', status: 'Review', kind: 'Issue' }, // closed leaf -> reconcile
        { issue: 900, itemId: 'i2', status: 'Close', kind: 'Issue' }, // closed but terminal -> skip
        { issue: 901, itemId: 'i3', status: 'In Progress', kind: 'Issue' }, // open on GitHub -> skip
    ];
    const applied = [];
    const faces = [];
    const state = { running: new Map() };
    await applyClosedReconcile(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        listClosedIssueNumbers: () => new Set([738, 839, 900]),
        applyIntents: (ctx, itemId, intents) => { applied.push({ itemId, intents }); return []; },
        findItemId: () => 'x',
        syncFaces: (item) => faces.push(item.issue),
    });
    assert.deepEqual(applied.map((a) => a.itemId).sort(), ['e1', 'i1']);
    for (const a of applied) {
        const m = Object.fromEntries(a.intents.map((i) => [i.field, i.value]));
        assert.equal(m.Status, 'Close');
        assert.equal(m['AI Status'], null);
    }
    assert.deepEqual(faces.sort((x, y) => x - y), [738, 839]);
});

test('applyClosedReconcile: skips running items (does not fight a live phase)', async () => {
    const items = [{ issue: 839, itemId: 'i1', status: 'Review', kind: 'Issue' }];
    const applied = [];
    const state = { running: new Map([[839, { phase: 'review' }]]) };
    await applyClosedReconcile(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        listClosedIssueNumbers: () => new Set([839]),
        applyIntents: (ctx, itemId) => { applied.push(itemId); return []; },
        findItemId: () => 'x',
        syncFaces: () => {},
    });
    assert.deepEqual(applied, []);
});

test('applyClosedReconcile: a failing listClosedIssueNumbers is a no-op (does not throw)', async () => {
    const items = [{ issue: 839, itemId: 'i1', status: 'Review', kind: 'Issue' }];
    const applied = [];
    const state = { running: new Map() };
    await assert.doesNotReject(() => applyClosedReconcile(items, makeCfg(), state, () => {}, {
        token: 't',
        listClosedIssueNumbers: () => { throw new Error('rate limit'); },
        applyIntents: (ctx, itemId) => { applied.push(itemId); return []; },
        findItemId: () => 'x',
        syncFaces: () => {},
    }));
    assert.deepEqual(applied, []);
});

test('applyClosedReconcile: one failing item does not block others', async () => {
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue' }, // apply throws
        { issue: 2, itemId: 'i2', status: 'Review', kind: 'Issue' }, // ok
    ];
    const applied = [];
    const state = { running: new Map() };
    await applyClosedReconcile(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        listClosedIssueNumbers: () => new Set([1, 2]),
        applyIntents: (ctx, itemId) => {
            if (itemId === 'i1') throw new Error('boom');
            applied.push(itemId);
            return [];
        },
        findItemId: () => 'x',
        syncFaces: () => {},
    });
    assert.deepEqual(applied, ['i2']);
});

test('applyMergeProgression: skips items currently running (does not fight a live phase)', async () => {
    const items = [{ issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue' }];
    const applied = [];
    const state = { running: new Map([[1, { phase: 'review' }]]) };
    await applyMergeProgression(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: () => true,
        applyIntents: (ctx, itemId, intents) => {
            applied.push(intents);
            return [];
        },
        findItemId: () => 'x',
        syncFaces: () => {},
    });
    assert.equal(applied.length, 0);
});

test('applyMergeProgression: a failing merge check on one item does not block others', async () => {
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue' }, // check throws
        { issue: 2, itemId: 'i2', status: 'Review', kind: 'Issue' }, // merged -> Close
    ];
    const applied = [];
    const state = { running: new Map() };
    await applyMergeProgression(items, makeCfg(), state, () => {}, {
        token: 't',
        cleanupWorktree: async () => {},
        hasMergedPullRequest: (repo, issue) => {
            if (issue === 1) throw new Error('boom');
            return true;
        },
        applyIntents: (ctx, itemId, intents) => {
            applied.push(itemId);
            return [];
        },
        findItemId: () => 'x',
        syncFaces: () => {},
    });
    assert.deepEqual(applied, ['i2']);
});

test('applyPrProjection: Review handoff (HITL=Yes) -> ensure HITL label + Ready + sticky', async () => {
    const items = [{ issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue', hitlLabel: true, aiStatus: null, size: 'small' }];
    const deps = makeProjectionDeps({
        prByIssue: { 1: { number: 100 } },
        prInfo: { 100: { isDraft: true, labels: [AUTOPILOT_LABEL] } },
        issueLabels: { 1: [AUTOPILOT_LABEL] },
    });
    const state = { running: new Map() };
    // force=true models the authoritative handoff transition
    await applyPrProjection(items, makeCfg(), state, () => {}, { ...deps, force: true });
    // PR converted to Ready (was draft, HITL=Yes wants Ready)
    assert.deepEqual(deps.calls.setPrDraft, [{ prNumber: 100, action: 'ready' }]);
    // HITL label added on both issue and PR
    const prEdit = deps.calls.editLabels.find((e) => e.type === 'pr');
    assert.ok(prEdit.add.includes(HITL_LABEL));
    const issueEdit = deps.calls.editLabels.find((e) => e.type === 'issue');
    assert.ok(issueEdit.add.includes(HITL_LABEL));
    // sticky upserted with marker
    assert.deepEqual(deps.calls.sticky, [{ prNumber: 100, hasMarker: true }]);
});

test('applyPrProjection: 🔬 spike は Issue 面だけに付け、PR 面には付けない（#1315）', async () => {
    const { SPIKE_LABEL } = require('../src/phases');
    // understand の質問 HITL（Blocked/Understanding + 🙋）。address-review 後の再理解などで PR がある場合
    const items = [{ issue: 1, itemId: 'i1', status: 'Blocked', kind: 'Issue', hitlLabel: true, aiStatus: 'Understanding' }];
    const deps = makeProjectionDeps({
        prByIssue: { 1: { number: 100 } },
        prInfo: { 100: { isDraft: true, labels: [AUTOPILOT_LABEL, HITL_LABEL] } },
        issueLabels: { 1: [AUTOPILOT_LABEL, HITL_LABEL] },
    });
    await applyPrProjection(items, makeCfg(), { running: new Map() }, () => {}, deps);
    const issueEdit = deps.calls.editLabels.find((e) => e.type === 'issue');
    assert.ok(issueEdit.add.includes(SPIKE_LABEL));
    for (const e of deps.calls.editLabels.filter((x) => x.type === 'pr')) {
        assert.ok(!(e.add || []).includes(SPIKE_LABEL));
    }
});

test('applyPrProjection: per-tick on Review does NOT re-add a human-removed HITL label', async () => {
    const items = [{ issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue', hitlLabel: true }];
    const deps = makeProjectionDeps({
        prByIssue: { 1: { number: 100 } },
        // human removed the HITL label from the PR (release gesture); only autopilot label remains
        prInfo: { 100: { isDraft: false, labels: [AUTOPILOT_LABEL] } },
        issueLabels: { 1: [AUTOPILOT_LABEL, HITL_LABEL] },
    });
    const state = { running: new Map() };
    await applyPrProjection(items, makeCfg(), state, () => {}, deps); // non-force (steady-state)
    // no HITL label add anywhere (release must survive)
    for (const e of deps.calls.editLabels) assert.ok(!(e.add || []).includes(HITL_LABEL));
    // draft unchanged (already Ready), so no toggle
    assert.deepEqual(deps.calls.setPrDraft, []);
});

test('applyPrProjection: HITL=No reconciles labels off and PR back to Draft', async () => {
    const items = [{ issue: 1, itemId: 'i1', status: 'In Progress', kind: 'Issue', hitlLabel: false, aiStatus: 'Implementing' }];
    const deps = makeProjectionDeps({
        prByIssue: { 1: { number: 100 } },
        prInfo: { 100: { isDraft: false, labels: [AUTOPILOT_LABEL, HITL_LABEL] } },
        issueLabels: { 1: [AUTOPILOT_LABEL, HITL_LABEL] },
    });
    const state = { running: new Map() };
    await applyPrProjection(items, makeCfg(), state, () => {}, deps);
    // PR back to Draft (was Ready)
    assert.deepEqual(deps.calls.setPrDraft, [{ prNumber: 100, action: 'draft' }]);
    // HITL label removed on issue and PR
    assert.ok(deps.calls.editLabels.find((e) => e.type === 'pr').remove.includes(HITL_LABEL));
    assert.ok(deps.calls.editLabels.find((e) => e.type === 'issue').remove.includes(HITL_LABEL));
});

test('applyPrProjection: skips running items (does not fight a live phase)', async () => {
    const items = [{ issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue', hitlLabel: true }];
    const deps = makeProjectionDeps({ prByIssue: { 1: { number: 100 } } });
    const state = { running: new Map([[1, { phase: 'review' }]]) };
    await applyPrProjection(items, makeCfg(), state, () => {}, deps);
    assert.deepEqual(deps.calls.editLabels, []);
    assert.deepEqual(deps.calls.setPrDraft, []);
    assert.deepEqual(deps.calls.sticky, []);
});

test('applyPrProjection: no PR yet -> only the issue label is reconciled', async () => {
    const items = [{ issue: 1, itemId: 'i1', status: 'Blocked', kind: 'Issue', hitlLabel: true }];
    const deps = makeProjectionDeps({ issueLabels: { 1: [AUTOPILOT_LABEL] } });
    const state = { running: new Map() };
    await applyPrProjection(items, makeCfg(), state, () => {}, deps);
    assert.deepEqual(deps.calls.setPrDraft, []);
    assert.deepEqual(deps.calls.sticky, []);
    const issueEdit = deps.calls.editLabels.find((e) => e.type === 'issue');
    assert.ok(issueEdit.add.includes(HITL_LABEL));
});

test('runTickOnce: runs tick once and returns its summary (ran:true)', async () => {
    const state = { paused: false, running: new Map(), ticking: false };
    let calls = 0;
    let tickingDuringRun = null;
    const fakeTick = async () => {
        calls += 1;
        tickingDuringRun = state.ticking; // re-entrancy flag must be held during the run
        return { paused: false, picked: [1, 2] };
    };
    const result = await runTickOnce(makeCfg(), state, () => {}, { tick: fakeTick });
    assert.equal(calls, 1);
    assert.equal(tickingDuringRun, true);
    assert.equal(result.ran, true);
    assert.equal(result.paused, false);
    assert.deepEqual(result.picked, [1, 2]);
    // flag released after completion
    assert.equal(state.ticking, false);
});

test('runTickOnce: re-entrancy guard returns busy (409) without calling tick', async () => {
    const state = { paused: false, running: new Map(), ticking: true }; // a tick is already in flight
    let calls = 0;
    const fakeTick = async () => { calls += 1; return { paused: false, picked: [] }; };
    const result = await runTickOnce(makeCfg(), state, () => {}, { tick: fakeTick });
    assert.equal(calls, 0);
    assert.equal(result.ran, false);
    assert.equal(result.busy, true);
});

test('runTickOnce: paused tick is a no-op surfaced in the response', async () => {
    const state = { paused: true, running: new Map(), ticking: false };
    const fakeTick = async () => ({ paused: true, picked: [] });
    const result = await runTickOnce(makeCfg(), state, () => {}, { tick: fakeTick });
    assert.equal(result.ran, true);
    assert.equal(result.paused, true);
    assert.deepEqual(result.picked, []);
});

test('runTickOnce: tick が throw してもプロセスを落とさず error:true で返し flag を解放（#949）', async () => {
    // 無人運用のため runTickOnce は tick 内の例外を再送出しない（main の while は try/catch を
    // 持たないので、reject すると daemon プロセスごと落ちる）。非認証エラーは log して継続する。
    const state = { paused: false, pausedBy: null, running: new Map(), ticking: false };
    const fakeTick = async () => { throw new Error('boom'); };
    const result = await runTickOnce(makeCfg(), state, () => {}, { tick: fakeTick });
    assert.equal(result.ran, false);
    assert.equal(result.error, true);
    assert.equal(state.ticking, false);
    // 非認証エラーで勝手に auto-pause しない
    assert.equal(state.paused, false);
    assert.equal(state.pausedBy, null);
});

test('runTickOnce: tick 途中の認証エラー（SSO 失効）は auto-pause へ合流し落ちない（#949）', async () => {
    const state = { paused: false, pausedBy: null, authError: null, running: new Map(), ticking: false };
    const fakeTick = async () => {
        const e = new Error('Command failed: /app/bin/bot-token');
        e.stderr = 'aws: Error when retrieving token from sso: Token has expired and refresh failed';
        throw e;
    };
    const result = await runTickOnce(makeCfg(), state, () => {}, { tick: fakeTick });
    assert.equal(result.ran, false);
    assert.equal(result.authPaused, true);
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'auth');
    assert.match(state.authError, /expired|bot-token/i);
    assert.equal(state.ticking, false);
});

// === プロセスレベルの安全網: installProcessSafetyNet / handleProcessError（#949/#953） ===

/** exit を記録するだけの fake process。テストで実プロセスを落とさないため必須。 */
function makeFakeProc() {
    const proc = new EventEmitter();
    proc.exits = [];
    proc.exit = (code) => proc.exits.push(code);
    return proc;
}

test('handleProcessError: 認証系エラーは auto-pause、非認証は exit(1)（#953）', () => {
    const { handleProcessError } = require('../src/daemon');
    // 認証系 → auto-pause（exit しない）
    const authState = { paused: false, pausedBy: null, authError: null, running: new Map() };
    const proc = makeFakeProc();
    const e = new Error('AWS 認証が失効/未設定のため Secrets Manager から秘密鍵を取得できません');
    handleProcessError(authState, e, () => {}, 'unhandledRejection', proc);
    assert.equal(authState.paused, true);
    assert.equal(authState.pausedBy, 'auth');
    assert.match(authState.authError, /失効/);
    assert.deepEqual(proc.exits, []); // 認証系は exit しない
    // 非認証 → auto-pause せず、log してから exit(1)（Node 準拠でクラッシュ扱い）
    const otherState = { paused: false, pausedBy: null, running: new Map() };
    const logs = [];
    handleProcessError(otherState, new Error('random glitch'), (m) => logs.push(m), 'uncaughtException', proc);
    assert.equal(otherState.paused, false);
    assert.equal(otherState.pausedBy, null);
    assert.ok(logs.some((m) => /random glitch/.test(m)));
    assert.deepEqual(proc.exits, [1]); // supervisor に再起動を委ねる
});

test('handleProcessError: 人間の pause を auth の自動処理で上書きしない（#949）', () => {
    const { handleProcessError } = require('../src/daemon');
    const proc = makeFakeProc();
    const state = { paused: true, pausedBy: 'human', authError: null, running: new Map() };
    handleProcessError(state, new Error('token has expired'), () => {}, 'unhandledRejection', proc);
    assert.equal(state.pausedBy, 'human'); // 上書きしない
    assert.equal(state.paused, true);
    assert.match(state.authError, /expired/); // エラーだけ surface
    assert.deepEqual(proc.exits, []); // 認証系は exit しない
});

test('installProcessSafetyNet: 認証系は auto-pause で耐え、非認証は exit(1) で supervisor に委ねる（#953）', () => {
    const { installProcessSafetyNet } = require('../src/daemon');
    const proc = makeFakeProc();
    const state = { paused: false, pausedBy: null, authError: null, running: new Map() };
    installProcessSafetyNet(state, () => {}, proc);
    assert.equal(proc.listenerCount('unhandledRejection'), 1);
    assert.equal(proc.listenerCount('uncaughtException'), 1);
    // 認証系の rejection を投げてもプロセスは落ちず auto-pause に落ちる
    proc.emit('unhandledRejection', Object.assign(new Error('bot-token failed'), {
        stderr: 'Token has expired and refresh failed',
    }));
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'auth');
    assert.deepEqual(proc.exits, []); // 認証系は exit しない
    // 非認証 rejection は exit(1)（auto-pause しない）
    state.paused = false; state.pausedBy = null;
    proc.emit('uncaughtException', new Error('some non-auth error'));
    assert.equal(state.paused, false);
    assert.equal(state.pausedBy, null);
    assert.deepEqual(proc.exits, [1]);
});

// === ストール worker の自動復帰: recoverStalledInFlightWorkers（#953 起動時 → #995 定常 tick） ===

/** autopilot-after の無い本文（stalled の復帰が読む・#3500） */
const NO_AFTER = async () => ({ base: null, after: [], assignee: null });

test('recoverStalledInFlightWorkers: worker 不在の in-flight を再ディスパッチ、生存中は触らない', async () => {
    const items = [
        // stalled（Implementing だが worker セッション無し）→ 再ディスパッチ
        { issue: 10, itemId: 'i10', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
        // 生存 worker あり（address-review セッションが tmux に残っている）→ 触らない
        { issue: 20, itemId: 'i20', status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: false },
        // 人間の判断待ち HITL（実作業系でない Triaging）→ 対象外
        { issue: 30, itemId: 'i30', status: 'In Progress', aiStatus: 'Triaging', hitlLabel: true },
        // Self-Reviewing（実作業系）+ worker 不在 → #995 で復帰対象に変更（review へ）
        { issue: 40, itemId: 'i40', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
    ];
    const dispatched = [];
    const state = { running: new Map() };
    const recovered = await recoverStalledInFlightWorkers(items, makeCfg(), state, () => {}, {
        listSessions: () => ['autopilot-address-review-20', 'other-session'],
        getDirectives: NO_AFTER,
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
    });
    assert.deepEqual(recovered, [
        { issue: 10, phase: 'implement', kind: 'stalled' },
        { issue: 40, phase: 'review', kind: 'stalled' },
    ]);
    assert.deepEqual(dispatched, [
        { issue: 10, phase: 'implement' },
        { issue: 40, phase: 'review' },
    ]);
});

test('#2582: implement の結果で Self-Reviewing になった直後の review は「stalled」と記録せず、受け渡しとして起動する', async () => {
    const items = [
        { issue: 2552, itemId: 'i2552', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
    ];
    const logs = [];
    const dispatched = [];
    // この daemon が直前に implement の結果（AI Status=Self-Reviewing）を反映した
    const state = { running: new Map(), handOffs: new Map([[2552, 'Self-Reviewing']]) };
    const recovered = await recoverStalledInFlightWorkers(items, makeCfg(), state, (m) => logs.push(m), {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
    });
    assert.deepEqual(dispatched, [{ issue: 2552, phase: 'review' }]);
    assert.deepEqual(recovered, [{ issue: 2552, phase: 'review', kind: 'handoff' }]);
    assert.ok(logs.every((m) => !/stalled/.test(m)), `stalled と記録しない: ${logs.join(' / ')}`);
    assert.ok(logs.some((m) => /#2552: .*受け渡し.*review/.test(m)), logs.join(' / '));
    assert.equal(state.handOffs.has(2552), false, '起動したら受け渡しの記録を消す');
});

test('#2582: daemon の再起動などで worker がいない In Progress（反映の記録なし）は、これまでどおり stalled として復帰する', async () => {
    const items = [
        { issue: 2555, itemId: 'i2555', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
        { issue: 2556, itemId: 'i2556', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
    ];
    const logs = [];
    const dispatched = [];
    // 再起動直後の state（handOffs が空）。Implementing は記録があっても AI Status が違えば stalled
    const state = { running: new Map(), handOffs: new Map([[2556, 'Self-Reviewing']]) };
    const recovered = await recoverStalledInFlightWorkers(items, makeCfg(), state, (m) => logs.push(m), {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
    });
    assert.deepEqual(dispatched, [{ issue: 2555, phase: 'review' }, { issue: 2556, phase: 'implement' }]);
    assert.deepEqual(recovered.map((r) => r.kind), ['stalled', 'stalled']);
    assert.ok(logs.some((m) => /#2555: stalled in-flight worker/.test(m)));
    assert.ok(logs.some((m) => /stalled recovery: 2 件を再ディスパッチ/.test(m)));
});

test('#2582: rememberHandOff は実作業系 AI Status になった結果だけを覚え、そうでない結果で古い記録を消す', () => {
    const state = {};
    rememberHandOff(state, 1, [{ field: 'Status', value: 'In Progress' }, { field: 'AI Status', value: 'Self-Reviewing' }]);
    assert.equal(state.handOffs.get(1), 'Self-Reviewing');
    // review の done → Status=Review（stalled 復帰の対象外）で記録は消える
    rememberHandOff(state, 1, [{ field: 'Status', value: 'Review' }, { field: 'AI Status', value: null }]);
    assert.equal(state.handOffs.has(1), false);
});

test('#972 回帰: In Progress + Addressing Comments + 🙋 HITL + worker 不在 → address-review へ再ディスパッチ', async () => {
    // Blocked マーキングが SSO 失効で失敗し 🙋 だけ残った残渣（#972）。worker 不在なら
    // 人間の番ではなく異常終了の残渣として address-review へ再開する。
    const items = [
        { issue: 973, itemId: 'i973', status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: true },
    ];
    const dispatched = [];
    const recovered = await recoverStalledInFlightWorkers(items, makeCfg(), { running: new Map() }, () => {}, {
        listSessions: () => [], // worker 不在
        getDirectives: NO_AFTER,
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
    });
    assert.deepEqual(recovered, [{ issue: 973, phase: 'address-review', kind: 'stalled' }]);
    assert.deepEqual(dispatched, [{ issue: 973, phase: 'address-review' }]);
});

test('recoverStalledInFlightWorkers: in-memory running の item は再開しない（tmux 不在でも）', async () => {
    // 定常 tick では in-memory running が最新。tmux セッション名が拾えなくても
    // running に居れば「走行中」なので横取りしない（live = running ∪ tmux のユニオン）。
    const items = [
        { issue: 50, itemId: 'i50', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
    ];
    const dispatched = [];
    const state = { running: new Map([[50, { phase: 'implement' }]]) };
    const recovered = await recoverStalledInFlightWorkers(items, makeCfg(), state, () => {}, {
        listSessions: () => [], // tmux では見えない
        getDirectives: NO_AFTER,
        dispatch: (item) => dispatched.push(item.issue),
    });
    assert.deepEqual(recovered, []);
    assert.deepEqual(dispatched, []);
});

test('recoverStalledInFlightWorkers: 並行上限を尊重し、溢れた分は再開しない（#995）', async () => {
    // Self-Reviewing の happy-path が毎 tick recovery に載っても capacity を跨がないこと。
    const items = [
        { issue: 61, itemId: 'i61', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
        { issue: 62, itemId: 'i62', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
        { issue: 63, itemId: 'i63', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
    ];
    const dispatched = [];
    const state = { running: new Map() };
    const cfg = { ...makeCfg(), concurrency: 2 };
    const recovered = await recoverStalledInFlightWorkers(items, cfg, state, () => {}, {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        // 本物の dispatch と同じく running を同期 set する double（capacity カウントの前提）
        dispatch: (item) => { dispatched.push(item.issue); state.running.set(item.issue, {}); },
    });
    assert.equal(recovered.length, 2, '空き容量 2 の分だけ再開する');
    assert.deepEqual(dispatched, [61, 62]);
    assert.equal(state.running.size, 2);
});

test('recoverStalledInFlightWorkers: 既に capacity 一杯なら 1 件も再開しない（#995）', async () => {
    const items = [
        { issue: 71, itemId: 'i71', status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: true },
    ];
    const dispatched = [];
    const state = { running: new Map([[99, { phase: 'implement' }], [98, { phase: 'review' }]]) };
    const cfg = { ...makeCfg(), concurrency: 2 };
    const recovered = await recoverStalledInFlightWorkers(items, cfg, state, () => {}, {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        dispatch: (item) => { dispatched.push(item.issue); state.running.set(item.issue, {}); },
    });
    assert.deepEqual(recovered, []);
    assert.deepEqual(dispatched, []);
});

test('recoverStalledInFlightWorkers: enroll フィルタ（自分がオーナーの item だけ復帰）', async () => {
    const items = [
        { issue: 11, itemId: 'i11', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, assignees: ['alice'] },
        { issue: 12, itemId: 'i12', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, assignees: ['bob'] },
    ];
    const dispatched = [];
    const cfg = { ...makeCfg(), assignee: 'alice' };
    await recoverStalledInFlightWorkers(items, cfg, { running: new Map() }, () => {}, {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        dispatch: (item) => dispatched.push(item.issue),
    });
    assert.deepEqual(dispatched, [11]); // bob の 12 は復帰しない
});

// === #3500: stalled の復帰でも autopilot-after を守る・/stop のあとに起動し直さない ===

test('#3500: stalled の復帰は autopilot-after が解けていなければ起動せず、待ちを waits に書く', async () => {
    // 手順: Blocked・Implementing・🙋 の #3470 から 🙋 を外し、Status を In Progress にした（先行の #3481 は開いたまま）
    const items = [
        { issue: 3470, itemId: 'i3470', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
        { issue: 3481, itemId: 'i3481', status: 'In Progress', aiStatus: 'Triaging', hitlLabel: true },
    ];
    const dispatched = [];
    const logs = [];
    const waits = new Map();
    const recovered = await recoverStalledInFlightWorkers(items, makeCfg(), { running: new Map() }, (m) => logs.push(m), {
        listSessions: () => [],
        getDirectives: async (n) => ({ base: null, after: n === 3470 ? [3481] : [], assignee: null }),
        getIssueStates: async () => { throw new Error('Project にある依存は問い合わせない'); },
        dispatch: (item) => dispatched.push(item.issue),
        waits,
    });
    assert.deepEqual(dispatched, []);
    assert.deepEqual(recovered, []);
    assert.deepEqual(waits.get(3470), [3481]);
    assert.ok(logs.some((m) => /#3470: autopilot-after 待ち.*#3481/.test(m)), logs.join(' / '));
});

test('#3500: stalled の復帰は依存が済んでいれば起動し、waits に空を書く（⏳ を外す）', async () => {
    const items = [
        { issue: 3470, itemId: 'i3470', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
        { issue: 3481, itemId: 'i3481', status: 'Close', aiStatus: null, hitlLabel: false },
    ];
    const dispatched = [];
    const waits = new Map();
    await recoverStalledInFlightWorkers(items, makeCfg(), { running: new Map() }, () => {}, {
        listSessions: () => [],
        getDirectives: async () => ({ base: null, after: [3481], assignee: null }),
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
        waits,
    });
    assert.deepEqual(dispatched, [{ issue: 3470, phase: 'implement' }]);
    assert.deepEqual(waits.get(3470), []);
});

test('#3500: stalled の復帰は本文を一度も取れていない item を起動しない（fail-closed）', async () => {
    const items = [{ issue: 7, itemId: 'i7', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false }];
    const dispatched = [];
    await recoverStalledInFlightWorkers(items, makeCfg(), { running: new Map() }, () => {}, {
        listSessions: () => [],
        getDirectives: async () => ({ base: null, after: [], assignee: null, unavailable: true }),
        dispatch: (item) => dispatched.push(item.issue),
    });
    assert.deepEqual(dispatched, []);
});

test('#3500: POST /stop で止めた Issue は、次の tick の stalled の復帰で起動し直さない', async () => {
    const items = [{ issue: 3470, itemId: 'i3470', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false }];
    const dispatched = [];
    const state = { running: new Map(), stopRequests: new Set([3470]) };
    await recoverStalledInFlightWorkers(items, makeCfg(), state, () => {}, {
        listSessions: () => [], getDirectives: NO_AFTER, dispatch: (item) => dispatched.push(item.issue),
    });
    assert.deepEqual(dispatched, []);
    assert.ok(state.stopRequests.has(3470), 'In Progress のあいだは印を残す');
    // dispatch が Blocked にしたら印は役目を終える
    await recoverStalledInFlightWorkers([{ ...items[0], status: 'Blocked' }], makeCfg(), state, () => {}, {
        listSessions: () => [], getDirectives: NO_AFTER, dispatch: (item) => dispatched.push(item.issue),
    });
    assert.equal(state.stopRequests.has(3470), false);
    assert.deepEqual(dispatched, []);
});

test('#3500: POST /stop は止めた印を残してセッションを消し、running は dispatch に任せる', async () => {
    const runner = require('../src/runner');
    const killed = [];
    runner.configureRunner({}, () => {}, { createTerminal: () => ({ kind: 'fake', killSession: (s) => killed.push(s) }) });
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, now: () => 1 };
    const state = { paused: false, running: new Map([[3470, { phase: 'implement', session: 'autopilot-implement-3470' }]]) };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const r = await httpRequestJson(port, 'POST', '/stop?issue=3470');
        assert.strictEqual(r.status, 200);
        assert.deepStrictEqual(killed, ['autopilot-implement-3470']);
        assert.ok(state.stopRequests.has(3470));
        assert.ok(state.running.has(3470), 'running は dispatch の finally が消す');
        const none = await httpRequestJson(port, 'POST', '/stop?issue=1');
        assert.strictEqual(none.status, 404);
        assert.equal(state.stopRequests.has(1), false);
        // 割り込みの resolve-conflict には dispatch の印を付けない（読む run が無く、残り続けるため）。
        // かわりに resolve-conflict の印（state.conflictStops）を付け、runConflictResolver が読む（#3506）
        state.running.set(5, { phase: 'resolve-conflict', session: 'autopilot-resolve-conflict-5' });
        const rc = await httpRequestJson(port, 'POST', '/stop?issue=5');
        assert.strictEqual(rc.status, 200);
        assert.deepStrictEqual(killed, ['autopilot-implement-3470', 'autopilot-resolve-conflict-5']);
        assert.equal(state.stopRequests.has(5), false);
        assert.ok(state.conflictStops.has(5));
        assert.equal(state.conflictStops.has(3470), false);
    } finally {
        server.close();
        runner.configureRunner({}, () => {}, { createTerminal: () => require('../src/terminal').createTmuxBackend() });
    }
});

test('#3500: 空きが無いときも ⏳ 付きの stalled の item は依存を判定し、⏳ の付いていない item は読まない', async () => {
    const { WAITING_LABEL } = require('../src/phases');
    const items = [
        { issue: 1, itemId: 'i1', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, labels: [WAITING_LABEL] },
        { issue: 2, itemId: 'i2', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, labels: [WAITING_LABEL] },
        { issue: 3, itemId: 'i3', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, labels: [] },
        { issue: 9, itemId: 'i9', status: 'In Progress', aiStatus: 'Triaging', hitlLabel: true },
    ];
    const state = { running: new Map([[100, {}]]) };
    const cfg = { ...makeCfg(), concurrency: 1 };
    const dispatched = [];
    const read = [];
    const waits = new Map();
    await recoverStalledInFlightWorkers(items, cfg, state, () => {}, {
        listSessions: () => [],
        getDirectives: async (n) => { read.push(n); return { base: null, after: n === 1 ? [9] : [], assignee: null }; },
        dispatch: (item) => dispatched.push(item.issue),
        waits,
    });
    assert.deepEqual(dispatched, [], '空きが無いので起動しない');
    assert.deepEqual(read.sort(), [1, 2]);
    assert.deepEqual(waits.get(1), [9], '依存が開いている → ⏳ を保つ');
    assert.deepEqual(waits.get(2), [], '依存が済んだ → ⏳ を外す（起動は空いた tick）');
    assert.equal(waits.has(3), false);
});

test('#3500: stalled の復帰で本文が取れない item は waits に null（⏳ を付け外ししない）', async () => {
    const items = [{ issue: 7, itemId: 'i7', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false }];
    const waits = new Map();
    await recoverStalledInFlightWorkers(items, makeCfg(), { running: new Map() }, () => {}, {
        listSessions: () => [],
        getDirectives: async () => ({ base: null, after: [], assignee: null, unavailable: true }),
        dispatch: () => assert.fail('起動しない'),
        waits,
    });
    assert.equal(waits.get(7), null);
});

test('recoverOrphanedWorkers: 起動時ラッパは items を fetch して core へ委譲する', async () => {
    const items = [
        { issue: 10, itemId: 'i10', status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
    ];
    const dispatched = [];
    const recovered = await recoverOrphanedWorkers(makeCfg(), { running: new Map() }, () => {}, {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        listItems: async () => items,
        readToken: async () => 't',
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
    });
    assert.deepEqual(recovered, [{ issue: 10, phase: 'implement', kind: 'stalled' }]);
    assert.deepEqual(dispatched, [{ issue: 10, phase: 'implement' }]);
});

for (const pausedBy of ['human', 'auth', 'usage']) {
    test(`recoverOrphanedWorkers: 一時停止中（${pausedBy}）は in-flight の孤児がいても dispatch しない（#4158）`, async () => {
        const items = [
            { issue: 10, itemId: 'i10', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
        ];
        const logs = [];
        let polled = false;
        const recovered = await recoverOrphanedWorkers(makeCfg(), { running: new Map(), paused: true, pausedBy }, (m) => logs.push(m), {
            listSessions: () => [],
            getDirectives: NO_AFTER,
            listItems: async () => { polled = true; return items; },
            readToken: async () => 't',
            dispatch: () => assert.fail('一時停止中は起こさない'),
        });
        assert.deepEqual(recovered, []);
        assert.equal(polled, false);
        assert.ok(logs.some((m) => /orphan recovery: paused/.test(m)));
    });
}

test('recoverOrphanedWorkers: 一時停止していなければ Self-Reviewing の孤児を review へ再ディスパッチする（#4158）', async () => {
    const items = [
        { issue: 11, itemId: 'i11', status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },
    ];
    const dispatched = [];
    const recovered = await recoverOrphanedWorkers(makeCfg(), { running: new Map(), paused: false, pausedBy: null }, () => {}, {
        listSessions: () => [],
        getDirectives: NO_AFTER,
        listItems: async () => items,
        readToken: async () => 't',
        dispatch: (item) => dispatched.push({ issue: item.issue, phase: item.phase }),
    });
    assert.deepEqual(dispatched, [{ issue: 11, phase: 'review' }]);
    assert.equal(recovered.length, 1);
});

test('recoverOrphanedWorkers: poll 失敗でも落ちず空配列を返す', async () => {
    const logs = [];
    const recovered = await recoverOrphanedWorkers(makeCfg(), { running: new Map() }, (m) => logs.push(m), {
        listSessions: () => [],
        listItems: async () => { throw new Error('poll boom'); },
        readToken: async () => 't',
        dispatch: () => { throw new Error('should not dispatch'); },
    });
    assert.deepEqual(recovered, []);
    assert.ok(logs.some((m) => /poll boom/.test(m)));
});

test('applyPrProjection: a failing item does not block others', async () => {
    const items = [
        { issue: 1, itemId: 'i1', status: 'Review', kind: 'Issue', hitlLabel: true },
        { issue: 2, itemId: 'i2', status: 'In Progress', kind: 'Issue', hitlLabel: false },
    ];
    const deps = makeProjectionDeps({
        prByIssue: { 1: { number: 100 }, 2: { number: 200 } },
        prInfo: { 100: { isDraft: true, labels: [] }, 200: { isDraft: true, labels: [AUTOPILOT_LABEL] } },
        issueLabels: { 1: [], 2: [AUTOPILOT_LABEL] },
    });
    const origGetPrInfo = deps.getPrInfo;
    deps.getPrInfo = (repo, n) => { if (n === 100) throw new Error('boom'); return origGetPrInfo(repo, n); };
    const state = { running: new Map() };
    await applyPrProjection(items, makeCfg(), state, () => {}, deps);
    // issue 2 still processed (sticky on PR 200)
    assert.ok(deps.calls.sticky.some((s) => s.prNumber === 200));
});

// === #821: applyDodHandoffs（DoD 引き継ぎ生成） ===

/** Build an injectable double for applyDodHandoffs that records posted comments. */
function makeDodDeps({ prByIssue = {}, commentsByPr = {}, issueBody = {} } = {}) {
    const calls = { posted: [] };
    return {
        calls,
        token: 't',
        findPrForIssue: (repo, issue) => prByIssue[issue] || null,
        listIssueComments: (repo, prNumber) => commentsByPr[prNumber] || [],
        getIssueBody: (repo, issue) => issueBody[issue] || '',
        postIssueComment: (repo, prNumber, body) => calls.posted.push({ prNumber, body }),
    };
}

test('applyDodHandoffs: DoD leaf with PR + no handoff -> posts one handoff comment', async () => {
    const items = [{ issue: 631, itemId: 'i', status: 'DoD', kind: 'Issue', hitlLabel: true }];
    const deps = makeDodDeps({
        prByIssue: { 631: { number: 818, branch: 'topic/autopilot-631' } },
        commentsByPr: { 818: [{ id: 1, body: '🚀 Preview deployed (stg API): https://preview.smalruby.app/topic-autopilot-631/' }] },
        issueBody: { 631: '## DoD\n\n- [ ] ボタンが表示される\n\n## 備考\nx' },
    });
    const state = { running: new Map() };
    await applyDodHandoffs(items, makeCfg(), state, () => {}, deps);
    assert.equal(deps.calls.posted.length, 1);
    assert.equal(deps.calls.posted[0].prNumber, 818);
    assert.match(deps.calls.posted[0].body, /<!-- autopilot:dod-handoff issue=631 pr=818 -->/);
    assert.match(deps.calls.posted[0].body, /https:\/\/preview\.smalruby\.app\/topic-autopilot-631\//);
    assert.match(deps.calls.posted[0].body, /- \[ \] ボタンが表示される/);
});

test('applyDodHandoffs: idempotent — existing handoff comment is not reposted', async () => {
    const items = [{ issue: 631, itemId: 'i', status: 'DoD', kind: 'Issue', hitlLabel: true }];
    const deps = makeDodDeps({
        prByIssue: { 631: { number: 818, branch: 'b' } },
        commentsByPr: { 818: [{ id: 1, body: '<!-- autopilot:dod-handoff issue=631 pr=818 -->\nalready here' }] },
        issueBody: { 631: '## DoD\n- [ ] x' },
    });
    const state = { running: new Map() };
    await applyDodHandoffs(items, makeCfg(), state, () => {}, deps);
    assert.equal(deps.calls.posted.length, 0);
});

test('applyDodHandoffs: 画面を撮る前と、画面を撮って渡した PR には書かない（#6118）', async () => {
    const { renderSortComment } = require('../src/screen-sort');
    const user = { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 };
    const sort = { kind: 'human', reason: 'r', points: [], once: true, when: 'next', head: 'aaaaaaa' };
    const items = [{ issue: 1, status: 'DoD', aiStatus: 'Running DoD', kind: 'Issue', hitlLabel: false },
        { issue: 2, status: 'DoD', kind: 'Issue', hitlLabel: true }, { issue: 3, status: 'DoD', kind: 'Issue', hitlLabel: true }];
    const deps = makeDodDeps({
        prByIssue: { 1: { number: 11, branch: 'b' }, 2: { number: 12, branch: 'b' }, 3: { number: 13, branch: 'b' } },
        commentsByPr: { 12: [{ id: 1, user, body: renderSortComment({ ...sort, shot: 'aaaaaaa' }) }], 13: [{ id: 1, user, body: renderSortComment(sort) }] },
    });
    await applyDodHandoffs(items, makeCfg(), { running: new Map() }, () => {}, deps);
    assert.deepEqual(deps.calls.posted.map((c) => c.prNumber), [13], '手で DoD にしたものには、いままでどおり書く');
});

test('applyDodHandoffs: skips non-DoD, EPIC, Task, no-PR, and running items', async () => {
    const items = [
        { issue: 1, status: 'Review', kind: 'Issue' }, // not DoD
        { issue: 2, status: 'DoD', kind: 'EPIC' }, // EPIC
        { issue: 3, status: 'DoD', kind: 'Issue' }, // no PR
        { issue: 4, status: 'DoD', kind: 'Issue' }, // running
        { issue: 5, status: 'DoD', kind: 'Task' }, // Kind=Task（#4642）
    ];
    const pr = { number: 404, branch: 'b' };
    const body = '## DoD\n- [ ] y';
    const deps = makeDodDeps({ prByIssue: { 4: pr, 5: pr }, issueBody: { 4: body, 5: body } });
    const state = { running: new Map([[4, { phase: 'address-review' }]]) };
    await applyDodHandoffs(items, makeCfg(), state, () => {}, deps);
    assert.equal(deps.calls.posted.length, 0);
});

test('applyDodHandoffs: a failing item does not block others', async () => {
    const items = [
        { issue: 1, status: 'DoD', kind: 'Issue' }, // findPr throws
        { issue: 2, status: 'DoD', kind: 'Issue' }, // ok -> posts
    ];
    const deps = makeDodDeps({
        prByIssue: { 2: { number: 200, branch: 'b' } },
        commentsByPr: { 200: [] },
        issueBody: { 2: '## DoD\n- [ ] z' },
    });
    const origFind = deps.findPrForIssue;
    deps.findPrForIssue = (repo, issue) => { if (issue === 1) throw new Error('boom'); return origFind(repo, issue); };
    const state = { running: new Map() };
    await applyDodHandoffs(items, makeCfg(), state, () => {}, deps);
    assert.deepEqual(deps.calls.posted.map((p) => p.prNumber), [200]);
});

// === ラベル整合: applyLabelHealing（🤖 autopilot 担保 + 🧭 tracking トラッカー化） ===

test('applyLabelHealing: 非終端 item に 🤖 を、分解済み EPIC には 🧭 も担保。終端/付与済み/実行中はスキップ', async () => {
    const { TRACKING_LABEL, AUTOPILOT_LABEL } = require('../src/phases');
    const items = [
        { issue: 1, status: 'In Progress', kind: 'EPIC', labels: [] }, // 分解済み → 🤖 + 🧭
        { issue: 2, status: 'In Progress', kind: 'EPIC', labels: [AUTOPILOT_LABEL, TRACKING_LABEL] }, // 完備
        { issue: 3, status: 'Close', kind: 'EPIC', labels: [] }, // 終端 → 触らない
        { issue: 4, status: 'In Progress', kind: 'Issue', labels: [] }, // leaf → 🤖 のみ
        { issue: 5, status: 'Backlog', kind: 'EPIC', labels: [] }, // 実行中 → 触らない
        { issue: 6, status: 'Review', kind: 'Issue', labels: [AUTOPILOT_LABEL] }, // 完備
    ];
    const added = [];
    const state = { running: new Map([[5, { phase: 'decompose' }]]) };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: () => ({ 1: { subIssues: { total: 3, completed: 1, percent: 33 } } }),
        editLabels: (repo, number, type, diff) => added.push({ number, type, ...diff }),
    });
    assert.deepEqual(added, [
        { number: 1, type: 'issue', add: [AUTOPILOT_LABEL, TRACKING_LABEL] },
        { number: 4, type: 'issue', add: [AUTOPILOT_LABEL] },
    ]);
});

test('applyLabelHealing: 🔬 spike を状態から付け外しし、閉じた item からは外す（#1315）', async () => {
    const { SPIKE_LABEL } = require('../src/phases');
    const items = [
        { issue: 1, status: 'Backlog', aiStatus: 'Discussing', hitlLabel: true, kind: 'Issue', labels: [AUTOPILOT_LABEL] },
        { issue: 2, status: 'In Progress', aiStatus: 'Implementing', kind: 'Issue', labels: [AUTOPILOT_LABEL, SPIKE_LABEL] },
        { issue: 3, status: 'Close', aiStatus: 'Discussing', kind: 'Issue', labels: [AUTOPILOT_LABEL, SPIKE_LABEL] },
        { issue: 4, status: 'Close', kind: 'Issue', labels: [] }, // 終端・spike なし → 触らない
    ];
    const edits = [];
    await applyLabelHealing(items, makeCfg(), { running: new Map() }, () => {}, {
        token: 't',
        readToken: 'r',
        editLabels: (repo, number, type, diff) => edits.push({ number, ...diff }),
    });
    assert.deepEqual(edits, [
        { number: 1, add: [SPIKE_LABEL] },
        { number: 2, remove: [SPIKE_LABEL] },
        { number: 3, remove: [SPIKE_LABEL] },
    ]);
});

test('applyLabelHealing: 未分解 EPIC に 🧭 tracking を付けない（decompose デッドロック回帰・#1130）', async () => {
    const { TRACKING_LABEL, AUTOPILOT_LABEL } = require('../src/phases');
    // #1129 の状況: decompose が分解案 HITL で停止中（sub-issue はまだ 0 件）
    const items = [{ issue: 1129, status: 'In Progress', aiStatus: 'Decomposing', kind: 'EPIC', hitlLabel: true, labels: [] }];
    const added = [];
    const state = { running: new Map() };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: () => ({ 1129: { subIssues: { total: 0, completed: 0, percent: 0 } } }),
        editLabels: (repo, number, type, diff) => added.push({ number, type, ...diff }),
    });
    assert.deepEqual(added, [{ number: 1129, type: 'issue', add: [AUTOPILOT_LABEL] }]);
    assert.ok(!added.some((a) => (a.add || []).includes(TRACKING_LABEL)));
});

test('applyLabelHealing: 人間が外した 🙋 HITL を再付与しない（#1130）', async () => {
    const { HITL_LABEL: HL, AUTOPILOT_LABEL } = require('../src/phases');
    const items = [
        // Project 上は HITL だが人間が 🙋 を外した（= 解除シグナル）→ healing は触らない
        { issue: 1, status: 'Review', kind: 'Issue', hitlLabel: true, labels: [AUTOPILOT_LABEL] },
        { issue: 2, status: 'Blocked', kind: 'Issue', hitlLabel: true, labels: [AUTOPILOT_LABEL] },
        // 🙋 が残っているが Project 上は非 HITL → 除去も healing の責務ではない（面同期が行う）
        { issue: 3, status: 'Sprint Backlog', kind: 'Issue', hitlLabel: false, labels: [AUTOPILOT_LABEL, HL] },
    ];
    const calls = [];
    const state = { running: new Map() };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: () => ({}),
        editLabels: (repo, number, type, diff) => calls.push({ number, ...diff }),
    });
    assert.deepEqual(calls, []);
});

test('applyLabelHealing: sub-issue 件数は board キャッシュを優先し、不足分だけバッチ取得する（#1130）', async () => {
    const { TRACKING_LABEL, AUTOPILOT_LABEL } = require('../src/phases');
    const items = [
        { issue: 1, status: 'In Progress', kind: 'EPIC', labels: [] }, // board キャッシュ済み（分解済み）
        { issue: 2, status: 'In Progress', kind: 'EPIC', labels: [] }, // キャッシュ外 → 取得
    ];
    const fetched = [];
    const added = [];
    const state = {
        running: new Map(),
        board: { items: [{ issue: 1, subIssues: { total: 2, completed: 0, percent: 0 } }] },
    };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: (repo, nums) => {
            fetched.push(...nums);
            return { 2: { subIssues: { total: 0, completed: 0, percent: 0 } } };
        },
        editLabels: (repo, number, type, diff) => added.push({ number, ...diff }),
    });
    assert.deepEqual(fetched, [2], 'board キャッシュにある item は再取得しない');
    assert.deepEqual(added, [
        { number: 1, add: [AUTOPILOT_LABEL, TRACKING_LABEL] },
        { number: 2, add: [AUTOPILOT_LABEL] },
    ]);
});

test('applyLabelHealing: sub-issue 件数の取得失敗でも 🤖 担保は続行し 🧭 は付けない（#1130）', async () => {
    const { TRACKING_LABEL, AUTOPILOT_LABEL } = require('../src/phases');
    const items = [{ issue: 1, status: 'In Progress', kind: 'EPIC', labels: [] }];
    const added = [];
    const state = { running: new Map() };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: () => { throw new Error('boom'); },
        editLabels: (repo, number, type, diff) => added.push({ number, ...diff }),
    });
    assert.deepEqual(added, [{ number: 1, add: [AUTOPILOT_LABEL] }]);
    assert.ok(!added.some((a) => a.add.includes(TRACKING_LABEL)));
});

test('applyLabelHealing: レート残量が僅少なら sub-issue 件数の追加 read を撃たない（🤖 担保は継続）', async () => {
    const { TRACKING_LABEL, AUTOPILOT_LABEL } = require('../src/phases');
    const items = [{ issue: 1, status: 'In Progress', kind: 'EPIC', labels: [] }];
    const added = [];
    let fetched = 0;
    const state = { running: new Map(), ratePlan: { skipLowPriority: true, minRemaining: 42 } };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: () => { fetched += 1; return {}; },
        editLabels: (repo, number, type, diff) => added.push({ number, ...diff }),
    });
    assert.equal(fetched, 0, 'レート僅少時は enrichment を撃たない');
    assert.deepEqual(added, [{ number: 1, add: [AUTOPILOT_LABEL] }]);
    assert.ok(!added.some((a) => a.add.includes(TRACKING_LABEL)));
});

// === decompose 完了後の sub-issue Project フィールド補完（#914） ===

test('applyDecomposeSubIssueSetup: 新規 sub-issue に Status/Kind/Size を設定する (#914)', async () => {
    const result = {
        issue: 906, phase: 'decompose', signal: 'done', summary: 's',
        createdSubIssues: [910, 911], subIssueSizes: { 910: 'small', 911: 'middle' },
    };
    const applied = [];
    await applyDecomposeSubIssueSetup(result, makeCfg(), () => {}, {
        token: 't',
        addIssue: (owner, project, repo, num) => `item-${num}`,
        listItems: () => [],
        applyIntents: (ctx, itemId, intents) => {
            applied.push({ itemId, intents });
            return intents.map(i => `${i.field}=${i.value}`);
        },
    });
    assert.deepEqual(applied, [
        {
            itemId: 'item-910',
            intents: [
                { field: 'Status', value: 'Sprint Backlog' },
                { field: 'Kind', value: 'Issue' },
                { field: 'Size', value: 'small' },
            ],
        },
        {
            itemId: 'item-911',
            intents: [
                { field: 'Status', value: 'Sprint Backlog' },
                { field: 'Kind', value: 'Issue' },
                { field: 'Size', value: 'middle' },
            ],
        },
    ]);
});

test('applyDecomposeSubIssueSetup: createdSubIssues が空なら何もしない (#914)', async () => {
    const result = { issue: 906, phase: 'decompose', signal: 'done', summary: 's', createdSubIssues: [] };
    const calls = [];
    await applyDecomposeSubIssueSetup(result, makeCfg(), () => {}, {
        token: 't',
        addIssue: () => { calls.push('addIssue'); },
        listItems: () => { calls.push('listItems'); return []; },
        applyIntents: () => { calls.push('applyIntents'); },
    });
    assert.deepEqual(calls, []);
});

test('applyDecomposeSubIssueSetup: 既に値が入っている項目は上書きしない（冪等・#914）', async () => {
    const result = {
        issue: 906, phase: 'decompose', signal: 'done', summary: 's',
        createdSubIssues: [910], subIssueSizes: { 910: 'small' },
    };
    const applied = [];
    await applyDecomposeSubIssueSetup(result, makeCfg(), () => {}, {
        token: 't',
        addIssue: () => 'item-910',
        listItems: () => [{ issue: 910, status: 'Sprint Backlog', kind: 'Issue', size: 'large' }],
        applyIntents: (ctx, itemId, intents) => { applied.push(intents); },
    });
    assert.deepEqual(applied, []);
});

test('applyDecomposeSubIssueSetup: 1 件の失敗は他の sub-issue を止めない (#914)', async () => {
    const result = {
        issue: 906, phase: 'decompose', signal: 'done', summary: 's',
        createdSubIssues: [910, 911], subIssueSizes: {},
    };
    const applied = [];
    await applyDecomposeSubIssueSetup(result, makeCfg(), () => {}, {
        token: 't',
        addIssue: (owner, project, repo, num) => { if (num === 910) throw new Error('boom'); return `item-${num}`; },
        listItems: () => [],
        applyIntents: (ctx, itemId) => { applied.push(itemId); },
    });
    assert.deepEqual(applied, ['item-911']);
});

test('applyLabelHealing: 1 件の失敗は他を止めない', async () => {
    const items = [
        { issue: 1, status: 'Backlog', kind: 'EPIC', labels: [] },
        { issue: 2, status: 'Backlog', kind: 'EPIC', labels: [] },
    ];
    const added = [];
    const state = { running: new Map() };
    await applyLabelHealing(items, makeCfg(), state, () => {}, {
        token: 't',
        readToken: 'r',
        getBoardEnrichment: () => ({}),
        editLabels: (repo, number) => { if (number === 1) throw new Error('boom'); added.push(number); },
    });
    assert.deepEqual(added, [2]);
});

// === ⏳ waiting ラベル: applyAfterWaitLabels（autopilot-after ゲート可視化） ===

test('applyAfterWaitLabels: 待ち=付与 / 解決=除去 / 変化なし・examined 外はスキップ', async () => {
    const { WAITING_LABEL } = require('../src/phases');
    const candidates = [
        { issue: 1, labels: [] }, // 待ち & ラベル無し → add
        { issue: 2, labels: [WAITING_LABEL] }, // 解決 & ラベル有り → remove
        { issue: 3, labels: [WAITING_LABEL] }, // 待ち継続 & ラベル有り → 無操作
        { issue: 4, labels: [] }, // 解決 & ラベル無し → 無操作
        { issue: 5, labels: [] }, // examined 外（waitingByIssue に無い）→ スキップ
    ];
    const waitingByIssue = new Map([[1, true], [2, false], [3, true], [4, false]]);
    const calls = [];
    await applyAfterWaitLabels(candidates, waitingByIssue, makeCfg(), () => {}, {
        token: 't',
        editLabels: (repo, number, type, diff) => calls.push({ number, ...diff }),
    });
    assert.deepEqual(calls, [
        { number: 1, add: [WAITING_LABEL] },
        { number: 2, remove: [WAITING_LABEL] },
    ]);
});

test('applyAfterWaitLabels: 付け外しが無ければ token も取らない（副作用ゼロ）', async () => {
    const { WAITING_LABEL } = require('../src/phases');
    const candidates = [{ issue: 3, labels: [WAITING_LABEL] }];
    const waitingByIssue = new Map([[3, true]]); // 変化なし
    let tokenAsked = false;
    await applyAfterWaitLabels(candidates, waitingByIssue, makeCfg(), () => {}, {
        get token() { tokenAsked = true; return 't'; },
        editLabels: () => { throw new Error('should not be called'); },
    });
    assert.equal(tokenAsked, false);
});

test('collectHitlAfterWaits: 🙋 の item も依存が開いていれば ⏳ を付け、閉じたら外す（#2970）', async () => {
    const { WAITING_LABEL } = require('../src/phases');
    const items = [
        { issue: 2881, status: 'Sprint Backlog', hitlLabel: true, labels: [] }, // 依存が開いている → 付ける
        { issue: 2884, status: 'Backlog', hitlLabel: true, labels: [WAITING_LABEL] }, // 依存が閉じた → 外す
        { issue: 2890, status: 'Sprint Backlog', hitlLabel: true, labels: [] }, // 本文を取れない → 触らない
        { issue: 2891, status: 'Backlog', hitlLabel: true, labels: [] }, // 依存が Project の外で開いている
    ];
    const after = { 2881: [2876, 2877], 2884: [2882], 2891: [9999] };
    const closedSet = new Set();
    const ctx = {
        closedSet, statusByIssue: { 2876: 'Close', 2877: 'In Progress', 2882: 'Done' }, closedOnly: new Set(),
        mergeStates: (states) => { for (const [n, st] of Object.entries(states)) if (st === 'CLOSED') closedSet.add(Number(n)); },
    };
    const waitingByIssue = new Map();
    const afterWaits = new Map();
    const asked = [];
    await collectHitlAfterWaits(items, ctx, waitingByIssue, afterWaits, makeCfg(), {}, () => {}, {
        token: 't',
        getDirectives: async (issue) => (issue === 2890 ? { unavailable: true, after: [] } : { after: after[issue] || [] }),
        getIssueStates: async (repo, nums) => { asked.push(...nums); return Object.fromEntries(nums.map((n) => [n, 'OPEN'])); },
    });
    assert.deepStrictEqual([...waitingByIssue], [[2881, true], [2884, false], [2891, true]]);
    assert.deepStrictEqual(afterWaits.get(2881), [2877]);
    assert.deepStrictEqual(afterWaits.get(2884), []);
    assert.deepStrictEqual(asked, [9999]); // Project の外の依存だけ問い合わせる
    const calls = [];
    await applyAfterWaitLabels(items, waitingByIssue, makeCfg(), () => {}, {
        token: 't', editLabels: (repo, number, type, diff) => calls.push({ number, ...diff }),
    });
    assert.deepStrictEqual(calls, [
        { number: 2881, add: [WAITING_LABEL] },
        { number: 2884, remove: [WAITING_LABEL] },
        { number: 2891, add: [WAITING_LABEL] },
    ]);
});

test('collectHitlAfterWaits: 同じ tick では、開いたままの Project の外の依存を item ごとに問い合わせ直さない', async () => {
    const items = [
        { issue: 1, status: 'Backlog', hitlLabel: true, labels: [] },
        { issue: 2, status: 'Backlog', hitlLabel: true, labels: [] },
    ];
    const closedSet = new Set();
    const ctx = { closedSet, statusByIssue: {}, closedOnly: new Set(), mergeStates: () => {} };
    const asked = [];
    await collectHitlAfterWaits(items, ctx, new Map(), new Map(), makeCfg(), {}, () => {}, {
        token: 't',
        getDirectives: async () => ({ after: [9999] }),
        getIssueStates: async (repo, nums) => { asked.push(...nums); return Object.fromEntries(nums.map((n) => [n, 'OPEN'])); },
    });
    assert.deepStrictEqual(asked, [9999]);
});

test('applyAfterWaitLabels: 着手の候補と 🙋 の item に同じ Issue が入っても 1 回だけ付ける（#2970）', async () => {
    const item = { issue: 5, status: 'Sprint Backlog', hitlLabel: true, labels: [] };
    const calls = [];
    await applyAfterWaitLabels([item, item], new Map([[5, true]]), makeCfg(), () => {}, {
        token: 't', editLabels: (repo, number, type, diff) => calls.push({ number, ...diff }),
    });
    assert.strictEqual(calls.length, 1);
});

test('collectStaleWaits: 候補にも 🙋 の依存待ちにも入らない item の ⏳ を外す（#2972）', async () => {
    const W = '⏳ waiting';
    const session = { issue: 1, status: 'In Progress', aiStatus: '', labels: [W] }; // 人間がセッションで始めた
    const review = { issue: 2, status: 'Review', hitlLabel: true, labels: [W] };
    const candidate = { issue: 3, status: 'Sprint Backlog', labels: [W] };
    const hitlWait = { issue: 4, status: 'Backlog', hitlLabel: true, labels: [W] };
    const waitingByIssue = new Map([[3, true], [4, true]]);
    const afterWaits = new Map([[1, [99]], [3, [99]], [4, [99]]]);
    const stale = collectStaleWaits([session, review, candidate, hitlWait], [candidate, hitlWait],
        { running: new Set() }, waitingByIssue, afterWaits);
    assert.deepStrictEqual(stale.map((it) => it.issue), [1, 2]);
    // 候補・🙋 の依存待ちの判定はそのまま
    assert.deepStrictEqual([...waitingByIssue], [[3, true], [4, true], [1, false], [2, false]]);
    // 古い依存はモニターに出さない
    assert.deepStrictEqual([...afterWaits.keys()], [3, 4]);
    const calls = [];
    await applyAfterWaitLabels([candidate, hitlWait, ...stale], waitingByIssue, makeCfg(), () => {}, {
        token: 't', editLabels: (repo, number, type, diff) => calls.push({ number, ...diff }),
    });
    assert.deepStrictEqual(calls, [{ number: 1, remove: [W] }, { number: 2, remove: [W] }]);
});

// === 俯瞰ボード: refreshBoard / recordHistory ===

test('refreshBoard: 非終端 item を Board 順で enrich し state.board に置く', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 1234, statusOrder: ['Backlog', 'Sprint Backlog', 'In Progress', 'Blocked', 'Review', 'DoD', 'Close', 'Icebox'] };
    const state = { running: new Map() };
    const items = [
        { issue: 1, status: 'Review', kind: 'Issue', title: 'r', labels: [], assignees: ['me'] },
        { issue: 2, status: 'Close', kind: 'Issue', title: 'c', labels: [] }, // 終端 → 除外
        { issue: 3, status: 'Sprint Backlog', kind: 'Issue', title: 's', labels: [] },
        { issue: 4, status: 'Icebox', kind: 'Issue', title: 'i', labels: [] }, // 保留 → 除外
        { issue: 5, status: 'In Progress', kind: 'EPIC', title: 'e', labels: ['🧭 tracking'] },
    ];
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => items,
        getBoardEnrichment: () => ({
            1: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [{ number: 100, state: 'OPEN', isDraft: false }] },
            5: { subIssues: { total: 4, completed: 2, percent: 50 }, prs: [] },
        }),
        listHeadPrs: () => [],
    });
    // Board 順: Sprint Backlog(3) → In Progress(5) → Review(1)。Close/Icebox は除外
    assert.deepEqual(state.board.items.map((i) => i.issue), [3, 5, 1]);
    assert.equal(state.board.updatedAt, 1234);
    const r1 = state.board.items.find((i) => i.issue === 1);
    assert.deepEqual(r1.prs, [{ number: 100, state: 'OPEN', isDraft: false }]);
    assert.deepEqual(r1.assignees, ['me']);
    const r5 = state.board.items.find((i) => i.issue === 5);
    assert.equal(r5.subIssues.percent, 50);
    assert.equal(r5.tracker, true);
});

test('refreshBoard: 閉じた Issue の答え・質問をモニターの答えの置き場から片づける（#3786）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const { createAnswerStore } = require('../src/monitor-answers');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const answerStore = createAnswerStore({ now: () => 0 });
    const qs = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' }];
    answerStore.setQuestions(1, { phase: 'review', round: 2, questions: qs });
    answerStore.markAnswered(1, {}, [{ q: 'q1', key: 'a' }]); // 閉じた・答え済み → 消す
    answerStore.setQuestions(2, { phase: 'implement', round: 1, questions: qs });
    answerStore.markAnswered(2, {}, [{ q: 'q1', key: 'a' }]); // 開いている・worker 待ち → 残す
    answerStore.setQuestions(3, { phase: 'triage', round: 1, questions: qs }); // Project に無い → 残す
    const logs = [];
    const state = { running: new Map(), answerStore };
    await refreshBoard(cfg, state, (m) => logs.push(m), {
        token: 't',
        listItems: () => [
            { issue: 1, status: 'Close', kind: 'Issue', title: 'a', labels: [] },
            { issue: 2, status: 'Sprint Backlog', kind: 'Issue', title: 'b', labels: [] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        getHitlActivity: () => ({}),
    });
    assert.deepEqual(answerStore.list().map((q) => q.issue).sort(), [2, 3]);
    assert.ok(logs.some((m) => /#1/.test(m) && /monitor answers/.test(m)));
});

test('checkClosedStates: Project に無い閉じた Issue の答えも、同じまとめ読みで確かめて片づける（#3795）', async () => {
    const { checkClosedStates } = require('../src/daemon');
    const { createAnswerStore } = require('../src/monitor-answers');
    const cfg = makeCfg();
    const qs = [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], recommended: 'a' }];
    const answerStore = createAnswerStore({ now: () => 0 });
    for (const n of [2, 3, 4, 5]) answerStore.setQuestions(n, { phase: 'triage', round: 1, questions: qs });
    const state = { running: new Map([[5, {}]]), answerStore };
    const items = [{ issue: 2, status: 'Sprint Backlog', kind: 'Issue', title: 'b', labels: ['🤖 autopilot'] }];
    const calls = [];
    // 2: Project にある（Close へそろってから消す）・3: 閉じた・4: 開いている・5: 閉じたが worker が実行中
    const getIssueStates = async (_repo, nums) => {
        calls.push(nums);
        return { 2: 'CLOSED', 3: 'CLOSED', 4: 'OPEN', 5: 'CLOSED' };
    };
    const ctx = await checkClosedStates(items, cfg, state, () => {}, { token: 't', getIssueStates });
    assert.deepEqual(calls, [[2, 3, 4, 5]]); // 読み取りは 1 回のまま
    assert.deepEqual([...ctx.closedSet].sort(), [2, 3, 5]);
    assert.deepEqual(answerStore.issues().sort(), [2, 4, 5]);
});

test('checkClosedStates: 読み取りに失敗したら何も消さず、tick を止めない（#3795）', async () => {
    const { checkClosedStates } = require('../src/daemon');
    const { createAnswerStore } = require('../src/monitor-answers');
    const answerStore = createAnswerStore({ now: () => 0 });
    answerStore.setQuestions(3, { phase: 'triage', round: 1, questions: [] });
    const logs = [];
    const ctx = await checkClosedStates([], makeCfg(), { running: new Map(), answerStore }, (m) => logs.push(m), {
        token: 't', getIssueStates: async () => { throw new Error('boom'); },
    });
    assert.equal(ctx.closedSet.size, 0);
    assert.deepEqual(answerStore.issues(), [3]);
    assert.ok(logs.some((m) => /closed state check failed: boom/.test(m)));
    // 置き場が無い daemon でも動く
    await checkClosedStates([], makeCfg(), { running: new Map() }, () => {}, { token: 't', getIssueStates: async () => ({}) });
});

test('refreshBoard: ⏳ の行だけに、tick が知ったまだ済んでいない先行 Issue（waitingOn）を載せる（#2934）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const { WAITING_LABEL } = require('../src/phases');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    // 3 は ⏳ を外したばかりで古い覚えが残っていても出さない
    const state = { running: new Map(), waitingOn: new Map([[1, [2867, 2868]], [3, [9]]]) };
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 1, status: 'Sprint Backlog', kind: 'Issue', title: 'a', labels: [WAITING_LABEL] },
            { issue: 2, status: 'Sprint Backlog', kind: 'Issue', title: 'b', labels: [WAITING_LABEL] },
            { issue: 3, status: 'Sprint Backlog', kind: 'Issue', title: 'c', labels: [] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        getHitlActivity: () => ({}),
    });
    const by = Object.fromEntries(state.board.items.map((i) => [i.issue, i.waitingOn]));
    assert.deepEqual(by, { 1: [2867, 2868], 2: [], 3: [] });
});

test('refreshBoard: 人間待ちの理由とリンク（waitReason / waitUrl）を board item に載せる（#1315）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const { WAITING_LABEL } = require('../src/phases');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    let enrichCalls = 0;
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 1, status: 'Backlog', aiStatus: 'Discussing', hitlLabel: true, kind: 'Issue', title: 'a', labels: [] },
            { issue: 2, status: 'Review', hitlLabel: true, kind: 'Issue', title: 'b', labels: [] },
            { issue: 3, status: 'Sprint Backlog', kind: 'Issue', title: 'c', labels: [WAITING_LABEL] },
            { issue: 4, status: 'In Progress', aiStatus: 'Implementing', kind: 'Issue', title: 'd', labels: [] },
        ],
        getBoardEnrichment: () => {
            enrichCalls += 1;
            return { 2: { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [{ number: 20, state: 'OPEN', isDraft: false }] } };
        },
        listHeadPrs: () => [],
        getHitlActivity: () => ({}),
    });
    const by = Object.fromEntries(state.board.items.map((i) => [i.issue, i]));
    const base = 'https://github.com/smalruby/smalruby3-editor';
    assert.deepEqual([by[1].waitReason, by[1].waitUrl], ['spike', `${base}/issues/1`]);
    assert.deepEqual([by[2].waitReason, by[2].waitUrl], ['review', `${base}/pull/20`]);
    assert.deepEqual([by[3].waitReason, by[3].waitUrl], ['waiting', `${base}/issues/3`]);
    assert.deepEqual([by[4].waitReason, by[4].waitUrl], [null, null]);
    // 理由のために読み取りを増やさない（enrichment は従来どおり 1 回）
    assert.equal(enrichCalls, 1);
});

test('refreshBoard: close リンクに PR が無い post-PR item は head ブランチで補完', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    const headCalls = [];
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 7, status: 'Review', kind: 'Issue', title: 'x', labels: [] }, // PR 無し → head 補完
            { issue: 8, status: 'Backlog', kind: 'Issue', title: 'y', labels: [] }, // pre-PR → 補完しない
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: (repo, issue) => { headCalls.push(issue); return [{ number: 70, state: 'MERGED', isDraft: false }]; },
    });
    assert.deepEqual(headCalls, [7]);
    assert.deepEqual(state.board.items.find((i) => i.issue === 7).prs[0].state, 'MERGED');
});

test('refreshBoard: Awaiting Continuation item は continuation ファイルの残タスク数を continuationRemaining に添える（#913）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 10, status: 'In Progress', aiStatus: 'Awaiting Continuation', kind: 'Issue', title: 'x', labels: [] },
            { issue: 11, status: 'In Progress', aiStatus: 'Implementing', kind: 'Issue', title: 'y', labels: [] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        execFileP: async () => ({ stdout: '/tmp/wt\n' }),
        existsSync: () => true,
        readFileSync: () => [continuationMarker(10, 'implement', 1), '## 残タスク', '- a', '- b', '- c'].join('\n'),
    });
    const r10 = state.board.items.find((i) => i.issue === 10);
    assert.equal(r10.continuationRemaining, 3);
    const r11 = state.board.items.find((i) => i.issue === 11);
    assert.equal(r11.continuationRemaining, null);
});

test('refreshBoard: continuation ファイルの読み取りに失敗しても board 構築は続く（continuationRemaining=null）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 12, status: 'In Progress', aiStatus: 'Awaiting Continuation', kind: 'Issue', title: 'x', labels: [] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        execFileP: async () => { throw new Error('worktree not found'); },
    });
    const r12 = state.board.items.find((i) => i.issue === 12);
    assert.equal(r12.continuationRemaining, null);
});

test('recordHistory: 新しい run が先頭、上限 100 件', () => {
    const { recordHistory } = require('../src/daemon');
    const state = {};
    for (let i = 0; i < 105; i++) recordHistory(state, { issue: i, phase: 'triage', outcome: 'done' });
    assert.equal(state.history.length, 100);
    assert.equal(state.history[0].issue, 104); // 最新が先頭
});

test('refreshBoard: assignee 指定でボードは「自分が Assignees のいずれか」に限定される（#938）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [], assignee: 'me' };
    const state = { running: new Map() };
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 1, status: 'Review', kind: 'Issue', title: 'mine', labels: [], assignees: ['me'] },
            { issue: 2, status: 'Review', kind: 'Issue', title: 'other', labels: [], assignees: ['other'] },
            { issue: 3, status: 'Review', kind: 'Issue', title: 'none', labels: [], assignees: [] }, // 未 assign
            // 共同担当（辞書順先頭ではない=オーナーでない）も観察のため表示対象になる
            { issue: 4, status: 'Review', kind: 'Issue', title: 'second', labels: [], assignees: ['aa', 'me'] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        getIssueBody: () => '', // 4 は 2 人 assign なのでディレクティブ解決の本文 fetch が走る
    });
    assert.deepEqual(state.board.items.map((i) => i.issue), [1, 4]);
    // owner はディレクティブ無しなので辞書順先頭（'aa'）— 'me' はオーナーではない=観察対象
    const item4 = state.board.items.find((i) => i.issue === 4);
    assert.equal(item4.owner, 'aa');
});

test('refreshBoard: autopilot-assignee ディレクティブが board の owner 表示に反映される（#938）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [], assignee: 'me' };
    const state = { running: new Map() };
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 4, status: 'Review', kind: 'Issue', title: 'second', labels: [], assignees: ['aa', 'me'] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        getIssueBody: () => 'autopilot-assignee: me',
    });
    const item4 = state.board.items.find((i) => i.issue === 4);
    assert.equal(item4.owner, 'me');
});

test('refreshBoard: 非表示（終端 / 非自分担当）の multi-assignee item は本文 fetch しない（#938・API 予算）', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [], assignee: 'me' };
    const state = { running: new Map() };
    const fetched = [];
    await refreshBoard(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            // 表示対象（自分が Assignees・非終端・2人）→ fetch する
            { issue: 1, status: 'Review', kind: 'Issue', title: 'mine', labels: [], assignees: ['aa', 'me'] },
            // 終端 Status の 2人 assign → selectBoardItems で除外されるので fetch しない
            { issue: 2, status: 'Close', kind: 'Issue', title: 'done', labels: [], assignees: ['aa', 'bb'] },
            // 自分が Assignees でない 2人 assign → 表示対象外なので fetch しない
            { issue: 3, status: 'Review', kind: 'Issue', title: 'others', labels: [], assignees: ['aa', 'bb'] },
        ],
        getBoardEnrichment: () => ({}),
        listHeadPrs: () => [],
        getIssueBody: (repo, issue) => { fetched.push(issue); return ''; },
    });
    assert.deepEqual(fetched, [1]); // 表示対象の 1 だけ本文 fetch
    assert.deepEqual(state.board.items.map((i) => i.issue), [1]);
});

test('refreshBoard: レート残量僅少（skipLowPriority）では更新せず前回キャッシュを維持', async () => {
    const { refreshBoard } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = {
        running: new Map(),
        board: { updatedAt: 1, items: [{ issue: 9 }] },
        ratePlan: { skipLowPriority: true, minRemaining: 10, minAt: 'bot/graphql' },
    };
    let called = 0;
    await refreshBoard(cfg, state, () => {}, { token: 't', listItems: () => { called += 1; return []; } });
    assert.equal(called, 0);
    assert.deepEqual(state.board.items.map((i) => i.issue), [9]);
});

// === #934: applyTrackerStickies（分解済み EPIC の sub-issue 進捗 + Close 指示 sticky） ===

test('applyTrackerStickies: トラッカーで sub-issue 未完了 -> sticky を upsert する', async () => {
    const boardItems = [
        { issue: 906, tracker: true, status: 'In Progress', subIssues: { total: 4, completed: 2, percent: 50 } },
        { issue: 1, tracker: false, status: 'In Progress', subIssues: { total: 0, completed: 0, percent: 0 } }, // 対象外
    ];
    const calls = [];
    const deps = {
        token: 't',
        upsertMarkedComment: (repo, number, markers, body) => calls.push({ number, markers, body }),
    };
    await applyTrackerStickies(boardItems, makeCfg(), () => {}, deps);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].number, 906);
    assert.deepEqual(calls[0].markers, [TRACKER_STICKY_MARKER]);
    assert.match(calls[0].body, /2\/4 \(50%\)/);
});

test('applyTrackerStickies: 追加の GraphQL 無しに board キャッシュだけで動く（listItems 等は呼ばない）', async () => {
    const boardItems = [
        { issue: 906, tracker: true, status: 'In Progress', subIssues: { total: 4, completed: 4, percent: 100 } },
    ];
    const calls = [];
    await applyTrackerStickies(boardItems, makeCfg(), () => {}, {
        token: 't',
        upsertMarkedComment: (repo, number, markers, body) => calls.push({ number, body }),
        listItems: () => { throw new Error('listItems should not be called'); },
    });
    assert.equal(calls.length, 1);
    assert.match(calls[0].body, /全 sub-issue が完了しました（4\/4）/);
});

test('applyTrackerStickies: 対象が無ければ何もしない（token 取得もしない）', async () => {
    let tokenCalls = 0;
    await applyTrackerStickies([], makeCfg(), () => {}, {
        get token() { tokenCalls += 1; return 't'; },
        upsertMarkedComment: () => { throw new Error('should not be called'); },
    });
    assert.equal(tokenCalls, 0);
});

test('applyTrackerStickies: 1 件の失敗は他を止めない', async () => {
    const boardItems = [
        { issue: 1, tracker: true, status: 'In Progress', subIssues: { total: 2, completed: 1, percent: 50 } },
        { issue: 2, tracker: true, status: 'In Progress', subIssues: { total: 2, completed: 2, percent: 100 } },
    ];
    const posted = [];
    await applyTrackerStickies(boardItems, makeCfg(), () => {}, {
        token: 't',
        upsertMarkedComment: (repo, number) => {
            if (number === 1) throw new Error('boom');
            posted.push(number);
        },
    });
    assert.deepEqual(posted, [2]);
});

test('refreshBoardAndProjectTrackers: refreshBoard 後に board キャッシュでトラッカー sticky を投影する', async () => {
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = { running: new Map() };
    const posted = [];
    await refreshBoardAndProjectTrackers(cfg, state, () => {}, {
        token: 't',
        listItems: () => [
            { issue: 906, status: 'In Progress', kind: 'EPIC', title: 'e', labels: ['🧭 tracking'] },
        ],
        getBoardEnrichment: () => ({ 906: { subIssues: { total: 2, completed: 2, percent: 100 }, prs: [] } }),
        listHeadPrs: () => [],
        upsertMarkedComment: (repo, number, markers, body) => posted.push({ number, body }),
    });
    assert.equal(posted.length, 1);
    assert.equal(posted[0].number, 906);
    assert.match(posted[0].body, /全 sub-issue が完了しました（2\/2）/);
});

test('refreshBoardAndProjectTrackers: レート僅少では再投影しない（board 更新自体も refreshBoard 側でスキップ）', async () => {
    const cfg = { ...makeCfg(), now: () => 0, statusOrder: [] };
    const state = {
        running: new Map(),
        board: { updatedAt: 1, items: [{ issue: 9, tracker: true, status: 'In Progress', subIssues: { total: 1, completed: 1, percent: 100 } }] },
        ratePlan: { skipLowPriority: true, minRemaining: 10, minAt: 'bot/graphql' },
    };
    let posted = 0;
    await refreshBoardAndProjectTrackers(cfg, state, () => {}, {
        token: 't',
        listItems: () => { throw new Error('should not be called'); },
        upsertMarkedComment: () => { posted += 1; },
    });
    assert.equal(posted, 0);
});

test('refreshRateLimits: bot/read 両トークンの残量から実行計画を立てる', async () => {
    const { refreshRateLimits } = require('../src/daemon');
    const state = {};
    await refreshRateLimits({}, state, () => {}, {
        token: 'bot-t',
        readToken: 'read-t',
        getRateLimit: async (tok) => (tok === 'bot-t'
            ? { core: { remaining: 4000, limit: 5000 }, graphql: { remaining: 100, limit: 5000 } }
            : { core: { remaining: 3000, limit: 5000 }, graphql: { remaining: 2500, limit: 5000 } }),
    });
    assert.equal(state.ratePlan.minRemaining, 100);
    assert.equal(state.ratePlan.minAt, 'bot/graphql');
    assert.equal(state.ratePlan.skipLowPriority, true); // 100 < 200
    // 取得失敗時は前回の計画を維持
    await refreshRateLimits({}, state, () => {}, {
        token: 'bot-t', readToken: 'read-t',
        getRateLimit: async () => { throw new Error('boom'); },
    });
    assert.equal(state.ratePlan.minRemaining, 100);
});

// === 認証ヘルスチェック: checkAuthHealth（無人運用の auto-pause / auto-resume） ===

test('checkAuthHealth: 失効で auto-pause、回復で auto-resume', async () => {
    const { checkAuthHealth } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, authError: null, running: new Map() };
    let ok = false;
    const deps = { botToken: async () => { if (!ok) throw new Error('AWS 認証が失効しています'); return 't'; } };
    // 失効 → auto-pause + エラー surface
    assert.equal(await checkAuthHealth({}, state, () => {}, deps), false);
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'auth');
    assert.match(state.authError, /失効/);
    // 再認証後 → auto-resume
    ok = true;
    assert.equal(await checkAuthHealth({}, state, () => {}, deps), true);
    assert.equal(state.paused, false);
    assert.equal(state.pausedBy, null);
    assert.equal(state.authError, null);
});

test('checkAuthHealth: 人間の pause は上書きしない（回復しても勝手に resume しない）', async () => {
    const { checkAuthHealth } = require('../src/daemon');
    const state = { paused: true, pausedBy: 'human', authError: null, running: new Map() };
    // 失敗してもエラー記録のみ（pausedBy は human のまま）
    await checkAuthHealth({}, state, () => {}, { botToken: async () => { throw new Error('boom'); } });
    assert.equal(state.pausedBy, 'human');
    assert.equal(state.paused, true);
    // 成功しても human pause は解除しない
    await checkAuthHealth({}, state, () => {}, { botToken: async () => 't' });
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'human');
});

test('checkAuthHealth: 機密はサニタイズして surface する', async () => {
    const { checkAuthHealth } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, running: new Map() };
    await checkAuthHealth({}, state, () => {}, {
        botToken: async () => { throw new Error('token ghs_abcdefghijklmnopqrstuvwx1234 rejected'); },
    });
    assert.doesNotMatch(state.authError, /ghs_abcdefghijklmnopqrstuvwx1234/);
    assert.match(state.authError, /rejected/);
});

// === 人間ゲート: collectGateContexts（ラベル解除のみ） ===

test('collectGateContexts: 自分のゲート item だけ 🙋 シグナルと PR を集める', async () => {
    const { isGateItem } = require('../src/daemon');
    const items = [
        { issue: 1, status: 'Review', kind: 'Issue', hitlLabel: true },
        { issue: 2, status: 'Blocked', kind: 'Issue', hitlLabel: true }, // PR 無しゲートも収集
        { issue: 3, status: 'Backlog', aiStatus: 'Discussing', kind: 'Issue', hitlLabel: true }, // 議論ゲート
        { issue: 4, status: 'Sprint Backlog', kind: 'Issue' }, // ゲートではない
        { issue: 5, status: 'Review', kind: 'Issue', hitlLabel: true }, // 実行中
    ];
    assert.equal(isGateItem(items[3]), false);
    const gateCtx = {
        1: { hitlSignals: { issueLabel: true, prLabel: false }, pr: 10 },
        2: { hitlSignals: { issueLabel: true }, pr: null },
        3: { hitlSignals: { issueLabel: false }, pr: null },
        5: { hitlSignals: { issueLabel: false, prLabel: false }, pr: 50 },
    };
    const contexts = await collectGateContexts(makeCfg(), items, new Set([5]), { running: new Map() }, () => {}, {
        token: 't',
        getGateContext: (repo, issue) => gateCtx[issue],
    });
    assert.deepEqual(contexts[1], gateCtx[1]);
    assert.deepEqual(contexts[2], gateCtx[2]);
    assert.deepEqual(contexts[3], gateCtx[3]);
    assert.ok(!(4 in contexts));
    assert.ok(!(5 in contexts), '実行中の item は集めない');
});

test('collectGateContexts: 1 件の取得失敗はログして他を続ける', async () => {
    const items = [
        { issue: 1, status: 'Review', kind: 'Issue', hitlLabel: true },
        { issue: 2, status: 'DoD', kind: 'Issue', hitlLabel: true },
    ];
    const logs = [];
    const contexts = await collectGateContexts(makeCfg(), items, new Set(), { running: new Map() }, (m) => logs.push(m), {
        token: 't',
        getGateContext: (repo, issue) => {
            if (issue === 1) throw new Error('boom');
            return { hitlSignals: { issueLabel: false, prLabel: true }, pr: 20 };
        },
    });
    assert.ok(!(1 in contexts));
    assert.equal(contexts[2].pr, 20);
    assert.match(logs.join('\n'), /#1: gate context error boom/);
});

// === directives: getDirectives（autopilot-base / autopilot-after の TTL キャッシュ） ===

test('getDirectives: 本文から base/after を導き TTL 内はキャッシュを返す', async () => {
    let fetches = 0;
    let now = 0;
    const cfg = { ...makeCfg(), now: () => now, directiveTtlMs: 1000 };
    const state = {};
    const deps = {
        token: 't',
        getIssueBody: () => { fetches += 1; return 'autopilot-base: topic/x\nautopilot-after: #9'; },
    };
    const d1 = await getDirectives(cfg, state, 5, () => {}, deps);
    assert.equal(d1.base, 'topic/x');
    assert.deepEqual(d1.after, [9]);
    assert.equal(fetches, 1);
    // TTL 内は再取得しない
    now = 999;
    await getDirectives(cfg, state, 5, () => {}, deps);
    assert.equal(fetches, 1);
    // TTL 超過で再取得
    now = 1001;
    await getDirectives(cfg, state, 5, () => {}, deps);
    assert.equal(fetches, 2);
});

test('getDirectives: 取得失敗でキャッシュが無ければ unavailable（dispatch 不可）にし次回再取得（#1309）', async () => {
    let calls = 0;
    const cfg = { ...makeCfg(), now: () => 0, directiveTtlMs: 1000 };
    const state = {};
    const deps = {
        token: 't',
        getIssueBody: () => { calls += 1; if (calls === 1) throw new Error('boom'); return 'autopilot-after: #3'; },
    };
    const d1 = await getDirectives(cfg, state, 5, () => {}, deps);
    assert.equal(d1.unavailable, true);
    assert.equal(directivesBlockDispatch(d1), true);
    assert.equal(d1.base, null);
    assert.deepEqual(d1.after, []);
    assert.equal(d1.assignee, null);
    // 失敗エントリは TTL 切れ扱い → 次回すぐ再取得して成功する
    const d2 = await getDirectives(cfg, state, 5, () => {}, deps);
    assert.deepEqual(d2.after, [3]);
    assert.equal(directivesBlockDispatch(d2), false);
});

test('getDirectives: 取得失敗でも前回のキャッシュがあれば after/base を保つ（#1309）', async () => {
    let calls = 0;
    let now = 0;
    const cfg = { ...makeCfg(), now: () => now, directiveTtlMs: 1000 };
    const state = {};
    const deps = {
        token: 't',
        getIssueBody: () => {
            calls += 1;
            if (calls >= 2) throw new Error('network down');
            return 'autopilot-base: topic/x\nautopilot-after: #964';
        },
    };
    await getDirectives(cfg, state, 965, () => {}, deps);
    now = 5000; // TTL 超過 → 取り直すがネットが切れている
    const d = await getDirectives(cfg, state, 965, () => {}, deps);
    assert.deepEqual(d.after, [964]);
    assert.equal(d.base, 'topic/x');
    assert.equal(directivesBlockDispatch(d), false);
    // 次の参照でもまた取りに行く（stale を TTL 内として固定しない）
    await getDirectives(cfg, state, 965, () => {}, deps);
    assert.equal(calls, 3);
    // 失敗が続いても内容は保たれる
    assert.deepEqual(state.directives.get(965).after, [964]);
});

test('forgetDirectives: 指定した Issue のキャッシュだけを捨て、ほかの Issue は残す（#3486）', () => {
    const state = { directives: new Map([[5, { after: [] }], [6, { after: [1] }], [7, { after: [] }]]) };
    forgetDirectives(state, [5, 7, 999]);
    assert.deepStrictEqual([...state.directives.keys()], [6]);
    // キャッシュがまだ無い state でも落ちない
    forgetDirectives({}, [1]);
    forgetDirectives({ directives: new Map() }, null);
});

test('getDirectives: worker が本文に autopilot-after を足したあと、捨てれば次の tick で ⏳ 待ちになる（#3486）', async () => {
    const cfg = { ...makeCfg(), now: () => 0, directiveTtlMs: 10 * 60 * 1000 };
    const state = {};
    let body = 'triage 前の本文';
    const deps = { token: 't', getIssueBody: () => body };
    const d1 = await getDirectives(cfg, state, 3470, () => {}, deps);
    assert.deepEqual(d1.after, []);
    // triage の worker が本文に autopilot-after を書き足して終わる
    body = 'triage 後の本文\nautopilot-after: #3481';
    // 捨てなければ TTL のあいだ古い本文のまま（これが #3470 で起きたこと）
    assert.deepEqual((await getDirectives(cfg, state, 3470, () => {}, deps)).after, []);
    forgetDirectives(state, [3470]);
    const d2 = await getDirectives(cfg, state, 3470, () => {}, deps);
    assert.deepEqual(d2.after, [3481]);
    // 先行が済んでいないので、着手の判定で待ちになる
    const closedSet = new Set();
    const ctx = { closedSet, statusByIssue: { 3481: 'In Progress' }, closedOnly: new Set(), mergeStates: () => {} };
    const waitingByIssue = new Map();
    const afterWaits = new Map();
    await collectHitlAfterWaits([{ issue: 3470, status: 'Sprint Backlog', hitlLabel: true, labels: [] }],
        ctx, waitingByIssue, afterWaits, cfg, state, () => {}, { token: 't', getIssueStates: async () => ({}) });
    assert.deepStrictEqual([...waitingByIssue], [[3470, true]]);
    assert.deepStrictEqual(afterWaits.get(3470), [3481]);
});

test('getDirectives: 取得の途中で forgetDirectives が捨てたら、取った本文をキャッシュに戻さない（#3486）', async () => {
    const cfg = { ...makeCfg(), now: () => 0, directiveTtlMs: 10 * 60 * 1000 };
    const state = {};
    let body = '書きかえる前の本文';
    let release;
    const gate = new Promise((r) => { release = r; });
    let calls = 0;
    const deps = {
        token: 't',
        getIssueBody: async () => {
            calls += 1;
            const seen = body;
            if (calls === 1) await gate; // 1 回目の取得は、worker が終わるまで返らない
            return seen;
        },
    };
    const pending = getDirectives(cfg, state, 3470, () => {}, deps);
    // 取得の途中で worker が本文を書きかえて終わる
    body = '書きかえた本文\nautopilot-after: #3481';
    forgetDirectives(state, [3470]);
    release();
    assert.deepEqual((await pending).after, []);
    assert.equal(state.directives.has(3470), false);
    // 次は本文を取り直す
    assert.deepEqual((await getDirectives(cfg, state, 3470, () => {}, deps)).after, [3481]);
    assert.equal(calls, 2);
});

test('getDirectives: 本文の autopilot-assignee ディレクティブも解決する（#938）', async () => {
    const cfg = { ...makeCfg(), now: () => 0, directiveTtlMs: 1000 };
    const state = {};
    const deps = { token: 't', getIssueBody: () => 'autopilot-assignee: takaokouji' };
    const d = await getDirectives(cfg, state, 5, () => {}, deps);
    assert.equal(d.assignee, 'takaokouji');
});

// === #938: populateAssigneeDirectives（assignees 2人以上の item だけ本文 fetch） ===

test('populateAssigneeDirectives: assignees が 2 人以上の item だけ本文を fetch して assigneeDirective を補う', async () => {
    let fetches = 0;
    const cfg = { ...makeCfg(), now: () => 0 };
    const state = {};
    const deps = {
        token: 't',
        getIssueBody: (repo, issue) => { fetches += 1; return issue === 4 ? 'autopilot-assignee: me' : ''; },
    };
    const items = [
        { issue: 1, assignees: ['me'] }, // 1人 → fetch しない
        { issue: 2, assignees: [] }, // 未 assign → fetch しない
        { issue: 3, assignees: ['aa', 'bb'] }, // 2人 → fetch する（ディレクティブ無し）
        { issue: 4, assignees: ['aa', 'me'] }, // 2人 → fetch する（ディレクティブ有り）
    ];
    const out = await populateAssigneeDirectives(items, cfg, state, () => {}, deps);
    assert.equal(fetches, 2);
    assert.equal(out.find((i) => i.issue === 1).assigneeDirective, undefined);
    assert.equal(out.find((i) => i.issue === 2).assigneeDirective, undefined);
    assert.equal(out.find((i) => i.issue === 3).assigneeDirective, null);
    assert.equal(out.find((i) => i.issue === 4).assigneeDirective, 'me');
    // 元の配列/item は変更しない
    assert.equal(items[3].assigneeDirective, undefined);
});

test('populateAssigneeDirectives: TTL キャッシュを getDirectives と共用する（重複 fetch なし）', async () => {
    let fetches = 0;
    const cfg = { ...makeCfg(), now: () => 0, directiveTtlMs: 1000 };
    const state = {};
    const deps = { token: 't', getIssueBody: () => { fetches += 1; return 'autopilot-assignee: me'; } };
    const items = [{ issue: 9, assignees: ['aa', 'me'] }];
    await populateAssigneeDirectives(items, cfg, state, () => {}, deps);
    await getDirectives(cfg, state, 9, () => {}, deps); // base/after 解決も同じキャッシュを見る
    assert.equal(fetches, 1);
});

// === #816: markBlocked / detectStuck（失敗・stall 時の人間ハンドオフ） ===

test('markBlocked: Blocked + 説明コメント + 🙋 face sync を行う', async () => {
    const deps = makeBlockDeps();
    const item = { issue: 9, itemId: 'i9', status: 'In Progress', kind: 'Issue' };
    await markBlocked(item, 'run が失敗しました', makeCfg(), () => {}, deps);
    assert.deepEqual(deps.calls.setField, [{ itemId: 'i9', field: 'Status', value: 'Blocked' }]);
    assert.equal(deps.calls.comments.length, 1);
    assert.match(deps.calls.comments[0].body, /run が失敗しました/);
    // face sync は Blocked + hitlLabel:true（人間の番）で呼ばれる
    assert.equal(deps.calls.syncFaces[0].status, 'Blocked');
    assert.equal(deps.calls.syncFaces[0].hitlLabel, true);
});

test('markBlocked: body 無しならコメントしない（Status と face sync のみ）', async () => {
    const deps = makeBlockDeps();
    await markBlocked({ issue: 9, itemId: 'i9' }, null, makeCfg(), () => {}, deps);
    assert.equal(deps.calls.comments.length, 0);
    assert.equal(deps.calls.setField.length, 1);
});

test('markBlocked: state を渡すと board キャッシュも Blocked へ live 反映する (#888)', async () => {
    const deps = makeBlockDeps();
    const state = { board: { items: [{ issue: 9, status: 'In Progress', aiStatus: 'Implementing' }] } };
    const item = { issue: 9, itemId: 'i9', status: 'In Progress', kind: 'Issue' };
    await markBlocked(item, null, makeCfg(), () => {}, deps, state);
    assert.equal(state.board.items[0].status, 'Blocked');
    // AI Status は markBlocked が触らないので保持される
    assert.equal(state.board.items[0].aiStatus, 'Implementing');
});

test('markBlocked: state 未指定でも従来どおり動く（board 反映はスキップ・後方互換）', async () => {
    const deps = makeBlockDeps();
    await markBlocked({ issue: 9, itemId: 'i9' }, null, makeCfg(), () => {}, deps);
    assert.equal(deps.calls.setField.length, 1);
});

test('markBlocked: setField 失敗時は board キャッシュを汚さない (#888)', async () => {
    const deps = makeBlockDeps();
    deps.setField = () => { throw new Error('boom'); };
    const state = { board: { items: [{ issue: 9, status: 'In Progress' }] } };
    await markBlocked({ issue: 9, itemId: 'i9' }, null, makeCfg(), () => {}, deps, state);
    // 書き込みが失敗したら board も Blocked にしない（Project の実状態と一致させる）
    assert.equal(state.board.items[0].status, 'In Progress');
});

test('detectStuck: stuckMs 未満は記録のみ、超過で Blocked + コメント (#816)', async () => {
    const deps = makeBlockDeps();
    const cfg = { ...makeCfg(), now: () => 1000, stuckMs: 5000 };
    const state = { running: new Map() };
    const items = [{ issue: 7, itemId: 'i7', status: 'In Progress', aiStatus: 'Implementing' }];
    // 1 回目: 初観測 -> 記録のみ、まだ block しない
    await detectStuck(items, cfg, state, () => {}, deps);
    assert.equal(deps.calls.setField.length, 0);
    assert.equal(state.stuckSince.get(7), 1000);
    // stuckMs 経過後 -> Blocked + コメント
    cfg.now = () => 1000 + 5000;
    await detectStuck(items, cfg, state, () => {}, deps);
    assert.deepEqual(deps.calls.setField, [{ itemId: 'i7', field: 'Status', value: 'Blocked' }]);
    assert.match(deps.calls.comments[0].body, /In Progress/);
    assert.equal(state.stuckSince.has(7), false); // 追跡解除
});

test('detectStuck: 実行中の run が所有する item は触らない', async () => {
    const deps = makeBlockDeps();
    const cfg = { ...makeCfg(), now: () => 0, stuckMs: 1 };
    const state = { running: new Map([[7, { phase: 'implement' }]]), stuckSince: new Map([[7, -10000]]) };
    const items = [{ issue: 7, itemId: 'i7', status: 'In Progress', aiStatus: 'Implementing' }];
    await detectStuck(items, cfg, state, () => {}, deps);
    assert.equal(deps.calls.setField.length, 0);
});

test('detectStuck: 候補でなくなった item は追跡から外す', async () => {
    const deps = makeBlockDeps();
    const cfg = { ...makeCfg(), now: () => 0, stuckMs: 1000 };
    const state = { running: new Map(), stuckSince: new Map([[7, -100]]) };
    // status が Review に進んだ -> stuck 候補ではない
    const items = [{ issue: 7, itemId: 'i7', status: 'Review', aiStatus: null }];
    await detectStuck(items, cfg, state, () => {}, deps);
    assert.equal(deps.calls.setField.length, 0);
    assert.equal(state.stuckSince.has(7), false);
});

// ---- 協調的チェックポイント（EPIC #906・実装コンポーネント D・#912） ----

/** git status/bot-git の呼び出しを記録するフェイク execFileP を作る */
function makeExecDeps(dirty) {
    const calls = [];
    return {
        calls,
        execFileP: async (cmd, args, opts) => {
            calls.push({ cmd, args, opts });
            if (cmd === 'git' && args[0] === 'status') return { stdout: dirty ? ' M file.js\n' : '' };
            return { stdout: '' };
        },
    };
}

test('ensureCheckpointCommit: 未コミットの WIP があれば add + bot-git commit する', async () => {
    const deps = makeExecDeps(true);
    const committed = await ensureCheckpointCommit('/wt', 912, () => {}, deps);
    assert.equal(committed, true);
    assert.equal(deps.calls.length, 3); // status, add, commit
    assert.equal(deps.calls[0].args[0], 'status');
    assert.deepEqual(deps.calls[1].args, ['add', '-A']);
    assert.equal(deps.calls[2].args[0], 'commit');
    assert.match(deps.calls[2].args.join(' '), /checkpoint/);
    // 全呼び出しが対象 worktree の cwd で実行される
    assert.ok(deps.calls.every((c) => c.opts.cwd === '/wt'));
});

test('ensureCheckpointCommit: クリーンな worktree では何もしない', async () => {
    const deps = makeExecDeps(false);
    const committed = await ensureCheckpointCommit('/wt', 912, () => {}, deps);
    assert.equal(committed, false);
    assert.equal(deps.calls.length, 1); // status チェックのみ
});

/**
 * followBaseBranch 用の execFileP フェイク（#950）。
 * @param {object} opts { dirty, behind, mergeFails }
 */
function makeFollowDeps({ dirty = false, porcelain = null, behind = 0, mergeFails = false, cleanFails = false } = {}) {
    const calls = [];
    let cleaned = false;
    return {
        calls,
        botGitBin: '/bot-git',
        execFileP: async (cmd, args) => {
            calls.push({ cmd, args });
            if (cmd === 'git' && args[0] === 'status') {
                if (porcelain !== null) return { stdout: cleaned ? '' : porcelain };
                return { stdout: dirty ? ' M f.js\n' : '' };
            }
            if (cmd === 'git' && args[0] === 'clean') {
                if (cleanFails) throw new Error('Permission denied');
                cleaned = true;
                return { stdout: '' };
            }
            if (cmd === 'git' && args[0] === 'rev-list') return { stdout: `${behind}\n` };
            if (cmd === '/bot-git' && args[0] === 'merge') {
                if (mergeFails) { const e = new Error('merge failed'); e.stderr = 'CONFLICT (content): f.js'; throw e; }
                return { stdout: '' };
            }
            return { stdout: '' };
        },
    };
}

test('followBaseBranch: base より遅れていなければ merge しない（current・#950）', async () => {
    const deps = makeFollowDeps({ behind: 0 });
    const res = await followBaseBranch('/wt', null, () => {}, deps);
    assert.equal(res.status, 'current');
    assert.equal(res.baseRef, 'origin/develop');
    // merge/abort は呼ばれない
    assert.ok(!deps.calls.some((c) => c.args[0] === 'merge'));
});

test('followBaseBranch: base が先行していれば bot-git で merge する（followed・#950）', async () => {
    const deps = makeFollowDeps({ behind: 3 });
    const res = await followBaseBranch('/wt', 'develop', () => {}, deps);
    assert.equal(res.status, 'followed');
    assert.equal(res.behind, 3);
    const merge = deps.calls.find((c) => c.cmd === '/bot-git' && c.args[0] === 'merge');
    assert.ok(merge, 'bot-git で merge する');
    assert.deepEqual(merge.args, ['merge', '--no-edit', 'origin/develop']);
    assert.ok(!deps.calls.some((c) => c.args[0] === 'merge' && c.args[1] === '--abort'));
});

test('followBaseBranch: コンフリクトなら merge --abort で戻し conflict を返す（#950）', async () => {
    const deps = makeFollowDeps({ behind: 2, mergeFails: true });
    const res = await followBaseBranch('/wt', null, () => {}, deps);
    assert.equal(res.status, 'conflict');
    assert.match(res.detail, /CONFLICT/);
    const abort = deps.calls.find((c) => c.cmd === 'git' && c.args[0] === 'merge' && c.args[1] === '--abort');
    assert.ok(abort, 'merge --abort で元に戻す');
});

test('followBaseBranch: ダーティな worktree では触らない（skipped-dirty・#950）', async () => {
    const deps = makeFollowDeps({ dirty: true, behind: 5 });
    const res = await followBaseBranch('/wt', null, () => {}, deps);
    assert.equal(res.status, 'skipped-dirty');
    // fetch / rev-list / merge は行わない
    assert.equal(deps.calls.length, 1);
    assert.equal(deps.calls[0].args[0], 'status');
});

test('followBaseBranch: 未追跡の生成物（__pycache__ / *.pyc）だけなら消してから追従する（#3841）', async () => {
    const deps = makeFollowDeps({
        porcelain: '?? assignments/src/__pycache__/\n?? tools/x.pyc\n',
        behind: 2,
    });
    const logs = [];
    const res = await followBaseBranch('/wt', null, (m) => logs.push(m), deps);
    assert.equal(res.status, 'followed');
    const clean = deps.calls.find((c) => c.cmd === 'git' && c.args[0] === 'clean');
    assert.ok(clean, 'git clean で消す');
    // glob に読まれないよう literal の pathspec にする
    assert.deepEqual(clean.args, ['clean', '-fd', '--', ':(literal)assignments/src/__pycache__/', ':(literal)tools/x.pyc']);
    assert.ok(logs.some((m) => /__pycache__/.test(m)), '消したものをログに出す');
});

test('followBaseBranch: 生成物のほかに汚れがあれば何も消さず、汚れたファイルを返す（#3841）', async () => {
    const deps = makeFollowDeps({
        porcelain: '?? assignments/src/__pycache__/\n M f.js\n?? notes.txt\n',
        behind: 2,
    });
    const res = await followBaseBranch('/wt', null, () => {}, deps);
    assert.equal(res.status, 'skipped-dirty');
    // 人間に見せるのは、消してよい生成物を除いたもの
    assert.deepEqual(res.files, ['f.js', 'notes.txt']);
    assert.ok(!deps.calls.some((c) => c.args[0] === 'clean'), '消さない');
    assert.ok(!deps.calls.some((c) => c.args[0] === 'merge'));
});

test('followBaseBranch: 生成物を消せなければ例外で抜けず、skipped-dirty で消せなかったものを返す（#3841）', async () => {
    const deps = makeFollowDeps({ porcelain: '?? a/__pycache__/\n', behind: 2, cleanFails: true });
    const res = await followBaseBranch('/wt', null, () => {}, deps);
    assert.equal(res.status, 'skipped-dirty');
    assert.deepEqual(res.files, ['a/__pycache__/']);
    assert.ok(!deps.calls.some((c) => c.args[0] === 'merge'));
});

test('followBaseBranch: 宣言 base を尊重する（origin/<branch>・#950）', async () => {
    const deps = makeFollowDeps({ behind: 1 });
    const res = await followBaseBranch('/wt', 'epic/koshien-738', () => {}, deps);
    assert.equal(res.baseRef, 'origin/epic/koshien-738');
    const fetch = deps.calls.find((c) => c.args[0] === 'fetch');
    assert.deepEqual(fetch.args, ['fetch', 'origin', 'epic/koshien-738']);
});

test('readContinuationFromWorktree: ファイルが無ければ null、あれば解析結果を返す', () => {
    const missing = readContinuationFromWorktree('/wt', 912, { existsSync: () => false });
    assert.equal(missing, null);
    const content = [continuationMarker(912, 'address-review', 2), '## 残タスク', '- x'].join('\n');
    const parsed = readContinuationFromWorktree('/wt', 912, {
        existsSync: () => true,
        readFileSync: () => content,
    });
    assert.equal(parsed.phase, 'address-review');
    assert.equal(parsed.iteration, 2);
});

/** applyCheckpointHandling 用の I/O フェイク一式 */
function makeCheckpointDeps({ dirty = false, hasFile = true, iteration = 1, phase = 'implement' } = {}) {
    const calls = { comments: [], blocked: [] };
    return {
        calls,
        execFileP: async (cmd, args) => (cmd === 'git' && args[0] === 'status'
            ? { stdout: dirty ? ' M x\n' : '' }
            : { stdout: '' }),
        existsSync: () => hasFile,
        readFileSync: () => [continuationMarker(1, phase, iteration), '## 残タスク', '- foo'].join('\n'),
        token: 't',
        readToken: 't',
        upsertMarkedComment: (repo, issue, markers, body) => calls.comments.push({ issue, body }),
        markBlocked: (item, body) => calls.blocked.push({ item, body }),
    };
}

test('applyCheckpointHandling: 上限内なら continuation コメントを upsert し Blocked にはしない', async () => {
    const deps = makeCheckpointDeps({ iteration: 1 });
    const item = { issue: 1, itemId: 'i1', status: 'In Progress' };
    const result = { signal: 'hitl', nextAiStatus: 'Awaiting Continuation' };
    await applyCheckpointHandling(item, '/wt', result, makeCfg(), {}, () => {}, deps);
    assert.equal(deps.calls.comments.length, 1);
    assert.equal(deps.calls.comments[0].issue, 1);
    assert.match(deps.calls.comments[0].body, /残タスク/);
    assert.match(deps.calls.comments[0].body, /- foo/);
    assert.equal(deps.calls.blocked.length, 0);
});

test('applyCheckpointHandling: 反復上限（既定3）超過で markBlocked にエスカレーションする', async () => {
    const deps = makeCheckpointDeps({ iteration: 4 });
    const item = { issue: 1, itemId: 'i1', status: 'In Progress' };
    const result = { signal: 'hitl', nextAiStatus: 'Awaiting Continuation' };
    await applyCheckpointHandling(item, '/wt', result, makeCfg(), {}, () => {}, deps);
    assert.equal(deps.calls.blocked.length, 1);
    assert.equal(deps.calls.blocked[0].item.issue, 1);
    assert.match(deps.calls.blocked[0].body, /反復上限/);
    // continuation コメント自体は escalate でも投稿する（人間への文脈提供）
    assert.equal(deps.calls.comments.length, 1);
});

test('applyCheckpointHandling: 🧭 トラッカーは反復上限を超えても Blocked にせず、🙋 を付けて人間の番にする（#4451）', async () => {
    const deps = makeCheckpointDeps({ iteration: 4, phase: 'release-check' });
    deps.calls.posted = [];
    deps.calls.faces = [];
    deps.postIssueComment = (repo, issue, body) => deps.calls.posted.push({ issue, body });
    deps.syncFaces = (it) => deps.calls.faces.push(it);
    const item = {
        issue: 7, itemId: 'i7', status: 'In Progress', aiStatus: 'Awaiting Continuation',
        labels: [TRACKING_LABEL_CP], hitlLabel: false,
    };
    const result = { signal: 'hitl', nextAiStatus: 'Awaiting Continuation' };
    await applyCheckpointHandling(item, '/wt', result, makeCfg(), {}, () => {}, deps);
    assert.equal(deps.calls.blocked.length, 0);
    assert.equal(deps.calls.posted.length, 1);
    assert.match(deps.calls.posted[0].body, /反復上限/);
    assert.match(deps.calls.posted[0].body, /release-check/);
    assert.doesNotMatch(deps.calls.posted[0].body, /Blocked/);
    assert.equal(deps.calls.faces.length, 1);
    assert.equal(deps.calls.faces[0].hitlLabel, true);
    assert.equal(deps.calls.faces[0].status, 'In Progress');
    assert.equal(deps.calls.faces[0].aiStatus, 'Awaiting Continuation');
});

test('trackerCheckpointEscalationBody: 🙋 を外すとリリース確認を続きから再開すると案内する（#4451）', () => {
    const body = trackerCheckpointEscalationBody({ issue: 42 }, 4, 3);
    assert.match(body, /4 回/);
    assert.match(body, /3 回/);
    assert.match(body, /続きから/);
    assert.doesNotMatch(body, /再トリアージ/);
});

test('applyCheckpointHandling: continuation ファイルが無ければコメントもエスカレーションもしない', async () => {
    const deps = makeCheckpointDeps({ hasFile: false });
    const item = { issue: 1, itemId: 'i1', status: 'In Progress' };
    const result = { signal: 'hitl', nextAiStatus: 'Awaiting Continuation' };
    await applyCheckpointHandling(item, '/wt', result, makeCfg(), {}, () => {}, deps);
    assert.equal(deps.calls.comments.length, 0);
    assert.equal(deps.calls.blocked.length, 0);
});

test('applyCheckpointHandling: 未コミット WIP があれば保険commit してから処理を続ける', async () => {
    const deps = makeCheckpointDeps({ dirty: true, iteration: 1 });
    const item = { issue: 1, itemId: 'i1', status: 'In Progress' };
    const result = { signal: 'hitl', nextAiStatus: 'Awaiting Continuation' };
    await applyCheckpointHandling(item, '/wt', result, makeCfg(), {}, () => {}, deps);
    assert.equal(deps.calls.comments.length, 1); // 保険commit 後も continuation 処理は続く
});

test('checkpointEscalationBody: 反復回数と上限を含み、worker のエラーではないと明示する', () => {
    const body = checkpointEscalationBody({ issue: 42 }, 4, 3);
    assert.match(body, /4 回/);
    assert.match(body, /3 回/);
    assert.match(body, /Blocked/);
    assert.match(body, /worker 自身がエラーを報告した/);
    // Blocked からの再開は phaseForItem の Blocked 分岐（address-review / triage）に従う。
    // continuation phase へは戻らないので、案内文言も指摘対応/再トリアージに揃える。
    assert.match(body, /指摘対応/);
    assert.match(body, /再トリアージ/);
});

test('collectContinuationContexts: Awaiting Continuation の item だけ continuation ファイルを読む', async () => {
    const pathCalls = [];
    const deps = {
        execFileP: async (cmd, args) => {
            pathCalls.push(args);
            return { stdout: '/wt/issue-5\n' };
        },
        existsSync: () => true,
        readFileSync: () => [continuationMarker(5, 'address-review', 2), '## 残タスク', '- foo'].join('\n'),
    };
    const items = [
        { issue: 5, status: 'In Progress', aiStatus: 'Awaiting Continuation' },
        { issue: 6, status: 'In Progress', aiStatus: 'Implementing' },
        { issue: 7, status: 'Review', aiStatus: null },
    ];
    const contexts = await collectContinuationContexts(items, new Set(), () => {}, deps);
    assert.deepEqual(Object.keys(contexts), ['5']);
    assert.equal(contexts[5].continuation.phase, 'address-review');
    assert.equal(contexts[5].continuation.iteration, 2);
    assert.equal(pathCalls.length, 1); // #6/#7 は対象外なので worktree にすら問い合わせない
});

test('collectContinuationContexts: 実行中の item は触らない（live phase と競合しない）', async () => {
    const deps = { execFileP: async () => { throw new Error('should not be called'); } };
    const items = [{ issue: 5, status: 'In Progress', aiStatus: 'Awaiting Continuation' }];
    const contexts = await collectContinuationContexts(items, new Set([5]), () => {}, deps);
    assert.deepEqual(contexts, {});
});

test('collectContinuationContexts: worktree にファイルが無い item は結果に含まれない（implement フォールバック側で処理）', async () => {
    const deps = {
        execFileP: async () => ({ stdout: '/wt/issue-5\n' }),
        existsSync: () => false,
    };
    const items = [{ issue: 5, status: 'In Progress', aiStatus: 'Awaiting Continuation' }];
    const contexts = await collectContinuationContexts(items, new Set(), () => {}, deps);
    assert.deepEqual(contexts, {});
});

// ---- Claude 使用量表示（#879） --------------------------------------------

test('boardResponse: state.claudeUsage を含める（無ければ null）', () => {
    const cfg = { assignee: 'me', concurrency: 2 };
    const empty = boardResponse(cfg, { running: new Map() });
    assert.strictEqual(empty.claudeUsage, null);
    const usage = { session: { percent: 23.5 }, weekly: { percent: 41.2 }, updatedAt: 1 };
    const withUsage = boardResponse(cfg, { running: new Map(), claudeUsage: usage });
    assert.deepStrictEqual(withUsage.claudeUsage, usage);
});

test('boardResponse: tick 中・ボードの取り直し中と interval を返す（モニターの「更新中」の印・#2681）', () => {
    const cfg = { assignee: 'me', concurrency: 2, intervalMs: 60000 };
    const idle = boardResponse(cfg, { running: new Map() });
    assert.strictEqual(idle.ticking, false);
    assert.strictEqual(idle.boardRefreshing, false);
    assert.strictEqual(idle.intervalMs, 60000);
    const busy = boardResponse(cfg, { running: new Map(), ticking: true, boardRefreshing: true });
    assert.strictEqual(busy.ticking, true);
    assert.strictEqual(busy.boardRefreshing, true);
    assert.strictEqual(boardResponse({ concurrency: 1 }, { running: new Map() }).intervalMs, null);
});

test('boardResponse: トークンごとの残り（rateLimits）と休む閾値を返す（残API の窓・#3076）', () => {
    const empty = boardResponse({ concurrency: 1 }, { running: new Map() });
    assert.strictEqual(empty.rateLimits, null);
    assert.deepStrictEqual(empty.rateThresholds, { skip: 200, warn: 500 });
    const limits = { bot: { core: { remaining: 4900, limit: 5000, reset: 1700 } }, read: { graphql: { remaining: 10, limit: 5000, reset: 1800 } } };
    const b = boardResponse({ concurrency: 1, rateThresholds: { skip: 100 } }, { running: new Map(), rateLimits: limits });
    assert.deepStrictEqual(b.rateLimits, limits);
    assert.deepStrictEqual(b.rateThresholds, { skip: 100, warn: 500 });
});

test('boardResponse: 読み取りの使い切りのあいだは、窓の rateLimits も札と同じく残り 0 にする（#3076）', () => {
    const now = 1_000_000_000_000;
    const limits = {
        bot: { core: { remaining: 4900, limit: 5000, reset: 1700 } },
        read: { graphql: { remaining: 3054, limit: 5000, reset: 1800 } },
    };
    const state = { running: new Map(), rateLimits: limits, readExhaustion: { until: now + 60_000 } };
    const b = boardResponse({ concurrency: 1, now: () => now }, state);
    assert.strictEqual(b.rateLimits.read.graphql.remaining, 0);
    assert.strictEqual(b.rateLimits.read.graphql.reset, Math.floor((now + 60_000) / 1000));
    assert.deepStrictEqual(b.rateLimits.bot, limits.bot);
    // 元の state は書きかえない
    assert.strictEqual(state.rateLimits.read.graphql.remaining, 3054);
    // 使い切りが過ぎたら rate_limit の口の答えのまま
    const after = boardResponse({ concurrency: 1, now: () => now + 120_000 }, state);
    assert.strictEqual(after.rateLimits.read.graphql.remaining, 3054);
});

test('statusResponse: state.claudeUsage を含める', () => {
    const cfg = { assignee: null, concurrency: 1 };
    const usage = { session: { percent: 5 }, weekly: { percent: 9 }, updatedAt: 2 };
    assert.deepStrictEqual(statusResponse(cfg, { running: new Map(), claudeUsage: usage }).claudeUsage, usage);
    assert.strictEqual(statusResponse(cfg, { running: new Map() }).claudeUsage, null);
});

test('updateClaudeUsage: usage ファイルから使用量を読み state に反映（updatedAt=mtime・#1027）', () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-usage-'));
    const usageFile = path.join(dir, 'claude-usage.json');
    fs.writeFileSync(usageFile, JSON.stringify({
        rate_limits: {
            five_hour: { used_percentage: 30 }, seven_day: { used_percentage: 60 },
        },
    }) + '\n');
    const state = { claudeUsage: null };
    // updatedAt は mtime 由来（読取時刻 now ではない）
    updateClaudeUsage(state, { usageFile, now: () => 42, statSync: () => ({ mtimeMs: 700 }) }, () => {});
    assert.strictEqual(state.claudeUsage.session.percent, 30);
    assert.strictEqual(state.claudeUsage.weekly.percent, 60);
    assert.strictEqual(state.claudeUsage.updatedAt, 700);
    // ファイルが更新されなければ、高頻度に読み直しても updatedAt は mtime のまま（age を偽装しない）
    updateClaudeUsage(state, { usageFile, now: () => 9999, statSync: () => ({ mtimeMs: 700 }) }, () => {});
    assert.strictEqual(state.claudeUsage.updatedAt, 700);
    // 取得できないときは既存値を保持（null 上書きしない）
    updateClaudeUsage(state, { usageFile: '/no/such/file.json', now: () => 99 }, () => {});
    assert.strictEqual(state.claudeUsage.updatedAt, 700);
});

test('updateClaudeUsage: 値が変わったときだけログする（毎 tick 読取でのログ肥大を防ぐ・#1027）', () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-usage-log-'));
    const usageFile = path.join(dir, 'claude-usage.json');
    const write = (pct) => fs.writeFileSync(usageFile, JSON.stringify({
        rate_limits: { five_hour: { used_percentage: pct }, seven_day: { used_percentage: 60 } },
    }) + '\n');
    const logs = [];
    const log = (m) => logs.push(m);
    const state = { claudeUsage: null };
    write(30);
    updateClaudeUsage(state, { usageFile, statSync: () => ({ mtimeMs: 1 }) }, log);
    // 値が同じなら再読取してもログしない（updatedAt=mtime だけ更新）
    updateClaudeUsage(state, { usageFile, statSync: () => ({ mtimeMs: 2 }) }, log);
    // 値が変わったらログする
    write(55);
    updateClaudeUsage(state, { usageFile, statSync: () => ({ mtimeMs: 3 }) }, log);
    const usageLogs = logs.filter((m) => m.startsWith('claude usage:'));
    assert.strictEqual(usageLogs.length, 2);
    assert.match(usageLogs[0], /session=30%/);
    assert.match(usageLogs[1], /session=55%/);
    assert.strictEqual(state.claudeUsage.updatedAt, 3);
});

test('tick: 毎 tick で Claude 使用量を読み直す（pause 中でも・#1027）', async () => {
    const { tick } = require('../src/daemon');
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-tick-usage-'));
    const usageFile = path.join(dir, 'claude-usage.json');
    fs.writeFileSync(usageFile, JSON.stringify({
        rate_limits: { five_hour: { used_percentage: 12 }, seven_day: { used_percentage: 34 } },
    }) + '\n');
    // pause 中は project へ一切触れず即 return するが、その前に usage は更新される。
    // これにより GitHub をモックせずに「tick が usage を読む」配線を検証できる。
    const state = { paused: true, running: new Map(), claudeUsage: null };
    const res = await tick({ usageFile, statSync: () => ({ mtimeMs: 800 }) }, state, () => {});
    assert.deepStrictEqual(res, { paused: true, picked: [] });
    assert.strictEqual(state.claudeUsage.session.percent, 12);
    assert.strictEqual(state.claudeUsage.weekly.percent, 34);
    assert.strictEqual(state.claudeUsage.updatedAt, 800);
});

// ---- HTTP: usage をライブ読取（GET /board・POST /refresh・#1027） ----------

/** テスト用: 起動済み server に対して method/path でリクエストし JSON を返す小ヘルパー */
const TEST_HTTP_TOKEN = 't'.repeat(64);
function httpRequestJson(port, method, pathname, payload, headers = { 'x-autopilot-token': TEST_HTTP_TOKEN }) {
    const http = require('node:http');
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, method, path: pathname, headers }, (res) => {
            let data = '';
            res.on('data', (c) => { data += c; });
            res.on('end', () => {
                try { resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }); } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
        req.end(payload);
    });
}

/** startHttp を port 0 で起動し listening を待つ */
async function startTestHttp(cfg, state) {
    const { startHttp } = require('../src/daemon');
    // 書き込みの守り（EPIC #2384 U3）: テストの要求は httpRequestJson が合言葉を付ける
    if (cfg.httpToken === undefined) cfg.httpToken = TEST_HTTP_TOKEN;
    const server = startHttp(cfg, state, () => {});
    if (!server.listening) await new Promise((r) => server.once('listening', r));
    return { server, port: server.address().port };
}

test('startHttp GET /board: usage をライブ読取して返す（worker 完了を待たない・#1027）', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-board-usage-'));
    const usageFile = path.join(dir, 'claude-usage.json');
    fs.writeFileSync(usageFile, JSON.stringify({
        rate_limits: { five_hour: { used_percentage: 22 }, seven_day: { used_percentage: 44 } },
    }) + '\n');
    const cfg = {
        ...makeCfg(), port: 0, assignee: null, concurrency: 1,
        now: () => 111, usageFile, statSync: () => ({ mtimeMs: 111 }),
    };
    const state = { paused: false, running: new Map(), board: null, claudeUsage: null };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const { status, body } = await httpRequestJson(port, 'GET', '/board');
        assert.strictEqual(status, 200);
        assert.strictEqual(body.claudeUsage.session.percent, 22);
        assert.strictEqual(body.claudeUsage.weekly.percent, 44);
        assert.strictEqual(body.claudeUsage.updatedAt, 111);
        // state にも反映されている（ライブ読取）
        assert.strictEqual(state.claudeUsage.session.percent, 22);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp GET /daemon-log: メモリの直近の行を since より新しいものだけ返す（#2668）', async () => {
    const { teeDaemonLog } = require('../src/daemon-log');
    const state = { paused: false, running: new Map(), board: null };
    const log = teeDaemonLog(() => {}, state, () => 1_000);
    log('tick start');
    log('dispatch #12 implement');
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0 }, state);
    try {
        const all = await httpRequestJson(port, 'GET', '/daemon-log');
        assert.strictEqual(all.status, 200);
        assert.strictEqual(all.body.seq, 2);
        assert.deepStrictEqual(all.body.lines.map((l) => l.text), ['tick start', 'dispatch #12 implement']);
        const since = await httpRequestJson(port, 'GET', '/daemon-log?since=1');
        assert.deepStrictEqual(since.body.lines.map((l) => l.text), ['dispatch #12 implement']);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp GET /api-usage: 記録のファイルを読んで集計を返す（GitHub に触らない・#2697）', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-api-usage-'));
    const file = path.join(dir, 'ledger.jsonl');
    const at = new Date(Date.now() - 60 * 1000).toISOString();
    fs.writeFileSync(file, `${JSON.stringify({ at, tokenKind: 'read', api: 'graphql', caller: 'tick:listItems', cost: 100,
        costSource: 'estimate', ok: true, rateLimited: false, fallback: false })}\n`);
    const prev = process.env.AUTOPILOT_API_LEDGER;
    process.env.AUTOPILOT_API_LEDGER = file;
    const state = { paused: false, running: new Map(), board: null };
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0, now: () => Date.now() }, state);
    try {
        const { status, body } = await httpRequestJson(port, 'GET', '/api-usage');
        assert.strictEqual(status, 200);
        const h1 = body.windows.find((w) => w.key === '1h');
        assert.deepStrictEqual(h1.byCaller.map((c) => [c.caller, c.cost]), [['tick:listItems', 100]]);
    } finally {
        if (prev === undefined) delete process.env.AUTOPILOT_API_LEDGER; else process.env.AUTOPILOT_API_LEDGER = prev;
        await new Promise((r) => server.close(r));
    }
});

test('startHttp GET /daemon-log: 行が無くても空で返す（#2668）', async () => {
    const state = { paused: false, running: new Map(), board: null };
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0 }, state);
    try {
        const { status, body } = await httpRequestJson(port, 'GET', '/daemon-log');
        assert.strictEqual(status, 200);
        assert.deepStrictEqual(body, { seq: 0, lines: [] });
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp POST /refresh: レート残量が僅少でも usage は更新する（skipLowPriority 非適用・#1027）', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-refresh-usage-'));
    const usageFile = path.join(dir, 'claude-usage.json');
    fs.writeFileSync(usageFile, JSON.stringify({
        rate_limits: { five_hour: { used_percentage: 33 }, seven_day: { used_percentage: 66 } },
    }) + '\n');
    const cfg = {
        ...makeCfg(), port: 0, assignee: null, concurrency: 1,
        usageFile, statSync: () => ({ mtimeMs: 222 }),
    };
    // skipLowPriority=true: board refresh（GraphQL）はスキップされるが usage は更新されるべき
    const state = {
        paused: false, running: new Map(), board: null, claudeUsage: null,
        ratePlan: { skipLowPriority: true, minRemaining: 5 },
    };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const { status, body } = await httpRequestJson(port, 'POST', '/refresh');
        assert.strictEqual(status, 200);
        assert.strictEqual(body.refreshed, false); // board refresh はレート僅少でスキップ
        assert.strictEqual(body.skipped, 'rate-limited');
        // だが usage はライブ読取されている（API を叩かないため skipLowPriority を適用しない）
        assert.strictEqual(state.claudeUsage.session.percent, 33);
        assert.strictEqual(state.claudeUsage.updatedAt, 222);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

// ---- 稼働バージョン表示 + 更新検知（#885） --------------------------------

test('boardResponse/statusResponse: version と autopilotUpdate を含める（無ければ null）', () => {
    const cfg = { assignee: 'me', concurrency: 2 };
    const empty = boardResponse(cfg, { running: new Map() });
    assert.strictEqual(empty.version, null);
    assert.strictEqual(empty.autopilotUpdate, null);
    const version = { branch: 'develop', commit: 'abcdef0123', shortCommit: 'abcdef0' };
    const upd = { available: true, behind: 2, commits: [], checkedAt: 1, error: null };
    const b = boardResponse(cfg, { running: new Map(), version, autopilotUpdate: upd });
    assert.deepStrictEqual(b.version, version);
    assert.deepStrictEqual(b.autopilotUpdate, upd);
    const s = statusResponse({ assignee: null, concurrency: 1 }, { running: new Map(), version, autopilotUpdate: upd });
    assert.deepStrictEqual(s.version, version);
    assert.deepStrictEqual(s.autopilotUpdate, upd);
});

test('checkForUpdate: 更新ありを state.autopilotUpdate に反映', async () => {
    const state = { version: { commit: 'boot0' }, autopilotUpdate: null };
    const cfg = { repoRoot: '/app', updateBranch: 'develop', now: () => 100 };
    const logs = [];
    const check = async (args) => {
        assert.strictEqual(args.bootCommit, 'boot0');
        assert.strictEqual(args.baseBranch, 'develop');
        return { available: true, behind: 3, commits: [{ shortCommit: 'a', subject: 'x' }], checkedAt: 100, error: null };
    };
    await checkForUpdate(cfg, state, (m) => logs.push(m), { check });
    assert.strictEqual(state.autopilotUpdate.available, true);
    assert.strictEqual(state.autopilotUpdate.behind, 3);
    // 更新あり初検知でログ
    assert.ok(logs.some((m) => /update available/.test(m)));
});

test('checkForUpdate: 失敗時は前回の available/behind を保持し error だけ更新', async () => {
    const state = {
        version: { commit: 'boot0' },
        autopilotUpdate: { available: true, behind: 5, commits: [{ shortCommit: 'a', subject: 'x' }], checkedAt: 1, error: null },
    };
    const cfg = { repoRoot: '/app', updateBranch: 'develop', now: () => 200 };
    const check = async () => ({ available: false, behind: 0, commits: [], checkedAt: 200, error: 'network down' });
    await checkForUpdate(cfg, state, () => {}, { check });
    // 前回値保持
    assert.strictEqual(state.autopilotUpdate.available, true);
    assert.strictEqual(state.autopilotUpdate.behind, 5);
    assert.strictEqual(state.autopilotUpdate.commits.length, 1);
    // error と checkedAt は更新
    assert.match(state.autopilotUpdate.error, /network down/);
    assert.strictEqual(state.autopilotUpdate.checkedAt, 200);
});

// ---- 共有の node_modules と develop の lock のずれ（#4088） --------------------------------
const depsLock = (v) => ({ packages: { '': {}, 'node_modules/a': { version: v } } });

test('checkDepsDrift: ずれていれば state.depsDrift に出し、初めて見つけたときだけログ', async () => {
    const state = { depsDrift: null };
    const cfg = { repoRoot: '/app', updateBranch: 'develop', now: () => 50 };
    const logs = [];
    const deps = {
        lockBlobId: async (ref) => { assert.strictEqual(ref, 'origin/develop'); return 'blob1'; },
        readLock: async () => depsLock('2.0.0'),
        installedMtime: () => 7,
        readInstalled: () => depsLock('1.0.0'),
    };
    await checkDepsDrift(cfg, state, (m) => logs.push(m), deps);
    assert.strictEqual(state.depsDrift.drift, true);
    assert.strictEqual(state.depsDrift.count, 1);
    assert.strictEqual(state.depsDrift.checkedAt, 50);
    assert.strictEqual(logs.filter((m) => /deps drift/.test(m)).length, 1);
    // 2 回目（同じ鍵）は lock を読み直さず、ログも出さない
    let reads = 0;
    await checkDepsDrift(cfg, state, (m) => logs.push(m), { ...deps, readLock: async () => { reads++; return depsLock('2.0.0'); } });
    assert.strictEqual(reads, 0);
    assert.strictEqual(logs.filter((m) => /deps drift/.test(m)).length, 1);
});

test('checkDepsDrift: 一致していれば drift=false', async () => {
    const state = {};
    const cfg = { repoRoot: '/app', now: () => 1 };
    await checkDepsDrift(cfg, state, () => {}, {
        lockBlobId: async () => 'b', readLock: async () => depsLock('1.0.0'),
        installedMtime: () => 1, readInstalled: () => depsLock('1.0.0'),
    });
    assert.strictEqual(state.depsDrift.drift, false);
});

test('checkDepsDrift: lock が読めないときは前回の結果を残し、error だけ載せる（札を消さない）', async () => {
    const state = { depsDrift: { drift: true, count: 3, reasons: ['x'], checkedAt: 1, error: null, key: 'k' } };
    const cfg = { repoRoot: '/app', now: () => 9 };
    await checkDepsDrift(cfg, state, () => {}, {
        lockBlobId: async () => { throw new Error('fatal: no such path token=ghs_abcdefghijklmnopqrstuvwxyz0123456789'); },
        readLock: async () => null, installedMtime: () => 1, readInstalled: () => null,
    });
    assert.strictEqual(state.depsDrift.drift, true);
    assert.strictEqual(state.depsDrift.count, 3);
    assert.match(state.depsDrift.error, /no such path/);
    assert.doesNotMatch(state.depsDrift.error, /ghs_abcdefghij/);
    assert.strictEqual(state.depsDrift.checkedAt, 9);
});

test('boardResponse/statusResponse: depsDrift を含める（無ければ null）', () => {
    const cfg = { assignee: 'me', concurrency: 1 };
    assert.strictEqual(boardResponse(cfg, { running: new Map() }).depsDrift, null);
    const dd = { drift: true, count: 1, reasons: [], checkedAt: 1, error: null };
    assert.deepStrictEqual(boardResponse(cfg, { running: new Map(), depsDrift: dd }).depsDrift, dd);
    assert.deepStrictEqual(statusResponse(cfg, { running: new Map(), depsDrift: dd }).depsDrift, dd);
});

test('startUpdateChecks: 起動時に 1 回チェックし unref タイマーを張る', async () => {
    const state = { version: { commit: 'boot0' }, autopilotUpdate: null };
    const cfg = { repoRoot: '/app', updateBranch: 'develop', updateCheckMs: 999, now: () => 1 };
    let checkCalls = 0;
    const check = async () => { checkCalls++; return { available: false, behind: 0, commits: [], checkedAt: 1, error: null }; };
    let unrefed = false;
    let scheduledMs = null;
    const setInterval = (fn, ms) => { scheduledMs = ms; return { unref: () => { unrefed = true; } }; };
    let depsCalls = 0;
    const checkDeps = async () => { depsCalls++; };
    await startUpdateChecks(cfg, state, () => {}, { check, setInterval, checkDeps });
    assert.strictEqual(checkCalls, 1); // 起動直後 1 回
    assert.strictEqual(depsCalls, 1); // 依存のずれも続けて 1 回（#4088）
    assert.strictEqual(scheduledMs, 999);
    assert.strictEqual(unrefed, true);
});

// ---- ローカル状態の live 反映（#888） --------------------------------
test('patchBoardCache: applies intents to the cached board item (no GraphQL)', () => {
    const state = {
        board: {
            updatedAt: 1,
            items: [
                { issue: 10, status: 'In Progress', aiStatus: 'Implementing', hitl: false },
                { issue: 11, status: 'Backlog', aiStatus: null },
            ],
        },
    };
    const patched = patchBoardCache(state, 10, [
        { field: 'Status', value: 'In Progress' },
        { field: 'AI Status', value: 'Self-Reviewing' },
    ]);
    assert.strictEqual(patched, true);
    assert.strictEqual(state.board.items[0].aiStatus, 'Self-Reviewing');
    assert.strictEqual(state.board.items[0].status, 'In Progress');
    // hitl などフィールド外のキーは保持される
    assert.strictEqual(state.board.items[0].hitl, false);
    // 他の item は変わらない
    assert.strictEqual(state.board.items[1].status, 'Backlog');
});

test('patchBoardCache: null value clears the field (e.g. AI Status on close)', () => {
    const state = { board: { items: [{ issue: 5, status: 'Review', aiStatus: 'Self-Reviewing' }] } };
    const patched = patchBoardCache(state, 5, [
        { field: 'Status', value: 'Close' },
        { field: 'AI Status', value: null },
    ]);
    assert.strictEqual(patched, true);
    assert.strictEqual(state.board.items[0].status, 'Close');
    assert.strictEqual(state.board.items[0].aiStatus, null);
});

test('patchBoardCache: skips when cache is absent or issue not present (no throw)', () => {
    // board 未在（refreshBoard 前）
    assert.strictEqual(patchBoardCache({}, 10, [{ field: 'Status', value: 'X' }]), false);
    assert.strictEqual(
        patchBoardCache({ board: { items: null } }, 10, [{ field: 'Status', value: 'X' }]),
        false,
    );
    // 当該 issue がキャッシュに無い
    const state = { board: { items: [{ issue: 99, status: 'Backlog' }] } };
    assert.strictEqual(patchBoardCache(state, 10, [{ field: 'Status', value: 'X' }]), false);
    assert.strictEqual(state.board.items[0].status, 'Backlog');
});

test('patchBoardCache: skips on empty/missing intents', () => {
    const state = { board: { items: [{ issue: 10, status: 'Backlog' }] } };
    assert.strictEqual(patchBoardCache(state, 10, []), false);
    assert.strictEqual(patchBoardCache(state, 10, null), false);
    assert.strictEqual(state.board.items[0].status, 'Backlog');
});

test('patchBoardCache: does not mutate the original cached item object (replaces reference)', () => {
    const original = { issue: 10, status: 'In Progress', aiStatus: 'Implementing' };
    const state = { board: { items: [original] } };
    patchBoardCache(state, 10, [{ field: 'AI Status', value: 'Self-Reviewing' }]);
    // 元オブジェクトは破壊されず、配列の参照が差し替わる（applyIntentsToItem は copy を返す）
    assert.strictEqual(original.aiStatus, 'Implementing');
    assert.notStrictEqual(state.board.items[0], original);
    assert.strictEqual(state.board.items[0].aiStatus, 'Self-Reviewing');
});

// ---- 💤 later（「あとでやる」一覧・#1190） --------------------------------

function makeLaterDeps(initial = []) {
    const calls = { get: 0, edit: [] };
    let labels = [...initial];
    return {
        calls,
        get labels() { return labels; },
        deps: {
            token: 'bot', readToken: 'read',
            getIssueLabels: async () => { calls.get += 1; return [...labels]; },
            editLabels: async (repo, n, type, diff) => {
                calls.edit.push({ n, type, diff });
                // 書き込み中に後続リクエストが割り込めるよう 1 tick 譲る
                await new Promise((r) => setImmediate(r));
                labels = labels.filter((l) => !(diff.remove || []).includes(l)).concat(diff.add || []);
            },
        },
    };
}

test('setLaterLabel: ラベルを付与し、board / items キャッシュの labels を書き換える（再取得しない）', async () => {
    const d = makeLaterDeps([AUTOPILOT_LABEL]);
    const state = {
        board: { items: [{ issue: 5, labels: [AUTOPILOT_LABEL], later: false }] },
        itemsCache: { at: 1, items: [{ issue: 5, labels: [AUTOPILOT_LABEL] }] },
    };
    const r = await setLaterLabel(makeCfg(), state, () => {}, 5, true, d.deps);
    assert.deepStrictEqual(r, { issue: 5, later: true, changed: true });
    assert.deepStrictEqual(d.calls.edit, [{ n: 5, type: 'issue', diff: { add: [LATER_LABEL], remove: [] } }]);
    assert.strictEqual(state.board.items[0].later, true);
    assert.deepStrictEqual(state.board.items[0].labels, [AUTOPILOT_LABEL, LATER_LABEL]);
    assert.deepStrictEqual(state.itemsCache.items[0].labels, [AUTOPILOT_LABEL, LATER_LABEL]);
    assert.strictEqual(state.laterOps.size, 0);
});

test('setLaterLabel: 既に目的の状態なら書き込まない（冪等）', async () => {
    const d = makeLaterDeps([LATER_LABEL]);
    const r = await setLaterLabel(makeCfg(), {}, () => {}, 5, true, d.deps);
    assert.deepStrictEqual(r, { issue: 5, later: true, changed: false });
    assert.strictEqual(d.calls.edit.length, 0);
});

test('setLaterLabel: 同一 Issue の同時リクエストは並走させず、最後の意図へ畳み込む', async () => {
    const d = makeLaterDeps([]);
    const state = {};
    const log = () => {};
    // あとで → 今やる → あとで → 今やる を連打（1 本目の処理中に残りが来る）
    const ps = [true, false, true, false].map((v) => setLaterLabel(makeCfg(), state, log, 5, v, d.deps));
    const rs = await Promise.all(ps);
    // 全員が同じ最終状態（最後に押した向き）を受け取る
    for (const r of rs) assert.strictEqual(r.later, false);
    assert.deepStrictEqual(d.labels, []);
    // 1 周目（付与）+ 畳み込み後の 2 周目（除去）だけ。途中の true/false は書き込まない
    assert.strictEqual(d.calls.edit.length, 2);
    assert.strictEqual(d.calls.get, 2);
    assert.strictEqual(state.laterOps.size, 0);
});

test('setLaterLabel: 別 Issue は独立に処理する', async () => {
    const d = makeLaterDeps([]);
    const state = {};
    const [a, b] = await Promise.all([
        setLaterLabel(makeCfg(), state, () => {}, 5, true, d.deps),
        setLaterLabel(makeCfg(), state, () => {}, 6, true, d.deps),
    ]);
    assert.strictEqual(a.issue, 5);
    assert.strictEqual(b.issue, 6);
    assert.deepStrictEqual(d.calls.edit.map((c) => c.n).sort(), [5, 6]);
});

test('setLaterLabel: 失敗は reject し、次のリクエストを妨げない', async () => {
    const state = {};
    const failing = {
        token: 'bot', readToken: 'read',
        getIssueLabels: async () => [],
        editLabels: async () => { throw new Error('boom'); },
    };
    await assert.rejects(setLaterLabel(makeCfg(), state, () => {}, 5, true, failing), /boom/);
    assert.strictEqual(state.laterOps.size, 0);
    const d = makeLaterDeps([]);
    const r = await setLaterLabel(makeCfg(), state, () => {}, 5, true, d.deps);
    assert.strictEqual(r.changed, true);
});

test('patchLaterCache: キャッシュが無い / 対象が無い場合は何もしない', () => {
    const state = { board: { items: [{ issue: 1, labels: [] }] } };
    patchLaterCache({}, 1, true);
    patchLaterCache(state, 2, true);
    assert.deepStrictEqual(state.board.items, [{ issue: 1, labels: [] }]);
});

test('startHttp POST /later: 入力検証（issue / later 必須）', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1 };
    const state = { paused: false, running: new Map(), board: null };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        let r = await httpRequestJson(port, 'POST', '/later', JSON.stringify({ issue: 5 }));
        assert.strictEqual(r.status, 400);
        r = await httpRequestJson(port, 'POST', '/later', JSON.stringify({ issue: 'x', later: true }));
        assert.strictEqual(r.status, 400);
        r = await httpRequestJson(port, 'POST', '/later', '{not json');
        assert.strictEqual(r.status, 400);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

// ---- Claude 使用量による自動 pause / 強制再開（#1193） ----------------------

const USAGE_NOW = Date.parse('2026-10-25T10:00:00Z');
function usageState(session, weekly, extra = {}) {
    return {
        paused: false, pausedBy: null, running: new Map(), usageOverrides: {},
        claudeUsage: {
            session: { percent: session, resetsAt: USAGE_NOW + 3600_000 },
            weekly: { percent: weekly, resetsAt: USAGE_NOW + 72 * 3600_000 },
            updatedAt: USAGE_NOW,
        },
        ...extra,
    };
}

test('applyUsagePause: セッション 90% で pausedBy=usage、閾値割れで自動再開', () => {
    const { applyUsagePause } = require('../src/daemon');
    const cfg = { now: () => USAGE_NOW };
    const state = usageState(92, 10);
    applyUsagePause(state, cfg, () => {});
    assert.strictEqual(state.paused, true);
    assert.strictEqual(state.pausedBy, 'usage');
    assert.strictEqual(state.usagePause.window, 'session');
    // 枠リセット後（resetsAt 経過）は usage ファイルが据え置きでも自動再開
    applyUsagePause(state, { now: () => USAGE_NOW + 3600_000 }, () => {});
    assert.strictEqual(state.paused, false);
    assert.strictEqual(state.pausedBy, null);
});

test('applyUsagePause: 人間の pause は上書きせず、自動で外さない', () => {
    const { applyUsagePause } = require('../src/daemon');
    const state = usageState(99, 99, { paused: true, pausedBy: 'human' });
    applyUsagePause(state, { now: () => USAGE_NOW }, () => {});
    assert.strictEqual(state.pausedBy, 'human');
    state.claudeUsage.session.percent = 1;
    state.claudeUsage.weekly.percent = 1;
    applyUsagePause(state, { now: () => USAGE_NOW }, () => {});
    assert.deepStrictEqual([state.paused, state.pausedBy], [true, 'human']);
});

test('applyUsagePause: settings の閾値を使う', () => {
    const { applyUsagePause } = require('../src/daemon');
    const state = usageState(80, 10);
    applyUsagePause(state, { now: () => USAGE_NOW, settings: { usagePause: { sessionPercent: 75 } } }, () => {});
    assert.strictEqual(state.pausedBy, 'usage');
});

test('forceResumeUsage: 超過枠を次のリセットまで強制し、期限で外れて再び pause', () => {
    const { applyUsagePause, forceResumeUsage } = require('../src/daemon');
    const state = usageState(92, 10);
    applyUsagePause(state, { now: () => USAGE_NOW }, () => {});
    const r = forceResumeUsage(state, { now: () => USAGE_NOW }, () => {});
    assert.strictEqual(r.paused, false);
    assert.deepStrictEqual(Object.keys(state.usageOverrides), ['session']);
    assert.strictEqual(state.usagePause.forced[0].resetsAt, USAGE_NOW + 3600_000);
    // 強制中に週間が超えたら週間側で pause
    state.claudeUsage.weekly.percent = 96;
    applyUsagePause(state, { now: () => USAGE_NOW + 60_000 }, () => {});
    assert.deepStrictEqual([state.pausedBy, state.usagePause.window], ['usage', 'weekly']);
    // 週間も強制 → 次のセッション枠（新しい resetsAt）で再び 91% なら、期限切れ後に再 pause
    forceResumeUsage(state, { now: () => USAGE_NOW + 60_000 }, () => {});
    assert.strictEqual(state.paused, false);
    state.claudeUsage.session = { percent: 91, resetsAt: USAGE_NOW + 6 * 3600_000 };
    applyUsagePause(state, { now: () => USAGE_NOW + 2 * 3600_000 }, () => {});
    assert.deepStrictEqual([state.pausedBy, state.usagePause.window], ['usage', 'session']);
    assert.deepStrictEqual(Object.keys(state.usageOverrides), ['weekly']);
});

test('tick: usage 超過なら dispatch せず pause で早期 return（#1193）', async () => {
    const { tick } = require('../src/daemon');
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-tick-usage-pause-'));
    const usageFile = path.join(dir, 'claude-usage.json');
    fs.writeFileSync(usageFile, JSON.stringify({
        rate_limits: { five_hour: { used_percentage: 95 }, seven_day: { used_percentage: 10 } },
    }) + '\n');
    const state = { paused: false, pausedBy: null, running: new Map(), claudeUsage: null };
    // resetsAt なし → updatedAt（mtime）から 5 時間以内は有効
    const res = await tick({ usageFile, now: () => 1000, statSync: () => ({ mtimeMs: 900 }) }, state, () => {});
    assert.deepStrictEqual(res, { paused: true, picked: [] });
    assert.strictEqual(state.pausedBy, 'usage');
});

test('startHttp: usage pause 中の /resume は 409 で /force-resume へ誘導し、/force-resume で再開', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, now: () => USAGE_NOW, usageFile: '/no/such/usage.json' };
    const state = usageState(92, 10);
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const b = await httpRequestJson(port, 'GET', '/board');
        assert.strictEqual(b.body.pausedBy, 'usage');
        assert.strictEqual(b.body.usagePause.window, 'session');
        const r = await httpRequestJson(port, 'POST', '/resume');
        assert.strictEqual(r.status, 409);
        assert.strictEqual(r.body.forceResumeRequired, true);
        assert.strictEqual(state.pausedBy, 'usage');
        const f = await httpRequestJson(port, 'POST', '/force-resume');
        assert.strictEqual(f.status, 200);
        assert.strictEqual(f.body.paused, false);
        const s = await httpRequestJson(port, 'GET', '/status');
        assert.strictEqual(s.body.usagePause.forced[0].window, 'session');
        assert.ok(s.body.usageOverrides.session);
    } finally {
        server.close();
    }
});

// === 起動時の認証待ち: bootProjectInfo（Bot のトークンが取れないまま起動してもモニタを開ける・#1510） ===

const TOKEN_UNAVAILABLE = 'bot-token: Bot のトークンが取れません（~/.config/smalruby-bot/private-key.pem と bin/bot-token --whoami を確認）';

test('bootProjectInfo: 認証が取れるまで auth で pause して待ち、回復したら Project 情報を入れて pause を外す', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const cfg = { owner: 'o', project: 4, projectId: null, fields: null, statusOrder: [] };
    const state = { paused: false, pausedBy: null, authError: null, booting: false, running: new Map() };
    let calls = 0;
    const seen = [];
    await bootProjectInfo(cfg, state, () => {}, {
        resolveProjectInfo: async () => {
            calls += 1;
            if (calls < 3) throw new Error(TOKEN_UNAVAILABLE);
            return { projectId: 'PVT_x', fields: { Status: { options: { 'Sprint Backlog': 'a', 'In Progress': 'b' } } } };
        },
        sleep: async () => {
            seen.push({ booting: state.booting, paused: state.paused, pausedBy: state.pausedBy, authError: !!state.authError });
        },
    });
    assert.equal(calls, 3);
    // 待っている間は起動待ち + auth の auto-pause（モニタに鍵の確かめ方を出す）
    assert.deepStrictEqual(seen, [
        { booting: true, paused: true, pausedBy: 'auth', authError: true },
        { booting: true, paused: true, pausedBy: 'auth', authError: true },
    ]);
    assert.equal(cfg.projectId, 'PVT_x');
    assert.deepStrictEqual(cfg.statusOrder, ['Sprint Backlog', 'In Progress']);
    assert.equal(state.booting, false);
    assert.equal(state.paused, false);
    assert.equal(state.pausedBy, null);
    assert.equal(state.authError, null);
});

test('bootProjectInfo: 待っている間に人間が pause したら、回復しても pause のまま', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const cfg = { owner: 'o', project: 4 };
    const state = { paused: false, pausedBy: null, authError: null, booting: false, running: new Map() };
    let calls = 0;
    await bootProjectInfo(cfg, state, () => {}, {
        resolveProjectInfo: async () => {
            calls += 1;
            if (calls === 1) throw new Error(TOKEN_UNAVAILABLE);
            return { projectId: 'P', fields: {} };
        },
        sleep: async () => { state.paused = true; state.pausedBy = 'human'; },
    });
    assert.equal(state.booting, false);
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'human');
    assert.equal(state.authError, null);
});

test('bootProjectInfo: 認証以外のエラーは待たずに throw する（supervisor が再起動する）', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, authError: null, booting: false, running: new Map() };
    let slept = false;
    await assert.rejects(
        bootProjectInfo({ owner: 'o', project: 4 }, state, () => {}, {
            resolveProjectInfo: async () => { throw new Error('getaddrinfo ENOTFOUND api.github.com'); },
            sleep: async () => { slept = true; },
        }),
        /ENOTFOUND/,
    );
    assert.equal(slept, false);
    assert.equal(state.booting, false);
});

test('runTickOnce: 起動待ちの間は tick しない', async () => {
    const { runTickOnce } = require('../src/daemon');
    let ticked = false;
    const r = await runTickOnce({}, { booting: true, running: new Map() }, () => {}, { tick: async () => { ticked = true; return {}; } });
    assert.equal(ticked, false);
    assert.equal(r.booting, true);
    assert.equal(r.ran, false);
});

test('boardResponse / statusResponse: 起動待ちなら booting と、モニタで起動まで進む手順を返す', () => {
    const { BOOT_REAUTH_HINT, REAUTH_HINT } = require('../src/daemon');
    const cfg = { assignee: null, concurrency: 1 };
    const booting = { running: new Map(), booting: true, paused: true, pausedBy: 'auth', authError: 'expired' };
    assert.equal(boardResponse(cfg, booting).booting, true);
    assert.equal(boardResponse(cfg, booting).reauthHint, BOOT_REAUTH_HINT);
    assert.equal(statusResponse(cfg, booting).booting, true);
    // 稼働中の失効は従来の手順のまま
    const running = { running: new Map(), paused: true, pausedBy: 'auth', authError: 'expired' };
    assert.equal(boardResponse(cfg, running).booting, false);
    assert.equal(boardResponse(cfg, running).reauthHint, REAUTH_HINT);
});

test('startHttp: 起動待ちの間は Project 情報が要る操作を 503 で断り、/board と /status は返す', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, projectId: null, fields: null, now: () => 1 };
    const state = { paused: true, pausedBy: 'auth', authError: 'expired', booting: true, running: new Map(), board: null };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        for (const p of ['/tick', '/refresh', '/resume', '/inject?issue=1&phase=implement', '/resolve-conflict?issue=1']) {
            const { status, body } = await httpRequestJson(port, 'POST', p);
            assert.strictEqual(status, 503, p);
            assert.strictEqual(body.booting, true, p);
            assert.strictEqual(body.notNow, true, p + ': 起動待ちは「いまはできない」の断り（#3026）');
        }
        assert.strictEqual(state.paused, true, '/resume で auth の pause が外れていない');
        const board = await httpRequestJson(port, 'GET', '/board');
        assert.strictEqual(board.status, 200);
        assert.strictEqual(board.body.booting, true);
        const st = await httpRequestJson(port, 'GET', '/status');
        assert.strictEqual(st.status, 200);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('bootProjectInfo: 認証が通る起動でも、最初の取得が終わるまでは booting（その間の tick を断る）', async () => {
    const { bootProjectInfo, runTickOnce } = require('../src/daemon');
    const cfg = { owner: 'o', project: 4 };
    const state = { paused: false, pausedBy: null, authError: null, booting: true, running: new Map() };
    let release;
    const gate = new Promise((r) => { release = r; });
    let ticked = false;
    const p = bootProjectInfo(cfg, state, () => {}, {
        resolveProjectInfo: async () => { await gate; return { projectId: 'P', fields: {} }; },
    });
    // 取得中: booting のまま・認証エラーは無い（モニタは「起動中」）
    const r = await runTickOnce(cfg, state, () => {}, { tick: async () => { ticked = true; return {}; } });
    assert.equal(r.booting, true);
    assert.equal(ticked, false);
    assert.equal(boardResponse({ concurrency: 1 }, state).notice, 'starting');
    release();
    await p;
    assert.equal(state.booting, false);
    assert.equal(boardResponse({ concurrency: 1 }, state).notice, null);
});

test('bootProjectInfo: once（単発実行）は認証エラーでも待たずに throw する', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, authError: null, booting: true, running: new Map() };
    let slept = false;
    await assert.rejects(
        bootProjectInfo({ owner: 'o', project: 4 }, state, () => {}, {
            once: true,
            resolveProjectInfo: async () => { throw new Error(TOKEN_UNAVAILABLE); },
            sleep: async () => { slept = true; },
        }),
        /取れません/,
    );
    assert.equal(slept, false);
    assert.equal(state.booting, false);
});

test('bootProjectInfo: usage で pause していたら、回復しても usage の pause は残す', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const state = { paused: true, pausedBy: 'usage', authError: null, booting: true, running: new Map() };
    await bootProjectInfo({ owner: 'o', project: 4 }, state, () => {}, {
        resolveProjectInfo: async () => ({ projectId: 'P', fields: {} }),
    });
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'usage');
});

// ---- HTTP: 書き込みの受け付けの守り（127.0.0.1・合言葉・Origin / Host・EPIC #2384 U3） ----

/** 生の HTTP 要求（ヘッダを自由に付ける）。本文はテキストで返す */
function httpRaw(port, method, pathname, headers = {}) {
    const http = require('node:http');
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, method, path: pathname, headers }, (res) => {
            let data = '';
            res.on('data', (c) => { data += c; });
            res.on('end', () => resolve({ status: res.statusCode, text: data, headers: res.headers }));
        });
        req.on('error', reject);
        req.end();
    });
}

test('startHttp: 合言葉の無い・違う POST は 403、合っていれば通る。別の Origin / Host は 403', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1 };
    const state = { paused: false, pausedBy: null, running: new Map(), board: null };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const none = await httpRaw(port, 'POST', '/pause');
        assert.strictEqual(none.status, 403);
        assert.strictEqual(state.paused, false);
        const wrong = await httpRaw(port, 'POST', '/pause', { 'x-autopilot-token': 'x'.repeat(64) });
        assert.strictEqual(wrong.status, 403);
        // 合言葉はレスポンスに出さない
        assert.ok(!wrong.text.includes(TEST_HTTP_TOKEN));
        const cross = await httpRaw(port, 'POST', '/pause', {
            'x-autopilot-token': TEST_HTTP_TOKEN, origin: 'http://evil.example',
        });
        assert.strictEqual(cross.status, 403);
        const rebind = await httpRaw(port, 'GET', '/status', { host: `evil.example:${port}` });
        assert.strictEqual(rebind.status, 403);
        // ルーティングの手前で守るので、ほかのモジュールが受ける POST（/blocked/answer・/tasks）にもかかる
        assert.strictEqual((await httpRaw(port, 'POST', '/blocked/answer')).status, 403);
        assert.strictEqual((await httpRaw(port, 'POST', '/tasks')).status, 403);
        const ok = await httpRaw(port, 'POST', '/pause', {
            'x-autopilot-token': TEST_HTTP_TOKEN, origin: `http://localhost:${port}`,
        });
        assert.strictEqual(ok.status, 200);
        assert.strictEqual(state.paused, true);
        // GET は合言葉なしで読める
        assert.strictEqual((await httpRaw(port, 'GET', '/status')).status, 200);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp GET /: モニターの HTML に合言葉を埋め、キャッシュさせない', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1 };
    const state = { paused: false, running: new Map(), board: null };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const r = await httpRaw(port, 'GET', '/');
        assert.strictEqual(r.status, 200);
        assert.ok(r.text.includes(`<meta name="autopilot-token" content="${TEST_HTTP_TOKEN}">`));
        assert.strictEqual(r.headers['cache-control'], 'no-store');
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp: 既定では 127.0.0.1 だけで待つ（cfg.httpHost で変えられる）', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1 };
    const state = { paused: false, running: new Map(), board: null };
    const { server } = await startTestHttp(cfg, state);
    try {
        assert.strictEqual(server.address().address, '127.0.0.1');
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp: 合言葉が無い cfg でも起動時に作り、守りを外さない', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, httpToken: null };
    const state = { paused: false, running: new Map(), board: null };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        assert.match(cfg.httpToken, /^[0-9a-f]{64}$/);
        assert.strictEqual((await httpRaw(port, 'POST', '/pause')).status, 403);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('writeHttpTokenFile: 0600 で書き、既にあっても 0600 に直す', () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { writeHttpTokenFile, httpTokenFilePath } = require('../src/daemon');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-http-token-'));
    const file = httpTokenFilePath(18787, dir);
    assert.strictEqual(file, path.join(dir, 'autopilot-http-token-18787'));
    fs.writeFileSync(file, 'old', { mode: 0o644 });
    writeHttpTokenFile(file, 'abc');
    assert.strictEqual(fs.readFileSync(file, 'utf8'), 'abc\n');
    assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
});

test('removeOwnedFile: 中身が自分のもののときだけ消す（2 つ目の daemon が 1 つ目の合言葉を消さない・#2940）', () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { writeHttpTokenFile, httpTokenFilePath, removeOwnedFile } = require('../src/daemon');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daemon-http-token-'));
    const file = httpTokenFilePath(18787, dir);
    writeHttpTokenFile(file, 'first');
    // ほかの daemon の合言葉は消さない
    assert.strictEqual(removeOwnedFile(file, 'second'), false);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), 'first\n');
    // 自分の合言葉なら消す
    assert.strictEqual(removeOwnedFile(file, 'first'), true);
    assert.strictEqual(fs.existsSync(file), false);
    // 無いファイルは何もしない
    assert.strictEqual(removeOwnedFile(file, 'first'), false);
});

test('portInUse: 同じポートで待っているものがあれば true、空いていれば false（#2940）', async () => {
    const http = require('node:http');
    const { portInUse } = require('../src/daemon');
    const server = http.createServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
        assert.strictEqual(await portInUse(port, '127.0.0.1'), true);
    } finally {
        await new Promise((r) => server.close(r));
    }
    assert.strictEqual(await portInUse(port, '127.0.0.1'), false);
});

test('startHttp: listen に成功してから onListening を呼び、失敗したら onListenError だけを呼ぶ（#2940）', async () => {
    const http = require('node:http');
    const { startHttp } = require('../src/daemon');
    const busy = http.createServer();
    await new Promise((r) => busy.listen(0, '127.0.0.1', r));
    const { port } = busy.address();
    const calls = [];
    try {
        const cfg = { ...makeCfg(), port, httpHost: '127.0.0.1', httpToken: TEST_HTTP_TOKEN };
        const state = { paused: false, running: new Map(), board: null };
        const err = await new Promise((resolve) => {
            startHttp(cfg, state, () => {}, {
                onListening: () => calls.push('listening'),
                onListenError: (e) => { calls.push('error'); resolve(e); },
            });
        });
        assert.strictEqual(err.code, 'EADDRINUSE');
        assert.deepStrictEqual(calls, ['error']);
    } finally {
        await new Promise((r) => busy.close(r));
    }
    const cfg2 = { ...makeCfg(), port: 0, httpHost: '127.0.0.1', httpToken: TEST_HTTP_TOKEN };
    const state2 = { paused: false, running: new Map(), board: null };
    let server;
    await new Promise((resolve) => {
        server = startHttp(cfg2, state2, () => {}, { onListening: resolve, onListenError: () => calls.push('error2') });
    });
    try {
        assert.strictEqual(server.listening, true);
        assert.deepStrictEqual(calls, ['error']);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp POST /answer: メモだけ保存はローカルに置くだけ、GET /board の monitorQuestions に出る（U1・U2）', async () => {
    const { createAnswerStore } = require('../src/monitor-answers');
    const store = createAnswerStore({ now: () => 0 });
    store.setQuestions(7, { phase: 'triage', round: 1, questions: [{ id: 'q1', text: 't', options: [{ key: 'a', label: 'A' }] }] });
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, now: () => 5 };
    const state = { paused: false, running: new Map(), board: null, answerStore: store, monitorReleases: {} };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const r = await httpRequestJson(port, 'POST', '/answer', JSON.stringify({ issue: 7, answers: [{ q: 'q1', key: 'a', note: 'メモ' }], proceed: false }));
        assert.strictEqual(r.status, 200);
        assert.deepStrictEqual(state.monitorReleases, {}); // 🙋 は外さない
        const b = await httpRequestJson(port, 'GET', '/board');
        assert.deepStrictEqual(b.body.monitorQuestions.map((q) => [q.issue, q.status, q.answered, q.total]), [[7, 'open', 1, 1]]);
        assert.strictEqual((await httpRequestJson(port, 'POST', '/answer', JSON.stringify({ issue: 7, answers: [{ q: 'zz', key: 'a' }], proceed: false }))).status, 400);
        assert.strictEqual((await httpRequestJson(port, 'POST', '/answer', JSON.stringify({ issue: 9, answers: [], proceed: false }))).status, 404);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp POST /delegate: 入力と対象を確かめて 4xx を返し、GET /board の humanWait に押せるかが出る（#2404）', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, now: () => 5 };
    const items = [
        { issue: 7, itemId: 'I7', status: 'Sprint Backlog', kind: 'Issue', hitlLabel: true, labels: ['🙋 HITL'], title: 'a' },
        { issue: 8, itemId: 'I8', status: 'Backlog', kind: 'Issue', hitlLabel: true, labels: ['🙋 HITL'], title: 'b' },
        { issue: 9, itemId: 'I9', status: 'Sprint Backlog', kind: 'Issue', hitlLabel: false, labels: [], title: 'c' },
    ];
    const state = { paused: true, running: new Map(), board: { items, updatedAt: null }, monitorReleases: {} };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const post = (body) => httpRequestJson(port, 'POST', '/delegate', JSON.stringify(body));
        assert.strictEqual((await post({ issue: 'x' })).status, 400);
        assert.strictEqual((await post({ issue: 99 })).status, 404);
        const notWait = await post({ issue: 9 });
        assert.deepStrictEqual([notWait.status, notWait.body.code], [409, 'not-human-wait']);
        const human = await post({ issue: 8 });
        assert.deepStrictEqual([human.status, human.body.code], [409, 'human-work']);
        assert.deepStrictEqual(state.monitorReleases, {});
        const b = await httpRequestJson(port, 'GET', '/board');
        assert.deepStrictEqual(b.body.humanWait.map((r) => [r.issue, r.delegate.ok, r.delegate.action || r.delegate.code]),
            [[7, true, 'release'], [8, false, 'human-work']]);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

// === 人間の pause の引き継ぎと、起動時のレート制限待ち（#2384） ===

const RATE_LIMITED = 'GraphQL: API rate limit exceeded for installation ID 12345';

test('bootProjectInfo: レート制限では exit せず、リセットまで待って取り直す（#2384）', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const cfg = { owner: 'o', project: 4 };
    const state = { paused: false, pausedBy: null, authError: null, booting: false, running: new Map() };
    const now = 1_000_000_000_000;
    let calls = 0;
    const waits = [];
    await bootProjectInfo(cfg, state, () => {}, {
        now: () => now,
        getRateLimit: async () => ({ graphql: { remaining: 0, reset: (now + 60_000) / 1000 } }),
        resolveProjectInfo: async () => {
            calls += 1;
            if (calls < 3) throw new Error(RATE_LIMITED);
            return { projectId: 'P', fields: {} };
        },
        sleep: async (ms) => { waits.push({ ms, booting: state.booting, reason: state.bootWait && state.bootWait.reason }); },
    });
    assert.equal(calls, 3);
    assert.deepStrictEqual(waits, [
        { ms: 70_000, booting: true, reason: 'rate-limit' },
        { ms: 70_000, booting: true, reason: 'rate-limit' },
    ]);
    assert.equal(cfg.projectId, 'P');
    assert.equal(state.booting, false);
    assert.equal(state.bootWait, null);
    // レート制限は auth の pause にしない
    assert.equal(state.paused, false);
});

test('bootProjectInfo: rate_limit が取れなくても倍々で待ち、once なら throw する', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const state = { paused: false, pausedBy: null, authError: null, booting: false, running: new Map() };
    let calls = 0;
    const waits = [];
    await bootProjectInfo({ owner: 'o', project: 4 }, state, () => {}, {
        now: () => 0,
        getRateLimit: async () => { throw new Error('rate_limit failed'); },
        resolveProjectInfo: async () => { calls += 1; if (calls < 3) throw new Error(RATE_LIMITED); return { projectId: 'P', fields: {} }; },
        sleep: async (ms) => { waits.push(ms); },
    });
    assert.deepStrictEqual(waits, [30_000, 60_000]);
    await assert.rejects(
        bootProjectInfo({ owner: 'o', project: 4 }, { running: new Map() }, () => {}, {
            once: true, resolveProjectInfo: async () => { throw new Error(RATE_LIMITED); },
        }),
        /rate limit/,
    );
});

test('bootProjectInfo: 引き継いだ人間の pause はレート制限・認証の待ちのあとも残る', async () => {
    const { bootProjectInfo } = require('../src/daemon');
    const state = { paused: true, pausedBy: 'human', authError: null, booting: false, running: new Map() };
    let calls = 0;
    await bootProjectInfo({ owner: 'o', project: 4 }, state, () => {}, {
        now: () => 0,
        getRateLimit: async () => null,
        resolveProjectInfo: async () => {
            calls += 1;
            if (calls === 1) throw new Error(RATE_LIMITED);
            if (calls === 2) throw new Error(TOKEN_UNAVAILABLE);
            return { projectId: 'P', fields: {} };
        },
        sleep: async () => {},
    });
    assert.equal(state.paused, true);
    assert.equal(state.pausedBy, 'human');
});

test('persistHumanPause / restoreHumanPause: 人間の pause をファイルに残し、再起動で pause のまま始める（#2384）', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { persistHumanPause, restoreHumanPause } = require('../src/daemon');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-pause-'));
    const file = path.join(dir, 'sub', 'human-pause-8787.json');
    const log = () => {};
    const s1 = { paused: true, pausedBy: 'human' };
    persistHumanPause({}, s1, log, { file, now: () => Date.parse('2026-11-25T01:02:03Z') });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { pausedBy: 'human', pausedAt: '2026-11-25T01:02:03.000Z' });
    // 再起動した daemon
    const s2 = { paused: false, pausedBy: null };
    assert.equal(restoreHumanPause({}, s2, log, { file }), true);
    assert.equal(s2.paused, true);
    assert.equal(s2.pausedBy, 'human');
    assert.equal(s2.pausedAt, '2026-11-25T01:02:03.000Z');
    // auth の auto-pause・再開ではファイルを消す
    persistHumanPause({}, { paused: true, pausedBy: 'auth' }, log, { file });
    assert.equal(fs.existsSync(file), false);
    const s3 = { paused: false, pausedBy: null };
    assert.equal(restoreHumanPause({}, s3, log, { file }), false);
    assert.equal(s3.paused, false);
    // 壊れたファイルは無視して止まっていない状態で始める
    fs.writeFileSync(file, '{oops');
    assert.equal(restoreHumanPause({}, s3, log, { file }), false);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('humanPauseFilePath: AUTOPILOT_STATE_DIR の下にポートごとに置く', () => {
    const { humanPauseFilePath } = require('../src/daemon');
    const prev = process.env.AUTOPILOT_STATE_DIR;
    process.env.AUTOPILOT_STATE_DIR = '/x/state';
    try {
        assert.equal(humanPauseFilePath({ port: 9999 }), '/x/state/human-pause-9999.json');
    } finally {
        if (prev === undefined) delete process.env.AUTOPILOT_STATE_DIR; else process.env.AUTOPILOT_STATE_DIR = prev;
    }
});

test('startHttp: /pause は人間の pause をファイルに残し、/resume で消す。起動待ちでも人間の pause は外せる（#2384）', async () => {
    const fs = require('fs');
    const { humanPauseFilePath } = require('../src/daemon');
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1 };
    const state = { paused: false, pausedBy: null, running: new Map(), board: null, booting: true };
    const file = humanPauseFilePath(cfg);
    fs.rmSync(file, { force: true });
    const { server, port } = await startTestHttp(cfg, state);
    const post = (p) => httpRaw(port, 'POST', p, { 'x-autopilot-token': TEST_HTTP_TOKEN });
    try {
        assert.strictEqual((await post('/pause')).status, 200);
        assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).pausedBy, 'human');
        assert.strictEqual((await post('/resume')).status, 200);
        assert.strictEqual(state.paused, false);
        assert.strictEqual(fs.existsSync(file), false);
        // 人間の pause でなければ、起動待ちの /resume は従来どおり断る
        state.paused = true; state.pausedBy = 'auth';
        assert.strictEqual((await post('/resume')).status, 503);
    } finally {
        await new Promise((r) => server.close(r));
        fs.rmSync(file, { force: true });
    }
});

test('refreshRateLimits / readExhaustionHandler: 読み取りの使い切りのあいだは低い優先の処理を止め、帯の文を出す（#2690）', async () => {
    const { refreshRateLimits, readExhaustionHandler, statusResponse, boardResponse } = require('../src/daemon');
    const now = Date.parse('2026-12-01T21:56:00+09:00');
    const cfg = { now: () => now };
    const state = { running: new Map() };
    const ex = { since: now, until: Date.parse('2026-12-01T22:01:00+09:00') };
    const getRateLimit = async (tok) => (tok === 'bot-t'
        ? { graphql: { remaining: 4485, limit: 5000 } } : { graphql: { remaining: 3054, limit: 5000 } });
    // rate_limit の口は余裕ありと答えるが、実際の応答で使い切りと分かっている
    await refreshRateLimits(cfg, state, () => {}, { token: 'bot-t', readToken: 'read-t', getRateLimit, readExhaustion: ex });
    assert.equal(state.ratePlan.minRemaining, 0);
    assert.equal(state.ratePlan.skipLowPriority, true);
    const notice = '読み取りのトークンを使い切り・22:01 まで Bot で読んでいます';
    assert.equal(statusResponse(cfg, state).readFallback, notice);
    assert.equal(boardResponse(cfg, state).readFallback, notice);
    // 期限を過ぎたら元に戻る
    await refreshRateLimits(cfg, state, () => {}, { token: 'bot-t', readToken: 'read-t', getRateLimit, readExhaustion: null });
    assert.equal(state.ratePlan.skipLowPriority, false);
    assert.equal(statusResponse(cfg, state).readFallback, null);
    // tick の途中で使い切りになったら、次の見張りを待たずに計画へ写す
    const logs = [];
    readExhaustionHandler(cfg, state, (m) => logs.push(m))(ex);
    assert.equal(state.ratePlan.skipLowPriority, true);
    assert.deepEqual(logs, [`rate limit: ${notice}`]);
});

test('startHttp: POST の失敗を記録して GET /board の actions に載せ、?async=1 は 202 を先に返す（#2873）', async () => {
    const { createActionLog } = require('../src/monitor-actions');
    const state = { paused: false, running: new Map(), board: null, actionLog: createActionLog({ now: () => 5_000 }) };
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0, now: () => 5_000 }, state);
    try {
        // 守りで断った要求は記録しない（合言葉なし）
        const rejected = await httpRequestJson(port, 'POST', '/later', '{}', {});
        assert.strictEqual(rejected.status, 403);
        // 形の誤りで失敗した操作は記録する（応答は今までどおり）
        const bad = await httpRequestJson(port, 'POST', '/later', JSON.stringify({ issue: 'x' }));
        assert.strictEqual(bad.status, 400);
        // async を付けると 202 を先に返し、後ろの結果を jobs に残す
        const accepted = await httpRequestJson(port, 'POST', '/later?async=1', 'not json');
        assert.strictEqual(accepted.status, 202);
        assert.strictEqual(accepted.body.accepted, true);
        assert.strictEqual(accepted.body.action, 'later');
        await new Promise((r) => setTimeout(r, 20));
        const { status, body } = await httpRequestJson(port, 'GET', '/board');
        assert.strictEqual(status, 200);
        assert.deepStrictEqual(body.actions.failures.map((f) => [f.action, f.status, f.error, f.jobId]), [
            ['later', 400, 'invalid json', accepted.body.jobId],
            ['later', 400, 'issue (number) and later (boolean) required', null],
        ]);
        assert.deepStrictEqual(body.actions.jobs.map((j) => [j.id, j.status, j.code]), [[accepted.body.jobId, 'failed', 400]]);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp: POST /failures/dismiss・/failures/clear で失敗の一覧を片づける（#2875）', async () => {
    const { createActionLog } = require('../src/monitor-actions');
    let t = 5_000;
    const state = { paused: false, running: new Map(), board: null, actionLog: createActionLog({ now: () => t++ }) };
    const a = state.actionLog.recordFailure({ action: 'tick', status: 500, error: 'e1' });
    state.actionLog.recordFailure({ action: 'later', status: 400, error: 'e2' });
    state.actionLog.recordFailure({ action: 'answer', status: 502, error: 'e3' });
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0, now: () => 5_000 }, state);
    try {
        const one = await httpRequestJson(port, 'POST', '/failures/dismiss', JSON.stringify({ id: a.id }));
        assert.deepStrictEqual([one.status, one.body], [200, { dismissed: 1 }]);
        // 別のタブで片づけ済み: 200 で 0
        const again = await httpRequestJson(port, 'POST', '/failures/dismiss', JSON.stringify({ id: a.id }));
        assert.deepStrictEqual([again.status, again.body], [200, { dismissed: 0 }]);
        // 形の誤り（これは失敗として記録される）
        const bad = await httpRequestJson(port, 'POST', '/failures/dismiss', JSON.stringify({ id: 3 }));
        assert.strictEqual(bad.status, 400);
        const board = await httpRequestJson(port, 'GET', '/board');
        assert.deepStrictEqual(board.body.actions.failures.map((f) => f.action), ['failures/dismiss', 'answer', 'later']);
        const all = await httpRequestJson(port, 'POST', '/failures/clear', '{}');
        assert.deepStrictEqual([all.status, all.body], [200, { dismissed: 3 }]);
        const after = await httpRequestJson(port, 'GET', '/board');
        assert.deepStrictEqual(after.body.actions.failures, []);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('boardResponse: actionLog が無ければ actions は空（#2873）', () => {
    const b = boardResponse({ concurrency: 1 }, { running: new Map() });
    assert.deepStrictEqual(b.actions, { failures: [], jobs: [] });
});

test('startHttp POST /inject: Kind=Task の Issue はフェーズを起こさずに 409 で断る（#4642）', async () => {
    const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, now: () => 1 };
    const state = { paused: false, running: new Map(), board: { items: [{ issue: 9, kind: 'Task', status: 'Sprint Backlog' }] } };
    const { server, port } = await startTestHttp(cfg, state);
    try {
        const { status, body } = await httpRequestJson(port, 'POST', '/inject?issue=9&phase=implement');
        assert.strictEqual(status, 409);
        assert.match(body.error, /Kind=Task/);
        assert.strictEqual(state.running.size, 0);
    } finally {
        await new Promise((r) => server.close(r));
    }
});

test('startHttp POST /inject: 俯瞰ボードがまだ無い・古いときも、tick の一覧で Kind=Task を見て断る（#4642）', async () => {
    const task = { issue: 9, kind: 'Task', status: 'Sprint Backlog' };
    for (const board of [null, { items: [{ ...task, kind: 'Issue' }] }]) {
        const cfg = { ...makeCfg(), port: 0, assignee: null, concurrency: 1, now: () => 1 };
        const state = { paused: false, running: new Map(), board, itemsCache: { items: [task], at: 1 } };
        const { server, port } = await startTestHttp(cfg, state);
        try {
            const { status } = await httpRequestJson(port, 'POST', '/inject?issue=9&phase=implement');
            assert.strictEqual(status, 409);
            assert.strictEqual(state.running.size, 0);
        } finally {
            await new Promise((r) => server.close(r));
        }
    }
});

test('startHttp POST /resolve-conflict: まとめの PR が板に載っていない EPIC は断らずに PR を探し、無ければ 409', async () => {
    const project = require('../src/project');
    const { epicPrMarker } = require('../src/epic-pr');
    const saved = { listOpenTopicPrs: project.listOpenTopicPrs, getEpicMergeFacts: project.getEpicMergeFacts, readToken: project.readToken };
    const topic = 'topic/ruby-warnings-2859';
    let prs = [{ number: 2928, headRefName: topic, mergeable: 'CONFLICTING', body: epicPrMarker(2859) }];
    project.readToken = async () => 'r';
    project.listOpenTopicPrs = async () => prs;
    project.getEpicMergeFacts = async (repo, n) => ({ number: n, state: 'OPEN', headRefName: topic, baseRefName: 'develop', mergeable: 'CONFLICTING' });
    const items = [
        { issue: 2859, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', prs: [] },
        { issue: 7, kind: 'Issue', status: 'Review', prs: [] },
    ];
    // 取りこみがもう走っていることにして、worker を起動させずに、EPIC の道に入ったことだけを見る
    const state = { paused: false, running: new Map(), claudeUsage: null, board: { items },
        topicSyncs: { 2859: { topic, base: 'develop', running: true } } };
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0, repo: 'o/r', now: () => 1 }, state);
    const post = (n) => httpRequestJson(port, 'POST', `/resolve-conflict?issue=${n}`);
    try {
        const epic = await post(2859);
        assert.strictEqual(epic.status, 202);
        assert.strictEqual(epic.body.already, true);
        prs = [];
        assert.strictEqual((await post(2859)).status, 409);
        assert.strictEqual((await post(7)).status, 409);
    } finally {
        await new Promise((r) => server.close(r));
        Object.assign(project, saved);
    }
});

test('設計に戻した EPIC（#6276）: 板を一部しか読めなくても止まっている印を載せ、コンフリクトの解消も始めない', async () => {
    const { refreshBoard } = require('../src/daemon');
    const list = [{ issue: 10, status: 'In Progress', kind: 'EPIC', title: 'a', labels: [] }];
    const state = { running: new Map(), returns: { 10: { epic: 10, state: 'stopped', wrote: { body: true }, bodyAt: 0 } } };
    const io = { token: 't', listItems: () => list.map((x) => ({ ...x })), getBoardEnrichment: () => { throw new Error('502'); }, listHeadPrs: () => [], getHitlActivity: () => ({}) };
    await refreshBoard({ ...makeCfg(), now: () => 9, statusOrder: [] }, state, () => {}, io);
    assert.deepEqual([state.board.items[0].returned, Boolean(state.returns[10])], [10, true]);
    const { server, port } = await startTestHttp({ ...makeCfg(), port: 0, repo: 'o/r', now: () => 1 }, { ...state, paused: false, claudeUsage: null });
    try {
        const r = await httpRequestJson(port, 'POST', '/resolve-conflict?issue=10');
        assert.deepEqual([r.status, /設計に戻した/.test(r.body.message)], [409, true]);
    } finally { await new Promise((done) => server.close(done)); }
});

// === 作業机の「次の 1 件」の材料（#6028） ===

test('splitAfterLoop: おたがいを待つ輪の中の相手だけを待ちから外す（D15）', () => {
    const { splitAfterLoop } = require('../src/phases');
    const graph = new Map([[1, [2, 9]], [2, [3]], [3, [1]], [4, [1]], [5, [5]]]);
    assert.deepStrictEqual(splitAfterLoop(1, graph), { waits: [9], loop: [2] });
    assert.deepStrictEqual(splitAfterLoop(3, graph), { waits: [], loop: [1] });
    // 輪を待っているだけのものは、輪の外なので待つ
    assert.deepStrictEqual(splitAfterLoop(4, graph), { waits: [1], loop: [] });
    assert.deepStrictEqual(splitAfterLoop(5, graph), { waits: [], loop: [5] });
    assert.deepStrictEqual(splitAfterLoop(7, graph), { waits: [], loop: [] });
});

test('collectHitlAfterWaits: おたがいを待つ輪は、次の tick で両方とも待ちから外れる（D15）', async () => {
    const items = [1, 2].map((issue) => ({ issue, status: 'Sprint Backlog', hitlLabel: true, labels: [] }));
    const graph = new Map();
    const run = async () => {
        const waiting = new Map();
        const ctx = { closedSet: new Set(), statusByIssue: { 1: 'Sprint Backlog', 2: 'Sprint Backlog' }, closedOnly: new Set(), mergeStates: () => {}, graph };
        await collectHitlAfterWaits(items, ctx, waiting, new Map(), makeCfg(), {}, () => {}, { getDirectives: (n) => ({ after: [n === 1 ? 2 : 1] }) });
        return [...waiting];
    };
    await run();
    assert.deepStrictEqual(await run(), [[1, false], [2, false]]);
});

test('refreshBoard: 失敗したら前の中身を残して boardError を載せ、読めたら消す（D26）', async () => {
    const { refreshBoard, boardResponse } = require('../src/daemon');
    const cfg = { ...makeCfg(), now: () => 5, statusOrder: [] };
    const state = { running: new Map(), waitingOn: new Map(), afterGraph: new Map([[1, [2]], [2, [1]]]) };
    const deps = { token: 't', forceFetch: true, listHeadPrs: () => [], getHitlActivity: () => ({}),
        listItems: () => [{ issue: 1, status: 'Sprint Backlog', kind: 'Issue', title: 'a', labels: [], lookDate: '2027-01-04' }],
        getBoardEnrichment: () => ({ 1: { subIssues: { total: 2, completed: 1, percent: 50 }, prs: [{ number: 7, state: 'OPEN' }], parent: { number: 3 } } }) };
    await refreshBoard(cfg, state, () => {}, deps);
    assert.strictEqual(boardResponse(cfg, state).boardError, null);
    assert.strictEqual(state.board.items[0].lookDate, '2027-01-04');
    assert.deepStrictEqual(state.board.items[0].waitingLoop, [2]);
    await refreshBoard(cfg, state, () => {}, { ...deps, listItems: () => { throw new Error('boom token=ghp_abcdefghijklmnopqrstuvwxyz0123456789'); } });
    assert.strictEqual(state.board.items.length, 1);
    const err = boardResponse(cfg, state).boardError;
    assert.strictEqual(err.at, 5);
    assert.ok(!JSON.stringify(err).includes('ghp_abcdef'));
    // PR・子の件数だけが読めなかったときは、前に読めた値を使う（PR の行が消えないように）
    await refreshBoard(cfg, state, () => {}, { ...deps, getBoardEnrichment: () => { throw new Error('x'); } });
    assert.deepStrictEqual(state.board.items[0].prs.map((p) => p.number), [7]);
    assert.deepStrictEqual(state.board.items[0].parent, { number: 3, title: '' });
    assert.ok(boardResponse(cfg, state).boardError);
    await refreshBoard(cfg, state, () => {}, deps);
    assert.strictEqual(boardResponse(cfg, state).boardError, null);
    // 残りが少なくて読まなかったときも、読めていないと伝える
    state.ratePlan = { skipLowPriority: true };
    await refreshBoard(cfg, state, () => {}, deps);
    assert.ok(boardResponse(cfg, state).boardError);
});

test('checkClosedStates: 輪の覚えは本文を読み直し、輪でなくなっていたら待ちに戻す（D15）', async () => {
    const { checkClosedStates, unresolvedAfterFor } = require('../src/daemon');
    const items = [[1, 'In Progress'], [2, 'Sprint Backlog'], [3, 'Backlog'], [4, 'Backlog']].map(([issue, status]) => ({ issue, status, labels: [] }));
    const state = { running: new Map(), afterGraph: new Map([[1, [2]], [2, [1]], [3, [1]]]) };
    const read = [];
    // #1 は作業中で、着手の候補として判定されない。人間が #1 の本文の after を消した
    const deps = { token: 't', getIssueStates: async () => ({}), getDirectives: async (n) => { read.push(n); return { after: n === 2 ? [1] : [] }; } };
    const ctx = await checkClosedStates(items, makeCfg(), state, () => {}, deps);
    assert.deepStrictEqual(read, [1, 2]); // 輪に入っていないものの本文は読まない
    assert.deepStrictEqual(await unresolvedAfterFor(2, [1], ctx, makeCfg(), () => {}, deps), [1]);
    // 本文を読めないときは、覚えをそのままにする
    state.afterGraph = new Map([[1, [2]], [2, [1]]]);
    await checkClosedStates(items, makeCfg(), state, () => {}, { ...deps, getDirectives: async () => ({ after: [], unavailable: true }) });
    assert.deepStrictEqual(state.afterGraph.get(1), [2]);
});
