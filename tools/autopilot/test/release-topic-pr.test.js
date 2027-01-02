'use strict';
/**
 * release-topic-pr.test.js — 本物の板と同じ形（topic → develop の PR は EPIC を閉じないので `prs` は空。番号は epicTopicPrs だけが知る）で、
 * 確認の版を追えるかを、板の読み直しから通して確かめる（#6142）。GitHub の応答だけを作り、問い合わせの回数も数える。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const rc = require('../src/release-check');
const { refreshBoard } = require('../src/daemon');
const { getBoardEnrichment } = require('../src/project');
const { HITL_LABEL } = require('../src/phases');
const { releaseViewOnce } = require('../src/release-view-http');
const { releaseReviewOnce } = require('../src/release-review-http');
const { draftOnce, loadDrafts } = require('../src/release-draft-io');
const { watchVersions, versionOf } = require('../src/release-version-io');
const { watchApprovals } = require('../src/release-approve-io');
const { startPendingAnswerReads } = require('../src/release-answer-job');
const { MONITOR_HTML } = require('../src/monitor');

process.env.AUTOPILOT_CLAUDE_CMD = 'true';
const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const V1 = 'a'.repeat(40);
const V2 = 'b'.repeat(40);
const POINTS = [rc.releaseCheckMarker(5), '### R1. 1 行が出る', '- OK: 出る', '- 関わるファイル: `src/table/**`', '### R2. 音が鳴る', '- OK: 鳴る', '- 関わるファイル: `src/sound/**`'].join('\n');
const SEEN = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ok', note: '' } }, decisions: {}, comment: '', version: V1.slice(0, 7) };
const own = (...f) => ({ own: f, develop: [] });

async function world(o = {}) {
    const env = { AUTOPILOT_STATE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'release-topic-pr-')) };
    const w = { head: V1, prState: 'OPEN', change: null, hitl: true, down: false, queries: [], prReads: [], posted: [], released: 0, comments: [{ id: 1, body: POINTS, user: bot }] };
    const cfg = { repo: 'o/r', owner: 'o', project: 4, repoRoot: env.AUTOPILOT_STATE_DIR, assignee: 'me', statusOrder: [], settings: {}, now: () => 1000 };
    const state = { running: new Map(), epicTopicPrs: o.unknown ? {} : { 7: { pr: 9, topic: 'topic/x' } }, releaseHandovers: {}, ...o.state };
    const ctx = { cfg, state, env, log: () => {}, now: () => 1000, afterRelease: () => {} };
    const gh = async (args) => {
        const q = args[args.length - 1];
        w.queries.push(q);
        if (w.down) throw new Error('down');
        const pr = { number: 9, state: w.prState, isDraft: true, mergeable: 'MERGEABLE', headRefName: 'topic/x', headRefOid: w.head, baseRefName: 'develop' };
        return JSON.stringify({ data: { repository: { i7: { number: 7, state: 'OPEN', body: '合意: x', subIssuesSummary: { total: 2, completed: 2 }, closedByPullRequestsReferences: { nodes: [] } },
            ...(/pullRequest\(number:9\)/.test(q) ? { t7: pr } : {}) } } });
    };
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b', listIssueComments: async () => w.comments, getIssueMeta: async () => ({ state: 'OPEN', labels: [HITL_LABEL], body: '合意: x', parent: null }),
        getPrInfo: async (repo, n) => { w.prReads.push(n); return { headSha: w.head, merged: w.prState === 'MERGED' }; },
        postIssueComment: async (repo, n, body) => { w.posted.push(body); w.comments.push({ id: 100 + w.posted.length, body, user: bot }); },
        releaseHumanGate: async () => { w.released++; w.hitl = false; state.board.items[0].hitl = false; return { ok: true }; },
        changeBetween: async () => w.change, saveTimingRecord: () => {}, recordReleaseAnswerDrafts: () => {}, editLabels: async () => {}, findPrForIssue: async () => null, readExhaustion: () => null,
    };
    Object.assign(w, { ctx, state, deps, env,
        look: () => refreshBoard(cfg, state, () => {}, { token: 't', forceFetch: true, listHeadPrs: async () => [], getViewOrder: async () => [], getHitlActivity: async () => ({}), getIssueBody: async () => '',
            listItems: async () => [{ issue: 7, itemId: 'I7', title: '題', status: 'In Progress', aiStatus: 'Release Check', kind: 'EPIC', hitlLabel: w.hitl, labels: ['🧭 tracking', ...(w.hitl ? [HITL_LABEL] : [])], assignees: ['me'] }],
            getBoardEnrichment: (repo, nums, token, x) => getBoardEnrichment(repo, nums, token, { ...x, gh }) }),
        watch: async () => { await w.look(); await watchVersions(ctx, deps); await watchApprovals(ctx, deps); },
        open: async () => JSON.parse((await releaseViewOnce(ctx, { issue: '7' }, deps)).html.split('\n').find((x) => x.startsWith('const DATA = ')).slice('const DATA = '.length, -1)),
        fill: () => draftOnce(ctx, { issue: 7, round: 5, results: { R1: { verdict: 'ok', title: '1 行が出る' }, R2: { verdict: 'ok', title: '音が鳴る' } } }),
        send: () => releaseReviewOnce(ctx, { issue: 7, round: 5, seen: SEEN }, deps), draft: () => loadDrafts({ env })[7] });
    await w.look();
    return w;
}

test('prs が空の EPIC でも、見ている版が出る。板の読み直しの問い合わせは 1 回のまま（#6142）', async () => {
    const w = await world();
    assert.deepStrictEqual(w.state.board.items[0].prs, [], 'PR の一覧には混ぜない（作業机のボタンの判断を変えない）');
    assert.strictEqual(w.queries.length, 1);
    assert.strictEqual((await w.open()).monitor.version, V1.slice(0, 7));
    assert.deepStrictEqual(w.prReads, [9]);
});
test('人間の番のあいだに版が変わると、関わる観点だけが戻り、確かめ直しが始まる。関わらない変更・develop の取りこみだけなら人間の番のまま（#6142）', async () => {
    for (const [name, change, r2, started] of [['R2 に関わる', own('src/sound/a.js'), null, 1], ['関わらない', own('docs/a.md'), 'ok', 0], ['develop の取りこみだけ', { own: [], develop: ['src/other.js'] }, 'ok', 0]]) {
        const w = await world();
        await w.watch(); await w.open(); w.fill();
        Object.assign(w, { head: V2, change });
        await w.watch();
        assert.deepStrictEqual([w.draft().results.R1.verdict, w.draft().results.R2.verdict, w.released, w.posted.length], ['ok', r2, started, started], name);
        assert.strictEqual(versionOf(w.state, 7).version, V2, name);
    }
});
test('送る直前に版が変わっていれば、送らずに知らせる（#6142）', async () => {
    const w = await world();
    await w.open(); w.fill();
    Object.assign(w, { head: V2, change: own('docs/a.md') });
    const r = await w.send();
    assert.deepStrictEqual([r.status, r.body.code, r.body.version, w.posted.length], [409, 'version-changed', V2.slice(0, 7), 0]);
});
test('claude.ai のページの、前の版を見た答えは使わない（#6142）', async () => {
    const w = await world();
    Object.assign(w, { head: V2, change: own('src/sound/a.js'), hitl: false });
    Object.assign(w.state, { releasePages: { 7: { url: 'https://claude.ai/artifact/abc' } }, releaseHandovers: { 7: { at: 1, read: 'pending' } } });
    await w.look();
    const answer = { status: 'submitted', submittedAt: 100, round: 5, version: V1.slice(0, 7), results: [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ok' }], decisions: [], comment: '' };
    await Promise.all(startPendingAnswerReads(w.ctx.cfg, w.state, () => {}, { ...w.deps, runPhase: async (o) => {
        fs.writeFileSync(o.env.AUTOPILOT_ANSWER_FILE, JSON.stringify(answer));
        fs.writeFileSync(o.resultFile, JSON.stringify({ issue: 0, phase: 'release-answer', signal: 'done', summary: 's', hitl: false }));
        return { ok: true };
    } }));
    assert.deepStrictEqual([w.posted.length, /autopilot-release-review/.test(w.posted[0])], [1, false]);
    assert.match(w.posted[0], /前の版（aaaaaaa）を見たもの/);
});
test('PR の番号が分からない・マージされずに閉じた EPIC では、版は出ないが、答えは送れる（#6142）', async () => {
    for (const closed of [false, true]) {
        const w = await world({ unknown: !closed });
        if (closed) { w.prState = 'CLOSED'; await w.look(); }
        await w.watch();
        assert.ok(!(await w.open()).monitor.version); w.fill();
        assert.strictEqual((await w.send()).status, 200);
        assert.deepStrictEqual(w.prReads, []);
    }
});
test('板を読めなかったときは、前に読めた版を使い、変わったとはみなさない（#6142）。入れ直してから一度も読めていなければ、板を作らない（#6166・M4・D34）', async () => {
    const w = await world();
    await w.watch();
    w.down = true; await w.watch();
    assert.deepStrictEqual([versionOf(w.state, 7).version, w.state.board.items[0].topicPr.head, w.posted.length], [V1, V1, 0]);
    w.state.board = null; await w.watch();
    assert.deepStrictEqual([w.state.board, w.state.boardError.kind], [null, 'partial']);
});
test('全部 OK のあとマージを待つあいだに版が変わり、関わる観点があれば、受け入れ確認に戻す（#6142）', async () => {
    const merge = { round: 5, pr: 9, head: V1, at: 500 };
    // 確かめた PR（releaseMerge.pr）を、daemon が覚えた番号より先に見る
    const w = await world({ state: { releaseMerges: { 7: merge }, epicTopicPrs: { 7: { pr: 8, topic: 'topic/x' } } } });
    w.comments.push({ id: 2, body: rc.renderReleaseReviewComment({ round: 5, results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ok', note: '' }], comment: '', source: 'monitor', shownDecisions: [] }), user: bot },
        { id: 3, body: `${rc.releaseResultMarker(5, { allOk: true, pr: 9, head: V1 })}\n全部 OK`, user: bot });
    Object.assign(w, { head: V2, change: own('src/sound/a.js') });
    await w.watch();
    assert.match(w.posted[0], /^<!-- autopilot-release-reopen round=5/);
    assert.strictEqual(w.released, 1);
});
test('マージを待つ画面は、topic の PR の版が変わったことに気づく（#6142）', () => {
    const src = MONITOR_HTML.slice(MONITOR_HTML.indexOf('<script>') + 8, MONITOR_HTML.lastIndexOf('</script>'));
    const cut = (name) => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
    const ctx = vm.createContext({});
    vm.runInContext([cut('epicHalted'), cut('latestPr'), cut('prFate'), cut('answerTurn'), cut('approveSig'), 'this.sig = (it) => approveSig({ items: [it] }, 7);'].join('\n'), ctx);
    const it = (head) => ({ issue: 7, aiStatus: 'Release Check', hitl: true, prs: [], releaseMerge: { round: 5, pr: 9, head: V1 }, topicPr: { number: 9, state: 'OPEN', head } });
    assert.notStrictEqual(ctx.sig(it(V1)), ctx.sig(it(V2)));
});
