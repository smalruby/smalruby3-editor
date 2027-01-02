'use strict';
/** topic-sync.test.js — topic を develop に追従させる・プレビューを確かめてから人間に渡す（#2485） */
const { test } = require('node:test');
const assert = require('node:assert');
const ep = require('../src/epic-pr');
const em = require('../src/epic-merge');
const rc = require('../src/release-check');

const cfg = { repo: 'o/r', now: () => Date.parse('2026-11-27T01:00:00Z') };
const quiet = () => {};
const TOPIC = 'topic/classroom-grading-feedback';
const ok = (name) => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion: 'SUCCESS' });

test('previewStatus: 競合・CI なし・作っている・落ちた・できた', () => {
    assert.deepEqual(ep.previewStatus(null), { ready: false, state: 'no-pr' });
    assert.equal(ep.previewStatus({ mergeable: 'CONFLICTING', statusCheckRollup: [ok('preview-deploy')] }).state, 'conflict');
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [] }).state, 'no-ci');
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE',
        statusCheckRollup: [{ __typename: 'CheckRun', name: 'preview-deploy', status: 'IN_PROGRESS' }] }).state, 'building');
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE',
        statusCheckRollup: [{ ...ok('preview-deploy'), conclusion: 'FAILURE' }] }).state, 'failed');
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE',
        statusCheckRollup: [{ ...ok('preview-deploy'), conclusion: 'SKIPPED' }] }).state, 'missing');
    assert.deepEqual(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint'), ok('preview-deploy')] }),
        { ready: true, state: 'ready' });
    // URL が 403（S3 の AccessDenied）なら、CI が通っていてもできていない
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [ok('preview-deploy')] }, { httpStatus: 403 }).state,
        'missing');
    // プレビューのジョブが無くても、URL が 200 ならできている
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint')] }, { httpStatus: 200 }).ready, true);
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint')] }).state, 'missing');
});

test('previewStatus: プレビューが head より古い commit なら stale（CI がプレビューを飛ばした）', () => {
    const pr = { mergeable: 'MERGEABLE', statusCheckRollup: [ok('preview-deploy')] };
    const head = 'abcdef1234567890abcdef1234567890abcdef12';
    assert.deepEqual(ep.previewStatus(pr, { httpStatus: 200, deployedCommit: '1111111111111111111111111111111111111111', headSha: head }),
        { ready: false, state: 'stale' });
    assert.equal(ep.previewStatus(pr, { httpStatus: 200, deployedCommit: head, headSha: head }).state, 'ready');
    // 短い sha は頭で比べる
    assert.equal(ep.previewStatus(pr, { httpStatus: 200, deployedCommit: 'abcdef1', headSha: head }).state, 'ready');
    // 読めないときは今までどおり
    assert.equal(ep.previewStatus(pr, { httpStatus: 200, deployedCommit: null, headSha: head }).state, 'ready');
    assert.equal(ep.previewStatus(pr, { httpStatus: 200, deployedCommit: '', headSha: null }).state, 'ready');
    // 作っている・落ちたが先
    assert.equal(ep.previewStatus({ ...pr, statusCheckRollup: [{ ...ok('preview-deploy'), conclusion: 'FAILURE' }] },
        { deployedCommit: '1111111', headSha: head }).state, 'failed');
    assert.match(ep.previewStatusText({ state: 'stale' }), /古いまま/);
    assert.match(rc.releasePreviewLine({ ready: false, state: 'stale' }, 'https://preview.smalruby.app/x/'), /まだありません — プレビューが最新の commit より古い/);
    assert.match(rc.releaseVerifyBlockedMarker({ round: 2, state: 'stale' }), /state=stale/);
    assert.match(rc.renderReleaseVerifyBlockedComment({ round: 2, state: 'stale', text: '' }), /Run workflow/);
});

test('previewStatusText: 競合しているときの文', () => {
    assert.match(ep.previewStatusText({ state: 'conflict' }), /^develop と競合しています。プレビューはまだありません/);
    assert.match(ep.previewStatusText({ state: 'building' }), /プレビューはまだできていません/);
});

const facts = (topicPrs) => ({
    epic: { number: 2438, title: 'Classroom grading feedback', state: 'OPEN' },
    topic: TOPIC,
    branchExists: true,
    subIssues: [{ number: 2461, title: 'first', state: 'CLOSED' }],
    childPrs: [{ number: 2462, state: 'MERGED', headRefName: 'topic/autopilot-2461' }],
    topicPrs,
});

test('epicPrPlan: 競合している PR の本文は、プレビューがまだ無いと書く', () => {
    const body = ep.renderEpicPrBody({ epic: 2438, topic: TOPIC, children: [] });
    const plan = ep.epicPrPlan(facts([{ number: 2479, body, mergeable: 'CONFLICTING', statusCheckRollup: [] }]));
    assert.equal(plan.action, 'update');
    assert.match(plan.body, /⚠️ develop と競合しています。プレビューはまだありません/);
    // できていれば書かない
    const ready = ep.epicPrPlan(facts([{ number: 2479, body, mergeable: 'MERGEABLE', statusCheckRollup: [ok('preview-deploy')] }]));
    assert.doesNotMatch(ready.body || '', /まだありません/);
    // CI を待つあいだ（no-ci / building）は、次に本文を直すまで古い文として残るので書かない
    const building = ep.epicPrPlan(facts([{ number: 2479, body, mergeable: 'UNKNOWN', statusCheckRollup: [] }]));
    assert.doesNotMatch(building.body || '', /⚠️/);
    // 作るときは CI がこれからなので書かない
    assert.doesNotMatch(ep.epicPrPlan(facts([])).body, /⚠️/);
});

test('releasePreviewLine / releasePreviewUrl: まだ無ければ URL を「確かめる場所」として渡さない', () => {
    const url = 'https://preview.smalruby.app/topic-classroom-grading-feedback-146d9ec8/';
    assert.equal(rc.releasePreviewLine({ ready: true, state: 'ready' }, url), `**プレビュー**: ${url}`);
    const line = rc.releasePreviewLine({ ready: false, state: 'conflict' }, url);
    assert.match(line, /^\*\*プレビュー\*\*: まだありません — develop と競合しています/);
    assert.ok(!line.includes(url));
    assert.equal(rc.releasePreviewUrl(`${line}\n\n（前の round は ${url} で見た）`), null);
    assert.equal(rc.releasePreviewUrl(rc.releasePreviewLine({ ready: true }, url)), url);
    // 「まだ / 無し」でない書き方（リンクの形など）は、これまでどおり本文から拾う
    assert.equal(rc.releasePreviewUrl(`**プレビュー**: [開く](${url})`), url);
});

test('topicSyncBranch: 子の PR（topic/autopilot-<N>）と取り違えない', () => {
    assert.equal(ep.topicSyncBranch(TOPIC), `${TOPIC}-sync-develop`);
    assert.equal(ep.issueFromHeadBranch(ep.topicSyncBranch(TOPIC)), null);
});

