'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
    PHASE_BY_COMMAND,
    phasePromptCommand,
    parseBaseBranch,
    resolveBaseRef,
    baseFollowConflictBody,
    shouldPushAfterFollow,
    parseAfterIssues,
    directivesOnFetchFailure,
    directivesBlockDispatch,
    directiveIssuesToForget,
    unresolvedAfterIssues,
    parseAssigneeDirective,
    resolveOwner,
    DEFAULT_CLAUDE_COMMAND,
    applyResult,
    subIssueSetupIntents,
    hitlDesireFromResult,
    isHitlReleased,
    isGateReleased,
    progressOnMerge,
    mergeProgressionIntents,
    selectMergeCandidates,
    selectClosedToReconcile,
    excludeClosedItems,
    closedRunIntents,
    TERMINAL_STATUSES,
    phaseForItem,
    isActionable,
    isStuckCandidate,
    liveWorkerIssuesFromSessions,
    selectStalledInFlightItems,
    pruneStopRequests,
    stopRequestsAfterRun,
    handOffAiStatusFromIntents,
    classifyInFlightRecovery,
    IN_FLIGHT_WORK_PHASE_BY_AI_STATUS,
    PHASE_BY_AI_STATUS,
    itemOwner,
    ownsItem,
    isAssignee,
    statusRank,
    orderItemsLikeBoard,
    selectActionable,
    evaluate,
    sanitizeForSurface,
    isAuthError,
    botTokenFromOutput,
    BOT_TOKEN_UNAVAILABLE,
    DEFAULT_WATCHDOG,
    HITL_LABEL,
    AUTOPILOT_LABEL,
    TRACKING_LABEL,
    isTrackerItem,
    hasTrackingLabel,
    waitingLabelAction,
    selectHitlAfterWaitItems,
    selectStaleWaitingItems,
    protectedPaths,
    touchedRuleAreas,
    rulePathPatterns,
    scopedRuleFilesFor,
    STICKY_MARKER,
    PR_SYNC_STATUSES,
    READY_STATUSES,
    selectPrSyncCandidates,
    desiredDraft,
    draftAction,
    hitlLabelAction,
    labelActions,
    renderSticky,
    applyIntentsToItem,
    STICKY_MARKERS,
    LEGACY_STICKY_MARKERS,
    isStickyComment,
    selectStickyCommentIds,
    selectMarkedCommentIds,
    selectMarkedComments,
    stickyUpsertPlan,
    rateLimitPlan,
    selectClosedCheckIssues,
    selectBoardItems,
    PR_LINK_MARKER,
    needsPrLinkSticky,
    renderPrLinkSticky,
    TRACKER_STICKY_MARKER,
    needsTrackerSticky,
    renderTrackerSticky,
    dodHandoffMarker,
    isDodHandoffComment,
    hasDodHandoffComment,
    extractPreviewUrl,
    extractDodChecklist,
    needsDodHandoff,
    dodHandoffBody,
    AWAITING_CONTINUATION_STATUS,
    isCheckpointResult,
    continuationFilePath,
    continuationMarker,
    parseContinuationMarker,
    parseContinuationFile,
    DEFAULT_MAX_CHECKPOINT_ITERATIONS,
    checkpointIterationDecision,
    DEFAULT_CHECKPOINT_SOFT_LIMIT_MS,
    shouldSignalCheckpoint,
    CHECKPOINT_SIGNAL_MESSAGE,
    checkpointSignalMessage,
    watchdogFromSettings,
    DEFAULT_RUN_MAX_MS,
    CHECKPOINT_CONTINUATION_COMMENT_MARKER,
    continuationCommentBody,
    isSteadyStateHitlGate,
    REVIEW_FINDING_CATEGORIES,
    parseReviewFindingCategory,
    countReviewFindings,
    renderReviewFindingsSummary,
    REVIEW_FINDING_POLICY,
    addressReviewPolicyFor,
} = require('../src/phases');
const { PROMPT_RE } = require('../src/runner');

test('phaseForItem: New Item -> triage', () => {
    assert.equal(phaseForItem({ status: 'New Item' }), 'triage');
    assert.equal(phaseForItem({}), 'triage'); // status 未設定も New Item 扱い
});

test('phaseForItem: Sprint Backlog -> decompose(EPIC) / implement(Issue)', () => {
    assert.equal(phaseForItem({ status: 'Sprint Backlog', kind: 'EPIC' }), 'decompose');
    assert.equal(phaseForItem({ status: 'Sprint Backlog', kind: 'Issue' }), 'implement');
});

test('phaseForItem: 🙋 ラベルあり or human-driven states -> null', () => {
    assert.equal(phaseForItem({ status: 'Sprint Backlog', kind: 'Issue', hitlLabel: true }), null);
    assert.equal(phaseForItem({ status: 'Review', hitlLabel: true }), null); // 🙋 あり=人間の番
    assert.equal(phaseForItem({ status: 'Backlog' }), null);
    assert.equal(phaseForItem({ status: 'In Progress' }), null);
});

test('phaseForItem: In Progress + Self-Reviewing -> review (auto self-review dispatch)', () => {
    // implement 完了後の状態（#805）: daemon が autopilot-review を自動ディスパッチする
    assert.equal(
        phaseForItem({ status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false }),
        'review',
    );
    // 他の AI Status の In Progress は実行中の run が所有するので null のまま
    assert.equal(phaseForItem({ status: 'In Progress', aiStatus: 'Implementing' }), null);
    // Self-Reviewing でも 🙋 ラベルあり（人間の番）なら review へ渡さない
    assert.equal(
        phaseForItem({ status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: true }),
        null,
    );
});

// #815: Review 解除時は構造化シグナルで分岐せず、必ず address-review へ渡す
// （diff + 全コメントを読んでスキルが分類する）。
test('phaseForItem: Review still 🙋 ラベルあり -> null (human turn)', () => {
    assert.equal(
        phaseForItem({ status: 'Review', hitlLabel: true }, { review: { approved: true } }),
        null,
    );
});

test('phaseForItem: Review released (Issue label removed) -> address-review (#815)', () => {
    // approve だろうが changes-requested だろうが、解除されたら一律 address-review
    assert.equal(
        phaseForItem({ status: 'Review', hitlLabel: false }, { review: { approved: true } }),
        'address-review',
    );
    assert.equal(
        phaseForItem({ status: 'Review', hitlLabel: false }, { review: { changesRequested: true } }),
        'address-review',
    );
});

test('phaseForItem: Review released via PR label only (OR semantics) -> address-review (#815)', () => {
    // Issue の 🙋 ラベルは残っているが、PR の 🙋 ラベルが外れている（人間の解除ジェスチャ）
    const item = { status: 'Review', hitlLabel: true };
    const ctx = { hitlSignals: { issueLabel: true, prLabel: false }, review: { approved: true } };
    assert.equal(phaseForItem(item, ctx), 'address-review');
});

test('phaseForItem: Review with all HITL signals waiting -> null', () => {
    const item = { status: 'Review', hitlLabel: true };
    const ctx = { hitlSignals: { issueLabel: true, prLabel: true }, review: { approved: true } };
    assert.equal(phaseForItem(item, ctx), null);
});

test('phaseForItem: Review released even without review state -> address-review (#815)', () => {
    // 旧実装は review 状態不明だと null（待ち）。新実装は解除されたらスキルに判断を委ねる。
    assert.equal(phaseForItem({ status: 'Review', hitlLabel: false }, {}), 'address-review');
});

test('phaseForItem: Request changes やコメントだけでは開かず、🙋 を外したときだけ address-review', () => {
    // 人間が Request changes を出しても 🙋 が残っていれば待つ（気軽にコメントできるように）
    const item = { status: 'Review', hitlLabel: true };
    const labeled = { hitlSignals: { issueLabel: true, prLabel: true } };
    assert.equal(phaseForItem(item, labeled), null);
    // 旧ゲートの ctx（発言・changesRequested）を渡されても開かない
    assert.equal(phaseForItem(item, { ...labeled, humanSpokeLast: true, unhandledChangesRequested: true }), null);
    // PR か Issue のどちらかの 🙋 を外したら address-review
    assert.equal(phaseForItem(item, { hitlSignals: { issueLabel: true, prLabel: false } }), 'address-review');
    assert.equal(phaseForItem(item, { hitlSignals: { issueLabel: false, prLabel: true } }), 'address-review');
    assert.equal(phaseForItem({ status: 'DoD', hitlLabel: true }, { hitlSignals: { issueLabel: false } }), 'address-review');
});
test('isActionable: paused -> false', () => {
    assert.equal(isActionable({ status: 'New Item' }, { paused: true }), false);
    assert.equal(isActionable({ status: 'New Item' }, { paused: false }), true);
});

test('selectActionable: respects concurrency limit and running set', () => {
    const items = [
        { issue: 1, status: 'New Item' },
        { issue: 2, status: 'Sprint Backlog', kind: 'Issue' },
        { issue: 3, status: 'Sprint Backlog', kind: 'EPIC' },
        { issue: 4, status: 'Review' }, // not actionable
        { issue: 5, status: 'Sprint Backlog', kind: 'Issue', hitlLabel: true }, // human's turn
    ];
    const picked = selectActionable(items, { limit: 2, running: new Set() });
    assert.deepEqual(picked.map((p) => [p.issue, p.phase]), [[1, 'triage'], [2, 'implement']]);
    // 1 running -> only 1 more slot
    const picked2 = selectActionable(items, { limit: 2, running: new Set([1]) });
    assert.deepEqual(picked2.map((p) => p.issue), [2]);
});

test('selectActionable: released Review items dispatch address-review via contexts (#815)', () => {
    const items = [
        { issue: 10, status: 'Review', hitlLabel: false }, // released -> address-review
        { issue: 11, status: 'Review', hitlLabel: false }, // released -> address-review
        { issue: 12, status: 'Review', hitlLabel: true }, // still human's turn -> skipped
    ];
    const contexts = {
        10: { review: { approved: true }, pr: 100 },
        11: { review: { unresolvedHumanComments: 2 }, pr: 101 },
        12: { review: { approved: true }, pr: 102 },
    };
    const picked = selectActionable(items, { limit: 5, running: new Set(), contexts });
    assert.deepEqual(
        picked.map((p) => [p.issue, p.phase, p.pr]),
        [[10, 'address-review', 100], [11, 'address-review', 101]],
    );
});

test('isTrackerItem / hasTrackingLabel: EPIC またはラベルでトラッカー判定', () => {
    assert.equal(isTrackerItem({ kind: 'EPIC' }), true);
    assert.equal(isTrackerItem({ kind: 'Issue', labels: [TRACKING_LABEL] }), true);
    assert.equal(isTrackerItem({ kind: 'Issue', labels: [] }), false);
    assert.equal(isTrackerItem(null), false);
    // hasTrackingLabel は Kind を見ない（未分解 EPIC は decompose 対象のため）
    assert.equal(hasTrackingLabel({ kind: 'EPIC', labels: [] }), false);
    assert.equal(hasTrackingLabel({ labels: [TRACKING_LABEL] }), true);
});

test('waitingLabelAction: 待ち↔ラベルの差分だけ add/remove を返す', () => {
    assert.equal(waitingLabelAction(false, true), 'add'); // 待ち & ラベル無し
    assert.equal(waitingLabelAction(true, false), 'remove'); // 解決 & ラベル有り
    assert.equal(waitingLabelAction(true, true), null); // 待ち継続 → 無操作
    assert.equal(waitingLabelAction(false, false), null); // 解決済み → 無操作
});

test('phaseForItem: 🧭 tracking ラベル付きは作業 item ではない（常に null）', () => {
    assert.equal(phaseForItem({ status: 'New Item', labels: [TRACKING_LABEL] }), null);
    assert.equal(phaseForItem({ status: 'Sprint Backlog', kind: 'EPIC', labels: [TRACKING_LABEL] }), null);
    assert.equal(phaseForItem({ status: 'Review', hitlLabel: false, labels: [TRACKING_LABEL] }), null);
    // ラベルの無い EPIC は従来どおり decompose 対象
    assert.equal(phaseForItem({ status: 'Sprint Backlog', kind: 'EPIC', labels: [] }), 'decompose');
});

test('phaseForItem: トラッカーのリリース確認の区切り（Awaiting Continuation）は 🙋 が外れたら release-check へ戻る（#4353）', () => {
    const base = { status: 'In Progress', aiStatus: 'Awaiting Continuation', kind: 'EPIC', labels: [TRACKING_LABEL] };
    const rc = { continuation: { phase: 'release-check', iteration: 1 } };
    // 🙋 なし → 続きのファイルのフェーズ（release-check）へ
    assert.equal(phaseForItem({ ...base, hitlLabel: false }, rc), 'release-check');
    // 続きのファイルが読めなくても、トラッカーで走る段は release-check だけなので release-check
    assert.equal(phaseForItem({ ...base, hitlLabel: false }, {}), 'release-check');
    // 🙋 あり → 人間の番（何もしない）
    assert.equal(phaseForItem({ ...base, hitlLabel: true }, rc), null);
    // モニターで外したときは外れた扱い
    assert.equal(phaseForItem({ ...base, hitlLabel: true }, { ...rc, monitorReleased: true }), 'release-check');
    // ほかのフェーズの続き（分解の前の古いファイル）も release-check（トラッカーで implement を起こさず、止めもしない・#4446）
    assert.equal(phaseForItem({ ...base, hitlLabel: false }, { continuation: { phase: 'implement', iteration: 1 } }), 'release-check');
    // トラッカーでない item は今までどおり
    assert.equal(phaseForItem({ ...base, kind: 'Issue', labels: [], hitlLabel: false }, {}), 'implement');
});

test('selectMergeCandidates / selectPrSyncCandidates: 🧭 tracking も除外', () => {
    const items = [
        { issue: 1, status: 'Review', kind: 'Issue' },
        { issue: 2, status: 'Review', kind: 'EPIC' },
        { issue: 3, status: 'Review', kind: 'Issue', labels: [TRACKING_LABEL] },
    ];
    assert.deepEqual(selectMergeCandidates(items).map((i) => i.issue), [1]);
    assert.deepEqual(selectPrSyncCandidates(items).map((i) => i.issue), [1]);
});

test('labelActions: 🧭 tracking は分解済み EPIC にだけ担保する（自動では外さない）', () => {
    // 分解済み（sub-issue あり）の EPIC には付与する
    const decomposed = { kind: 'EPIC', hitlLabel: false, status: 'In Progress', subIssues: { total: 3, completed: 1 } };
    assert.ok(labelActions(decomposed, [AUTOPILOT_LABEL]).add.includes(TRACKING_LABEL));
    // 既に付いていれば何もしない
    assert.ok(!labelActions(decomposed, [AUTOPILOT_LABEL, TRACKING_LABEL]).add.includes(TRACKING_LABEL));
    // 未分解（sub-issue 0/未設定）の EPIC には付与しない（decompose 対象を締め出さない・#680/#681）
    assert.ok(!labelActions({ kind: 'EPIC', hitlLabel: false, status: 'Sprint Backlog', subIssues: { total: 0 } }, [AUTOPILOT_LABEL]).add.includes(TRACKING_LABEL));
    assert.ok(!labelActions({ kind: 'EPIC', hitlLabel: false, status: 'Sprint Backlog' }, [AUTOPILOT_LABEL]).add.includes(TRACKING_LABEL));
    // 子が先に付いただけの、分解の前の EPIC にも付与しない（#5553）
    for (const status of [undefined, 'New Item', 'Backlog', 'Sprint Backlog', 'Icebox']) {
        assert.ok(!labelActions({ kind: 'EPIC', hitlLabel: false, status, subIssues: { total: 1 } }, [AUTOPILOT_LABEL]).add.includes(TRACKING_LABEL), String(status));
    }
    // 人間が分解の前の EPIC に手で付けた tracking は剥がさない
    assert.ok(!labelActions({ kind: 'EPIC', status: 'Sprint Backlog', subIssues: { total: 1 } }, [AUTOPILOT_LABEL, TRACKING_LABEL]).remove.includes(TRACKING_LABEL));
    // leaf に人間が手動で付けた tracking は剥がさない
    const leaf = { kind: 'Issue', hitlLabel: false, status: 'In Progress' };
    assert.ok(!labelActions(leaf, [AUTOPILOT_LABEL, TRACKING_LABEL]).remove.includes(TRACKING_LABEL));
});

test('healingLabelActions: 判定は labelActions に一本化し、🙋 HITL は扱わない (#1130)', () => {
    const { healingLabelActions } = require('../src/phases');
    // 未分解 EPIC には 🧭 を付けない（daemon の label healing 経路でも・#1130）
    const undecomposed = { kind: 'EPIC', status: 'In Progress', aiStatus: 'Decomposing', hitlLabel: true };
    assert.deepEqual(healingLabelActions(undecomposed, []).add, [AUTOPILOT_LABEL]);
    // 分解済み EPIC には付ける
    const decomposed = { kind: 'EPIC', status: 'In Progress', subIssues: { total: 2, completed: 0 } };
    assert.deepEqual(healingLabelActions(decomposed, []).add, [AUTOPILOT_LABEL, TRACKING_LABEL]);
    // 人間が外した 🙋 を healing が再付与しない（Review/DoD/Awaiting Continuation でも他状態でも）
    for (const item of [
        { kind: 'Issue', status: 'Review', hitlLabel: true },
        { kind: 'Issue', status: 'Blocked', hitlLabel: true },
        { kind: 'Issue', status: 'In Progress', aiStatus: 'Awaiting Continuation', hitlLabel: true },
    ]) {
        const acts = healingLabelActions(item, [AUTOPILOT_LABEL]);
        assert.ok(!acts.add.includes(HITL_LABEL), `${item.status}: healing が 🙋 を付与している`);
        assert.ok(!acts.remove.includes(HITL_LABEL), `${item.status}: healing が 🙋 を除去している`);
    }
    // 🙋 が付いていて Project 上は HITL でない item でも healing は 🙋 に触らない（面同期の責務）
    const stale = { kind: 'Issue', status: 'Sprint Backlog', hitlLabel: false };
    assert.deepEqual(healingLabelActions(stale, [AUTOPILOT_LABEL, HITL_LABEL]), { add: [], remove: [] });
});

