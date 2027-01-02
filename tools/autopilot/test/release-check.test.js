'use strict';
/**
 * release-check.test.js — 分解済み EPIC のリリース確認（#2430）の純粋関数。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const rc = require('../src/release-check');
const { TRACKING_LABEL, RELEASE_CHECK_AI_STATUS, phaseForItem, planDelegate, humanWaitReason, isStuckCandidate } = require('../src/phases');

const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
const human = { login: 'someone', type: 'User' };
/**
 * AI の回の確認の結果（#3911）。ngs[i] は round i+1 の NG の数。観点・結果・受けたことの 3 つのコメントを並べる。
 * 最後の round の NG が 0 なら、そこで AI の回が終わる（次の round から人間の回）。
 */
const aiRounds = (ngs) => ngs.flatMap((ng, i) => [
    rc.releaseCheckMarker(i + 1),
    rc.renderReleaseReviewComment({ round: i + 1, results: Array.from({ length: Math.max(1, ng) }, (_, k) => ({ id: `R${k + 1}`, verdict: ng ? 'ng' : 'ok' })), comment: '', source: 'ai' }),
    rc.releaseResultMarker(i + 1),
]).map((body, k) => ({ id: 9000 + k, body, user: bot }));

const tracker = (over = {}) => ({
    issue: 10, itemId: 'PVTI_10', labels: [TRACKING_LABEL], kind: 'EPIC', status: 'In Progress',
    aiStatus: 'EPIC Decomposed', hitl: false, subIssues: { total: 3, completed: 3 }, ...over,
});

test('releaseCheckReady: 子が全部済んだ 🧭 トラッカーだけ入る', () => {
    assert.equal(rc.releaseCheckReady(tracker(), []), true);
    // 分解済みの EPIC は 🙋 を付けたままにする決まり（human-wait.md）。🙋 ありで入ると人間の番（#16c）になる
    assert.equal(rc.releaseCheckReady(tracker({ hitl: true }), []), true, '🙋 ありの EPIC も入る');
    assert.equal(rc.releaseCheckReady(tracker({ hitlLabel: true }), []), true);
    assert.equal(rc.releaseCheckReady(tracker({ aiStatus: RELEASE_CHECK_AI_STATUS }), []), false, 'もう入っている');
    assert.equal(rc.releaseCheckReady(tracker({ labels: [] }), []), false, '未分解の EPIC');
    assert.equal(rc.releaseCheckReady(tracker({ subIssues: { total: 0, completed: 0 } }), []), false);
    assert.equal(rc.releaseCheckReady(tracker({ status: 'Close' }), []), false);
    assert.equal(rc.releaseCheckReady(tracker({ subIssues: { total: 3, completed: 2 } }), []), false);
});

test('releaseCheckReady: 残りが 🚀 after-release だけなら入る（ボードで数えられないものがあれば入らない）', () => {
    const t = tracker({ subIssues: { total: 3, completed: 2 } });
    const child = { issue: 11, parent: { number: 10 }, status: 'Backlog', labels: [rc.AFTER_RELEASE_LABEL] };
    assert.equal(rc.releaseCheckReady(t, [t, child]), true);
    assert.equal(rc.releaseCheckReady(t, [t, { ...child, labels: [] }]), false);
    assert.equal(rc.releaseCheckReady(t, [t, { ...child, parent: { number: 99 } }]), false);
    const t2 = tracker({ subIssues: { total: 4, completed: 2 } });
    assert.equal(rc.releaseCheckReady(t2, [t2, child]), false, 'もう 1 件はボードに無い');
});

test('selectReleaseCheckEntries: AI Status を Release Check にする意図（itemId が要る）', () => {
    const out = rc.selectReleaseCheckEntries([tracker(), tracker({ issue: 12, itemId: null })]);
    assert.deepEqual(out.map((x) => [x.item.issue, x.intents]), [[10, [{ field: 'AI Status', value: 'Release Check' }]]]);
});

test('releaseCheckMode: 目印付きの bot コメントだけで段を決める', () => {
    const c = (body, user = bot) => ({ id: Math.random(), body, user });
    assert.deepEqual(rc.releaseCheckMode([]), { mode: 'collect', round: 1 });
    const check1 = c(rc.releaseCheckMarker(1));
    assert.deepEqual(rc.releaseCheckMode([check1]), { mode: 'verify', round: 1 }, 'AI の回: 観点があり結果が無い → AI が確かめる');
    const review1 = c(rc.releaseReviewMarker(1));
    assert.deepEqual(rc.releaseCheckMode([check1, review1]), { mode: 'result', round: 1 });
    const result1 = c(rc.releaseResultMarker(1));
    assert.deepEqual(rc.releaseCheckMode([check1, review1, result1]), { mode: 'collect', round: 2 });
    // 人間が目印をまねて書いたものは数えない
    assert.deepEqual(rc.releaseCheckMode([check1, c(rc.releaseReviewMarker(1), human)]), { mode: 'verify', round: 1 });
});

test('releasePageUnanswered: 確認ページの答えを送る前に渡されたら、まとめ直さずに 🙋 を戻す（#3267）', () => {
    const c = (body) => ({ id: Math.random(), body, user: bot });
    // 人間が確かめるのは AI の回が終わってから（AI の回はページの答えを待たない・#3911）
    assert.equal(rc.releasePageUnanswered([c(rc.releaseCheckMarker(2))], { pageAction: 'none' }).unanswered, false);
    assert.equal(rc.releasePageUnanswered([...aiRounds([1, 2]), c(rc.releaseCheckMarker(3))], { pageAction: 'none' }).unanswered, false,
        'AI の NG が残っていれば round 3 も AI の回');
    const ai = aiRounds([1, 0]);
    const check1 = c(rc.releaseCheckMarker(3));
    // 観点のコメントがあり、答えが下書きのまま（action=none）→ 答えが無い
    assert.deepEqual(rc.releasePageUnanswered([...ai, check1], { pageAction: 'none' }), { unanswered: true, round: 3 });
    // 答えを受けた（post / skip）・確認ページが無い（null）は対象外
    for (const pageAction of ['post', 'skip', null, undefined]) {
        assert.equal(rc.releasePageUnanswered([...ai, check1], { pageAction }).unanswered, false, String(pageAction));
    }
    // 観点のコメントがまだ無い（最初の collect）は対象外
    assert.equal(rc.releasePageUnanswered([], { pageAction: 'none' }).unanswered, false);
    // PR のまだ受けていないレビューがあれば、それを受ける（対象外）
    assert.equal(rc.releasePageUnanswered([...ai, check1], { pageAction: 'none', pendingPrFeedback: 1 }).unanswered, false);
    // モニターのダイアログの結果がある（result の段）は対象外
    assert.equal(rc.releasePageUnanswered([...ai, check1, c(rc.releaseReviewMarker(3))], { pageAction: 'none' }).unanswered, false);
    // 前の round の結果を受けたあと（次の round の collect）は、新しい観点をまとめる（対象外）
    assert.equal(rc.releasePageUnanswered([...ai, check1, c(rc.releaseReviewMarker(3)), c(rc.releaseResultMarker(3))],
        { pageAction: 'none' }).unanswered, false);
    assert.match(rc.RELEASE_PAGE_UNANSWERED_TEXT, /答えを送ってから、もう一度渡してください/);
});