test('topicSyncPlan: 競合 → resolve、取り込む PR の CI のあと → merge', () => {
    const plan = (p) => ep.topicSyncPlan({ nowMs: cfg.now(), ...p }).action;
    assert.equal(plan({ topicPr: null, syncPr: null }), 'none');
    assert.equal(plan({ topicPr: { number: 1, mergeable: 'MERGEABLE' }, syncPr: null }), 'none');
    assert.equal(plan({ topicPr: { number: 1, mergeable: 'UNKNOWN' }, syncPr: null }), 'wait');
    assert.equal(plan({ topicPr: { number: 1, mergeable: 'CONFLICTING' }, syncPr: null }), 'resolve');
    const sync = (x) => ({ state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint')], updatedAt: '2026-11-27T00:00:00Z', ...x });
    assert.equal(plan({ topicPr: null, syncPr: sync() }), 'merge');
    assert.equal(plan({ topicPr: null, syncPr: sync({ statusCheckRollup: [{ name: 'lint', status: 'QUEUED' }] }) }), 'wait');
    assert.equal(plan({ topicPr: null, syncPr: sync({ statusCheckRollup: [{ ...ok('lint'), conclusion: 'FAILURE' }] }) }), 'hitl');
    assert.equal(plan({ topicPr: null, syncPr: sync({ mergeable: 'CONFLICTING' }) }), 'hitl');
    // チェックが 0 件（Actions が起動していない）→ 時間がたってもマージしない（#2838）
    assert.equal(plan({ topicPr: null, syncPr: sync({ statusCheckRollup: [] }) }), 'wait');
    assert.equal(ep.topicSyncPlan({ topicPr: null, syncPr: sync({ statusCheckRollup: [] }) }).reason, 'CI がまだ起動していません');
    // 人間がもうマージした → 取り込む PR は見ない
    assert.equal(plan({ topicPr: null, syncPr: sync({ state: 'MERGED' }) }), 'none');
});

test('topicSyncTarget: applyEpicTopicPrs が読んだ事実から作る（read を増やさない）', () => {
    const f = { ...facts([{ number: 2479, body: '', mergeable: 'CONFLICTING' }]), syncPr: null };
    assert.deepEqual(em.topicSyncTarget({ epic: 2438, topic: TOPIC, base: 'develop', facts: f, plan: { pr: 2479 } }),
        { epic: 2438, topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'CONFLICTING' }, syncPr: null });
});

test('applyEpicTopicSync: 競合していたら取り込みを始め、取り込む PR の CI のあとで topic にマージする', async () => {
    const state = { running: new Map() };
    const started = [];
    const merged = [];
    const refreshed = [];
    let syncFacts = null;
    const deps = {
        token: 'b', readToken: 'r',
        hasCapacity: () => true,
        startSync: (t) => started.push(t),
        getPrMergeFacts: async (repo, pr) => ({ number: pr, ...syncFacts }),
        mergePr: async (repo, pr) => merged.push(pr),
        refreshTopicPr: async (epic, topic) => refreshed.push({ epic, topic }),
        postIssueComment: async () => { throw new Error('should not post'); },
    };
    const target = { epic: 2438, topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'CONFLICTING' }, syncPr: null };
    const first = await em.applyEpicTopicSync([target], cfg, state, quiet, deps);
    assert.deepEqual(first.map((d) => d.action), ['resolve']);
    assert.deepEqual(started, [{ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2479 }]);
    // 取り込み中は見ない
    assert.deepEqual(await em.applyEpicTopicSync([], cfg, state, quiet, deps), []);
    // runTopicSync が PR を作った（state.topicSyncs に PR 番号が入る）→ CI 待ち → マージ
    state.topicSyncs[2438] = { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 };
    syncFacts = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [{ name: 'lint', status: 'IN_PROGRESS' }] };
    assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['wait']);
    syncFacts = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint')] };
    assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['merge']);
    assert.deepEqual(merged, [2484]);
    assert.deepEqual(refreshed, [{ epic: 2438, topic: TOPIC }]);
    assert.deepEqual(state.topicSyncs, {});
});

test('applyEpicTopicSync: EPIC の worker が動いているあいだは取り込みを始めない', async () => {
    const state = { running: new Map([[2438, { phase: 'release-check' }]]) };
    const started = [];
    const deps = {
        token: 'b', readToken: 'r', hasCapacity: () => true, isRunning: (n) => state.running.has(n),
        startSync: (t) => started.push(t),
    };
    const target = { epic: 2438, topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'CONFLICTING' }, syncPr: null };
    assert.deepEqual((await em.applyEpicTopicSync([target], cfg, state, quiet, deps)).map((d) => d.action), ['resolve']);
    assert.deepEqual(started, []);
    assert.equal(state.topicSyncs[2438].polled, true);
    // 終わったら次の tick で始める
    state.running.clear();
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    assert.equal(started.length, 1);
    // 取り込み中（live の running）に、同じ EPIC を対象として渡されても二重に始めない
    await em.applyEpicTopicSync([target], cfg, state, quiet, deps);
    assert.equal(started.length, 1);
});

const BOT = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const failing = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [{ ...ok('lint'), conclusion: 'FAILURE' }] };

test('topicSyncPlan: hitl に理由の種類（ci / conflict）を付ける', () => {
    assert.equal(ep.topicSyncPlan({ syncPr: failing }).cause, 'ci');
    assert.equal(ep.topicSyncPlan({ syncPr: { ...failing, mergeable: 'CONFLICTING' } }).cause, 'conflict');
});

test('applyEpicTopicSync: 取り込む PR の CI が落ちたら EPIC に 1 回だけ書いて人間に渡し、直って CI が通ったらマージする（#3306）', async () => {
    const state = { running: new Map(), topicSyncs: { 2438: { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 } } };
    const posts = [];
    const merged = [];
    let lists = 0;
    let facts = failing;
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => facts,
        listIssueComments: async () => { lists += 1; return []; },
        postIssueComment: async (repo, n, body) => posts.push({ n, body }),
        mergePr: async (repo, pr) => merged.push(pr),
    };
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    assert.equal(posts.length, 1);
    assert.equal(lists, 1);
    assert.equal(posts[0].n, 2438);
    assert.match(posts[0].body, /🙋/);
    assert.match(posts[0].body, /落ちたテストを直してください。CI が通れば daemon が/);
    assert.doesNotMatch(posts[0].body, /競合を解いてください/);
    assert.ok(posts[0].body.includes(ep.topicSyncHandoffMarker(2484, 'ci')));
    // 人間に渡したあとも追跡を残す
    assert.deepEqual(state.topicSyncs[2438], { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484, handedOff: true, hitlCause: 'ci' });
    // 人間が直して push → CI 待ち（印は残る）→ 通ったらマージ
    facts = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [{ name: 'lint', status: 'IN_PROGRESS' }] };
    assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['wait']);
    assert.equal(state.topicSyncs[2438].handedOff, true);
    // 子を topic にマージした tick で同じ EPIC が対象として来ても、人間に渡した印は消えない
    facts = failing;
    await em.applyEpicTopicSync([{ epic: 2438, topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 }], cfg, state, quiet, deps);
    assert.equal(posts.length, 1);
    facts = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint')] };
    assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['merge']);
    assert.deepEqual(merged, [2484]);
    assert.deepEqual(state.topicSyncs, {});
    assert.equal(posts.length, 1);
});

test('applyEpicTopicSync: 理由が変わったら（CI を直したら競合した）もう 1 回だけ書く', async () => {
    const state = { running: new Map(), topicSyncs: { 2438: { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 } } };
    const posts = [];
    let facts = failing;
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => facts,
        listIssueComments: async () => [],
        postIssueComment: async (repo, n, body) => posts.push(body),
    };
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    facts = { ...failing, mergeable: 'CONFLICTING' };
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    assert.equal(posts.length, 2);
    assert.match(posts[1], /競合を解いてください/);
    assert.equal(state.topicSyncs[2438].hitlCause, 'conflict');
});

test('applyEpicTopicSync: 再起動して追跡を失っても、Bot の目印があれば書き直さない', async () => {
    const state = { running: new Map() };
    const posts = [];
    const marker = ep.topicSyncHandoffMarker(2484, 'ci');
    let comments = [{ body: `${marker}\n🙋 ...`, user: BOT }];
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => failing,
        listIssueComments: async () => comments,
        postIssueComment: async (repo, n, body) => posts.push(body),
    };
    const target = { epic: 2438, topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 };
    await em.applyEpicTopicSync([target], cfg, state, quiet, deps);
    assert.equal(posts.length, 0);
    assert.equal(state.topicSyncs[2438].handedOff, true);
    // Bot でない人が書いた目印は信じない
    comments = [{ body: marker, user: { login: 'someone', type: 'User' } }];
    await em.applyEpicTopicSync([target], cfg, { running: new Map() }, quiet, deps);
    assert.equal(posts.length, 1);
});

