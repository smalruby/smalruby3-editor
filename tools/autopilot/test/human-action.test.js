'use strict';
/**
 * human-action.test.js — 「作業机」の「人間がすること」（#2466）。
 * 2026-11-26 のボードと同じ形のデータで、同意したモックアップと同じ分け方・順になるかを見る。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { humanAction, forYouModel, linkIssueRefs, delegateTargets, HUMAN_ACTION_CLIENT_FNS } = require('../src/human-action');

const REPO = 'https://github.com/smalruby/smalruby3-editor';
const kid = (issue, parent, extra) => Object.assign({ issue, title: 't' + issue, parent: { number: parent, title: 'E' + parent } }, extra);

// 2026-11-26 のボードを縮めたもの（形は同じ）
const ITEMS = [
    { issue: 1731, title: 'EPIC: 日本語モード', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true,
        priority: 'P1', subIssues: { total: 46, completed: 44 }, prs: [{ number: 2206, state: 'OPEN' }] },
    kid(2374, 1731, { status: 'Sprint Backlog', hitl: true, labels: ['🚀 after-release'], priority: 'P2' }),
    kid(2453, 1731, { status: 'In Progress', aiStatus: 'Implementing' }),
    { issue: 2158, title: 'EPIC: 計測・制御', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        priority: 'P1', subIssues: { total: 9, completed: 9 } },
    { issue: 2459, title: 'feat(autopilot): review', status: 'Review', hitl: true, priority: 'P2', prs: [{ number: 2460, state: 'OPEN' }] },
    { issue: 1826, title: 'EPIC: 変換器', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        priority: 'P2', subIssues: { total: 17, completed: 15 } },
    kid(1830, 1826, { status: 'Sprint Backlog', hitl: true, priority: 'P2' }),
    kid(2090, 1826, { status: 'Sprint Backlog', hitl: true, priority: 'P2' }),
    { issue: 2048, title: 'fix(ruby): 2^31', status: 'Sprint Backlog', hitl: true, priority: 'P2' },
    { issue: 1916, title: 'spike(pwa)', status: 'Sprint Backlog', hitl: true, priority: 'P3' },
    { issue: 2220, title: 'EPIC: オフライン', kind: 'EPIC', status: 'Backlog', hitl: true, priority: 'P3' },
    { issue: 2163, title: 'EPIC: Studuino モード', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        priority: 'P1', subIssues: { total: 17, completed: 16 } },
    kid(2211, 2163, { status: 'Backlog', kind: 'Issue', hitl: true, priority: 'P1' }),
    { issue: 2010, title: 'GitHub Pages を止める', status: 'Backlog', kind: 'Issue', hitl: true, priority: 'P3' },
];
const BOARD = {
    items: ITEMS,
    humanWait: ITEMS.filter((it) => it.hitl).map((it) => ({ issue: it.issue, delegate: { ok: true, action: 'release', nextPhase: 'implement' } })),
    running: [{ issue: 2453 }],
    monitorQuestions: [],
};

test('forYouModel: することごと（確かめる → ゴーサイン → 分解 → 人間の作業）、中は P1 → P3・番号順', () => {
    const m = forYouModel(BOARD, { repoUrl: REPO });
    assert.deepStrictEqual(m.sections.map((s) => s.kind), ['check', 'go', 'decompose', 'hand']);
    const ids = (k) => m.sections.find((s) => s.kind === k).rows.map((w) => w.issue);
    assert.deepStrictEqual(ids('check'), [1731, 2158, 2459]);
    assert.deepStrictEqual(ids('go'), [1826, 2048, 1916]);
    assert.deepStrictEqual(ids('decompose'), [2220]);
    assert.deepStrictEqual(ids('hand'), [2211, 2010]);
});

test('forYouModel: #2374（🚀 after-release）は人間の番ではない欄に入り、数えない', () => {
    const m = forYouModel(BOARD, { repoUrl: REPO });
    assert.ok(m.idle.some((w) => w.issue === 2374));
    assert.ok(!m.sections.some((s) => s.rows.some((w) => w.issue === 2374)));
    assert.deepStrictEqual(m.counts, { check: 3, answer: 0, go: 4, hand: 2, total: 9 });
});

test('forYouModel: #1826 は「この EPIC を AI に任せる」で、子 #1830・#2090 を行として重ねない', () => {
    const m = forYouModel(BOARD, { repoUrl: REPO });
    const all = m.sections.flatMap((s) => s.rows).concat(m.idle);
    const e = all.find((w) => w.issue === 1826);
    assert.strictEqual(e.button, 'この EPIC を AI に任せる');
    assert.strictEqual(e.epicPhase, 'before-delegate');
    assert.deepStrictEqual(e.targets, [1830, 2090]);
    assert.strictEqual(e.act, 'delegate');
    assert.match(e.state, /15\/17/);
    assert.match(e.happens, /子 2 件（#1830・#2090）の 🙋 を外す。AI が順に実装して topic にマージし、最後の確認だけあなたに返します/);
    assert.ok(!all.some((w) => w.issue === 1830 || w.issue === 2090));
});

test('forYouModel: 動いている worker の Issue と、答えが要る欄の質問は出さない', () => {
    const m = forYouModel(Object.assign({}, BOARD, { monitorQuestions: [{ issue: 2048, status: 'open', questions: [] }] }));
    const all = m.sections.flatMap((s) => s.rows).concat(m.idle);
    assert.ok(!all.some((w) => w.issue === 2048));
});

test('humanAction: 状態ごとの すること・ボタン・押すと', () => {
    const a = (it, ctx) => humanAction(Object.assign({ issue: 1, hitl: true }, it), Object.assign({ repoUrl: REPO }, ctx));
    // Review（PR あり）は PR を開く
    let r = a({ status: 'Review', prs: [{ number: 9, state: 'OPEN' }] });
    assert.deepStrictEqual([r.kind, r.button, r.act, r.url], ['check', 'PR を見る', 'open', REPO + '/pull/9']);
    // リリース確認は確認の結果を書くダイアログ
    r = a({ status: 'In Progress', aiStatus: 'Release Check', tracker: true, subIssues: { total: 2, completed: 2 } });
    assert.deepStrictEqual([r.kind, r.act], ['check', 'release']);
    // 確認ページ（#2474）があれば、モニターの中の確認の画面を開く（#6075）
    r = a({ status: 'In Progress', aiStatus: 'Release Check', tracker: true, subIssues: { total: 2, completed: 2 },
        releasePageUrl: 'https://claude.ai/artifact/p1' });
    assert.deepStrictEqual([r.kind, r.button, r.act, r.url], ['check', '確かめる', 'review', null]);
    assert.match(r.happens, /合意した絵といまの画面を見比べる/);
    // Sprint Backlog の EPIC の子は topic 宛て、属さないものは develop 宛て
    assert.match(a({ status: 'Sprint Backlog', parent: { number: 5 } }).happens, /topic 宛て/);
    assert.match(a({ status: 'Sprint Backlog' }).happens, /develop 宛て/);
    // 未分解の EPIC は分解、Backlog の Issue は人間の作業
    assert.strictEqual(a({ status: 'Backlog', kind: 'EPIC' }).kind, 'decompose');
    r = a({ status: 'Backlog', kind: 'Issue' });
    assert.deepStrictEqual([r.kind, r.button, r.act], ['hand', 'Issue を開く', 'open']);
    // 相談中は答える。⏳ 待ちと動いているものは人間の番ではない
    assert.strictEqual(a({ status: 'Backlog', aiStatus: 'Discussing' }).kind, 'answer');
    assert.strictEqual(a({ status: 'Sprint Backlog', waiting: true }).kind, 'idle');
    assert.strictEqual(a({ status: 'Review' }, { running: [1] }).kind, 'idle');
    // 1 件だけの EPIC のゴーサインは番号で言う
    r = a({ status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, subIssues: { total: 3, completed: 2 } },
        { kids: [{ issue: 7, status: 'Sprint Backlog', hitl: true }] });
    assert.strictEqual(r.button, 'この EPIC を AI に任せる');
    // 終端は null
    assert.strictEqual(a({ status: 'Close' }), null);
});

test('humanAction: 🙋 を外せない（delegate.ok=false）ものはゴーサインにせず、🧱 infra の子は develop 宛て', () => {
    const a = (it, ctx) => humanAction(Object.assign({ issue: 1, hitl: true }, it), Object.assign({ repoUrl: REPO }, ctx));
    let r = a({ status: 'Sprint Backlog', delegate: { ok: false, code: 'no-ai-phase' } });
    assert.deepStrictEqual([r.kind, r.act], ['check', 'open']);
    assert.match(a({ status: 'Sprint Backlog', parent: { number: 5 }, labels: ['🧱 infra'] }).happens, /develop 宛て/);
    // EPIC のまとめ: 外せない子は入れない。全部 infra なら develop 宛て
    const epic = { status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, subIssues: { total: 3, completed: 1 } };
    r = a(epic, { kids: [
        { issue: 7, status: 'Sprint Backlog', hitl: true, labels: ['🧱 infra'] },
        { issue: 8, status: 'Sprint Backlog', hitl: true, delegate: { ok: false } },
    ] });
    assert.deepStrictEqual(r.targets, [7]);
    assert.match(r.happens, /develop 宛ての PR/);
});

test('forYouModel: 子の delegate は humanWait から重ね、外せない子は EPIC のゴーサインに入れない', () => {
    const hw = BOARD.humanWait.map((h) => (h.issue === 2090 ? { issue: 2090, delegate: { ok: false, code: 'no-ai-phase' } } : h));
    const m = forYouModel(Object.assign({}, BOARD, { humanWait: hw }), { repoUrl: REPO });
    const e = m.sections.flatMap((s) => s.rows).find((w) => w.issue === 1826);
    assert.deepStrictEqual(e.targets, [1830]);
    assert.strictEqual(e.button, 'この EPIC を AI に任せる');
    assert.match(e.happens, /子 1 件（#1830）/);
});

test('linkIssueRefs: #N は別タブで開くリンクにし、ほかはエスケープする', () => {
    const h = linkIssueRefs('PR #2460 と <b>#12</b>', REPO);
    assert.strictEqual(h, 'PR <a class="ilink" href="' + REPO + '/issues/2460" target="_blank" rel="noopener">#2460</a> と &lt;b&gt;'
        + '<a class="ilink" href="' + REPO + '/issues/12" target="_blank" rel="noopener">#12</a>&lt;/b&gt;');
    assert.strictEqual(linkIssueRefs(null, REPO), '');
});

test('HUMAN_ACTION_CLIENT_FNS: モジュールの外を参照せず、ブラウザへ埋め込んで動く', () => {
    const ctx = vm.createContext({});
    vm.runInContext(HUMAN_ACTION_CLIENT_FNS.map(String).join('\n') + '\nthis.out = forYouModel(' + JSON.stringify(BOARD) + ').counts;', ctx);
    assert.strictEqual(ctx.out.total, 9);
});

// ---- EPIC の「いま」（#2475） ----

// 2026-11-26 のボードと同じ形: #2438 は子が自律で進み、#2103 は 🙋 の子が 5 件残る
const EPIC_ITEMS = [
    { issue: 2438, title: 'feat(classroom): grading', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed',
        hitl: true, priority: 'P0', subIssues: { total: 5, completed: 2 } },
    kid(2439, 2438, { status: 'In Progress', aiStatus: 'Implementing', priority: 'P0' }),
    kid(2440, 2438, { status: 'In Progress', aiStatus: 'Self-Reviewing', priority: 'P0', prs: [{ number: 2601, state: 'OPEN', base: 'topic/classroom-grading-2438' }] }),
    kid(2441, 2438, { status: 'Sprint Backlog', priority: 'P0' }),
    { issue: 2103, title: 'EPIC: ことばを予想する AI', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed',
        hitl: true, priority: 'P3', subIssues: { total: 11, completed: 6 } },
    ...[2109, 2110, 2111, 2112, 2113].map((n) => kid(n, 2103, { status: 'Sprint Backlog', kind: 'Issue', hitl: true,
        labels: ['🤖 autopilot', '🙋 HITL'], priority: 'P3' })),
    { issue: 2430, title: 'EPIC: release check', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check',
        hitl: true, priority: 'P1', subIssues: { total: 4, completed: 4 }, prs: [{ number: 2500, state: 'OPEN' }] },
    { issue: 2450, title: 'EPIC: consult', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed',
        hitl: true, priority: 'P2', subIssues: { total: 3, completed: 1 } },
    kid(2457, 2450, { status: 'In Progress', aiStatus: 'Implementing', hitl: true, priority: 'P2' }),
    kid(2458, 2450, { status: 'In Progress', aiStatus: 'Implementing', priority: 'P2' }),
];
const EPIC_BOARD = {
    items: EPIC_ITEMS,
    // 分解済みの EPIC は 🙋 を外せない（tracker）。子は外せる
    humanWait: EPIC_ITEMS.filter((it) => it.hitl).map((it) => ({
        issue: it.issue,
        delegate: it.tracker ? { ok: false, code: 'tracker' } : { ok: true, action: 'release', nextPhase: 'implement' },
    })),
    running: [{ issue: 2439 }],
    monitorQuestions: [{ issue: 2457, status: 'open', questions: [] }],
    epicGroups: [{ epic: 2438, pendingDecisions: 2 }, { epic: 2103, pendingDecisions: 0 }],
};
const allRows = (m) => m.sections.flatMap((s) => s.rows).concat(m.idle);

test('EPIC: #2438（子が自律で進む）は「自律で進行中」で人間の番ではない欄に入り、数えない', () => {
    const m = forYouModel(EPIC_BOARD, { repoUrl: REPO });
    const e = m.idle.find((w) => w.issue === 2438);
    assert.ok(e, '人間の番ではない欄にある');
    assert.strictEqual(e.epicPhase, 'autonomous');
    assert.strictEqual(e.button, null);
    assert.match(e.state, /AI が進めています（2\/5 済み・topic に自動でマージ）。人間の番は最後の確認だけ/);
    assert.match(e.state, /決定待ち 2 件（最後にまとめて確認）/);
    assert.ok(!m.sections.some((s) => s.rows.some((w) => w.issue === 2438)));
});

test('EPIC: #2103（🙋 の子が 5 件）は「任せる前」で「この EPIC を AI に任せる」。子の行は重ねない', () => {
    const m = forYouModel(EPIC_BOARD, { repoUrl: REPO });
    const e = m.sections.find((s) => s.kind === 'go').rows.find((w) => w.issue === 2103);
    assert.strictEqual(e.epicPhase, 'before-delegate');
    assert.strictEqual(e.button, 'この EPIC を AI に任せる');
    assert.strictEqual(e.act, 'delegate');
    assert.deepStrictEqual(e.targets, [2109, 2110, 2111, 2112, 2113]);
    assert.match(e.state, /子 5 件があなたの返事待ち（6\/11 済み）。任せると最後の確認まで AI が進めます/);
    assert.ok(!allRows(m).some((w) => w.issue >= 2109 && w.issue <= 2113));
});

test('EPIC: 「この EPIC を AI に任せる」で子 5 件の 🙋 を外す（POST は deps で差し替え）。失敗しても残りは送る', async () => {
    const e = forYouModel(EPIC_BOARD, { repoUrl: REPO }).sections.flatMap((s) => s.rows).find((w) => w.issue === 2103);
    const sent = [];
    const res = await delegateTargets(e.targets, async (n) => {
        sent.push(n);
        if (n === 2111) throw new Error('boom');
        return { ok: true, nextPhase: 'implement' };
    });
    assert.deepStrictEqual(sent, [2109, 2110, 2111, 2112, 2113]);
    assert.deepStrictEqual(res.ok, [2109, 2110, 2112, 2113]);
    assert.deepStrictEqual(res.failed, [{ issue: 2111, error: 'boom' }]);
    assert.strictEqual(res.nextPhase, 'implement');
});

test('delegateTargets: 「いまはできない」の断り（応答の notNow）で任せられなかった子には notNow を付ける（#3026）', async () => {
    const res = await delegateTargets([1, 2, 3], async (n) => {
        if (n === 1) { const e = new Error('#1 は処理中です'); e.status = 409; e.body = { error: 'busy', notNow: true }; throw e; }
        if (n === 2) { const e = new Error('no 🙋'); e.status = 409; e.body = { code: 'not-human-wait' }; throw e; }
        return { ok: true };
    });
    assert.deepStrictEqual(res.failed, [{ issue: 1, error: '#1 は処理中です', notNow: true }, { issue: 2, error: 'no 🙋' }]);
});

test('EPIC: Release Check は「最後の確認」で「確認ページを開く」（いまは確認の結果を書くダイアログ）', () => {
    const m = forYouModel(EPIC_BOARD, { repoUrl: REPO });
    const e = m.sections.find((s) => s.kind === 'check').rows.find((w) => w.issue === 2430);
    assert.strictEqual(e.epicPhase, 'final-check');
    assert.strictEqual(e.button, '確認ページを開く');
    assert.strictEqual(e.act, 'release');
    assert.match(e.state, /子は全部 topic に入りました（4\/4 済み）。確認ページで答えてください/);
});

test('EPIC: 子で方針が分かれたら「途中の相談」で、子の質問を開く「答える」', () => {
    const m = forYouModel(EPIC_BOARD, { repoUrl: REPO });
    const e = allRows(m).find((w) => w.issue === 2450);
    assert.strictEqual(e.epicPhase, 'consult');
    assert.deepStrictEqual([e.kind, e.button, e.act, e.targets], ['answer', '答える', 'answer', [2457]]);
    assert.match(e.state, /#2457 で方針が分かれました。選んでください/);
});

test('EPIC: 子が Blocked なら「途中の相談」で止まった理由を確かめる', () => {
    const r = humanAction(EPIC_ITEMS[EPIC_ITEMS.length - 3], {
        kids: [{ issue: 2457, status: 'Blocked', hitl: true, parent: { number: 2450 } }], repoUrl: REPO,
    });
    assert.deepStrictEqual([r.epicPhase, r.kind, r.act, r.url], ['consult', 'check', 'open', REPO + '/issues/2457']);
    assert.match(r.state, /#2457 が止まりました/);
});

test('HUMAN_ACTION_CLIENT_FNS: delegateTargets も埋め込んで動く', async () => {
    const ctx = vm.createContext({});
    vm.runInContext(HUMAN_ACTION_CLIENT_FNS.map(String).join('\n')
        + '\nthis.p = delegateTargets([1, 2], async (n) => ({ nextPhase: "x" + n }));', ctx);
    const res = await ctx.p;
    assert.deepStrictEqual([res.ok.length, res.nextPhase], [2, 'x1']);
});

test('EPIC: 🧭 が付いていても Backlog で子 0 件なら分解。残りが人間の作業だけなら「AI が進めています」と言わない', () => {
    const a = (it, ctx) => humanAction(Object.assign({ issue: 1, hitl: true, kind: 'EPIC', tracker: true }, it), Object.assign({ repoUrl: REPO }, ctx));
    assert.strictEqual(a({ status: 'Backlog', subIssues: { total: 0, completed: 0 } }).kind, 'decompose');
    const r = a({ status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 17, completed: 16 } },
        { kids: [{ issue: 2211, status: 'Backlog', kind: 'Issue', hitl: true }] });
    assert.strictEqual(r.epicPhase, 'autonomous');
    assert.match(r.state, /残りは人間の作業 #2211 だけ/);
    assert.doesNotMatch(r.state, /AI が進めています/);
});

test('EPIC: 🙋 の無い子（topic への自動マージ待ちの Review など）は途中の相談にせず、自律で進行中のまま', () => {
    const r = humanAction(EPIC_ITEMS[0], {
        kids: [
            { issue: 2439, status: 'Review', aiStatus: null, prs: [{ number: 2600, state: 'OPEN' }], parent: { number: 2438 } },
            { issue: 2440, status: 'DoD', parent: { number: 2438 } },
        ],
        repoUrl: REPO,
    });
    assert.strictEqual(r.epicPhase, 'autonomous');
    assert.strictEqual(r.kind, 'idle');
});

test('humanAction: Review / DoD の PR がコンフリクトしていれば、先に AI に解消してもらう（#2524）', () => {
    const a = (it, ctx) => humanAction(Object.assign({ issue: 2474, hitl: true }, it), Object.assign({ repoUrl: REPO }, ctx));
    const conflict = [{ number: 2482, state: 'OPEN', mergeable: 'CONFLICTING' }];
    for (const status of ['Review', 'DoD']) {
        const r = a({ status, prs: conflict });
        assert.deepStrictEqual([r.kind, r.button, r.act, r.targets], ['check', 'コンフリクトを解消してもらう', 'resolve', [2474]]);
        assert.strictEqual(r.state, 'PR #2482 が base とコンフリクトしている');
        assert.match(r.happens, /base を取り込んでコンフリクトを解消し、push する。🙋 と Status はそのまま/);
        assert.match(r.happens, status === 'Review' ? /済んだらレビューへ/ : /済んだら動作の確認（DoD）へ/);
    }
    // 🙋 が付いていて OPEN の PR を持つほかの状態でも同じ
    const blocked = a({ status: 'Blocked', prs: conflict });
    assert.strictEqual(blocked.act, 'resolve');
    assert.match(blocked.happens, /済んだらいまの作業へ/);
    // worker が走っていればコンフリクトの扱いにしない（AI の番）
    assert.strictEqual(a({ status: 'Review', prs: conflict }, { running: [2474] }).kind, 'idle');
    // コンフリクトが無い・まだ分からない・閉じた PR ならいままでどおり「PR を見る」
    for (const prs of [[{ number: 2482, state: 'OPEN', mergeable: 'MERGEABLE' }], [{ number: 2482, state: 'OPEN' }],
        [{ number: 2482, state: 'CLOSED', mergeable: 'CONFLICTING' }]]) {
        const r = a({ status: 'Review', prs });
        assert.deepStrictEqual([r.button, r.act], [prs[0].state === 'OPEN' ? 'PR を見る' : 'Issue を見る', 'open']);
    }
});

test('EPIC: 途中の相談の子の PR がコンフリクトしていれば、EPIC の行も「コンフリクトを解消してもらう」（#2524）', () => {
    const r = humanAction(EPIC_ITEMS[EPIC_ITEMS.length - 3], {
        kids: [{ issue: 2457, status: 'Review', hitl: true, parent: { number: 2450 },
            prs: [{ number: 2470, state: 'OPEN', mergeable: 'CONFLICTING' }] }],
        repoUrl: REPO,
    });
    assert.deepStrictEqual([r.epicPhase, r.kind, r.button, r.act, r.targets], ['consult', 'check', 'コンフリクトを解消してもらう', 'resolve', [2457]]);
    assert.match(r.state, /#2457: PR #2470 が base とコンフリクトしている/);
    // 子の worker が走っていれば相談にしない
    const r2 = humanAction(EPIC_ITEMS[EPIC_ITEMS.length - 3], {
        kids: [{ issue: 2457, status: 'Review', hitl: true, parent: { number: 2450 },
            prs: [{ number: 2470, state: 'OPEN', mergeable: 'CONFLICTING' }] }],
        running: [2457], repoUrl: REPO,
    });
    assert.notStrictEqual(r2.act, 'resolve');
});

test('EPIC: 確認ページのある Release Check の行は［確かめる］だけ。答えは画面の中から 1 回で届く（#6076）', () => {
    const epic = { issue: 1731, kind: 'EPIC', tracker: true, status: 'In Progress', hitl: true, releasePageUrl: 'https://claude.ai/artifact/x',
        aiStatus: 'Release Check', subIssues: { total: 2, completed: 2 }, prs: [{ number: 2206, state: 'OPEN' }] };
    const r = humanAction(epic, { repoUrl: REPO });
    assert.deepStrictEqual([r.button, r.act, r.secondary], ['確かめる', 'review', undefined]);
    assert.match(r.happens, /答えを送る/);
    assert.doesNotMatch(r.happens + r.state, /claude\.ai の確認ページで送る/);
});

test('EPIC: 最後の確認で topic → develop の PR がコンフリクトしていれば、確かめる前に解消してもらう（#2536）', () => {
    const conflict = [{ number: 2206, state: 'OPEN', mergeable: 'CONFLICTING' }];
    const epic = (extra) => Object.assign({ issue: 1731, kind: 'EPIC', tracker: true, status: 'In Progress', hitl: true,
        subIssues: { total: 2, completed: 2 }, prs: conflict }, extra);
    const rows = [
        epic({ aiStatus: 'Release Check', releasePageUrl: 'https://claude.ai/artifact/x' }),
        epic({ aiStatus: 'Release Check' }),
        epic({ aiStatus: 'Release Check', releaseMerge: { pr: 2206, round: 1 } }),
        epic({ aiStatus: 'EPIC Decomposed' }),
    ];
    for (const it of rows) {
        const r = humanAction(it, { repoUrl: REPO });
        assert.deepStrictEqual([r.epicPhase, r.kind, r.button, r.act, r.targets],
            ['final-check', 'check', 'コンフリクトを解消してもらう', 'resolve', [1731]]);
        assert.strictEqual(r.url, REPO + '/pull/2206');
        assert.match(r.state, /PR #2206 が develop とコンフリクトしている/);
        assert.match(r.happens, /develop を topic ブランチに取り込む PR を作り/);
    }
    // コンフリクトが無ければ、いままでどおり確認
    const ok = [{ number: 2206, state: 'OPEN', mergeable: 'MERGEABLE' }];
    assert.strictEqual(humanAction(epic({ aiStatus: 'Release Check', prs: ok, releasePageUrl: 'u' }), { repoUrl: REPO }).button, '確かめる');
    assert.strictEqual(humanAction(epic({ aiStatus: 'EPIC Decomposed', prs: ok }), { repoUrl: REPO }).button, 'プレビューで確かめる');
    // 自律で進んでいる途中（子が残っている）は AI の番なので、人間のボタンにしない
    const auto = humanAction(epic({ aiStatus: 'EPIC Decomposed', subIssues: { total: 3, completed: 2 } }),
        { kids: [kid(9, 1731, { status: 'In Progress', aiStatus: 'Implementing' })], repoUrl: REPO });
    assert.deepStrictEqual([auto.epicPhase, auto.kind], ['autonomous', 'idle']);
    // 取り込みが走っていれば（EPIC の番号で running）AI が作業中
    assert.strictEqual(humanAction(rows[0], { running: [1731], repoUrl: REPO }).kind, 'idle');
});

// ---- 質問を隠さない（#2565）: bin/autopilot-ask で書いた質問がある Issue は、ゴーサインではなく「答える」 ----
const { inboxModel } = require('../src/monitor-inbox');

// 2026-11-28 の #1731（リリース確認）と、その子 #2552・#2555（Sprint Backlog + 🙋・本文に案があるだけだった）
const ASK_ITEMS = [
    { issue: 1731, title: 'EPIC: 日本語モード', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true,
        priority: 'P1', subIssues: { total: 48, completed: 46 }, prs: [{ number: 2206, state: 'OPEN' }] },
    kid(2552, 1731, { status: 'Sprint Backlog', hitl: true, priority: 'P2' }),
    kid(2555, 1731, { status: 'Sprint Backlog', hitl: true, priority: 'P2' }),
    { issue: 2600, title: 'single', status: 'Sprint Backlog', hitl: true },
];
const askBoard = (asked) => ({
    items: ASK_ITEMS,
    humanWait: ASK_ITEMS.filter((it) => it.hitl).map((it) => ({
        issue: it.issue, waitReason: it.kind === 'EPIC' ? 'release' : 'go',
        delegate: it.tracker ? { ok: true, action: 'release-check', nextPhase: 'release-check' } : { ok: true, action: 'release', nextPhase: 'implement' },
    })),
    running: [],
    monitorQuestions: asked.map((n) => ({ issue: n, status: 'open', round: 1, questions: [{ id: 'q1', text: 'どちら', options: [{ key: 'a', label: 'A' }] }] })),
});

test('質問のある Sprint Backlog + 🙋 の Issue は、ゴーサインではなく「答える」', () => {
    const it = { issue: 2600, status: 'Sprint Backlog', hitl: true, delegate: { ok: true } };
    assert.strictEqual(humanAction(it, {}).kind, 'go');
    const a = humanAction(it, { questions: [2600] });
    assert.deepStrictEqual([a.kind, a.button, a.act], ['answer', '答える', 'answer']);
    // 待ち（⏳）・リリース後（🚀）でも、開いている質問があれば答える番
    assert.strictEqual(humanAction(Object.assign({}, it, { labels: ['⏳ waiting'] }), { questions: [2600] }).kind, 'answer');
    assert.strictEqual(humanAction(Object.assign({}, it, { status: 'Blocked' }), { questions: [2600] }).kind, 'answer');
    // ボードでも: ゴーサインの欄に出ず、「答えが要る」の欄に出る
    const m = forYouModel(askBoard([2600]), { repoUrl: REPO });
    assert.ok(!allRows(m).some((w) => w.issue === 2600));
    assert.deepStrictEqual(inboxModel(askBoard([2600]), null).questions.map((q) => q.issue), [2600]);
});

test('リリース確認の段階の EPIC の子に質問があると、「作業机」に出る（リリース確認のボタンも残る）', () => {
    const board = askBoard([2552, 2555]);
    const inbox = inboxModel(board, null);
    assert.deepStrictEqual(inbox.questions.map((q) => q.issue), [2552, 2555]);
    assert.ok(!inbox.waits.some((w) => w.issue === 2552 || w.issue === 2555), '人間待ち（ゴーサイン）に重ねない');
    const m = forYouModel(board, { repoUrl: REPO });
    const e = allRows(m).find((w) => w.issue === 1731);
    assert.deepStrictEqual([e.epicPhase, e.kind, e.button], ['final-check', 'check', '確認ページを開く']);
    assert.match(e.state, /子 #2552・#2555 に答え待ちの質問があります（その行で答えてください）/);
    assert.ok(!allRows(m).some((w) => w.issue === 2552 || w.issue === 2555));
});

test('自律で進行中・任せる前の EPIC でも、質問のある子はゴーサインにまとめず、相談として出す', () => {
    const epic = { issue: 10, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 3, completed: 1 } };
    const kids = [
        { issue: 11, status: 'Sprint Backlog', hitl: true, parent: { number: 10 } },
        { issue: 12, status: 'Sprint Backlog', hitl: true, parent: { number: 10 } },
    ];
    const a = humanAction(epic, { kids, questions: [12] });
    assert.deepStrictEqual([a.epicPhase, a.kind, a.targets], ['before-delegate', 'go', [11]]);
    // 任せる前の行でも、質問のある子を一文で指す（子の質問は「答えが要る」の欄に出る）
    assert.match(a.state, /^子 #12 に答え待ちの質問があります（その行で答えてください）。/);
    const b = humanAction(epic, { kids: [kids[1]], questions: [12] });
    assert.deepStrictEqual([b.epicPhase, b.kind, b.act, b.targets], ['consult', 'answer', 'answer', [12]]);
});

test('forYouModel: 行に開いている PR の番号を持たせる（探す欄で PR の番号から引ける・#2601）', () => {
    const m = forYouModel({ items: [
        { issue: 2512, title: 'redirect', status: 'Review', hitl: true, prs: [{ number: 2513, state: 'OPEN', branch: 'topic/autopilot-2512' }, { number: 2500, state: 'CLOSED' }] },
    ] }, { repoUrl: 'https://github.com/smalruby/smalruby3-editor' });
    const row = m.sections.reduce((a, s) => a.concat(s.rows), []).concat(m.idle).find((w) => w.issue === 2512);
    assert.deepStrictEqual(row.prs, [{ number: 2513, state: 'OPEN', branch: 'topic/autopilot-2512' }]);
});

test('EPIC: 分解案の確認待ち（In Progress / Decomposing + 🙋・#2768）は「人間の番」のゴーサインで「分解案で進める」', () => {
    // #2730 の形: 🧭 tracker（Kind=EPIC）でも、Decomposing なら分解済みと見ない
    const epic = { issue: 2730, title: 'EPIC: P0', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Decomposing', hitl: true,
        priority: 'P0', url: REPO + '/issues/2730', subIssues: { total: 0, completed: 0 } };
    const a = humanAction(Object.assign({}, epic, { delegate: { ok: true, action: 'release', nextPhase: 'decompose' } }), { repoUrl: REPO });
    assert.strictEqual(a.kind, 'go');
    assert.strictEqual(a.button, '分解案で進める');
    assert.strictEqual(a.act, 'delegate');
    assert.deepStrictEqual(a.targets, [2730]);
    assert.strictEqual(a.proposalUrl, REPO + '/issues/2730');
    assert.strictEqual(a.epicPhase, undefined);
    // 作業机では「ゴーサインを出す」の欄に出し、P0 なので先頭に来る。「人間の番ではない」に入れない
    const fy = forYouModel({ items: [epic, { issue: 2048, title: 'x', status: 'Sprint Backlog', hitl: true, priority: 'P2' }],
        humanWait: [{ issue: 2730, delegate: { ok: true, action: 'release', nextPhase: 'decompose' } },
            { issue: 2048, delegate: { ok: true, action: 'release', nextPhase: 'implement' } }] }, { repoUrl: REPO });
    const go = fy.sections.find((s) => s.kind === 'go');
    assert.deepStrictEqual(go.rows.map((w) => w.issue), [2730, 2048]);
    assert.deepStrictEqual(fy.idle.map((w) => w.issue), []);
    assert.strictEqual(fy.counts.go, 2);
    // 🙋 を外せないときは押しても失敗するので、Issue（分解案）を開く
    const no = humanAction(Object.assign({}, epic, { delegate: { ok: false, code: 'tracker' } }), { repoUrl: REPO });
    assert.strictEqual(no.act, 'open');
    assert.strictEqual(no.url, REPO + '/issues/2730');
    // 🙋 が無い Decomposing（AI が分解中）は人間の番ではない
    assert.strictEqual(humanAction(Object.assign({}, epic, { hitl: false }), { repoUrl: REPO, running: [2730] }).kind, 'idle');
    // decompose が error で止まった（Blocked / Decomposing / 🙋）ものは分解案の確認ではない。「分解案で進める」を出さない
    // 🧭 tracker に見えても子が 0 件なら「自律で進行中」にせず、止まった理由を見る行にする
    const blocked = humanAction(Object.assign({}, epic, { status: 'Blocked',
        delegate: { ok: true, action: 'release', nextPhase: 'decompose' } }), { repoUrl: REPO });
    assert.strictEqual(blocked.kind, 'check');
    assert.strictEqual(blocked.button, 'Issue を見る');
    assert.strictEqual(blocked.proposalUrl, undefined);
    assert.strictEqual(blocked.epicPhase, undefined);
});

// 作業机が出す「任せる」系の操作（act: 'delegate'）は、必ず daemon の planDelegate が受ける（#2862）。
// Status × AI Status × Kind × 🙋 × 🧭 を並べ、GET /board と同じ形（items + humanWait）から作業机を作って確かめる
test('forYouModel: every delegate row targets an item that planDelegate accepts', () => {
    const { planDelegate, humanWaitRows } = require('../src/phases');
    const statuses = ['New Item', 'Backlog', 'Sprint Backlog', 'In Progress', 'Review', 'DoD', 'Blocked', 'Icebox'];
    const aiStatuses = [null, 'Discussing', 'Triaging', 'Decomposing', 'EPIC Decomposed', 'Awaiting Continuation', 'Release Check'];
    const items = [];
    let n = 1;
    for (const status of statuses) {
        for (const aiStatus of aiStatuses) {
            for (const kind of ['Issue', 'EPIC', 'Task']) {
                for (const hitl of [true, false]) {
                    for (const tracking of [false, true]) {
                        const labels = [].concat(hitl ? ['🙋 HITL'] : [], tracking ? ['🧭 tracking'] : []);
                        items.push({ issue: n, itemId: 'PVTI_' + n, title: 't' + n, status, aiStatus, kind, hitl, labels });
                        n += 1;
                    }
                }
            }
        }
    }
    const board = { items, humanWait: humanWaitRows(items), running: [], monitorQuestions: [], repo: 'smalruby/smalruby3-editor' };
    const model = forYouModel(board, { repoUrl: REPO });
    const rows = model.sections.reduce((a, sec) => a.concat(sec.rows), []).concat(model.idle).concat(model.start);
    const byIssue = {};
    for (const it of items) byIssue[it.issue] = it;
    const delegated = rows.filter((w) => w.act === 'delegate');
    assert.ok(delegated.length > 0);
    // 答えたあとの Backlog の EPIC（🙋 なし）も「分解を始めてもらう」に出る
    const answeredEpic = items.find((it) => it.status === 'Backlog' && it.aiStatus === null && it.kind === 'EPIC' && !it.hitl && !it.labels.length);
    assert.ok(delegated.some((w) => w.targets.indexOf(answeredEpic.issue) >= 0));
    // 🙋 なしの Backlog の Issue も「AI に始めてもらう」に出る（#3167）
    const backlogIssue = items.find((it) => it.status === 'Backlog' && it.aiStatus === null && it.kind === 'Issue' && !it.hitl && !it.labels.length);
    assert.ok(delegated.some((w) => w.targets.indexOf(backlogIssue.issue) >= 0));
    for (const w of delegated) {
        for (const t of w.targets) {
            const p = planDelegate(byIssue[t]);
            assert.equal(p.ok, true, '#' + t + ' ' + JSON.stringify(byIssue[t]) + ' -> ' + p.code);
        }
    }
});

test('humanAction: follow-up の子が付いた Kind=Issue の Review は、分解済みの EPIC と見なさず「確かめる」（#2900 の取りちがえ）', () => {
    // レビューの follow-up（#2911）が sub-issue として付いた Issue。子があるだけで「AI が進めています」（idle）にしない
    const it = { issue: 2900, kind: 'Issue', status: 'Review', hitl: true, labels: ['🤖 autopilot', '🙋 HITL'],
        subIssues: { total: 1, completed: 0 }, prs: [{ number: 2907, state: 'OPEN' }] };
    const r = humanAction(it, { repoUrl: REPO, kids: [{ issue: 2911, status: 'Sprint Backlog', hitl: true, parent: { number: 2900 } }] });
    assert.strictEqual(r.kind, 'check');
    assert.strictEqual(r.epicPhase, undefined);
    assert.match(r.state, /PR #2907 があなたのレビュー待ち/);
    // Kind が空（triage の前）でも同じ。分解済みと見るのは Kind=EPIC か 🧭 tracker だけ
    assert.strictEqual(humanAction(Object.assign({}, it, { kind: null }), { repoUrl: REPO }).kind, 'check');
    // 子を持つ Kind=Issue の Sprint Backlog + 🙋 もゴーサインのまま（子をまとめて任せる行にしない）
    const sb = humanAction(Object.assign({}, it, { status: 'Sprint Backlog', prs: [] }), { repoUrl: REPO });
    assert.deepStrictEqual([sb.kind, sb.button], ['go', '実装を始めてもらう']);
});

test('humanAction: リリース確認の区切りで 🙋 の付いたトラッカーは「続きを始めてもらう」（#4353）', () => {
    const it = { issue: 3820, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Awaiting Continuation', hitl: true,
        labels: ['🧭 tracking', '🙋 HITL'], subIssues: { total: 5, completed: 5 },
        delegate: { ok: true, action: 'release', nextPhase: 'release-check' } };
    const r = humanAction(it, { repoUrl: REPO });
    assert.deepStrictEqual([r.kind, r.button, r.act, r.targets], ['go', '続きを始めてもらう', 'delegate', [3820]]);
    // 🙋 が無い（daemon が続きから再開する）ときは人間の番にしない
    assert.notStrictEqual(humanAction(Object.assign({}, it, { hitl: false, labels: ['🧭 tracking'] }), { repoUrl: REPO }).button, '続きを始めてもらう');
    // 区切りの回数の上限で Blocked になったもの（planDelegate は受けない）は「続きを始めてもらう」にしない
    const blocked = humanAction(Object.assign({}, it, { status: 'Blocked', delegate: { ok: false, code: 'tracker' } }), { repoUrl: REPO });
    assert.notStrictEqual(blocked.button, '続きを始めてもらう');
});

// === 🙋 があっても依存（autopilot-after）が解けていなければ依存待ち（#2970） ===

test('humanAction: 🙋 + 依存が未完了 → 依存待ち（番号つき）/ 依存が解けた → 人間の番', () => {
    const go = { issue: 2881, status: 'Sprint Backlog', hitl: true, delegate: { ok: true } };
    const waiting = humanAction(Object.assign({}, go, { waiting: true, labels: ['⏳ waiting'], waitingOn: [2876, 2877, 2878] }), {});
    assert.strictEqual(waiting.kind, 'idle');
    assert.strictEqual(waiting.state, '⏳ 先に済ませる Issue（#2876・#2877・#2878）を待っている');
    assert.strictEqual(humanAction(go, {}).kind, 'go');
    // 人間の作業（Backlog + 🙋）も同じ
    const hand = { issue: 2884, status: 'Backlog', hitl: true };
    assert.strictEqual(humanAction(Object.assign({}, hand, { waiting: true, waitingOn: [2882, 2883] }), {}).kind, 'idle');
    assert.strictEqual(humanAction(hand, {}).kind, 'hand');
    // 番号が分からない（古い daemon）ときは従来の文
    assert.strictEqual(humanAction(Object.assign({}, go, { waiting: true }), {}).state, '⏳ 先に済ませる Issue（autopilot-after）を待っている');
});

test('forYouModel: 依存待ちの 🙋 の Issue は「するべきこと」に出さない。解けたら出す', () => {
    const items = [
        { issue: 2881, title: 'go', status: 'Sprint Backlog', hitl: true, waiting: true, labels: ['⏳ waiting'], waitingOn: [2876] },
        { issue: 2884, title: 'hand', status: 'Backlog', hitl: true, waiting: true, labels: ['⏳ waiting'], waitingOn: [2882] },
    ];
    const m = forYouModel({ items, repo: 'smalruby/smalruby3-editor' });
    assert.strictEqual(m.counts.total, 0);
    assert.deepStrictEqual(m.idle.map((x) => x.issue).sort(), [2881, 2884]);
    const solved = items.map((it) => Object.assign({}, it, { waiting: false, labels: [], waitingOn: [] }));
    const m2 = forYouModel({ items: solved, repo: 'smalruby/smalruby3-editor' });
    assert.strictEqual(m2.counts.total, 2);
});

test('humanAction: 分解済みの EPIC は、依存待ちの人間の作業の子を「人間の作業」に数えない', () => {
    const epic = { issue: 2870, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true, subIssues: { total: 3, completed: 1 } };
    const kids = [
        kid(2884, 2870, { status: 'Backlog', hitl: true, waiting: true, labels: ['⏳ waiting'] }),
        kid(2885, 2870, { status: 'In Progress', aiStatus: 'Implementing' }),
    ];
    const a = humanAction(epic, { kids });
    assert.strictEqual(a.kind, 'idle');
    assert.ok(!/人間の作業/.test(a.state), a.state);
});

test('humanAction: レビューの 🙋 に古い ⏳ が残っていても、daemon の理由がレビューなら依存待ちにしない（#2970）', () => {
    const it = { issue: 3, status: 'Review', hitl: true, waiting: true, labels: ['⏳ waiting'], waitReason: 'review', prs: [{ number: 30, state: 'OPEN' }] };
    assert.notStrictEqual(humanAction(it, { repoUrl: REPO }).kind, 'idle');
    // 理由が依存待ちなら、ラベルが無くても依存待ち
    assert.strictEqual(humanAction({ issue: 4, status: 'Sprint Backlog', hitl: true, waitReason: 'waiting', waitingOn: [1] }, {}).kind, 'idle');
});

test('humanAction: 入れ子の EPIC の子が人間の番なら、親の EPIC の行は「AI が進めています」と言わずにそれを示す（#3179）', () => {
    // #1931 の形: 子 14/15 済み。残りは入れ子の EPIC #2011 で、Release Check・🙋（確認ページの答え待ち）。topic は無い
    const epic = { issue: 1931, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 15, completed: 14 } };
    const nested = kid(2011, 1931, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true,
        releasePageUrl: 'https://claude.ai/artifact/x', subIssues: { total: 3, completed: 3 } });
    const r = humanAction(epic, { kids: [nested], repoUrl: REPO });
    // 同じ人間の番を 2 回出さない（#2011 の行が「確かめる」に出る）ので、親の行は idle のまま
    assert.deepStrictEqual([r.kind, r.epicPhase], ['idle', 'autonomous']);
    assert.match(r.state, /子は 14\/15 済み/);
    assert.match(r.state, /#2011（入れ子の EPIC）のリリース確認/);
    assert.doesNotMatch(r.state, /AI が進めています/);
    assert.doesNotMatch(r.state, /topic に自動でマージ/);
    // 人間の作業の子と入れ子の EPIC の人間の番だけが残るときも同じ
    const r2 = humanAction(epic, { kids: [nested, kid(2211, 1931, { status: 'Backlog', kind: 'Issue', hitl: true })], repoUrl: REPO });
    assert.match(r2.state, /#2211/);
    assert.match(r2.state, /#2011（入れ子の EPIC）/);
    assert.doesNotMatch(r2.state, /AI が進めています/);
});

test('humanAction: 入れ子の EPIC の子が人間の番でも、AI の子が残っていれば進行中と言い、「人間の番は最後の確認だけ」と言わない（#3179）', () => {
    const epic = { issue: 1931, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 15, completed: 13 } };
    const kids = [
        kid(2011, 1931, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'Release Check', hitl: true }),
        kid(2012, 1931, { status: 'In Progress', aiStatus: 'Implementing', prs: [{ number: 50, state: 'OPEN', base: 'topic/x-1931' }] }),
    ];
    const r = humanAction(epic, { kids, repoUrl: REPO });
    assert.strictEqual(r.kind, 'idle');
    assert.match(r.state, /AI が進めています/);
    assert.match(r.state, /#2011（入れ子の EPIC）/);
    assert.doesNotMatch(r.state, /人間の番は最後の確認だけ/);
});

test('humanAction: 入れ子の EPIC の子が AI の番なら、AI の残りに数える（#3179）', () => {
    const epic = { issue: 1931, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 3, completed: 1 } };
    const kids = [
        kid(2011, 1931, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', subIssues: { total: 2, completed: 0 } }),
        kid(2211, 1931, { status: 'Backlog', kind: 'Issue', hitl: true }),
    ];
    const r = humanAction(epic, { kids, repoUrl: REPO });
    assert.match(r.state, /AI が進めています/);
    assert.doesNotMatch(r.state, /残りは人間の作業/);
});

test('humanAction: topic があると分かるときだけ「topic に自動でマージ」と言う（#3179）', () => {
    const epic = (prs) => ({ issue: 9, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 3, completed: 1 }, prs });
    const work = kid(10, 9, { status: 'In Progress', aiStatus: 'Implementing' });
    assert.doesNotMatch(humanAction(epic([]), { kids: [work], repoUrl: REPO }).state, /topic に自動でマージ/);
    // EPIC の topic → develop の PR がある
    const own = [{ number: 70, state: 'OPEN', branch: 'topic/x-9', base: 'develop' }];
    assert.match(humanAction(epic(own), { kids: [work], repoUrl: REPO }).state, /topic に自動でマージ/);
    // 子の PR が topic 宛て
    const viaKid = kid(11, 9, { status: 'Review', prs: [{ number: 71, state: 'OPEN', base: 'topic/x-9' }] });
    assert.match(humanAction(epic([]), { kids: [viaKid], repoUrl: REPO }).state, /topic に自動でマージ/);
});

test('humanAction: 入れ子の EPIC の人間の番が孫から決まるときも（kidsOf）、親の行で示す（#3179）', () => {
    const epic = { issue: 1931, kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 15, completed: 14 } };
    // 入れ子の EPIC #2011 の子 #3001 がゴーサイン待ち（任せる前）。#2011 の行は「ゴーサイン」になる
    const nested = kid(2011, 1931, { kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed', hitl: true,
        subIssues: { total: 2, completed: 0 } });
    const grandkids = [kid(3001, 2011, { status: 'Sprint Backlog', hitl: true }), kid(3002, 2011, { status: 'Sprint Backlog', hitl: true })];
    const kidsOf = { 1931: [nested], 2011: grandkids };
    assert.strictEqual(humanAction(nested, { kids: grandkids, kidsOf, repoUrl: REPO }).kind, 'go');
    const r = humanAction(epic, { kids: [nested], kidsOf, repoUrl: REPO });
    assert.deepStrictEqual([r.kind, r.epicPhase], ['idle', 'autonomous']);
    assert.match(r.state, /#2011（入れ子の EPIC）の始めてよいかの返事/);
    assert.doesNotMatch(r.state, /AI が進めています/);
});

test('forYouModel: 入れ子の EPIC の孫も渡し、親の EPIC の行が入れ子の EPIC のゴーサインを示す（#3179）', () => {
    const items = [
        { issue: 1931, title: 'EPIC: parent', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed',
            hitl: true, subIssues: { total: 15, completed: 14 } },
        kid(2011, 1931, { title: 'EPIC: nested', kind: 'EPIC', tracker: true, status: 'In Progress', aiStatus: 'EPIC Decomposed',
            hitl: true, subIssues: { total: 1, completed: 0 } }),
        kid(3001, 2011, { status: 'Sprint Backlog', hitl: true }),
    ];
    const humanWait = [{ issue: 1931, delegate: { ok: false, code: 'tracker' } }, { issue: 2011, delegate: { ok: false, code: 'tracker' } },
        { issue: 3001, delegate: { ok: true } }];
    const m = forYouModel({ items, humanWait }, { repoUrl: REPO });
    const rows = allRows(m);
    const nestedRow = rows.find((w) => w.issue === 2011);
    assert.strictEqual(nestedRow.kind, 'go');
    const parentRow = rows.find((w) => w.issue === 1931);
    assert.strictEqual(parentRow.kind, 'idle');
    assert.match(parentRow.state, /#2011（入れ子の EPIC）の始めてよいかの返事/);
    assert.doesNotMatch(parentRow.state, /AI が進めています/);
});

// === Backlog の Issue を「AI に始めてもらう」（Sprint Backlog へ・#3167） ===

test('humanAction: 🙋 なしの Backlog の Issue は「AI に始めてもらう」（start）・🙋 付きは人間の作業のまま', () => {
    const it = { issue: 2986, title: 'feat(classroom): モックアップ', status: 'Backlog', kind: 'Issue', hitl: false, labels: ['🤖 autopilot'] };
    const r = humanAction(it, { repoUrl: REPO });
    assert.deepStrictEqual([r.kind, r.button, r.act, r.targets], ['start', 'AI に始めてもらう', 'delegate', [2986]]);
    assert.match(r.happens, /Sprint Backlog へ動かす/);
    assert.match(r.state, /いまは進めない/);
    // EPIC の子なら topic 宛て
    assert.match(humanAction(Object.assign({}, it, { parent: { number: 1731 } }), { repoUrl: REPO }).happens, /topic 宛て/);
    // 🙋 付き（人間の作業）はこれまでどおり
    const hand = humanAction(Object.assign({}, it, { hitl: true, labels: ['🙋 HITL'] }), { repoUrl: REPO });
    assert.deepStrictEqual([hand.kind, hand.act], ['hand', 'open']);
    // 相談中・🧭・依存待ち・作業中は start にしない
    assert.notStrictEqual(humanAction(Object.assign({}, it, { aiStatus: 'Discussing' }), { repoUrl: REPO }).kind, 'start');
    assert.notStrictEqual(humanAction(Object.assign({}, it, { tracker: true }), { repoUrl: REPO }).kind, 'start');
    assert.strictEqual(humanAction(Object.assign({}, it, { waiting: true, waitingOn: [1] }), { repoUrl: REPO }).kind, 'idle');
    assert.strictEqual(humanAction(it, { repoUrl: REPO, running: [2986] }).kind, 'idle');
});

test('forYouModel: 🙋 なしの Backlog の Issue は、たたんだ「AI に始めてもらえる」（start）に出し、数えない', () => {
    const items = ITEMS.concat([
        { issue: 2986, title: 'feat(classroom)', status: 'Backlog', kind: 'Issue', hitl: false, priority: 'P2' },
        { issue: 2659, title: 'fix(genai)', status: 'Backlog', kind: 'Issue', hitl: false, priority: 'P1' },
        { issue: 2700, title: '相談中', status: 'Backlog', kind: 'Issue', hitl: false, aiStatus: 'Discussing' },
        { issue: 2701, title: '分解前の EPIC', status: 'Backlog', kind: 'EPIC', hitl: false },
    ]);
    const before = forYouModel(BOARD, { repoUrl: REPO });
    const m = forYouModel(Object.assign({}, BOARD, { items }), { repoUrl: REPO });
    assert.deepStrictEqual(m.start.map((w) => w.issue), [2659, 2986]);
    assert.ok(m.start.every((w) => w.kind === 'start' && w.act === 'delegate'));
    // 人間の番（件数）と欄は変わらない
    assert.deepStrictEqual(m.counts, before.counts);
    assert.ok(m.sections.every((s) => s.kind !== 'start'));
    assert.ok(m.idle.every((w) => w.issue !== 2986));
    // 🙋 付きの Backlog の Issue（#2010）は人間の作業の欄のまま
    assert.ok(m.sections.find((s) => s.kind === 'hand').rows.some((w) => w.issue === 2010));
    // 古い形（start なし）でも読める
    assert.deepStrictEqual(before.start, []);
});

// === Kind=Task の Issue は AI に渡さない（#4642） ===

test('humanAction: Kind=Task は、🙋 付きなら人間の作業、無ければ待っている（AI に始めてもらう・ゴーサインを出さない・#4642）', () => {
    for (const status of ['New Item', 'Backlog', 'Sprint Backlog', 'In Progress', 'Review', 'DoD', 'Blocked']) {
        for (const aiStatus of [null, 'Discussing', 'Awaiting Continuation', 'EPIC Decomposed']) {
            const it = { issue: 9, kind: 'Task', status, aiStatus, hitl: true, labels: ['🙋 HITL'], delegate: { ok: false, code: 'task' } };
            const a = humanAction(it, { repoUrl: REPO });
            assert.strictEqual(a.kind, 'hand', status + ' / ' + aiStatus);
            assert.strictEqual(a.act, 'open');
            assert.match(a.happens, /🙋 を外す/); // ゴーサインの出し方（#4644）
            assert.strictEqual(humanAction({ ...it, hitl: false, labels: [] }, { repoUrl: REPO }).kind, 'idle', status + ' / ' + aiStatus);
        }
    }
    const model = forYouModel({ items: [{ issue: 9, kind: 'Task', status: 'Backlog', title: 't', labels: [] }], humanWait: [] }, { repoUrl: REPO });
    assert.deepStrictEqual(model.start, []);
});

test('humanAction: EPIC の子の Kind=Task は、ゴーサインにも AI の残りにも数えない（#4642）', () => {
    const epic = { issue: 1, kind: 'EPIC', status: 'In Progress', aiStatus: 'EPIC Decomposed', tracker: true, hitl: true,
        labels: ['🧭 tracking'], subIssues: { total: 2, completed: 1 } };
    const task = kid(2, 1, { kind: 'Task', status: 'Sprint Backlog', hitl: true });
    const a = humanAction(epic, { repoUrl: REPO, kids: [task] });
    assert.strictEqual(a.epicPhase, 'autonomous');
    assert.match(a.state, /残りは人間の作業 #2 だけ/);
});

test('inboxModel: 🙋 付きの Kind=Task の札は「人間の作業」（#4642）', () => {
    const items = [{ issue: 9, kind: 'Task', status: 'Sprint Backlog', hitl: true, title: 't' }];
    const m = inboxModel({ items, humanWait: [{ issue: 9, delegate: { ok: false, code: 'task' } }] }, null);
    assert.strictEqual(m.waits[0].tag.tag, 'work');
});

test('inboxModel: 止まった（Blocked）Kind=Task の札も「人間の作業」（humanAction とそろえる・#4642）', () => {
    const it = { issue: 9, kind: 'Task', status: 'Blocked', hitl: true, title: 't' };
    const m = inboxModel({ items: [it], humanWait: [{ issue: 9, delegate: { ok: false, code: 'task' } }] }, null);
    assert.strictEqual(m.waits[0].tag.tag, 'work');
    assert.strictEqual(humanAction(it, { repoUrl: REPO }).kind, 'hand');
});

test('humanAction: 🚀 after-release の Kind=Task は、リリースを待つが「AI が始める」とは言わない（#4642）', () => {
    const it = { issue: 9, kind: 'Task', status: 'Backlog', hitl: true, labels: ['🙋 HITL', '🚀 after-release'] };
    const a = humanAction(it, { repoUrl: REPO });
    assert.strictEqual(a.kind, 'idle');
    assert.doesNotMatch(a.state, /AI が始める/);
    assert.match(humanAction({ ...it, kind: 'Issue' }, { repoUrl: REPO }).state, /AI が始める/);
});

test('Backlog に置いた分解済みの EPIC は「まだ始めていない」。AI が進めているとも、任せるとも出さない', () => {
    const epic = { issue: 80, status: 'Backlog', aiStatus: 'EPIC Decomposed', kind: 'EPIC', hitl: true, tracker: true,
        labels: ['🧭 tracking', '🙋 HITL'], subIssues: { total: 2, completed: 0 } };
    const kids = [kid(81, 80, { status: 'Icebox', kind: 'Issue' }), kid(82, 80, { status: 'Sprint Backlog', kind: 'Issue', hitl: true })];
    const a = humanAction(epic, { kids, running: [], questions: [], repoUrl: REPO });
    assert.strictEqual(a.kind, 'idle');
    assert.match(a.state, /まだ始めていない/);
    const started = humanAction({ ...epic, status: 'In Progress' }, { kids, running: [], questions: [], repoUrl: REPO });
    assert.strictEqual(started.act, 'delegate');
});

test('#6215: 「人間が先に見る」PR が画面を見る前に Review で止まったら、Approve でなく、答えると画面の確認へ進むと書く', () => {
    const it = { issue: 7, status: 'Review', hitl: true, kind: 'Issue', labels: [], prs: [{ number: 9, state: 'OPEN' }], screenSort: { pr: 9, kind: 'human' } };
    const a = humanAction(it, { repoUrl: REPO });
    assert.deepStrictEqual([a.kind, a.act, a.button, a.url, a.beforeLook], ['check', 'open', 'PR を見る', REPO + '/pull/9', true]);
    assert.match(a.state, /^AI が途中で止まった。画面の確認はまだ。/);
    for (const o of [{ screenSort: null }, { screenSort: { pr: 9, kind: 'ai' } }, { screenSort: { pr: 8, kind: 'human' } }, { status: 'DoD' }]) assert.ok(!humanAction({ ...it, ...o }, { repoUrl: REPO }).beforeLook, JSON.stringify(o));
});

test('子が先に付いた、分解の前の EPIC は、分解を始める行になる（#5553）', () => {
    const it = (o) => ({ issue: 5514, title: 'E', kind: 'EPIC', tracker: true, agreed: true, labels: [], status: 'Backlog', aiStatus: null,
        hitl: true, subIssues: { total: 1, completed: 1 }, delegate: { ok: true, action: 'decompose', nextPhase: 'decompose' }, ...o });
    const backlog = humanAction(it(), {});
    assert.deepStrictEqual([backlog.kind, backlog.button, backlog.act], ['decompose', '分解を始めてもらう', 'delegate']);
    const go = humanAction(it({ status: 'Sprint Backlog' }), {});
    assert.deepStrictEqual([go.kind, go.button, go.act], ['go', '分解を始めてもらう', 'delegate']);
    // 🙋 が無ければ AI の番。済んだ子が 1 件あっても「成果物を確かめる番」にしない
    assert.strictEqual(humanAction(it({ status: 'Sprint Backlog', hitl: false }), {}).kind, 'idle');
    // 分解の区切りを、リリース確認の区切りと言わない
    assert.doesNotMatch(humanAction(it({ status: 'In Progress', aiStatus: 'Awaiting Continuation' }), {}).state, /リリース確認/);
    // 🧭 が付いていれば、いままでどおり分解済み
    assert.strictEqual(humanAction(it({ labels: ['🧭 tracking'], hitl: false }), {}).kind, 'idle');
    // 先にある子が済んでいても、設計中の印を「設計の順番待ち」で隠さない
    const designing = { agreed: false, designBlock: 5514, turn: { state: 'designing' } };
    assert.strictEqual(humanAction(it(designing), {}).state, 'AI が設計中');
});