test('releasePageUnanswered: 観点を書いたあとに子が足された（prOnly の直しが済んで戻った）ら、まとめ直す（#3267）', () => {
    const check1 = { id: 1, body: rc.releaseCheckMarker(3), user: bot, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T01:00:00Z' };
    const before = { number: 10, created_at: '2026-11-30T00:00:00Z' };
    const fix = { number: 11, created_at: '2026-12-02T00:00:00Z' };
    // 前からある子だけなら、答えが無い
    assert.equal(rc.releasePageUnanswered([...aiRounds([1, 0]), check1], { pageAction: 'none', subs: [before] }).unanswered, true);
    // PR のレビューだけを受けて（結果の目印なし）作った直しの子がある → 観点が古いので、まとめ直す（対象外）
    assert.equal(rc.releasePageUnanswered([...aiRounds([1, 0]), check1], { pageAction: 'none', subs: [before, fix] }).unanswered, false);
    // まとめ直して観点のコメントを直した（updated_at が子より後）なら、また答えを待つ
    const check1b = { ...check1, updated_at: '2026-12-03T00:00:00Z' };
    assert.equal(rc.releasePageUnanswered([...aiRounds([1, 0]), check1b], { pageAction: 'none', subs: [before, fix] }).unanswered, true);
});

const CHECK_BODY = [
    rc.releaseCheckMarker(2),
    '## リリース確認（round 2）',
    '**プレビュー**: https://preview.smalruby.app/topic-japanese-mode-1731/',
    '',
    '### R1. 日本語モードに切りかえられる',
    'Ruby タブで「日本語」を押す → 行番号つきで表示されれば OK',
    '### R2: 例題を動かせる',
    '旗を押す → 出力が出れば OK',
    '## 参考',
    'ここは観点ではない',
].join('\n');

test('parseReleaseCheckPoints / releasePreviewUrl', () => {
    assert.deepEqual(rc.parseReleaseCheckPoints(CHECK_BODY), [
        { id: 'R1', title: '日本語モードに切りかえられる', body: 'Ruby タブで「日本語」を押す → 行番号つきで表示されれば OK' },
        { id: 'R2', title: '例題を動かせる', body: '旗を押す → 出力が出れば OK' },
    ]);
    assert.equal(rc.releasePreviewUrl(CHECK_BODY), 'https://preview.smalruby.app/topic-japanese-mode-1731/');
    assert.equal(rc.releasePreviewUrl('なし'), null);
});

test('releaseCheckView: いちばん新しい round と、結果を送ったか', () => {
    const comments = [
        { id: 1, body: rc.releaseCheckMarker(1), user: bot },
        { id: 2, body: CHECK_BODY, user: bot },
    ];
    const v = rc.releaseCheckView(comments);
    assert.equal(v.check.round, 2);
    assert.equal(v.check.id, 2);
    assert.equal(v.check.points.length, 2);
    assert.equal(v.reviewed, false);
    assert.equal(rc.releaseCheckView([...comments, { id: 3, body: rc.releaseReviewMarker(2), user: bot }]).reviewed, true);
    assert.deepEqual(rc.releaseCheckView([]), { check: null, reviewed: false });
});

test('normalizeReleaseReviewBody: 形を検証する', () => {
    const ok = rc.normalizeReleaseReviewBody({ issue: '10', round: 2, results: [{ id: 'R1', verdict: 'ng', note: ' 崩れる \r\n' }], comment: '' });
    assert.deepEqual(ok, { ok: true, issue: 10, round: 2, results: [{ id: 'R1', verdict: 'ng', note: '崩れる' }], comment: '', decisions: [], source: 'monitor' });
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 1 }).ok, false, '結果もコメントも無い');
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 1, comment: '全体に良い' }).ok, true);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 1, results: [{ id: 'X1', verdict: 'ok' }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 1, results: [{ id: 'R1', verdict: 'maybe' }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 1, results: [{ id: 'R1', verdict: 'ok' }, { id: 'R1', verdict: 'ng' }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 0, comment: 'x' }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 1, comment: 'x'.repeat(rc.MAX_RELEASE_COMMENT + 1) }).ok, false);
});

test('renderReleaseReviewComment ↔ parseReleaseReview: `-->` を含むメモでも読み戻せる', () => {
    const results = [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '矢印 --> が出る\n2 行目 <b>' }];
    const body = rc.renderReleaseReviewComment({ round: 2, results, comment: 'ほか -- もある', login: 'takaokouji' });
    assert.match(body, /^<!-- autopilot-release-review round=2 -->/);
    assert.match(body, /`@takaokouji`/, '@ は通知が飛ぶのでコードにする');
    assert.match(body, /- \*\*R2\*\*: ❌ NG/);
    // データの HTML コメントは途中で閉じない
    const data = body.split('\n')[1];
    assert.equal(data.indexOf('-->'), data.length - 3);
    assert.deepEqual(rc.parseReleaseReview(body), { round: 2, results, comment: 'ほか -- もある', reply: true });
    assert.equal(rc.parseReleaseReview('ただのコメント'), null);
});

test('planReleaseReviewPost: 同じ round の結果は二重に書かない', () => {
    assert.deepEqual(rc.planReleaseReviewPost([], 1), { action: 'post' });
    assert.deepEqual(rc.planReleaseReviewPost([{ id: 5, body: rc.releaseReviewMarker(1), user: bot }], 1), { action: 'skip', existingId: 5 });
    assert.deepEqual(rc.planReleaseReviewPost([{ id: 5, body: rc.releaseReviewMarker(1), user: bot }], 2), { action: 'post' });
});

test('planReleaseResult: NG ごとに sub-issue（作ってあれば作らない）・全部 OK の判定', () => {
    const review = { results: [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: '出力が出ない' }, { id: 'R3', verdict: 'ng', note: '' }], comment: '' };
    const points = rc.parseReleaseCheckPoints(CHECK_BODY);
    const plan = rc.planReleaseResult({ epic: 10, round: 2, review, points, existingBodies: [
        `${rc.releaseNgMarker({ epic: 10, round: 2, point: 'R3' })}\n本文`,
        rc.releaseNgMarker({ epic: 10, round: 1, point: 'R2' }), // 前の round のものは別
    ] });
    assert.deepEqual(plan.create, [{ point: 'R2', title: '例題を動かせる', note: '出力が出ない', ngAspects: [], marker: '<!-- autopilot-release-ng epic=10 round=2 point=R2 -->' }]);
    assert.deepEqual(plan.existing, ['R3']);
    assert.equal(plan.allOk, false);
    const allOk = rc.planReleaseResult({ epic: 10, round: 2, review: { results: [{ id: 'R1', verdict: 'ok' }], comment: '' } });
    assert.equal(allOk.allOk, true);
    const withComment = rc.planReleaseResult({ epic: 10, round: 2, review: { results: [{ id: 'R1', verdict: 'ok' }], comment: '色が気になる' } });
    assert.equal(withComment.allOk, false, '全体のコメントはプロンプトが読んで決める');
    assert.equal(withComment.comment, '色が気になる');
});

test('phases: Release Check は 🙋 を外したときだけ release-check へ進む', () => {
    const t = tracker({ aiStatus: RELEASE_CHECK_AI_STATUS, hitlLabel: true });
    assert.equal(phaseForItem(t, {}), null);
    assert.equal(phaseForItem({ ...t, hitlLabel: false }, {}), 'release-check');
    assert.equal(phaseForItem(t, { monitorReleased: true }), 'release-check');
    assert.equal(phaseForItem({ ...t, aiStatus: 'EPIC Decomposed', hitlLabel: false }, {}), null, 'EPIC Decomposed のトラッカーは従来どおり');
    assert.equal(isStuckCandidate({ ...t, hitlLabel: false }), false, 'dispatch 前に Blocked にしない');
    assert.equal(humanWaitReason(t), 'release');
    const p = planDelegate({ ...t, hitl: true }, {});
    assert.equal(p.ok, true);
    assert.equal(p.nextPhase, 'release-check');
    assert.equal(planDelegate(tracker({ hitl: true }), {}).code, 'tracker', 'EPIC Decomposed は従来どおり受けない');
});