test('applyEpicTopicSync: 人間に渡したあと人間が取り込む PR をマージ・クローズしたら、古い topicPr で始め直さず追跡をやめる', async () => {
    // 子を topic にマージした tick で覚えた topicPr は、取り込む PR がマージされるまで CONFLICTING のまま
    const tracked = { topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'CONFLICTING' }, syncPr: 2484,
        handedOff: true, hitlCause: 'ci' };
    assert.equal(ep.topicSyncPlan({ topicPr: tracked.topicPr, syncPr: { state: 'CLOSED' } }).action, 'none');
    for (const st of ['MERGED', 'CLOSED']) {
        const state = { running: new Map(), topicSyncs: { 2438: { ...tracked } } };
        const started = [];
        const refreshed = [];
        const deps = {
            token: 'b', readToken: 'r', hasCapacity: () => true,
            startSync: (t) => started.push(t),
            getPrMergeFacts: async () => ({ state: st, mergeable: 'UNKNOWN', statusCheckRollup: [] }),
            refreshTopicPr: async (epic) => refreshed.push(epic),
            postIssueComment: async () => { throw new Error('should not post'); },
        };
        assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['none']);
        assert.deepEqual(started, []);
        assert.deepEqual(state.topicSyncs, {});
        // マージしたときだけ topic → develop の PR の本文を直す
        assert.deepEqual(refreshed, st === 'MERGED' ? [2438] : []);
    }
});

test('topicSyncHitlBody: 競合のときはこれまでの文', () => {
    const t = { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 };
    assert.match(em.topicSyncHitlBody(t, 'x', 'conflict'), /取り込む PR #2484 を見て、競合を解いてください。/);
    // 取り込む PR を作れなかったとき（runTopicSync の失敗）は目印を付けない
    assert.doesNotMatch(em.topicSyncHitlBody({ ...t, syncPr: null, topicPr: { number: 2479 } }, 'x'), /autopilot-topic-sync-handoff/);
});

test('applyEpicTopicSync: mergeable が計算中なら次の tick で topic → develop の PR だけ読み直す', async () => {
    const state = { running: new Map() };
    const reads = [];
    const deps = {
        readToken: 'r', hasCapacity: () => true, startSync: () => {},
        getPrMergeFacts: async (repo, pr) => { reads.push(pr); return { mergeable: 'MERGEABLE' }; },
    };
    const target = { epic: 2438, topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'UNKNOWN' }, syncPr: null };
    assert.deepEqual((await em.applyEpicTopicSync([target], cfg, state, quiet, deps)).map((d) => d.action), ['wait']);
    assert.deepEqual(reads, []);
    assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['none']);
    assert.deepEqual(reads, [2479]);
    assert.deepEqual(state.topicSyncs, {});
});

function syncIo(over = {}) {
    const calls = { exec: [], created: [], posts: [], branch: [] };
    const deps = {
        token: 'b',
        worktreeBin: 'WT', botGitBin: 'BG',
        execFileP: async (cmd, args) => {
            calls.exec.push([cmd, ...args]);
            return { stdout: args[0] === 'path' ? '/wt/issue-sync-2438\n' : '' };
        },
        abortMerge: async () => 'none',
        createBranch: async (repo, branch, from) => calls.branch.push({ branch, from }),
        followBaseBranch: async (cwd, branch) => (branch === TOPIC ? { status: 'current', baseRef: `origin/${TOPIC}` }
            : { status: 'conflict', baseRef: 'origin/develop', files: ['a.js'] }),
        runConflictResolver: async () => ({ ok: true, summary: 'a.js の両側を残した' }),
        createDraftPr: async (repo, args) => { calls.created.push(args); return 2484; },
        postIssueComment: async (repo, n, body) => calls.posts.push({ n, body }),
        ...over,
    };
    return { calls, deps };
}

test('runTopicSync: 取り込むブランチを作り、merge で解いて push し、topic 宛ての PR（draft にしない）を作る', async () => {
    const { calls, deps } = syncIo();
    const state = { running: new Map(), topicSyncs: { 2438: { running: true } } };
    const r = await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2479 }, cfg, state, quiet, deps);
    assert.deepEqual(r, { ok: true, pr: 2484 });
    assert.deepEqual(calls.branch, [{ branch: `${TOPIC}-sync-develop`, from: TOPIC }]);
    assert.deepEqual(calls.exec[0], ['WT', 'create', 'sync-2438', '--branch', `${TOPIC}-sync-develop`]);
    assert.ok(calls.exec.some((c) => c[0] === 'BG' && c.includes(`HEAD:refs/heads/${TOPIC}-sync-develop`)));
    assert.equal(calls.created[0].base, TOPIC);
    assert.equal(calls.created[0].draft, false);
    assert.match(calls.created[0].body, /Refs #2438/);
    assert.doesNotMatch(calls.created[0].body, /Closes/);
    assert.deepEqual(state.topicSyncs[2438], { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 });
    assert.equal(state.running.size, 0);
});

test('runTopicSync: 解けなければ EPIC に理由を書いて追跡をやめる', async () => {
    const { calls, deps } = syncIo({ runConflictResolver: async () => ({ ok: false, reason: '両側の意図が読めない' }) });
    const state = { running: new Map(), topicSyncs: { 2438: { running: true } } };
    const r = await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2479 }, cfg, state, quiet, deps);
    assert.equal(r.ok, false);
    assert.equal(calls.created.length, 0);
    assert.equal(calls.posts[0].n, 2438);
    assert.match(calls.posts[0].body, /両側の意図が読めない/);
    assert.deepEqual(state.topicSyncs, {});
});

test('#3506 runTopicSync: 止めた印を resolver に渡し、止めたら EPIC に理由を書いて印を捨てる', async () => {
    let seen = null;
    const { calls, deps } = syncIo({ runConflictResolver: async (q) => { seen = q.shouldStop(); return { ok: false, stopped: true, reason: '人間が止めました（POST /stop）' }; } });
    const state = { running: new Map(), topicSyncs: { 2438: { running: true } }, conflictStops: new Set([2438]) };
    const r = await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2479 }, cfg, state, quiet, deps);
    assert.equal(seen, true);
    assert.equal(r.ok, false);
    assert.equal(calls.created.length, 0);
    assert.match(calls.posts[0].body, /人間が止め/);
    assert.equal(state.conflictStops.has(2438), false);
    assert.equal(state.running.size, 0);
});

test('getEpicPrFacts: topic → develop の PR の mergeable と CI、取り込む PR を 1 回の GraphQL で読む', async () => {
    const project = require('../src/project');
    const args = [];
    const gh = async (a) => {
        args.push(a);
        return JSON.stringify({ data: { repository: {
            issue: { number: 2438, title: 't', state: 'OPEN', subIssues: { nodes: [] } },
            ref: { name: TOPIC },
            children: { nodes: [] },
            topicPrs: { nodes: [{ number: 2479, body: 'b', mergeable: 'CONFLICTING',
                commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [ok('lint')] } } } }] } }] },
            syncPrs: { nodes: [{ number: 2484 }] },
        } } });
    };
    const f = await project.getEpicPrFacts('o/r', 2438, TOPIC, 'develop', 't', { gh });
    assert.equal(args.length, 1);
    assert.ok(args[0].includes(`sync=${TOPIC}-sync-develop`));
    assert.deepEqual(f.topicPrs, [{ number: 2479, body: 'b', mergeable: 'CONFLICTING', statusCheckRollup: [ok('lint')] }]);
    assert.equal(f.syncPr, 2484);
});

