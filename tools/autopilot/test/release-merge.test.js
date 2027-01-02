'use strict';
/**
 * release-merge.test.js — リリース確認が全部 OK の EPIC を、人間が GitHub で Approve してマージする前の確かめと、マージのあとの終わり方（#2544・#3259）。
 * 判断（release-merge.js / human-action.js）と I/O（release-check-http.js）。I/O は deps で差し替え、実 GitHub に触らない。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const rm = require('../src/release-merge');
const { humanAction, forYouModel } = require('../src/human-action');
const {
    inFlight, releaseMergeCheckOnce, applyReleaseMergedEpics, rememberReleaseMerge, readyReleasePr, releaseMergeOf, handleReleaseCheckHttp,
    rememberEpicTopicPr, loadEpicTopicPrs, epicTopicPrsPath,
} = require('../src/release-check-http');
const { TRACKING_LABEL, HITL_LABEL } = require('../src/phases');

const HEAD = 'abc1234def5678abc1234def5678abc1234def56';
/** 日本時間の時刻（ms epoch）。2026-11-23 は月曜、11-28 は土曜 */
const jst = (d, h, m = 0) => Date.UTC(2026, 10, d, h - 9, m);
const LUNCH = jst(25, 13, 0);

// 目印は autopilot の Bot が書いたものだけを読む（#2900）
const c = (body) => ({ body, user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot', id: 297607354 } });
const check = (n) => c(`${rc.releaseCheckMarker(n)}\n### R1. 開ける`);
const review = (n) => c(rc.renderReleaseReviewComment({ round: n, results: [{ id: 'R1', verdict: 'ok', note: '' }], comment: '' }));
const allOk = (n, pr = 2479, head = HEAD) => c(`${rc.releaseResultMarker(n, { allOk: true, pr, head })}\n全部 OK`);
const ngResult = (n) => c(`${rc.releaseResultMarker(n)}\nNG から #1 を作りました`);
const okComments = () => [check(1), review(1), allOk(1)];

const prFacts = (over = {}) => ({
    number: 2479, state: 'OPEN', isDraft: true, baseRefName: 'develop', headRefOid: HEAD, mergeable: 'MERGEABLE',
    statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }],
    files: [{ path: 'packages/scratch-gui/src/lib/foo.js' }], labels: [{ name: '🏫 release: after-school' }], ...over,
});

test('releaseResultMarker / parseReleaseResultMarker: 全部 OK の印・PR・head の SHA を読み戻す', () => {
    const s = rc.releaseResultMarker(2, { allOk: true, pr: 2479, head: HEAD.toUpperCase() });
    assert.equal(s, `<!-- autopilot-release-result round=2 allOk=1 pr=2479 head=${HEAD} -->`);
    assert.deepEqual(rc.parseReleaseResultMarker(s), { round: 2, allOk: true, pr: 2479, head: HEAD });
    // 今までの形（NG のとき）はそのまま
    assert.equal(rc.releaseResultMarker(3), '<!-- autopilot-release-result round=3 -->');
    assert.deepEqual(rc.parseReleaseResultMarker(rc.releaseResultMarker(3)), { round: 3, allOk: false, pr: null, head: null });
    // 印が付いても段の判断（releaseCheckMode）は round を読む
    assert.deepEqual(rc.releaseCheckMode([check(2), review(2), c(s)]), { mode: 'collect', round: 3 });
});

test('releaseMergeReadiness: 全部 OK の round のあとだけ ready', () => {
    assert.deepEqual(rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [] }),
        { ready: true, round: 1, pr: 2479, head: HEAD });
    assert.equal(rm.releaseMergeReadiness({ comments: [check(1)] }).code, 'no-result');
    // NG がある（全部 OK の印が無い）
    assert.equal(rm.releaseMergeReadiness({ comments: [check(1), review(1), ngResult(1)] }).code, 'not-all-ok');
    // 全部 OK のあとに新しい round の観点・結果
    assert.equal(rm.releaseMergeReadiness({ comments: [...okComments(), check(2)] }).code, 'new-round');
    assert.equal(rm.releaseMergeReadiness({ comments: [...okComments(), review(2)] }).code, 'new-round');
    // PR にまだ受けていないレビュー・コメント
    assert.equal(rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [{ ref: 'review-1' }] }).code, 'pr-feedback');
    // head の SHA が無い古い形
    assert.equal(rm.releaseMergeReadiness({ comments: [check(1), review(1), c(rc.releaseResultMarker(1, { allOk: true, pr: 5 }))] }).code, 'no-head');
    // 人間が目印をまねて書いたコメントは数えない（bot のものだけ）
    const fake = { body: allOk(1).body, user: { login: 'someone', type: 'User' } };
    assert.equal(rm.releaseMergeReadiness({ comments: [check(1), review(1), fake] }).code, 'no-result');
    // 同じ名前の User（Bot のなりすまし）・書いた人の無い形も数えない（#2900）
    const spoof = { body: allOk(1).body, user: { login: 'smalruby3-editor-bot', type: 'User' } };
    assert.equal(rm.releaseMergeReadiness({ comments: [check(1), review(1), spoof] }).code, 'no-result');
    assert.equal(rm.releaseMergeReadiness({ comments: [check(1), review(1), { body: allOk(1).body }] }).code, 'no-result');
    // 書いた人の権限を確かめられなかったコメントがあれば待つ（#2900）
    assert.equal(rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [], unknownFeedback: [{ ref: 'comment-1', author: 'h' }] }).code,
        'permission-unknown');
    assert.equal(rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [], unknownFeedback: [] }).ready, true);
});