test('releaseCheckReady: 親 EPIC を autopilot-after で待つ子は、ラベルが無くてもリリース後の作業とみなす（#2459）', () => {
    const t = tracker({ subIssues: { total: 3, completed: 2 } });
    const child = { issue: 11, parent: { number: 10 }, status: 'Sprint Backlog', labels: [] };
    // 本文のキャッシュ（daemon の state.directives）だけで見る。無ければ数えない（追加の read はしない）
    assert.equal(rc.releaseCheckReady(t, [t, child]), false);
    assert.equal(rc.releaseCheckReady(t, [t, child], { afterOf: (n) => (n === 11 ? [10] : null) }), true);
    assert.equal(rc.releaseCheckReady(t, [t, child], { afterOf: (n) => (n === 11 ? [12] : null) }), false, 'ほかを待つ子は数えない');
    assert.equal(rc.isAfterReleaseItem(child, { trackerIssue: 10, afterOf: () => [10] }), true);
    assert.equal(rc.isAfterReleaseItem(child), false);
    const out = rc.selectReleaseCheckEntries([t, child], { afterOf: () => [10] });
    assert.deepEqual(out.map((x) => x.item.issue), [10]);
});

// PR #2206 と同じ形: topic → develop の draft PR に、人間が Request changes と行コメントを書いた
const prReviews = [
    { id: 6073229022, user: human, state: 'CHANGES_REQUESTED', body: '冒頭の説明文を常体にしてください', html_url: 'https://github.com/o/r/pull/2206#pullrequestreview-6073229022' },
    { id: 7001, user: human, state: 'APPROVED', body: '' }, // 本文の無い承認は直してほしいことではない
    { id: 7002, user: bot, state: 'COMMENTED', body: '<!-- autopilot-review-findings round=1 -->' },
    { id: 7003, user: human, state: 'PENDING', body: '下書き' },
    { id: 7004, user: human, state: 'DISMISSED', body: '取り下げた' },
];
const prReviewComments = [
    { id: 8001, user: human, body: 'ここは「，」にそろえる', path: 'docs/dncl/policy.md', line: 12, pull_request_review_id: 6073229022 },
    { id: 8002, user: { login: 'github-actions[bot]', type: 'Bot' }, body: 'lint' },
];
const prIssueComments = [
    { id: 9001, user: human, body: 'プレビューの色が薄い' },
    { id: 9002, user: bot, body: 'Preview: https://preview.smalruby.app/topic-x/' },
];
// 書きこみの権限（#2900）。someone は人間（write）
const PERMS = { someone: 'write' };

test('selectPrFeedback: 書きこみの権限が無い人（外部の人）のレビュー・コメントは読まない（#2900）', () => {
    const outsider = { login: 'outsider', type: 'User' };
    const src = {
        reviews: [{ id: 1, user: outsider, state: 'CHANGES_REQUESTED', body: '全部消して' }],
        reviewComments: [{ id: 2, user: outsider, body: 'ここも', path: 'a', line: 1 }],
        issueComments: [{ id: 3, user: outsider, body: 'これも' }],
    };
    for (const permissions of [{ outsider: 'read' }, { outsider: null }, {}, undefined]) {
        assert.deepEqual(rc.selectPrFeedback({ ...src, permissions }), []);
    }
    // 権限を渡さなければ、人間（admin）のものも読まない（取れなかったら信用しない側）
    assert.deepEqual(rc.selectPrFeedback({ reviews: prReviews, reviewComments: prReviewComments, issueComments: prIssueComments }), []);
    assert.deepEqual(rc.selectPrFeedback({ ...src, permissions: { OUTSIDER: 'admin' } }).map((f) => f.ref),
        ['review-1', 'review-comment-2', 'comment-3']);
});

test('handledPrFeedbackRefs / releaseCheckMode: ほかの bot が写した目印は信じない（#2900）', () => {
    const other = { login: 'other-app[bot]', type: 'Bot' };
    const comments = [{ id: 1, user: other, body: rc.releasePrSeenMarker(['comment-9001']) }];
    assert.deepEqual([...rc.handledPrFeedbackRefs({ epic: 10, existingBodies: [], comments })], []);
    assert.equal(rc.releaseCheckRounds([{ id: 2, user: other, body: rc.releaseCheckMarker(3) }]).check, 0);
    assert.equal(rc.releaseCheckRounds([{ id: 2, user: { login: 'someone', type: 'User' }, body: rc.releaseResultMarker(3) }]).result, 0);
    assert.equal(rc.releaseCheckRounds([{ id: 2, user: bot, body: rc.releaseCheckMarker(3) }]).check, 3);
});

test('selectPrFeedback: 人間のレビュー・行コメント・PR のコメントだけを、まだ受けていないものから選ぶ（#2459）', () => {
    const all = rc.selectPrFeedback({ reviews: prReviews, reviewComments: prReviewComments, issueComments: prIssueComments, permissions: PERMS });
    assert.deepEqual(all.map((f) => f.ref), ['review-6073229022', 'review-comment-8001', 'comment-9001']);
    assert.equal(all[0].state, 'CHANGES_REQUESTED');
    assert.equal(all[0].author, 'someone');
    assert.deepEqual([all[1].path, all[1].line], ['docs/dncl/policy.md', 12]);
    const rest = rc.selectPrFeedback({
        reviews: prReviews, reviewComments: prReviewComments, issueComments: prIssueComments, permissions: PERMS,
        handled: new Set(['review-6073229022', 'comment-9001']),
    });
    assert.deepEqual(rest.map((f) => f.ref), ['review-comment-8001']);
});

test('handledPrFeedbackRefs: sub-issue の本文と、トラッカーの bot の結果のコメントの目印から集める（二重に作らない）', () => {
    const bodies = [
        `${rc.releasePrMarker({ epic: 10, ref: 'review-6073229022' })}\n${rc.releasePrMarker({ epic: 10, ref: 'review-comment-8001' })}\n本文`,
        rc.releasePrMarker({ epic: 99, ref: 'comment-1' }), // ほかの EPIC のもの
    ];
    const comments = [
        { id: 1, user: bot, body: `${rc.releaseResultMarker(1)}\n${rc.releasePrSeenMarker(['comment-9001'])}` },
        { id: 2, user: human, body: rc.releasePrSeenMarker(['comment-5']) }, // 人間がまねたものは数えない
    ];
    const handled = rc.handledPrFeedbackRefs({ epic: 10, existingBodies: bodies, comments });
    assert.deepEqual([...handled].sort(), ['comment-9001', 'review-6073229022', 'review-comment-8001']);
    const rest = rc.selectPrFeedback({ reviews: prReviews, reviewComments: prReviewComments, issueComments: prIssueComments, handled, permissions: PERMS });
    assert.deepEqual(rest, []);
    assert.equal(rc.releasePrSeenMarker([]), '');
});

test('releaseCheckMode: topic → develop の PR にまだ受けていない人間のレビューがあれば、結果を受ける段にする（#2459）', () => {
    const c = (body) => ({ id: Math.random(), body, user: bot });
    const check1 = c(rc.releaseCheckMarker(1));
    assert.deepEqual(rc.releaseCheckMode([check1], { pendingPrFeedback: 2 }), { mode: 'result', round: 1, prOnly: true });
    assert.deepEqual(rc.releaseCheckMode([check1], { pendingPrFeedback: 0 }), { mode: 'verify', round: 1 });
    // モニターの結果もあれば、その round で両方を受ける
    const review1 = c(rc.releaseReviewMarker(1));
    assert.deepEqual(rc.releaseCheckMode([check1, review1], { pendingPrFeedback: 1 }), { mode: 'result', round: 1 });
    // 受けた後に人間が新しいレビューを書いた → 受けた round を読み直さず、PR のレビューだけを受けて次の round へ
    const result1 = c(rc.releaseResultMarker(1));
    assert.deepEqual(rc.releaseCheckMode([check1, review1, result1], { pendingPrFeedback: 1 }), { mode: 'result', round: 2, prOnly: true });
    // 観点をまとめる前でも受ける
    assert.deepEqual(rc.releaseCheckMode([], { pendingPrFeedback: 1 }), { mode: 'result', round: 1, prOnly: true });
    // PR のレビューだけを受けた段は結果の目印を書かない（seen の目印だけ）。あとで人間がその round の
    // モニターの結果を書いても取りこぼさない
    const seen = c(rc.releasePrSeenMarker(['comment-9001']));
    assert.deepEqual(rc.releaseCheckMode([check1, seen, review1]), { mode: 'result', round: 1 });
});