test('epicConflictSyncTarget: EPIC の topic → develop の PR だけを取り込みの相手にする（#2536）', () => {
    const epic = { issue: 2438, kind: 'EPIC', tracker: true, subIssues: { total: 3, completed: 3 } };
    const pr = { number: 2480, state: 'OPEN', headRefName: TOPIC, baseRefName: 'develop', mergeable: 'CONFLICTING' };
    assert.deepEqual(ep.epicConflictSyncTarget(epic, pr), { epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480 });
    // EPIC でない Issue（子の PR は head が topic/autopilot-<N>・base が topic）は従来の resolve-conflict
    assert.equal(ep.epicConflictSyncTarget({ issue: 2481 }, { ...pr, headRefName: 'topic/autopilot-2481', baseRefName: TOPIC }), null);
    // EPIC でも、base が topic（入れ子）・head が topic でない・閉じた PR は相手にしない
    assert.equal(ep.epicConflictSyncTarget(epic, { ...pr, baseRefName: 'topic/other' }), null);
    assert.equal(ep.epicConflictSyncTarget(epic, { ...pr, headRefName: 'feature/x' }), null);
    assert.equal(ep.epicConflictSyncTarget(epic, { ...pr, state: 'MERGED' }), null);
    assert.equal(ep.epicConflictSyncTarget(epic, null), null);
    // 子の PR の head（topic/autopilot-<N>）は topic ブランチとして扱わない
    assert.equal(ep.epicConflictSyncTarget(epic, { ...pr, headRefName: 'topic/autopilot-2438' }), null);
});

