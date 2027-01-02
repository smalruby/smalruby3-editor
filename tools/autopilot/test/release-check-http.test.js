'use strict';
/**
 * release-check-http.test.js — リリース確認（#2430）の I/O。deps を差し替え、実 GitHub に触らない。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
    applyReleaseCheckEntries, releaseCheckViewOnce, releaseReviewOnce, rememberPreview,
    loadReleasePages, releasePageEnv, rememberReleasePage, postReleasePageAnswer,
} = require('../src/release-check-http');
const { refreshBoardAndProjectTrackers } = require('../src/daemon');
const rc = require('../src/release-check');
const { TRACKING_LABEL } = require('../src/phases');
const { withoutComments } = require('./helpers/page-script');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const cfg = { repo: 'o/r', projectId: 'P', fields: {}, assignee: 'takaokouji' };
const CHECK = [rc.releaseCheckMarker(1), '**プレビュー**: https://preview.smalruby.app/topic-x/', '### R1. 開ける', '開けば OK'].join('\n');
const trackerItem = (over = {}) => ({
    issue: 10, itemId: 'PVTI_10', labels: [TRACKING_LABEL], kind: 'EPIC', status: 'In Progress',
    aiStatus: 'Release Check', hitl: true, subIssues: { total: 1, completed: 1 }, ...over,
});

test('applyReleaseCheckEntries: 子が全部済んだトラッカーの AI Status を書き、1 件の失敗はほかを止めない', async () => {
    const items = [
        trackerItem({ issue: 1, itemId: 'A', aiStatus: 'EPIC Decomposed', hitl: false }),
        trackerItem({ issue: 2, itemId: 'B', aiStatus: 'EPIC Decomposed', hitl: false }),
        trackerItem({ issue: 3, itemId: 'C', aiStatus: 'EPIC Decomposed', hitl: false, subIssues: { total: 2, completed: 1 } }),
    ];
    const written = [];
    const done = await applyReleaseCheckEntries(items, cfg, {}, () => {}, {
        botToken: async () => 't',
        applyIntents: async (ctx, itemId, intents) => {
            if (itemId === 'A') throw new Error('boom');
            written.push([itemId, intents]);
        },
    });
    assert.deepEqual(done, [2]);
    assert.deepEqual(written, [['B', [{ field: 'AI Status', value: 'Release Check' }]]]);
    assert.equal(items[1].aiStatus, 'Release Check', 'board のキャッシュも追従する');
});

test('applyReleaseCheckEntries: 対象が無ければトークンも取らない', async () => {
    const done = await applyReleaseCheckEntries([trackerItem()], cfg, {}, () => {}, {
        botToken: async () => { throw new Error('should not be called'); },
    });
    assert.deepEqual(done, []);
});

test('refreshBoardAndProjectTrackers: ボードの再取得のあとにリリース確認へ入れる', async () => {
    const state = { running: new Map() };
    const written = [];
    await refreshBoardAndProjectTrackers({ ...cfg, owner: 'o', project: 4, now: () => 0, statusOrder: [] }, state, () => {}, {
        token: 't',
        noTickAfterEntry: true,
        listItems: () => [{ issue: 10, itemId: 'PVTI_10', status: 'In Progress', aiStatus: 'EPIC Decomposed', kind: 'EPIC', title: 'e', labels: [TRACKING_LABEL], assignees: ['takaokouji'] }],
        getBoardEnrichment: () => ({ 10: { subIssues: { total: 2, completed: 2, percent: 100 }, prs: [] } }),
        listHeadPrs: () => [],
        upsertMarkedComment: () => {},
        releaseCheck: { botToken: async () => 't', applyIntents: async (ctx, itemId, intents) => written.push([itemId, intents]) },
    });
    assert.deepEqual(written, [['PVTI_10', [{ field: 'AI Status', value: 'Release Check' }]]]);
    assert.equal(state.board.items[0].aiStatus, 'Release Check');
});

test('refreshBoardAndProjectTrackers: ボードを取り直せなかった（別の再取得の最中）ときは、古いボードで入れない', async () => {
    // NG から子を作って EPIC Decomposed に戻した直後の board キャッシュ: 子の数は古い（全部済んだ）まま
    const stale = { issue: 10, itemId: 'PVTI_10', status: 'In Progress', aiStatus: 'EPIC Decomposed', kind: 'EPIC',
        labels: [TRACKING_LABEL], subIssues: { total: 2, completed: 2, percent: 100 } };
    const state = { running: new Map(), boardRefreshing: true, board: { updatedAt: 1, items: [stale] } };
    const written = [];
    await refreshBoardAndProjectTrackers({ ...cfg, owner: 'o', project: 4, now: () => 0, statusOrder: [] }, state, () => {}, {
        token: 't',
        noTickAfterEntry: true,
        listItems: () => { throw new Error('should not be called'); },
        upsertMarkedComment: () => {},
        releaseCheck: { botToken: async () => 't', applyIntents: async (ctx, itemId, intents) => written.push([itemId, intents]) },
    });
    assert.deepEqual(written, []);
    assert.equal(state.board.items[0].aiStatus, 'EPIC Decomposed');
});

test('refreshBoardAndProjectTrackers: リリース確認で待つ EPIC の topic → develop の PR が競合したら取りこむ（#3341）', async () => {
    const state = { running: new Map() };
    const synced = [];
    await refreshBoardAndProjectTrackers({ ...cfg, owner: 'o', project: 4, now: () => 0, statusOrder: [] }, state, () => {}, {
        token: 't',
        noTickAfterEntry: true,
        listItems: () => [
            { issue: 10, itemId: 'PVTI_10', status: 'In Progress', aiStatus: 'Release Check', kind: 'EPIC', title: 'e', labels: [TRACKING_LABEL], assignees: ['takaokouji'] },
        ],
        getBoardEnrichment: () => ({ 10: { subIssues: { total: 1, completed: 1, percent: 100 }, prs: [] } }),
        listHeadPrs: () => [],
        upsertMarkedComment: () => {},
        releaseCheck: { botToken: async () => 't', applyIntents: async () => {} },
        releaseMerged: { readToken: async () => 'r', findMergedTopicPr: async () => null },
        topicConflict: {
            readToken: 'r',
            listOpenTopicPrs: async () => [{ number: 20, headRefName: 'topic/x-10', mergeable: 'CONFLICTING', body: 'Refs #10' }],
            findOpenPr: async () => null,
            applyTopicSync: async (targets) => { synced.push(...targets); return []; },
        },
    });
    assert.deepEqual(synced, [{ epic: 10, topic: 'topic/x-10', base: 'develop', topicPr: { number: 20, mergeable: 'CONFLICTING' }, syncPr: null }]);
});

test('refreshBoardAndProjectTrackers: 一時停止中は競合の取りこみを始めない（#3341）', async () => {
    const state = { running: new Map(), paused: true };
    let read = false;
    await refreshBoardAndProjectTrackers({ ...cfg, owner: 'o', project: 4, now: () => 0, statusOrder: [] }, state, () => {}, {
        token: 't',
        noTickAfterEntry: true,
        listItems: () => [
            { issue: 10, itemId: 'PVTI_10', status: 'In Progress', aiStatus: 'Release Check', kind: 'EPIC', title: 'e', labels: [TRACKING_LABEL], assignees: ['takaokouji'] },
        ],
        getBoardEnrichment: () => ({ 10: { subIssues: { total: 1, completed: 1, percent: 100 }, prs: [] } }),
        listHeadPrs: () => [],
        upsertMarkedComment: () => {},
        releaseCheck: { botToken: async () => 't', applyIntents: async () => {} },
        releaseMerged: { readToken: async () => 'r', findMergedTopicPr: async () => null },
        topicConflict: { readToken: 'r', listOpenTopicPrs: async () => { read = true; return []; } },
    });
    assert.equal(read, false);
});

test('rememberPreview: http(s) の URL だけを覚える（javascript: などをリンクにしない）', () => {
    const state = { board: { items: [trackerItem()] } };
    rememberPreview(state, 10, 'javascript:alert(1)');
    rememberPreview(state, 10, 'https://x/" onclick="a');
    rememberPreview(state, 10, null);
    assert.equal(state.releasePreviews, undefined);
    assert.equal(state.board.items[0].previewUrl, undefined);
    rememberPreview(state, 10, 'https://preview.smalruby.app/topic-x/');
    assert.equal(state.board.items[0].previewUrl, 'https://preview.smalruby.app/topic-x/');
});

test('releaseCheckViewOnce: 観点とプレビューを返し、プレビューを board の行に載せる', async () => {
    const state = { board: { items: [trackerItem()] } };
    const r = await releaseCheckViewOnce({ cfg, state }, '10', {
        readToken: async () => 'r',
        listIssueComments: async () => [{ id: 7, body: CHECK, user: bot }],
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.check.round, 1);
    assert.deepEqual(r.body.check.points.map((p) => p.id), ['R1']);
    assert.equal(state.board.items[0].previewUrl, 'https://preview.smalruby.app/topic-x/');
    assert.equal(state.releasePreviews[10], 'https://preview.smalruby.app/topic-x/');
    assert.equal((await releaseCheckViewOnce({ cfg, state }, 'x')).status, 400);
    assert.equal((await releaseCheckViewOnce({ cfg, state }, '99')).status, 404);
});

function reviewDeps(comments, posted, released) {
    return {
        readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: async () => comments, getIssueMeta: async () => ({ state: 'OPEN', labels: ['🙋 HITL'] }), getPrInfo: async () => ({ merged: false }),
        postIssueComment: async (repo, n, body) => posted.push({ n, body }),
        releaseHumanGate: async (issue) => { released.push(issue); return { ok: true }; },
    };
}

test('releaseReviewOnce: 結果を Bot で書いてから 🙋 を外す・押し直しで二重に書かない', async () => {
    const state = { board: { items: [trackerItem()] } };
    const posted = [];
    const released = [];
    let ticked = 0;
    const ctx = { cfg, state, log: () => {}, afterRelease: () => { ticked += 1; } };
    const body = { issue: 10, round: 1, results: [{ id: 'R1', verdict: 'ng', note: '開かない' }], comment: '' };
    const r = await releaseReviewOnce(ctx, body, reviewDeps([{ id: 7, body: CHECK, user: bot }], posted, released));
    assert.equal(r.status, 200);
    assert.equal(r.body.ng, 1);
    assert.equal(posted.length, 1);
    assert.equal(posted[0].n, 10);
    assert.deepEqual(rc.parseReleaseReview(posted[0].body).results, body.results);
    assert.deepEqual(released, [10]);
    assert.equal(ticked, 1);
    // 🙋 を外すのに失敗して押し直した: 同じ round の結果はもう書かない（渡した記録は、板では 🙋 が戻ると消える）
    state.board.items[0].hitl = true;
    const again = await releaseReviewOnce(ctx, body, reviewDeps([{ id: 7, body: CHECK, user: bot }, { id: 8, body: posted[0].body, user: bot }], posted, released));
    assert.equal(again.body.action, 'skip');
    assert.equal(posted.length, 1);
});

test('releaseReviewOnce: Release Check の 🙋 待ちでない・round が古い・形が悪いものは受けない', async () => {
    const posted = [];
    const released = [];
    const deps = reviewDeps([{ id: 7, body: CHECK, user: bot }], posted, released);
    const body = { issue: 10, round: 1, comment: 'ok' };
    const ctxOf = (item) => ({ cfg, state: { board: { items: [item] } }, log: () => {} });
    assert.equal((await releaseReviewOnce(ctxOf(trackerItem({ hitl: false })), body, deps)).body.code, 'not-release-check');
    assert.equal((await releaseReviewOnce(ctxOf(trackerItem({ aiStatus: 'EPIC Decomposed' })), body, deps)).body.code, 'not-release-check');
    assert.equal((await releaseReviewOnce(ctxOf(trackerItem()), { ...body, round: 2 }, deps)).body.code, 'stale-round');
    assert.equal((await releaseReviewOnce(ctxOf(trackerItem()), { issue: 10, round: 1 }, deps)).status, 400);
    assert.equal(posted.length, 0);
    assert.equal(released.length, 0);
});

test('applyReleaseCheckEntries: 親を autopilot-after で待つ子は、本文のキャッシュでリリース後の作業とみなす（#2459）', async () => {
    const t = trackerItem({ issue: 10, itemId: 'A', aiStatus: 'EPIC Decomposed', hitl: true, subIssues: { total: 2, completed: 1 } });
    const child = { issue: 11, parent: { number: 10 }, status: 'Sprint Backlog', labels: [] };
    const state = { directives: new Map([[11, { after: [10], at: 0 }]]) };
    const written = [];
    const done = await applyReleaseCheckEntries([t, child], cfg, state, () => {}, {
        botToken: async () => 't',
        applyIntents: async (ctx, itemId, intents) => { written.push([itemId, intents]); },
    });
    assert.deepEqual(done, [10]);
    assert.deepEqual(await applyReleaseCheckEntries([{ ...t, aiStatus: 'EPIC Decomposed' }, child], cfg, {}, () => {}, {
        botToken: async () => { throw new Error('should not be called'); },
    }), [], 'キャッシュが無ければ入らない');
});

const PAGE = 'https://claude.ai/artifact/page-1';

test('loadReleasePages / rememberReleasePage: EPIC ごとに URL を状態ファイルに持ち、board の行にも載せる（#2474）', () => {
    const files = {};
    const deps = {
        env: { AUTOPILOT_STATE_DIR: '/s' },
        mkdirSync: () => {}, writeFileSync: (f, v) => { files[f] = v; },
        readFileSync: (f) => { if (!(f in files)) throw new Error('ENOENT'); return files[f]; },
    };
    assert.deepEqual(loadReleasePages(deps), {}, '無ければ空');
    const state = { board: { items: [trackerItem()] }, releasePages: loadReleasePages(deps) };
    assert.equal(rememberReleasePage(state, 10, { artifactUrl: 'https://evil.example/x' }, 1, () => {}, deps), false);
    assert.deepEqual(files, {});
    assert.equal(rememberReleasePage(state, 10, { artifactUrl: PAGE, round: 1 }, 100, () => {}, deps), true);
    assert.equal(state.board.items[0].releasePageUrl, PAGE);
    assert.deepEqual(loadReleasePages(deps), { 10: { url: PAGE, round: 1, updatedAt: 100 } }, '再起動しても読める');
    // 2 回目の round: worker に同じ URL を渡し、同じ場所を上書きする
    const restarted = { releasePages: loadReleasePages(deps) };
    assert.equal(releasePageEnv(restarted, 10).AUTOPILOT_ARTIFACT_URL, PAGE);
    assert.equal(releasePageEnv(restarted, 11).AUTOPILOT_ARTIFACT_URL, '', 'まだ無い EPIC は初回');
    assert.match(releasePageEnv(restarted, 10).AUTOPILOT_RELEASE_PAGE_TEMPLATE, /templates[\\/]release-check[\\/]template\.html$/);
    // 送ったあとの「モニターで開く」は daemon の port と EPIC の番号から作る（#2687）
    assert.equal(releasePageEnv(restarted, 10).AUTOPILOT_MONITOR_URL, 'http://localhost:8787/#10');
    assert.equal(releasePageEnv(restarted, 10, { port: 8788 }).AUTOPILOT_MONITOR_URL, 'http://localhost:8788/#10');
    rememberReleasePage(restarted, 10, { artifactUrl: PAGE, round: 2 }, 200, () => {}, deps);
    assert.deepEqual(loadReleasePages(deps), { 10: { url: PAGE, round: 2, updatedAt: 200 } });
});

test('postReleasePageAnswer: 確認ページで送った答えから結果のコメントを書き、NG と別の案が sub-issue の計画になる（#2474）', async () => {
    const posted = [];
    const comments = [{ id: 7, body: CHECK, user: bot }];
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: async () => comments,
        postIssueComment: async (repo, n, body) => { posted.push({ repo, n, body }); comments.push({ id: 8, body, user: bot }); },
    };
    const answer = {
        status: 'submitted', round: 1, results: [{ id: 'R1', verdict: 'ng', note: '開かない' }],
        decisions: [{ id: 'D1', title: '添字', choice: 'alternative', alternative: '1 から' }, { id: 'D2', title: '色', choice: 'recommended' }],
        comment: '',
    };
    const r = await postReleasePageAnswer({ cfg }, { issue: 10, answer }, deps);
    assert.deepEqual(r, { ok: true, action: 'post', round: 1, ng: 1 });
    assert.equal(posted.length, 1);
    assert.equal(posted[0].n, 10);
    assert.match(posted[0].body, /📄 確認ページから/);
    // 結果を受ける段が読むのと同じ道で、NG と「推奨でよい」以外が子の計画になる
    assert.deepEqual(rc.releaseCheckMode(comments), { mode: 'result', round: 1 });
    const review = rc.parseReleaseReview(posted[0].body);
    const plan = rc.planReleaseResult({ epic: 10, round: 1, review, points: rc.parseReleaseCheckPoints(CHECK), existingBodies: [] });
    assert.deepEqual(plan.create.map((c) => [c.point, c.title, c.note]), [['R1', '開ける', '開かない']]);
    assert.deepEqual(plan.decisions.map((d) => [d.point, d.choice, d.alternative]), [['D1', 'alternative', '1 から']]);
    // 押し直し（worker の再実行）でも二重に書かない
    assert.equal((await postReleasePageAnswer({ cfg }, { issue: 10, answer }, deps)).action, 'skip');
    assert.equal(posted.length, 1);
});

test('postReleasePageAnswer: 確認ページに出ていた決定待ちの題を、結果のコメントのデータに残す（#4569）', async () => {
    const posted = [];
    const comments = [{ id: 7, body: CHECK, user: bot }];
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: async () => comments,
        postIssueComment: async (repo, n, body) => { posted.push(body); comments.push({ id: 8, body, user: bot }); },
    };
    const answer = {
        status: 'submitted', round: 1, results: [{ id: 'R1', verdict: 'ok', note: '' }],
        decisions: [{ id: 'D1', title: '添字', choice: 'recommended' }], shownDecisions: ['添字', '色'], comment: '',
    };
    assert.equal((await postReleasePageAnswer({ cfg }, { issue: 10, answer }, deps)).action, 'post');
    assert.deepEqual(rc.parseReleaseReview(posted[0]).shownDecisions, ['添字', '色'], '答えていない「色」も残す');
    assert.doesNotMatch(withoutComments(posted[0]), /色/, '人間向けの本文には出さない');
});

test('postReleasePageAnswer: 下書き・ほかの round・形の悪い答えは書かない', async () => {
    const posted = [];
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: async () => [{ id: 7, body: CHECK, user: bot }],
        postIssueComment: async (repo, n, body) => posted.push(body),
    };
    const base = { status: 'submitted', round: 1, results: [{ id: 'R1', verdict: 'ok' }] };
    assert.equal((await postReleasePageAnswer({ cfg }, { issue: 10, answer: { ...base, status: 'draft' } }, deps)).action, 'none');
    assert.equal((await postReleasePageAnswer({ cfg }, { issue: 10, answer: { ...base, round: 2 } }, deps)).action, 'none');
    const bad = await postReleasePageAnswer({ cfg }, { issue: 10, answer: { ...base, results: [{ id: '<b>', verdict: 'ok' }] } }, deps);
    assert.equal(bad.ok, false);
    const none = await postReleasePageAnswer({ cfg }, { issue: 10, answer: base }, { ...deps, listIssueComments: async () => [] });
    assert.equal(none.ok, false, '観点のコメントが無い');
    assert.deepEqual(posted, []);
});

test('applyReleaseCheckEntries: 🙋 の付いたトラッカーは、入れたあとに 🙋 を外す（AI の回は autopilot が確かめる）', async () => {
    const items = [trackerItem({ issue: 1, itemId: 'A', aiStatus: 'EPIC Decomposed', hitl: true, labels: [TRACKING_LABEL, '🙋 HITL'] }),
        trackerItem({ issue: 2, itemId: 'B', aiStatus: 'EPIC Decomposed', hitl: false })];
    const removed = [];
    const done = await applyReleaseCheckEntries(items, cfg, {}, () => {}, {
        botToken: async () => 't',
        applyIntents: async () => {},
        editLabels: async (repo, n, kind, change) => removed.push([n, kind, change]),
    });
    assert.deepEqual(done, [1, 2]);
    assert.deepEqual(removed, [[1, 'issue', { remove: ['🙋 HITL'] }]]);
    assert.deepEqual(items[0].labels, [TRACKING_LABEL]);
    assert.equal(items[0].hitlLabel, false);
});

test('applyReleaseCheckEntries: 🙋 を外せなくても、入れたことは戻さない', async () => {
    const items = [trackerItem({ issue: 1, itemId: 'A', aiStatus: 'EPIC Decomposed', hitl: true })];
    const logs = [];
    const done = await applyReleaseCheckEntries(items, cfg, {}, (m) => logs.push(m), {
        botToken: async () => 't', applyIntents: async () => {}, editLabels: async () => { throw new Error('boom'); },
    });
    assert.deepEqual(done, [1]);
    assert.equal(items[0].aiStatus, 'Release Check');
    assert.ok(logs.some((l) => /removing .* failed/.test(l)));
});

test('postReleasePageAnswer: AI の回は source=ai で AI の結果として書き、人間の回には書かない', async () => {
    const posted = [];
    const mk = (round) => ({
        readToken: async () => 'r', botToken: async () => 'b',
        // round 3 は、AI の回が round 2 で終わった（AI の NG が 0）あとの人間の回（#3911）
        listIssueComments: async () => [
            ...(round > 1 ? [1, 2].map((r, i) => ({ id: 100 + i, user: bot,
                body: rc.renderReleaseReviewComment({ round: r, results: [{ id: 'R1', verdict: r === 2 ? 'ok' : 'ng' }], comment: '', source: 'ai' }) })) : []),
            { id: 7, body: CHECK.replace(rc.releaseCheckMarker(1), rc.releaseCheckMarker(round)), user: bot },
        ],
        postIssueComment: async (repo, n, body) => posted.push(body),
    });
    const answer = (round) => ({ status: 'submitted', round, results: [{ id: 'R1', verdict: 'ok', note: '開けた' }] });
    const r = await postReleasePageAnswer({ cfg }, { issue: 10, answer: answer(1), source: 'ai' }, mk(1));
    assert.deepEqual(r, { ok: true, action: 'post', round: 1, ng: 0 });
    assert.match(posted[0], /AI（autopilot）がプレビューで確かめた/);
    assert.doesNotMatch(posted[0], /takaokouji/);
    const human = await postReleasePageAnswer({ cfg }, { issue: 10, answer: answer(3), source: 'ai' }, mk(3));
    assert.equal(human.ok, false);
    assert.equal(posted.length, 1);
});

test('releaseAiRedoOnce: 人間の回の EPIC に目印を Bot で書いてから 🙋 を外す・押し直しで二重に書かない（#3944）', async () => {
    const { releaseAiRedoOnce } = require('../src/release-check-http');
    const state = { board: { items: [trackerItem()] } };
    const posted = [];
    const released = [];
    let ticked = 0;
    const ctx = { cfg, state, log: () => {}, afterRelease: () => { ticked += 1; } };
    // round 1 は人間の回（人間が先に答えた）、round 2 の観点が人間の答えを待っている
    const human1 = rc.renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ng' }], comment: '', source: 'page' });
    const comments = [CHECK, human1, rc.releaseResultMarker(1), rc.releaseCheckMarker(2)].map((body, i) => ({ id: i + 1, body, user: bot }));
    const r = await releaseAiRedoOnce(ctx, '10', reviewDeps(comments, posted, released));
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.from, r.body.action], [3, 'post']);
    assert.equal(posted.length, 1);
    assert.match(posted[0].body, /^<!-- autopilot-release-ai-redo from=3 -->/);
    assert.deepEqual(released, [10]);
    assert.equal(ticked, 1);
    const after = [...comments, { id: 9, body: posted[0].body, user: bot }];
    assert.deepEqual(rc.releaseCheckMode(after), { mode: 'collect', round: 3 });
    // 🙋 を外すのに失敗して押し直した: 目印はもう書かない
    const again = await releaseAiRedoOnce(ctx, '10', reviewDeps(after, posted, released));
    assert.equal(again.body.action, 'skip');
    assert.equal(posted.length, 1);
});

test('releaseAiRedoOnce: 🙋 待ちの Release Check でない・AI の回・始まっていないものは受けない（#3944）', async () => {
    const { releaseAiRedoOnce } = require('../src/release-check-http');
    const posted = [];
    const released = [];
    const ctxOf = (item) => ({ cfg, state: { board: { items: [item] } }, log: () => {} });
    const deps = (comments) => reviewDeps(comments, posted, released);
    assert.equal((await releaseAiRedoOnce(ctxOf(trackerItem({ hitl: false })), '10', deps([]))).body.code, 'not-release-check');
    assert.equal((await releaseAiRedoOnce(ctxOf(trackerItem()), 'x', deps([]))).status, 400);
    assert.equal((await releaseAiRedoOnce(ctxOf(trackerItem()), '10', deps([]))).body.code, 'redo-no-check');
    assert.equal((await releaseAiRedoOnce(ctxOf(trackerItem()), '10', deps([{ id: 7, body: CHECK, user: bot }]))).body.code, 'redo-ai-round');
    const busy = ctxOf(trackerItem());
    busy.state.running = new Map([[10, {}]]);
    assert.equal((await releaseAiRedoOnce(busy, '10', deps([]))).body.code, 'busy');
    // 止まった EPIC は、🙋 を外しても AI が動かない（#6089）。受けられる会話でも、目印を書かず 🙋 も外さない
    const human1 = rc.renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ng' }], comment: '', source: 'page' });
    const talk = [CHECK, human1, rc.releaseResultMarker(1), rc.releaseCheckMarker(2)].map((body, i) => ({ id: i + 1, body, user: bot }));
    for (const status of ['Blocked', 'Review', 'Backlog']) {
        const r = await releaseAiRedoOnce(ctxOf(trackerItem({ status })), '10', deps(talk));
        assert.deepEqual([r.status, r.body.code, r.body.notNow], [409, 'halted', true], status);
        assert.match(r.body.message, /作業机の #10 の行から/);
    }
    assert.equal(posted.length, 0);
    assert.equal(released.length, 0);
});

test('答えを AI に渡すと記録が残り、読み始める前なら取り消せる（#5614）', async () => {
    const http = require('../src/release-check-http');
    const { delegateOnce } = require('../src/monitor-answers');
    const posted = []; const edits = [];
    const item = trackerItem({ hitlLabel: true, status: 'In Progress', labels: ['🧭 tracking', '🙋 HITL'], tracker: true });
    const state = { board: { items: [item] }, running: new Map() };
    const ctx = { cfg, state, log: () => {}, now: () => 1000 };
    const deps = {
        botToken: async () => 't', readToken: async () => 'r', getIssueMeta: async () => ({ state: 'OPEN', labels: ['🙋 HITL'] }), findPrForIssue: async () => null,
        listIssueComments: async () => [], editLabels: async (_r, _n, _k, e) => { edits.push(e); }, postIssueComment: async (_r, _n, body) => { posted.push(body); },
    };
    assert.equal((await delegateOnce(ctx, { issue: 10 }, deps)).status, 200);
    assert.match(posted[0], /^<!-- autopilot-release-handover state=sent -->/);
    assert.deepEqual(http.releaseHandoverOf(state, item), { at: 1000, read: null });
    // 読み始めたあとは断る
    state.running.set(10, {});
    assert.equal((await http.releaseUndoOnce(ctx, '10', deps)).body.code, 'busy');
    state.running.clear();
    assert.equal((await http.releaseUndoOnce(ctx, '10', deps)).status, 200);
    assert.deepEqual(edits.at(-1), { add: ['🙋 HITL'] });
    assert.match(posted[1], /state=undone/);
    assert.equal(item.hitl, true);
    assert.equal(state.monitorReleases[10], undefined); // 残すと、付け直した 🙋 が無視される
    assert.equal(http.releaseHandoverOf(state, item), null);
    assert.equal((await http.releaseUndoOnce(ctx, '10', deps)).body.code, 'no-handover');
    // もう一度渡せる
    assert.equal((await delegateOnce(ctx, { issue: 10 }, deps)).status, 200);
});

test('答えを渡したリリース確認は軽く数え、重い上限で待たず、同じ優先度で先に始める（#5614）', () => {
    const s = require('../src/scheduler');
    assert.equal(s.estimateWeight({ phase: 'release-check' }).weight, 'heavy');
    assert.equal(s.estimateWeight({ phase: 'release-check', handedOver: true }).weight, 'light');
    const order = s.orderByPriority([{ issue: 1, phase: 'implement' }, { issue: 2, phase: 'release-check', handedOver: true }], {});
    assert.deepEqual(order.map((c) => c.issue), [2, 1]);
});

test('作業机: 渡した答えは「AI に渡した」に理由つきで出て、人間の番の件数には入らない（#5614）', () => {
    const { forYouModel } = require('../src/human-action');
    const it = { issue: 10, status: 'In Progress', aiStatus: 'Release Check', hitl: false, tracker: true, kind: 'EPIC', releaseHandover: { at: 0 }, labels: [] };
    const board = { items: [it], running: [], humanWait: [], schedule: { waiting: [{ issue: 10, why: '負荷が高い' }] } };
    const m = forYouModel(board, {});
    const sec = m.sections.find((x) => x.kind === 'handed');
    assert.equal(sec.rows[0].act, 'undo-handover');
    assert.match(sec.rows[0].state, /答えを受け取りました.*負荷が高い/);
    assert.equal(m.counts.total, 0);
    assert.equal(forYouModel({ ...board, running: [{ issue: 10 }] }, {}).sections.length, 0);
});