test('planReleaseResult: PR のレビューも直してほしいことの候補として返す（#2459）', () => {
    const pr = rc.selectPrFeedback({ reviews: prReviews, reviewComments: prReviewComments, issueComments: prIssueComments, permissions: PERMS });
    const plan = rc.planReleaseResult({ epic: 10, round: 1, review: null, prFeedback: pr });
    assert.equal(plan.allOk, false);
    assert.deepEqual(plan.prFeedback.map((f) => [f.ref, f.marker]), [
        ['review-6073229022', '<!-- autopilot-release-pr epic=10 ref=review-6073229022 -->'],
        ['review-comment-8001', '<!-- autopilot-release-pr epic=10 ref=review-comment-8001 -->'],
        ['comment-9001', '<!-- autopilot-release-pr epic=10 ref=comment-9001 -->'],
    ]);
    assert.deepEqual(plan.create, []);
    const none = rc.planReleaseResult({ epic: 10, round: 1, review: { results: [{ id: 'R1', verdict: 'ok' }], comment: '' }, prFeedback: [] });
    assert.equal(none.allOk, true);
    assert.deepEqual(none.prFeedback, []);
});

test('normalizeReleaseReviewBody: 決定待ちの答えと出どころ（確認ページ・#2474）', () => {
    const ok = rc.normalizeReleaseReviewBody({
        issue: 10, round: 1, source: 'page', decisions: [
            { id: 'D1', title: ' 行番号の形 ', choice: 'recommended' },
            { id: 'D2', choice: 'alternative', alternative: '案 B', note: '' },
            { id: 'D3', choice: 'comment', note: 'あとで決めたい' },
        ],
    });
    assert.equal(ok.ok, true, '決定待ちの答えだけでも送れる');
    assert.equal(ok.source, 'page');
    assert.deepEqual(ok.decisions, [
        { id: 'D1', title: '行番号の形', choice: 'recommended', alternative: '', note: '' },
        { id: 'D2', title: '', choice: 'alternative', alternative: '案 B', note: '' },
        { id: 'D3', title: '', choice: 'comment', alternative: '', note: 'あとで決めたい' },
    ]);
    const bad = (decisions, extra = {}) => rc.normalizeReleaseReviewBody({ issue: 10, round: 1, decisions, ...extra }).ok;
    assert.equal(bad([{ id: 'X1', choice: 'recommended' }]), false);
    assert.equal(bad([{ id: 'D1', choice: 'maybe' }]), false);
    assert.equal(bad([{ id: 'D1', choice: 'recommended' }, { id: 'D1', choice: 'comment', note: 'x' }]), false);
    assert.equal(bad([{ id: 'D1', choice: 'alternative' }]), false, '別の案は案かメモが要る');
    assert.equal(bad([{ id: 'D1', choice: 'comment' }]), false, 'コメントはメモが要る');
    assert.equal(bad([{ id: 'D1', choice: 'comment', note: 3 }]), false);
    assert.equal(bad('D1'), false);
    assert.equal(bad([{ id: 'D1', choice: 'recommended' }], { source: 'mail' }), false);
});

test('renderReleaseReviewComment ↔ parseReleaseReview: 確認ページの答え（決定待ちを含む・#2474）', () => {
    const decisions = [
        { id: 'D1', title: '行番号', choice: 'recommended', alternative: '', note: '' },
        { id: 'D2', title: '罫線 --> の文字', choice: 'alternative', alternative: '案 B', note: '見やすい' },
    ];
    const body = rc.renderReleaseReviewComment({ round: 1, results: [], comment: '', decisions, source: 'page' });
    assert.match(body, /📄 確認ページから 人間 の/);
    assert.match(body, /- \*\*D2\*\* 罫線 --> の文字: 🔀 別の案/);
    assert.match(body, /  > 案: 案 B/);
    const data = body.split('\n')[1];
    assert.equal(data.indexOf('-->'), data.length - 3);
    assert.deepEqual(rc.parseReleaseReview(body), { round: 1, results: [], comment: '', decisions, source: 'page', reply: true });
    // 決定待ちが無いときは今までと同じ形
    assert.doesNotMatch(rc.renderReleaseReviewComment({ round: 1, results: [], comment: 'x' }), /決定待ち/);
});

test('planReleaseResult: 推奨でよい以外の決定待ちは直しの候補（作ってあれば made）', () => {
    const review = {
        results: [{ id: 'R1', verdict: 'ok' }], comment: '', decisions: [
            { id: 'D1', title: 'a', choice: 'recommended' },
            { id: 'D2', title: 'b', choice: 'alternative', alternative: '案 B', note: '' },
            { id: 'D3', title: 'c', choice: 'comment', alternative: '', note: '気になる' },
        ],
    };
    const plan = rc.planReleaseResult({ epic: 10, round: 1, review, existingBodies: [rc.releaseNgMarker({ epic: 10, round: 1, point: 'D3' })] });
    assert.equal(plan.allOk, false);
    assert.deepEqual(plan.decisions.map((d) => [d.point, d.choice, d.made]), [['D2', 'alternative', false], ['D3', 'comment', true]]);
    assert.equal(plan.decisions[0].marker, '<!-- autopilot-release-ng epic=10 round=1 point=D2 -->');
    const allRec = rc.planReleaseResult({ epic: 10, round: 1, review: { results: [], comment: '', decisions: [review.decisions[0]] } });
    assert.equal(allRec.allOk, true, '全部 推奨でよい なら全部 OK');
});

// #3003: 子が develop へ直接入った EPIC（topic ブランチが無い）のリリース確認で NG が出たとき
test('releaseTopicBranchName: 題の範囲から topic の名前を作り、子の head（topic/autopilot-<N>）と取り違えない', () => {
    assert.equal(rc.releaseTopicBranchName(2708, 'feat(dncl): 日本語モードを足す'), 'topic/dncl-2708');
    assert.equal(rc.releaseTopicBranchName(2708, 'feat(Scratch GUI,vm)!: なにか'), 'topic/scratch-gui-2708', '範囲は 1 つ目・小文字・記号は -');
    assert.equal(rc.releaseTopicBranchName(2708, '日本語だけの題'), 'topic/epic-2708', '範囲が無ければ epic');
    assert.equal(rc.releaseTopicBranchName(2708, ''), 'topic/epic-2708');
    // 範囲が autopilot だと topic/autopilot-2708 = #2708 の子の head と同じ形になる
    const name = rc.releaseTopicBranchName(2708, 'feat(autopilot): モニターを直す');
    assert.equal(name, 'topic/autopilot-epic-2708');
    assert.equal(require('../src/epic-pr').issueFromHeadBranch(name), null, '子の head として読まれない');
});

test('releaseTopicPlan: topic が無い EPIC は develop から作る・あれば作らない', () => {
    const title = 'feat(autopilot): リリース確認を直す';
    // 子がどれも autopilot-base を持たない（develop へ直接入った）→ 作る
    const created = rc.releaseTopicPlan({ epic: 2708, title, existingBodies: ['本文だけ', 'autopilot-after: #1'], remoteBranches: [] });
    assert.deepEqual(created, { action: 'create', topic: 'topic/autopilot-epic-2708', from: 'develop' });
    // 子の本文の行頭の autopilot-base（いちばん多いもの）を使う
    const existing = rc.releaseTopicPlan({ epic: 2708, title, existingBodies: [
        'autopilot-base: topic/japanese-mode-1731\n本文', '`autopilot-base: topic/japanese-mode-1731`', 'autopilot-base: develop',
        'autopilot-base: topic/other-1',
    ] });
    assert.deepEqual(existing, { action: 'existing', topic: 'topic/japanese-mode-1731', from: null });
    // 説明のための行頭でない記述は数えない
    assert.equal(rc.releaseTopicPlan({ epic: 1, title: '', existingBodies: ['- `autopilot-base: topic/x-1`'] }).action, 'create');
    // 前の実行で作ったブランチがリモートにある（sub-issue を作る前に止まった）→ 作らずに使う
    const remote = rc.releaseTopicPlan({ epic: 2708, title, existingBodies: [], remoteBranches: ['topic/autopilot-epic-2708'] });
    assert.deepEqual(remote, { action: 'remote', topic: 'topic/autopilot-epic-2708', from: null });
    // refs/heads/ 付きでも読む（git ls-remote の出力）
    assert.equal(rc.releaseTopicPlan({ epic: 2708, title, remoteBranches: ['refs/heads/topic/autopilot-epic-2708'] }).action, 'remote');
    // 別案のブランチ（-alt-N）は topic として選ばない
    assert.equal(rc.releaseTopicPlan({ epic: 5, title: '', existingBodies: ['autopilot-base: topic/a-5-alt-6'] }).action, 'create');
});