test('resolveEpicTopicConflict: モニターの解消ボタンを、develop を topic に取り込む経路へ回す（#2536）', async () => {
    const epic = { issue: 2438, kind: 'EPIC', tracker: true, prs: [{ number: 2480, state: 'OPEN', mergeable: 'CONFLICTING' }] };
    const reads = [];
    const started = [];
    const state = {};
    const deps = {
        readToken: 'r',
        getFacts: async (repo, n) => { reads.push(n); return { number: n, state: 'OPEN', headRefName: TOPIC, baseRefName: 'develop', mergeable: 'CONFLICTING' }; },
        startSync: (t) => { started.push(t); },
        findOpenPr: async () => null,
    };
    const t = await em.resolveEpicTopicConflict(epic, cfg, state, quiet, deps);
    assert.deepEqual(t, { epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480 });
    assert.deepEqual(reads, [2480]);
    assert.deepEqual(started, [t]);
    assert.equal(state.topicSyncs[2438].running, true);
    // 走っているあいだにもう一度押しても二重に始めない
    const again = await em.resolveEpicTopicConflict(epic, cfg, state, quiet, deps);
    assert.equal(again.already, true);
    assert.match(again.message, /取り込んでいます/);
    assert.equal(started.length, 1);
    // 取り込む PR を作って CI 待ちのあいだ（topic → develop の PR はまだ CONFLICTING）に押しても、始め直さない
    state.topicSyncs[2438] = { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2490 };
    const waiting = await em.resolveEpicTopicConflict(epic, cfg, state, quiet, deps);
    assert.equal(waiting.already, true);
    assert.match(waiting.message, /取り込む PR #2490/);
    assert.equal(started.length, 1);
    assert.equal(state.topicSyncs[2438].syncPr, 2490);
    // EPIC でない・PR が無い ときは null（呼び出し側が従来の resolve-conflict に回す）。EPIC でなければ read もしない
    reads.length = 0;
    assert.equal(await em.resolveEpicTopicConflict({ issue: 9, prs: epic.prs }, cfg, {}, quiet, deps), null);
    assert.equal(await em.resolveEpicTopicConflict({ ...epic, prs: [] }, cfg, {}, quiet, { ...deps, listOpenTopicPrs: async () => [] }), null);
    assert.deepEqual(reads, []);
});

test('resolveEpicTopicConflict: 板に PR が載っていない EPIC（まとめの PR は Refs #N）でも、目印から PR を見つけて始め直す', async () => {
    const epic = { issue: 2438, kind: 'EPIC', tracker: true, prs: [] };
    const lists = [];
    const started = [];
    const state = { topicSyncFailed: { 2438: 1 } };
    const t = await em.resolveEpicTopicConflict(epic, cfg, state, quiet, {
        readToken: 'r',
        listOpenTopicPrs: async (repo, base) => {
            lists.push(base);
            return [
                { number: 2470, headRefName: 'topic/other-9', mergeable: 'CONFLICTING', body: ep.epicPrMarker(9) },
                { number: 2480, headRefName: TOPIC, mergeable: 'CONFLICTING', body: `${ep.epicPrMarker(2438)}\nRefs #2438` },
            ];
        },
        getFacts: async (repo, n) => ({ number: n, state: 'OPEN', headRefName: TOPIC, baseRefName: 'develop', mergeable: 'CONFLICTING' }),
        startSync: (x) => { started.push(x); },
        findOpenPr: async () => null,
    });
    assert.deepEqual(t, { epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480 });
    assert.deepEqual(lists, ['develop']);
    assert.deepEqual(started, [t]);
    // 前の失敗の覚え（1 日は自動で始め直さない）も消える
    assert.deepEqual(state.topicSyncFailed, {});
});

// --- リリース確認で待っている EPIC の topic が develop と競合したら取りこむ（#3341） ---

const watchItem = (issue, extra = {}) => ({ issue, itemId: `I${issue}`, kind: 'EPIC', tracker: true, status: 'In Progress',
    aiStatus: 'Release Check', ...extra });
const NOW = Date.parse('2026-12-10T00:00:00Z');
const openPr = (number, headRefName, mergeable, body = '') => ({ number, headRefName, mergeable, body });

test('shouldWatchTopicConflicts: 前に読んでから間隔を過ぎたときだけ読む', () => {
    assert.equal(ep.shouldWatchTopicConflicts({ now: NOW, lastAt: null }), true);
    assert.equal(ep.shouldWatchTopicConflicts({ now: NOW, lastAt: NOW - 60 * 1000 }), false);
    assert.equal(ep.shouldWatchTopicConflicts({ now: NOW, lastAt: NOW - 10 * 60 * 1000 }), true);
});

test('selectTopicConflictWatch: Release Check・EPIC Decomposed の EPIC だけを選ぶ', () => {
    const items = [
        watchItem(2806),
        watchItem(2859, { aiStatus: 'EPIC Decomposed' }),
        watchItem(2086, { status: 'Close' }), // 終端
        { issue: 2087, kind: 'Issue', status: 'In Progress', aiStatus: 'Implementing' },
        watchItem(2088, { aiStatus: 'Implementing' }),
    ];
    assert.deepEqual(ep.selectTopicConflictWatch(items, { now: NOW }), [2806, 2859]);
});

test('selectTopicConflictWatch: 追跡中・取りこみに失敗してから 1 日以内の EPIC は選ばない', () => {
    const items = [watchItem(2806), watchItem(2859), watchItem(2086)];
    assert.deepEqual(ep.selectTopicConflictWatch(items, {
        now: NOW, tracked: { 2806: { topic: 'topic/a-2806' } }, failed: { 2859: NOW - 60 * 60 * 1000, 2086: NOW - 25 * 60 * 60 * 1000 },
    }), [2086]);
});

test('topicPrForEpic: 目印・子の topic・Refs・ブランチ名の順で EPIC の PR を選ぶ', () => {
    const child = openPr(1, 'topic/autopilot-3000', 'MERGEABLE', 'Refs #2806');
    const marked = openPr(2, 'topic/marked', 'CONFLICTING', `${ep.epicPrMarker(2806)}\nRefs #2806`);
    const other = openPr(3, 'topic/other', 'CONFLICTING', `${ep.epicPrMarker(9999)}\nRefs #2806`);
    const human = openPr(4, 'topic/human', 'CONFLICTING', 'EPIC です。Refs #2859');
    const named = openPr(5, 'topic/studuino-2086', 'MERGEABLE', '');
    const prs = [child, other, human, named, marked];
    assert.deepEqual(ep.topicPrForEpic(2806, prs), { number: 2, topic: 'topic/marked', mergeable: 'CONFLICTING' });
    assert.equal(ep.topicPrForEpic(2859, prs).number, 4);
    assert.equal(ep.topicPrForEpic(2086, prs).number, 5);
    assert.equal(ep.topicPrForEpic(2086, prs, 'topic/human').number, 4);
    // 子の head（topic/autopilot-<N>）と、ほかの EPIC の目印を持つ PR は選ばない
    assert.equal(ep.topicPrForEpic(3000, [child]), null);
    assert.equal(ep.topicPrForEpic(2806, [child, other]), null);
    // #2806 と #28060 を取り違えない
    assert.equal(ep.topicPrForEpic(2806, [openPr(6, 'topic/x', 'CONFLICTING', 'Refs #28060')]), null);
});

test('topicConflictSyncTarget: 競合しているときだけ取りこみの対象にする', () => {
    const base = { epic: 2806, topic: 'topic/a-2806', base: 'develop' };
    assert.equal(ep.topicConflictSyncTarget({ ...base, topicPr: null }), null);
    assert.equal(ep.topicConflictSyncTarget({ ...base, topicPr: { number: 2900, mergeable: 'MERGEABLE' } }), null);
    assert.equal(ep.topicConflictSyncTarget({ ...base, topicPr: { number: 2900, mergeable: 'UNKNOWN' } }), null);
    assert.deepEqual(ep.topicConflictSyncTarget({ ...base, topicPr: { number: 2900, mergeable: 'CONFLICTING' } }),
        { epic: 2806, topic: 'topic/a-2806', base: 'develop', topicPr: { number: 2900, mergeable: 'CONFLICTING' }, syncPr: null });
    // もう取りこむ PR があれば、新しく作らずにそれを見る
    assert.equal(ep.topicConflictSyncTarget({ ...base, topicPr: { number: 2900, mergeable: 'CONFLICTING' }, syncPr: 3337 }).syncPr, 3337);
});

test('applyEpicTopicConflictWatch: リリース確認で待つ EPIC の topic → develop の PR が競合したら取りこみを始める', async () => {
    const state = { running: new Map() };
    const reads = [];
    const synced = [];
    const deps = {
        readToken: 'r', now: () => NOW,
        listOpenTopicPrs: async (repo, base) => {
            reads.push(`list>${base}`);
            return [openPr(2900, 'topic/a-2806', 'CONFLICTING', 'Refs #2806'), openPr(2901, 'topic/b-2859', 'MERGEABLE', 'Refs #2859')];
        },
        findOpenPr: async (repo, head, base) => { reads.push(`${head}>${base}`); return null; },
        applyTopicSync: async (targets) => { synced.push(...targets); return targets.map((t) => ({ epic: t.epic, action: 'resolve' })); },
    };
    const items = [watchItem(2806), watchItem(2859, { aiStatus: 'EPIC Decomposed' })];
    const done = await em.applyEpicTopicConflictWatch(items, cfg, state, quiet, deps);
    assert.deepEqual(done.map((d) => d.epic), [2806]);
    assert.deepEqual(synced, [{ epic: 2806, topic: 'topic/a-2806', base: 'develop',
        topicPr: { number: 2900, mergeable: 'CONFLICTING' }, syncPr: null }]);
    // 一覧 1 回と、競合していた EPIC の取りこむ PR の確かめだけ
    assert.deepEqual(reads, ['list>develop', 'topic/a-2806-sync-develop>topic/a-2806']);
    // 直後にもう一度呼んでも読まない（間隔）
    reads.length = 0;
    await em.applyEpicTopicConflictWatch(items, cfg, state, quiet, deps);
    assert.deepEqual(reads, []);
});

test('applyEpicTopicConflictWatch: 見る EPIC が無ければ読まない・もう取りこむ PR があればそれを見る', async () => {
    const reads = [];
    const synced = [];
    const deps = {
        readToken: 'r', now: () => NOW,
        listOpenTopicPrs: async () => { reads.push('list'); return [openPr(2900, 'topic/a-2806', 'CONFLICTING', 'Refs #2806')]; },
        findOpenPr: async () => ({ number: 3337, mergeable: 'MERGEABLE' }),
        applyTopicSync: async (targets) => { synced.push(...targets); return []; },
    };
    await em.applyEpicTopicConflictWatch([watchItem(2806, { aiStatus: 'Implementing' })], cfg, { running: new Map() }, quiet, deps);
    assert.deepEqual(reads, []);
    await em.applyEpicTopicConflictWatch([watchItem(2806)], cfg, { running: new Map() }, quiet, deps);
    assert.equal(synced[0].syncPr, 3337);
});

test('runTopicSync: 取りこみに失敗したら覚え、しばらく自動では始め直さない（#3341）', async () => {
    const state = { running: new Map() };
    const deps = {
        token: 'b', execFileP: async () => { throw new Error('boom'); },
        createBranch: async () => {}, postIssueComment: async () => {},
    };
    await em.runTopicSync({ epic: 2806, topic: 'topic/a-2806', base: 'develop', topicPr: 2900 }, cfg, state, quiet, deps);
    const failedAt = state.topicSyncFailed[2806];
    assert.equal(failedAt, cfg.now());
    assert.deepEqual(ep.selectTopicConflictWatch([watchItem(2806)], { now: failedAt + 60 * 60 * 1000, failed: state.topicSyncFailed }), []);
    assert.deepEqual(ep.selectTopicConflictWatch([watchItem(2806)], { now: failedAt + 25 * 60 * 60 * 1000, failed: state.topicSyncFailed }),
        [2806]);
});

test('resolveEpicTopicConflict: モニターのボタンで始めたら、失敗の覚えを消す（#3341）', async () => {
    const state = { running: new Map(), topicSyncFailed: { 2806: NOW } };
    const started = [];
    const item = { issue: 2806, kind: 'EPIC', tracker: true, prs: [{ number: 2900, state: 'OPEN', mergeable: 'CONFLICTING' }] };
    const t = await em.resolveEpicTopicConflict(item, cfg, state, quiet, {
        readToken: 'r', startSync: (x) => started.push(x), findOpenPr: async () => null,
        getFacts: async () => ({ number: 2900, state: 'OPEN', mergeable: 'CONFLICTING', headRefName: 'topic/a-2806', baseRefName: 'develop' }),
    });
    assert.equal(t.epic, 2806);
    assert.equal(started.length, 1);
    assert.equal(state.topicSyncFailed[2806], undefined);
});

test('applyEpicTopicSync: tick と競合の見張りが同時に見ても、取り込みを二重に始めない（#3341）', async () => {
    const state = { running: new Map(), topicSyncs: {
        2438: { topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'UNKNOWN' }, syncPr: null, polled: true },
    } };
    const started = [];
    const deps = {
        token: 'b', readToken: 'r', hasCapacity: () => true,
        startSync: (t) => started.push(t),
        // 読んでいるあいだに、もう 1 つの呼び出しが進む
        getPrMergeFacts: async (repo, pr) => { await new Promise((r) => setImmediate(r)); return { number: pr, mergeable: 'CONFLICTING' }; },
    };
    await Promise.all([em.applyEpicTopicSync([], cfg, state, quiet, deps), em.applyEpicTopicSync([], cfg, state, quiet, deps)]);
    assert.equal(started.length, 1);
    assert.equal(state.topicSyncs[2438].running, true);
});