test('selectLabelHealingItems: 非終端かつ実行中でない item だけを返す (#1130)', () => {
    const { selectLabelHealingItems } = require('../src/phases');
    const items = [
        { issue: 1, status: 'In Progress' },
        { issue: 2, status: 'Close' },
        { issue: 3, status: 'Done' },
        { issue: 4, status: 'Backlog' },
        null,
    ];
    const running = new Map([[4, {}]]);
    assert.deepEqual(selectLabelHealingItems(items, running).map((i) => i.issue), [1]);
    assert.deepEqual(selectLabelHealingItems(items, new Set()).map((i) => i.issue), [1, 4]);
    assert.deepEqual(selectLabelHealingItems(null, new Set()), []);
});

test('selectSubIssueCountTargets: 🧭 未付与 EPIC で件数未知のものだけ返す (#1130)', () => {
    const { selectSubIssueCountTargets } = require('../src/phases');
    const items = [
        { issue: 1, kind: 'EPIC', labels: [] }, // 件数不明 → 要取得
        { issue: 2, kind: 'EPIC', labels: [TRACKING_LABEL] }, // 既に 🧭 → 不要
        { issue: 3, kind: 'EPIC', labels: [], subIssues: { total: 0 } }, // 既知 → 不要
        { issue: 4, kind: 'Issue', labels: [] }, // leaf → 不要
    ];
    assert.deepEqual(selectSubIssueCountTargets(items), [1]);
    assert.deepEqual(selectSubIssueCountTargets(null), []);
});

test('isGateItem: 人間ゲート状態の判定は phases.js に集約する (#1130 audit)', () => {
    const { isGateItem } = require('../src/phases');
    // HUMAN_GATE_STATUSES（Review/DoD）+ Blocked + 実装前ディスカッション（Discussing）
    assert.equal(isGateItem({ status: 'Review' }), true);
    assert.equal(isGateItem({ status: 'DoD' }), true);
    assert.equal(isGateItem({ status: 'Blocked' }), true);
    assert.equal(isGateItem({ status: 'Backlog', aiStatus: 'Discussing' }), true);
    assert.equal(isGateItem({ status: null, aiStatus: 'Discussing' }), true); // New Item 相当
    assert.equal(isGateItem({ status: 'Backlog' }), false);
    assert.equal(isGateItem({ status: 'In Progress', aiStatus: 'Implementing' }), false);
    assert.equal(isGateItem(null), false);
    // phaseForItem が解除で動かす状態は必ず ctx 収集の対象（= isGateItem）である
    const { HUMAN_GATE_STATUSES } = require('../src/phases');
    for (const status of HUMAN_GATE_STATUSES) assert.equal(isGateItem({ status }), true);
});

test('needsPrLinkSticky: base 非デフォルト時のみ true', () => {
    assert.equal(needsPrLinkSticky({ number: 1, base: 'topic/epic-738' }), true);
    assert.equal(needsPrLinkSticky({ number: 1, base: 'develop' }), false);
    assert.equal(needsPrLinkSticky({ number: 1 }), false); // base 不明は投稿しない
    assert.equal(needsPrLinkSticky(null), false);
    // defaultBase の上書き
    assert.equal(needsPrLinkSticky({ number: 1, base: 'main' }, 'main'), false);
});

test('renderPrLinkSticky: マーカー + PR リンク + base を含む', () => {
    const body = renderPrLinkSticky({ number: 870, base: 'topic/epic-738' }, 'smalruby/smalruby3-editor');
    assert.ok(body.startsWith(PR_LINK_MARKER));
    assert.match(body, /https:\/\/github\.com\/smalruby\/smalruby3-editor\/pull\/870/);
    assert.match(body, /topic\/epic-738/);
});

test('needsTrackerSticky: トラッカー && 非終端 && total>0 の真偽表', () => {
    assert.equal(
        needsTrackerSticky({ tracker: true, status: 'In Progress', subIssues: { total: 4, completed: 2 } }),
        true,
    );
    // トラッカーでない
    assert.equal(
        needsTrackerSticky({ tracker: false, status: 'In Progress', subIssues: { total: 4, completed: 2 } }),
        false,
    );
    // 終端（Close/Done）
    assert.equal(
        needsTrackerSticky({ tracker: true, status: 'Close', subIssues: { total: 4, completed: 4 } }),
        false,
    );
    assert.equal(
        needsTrackerSticky({ tracker: true, status: 'Done', subIssues: { total: 4, completed: 4 } }),
        false,
    );
    // sub-issue 0 件（未分解 or 空トラッカー）
    assert.equal(
        needsTrackerSticky({ tracker: true, status: 'In Progress', subIssues: { total: 0, completed: 0 } }),
        false,
    );
    assert.equal(needsTrackerSticky({ tracker: true, status: 'In Progress' }), false); // subIssues 無し
    assert.equal(needsTrackerSticky(null), false);
    // 子が先に付いただけの、分解の前の EPIC には「分解済み」「全部済んだ」と書かない（#5553）
    const early = { tracker: true, kind: 'EPIC', labels: [], status: 'Sprint Backlog', aiStatus: null, subIssues: { total: 1, completed: 1 } };
    assert.equal(needsTrackerSticky(early), false);
    assert.equal(needsTrackerSticky({ ...early, status: 'In Progress', aiStatus: 'EPIC Decomposed' }), true);
});

test('renderTrackerSticky: 未完了時は進捗 + 「すべて閉じたら Close」を明示', () => {
    const body = renderTrackerSticky({ issue: 906, subIssues: { total: 4, completed: 2, percent: 50 } });
    assert.ok(body.startsWith(TRACKER_STICKY_MARKER));
    assert.match(body, /2\/4 \(50%\)/);
    assert.match(body, /すべて閉じたらこの EPIC を Close/);
    assert.match(body, /autopilot は設計上 EPIC を自動 Close しません/);
    assert.doesNotMatch(body, /全 sub-issue が完了しました/);
});