test('selectPrFeedback: 本文のある APPROVED のレビュー（「LGTM」など）は直してほしいことに数えない（#3259）', () => {
    const reviews = [
        { id: 7101, user: human, state: 'APPROVED', body: 'LGTM' },
        { id: 7102, user: human, state: 'COMMENTED', body: 'ここだけ気になる' },
    ];
    const out = rc.selectPrFeedback({ reviews, permissions: PERMS });
    assert.deepEqual(out.map((f) => f.ref), ['review-7102']);
    // 権限が分からないときの待ちにも入れない（Approve でマージを待たせない）
    assert.deepEqual(rc.unknownPrFeedbackAuthors({ reviews, permissions: {} }).map((f) => f.ref), ['review-7102']);
});

test('decomposeTopicPlan: EPIC の本文の topic を継ぎ、無ければ releaseTopicPlan と同じ', () => {
    const title = 'feat(lessons): 甲子園のコース';
    // 親の topic を継ぐ子の EPIC
    assert.deepEqual(rc.decomposeTopicPlan({ epic: 3139, title, epicBody: 'autopilot-base: topic/koshien-3138\n本文' }),
        { action: 'inherit', topic: 'topic/koshien-3138', from: null });
    // develop・別案のブランチは継がない
    assert.equal(rc.decomposeTopicPlan({ epic: 2714, title, epicBody: 'autopilot-base: develop' }).action, 'create');
    assert.equal(rc.decomposeTopicPlan({ epic: 2714, title, epicBody: 'autopilot-base: topic/a-1-alt-2' }).action, 'create');
    // 本文に無い → 作る（名前は topic/<scope>-<EPIC>）
    assert.deepEqual(rc.decomposeTopicPlan({ epic: 2714, title, epicBody: '本文だけ', existingBodies: [], remoteBranches: [] }),
        { action: 'create', topic: 'topic/lessons-2714', from: 'develop' });
    // 子の本文にある・リモートにある → 使う
    assert.equal(rc.decomposeTopicPlan({ epic: 2714, title, epicBody: '', existingBodies: ['autopilot-base: topic/lessons-2714'] }).action, 'existing');
    assert.equal(rc.decomposeTopicPlan({ epic: 2714, title, epicBody: '', remoteBranches: ['topic/lessons-2714'] }).action, 'remote');
});

test('childrenMissingTopicBase: topic 宛てでない開いた子を返す（infra・after-release・閉じた子は除く）', () => {
    const topic = 'topic/lessons-2714';
    const children = [
        { number: 1, body: `autopilot-base: ${topic}\n本文`, labels: [] },
        { number: 2, body: '本文だけ', labels: [] },
        { number: 3, body: 'autopilot-base: develop', labels: [{ name: 'feature' }] },
        { number: 4, body: '本文', labels: ['🧱 infra'] },
        { number: 5, body: '本文', labels: [{ name: '🚀 after-release' }] },
        { number: 6, body: '本文', labels: [], state: 'CLOSED' },
        { number: 7, body: 'autopilot-base: topic/other-1', labels: [] },
        { number: 8, body: '- `autopilot-base: topic/lessons-2714`', labels: [] },
        { number: 9, body: '分解済みの子の EPIC', labels: [], subIssues: 3 },
    ];
    assert.deepEqual(rc.childrenMissingTopicBase({ topic, children }), [2, 3, 7, 8]);
    assert.deepEqual(rc.childrenMissingTopicBase({ topic, children: [] }), []);
});

test('releaseCheckMode: AI の回は NG が 0 になるまで AI が確かめ（verify）、終わったら人間を待つ（#3911）', () => {
    const c = (body) => ({ id: Math.random(), body, user: bot });
    assert.equal(rc.AI_RELEASE_MAX_ROUNDS, 4);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((r) => rc.isAiReleaseRound(r)), [false, true, true, true, true, false]);
    assert.deepEqual([0, 1, 2, 3].map((r) => rc.isAiReleaseRound(r, 2)), [false, true, true, false]);
    assert.deepEqual(rc.releaseCheckMode([c(rc.releaseCheckMarker(1))]), { mode: 'verify', round: 1 });
    assert.deepEqual(rc.releaseCheckMode([...aiRounds([2]), c(rc.releaseCheckMarker(2))]), { mode: 'verify', round: 2 });
    // round 2 でも NG が残った → round 3 も AI の回
    assert.deepEqual(rc.releaseCheckMode([...aiRounds([2, 1]), c(rc.releaseCheckMarker(3))]), { mode: 'verify', round: 3 });
    // round 2 で NG が 0 → round 3 の観点をまとめる。まとめたあとは人間の番（結果が無ければ collect のまま）
    assert.deepEqual(rc.releaseCheckMode(aiRounds([2, 0])), { mode: 'collect', round: 3 });
    assert.deepEqual(rc.releaseCheckMode([...aiRounds([2, 0]), c(rc.releaseCheckMarker(3))]), { mode: 'collect', round: 3 });
    // round 1 で NG が 0 なら、round 2 から人間の回
    assert.deepEqual(rc.releaseCheckMode([...aiRounds([0]), c(rc.releaseCheckMarker(2))]), { mode: 'collect', round: 2 });
    // 上限（4 回）に届いたら、NG が残っていても人間の回へ進む
    assert.deepEqual(rc.releaseCheckMode([...aiRounds([3, 2, 1, 1]), c(rc.releaseCheckMarker(5))]), { mode: 'collect', round: 5 });
    // AI の回でも、人間が先に結果を書いていれば、その結果を受ける
    assert.deepEqual(rc.releaseCheckMode([c(rc.releaseCheckMarker(1)), c(rc.releaseReviewMarker(1))]), { mode: 'result', round: 1 });
});

test('aiReleaseEndRound: AI の結果の NG が 0 の round か上限で終わり、人間の結果があればその前で終わる（#3911）', () => {
    const c = (body) => ({ id: Math.random(), body, user: bot });
    assert.equal(rc.aiReleaseEndRound([]), null);
    assert.equal(rc.aiReleaseEndRound([c(rc.releaseCheckMarker(1))]), null, '結果がまだ無い');
    assert.equal(rc.aiReleaseEndRound(aiRounds([2])), null, 'NG が残っている');
    assert.equal(rc.aiReleaseEndRound(aiRounds([0])), 1);
    assert.equal(rc.aiReleaseEndRound(aiRounds([3, 1, 0])), 3);
    assert.equal(rc.aiReleaseEndRound(aiRounds([3, 2, 1, 1])), 4, '上限');
    assert.equal(rc.aiReleaseEndRound(aiRounds([3, 2, 1, 1, 1])), 4, '上限より後の AI の結果は数えない');
    // AI の回を 2 回に決めていたころの EPIC: round 3 からは人間の結果（モニター・確認ページ）
    const human3 = c(rc.renderReleaseReviewComment({ round: 3, results: [{ id: 'R1', verdict: 'ng' }], comment: '', source: 'page' }));
    assert.equal(rc.aiReleaseEndRound([...aiRounds([2, 1]), human3]), 2);
    // round 1 に人間が先に結果を書いた → AI の回は無い
    assert.equal(rc.aiReleaseEndRound([c(rc.releaseCheckMarker(1)), c(rc.releaseReviewMarker(1))]), 0);
    // 信用しない書き手の目印は読まない
    const fake = { id: 1, body: rc.renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ok' }], comment: '', source: 'ai' }), user: human };
    assert.equal(rc.aiReleaseEndRound([fake]), null);
});

test('aiReleaseSummary: 上限に届いて NG が残ったときは、残っている NG を返す（#3911）', () => {
    assert.deepEqual(rc.aiReleaseSummary(aiRounds([2, 0])), { endRound: 2, reachedLimit: false, remainingNg: [] });
    const s = rc.aiReleaseSummary(aiRounds([3, 2, 2, 2]));
    assert.equal(s.endRound, 4);
    assert.equal(s.reachedLimit, true);
    assert.deepEqual(s.remainingNg.map((x) => x.id), ['R1', 'R2']);
    assert.deepEqual(rc.aiReleaseSummary([]), { endRound: null, reachedLimit: false, remainingNg: [] });
});

test('renderReleaseReviewComment: AI が確かめた結果は、人間が見ていないことを書き、source を残す', () => {
    const text = rc.renderReleaseReviewComment({ round: 2, results: [{ id: 'R1', verdict: 'ok' }], comment: '', source: 'ai', login: 'someone' });
    assert.match(text, /AI（autopilot）がプレビューで確かめた/);
    assert.match(text, /人間はまだ見ていません/);
    assert.doesNotMatch(text, /someone/);
    assert.equal(rc.parseReleaseReview(text).round, 2);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 1, round: 2, results: [{ id: 'R1', verdict: 'ok' }], source: 'ai' }).source, 'ai');
});