test('applyEpicTopicSync: 人間が取り込む PR を閉じたら、競合の見張りはしばらく作り直さない（#3341）', async () => {
    const state = { running: new Map(), topicSyncs: {
        2438: { topic: TOPIC, base: 'develop', topicPr: { number: 2479, mergeable: 'CONFLICTING' }, syncPr: 2484 },
    } };
    const deps = { token: 'b', readToken: 'r', getPrMergeFacts: async (repo, pr) => ({ number: pr, state: 'CLOSED' }) };
    assert.deepEqual((await em.applyEpicTopicSync([], cfg, state, quiet, deps)).map((d) => d.action), ['none']);
    assert.deepEqual(state.topicSyncs, {});
    assert.equal(state.topicSyncFailed[2438], cfg.now());
    assert.deepEqual(ep.selectTopicConflictWatch([watchItem(2438)], { now: cfg.now(), failed: state.topicSyncFailed }), []);
    // マージされたときは覚えない
    const merged = { running: new Map(), topicSyncs: { 2438: { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 } } };
    await em.applyEpicTopicSync([], cfg, merged, quiet, { ...deps, getPrMergeFacts: async (repo, pr) => ({ number: pr, state: 'MERGED' }) });
    assert.equal(merged.topicSyncFailed, undefined);
});

const conflictEpic = { issue: 2438, kind: 'EPIC', tracker: true, prs: [{ number: 2480, state: 'OPEN', mergeable: 'CONFLICTING' }] };
const conflictFacts = async (repo, n) => ({ number: n, state: 'OPEN', headRefName: TOPIC, baseRefName: 'develop', mergeable: 'CONFLICTING' });

test('resolveEpicTopicConflict: 競合で人間に渡した取り込む PR は、ボタンで同じ PR のブランチを解き直す（#3308）', async () => {
    const started = [];
    const state = { running: new Map(), topicSyncs: {
        2438: { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2490, handedOff: true, hitlCause: 'conflict' },
    } };
    const t = await em.resolveEpicTopicConflict(conflictEpic, cfg, state, quiet, {
        readToken: 'r', getFacts: conflictFacts, startSync: (x) => started.push(x),
        findOpenPr: async () => { throw new Error('追跡があれば探さない'); },
    });
    assert.equal(t.already, undefined);
    assert.deepEqual(started, [{ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480, syncPr: 2490 }]);
    // 取り込む PR の追跡は残したまま（running の間は tick が触らない）
    assert.equal(state.topicSyncs[2438].running, true);
    assert.equal(state.topicSyncs[2438].syncPr, 2490);
});

test('resolveEpicTopicConflict: CI で人間に渡した取り込む PR は解き直さず、何を待っているかを返す（#3308）', async () => {
    const started = [];
    const state = { running: new Map(), topicSyncs: {
        2438: { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2490, handedOff: true, hitlCause: 'ci' },
    } };
    const t = await em.resolveEpicTopicConflict(conflictEpic, cfg, state, quiet, {
        readToken: 'r', getFacts: conflictFacts, startSync: (x) => started.push(x), findOpenPr: async () => null,
    });
    assert.equal(t.already, true);
    assert.match(t.message, /取り込む PR #2490 を人間に渡しています/);
    assert.equal(started.length, 0);
});

test('resolveEpicTopicConflict: 追跡が無くても取り込む PR が開いていれば、作り直さずにそのブランチを解く（#3308）', async () => {
    const started = [];
    const found = [];
    const state = { running: new Map() };
    await em.resolveEpicTopicConflict(conflictEpic, cfg, state, quiet, {
        readToken: 'r', getFacts: conflictFacts, startSync: (x) => started.push(x),
        findOpenPr: async (repo, head, base) => { found.push({ head, base }); return { number: 2490, mergeable: 'CONFLICTING' }; },
    });
    assert.deepEqual(found, [{ head: `${TOPIC}-sync-develop`, base: TOPIC }]);
    assert.equal(started[0].syncPr, 2490);
    assert.equal(state.topicSyncs[2438].syncPr, 2490);
});

const SYNC = `${TOPIC}-sync-develop`;

test('runTopicSync: 取り込む PR がもうあれば、topic との競合も解いて push だけし、PR を作り直さない（#3308）', async () => {
    const resolved = [];
    const followed = [];
    const { calls, deps } = syncIo({
        followBaseBranch: async (cwd, branch, say, o = {}) => {
            followed.push(branch);
            return branch === SYNC ? { status: 'followed', baseRef: `origin/${SYNC}` }
                : { status: 'conflict', baseRef: `origin/${branch}`, files: ['a.js'], keep: o.keepConflict };
        },
        runConflictResolver: async (p) => { resolved.push(p.baseBranch); return { ok: true, summary: 's' }; },
    });
    const state = { running: new Map(), topicSyncs: { 2438: { running: true, syncPr: 2490 } } };
    const r = await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480, syncPr: 2490 }, cfg, state, quiet, deps);
    assert.deepEqual(r, { ok: true, pr: 2490 });
    assert.deepEqual(resolved, [TOPIC, 'develop']);
    // 人間が PR のブランチに push していても断られないよう、先に origin のブランチへ追いつかせる
    assert.deepEqual(followed, [SYNC, TOPIC, 'develop']);
    assert.deepEqual(calls.branch, []);
    assert.deepEqual(calls.created, []);
    assert.ok(calls.exec.some((c) => c[0] === 'BG' && c.includes(`HEAD:refs/heads/${TOPIC}-sync-develop`)));
    // CI を待って tick がマージする（人間に渡した印は外す）
    assert.deepEqual(state.topicSyncs[2438], { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2490 });
});

test('runTopicSync: 取り込む PR があって解けなければ、追跡を人間に渡したまま残す（#3308）', async () => {
    const resolved = [];
    const { calls, deps } = syncIo({
        followBaseBranch: async (cwd, branch) => (branch === SYNC || branch === TOPIC ? { status: 'current', baseRef: `origin/${branch}` }
            : { status: 'conflict', baseRef: 'origin/develop', files: ['a.js'] }),
        runConflictResolver: async (p) => { resolved.push(p.baseBranch); return { ok: false, reason: '両側の意図が読めない' }; },
    });
    const state = { running: new Map(), topicSyncs: { 2438: { running: true, syncPr: 2490 } } };
    const r = await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480, syncPr: 2490 }, cfg, state, quiet, deps);
    assert.equal(r.ok, false);
    assert.deepEqual(resolved, ['develop']);
    assert.deepEqual(calls.created, []);
    assert.match(calls.posts[0].body, /取り込む PR #2490/);
    assert.ok(calls.posts[0].body.includes(ep.topicSyncHandoffMarker(2490, 'conflict')));
    assert.deepEqual(state.topicSyncs[2438],
        { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2490, handedOff: true, hitlCause: 'conflict' });
});

test('runTopicSync: 取り込む PR のブランチに追いつけなければ、解かずに人間に渡したまま残す（#3308）', async () => {
    const resolved = [];
    const { calls, deps } = syncIo({
        followBaseBranch: async (cwd, branch) => ({ status: 'conflict', baseRef: `origin/${branch}`, files: ['a.js'] }),
        runConflictResolver: async (p) => { resolved.push(p.baseBranch); return { ok: true }; },
    });
    const state = { running: new Map(), topicSyncs: { 2438: { running: true, syncPr: 2490 } } };
    const r = await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2480, syncPr: 2490 }, cfg, state, quiet, deps);
    assert.equal(r.ok, false);
    assert.match(r.reason, /origin の/);
    assert.deepEqual(resolved, []);
    assert.ok(!calls.exec.some((c) => c[0] === 'BG'));
    assert.equal(state.topicSyncs[2438].handedOff, true);
});