test('unknownPrFeedbackAuthors: 権限が分からない人間のまだ受けていないものだけ（外部の人・Bot・受けたものは入らない・#2900）', () => {
    const h = { login: 'h', type: 'User' };
    const src = {
        reviews: [{ id: 1, state: 'COMMENTED', body: '直して', user: h }, { id: 2, state: 'APPROVED', body: '', user: h }],
        reviewComments: [{ id: 3, body: 'ここ', path: 'a.js', line: 1, user: { login: 'x', type: 'User' } }],
        issueComments: [
            { id: 4, body: 'まとめ', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot' } },
            { id: 5, body: '受けた', user: h },
        ],
        handled: new Set(['comment-5']),
    };
    // 問い合わせに失敗した（null）・渡されていない人は「分からない」
    assert.deepEqual(rc.unknownPrFeedbackAuthors({ ...src, permissions: { h: null, x: 'read' } }), [{ ref: 'review-1', author: 'h' }]);
    assert.deepEqual(rc.unknownPrFeedbackAuthors({ ...src, permissions: {} }).map((f) => f.ref), ['review-1', 'review-comment-3']);
    // 分かれば入らない（write は selectPrFeedback が直しにする。read は外部の人として読まない）
    assert.deepEqual(rc.unknownPrFeedbackAuthors({ ...src, permissions: { h: 'write', x: 'read' } }), []);
    assert.deepEqual(rc.selectPrFeedback({ ...src, permissions: { h: 'write', x: 'read' } }).map((f) => f.ref), ['review-1']);
    assert.equal(rc.selectPrFeedback({ ...src, permissions: { h: 'write' } })[0].user, undefined, '書いた人の欄は返さない（形は前のまま）');
});

test('planReleaseMerge: 通るときは PR を開く（autopilot はマージしない・#3259）。確かめた topic の SHA を短い形で返す', () => {
    const readiness = rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [] });
    const plan = rm.planReleaseMerge({ readiness, pr: prFacts({ isDraft: false }), epic: 2438 });
    assert.equal(plan.action, 'open');
    assert.equal(plan.pr, 2479);
    assert.equal(plan.head, HEAD.slice(0, 7));
    assert.deepEqual(plan.notes.map((n) => n.code), ['release-after-school']);
    assert.equal(plan.steps, undefined, 'draft を外す・マージする段は無い');
    assert.match(plan.reason, /GitHub で Approve して develop へマージしてください/);
    assert.match(plan.reason, /EPIC #2438 は autopilot が閉じます/);
    // draft は止めずに、GitHub で Ready for review にするよう添える
    const draft = rm.planReleaseMerge({ readiness, pr: prFacts(), epic: 2438 });
    assert.equal(draft.action, 'open');
    assert.deepEqual(draft.notes.map((n) => n.code), ['draft', 'release-after-school']);
});

test('planReleaseMerge: Release Gate のラベルから、リリースの分類を頼みに添える（#4297）', () => {
    const readiness = rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [] });
    const notesOf = (labels) => rm.planReleaseMerge({ readiness, pr: prFacts({ isDraft: false, labels }), epic: 1 }).notes;
    const after = notesOf([{ name: '🏫 release: after-school' }]);
    assert.deepEqual(after.map((n) => n.code), ['release-after-school']);
    assert.match(after[0].text, /授業の時間には本番へ出さない/);
    assert.match(after[0].text, /授業の時間の外に出る/, 'いまマージしてよいこと（出すのはデプロイの側）を書く');
    assert.match(after[0].text, /ファイルを全部読めなかった PR/, '一覧が切れて after-school になった理由も読めるようにする（#4575）');
    const any = notesOf([{ name: '🕘 release: anytime' }, { name: 'docs' }]);
    assert.deepEqual(any.map((n) => n.code), ['release-anytime']);
    assert.match(any[0].text, /いつでも/);
    // gh pr view の labels は {name} の配列。文字列の配列も読む
    assert.deepEqual(notesOf(['🕘 release: anytime']).map((n) => n.code), ['release-anytime']);
    const none = notesOf([]);
    assert.deepEqual(none.map((n) => n.code), ['release-unknown']);
    assert.match(none[0].text, /Release Gate/);
    assert.deepEqual(notesOf(undefined).map((n) => n.code), ['release-unknown']);
    // 両方が付いていたら、出さない側に倒す
    assert.deepEqual(notesOf(['🕘 release: anytime', '🏫 release: after-school']).map((n) => n.code), ['release-after-school']);
    // 平日の授業の時間でも、マージの時間の外という注意は出さない（本番へ出す時間はデプロイの側で守る・#3886）
    assert.ok(!after.some((n) => n.code === 'off-hours'));
});

test('RELEASE_LABELS: scripts/release-gate-pr.mjs のラベルの名前とそろっている（#4297）', () => {
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../../scripts/release-gate-pr.mjs'), 'utf8');
    for (const name of Object.values(rm.RELEASE_LABELS)) assert.ok(src.includes(`'${name}'`), name);
});