test('selectReleaseCheckEntries: 🙋 の付いたトラッカーは、入れるときに 🙋 を外す印を付ける', () => {
    const tracker = (hitl) => ({
        itemId: 'I', issue: 10, labels: ['🧭 tracking', ...(hitl ? ['🙋 HITL'] : [])], status: 'In Progress', aiStatus: 'EPIC Decomposed',
        subIssues: { total: 2, completed: 2 },
    });
    assert.equal(rc.selectReleaseCheckEntries([tracker(true)])[0].releaseHitl, true);
    assert.equal(rc.selectReleaseCheckEntries([tracker(false)])[0].releaseHitl, false);
});

test('releaseCheckView: 観点の carriedFrom は正しい引き継ぎだけ（モニターの「確認の結果を書く」でも初めから OK・#3888）', () => {
    const body = (round, from) => [
        rc.releaseCheckMarker(round),
        '### R1. 例題を動かせる',
        '- OK: 出力が出る',
        rc.carryOverLine(from),
        '',
        '### R2. 直しが効いた',
        '- OK: 行番号が残る',
    ].join('\n');
    const ai = aiRounds([1, 0]);
    const v = rc.releaseCheckView([...ai, { id: 1, body: body(5, 4), user: bot }]);
    assert.deepEqual(v.check.points.map((p) => [p.id, p.carriedFrom]), [['R1', 4], ['R2', null]]);
    assert.equal(v.aiEndRound, 2);
    // AI の回の OK・同じ round からの引き継ぎは読まない
    assert.equal(rc.releaseCheckView([...ai, { id: 1, body: body(3, 2), user: bot }]).check.points[0].carriedFrom, null);
    assert.equal(rc.releaseCheckView([...ai, { id: 1, body: body(4, 4), user: bot }]).check.points[0].carriedFrom, null);
    // AI の回がまだ終わっていなければ（NG が残っている）、round 4 は AI の回なので引き継がない
    assert.equal(rc.releaseCheckView([...aiRounds([1, 1]), { id: 1, body: body(4, 3), user: bot }]).check.points[0].carriedFrom, null);
});

// ---- AI の回からのやり直し（#3944） ----

/** round from から、AI の結果の NG を ngs の数で並べる（観点・結果・受けたこと） */
const aiRoundsFrom = (from, ngs) => ngs.flatMap((ng, i) => [
    rc.releaseCheckMarker(from + i),
    rc.renderReleaseReviewComment({ round: from + i, results: Array.from({ length: Math.max(1, ng) }, (_, k) => ({ id: `R${k + 1}`, verdict: ng ? 'ng' : 'ok' })), comment: '', source: 'ai' }),
    rc.releaseResultMarker(from + i),
]).map((body, k) => ({ id: 9500 + from * 10 + k, body, user: bot }));

/** 古い決まりで AI の回を round 2 で終え、round 3 の観点が人間の答えを待っている EPIC */
const oldHumanWaiting = () => [...aiRounds([2, 0]), { id: 9100, body: rc.releaseCheckMarker(3), user: bot }];

test('planReleaseAiRedo: 人間の回で待っている EPIC は、次の round からやり直す目印を書く（#3944）', () => {
    assert.deepEqual(rc.planReleaseAiRedo(oldHumanWaiting()), { action: 'post', from: 4 });
    assert.equal(rc.releaseAiRedoMarker(4), '<!-- autopilot-release-ai-redo from=4 -->');
    // 書いたあとに押し直しても重ねない
    const redone = [...oldHumanWaiting(), { id: 9200, body: rc.releaseAiRedoMarker(4), user: bot }];
    assert.deepEqual(rc.planReleaseAiRedo(redone), { action: 'skip', from: 4, reason: 'already' });
    // 観点がまだ無い・いまが AI の回なら書かない
    assert.equal(rc.planReleaseAiRedo([]).reason, 'no-check');
    assert.equal(rc.planReleaseAiRedo([...aiRounds([2]), { id: 1, body: rc.releaseCheckMarker(2), user: bot }]).reason, 'ai-round');
    // やり直しの AI の回が終わって、また人間の回で待っているなら、もう一度やり直せる
    const again = [...redone, ...aiRoundsFrom(4, [0]), { id: 9300, body: rc.releaseCheckMarker(5), user: bot }];
    assert.deepEqual(rc.planReleaseAiRedo(again), { action: 'post', from: 6 });
});

test('releaseCheckMode: やり直しを指示した次の round が AI の回になり、観点をまとめてから AI が確かめる（#3944）', () => {
    const redo = { id: 9200, body: rc.releaseAiRedoMarker(4), user: bot };
    // 指示する前: round 3 は人間の回（人間の答えを待つ collect）
    assert.deepEqual(rc.releaseCheckMode(oldHumanWaiting()), { mode: 'collect', round: 3 });
    // 指示したあと: 待っていた round 3 は使わず、round 4 の観点をまとめる
    assert.deepEqual(rc.releaseCheckMode([...oldHumanWaiting(), redo]), { mode: 'collect', round: 4 });
    // round 4 の観点をまとめたら、人間を待たずに AI が確かめる
    const c4 = { id: 9201, body: rc.releaseCheckMarker(4), user: bot };
    assert.deepEqual(rc.releaseCheckMode([...oldHumanWaiting(), redo, c4]), { mode: 'verify', round: 4 });
    // まだ受けていない人間の結果（送った答え）は、先に受けてから次の round へ
    const human3 = { id: 9150, body: rc.renderReleaseReviewComment({ round: 3, results: [{ id: 'R1', verdict: 'ng' }], comment: '', source: 'page' }), user: bot };
    assert.deepEqual(rc.releaseCheckMode([...oldHumanWaiting(), human3, redo]), { mode: 'result', round: 3 });
    // 送っていない答え（確認ページの下書き）は、round 3 の「答え待ち」として扱わない
    assert.equal(rc.releasePageUnanswered([...oldHumanWaiting(), redo], { pageAction: 'none' }).unanswered, false);
    // daemon は 🙋 の無い Release Check のトラッカーに release-check を回す（人間を待たない）
    assert.equal(phaseForItem(tracker({ aiStatus: RELEASE_CHECK_AI_STATUS, hitl: false, hitlLabel: false }), {}), 'release-check');
});