test('topicConflictButtonPlan: 解消ボタンで、追跡から何をするかを決める（#3308）', () => {
    assert.deepEqual(ep.topicConflictButtonPlan(null), { action: 'start' });
    assert.deepEqual(ep.topicConflictButtonPlan({ topic: TOPIC, syncPr: null }), { action: 'start' });
    assert.equal(ep.topicConflictButtonPlan({ topic: TOPIC, running: true, syncPr: 2490 }).action, 'already');
    assert.deepEqual(ep.topicConflictButtonPlan({ syncPr: 2490, handedOff: true, hitlCause: 'conflict' }),
        { action: 'resolve-existing', syncPr: 2490 });
    const ci = ep.topicConflictButtonPlan({ syncPr: 2490, handedOff: true, hitlCause: 'ci' });
    assert.equal(ci.action, 'already');
    assert.match(ci.message, /人間に渡しています/);
    const waiting = ep.topicConflictButtonPlan({ topic: TOPIC, syncPr: 2490 });
    assert.equal(waiting.action, 'already');
    assert.match(waiting.message, /CI を待っています/);
});

test('getEpicPrFacts: CheckRun の workflow 名と時刻を gh pr view と同じ形で返す (#2712)', async () => {
    const project = require('../src/project');
    let query = '';
    const gh = async (a) => {
        query = a.find((x) => String(x).startsWith('query=')) || '';
        return JSON.stringify({ data: { repository: {
            issue: null, ref: null, children: { nodes: [] }, syncPrs: { nodes: [] },
            topicPrs: { nodes: [{ number: 1, body: '', mergeable: 'MERGEABLE',
                commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [
                    { __typename: 'CheckRun', name: 'gui', status: 'COMPLETED', conclusion: 'FAILURE',
                        startedAt: '2026-11-24T00:00:00Z', completedAt: '2026-11-24T00:10:00Z',
                        checkSuite: { workflowRun: { workflow: { name: 'CI/CD' } } } },
                    { __typename: 'CheckRun', name: 'gui', status: 'COMPLETED', conclusion: 'SUCCESS',
                        startedAt: '2026-11-24T01:00:00Z', completedAt: '2026-11-24T01:10:00Z',
                        checkSuite: { workflowRun: null } },
                    { __typename: 'StatusContext', context: 'x', state: 'SUCCESS', createdAt: '2026-11-24T00:00:00Z' },
                ] } } } }] } }] },
        } } });
    };
    const f = await project.getEpicPrFacts('o/r', 1, TOPIC, 'develop', 't', { gh });
    assert.match(query, /startedAt completedAt checkSuite\{workflowRun\{workflow\{name\}\}\}/);
    assert.match(query, /StatusContext\{context state createdAt\}/);
    const rollup = f.topicPrs[0].statusCheckRollup;
    assert.equal(rollup[0].workflowName, 'CI/CD');
    assert.equal(rollup[0].checkSuite, undefined);
    assert.equal(rollup[1].workflowName, '');
    assert.deepEqual(rollup[2], { __typename: 'StatusContext', context: 'x', state: 'SUCCESS', createdAt: '2026-11-24T00:00:00Z' });
});

test('previewStatus: 同じ check の古い run を外して判定する (#2712)', () => {
    const at = (c, t) => ({ ...c, workflowName: 'CI/CD', startedAt: t, completedAt: t });
    const okOld = at(ok('preview-deploy'), '2026-11-24T00:00:00Z');
    const skipNew = at({ ...ok('preview-deploy'), conclusion: 'SKIPPED' }, '2026-11-24T01:00:00Z');
    // 新しい run が skip なら、古い成功があってもプレビューは作られていない
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [okOld, skipNew] }, { httpStatus: 200 }).state, 'missing');
    // 古い失敗のあとに通っていれば ready
    const failOld = at({ ...ok('preview-deploy'), conclusion: 'FAILURE' }, '2026-11-24T00:00:00Z');
    const okNew = at(ok('preview-deploy'), '2026-11-24T01:00:00Z');
    assert.equal(ep.previewStatus({ mergeable: 'MERGEABLE', statusCheckRollup: [failOld, okNew] }, { httpStatus: 200 }).state, 'ready');
});

// === #5071: 解いた結果を捨てない・見えない失敗を残さない ===

const T5071 = { epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2479 };
const runningState = () => ({ running: new Map(), topicSyncs: { 2438: { running: true } } });

test('#5071 runTopicSync: 書きこみの直前に Bot のトークンを取り直す（worker を待つあいだに切れるため）', async () => {
    let current = 'old';
    const used = [];
    const { deps } = syncIo({
        token: undefined,
        botToken: async () => current,
        createBranch: async (repo, branch, from, tok) => used.push(['branch', tok]),
        runConflictResolver: async () => { current = 'new'; return { ok: true, summary: 's' }; },
        createDraftPr: async (repo, args, tok) => { used.push(['pr', tok]); return 2484; },
    });
    assert.equal((await em.runTopicSync(T5071, cfg, runningState(), quiet, deps)).ok, true);
    assert.deepEqual(used, [['branch', 'old'], ['pr', 'new']]);
});

test('#5071 runTopicSync: 失敗を知らせるコメントも、取り直したトークンで書く', async () => {
    let current = 'old';
    const used = [];
    const { deps } = syncIo({
        token: undefined,
        botToken: async () => current,
        runConflictResolver: async () => { current = 'new'; return { ok: false, reason: 'x' }; },
        postIssueComment: async (repo, n, body, tok) => used.push(tok),
    });
    await em.runTopicSync(T5071, cfg, runningState(), quiet, deps);
    assert.deepEqual(used, ['new']);
});

test('#5071 runTopicSync: 中断したマージが残っていたら、追従の前に中断して戻す', async () => {
    const order = [];
    const { deps } = syncIo({
        abortMerge: async (cwd) => { order.push(`abort ${cwd}`); return 'aborted'; },
        followBaseBranch: async (cwd, branch) => { order.push(branch); return { status: 'followed', baseRef: `origin/${branch}` }; },
    });
    assert.equal((await em.runTopicSync(T5071, cfg, runningState(), quiet, deps)).ok, true);
    assert.deepEqual(order, ['abort /wt/issue-sync-2438', TOPIC, 'develop']);
});

test('#5071 runTopicSync: 解消の worker がまだ生きていれば、マージを中断しない', async () => {
    const asked = [];
    let aborted = false;
    const { deps } = syncIo({
        hasSession: (name) => { asked.push(name); return true; },
        abortMerge: async () => { aborted = true; return 'aborted'; },
        followBaseBranch: async (cwd, branch) => ({ status: 'skipped-dirty', baseRef: `origin/${branch}`, files: ['a.js'] }),
    });
    assert.equal((await em.runTopicSync(T5071, cfg, runningState(), quiet, deps)).ok, false);
    assert.deepEqual(asked, ['autopilot-resolve-conflict-2438']);
    assert.equal(aborted, false);
});

test('#5071 runTopicSync: 追従済みでも、取り込むブランチが topic より進んでいて PR が無ければ PR を作る', async () => {
    const run = async (ahead) => {
        const io = syncIo({ followBaseBranch: async (cwd, branch) => ({ status: 'current', baseRef: `origin/${branch}` }) });
        const exec = io.deps.execFileP;
        io.deps.execFileP = async (cmd, args) => {
            const r = await exec(cmd, args);
            return args[0] === 'rev-list' ? { stdout: `${ahead}\n` } : r;
        };
        const state = runningState();
        const r = await em.runTopicSync(T5071, cfg, state, quiet, io.deps);
        return { r, state, calls: io.calls };
    };
    const ahead = await run(3);
    assert.deepEqual(ahead.r, { ok: true, pr: 2484 });
    assert.ok(ahead.calls.exec.some((c) => c[0] === 'git' && c.includes(`origin/${TOPIC}..HEAD`)));
    assert.ok(ahead.calls.exec.some((c) => c[0] === 'BG' && c[1] === 'push'));
    assert.equal(ahead.calls.created[0].base, TOPIC);
    assert.equal(ahead.state.topicSyncs[2438].syncPr, 2484);
    // topic と同じなら、これまでどおり取り込み済みで終わる
    const same = await run(0);
    assert.equal(same.r.ok, true);
    assert.equal(same.r.pr, undefined);
    assert.deepEqual(same.calls.created, []);
    assert.deepEqual(same.state.topicSyncs, {});
});