test('renderTrackerSticky: 全完了時は Close を促す文言に切り替える', () => {
    const body = renderTrackerSticky({ issue: 906, subIssues: { total: 4, completed: 4, percent: 100 } });
    assert.ok(body.startsWith(TRACKER_STICKY_MARKER));
    assert.match(body, /全 sub-issue が完了しました（4\/4）/);
    assert.match(body, /この EPIC を Close してください/);
    assert.match(body, /#906/);
});

test('renderTrackerSticky: total=0 は未完了文言（呼び出し側は needsTrackerSticky で除外する前提）', () => {
    const body = renderTrackerSticky({ issue: 1, subIssues: { total: 0, completed: 0, percent: 0 } });
    assert.match(body, /0\/0 \(0%\)/);
    assert.doesNotMatch(body, /全 sub-issue が完了しました/);
});

test('selectMarkedCommentIds: 任意マーカーでコメント id を抽出', () => {
    const comments = [
        { id: 1, body: 'ふつうのコメント' },
        { id: 2, body: `${PR_LINK_MARKER}\n対応 PR: #870` },
        { id: 3, body: 'また別' },
        { id: 4, body: `${PR_LINK_MARKER} dup` },
    ];
    assert.deepEqual(selectMarkedCommentIds(comments, [PR_LINK_MARKER]), [2, 4]);
    assert.deepEqual(selectMarkedCommentIds(comments, ['<!-- other -->']), []);
    assert.deepEqual(selectMarkedCommentIds(null, [PR_LINK_MARKER]), []);
});

test('sanitizeForSurface: トークン・鍵・機密変数・URL クエリを redact する', () => {
    const raw = [
        'push failed: remote rejected with GH_TOKEN=ghs_abcdefghijklmnopqrstuvwx1234',
        'aws error: AKIAIOSFODNN7EXAMPLE not authorized',
        'header Authorization: Bearer abcdef1234567890abcdef',
        'GOOGLE_API_KEY=AIzaSyA-1234567890abcdefghijklmnopqrs',
        'presigned https://s3.amazonaws.com/bucket/key?X-Amz-Signature=deadbeef&X-Amz-Credential=AKID',
        'jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N',
        '-----BEGIN RSA PRIVATE KEY-----\nMIIEow...\n-----END RSA PRIVATE KEY-----',
        'MY_SECRET: "hunter2" DB_PASSWORD=p@ssw0rd!',
    ].join('\n');
    const s = sanitizeForSurface(raw, 5000);
    assert.doesNotMatch(s, /ghs_abcdefghijklmnopqrstuvwx1234/);
    assert.doesNotMatch(s, /AKIAIOSFODNN7EXAMPLE/);
    assert.doesNotMatch(s, /Bearer abcdef1234567890abcdef/);
    assert.doesNotMatch(s, /AIzaSyA-1234567890abcdefghijklmnopqrs/);
    assert.doesNotMatch(s, /X-Amz-Signature/);
    assert.doesNotMatch(s, /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\./);
    assert.doesNotMatch(s, /MIIEow/);
    assert.doesNotMatch(s, /hunter2/);
    assert.doesNotMatch(s, /p@ssw0rd!/);
    // 無害な情報（何が起きたか）は残る
    assert.match(s, /push failed/);
    assert.match(s, /not authorized/);
    assert.match(s, /https:\/\/s3\.amazonaws\.com\/bucket\/key\?\[REDACTED\]/);
});

test('sanitizeForSurface: DEV_BYPASS_TOKEN・devlogin・Bearer の値を伏せる（#1393）', () => {
    // ダミー値のみ（実トークンをテストに書かない）
    const dummy = 'dummyBypass42';
    const raw = [
        `DEV_BYPASS_TOKEN=${dummy} npm start`,
        `export DEV_BYPASS_TOKEN='${dummy}'`,
        `{"DEV_BYPASS_TOKEN": "${dummy}"}`,
        `open localhost:8601/?no_beforeunload=1&devlogin=${dummy}&tab=ruby`,
        `?devlogin=${dummy}`,
        `curl -H "Authorization: Bearer ${dummy}" api`,
        `bearer ${dummy}`,
    ];
    for (const line of raw) {
        const s = sanitizeForSurface(line, 5000);
        assert.doesNotMatch(s, new RegExp(dummy), line);
        assert.match(s, /\[REDACTED\]/, line);
    }
    // URL クエリと同じく、キー名と他のパラメータは残す
    const url = sanitizeForSurface(`localhost:8601/?no_beforeunload=1&devlogin=${dummy}&tab=ruby`);
    assert.equal(url, 'localhost:8601/?no_beforeunload=1&devlogin=[REDACTED]&tab=ruby');
    assert.equal(sanitizeForSurface(`Bearer ${dummy}`), 'Bearer [REDACTED]');
});

test('sanitizeForSurface: キー名だけのプレースホルダーは残す（#1393）', () => {
    assert.equal(sanitizeForSurface('?devlogin=<DEV_BYPASS_TOKEN>'), '?devlogin=<DEV_BYPASS_TOKEN>');
    assert.equal(sanitizeForSurface('?devlogin=${DEV_BYPASS_TOKEN}'), '?devlogin=${DEV_BYPASS_TOKEN}');
    assert.equal(sanitizeForSurface('Bearer <DEV_BYPASS_TOKEN>'), 'Bearer <DEV_BYPASS_TOKEN>');
    assert.equal(sanitizeForSurface('Bearer $DEV_BYPASS_TOKEN'), 'Bearer $DEV_BYPASS_TOKEN');
});

test('isAuthError: SSO 失効・bot-token 取得不能を認証系と判定する（#949）', () => {
    // bot-token が SSO 失効時に die するときの実メッセージ（message / stderr の双方を見る）
    assert.equal(isAuthError(new Error('AWS 認証が失効/未設定のため Secrets Manager から秘密鍵を取得できません')), true);
    assert.equal(isAuthError(Object.assign(new Error('Command failed: /app/bin/bot-token'), {
        stderr: 'aws: Error when retrieving token from sso: Token has expired and refresh failed',
    })), true);
    assert.equal(isAuthError('aws sso login が必要です'), true);
    assert.equal(isAuthError('The security token included in the request is expired'), true);
    assert.equal(isAuthError('Unable to locate credentials'), true);
    // 文字列でも Error でも受ける
    assert.equal(isAuthError(new Error('token has expired')), true);
});

test('botTokenFromOutput: 空・番兵の出力は認証エラーとして throw する（#2534）', () => {
    assert.equal(botTokenFromOutput('ghs_abc\n'), 'ghs_abc');
    for (const out of ['', '  \n', BOT_TOKEN_UNAVAILABLE, `${BOT_TOKEN_UNAVAILABLE}\n`, null, undefined]) {
        assert.throws(() => botTokenFromOutput(out), (e) => isAuthError(e));
    }
    assert.equal(BOT_TOKEN_UNAVAILABLE, 'BOT_TOKEN_UNAVAILABLE');
});

test('isAuthError: 非認証エラー・空入力は false（#949）', () => {
    assert.equal(isAuthError(null), false);
    assert.equal(isAuthError(undefined), false);
    assert.equal(isAuthError(''), false);
    assert.equal(isAuthError(new Error('')), false);
    assert.equal(isAuthError(new Error('ECONNRESET: socket hang up')), false);
    assert.equal(isAuthError(new Error('GraphQL: rate limit exceeded')), false);
    assert.equal(isAuthError('some random failure'), false);
});

test('isAuthError: bot-token/SSO/OIDC/Secrets Manager 失敗を認証系と判定する（#982）', () => {
    // クラッシュした時の実メッセージ: bot-token が OIDC エンドポイントに接続できず die
    assert.equal(isAuthError(Object.assign(new Error('Command failed: /app/bin/bot-token'), {
        stderr:
            'bot-token: aws secretsmanager get-secret-value failed: aws: [ERROR]: ' +
            'Could not connect to the endpoint URL: "https://oidc.ap-northeast-1.amazonaws.com/token"',
    })), true);
    // bot-token 実行そのものの失敗（stderr が拾えず message のみのケース）
    assert.equal(isAuthError(new Error('Command failed: /app/bin/bot-token')), true);
    // Secrets Manager から秘密鍵を取得できない（文字列のみ）
    assert.equal(isAuthError('aws secretsmanager get-secret-value failed: An error occurred'), true);
    // SSO トークンキャッシュ不在（AWS CLI の実メッセージ）
    assert.equal(isAuthError('Error loading SSO Token: Token for smalruby does not exist'), true);
    assert.equal(isAuthError('Token for smalruby-bot does not exist'), true);
    // OIDC 接続断（bot-token prefix を伴わなくても oidc/sso を含めば拾う）
    assert.equal(
        isAuthError('Could not connect to the endpoint URL: "https://oidc.ap-northeast-1.amazonaws.com/token"'),
        true,
    );
});

test('isAuthError: 認証と無関係な接続断は false のまま（過剰マッチ防止・#982）', () => {
    // 認証系と無関係な AWS サービスへの接続断は auth 扱いにしない（従来どおり exit させる）
    assert.equal(
        isAuthError('Could not connect to the endpoint URL: "https://dynamodb.ap-northeast-1.amazonaws.com/"'),
        false,
    );
    assert.equal(isAuthError(new Error('ENOTFOUND api.github.com')), false);
});

test('protectedPaths: Bot 権限外パス（workflows/actions）を抽出する', () => {
    const files = [
        'packages/scratch-gui/src/index.js',
        '.github/workflows/ci-cd.yml',
        '.github/actions/setup/action.yml',
        '.github/ISSUE_TEMPLATE/bug.md', // workflows/actions 以外の .github は対象外
        'docs/autopilot/README.md',
    ];
    assert.deepEqual(protectedPaths(files), ['.github/workflows/ci-cd.yml', '.github/actions/setup/action.yml']);
    assert.deepEqual(protectedPaths([]), []);
    assert.deepEqual(protectedPaths(null), []);
});

test('sanitizeForSurface: utm_ だけのクエリは残す（「今週のスモウルビー」の文案のリンク）', () => {
    const link = 'https://smalruby.app/?utm_source=x&utm_medium=social&utm_campaign=weekly';
    assert.equal(sanitizeForSurface(link), link);
    assert.equal(sanitizeForSurface(`${link}\n#スモウルビー`), `${link}\n#スモウルビー`);
    // Markdown のリンク・コード・文の終わりに続くとき
    for (const text of [`[リンク](${link})`, `\`${link}\``, `${link}。`]) assert.equal(sanitizeForSurface(text), text);
    // 二重に通しても変わらない
    assert.equal(sanitizeForSurface(sanitizeForSurface(link)), link);
});

test('sanitizeForSurface: utm_ のほかが混ざる・値が短い英小文字でないクエリは、まるごと伏せる', () => {
    const base = 'https://example.com/a';
    for (const query of [
        'utm_source=x&sig=abc',
        'sig=abc&utm_source=x',
        'utm_source=x)&sig=abc',
        'utm_source=x#sig=abc',
        'utm_source=x;sig=abc',
        'utm_sig=abc',
        'utm_source=AbC123',
        `utm_source=${'a1'.repeat(20)}`,
        'utm_source=%61bc',
        'utm_source=',
    ]) {
        assert.equal(sanitizeForSurface(`${base}?${query}`), `${base}?[REDACTED]`, query);
    }
});

test('sanitizeForSurface: 長文は切り詰め、空入力は空文字', () => {
    assert.equal(sanitizeForSurface(''), '');
    assert.equal(sanitizeForSurface(null), '');
    const long = 'x'.repeat(1000);
    const s = sanitizeForSurface(long, 100);
    assert.ok(s.length < 200);
    assert.match(s, /切り詰め/);
});

test('stickyUpsertPlan: 同一内容なら PATCH をスキップ、重複は集約、無ければ POST', () => {
    // 無ければ新規 POST
    assert.deepEqual(stickyUpsertPlan([], 'body'), { action: 'post', keepId: null, deleteIds: [] });
    // 既存と同一 → skip（書き込み予算の節約）。重複の削除だけは行う
    assert.deepEqual(
        stickyUpsertPlan([{ id: 1, body: 'same' }, { id: 2, body: 'dup' }], 'same'),
        { action: 'skip', keepId: 1, deleteIds: [2] },
    );
    // 内容が変わった → PATCH
    assert.deepEqual(
        stickyUpsertPlan([{ id: 1, body: 'old' }], 'new'),
        { action: 'patch', keepId: 1, deleteIds: [] },
    );
});

test('selectMarkedComments: マーカーを含むコメントを {id, body} のまま返す', () => {
    const comments = [
        { id: 1, body: 'plain' },
        { id: 2, body: `${PR_LINK_MARKER} x` },
    ];
    assert.deepEqual(selectMarkedComments(comments, [PR_LINK_MARKER]), [{ id: 2, body: `${PR_LINK_MARKER} x` }]);
    assert.deepEqual(selectMarkedComments(null, [PR_LINK_MARKER]), []);
});

test('rateLimitPlan: 全トークン×リソースの最小残量で warn / skipLowPriority を決める', () => {
    const plan = rateLimitPlan({
        bot: { core: { remaining: 4000, limit: 5000 }, graphql: { remaining: 150, limit: 5000 } },
        read: { core: { remaining: 3000, limit: 5000 }, graphql: { remaining: 2500, limit: 5000 } },
    });
    assert.equal(plan.minRemaining, 150);
    assert.equal(plan.minAt, 'bot/graphql');
    assert.equal(plan.warn, true); // < 500
    assert.equal(plan.skipLowPriority, true); // < 200
    // 余裕があれば通常運転
    const ok = rateLimitPlan({ bot: { core: { remaining: 4800, limit: 5000 }, graphql: { remaining: 4700, limit: 5000 } } });
    assert.equal(ok.warn, false);
    assert.equal(ok.skipLowPriority, false);
    // 情報無し → 判断しない（スキップもしない）
    const none = rateLimitPlan({});
    assert.equal(none.minRemaining, null);
    assert.equal(none.skipLowPriority, false);
    // 欠損リソースは無視する
    const partial = rateLimitPlan({ bot: { core: { remaining: 300, limit: 5000 }, graphql: undefined } });
    assert.equal(partial.minRemaining, 300);
});

test('selectClosedCheckIssues: 非終端 + 🤖 ラベル付きだけを closed 確認の対象にする', () => {
    const items = [
        { issue: 1, status: 'Review', labels: [AUTOPILOT_LABEL] }, // 対象
        { issue: 2, status: 'Close', labels: [AUTOPILOT_LABEL] }, // 終端 → 除外（ステータス限定）
        { issue: 3, status: 'Done', labels: [AUTOPILOT_LABEL] }, // 終端 → 除外
        { issue: 4, status: 'Backlog', labels: [] }, // ラベル無し → 除外（ラベル限定）
        { issue: 5, status: 'In Progress', labels: [AUTOPILOT_LABEL, HITL_LABEL] }, // 対象
    ];
    assert.deepEqual(selectClosedCheckIssues(items), [1, 5]);
    assert.deepEqual(selectClosedCheckIssues([]), []);
});

test('selectClosedCheckIssues: ラベルの無い New Item でも daemon が担当するものは確認する (#2543)', () => {
    // Project に入れたときに Status 無しで入った閉じた sub-issue は、🤖 ラベルが付く前に triage へ拾われる
    const items = [
        { issue: 10, status: null, assignees: ['me'], labels: [] }, // 対象（担当・Status 無し）
        { issue: 11, status: 'New Item', assignees: ['me'], labels: [] }, // 対象
        { issue: 12, status: null, assignees: ['other'], labels: [] }, // 担当でない → 除外
        { issue: 13, status: null, assignees: [], labels: [] }, // 未 assign → 除外
        { issue: 14, status: 'Backlog', assignees: ['me'], labels: [] }, // New Item でない → 除外
        { issue: 15, status: 'Review', assignees: ['other'], labels: [AUTOPILOT_LABEL] }, // ラベル付き → 従来どおり対象
    ];
    // 拾われない item は closedSet に入らないので、reconcile が他人の item の Status を書くことも無い
    assert.deepEqual(selectClosedCheckIssues(items, { assignee: 'me' }), [10, 11, 15]);
    // assignee 未設定（単一 daemon の従来運用）は triage も全件拾うので、New Item を全件確認する
    assert.deepEqual(selectClosedCheckIssues(items), [10, 11, 12, 13, 15]);
});

test('selectBoardItems: assignee 指定でボード表示は「自分が Assignees のいずれか」に限定（#938）', () => {
    const items = [
        { issue: 1, status: 'Review', assignees: ['me'] },
        { issue: 2, status: 'Review', assignees: ['other'] },
        { issue: 3, status: 'Review', assignees: [] }, // 未 assign（daemon が素通りする item）
        { issue: 4, status: 'Close', assignees: ['me'] }, // 終端
        // 共同担当（オーナーでない = 辞書順先頭でない）も観察のため表示対象になる
        { issue: 5, status: 'Review', assignees: ['aaa', 'me'] },
    ];
    assert.deepEqual(selectBoardItems(items, 'me').map((i) => i.issue), [1, 5]);
    // 未指定は従来どおり（非終端すべて）
    assert.deepEqual(selectBoardItems(items).map((i) => i.issue), [1, 2, 3, 5]);
});

test('itemOwner: 辞書順先頭の assignee が決定的な単一オーナー', () => {
    assert.equal(itemOwner({ assignees: ['takaokouji'] }), 'takaokouji');
    // 複数 assignee は辞書順先頭（入力順に依存しない）
    assert.equal(itemOwner({ assignees: ['zeta', 'alpha', 'mike'] }), 'alpha');
    assert.equal(itemOwner({ assignees: ['alpha', 'zeta'] }), 'alpha');
    // 未 assign はオーナー不在
    assert.equal(itemOwner({ assignees: [] }), null);
    assert.equal(itemOwner({}), null);
    assert.equal(itemOwner(null), null);
});

test('ownsItem: assignee モードでは単一オーナーのみ処理、未設定は全件', () => {
    // login 未設定（従来運用）→ 全件処理
    assert.equal(ownsItem({ assignees: [] }, null), true);
    assert.equal(ownsItem({ assignees: ['someone'] }, null), true);
    // assignee モード: 自分がオーナー
    assert.equal(ownsItem({ assignees: ['me'] }, 'me'), true);
    assert.equal(ownsItem({ assignees: ['me', 'zz'] }, 'me'), true);
    // 複数 assignee で自分が辞書順先頭でない → 処理しない（他人の daemon が拾う）
    assert.equal(ownsItem({ assignees: ['aa', 'me'] }, 'me'), false);
    // 他人の item / 未 assign → 処理しない
    assert.equal(ownsItem({ assignees: ['other'] }, 'me'), false);
    assert.equal(ownsItem({ assignees: [] }, 'me'), false);
});

const STATUS_ORDER = ['Backlog', 'Sprint Backlog', 'In Progress', 'Blocked', 'Review', 'DoD', 'Close', 'Icebox'];

test('statusRank: New Item(No Status) は最左、option 定義順、未知は末尾', () => {
    assert.equal(statusRank('New Item', STATUS_ORDER), -1);
    assert.equal(statusRank(undefined, STATUS_ORDER), -1); // 未設定は New Item 扱い
    assert.ok(statusRank('Backlog', STATUS_ORDER) < statusRank('Sprint Backlog', STATUS_ORDER));
    assert.ok(statusRank('Review', STATUS_ORDER) < statusRank('DoD', STATUS_ORDER));
    assert.equal(statusRank('Unknown Status', STATUS_ORDER), Number.MAX_SAFE_INTEGER);
});

test('orderItemsLikeBoard: Status 列順に並べ、同 Status 内は手動並び順（入力順）を保つ', () => {
    const items = [
        { issue: 1, status: 'Review' },
        { issue: 2, status: 'Sprint Backlog' },
        { issue: 3, status: 'Review' },
        { issue: 4, status: 'New Item' },
        { issue: 5, status: 'Sprint Backlog' },
    ];
    const ordered = orderItemsLikeBoard(items, STATUS_ORDER);
    assert.deepEqual(ordered.map((i) => i.issue), [4, 2, 5, 1, 3]);
    // 元配列は破壊しない
    assert.deepEqual(items.map((i) => i.issue), [1, 2, 3, 4, 5]);
});

test('selectActionable: statusOrder 指定で投入順が Board view の見た目に揃う', () => {
    const items = [
        // 手動並び順: Review 系が後ろ、Sprint Backlog が先頭付近にある想定を崩した入力
        { issue: 1, status: 'Sprint Backlog', kind: 'Issue' },
        { issue: 2, status: 'New Item' },
        { issue: 3, status: 'Sprint Backlog', kind: 'Issue' },
    ];
    const picked = selectActionable(items, { limit: 3, running: new Set(), statusOrder: STATUS_ORDER });
    // New Item(No Status 列) が最左 → 先頭。Sprint Backlog 内は手動並び順 1 → 3
    assert.deepEqual(picked.map((p) => p.issue), [2, 1, 3]);
});

test('selectActionable: assignee 指定で自分がオーナーの item だけ拾う（enroll モデル）', () => {
    const items = [
        { issue: 1, status: 'Sprint Backlog', kind: 'Issue', assignees: ['me'] },
        { issue: 2, status: 'Sprint Backlog', kind: 'Issue', assignees: ['other'] },
        { issue: 3, status: 'Sprint Backlog', kind: 'Issue', assignees: [] }, // 未 assign は誰も拾わない
        { issue: 4, status: 'Sprint Backlog', kind: 'Issue', assignees: ['aa', 'me'] }, // 先頭でない
        { issue: 5, status: 'Sprint Backlog', kind: 'Issue', assignees: ['me', 'zz'] }, // 先頭
    ];
    const picked = selectActionable(items, { limit: 10, running: new Set(), assignee: 'me' });
    assert.deepEqual(picked.map((p) => p.issue), [1, 5]);
    // assignee 未指定は従来動作（全件）
    const all = selectActionable(items, { limit: 10, running: new Set() });
    assert.deepEqual(all.map((p) => p.issue), [1, 2, 3, 4, 5]);
});

test('PHASE_BY_COMMAND maps triage to the skill and AI status', () => {
    assert.deepEqual(PHASE_BY_COMMAND.triage, { skill: 'autopilot-triage', aiStatus: 'Triaging' });
    assert.equal(PHASE_BY_COMMAND['address-review'].skill, 'autopilot-address-review');
    assert.deepEqual(PHASE_BY_COMMAND.discuss, { skill: 'autopilot-discuss', aiStatus: 'Discussing' });
});

test('phaseForItem: 実装前ディスカッション（AI Status=Discussing）の往復', () => {
    // 人間が 🙋 を外した（返信した）→ discuss を起動
    assert.equal(phaseForItem({ status: 'Backlog', aiStatus: 'Discussing', hitlLabel: false }), 'discuss');
    assert.equal(phaseForItem({ status: 'New Item', aiStatus: 'Discussing', hitlLabel: false }), 'discuss');
    // 🙋 あり = 人間の番（提案への返信待ち）
    assert.equal(phaseForItem({ status: 'Backlog', aiStatus: 'Discussing', hitlLabel: true }), null);
    // Discussing でない Backlog は従来どおり人間駆動（何もしない）
    assert.equal(phaseForItem({ status: 'Backlog', aiStatus: null, hitlLabel: false }), null);
    // 承認後（discuss done）は Sprint Backlog + AI Status クリア → implement へ直接ハンドオフ
    assert.equal(phaseForItem({ status: 'Sprint Backlog', kind: 'Issue', aiStatus: null, hitlLabel: false }), 'implement');
});

test('applyResult: hitl + nextAiStatus=Discussing で議論状態を維持できる', () => {
    const intents = applyResult({
        signal: 'hitl', issue: 1, phase: 'triage', summary: 's',
        reason: 'r', nextStatus: 'Backlog', nextAiStatus: 'Discussing',
    });
    const m = Object.fromEntries(intents.map((i) => [i.field, i.value]));
    assert.equal(m.Status, 'Backlog');
    assert.equal(m['AI Status'], 'Discussing');
});

test('DEFAULT_CLAUDE_COMMAND is non-interactive (allows Bash so gh/git do not prompt)', () => {
    assert.match(DEFAULT_CLAUDE_COMMAND, /^claude /);
    assert.match(DEFAULT_CLAUDE_COMMAND, /--allowedTools\b/);
    assert.match(DEFAULT_CLAUDE_COMMAND, /\bBash\b/);
});

test('progressOnMerge: leaf Issue -> Close, EPIC -> null', () => {
    assert.equal(progressOnMerge('Issue'), 'Close');
    assert.equal(progressOnMerge('EPIC'), null);
    // 未指定は leaf 扱い
    assert.equal(progressOnMerge(undefined), 'Close');
});

test('selectMergeCandidates: leaf items in post-PR statuses; excludes EPIC and terminal/pre-PR', () => {
    const items = [
        { issue: 1, status: 'In Progress', kind: 'Issue' }, // yes
        { issue: 2, status: 'Review', kind: 'Issue' }, // yes
        { issue: 3, status: 'DoD', kind: 'Issue' }, // yes
        { issue: 4, status: 'Review', kind: 'EPIC' }, // no (EPIC, 子 PR では閉じない)
        { issue: 5, status: 'Close', kind: 'Issue' }, // no (terminal)
        { issue: 6, status: 'Sprint Backlog', kind: 'Issue' }, // no (まだ PR 無し)
        { issue: 7, status: 'New Item', kind: 'Issue' }, // no
        { issue: 8, status: 'Blocked', kind: 'Issue', hitlLabel: true }, // yes (#1351: 人間が Blocked のまま merge しうる)
        { issue: 9, status: 'Blocked', kind: 'EPIC' }, // no (EPIC)
        { issue: 10, status: 'Icebox', kind: 'Issue' }, // no (保留)
        { issue: 11, status: 'Done', kind: 'Issue' }, // no (terminal)
    ];
    assert.deepEqual(selectMergeCandidates(items).map((i) => i.issue), [1, 2, 3, 8]);
});

test('selectMergeCandidates: 🧭 tracking は Blocked でも対象外（#1351）', () => {
    const items = [{ issue: 1, status: 'Blocked', kind: 'Issue', labels: [TRACKING_LABEL] }];
    assert.deepEqual(selectMergeCandidates(items), []);
});

test('mergeProgressionIntents: Blocked + 🙋 の leaf も merge で Close（HITL は Project 意図に含めない・#1351）', () => {
    const intents = mergeProgressionIntents({ issue: 1, status: 'Blocked', kind: 'Issue', hitlLabel: true }, true);
    assert.deepEqual(intents, [
        { field: 'Status', value: 'Close' },
        { field: 'AI Status', value: null },
    ]);
});

test('mergeProgressionIntents: merged leaf -> Close, clear AI Status (no HITL field)', () => {
    const intents = mergeProgressionIntents({ issue: 1, status: 'Review', kind: 'Issue' }, true);
    const m = Object.fromEntries(intents.map((i) => [i.field, i.value]));
    assert.equal(m.Status, 'Close');
    assert.equal(m['AI Status'], null);
    // HITL は Project フィールドではなく 🙋 ラベル（#813）。Project 意図に HITL は含めない。
    assert.ok(!('HITL' in m));
});

test('mergeProgressionIntents: not merged -> no intents', () => {
    assert.deepEqual(mergeProgressionIntents({ status: 'Review', kind: 'Issue' }, false), []);
});

test('mergeProgressionIntents: EPIC merged -> no intents (child PR does not close EPIC)', () => {
    assert.deepEqual(mergeProgressionIntents({ status: 'Review', kind: 'EPIC' }, true), []);
});

test('mergeProgressionIntents: already at target Status -> no intents (idempotent)', () => {
    assert.deepEqual(mergeProgressionIntents({ status: 'Close', kind: 'Issue' }, true), []);
});

test('selectClosedToReconcile: GitHub-closed items not yet at a terminal Status (incl. EPIC)', () => {
    const items = [
        { issue: 1, status: 'Review', kind: 'Issue' }, // closed + non-terminal -> reconcile
        { issue: 2, status: 'Close', kind: 'Issue' }, // closed but already terminal -> skip (idempotent)
        { issue: 3, status: 'Done', kind: 'Issue' }, // closed but terminal -> skip
        { issue: 4, status: 'Review', kind: 'EPIC' }, // closed EPIC + non-terminal -> reconcile (EPIC included)
        { issue: 5, status: 'In Progress', kind: 'Issue' }, // open on GitHub -> skip
        { issue: 6, status: undefined, kind: 'Issue' }, // closed, no Status -> reconcile
    ];
    const closedSet = new Set([1, 2, 3, 4, 6]);
    assert.deepEqual(
        selectClosedToReconcile(items, closedSet).map((i) => i.issue),
        [1, 4, 6],
    );
});

test('selectClosedToReconcile: accepts an array (not only a Set) as closedSet', () => {
    const items = [{ issue: 7, status: 'DoD', kind: 'Issue' }];
    assert.deepEqual(selectClosedToReconcile(items, [7]).map((i) => i.issue), [7]);
});

test('selectClosedToReconcile: empty/missing inputs -> empty array', () => {
    assert.deepEqual(selectClosedToReconcile([], new Set([1])), []);
    assert.deepEqual(selectClosedToReconcile(null, null), []);
    assert.deepEqual(selectClosedToReconcile([{ issue: 1, status: 'Review' }], new Set()), []);
});

test('excludeClosedItems: a closed issue with empty Status is not dispatched but is reconciled (#2540)', () => {
    // #1916: triage が閉じて Status が空に戻った Issue が、毎 tick triage に拾われていた
    const items = [
        { issue: 1916, status: null, aiStatus: null, kind: 'Issue', assignees: ['me'], labels: [] },
        { issue: 2, status: null, aiStatus: null, kind: 'Issue', assignees: ['me'], labels: [] },
    ];
    const closedSet = new Set([1916]);
    const picked = selectActionable(excludeClosedItems(items, closedSet), { limit: Infinity, assignee: 'me' });
    assert.deepEqual(picked.map((i) => i.issue), [2]);
    // 外した Issue は reconcile の対象に残る（running に入らないので飛ばされない）
    assert.deepEqual(selectClosedToReconcile(items, closedSet).map((i) => i.issue), [1916]);
});

test('excludeClosedItems: accepts an array and tolerates missing inputs', () => {
    assert.deepEqual(excludeClosedItems([{ issue: 1 }, { issue: 2 }], [2]).map((i) => i.issue), [1]);
    assert.deepEqual(excludeClosedItems(null, null), []);
    assert.deepEqual(excludeClosedItems([{ issue: 3 }], undefined).map((i) => i.issue), [3]);
});

test('closedRunIntents: triage closed the issue and returned done + nextStatus null -> Close (#2540)', () => {
    const result = {
        issue: 1916, phase: 'triage', signal: 'done', summary: '重複として閉じた',
        nextStatus: null, nextAiStatus: null, hitl: false, kind: 'Issue',
    };
    const intents = closedRunIntents(applyResult(result), { signal: result.signal, closed: true });
    assert.deepEqual(intents, [
        { field: 'Status', value: 'Close' },
        { field: 'AI Status', value: null },
        { field: 'Kind', value: 'Issue' },
    ]);
});

test('closedRunIntents: open issue or non-done signal keeps the intents as they are', () => {
    const intents = [{ field: 'Status', value: 'Backlog' }, { field: 'AI Status', value: null }];
    assert.deepEqual(closedRunIntents(intents, { signal: 'done', closed: false }), intents);
    const hitl = [{ field: 'Status', value: 'Blocked' }];
    assert.deepEqual(closedRunIntents(hitl, { signal: 'hitl', closed: true }), hitl);
    assert.deepEqual(closedRunIntents(null, {}), []);
});

test('TERMINAL_STATUSES: Close and Done are terminal', () => {
    assert.ok(TERMINAL_STATUSES.has('Close'));
    assert.ok(TERMINAL_STATUSES.has('Done'));
    assert.ok(!TERMINAL_STATUSES.has('Review'));
});

test('applyResult: done sets Status/Size/Kind, clears AI Status, no HITL field (#813)', () => {
    const intents = applyResult({
        issue: 1, phase: 'triage', signal: 'done', summary: 's',
        nextStatus: 'Backlog', nextAiStatus: null, hitl: false, size: 'middle', kind: 'Issue', createdSubIssues: [],
    });
    const m = Object.fromEntries(intents.map(i => [i.field, i.value]));
    assert.equal(m.Status, 'Backlog');
    assert.equal(m['AI Status'], null);
    assert.ok(!('HITL' in m)); // HITL は 🙋 ラベルで表現（Project 意図に含めない）
    assert.equal(m.Size, 'middle');
    assert.equal(m.Kind, 'Issue');
});

test('subIssueSetupIntents: 未設定の新規 sub-issue に Status/Kind/Size を設定する (#914)', () => {
    const intents = subIssueSetupIntents('small', {});
    const m = Object.fromEntries(intents.map(i => [i.field, i.value]));
    assert.equal(m.Status, 'Sprint Backlog');
    assert.equal(m.Kind, 'Issue');
    assert.equal(m.Size, 'small');
});

test('subIssueSetupIntents: size が無ければ Size は設定しない (#914)', () => {
    const intents = subIssueSetupIntents(null, {});
    const m = Object.fromEntries(intents.map(i => [i.field, i.value]));
    assert.equal(m.Status, 'Sprint Backlog');
    assert.equal(m.Kind, 'Issue');
    assert.ok(!('Size' in m));
});

test('subIssueSetupIntents: 既に設定済みのフィールドは上書きしない（冪等・#914）', () => {
    const intents = subIssueSetupIntents('large', { status: 'In Progress', kind: 'Issue', size: 'small' });
    assert.deepEqual(intents, []);
});

test('subIssueSetupIntents: 一部だけ設定済みなら残りだけ設定する (#914)', () => {
    const intents = subIssueSetupIntents('middle', { status: 'Sprint Backlog' });
    const m = Object.fromEntries(intents.map(i => [i.field, i.value]));
    assert.ok(!('Status' in m));
    assert.equal(m.Kind, 'Issue');
    assert.equal(m.Size, 'middle');
});

test('applyResult: hitl sets optional Status but no HITL field', () => {
    const intents = applyResult({ issue: 1, phase: 'triage', signal: 'hitl', summary: 's', reason: 'r', nextStatus: 'Icebox' });
    const m = Object.fromEntries(intents.map(i => [i.field, i.value]));
    assert.ok(!('HITL' in m));
    assert.equal(m.Status, 'Icebox');
});

test('applyResult: error blocks (HITL handled via label, not field)', () => {
    const intents = applyResult({ issue: 1, phase: 'triage', signal: 'error', summary: 's', error: 'boom' });
    const m = Object.fromEntries(intents.map(i => [i.field, i.value]));
    assert.equal(m.Status, 'Blocked');
    assert.ok(!('HITL' in m));
});

test('hitlDesireFromResult: done follows result.hitl; hitl/error -> true', () => {
    assert.equal(hitlDesireFromResult({ signal: 'done', hitl: true }), true);
    assert.equal(hitlDesireFromResult({ signal: 'done', hitl: false }), false);
    assert.equal(hitlDesireFromResult({ signal: 'done' }), false); // missing -> false
    assert.equal(hitlDesireFromResult({ signal: 'hitl', reason: 'r' }), true);
    assert.equal(hitlDesireFromResult({ signal: 'error', error: 'boom' }), true);
    assert.equal(hitlDesireFromResult(null), false);
});

test('isHitlReleased: all label signals waiting -> not released', () => {
    assert.equal(isHitlReleased({ issueLabel: true, prLabel: true }), false);
});

test('isHitlReleased: any one label cleared -> released (OR semantics)', () => {
    assert.equal(isHitlReleased({ issueLabel: true, prLabel: false }), true);
    assert.equal(isHitlReleased({ issueLabel: false, prLabel: true }), true);
    assert.equal(isHitlReleased({ issueLabel: false, prLabel: false }), true);
});

test('isHitlReleased: non-applicable (undefined) signals are ignored', () => {
    // PR が無い（prLabel undefined）ときに誤って released にしない
    assert.equal(isHitlReleased({ issueLabel: true, prLabel: undefined }), false);
    assert.equal(isHitlReleased({ issueLabel: false, prLabel: undefined }), true);
});

test('isHitlReleased: no applicable signals -> not released (conservative)', () => {
    assert.equal(isHitlReleased({}), false);
});

// ---- PR projection (#794): labels / Draft-Ready / sticky ----

test('selectPrSyncCandidates: non-EPIC items in post-PR statuses', () => {
    const items = [
        { issue: 1, status: 'In Progress', kind: 'Issue' }, // yes
        { issue: 2, status: 'Review', kind: 'Issue' }, // yes
        { issue: 3, status: 'DoD', kind: 'Issue' }, // yes
        { issue: 4, status: 'Blocked', kind: 'Issue' }, // yes (HITL=Yes, PR may exist)
        { issue: 5, status: 'Review', kind: 'EPIC' }, // no (EPIC has no impl PR)
        { issue: 6, status: 'Sprint Backlog', kind: 'Issue' }, // no (no PR yet)
        { issue: 7, status: 'Close', kind: 'Issue' }, // no (terminal)
    ];
    assert.deepEqual(selectPrSyncCandidates(items).map((i) => i.issue), [1, 2, 3, 4]);
    assert.deepEqual(selectPrSyncCandidates(null), []);
});

// #815: Draft/Ready は Status 基準（HITL ラベルではない）。Review で approve しつつ 🙋 を
// 外して AI に差し戻しても Status は Review のまま → Ready を維持する（旧バグ #808 の回避）。
test('desiredDraft: Status 基準（Review/DoD/Close/Blocked のみ Ready）(#815)', () => {
    assert.equal(desiredDraft({ status: 'In Progress' }), true); // AI 作業中 -> Draft
    assert.equal(desiredDraft({ status: 'Sprint Backlog' }), true);
    assert.equal(desiredDraft({ status: 'Review' }), false); // 人間が見る -> Ready
    assert.equal(desiredDraft({ status: 'DoD' }), false);
    assert.equal(desiredDraft({ status: 'Close' }), false);
    assert.equal(desiredDraft({ status: 'Blocked' }), false);
    // HITL ラベルの有無に依らず Status だけで決まる（解除しても Review のままなら Ready）
    assert.equal(desiredDraft({ status: 'Review', hitlLabel: false }), false);
    assert.equal(desiredDraft({ status: 'In Progress', hitlLabel: true }), true);
    assert.ok(READY_STATUSES.has('Review') && !READY_STATUSES.has('In Progress'));
});

test('draftAction: only acts on a diff (idempotent, Status 基準) (#815)', () => {
    // Review = Ready 希望。currently draft -> ready
    assert.equal(draftAction(true, { status: 'Review' }), 'ready');
    // Review, currently ready -> no change
    assert.equal(draftAction(false, { status: 'Review' }), null);
    // In Progress = Draft 希望。currently ready -> draft
    assert.equal(draftAction(false, { status: 'In Progress' }), 'draft');
    // In Progress, currently draft -> no change
    assert.equal(draftAction(true, { status: 'In Progress' }), null);
});

// #816: In Progress + AI 作業中マーカーのまま止まった item の検知（純粋部分）
test('isStuckCandidate: In Progress + 作業中 AI Status のみ true', () => {
    assert.equal(isStuckCandidate({ status: 'In Progress', aiStatus: 'Implementing' }), true);
    assert.equal(isStuckCandidate({ status: 'In Progress', aiStatus: 'Decomposing' }), true);
    // Self-Reviewing は次 tick で自動 dispatch されるので対象外
    assert.equal(isStuckCandidate({ status: 'In Progress', aiStatus: 'Self-Reviewing' }), false);
    // EPIC Decomposed は decompose 完了済み EPIC の resting 状態（子の実装待ち）で
    // run が無くて当然 → stuck 対象外（#856）
    assert.equal(isStuckCandidate({ status: 'In Progress', aiStatus: 'EPIC Decomposed' }), false);
    // AI Status 空の In Progress（人間操作）は対象外
    assert.equal(isStuckCandidate({ status: 'In Progress', aiStatus: null }), false);
    assert.equal(isStuckCandidate({ status: 'In Progress' }), false);
    // In Progress 以外は対象外
    assert.equal(isStuckCandidate({ status: 'Review', aiStatus: 'Implementing' }), false);
    assert.equal(isStuckCandidate(null), false);
});

// #915: 🙋 HITL 承認待ち（decompose/discuss 等）は人間の番であり stuck ではない
test('isStuckCandidate: 🙋 HITL 付き item は stuck 候補から除外', () => {
    assert.equal(
        isStuckCandidate({ status: 'In Progress', aiStatus: 'Decomposing', hitlLabel: true }), false,
    );
    assert.equal(
        isStuckCandidate({ status: 'In Progress', aiStatus: 'Discussing', hitlLabel: true }), false,
    );
    // 🙋 が無ければ従来どおり stuck 候補
    assert.equal(
        isStuckCandidate({ status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false }), true,
    );
});

// === 孤児 worker の自動復帰（#953） ===

test('PHASE_BY_AI_STATUS: PHASE_BY_COMMAND の全 aiStatus を逆引きできる', () => {
    for (const [command, meta] of Object.entries(PHASE_BY_COMMAND)) {
        assert.equal(PHASE_BY_AI_STATUS[meta.aiStatus], command);
    }
    assert.equal(PHASE_BY_AI_STATUS.Implementing, 'implement');
    assert.equal(PHASE_BY_AI_STATUS['Addressing Comments'], 'address-review');
    assert.equal(PHASE_BY_AI_STATUS['Running DoD'], 'verify');
});

test('liveWorkerIssuesFromSessions: autopilot-<phase>-<issue> から issue を抽出', () => {
    const live = liveWorkerIssuesFromSessions([
        'autopilot-implement-10',
        'autopilot-address-review-20', // フェーズ名にハイフンを含む
        'autopilot-daemon',            // 数字末尾でない → 無視
        'other-session-99',            // 接頭辞が違う → 無視
        '  autopilot-verify-30  ',     // 前後空白は trim
    ]);
    assert.deepEqual([...live].sort((a, b) => a - b), [10, 20, 30]);
    assert.equal(liveWorkerIssuesFromSessions(null).size, 0);
    assert.equal(liveWorkerIssuesFromSessions([]).size, 0);
});

test('IN_FLIGHT_WORK_PHASE_BY_AI_STATUS: 実作業系 AI Status → 再開フェーズの写像', () => {
    // dispatch のみが設定する in-flight AI Status を、対応する再開フェーズへ写す（#995）。
    // Creating PR は PHASE_BY_COMMAND に対応コマンドが無いので個別に implement へ。
    assert.deepEqual(IN_FLIGHT_WORK_PHASE_BY_AI_STATUS, {
        Understanding: 'understand',
        Implementing: 'implement',
        'Creating PR': 'implement',
        'Self-Reviewing': 'review',
        'Addressing Comments': 'address-review',
        'Running DoD': 'verify',
    });
});

test('selectStalledInFlightItems: worker 不在の in-flight を {issue, phase} で返す（HITL/Self-Reviewing も含む）', () => {
    const items = [
        { issue: 1, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },        // stalled
        { issue: 2, status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: false }, // 生存 worker あり → 除外
        { issue: 3, status: 'In Progress', aiStatus: 'Triaging', hitlLabel: true },             // 実作業系でない → 除外
        { issue: 4, status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false },      // 実作業系 → 含む（#995 で変更）
        { issue: 5, status: 'In Progress', aiStatus: 'Understanding', hitlLabel: false },       // stalled
        { issue: 6, status: 'Backlog', aiStatus: 'Implementing', hitlLabel: false },            // In Progress でない → 除外
        { issue: 7, status: 'In Progress', aiStatus: 'Addressing Comments', hitlLabel: true },  // #972 残渣（HITL でも含む）
    ];
    const stalled = selectStalledInFlightItems(items, new Set([2]));
    assert.deepEqual(stalled, [
        { issue: 1, phase: 'implement' },
        { issue: 4, phase: 'review' },
        { issue: 5, phase: 'understand' },
        { issue: 7, phase: 'address-review' },
    ]);
});

test('selectStalledInFlightItems: 生存 worker（liveIssues）に含まれる item は再開しない', () => {
    const items = [
        { issue: 10, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false },
        { issue: 11, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: true },
    ];
    // 両方 live なら空。片方だけ live なら残りのみ返す。
    assert.deepEqual(selectStalledInFlightItems(items, new Set([10, 11])), []);
    assert.deepEqual(selectStalledInFlightItems(items, new Set([10])), [{ issue: 11, phase: 'implement' }]);
});

// === ふつうの受け渡しと止まった worker の復帰を分ける（#2582） ===

test('handOffAiStatusFromIntents: 結果で実作業系 AI Status になったら、その値を返す', () => {
    // implement の done → In Progress + Self-Reviewing（次の tick の review は受け渡し）
    assert.equal(handOffAiStatusFromIntents([
        { field: 'Status', value: 'In Progress' }, { field: 'AI Status', value: 'Self-Reviewing' },
    ]), 'Self-Reviewing');
    // EPIC の流れの Must の直し → Addressing Comments
    assert.equal(handOffAiStatusFromIntents([{ field: 'AI Status', value: 'Addressing Comments' }]), 'Addressing Comments');
});

test('handOffAiStatusFromIntents: 実作業系でない AI Status・クリア・In Progress 以外へ動くときは null', () => {
    assert.equal(handOffAiStatusFromIntents([{ field: 'AI Status', value: null }]), null);
    assert.equal(handOffAiStatusFromIntents([{ field: 'AI Status', value: 'Awaiting Continuation' }]), null);
    assert.equal(handOffAiStatusFromIntents([
        { field: 'Status', value: 'Review' }, { field: 'AI Status', value: 'Self-Reviewing' },
    ]), null);
    assert.equal(handOffAiStatusFromIntents([{ field: 'Status', value: 'Blocked' }]), null);
    assert.equal(handOffAiStatusFromIntents(null), null);
});

test('classifyInFlightRecovery: この daemon が直前に反映した AI Status のままなら handoff', () => {
    const item = { issue: 2552, status: 'In Progress', aiStatus: 'Self-Reviewing' };
    assert.equal(classifyInFlightRecovery(item, new Map([[2552, 'Self-Reviewing']])), 'handoff');
});

test('classifyInFlightRecovery: 反映の記録が無い（daemon の再起動など）・AI Status が違うなら stalled', () => {
    const item = { issue: 2552, status: 'In Progress', aiStatus: 'Self-Reviewing' };
    assert.equal(classifyInFlightRecovery(item, new Map()), 'stalled');
    assert.equal(classifyInFlightRecovery(item, null), 'stalled');
    assert.equal(classifyInFlightRecovery(item, new Map([[2552, 'Addressing Comments']])), 'stalled');
    assert.equal(classifyInFlightRecovery({ ...item, aiStatus: 'Implementing' }, new Map([[2552, 'Self-Reviewing']])), 'stalled');
});

test('#3500: selectStalledInFlightItems は人間が止めた Issue（stopped）を起動し直さない', () => {
    const items = [
        { issue: 3470, status: 'In Progress', aiStatus: 'Implementing' },
        { issue: 3471, status: 'In Progress', aiStatus: 'Implementing' },
    ];
    assert.deepEqual(selectStalledInFlightItems(items, new Set(), new Set([3470])), [{ issue: 3471, phase: 'implement' }]);
    // stopped を渡さなければ従来どおり
    assert.equal(selectStalledInFlightItems(items, new Set()).length, 2);
});

test('#3500: pruneStopRequests は worker の居ない実作業中（In Progress + 実作業系）のあいだだけ印を残す', () => {
    const items = [
        { issue: 1, status: 'In Progress', aiStatus: 'Implementing' }, // 止めた直後 → 残す
        { issue: 2, status: 'Blocked', aiStatus: 'Implementing' }, // dispatch が Blocked にした → 捨てる
        { issue: 3, status: 'In Progress', aiStatus: 'Triaging' }, // 実作業系でない → 捨てる
        { issue: 4, status: 'In Progress', aiStatus: 'Self-Reviewing' }, // 結果が出たあとに止めた → 残す
    ];
    const kept = pruneStopRequests(new Set([1, 2, 3, 4, 5]), items); // 5 は Project に無い → 捨てる
    assert.deepEqual([...kept].sort(), [1, 4]);
    assert.deepEqual([...pruneStopRequests(null, items)], []);
    assert.deepEqual([...pruneStopRequests(new Set([1]), null)], []);
});

test('#3500: stopRequestsAfterRun は stopped で終えた run の印だけを残す', () => {
    const marks = new Set([1, 2]);
    assert.deepEqual([...stopRequestsAfterRun(marks, 1, 'stopped')].sort(), [1, 2]);
    // /stop を押したときには結果を書き終えていた（collect）→ 止めは効いていないので印を捨てる。
    // 残すと Self-Reviewing へ受け渡した item を stalled の復帰が拾わず、🙋 も無いまま止まる
    assert.deepEqual([...stopRequestsAfterRun(marks, 1, 'collect')], [2]);
    assert.deepEqual([...stopRequestsAfterRun(marks, 2, 'fail')], [1]);
    assert.deepEqual([...marks].sort(), [1, 2], '元の Set を書きかえない');
    assert.deepEqual([...stopRequestsAfterRun(null, 1, 'collect')], []);
});

test('selectStalledInFlightItems: 空入力は空配列', () => {
    assert.deepEqual(selectStalledInFlightItems(null, null), []);
    assert.deepEqual(selectStalledInFlightItems([], new Set()), []);
});

test('hitlLabelAction: non-Review reconciles toward the Issue canonical (hitlLabel)', () => {
    assert.equal(hitlLabelAction({ status: 'Blocked', hitlLabel: true }, false), 'add');
    assert.equal(hitlLabelAction({ status: 'Blocked', hitlLabel: true }, true), null);
    assert.equal(hitlLabelAction({ status: 'In Progress', hitlLabel: false }, true), 'remove');
    assert.equal(hitlLabelAction({ status: 'In Progress', hitlLabel: false }, false), null);
});

test('hitlLabelAction: Review label is human-controlled in steady-state (no re-add)', () => {
    // canonical=Yes but label removed by human (release gesture) -> do NOT re-add per-tick
    assert.equal(hitlLabelAction({ status: 'Review', hitlLabel: true }, false), null);
    // canonical=No -> still allow removal toward No
    assert.equal(hitlLabelAction({ status: 'Review', hitlLabel: false }, true), 'remove');
    // already present + canonical=Yes -> nothing to do
    assert.equal(hitlLabelAction({ status: 'Review', hitlLabel: true }, true), null);
});

test('hitlLabelAction: Review with force (authoritative handoff) sets the label', () => {
    // entering Review at handoff -> force-add the label even though status is Review
    assert.equal(hitlLabelAction({ status: 'Review', hitlLabel: true }, false, { force: true }), 'add');
    assert.equal(hitlLabelAction({ status: 'Review', hitlLabel: false }, true, { force: true }), 'remove');
});

test('labelActions: ensures autopilot label and reconciles HITL label', () => {
    // missing both labels, 🙋 canonical=Yes (non-Review) -> add both
    let d = labelActions({ status: 'Blocked', hitlLabel: true }, []);
    assert.deepEqual(d.add.sort(), [AUTOPILOT_LABEL, HITL_LABEL].sort());
    assert.deepEqual(d.remove, []);
    // autopilot present, HITL present but canonical=No -> remove HITL only
    d = labelActions({ status: 'In Progress', hitlLabel: false }, [AUTOPILOT_LABEL, HITL_LABEL]);
    assert.deepEqual(d.add, []);
    assert.deepEqual(d.remove, [HITL_LABEL]);
    // Review steady-state with canonical=Yes, HITL label absent -> leave alone, still ensure autopilot
    d = labelActions({ status: 'Review', hitlLabel: true }, []);
    assert.deepEqual(d.add, [AUTOPILOT_LABEL]);
    assert.deepEqual(d.remove, []);
});

test('renderSticky: includes marker and projects Status/AI Status/HITL/Size', () => {
    const body = renderSticky({ issue: 794, status: 'Review', aiStatus: null, hitlLabel: true, size: 'small' });
    assert.match(body, new RegExp(STICKY_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(body, /Review/);
    assert.match(body, /Yes/);
    assert.match(body, /small/);
    assert.match(body, /#794/);
    assert.match(body, /—/); // null AI Status rendered as em dash
});

test('STICKY_MARKER: canonical marker matches the contract spec', () => {
    // #809: implementation must conform to the contract-specified marker.
    assert.equal(STICKY_MARKER, '<!-- autopilot-sticky-status -->');
    // The legacy daemon (#794) marker stays recognized for absorption.
    assert.ok(LEGACY_STICKY_MARKERS.includes('<!-- autopilot:sticky -->'));
    assert.ok(STICKY_MARKERS.includes(STICKY_MARKER));
    assert.ok(STICKY_MARKERS.includes('<!-- autopilot:sticky -->'));
});

test('renderSticky: emits the canonical marker, not the legacy one', () => {
    const body = renderSticky({ issue: 1, status: 'Review', aiStatus: null, hitl: 'No', size: null });
    assert.ok(body.includes('<!-- autopilot-sticky-status -->'));
    assert.ok(!body.includes('<!-- autopilot:sticky -->'));
});

test('isStickyComment: matches both canonical and legacy markers (#809)', () => {
    assert.equal(isStickyComment('foo\n<!-- autopilot-sticky-status -->\nbar'), true);
    assert.equal(isStickyComment('foo\n<!-- autopilot:sticky -->\nbar'), true);
    assert.equal(isStickyComment('just a normal comment'), false);
    assert.equal(isStickyComment(''), false);
    assert.equal(isStickyComment(null), false);
    assert.equal(isStickyComment(undefined), false);
});

test('selectStickyCommentIds: returns ids of comments matching either marker (#809)', () => {
    const comments = [
        { id: 1, body: 'normal comment' },
        { id: 2, body: '<!-- autopilot:sticky -->\nlegacy daemon sticky' },
        { id: 3, body: 'another normal' },
        { id: 4, body: '<!-- autopilot-sticky-status -->\ncanonical sticky' },
    ];
    assert.deepEqual(selectStickyCommentIds(comments), [2, 4]);
    assert.deepEqual(selectStickyCommentIds([]), []);
    assert.deepEqual(selectStickyCommentIds(null), []);
});

test('applyIntentsToItem: applies field intents onto a copy (null clears)', () => {
    const item = { issue: 1, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, size: 'small', kind: 'Issue' };
    const out = applyIntentsToItem(item, [
        { field: 'Status', value: 'Review' },
        { field: 'AI Status', value: null },
    ]);
    assert.equal(out.status, 'Review');
    assert.equal(out.aiStatus, null);
    assert.equal(out.hitlLabel, false); // HITL はラベルなので intent では触らない
    assert.equal(out.size, 'small'); // untouched
    assert.equal(item.status, 'In Progress'); // original not mutated
});

test('applyIntentsToItem composes with applyResult + hitlDesireFromResult (review handoff)', () => {
    const item = { issue: 1, status: 'In Progress', aiStatus: 'Self-Reviewing', hitlLabel: false, kind: 'Issue' };
    const result = {
        issue: 1, phase: 'review', signal: 'done', summary: 's',
        nextStatus: 'Review', nextAiStatus: null, hitl: true,
    };
    // daemon は結果から導いた HITL 希望を hitlLabel として item に載せてから投影する（#813）
    const out = applyIntentsToItem({ ...item, hitlLabel: hitlDesireFromResult(result) }, applyResult(result));
    assert.equal(out.status, 'Review');
    assert.equal(out.hitlLabel, true);
    assert.equal(desiredDraft(out), false); // -> Ready for review
});

// ---- DoD handoff (#821) ----

test('phaseForItem: DoD still 🙋 ラベルあり -> null (human/host turn)', () => {
    assert.equal(phaseForItem({ status: 'DoD', hitlLabel: true }), null);
});

test('phaseForItem: DoD released (🙋 removed) -> address-review (NG 差し戻し・#821)', () => {
    // Review と対称: DoD で人間が NG 判断して 🙋 を外したら address-review へ
    assert.equal(phaseForItem({ status: 'DoD', hitlLabel: false }), 'address-review');
});

test('phaseForItem: DoD released via PR label only (OR semantics) -> address-review (#821)', () => {
    const item = { status: 'DoD', hitlLabel: true };
    const ctx = { hitlSignals: { issueLabel: true, prLabel: false } };
    assert.equal(phaseForItem(item, ctx), 'address-review');
});

test('phaseForItem: DoD with all HITL signals waiting -> null', () => {
    const item = { status: 'DoD', hitlLabel: true };
    const ctx = { hitlSignals: { issueLabel: true, prLabel: true } };
    assert.equal(phaseForItem(item, ctx), null);
});

test('hitlLabelAction: DoD steady-state does NOT re-add a human-removed label (#821)', () => {
    // canonical=Yes but label removed by human (NG 差し戻しジェスチャ) -> do NOT re-add per-tick
    assert.equal(hitlLabelAction({ status: 'DoD', hitlLabel: true }, false), null);
    // canonical=No -> still allow removal toward No
    assert.equal(hitlLabelAction({ status: 'DoD', hitlLabel: false }, true), 'remove');
});

test('hitlLabelAction: DoD with force (authoritative) sets the label', () => {
    assert.equal(hitlLabelAction({ status: 'DoD', hitlLabel: true }, false, { force: true }), 'add');
});

test('renderSticky: DoD adds a 1-line handoff pointer (separate comment, not overwritten)', () => {
    const body = renderSticky({ issue: 821, status: 'DoD', aiStatus: null, hitlLabel: true, size: 'small' });
    assert.match(body, /動作の確認/);
    assert.match(body, /［画面を見る］/, '画面を撮った小さな PR には、引き継ぎのコメントが無い（#6118）');
    assert.match(body, /autopilot:dod-handoff/);
    // sticky body itself keeps its own marker (it is not the handoff comment)
    assert.match(body, new RegExp(STICKY_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('renderSticky: non-DoD has no handoff pointer', () => {
    const body = renderSticky({ issue: 1, status: 'Review', aiStatus: null, hitlLabel: true, size: null });
    assert.ok(!/dod-handoff/.test(body));
    const shooting = renderSticky({ issue: 1, status: 'DoD', aiStatus: 'Running DoD', hitlLabel: false });
    assert.ok(/画面を撮/.test(shooting) && !/dod-handoff/.test(shooting), '画面を撮る前は、AI の番だと書く（#6118）');
});

test('dodHandoffMarker / isDodHandoffComment / hasDodHandoffComment', () => {
    assert.equal(dodHandoffMarker(631, 818), '<!-- autopilot:dod-handoff issue=631 pr=818 -->');
    assert.equal(isDodHandoffComment('<!-- autopilot:dod-handoff issue=1 pr=2 -->\n...'), true);
    // 接頭辞のみで判定（issue/pr 番号に依存しない＝冪等チェックに使える）
    assert.equal(isDodHandoffComment('<!-- autopilot:dod-handoff -->'), true);
    assert.equal(isDodHandoffComment('just a comment'), false);
    assert.equal(isDodHandoffComment(''), false);
    assert.equal(isDodHandoffComment(null), false);
    assert.equal(hasDodHandoffComment([{ body: 'x' }, { body: '<!-- autopilot:dod-handoff issue=1 pr=2 -->' }]), true);
    assert.equal(hasDodHandoffComment([{ body: 'x' }, { body: 'y' }]), false);
    assert.equal(hasDodHandoffComment([]), false);
    assert.equal(hasDodHandoffComment(null), false);
});

test('extractPreviewUrl: finds the branch preview URL from CI comments', () => {
    const comments = [
        { body: 'some build log' },
        { body: '🚀 Preview deployed (stg API): https://preview.smalruby.app/topic-autopilot-631/' },
    ];
    assert.equal(extractPreviewUrl(comments), 'https://preview.smalruby.app/topic-autopilot-631/');
    assert.equal(
        extractPreviewUrl([{ body: 'see https://preview.smalruby.app/develop/)' }]),
        'https://preview.smalruby.app/develop/',
    );
    assert.equal(extractPreviewUrl([{ body: 'no url here' }]), null);
    assert.equal(extractPreviewUrl([]), null);
    assert.equal(extractPreviewUrl(null), null);
});

test('extractPreviewUrl: ignores the stopped GitHub Pages preview (#1345)', () => {
    // 旧プレビューはもう更新されない（prod の API も見る）ので、DoD に使わせない。
    const comments = [
        { body: '🚀 Preview deployed: https://smalruby.jp/smalruby3-editor/topic/autopilot-1344/' },
    ];
    assert.equal(extractPreviewUrl(comments), null);
    assert.equal(
        extractPreviewUrl([
            ...comments,
            { body: '🚀 Preview deployed (stg API): https://preview.smalruby.app/topic-autopilot-1344/' },
        ]),
        'https://preview.smalruby.app/topic-autopilot-1344/',
    );
});

test('extractDodChecklist: extracts the DoD section until the next heading', () => {
    const body = [
        '## 概要', 'foo', '', '## DoD', '', '- [ ] item A', '- [ ] item B', '', '## 備考', 'bar',
    ].join('\n');
    const checklist = extractDodChecklist(body);
    assert.match(checklist, /- \[ \] item A/);
    assert.match(checklist, /- \[ \] item B/);
    assert.ok(!/概要/.test(checklist));
    assert.ok(!/備考/.test(checklist)); // 次の見出しで打ち切る
});

test('extractDodChecklist: missing section -> null', () => {
    assert.equal(extractDodChecklist('## 概要\nno dod here'), null);
    assert.equal(extractDodChecklist(''), null);
    assert.equal(extractDodChecklist(null), null);
});

test('needsDodHandoff: DoD + PR + not yet generated -> true; otherwise false (idempotent)', () => {
    const leaf = { status: 'DoD', kind: 'Issue' };
    assert.equal(needsDodHandoff(leaf, { hasHandoffComment: false, hasPr: true }), true);
    // 生成済み -> false（二重投稿しない）
    assert.equal(needsDodHandoff(leaf, { hasHandoffComment: true, hasPr: true }), false);
    // PR 無し -> false
    assert.equal(needsDodHandoff(leaf, { hasHandoffComment: false, hasPr: false }), false);
    // DoD 以外 -> false
    assert.equal(needsDodHandoff({ status: 'Review', kind: 'Issue' }, { hasHandoffComment: false, hasPr: true }), false);
    // EPIC -> false（実装 PR を持たない）
    assert.equal(needsDodHandoff({ status: 'DoD', kind: 'EPIC' }, { hasHandoffComment: false, hasPr: true }), false);
    assert.equal(needsDodHandoff(null, { hasHandoffComment: false, hasPr: true }), false);
});

test('dodHandoffBody: includes marker, preview URL, checklist, headful steps, report exits', () => {
    const body = dodHandoffBody({
        issue: 631, pr: 818, repo: 'smalruby/smalruby3-editor', branch: 'topic/autopilot-631',
        previewUrl: 'https://preview.smalruby.app/topic-autopilot-631/',
        dodChecklist: '- [ ] ボタンが表示される\n- [ ] クリックでキャッシュ',
    });
    // 冪等判定に使うマーカー
    assert.match(body, /<!-- autopilot:dod-handoff issue=631 pr=818 -->/);
    // プレビュー URL
    assert.match(body, /https:\/\/preview\.smalruby\.app\/topic-autopilot-631\//);
    // Issue の DoD チェックリストの転記
    assert.match(body, /- \[ \] ボタンが表示される/);
    // 定型 headful 手順
    assert.match(body, /\?no_beforeunload=1/);
    assert.match(body, /headful/);
    assert.match(body, /tmp\//);
    assert.match(body, /docs\/<feature>\/screenshots\//);
    assert.match(body, /\.env/); // 秘密情報はローカル .env 参照
    // 報告の出口（OK / NG→address-review / 判断に迷う）
    assert.match(body, /すべて OK/);
    assert.match(body, /address-review/);
    assert.match(body, /🙋 HITL/);
    // PR/Issue 参照
    assert.match(body, /#818/);
    assert.match(body, /#631/);
    assert.match(body, /topic\/autopilot-631/);
});

test('dodHandoffBody: graceful fallbacks when previewUrl / checklist are missing', () => {
    const body = dodHandoffBody({ issue: 5, pr: 9, previewUrl: null, dodChecklist: null });
    assert.match(body, /<!-- autopilot:dod-handoff issue=5 pr=9 -->/);
    assert.match(body, /プレビュー URL を CI コメントから取得できませんでした/);
    assert.match(body, /DoD チェックリストが見つかりませんでした/);
    // repo/branch 省略でも壊れない
    assert.match(body, /#9/);
});

const cfg = { ...DEFAULT_WATCHDOG };

test('evaluate: result present -> collect (highest priority)', () => {
    const a = evaluate({ resultPresent: true, ready: false, dead: true, elapsedMs: 9e9, idleMs: 9e9, restarts: 0 }, cfg);
    assert.equal(a.action, 'collect');
});

test('evaluate: tMax exceeded -> fail (課題3)', () => {
    const a = evaluate({ resultPresent: false, ready: true, dead: false, elapsedMs: cfg.tMaxMs + 1, idleMs: 0, restarts: 0 }, cfg);
    assert.equal(a.action, 'fail');
});

test('evaluate: dead without result -> restart, then fail at limit (課題4)', () => {
    const base = { resultPresent: false, ready: true, dead: true, elapsedMs: 1000, idleMs: 0 };
    assert.equal(evaluate({ ...base, restarts: 0 }, cfg).action, 'restart');
    assert.equal(evaluate({ ...base, restarts: cfg.maxRestarts }, cfg).action, 'fail');
});

test('evaluate: not ready within tReady -> restart (課題1)', () => {
    const a = evaluate({ resultPresent: false, ready: false, dead: false, elapsedMs: cfg.tReadyMs + 1, idleMs: 0, restarts: 0 }, cfg);
    assert.equal(a.action, 'restart');
});

test('evaluate: ready but idle beyond tIdle -> restart (課題2)', () => {
    const a = evaluate({ resultPresent: false, ready: true, dead: false, elapsedMs: 5000, idleMs: cfg.tIdleMs + 1, restarts: 0 }, cfg);
    assert.equal(a.action, 'restart');
});

test('evaluate: normal in-progress -> wait', () => {
    const a = evaluate({ resultPresent: false, ready: true, dead: false, elapsedMs: 5000, idleMs: 1000, restarts: 0 }, cfg);
    assert.equal(a.action, 'wait');
});

test('evaluate: 対話プロンプトが tPromptMs 継続 -> hitl（質問させず即打ち切り）', () => {
    const a = evaluate({
        resultPresent: false, ready: true, dead: false, elapsedMs: 5000, idleMs: 1000, restarts: 0,
        promptingMs: cfg.tPromptMs + 1,
    }, cfg);
    assert.equal(a.action, 'hitl');
});

test('evaluate: プロンプトが短時間（tPromptMs 未満）なら wait（誤検知しない）', () => {
    const a = evaluate({
        resultPresent: false, ready: true, dead: false, elapsedMs: 5000, idleMs: 1000, restarts: 0,
        promptingMs: 1000,
    }, cfg);
    assert.equal(a.action, 'wait');
});

test('evaluate: 結果ファイルがあればプロンプト検知より優先して collect', () => {
    const a = evaluate({
        resultPresent: true, ready: true, dead: false, elapsedMs: 5000, idleMs: 0, restarts: 0,
        promptingMs: cfg.tPromptMs + 1,
    }, cfg);
    assert.equal(a.action, 'collect');
});

test('PROMPT_RE: 許可/確認/選択ダイアログを検知し、通常出力は誤検知しない', () => {
    // 実際に worker が停止したプロンプト群
    assert.match('❯ 1. Yes\n  2. No\n Esc to cancel · Tab to amend', PROMPT_RE);
    assert.match('Do you want to proceed?', PROMPT_RE);
    assert.match('Do you want to create comment.md?', PROMPT_RE);
    // 通常の作業ログは誤検知しない
    assert.doesNotMatch('Ran 3 shell commands, read 2 files', PROMPT_RE);
    assert.doesNotMatch('● The logic chain is coherent.', PROMPT_RE);
});

// === #827: Issue 本文からの base ブランチ宣言の抽出 ===

test('parseBaseBranch: 宣言が無ければ null（= 既定 develop）', () => {
    assert.equal(parseBaseBranch(''), null);
    assert.equal(parseBaseBranch(null), null);
    assert.equal(parseBaseBranch('ふつうの issue 本文。develop で実装する。'), null);
});

test('parseBaseBranch: autopilot-base ディレクティブ（最優先）', () => {
    assert.equal(parseBaseBranch('autopilot-base: topic/koshien-epic-738'), 'topic/koshien-epic-738');
    assert.equal(parseBaseBranch('<!-- autopilot-base: `feature/x` -->'), 'feature/x');
    assert.equal(parseBaseBranch('blah\nAutopilot-Base:  topic/abc \nblah'), 'topic/abc');
});

test('parseBaseBranch: 「## ベースブランチ」セクション（#827 形式）', () => {
    const body = [
        '## やること', '...',
        '## ベースブランチ', '',
        '- **`topic/koshien-epic-738`**（Epic #738 の一部。PR はこの epic ブランチを対象にする）',
        '## 関連',
    ].join('\n');
    assert.equal(parseBaseBranch(body), 'topic/koshien-epic-738');
});

test('parseBaseBranch: 英語 "Base branch" ラベルも認識', () => {
    assert.equal(parseBaseBranch('Base branch\n`topic/foo-bar`'), 'topic/foo-bar');
});

test('parseBaseBranch: ディレクティブはセクションより優先', () => {
    const body = 'autopilot-base: topic/win\n## ベースブランチ\n- `topic/lose`';
    assert.equal(parseBaseBranch(body), 'topic/win');
});

test('parseBaseBranch: ディレクティブは行頭のみ反応（本文中の言及では発火しない）', () => {
    // 例: 「この修正を autopilot に任せる」Issue の説明に仕様として書かれた場合
    assert.equal(parseBaseBranch('説明のために autopilot-base: topic/x と書くとブランチを指定できる'), null);
    assert.equal(parseBaseBranch('- リスト内の autopilot-base: topic/x も無効'), null);
    // 行頭なら反応する（HTML コメントも行頭からなら可）
    assert.equal(parseBaseBranch('前置き\nautopilot-base: topic/ok\n後書き'), 'topic/ok');
    assert.equal(parseBaseBranch('前置き\n<!-- autopilot-base: topic/ok -->'), 'topic/ok');
    // 行頭に空白があるものは行頭扱いしない
    assert.equal(parseBaseBranch('  autopilot-base: topic/indented'), null);
});

test('parseBaseBranch: セクションは行頭ラベル + 同一行 : `branch`（DoD 形式）も認識', () => {
    assert.equal(parseBaseBranch('ベースブランチ: `develop`'), 'develop');
    assert.equal(parseBaseBranch('base branch: `develop`'), 'develop');
    assert.equal(parseBaseBranch('ベースブランチ: develop'), 'develop');
});

test('parseBaseBranch: 識別子/改行跨ぎで誤マッチしない（#938/#941 回帰）', () => {
    // #938 再現: 本文が `parseBaseBranch`/`baseBranch` に言及し、後続行にバッククォート語がある
    assert.equal(
        parseBaseBranch('本文で `parseBaseBranch` / `baseBranch` に言及。\n実装は `directiveLogin` を使う。'),
        null,
    );
    // #941 自己参照: 識別子の言及 + 後続行の `.claude/...` バッククォート語を base と誤認しない
    assert.equal(
        parseBaseBranch(
            '識別子 parseBaseBranch / baseBranch（"BaseBranch" を含む）\n' +
                '変更は `tools/autopilot/**` のみ。\n' +
                '`.claude/rules/autopilot/prompts.md` を整合。',
        ),
        null,
    );
    // camelCase 識別子 baseBranch が行頭にあっても、区切り必須なので拾わない
    assert.equal(parseBaseBranch('baseBranch を修正する。\n`develop` で動かす。'), null);
    // ラベル行の後に内容行があれば打ち切る（後続の無関係なバッククォート語を拾わない）
    assert.equal(parseBaseBranch('## ベースブランチ\nなにか説明の行。\n`topic/should-not`'), null);
});

test('directivesOnFetchFailure: キャッシュが無ければ unavailable（fail-closed・#1309）', () => {
    const d = directivesOnFetchFailure(undefined, 5000, 1000);
    assert.equal(d.unavailable, true);
    assert.deepEqual(d.after, []);
    assert.equal(d.base, null);
    assert.equal(d.at, 4000); // TTL 切れ → 次回すぐ取り直す
    assert.equal(directivesBlockDispatch(d), true);
});

test('directivesOnFetchFailure: 前回のエントリがあればその内容を使う（#1309）', () => {
    const cached = { base: 'topic/x', after: [9], assignee: 'me', at: 100 };
    const d = directivesOnFetchFailure(cached, 5000, 1000);
    assert.equal(d.base, 'topic/x');
    assert.deepEqual(d.after, [9]);
    assert.equal(d.assignee, 'me');
    assert.equal(d.stale, true);
    assert.equal(d.unavailable, undefined);
    assert.equal(d.at, 4000);
    assert.equal(directivesBlockDispatch(d), false);
    // 前回も取得失敗（unavailable）なら引き続き unavailable
    assert.equal(directivesOnFetchFailure({ ...d, unavailable: true }, 6000, 1000).unavailable, true);
});

test('directiveIssuesToForget: worker の Issue と、作った sub-issue の本文のキャッシュを捨てる（#3486）', () => {
    assert.deepStrictEqual(directiveIssuesToForget(5, null), [5]);
    assert.deepStrictEqual(directiveIssuesToForget(5, { signal: 'done' }), [5]);
    assert.deepStrictEqual(directiveIssuesToForget(5, { createdSubIssues: [6, 7, 5, '8', 'x', 0] }), [5, 6, 7, 8]);
});

test('directivesBlockDispatch: 取得できたエントリは dispatch を止めない', () => {
    assert.equal(directivesBlockDispatch({ base: null, after: [], assignee: null, at: 0 }), false);
    assert.equal(directivesBlockDispatch(undefined), true);
});

test('parseAfterIssues: 行頭の autopilot-after 宣言から依存 Issue を抽出', () => {
    assert.deepEqual(parseAfterIssues('autopilot-after: #123'), [123]);
    assert.deepEqual(parseAfterIssues('autopilot-after: #12, #34 56'), [12, 34, 56]);
    assert.deepEqual(parseAfterIssues('<!-- autopilot-after: #7 -->'), [7]);
    // 複数行の宣言は合算・重複除去
    assert.deepEqual(parseAfterIssues('autopilot-after: #1\n本文\nautopilot-after: #2 #1'), [1, 2]);
    // 行頭以外の言及では発火しない
    assert.deepEqual(parseAfterIssues('説明: autopilot-after: #99 と書ける'), []);
    assert.deepEqual(parseAfterIssues(''), []);
    assert.deepEqual(parseAfterIssues(null), []);
});

test('parseAfterIssues: 説明用の安全表記（スペース入り・非行頭）は依存として拾わない', () => {
    // ⚠️ 自己参照の罠の回帰テスト（#898）:
    // 機能を説明する Issue/ドキュメント/プロンプトが依存ディレクティブを「例示」しても、
    // 本物の依存として誤検出してはならない。安全な書き方が実際に no-match であることを固定する。

    // 1. スペース入り表記（autopilot - after）はコロン前で切れるので発火しない
    assert.deepEqual(parseAfterIssues('autopilot - after: #12 と書くと直列化できる'), []);
    assert.deepEqual(parseAfterIssues('autopilot -after: #34'), []);

    // 2. 行頭でない言及（インデント含む）は発火しない
    assert.deepEqual(parseAfterIssues('  autopilot-after: #56'), []);
    assert.deepEqual(parseAfterIssues('- autopilot-after: #78 のように書く'), []);
    assert.deepEqual(parseAfterIssues('例: `autopilot-after: #90` を行頭に置く'), []);

    // 3. 複数行の文書中で、本物の宣言（行頭）だけを拾い、説明用の言及は無視する
    const doc = [
        '依存の書き方を説明する。',
        '`autopilot-after: #999` のように書く（このバッククォート囲みは拾われない）。',
        'autopilot - after: #888 のようにスペース入りでも安全。',
        'autopilot-after: #123',
    ].join('\n');
    assert.deepEqual(parseAfterIssues(doc), [123]);
});

test('parseAssigneeDirective: 行頭の autopilot-assignee 宣言から login を抽出', () => {
    assert.equal(parseAssigneeDirective('autopilot-assignee: takaokouji'), 'takaokouji');
    // @ 付きも許容
    assert.equal(parseAssigneeDirective('autopilot-assignee: @takaokouji'), 'takaokouji');
    // 行頭 HTML コメント内も可
    assert.equal(parseAssigneeDirective('<!-- autopilot-assignee: someone -->'), 'someone');
    // 大文字小文字は無視（ディレクティブ名自体）
    assert.equal(parseAssigneeDirective('Autopilot-Assignee:  Bob-2 '), 'Bob-2');
    // 複数行あれば最初の一致
    assert.equal(
        parseAssigneeDirective('autopilot-assignee: first\n本文\nautopilot-assignee: second'),
        'first',
    );
    // 無ければ null
    assert.equal(parseAssigneeDirective(''), null);
    assert.equal(parseAssigneeDirective(null), null);
    assert.equal(parseAssigneeDirective('ふつうの本文。担当は takaokouji です。'), null);
});

test('parseAssigneeDirective: 行頭でない言及では発火しない（説明用の安全表記）', () => {
    assert.equal(parseAssigneeDirective('説明のために autopilot-assignee: bob と書く'), null);
    assert.equal(parseAssigneeDirective('- リスト内の `autopilot-assignee: bob` も無効'), null);
    assert.equal(parseAssigneeDirective('  autopilot-assignee: indented'), null);
});

test('resolveOwner: ディレクティブが assignees に含まれれば採用、無ければ辞書順先頭', () => {
    // 指定が assignees に有る → 採用
    assert.equal(resolveOwner(['aaa', 'bbb'], 'bbb'), 'bbb');
    // 大文字小文字を無視して一致（元 assignees の表記を返す）
    assert.equal(resolveOwner(['aaa', 'Bbb'], 'BBB'), 'Bbb');
    // 指定が assignees に無い → 無視して辞書順先頭
    assert.equal(resolveOwner(['aaa', 'bbb'], 'takaokouji'), 'aaa');
    // 未指定 → 辞書順先頭
    assert.equal(resolveOwner(['zeta', 'alpha'], null), 'alpha');
    assert.equal(resolveOwner(['zeta', 'alpha'], undefined), 'alpha');
    // 空/未 assign → null
    assert.equal(resolveOwner([], 'bbb'), null);
    assert.equal(resolveOwner(undefined, 'bbb'), null);
});

test('itemOwner: assigneeDirective が assignees に含まれればそれを優先（#938・後方互換）', () => {
    // ディレクティブ指定が assignees に含まれる → 優先
    assert.equal(itemOwner({ assignees: ['aaa', 'bbb'], assigneeDirective: 'bbb' }), 'bbb');
    // ディレクティブが assignees に無い → 無視して辞書順先頭
    assert.equal(itemOwner({ assignees: ['aaa', 'bbb'], assigneeDirective: 'ccc' }), 'aaa');
    // assigneeDirective 未設定（従来の item 形）は従来どおり辞書順先頭
    assert.equal(itemOwner({ assignees: ['zeta', 'alpha'] }), 'alpha');
});

test('isAssignee: login が Assignees のいずれかであれば true（オーナーに限らない・#938）', () => {
    // 自分がオーナーでなくても Assignees に含まれていれば true（board 観察ユースケース）
    assert.equal(isAssignee({ assignees: ['aaa', 'me'] }, 'me'), true);
    assert.equal(isAssignee({ assignees: ['aaa', 'me'] }, 'aaa'), true);
    // 大文字小文字は無視
    assert.equal(isAssignee({ assignees: ['Me'] }, 'me'), true);
    // 含まれない / 未 assign → false
    assert.equal(isAssignee({ assignees: ['other'] }, 'me'), false);
    assert.equal(isAssignee({ assignees: [] }, 'me'), false);
    // login 未指定（従来運用）→ 全件許可
    assert.equal(isAssignee({ assignees: [] }, null), true);
    assert.equal(isAssignee({ assignees: ['someone'] }, null), true);
});

test('unresolvedAfterIssues: closed or 終端 Status の依存は解決済み', () => {
    const ctx = {
        closedSet: new Set([10]),
        statusByIssue: { 11: 'Close', 12: 'In Progress', 13: 'Done' },
    };
    // 10=closed, 11=Close, 13=Done は解決済み。12=In Progress と 99=不明 は未解決
    assert.deepEqual(unresolvedAfterIssues([10, 11, 12, 13, 99], ctx), [12, 99]);
    assert.deepEqual(unresolvedAfterIssues([], ctx), []);
    // 情報が無い依存は保守的に「未完了」扱い
    assert.deepEqual(unresolvedAfterIssues([10], {}), [10]);
    // closedSet が配列でも動く
    assert.deepEqual(unresolvedAfterIssues([10, 12], { closedSet: [10] }), [12]);
});

// === プロンプト起動メッセージ（Skill スラッシュではなくファイル参照） ===

test('phasePromptCommand: プロンプトファイルを Read させ Issue 番号を含む（スラッシュではない）', () => {
    const cmd = phasePromptCommand('autopilot-triage', 833);
    assert.match(cmd, /tools\/autopilot\/prompts\/autopilot-triage\.md/);
    assert.match(cmd, /AUTOPILOT_ISSUE=833/);
    assert.ok(!cmd.startsWith('/'), 'スラッシュコマンドではない');
});

// === 協調的チェックポイント（EPIC #906・基盤 leaf #910） ===

test('AWAITING_CONTINUATION_STATUS: 新 AI Status 定数', () => {
    assert.equal(AWAITING_CONTINUATION_STATUS, 'Awaiting Continuation');
});

test('isCheckpointResult: signal=hitl + nextAiStatus=Awaiting Continuation のときだけ true', () => {
    assert.equal(
        isCheckpointResult({ signal: 'hitl', nextAiStatus: 'Awaiting Continuation' }), true,
    );
    assert.equal(isCheckpointResult({ signal: 'hitl', nextAiStatus: null }), false);
    assert.equal(isCheckpointResult({ signal: 'hitl', reason: 'x' }), false);
    assert.equal(isCheckpointResult({ signal: 'done', nextAiStatus: 'Awaiting Continuation' }), false);
    assert.equal(isCheckpointResult(null), false);
    assert.equal(isCheckpointResult(undefined), false);
});

test('continuationFilePath: tmp/autopilot-continuation-<issue>.md の規約', () => {
    assert.equal(continuationFilePath(910), 'tmp/autopilot-continuation-910.md');
    assert.equal(continuationFilePath('852'), 'tmp/autopilot-continuation-852.md');
});

test('continuationMarker / parseContinuationMarker: ラウンドトリップ', () => {
    const marker = continuationMarker(852, 'implement', 2);
    assert.equal(marker, '<!-- autopilot-continuation issue=852 phase=implement iteration=2 -->');
    assert.deepEqual(parseContinuationMarker(marker), { issue: 852, phase: 'implement', iteration: 2 });
    assert.deepEqual(parseContinuationMarker(`${marker}\n## 完了済み\n- foo\n`), {
        issue: 852, phase: 'implement', iteration: 2,
    });
});

test('parseContinuationMarker: マッチしなければ null', () => {
    assert.equal(parseContinuationMarker(''), null);
    assert.equal(parseContinuationMarker(null), null);
    assert.equal(parseContinuationMarker('not a marker'), null);
    assert.equal(parseContinuationMarker('<!-- autopilot-continuation issue=1 -->'), null);
});

test('parseContinuationFile: 完全なファイルを解析する（EPIC #906 の固定フォーマット）', () => {
    const content = [
        continuationMarker(852, 'implement', 1),
        '## 完了済み',
        '- deck 1〜3 の実装',
        '- 単体テスト追加',
        '',
        '## 残タスク',
        '- deck 4〜6 の実装',
        '- Playwright での動作確認',
        '',
        '## 次の一手',
        'deck 4 のスクリーンショット撮影から再開する。',
        '',
        '## 継続して安全か',
        'はい: WIP はコミット済みで、状態は綺麗。',
    ].join('\n');
    const parsed = parseContinuationFile(content);
    assert.deepEqual(parsed, {
        issue: 852,
        phase: 'implement',
        iteration: 1,
        completed: ['deck 1〜3 の実装', '単体テスト追加'],
        remaining: ['deck 4〜6 の実装', 'Playwright での動作確認'],
        nextStep: 'deck 4 のスクリーンショット撮影から再開する。',
        safeToContinue: true,
        reason: 'WIP はコミット済みで、状態は綺麗。',
    });
});

test('parseContinuationFile: 「いいえ」も解析できる', () => {
    const content = [
        continuationMarker(852, 'implement', 3),
        '## 継続して安全か',
        'いいえ: コンフリクトが残っており危険。',
    ].join('\n');
    const parsed = parseContinuationFile(content);
    assert.equal(parsed.safeToContinue, false);
    assert.equal(parsed.reason, 'コンフリクトが残っており危険。');
});

test('parseContinuationFile: 見出しが欠けていても落ちない（壊れたファイルへのフォールバック）', () => {
    assert.deepEqual(parseContinuationFile(''), {
        issue: null, phase: null, iteration: null,
        completed: [], remaining: [], nextStep: null, safeToContinue: null, reason: null,
    });
    assert.deepEqual(parseContinuationFile(null), {
        issue: null, phase: null, iteration: null,
        completed: [], remaining: [], nextStep: null, safeToContinue: null, reason: null,
    });
    // マーカーだけあり本文が空
    const marker = continuationMarker(1, 'review', 1);
    const parsed = parseContinuationFile(marker);
    assert.equal(parsed.issue, 1);
    assert.equal(parsed.phase, 'review');
    assert.deepEqual(parsed.completed, []);
    assert.equal(parsed.safeToContinue, null);
});

test('checkpointIterationDecision: 上限内は continue、超過で escalate', () => {
    assert.equal(checkpointIterationDecision(1).action, 'continue');
    assert.equal(checkpointIterationDecision(DEFAULT_MAX_CHECKPOINT_ITERATIONS).action, 'continue');
    assert.equal(checkpointIterationDecision(DEFAULT_MAX_CHECKPOINT_ITERATIONS + 1).action, 'escalate');
    assert.equal(checkpointIterationDecision(10).action, 'escalate');
    // カスタム上限
    assert.equal(checkpointIterationDecision(2, 1).action, 'escalate');
    assert.equal(checkpointIterationDecision(1, 1).action, 'continue');
    // 不正値は 0 として扱う（安全側）
    assert.equal(checkpointIterationDecision(NaN).action, 'continue');
    assert.equal(checkpointIterationDecision(undefined).action, 'continue');
});

test('DEFAULT_MAX_CHECKPOINT_ITERATIONS: EPIC #906 で確定した既定値 3', () => {
    assert.equal(DEFAULT_MAX_CHECKPOINT_ITERATIONS, 3);
});

test('shouldSignalCheckpoint: soft-limit 超過かつ未送信・ready・生存中のときだけ true', () => {
    const base = { ready: true, dead: false, resultPresent: false, softSignalSent: false };
    assert.equal(shouldSignalCheckpoint({ ...base, elapsedMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS + 1 }), true);
    assert.equal(shouldSignalCheckpoint({ ...base, elapsedMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS - 1 }), false);
    // 既に送信済みなら多重送信しない
    assert.equal(
        shouldSignalCheckpoint({ ...base, elapsedMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS + 1, softSignalSent: true }),
        false,
    );
    // 結果ファイルが既にあるなら送らない（collect が優先）
    assert.equal(
        shouldSignalCheckpoint({ ...base, elapsedMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS + 1, resultPresent: true }),
        false,
    );
    // 死んでいるなら送らない
    assert.equal(
        shouldSignalCheckpoint({ ...base, elapsedMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS + 1, dead: true }),
        false,
    );
    // まだ ready でないなら送らない
    assert.equal(
        shouldSignalCheckpoint({ ...base, elapsedMs: DEFAULT_CHECKPOINT_SOFT_LIMIT_MS + 1, ready: false }),
        false,
    );
    // カスタム tSoftMs
    assert.equal(shouldSignalCheckpoint({ ...base, elapsedMs: 100 }, { tSoftMs: 50 }), true);
    assert.equal(shouldSignalCheckpoint(null), false);
});

test('CHECKPOINT_SIGNAL_MESSAGE: worker への checkpoint 信号文言（#911）', () => {
    assert.equal(
        CHECKPOINT_SIGNAL_MESSAGE,
        '⏰ 残り約8分。新しい大きな作業を始めず、安全な区切りで停止して checkpoint 手順を実行して',
    );
});

test('continuationCommentBody: 解析済み continuation からマーカー付きコメント本文を組み立てる（#912）', () => {
    const parsed = parseContinuationFile([
        continuationMarker(912, 'implement', 2),
        '## 完了済み',
        '- daemon.js の下調べ',
        '',
        '## 残タスク',
        '- checkpoint 処理の実装',
        '',
        '## 次の一手',
        'applyCheckpointHandling を実装する。',
        '',
        '## 継続して安全か',
        'はい: WIP はコミット済み。',
    ].join('\n'));
    const body = continuationCommentBody(parsed);
    assert.ok(body.startsWith(CHECKPOINT_CONTINUATION_COMMENT_MARKER));
    assert.match(body, /2 回目/);
    assert.match(body, /`implement`/);
    assert.match(body, /- daemon\.js の下調べ/);
    assert.match(body, /- checkpoint 処理の実装/);
    assert.match(body, /applyCheckpointHandling を実装する。/);
    assert.match(body, /はい: WIP はコミット済み。/);
    assert.match(body, /🙋 HITL.*外すと.*implement.*再開/);
});

test('continuationCommentBody: 欠けたフィールドはフォールバック文言になる（壊れたファイル対策）', () => {
    const body = continuationCommentBody({
        issue: null, phase: null, iteration: null,
        completed: [], remaining: [], nextStep: null, safeToContinue: null, reason: null,
    });
    assert.match(body, /`implement`/); // phase フォールバック
    assert.match(body, /1 回目/); // iteration フォールバック
    assert.match(body, /_\(なし\)_/);
    assert.match(body, /_\(記載なし\)_/);
    assert.match(body, /はい/); // safeToContinue=null はデフォルト「はい」扱い
});

test('continuationCommentBody: safeToContinue=false は「いいえ」+ reason を表示する', () => {
    const body = continuationCommentBody({
        phase: 'implement', iteration: 3, completed: [], remaining: [],
        nextStep: null, safeToContinue: false, reason: 'コンフリクトが残っている',
    });
    assert.match(body, /いいえ: コンフリクトが残っている/);
});

test('DEFAULT_WATCHDOG.tSoftMs: 既定は DEFAULT_CHECKPOINT_SOFT_LIMIT_MS と同値（#911）', () => {
    assert.equal(DEFAULT_WATCHDOG.tSoftMs, DEFAULT_CHECKPOINT_SOFT_LIMIT_MS);
});

test('DEFAULT_WATCHDOG: 1 回の run は既定 60 分、checkpoint 信号は 52 分', () => {
    assert.equal(DEFAULT_WATCHDOG.tMaxMs, 60 * 60 * 1000);
    assert.equal(DEFAULT_RUN_MAX_MS, 60 * 60 * 1000);
    assert.equal(DEFAULT_CHECKPOINT_SOFT_LIMIT_MS, 52 * 60 * 1000);
});

test('watchdogFromSettings: 分単位の settings を runner の ms に変える', () => {
    const min = 60 * 1000;
    assert.deepEqual(watchdogFromSettings(), { tMaxMs: 60 * min, tSoftMs: 52 * min, stuckMs: 65 * min });
    assert.deepEqual(watchdogFromSettings({ maxMinutes: 90, softMinutes: 80 }), {
        tMaxMs: 90 * min,
        tSoftMs: 80 * min,
        stuckMs: 95 * min,
    });
    // softMinutes を省くと max − 8 分
    assert.equal(watchdogFromSettings({ maxMinutes: 45 }).tSoftMs, 37 * min);
    // 不正な値は既定に戻す（soft が max 以上・0 以下・数でない）
    assert.equal(watchdogFromSettings({ maxMinutes: 60, softMinutes: 60 }).tSoftMs, 52 * min);
    assert.equal(watchdogFromSettings({ maxMinutes: 0 }).tMaxMs, 60 * min);
    assert.equal(watchdogFromSettings({ maxMinutes: '60' }).tMaxMs, 60 * min);
    // 短い上限でも soft は max の半分以上（信号の直後に kill しない）
    assert.equal(watchdogFromSettings({ maxMinutes: 10 }).tSoftMs, 5 * min);
});

test('checkpointSignalMessage: 残り時間を設定から計算する', () => {
    assert.equal(checkpointSignalMessage(), CHECKPOINT_SIGNAL_MESSAGE);
    assert.match(checkpointSignalMessage({ tMaxMs: 90 * 60000, tSoftMs: 75 * 60000 }), /^⏰ 残り約15分。/);
});

test('phaseForItem: Awaiting Continuation は解除前 null、解除後は元フェーズへ戻る', () => {
    const item = { status: 'In Progress', aiStatus: 'Awaiting Continuation', hitlLabel: true, kind: 'Issue' };
    // 解除前は何もしない（人間の確認待ち）
    assert.equal(phaseForItem(item, {}), null);
    // 解除（Issue ラベル除去）後は continuation ファイルの元フェーズへ
    assert.equal(
        phaseForItem({ ...item, hitlLabel: false }, { continuation: { phase: 'review' } }), 'review',
    );
    // 元フェーズが不明なら implement にフォールバック（checkpoint は主に実装フェーズで発生）
    assert.equal(phaseForItem({ ...item, hitlLabel: false }, {}), 'implement');
    // EPIC の区切りは分解の途中。続きのファイルが読めなくても implement を起こさない（#6308）
    assert.equal(phaseForItem({ ...item, kind: 'EPIC', hitlLabel: false }, {}), 'decompose');
    // PR 側ラベルのみの解除でも OR セマンティクスで再開する
    assert.equal(
        phaseForItem(item, { hitlSignals: { issueLabel: true, prLabel: false }, continuation: { phase: 'implement' } }),
        'implement',
    );
    // ラベルを触らず人間が発言しただけでは解除されない
    assert.equal(phaseForItem(item, { humanSpokeLast: true, continuation: { phase: 'address-review' } }), null);
});

// #915: decompose/triage の「Status を動かさず HITL で待つ」提案系フェーズは、解除後に
// 元フェーズへ再ディスパッチされないと永久に固着する（isStuckCandidate の hitlLabel 除外と対）。
test('phaseForItem: decompose の分解案 HITL は解除前 null、解除後は decompose へ再ディスパッチ', () => {
    const item = { status: 'In Progress', aiStatus: 'Decomposing', hitlLabel: true, kind: 'EPIC' };
    assert.equal(phaseForItem(item, {}), null);
    assert.equal(phaseForItem({ ...item, hitlLabel: false }, {}), 'decompose');
    assert.equal(phaseForItem(item, { humanSpokeLast: true }), null, 'コメントだけでは再開しない');
});

test('phaseForItem: triage の Icebox 提案 HITL は解除前 null、解除後は triage へ再ディスパッチ', () => {
    const item = { status: 'In Progress', aiStatus: 'Triaging', hitlLabel: true, kind: 'Issue' };
    assert.equal(phaseForItem(item, {}), null);
    assert.equal(phaseForItem({ ...item, hitlLabel: false }, {}), 'triage');
    assert.equal(phaseForItem(item, { humanSpokeLast: true }), null, 'コメントだけでは再開しない');
});

test('isSteadyStateHitlGate: Review/DoD と Awaiting Continuation（In Progress）が対象', () => {
    assert.equal(isSteadyStateHitlGate({ status: 'Review' }), true);
    assert.equal(isSteadyStateHitlGate({ status: 'DoD' }), true);
    assert.equal(
        isSteadyStateHitlGate({ status: 'In Progress', aiStatus: 'Awaiting Continuation' }), true,
    );
    // 通常の In Progress（実装中）は対象外
    assert.equal(isSteadyStateHitlGate({ status: 'In Progress', aiStatus: 'Implementing' }), false);
    assert.equal(isSteadyStateHitlGate({ status: 'Blocked' }), false);
    assert.equal(isSteadyStateHitlGate(null), false);
});

test('hitlLabelAction: Awaiting Continuation steady-state は人間が外したラベルを再付与しない', () => {
    const item = { status: 'In Progress', aiStatus: 'Awaiting Continuation', hitlLabel: true };
    // canonical=Yes だが face 側で外された（解除ジェスチャ）-> 再付与しない
    assert.equal(hitlLabelAction(item, false), null);
    // canonical=No -> 除去方向はそのまま許可
    assert.equal(hitlLabelAction({ ...item, hitlLabel: false }, true), 'remove');
    // force（権威的な checkpoint への遷移）なら明示的に付与する
    assert.equal(hitlLabelAction(item, false, { force: true }), 'add');
});

test('renderSticky: Awaiting Continuation は continuation コメントへの 1 行ポインタを追加', () => {
    const body = renderSticky({
        issue: 910, status: 'In Progress', aiStatus: 'Awaiting Continuation', hitlLabel: true, size: 'middle',
    });
    assert.match(body, /チェックポイント継続待ち/);
    assert.match(body, /autopilot-continuation/);
});

test('renderSticky: Implementing 中（通常の In Progress）はポインタを出さない', () => {
    const body = renderSticky({
        issue: 1, status: 'In Progress', aiStatus: 'Implementing', hitlLabel: false, size: null,
    });
    assert.ok(!/チェックポイント継続待ち/.test(body));
});

test('isStuckCandidate: Awaiting Continuation は stuck 対象外（意図的な resting・EPIC #906）', () => {
    assert.equal(
        isStuckCandidate({ status: 'In Progress', aiStatus: 'Awaiting Continuation' }), false,
    );
});

test('parseReviewFindingCategory: マーカーから分類を抜き出す（#921）', () => {
    assert.equal(parseReviewFindingCategory('**[Must]** null チェック漏れ'), 'Must');
    assert.equal(parseReviewFindingCategory('**[Question]** ここは意図的？'), 'Question');
    assert.equal(parseReviewFindingCategory('**[FYI]** 将来的には整理してもよい'), 'FYI');
    assert.equal(parseReviewFindingCategory('マーカー無しのコメント'), null);
    assert.equal(parseReviewFindingCategory(''), null);
    assert.equal(parseReviewFindingCategory(null), null);
});

test('countReviewFindings: 複数コメントから分類ごとの件数を集計する', () => {
    const comments = [
        { body: '**[Must]** バグ A', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot' } },
        { body: '**[Must]** バグ B', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot' } },
        { body: '**[Question]** 設計確認', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot' } },
        { body: '**[FYI]** 気になる点', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot' } },
        { body: '<!-- autopilot-sticky-status -->\n## 🤖 autopilot status', user: { login: 'smalruby3-editor-bot[bot]', type: 'Bot' } },
        { body: '**[Must]** 外部の人が写したもの', user: { login: 'outsider', type: 'User' } },
    ];
    assert.deepEqual(countReviewFindings(comments), { Must: 2, Question: 1, FYI: 1 });
    assert.deepEqual(countReviewFindings([]), { Must: 0, Question: 0, FYI: 0 });
    assert.deepEqual(countReviewFindings(undefined), { Must: 0, Question: 0, FYI: 0 });
});

test('renderReviewFindingsSummary: 件数からサマリ行を作る', () => {
    assert.equal(
        renderReviewFindingsSummary({ Must: 1, Question: 2, FYI: 0 }),
        '指摘 3 件（Must 1 / Question 2 / FYI 0）',
    );
    assert.equal(renderReviewFindingsSummary({ Must: 0, Question: 0, FYI: 0 }), '指摘なし。');
    assert.equal(renderReviewFindingsSummary({}), '指摘なし。');
});

test('addressReviewPolicyFor: 分類から対応方針を返す（#921 DoD の対応表）', () => {
    assert.equal(addressReviewPolicyFor('Must'), 'fix');
    assert.equal(addressReviewPolicyFor('Question'), 'fix-or-followup');
    assert.equal(addressReviewPolicyFor('FYI'), 'fix-if-easy');
    // 未知の分類は安全側で無視
    assert.equal(addressReviewPolicyFor('Unknown'), 'ignore');
    assert.equal(addressReviewPolicyFor(undefined), 'ignore');
});

test('REVIEW_FINDING_CATEGORIES / REVIEW_FINDING_POLICY: 3 分類すべてに方針が定義されている', () => {
    assert.deepEqual(REVIEW_FINDING_CATEGORIES, ['Must', 'Question', 'FYI']);
    for (const category of REVIEW_FINDING_CATEGORIES) {
        assert.ok(category in REVIEW_FINDING_POLICY, `${category} に対応方針が無い`);
    }
});

test('touchedRuleAreas: 変更ファイルから .claude/rules/<area>/ を導く（#921）', () => {
    assert.deepEqual(
        touchedRuleAreas(['packages/scratch-gui/src/lib/foo.js', 'packages/scratch-gui/test/unit/foo.test.js']),
        ['scratch-gui'],
    );
    // 複数エリア・出現順・重複無し
    assert.deepEqual(
        touchedRuleAreas([
            'packages/scratch-vm/src/extensions/foo.js',
            'infra/smalruby-mesh-v2/lib/foo.ts',
            'packages/scratch-vm/test/unit/foo.js',
        ]),
        ['scratch-vm', 'infra'],
    );
    // tools/autopilot と bin/autopilot-* / bin/bot-* はどれも autopilot エリア
    assert.deepEqual(
        touchedRuleAreas(['tools/autopilot/src/phases.js', 'bin/autopilot-push', 'bin/bot-git']),
        ['autopilot'],
    );
    // どの area にも当たらないファイルは無視
    assert.deepEqual(touchedRuleAreas(['README.md', 'CLAUDE.md']), []);
    assert.deepEqual(touchedRuleAreas([]), []);
    assert.deepEqual(touchedRuleAreas(undefined), []);
});

test('resolveBaseRef: 宣言 base を origin/<branch> へ正規化する（#950）', () => {
    // null/空/未指定 は既定 develop
    assert.equal(resolveBaseRef(null), 'origin/develop');
    assert.equal(resolveBaseRef(''), 'origin/develop');
    assert.equal(resolveBaseRef(undefined), 'origin/develop');
    assert.equal(resolveBaseRef('   '), 'origin/develop');
    // ブランチ名は origin/ を付ける
    assert.equal(resolveBaseRef('develop'), 'origin/develop');
    assert.equal(resolveBaseRef('epic/koshien-738'), 'origin/epic/koshien-738');
    // 既に origin/ 付きは重複させない
    assert.equal(resolveBaseRef('origin/develop'), 'origin/develop');
    // 既定 base の差し替え
    assert.equal(resolveBaseRef(null, 'main'), 'origin/main');
});

test('baseFollowConflictBody: コンフリクト理由と復旧手順を含む Blocked 本文（#950）', () => {
    const body = baseFollowConflictBody('autopilot-implement', 950, 'origin/develop', 'CONFLICT in foo.js');
    assert.match(body, /Blocked/);
    assert.match(body, /origin\/develop/);
    assert.match(body, /コンフリクト/);
    assert.match(body, /CONFLICT in foo\.js/);
    assert.match(body, /🙋 HITL/);
    // detail 空でもローカルログ参照へ誘導する
    assert.match(baseFollowConflictBody('s', 1, 'origin/develop', ''), /ローカルログ参照/);
});

test('shouldPushAfterFollow: PR フェーズで followed のときだけ push する（#953）', () => {
    // PR あり × followed → push（リモート PR を mergeable に保つ）
    assert.equal(shouldPushAfterFollow(954, 'followed'), true);
    // PR あり だが merge していない状態は push しない
    assert.equal(shouldPushAfterFollow(954, 'current'), false);
    assert.equal(shouldPushAfterFollow(954, 'skipped-dirty'), false);
    assert.equal(shouldPushAfterFollow(954, 'conflict'), false);
    // implement（pr なし）は followed でも push しない（worker が後で自分の commit ごと push する）
    assert.equal(shouldPushAfterFollow(undefined, 'followed'), false);
    assert.equal(shouldPushAfterFollow(null, 'followed'), false);
    assert.equal(shouldPushAfterFollow(0, 'followed'), false);
});

test('unresolvedAfterIssues: 🧱 infra（closedOnly）は Project が Close でも GitHub で閉じるまで未完了', () => {
    const { unresolvedAfterIssues } = require('../src/phases.js');
    const statusByIssue = { 10: 'Close', 11: 'Close' };
    // 11 は infra: merge で Project は Close だが prod デプロイ前（GitHub は open）
    assert.deepEqual(unresolvedAfterIssues([10, 11], { statusByIssue, closedOnly: new Set([11]) }), [11]);
    // workflow が prod デプロイ後に閉じたら完了
    assert.deepEqual(
        unresolvedAfterIssues([10, 11], { statusByIssue, closedOnly: [11], closedSet: [11] }),
        [],
    );
});

test('infraIssueSet / shouldCloseIssueOnMerge: 🧱 infra ラベルで判定する', () => {
    const { infraIssueSet, shouldCloseIssueOnMerge, INFRA_LABEL } = require('../src/phases.js');
    const items = [
        { issue: 1, labels: [INFRA_LABEL, '🤖 autopilot'] },
        { issue: 2, labels: ['🤖 autopilot'] },
        { issue: 3 },
    ];
    assert.deepEqual([...infraIssueSet(items)], [1]);
    assert.equal(shouldCloseIssueOnMerge(items[0]), false);
    assert.equal(shouldCloseIssueOnMerge(items[1]), true);
    assert.equal(shouldCloseIssueOnMerge(items[2]), true);
});

// ---- address-review が対応する Request changes の選別 ----
{
    const { addressReviewMarker, handledReviewIds, selectRequestedReviews, extractCommentRefs } = require('../src/phases');
    const human = { login: 'takaokouji', type: 'User' };
    const bot = { login: 'smalruby3-editor-bot[bot]', type: 'Bot' };

    test('addressReviewMarker → handledReviewIds で対応済みレビュー ID を往復できる', () => {
        assert.equal(addressReviewMarker([12, '34', 12, 0, 'x']), '<!-- autopilot-address-review handled-reviews=12,34 -->');
        const comments = [
            { body: `${addressReviewMarker([12, 34])}\n指摘 2 件: 対応 2 件`, user: bot },
            { body: 'ふつうのコメント', user: human },
            { body: `${addressReviewMarker([56])}\n対応なし`, user: bot },
            {},
        ];
        assert.deepEqual([...handledReviewIds(comments)].sort((a, b) => a - b), [12, 34, 56]);
        assert.equal(handledReviewIds(null).size, 0);
    });

    test('selectRequestedReviews: 人間の未対応の Request changes だけを古い順に返す', () => {
        const reviews = [
            { id: 3, state: 'CHANGES_REQUESTED', user: human, submitted_at: '2026-10-31T12:00:00Z' },
            { id: 1, state: 'CHANGES_REQUESTED', user: human, submitted_at: '2026-10-31T10:00:00Z' },
            { id: 2, state: 'COMMENTED', user: human, submitted_at: '2026-10-31T11:00:00Z' }, // コメントは依頼ではない
            { id: 4, state: 'APPROVED', user: human, submitted_at: '2026-10-31T13:00:00Z' },
            { id: 5, state: 'CHANGES_REQUESTED', user: bot, submitted_at: '2026-10-31T14:00:00Z' }, // bot 自身
            { id: 6, state: 'CHANGES_REQUESTED', user: human, submitted_at: '2026-10-31T09:00:00Z' }, // 対応済み
        ];
        const comments = [{ body: addressReviewMarker([6]), user: bot }];
        const perms = { takaokouji: 'admin' };
        assert.deepEqual(selectRequestedReviews(reviews, comments, perms).map((r) => r.id), [1, 3]);
        // すべて対応済みなら空（= 何もせず人間の merge を待つ）
        assert.deepEqual(selectRequestedReviews(reviews, [{ body: addressReviewMarker([1, 3, 6]), user: bot }], perms), []);
        assert.deepEqual(selectRequestedReviews(null, null), []);
    });

    test('selectRequestedReviews: 書きこみの権限が無い人（外部の人）の Request changes は選ばない（#2900）', () => {
        const outsider = { login: 'outsider', type: 'User' };
        const reviews = [
            { id: 1, state: 'CHANGES_REQUESTED', user: outsider, submitted_at: '2026-10-31T10:00:00Z' },
            { id: 2, state: 'CHANGES_REQUESTED', user: human, submitted_at: '2026-10-31T11:00:00Z' },
        ];
        assert.deepEqual(selectRequestedReviews(reviews, [], { outsider: 'read', takaokouji: 'admin' }).map((r) => r.id), [2]);
        assert.deepEqual(selectRequestedReviews(reviews, [], { outsider: 'write', takaokouji: 'maintain' }).map((r) => r.id), [1, 2]);
        // 権限が分からない（取れなかった・渡されていない）人は信用しない
        assert.deepEqual(selectRequestedReviews(reviews, [], { outsider: null }), []);
        assert.deepEqual(selectRequestedReviews(reviews, []), []);
    });

    test('handledReviewIds: autopilot の Bot の目印だけを見る（偽の「対応済み」で消させない・#2900）', () => {
        const outsider = { login: 'outsider', type: 'User' };
        const comments = [
            { body: addressReviewMarker([1]), user: outsider },
            { body: addressReviewMarker([2]), user: { login: 'other-app[bot]', type: 'Bot' } },
            { body: addressReviewMarker([3]), user: bot },
            { body: addressReviewMarker([4]) }, // 書いた人の無い形も信じない
            { body: addressReviewMarker([5]), user: { login: 'smalruby3-editor-bot', type: 'User' } }, // 同じ名前の User（なりすまし）
        ];
        assert.deepEqual([...handledReviewIds(comments)].sort(), [3]);
    });

    test('extractCommentRefs: 会話コメント・行コメント・レビューの URL を拾い、Issue 番号とは混同しない', () => {
        const base = 'https://github.com/smalruby/smalruby3-editor/pull/1289';
        const text = [
            `FYI1 を直して ${base}#issuecomment-6543538012`,
            `ここも ${base}#discussion_r2501`,
            `${base}/files#r2502 と ${base}#pullrequestreview-777`,
            `重複 ${base}#issuecomment-6543538012 と Issue 参照 #1279 と見出し #readme`,
        ].join('\n');
        assert.deepEqual(extractCommentRefs(text), [
            { kind: 'issue-comment', id: 6543538012 },
            { kind: 'review-comment', id: 2501 },
            { kind: 'review-comment', id: 2502 },
            { kind: 'review', id: 777 },
        ]);
        assert.deepEqual(extractCommentRefs(''), []);
        assert.deepEqual(extractCommentRefs(undefined), []);
    });
}

test('authRecoveryPatch: auth の pause だけを外し、人間・usage の pause は残す（#1510）', () => {
    const { authRecoveryPatch } = require('../src/phases');
    assert.deepStrictEqual(authRecoveryPatch({ pausedBy: 'auth' }), { paused: false, pausedBy: null, authError: null });
    assert.deepStrictEqual(authRecoveryPatch({ pausedBy: 'human' }), { authError: null });
    assert.deepStrictEqual(authRecoveryPatch({ pausedBy: 'usage' }), { authError: null });
    assert.deepStrictEqual(authRecoveryPatch({ pausedBy: null }), { authError: null });
});

test('authNoticeKind: 起動中・起動待ち・稼働中の失効を見分ける（#1510）', () => {
    const { authNoticeKind } = require('../src/phases');
    assert.equal(authNoticeKind({ booting: true }), 'starting');
    assert.equal(authNoticeKind({ booting: true, authError: 'x' }), 'boot-auth');
    assert.equal(authNoticeKind({ authError: 'x' }), 'auth');
    assert.equal(authNoticeKind({}), null);
});

// === 人間の pause の引き継ぎと、起動時のレート制限待ち（#2384） ===

test('isRateLimitError: GraphQL の一次・二次レート制限を拾い、ほかは拾わない', () => {
    const { isRateLimitError } = require('../src/phases');
    assert.equal(isRateLimitError(new Error('GraphQL: API rate limit exceeded for installation ID 123')), true);
    assert.equal(isRateLimitError({ message: 'gh failed', stderr: 'You have exceeded a secondary rate limit' }), true);
    assert.equal(isRateLimitError('API rate limit exceeded for user'), true);
    assert.equal(isRateLimitError(new Error('getaddrinfo ENOTFOUND api.github.com')), false);
    assert.equal(isRateLimitError(null), false);
});

test('bootRateLimitWait: 残量 0 の資源のリセットの少し後まで待ち、1 回は 10 分で区切る', () => {
    const { bootRateLimitWait } = require('../src/phases');
    const now = 1_000_000_000_000;
    const resetSec = (now + 120_000) / 1000;
    const r = bootRateLimitWait({ core: { remaining: 4000, reset: 1 }, graphql: { remaining: 0, reset: resetSec } }, now, 0);
    assert.equal(r.resetAt, now + 120_000);
    assert.equal(r.waitMs, 130_000);
    const far = bootRateLimitWait({ graphql: { remaining: 0, reset: (now + 3_600_000) / 1000 } }, now, 0);
    assert.equal(far.waitMs, 600_000);
    const soon = bootRateLimitWait({ graphql: { remaining: 0, reset: (now + 1000) / 1000 } }, now, 0);
    assert.equal(soon.waitMs, 30_000);
});

test('bootRateLimitWait: リセットが分からなければ 30 秒から倍々（最長 10 分）', () => {
    const { bootRateLimitWait } = require('../src/phases');
    assert.deepStrictEqual(bootRateLimitWait(null, 0, 0), { waitMs: 30_000, resetAt: null });
    assert.equal(bootRateLimitWait(null, 0, 2).waitMs, 120_000);
    assert.equal(bootRateLimitWait({ graphql: { remaining: 10, reset: 999 } }, 0, 1).waitMs, 60_000);
    assert.equal(bootRateLimitWait(null, 0, 50).waitMs, 600_000);
    // リセット時刻が過去（もう戻っているはず）なら倍々に落とす
    assert.equal(bootRateLimitWait({ graphql: { remaining: 0, reset: 1 } }, 10_000_000, 0).resetAt, null);
});

test('restoredHumanPause / humanPauseFileAction: 人間の pause だけを残して戻す', () => {
    const { restoredHumanPause, humanPauseFileAction } = require('../src/phases');
    assert.deepStrictEqual(restoredHumanPause({ pausedBy: 'human', pausedAt: '2026-11-25T00:00:00.000Z' }),
        { paused: true, pausedBy: 'human', pausedAt: '2026-11-25T00:00:00.000Z' });
    assert.equal(restoredHumanPause({ pausedBy: 'auth' }), null);
    assert.equal(restoredHumanPause(null), null);
    assert.equal(restoredHumanPause('x'), null);
    assert.equal(humanPauseFileAction({ paused: true, pausedBy: 'human' }), 'write');
    assert.equal(humanPauseFileAction({ paused: true, pausedBy: 'auth' }), 'remove');
    assert.equal(humanPauseFileAction({ paused: true, pausedBy: 'usage' }), 'remove');
    assert.equal(humanPauseFileAction({ paused: false, pausedBy: null }), 'remove');
});

test('authNoticeKind: 起動待ちのレート制限は boot-rate-limit（#2384）', () => {
    const { authNoticeKind } = require('../src/phases');
    assert.equal(authNoticeKind({ booting: true, bootWait: { reason: 'rate-limit' } }), 'boot-rate-limit');
    assert.equal(authNoticeKind({ booting: false, bootWait: { reason: 'rate-limit' } }), null);
});

test('rulePathPatterns: frontmatter の paths だけを読む（paths の無いルールは空）', () => {
    assert.deepEqual(rulePathPatterns('---\npaths:\n  - "infra/**"\n  - "a/*.js"\ndescription: "x"\n---\n\n# R\n'), [
        'infra/**',
        'a/*.js',
    ]);
    assert.deepEqual(rulePathPatterns('# no frontmatter\n  - "x/**"\n'), []);
    assert.deepEqual(rulePathPatterns('---\nname: x\n---\n'), []);
});

test('scopedRuleFilesFor: 分野のフォルダの外にある paths 付きのルールも拾う', () => {
    const rules = [
        { file: '.claude/rules/scratch-gui/mesh.md', patterns: ['packages/scratch-vm/src/extensions/scratch3_mesh_v2/**', 'infra/smalruby-mesh-v2/**'] },
        { file: '.claude/rules/scratch-gui/japanese-mode.md', patterns: ['packages/ja-notation/**'] },
        { file: '.claude/rules/upstream-tracking.md', patterns: ['.upstream-merge-history.json'] },
        { file: '.claude/rules/infra/smalruby-api.md', patterns: ['infra/smalruby-api/'] },
        { file: '.claude/rules/code-style.md', patterns: [] },
    ];
    assert.deepEqual(scopedRuleFilesFor(['packages/scratch-vm/src/extensions/scratch3_mesh_v2/mesh-service.js'], rules), [
        '.claude/rules/scratch-gui/mesh.md',
    ]);
    assert.deepEqual(scopedRuleFilesFor(['packages/ja-notation/src/index.js', '.upstream-merge-history.json'], rules), [
        '.claude/rules/scratch-gui/japanese-mode.md',
        '.claude/rules/upstream-tracking.md',
    ]);
    assert.deepEqual(scopedRuleFilesFor(['infra/smalruby-api'], rules), ['.claude/rules/infra/smalruby-api.md']);
    assert.deepEqual(scopedRuleFilesFor(['README.md'], rules), []);
});

test('selectHitlAfterWaitItems: 🙋 のゴーサイン待ち・人間の作業だけを選ぶ（#2970）', () => {
    const items = [
        { issue: 1, status: 'Sprint Backlog', hitlLabel: true }, // ゴーサイン待ち
        { issue: 2, status: 'Backlog', hitlLabel: true }, // 人間の作業
        { issue: 3, status: 'Sprint Backlog', hitlLabel: false }, // 🙋 なし（着手の候補の側で見る）
        { issue: 4, status: 'Review', hitlLabel: true }, // レビュー待ち（依存は関係ない）
        { issue: 5, status: 'Sprint Backlog', hitlLabel: true, labels: ['🧭 tracking'] }, // トラッカー
        { issue: 6, status: 'Sprint Backlog', hitlLabel: true }, // 実行中
        { issue: 7, status: 'Backlog', hitlLabel: true, assignees: ['someone-else'] }, // 担当外
        { issue: 8, status: 'Close', hitlLabel: true },
    ];
    const mine = items.map((it) => Object.assign({ assignees: ['takaokouji'] }, it));
    const out = selectHitlAfterWaitItems(mine, { running: new Set([6]), assignee: 'takaokouji' });
    assert.deepStrictEqual(out.map((it) => it.issue), [1, 2]);
});

test('selectStaleWaitingItems: 候補にも 🙋 の依存待ちにも入らない ⏳ の item を選ぶ（#2972）', () => {
    const W = '⏳ waiting';
    const items = [
        { issue: 1, status: 'In Progress', aiStatus: '', labels: [W] }, // 人間がセッションで始めた
        { issue: 2, status: 'Review', hitlLabel: true, labels: [W] }, // レビュー待ちに進んだ
        { issue: 3, status: 'Sprint Backlog', labels: [W] }, // 着手の候補（候補の側で見る）
        { issue: 4, status: 'Backlog', hitlLabel: true, labels: [W] }, // 🙋 の依存待ち（その側で見る）
        { issue: 5, status: 'In Progress', labels: [] }, // ⏳ なし
        { issue: 6, status: 'In Progress', labels: [W] }, // 実行中
        { issue: 7, status: 'Review', labels: [W], assignees: ['someone-else'] }, // 担当外
        { issue: 8, status: 'In Progress', kind: 'EPIC', labels: [W, '🧭 tracking'] }, // トラッカー
        { issue: 9, status: 'Icebox' }, // labels が無い
    ];
    const mine = items.map((it) => Object.assign({ assignees: ['takaokouji'] }, it));
    const out = selectStaleWaitingItems(mine, {
        running: new Set([6]),
        assignee: 'takaokouji',
        handled: new Set([3, 4]),
    });
    assert.deepStrictEqual(out.map((it) => it.issue), [1, 2]);
});

test('selectStaleWaitingItems: 入力が空でも落ちない（#2972）', () => {
    assert.deepStrictEqual(selectStaleWaitingItems(undefined), []);
    assert.deepStrictEqual(selectStaleWaitingItems([null, { issue: 1, labels: ['⏳ waiting'] }]).map((it) => it.issue), [1]);
});

test('classifyDirtyWorktree: 未追跡の Python のキャッシュだけを消してよい生成物に分ける（#3841）', () => {
    const { classifyDirtyWorktree } = require('../src/phases');
    assert.deepEqual(classifyDirtyWorktree(''), { disposable: [], blocking: [] });
    assert.deepEqual(
        classifyDirtyWorktree('?? assignments/src/__pycache__/\n?? a/b.pyc\n?? __pycache__/\n'),
        { disposable: ['assignments/src/__pycache__/', 'a/b.pyc', '__pycache__/'], blocking: [] },
    );
    // 追跡しているファイルの変更・ほかの未追跡・名前に引用符の付くもの・上へ出るものは消さない
    assert.deepEqual(
        classifyDirtyWorktree(' M a/__pycache__/x.pyc\n?? notes.txt\n?? "a b/__pycache__/"\n?? ../x.pyc\n?? x.pyc.bak\n'),
        { disposable: [], blocking: ['a/__pycache__/x.pyc', 'notes.txt', '"a b/__pycache__/"', '../x.pyc', 'x.pyc.bak'] },
    );
});

test('dirtyWorktreeBlockBody: 汚れたファイルと人間の対応を書く（#3841）', () => {
    const { dirtyWorktreeBlockBody } = require('../src/phases');
    const body = dirtyWorktreeBlockBody('origin/develop', ['notes.txt']);
    assert.match(body, /origin\/develop/);
    assert.match(body, /`notes\.txt`/);
    assert.match(body, /Blocked/);
    assert.match(body, /🙋 HITL/);
    const many = dirtyWorktreeBlockBody('origin/develop', Array.from({ length: 30 }, (_, i) => `f${i}`));
    assert.match(many, /ほか 10 件/);
});