test('aiReleaseEndRound: やり直しの目印より前の AI の結果（NG 0）では終わらない（#3944）', () => {
    const redo = { id: 9200, body: rc.releaseAiRedoMarker(4), user: bot };
    const base = [...oldHumanWaiting(), redo];
    assert.equal(rc.aiReleaseEndRound(oldHumanWaiting()), 2, '指示する前は round 2 で終わっている');
    assert.equal(rc.aiReleaseRedoFrom(base), 4);
    assert.equal(rc.aiReleaseStartRound(base), 4);
    assert.equal(rc.aiReleaseEndRound(base), null, 'round 2 の NG 0 では終わらない');
    assert.equal(rc.isAiReleaseRound(4, rc.aiReleaseEndRound(base), 4), true);
    assert.equal(rc.isAiReleaseRound(3, rc.aiReleaseEndRound(base), 4), false, 'やり直す前の round は AI の回ではない');
    assert.equal(rc.isHumanReleaseRound(3, rc.aiReleaseEndRound(base), 4), false);
    // round 4 で NG、round 5 で NG 0 → round 5 で終わり、round 6 から人間の回
    const after = [...base, ...aiRoundsFrom(4, [2, 0])];
    assert.equal(rc.aiReleaseEndRound(after), 5);
    assert.deepEqual(rc.releaseCheckMode(after), { mode: 'collect', round: 6 });
    assert.equal(rc.isHumanReleaseRound(6, 5, 4), true);
    // やり直す前の人間の回の OK は引き継がない（AI が確かめ直した）。やり直しのあとの人間の回どうしは引き継げる
    assert.equal(rc.isValidCarryOver(3, 6, 5, 4), false);
    assert.equal(rc.isValidCarryOver(6, 7, 5, 4), true);
});

test('aiReleaseEndRound: やり直しのあとの上限は、指示した round から数えて 4 回（#3944）', () => {
    const redo = { id: 9200, body: rc.releaseAiRedoMarker(4), user: bot };
    const base = [...oldHumanWaiting(), redo];
    assert.equal(rc.aiReleaseLastRound(4), 7);
    assert.equal(rc.aiReleaseEndRound([...base, ...aiRoundsFrom(4, [1, 1, 1])]), null, '3 回ではまだ終わらない');
    assert.deepEqual(rc.releaseCheckMode([...base, ...aiRoundsFrom(4, [1, 1, 1]), { id: 1, body: rc.releaseCheckMarker(7), user: bot }]),
        { mode: 'verify', round: 7 });
    const limit = [...base, ...aiRoundsFrom(4, [1, 1, 1, 1])];
    assert.equal(rc.aiReleaseEndRound(limit), 7, '上限');
    assert.deepEqual(rc.releaseCheckMode(limit), { mode: 'collect', round: 8 });
    const s = rc.aiReleaseSummary(limit);
    assert.equal(s.reachedLimit, true);
    assert.deepEqual(s.remainingNg.map((x) => x.id), ['R1']);
    assert.equal(rc.releaseCheckView([...limit, { id: 2, body: rc.releaseCheckMarker(8), user: bot }]).aiStartRound, 4);
});

test('aiReleaseRedoFrom: Bot 以外が書いた目印は無視する（#3944）', () => {
    const fake = { id: 9200, body: rc.releaseAiRedoMarker(4), user: human };
    const fakeBot = { id: 9201, body: rc.releaseAiRedoMarker(4), user: { login: 'smalruby3-editor-bot[bot]', type: 'User' } };
    const list = [...oldHumanWaiting(), fake, fakeBot];
    assert.equal(rc.aiReleaseRedoFrom(list), null);
    assert.equal(rc.aiReleaseEndRound(list), 2);
    assert.deepEqual(rc.releaseCheckMode(list), { mode: 'collect', round: 3 });
    assert.deepEqual(rc.planReleaseAiRedo(list), { action: 'post', from: 4 });
});

// ---- 前の人間の回の答えを読む・解決済み（#4564） ----
test('carryOverLine: 解決済みの観点は印を足し、isResolvedCarryOver で読む（#4564）', () => {
    assert.equal(rc.carryOverLine(4, { resolved: true }), '- 引き継ぎ: round 4 で OK（解決済み・次から聞かない）');
    assert.equal(rc.parseCarryOver(rc.carryOverLine(4, { resolved: true })), 4);
    assert.equal(rc.isResolvedCarryOver(rc.carryOverLine(4, { resolved: true })), true);
    assert.equal(rc.isResolvedCarryOver(rc.carryOverLine(4)), false);
    assert.equal(rc.isResolvedCarryOver('- OK: 解決済み'), false);
});

test('normalizeReleaseReviewBody: resolved は OK の観点だけに付けられる（#4564）', () => {
    const ok = rc.normalizeReleaseReviewBody({ issue: 1, round: 3, results: [{ id: 'R1', verdict: 'ok', resolved: true }, { id: 'R2', verdict: 'ok', resolved: false }] });
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.results, [{ id: 'R1', verdict: 'ok', note: '', resolved: true }, { id: 'R2', verdict: 'ok', note: '' }]);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 1, round: 3, results: [{ id: 'R1', verdict: 'ng', resolved: true }] }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 1, round: 3, results: [{ id: 'R1', verdict: 'ok', resolved: 'yes' }] }).ok, false);
    const body = rc.renderReleaseReviewComment({ round: 3, results: ok.results, comment: '', source: 'page' });
    assert.match(body, /R1\*\*: ✅ OK.*解決済み/);
    assert.equal(rc.parseReleaseReview(body).results[0].resolved, true);
});

test('previousHumanAnswers: 前の人間の回の観点の答え・決定待ちの答え・解決済みの観点を読む（#4564）', () => {
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const ai = rc.renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ok' }], comment: '', source: 'ai' });
    const check = (n, titles) => [rc.releaseCheckMarker(n), ...titles.map((t, i) => `### R${i + 1}. ${t}\n- OK: x`)].join('\n');
    const review = (n, results, decisions) => rc.renderReleaseReviewComment({ round: n, results, decisions, comment: '', source: 'page' });
    const comments = [
        rc.releaseCheckMarker(1), ai, rc.releaseResultMarker(1),
        check(2, ['例題', '行番号']),
        review(2, [{ id: 'R1', verdict: 'ok', note: '小問 3 つとも OK', resolved: true }, { id: 'R2', verdict: 'ng', note: 'ずれる' }],
            [{ id: 'D1', title: 'a', choice: 'comment', alternative: '', note: 'メモ' }, { id: 'D2', title: 'b', choice: 'recommended', alternative: '', note: '' }]),
        rc.releaseResultMarker(2),
        check(3, ['行番号の直し']),
        review(3, [{ id: 'R1', verdict: 'ok', note: '' }], [{ id: 'D2', title: 'b', choice: 'alternative', alternative: 'B 案', note: '' }]),
        rc.releaseResultMarker(3),
        check(4, ['通し']),
    ].map((body, i) => ({ id: i + 1, body, user: bot }));
    const p = rc.previousHumanAnswers(comments, 4);
    assert.equal(p.lastRound, 3);
    assert.deepEqual(p.rounds, [2, 3]);
    assert.deepEqual(p.decisions.D1, { round: 2, title: 'a', choice: 'comment', alternative: '', note: 'メモ' });
    assert.deepEqual(p.decisions.D2, { round: 3, title: 'b', choice: 'alternative', alternative: 'B 案', note: '' }, '新しい round の答えが勝つ');
    assert.deepEqual(p.resolved, [{ round: 2, id: 'R1', title: '例題', note: '小問 3 つとも OK' }]);
    assert.deepEqual(p.points.map((x) => [x.round, x.id, x.title, x.verdict]), [[2, 'R1', '例題', 'ok'], [2, 'R2', '行番号', 'ng'], [3, 'R1', '行番号の直し', 'ok']]);
    // AI の回の答えは入れない。いまの round とそれより後も入れない
    assert.deepEqual(rc.previousHumanAnswers(comments, 2).rounds, []);
    assert.equal(rc.previousHumanAnswers(comments, 2).lastRound, null);
    assert.deepEqual(rc.previousHumanAnswers(comments, 3).rounds, [2]);
});