test('#5071 失敗の知らせが書けなければ、次の巡回で 1 回だけ書き直す（始め直しはしない）', async () => {
    const { deps } = syncIo({
        runConflictResolver: async () => ({ ok: false, reason: '両側の意図が読めない' }),
        postIssueComment: async () => { throw new Error('HTTP 401'); },
    });
    const state = runningState();
    await em.runTopicSync(T5071, cfg, state, quiet, deps);
    const failedAt = state.topicSyncFailed[2438];
    const posts = [];
    let broken = true;
    const tick = {
        botToken: async () => 'new', readToken: 'r',
        startSync: () => { throw new Error('should not start'); },
        postIssueComment: async (repo, n, body, tok) => { if (broken) throw new Error('HTTP 401'); posts.push({ n, body, tok }); },
    };
    await em.applyEpicTopicSync([], cfg, state, quiet, tick);
    assert.equal(posts.length, 0);
    broken = false;
    // tick と競合の見張りが同時に回っても、二重に書かない
    await Promise.all([em.applyEpicTopicSync([], cfg, state, quiet, tick), em.applyEpicTopicSync([], cfg, state, quiet, tick)]);
    await em.applyEpicTopicSync([], cfg, state, quiet, tick);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].n, 2438);
    assert.equal(posts[0].tok, 'new');
    assert.match(posts[0].body, /両側の意図が読めない/);
    // 同じ失敗をくり返さない覚え（#3341）は変えない
    assert.equal(state.topicSyncFailed[2438], failedAt);
});

test('#5071 Bot のトークンが取れずに始められなかったら、失敗と数えずに次の巡回で始め直す', async () => {
    let broken = true;
    const { calls, deps } = syncIo({ token: undefined, botToken: async () => { if (broken) throw new Error('bot-token: x'); return 'new'; } });
    const state = runningState();
    const r = await em.runTopicSync(T5071, cfg, state, quiet, deps);
    assert.equal(r.ok, false);
    assert.equal(state.running.size, 0);
    // まだ何もしていないので、1 日止める覚え（#3341）にも、人間への知らせにもしない
    assert.equal((state.topicSyncFailed || {})[2438], undefined);
    assert.deepEqual(calls.posts, []);
    assert.deepEqual(state.topicSyncNotices || {}, {});
    broken = false;
    const started = [];
    await em.applyEpicTopicSync([], cfg, state, quiet, {
        token: 'b', readToken: 'r', startSync: (t) => started.push(t),
        getPrMergeFacts: async (repo, n) => ({ number: n, state: 'OPEN', mergeable: 'CONFLICTING' }),
    });
    assert.deepEqual(started, [T5071]);
});

test('#5071 runTopicSync: 前の失敗で残ったブランチが topic と競合しても、topic との競合から解いて PR を作る', async () => {
    const resolved = [];
    const { calls, deps } = syncIo({
        followBaseBranch: async (cwd, branch, say, o = {}) => {
            assert.equal(o.keepConflict, true);
            return { status: 'conflict', baseRef: `origin/${branch}`, files: ['a.js'] };
        },
        runConflictResolver: async (q) => { resolved.push(q.baseBranch); return { ok: true, summary: `${q.baseBranch} を解いた` }; },
    });
    assert.deepEqual(await em.runTopicSync(T5071, cfg, runningState(), quiet, deps), { ok: true, pr: 2484 });
    assert.deepEqual(resolved, [TOPIC, 'develop']);
    assert.equal(calls.posts.length, 0);
});

test('#5071 runTopicSync: topic に早送りしただけで中身が無ければ、空の PR を作らずに取り込み済みで終わる', async () => {
    const { calls, deps } = syncIo({
        followBaseBranch: async (cwd, branch) => ({ status: branch === TOPIC ? 'followed' : 'current', baseRef: `origin/${branch}` }),
    });
    const r = await em.runTopicSync(T5071, cfg, runningState(), quiet, deps);
    assert.equal(r.ok, true);
    assert.deepEqual(calls.created, []);
});

test('#5071 runTopicSync: 取り込む PR があって追従済みでも、前に push で失敗した跡があるかもしれないので push する', async () => {
    const { calls, deps } = syncIo({ followBaseBranch: async (cwd, branch) => ({ status: 'current', baseRef: `origin/${branch}` }) });
    const r = await em.runTopicSync({ ...T5071, syncPr: 2484 }, cfg, runningState(), quiet, deps);
    assert.deepEqual(r, { ok: true, pr: 2484 });
    assert.ok(calls.exec.some((c) => c[0] === 'BG' && c.includes(`HEAD:refs/heads/${TOPIC}-sync-develop`)));
    assert.deepEqual(calls.created, []);
});

test('#5071 取り込みを始め直したら、前の失敗の書けなかった知らせは捨てる', async () => {
    const { deps } = syncIo();
    const state = { ...runningState(), topicSyncNotices: { 2438: '前の失敗' } };
    await em.runTopicSync(T5071, cfg, state, quiet, deps);
    assert.deepEqual(state.topicSyncNotices, {});
});

test('#5071 applyEpicTopicSync: 人間に渡すコメントが書けなければ、追跡を残して次の巡回で書き直す', async () => {
    const state = { running: new Map() };
    const posts = [];
    let broken = true;
    const deps = {
        token: 'b', readToken: 'r',
        getPrMergeFacts: async () => failing,
        listIssueComments: async () => [],
        postIssueComment: async (repo, n) => { if (broken) throw new Error('HTTP 401'); posts.push(n); },
    };
    const target = { epic: 2438, topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 };
    await em.applyEpicTopicSync([target], cfg, state, quiet, deps);
    broken = false;
    // 対象として渡されなくても、追跡から見つけて書き直す
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    assert.deepEqual(posts, [2438]);
});

test('#6276 設計に戻した EPIC では、追っている取り込みも始めず・マージせず、追跡だけを残す', async () => {
    const calls = [];
    const track = { topic: TOPIC, base: 'develop', topicPr: null, syncPr: 2484 };
    const state = { running: new Map(), topicSyncs: { 2438: track } };
    const facts = { state: 'OPEN', mergeable: 'MERGEABLE', statusCheckRollup: [ok('lint')] };
    const deps = { token: 'b', readToken: 'r', getPrMergeFacts: async () => facts, mergePr: async (r, n) => calls.push(n), isReturned: () => true };
    await em.applyEpicTopicSync([], cfg, state, quiet, deps);
    assert.deepEqual([calls, state.topicSyncs[2438]], [[], track]);
    await em.applyEpicTopicSync([], cfg, state, quiet, { ...deps, isReturned: () => false });
    assert.deepEqual(calls, [2484], '動きだしたら続きから進む');
});

test('#6276 runTopicSync: 設計に戻したので止めたときは、EPIC に書かず、動きだしたら始め直せる', async () => {
    const { calls, deps } = syncIo({ runConflictResolver: async () => ({ ok: false, stopped: true, reason: 'x' }), stoppedByReturn: () => true });
    const state = { running: new Map(), topicSyncs: { 2438: { running: true } } };
    await em.runTopicSync({ epic: 2438, topic: TOPIC, base: 'develop', topicPr: 2479 }, cfg, state, quiet, deps);
    assert.deepEqual(calls.posts, []);
    assert.equal((state.topicSyncFailed || {})[2438], undefined, '1 日止める失敗に数えない');
    assert.deepEqual([state.topicSyncs[2438].running, state.topicSyncs[2438].topicPr.number, state.topicSyncs[2438].polled], [undefined, 2479, true]);
});