test('planReleaseMerge: CI・コンフリクト・SHA 違い・PR の状態で断る。メッシュは断らない', () => {
    const readiness = rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [] });
    const code = (pr) => rm.planReleaseMerge({ readiness, pr, epic: 2438 }).code;
    assert.equal(code(prFacts({ statusCheckRollup: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' }] })), 'ci-failed');
    assert.equal(code(prFacts({ statusCheckRollup: [{ __typename: 'CheckRun', status: 'IN_PROGRESS' }] })), 'ci-pending');
    assert.equal(code(prFacts({ statusCheckRollup: [] })), 'no-ci');
    assert.equal(code(prFacts({ mergeable: 'CONFLICTING' })), 'conflict');
    assert.equal(code(prFacts({ mergeable: 'UNKNOWN' })), 'mergeable-unknown');
    assert.equal(code(prFacts({ headRefOid: 'ffff' + HEAD.slice(4) })), 'head-changed');
    assert.equal(code(prFacts({ state: 'MERGED' })), 'pr-not-open');
    assert.equal(code(prFacts({ number: 1 })), 'pr-mismatch');
    assert.equal(code(prFacts({ baseRefName: 'main' })), 'not-develop');
    assert.equal(code(null), 'no-pr');
    // メッシュに関わる変更も断らない（本番へ出す時間はデプロイの側で守る・ADR 0011）
    for (const path of ['packages/scratch-vm/src/extensions/scratch3_mesh_v2/index.js', 'infra/smalruby-mesh-v2/lib/stack.ts']) {
        assert.equal(rm.planReleaseMerge({ readiness, pr: prFacts({ files: [{ path }] }), epic: 1 }).action, 'open', path);
    }
    // ready でなければ理由をそのまま返す
    assert.equal(rm.planReleaseMerge({ readiness: { ready: false, code: 'pr-feedback' }, pr: prFacts() }).code, 'pr-feedback');
    for (const k of Object.keys(rm.REFUSE_TEXT)) assert.ok(rm.REFUSE_TEXT[k].length > 5, k);
    assert.ok(!Object.values(rm.REFUSE_TEXT).some((t) => /GitHub でマージしてください/.test(t)), 'Bot でマージする前提の文を残さない');
});

test('planReleaseMerge: workflow のファイルと、全部読めなかった一覧は断らず、注意を添える（人間が判断する）', () => {
    const readiness = rm.releaseMergeReadiness({ comments: okComments(), prFeedback: [] });
    const wf = rm.planReleaseMerge({ readiness, pr: prFacts({ isDraft: false, files: ['.github/workflows/ci-cd.yml'] }), epic: 1 });
    assert.equal(wf.action, 'open');
    assert.deepEqual(wf.notes.map((n) => n.code), ['protected', 'release-after-school']);
    // 一覧が切れている（changedFiles より少ない）と、workflow のファイルを見落としうる
    const cut = rm.planReleaseMerge({ readiness, pr: prFacts({ isDraft: false, changedFiles: 150 }), epic: 1 });
    assert.equal(cut.action, 'open');
    assert.deepEqual(cut.notes.map((n) => n.code), ['files-incomplete', 'release-after-school']);
    const all = rm.planReleaseMerge({ readiness, pr: prFacts({ isDraft: false, changedFiles: 1 }), epic: 1 });
    assert.deepEqual(all.notes.map((n) => n.code), ['release-after-school'], '全部読めていれば注意は出さない');
});

const epicItem = (over = {}) => ({
    issue: 2438, title: 'EPIC: grading', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true,
    labels: [TRACKING_LABEL, HITL_LABEL], subIssues: { total: 3, completed: 3 }, releasePageUrl: 'https://claude.ai/artifact/x', ...over,
});

test('humanAction: 全部 OK の EPIC だけ主ボタンが「GitHub で Approve してマージする」になる（#3259）', () => {
    const a = humanAction(epicItem({ releaseMerge: { pr: 2479, round: 2, head: HEAD } }), { now: LUNCH });
    assert.equal(a.button, 'GitHub で Approve してマージする');
    assert.equal(a.act, 'merge-epic');
    assert.equal(a.epicPhase, 'final-check');
    assert.deepEqual(a.targets, [2438]);
    assert.equal(a.url, 'https://claude.ai/artifact/x', '確認ページへのリンクは残す（⋯）');
    assert.equal(a.mergePr, 2479);
    assert.equal(a.mergeHead, HEAD);
    assert.match(a.happens, /PR #2479 を確かめ（確かめる topic abc1234）、通れば PR を新しいタブで開く/);
    assert.match(a.happens, /Approve とマージは GitHub で人間が行う/);
    assert.ok(!/draft を外して develop へマージ/.test(a.happens), 'autopilot はマージしない');
    assert.match(a.state, /全部 OK（round 2）/);
    // 平日の授業の時間でも、マージの時間の外という注意は出さない。本番へは授業の時間の外に出ると書く（#4297）
    const daytime = humanAction(epicItem({ releaseMerge: { pr: 2479 } }), { now: jst(25, 10) }).happens;
    assert.ok(!/昼休み|マージの時間の外/.test(daytime), daytime);
    assert.match(daytime, /本番へは授業の時間の外に出る/);
    // 全部 OK の材料が無ければ今までどおり確認ページ
    assert.equal(humanAction(epicItem(), { now: LUNCH }).button, '確かめる');
    // 🙋 が外れて AI が結果を受けているあいだは出さない
    assert.notEqual(humanAction(epicItem({ hitl: false, releaseMerge: { pr: 2479 } }), {}).button, 'GitHub で Approve してマージする');
    // forYouModel でも「確かめる」の欄に出る
    const fy = forYouModel({ items: [epicItem({ releaseMerge: { pr: 2479, head: HEAD } })] }, { now: LUNCH });
    assert.equal(fy.sections[0].kind, 'check');
    assert.equal(fy.sections[0].rows[0].act, 'merge-epic');
    assert.equal(fy.sections[0].rows[0].mergeHead, HEAD);
});

test('releaseMergeCandidate / rememberReleaseMerge: 全部 OK の結果のときだけ材料を覚え、ほかの結果で消す', () => {
    const ok = { signal: 'done', hitl: true, allOk: true, pr: 2479, headSha: HEAD, round: 2 };
    assert.deepEqual(rm.releaseMergeCandidate(ok), { round: 2, pr: 2479, head: HEAD });
    assert.equal(rm.releaseMergeCandidate({ ...ok, allOk: false }), null);
    assert.equal(rm.releaseMergeCandidate({ ...ok, hitl: false }), null);
    assert.equal(rm.releaseMergeCandidate({ ...ok, headSha: 'not-a-sha' }), null);
    const writes = [];
    const deps = { env: { AUTOPILOT_STATE_DIR: '/x' }, writeFileSync: (f, s) => writes.push([f, JSON.parse(s)]), mkdirSync: () => {} };
    const item = { issue: 2438, aiStatus: 'Release Check', hitlLabel: true };
    const state = { board: { items: [{ issue: 2438 }] } };
    assert.equal(rememberReleaseMerge(state, 2438, ok, () => {}, deps), true);
    assert.deepEqual(state.board.items[0].releaseMerge, { round: 2, pr: 2479, head: HEAD });
    assert.deepEqual(releaseMergeOf(state, item), { round: 2, pr: 2479, head: HEAD });
    assert.equal(releaseMergeOf(state, { ...item, hitlLabel: false }), null, '🙋 が無いときは出さない');
    assert.equal(rememberReleaseMerge(state, 2438, ok, () => {}, deps), false, '同じなら書かない');
    assert.equal(rememberReleaseMerge(state, 2438, { signal: 'done', hitl: false }, () => {}, deps), true);
    assert.equal(releaseMergeOf(state, item), null);
    assert.equal(writes.length, 2);
    assert.match(writes[0][0], /release-check-merges\.json$/);
});

/** releaseMergeCheckOnce などの I/O をまとめて差し替える（呼ばれた順を記録する） */
function mergeDeps(over = {}) {
    const calls = [];
    const deps = {
        readToken: async () => 'r', botToken: async () => 'b',
        listIssueComments: async () => okComments(),
        listPrFeedbackSources: async () => ({ reviews: [], reviewComments: [], issueComments: [] }),
        listSubIssueBodies: async () => [],
        resolvePermissions: async () => ({ h: 'write' }),
        getEpicMergeFacts: async () => prFacts(),
        mergePr: async (repo, pr) => calls.push(['merge', pr]),
        applyIntents: async (ctx, itemId, intents) => calls.push(['intents', itemId, intents]),
        editLabels: async (repo, n, type, diff) => calls.push(['labels', n, diff]),
        closeIssue: async (repo, n) => calls.push(['close', n]),
        writeFileSync: () => {}, mkdirSync: () => {},
        ...over,
    };
    return { deps, calls };
}
const cfg = { repo: 'o/r', projectId: 'P', fields: {} };
const ctxFor = (item, now = LUNCH) => ({
    cfg, log: () => {}, now: () => now,
    state: { running: new Map(), board: { items: [item] }, releaseMerges: { 2438: { pr: 2479, head: HEAD, round: 1 } } },
});

test('releaseMergeCheckOnce: 確かめて PR の URL を返すだけ。Bot はマージしない・何も書かない（#3259）', async () => {
    const item = epicItem({ itemId: 'PVTI_1' });
    const ctx = ctxFor(item);
    const { deps, calls } = mergeDeps({ botToken: async () => { throw new Error('Bot のトークンは使わない'); } });
    const r = await releaseMergeCheckOnce(ctx, '2438', deps);
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.pr, 2479);
    assert.equal(r.body.url, 'https://github.com/o/r/pull/2479');
    assert.equal(r.body.head, HEAD.slice(0, 7));
    assert.deepEqual(r.body.notes.map((n) => n.code), ['draft', 'release-after-school']);
    assert.deepEqual(calls, [], 'draft を外す・マージ・ラベル・閉じるのどれもしない');
    assert.equal(item.status, 'In Progress', 'EPIC はマージされるまで閉じない');
    assert.deepEqual(ctx.state.releaseMerges[2438], { pr: 2479, head: HEAD, round: 1 }, '材料は残す（マージを見て閉じるまで）');
});

test('releaseMergeCheckOnce: 断るとき・時間の外・二重押し', async () => {
    // まだ受けていない PR のレビューがある → 409
    let m = mergeDeps({
        listPrFeedbackSources: async () => ({ reviews: [{ id: 9, state: 'COMMENTED', body: '直して', user: { login: 'h', type: 'User' } }], reviewComments: [], issueComments: [] }),
    });
    let r = await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' })), 2438, m.deps);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'pr-feedback');
    assert.match(r.body.error, /まだ受けていないレビュー/);
    assert.deepEqual(m.calls, []);
    // 本文のある Approve（「LGTM」）は直してほしいことにしない
    m = mergeDeps({
        listPrFeedbackSources: async () => ({ reviews: [{ id: 9, state: 'APPROVED', body: 'LGTM', user: { login: 'h', type: 'User' } }], reviewComments: [], issueComments: [] }),
    });
    assert.equal((await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' })), 2438, m.deps)).status, 200);
    // 外部の人（権限が read）のレビューは直してほしいことにしない（#2900）
    m = mergeDeps({
        listPrFeedbackSources: async () => ({ reviews: [{ id: 9, state: 'COMMENTED', body: '直して', user: { login: 'x', type: 'User' } }], reviewComments: [], issueComments: [] }),
        resolvePermissions: async () => ({ x: 'read' }),
    });
    r = await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' })), 2438, m.deps);
    assert.equal(r.status, 200);
    // 権限の問い合わせに失敗した（null）人のレビューは黙って落とさず、待たせる（#2900）
    m = mergeDeps({
        listPrFeedbackSources: async () => ({ reviews: [{ id: 9, state: 'COMMENTED', body: '直して', user: { login: 'h', type: 'User' } }], reviewComments: [], issueComments: [] }),
        resolvePermissions: async () => ({ h: null }),
    });
    r = await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' })), 2438, m.deps);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'permission-unknown');
    // 平日の授業の時間でも断らず、リリースの分類を添える（#4297）
    m = mergeDeps({ getEpicMergeFacts: async () => prFacts({ isDraft: false }) });
    r = await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' }), jst(25, 10)), 2438, m.deps);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.notes.map((n) => n.code), ['release-after-school']);
    // メッシュに関わる変更も、平日の授業の時間に断らない（ADR 0011）
    m = mergeDeps({ getEpicMergeFacts: async () => prFacts({ isDraft: false, files: [{ path: 'packages/scratch-vm/src/extensions/scratch3_mesh_v2/index.js' }] }) });
    r = await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' }), jst(25, 10)), 2438, m.deps);
    assert.equal(r.status, 200, r.body.error);
    // worker が同じ EPIC を扱っている
    const busy = ctxFor(epicItem({ itemId: 'I' }));
    busy.state.running.set(2438, {});
    assert.equal((await releaseMergeCheckOnce(busy, 2438, mergeDeps().deps)).body.code, 'busy');
    assert.equal((await releaseMergeCheckOnce(busy, 2438, mergeDeps().deps)).body.notNow, true, '「いまはできない」の断り（#3026）');
    // Release Check の 🙋 待ちでない
    assert.equal((await releaseMergeCheckOnce(ctxFor(epicItem({ hitl: false })), 2438, mergeDeps().deps)).body.code, 'not-release-check');
    // 二重押し: 読むだけで、自動でも走るので、1 回目の最中の 2 回目は断らずに同じ結果を返す（#6080）。ほかの操作の最中は断る
    let release;
    let reads = 0;
    m = mergeDeps({ listIssueComments: () => { reads += 1; return new Promise((res) => { release = () => res(okComments()); }); } });
    const ctx = ctxFor(epicItem({ itemId: 'I' }));
    const first = releaseMergeCheckOnce(ctx, 2438, m.deps);
    const second = releaseMergeCheckOnce(ctx, 2438, m.deps);
    await new Promise(setImmediate);
    release();
    assert.deepEqual([(await first).status, (await second).status, reads], [200, 200, 1]);
    inFlight.add(2438);
    const other = await releaseMergeCheckOnce(ctx, 2438, m.deps);
    inFlight.delete(2438);
    assert.deepEqual([other.body.code, other.body.notNow], ['in-flight', true]);
    // 読み取りの失敗はサニタイズして返す
    m = mergeDeps({ getEpicMergeFacts: async () => { throw new Error('boom token=ghs_abcdefghijklmnopqrstuvwxyz0123456789'); } });
    r = await releaseMergeCheckOnce(ctxFor(epicItem({ itemId: 'I' })), 2438, m.deps);
    assert.equal(r.status, 502);
    assert.ok(!r.body.error.includes('ghs_abcdefghijklmnopqrstuvwxyz0123456789'));
});

test('handleReleaseCheckHttp: マージの口（/release-check/merge）は無い。確かめの口は /release-check/merge-check（#3259）', () => {
    const ctx = { cfg, state: {}, log: () => {} };
    const res = { writeHead() {}, end() {} };
    assert.equal(handleReleaseCheckHttp({ method: 'POST' }, res, new URL('http://x/release-check/merge?issue=1'), ctx), false);
    const req = { method: 'GET', on() {} };
    let code = null;
    const res2 = { writeHead: (c) => { code = c; }, end() {} };
    assert.equal(handleReleaseCheckHttp(req, res2, new URL('http://x/release-check/merge-check?issue=1'), ctx), true);
    assert.equal(code, 405, 'POST だけを受ける');
});

test('applyReleaseMergedEpics: 人間が GitHub で topic → develop の PR をマージしたら EPIC を閉じる', async () => {
    const tracker = epicItem({ itemId: 'PVTI_T' });
    const kid = { issue: 2440, parent: { number: 2438 }, status: 'Close' };
    const other = epicItem({ issue: 5, itemId: 'PVTI_5' });
    const state = { board: { items: [tracker, kid, other] }, directives: new Map([[2440, { base: 'topic/classroom-grading-feedback', after: [] }]]) };
    const asked = [];
    const { deps, calls } = mergeDeps({
        findMergedTopicPr: async (repo, topic, base) => { asked.push([topic, base]); return 2479; },
    });
    const done = await applyReleaseMergedEpics(state.board.items, cfg, state, () => {}, deps);
    assert.deepEqual(done, [2438]);
    assert.deepEqual(asked, [['topic/classroom-grading-feedback', 'develop']], 'topic が分からない EPIC は読まない');
    assert.deepEqual(calls.map((x) => x[0]), ['labels', 'close', 'intents']);
    // merged の PR が無ければ何もしない
    const none = mergeDeps({ findMergedTopicPr: async () => null, botToken: async () => { throw new Error('no'); } });
    const tracker2 = epicItem({ itemId: 'PVTI_T' });
    assert.deepEqual(await applyReleaseMergedEpics([tracker2, kid], cfg, { directives: state.directives }, () => {}, none.deps), []);
    // topic が分からなくても、全部 OK の材料の PR が merged なら閉じる
    const byCand = mergeDeps({ getEpicMergeFacts: async () => prFacts({ state: 'MERGED' }) });
    assert.deepEqual(await applyReleaseMergedEpics([epicItem({ itemId: 'X' })], cfg,
        { releaseMerges: { 2438: { pr: 2479, head: HEAD } } }, () => {}, byCand.deps), [2438]);
});

test('applyReleaseMergedEpics: 子が全部閉じた EPIC でも、daemon が作った topic PR を覚えていれば、確認ページを通さないマージに気づいて閉じる（#3449）', async () => {
    // 子はボードに無く（全部閉じた）、全部 OK の材料も無い。覚えているのは daemon が作った draft PR だけ
    const tracker = epicItem({ itemId: 'PVTI_T' });
    const state = { board: { items: [tracker] }, directives: new Map(), epicTopicPrs: { 2438: { pr: 2479, topic: 'topic/x' } } };
    const asked = [];
    const written = [];
    const { deps, calls } = mergeDeps({
        findMergedTopicPr: async () => { asked.push('topic'); return null; },
        getEpicMergeFacts: async (repo, pr) => { asked.push(pr); return prFacts({ state: 'MERGED' }); },
        writeFileSync: (file, body) => written.push(JSON.parse(body)),
    });
    assert.deepEqual(await applyReleaseMergedEpics(state.board.items, cfg, state, () => {}, deps), [2438]);
    assert.deepEqual(asked, [2479], '覚えた PR の状態だけを読む');
    assert.deepEqual(calls.map((x) => x[0]), ['labels', 'close', 'intents']);
    assert.deepEqual(state.epicTopicPrs, {}, '閉じたら覚えた PR を忘れる');
    assert.deepEqual(written.at(-1), {});
    // まだ open の PR なら閉じない
    const open = mergeDeps({ getEpicMergeFacts: async () => prFacts() });
    const st2 = { board: { items: [epicItem({ itemId: 'Y' })] }, epicTopicPrs: { 2438: { pr: 2479, topic: 'topic/x' } } };
    assert.deepEqual(await applyReleaseMergedEpics(st2.board.items, cfg, st2, () => {}, open.deps), []);
    assert.deepEqual(open.calls, []);
    assert.deepEqual(st2.epicTopicPrs, { 2438: { pr: 2479, topic: 'topic/x' } });
    // topic の名前を数えられるときは topic から探す（人間が PR を作り直してマージしても見落とさない）
    const kid = { issue: 2440, parent: { number: 2438 }, status: 'Close' };
    const st3 = {
        board: { items: [epicItem({ itemId: 'Z' }), kid] },
        directives: new Map([[2440, { base: 'topic/x', after: [] }]]),
        epicTopicPrs: { 2438: { pr: 2479, topic: 'topic/x' } },
    };
    const looked = [];
    const byTopic = mergeDeps({
        findMergedTopicPr: async (repo, topic) => { looked.push(topic); return 2501; },
        getEpicMergeFacts: async (repo, pr) => { looked.push(pr); return prFacts(); },
    });
    assert.deepEqual(await applyReleaseMergedEpics(st3.board.items, cfg, st3, () => {}, byTopic.deps), [2438]);
    assert.deepEqual(looked, ['topic/x'], '覚えた PR より topic の名前を先に使う');
});

test('rememberEpicTopicPr / loadEpicTopicPrs: EPIC ごとに topic → develop の PR を状態ファイルへ覚える（#3449）', () => {
    const files = {};
    const io = {
        env: { AUTOPILOT_STATE_DIR: '/s' },
        writeFileSync: (f, b) => { files[f] = b; }, mkdirSync: () => {},
        readFileSync: (f) => { if (!(f in files)) throw new Error('ENOENT'); return files[f]; },
    };
    const state = {};
    assert.equal(rememberEpicTopicPr(state, 2438, 2479, 'topic/x', () => {}, io), true);
    assert.deepEqual(state.epicTopicPrs, { 2438: { pr: 2479, topic: 'topic/x' } });
    assert.deepEqual(loadEpicTopicPrs(io), { 2438: { pr: 2479, topic: 'topic/x' } });
    assert.equal(epicTopicPrsPath(io.env), '/s/epic-topic-prs.json');
    // 同じなら書かない
    delete files['/s/epic-topic-prs.json'];
    assert.equal(rememberEpicTopicPr(state, 2438, 2479, 'topic/x', () => {}, io), false);
    assert.deepEqual(files, {});
    // PR が替わったら上書き（閉じて作り直した）
    assert.equal(rememberEpicTopicPr(state, 2438, 2500, 'topic/x', () => {}, io), true);
    assert.deepEqual(state.epicTopicPrs[2438], { pr: 2500, topic: 'topic/x' });
    // 番号が無い・壊れたファイルは無視
    assert.equal(rememberEpicTopicPr(state, 2438, null, 'topic/x', () => {}, io), false);
    files['/s/epic-topic-prs.json'] = '[1]';
    assert.deepEqual(loadEpicTopicPrs(io), {});
});

test('selectMergedReleaseEpics / epicTopicBranch', () => {
    const items = [epicItem({ itemId: 'A' }), epicItem({ issue: 7, itemId: 'B', aiStatus: 'EPIC Decomposed' }), epicItem({ issue: 8, itemId: 'C', status: 'Close' })];
    assert.deepEqual(rm.selectMergedReleaseEpics(items, { 2438: 1, 7: 2, 8: 3 }).map((x) => x.item.issue), [2438]);
    const kids = [{ issue: 1, parent: { number: 9 } }, { issue: 2, parent: { number: 9 } }, { issue: 3, parent: { number: 9 } }, { issue: 4, parent: { number: 8 } }];
    const base = { 1: 'topic/a', 2: 'topic/a', 3: 'develop', 4: 'topic/b' };
    assert.equal(rm.epicTopicBranch(9, kids, (n) => base[n]), 'topic/a');
    assert.equal(rm.epicTopicBranch(10, kids, (n) => base[n]), null);
});

test('getEpicMergeFacts: ファイルは REST でページを送って全部読む（gh pr view の files は 100 件で切れる）', async () => {
    const project = require('../src/project');
    const calls = [];
    const gh = async (args) => {
        calls.push(args);
        if (args[0] === 'pr') return JSON.stringify({ number: 7, state: 'OPEN', changedFiles: 2 });
        return '{"filename":"a.js"}\n{"filename":"b.js"}\n';
    };
    const f = await project.getEpicMergeFacts('o/r', 7, 't', { gh });
    assert.deepEqual(f.files, [{ path: 'a.js' }, { path: 'b.js' }]);
    assert.ok(!calls[0].join(' ').includes('files'), 'gh pr view では files を取らない');
    const moved = await project.getEpicMergeFacts('o/r', 7, 't', { gh: async (args) => (args[0] === 'pr' ? '{}' : '{"filename":"docs/a.js","previous_filename":"packages/a.js"}') });
    assert.deepEqual(moved.files, [{ path: 'docs/a.js', previous: 'packages/a.js' }], '名前を変えたファイルは、元の場所も返す');
    assert.ok(calls[0].join(' ').includes('labels'), 'リリースの分類のラベルを読む（#4297）');
    assert.deepEqual(calls[1].slice(0, 3), ['api', '--paginate', 'repos/o/r/pulls/7/files?per_page=100']);
    calls.length = 0;
    assert.equal((await project.getEpicMergeFacts('o/r', 7, 't', { gh }, { files: false })).files, undefined);
    assert.equal(calls.length, 1, 'マージ済みかを見るだけのときは一覧を読まない');
});

test('finishEpicMerge: Issue を閉じられなければ Project は動かさず「EPIC を閉じる」の材料を残す', async () => {
    const { finishEpicMerge } = require('../src/release-check-http');
    const item = epicItem({ itemId: 'I' });
    const state = { board: { items: [item] }, releaseMerges: { 2438: { pr: 2479, head: HEAD } } };
    const { deps, calls } = mergeDeps({ closeIssue: async () => { throw new Error('boom'); } });
    const failed = await finishEpicMerge({ cfg, state, log: () => {} }, item, deps, 'b', 2479);
    assert.equal(failed.length, 1);
    assert.deepEqual(calls.map((x) => x[0]), ['labels']);
    assert.equal(item.status, 'In Progress');
    assert.deepEqual(state.epicCloseOffers, { 2438: { pr: 2479 } });
    assert.deepEqual(item.epicCloseOffer, { pr: 2479 });
    assert.equal(state.releaseMerges[2438], undefined, 'PR はマージ済みなので「GitHub で Approve してマージする」は消す');
});

test('selectEpicCloseOffers / planEpicClose: merged なのに開いたままの EPIC は「EPIC を閉じる」で確かめてから閉じる', () => {
    const items = [epicItem({ itemId: 'A' }), epicItem({ issue: 7, itemId: 'B', aiStatus: 'EPIC Decomposed', hitl: false }),
        epicItem({ issue: 8, itemId: 'C', status: 'Close', aiStatus: 'EPIC Decomposed' })];
    // Release Check のものは自動で閉じるので材料にしない。終端も出さない
    assert.deepEqual(rm.selectEpicCloseOffers(items, { 2438: 1, 7: 2, 8: 3 }), { 7: { pr: 2 } });
    const item = items[1];
    assert.deepEqual(rm.planEpicClose({ item, pr: { number: 2, state: 'MERGED', baseRefName: 'develop' }, epic: 7 }),
        { action: 'close', pr: 2, reason: 'PR #2 は develop へマージ済み。EPIC #7 を Close にして閉じる' });
    assert.equal(rm.planEpicClose({ item, pr: { number: 2, state: 'OPEN', baseRefName: 'develop' }, epic: 7 }).code, 'pr-not-merged');
    assert.equal(rm.planEpicClose({ item, pr: { number: 2, state: 'MERGED', baseRefName: 'main' }, epic: 7 }).code, 'not-develop');
    assert.equal(rm.planEpicClose({ item, pr: null, epic: 7 }).code, 'no-pr');
    assert.equal(rm.planEpicClose({ item: items[2], pr: { number: 3, state: 'MERGED' }, epic: 8 }).code, 'epic-closed');
});

test('humanAction: topic → develop の PR は merged で EPIC が開いたままなら、主ボタンが「EPIC を閉じる」（開いた子を見せる）', () => {
    const it = epicItem({ aiStatus: 'EPIC Decomposed', hitl: false, epicCloseOffer: { pr: 2479 } });
    const kids = [{ issue: 2441, status: 'Sprint Backlog', parent: { number: 2438 } }, { issue: 2440, status: 'Close' }];
    const a = humanAction(it, { kids });
    assert.equal(a.button, 'EPIC を閉じる');
    assert.equal(a.act, 'close-epic');
    assert.equal(a.kind, 'check');
    assert.deepEqual(a.targets, [2438]);
    assert.equal(a.happens, 'topic → develop の PR #2479 はマージ済み。EPIC #2438 を Close にして閉じる（🙋 も外す）。開いたままの子 1 件（#2441）は閉じずに残す');
    assert.equal(humanAction(it, {}).happens, 'topic → develop の PR #2479 はマージ済み。EPIC #2438 を Close にして閉じる（🙋 も外す）');
    // 材料が無ければ出ない
    assert.notEqual(humanAction(epicItem({ aiStatus: 'EPIC Decomposed', hitl: false }), { kids }).button, 'EPIC を閉じる');
});

test('releaseCloseOnce: PR を読み直して merged なら閉じる。材料が無い・まだ merged でないときは断る', async () => {
    const { releaseCloseOnce } = require('../src/release-check-http');
    const mk = (offer) => {
        const item = epicItem({ itemId: 'I', aiStatus: 'EPIC Decomposed', hitl: false, labels: [TRACKING_LABEL] });
        return { item, ctx: { cfg, log: () => {}, state: { running: new Map(), board: { items: [item] }, epicCloseOffers: offer ? { 2438: offer } : undefined } } };
    };
    let { item, ctx } = mk({ pr: 2479 });
    let m = mergeDeps({ getEpicMergeFacts: async (repo, pr, tok, d, opts) => { m.calls.push(['facts', pr, opts]); return prFacts({ state: 'MERGED' }); } });
    let r = await releaseCloseOnce(ctx, '2438', m.deps);
    assert.equal(r.status, 200);
    assert.deepEqual(m.calls.map((x) => x[0]), ['facts', 'close', 'intents'], '🙋 が無ければ外さない');
    assert.deepEqual(m.calls[0][2], { files: false });
    assert.equal(item.status, 'Close');
    assert.equal(ctx.state.epicCloseOffers[2438], undefined, '閉じたら材料を消す');
    // 材料が無い
    ({ ctx } = mk(null));
    assert.equal((await releaseCloseOnce(ctx, 2438, mergeDeps().deps)).body.code, 'no-offer');
    // まだ merged でない（読み直した事実で断る）
    ({ ctx } = mk({ pr: 2479 }));
    m = mergeDeps();
    r = await releaseCloseOnce(ctx, 2438, m.deps);
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'pr-not-merged');
    assert.deepEqual(m.calls, []);
    // worker が走っている
    ({ ctx } = mk({ pr: 2479 }));
    ctx.state.running.set(2438, {});
    assert.equal((await releaseCloseOnce(ctx, 2438, mergeDeps().deps)).body.code, 'busy');
    assert.equal((await releaseCloseOnce(ctx, 2438, mergeDeps().deps)).body.notNow, true);
});

test('applyReleaseMergedEpics: Release Check でない EPIC は自動で閉じず「EPIC を閉じる」の材料を置く', async () => {
    const tracker = epicItem({ itemId: 'PVTI_T', aiStatus: 'EPIC Decomposed', hitl: false });
    const kid = { issue: 2440, parent: { number: 2438 }, status: 'Sprint Backlog' };
    const state = { board: { items: [tracker, kid] }, directives: new Map([[2440, { base: 'topic/x', after: [] }]]) };
    const { deps, calls } = mergeDeps({ findMergedTopicPr: async () => 2479 });
    assert.deepEqual(await applyReleaseMergedEpics(state.board.items, cfg, state, () => {}, deps), []);
    assert.deepEqual(calls, [], '書き込まない');
    assert.deepEqual(state.epicCloseOffers, { 2438: { pr: 2479 } });
    assert.deepEqual(tracker.epicCloseOffer, { pr: 2479 });
    // 次からは覚えた PR の状態を見る（topic の一覧を探さない）
    const asked = [];
    const again = mergeDeps({
        findMergedTopicPr: async () => { asked.push('topic'); return 2479; },
        getEpicMergeFacts: async (repo, pr) => { asked.push(pr); return prFacts({ state: 'MERGED' }); },
    });
    await applyReleaseMergedEpics(state.board.items, cfg, state, () => {}, again.deps);
    assert.deepEqual(asked, [2479]);
});

test('mergeNoteIcon: 分類の案内には印を付けず、気をつけることと知らない code に ⚠️ を付ける（#4529）', () => {
    assert.equal(rm.mergeNoteIcon('release-anytime'), '');
    assert.equal(rm.mergeNoteIcon('release-after-school'), '');
    for (const code of ['protected', 'draft', 'release-unknown', 'something-new', undefined, null]) {
        assert.equal(rm.mergeNoteIcon(code), '⚠️', String(code));
    }
});

test('mergeNotesHtml: 確かめが通った行の注意を、code ごとの印で並べる（#4529）', () => {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const html = rm.mergeNotesHtml([
        { code: 'protected', text: rm.NOTE_TEXT.protected },
        { code: 'release-anytime', text: rm.RELEASE_NOTE_TEXT['release-anytime'] },
    ], esc);
    assert.equal(html, '<br>⚠️ ' + rm.NOTE_TEXT.protected + '<br>' + rm.RELEASE_NOTE_TEXT['release-anytime']);
    assert.equal(rm.mergeNotesHtml([{ code: 'release-after-school', text: '<b>' }], esc), '<br>&lt;b>');
    assert.equal(rm.mergeNotesHtml(undefined, esc), '');
    // planReleaseMerge の分類の一文には ⚠️ が付かない
    for (const code of ['release-anytime', 'release-after-school']) {
        assert.ok(!rm.mergeNotesHtml([{ code, text: rm.RELEASE_NOTE_TEXT[code] }], esc).includes('⚠️'), code);
    }
    assert.ok(rm.mergeNotesHtml([rm.releaseCategoryNote([])], esc).startsWith('<br>⚠️ '));
});

test('RELEASE_MERGE_CLIENT_FNS: モジュールの外を参照せず、ブラウザへ埋め込んで動く（#4529）', () => {
    const vmod = require('node:vm');
    const ctx = vmod.createContext({});
    vmod.runInContext(rm.RELEASE_MERGE_CLIENT_FNS.map(String).join('\n')
        + '\nthis.out = mergeNotesHtml([{code:"release-anytime",text:"A"},{code:"draft",text:"B"}], (s) => s);', ctx);
    assert.equal(ctx.out, '<br>A<br>⚠️ B');
});

test('モニター: 確かめが通った行の注意は mergeNotesHtml で並べ、いつも ⚠️ を付ける形を残さない（#4529）', () => {
    const { MONITOR_HTML } = require('../src/monitor');
    assert.ok(MONITOR_HTML.includes('mergeNotesHtml(mc.notes, esc)'));
    assert.ok(!MONITOR_HTML.includes("'<br>⚠️ ' + esc(n.text)"));
    assert.ok(MONITOR_HTML.includes('function mergeNoteIcon('), '埋め込まれている');
});

test('readyReleasePr: 人間の回が全部 OK なら、確かめた版の draft の PR だけを Ready にする', async () => {
    const head = 'a'.repeat(40);
    const ok = { signal: 'done', hitl: true, allOk: true, round: 5, pr: 7, headSha: head };
    const run = async (result, facts) => {
        const calls = [];
        const deps = {
            readToken: async () => 'r', botToken: async () => 'b',
            getEpicMergeFacts: async () => { if (facts instanceof Error) throw facts; return facts; },
            setPrDraft: async (...a) => { calls.push(a); },
        };
        return { done: await readyReleasePr(10, result, { repo: 'o/r' }, () => {}, deps), calls };
    };
    const pr = { state: 'OPEN', isDraft: true, baseRefName: 'develop', headRefOid: head };
    assert.deepEqual(await run(ok, pr), { done: true, calls: [['o/r', 7, 'ready', 'b']] });
    for (const [why, result, facts] of [
        ['AI の回（allOk が無い）', { ...ok, allOk: undefined }, pr],
        ['もう Ready', ok, { ...pr, isDraft: false }],
        ['確かめたあとに版が変わった', ok, { ...pr, headRefOid: 'b'.repeat(40) }],
        ['develop 宛てでない', ok, { ...pr, baseRefName: 'topic/x' }],
        ['マージ済み', ok, { ...pr, state: 'MERGED' }],
        ['読めない', ok, new Error('boom')],
    ]) assert.deepEqual(await run(result, facts), { done: false, calls: [] }, why);
});