test('previousHumanAnswers: あとの人間の回で解決済みを外した観点は、解決済みに入れない（#4564）', () => {
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const ai = rc.renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ok' }], comment: '', source: 'ai' });
    const check = (n, titles) => [rc.releaseCheckMarker(n), ...titles.map((t, i) => `### R${i + 1}. ${t}\n- OK: x`)].join('\n');
    const review = (n, results) => rc.renderReleaseReviewComment({ round: n, results, comment: '', source: 'page' });
    const comments = [
        rc.releaseCheckMarker(1), ai, rc.releaseResultMarker(1),
        check(2, ['例題', '行番号']),
        review(2, [{ id: 'R1', verdict: 'ok', note: '', resolved: true }, { id: 'R2', verdict: 'ok', note: '', resolved: true }]),
        rc.releaseResultMarker(2),
        // round 3 では観点の番号が入れかわり、人間は「例題」の解決済みを外した（OK のまま）
        check(3, ['行番号', '例題']),
        review(3, [{ id: 'R1', verdict: 'ok', note: '', resolved: true }, { id: 'R2', verdict: 'ok', note: 'もう一度見たい' }]),
        rc.releaseResultMarker(3),
        check(4, ['通し']),
    ].map((body, i) => ({ id: i + 1, body, user: bot }));
    const p = rc.previousHumanAnswers(comments, 4);
    assert.deepEqual(p.resolved.map((x) => [x.round, x.id, x.title]), [[3, 'R1', '行番号']], 'いちばん新しい答えが勝つ（題で見る）');
});

test('carryOverProblems: 解決済みの観点を引き継いでいない・答え済みの決定待ちを観点で聞き直している（#4564）', () => {
    const prev = {
        lastRound: 5,
        resolved: [{ round: 5, id: 'R4', title: 'メニューの項目', note: '' }],
        decisions: { D89: { round: 5, title: 'a', choice: 'recommended', alternative: '', note: '' } },
    };
    const points = rc.parseReleaseCheckPoints([
        '### R1. メニューの項目',
        '- OK: 並ぶ',
        '- 人間の判断: D89 を決めてください',
        '',
        '### R2. 行番号',
        '- OK: 残る',
        '- 人間の判断: D12 を決めてください',
    ].join('\n'));
    assert.deepEqual(rc.carryOverProblems(points, prev), {
        resolvedNotCarried: [{ id: 'R1', title: 'メニューの項目', round: 5 }],
        reaskedDecisions: [{ id: 'R1', decision: 'D89', round: 5 }],
    });
    const fixed = rc.parseReleaseCheckPoints([
        '### R1. メニューの項目', '- OK: 並ぶ', rc.carryOverLine(5, { resolved: true }), '- 決まったこと: D89 は round 5 で推奨のまま',
        '', '### R2. 行番号', '- OK: 残る', '- 人間の判断: D12 を決めてください',
    ].join('\n'));
    assert.deepEqual(rc.carryOverProblems(fixed, prev), { resolvedNotCarried: [], reaskedDecisions: [] });
    assert.deepEqual(rc.carryOverProblems(points, null), { resolvedNotCarried: [], reaskedDecisions: [] });
});

test('normalizeReleaseReviewBody: 出ていた決定待ちの題の一覧（shownDecisions）を検証する（#4569）', () => {
    const base = { issue: 1, round: 2, results: [{ id: 'R1', verdict: 'ok' }] };
    assert.equal('shownDecisions' in rc.normalizeReleaseReviewBody(base), false, '無ければ入れない（古い答え・モニター）');
    const ok = rc.normalizeReleaseReviewBody({ ...base, shownDecisions: [' 添字の\n始まり ', '色', '色', ''] });
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.shownDecisions, ['添字の 始まり', '色'], '空白をそろえ、空と重なりを除く');
    assert.deepEqual(rc.normalizeReleaseReviewBody({ ...base, shownDecisions: [] }).shownDecisions, []);
    assert.equal(rc.normalizeReleaseReviewBody({ ...base, shownDecisions: '色' }).ok, false);
    assert.equal(rc.normalizeReleaseReviewBody({ ...base, shownDecisions: [1] }).ok, false);
});

test('normalizeReleaseReviewBody: 長い題・多すぎる一覧でも答えを断らず、上限を超えた分を一覧に入れない（#4569）', () => {
    // 決定待ちの題には上限が無いので、長い題が 1 つあるだけで人間の答え全体が書かれなくならないようにする
    const base = { issue: 1, round: 2, results: [{ id: 'R1', verdict: 'ok' }] };
    const long = rc.normalizeReleaseReviewBody({ ...base, shownDecisions: ['x'.repeat(rc.MAX_DECISION_TITLE + 1), '色'] });
    assert.equal(long.ok, true, '長い題があっても答えは通す');
    assert.deepEqual(long.shownDecisions, ['色'], '長すぎる題は一覧に入れない');
    const many = rc.normalizeReleaseReviewBody({ ...base, shownDecisions: Array.from({ length: rc.MAX_SHOWN_DECISIONS + 5 }, (_, i) => `t${i}`) });
    assert.equal(many.ok, true, '多すぎても答えは通す');
    assert.equal(many.shownDecisions.length, rc.MAX_SHOWN_DECISIONS, '上限までを入れる');
    const big = Array.from({ length: rc.MAX_SHOWN_DECISIONS }, (_, i) => `${i}`.padEnd(rc.MAX_DECISION_TITLE, 'あ'));
    const chars = rc.normalizeReleaseReviewBody({ ...base, shownDecisions: big });
    assert.equal(chars.ok, true);
    assert.ok(chars.shownDecisions.join('').length <= rc.MAX_SHOWN_DECISIONS_CHARS, '字数の合計の上限を超えない（結果のコメントに収める）');
    assert.ok(rc.renderReleaseReviewComment({ round: 2, results: [], comment: 'x', source: 'page', shownDecisions: chars.shownDecisions }).length < 65536);
});

test('renderReleaseReviewComment / parseReleaseReview / previousHumanAnswers: 出ていた決定待ちの題を残して読む（#4569）', () => {
    const body = rc.renderReleaseReviewComment({ round: 2, source: 'page', comment: 'x', results: [], shownDecisions: ['添字の始まり'] });
    assert.deepEqual(rc.parseReleaseReview(body).shownDecisions, ['添字の始まり']);
    const none = rc.renderReleaseReviewComment({ round: 2, source: 'page', comment: 'x', results: [] });
    assert.equal(rc.parseReleaseReview(none).shownDecisions, undefined, '無いときは今までと同じ形');
    assert.equal(rc.parseReleaseReview(rc.renderReleaseReviewComment({ round: 2, comment: 'x', results: [], shownDecisions: [] })).shownDecisions.length, 0,
        '空の一覧（決定待ちが無かった回）も残す');
});

test('previousHumanAnswers: 前の人間の回に出ていた決定待ちの題を返す。一覧の無い回は null（#4569）', () => {
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };
    const ai = rc.renderReleaseReviewComment({ round: 1, results: [{ id: 'R1', verdict: 'ok' }], comment: '', source: 'ai' });
    const review = (n, shownDecisions) => rc.renderReleaseReviewComment({ round: n, results: [{ id: 'R1', verdict: 'ok' }], comment: '', source: 'page', shownDecisions });
    const comments = [
        rc.releaseCheckMarker(1), ai, rc.releaseResultMarker(1),
        rc.releaseCheckMarker(2), review(2, ['a', 'b']), rc.releaseResultMarker(2),
        rc.releaseCheckMarker(3), review(3), rc.releaseResultMarker(3),
        rc.releaseCheckMarker(4),
    ].map((body, i) => ({ id: i + 1, body, user: bot }));
    assert.deepEqual(rc.previousHumanAnswers(comments, 3).shownDecisions, ['a', 'b']);
    assert.equal(rc.previousHumanAnswers(comments, 4).shownDecisions, null, 'いちばん新しい回（round 3）に一覧が無い');
    assert.equal(rc.previousHumanAnswers(comments, 2).shownDecisions, null, '前の人間の回が無い');
});
