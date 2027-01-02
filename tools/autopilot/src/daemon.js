'use strict';
/**
 * daemon.js — autopilot 常駐デーモン。
 *
 * Project をポーリングし、着手可能な item を並行上限内で拾って Claude runner に
 * ディスパッチし、結果を Project に反映する。HTTP で pause/resume/force-stop/inject/status を提供。
 *
 * 設計: Project が状態の単一の真実。スキルは結果ファイルで意図を伝え、daemon が Project を書く
 * （単一ライター）。フェーズ選択・着手判定は phases.js の純粋関数を使う。
 */

const http = require('http');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { setTimeout: sleep } = require('timers/promises');
const {
    PHASE_BY_COMMAND,
    DEFAULT_BASE_BRANCH,
    parseBaseBranch,
    dropBaseDirective,
    resolveBaseRef,
    baseFollowConflictBody,
    resolveConflictFailureBody,
    classifyDirtyWorktree,
    dirtyWorktreeBlockBody,
    humanStepsText,
    prConflictState,
    shouldPushAfterFollow,
    parseAfterIssues,
    directivesOnFetchFailure,
    directivesBlockDispatch,
    directiveIssuesToForget,
    unresolvedAfterIssues,
    splitAfterLoop,
    infraIssueSet,
    shouldCloseIssueOnMerge,
    shouldCleanupWorktree,
    selectLeftoversToStop,
    devServerIssues,
    TERMINAL_STATUSES,
    selectClosedAnswerIssues,
    selectUnlistedAnswerIssues,
    AUTOPILOT_BRANCH_PREFIX,
    parseAssigneeDirective,
    selectActionable,
    isStuckCandidate,
    selectStalledInFlightItems,
    pruneStopRequests,
    stopRequestsAfterRun,
    handOffAiStatusFromIntents,
    classifyInFlightRecovery,
    liveWorkerIssuesFromSessions,
    applyResult,
    subIssueSetupIntents,
    startEpicChildIntents,
    mayStartEpicChild,
    normalizeFollowUps,
    followUpEnrollPlan,
    hitlDesireFromResult,
    selectMergeCandidates,
    mergeProgressionIntents,
    selectClosedToReconcile,
    excludeClosedItems,
    closedRunIntents,
    selectPrSyncCandidates,
    ownsItem,
    itemOwner,
    orderItemsLikeBoard,
    selectBoardItems,
    shouldReuseItemsCache,
    shouldRefreshBoardPeriodic,
    BOARD_WATCH_TTL_MS,
    BOARD_UPKEEP_MS,
    selectClosedCheckIssues,
    rateLimitPlan,
    rateThresholdsOf,
    withReadExhaustion, readFallbackNotice,
    isRateLimitError,
    bootRateLimitWait,
    restoredHumanPause,
    humanPauseFileAction,
    PR_SYNC_STATUSES,
    WAITING_LABEL,
    hasLaterLabel,
    laterLabelDiff,
    withLaterLabel,
    waitingLabelAction,
    selectHitlAfterWaitItems,
    selectStaleWaitingItems,
    isTrackerItem,
    isTaskItem,
    needsPrLinkSticky,
    renderPrLinkSticky,
    PR_LINK_MARKER,
    needsTrackerSticky,
    renderTrackerSticky,
    TRACKER_STICKY_MARKER,
    sanitizeForSurface,
    escapeMarkers,
    isAuthError,
    authRecoveryPatch,
    authNoticeKind,
    labelActions,
    isGateItem,
    selectHitlActivityTargets,
    hitlAnsweredAfter,
    healingLabelActions,
    selectLabelHealingItems,
    selectSubIssueCountTargets,
    draftAction,
    renderSticky,
    humanWaitReason,
    humanWaitUrl,
    applyIntentsToItem,
    needsDodHandoff,
    hasDodHandoffComment,
    extractPreviewUrl,
    extractDodChecklist,
    dodHandoffBody,
    AWAITING_CONTINUATION_STATUS,
    isCheckpointResult,
    continuationFilePath,
    parseContinuationFile,
    DEFAULT_MAX_CHECKPOINT_ITERATIONS,
    checkpointIterationDecision,
    checkpointEscalationAction,
    CHECKPOINT_CONTINUATION_COMMENT_MARKER,
    continuationCommentBody,
    usagePausePlan,
    usageForceOverrides,
    usagePauseAction,
    watchdogFromSettings,
    selectArchivableItems, archiveBookkeeping, archiveAfterDays,
    issueTrustLogins, issueTrustPlan, untrustedIssueBody, hasUntrustedIssueComment,
    needsPendingQuestionsCheck, pendingMonitorQuestions, questionsHoldPlan, HITL_LABEL,
    getAutopilotBot, setAutopilotBot, botIdentityMismatchLine, chooseAutopilotBot,
    delegateRefusalMessage,
} = require('./phases');
const { isHostOnlyItem } = require('./phases');
const { epicCut, epicSplit, restartSteps } = require('./human-action');
const { HOST_ONLY_LABEL, outsideSummary, outsideBlockBody, hasOutsideComment } = require('./outside-text');
const { readResultFile } = require('./contract');
const { runPhase, killSession, capture, hasSession, listSessions, configureRunner, shutdownTerminal } = require('./runner');
const { createBlockedHub, handleBlockedHttp } = require('./blocked-hub');
const { monitorHtmlWithToken } = require('./monitor');
const { checkHttpRequest, parseAllowedHosts } = require('./http-guard');
const {
    loadSettings, buildClaudeCommand, snapshotRunAssets, resolveUsagePauseThresholds,
} = require('./settings');
const { readClaudeUsage } = require('./usage');
const { teeDaemonLog, daemonLogSince } = require('./daemon-log');
const scheduler = require('./scheduler');
const { readVersion, checkAutopilotUpdate } = require('./version');
const { depsDriftKey, depsDriftStatus } = require('./deps-drift');
const project = require('./project');
const apiLedgerIo = require('./api-ledger-io');
// 学び（M6/R1）とタスク（E1）の I/O。daemon からは tick と HTTP の 2 か所でつなぐだけ（EPIC #2384）
const learnTasks = require('./learn-tasks');
const taskIssuesIo = require('./task-issues-io');
// EPIC 単位の確認（#2385）: 判断は epic-flow.js、実行のつなぎは epic-merge.js
const { resolveRunOutcome, isEpicFlowBase, markAutoMergeContexts } = require('./epic-flow');
const {
    applyEpicRunSideEffects, applyEpicHumanReleases, epicFixBaseRound, epicDeferRuns, applyEpicAutoMerge, applyEpicTopicPrs, bootEpicTopicPrs,
    topicSyncTarget, applyEpicTopicSync, runTopicSync, runTopicSyncFix, resolveEpicTopicConflict, applyEpicTopicConflictWatch,
} = require('./epic-merge');
const { isEpicBoardItem } = require('./epic-pr');
const { epicTopicBranch } = require('./release-merge');
// EPIC ごとの進み具合と現在地（#2388）。判断は epic-summary.js / current-status.js、I/O は current-status-job.js
const { buildStatusMaterial, groupItemsByEpic } = require('./epic-summary');
const { topicFastForwardPlan, followUpEpicOf } = require('./epic-followup');
const currentStatusJob = require('./current-status-job');
const releaseAnswerJob = require('./release-answer-job');
const talkSortJob = require('./talk-sort-job');
const talkIo = require('./talk-io');
// モニターで答える（ui-policy §8 の U1・U2）。判断は phases.js、置き場・HTTP・GitHub のつなぎは monitor-answers.js
const monitorAnswers = require('./monitor-answers');
const epicDesignGate = require('./epic-design-gate');
const releaseCheckHttp = require('./release-check-http');
const { attachReply } = require('./release-reply-io');
const releaseViewHttp = require('./release-view-http');
const epicTurnHttp = require('./epic-turn-http');
const hostTurnHttp = require('./host-turn-http');
const screenSortIo = require('./screen-sort-io');
const { planShot, latestSort } = require('./screen-sort');
const { handleScreenViewHttp } = require('./screen-view-http');
const screenCheckIo = require('./screen-check-io');
const { runCiFix, loadFixes, attachCare, askFix } = require('./screen-fix-io');
const { wantsCi } = require('./pr-care');
const finishedIo = require('./finished-io');
const mergedIo = require('./merged-io');
const mergeTidy = require('./merge-tidy');
const releaseDraftIo = require('./release-draft-io');
const releaseVersionIo = require('./release-version-io');
const releaseApproveIo = require('./release-approve-io');
const asideIo = require('./aside-io');
const humanPlanIo = require('./human-plan-io');
const { isHumanWork } = require('./human-plan');
const designOrderIo = require('./design-order-io');
const designIo = require('./design-io');
const { publicFinished } = require('./finished');
const monitorActions = require('./monitor-actions');
const { releasePageUrl } = require('./release-page');
const { pruneMonitorReleases, withMonitorReleases, humanWaitRows } = require('./phases');

const execFileP = promisify(execFile);

const WORKTREE_BIN = path.join(project.REPO_ROOT, 'bin', 'autopilot-worktree');
/** checkpoint 保険commit（{@link ensureCheckpointCommit}・EPIC #906）が使う bot 名義 git */
const BOT_GIT_BIN = path.join(project.REPO_ROOT, 'bin', 'bot-git');

/** 既存 PR ブランチで作業するフェーズ（新ブランチを切らず PR ヘッドを checkout する） */
const PR_BRANCH_PHASES = new Set(['review', 'address-review', 'verify']);

async function ensureWorktree(issue, pr, base) {
    const args = ['create', String(issue)];
    // base が明示されていれば新ブランチをそこから分岐（EPIC サブ Issue 等）。既定は develop。
    if (base && base !== DEFAULT_BASE_BRANCH) args.push(base);
    // address-review / verify 等は既存 PR ブランチで作業する（新ブランチを切らない）
    if (pr) args.push('--pr', String(pr));
    await execFileP(WORKTREE_BIN, args, { maxBuffer: 16 * 1024 * 1024 });
    const { stdout } = await execFileP(WORKTREE_BIN, ['path', String(issue)], { encoding: 'utf8' });
    return stdout.trim();
}

/**
 * 新しいブランチを topic から切る前に、topic を develop へ早送りする（#3905）。
 * 「<EPIC> のフォローアップ」の topic は、元の EPIC が develop に入る前に develop から作るので、子に着手する
 * （元の EPIC が develop に入った）ころには元の EPIC のコードが入っていない。topic に独自のコミットが無く
 * develop より遅れているときだけ、Bot で fast-forward の push をする（判断は {@link topicFastForwardPlan}）。
 * 失敗しても着手は止めない（ログに残し、いまの topic から切る）。
 * @param {string|null} baseBranch 宣言 base
 * @param {Function} log
 * @param {object} [deps] { execFileP, botGitBin, cwd }（テスト用の差し替え）
 * @returns {Promise<{action:string, reason:string}>}
 */
async function fastForwardTopicBase(baseBranch, log, deps = {}) {
    const exec = deps.execFileP || execFileP;
    const botGit = deps.botGitBin || BOT_GIT_BIN;
    const opts = { cwd: deps.cwd || project.REPO_ROOT, maxBuffer: 16 * 1024 * 1024 };
    if (typeof baseBranch !== 'string' || !baseBranch.startsWith('topic/')) return { action: 'none', reason: 'topic 宛てではない' };
    try {
        await exec('git', ['fetch', '-q', 'origin', DEFAULT_BASE_BRANCH, baseBranch], opts);
        const { stdout } = await exec('git', ['rev-list', '--left-right', '--count',
            `origin/${baseBranch}...origin/${DEFAULT_BASE_BRANCH}`], opts);
        const [ahead, behind] = String(stdout).trim().split(/\s+/).map(Number);
        const plan = topicFastForwardPlan({ base: baseBranch, defaultBase: DEFAULT_BASE_BRANCH, ahead, behind });
        if (plan.action !== 'fast-forward') return plan;
        // refspec に + を付けない（fast-forward でなければ GitHub が断る）
        await exec(botGit, ['push', 'origin', `origin/${DEFAULT_BASE_BRANCH}:refs/heads/${baseBranch}`], opts);
        log(`${baseBranch} を ${DEFAULT_BASE_BRANCH} へ早送りした（${plan.reason}）`);
        return plan;
    } catch (e) {
        log(`${baseBranch} の早送りをしなかった: ${sanitizeForSurface(e.message)}`);
        return { action: 'none', reason: 'error' };
    }
}

/**
 * 着手に使う base を決める（#3793）。宣言の base が `topic/...` で、そのブランチがもう無ければ develop に読みかえる。
 * EPIC の孫の follow-up は EPIC の topic → develop のマージを止めないので、着手の前に topic が消えることがある
 * （head ブランチは自動で消える）。消えた topic のまま進むと worktree を作れずに Blocked になる。
 * 次のフェーズや片付けも develop を見るよう、本文の `autopilot-base:` を Bot で消す（書けなくても develop で進める）。
 * タスクの Issue の本文には触らない（最後に書いた人が Bot になると、次から動かせない・#5042）。
 * 信用しない人が最後に書いた本文にも触らない（Bot が最後の書き手になると、{@link checkIssueTrust} が次から通してしまう・#2901）。
 * 有無が分からない（404 でない失敗）ときは、宣言のまま使う。
 * @param {object} item { issue, kind? }
 * @param {string|null} declared 宣言 base
 * @param {object} cfg { repo }
 * @param {object} state 本文のキャッシュを捨てるのに使う
 * @param {Function} log
 * @param {object} [deps] テスト用の差し替え
 * @returns {Promise<string|null>} base。null は、キャッシュのあとで本文の宣言が変わっていたので、この回は着手しない
 */
async function resolveDispatchBase(item, declared, cfg, state, log, deps = {}) {
    if (!declared) return DEFAULT_BASE_BRANCH;
    if (!declared.startsWith('topic/')) return declared;
    const io = {
        readToken: project.readToken, botToken: project.botToken, branchExists: project.branchExists,
        getIssueBody: project.getIssueBody, updateIssueBody: project.updateIssueBody,
        getIssueAuthorship: project.getIssueAuthorship, resolvePermissions: project.resolvePermissions, ...deps,
    };
    const readToken = await io.readToken();
    if (await io.branchExists(cfg.repo, declared, readToken) !== false) return declared;
    log(`#${item.issue}: 宣言の base ${declared} がもう無いので ${DEFAULT_BASE_BRANCH} 宛てにする`);
    if (isTaskItem(item)) return DEFAULT_BASE_BRANCH;
    try {
        // キャッシュの本文は最大 10 分古い。人間の編集を上書きしないよう取り直す
        const body = await io.getIssueBody(cfg.repo, item.issue, readToken);
        if (parseBaseBranch(body) !== declared) {
            log(`#${item.issue}: 本文の base の宣言が変わっているので、着手を見送って読み直す`);
            forgetDirectives(state, [item.issue]);
            return null;
        }
        // 本文を取ったあとに書き手を見る（あいだの編集も、最後の書き手として見える）
        const authorship = await io.getIssueAuthorship(cfg.repo, item.issue, readToken);
        const permissions = await io.resolvePermissions(cfg.repo, issueTrustLogins(authorship).map((login) => ({ login })), readToken);
        if (issueTrustPlan(authorship, permissions).action !== 'ok') {
            log(`#${item.issue}: 本文の書き手を信用できないので、autopilot-base を消さない（${DEFAULT_BASE_BRANCH} で続ける）`);
            return DEFAULT_BASE_BRANCH;
        }
        await io.updateIssueBody(cfg.repo, item.issue, dropBaseDirective(body), await io.botToken());
        forgetDirectives(state, [item.issue]);
    } catch (e) {
        log(`#${item.issue}: 本文の autopilot-base を消せない（${DEFAULT_BASE_BRANCH} で続ける）: ${sanitizeForSurface(e.message || '')}`);
    }
    return DEFAULT_BASE_BRANCH;
}

/**
 * 作業ブランチを最新の base へ自動追従（merge）させる（#950）。
 *
 * autopilot の worktree は作成時点の base から分岐するが、その後 base が前進しても自動追従しない。
 * 長時間・複数日にまたがる implement（checkpoint / Blocked 復旧などで再開が遅れる）では起点が
 * 古いままになり、PR が大量コンフリクトになる（#932）。着手/PR 化のタイミングでこの関数を挟み、
 * base を merge して stale 化を防ぐ。
 *
 * 方針:
 *  - rebase ではなく **merge**（既に push 済みの Draft PR ブランチでも force push 不要で追従できる）。
 *    merge commit は bot 名義（`bin/bot-git`）で作る（共有 config は書き換えない）。
 *  - 追従前に worktree がダーティなら触らない（`skipped-dirty` と汚れたファイル `files`。worker 起動前提で
 *    クリーンなはず）。未追跡の生成物（Python のキャッシュ）だけなら `git clean` で消してから追従する（#3841）。
 *  - base より遅れていなければ何もしない（`current`）。
 *  - コンフリクトしたら `conflict` とコンフリクトしたファイルを返す。既定は `git merge --abort` で
 *    元に戻す。`deps.keepConflict` なら merge 途中のまま残し、AI（resolve-conflict）に解消させる
 *    （#1348。解消できなければ呼び出し側が中断して Blocked + 🙋 HITL にする）。
 *
 * 判断ロジック（追従 ref 解決）は phases.js の純粋関数 {@link resolveBaseRef} に寄せ、
 * ここは git I/O のみ（`.claude/rules/autopilot/development.md` のレイヤリング）。
 * @param {string} cwd 作業 worktree
 * @param {string|null} baseBranch 宣言 base（null は既定 develop）
 * @param {Function} log ロガー
 * @param {object} [deps] { execFileP, botGitBin }（テスト用の差し替え）、keepConflict（コンフリクトを残す）
 * @returns {Promise<{status: 'current'|'followed'|'conflict'|'skipped-dirty', baseRef: string, behind?: number,
 *   detail?: string, files?: string[]}>}
 */
async function followBaseBranch(cwd, baseBranch, log, deps = {}) {
    const exec = deps.execFileP || execFileP;
    const botGit = deps.botGitBin || BOT_GIT_BIN;
    const baseRef = resolveBaseRef(baseBranch);
    const baseName = baseRef.replace(/^origin\//, '');
    const opts = { cwd, maxBuffer: 16 * 1024 * 1024 };
    // ダーティな worktree では merge できない（安全側で触らない）。ただし未追跡の生成物
    // （Python のキャッシュ）だけなら消してから追従する（#3841。判定は phases.js）
    const { stdout: status } = await exec('git', ['status', '--porcelain'], opts);
    if (status.trim()) {
        const dirty = classifyDirtyWorktree(status);
        if (dirty.blocking.length) {
            log(`base 追従スキップ: worktree に未コミット変更あり（${baseRef}）: ${dirty.blocking.slice(0, 5).join(', ')}`);
            return { status: 'skipped-dirty', baseRef, files: dirty.blocking };
        }
        // pathspec は既定で glob として読まれる（`[t].pyc` が `t.pyc` にも当たる）ので、
        // porcelain に出たパスそのものだけを消すよう `:(literal)` を付ける
        try {
            await exec('git', ['clean', '-fd', '--', ...dirty.disposable.map((f) => `:(literal)${f}`)], opts);
        } catch (e) {
            // 消せなければ汚れとして返す。例外で抜けると resolve-conflict が理由を出せずに
            // 次の tick でまた頼み、#3841 と同じ空回りになる
            log(`base 追従スキップ: 未追跡の生成物を消せない（${baseRef}）: ${e.message}`);
            return { status: 'skipped-dirty', baseRef, files: dirty.disposable };
        }
        log(`base 追従: 未追跡の生成物を消した（${dirty.disposable.join(', ')}）`);
    }
    // 最新 origin を取得（失敗しても致命ではない: 手前の worktree 作成で develop は fetch 済み）
    await exec('git', ['fetch', 'origin', baseName], opts).catch(() => {});
    const { stdout: behindOut } = await exec('git', ['rev-list', '--count', `HEAD..${baseRef}`], opts);
    const behind = Number(String(behindOut).trim()) || 0;
    if (behind === 0) return { status: 'current', baseRef, behind: 0 };
    try {
        await exec(botGit, ['merge', '--no-edit', baseRef], opts);
        log(`base 追従: ${baseRef} を merge（${behind} commits 先行していた base に追従）`);
        return { status: 'followed', baseRef, behind };
    } catch (e) {
        const detail = e.stderr || e.stdout || e.message || '';
        const files = await unmergedFiles(cwd, exec);
        // keepConflict でなければ勝手に解決せず元に戻す
        if (!deps.keepConflict || !files.length) await exec('git', ['merge', '--abort'], opts).catch(() => {});
        return { status: 'conflict', baseRef, behind, detail: String(detail), files };
    }
}

/**
 * merge 途中の worktree でコンフリクトしているファイル（#1348）。
 * @param {string} cwd worktree
 * @param {Function} exec execFileP 相当
 * @returns {Promise<string[]>}
 */
async function unmergedFiles(cwd, exec) {
    try {
        const { stdout } = await exec('git', ['diff', '--name-only', '--diff-filter=U'], { cwd });
        return String(stdout).split('\n').map((l) => l.trim()).filter(Boolean);
    } catch {
        return [];
    }
}

/**
 * merge の途中の worktree を、merge の前に戻す（I/O）。merge の途中でなければ何もしない。
 * `git merge --abort` は、stage したあとに書きかえたファイルがあると「not uptodate」で断る。worker が解消の途中で
 * 止まるとこの形になり、merge の途中のまま残って次からの追従がすべて断られた（#5071）。断られたら stage してやり直す
 * （どちらも解消の途中の変更を捨てる点は同じ）。
 * @param {string} cwd worktree
 * @param {Function} [exec] execFileP 相当
 * @returns {Promise<'none'|'aborted'|'failed'>}
 */
async function abortMerge(cwd, exec = execFileP) {
    const opts = { cwd, maxBuffer: 16 * 1024 * 1024 };
    const abort = () => exec('git', ['merge', '--abort'], opts);
    try { await exec('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], opts); } catch { return 'none'; }
    try {
        await abort().catch(async () => { await exec('git', ['add', '-u', '--', ':/'], opts); await abort(); });
        return 'aborted';
    } catch { return 'failed'; }
}

/**
 * worker の起動コマンドを組み立てる（dispatch と resolve-conflict で共有）。
 * env AUTOPILOT_CLAUDE_CMD が最優先（従来互換・その場合は worktree 内のプロンプトを使う）。無ければ
 * settings からフェーズ別に組み立て、スナップショットのプロンプトを --add-dir で許可して使う
 * （checkout のブランチ切り替えに非依存）。
 * ホストへの頼み（`assist.kind:"host"`・#4239）の指示書の置き場（共有の checkout の `notes/host-handoff/`）は、
 * worktree の外だが `--add-dir` に足さない。`--permission-mode auto` の worker で、Write ツール・Bash の
 * リダイレクトでの書きこみと `rm -rf` でのディレクトリごとの削除が、確認なしで通ることを確かめた（#4245）。
 * ただし auto の classifier の判断は文脈で変わりうる（確かめたのは「確かめる」Issue の worker）。本物の頼みで
 * 確認が出たら（worker は blocked になり人間を待つ）、そのときに `extraDirs` へ足す。
 * すべての worker に共有の checkout の一部を足すと書ける範囲が広がるので、止まると分かるまでは足さない。
 * @returns {{command: string, promptDir: string|undefined}}
 */
function workerCommand(cfg, phase, cwd, { deny } = {}) {
    const envCmd = process.env.AUTOPILOT_CLAUDE_CMD;
    const command = envCmd
        || buildClaudeCommand(cfg.settings, phase, {
            extraDirs: cfg.snapshotDir ? [cfg.snapshotDir] : [],
            deny,
            snapshotDir: cfg.snapshotDir,
            // Claude 使用率抽出（#879）: worker の status line にスクリプトを仕込む。
            // script は worker の worktree 内の絶対パス（動作中ブランチのものに一致）、
            // file は daemon が読む共有パス。パスを誤ると値が取れないので絶対パスで渡す。
            usageStatusline: {
                script: path.join(cwd, 'tools', 'autopilot', 'bin', 'usage-statusline.sh'),
                file: cfg.usageFile || usageFilePath(),
            },
        });
    return { command, promptDir: envCmd ? undefined : cfg.promptDir };
}

/**
 * worker の結果ファイルを、動かした Issue と段に照らして読む（#6240）。書き忘れを補ったらログに残す。
 * @param {string} resultFile
 * @param {{issue: number, phase: string}} run
 * @param {function(string): void} log
 * @param {Function} [read] テスト用の差し替え
 * @returns {{ok: boolean, result?: object, errors: string[]}}
 */
function readRunResult(resultFile, run, log, read = readResultFile) {
    const parsed = read(resultFile, run);
    if (parsed.filled && parsed.filled.length) {
        log(`#${run.issue}: 結果ファイルに無かった ${parsed.filled.join('・')} を、動かした値（#${run.issue}・${run.phase}）で補った`);
    }
    return parsed;
}

/**
 * merge 途中（base 追従でコンフリクト）の worktree で resolve-conflict の worker を走らせ、
 * 解消できたかを確かめる（#1348）。worker はコンフリクトを解消して merge commit を作り、PR が
 * あれば push する。daemon は worker の申告だけを信じず、merge が完了して、始めるときに取りこもうとしていた
 * base の commit（`MERGE_HEAD`）を取り込み、PR があればリモートも同じ commit になっていることを git で確かめる。解消できなければ
 * merge を中断して元に戻す（呼び出し側が人間へ渡す）。
 * 人間が `POST /stop` で止めたら（`p.shouldStop` が true・#3506）、restart せずに merge を中断し、
 * `stopped: true` を付けて返す（呼び出し側が「人間が止めた」と理由を残して人間へ渡す）。
 * @param {object} p { issue, cwd, baseBranch, baseRef, files, pr, cfg, log, deps, shouldStop }
 * @returns {Promise<{ok: boolean, summary?: string, reason?: string, stopped?: boolean}>}
 */
async function runConflictResolver(p) {
    // ciFix（{pr, file}）は、取り込む PR の CI の直し（#5086）。マージの途中ではなく、push は呼び出し元がする
    const { issue, cwd, baseBranch, baseRef, files, pr, cfg, log, ciFix } = p;
    const deps = p.deps || {};
    const exec = deps.execFileP || execFileP;
    const run = deps.runPhase || runPhase;
    const phase = 'resolve-conflict';
    const meta = PHASE_BY_COMMAND[phase];
    const opts = { cwd, maxBuffer: 16 * 1024 * 1024 };
    const abort = () => abortMerge(cwd, exec);
    // 取りこむ commit は始めるときに決める。worktree は .git を共有しているので、解いているあいだにほかの作業の fetch で
    // baseRef（origin/develop）が進む。終わったときの baseRef で確かめると、解いた結果ごと断ってしまう（#5071）。
    // あとから進んだ分は次の巡回で追従する。読めなければ、これまでどおり baseRef で確かめる
    const target = await exec('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], opts)
        .then((r) => String(r.stdout).trim(), () => '') || baseRef;
    const resultDir = path.join(cwd, 'tmp');
    fs.mkdirSync(resultDir, { recursive: true });
    const resultFile = path.join(resultDir, `autopilot-result-${issue}-${phase}.json`);
    fs.rmSync(resultFile, { force: true });
    const env = {
        AUTOPILOT_ISSUE: String(issue),
        AUTOPILOT_PHASE: phase,
        AUTOPILOT_RESULT_FILE: resultFile,
        AUTOPILOT_PROJECT: String(cfg.project),
        AUTOPILOT_REPO: cfg.repo,
        AUTOPILOT_BASE_BRANCH: baseBranch,
        AUTOPILOT_BASE_REF: baseRef,
        AUTOPILOT_PR: pr ? String(pr) : '',
        AUTOPILOT_CONFLICT_FILES: (files || []).join('\n'),
        AUTOPILOT_CONFLICT_MODE: ciFix ? 'ci-fix' : 'merge',
        AUTOPILOT_SYNC_PR: ciFix ? String(ciFix.pr) : '',
        AUTOPILOT_CI_FAILURES_FILE: (ciFix && ciFix.file) || '',
    };
    const { command, promptDir } = (deps.workerCommand || workerCommand)(cfg, phase, cwd);
    log(`#${issue}: run ${phase} (${meta.skill}) — ${(files || []).length} files`);
    const res = await run({
        session: `autopilot-${phase}-${issue}`, cwd, env, command, promptDir, skill: meta.skill, issue,
        resultFile, log, watchdog: cfg.watchdog,
        // 人間が POST /stop で止めたら、restart せずに終える（#3506）
        shouldStop: p.shouldStop,
    });
    if (!res.ok) {
        await abort();
        if (res.action === 'stopped') return { ok: false, stopped: true, reason: CONFLICT_STOPPED_REASON };
        if (res.action === 'outside') return { ok: false, outside: res.outside, reason: res.reason };
        return { ok: false, reason: `worker が失敗・停止しました（${res.reason}）` };
    }
    const parsed = readRunResult(resultFile, { issue, phase }, log, deps.readResultFile);
    if (!parsed.ok) {
        await abort();
        return { ok: false, reason: `結果ファイルが不正でした: ${parsed.errors.join('; ')}` };
    }
    const summary = parsed.result.summary || '';
    if (parsed.result.signal !== 'done') {
        await abort();
        return { ok: false, reason: summary || parsed.result.error || `signal=${parsed.result.signal}` };
    }
    // worker の申告に加えて、merge が完了し base を取り込んだことを確かめる
    const verify = async () => {
        const merging = await exec('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], opts).then(() => true, () => false);
        if (merging) return 'merge が完了していません（MERGE_HEAD が残っている）';
        if ((await unmergedFiles(cwd, exec)).length) return '未解消のファイルが残っています';
        if (ciFix) {
            const { stdout } = await exec('git', ['status', '--porcelain', '-uno'], opts);
            return String(stdout).trim() ? 'コミットしていない変更が残っています' : null;
        }
        const contains = await exec('git', ['merge-base', '--is-ancestor', target, 'HEAD'], opts).then(() => true, () => false);
        if (!contains) return `HEAD が ${baseRef}${target === baseRef ? '' : `（始めたときの ${target.slice(0, 10)}）`} を取り込んでいません`;
        if (pr) {
            const head = String((await exec('git', ['rev-parse', 'HEAD'], opts)).stdout).trim();
            const { stdout: br } = await exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], opts);
            await exec('git', ['fetch', 'origin', String(br).trim()], opts).catch(() => {});
            const remote = await exec('git', ['rev-parse', `origin/${String(br).trim()}`], opts)
                .then((r) => String(r.stdout).trim(), () => '');
            if (remote !== head) return 'PR ブランチへ push されていません';
        }
        return null;
    };
    const problem = await verify();
    if (problem) {
        await abort();
        return { ok: false, reason: problem };
    }
    return { ok: true, summary };
}

const CONFLICT_STOPPED_REASON = '人間が止めました（POST /stop）。merge を中断して元に戻しました';

/**
 * resolve-conflict の worker を人間が止めたかを見る関数を返す（#3506）。印は dispatch の
 * `state.stopRequests` と分けた `state.conflictStops`（POST /stop が付ける）。dispatch の印のまま残すと、
 * 解消のあとに実作業系の AI Status に戻った item の stalled の復帰を止め続けるため。
 * @param {object} state
 * @param {number} issue
 * @returns {function(): boolean}
 */
function conflictStopProbe(state, issue) {
    return () => state.conflictStops instanceof Set && state.conflictStops.has(issue);
}

/**
 * resolve-conflict の印を捨てる（#3506）。呼び出し側の終わり（finally）で必ず呼ぶ。
 * @param {object} state
 * @param {number} issue
 */
function forgetConflictStop(state, issue) {
    if (state.conflictStops instanceof Set) state.conflictStops.delete(issue);
}

// In Progress + AI 作業中のまま run が無くなってから Blocked にするまでの猶予（#816）。
// 1 回の run の最大時間（watchdog tMaxMs）より長くして、生きている run を誤って止めない。
// 起動時は settings の watchdog から cfg.stuckMs を決める（watchdogFromSettings）ので、
// これはそれが無いときの保険（既定の上限 60 分 + 5 分）。daemon 再起動後はこの daemon が
// 初めて観測した時刻から測り直す（保守的）。
const DEFAULT_STUCK_MS = watchdogFromSettings().stuckMs;

// 終了コード規約（#953）。外部 supervisor（tools/autopilot/bin/autopilot-supervise）は
// この規約で「再起動するか停止のままにするか」を決める:
//   EXIT_OK   (0)  = 意図的な停止（POST /shutdown・SIGTERM・SIGINT）→ supervisor は再起動しない
//   EXIT_CRASH(1)  = 未知の非認証エラーによるクラッシュ → supervisor が再起動する
// 認証エラーは exit せずプロセス内 auto-pause（pausedBy='auth'・#949）で耐えるので、この規約の外。
const EXIT_OK = 0;
const EXIT_CRASH = 1;

// Issue 本文ディレクティブ（autopilot-base / autopilot-after）のキャッシュ TTL。
// 人間が本文を編集した変更は最大この時間で反映される。tick ごとの本文 fetch を避ける。
// worker が本文を書きかえうるので、worker が終わったらその Issue の分は捨てる（forgetDirectives・#3486）。
const DIRECTIVE_TTL_MS = 10 * 60 * 1000;

// `tools/autopilot/` 更新検知の間隔（#885）。git fetch は月に見合う頻度でよく、5 分より短くしない。
const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Issue 本文から導いたディレクティブ（base / after / assignee）を TTL キャッシュ付きで返す。
 * 取得に失敗したときは空ディレクティブにせず、前回のエントリがあればそれを、無ければ
 * `unavailable: true` を返す（fail-closed・#1309。判定は {@link directivesOnFetchFailure}）。
 * 呼び出し側は {@link directivesBlockDispatch} が真の item を dispatch しない。どちらも次回また取りに行く。
 * @returns {{base: string|null, after: number[], assignee: string|null, unavailable?: boolean}}
 */
async function getDirectives(cfg, state, issue, log, deps = {}) {
    // 本文と親（parent_issue_url）を REST 1 回で取る（EPIC #2384: 重さの推定と優先度の継承に使う）。
    // テストが getIssueBody だけを注入するときは親なしで動く。
    const getMeta = deps.getIssueMeta
        || (deps.getIssueBody
            ? async (r, n, t) => ({ body: await deps.getIssueBody(r, n, t), parent: null })
            : project.getIssueMeta);
    if (!state.directives) state.directives = new Map();
    const cached = state.directives.get(issue);
    const now = cfg.now();
    if (cached && now - cached.at < (cfg.directiveTtlMs || DIRECTIVE_TTL_MS)) return cached;
    // 取得の途中で forgetDirectives が捨てたら（worker が本文を書きかえて終わった）、取った本文は古いかもしれない。
    // その結果はキャッシュに戻さない（#3486）
    const forgetCount = directiveForgetCount(state, issue);
    let entry;
    try {
        const meta = await getMeta(cfg.repo, issue, deps.token || await project.readToken());
        const body = (meta && meta.body) || '';
        entry = {
            base: parseBaseBranch(body), after: parseAfterIssues(body),
            assignee: parseAssigneeDirective(body), at: now,
            parent: (meta && meta.parent) || null,
            // 重さの推定（scheduler.analyzeContent）に使う。タイトルは tick で item から足す
            body,
        };
        if (entry.parent) {
            if (!state.parents) state.parents = new Map();
            state.parents.set(issue, entry.parent);
        }
    } catch (e) {
        entry = directivesOnFetchFailure(cached, now, cfg.directiveTtlMs || DIRECTIVE_TTL_MS);
        log(`#${issue}: directive fetch failed (${entry.unavailable ? 'dispatch を見送り' : '前回の値を使用'}): ${e.message}`);
    }
    if (directiveForgetCount(state, issue) !== forgetCount) return entry;
    state.directives.set(issue, entry);
    return entry;
}

/**
 * Issue の本文のキャッシュを {@link forgetDirectives} が捨てた回数（取得の途中で捨てられたかの判定に使う）。
 * @param {object} state daemon の state
 * @param {number} issue Issue の番号
 * @returns {number}
 */
function directiveForgetCount(state, issue) {
    return (state.directiveForgets instanceof Map && state.directiveForgets.get(issue)) || 0;
}

/**
 * 本文のディレクティブのキャッシュから、指定した Issue のエントリを捨てる（#3486）。
 * 次に要るときに本文を取り直す。取り直しに失敗したら前の値に戻らず unavailable（着手しない）になるので、
 * 書きかえる前の本文で着手を判定しない（fail-closed・#1309）。
 * @param {object} state daemon の state
 * @param {number[]|null} issues 捨てる Issue（{@link directiveIssuesToForget} の結果）
 */
function forgetDirectives(state, issues) {
    if (!state) return;
    // 取得の途中の結果を戻さないよう、捨てた回数を数える（getDirectives が取得の前後で比べる）。
    // キャッシュがまだ無くても、取得の途中かもしれないので数える
    if (!(state.directiveForgets instanceof Map)) state.directiveForgets = new Map();
    for (const n of issues || []) {
        state.directiveForgets.set(n, directiveForgetCount(state, n) + 1);
        if (state.directives instanceof Map) state.directives.delete(n);
    }
}

/**
 * いまの並列の上限（EPIC #2384）。settings.scheduler ← CLI の --concurrency（全体の上限）←
 * モニターからの一時的な上書き（`state.schedulerOverrides`・再起動で消える）の順に後勝ち。
 * @returns {object} scheduler.resolveSchedulerLimits の結果
 */
function currentSchedulerLimits(cfg, state) {
    const cli = cfg.cliConcurrency ? { maxTotal: cfg.cliConcurrency } : {};
    return scheduler.resolveSchedulerLimits(
        { ...((cfg.settings && cfg.settings.scheduler) || {}), ...cli },
        (state && state.schedulerOverrides) || {},
    );
}

/**
 * 空きメモリ（/proc/meminfo の MemAvailable）と CPU（loadavg の 1 分値・CPU 数）を読む。
 * /proc が無い環境（macOS）ではメモリを null にし、計画はメモリを見ずに上限だけで決める。
 * @param {object} [deps] { readFile, loadavg, cpus }（テスト用）
 * @returns {{memAvailableMb:(number|null), load1:(number|null), cpus:(number|null)}}
 */
function readResources(deps = {}) {
    let memAvailableMb = null;
    try {
        memAvailableMb = scheduler.parseMemAvailableMb((deps.readFile || fs.readFileSync)('/proc/meminfo', 'utf8'));
    } catch (e) { /* /proc が無い */ }
    let load1 = null;
    let cpus = null;
    try {
        load1 = (deps.loadavg || os.loadavg)()[0];
        cpus = (deps.cpus || os.cpus)().length || null;
    } catch (e) { /* 取れなくても動く */ }
    return { memAvailableMb, load1, cpus };
}

/**
 * 並列の計画に数える「実行中の worker」。Issue のフェーズの worker に、そうでない worker
 * （タスク・学びの PR・現在地の job）を足す。どれも同じ claude を動かすので全体の上限に数える。
 * 手元の dev server を動かしている作業は、見立てによらず重いと数える（#5567）。その Issue は
 * `state.devServerIssues` に置き、モニターの重さの表示も同じものを使う。
 * @returns {{issue: (number|string), weight: string}[]}
 */
function runningWorkersForPlan(state, deps = {}) {
    if (!state.weights) state.weights = new Map();
    state.devServerIssues = devServerIssues((deps.listProcesses || listProcesses)(), WORKTREE_ROOT);
    const issues = [...state.running.entries()].map(([issue, r]) => ({
        issue,
        // 解消中は、前のフェーズで覚えた重さ（軽い review など）を使わない（#5086）
        weight: (state.devServerIssues.has(issue) && 'heavy')
            || (r && r.phase !== 'resolve-conflict' && state.weights.get(issue))
            || scheduler.estimateWeight({ phase: r && r.phase }).weight,
    }));
    const extra = learnTasks.runningWorkers(state);
    if (state.currentStatusJob) extra.push({ issue: 'current-status', weight: 'light' });
    for (const n of state.releaseAnswerJobs || []) extra.push({ issue: `release-answer-${n}`, weight: 'light' });
    for (const n of (state.humanPlanJobs || new Map()).keys()) extra.push({ issue: `human-plan-${n}`, weight: 'light' });
    for (const key of state.talkRuns || []) extra.push({ issue: `talk-${key}`, weight: 'light' });
    extra.push(...designIo.designWorkers(state));
    return [...issues, ...extra];
}

/**
 * タスクの worker（Kind=Task の Issue・確かめ直し）を、Issue のフェーズの worker の計画のあとの残りの枠で始めてよいか決める。
 * @param {{issue: string, weight: string}[]} cands
 * @returns {string[]} 始めてよい cands の issue
 */
function planExtraSlots(cands, cfg, state, deps = {}) {
    const limits = currentSchedulerLimits(cfg, state);
    const resources = (deps.readResources || readResources)();
    return scheduler.planSlots({ candidates: cands, running: runningWorkersForPlan(state, deps), limits, resources }).picked;
}

/**
 * コンフリクトの解消（develop の取りこみ・取りこみの CI の直し・topic 宛ての PR の解消）を始めてよいか（#5086）。
 * 以前は worker の数だけを見て、develop が進むと一度に始まりコンテナが止まった。重い作業として、上限・空きメモリ・負荷で決める。
 * 返す関数は、true を返したら呼び出し元がすぐ始める前提で、始めた分のメモリを次の判断から引く（すぐには減らないため）。
 * 断ったことは `state.conflictWait` に残し、planDispatch が重い枠を 1 つ空ける（先に走る dispatch に先を越され続けない）。
 * @param {string} key 呼び出し元の区別（`merge` / `sync`）。巡回のたびに作り直して、待ちの印を消す
 * @returns {function(): boolean}
 */
function conflictCapacity(cfg, state, key, deps = {}) {
    state.conflictWait = { ...(state.conflictWait || {}), [key]: false };
    let started = 0;
    return () => {
        const limits = currentSchedulerLimits(cfg, state);
        const resources = (deps.readResources || readResources)();
        if (typeof resources.memAvailableMb === 'number') resources.memAvailableMb -= started * limits.heavyMemMb;
        const ok = scheduler.planSlots({
            candidates: [{ issue: 'resolve-conflict', weight: 'heavy' }], running: runningWorkersForPlan(state, deps), limits, resources,
        }).picked.length > 0;
        if (ok) started += 1;
        else state.conflictWait[key] = true;
        return ok;
    };
}

/**
 * after が解けた候補から、この tick で始めるものを決める（EPIC #2384）。
 * 優先度（自分 → 親 EPIC → 既定 P2）→ 続きの作業か（直し → PR の続き → 新しい作業・#2472）→
 * Project の並びで並べ、重さを推定し、上限と空きメモリ・CPU で
 * 計画する（判断は scheduler.js の純粋関数）。計画と理由は `state.schedulePlan` に置き、モニターと
 * ログに出す。始めるものの重さは `state.weights` に覚え、次の tick の「実行中の重いもの」に数える。
 * @param {object[]} eligible Project の並びの候補（phase 付き）
 * @param {Map<number, object>} directivesByIssue getDirectives の結果
 * @param {object[]} items この tick の Project item（Priority と親の Priority を引く）
 * @param {object} limits currentSchedulerLimits の結果
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] { readResources }（テスト用）
 * @returns {object[]} 始める item（優先度の順）
 */
function planDispatch(eligible, directivesByIssue, items, limits, cfg, state, log, deps = {}) {
    const priorityByIssue = new Map((items || []).map((it) => [it.issue, it.priority || null]));
    const parentByIssue = state.parents || new Map();
    // 人間が答えを渡したリリース確認は、読むだけなので軽く数え、同じ優先度の中で先に始める（#5614）
    const handedOver = (c) => c.phase === 'release-check' && Boolean(state.releaseHandovers && state.releaseHandovers[c.issue]);
    const ordered = scheduler.orderByPriority(eligible
        // 答えを読んで Issue に書いているあいだは、続きを始めない（同じ答えを 2 か所で書かない）
        .filter((c) => !(handedOver(c) && releaseAnswerJob.isReadingAnswer(state, c.issue))).map((c) => ({ ...c, handedOver: handedOver(c) })), { priorityByIssue, parentByIssue });
    if (!state.weights) state.weights = new Map();
    for (const k of [...state.weights.keys()]) if (!state.running.has(k)) state.weights.delete(k);
    const withWeight = ordered.map((item) => {
        const d = directivesByIssue.get(item.issue) || {};
        const est = scheduler.estimateWeight({
            phase: item.phase,
            handedOver: item.handedOver,
            content: scheduler.analyzeContent(item.title, d.body || ''),
        });
        return { ...item, weight: est.weight, weightSource: est.source, weightReasons: est.reasons };
    });
    const running = runningWorkersForPlan(state, deps);
    const resources = (deps.readResources || readResources)();
    // 待っているコンフリクトの解消のために、重い枠を 1 つ残す（conflictCapacity・#5086）
    const conflictWaiting = Object.values(state.conflictWait || {}).some(Boolean);
    const planLimits = conflictWaiting ? { ...limits, maxHeavy: Math.max(0, limits.maxHeavy - 1) } : limits;
    const plan = scheduler.planSlots({ candidates: withWeight, running, limits: planLimits, resources });
    if (conflictWaiting) plan.reason += '。コンフリクトの解消が待っているので重い枠を 1 つ残す';
    // 同じ優先度で直し・PR の続きを先にしたときは、その理由も上限の窓の理由に出す（#2472・#2935）
    const orderNote = scheduler.describeOrder(ordered);
    if (orderNote) plan.reason += `。順: ${orderNote}`;
    const pickedSet = new Set(plan.picked);
    const picked = withWeight.filter((c) => pickedSet.has(c.issue));
    for (const c of picked) state.weights.set(c.issue, c.weight);
    const prev = state.schedulePlan && state.schedulePlan.reason;
    state.schedulePlan = {
        at: cfg.now(),
        reason: plan.reason,
        summary: plan.summary,
        started: picked.map((c) => ({ issue: c.issue, phase: c.phase, weight: c.weight, priority: c.priority })),
        waiting: plan.waiting.slice(0, 20),
        order: withWeight.slice(0, 20).map((c) => ({
            issue: c.issue, priority: c.priority, prioritySource: c.prioritySource, stage: c.stage, weight: c.weight,
        })),
    };
    // 同じ理由を毎 tick 出し続けない（変わったとき・始めたときだけ）
    if (picked.length || plan.reason !== prev) log(`schedule: ${plan.reason}`);
    return picked;
}

/**
 * assignees が 2 人以上の item だけ、本文の `autopilot-assignee:` ディレクティブを解決して
 * `item.assigneeDirective` を補う（#938）。0/1 人の item はディレクティブが無意味なので
 * 本文 fetch をスキップする（`.claude/rules/autopilot/github-api.md` の API 予算規約）。
 * 取得は {@link getDirectives} の TTL キャッシュを共用するため、後続の base/after 解決
 * （同じ tick 内の候補選別）と合わせて追加の GraphQL/REST は増えない。
 * dispatch（{@link tick}）と board（{@link refreshBoard}）の両方で、
 * `selectActionable`/`selectBoardItems`（= `itemOwner`/`ownsItem`/`isAssignee` を使う箇所）の
 * **前**に呼ぶ必要がある。
 * @param {object[]} items
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] getDirectives へそのまま渡す（テスト用の差し替え）
 * @returns {Promise<object[]>} assigneeDirective を補った新しい配列（元の item は変更しない）
 */
async function populateAssigneeDirectives(items, cfg, state, log, deps = {}) {
    const out = [];
    for (const item of items || []) {
        if (!item || (item.assignees || []).length < 2) { out.push(item); continue; }
        const { assignee } = await getDirectives(cfg, state, item.issue, log, deps);
        out.push({ ...item, assigneeDirective: assignee });
    }
    return out;
}

/**
 * Bot のトークンが取れないときにモニタ・status へ出す手順。
 * Bot の鍵はローカルの `~/.config/smalruby-bot/private-key.pem`（ホストのファイルを read-only でマウント）。
 */
const REAUTH_HINT =
    'Bot のトークンが取れません。コンテナで `ls -l ~/.config/smalruby-bot/private-key.pem` と `bin/bot-token --whoami` を確かめてください。' +
    '鍵が無い・鍵を替えた（古い鍵を GitHub で消した）ときは、人間がホストの `~/.config/smalruby-bot/private-key.pem` に新しい鍵を置きます' +
    '（手順は docs/github-app-bot/README.md の「鍵のローテーション」）。回復すると autopilot は自動で再開します。';

/**
 * 起動時に認証が取れず Project 情報を待っている間（state.booting）にモニタへ出す手順。
 * Bot の鍵はローカルのファイルなので、鍵を置き直せば 30 秒ごとの確かめ直しで起動まで進む。
 */
const BOOT_REAUTH_HINT =
    'Bot のトークンが取れないので、autopilot は起動を待っています。コンテナで `ls -l ~/.config/smalruby-bot/private-key.pem` と ' +
    '`bin/bot-token --whoami` を確かめてください。鍵が無い・鍵を替えた（古い鍵を GitHub で消した）ときは、' +
    '人間がホストの `~/.config/smalruby-bot/private-key.pem` に新しい鍵を置きます（手順は docs/github-app-bot/README.md の「鍵のローテーション」）。' +
    'トークンが取れると autopilot が起動します（30 秒ごとに確かめ直します）。';

/** 起動時の認証待ちで、認証を確かめ直す間隔（人間が鍵を置き直したのを拾うため） */
const BOOT_AUTH_RETRY_MS = 30_000;

/**
 * 起動待ち（state.booting）の間に受け付けない操作。どれも Project の ID・フィールドが要る。
 * /resume は auth の pause を外しても稼働できないので、理由を返して断る。
 */
const BOOT_BLOCKED_PATHS = new Set(['/tick', '/refresh', '/later', '/inject', '/resolve-conflict', '/resume', '/priority']);

/**
 * 認証ヘルスチェック（無人運用）。bot トークンの取得を試み、
 * - 失敗（鍵のファイルが無い・GitHub App の設定がちがう等）→ **auto-pause**（pausedBy='auth'）し、
 *   サニタイズ済みエラーと再認証手順を /status・モニタに surface する
 * - 回復（auth で pause 中に成功）→ **auto-resume**
 * 人間が明示的に pause した状態（pausedBy='human'）は上書きしない。
 * @returns {Promise<boolean>} 認証が健全なら true
 */
async function checkAuthHealth(cfg, state, log, deps = {}) {
    const getToken = deps.botToken || project.botToken;
    try {
        await getToken();
        const wasAuthPaused = state.pausedBy === 'auth';
        Object.assign(state, authRecoveryPatch(state));
        if (wasAuthPaused) log('auth recovered — auto-resume');
        return true;
    } catch (e) {
        recordAuthFailure(state, e, log);
        return false;
    }
}

/**
 * 認証失敗を state に記録し **auto-pause（pausedBy='auth'）** へ落とす（#949）。
 * checkAuthHealth の onError 経路と、tick 途中・非同期経路（safety net）で捕捉した
 * 認証系エラーの合流点。人間が明示 pause 中（pausedBy='human'）はエラー記録のみで
 * pause の主体を上書きしない（`pausedBy` の区別を保つ不変条件）。
 * @param {object} state daemon の可変状態
 * @param {Error|string} err 認証系エラー
 * @param {function} log
 * @returns {string} surface 用にサニタイズ済みのメッセージ
 */
function recordAuthFailure(state, err, log) {
    const msg = sanitizeForSurface(
        `${(err && err.message) || err}${err && err.stderr ? `: ${err.stderr}` : ''}`,
        300,
    );
    if (state.pausedBy === 'human') {
        // 人間の pause を尊重しつつエラーだけ記録する
        state.authError = msg;
        return msg;
    }
    if (state.pausedBy !== 'auth') log(`auth failure — auto-pause: ${msg}`);
    state.paused = true;
    state.pausedBy = 'auth';
    state.authError = msg;
    return msg;
}

/**
 * プロセスレベルの安全網（#949 → #953 で方針転換）。tick の各 apply ステップ・PR 投影・
 * face sync 等は fire-and-forget で呼ばれる箇所があり、その非同期経路で reject/throw が
 * 未捕捉のままプロセスに届きうる。
 *
 * - **認証系エラー**: 従来どおりプロセス内で auto-pause（pausedBy='auth'・#949）。トークンの
 *   一時的な取得失敗はこれで耐える。**終了しない**。
 * - **未知の非認証エラー**: Node 公式ドキュメントでは `uncaughtException` 後のプロセスは
 *   「未定義の状態」であり継続は非推奨（データ不整合・ゾンビ状態を招く）。よって
 *   サニタイズして log に残したうえで **`process.exit(EXIT_CRASH)`** し、外部 supervisor
 *   （`autopilot-supervise`）に再起動を委ねる（#953）。「log して継続」分岐は廃止した。
 * @param {object} state daemon の可変状態
 * @param {Error|string} err
 * @param {function} log
 * @param {string} [kind] ログ用のイベント種別（'unhandledRejection' 等）
 * @param {object} [proc] exit を呼ぶ process（テスト用に差し替え可能）
 */
function handleProcessError(state, err, log, kind = 'error', proc = process) {
    if (isAuthError(err)) {
        recordAuthFailure(state, err, log);
        return;
    }
    // 未知の非認証エラーは Node 準拠でクラッシュ扱い。supervisor が再起動する。
    log(`${kind}（プロセス終了 exit ${EXIT_CRASH} — supervisor が再起動）: ${sanitizeForSurface(`${(err && err.message) || err}`, 300)}`);
    proc.exit(EXIT_CRASH);
}

/**
 * {@link handleProcessError} を process のグローバルハンドラとして 1 度だけ張る（#949/#953）。
 * @param {object} state
 * @param {function} log
 * @param {object} [proc] テスト用に process を差し替え可能
 */
function installProcessSafetyNet(state, log, proc = process) {
    proc.on('unhandledRejection', (reason) => handleProcessError(state, reason, log, 'unhandledRejection', proc));
    proc.on('uncaughtException', (err) => handleProcessError(state, err, log, 'uncaughtException', proc));
}

/**
 * Project の ID とフィールド定義を取る（起動時に 1 度）。bot トークンが要るので、
 * Bot のトークンが取れないと認証系エラーで throw する。
 * @param {object} cfg owner / project を使う
 * @returns {Promise<{projectId: string, fields: object}>}
 */
async function resolveProjectInfo(cfg) {
    const token = await project.botToken();
    const proj = await project.getProject(cfg.owner, cfg.project, token);
    const fields = await project.getFields(cfg.owner, cfg.project, token);
    return { projectId: proj.id, fields };
}

/**
 * 人間の pause を残すファイル（#2384）。monitor-answers.json と同じ置き場（`AUTOPILOT_STATE_DIR`、
 * 既定 `tmp/autopilot-state/`）。ポートごとに分け、同じ人の別の daemon の pause を巻き込まない。
 * @param {object} cfg port を見る
 * @returns {string}
 */
function humanPauseFilePath(cfg) {
    const port = (cfg && cfg.port) || 8787;
    return path.join(currentStatusJob.stateDir(), `human-pause-${port}.json`);
}

/**
 * 人間の pause をファイルに書く・消す（{@link humanPauseFileAction} が決める）。
 * 失敗しても daemon は止めない（ログに残すだけ）。
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] テスト用 { file, fs, now }
 */
function persistHumanPause(cfg, state, log, deps = {}) {
    const file = deps.file || humanPauseFilePath(cfg);
    const fsx = deps.fs || fs;
    try {
        if (humanPauseFileAction(state) === 'write') {
            fsx.mkdirSync(path.dirname(file), { recursive: true });
            const pausedAt = state.pausedAt || new Date((deps.now || Date.now)()).toISOString();
            state.pausedAt = pausedAt;
            fsx.writeFileSync(file, `${JSON.stringify({ pausedBy: 'human', pausedAt })}\n`);
        } else {
            state.pausedAt = null;
            fsx.rmSync(file, { force: true });
        }
    } catch (e) { log(`human pause file warn: ${e.message}`); }
}

/**
 * 起動時、人間の pause のファイルがあれば pause したまま始める（最初の tick より前に呼ぶ・#2384）。
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] テスト用 { file, fs }
 * @returns {boolean} pause を戻したら true
 */
function restoreHumanPause(cfg, state, log, deps = {}) {
    const file = deps.file || humanPauseFilePath(cfg);
    const fsx = deps.fs || fs;
    let saved = null;
    try {
        if (!fsx.existsSync(file)) return false;
        saved = JSON.parse(fsx.readFileSync(file, 'utf8'));
    } catch (e) { log(`human pause file warn: ${e.message}`); }
    const patch = restoredHumanPause(saved);
    if (!patch) return false;
    Object.assign(state, patch);
    log(`paused (人間の一時停止を引き継いだ${patch.pausedAt ? `: ${patch.pausedAt}` : ''}) — 再開は POST /resume`);
    return true;
}

/**
 * 起動時に Project 情報を取り、cfg に入れる（#1510）。
 *
 * Bot のトークンが取れない（鍵のファイルが無いなど）と、以前はここで落ちてモニタすら開けなかった。
 * いまは HTTP サーバを先に立て、認証系エラーのあいだは **auto-pause（pausedBy='auth'）+
 * state.booting** で待つ。{@link BOOT_AUTH_RETRY_MS} ごとの再試行で回復を拾ったら、Project 情報を取って抜ける。
 * 認証以外のエラーは従来どおり throw する（exit → supervisor が再起動・#953）。`once`（単発実行）は
 * 待たずに認証エラーも throw する。
 *
 * state.booting は main が **true で初期化**しておく（最初の取得が終わるまで Project 情報が無いので、
 * 認証が通る起動でもその間の /tick 等を断る）。
 * @param {object} cfg projectId / fields / statusOrder を書き込む
 * @param {object} state booting / paused / pausedBy / authError を書き換える
 * @param {Function} log
 * @param {object} [deps] テスト用（resolveProjectInfo / sleep / retryMs）と once
 * @returns {Promise<void>}
 */
async function bootProjectInfo(cfg, state, log, deps = {}) {
    const resolve = deps.resolveProjectInfo || resolveProjectInfo;
    const wait = deps.sleep || sleep;
    const retryMs = deps.retryMs || BOOT_AUTH_RETRY_MS;
    const now = deps.now || (() => Date.now());
    const readLimits = deps.getRateLimit || (async () => project.getRateLimit(await project.botToken()));
    state.booting = true;
    let rateAttempt = 0;
    for (;;) {
        let info;
        try {
            info = await resolve(cfg);
        } catch (e) {
            // レート制限（#2384）: exit すると supervisor が再起動してまた落ちるだけなので、
            // HTTP を立てたまま残量が戻るのを待つ。rate_limit の問い合わせはレートを消費しない。
            if (isRateLimitError(e) && !deps.once) {
                let limits = null;
                try { limits = await readLimits(); } catch (le) { log(`boot: rate_limit を取れない: ${le.message}`); }
                const { waitMs, resetAt } = bootRateLimitWait(limits, now(), rateAttempt);
                rateAttempt += 1;
                state.bootWait = {
                    reason: 'rate-limit',
                    message: sanitizeForSurface(e.message || String(e), 300),
                    resetAt: resetAt ? new Date(resetAt).toISOString() : null,
                    retryAt: new Date(now() + waitMs).toISOString(),
                };
                log(`boot: GitHub のレート制限で起動できない — ${Math.round(waitMs / 1000)} 秒後に取り直す` +
                    (resetAt ? `（リセット ${state.bootWait.resetAt}）` : ''));
                await wait(waitMs);
                continue;
            }
            if (!isAuthError(e) || deps.once) {
                state.booting = false;
                state.bootWait = null;
                throw e;
            }
            state.bootWait = null;
            if (!state.authError) log('boot: bot トークンが取れないため、取れるようになるまで待つ');
            recordAuthFailure(state, e, log);
            await wait(retryMs);
            continue;
        }
        cfg.projectId = info.projectId;
        cfg.fields = info.fields;
        // 投入順を Board view の見た目に揃えるための Status 列順（= option 定義順）
        cfg.statusOrder = Object.keys((info.fields.Status && info.fields.Status.options) || {});
        if (state.authError) log('boot: 認証が回復した — 稼働を始める');
        if (state.bootWait) log('boot: レート制限が戻った — 稼働を始める');
        Object.assign(state, authRecoveryPatch(state));
        state.bootWait = null;
        state.booting = false;
        return;
    }
}

/**
 * 目印を信じる Bot を、Bot の設定（`bin/bot-token --bot-email`）から決め直す（#2911）。起動の Project 情報の
 * 取得のあと（Bot のトークンが取れてから）に 1 回だけ呼ぶ。いまの値（env か既定）と食い違えばログに 1 行出し、
 * Bot の設定のほうを使う（目印を書くのはその Bot なので）。読めなければ、いまの値のままにしてログに 1 行出す。
 * @param {function} log
 * @param {object} [deps] { botIdentity }（テスト用）
 * @returns {Promise<{login:string, id:(number|null)}>} 決めた Bot
 */
async function resolveAutopilotBotIdentity(log, deps = {}) {
    const read = deps.botIdentity || project.botIdentity;
    const current = getAutopilotBot();
    let actual = null;
    try {
        actual = await read();
    } catch (e) {
        log(`bot: Bot の設定から login を引けない — ${current.login} のまま（${sanitizeForSurface(e.message || String(e), 200)}）`);
        return current;
    }
    if (!actual) {
        log(`bot: Bot の設定（bin/bot-token --bot-email）を読めない — ${current.login} のまま`);
        return current;
    }
    const line = botIdentityMismatchLine(current, actual);
    if (line) log(line);
    setAutopilotBot(chooseAutopilotBot(current, actual));
    return getAutopilotBot();
}

/**
 * item を Blocked にして人間へハンドオフする（Status=Blocked + 🙋 ラベル + 説明コメント）。
 * dispatch の run 失敗と tick の stuck 検知の両方から使う（#813/#816）。
 * @param {object} item Project item
 * @param {string|null} body 投稿する bot コメント本文（null ならコメントしない）
 * @param {object} cfg
 * @param {function} log
 * @param {object} [deps] テスト用に I/O を差し替え可能
 * @param {object|null} [state] daemon の可変状態。渡すと Blocked を board キャッシュにも live 反映する（#888）
 */
async function markBlocked(item, body, cfg, log, deps = {}, state = null) {
    const token = deps.token || await project.botToken();
    const findItemId = deps.findItemId || project.findItemId;
    const setField = deps.setField || project.setField;
    const postIssueComment = deps.postIssueComment || project.postIssueComment;
    const syncFaces = deps.syncFaces || ((it) => syncFacesAfterIntents(it, [], cfg, log));
    const ctx = { projectId: cfg.projectId, fields: cfg.fields };
    const itemId = item.itemId || await findItemId(cfg.owner, cfg.project, item.issue, token);
    try {
        await setField(ctx, itemId, 'Status', 'Blocked', token);
        // Blocked は人間の注意を要する最重要遷移。他の書き込み局面と同様に board キャッシュへも
        // live 反映し、refreshBoard（既定 5 分間隔）を待たず monitor の 5 秒 poll で見えるようにする（#888）。
        patchBoardCache(state, item.issue, [{ field: 'Status', value: 'Blocked' }]);
    } catch (e) { log(`#${item.issue}: mark Status failed: ${e.message}`); }
    if (body) {
        try { await postIssueComment(cfg.repo, item.issue, body, token); }
        catch (e) { log(`#${item.issue}: block comment failed: ${e.message}`); }
    }
    await syncFaces({ ...item, status: 'Blocked', hitlLabel: true });
}

/**
 * 止めるのが分解済みの EPIC か、分解の途中の EPIC（#6308）なら、止まったときのコメントに書く、動き出す手順（#6071）。ほかは null（いままでの文を書く）。
 * 子の数と合意の行は、分解の途中で変わっていることがあるので、その 1 件だけ読み直す。読めなければ板の値を使う。
 * @param {object} item { issue, kind, labels, aiStatus: 止めたときに GitHub に残る AI Status }
 * @param {object} cfg
 * @param {object|null} state
 * @param {function} log
 * @param {object} [deps] { readToken, getBoardEnrichment }（テスト用）
 * @returns {Promise<string|null>}
 */
async function epicRestartSteps(item, cfg, state, log, deps = {}) {
    if (!isTrackerItem(item)) return null;
    let now = (state && state.board && (state.board.items || []).find((x) => x && x.issue === item.issue)) || {};
    try {
        const token = await (deps.readToken || project.readToken)();
        now = (await (deps.getBoardEnrichment || project.getBoardEnrichment)(cfg.repo, [item.issue], token, { bodyOf: [item.issue] }))[item.issue] || now;
    } catch (e) { log(`#${item.issue}: 止まったときの手順のための読み直しに失敗（板の値を使う）: ${sanitizeForSurface(e.message || '', 200)}`); }
    // 止めたあと（Blocked）の形で見る
    const x = { ...item, status: 'Blocked', hitl: true, subIssues: now.subIssues, agreed: now.agreed == null ? null : now.agreed };
    return epicSplit(x) || epicCut(x) ? restartSteps(x) : null;
}

/** run 失敗時の Blocked コメント本文（#816）。reason は呼び出し側でサニタイズ済みであること。steps は {@link epicRestartSteps} */
function failureBlockBody(skill, issue, reason, steps = null) {
    return (
        `🤖 autopilot: \`${skill}\` フェーズの run が完了できなかったため **Blocked** にしました。\n\n` +
        `**理由**: ${escapeMarkers(reason)}\n\n` +
        humanStepsText(steps, `ログ（\`/log?issue=${issue}\`）と worktree を確認し、原因を取り除いた上で ` +
            '`🙋 HITL` を外すと autopilot が再開します' +
            '（PR があれば指摘対応、無ければ再トリアージ）。手動で Status を動かして再ルートしても、' +
            '不要なら Icebox / Close にしても構いません。', `ログ（\`/log?issue=${issue}\`）と worktree を確認してください。`)
    );
}

/**
 * 人間が POST /stop で worker を止めたときの Blocked コメント本文（#3500）。止めた Issue は起動し直さず、
 * 人間が 🙋 を外す（または Status を動かす）まで待つ。
 * @param {string} skill フェーズのプロンプト名
 * @param {string|null} [steps] {@link epicRestartSteps}
 * @returns {string}
 */
function stoppedBlockBody(skill, steps = null) {
    return (
        `🤖 autopilot: \`${skill}\` フェーズの worker を人間が止めたため **Blocked** にしました。` +
        '止めた Issue は autopilot が起動し直しません。\n\n' +
        humanStepsText(steps, '続けてよければ `🙋 HITL` を外すと autopilot が再開します。') +
        '要らなければ Status を動かす（Icebox / Close など）か、そのままにしてください。'
    );
}

/**
 * signal=error 時の Blocked コメント本文。reason は呼び出し側でサニタイズ済みであること。
 * 生ログは機密を含みうるため GitHub に全文を載せず、ローカル参照へ誘導する。
 */
function errorBlockBody(skill, reason, steps = null) {
    return (
        `🤖 autopilot: \`${skill}\` フェーズが回復不能なエラーを報告したため **Blocked** にしました。\n\n` +
        `**理由（サニタイズ済み要約）**: ${escapeMarkers(reason || '（ローカルログ参照）')}\n\n` +
        '詳細な生ログは機密情報を含む可能性があるため GitHub には載せていません。' +
        'ローカルの daemon ログと worktree を確認してください。\n\n' +
        humanStepsText(steps, '原因を取り除いた上で `🙋 HITL` を外すと autopilot が再開します（PR があれば指摘対応、無ければ再トリアージ）。')
    );
}

/** stuck 検知時の Blocked コメント本文（#816） */
function stuckBlockBody(item, stuckMinutes, steps = null) {
    return (
        `🤖 autopilot: Status が **In Progress** / AI Status=\`${item.aiStatus}\` のまま約 ` +
        `${stuckMinutes} 分進行が止まっていました（run が見当たりません。daemon 再起動や run の異常終了が原因）。` +
        '安全のため **Blocked** にしました。\n\n' +
        humanStepsText(steps, `ログ（\`/log?issue=${item.issue}\`）と worktree を確認してください。` +
            '`🙋 HITL` を外すと autopilot が再開します（PR があれば指摘対応、' +
            '無ければ再トリアージ）。再実装なら Sprint Backlog へ、続きから再開なら Review へ ' +
            'Status を動かしても構いません。', `ログ（\`/log?issue=${item.issue}\`）と worktree を確認してください。`)
    );
}

/**
 * 連続 checkpoint が反復上限を超えたときの Blocked コメント本文（協調的チェックポイント・
 * EPIC #906・#912）。無限ループ防止のための daemon 側エスカレーションであり、worker 自身が
 * エラーを報告したわけではないことを明示する（errorBlockBody とは文言を分ける）。
 */
function checkpointEscalationBody(item, iteration, maxIterations, steps = null) {
    const look = 'このスレッドの `autopilot-continuation` コメント（残タスク・次の一手）を' +
        '確認し、実装方針の見直しや粒度の分割を検討してください。' +
        `ログ（\`/log?issue=${item.issue}\`）と worktree も参考にできます。`;
    return (
        `🤖 autopilot: 連続チェックポイントが ${iteration} 回に達し、反復上限（${maxIterations} 回）を` +
        '超えました。無限ループ防止のため **Blocked** にしました（worker 自身がエラーを報告した' +
        'わけではありません）。\n\n' +
        humanStepsText(steps, look + '`🙋 HITL` を外すと autopilot が再開します（PR があれば指摘対応、無ければ再トリアージ）。', look)
    );
}

/**
 * 🧭 トラッカーの連続チェックポイントが反復上限を超えたときのコメント本文（#4451）。
 * トラッカーは Blocked にすると 🙋 を外しても再開しないので、Awaiting Continuation のまま 🙋 で止める。
 * 案内も、その出口（🙋 を外すとリリース確認を続きから再開する）に合わせる。
 * @param {object} item { issue }
 * @param {number} iteration 今回の checkpoint の回数
 * @param {number} maxIterations 反復上限
 * @returns {string}
 */
function trackerCheckpointEscalationBody(item, iteration, maxIterations) {
    return (
        `🤖 autopilot: リリース確認の連続チェックポイントが ${iteration} 回に達し、反復上限（${maxIterations} 回）を` +
        '超えました。無限ループ防止のため、続きを始めずに `🙋 HITL` を付けて止めました' +
        '（worker 自身がエラーを報告したわけではありません）。\n\n' +
        `**人間の対応**: このスレッドの \`autopilot-continuation\` コメント（残タスク・次の一手）と` +
        `ログ（\`/log?issue=${item.issue}\`）を確認してください。` +
        '`🙋 HITL` を外す（モニターの「続きを始めてもらう」でもよい）と、release-check が続きから再開します。' +
        'このあとも区切るたびに、同じように 🙋 で止まります。'
    );
}

/**
 * In Progress + AI 作業中のまま run が無く、一定時間動かない item を検知して Blocked にする（#816）。
 * 観測した時刻を state.stuckSince に記録し、DEFAULT_STUCK_MS を超えたら markBlocked。
 * 候補でなくなった（status が進んだ等）issue は追跡から外す。
 */
async function detectStuck(items, cfg, state, log, deps = {}) {
    const now = cfg.now();
    const stuckMs = cfg.stuckMs || DEFAULT_STUCK_MS;
    if (!state.stuckSince) state.stuckSince = new Map();
    const seen = state.stuckSince;
    const live = new Set();
    for (const item of items) {
        if (!isStuckCandidate(item)) continue;
        if (state.running.has(item.issue)) continue; // この daemon が実行中の run を所有
        live.add(item.issue);
        if (!seen.has(item.issue)) { seen.set(item.issue, now); continue; }
        const elapsed = now - seen.get(item.issue);
        if (elapsed >= stuckMs) {
            const minutes = Math.round(elapsed / 60000);
            log(`#${item.issue}: stuck at In Progress/${item.aiStatus} for ${minutes}min -> Blocked`);
            seen.delete(item.issue);
            try { await markBlocked(item, stuckBlockBody(item, minutes, await epicRestartSteps(item, cfg, state, log, deps)), cfg, log, deps, state); }
            catch (e) { log(`#${item.issue}: stuck block failed: ${e.message}`); }
        }
    }
    for (const issue of [...seen.keys()]) if (!live.has(issue)) seen.delete(issue);
}

/**
 * In Progress + 実作業系 AI Status のまま worker が不在（stalled）の item を対応フェーズへ
 * 再ディスパッチする（#995）。#953 の「起動時だけの孤児復帰」を**定常 tick でも**適用する
 * 拡張で、既に fetch 済みの `items` を受け取る core 関数（poll は呼び出し側が済ませる）。
 *
 * 背景（#972）: address-review worker が tMax 超過で失敗 → daemon が Blocked にしようとした
 * `gh project item-edit` がちょうどトークンの失効で失敗 → item が Status=In Progress /
 * AI Status=Addressing Comments / 🙋 HITL のまま残り、`phaseForItem` が null（出口なし）を
 * 返して完全にストールした。実作業系 AI Status は dispatch のみが設定するので、worker が居ない
 * なら「人間の番」ではなく異常終了の残渣であり、HITL の有無を問わず自動再開してよい。
 *
 * 生存判定は **in-memory running ∪ tmux list-sessions** のユニオン: crash → 外部 supervisor に
 * よる再起動では in-memory running を失う一方、tmux の worker セッションは生き残りうる。逆に
 * 定常運転中は in-memory running が最新なので、両方を見て「本当に worker が居ない」ものだけ拾う。
 * 生存中 worker を持つ item・この daemon が所有中の item は触らない（走行中の run を完走させる）。
 *
 * **並行上限を尊重する（#995）**: この関数は tick 冒頭で**毎 tick**走るため、Self-Reviewing の
 * happy-path（implement 完了直後・次 tick で worker 不在）も対象に入る。無制限に再ディスパッチ
 * すると `selectActionable` が守る `cfg.concurrency` を跨いで worker を起こしてしまう。空き容量
 * （`cfg.concurrency - state.running.size`）の分だけ再開し、溢れた分は次 tick に委ねる（capacity が
 * 空けば `selectStalledInFlightItems` が再度拾う）。recovery が tick 冒頭で running を埋めるので、
 * この後の `selectActionable` は残り容量だけを使い、二重ディスパッチや過剰起動が起きない。
 *
 * **`autopilot-after` を守る（#3500）**: この経路は tick の候補の選別を通らないので、ここでも
 * {@link unresolvedAfterFor} で依存を確かめ、解けていなければ起動しない（⏳ で待つ）。待ちは `deps.waits`
 * （issue → 未完了の番号。本文が取れず判定できないものは null）に書き、tick が ⏳ ラベルとモニターの表示に使う。本文を一度も取れていない
 * item も起動しない（tick の選別と同じ fail-closed・#1309）。
 * **人間が止めた Issue（`state.stopRequests`・POST /stop）は起動しない（#3500）**。
 * @param {object[]} items fetch 済みの Project item 一覧（tick が渡す）
 * @param {object} cfg
 * @param {object} state daemon の可変状態
 * @param {function} log
 * @param {object} [deps] { listSessions, dispatch, getDirectives, afterCtx, waits, getIssueStates, token }（テスト用・tick から）
 * @returns {Promise<{issue:number, phase:string}[]>} 再ディスパッチした item
 */
async function recoverStalledInFlightWorkers(items, cfg, state, log, deps = {}) {
    const listSess = deps.listSessions || listSessions;
    const dispatchFn = deps.dispatch || dispatch;
    const concurrency = cfg.concurrency || Infinity;
    const live = new Set([
        ...state.running.keys(),
        ...liveWorkerIssuesFromSessions(listSess()),
    ]);
    state.stopRequests = pruneStopRequests(state.stopRequests, items);
    const stalled = selectStalledInFlightItems(items, live, state.stopRequests);
    const byIssue = new Map(items.map((it) => [it.issue, it]));
    const directivesOf = deps.getDirectives || ((issue) => getDirectives(cfg, state, issue, log));
    const afterCtx = deps.afterCtx || afterContextFor(items, new Set());
    const recovered = [];
    for (const s of stalled) {
        // 空き容量が尽きたら起動しない（残りは次 tick で拾う）。dispatch は running を同期 set するので
        // running.size はこのループ内で増える = 実際の起動数を数えて上限を守れる。
        const full = state.running.size >= concurrency;
        const item = byIssue.get(s.issue);
        if (!ownsItem(item, cfg.assignee)) continue; // 自分がオーナーの item だけ復帰させる
        if (state.running.has(s.issue)) continue; // 既にこの daemon が所有中なら触らない
        // 空きが無いときは、⏳ を保つ・外すための判定が要る item（⏳ 付き）だけ本文を読む（tick の候補と同じ）。
        // 判定しないと、空きの無い tick ごとに古い待ちとして ⏳ が外れ、空いた tick で付き直す（#3500）
        if (full && !(item.labels || []).includes(WAITING_LABEL)) continue;
        // tick の選別と同じく autopilot-after の依存が解けるまで起動しない（#3500）
        const directives = await directivesOf(s.issue);
        if (directivesBlockDispatch(directives)) {
            // 判定できないので ⏳ も付け外ししない（null = 触らない・#1309）
            if (deps.waits) deps.waits.set(s.issue, null);
            log(`#${s.issue}: Issue 本文を取得できないため ${s.phase} の再ディスパッチを見送り`);
            continue;
        }
        const unresolved = await unresolvedAfterFor(s.issue, directives.after, afterCtx, cfg, log, deps);
        if (deps.waits) deps.waits.set(s.issue, unresolved);
        if (unresolved.length) {
            log(`#${s.issue}: autopilot-after 待ち (未完了: ${unresolved.map((n) => `#${n}`).join(', ')}) → ${s.phase} を再ディスパッチしない`);
            continue;
        }
        if (full) continue;
        // この daemon が直前に結果を反映した item は、worker が消えたのではなく次のフェーズへの
        // ふつうの受け渡し（例 implement → review）。ログを分け、本当の復帰と見分けられるようにする（#2582）
        const kind = classifyInFlightRecovery(item, state.handOffs);
        if (kind === 'handoff') log(`#${s.issue}: 受け渡し（AI Status=${item.aiStatus}）→ ${s.phase} を起動`);
        else log(`#${s.issue}: stalled in-flight worker（${s.phase} / worker 不在）→ 再ディスパッチ`);
        if (state.handOffs) state.handOffs.delete(s.issue);
        dispatchFn({ ...item, phase: s.phase }, cfg, state, log);
        recovered.push({ ...s, kind });
    }
    const stalledCount = recovered.filter((r) => r.kind === 'stalled').length;
    if (stalledCount) log(`stalled recovery: ${stalledCount} 件を再ディスパッチ`);
    return recovered;
}

/**
 * 結果の反映で実作業系 AI Status になった item を `state.handOffs` に覚える（#2582）。
 * 判定は {@link handOffAiStatusFromIntents}。該当しなければ古い記録を消す。
 * @param {object} state daemon の可変状態
 * @param {number} issue
 * @param {Array<{field:string, value:string|null}>} intents 反映した intents
 */
function rememberHandOff(state, issue, intents) {
    if (!state.handOffs) state.handOffs = new Map();
    const aiStatus = handOffAiStatusFromIntents(intents);
    if (aiStatus) state.handOffs.set(issue, aiStatus);
    else state.handOffs.delete(issue);
}

/**
 * 起動時の孤児 worker 自動復帰（#953）。crash → 外部 supervisor による再起動では in-memory の
 * `state.running` を失う一方、tmux の worker セッションは別プロセスなので生き残りうる。
 * この関数は起動時に 1 度だけ呼ばれ、items を fetch してから
 * {@link recoverStalledInFlightWorkers}（定常 tick と共通の core）に委譲する。
 * 一時停止中（`state.paused`）は何もしない（#4158）。
 * @param {object} cfg
 * @param {object} state daemon の可変状態
 * @param {function} log
 * @param {object} [deps] { listSessions, listItems, readToken, dispatch }（テスト用）
 * @returns {Promise<{issue:number, phase:string}[]>} 再ディスパッチした孤児
 */
async function recoverOrphanedWorkers(cfg, state, log, deps = {}) {
    // 一時停止中（human / auth / usage）は worker を起こさない（#4158）。tick の `if (state.paused) return` と同じ形。
    // 再開のあとの tick の recoverStalledInFlightWorkers が拾うので、取りこぼしは無い。
    if (state.paused) {
        log(`orphan recovery: paused (${state.pausedBy || 'human'}) — 再ディスパッチしない（再開のあとの tick で拾う）`);
        return [];
    }
    const listItemsFn = deps.listItems || project.listItems;
    const readToken = deps.readToken || project.readToken;
    let items;
    try {
        items = await listItemsFn(cfg.owner, cfg.project, await readToken());
    } catch (e) {
        log(`orphan recovery: poll 失敗（スキップ）: ${e.message}`);
        return [];
    }
    return recoverStalledInFlightWorkers(items, cfg, state, log, deps);
}

/** 実行履歴の上限（モニタ最下部の表示用。ログとしての意味のみ） */
const HISTORY_LIMIT = 100;

/** 実行履歴に 1 run を記録する（新しいものが先頭）。note はサニタイズ済み短文のみ */
function recordHistory(state, entry) {
    if (!state.history) state.history = [];
    state.history.unshift(entry);
    if (state.history.length > HISTORY_LIMIT) state.history.length = HISTORY_LIMIT;
}

/**
 * worker の status line（usage-statusline.sh）が書き出した usage ファイルから
 * Claude 使用率（session/weekly）を読み、state.claudeUsage に反映する（Issue #879）。
 * 取得できなければ既存値を保持する（非サブスク / 初回応答前は rate_limits が無い →
 * 無理に null 上書きしない）。
 *
 * usage ファイルはローカルの小さな JSON（GraphQL/API 予算を消費しない）ので、毎 tick /
 * GET /board / POST /refresh から高頻度に呼んでよい（#1027）。ログは値が変わったときだけ
 * 出す（毎 tick 読取でのログ肥大を防ぐ）。updatedAt はファイル mtime 由来（readClaudeUsage）。
 * @param {object} state daemon の可変状態（state.claudeUsage を書き換える）
 * @param {object} cfg
 * @param {function} log
 */
function updateClaudeUsage(state, cfg, log) {
    try {
        const usage = readClaudeUsage(cfg.usageFile || usageFilePath(), { now: cfg.now, statSync: cfg.statSync });
        if (usage) {
            const prev = state.claudeUsage;
            state.claudeUsage = usage;
            const pct = (w) => (w && w.percent != null ? `${Math.round(w.percent)}%` : '—');
            const changed = !prev
                || pct(prev.session) !== pct(usage.session)
                || pct(prev.weekly) !== pct(usage.weekly);
            if (changed) log(`claude usage: session=${pct(usage.session)} weekly=${pct(usage.weekly)}`);
        }
    } catch (e) {
        log(`claude usage read failed: ${e.message}`);
    }
    // 読み直すたびに usage pause を再評価する（#1193）。tick だけでなく GET /board の 5 秒 poll や
    // worker 完了時にも走るので、閾値超えで即座に新規ディスパッチを止められる。
    applyUsagePause(state, cfg, log);
}

/** cfg.now が無い呼び出し（テスト・単発ユーティリティ）でも時刻を得る */
function nowOf(cfg) {
    return cfg && typeof cfg.now === 'function' ? cfg.now() : Date.now();
}

/**
 * Claude 使用量による自動 pause / 自動再開を適用する（#1193）。判定は phases.js の
 * usagePausePlan / usagePauseAction（純粋関数）。ここは state の付け外しとログだけ。
 *
 * - 閾値超え → pausedBy='usage' で pause（**新規ディスパッチだけ止める**。実行中 worker は継続）
 * - pausedBy='usage' で閾値を下回った（枠リセット・強制再開）→ 自動 resume
 * - human / auth の pause は上書きしない
 * - 期限切れの強制再開（override）は state.usageOverrides から外す
 * 結果の計画は state.usagePause に置き、/board・/status でモニタへ surface する。
 * @param {object} state daemon の可変状態
 * @param {object} cfg
 * @param {function} log
 */
function applyUsagePause(state, cfg, log) {
    const thresholds = resolveUsagePauseThresholds(cfg && cfg.settings);
    const plan = usagePausePlan(state.claudeUsage || null, thresholds, state.usageOverrides || {}, nowOf(cfg));
    const expired = Object.keys(state.usageOverrides || {}).filter((w) => !plan.overrides[w]);
    if (expired.length) log(`usage force-resume expired: ${expired.join(', ')}`);
    state.usageOverrides = plan.overrides;
    state.usagePause = plan;
    const action = usagePauseAction(state, plan);
    if (action === 'pause') {
        state.paused = true;
        state.pausedBy = 'usage';
        log(`claude usage ${plan.window} ${Math.round(plan.percent)}% >= ${plan.threshold}% — auto-pause`);
    } else if (action === 'resume') {
        state.paused = false;
        state.pausedBy = null;
        log('claude usage below threshold — auto-resume');
    }
}

/**
 * 強制再開（POST /force-resume・#1193）。いま閾値を超えている枠に「その枠の次のリセットまで」
 * の override を付け、usage pause 中なら再開する。human / auth の pause は解除しない
 * （それぞれ /resume・再認証で解除する）。
 * @param {object} state
 * @param {object} cfg
 * @param {function} log
 * @returns {{paused:boolean, pausedBy:(string|null), overrides:object}}
 */
function forceResumeUsage(state, cfg, log) {
    const thresholds = resolveUsagePauseThresholds(cfg && cfg.settings);
    state.usageOverrides = usageForceOverrides(
        state.claudeUsage || null, thresholds, state.usageOverrides || {}, nowOf(cfg),
    );
    log(`usage force-resume: ${Object.keys(state.usageOverrides).join(', ') || '(no window over threshold)'}`);
    applyUsagePause(state, cfg, log);
    return { paused: !!state.paused, pausedBy: state.pausedBy || null, overrides: state.usageOverrides };
}

/**
 * `tools/autopilot/` に origin 側の新コミットがあるかを判定し、state.autopilotUpdate に反映する（#885）。
 * 稼働中コード = 起動時コミット（state.version.commit）を基準に判定する。失敗（ネットワーク/認証）
 * 時は前回値（available/behind/commits）を保持し、error だけを控えめに surface する（表示は崩さない）。
 * @param {object} cfg
 * @param {object} state daemon の可変状態（state.autopilotUpdate を書き換える）
 * @param {function} log
 * @param {object} [deps] { check }（テスト用）
 */
async function checkForUpdate(cfg, state, log, deps = {}) {
    const check = deps.check || checkAutopilotUpdate;
    const bootCommit = state.version && state.version.commit;
    const res = await check({
        repoRoot: cfg.repoRoot,
        baseBranch: cfg.updateBranch || DEFAULT_BASE_BRANCH,
        bootCommit,
        now: cfg.now,
    });
    const prev = state.autopilotUpdate || {};
    if (res.error) {
        // 失敗は前回の available/behind/commits を保持し、error と checkedAt だけ更新する
        state.autopilotUpdate = {
            available: Boolean(prev.available),
            behind: prev.behind || 0,
            commits: prev.commits || [],
            checkedAt: res.checkedAt,
            error: sanitizeForSurface(res.error, 200),
        };
        return;
    }
    state.autopilotUpdate = res;
    if (res.available && !prev.available) {
        log(`autopilot update available: tools/autopilot は origin/${cfg.updateBranch || DEFAULT_BASE_BRANCH} で ${res.behind} 件先行`);
    }
}

/**
 * 共有の node_modules（`<repoRoot>/node_modules/.package-lock.json`）と、origin の既定ブランチの
 * `package-lock.json` を比べ、state.depsDrift に反映する（#4088）。判断は deps-drift.js の純粋関数。
 * 更新の確認（checkForUpdate）が fetch したあとに呼ぶので、ここでは fetch しない。
 * lock の blob と入っている版の更新時刻が前回と同じなら比べ直さない。読めないときは前回の結果を残し、
 * error だけ載せる（一時的な失敗で札を消さない）。直すこと（npm ci）は自動で流さない。
 * @param {object} cfg
 * @param {object} state daemon の可変状態（state.depsDrift を書き換える）
 * @param {function} log
 * @param {object} [deps] { lockBlobId, readLock, installedMtime, readInstalled }（テスト用）
 */
async function checkDepsDrift(cfg, state, log, deps = {}) {
    const ref = `origin/${cfg.updateBranch || DEFAULT_BASE_BRANCH}`;
    const installedPath = path.join(cfg.repoRoot, 'node_modules', '.package-lock.json');
    const git = (args) => execFileP('git', ['-C', cfg.repoRoot, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const lockBlobId = deps.lockBlobId || (async (r) => (await git(['rev-parse', `${r}:package-lock.json`])).stdout.trim());
    const readLock = deps.readLock || (async (r) => JSON.parse((await git(['show', `${r}:package-lock.json`])).stdout));
    const installedMtime = deps.installedMtime || (() => {
        try { return fs.statSync(installedPath).mtimeMs; } catch { return null; }
    });
    const readInstalled = deps.readInstalled || (() => {
        try { return JSON.parse(fs.readFileSync(installedPath, 'utf8')); } catch { return null; }
    });
    const prev = state.depsDrift || null;
    const checkedAt = nowOf(cfg);
    try {
        const key = depsDriftKey(await lockBlobId(ref), installedMtime());
        if (key && prev && !prev.error && prev.key === key) {
            state.depsDrift = { ...prev, checkedAt };
            return;
        }
        const status = depsDriftStatus({ installed: readInstalled(), lock: await readLock(ref), checkedAt, ref });
        state.depsDrift = { ...status, key };
        if (status.drift && !(prev && prev.drift)) {
            log(`deps drift: shared node_modules differs from ${ref} package-lock.json (${status.count} entries)`);
        }
    } catch (e) {
        const error = sanitizeForSurface(e.message || String(e), 200);
        state.depsDrift = prev
            ? { ...prev, checkedAt, error }
            : { ...depsDriftStatus({ installed: null, lock: null, checkedAt, ref, error }), key: null };
    }
}

/**
 * 起動直後に 1 回 + 以降 UPDATE_CHECK_INTERVAL_MS 間隔で更新検知を回す（#885）。
 * タイマーは unref して daemon の終了を妨げない。deps はテスト用に差し替え可能。
 * @returns {Promise<object|undefined>} 生成したタイマー（テスト用）
 */
async function startUpdateChecks(cfg, state, log, deps = {}) {
    // 更新の確認が fetch した origin の lock で、共有の node_modules のずれも見る（#4088）
    const checkDeps = deps.checkDeps || checkDepsDrift;
    const once = async () => {
        await checkForUpdate(cfg, state, log, deps).catch((e) => log(`update check error: ${e.message}`));
        await checkDeps(cfg, state, log).catch((e) => log(`deps drift check error: ${e.message}`));
    };
    await once();
    const interval = cfg.updateCheckMs || UPDATE_CHECK_INTERVAL_MS;
    const setIntervalFn = deps.setInterval || setInterval;
    const t = setIntervalFn(() => { once(); }, interval);
    if (t && t.unref) t.unref();
    return t;
}

// ---- 協調的チェックポイント（EPIC #906・実装コンポーネント D・#912）: worker が soft-limit で
// 安全に中断した checkpoint 結果の後処理。「本人以外の書き込み」を防ぐため単一ライター（daemon）
// がここで (1) 保険commit (2) continuation ファイルの内容を Issue へ提示 (3) 反復上限の
// エスカレーション を行う。AI Status=Awaiting Continuation + 🙋 HITL 自体は既存の signal=hitl
// 汎用パス（applyResult/hitlDesireFromResult/syncFacesAfterIntents・dispatch 側で実行済み）が
// そのまま処理するので、ここでは file I/O とエスカレーション判定だけを担う。 ----

/**
 * checkpoint 結果を受けたとき、worker が commit し忘れた WIP が worktree に残っていれば保険で
 * commit する（#911 の契約上 worker が既に commit している前提だが、バグ対策の保険）。
 * @param {string} cwd この run のワークツリー
 * @param {number} issue
 * @param {function} log
 * @param {object} [deps] { execFileP }（テスト用）
 * @returns {Promise<boolean>} commit した場合 true（クリーンなら false）
 */
async function ensureCheckpointCommit(cwd, issue, log, deps = {}) {
    const exec = deps.execFileP || execFileP;
    const { stdout } = await exec('git', ['status', '--porcelain'], { cwd, maxBuffer: 16 * 1024 * 1024 });
    if (!stdout.trim()) return false;
    log(`#${issue}: checkpoint — 未コミットの WIP を検出、保険commit します`);
    await exec(BOT_GIT_BIN, ['add', '-A'], { cwd });
    await exec(BOT_GIT_BIN, ['commit', '-m', `chore(autopilot): checkpoint 時の未コミット差分を保険commit (#${issue})`], { cwd });
    return true;
}

/**
 * continuation ファイル（{@link continuationFilePath}）をワークツリーから読み、解析する。
 * ファイルが無ければ null（呼び出し側は implement へのフォールバック等で扱う）。
 * @param {string} cwd
 * @param {number} issue
 * @param {object} [deps] { existsSync, readFileSync }（テスト用）
 * @returns {ReturnType<typeof parseContinuationFile>|null}
 */
function readContinuationFromWorktree(cwd, issue, deps = {}) {
    const exists = deps.existsSync || fs.existsSync;
    const readFile = deps.readFileSync || fs.readFileSync;
    const file = path.join(cwd, continuationFilePath(issue));
    if (!exists(file)) return null;
    return parseContinuationFile(readFile(file, 'utf8'));
}

/**
 * checkpoint 結果の後処理（#912）。dispatch が signal=hitl の汎用処理（AI Status/HITL 反映）を
 * 済ませた**後**に呼ぶこと — 反復上限超過時の Blocked 上書きが確実に最後の書き込みになる。
 * 1. 保険commit（{@link ensureCheckpointCommit}）
 * 2. continuation ファイルの内容を `autopilot-continuation-comment` マーカー付きコメントで
 *    Issue へ upsert（差分時のみ書き込み・{@link continuationCommentBody}）
 * 3. 連続 checkpoint 回数（continuation ファイルの `iteration`）が反復上限を超えたら
 *    {@link markBlocked} で Blocked にエスカレーション（無限ループ防止）
 * @param {object} item Project item（itemId 設定済み）
 * @param {string} cwd この run のワークツリー
 * @param {object} result 検証済み checkpoint 結果（isCheckpointResult(result) === true）
 * @param {object} cfg
 * @param {object} state
 * @param {function} log
 * @param {object} [deps] I/O 差し替え（テスト用）
 */
async function applyCheckpointHandling(item, cwd, result, cfg, state, log, deps = {}) {
    try {
        await ensureCheckpointCommit(cwd, item.issue, log, deps);
    } catch (e) {
        log(`#${item.issue}: checkpoint 保険commit failed: ${e.message}`);
    }

    let parsedContinuation = null;
    try {
        parsedContinuation = readContinuationFromWorktree(cwd, item.issue, deps);
    } catch (e) {
        log(`#${item.issue}: continuation file read failed: ${e.message}`);
    }

    if (parsedContinuation) {
        const upsertMarkedComment = deps.upsertMarkedComment || project.upsertMarkedComment;
        const token = deps.token || await project.botToken();
        const readTok = deps.readToken || deps.token || await project.readToken();
        try {
            await upsertMarkedComment(
                cfg.repo, item.issue, [CHECKPOINT_CONTINUATION_COMMENT_MARKER],
                continuationCommentBody(parsedContinuation), token, { readToken: readTok },
            );
        } catch (e) {
            log(`#${item.issue}: continuation comment failed: ${e.message}`);
        }
    } else {
        log(`#${item.issue}: continuation file が見つからないため、既定のフェーズ（トラッカーは release-check・分解の途中の EPIC は decompose・ほかは implement）で再開します`);
    }

    const iteration = (parsedContinuation && parsedContinuation.iteration) || 1;
    const maxIterations = cfg.maxCheckpointIterations || DEFAULT_MAX_CHECKPOINT_ITERATIONS;
    const decision = checkpointIterationDecision(iteration, maxIterations);
    if (decision.action === 'escalate' && checkpointEscalationAction(item) === 'tracker-hitl') {
        // 🧭 トラッカーは Blocked に出口が無い（#4451）。継続待ちのまま 🙋 を付け、🙋 を外すと release-check へ戻す
        log(`#${item.issue}: ${decision.reason} -> 🙋 (tracker)`);
        const postIssueComment = deps.postIssueComment || project.postIssueComment;
        const syncFaces = deps.syncFaces || ((it) => syncFacesAfterIntents(it, [], cfg, log));
        try {
            await postIssueComment(cfg.repo, item.issue, trackerCheckpointEscalationBody(item, iteration, maxIterations),
                deps.token || await project.botToken());
        } catch (e) { log(`#${item.issue}: checkpoint escalation comment failed: ${e.message}`); }
        await syncFaces({ ...item, status: 'In Progress', aiStatus: AWAITING_CONTINUATION_STATUS, hitlLabel: true });
    } else if (decision.action === 'escalate') {
        log(`#${item.issue}: ${decision.reason} -> Blocked`);
        const markBlockedFn = deps.markBlocked || markBlocked;
        const steps = await epicRestartSteps({ ...item, aiStatus: AWAITING_CONTINUATION_STATUS }, cfg, state, log, deps);
        await markBlockedFn(item, checkpointEscalationBody(item, iteration, maxIterations, steps), cfg, log, deps, state);
    }
}

/**
 * Awaiting Continuation 状態の item について、continuation ファイル（worktree 内）から
 * 元フェーズ・反復回数を読み、`phaseForItem` が正しいフェーズへ再開できるよう ctx.continuation
 * として返す（#912）。GitHub API は使わず worktree のローカルファイルシステムのみを読む。
 * worktree/ファイルが無い item は結果に含まれない（phaseForItem は implement、EPIC なら decompose にフォールバック）。
 * @param {object[]} items
 * @param {Set<number>} running 実行中の issue（触らない）
 * @param {function} log
 * @param {object} [deps] { execFileP, existsSync, readFileSync }（テスト用）
 * @returns {Promise<object>} issue -> { continuation }
 */
async function collectContinuationContexts(items, running, log, deps = {}) {
    const contexts = {};
    const exec = deps.execFileP || execFileP;
    for (const item of items || []) {
        if (item.status !== 'In Progress' || item.aiStatus !== AWAITING_CONTINUATION_STATUS) continue;
        if (running.has(item.issue)) continue;
        try {
            const { stdout } = await exec(WORKTREE_BIN, ['path', String(item.issue)], { encoding: 'utf8' });
            const cwd = stdout.trim();
            const continuation = readContinuationFromWorktree(cwd, item.issue, deps);
            if (continuation) contexts[item.issue] = { continuation };
        } catch (e) {
            log(`#${item.issue}: continuation context read failed: ${e.message}`);
        }
    }
    return contexts;
}

/**
 * 作業を始める前の門（#2901）: Issue を書いた人と、いまの本文を最後に書いた人が信用する書き手か確かめる。
 * 外部の人の Issue・外部の人が本文を書きかえた Issue は、worker を起こさずに Blocked + 🙋 にし、
 * 「自分の Issue（sub-issue）に書き直してから任せる」説明を 1 度だけ書く。書き手を読めなかったときは
 * Status に触らずこの回を見送る（fail-closed。次の tick でまた確かめる）。判断は phases.js の `issueTrustPlan`。
 * @returns {Promise<('ok'|'unavailable'|'block')>} `ok` なら作業を始めてよい。`unavailable` は見送り（Status に触らない）、
 *   `block` は Blocked にした
 */
async function checkIssueTrust(item, cfg, state, log, deps = {}) {
    const io = {
        getIssueAuthorship: project.getIssueAuthorship, resolvePermissions: project.resolvePermissions,
        listIssueComments: project.listIssueComments, readToken: project.readToken,
        markBlocked: (it, body) => markBlocked(it, body, cfg, log, {}, state),
        ...deps,
    };
    let plan;
    try {
        const token = await io.readToken();
        const authorship = await io.getIssueAuthorship(cfg.repo, item.issue, token);
        const permissions = authorship
            ? await io.resolvePermissions(cfg.repo, issueTrustLogins(authorship).map((login) => ({ login })), token)
            : {};
        // タスクは予定どおりに動くので、autopilot の Bot が書いたものも動かさない（#5042）
        plan = issueTrustPlan(authorship, permissions, { humanOnly: isTaskItem(item) });
        if (io.onPlan) io.onPlan(plan);
    } catch (e) {
        plan = { action: 'unavailable' };
        log(`#${item.issue}: Issue の書き手を確かめられない: ${sanitizeForSurface(e.message || '')}`);
    }
    if (plan.action === 'ok') return 'ok';
    if (plan.action === 'unavailable') {
        log(`#${item.issue}: Issue の書き手を確かめられないため ${item.phase} の dispatch を見送り`);
        return 'unavailable';
    }
    log(`#${item.issue}: 信用しない書き手の Issue（${plan.reason}: ${plan.login || '(unknown)'}）→ 作業せず Blocked`);
    let comments = [];
    try { comments = await io.listIssueComments(cfg.repo, item.issue, await io.readToken()); }
    catch (e) { log(`#${item.issue}: comments の取得に失敗（説明は書く）: ${e.message}`); }
    await io.markBlocked(item, hasUntrustedIssueComment(comments) ? null : untrustedIssueBody(plan, await epicRestartSteps(item, cfg, state, log, deps)));
    return 'block';
}

/**
 * 外の人の文に当たった Issue を止め、ホストに渡す。ラベル（拾わない印）→ Blocked + 🙋 と説明の順に書く。
 * 途中で落ちても、ラベルがあれば autopilot は拾わない。説明は、同じ見つけ方なら 1 度だけ書く。
 * @param {object} item
 * @param {object[]} findings 外の人の文（だれが・どこに）
 */
async function handOverToHost(item, findings, cfg, state, log, deps = {}) {
    const io = {
        botToken: project.botToken, readToken: project.readToken, listIssueComments: project.listIssueComments,
        addLabel: project.addLabelEnsured, clearAiStatus: project.clearAiStatus, markBlocked: (it, body) => markBlocked(it, body, cfg, log, {}, state), ...deps,
    };
    log(`#${item.issue}: 外の人の文に当たった（${outsideSummary(findings)}）→ 止めてホストに渡す`);
    try {
        await io.addLabel(cfg.repo, item.issue, HOST_ONLY_LABEL, '5319e7', '外の人の文に当たったので、ホストの AI と人間が続ける', await io.botToken());
    } catch (e) { log(`#${item.issue}: ラベルを付けられない: ${sanitizeForSurface(e.message || '')}`); }
    try { await io.clearAiStatus(cfg, item, await io.botToken()); }
    catch (e) { log(`#${item.issue}: AI Status を空にできない: ${sanitizeForSurface(e.message || '')}`); }
    patchBoardCache(state, item.issue, [{ field: 'AI Status', value: null }]);
    let comments = [];
    try { comments = await io.listIssueComments(cfg.repo, item.issue, await io.readToken()); }
    catch (e) { log(`#${item.issue}: comments の取得に失敗（説明は書く）: ${e.message}`); }
    const labels = [...new Set([...(item.labels || []), HOST_ONLY_LABEL])];
    await io.markBlocked({ ...item, labels, aiStatus: null }, hasOutsideComment(comments, findings) ? null : outsideBlockBody(item.issue, cfg.repo, findings));
    hostTurnHttp.showHandedOver(state, item.issue, findings, nowOf(cfg));
}

/**
 * Issue と対象の PR の会話に、外の人の文が無いかを確かめる。始める前と、worker が終わったあとに呼ぶ
 * （作業中に足された書きこみを、次の段へ持ちこまない）。
 * @returns {Promise<('ok'|'unavailable'|'block')>} `block` ならホストに渡し終えている
 */
async function checkOutsideText(item, pr, cfg, state, log, deps = {}) {
    const io = { readToken: project.readToken, findOutsideText: project.findOutsideText, handOver: handOverToHost, ...deps };
    let findings;
    try {
        const token = await io.readToken();
        findings = await io.findOutsideText(cfg.repo, item.issue, token);
        if (pr) findings = [...findings, ...await io.findOutsideText(cfg.repo, pr, token)];
    } catch (e) {
        log(`#${item.issue}: 会話の書き手を確かめられない: ${sanitizeForSurface(e.message || '')}`);
        return 'unavailable';
    }
    if (!findings.length) return 'ok';
    await io.handOver(item, findings, cfg, state, log);
    return 'block';
}

/**
 * 作業を始める前の門（#4410）: Issue に、まだ答えの無い質問のコメント（`bin/autopilot-ask`・worker の結果・follow-up の
 * `mode:"ask"` が書く形）が残っていないか確かめる。残っていれば worker を起こさず、Status は変えずに 🙋 を付け、
 * 説明を round ごとに 1 度だけ書く（Sprint Backlog + 🙋 など、出口のある人間待ちの形になる）。
 * どの道で作られた Issue でも止まるよう、Issue に手をつける段を New Item / Sprint Backlog から始めるとき
 * （`needsPendingQuestionsCheck`）に毎回確かめる。🙋 を外して開いた段（Blocked など）は、外したことが人間の合図なので確かめない。
 * timeline（🙋 を外した記録）は、答えの無い質問が見つかったときだけ読む。判断は phases.js の
 * `pendingMonitorQuestions` / `questionsHoldPlan`。読めなかったときは Status に触らずこの回を見送る（fail-closed）。
 * @returns {Promise<('ok'|'unavailable'|'hold')>}
 */
async function checkPendingQuestions(item, cfg, state, log, deps = {}) {
    if (!needsPendingQuestionsCheck(item)) return 'ok';
    const io = {
        readToken: project.readToken, botToken: project.botToken, listIssueComments: project.listIssueComments,
        getIssueHitlUnlabels: project.getIssueHitlUnlabels, postIssueComment: project.postIssueComment,
        editLabels: project.editLabels,
        ...deps,
    };
    let comments;
    let plan;
    let token;
    try {
        const readToken = await io.readToken();
        comments = await io.listIssueComments(cfg.repo, item.issue, readToken);
        const pending = pendingMonitorQuestions(comments, item.issue);
        if (!pending) return 'ok';
        const unlabels = await io.getIssueHitlUnlabels(cfg.repo, item.issue, readToken);
        plan = questionsHoldPlan(pending, unlabels, comments, item.issue);
        // 止めるときだけ Bot のトークンを使う。取れなければ 🙋 を付けられないので、着手もせずにこの回を見送る
        if (plan.action !== 'ok') token = await io.botToken();
    } catch (e) {
        log(`#${item.issue}: 答えの無い質問を確かめられないため ${item.phase} の dispatch を見送り: ${sanitizeForSurface(e.message || '')}`);
        return 'unavailable';
    }
    if (plan.action === 'ok') return 'ok';
    log(`#${item.issue}: 答えの無い質問（round ${plan.round}）があるので ${item.phase} に着手せず 🙋`);
    if (plan.body) {
        try { await io.postIssueComment(cfg.repo, item.issue, plan.body, token); }
        catch (e) { log(`#${item.issue}: 質問待ちの説明を書けない: ${e.message}`); }
    }
    try { await io.editLabels(cfg.repo, item.issue, 'issue', { add: [HITL_LABEL] }, token); }
    catch (e) { log(`#${item.issue}: 質問待ちの 🙋 を付けられない: ${e.message}`); }
    return 'hold';
}

/** 1 つの item を 1 フェーズ実行し、結果を Project に反映する */
async function dispatch(item, cfg, state, log) {
    // ホストで続ける Issue は、どの入口（/inject・コンフリクトの解消など）からも起こさない。ラベルの無い item は覚えで補う
    const known = Array.isArray(item.labels) ? item : [state.itemsCache, state.board]
        .flatMap((c) => (c && c.items) || []).find((it) => it && it.issue === item.issue);
    if (isHostOnlyItem(known)) { log(`#${item.issue}: ホストで続ける Issue なので起こさない`); return undefined; }
    // モニターで設計中の EPIC を、どの入口からも一緒に動かさない（#6126）
    if (designIo.isDesignHeld(state, { ...(known || {}), ...item }, item.phase)) { log(`#${item.issue}: 設計中なので ${item.phase} を起こさない`); return undefined; }
    return apiLedgerIo.withApiScope('dispatch', () => dispatchInScope(item, cfg, state, log));
}

async function dispatchInScope(item, cfg, state, log) {
    const phase = item.phase;
    const meta = PHASE_BY_COMMAND[phase];
    if (!meta) return;
    // コンフリクト解消は Status を動かさない割り込みなので、通常の dispatch とは別の流れ（#1348）
    if (phase === 'resolve-conflict') return dispatchResolveConflict(item, cfg, state, log);
    const session = `autopilot-${phase}-${item.issue}`;
    const startedAt = cfg.now();
    state.running.set(item.issue, { phase, session, since: startedAt });
    asideIo.forgetAside(state, item.issue, log);
    // 着手は人間が再開した（🙋 を外した・/inject）か、ゲートを通った結果。前に止めた印は役目を終える（#3500）
    if (state.stopRequests instanceof Set) state.stopRequests.delete(item.issue);
    // worker を起こしたら受け渡しの記録は役目を終える。stalled 復帰以外の経路（selectActionable 等）で
    // 起動したあとに worker が消えても、古い記録で「受け渡し」と見誤らないよう消す（#2582）
    if (state.handOffs) state.handOffs.delete(item.issue);
    const record = (outcome, note) => recordHistory(state, {
        issue: item.issue,
        phase,
        outcome,
        note: note ? sanitizeForSurface(note, 200) : null,
        startedAt,
        endedAt: cfg.now(),
    });
    const ctx = { projectId: cfg.projectId, fields: cfg.fields };
    // item-id の解決と PR 解決は読み取り → 個人トークン側の予算（書き込みは従来どおり Bot）
    const itemId = item.itemId || await project.findItemId(cfg.owner, cfg.project, item.issue, await project.readToken());
    item.itemId = itemId; // markBlocked が再解決しないよう保持
    const mark = async (field, value) => {
        try { await project.setField(ctx, itemId, field, value, await project.botToken()); }
        catch (e) { log(`#${item.issue}: mark ${field} failed: ${e.message}`); }
    };
    // ブロック時の人間ハンドオフ（#813/#816）: run が失敗・stall したとき、コメント無しで 🙋 だけ
    // 付くと人間が状況を把握できない（#815 の発端）。必ず説明コメントを残して Blocked にする。
    // GitHub へ出す理由は必ずサニタイズする（コマンド出力由来の機密を含みうる）。生ログはローカル。
    // 分解済みの EPIC は 🙋 を外すだけでは動かないので、動き出す手順を書く（#6071）。着手のあとに GitHub に残る AI Status で決める
    const restartStepsNow = (aiStatus = meta.aiStatus) => epicRestartSteps({ ...item, aiStatus }, cfg, state, log);
    const blockToHuman = async (why) => {
        try {
            const steps = why ? await restartStepsNow() : null;
            const reason = typeof why === 'function' ? why(steps) : why;
            await markBlocked(item, reason ? failureBlockBody(meta.skill, item.issue, sanitizeForSurface(reason), steps) : null, cfg, log, {}, state);
        } catch (e) {
            log(`#${item.issue}: blockToHuman failed: ${e.message}`);
        }
    };
    // フェーズが Issue を閉じたか（#2540）。finally で worktree を片付けるのに使う
    let closedByRun = false;
    // worker の結果（読めたとき）。finally で本文のキャッシュを捨てる Issue を決めるのに使う（#3486）
    let runResult = null;
    try {
        // 外部の人の Issue・外部の人が本文を書きかえた Issue では worker を起こさない（#2901）
        // 読めなかった回（unavailable）は本文が取れないときと同じく履歴に残さない（毎 tick 積もって本物の履歴を押し出さない）
        const trust = await checkIssueTrust(item, cfg, state, log);
        if (trust !== 'ok') {
            if (trust === 'block') record('untrusted-issue', '信用しない書き手の Issue のため Blocked');
            return;
        }
        // 答えの無い質問がある Issue には着手しない（#4410）。読めなかった回は履歴に残さない（trust と同じ）
        const questions = await checkPendingQuestions(item, cfg, state, log);
        if (questions !== 'ok') {
            if (questions === 'hold') record('questions-hold', '答えの無い質問があるので 🙋 で人間の番にした');
            return;
        }
        // PR ブランチで作業するフェーズは PR 番号を解決（inject 経由など item.pr 未設定時はここで取得）
        let pr;
        if (PR_BRANCH_PHASES.has(phase)) {
            pr = item.pr || (await project.findPrForIssue(cfg.repo, item.issue, await project.readToken()) || {}).number;
        }
        // Issue と PR の会話に外の人の文があれば、worker を起こさずにホストへ渡す
        const outside = await checkOutsideText(item, pr, cfg, state, log);
        if (outside !== 'ok') {
            if (outside === 'block') record('outside-text', '外の人の文があるので、ホストに渡した');
            return;
        }
        // base / after の宣言を着手前に確定させる。本文を一度も取れていない（ネット断など）なら
        // 既定 base で作業を始めず、Status にも触らずに見送る（fail-closed・#1309）。次 tick で再試行。
        // getDirectives は TTL キャッシュ付きなので毎 tick の本文 fetch にはならない。
        const directives = await getDirectives(cfg, state, item.issue, log);
        if (directivesBlockDispatch(directives)) {
            log(`#${item.issue}: Issue 本文を取得できないため ${phase} の dispatch を見送り`);
            return;
        }
        // base 宣言（Issue 本文の `autopilot-base:`）を implement / PR フェーズの**両方**で解決する。
        // PR は implement が同じ base で作成しているため、宣言 base は PR の base と一致する（#953。topic が develop に
        // 入って消えたときは、GitHub が PR の base を develop に付けかえる）。既定は develop。
        const baseBranch = await resolveDispatchBase(item, directives.base, cfg, state, log);
        if (!baseBranch) return;
        if (directives.base) log(`#${item.issue}: base branch = ${baseBranch} (declared: ${directives.base})`);
        // 着手を即可視化（Issue を状態の正に）: In Progress + AI Status=xxxing
        await mark('Status', 'In Progress');
        await mark('AI Status', meta.aiStatus);
        // 着手も worker のローカル状態変化 → board キャッシュに live 反映（#888・GraphQL は増やさない）。
        // これで dispatch 開始が refreshBoard（既定 5 分）を待たず monitor の 5 秒 poll で見える。
        patchBoardCache(state, item.issue, [
            { field: 'Status', value: 'In Progress' },
            { field: 'AI Status', value: meta.aiStatus },
        ]);
        // 新しいブランチを topic から切るときは、独自のコミットの無い topic を develop へ早送りする（#3905）
        if (!pr) await fastForwardTopicBase(baseBranch, (m) => log(`#${item.issue}: ${m}`));
        const cwd = await ensureWorktree(item.issue, pr, baseBranch);
        // base 追従（#950/#953）: 新ブランチ作業フェーズ（implement・pr なし）も PR ブランチ作業フェーズ
        // （review / address-review・pr あり）も、着手時に作業ブランチを最新 base へ merge して stale
        // 起点の衝突を防ぐ。PR の base を継ぐこと（ref の一致）とブランチが base に追従済みであることは
        // 別物で、PR 化後に develop が進むと PR が CONFLICTING になり自動復旧できなくなる（#953/#954）。
        // clean に追従できた場合、PR フェーズでは worker が push しないことがあるため、この merge を
        // push してリモートの PR を mergeable に保つ（implement は後で worker が自分の commit ごと push
        // するので push 不要）。コンフリクトしたら、まず AI（resolve-conflict）に解消させ、解消できたら
        // 本来のフェーズを続ける。解消できなければ Blocked + 🙋 HITL にエスカレーションする（#1348）。
        {
            const follow = await followBaseBranch(cwd, baseBranch, (m) => log(`#${item.issue}: ${m}`), { keepConflict: true });
            if (follow.status === 'conflict') {
                log(`#${item.issue}: base 追従でコンフリクト（${follow.baseRef}）→ resolve-conflict`);
                const resolved = await resolveInline(item, {
                    cwd, baseBranch, follow, pr, cfg, state, log, setAi: (v) => mark('AI Status', v),
                });
                if (!resolved.ok && resolved.outside) {
                    record('outside-text', '外の人の文があるので、ホストに渡した');
                    await handOverToHost(item, resolved.outside, cfg, state, log);
                    return;
                }
                if (!resolved.ok) {
                    // 人間が止めたときは、ほかの止めた run と同じく stopped で残す（#3506）
                    record(resolved.stopped ? 'stopped' : 'base-follow-conflict', `${follow.baseRef}: ${resolved.reason}`);
                    const inlined = follow.files && follow.files.length;
                    const steps = await restartStepsNow(inlined ? PHASE_BY_COMMAND['resolve-conflict'].aiStatus : meta.aiStatus);
                    const body = inlined
                        ? resolveConflictFailureBody(follow.baseRef, follow.files, sanitizeForSurface(resolved.reason), steps)
                        : baseFollowConflictBody(meta.skill, item.issue, follow.baseRef, sanitizeForSurface(follow.detail || ''), steps);
                    await markBlocked(item, body, cfg, log, {}, state);
                    return;
                }
                log(`#${item.issue}: コンフリクトを解消（${resolved.summary || ''}）→ ${phase} を続ける`);
                await mark('AI Status', meta.aiStatus);
                patchBoardCache(state, item.issue, [{ field: 'AI Status', value: meta.aiStatus }]);
            }
            if (shouldPushAfterFollow(pr, follow.status)) {
                try {
                    await execFileP(BOT_GIT_BIN, ['push', 'origin', 'HEAD'], { cwd, maxBuffer: 16 * 1024 * 1024 });
                    log(`#${item.issue}: base 追従の merge を push（PR #${pr} を mergeable に保つ）`);
                } catch (e) {
                    // push 失敗は致命ではない（ローカル merge は健全）。次 dispatch で再試行される。
                    log(`#${item.issue}: base 追従 merge の push 失敗（継続）: ${sanitizeForSurface(e.message || '')}`);
                }
            }
        }
        const resultDir = path.join(cwd, 'tmp');
        fs.mkdirSync(resultDir, { recursive: true });
        const resultFile = path.join(resultDir, `autopilot-result-${item.issue}.json`);
        const env = {
            AUTOPILOT_ISSUE: String(item.issue),
            AUTOPILOT_PHASE: phase,
            AUTOPILOT_RESULT_FILE: resultFile,
            AUTOPILOT_PROJECT: String(cfg.project),
            AUTOPILOT_REPO: cfg.repo,
            AUTOPILOT_BASE_BRANCH: baseBranch,
            // PR ブランチのフェーズの対象 PR（#3491）。worker が本文の検索で引くと、🧱 infra の PR
            // （本文は `Refs #N`）を見つけられず、`#N` に触れた別の PR を取り違える
            AUTOPILOT_PR: pr ? String(pr) : '',
            // address-review はゲート（Review / DoD か Blocked か）で扱う範囲が違う
            AUTOPILOT_STATUS: item.status || '',
            // EPIC の流れ（#2385）: address-review は In Progress + Addressing Comments なら Must の自動の直し
            AUTOPILOT_AI_STATUS: item.aiStatus || '',
            AUTOPILOT_EPIC_FLOW: isEpicFlowBase(baseBranch, DEFAULT_BASE_BRANCH) ? '1' : '',
        };
        // リリース確認の確認ページ（#2474）: 同じ URL を更新させる（空なら初回）
        if (phase === 'release-check') Object.assign(env, releaseCheckHttp.releasePageEnv(state, item.issue, cfg));
        // モニターで人間が答えた質問があれば、答えのファイルを置いてプロンプトで読ませる（U2）
        const answersFile = monitorAnswers.deliverMonitorAnswers(item.issue, cwd, state);
        env.AUTOPILOT_ANSWERS_FILE = answersFile || '';
        if (answersFile) log(`#${item.issue}: monitor answers -> ${answersFile}`);
        // address-review には、落ちた CI のまとめ（check-run の output・注釈・落ちた段）を渡す（#4258）。
        // worker はログの本文を取れないので、daemon が読める情報を先に集めて置く。失敗しても worker は起こす
        let ciFailuresFile = null;
        if (phase === 'address-review' && pr) {
            try {
                ciFailuresFile = await project.deliverCiFailures(cfg.repo, pr, cwd, item.issue, await project.readToken());
            } catch (e) {
                log(`#${item.issue}: 落ちた CI のまとめに失敗（続ける）: ${sanitizeForSurface(e.message || '')}`);
            }
        }
        env.AUTOPILOT_CI_FAILURES_FILE = ciFailuresFile || '';
        if (ciFailuresFile) log(`#${item.issue}: CI failures -> ${ciFailuresFile}`);
        const { command, promptDir } = workerCommand(cfg, phase, cwd);
        log(`#${item.issue}: run ${phase} (${meta.skill})`);
        const res = await runPhase({
            session, cwd, env, command, promptDir, skill: meta.skill, issue: item.issue, resultFile, log, answersFile,
            watchdog: cfg.watchdog,
            // 重いときは指示の受理を長めに待つ（scheduler と同じ負荷の値・#2504）
            readLoad: () => readResources(),
            // blocked で人間を待つときの口（モニターの「止まっている worker」・#2387）
            blocked: state.blockedHub ? state.blockedHub.channel(item.issue, phase, session) : undefined,
            // 人間が POST /stop で止めたら、restart せずに終える（#3500）
            shouldStop: () => state.stopRequests instanceof Set && state.stopRequests.has(item.issue),
        });
        // 止めが効かずに終わった run（結果を書き終えていた・失敗）の印は捨てる。残すと、次の実作業系フェーズを
        // 待つ形になった item を stalled の復帰が拾わない（#3500）
        if (state.stopRequests instanceof Set) state.stopRequests = stopRequestsAfterRun(state.stopRequests, item.issue, res.action);
        // worker のセッションが終わったこのタイミングで Claude 使用率を更新する（#879）。
        updateClaudeUsage(state, cfg, log);
        if (res.action === 'outside') {
            record('outside-text', '外の人の文があるので、ホストに渡した');
            await handOverToHost(item, res.outside, cfg, state, log);
            return;
        }
        if (!res.ok) {
            if (res.action === 'stopped') {
                // 人間が止めた。起動し直さず、人間が再開するまで待つ人間ゲート（Blocked + 🙋）にする（#3500）
                log(`#${item.issue}: stopped by human -> Blocked`);
                record('stopped', '人間が止めた（POST /stop）');
                try { await markBlocked(item, stoppedBlockBody(meta.skill, await restartStepsNow()), cfg, log, {}, state); }
                catch (e) { log(`#${item.issue}: mark stopped as Blocked failed: ${e.message}`); }
                return;
            }
            if (res.action === 'hitl') {
                // 対話プロンプト（要人間判断）で worker が停止しかけた → 質問させず打ち切って HITL。
                // auto mode でも soft_deny 等で稀にプロンプトが出うるが、worker は非対話運用なので
                // 待たせずここで人間に渡す（restart もしない＝同じプロンプトの再発を避ける）。
                log(`#${item.issue}: interactive prompt -> HITL (${res.reason})`);
                record('hitl', 'interactive prompt -> HITL');
                await blockToHuman((steps) => `worker が対話プロンプト（要人間判断）で停止しかけたため中断し HITL にしました（${res.reason}）。auto mode でも判断を要する操作が出た可能性があります。ログ（\`/log?issue=${item.issue}\`）を確認し、対応${steps ? '' : 'のうえ 🙋 を外'}してください。`);
                return;
            }
            log(`#${item.issue}: runner failed (${res.reason})`);
            record('failed', res.reason);
            await blockToHuman(`run（${meta.skill}）が失敗・停止しました（watchdog: ${res.reason}）。`);
            return;
        }
        const parsed = readRunResult(resultFile, { issue: item.issue, phase }, log);
        if (!parsed.ok) {
            log(`#${item.issue}: invalid result (${parsed.errors.join('; ')})`);
            record('invalid-result', parsed.errors.join('; '));
            await blockToHuman(`run は終了しましたが結果ファイルが不正でした: ${parsed.errors.join('; ')}`);
            return;
        }
        runResult = parsed.result;
        // 作業中に外の人の書きこみが増えていたら、次の段へ進めない。確かめられなければ、次の段の始めの門が確かめる
        if (await checkOutsideText(item, pr, cfg, state, log) === 'block') {
            record('outside-text', '作業中に外の人の文が足されたので、ホストに渡した');
            return;
        }
        // EPIC の流れ（#2385）では review の Must の数などで反映を上書きする（それ以外は applyResult のまま）
        // 人間が 🙋 を外したあとは直しの回数を数え直す（#2721）。review のときだけ PR の印を読む
        const epicFlow = isEpicFlowBase(baseBranch, DEFAULT_BASE_BRANCH);
        const outcome = resolveRunOutcome(parsed.result, {
            epicFlow, priorStatus: item.status, priorAiStatus: item.aiStatus,
            fixBaseRound: await epicFixBaseRound({ epicFlow, phase: parsed.result.phase, pr }, cfg, log),
            deferRuns: await epicDeferRuns({ epicFlow, phase: parsed.result.phase, pr }, cfg, log),
        });
        // フェーズが Issue を閉じていたら Close にそろえる（#2540。Status が空に戻ると New Item として
        // また triage が走る）。プロンプトの nextStatus に頼らず、GitHub の状態を見て決める
        closedByRun = await isIssueClosedAfterRun(item, parsed.result, cfg, log);
        // 分解の途中で triage が先に走った EPIC の子を、Backlog で止めない
        const startIntents = startEpicChildIntents(outcome.intents, parsed.result, {
            priorStatus: item.status, parent: await triageParentItem(item, parsed.result, cfg, log),
        });
        // 直しているあいだにマージされて Issue が閉じたときは、ここで Close になる。残った言葉を先に Issue にする（#6119）
        if (closedByRun && !epicFlow) await screenCheckIo.keepWordsNow(delegateHttpContext(cfg, state, log), item, pr ? { pr } : {});
        const closedIntents = closedRunIntents(startIntents, { signal: parsed.result.signal, closed: closedByRun });
        // 小さな PR を、画面をだれが確かめるかで分けて PR に残し（#6117）、人間が先に見るものは画面を撮る段へ移す（#6118）
        const sort = epicFlow || parsed.result.phase !== 'verify' ? await screenSortIo.recordSort(item, parsed.result, { pr, epicFlow }, cfg, state, log)
            : parsed.result.signal === 'done' ? await screenSortIo.recordShot(item, pr, cfg, state, log) : null;
        const shot = planShot({ intents: closedIntents, hitl: outcome.hitl, sort, result: parsed.result, closed: closedByRun, epicFlow });
        const intents = shot.intents;
        if (closedByRun) log(`#${item.issue}: ${phase} が Issue を閉じた → Status=Close`);
        const applied = await project.applyIntents(ctx, itemId, intents, await project.botToken());
        // ローカルで把握した状態変化を board キャッシュにも反映（#888）。GraphQL は増やさない。
        // implement 完了→ AI Status=Self-Reviewing 等が refreshBoard を待たず monitor に live 反映される。
        patchBoardCache(state, item.issue, intents);
        patchBoardKids(state, item.issue, parsed.result.createdSubIssues);
        // 次の tick の stalled 復帰が拾っても「止まった worker」と記録しないよう、受け渡しを覚える（#2582）
        rememberHandOff(state, item.issue, intents);
        log(`#${item.issue}: ${parsed.result.signal} — applied: ${applied.join(', ')}`);
        record(parsed.result.signal, parsed.result.summary);
        // decompose 完了で作成された sub-issue に Status/Kind/Size を補完（単一ライター・#914）。
        // release-check（#2430）が NG から作った sub-issue も同じく補完する
        if ((phase === 'decompose' || phase === 'release-check') && parsed.result.signal === 'done') {
            await applyDecomposeSubIssueSetup(parsed.result, cfg, log);
        }
        // レビューなどで作った follow-up を autopilot に乗せる（#3785）。signal を問わない（address-review の (c) は hitl）
        await applyFollowUpEnroll(parsed.result, { parentBase: baseBranch, parentPrOpen: Boolean(pr), answerStore: state.answerStore }, cfg, log)
            .catch((e) => log(`#${item.issue}: follow-up enroll failed: ${e.message}`));
        // address-review が扱った人間の指摘を下書きの学びとしてためる（#4512 の 5）。失敗は投げない
        learnTasks.recordResultDrafts(cfg.repoRoot, item.issue, parsed.result, cfg.now(), log);
        // リリース確認（#2430）のプレビューの URL をモニターの行に出す
        if (phase === 'release-check') {
            releaseCheckHttp.setReleaseHandover(state, item.issue, null, log);
            releaseCheckHttp.rememberPreview(state, item.issue, parsed.result.previewUrl);
            // 確認ページ（#2474）の URL を覚え、次の round と「作業机」のボタンに使う
            releaseCheckHttp.rememberReleasePage(state, item.issue, parsed.result, cfg.now(), log);
            // 全部 OK（#2544）なら「GitHub で Approve してマージする」を出す材料を覚える（ほかの結果なら消す）
            releaseCheckHttp.rememberReleaseMerge(state, item.issue, parsed.result, log, { now: cfg.now() });
            epicTurnHttp.dropCheckMarks(state, item.issue, cfg.now());
            // 人間の回が全部 OK なら、topic → develop の PR の draft を外す（マージは人間）
            await releaseCheckHttp.readyReleasePr(item.issue, parsed.result, cfg, log);
        }
        // signal=error は Blocked で surface する（churn を止める）。理由はサニタイズ済みの
        // 要約だけを GitHub に出し、生ログ（機密を含みうる）はローカル参照に誘導する。
        if (parsed.result.signal === 'error') {
            const body = errorBlockBody(meta.skill, sanitizeForSurface(parsed.result.error || parsed.result.summary || ''), await restartStepsNow());
            try { await project.postIssueComment(cfg.repo, item.issue, body, await project.botToken()); }
            catch (e) { log(`#${item.issue}: error block comment failed: ${e.message}`); }
        }
        // 権威的な面同期（contract §7）: 🙋/🤖 ラベル・Draft・sticky を Project 状態 + HITL 希望へ合わせる。
        // HITL は Project フィールドではなくラベルなので、結果から導いた希望を hitlLabel として渡す（#813）。
        // 閉じた Issue は終端なので、人間の番にしない（🙋 を付けない）
        const wantHitl = closedByRun ? false : shot.hitl;
        await syncFacesAfterIntents({ ...item, hitlLabel: wantHitl }, intents, cfg, log);
        // hitl の質問（questions）をモニターに出し、Issue にもマーカー付きで書く（U2）
        // 後続の EPIC へ出した相談（#5391）は、人間に聞かないので出さない
        if (state.answerStore && !['defer', 'fix'].includes(outcome.plan)) {
            await monitorAnswers.recordHitlQuestions(item.issue, parsed.result, { cfg, store: state.answerStore, log })
                .catch((e) => log(`#${item.issue}: monitor questions failed: ${e.message}`));
        }
        await applyEpicRunSideEffects(item, parsed.result, outcome, { pr, epicFlow }, cfg, log, {
            enroll: (r) => applyFollowUpEnroll(r, { parentBase: baseBranch, parentPrOpen: Boolean(pr), answerStore: state.answerStore }, cfg, log),
            onDecisions: (epic, count) => recordEpicDecisionCount(state, epic, count),
        });
        // 協調的チェックポイント（EPIC #906）: 保険commit・continuation コメント・反復上限
        // エスカレーションは上の汎用処理（AI Status=Awaiting Continuation + HITL）の**後**に行う。
        // escalate 時の markBlocked（Status=Blocked への上書き）が確実に最後の書き込みになる。
        if (isCheckpointResult(parsed.result)) {
            await applyCheckpointHandling(item, cwd, parsed.result, cfg, state, log);
        }
    } catch (e) {
        log(`#${item.issue}: error ${e.message}`);
        record('exception', e.message);
        await blockToHuman(`dispatch が例外で停止しました: ${e.message}`);
    } finally {
        state.running.delete(item.issue);
        // worker が書きかえたかもしれない本文を、次の tick で取り直す（triage が autopilot-after を足すなど・#3486）
        forgetDirectives(state, directiveIssuesToForget(item.issue, runResult));
        // worker が UI 確認で起動したまま残した dev server・ブラウザを止める（#1381・#2463）
        stopWorktreeLeftovers({ issues: [item.issue], runningIssues: [...state.running.keys()] }, log);
        // ここで Close にした Issue は終端になり、reconcile（worktree を片付ける・#1362）の対象から外れる。
        // 代わりにここで片付ける。running から外したあとなので「実行中」で残されない
        if (closedByRun) await safeCleanup((it) => cleanupIssueWorktree(it, cfg, state, log), item, log);
    }
}

/**
 * 着手時の base 追従がコンフリクトしたとき、本来のフェーズの前に resolve-conflict の worker を
 * 走らせる（#1348）。実行中の表示（モニタの phase・セッション・AI Status）を解消中に切り替える。
 * @returns {Promise<{ok: boolean, summary?: string, reason?: string, stopped?: boolean}>}
 */
async function resolveInline(item, p) {
    const { cwd, baseBranch, follow, pr, cfg, state, log, setAi } = p;
    const running = state.running.get(item.issue);
    const prevPhase = running && running.phase;
    const prevSession = running && running.session;
    // 解消中は phase とセッションの名前も resolve-conflict のものにする。POST /stop が実際の worker の
    // セッションを消し、モニターの画面も解消中の worker を映すように（#3506）
    if (running) {
        running.phase = 'resolve-conflict';
        running.session = `autopilot-resolve-conflict-${item.issue}`;
    }
    await setAi(PHASE_BY_COMMAND['resolve-conflict'].aiStatus);
    patchBoardCache(state, item.issue, [{ field: 'AI Status', value: PHASE_BY_COMMAND['resolve-conflict'].aiStatus }]);
    try {
        return await (p.runConflictResolver || runConflictResolver)({
            issue: item.issue, cwd, baseBranch, baseRef: follow.baseRef, files: follow.files, pr, cfg, log,
            shouldStop: conflictStopProbe(state, item.issue),
        });
    } finally {
        if (running && prevPhase) running.phase = prevPhase;
        if (running && prevSession) running.session = prevSession;
        forgetConflictStop(state, item.issue);
    }
}

/**
 * applyEpicTopicPrs が知らせた topic → develop の PR を、EPIC ごとに覚える関数を返す（#3449）。
 * @param {object} state
 * @param {function} log
 * @returns {function({epic:number, topic:string, pr:number}): void}
 */
function rememberTopicPrOf(state, log) {
    return ({ epic, topic, pr }) => releaseCheckHttp.rememberEpicTopicPr(state, epic, pr, topic, log);
}

/**
 * develop を topic に取り込む（#2485）ときの I/O のつなぎ。判断は epic-pr.js の topicSyncPlan、
 * 実行は epic-merge.js の applyEpicTopicSync / runTopicSync。
 * @param {object[]} items tick の item（本文を直すときの Status）
 */
function topicSyncDeps(cfg, state, log, items) {
    const statuses = Object.fromEntries((items || []).map((it) => [it.issue, it.status]));
    const runDeps = (t) => ({
        execFileP, followBaseBranch, runConflictResolver, abortMerge, hasSession, worktreeBin: WORKTREE_BIN, botGitBin: BOT_GIT_BIN,
        stopLeftovers: () => stopWorktreeLeftovers({ issues: [t.epic], runningIssues: [...state.running.keys()] }, log),
    });
    return {
        hasCapacity: conflictCapacity(cfg, state, 'sync'),
        isRunning: (epic) => state.running.has(epic),
        // 取り込む PR の CI が落ちたら、AI が直す（#5086）。例外を投げない
        startFix: (t) => runTopicSyncFix(t, cfg, state, log, runDeps(t)),
        startSync: (t) => runTopicSync(t, cfg, state, log, runDeps(t)).catch((e) => {
            // running のまま残すと二度と見直さないので、追跡をやめる（次に子を topic に入れたときに見つけ直す）
            if (state.topicSyncs) delete state.topicSyncs[t.epic];
            log(`EPIC #${t.epic}: topic sync error: ${e.message}`);
        }),
        // 取り込んだら、topic → develop の PR の本文（プレビューの状態）を直す
        refreshTopicPr: (epic, topic) => applyEpicTopicPrs([{ epic, base: topic }], cfg, log, {
            defaultBase: DEFAULT_BASE_BRANCH, statuses, onTopicPr: rememberTopicPrOf(state, log),
        }),
    };
}

/**
 * モニタの「解消」ボタン（POST /resolve-conflict）や /inject から、PR のコンフリクトだけを
 * 解消する（#1348）。**Status と 🙋 HITL は動かさない**（レビュー待ちなどの人間ゲートのまま解消
 * する）。AI Status は解消中だけ Resolving Conflicts にし、終わったら元に戻す。
 *  - base に追従済み（current）なら何もしない
 *  - clean に merge できた（followed）なら push するだけ（worker は起動しない）
 *  - コンフリクトしたら resolve-conflict の worker に解消させる。解消できなければ理由をコメントし、
 *    🙋 HITL を付けて人間に渡す（Status は変えない）
 * @param {object} item { issue, itemId?, pr? }
 */
async function dispatchResolveConflict(item, cfg, state, log, deps = {}) {
    const phase = 'resolve-conflict';
    const startedAt = cfg.now();
    state.running.set(item.issue, { phase, session: `autopilot-${phase}-${item.issue}`, since: startedAt });
    const record = (outcome, note) => recordHistory(state, {
        issue: item.issue, phase, outcome, note: note ? sanitizeForSurface(note, 200) : null, startedAt, endedAt: cfg.now(),
    });
    const io = {
        findItemId: project.findItemId, findPrForIssue: project.findPrForIssue, setField: project.setField,
        postIssueComment: project.postIssueComment, ensureWorktree, followBaseBranch, runConflictResolver,
        execFileP, getDirectives, resolveDispatchBase, syncFaces: (it) => syncFacesAfterIntents(it, [], cfg, log),
        stopLeftovers: stopWorktreeLeftovers,
        readToken: project.readToken, botToken: project.botToken, ...deps,
    };
    const ctx = { projectId: cfg.projectId, fields: cfg.fields };
    const findIn = (arr) => (Array.isArray(arr) && arr.find((it) => it && it.issue === item.issue)) || null;
    const cached = findIn(state.board && state.board.items);
    // tick の item スナップショット（itemId / hitlLabel / kind を持つ）を優先し、無ければ board から
    const snapshot = findIn(state.itemsCache && state.itemsCache.items) || cached;
    const prevAi = snapshot ? (snapshot.aiStatus || null) : null;
    const hadHitl = Boolean(cached && cached.hitl);
    let itemId = item.itemId || (snapshot && snapshot.itemId) || null;
    let aiChanged = false;
    const setAi = async (value) => {
        try {
            if (!itemId) itemId = await io.findItemId(cfg.owner, cfg.project, item.issue, await io.readToken());
            await io.setField(ctx, itemId, 'AI Status', value, await io.botToken());
        } catch (e) {
            log(`#${item.issue}: mark AI Status failed: ${e.message}`);
        }
        patchBoardCache(state, item.issue, [{ field: 'AI Status', value }]);
    };
    const patchMergeable = (value) => {
        if (!cached || !Array.isArray(cached.prs)) return;
        const idx = state.board.items.findIndex((it) => it && it.issue === item.issue);
        if (idx < 0) return;
        const cur = state.board.items[idx];
        state.board.items[idx] = { ...cur, prs: (cur.prs || []).map((x) => (x.state === 'OPEN' ? { ...x, mergeable: value } : x)) };
    };
    try {
        const pr = item.pr || (await io.findPrForIssue(cfg.repo, item.issue, await io.readToken()) || {}).number;
        if (!pr) { record('skipped', 'PR がありません'); return; }
        const outside = await (io.checkOutsideText || checkOutsideText)({ ...(snapshot || {}), ...item, itemId: itemId || undefined }, pr, cfg, state, log);
        if (outside !== 'ok') { record(outside === 'block' ? 'outside-text' : 'skipped', '会話の書き手の確かめ'); return; }
        const directives = await io.getDirectives(cfg, state, item.issue, log);
        if (directivesBlockDispatch(directives)) { record('skipped', 'Issue 本文を取得できません'); return; }
        const baseBranch = await io.resolveDispatchBase({ ...(snapshot || {}), ...item }, directives.base, cfg, state, log);
        if (!baseBranch) { record('skipped', 'Issue 本文の base の宣言が変わりました'); return; }
        const cwd = await io.ensureWorktree(item.issue, pr, baseBranch);
        const follow = await io.followBaseBranch(cwd, baseBranch, (m) => log(`#${item.issue}: ${m}`), { keepConflict: true });
        if (follow.status === 'skipped-dirty') {
            // 汚れは resolve-conflict を頼んでも消えない。何もせずに戻ると、次の tick がまた頼んで
            // 空回りする（#3841）。繰り返さずに Blocked + 🙋 にし、汚れたファイルを書いて人間へ渡す
            const files = follow.files || [];
            record('hitl', `worktree に未コミットの変更があり追従できません: ${files.slice(0, 5).join(', ')}`);
            await markBlocked({ ...(snapshot || {}), ...item, itemId: itemId || undefined },
                dirtyWorktreeBlockBody(follow.baseRef, files.map((f) => sanitizeForSurface(f, 200)),
                    await epicRestartSteps({ ...(snapshot || {}), ...item }, cfg, state, log, io)), cfg, log, {
                    token: await io.botToken(), findItemId: io.findItemId, setField: io.setField,
                    postIssueComment: io.postIssueComment, syncFaces: io.syncFaces,
                }, state);
            return;
        }
        if (follow.status === 'current') {
            record('done', `${follow.baseRef} に追従済み（コンフリクトなし）`);
            patchMergeable('MERGEABLE');
            return;
        }
        if (follow.status === 'followed') {
            await io.execFileP(BOT_GIT_BIN, ['push', 'origin', 'HEAD'], { cwd, maxBuffer: 16 * 1024 * 1024 });
            record('done', `${follow.baseRef} を clean に merge して push`);
            patchMergeable('MERGEABLE');
            return;
        }
        aiChanged = true;
        await setAi(PHASE_BY_COMMAND[phase].aiStatus);
        const r = await io.runConflictResolver({
            issue: item.issue, cwd, baseBranch, baseRef: follow.baseRef, files: follow.files, pr, cfg, log,
            shouldStop: conflictStopProbe(state, item.issue),
        });
        if (r.ok) {
            record('done', r.summary || 'コンフリクトを解消して push');
            patchMergeable('MERGEABLE');
            return;
        }
        if (r.outside) {
            record('outside-text', '外の人の文があるので、ホストに渡した');
            await (io.handOverToHost || handOverToHost)({ ...(snapshot || {}), ...item, itemId: itemId || undefined }, r.outside, cfg, state, log);
            return;
        }
        // 人間が止めたときも、理由を書いて 🙋 で人間へ渡す（Status は変えない・#3506）
        record(r.stopped ? 'stopped' : 'hitl', r.reason);
        try {
            await io.postIssueComment(cfg.repo, item.issue,
                resolveConflictFailureBody(follow.baseRef, follow.files, sanitizeForSurface(r.reason || '')),
                await io.botToken());
        } catch (e) { log(`#${item.issue}: resolve-conflict comment failed: ${e.message}`); }
        // Status は変えずに人間の番にする（🙋 は daemon の面同期だけが付ける）
        // 解消しているあいだに人間が答えて 🙋 が外れていたら、付け直さない（答えが AI に渡らなくなる・#6120）
        const now = findIn(state.board && state.board.items);
        if (hadHitl && now && now.hitl === false) log(`#${item.issue}: 解消のあいだに 🙋 が外れたので、付け直さない`);
        else if (snapshot) await io.syncFaces({ ...snapshot, aiStatus: prevAi, hitlLabel: true });
        else log(`#${item.issue}: item のスナップショットが無いため 🙋 は次の面同期に任せる`);
    } catch (e) {
        log(`#${item.issue}: resolve-conflict error ${e.message}`);
        record('exception', e.message);
    } finally {
        if (aiChanged) await setAi(prevAi);
        forgetConflictStop(state, item.issue);
        state.running.delete(item.issue);
        forgetDirectives(state, [item.issue]);
        io.stopLeftovers({ issues: [item.issue], runningIssues: [...state.running.keys()] }, log);
    }
}

/**
 * 「答えたのに 🙋 が付いたまま」（#2719）をボードの item に `hitlAnswered` として載せる。🙋 の付いた item だけ
 * timeline を読み（project.getHitlActivity・1 回の GraphQL）、判定は phases.js の hitlAnsweredAfter。
 * ゲートは解かない（I2）。モニターが知らせと 🙋 を外すボタンを出すだけ。読めなければ知らせを出さない。
 * @param {object[]} enriched refreshBoard が作るボードの item（書きかえる）
 */
async function attachHitlAnswered(enriched, cfg, state, log, deps = {}) {
    for (const it of enriched) it.hitlAnswered = null;
    const targets = selectHitlActivityTargets(enriched, { running: state.running ? [...state.running.keys()] : [] });
    if (!targets.length) return;
    const getHitlActivity = deps.getHitlActivity || project.getHitlActivity;
    let activity = {};
    try {
        activity = await getHitlActivity(cfg.repo, targets, deps.token) || {};
    } catch (e) {
        log(`board hitl activity failed: ${e.message}`);
        return;
    }
    for (const it of enriched) if (activity[it.issue]) it.hitlAnswered = hitlAnsweredAfter(activity[it.issue]);
}

/**
 * 人間ゲート状態（Review / DoD / Blocked / Discussing など）かつ未実行の item について、
 * HITL 解除シグナル（Issue / PR の 🙋 ラベル）と PR 番号を集める。phaseForItem の ctx として
 * 渡す。ゲートはラベルでしか開かない（コメントでは開かない）。I/O はここに閉じ込め、判定は
 * phases.js の純粋関数。
 * @returns {object} issue 番号 → { hitlSignals, pr } の map
 */
async function collectGateContexts(cfg, items, running, state, log, deps = {}) {
    const contexts = {};
    // 読み取り専用の収集なので個人トークン側の予算を使う
    const token = deps.token || await project.readToken();
    const getGateContext = deps.getGateContext || project.getGateContext;
    for (const item of items) {
        if (!isGateItem(item)) continue;
        if (running.has(item.issue)) continue;
        // enroll モデル: 自分がオーナーでない item の付帯情報は集めない（API 節約 + 越権防止）
        if (!ownsItem(item, cfg.assignee)) continue;
        try {
            const ctx = await getGateContext(cfg.repo, item.issue, token);
            if (ctx) contexts[item.issue] = ctx;
        } catch (e) {
            log(`#${item.issue}: gate context error ${e.message}`);
        }
    }
    return contexts;
}

/** autopilot worktree の置き場所（`bin/autopilot-worktree` の WT_ROOT と同じ既定・#1381） */
const WORKTREE_ROOT = process.env.AUTOPILOT_WORKTREE_ROOT || path.join(project.REPO_ROOT, '.autopilot-worktrees');

/** worker が残したプロセスの種類のログ文言（#2463） */
const LEFTOVER_KIND_LABELS = {
    'dev-server': 'dev server',
    browser: 'ブラウザ',
};

/** dev server・ブラウザを止めた理由のログ文言（#1381） */
const DEV_SERVER_STOP_REASONS = {
    target: 'run の終了か worktree の削除',
    'cwd-deleted': 'cwd の worktree が削除済み',
    'terminal-issue': 'Issue が終端（Close / Done）',
};

/**
 * `/proc` から動いているプロセスの pid・cwd・コマンドラインを列挙する（#1381）。
 *
 * 読めないプロセス（他ユーザー・列挙中に終了）は飛ばす。`/proc` が無い環境（macOS 等）は空配列。
 * cwd が消えた dir は Linux では末尾 ` (deleted)` が付く。付かない場合に備えて存在も確かめる。
 * @param {object} [deps] { procDir, readdirSync, readlinkSync, readFileSync, existsSync }（テスト用）
 * @returns {Array<{pid: number, cwd: string, cwdDeleted: boolean, cmd: string}>}
 */
function listProcesses(deps = {}) {
    const procDir = deps.procDir || '/proc';
    const readdir = deps.readdirSync || fs.readdirSync;
    const readlink = deps.readlinkSync || fs.readlinkSync;
    const readFile = deps.readFileSync || fs.readFileSync;
    const exists = deps.existsSync || fs.existsSync;
    let names;
    try { names = readdir(procDir); } catch { return []; }
    const out = [];
    for (const name of names) {
        if (!/^\d+$/.test(name)) continue;
        try {
            const cwd = String(readlink(path.join(procDir, name, 'cwd')));
            const cmd = String(readFile(path.join(procDir, name, 'cmdline'), 'utf8'))
                .split('\0').filter(Boolean).join(' ');
            const cwdDeleted = / \(deleted\)$/.test(cwd) || !exists(cwd);
            out.push({ pid: Number(name), cwd, cwdDeleted, cmd });
        } catch { /* 読めないプロセスは対象外 */ }
    }
    return out;
}

/**
 * autopilot の worktree に残った dev server・ブラウザを止める（#1381・#2463）。判定は phases.js の
 * {@link selectLeftoversToStop}、ここはプロセスの列挙と SIGTERM だけ。PID と cwd で特定し、
 * `pkill -f` のような広い一致は使わない。止めた PID と理由はログに残す。例外は投げない。
 * @param {object} opts { issues?, terminalIssues?, runningIssues? }（selectLeftoversToStop と同じ）
 * @param {Function} log
 * @param {object} [deps] { worktreeRoot, listProcesses, kill, selfPid }（テスト用）
 * @returns {Array<{pid: number, issue: number, cwd: string, reason: string}>} 止めたもの
 */
function stopWorktreeLeftovers(opts, log, deps = {}) {
    const list = deps.listProcesses || listProcesses;
    const kill = deps.kill || ((pid, sig) => process.kill(pid, sig));
    let targets;
    try {
        targets = selectLeftoversToStop(list(), {
            ...opts,
            worktreeRoot: deps.worktreeRoot || WORKTREE_ROOT,
            selfPid: deps.selfPid !== undefined ? deps.selfPid : process.pid,
        });
    } catch (e) {
        log(`dev server・ブラウザの確認に失敗（続行）: ${e.message}`);
        return [];
    }
    const stopped = [];
    for (const t of targets) {
        const why = DEV_SERVER_STOP_REASONS[t.reason] || t.reason;
        const what = LEFTOVER_KIND_LABELS[t.kind] || t.kind;
        try {
            kill(t.pid, 'SIGTERM');
            stopped.push(t);
            log(`#${t.issue}: worker が残した ${what} を止めた（PID ${t.pid}・${why}）: ${t.cwd}`);
        } catch (e) {
            log(`#${t.issue}: ${what} の停止に失敗（PID ${t.pid}・続行）: ${e.message}`);
        }
    }
    return stopped;
}

/**
 * tick の掃除: cwd が消えた worktree・終端 Issue の worktree に残った dev server・ブラウザを止める（#1381・#2463）。
 * @param {Array} items Project の item
 * @param {object} state { running }
 * @param {Function} log
 * @param {object} [deps] stopWorktreeLeftovers の deps
 */
function applyLeftoverSweep(items, state, log, deps = {}) {
    const terminalIssues = (items || [])
        .filter((it) => it && TERMINAL_STATUSES.has(it.status)).map((it) => it.issue);
    return stopWorktreeLeftovers({ terminalIssues, runningIssues: [...state.running.keys()] }, log, deps);
}

/** 片付けを見送った理由のログ文言（#1362） */
const CLEANUP_KEEP_REASONS = {
    running: 'worker が実行中',
    dirty: '未コミットの変更か未追跡ファイルがある',
    detached: 'ブランチを checkout していない（detached HEAD）',
    'not-merged': 'ブランチが base にマージされていない',
};

/**
 * Close に進めた Issue の worktree とローカルブランチを片付ける（#1362）。
 *
 * 片付けないと worktree が溜まり続け、棚卸しに `git status` 1 個数秒 × 百数十個かかっていた。
 * 作業が失われうるとき（実行中 / 未コミット / base に未マージ）は消さずにログだけ残す。判定は
 * phases.js の {@link shouldCleanupWorktree}、ここは git I/O のみ。base は Issue の
 * `autopilot-base:`（EPIC サブは `topic/...`）、無ければ develop で `merge-base --is-ancestor` する。
 * リモートブランチは消さない（`gh pr merge --delete-branch` に任せる）。ローカルブランチは
 * autopilot が作った `topic/autopilot-*` だけ消す（`--pr` で人間のブランチを checkout していたら残す）。
 * 消した後は `autopilot-worktree prune-infra-store` で使われなくなった infra の共有置き場も消す（#1456）。
 * 失敗しても例外にしない（merge 進行を止めない）。
 * @param {object} item { issue }
 * @param {object} cfg
 * @param {object} state { running }
 * @param {Function} log
 * @param {object} [deps] { execFileP, existsSync, getDirectives, stopLeftovers }（テスト用の差し替え）
 * @returns {Promise<{status: 'removed'|'kept'|'absent'|'error', reason?: string}>}
 */
async function cleanupIssueWorktree(item, cfg, state, log, deps = {}) {
    const exec = deps.execFileP || execFileP;
    const exists = deps.existsSync || fs.existsSync;
    const directives = deps.getDirectives || ((issue) => getDirectives(cfg, state, issue, log));
    const stopLeftovers = deps.stopLeftovers || stopWorktreeLeftovers;
    const issue = item.issue;
    try {
        const { stdout } = await exec(WORKTREE_BIN, ['path', String(issue)], { encoding: 'utf8' });
        const wt = String(stdout).trim();
        if (!wt || !exists(wt)) return { status: 'absent' };
        const facts = { running: Boolean(state.running && state.running.has(issue)) };
        let baseRef = null;
        if (!facts.running) {
            const opts = { cwd: wt, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 };
            const { stdout: status } = await exec('git', ['status', '--porcelain'], opts);
            facts.dirty = Boolean(String(status).trim());
            facts.branch = await exec('git', ['symbolic-ref', '--short', 'HEAD'], opts)
                .then((r) => String(r.stdout).trim() || null, () => null);
            if (!facts.dirty && facts.branch) {
                const { base } = await directives(issue);
                baseRef = resolveBaseRef(base);
                await exec('git', ['fetch', 'origin', baseRef.replace(/^origin\//, '')], opts).catch(() => {});
                // 終了コード 1 = 含まれない。それ以外のエラーは判定不能なので throw（消さない）
                facts.mergedIntoBase = await exec('git', ['merge-base', '--is-ancestor', facts.branch, baseRef], opts)
                    .then(() => true, (e) => { if (e.code === 1) return false; throw e; });
            }
        }
        const decision = shouldCleanupWorktree(facts);
        if (!decision.cleanup) {
            const why = CLEANUP_KEEP_REASONS[decision.reason] || decision.reason;
            log(`#${issue}: worktree を片付けない（${why}${decision.reason === 'not-merged' ? `: ${baseRef}` : ''}）: ${wt}`);
            return { status: 'kept', reason: decision.reason };
        }
        // 消す worktree を cwd に持つ dev server・ブラウザを先に止める（cwd が消えても動き続けるため・#1381）
        stopLeftovers({ issues: [issue], runningIssues: [...state.running.keys()] }, log);
        const mainOpts = { cwd: project.REPO_ROOT, maxBuffer: 16 * 1024 * 1024 };
        await exec('git', ['worktree', 'remove', '--force', wt], mainOpts);
        let removedBranch = '';
        if (facts.branch.startsWith(AUTOPILOT_BRANCH_PREFIX)) {
            await exec('git', ['branch', '-D', facts.branch], mainOpts);
            removedBranch = ` + ブランチ ${facts.branch}`;
        }
        log(`#${issue}: worktree を片付けた（${wt}${removedBranch}）`);
        // どの worktree からも使われなくなった infra の共有置き場を消す（#1456）。失敗しても片付けは成功扱い
        await exec(WORKTREE_BIN, ['prune-infra-store'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
            .catch((e) => log(`#${issue}: infra の共有置き場の掃除に失敗（続行）: ${e.message}`));
        return { status: 'removed' };
    } catch (e) {
        log(`#${issue}: worktree の片付けに失敗（消さずに続行）: ${e.message}`);
        return { status: 'error', reason: e.message };
    }
}

/**
 * 片付けを呼び、失敗しても merge / closed の進行を止めない（#1362）。
 * @param {Function} cleanup {@link cleanupIssueWorktree} 相当
 * @param {object} item
 * @param {Function} log
 */
async function safeCleanup(cleanup, item, log) {
    try { await cleanup(item); }
    catch (e) { log(`#${item.issue}: worktree の片付けに失敗（続行）: ${e.message}`); }
}

/**
 * 直しの途中でマージされた小さな PR の、残った言葉を Issue にする（#6119）。読むのは、develop 宛ての PR がマージされたか、
 * Issue が閉じたときの 1 回だけ。PR が分からないもの（板に無い）・EPIC・topic 宛ての子は読まない
 */
function keepWordsOf(cfg, state, log) {
    return (item) => screenCheckIo.keepWords(delegateHttpContext(cfg, state, log), item);
}

/**
 * merge-progression: 連携 PR が人間に merge された leaf を Close へ前進させる。
 * autopilot は自動 merge しない（人間の手動 merge を検知して後処理するだけ）。
 * 判定は phases.js の純粋関数、GitHub 問い合わせ・Project 書き込みは project.js。
 * deps は injection できる（テスト用）。実行中の item は触らない（live phase と競合しない）。
 * `itemsAt` は items を取った時刻（そのあとに片づけたものを、もう 1 回片づけない）。途中で失敗したものの続きは merge-tidy.js。
 */
async function applyMergeProgression(items, cfg, state, log, deps = {}) {
    const io = await tidyIo(cfg, state, log, deps);
    // 前の回に途中で止まった片づけを、先に続ける（#6190）
    await mergeTidy.resumeTidies(deps.allItems || items, state, io);
    const hasMerged = deps.hasMergedPullRequest || project.hasMergedPullRequest;
    for (const item of selectMergeCandidates(items)) {
        const go = await tidyOne(item, state, io, deps, async () => {
            let merged;
            try {
                // merge 済みかの問い合わせは読み取り → 個人トークン側の予算
                merged = await hasMerged(cfg.repo, item.issue, io.readToken);
            } catch (e) {
                log(`#${item.issue}: merge check failed: ${e.message}`);
                return null;
            }
            // Fix A（#843）: 非デフォルト base 宛て PR（EPIC サブ）では GitHub の `Closes #N` 自動
            // close が効かないため、Project を Close へ進めたら GitHub issue も明示的に閉じる（冪等）。
            // 🧱 infra は閉じない: prod デプロイの成功で `Deploy Infra` workflow が閉じ、それを合図に
            // 後続の GUI Issue（autopilot-after）が動き出す。
            return mergeProgressionIntents(item, merged).length ? { kind: 'merged', close: shouldCloseIssueOnMerge(item) } : null;
        });
        if (!go) return;
    }
}

/** 片づけの I/O（{@link mergeTidy}）。トークンは始めるときに 1 回だけ取る。deps はテスト用の差し替え */
async function tidyIo(cfg, state, log, deps) {
    const token = deps.token || await project.botToken();
    const readToken = deps.readToken || deps.token || await project.readToken();
    const applyIntents = deps.applyIntents || project.applyIntents;
    const findItemId = deps.findItemId || project.findItemId;
    const cleanup = deps.cleanupWorktree || ((item) => cleanupIssueWorktree(item, cfg, state, log));
    return {
        log, readToken, now: () => nowOf(cfg),
        keepWords: deps.keepWords || keepWordsOf(cfg, state, log),
        writeStatus: async (item, intents, kind) => {
            const itemId = item.itemId || await findItemId(cfg.owner, cfg.project, item.issue, token);
            const applied = await applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, intents, token);
            // 板より先に片づけても「受け取りました」を出す（#6166）。板の行の 🙋 と PR を見るので、行を書きかえる前に呼ぶ
            if (kind === 'merged') mergedIo.noteProgressed(item.issue, cfg, state, log, deps);
            // 状態の変化を board キャッシュにも live 反映（#888・GraphQL は増やさない）
            patchBoardCache(state, item.issue, intents);
            log(`#${item.issue}: ${kind === 'merged' ? 'PR merged' : 'closed issue'} → ${applied.join(', ')}`);
        },
        closeIssue: (issue) => (deps.closeIssue || project.closeIssue)(cfg.repo, issue, token),
        getIssueStates: (issues) => (deps.getIssueStates || project.getIssueStates)(cfg.repo, issues, readToken),
        getMergeFacts: (issue) => (deps.getMergeFacts || project.getMergeFacts)(cfg.repo, issue, readToken),
        // merge / closed 後の面の正規化（Issue の HITL ラベルを落とす等）。テストは no-op を注入できる
        syncFaces: deps.syncFaces || ((item, intents) => syncFacesAfterIntents(item, intents, cfg, log)),
        cleanup: (item) => safeCleanup(cleanup, item, log),
    };
}

/**
 * 1 件を片づける。確かめる前に取り合い（{@link mergeTidy.withClaim}）に入り、停止中の片づけと tick が重なっても 1 回だけにする。
 * @param {Function} check 片づけてよいか確かめ、{ kind, close } か null を返す
 * @returns {Promise<boolean>} 認証が切れて、この回をやめるなら false
 */
async function tidyOne(item, state, io, deps, check) {
    if (!mergeTidy.mayTidy(state)) return false;
    const ok = await mergeTidy.withClaim(state, item.issue, async () => {
        // live phase が所有中は触らない。途中のものは resumeTidies が続ける
        if (state.running.has(item.issue) || mergeTidy.hasTidy(state, item.issue)) return true;
        if (mergeTidy.tidiedSince(state, item.issue, deps.itemsAt)) return true;
        const plan = await check();
        if (!plan) return true;
        // 小さな PR の直しの途中でマージされたら、残った言葉を Issue にしてから閉じる（#6119）
        if (await io.keepWords(item)) return true;
        mergeTidy.begin(state, item, plan.kind, { close: plan.close, now: io.now(), log: io.log });
        return mergeTidy.runSteps(state, item, io);
    });
    return ok !== false;
}

/**
 * 一時停止中の片づけ（#6190・M6）。tick は停止中に何もしないので、板を読み直したあとに、その板だけで相手を選んで行う
 * （定期の問い合わせは増えない）。新しい作業は始めない。認証の失敗による停止・起動待ち・板を読めなかった回は何もしない。
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] テスト用の差し替え
 */
async function tidyWhilePaused(cfg, state, log, deps = {}) {
    if (!state.paused || !mergeTidy.mayTidy(state) || state.boardError || !state.itemsCache) return;
    const { items, at: itemsAt } = state.itemsCache;
    const { merged, closed } = mergeTidy.pausedTargets(items, state.board.items);
    if (merged.length || mergeTidy.tidyView(state).length) {
        await applyMergeProgression(merged, cfg, state, log, { ...deps, allItems: items, itemsAt });
    }
    if (closed.size) await applyClosedReconcile(items, cfg, state, log, { ...deps, closedSet: closed, itemsAt });
}

/**
 * triage の結果が Backlog の新しい Issue について、親の Project の項目を返す（親が無い・読めないときは null）。
 * 対象でなければ GitHub を読まない（{@link mayStartEpicChild}）。失敗したら triage の結果のまま進める。
 * @param {object} item 着手前の item
 * @param {object} result 検証済み結果
 * @param {object} cfg { owner, project, repo }
 * @param {function} log
 * @param {object} [deps] injection 用（readToken/getParentIssueNumber/listItems）
 * @returns {Promise<object|null>}
 */
async function triageParentItem(item, result, cfg, log, deps = {}) {
    if (!mayStartEpicChild(result, item.status)) return null;
    const getParent = deps.getParentIssueNumber || project.getParentIssueNumber;
    const listItems = deps.listItems || project.listItems;
    try {
        const token = await (deps.readToken || project.readToken)();
        const parent = await getParent(cfg.repo, item.issue, token);
        if (!parent) return null;
        return (await listItems(cfg.owner, cfg.project, token)).find((it) => it.issue === parent) || null;
    } catch (e) {
        log(`#${item.issue}: parent EPIC check after triage failed: ${e.message}`);
        return null;
    }
}

/**
 * run が done で終わったとき、その Issue が GitHub で閉じているかを確かめる（#2540）。
 * done 以外は確かめない（hitl / error は人間に渡す意図のまま。閉じていれば次の tick の reconcile が
 * Close にする）。1 件だけのバッチ GraphQL なので軽い。確かめられなければ false（従来どおり反映する）。
 * @param {object} item 対象 item
 * @param {object} result 検証済みの結果
 * @param {object} cfg daemon 設定
 * @param {function} log ログ関数
 * @param {object} [deps] { getIssueStates, readToken }（テスト用）
 * @returns {Promise<boolean>} 閉じていれば true
 */
async function isIssueClosedAfterRun(item, result, cfg, log, deps = {}) {
    if (!result || result.signal !== 'done') return false;
    const getStates = deps.getIssueStates || project.getIssueStates;
    const readToken = deps.readToken || project.readToken;
    try {
        const states = await getStates(cfg.repo, [item.issue], await readToken());
        return (states || {})[item.issue] === 'CLOSED';
    } catch (e) {
        log(`#${item.issue}: closed state check after run failed: ${e.message}`);
        return false;
    }
}

/**
 * Fix B（#843）: 「GitHub issue が closed ⇄ Project Status=Close」の整合パス。
 * merge-progression は leaf の連携 PR merge しか見ないため、(A) 非デフォルト base 宛て PR で手動 close
 * した leaf、(B) 統合 PR の `Closes #<epic>` で閉じた EPIC、(C) 人手で閉じた issue が取り残される。
 * ここは closed という事実だけを根拠に整合する（EPIC も対象）。判定は phases.js の純粋関数
 * （selectClosedToReconcile）、I/O は project.js。実行中の item は触らない。1 件の失敗は他を止めない。
 * deps は injection 可能（テスト用）。
 */
async function applyClosedReconcile(items, cfg, state, log, deps = {}) {
    const io = await tidyIo(cfg, state, log, deps);
    const listClosed = deps.listClosedIssueNumbers || project.listClosedIssueNumbers;
    // tick が事前計算した closedSet があれば再取得しない（after 依存判定と共用・API 節約）
    let closedSet = deps.closedSet;
    if (!closedSet) {
        try {
            closedSet = await listClosed(cfg.repo, io.readToken);
        } catch (e) {
            log(`closed issue list failed: ${e.message}`);
            return;
        }
    }
    for (const item of selectClosedToReconcile(items, closedSet)) {
        // もう閉じているので、閉じる段は無い。merge せずに閉じた Issue のブランチは base に含まれず、worktree の判定で残る（#1362）
        if (!await tidyOne(item, state, io, deps, () => ({ kind: 'closed', close: false }))) return;
    }
}

/**
 * DoD 引き継ぎ生成（#821）: Status=DoD の leaf について、連携 PR に headful 検証手順の引き継ぎ
 * コメント（`autopilot:dod-handoff` マーカー付き）を **1 回だけ** 投稿する。コンテナ内 daemon は
 * headless で実ブラウザ確認ができないため、ホスト側 Claude（headful Playwright）に渡す文面を
 * テンプレート生成する（child Claude を起動せず純粋な I/O + 文字列テンプレートで完結）。
 *
 * - プレビュー URL は PR の CI コメントから拾う（無ければフォールバック文言）。
 * - DoD チェックリストは Issue 本文から転記する（無ければフォールバック文言）。
 * - 冪等: 既に引き継ぎコメントがあれば再投稿しない（`hasDodHandoffComment`）。
 * - 🙋 HITL はそのまま維持（ホスト/人間の番）。sticky の DoD ポインタは renderSticky が出す。
 * - 実行中（run が所有する）item は触らない。1 件の失敗は他を止めない。
 * deps は injection 可能（テスト用）。
 */
async function applyDodHandoffs(items, cfg, state, log, deps = {}) {
    const token = deps.token || await project.botToken();
    const readTok = deps.readToken || deps.token || await project.readToken();
    const findPrForIssue = deps.findPrForIssue || project.findPrForIssue;
    const listIssueComments = deps.listIssueComments || project.listIssueComments;
    const getIssueBody = deps.getIssueBody || project.getIssueBody;
    const postIssueComment = deps.postIssueComment || project.postIssueComment;
    for (const item of items) {
        if (!item || isTrackerItem(item) || isTaskItem(item) || item.status !== 'DoD') continue;
        if (state.running.has(item.issue)) continue; // live phase が所有中は触らない
        try {
            const pr = await findPrForIssue(cfg.repo, item.issue, readTok);
            const prComments = pr ? await listIssueComments(cfg.repo, pr.number, readTok) : [];
            // 画面を撮って人間に渡した PR は、モニターの確認の画面で見る（#6118）。ホストへの引き継ぎは要らない
            if ((latestSort(prComments) || {}).shot) continue;
            const ctx = { hasHandoffComment: hasDodHandoffComment(prComments), hasPr: Boolean(pr) };
            if (!needsDodHandoff(item, ctx)) continue;
            const previewUrl = extractPreviewUrl(prComments);
            const dodChecklist = extractDodChecklist(await getIssueBody(cfg.repo, item.issue, readTok));
            const body = dodHandoffBody({
                issue: item.issue,
                pr: pr.number,
                repo: cfg.repo,
                branch: pr.branch,
                previewUrl,
                dodChecklist,
            });
            await postIssueComment(cfg.repo, pr.number, body, token);
            log(`#${item.issue}: posted DoD handoff on PR #${pr.number}`);
        } catch (e) {
            log(`#${item.issue}: DoD handoff failed: ${e.message}`);
        }
    }
}

/**
 * {@link unresolvedAfterFor} に渡す文脈を items から作る（#3500）。tick と stalled の復帰で同じものを使う。
 * @param {object[]} items Project items（Status を引く。閉じた Issue を含めてよい）
 * @param {Set<number>} closedSet GitHub で閉じていると分かった番号（mergeStates が書き足す）
 * @returns {{closedSet:Set<number>, statusByIssue:object, closedOnly:Set<number>, mergeStates:function}}
 */
function afterContextFor(items, closedSet) {
    const mergeStates = (states) => {
        for (const [n, st] of Object.entries(states || {})) if (st === 'CLOSED') closedSet.add(Number(n));
    };
    return {
        closedSet,
        statusByIssue: Object.fromEntries((items || []).map((it) => [it.issue, it.status])),
        // 🧱 infra の依存は GitHub で closed のときだけ完了（prod デプロイ成功で workflow が閉じる）。
        // merge で Project は Close（終端）になるので selectClosedCheckIssues の定常確認からは外れる →
        // unresolvedAfterFor のオンデマンド確認に含める。
        closedOnly: infraIssueSet(items),
        mergeStates,
    };
}

/**
 * GitHub で閉じた Issue を 1 回のまとめ読みで確かめ、{@link afterContextFor} の文脈にして返す。
 * モニターの答えの置き場にあって Project に無い Issue も同じ読み取りで確かめ、閉じていれば項目を片づける（#3795）。
 * Status が無くボードの読み直し（{@link refreshBoard}）では片づかないため。失敗しても tick は止めない。
 * @param {object[]} items Project items
 * @param {object} cfg
 * @param {object} state { answerStore, running }
 * @param {Function} log
 * @param {object} [deps] { getIssueStates, getDirectives, token }（テスト用注入）
 * @returns {Promise<object>} afterContextFor の戻り値
 */
async function checkClosedStates(items, cfg, state, log, deps = {}) {
    const ctx = afterContextFor(items, new Set());
    // おたがいを待つ輪を見つけるための「だれがだれを待つか」（#6028）。本文は tick ごとに全部は読まないので覚えておき、
    // 済んだ・Project から消えた Issue の分は捨てる
    const live = new Set((items || []).filter((it) => !TERMINAL_STATUSES.has(it.status)).map((it) => it.issue));
    state.afterGraph = new Map([...(state.afterGraph || [])].filter(([n]) => live.has(n)));
    ctx.graph = state.afterGraph;
    try {
        const getIssueStates = deps.getIssueStates || project.getIssueStates;
        const stored = state.answerStore ? state.answerStore.issues() : [];
        ctx.mergeStates(await getIssueStates(cfg.repo, [
            ...selectClosedCheckIssues(items, { assignee: cfg.assignee }),
            ...selectUnlistedAnswerIssues(stored, items),
        ], deps.token || await project.readToken()));
        pruneClosedMonitorAnswers(items, state, log, ctx.closedSet);
    } catch (e) {
        log(`closed state check failed: ${e.message}`);
    }
    // 輪に入っているものだけ（まれ）、本文を読み直して覚えを直す（TTL の控えつき）。作業中などで判定されない Issue の覚えは
    // 古いまま残り、人間が本文を直して輪でなくなっても、相手が待たずに始まってしまうため（#6028）
    const directivesOf = deps.getDirectives || ((issue) => getDirectives(cfg, state, issue, log));
    for (const n of [...ctx.graph.keys()].filter((i) => splitAfterLoop(i, ctx.graph).loop.length)) {
        const directives = await directivesOf(n);
        if (!directivesBlockDispatch(directives)) ctx.graph.set(n, unresolvedAfterIssues(directives.after, ctx));
    }
    return ctx;
}

/**
 * `autopilot-after` の依存のうち、まだ解けていないものを返す（判定は {@link unresolvedAfterIssues}）。
 * Project 外の依存（closedSet にも statusByIssue にも無い番号）と、Close 済みでもまだ GitHub で開いている
 * 可能性がある 🧱 infra の依存だけ、オンデマンドで state を確認して closedSet にマージする（少数・稀）。
 * @param {number} issue 依存を持つ Issue（ログ用）
 * @param {number[]} after 依存の番号
 * @param {object} ctx { closedSet, statusByIssue, closedOnly, mergeStates, graph? }（graph があれば、おたがいを待つ輪を外す）
 * @param {object} cfg
 * @param {Function} log
 * @param {object} [deps] { getIssueStates, token }（テスト用注入）
 * @returns {Promise<number[]>}
 */
async function unresolvedAfterFor(issue, after, ctx, cfg, log, deps = {}) {
    const { closedSet, statusByIssue, closedOnly } = ctx;
    // 同じ tick で問い合わせ済みの番号は、ほかの item の依存でも問い合わせ直さない（開いたままの番号を
    // item ごとに何度も聞かない）。ctx は tick ごとに作るので、次の tick ではまた問い合わせる
    if (!ctx.queried) ctx.queried = new Set();
    const unknown = (after || []).filter(
        (n) => !closedSet.has(n) && (!(n in statusByIssue) || closedOnly.has(n)) && !ctx.queried.has(n),
    );
    if (unknown.length) {
        try {
            const getIssueStates = deps.getIssueStates || project.getIssueStates;
            ctx.mergeStates(await getIssueStates(cfg.repo, unknown, deps.token || await project.readToken()));
            for (const n of unknown) ctx.queried.add(n);
        } catch (e) {
            log(`#${issue}: after 依存の state 確認失敗: ${e.message}`);
        }
    }
    const unresolved = unresolvedAfterIssues(after, { closedSet, statusByIssue, closedOnly });
    if (!ctx.graph) return unresolved;
    // おたがいを待つ輪の中の相手は待たない（#6028）。相手の本文を先に読んだ回で見つかるので、遅くとも次の tick で外れる
    ctx.graph.set(issue, unresolved);
    const { waits, loop } = splitAfterLoop(issue, ctx.graph);
    if (loop.length) log(`#${issue}: autopilot-after がおたがいを待つ輪になっているので、${loop.map((n) => `#${n}`).join(', ')} は待たない`);
    return waits;
}

/**
 * 🙋 の item（{@link selectHitlAfterWaitItems}）の `autopilot-after` を判定し、`waitingByIssue`（true=依存未完了）と
 * `afterWaits`（未完了の番号）に書き足す（#2970）。本文は {@link getDirectives} の TTL キャッシュで読む。
 * 本文を一度も取れていない item は判定できないので触らない（⏳ も付け外ししない・#1309 と同じ）。
 * @param {object[]} items selectHitlAfterWaitItems の結果
 * @param {object} ctx { closedSet, statusByIssue, closedOnly, mergeStates }
 * @param {Map<number,boolean>} waitingByIssue 書き足す先
 * @param {Map<number,number[]>} afterWaits 書き足す先
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {object} [deps] { getDirectives, getIssueStates, token }（テスト用注入）
 */
async function collectHitlAfterWaits(items, ctx, waitingByIssue, afterWaits, cfg, state, log, deps = {}) {
    const directivesOf = deps.getDirectives || ((issue) => getDirectives(cfg, state, issue, log));
    for (const item of items || []) {
        const directives = await directivesOf(item.issue);
        if (directivesBlockDispatch(directives)) continue;
        const unresolved = await unresolvedAfterFor(item.issue, directives.after, ctx, cfg, log, deps);
        waitingByIssue.set(item.issue, unresolved.length > 0);
        afterWaits.set(item.issue, unresolved);
    }
}

/**
 * 着手の候補にも 🙋 の依存待ちにも入らない item に残った ⏳ を「待ちではない」とする（#2972）。
 * 選別は {@link selectStaleWaitingItems}。`waitingByIssue` に false を書き、`afterWaits` から消す
 * （モニターの「⏳ 先に済ませる Issue」に古い依存を出し続けない）。本文は読まない（API を使わない）。
 * @param {object[]} openItems 開いている Project items
 * @param {object[]} handledItems 着手の候補と 🙋 の依存待ち（どちらかの側で ⏳ を判定する item）
 * @param {object} opts { running: Set<number>, assignee: string }
 * @param {Map<number,boolean>} waitingByIssue 書き足す先
 * @param {Map<number,number[]>} afterWaits 消す先
 * @returns {object[]} ⏳ を外す item（applyAfterWaitLabels に渡す）
 */
function collectStaleWaits(openItems, handledItems, opts, waitingByIssue, afterWaits) {
    const handled = new Set((handledItems || []).map((it) => it.issue));
    const stale = selectStaleWaitingItems(openItems, { ...opts, handled });
    for (const item of stale) {
        waitingByIssue.set(item.issue, false);
        afterWaits.delete(item.issue);
    }
    return stale;
}

/**
 * autopilot-after ゲートで待たされている candidate に ⏳ waiting ラベルを担保する（純粋部は
 * {@link waitingLabelAction}）。依存が解決したら外す。GitHub Projects の view で「他 Issue 待ち」
 * を一目で判別できるようにするのが目的。
 *
 * `waitingByIssue` は dispatch ループで evaluate 済みの candidate だけを含む（true=依存未完了）。
 * candidate は実行中/終端を含まない（selectActionable が除外）。書き込みは差分があるときだけ
 * （冪等・API 節約）。token 取得も付け外しが 1 件でもある時だけ行う。
 * @param {object[]} candidates selectActionable の結果
 * @param {Map<number,boolean>} waitingByIssue issue → 依存未完了か
 * @param {object} cfg
 * @param {Function} log
 * @param {object} [deps] { token, editLabels }（テスト用注入）
 */
async function applyAfterWaitLabels(candidates, waitingByIssue, cfg, log, deps = {}) {
    const editLabels = deps.editLabels || project.editLabels;
    const todo = [];
    // 着手の候補と 🙋 の item（#2970）の両方に同じ Issue が入っても、1 回だけ付け外しする
    const seen = new Set();
    for (const item of candidates || []) {
        if (!waitingByIssue.has(item.issue) || seen.has(item.issue)) continue;
        seen.add(item.issue);
        const has = (item.labels || []).includes(WAITING_LABEL);
        const act = waitingLabelAction(has, waitingByIssue.get(item.issue));
        if (act) todo.push({ issue: item.issue, act });
    }
    if (!todo.length) return;
    const token = deps.token || await project.botToken();
    for (const { issue, act } of todo) {
        const change = act === 'add' ? { add: [WAITING_LABEL] } : { remove: [WAITING_LABEL] };
        try {
            await editLabels(cfg.repo, issue, 'issue', change, token);
            log(`#${issue}: ⏳ waiting ${act === 'add' ? '付与' : '除去'}`);
        } catch (e) {
            log(`#${issue}: waiting label ${act} failed: ${e.message}`);
        }
    }
}

/**
 * 🧭 tracking の担保判定に要る sub-issue 件数を解決する（#1130）。Project の item-list は
 * 件数を返さないので補完する。俯瞰ボードのキャッシュ（{@link refreshBoard} が enrichment 済み）
 * を優先し、そこに無い分だけ 1 回のバッチ GraphQL で取る（`.claude/rules/autopilot/github-api.md`
 * の「バッチ読み = GraphQL / 問い合わせ対象の限定」）。取得失敗・レート残量僅少は握りつぶす
 * （件数不明 = 未分解扱いになり 🧭 を付けないので、デッドロック側に倒れない安全側の既定）。
 * @param {number[]} numbers 件数が要る issue 番号（{@link selectSubIssueCountTargets} の結果）
 * @param {object} cfg
 * @param {object} state board キャッシュを持つ可変状態
 * @param {Function} log
 * @param {object} [deps] { readToken, getBoardEnrichment }（テスト用注入）
 * @returns {Promise<Map<number, {total:number}>>}
 */
async function resolveSubIssueCounts(numbers, cfg, state, log, deps = {}) {
    const out = new Map();
    if (!numbers.length) return out;
    const wanted = new Set(numbers);
    for (const it of (state.board && state.board.items) || []) {
        if (it && it.subIssues && wanted.has(it.issue)) out.set(it.issue, it.subIssues);
    }
    const missing = numbers.filter((n) => !out.has(n));
    if (!missing.length) return out;
    // 🧭 の担保は低優先（付かなくても安全側 = デッドロックしない）。レート残量が僅少な tick では
    // PR 面投影・俯瞰ボード更新と同じく追加の read を撃たない（github-api.md §5 の自動退避）。
    // 🤖 autopilot の担保（問い合わせ限定キー）は追加 read 不要なので、この後も継続する。
    if (state.ratePlan && state.ratePlan.skipLowPriority) return out;
    const getBoardEnrichment = deps.getBoardEnrichment || project.getBoardEnrichment;
    try {
        const readToken = deps.readToken || await project.readToken();
        const enrichment = await getBoardEnrichment(cfg.repo, missing, readToken);
        for (const [num, extra] of Object.entries(enrichment || {})) {
            if (extra && extra.subIssues) out.set(Number(num), extra.subIssues);
        }
    } catch (e) {
        log(`label healing: sub-issue 件数の取得に失敗 (${e.message})`);
    }
    return out;
}

/**
 * 非終端 item に管理対象ラベル（🤖 autopilot / 分解済み EPIC の 🧭 tracking）を担保する。
 * 判定は {@link healingLabelActions}（= `labelActions`）に一本化する — 自前で再実装すると
 * 未分解 EPIC に 🧭 が付いて decompose が永久に走らないデッドロックが復活する（#1130）。
 * 書き込みは差分があるときだけ（冪等・API 節約）で、token 取得も付与が 1 件でもある時だけ行う。
 * 1 件の失敗は他を止めない。
 * @param {object[]} items Project item
 * @param {object} cfg
 * @param {object} state { running, board }
 * @param {Function} log
 * @param {object} [deps] { token, readToken, editLabels, getBoardEnrichment }（テスト用注入）
 */
async function applyLabelHealing(items, cfg, state, log, deps = {}) {
    const editLabels = deps.editLabels || project.editLabels;
    const targets = selectLabelHealingItems(items, state.running);
    const counts = await resolveSubIssueCounts(
        selectSubIssueCountTargets(targets), cfg, state, log, deps,
    );
    const todo = [];
    for (const item of targets) {
        const withCounts = counts.has(item.issue) ? { ...item, subIssues: counts.get(item.issue) } : item;
        const { add, remove } = healingLabelActions(withCounts, item.labels || []);
        if (add.length || remove.length) todo.push({ issue: item.issue, add, remove });
    }
    if (!todo.length) return;
    const token = deps.token || await project.botToken();
    for (const { issue, add, remove } of todo) {
        try {
            const change = {};
            if (add.length) change.add = add;
            if (remove.length) change.remove = remove;
            await editLabels(cfg.repo, issue, 'issue', change, token);
            log(`#${issue}: ラベル担保 ${[...add.map((l) => `+${l}`), ...remove.map((l) => `-${l}`)].join(' ')}`);
        } catch (e) {
            log(`#${issue}: label healing failed: ${e.message}`);
        }
    }
}

/**
 * decompose の done で作成された leaf sub-issue に、既定の Project フィールド（Status/Kind/Size）
 * を補完する（#914）。sub-issue の作成そのもの・`--assignee` 付与は decompose スキル側の
 * GitHub Issue 直接操作（プロンプトの責務）だが、Project フィールドの単一ライターは daemon
 * なのでここで書く。フィールド設定意図は {@link subIssueSetupIntents}（純粋関数、既に値が
 * 入っているフィールドは上書きしない）に委譲する。1 件の失敗は他の sub-issue を止めない。
 * @param {object} result 検証済み decompose done 結果（createdSubIssues / subIssueSizes を含む）
 * @param {object} cfg { owner, project, repo, projectId, fields }
 * @param {function} log
 * @param {object} [deps] injection 用（token/addIssue/listItems/applyIntents）
 */
async function applyDecomposeSubIssueSetup(result, cfg, log, deps = {}) {
    const numbers = Array.isArray(result && result.createdSubIssues) ? result.createdSubIssues : [];
    if (!numbers.length) return;
    const sizes = (result && result.subIssueSizes) || {};
    const token = deps.token || await project.botToken();
    const addIssue = deps.addIssue || project.addIssue;
    const listItems = deps.listItems || project.listItems;
    const applyIntentsFn = deps.applyIntents || project.applyIntents;
    const ctx = { projectId: cfg.projectId, fields: cfg.fields };
    let existingItems = [];
    try {
        existingItems = await listItems(cfg.owner, cfg.project, token);
    } catch (e) {
        log(`decompose #${result.issue}: sub-issue field setup — item list failed: ${e.message}`);
    }
    const byIssue = new Map(existingItems.map((it) => [it.issue, it]));
    for (const num of numbers) {
        try {
            const itemId = await addIssue(cfg.owner, cfg.project, cfg.repo, num, token);
            const existing = byIssue.get(num) || {};
            const intents = subIssueSetupIntents(sizes[String(num)] || null, existing);
            if (!intents.length) continue;
            const applied = await applyIntentsFn(ctx, itemId, intents, token);
            log(`decompose #${result.issue}: sub-issue #${num} — ${(applied || []).join(', ')}`);
        } catch (e) {
            log(`decompose #${result.issue}: sub-issue #${num} setup failed: ${e.message}`);
        }
    }
}

/**
 * worker が作った follow-up の Issue（結果の `followUps`）を、人間の操作なしで autopilot に乗せる（#3785）。
 * Project に入れて Status / Kind / Size を書き、🤖 autopilot・担当・（人間の判断が要るものだけ）🙋 を付け、
 * 本文の行頭に `autopilot-base:` / `autopilot-after:` を足す。判断は {@link followUpEnrollPlan}（純粋関数）、
 * ここは I/O だけ（Project と 🙋 の単一ライターは daemon）。質問（`mode:"ask"`）はモニターと Issue に出す。
 * 閉じた Issue は入れない。1 件の失敗はほかの follow-up を止めない。
 * @param {object} result 検証済みの結果（followUps を含む）
 * @param {object} parent { parentBase, parentPrOpen, answerStore? }
 * @param {object} cfg { owner, project, repo, projectId, fields, assignee }
 * @param {function} log
 * @param {object} [deps] テスト用の差し替え
 * @returns {Promise<{failed:number[]}>} 入れられなかった番号
 */
async function applyFollowUpEnroll(result, parent, cfg, log, deps = {}) {
    const followUps = normalizeFollowUps(result);
    const failed = [];
    if (!followUps.length) return { failed };
    const token = deps.token || await project.botToken();
    const readToken = deps.readToken || await project.readToken();
    const io = {
        listItems: deps.listItems || project.listItems,
        addIssue: deps.addIssue || project.addIssue,
        applyIntents: deps.applyIntents || project.applyIntents,
        getIssueMeta: deps.getIssueMeta || project.getIssueMeta,
        editLabels: deps.editLabels || project.editLabels,
        addAssignees: deps.addAssignees || project.addAssignees,
        updateIssueBody: deps.updateIssueBody || project.updateIssueBody,
        branchExists: deps.branchExists || project.branchExists,
        recordQuestions: deps.recordQuestions || (parent.answerStore
            ? (n, r) => monitorAnswers.recordHitlQuestions(n, r, { cfg, store: parent.answerStore, log })
            : null),
    };
    const parentBase = parent.parentBase || DEFAULT_BASE_BRANCH;
    let topicExists = null;
    if (parentBase !== DEFAULT_BASE_BRANCH && parentBase.startsWith('topic/')) {
        try { topicExists = await io.branchExists(cfg.repo, parentBase, readToken); }
        catch (e) { log(`#${result.issue}: follow-up — ${parentBase} の有無を確かめられない: ${e.message}`); }
    }
    let byIssue = new Map();
    try {
        byIssue = new Map((await io.listItems(cfg.owner, cfg.project, readToken)).map((it) => [it.issue, it]));
    } catch (e) {
        log(`#${result.issue}: follow-up — item list failed: ${e.message}`);
    }
    const ctx = { projectId: cfg.projectId, fields: cfg.fields };
    for (const f of followUps) {
        try {
            const meta = await io.getIssueMeta(cfg.repo, f.number, readToken);
            if (!meta || meta.state === 'CLOSED') { log(`#${result.issue}: follow-up #${f.number} は閉じているので入れない`); continue; }
            const plan = followUpEnrollPlan(f, {
                parentIssue: result.issue, originEpic: followUpEpicOf(meta), parentBase, defaultBase: DEFAULT_BASE_BRANCH, topicExists,
                parentPrOpen: Boolean(parent.parentPrOpen), body: meta.body, labels: meta.labels,
                assignees: meta.assignees, existing: byIssue.get(f.number) || {}, assignee: cfg.assignee || null,
            });
            // 順序が大事: 担当つきの Sprint Backlog（🙋 なし）は次の tick で dispatch される。本文のディレクティブ
            // （autopilot-after / base）と 🙋・質問を先に書き、Project の Status と担当は最後にする
            // （途中で拾われて、待たずに develop 宛てで着手しないように）
            if (plan.bodyPrefix) await io.updateIssueBody(cfg.repo, f.number, `${plan.bodyPrefix}\n\n${meta.body || ''}`, token);
            if (plan.addLabels.length) await io.editLabels(cfg.repo, f.number, 'issue', { add: plan.addLabels }, token);
            if (plan.hitl && plan.questions && io.recordQuestions) {
                await io.recordQuestions(f.number, {
                    issue: f.number, phase: result.phase, signal: 'hitl',
                    reason: plan.reason || `#${result.issue} のレビューで出た follow-up。人間の判断が要る`,
                    questions: plan.questions,
                });
            }
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, f.number, token);
            const applied = plan.intents.length ? await io.applyIntents(ctx, itemId, plan.intents, token) : [];
            if (plan.addAssignees.length) await io.addAssignees(cfg.repo, f.number, plan.addAssignees, token);
            for (const d of plan.display) {
                // 人間に見せるだけの印。列や選択肢の名前を人間が変えていて書けなくても、取りこみは止めない
                try { await io.applyIntents(ctx, itemId, [d], token); }
                catch (e) { log(`#${result.issue}: follow-up #${f.number} — 列「${d.field}」を書けない: ${e.message}`); }
            }
            log(`#${result.issue}: follow-up #${f.number} を autopilot に乗せた（${f.mode}`
                + `${(applied || []).length ? `・${applied.join(', ')}` : ''}${plan.base ? `・base ${plan.base}` : ''}`
                + `${plan.after ? `・after #${plan.after}` : ''}${plan.hitl ? '・🙋' : ''}）`);
        } catch (e) {
            failed.push(f.number);
            log(`#${result.issue}: follow-up #${f.number} の取りこみに失敗: ${e.message}`);
        }
    }
    return { failed };
}

/**
 * Issue/PR の面（🙋 HITL / 🤖 autopilot ラベル・Draft/Ready・sticky コメント）を Project 状態へ
 * 同期する（contract §7 の投影）。判定は phases.js の純粋関数、書き込みはここ（単一ライター）。
 * deps は injection 可能（テスト用）。force=true は権威的な遷移（Review への handoff 等）で、
 * Review でも HITL ラベルを明示的に付与する。
 * @param {object} item Project item（status/aiStatus/hitlLabel/size/kind を含む）
 * @param {object} io 束ねた I/O（token + project 関数群）
 * @param {object} cfg
 * @param {function} log
 * @param {object} [opts] { force }
 */
async function syncFacesForItem(item, io, cfg, log, opts = {}) {
    // 1) Issue 側のラベル。item-list が返した labels があれば再利用して読み取りを節約する
    // （古くても label 編集は差分ベース + GitHub 側で冪等なので実害なし）。inject 経由など
    // labels 未知のときだけ取得する。
    const issueLabels = Array.isArray(item.labels)
        ? item.labels
        : await io.getIssueLabels(cfg.repo, item.issue, io.readToken);
    await io.editLabels(cfg.repo, item.issue, 'issue', labelActions(item, issueLabels, opts), io.token);
    // 2) 連携 PR の面（ラベル・Draft/Ready・sticky）。読み取りは readToken、書き込みは Bot
    const pr = await io.findPrForIssue(cfg.repo, item.issue, io.readToken);
    if (!pr) return;
    const info = await io.getPrInfo(cfg.repo, pr.number, io.readToken);
    // 🔬 spike は Issue 面だけに付ける（#1315）
    await io.editLabels(cfg.repo, pr.number, 'pr', labelActions(item, info.labels, { ...opts, skipSpike: true }), io.token);
    const da = draftAction(info.isDraft, item);
    if (da) await io.setPrDraft(cfg.repo, pr.number, da, io.token);
    await io.upsertStickyComment(cfg.repo, pr.number, renderSticky(item), io.token, { readToken: io.readToken });
    // 3) 対応 PR リンク sticky（Issue 側・base 非デフォルト時のみ）: 非デフォルト base 宛て PR は
    // GitHub の Development 欄に出ないため、Issue から PR へ辿れるリンクを 1 コメント upsert する。
    // デフォルト base 宛てでは投稿しない（Development 欄と重複する情報を増やさない）。
    if (needsPrLinkSticky(pr)) {
        await io.upsertMarkedComment(
            cfg.repo, item.issue, [PR_LINK_MARKER], renderPrLinkSticky(pr, cfg.repo), io.token,
            { readToken: io.readToken },
        );
    }
}

/** project.js 実関数を束ねた I/O オブジェクトを返す（deps 差し替えがあれば優先） */
async function projectionIo(deps = {}) {
    return {
        token: deps.token || await project.botToken(),
        readToken: deps.readToken || deps.token || await project.readToken(),
        findPrForIssue: deps.findPrForIssue || project.findPrForIssue,
        getPrInfo: deps.getPrInfo || project.getPrInfo,
        getIssueLabels: deps.getIssueLabels || project.getIssueLabels,
        editLabels: deps.editLabels || project.editLabels,
        setPrDraft: deps.setPrDraft || project.setPrDraft,
        upsertStickyComment: deps.upsertStickyComment || project.upsertStickyComment,
        upsertMarkedComment: deps.upsertMarkedComment || project.upsertMarkedComment,
    };
}

/**
 * per-tick の面投影: PR を持ちうる item の面を Project 状態へ揃える（contract §7）。
 * 実行中の item は live phase が所有するので触らない。1 件の失敗は他を止めない。
 * deps.force を渡すと全件 force 同期（通常は per-tick=非 force）。
 */
async function applyPrProjection(items, cfg, state, log, deps = {}) {
    const io = await projectionIo(deps);
    const opts = { force: Boolean(deps.force) };
    for (const item of selectPrSyncCandidates(items)) {
        if (state.running.has(item.issue)) continue; // live phase が所有中は触らない
        try {
            // モニターで外した 🙋 を、古い item から付け直さない（hitlLabelAction の monitorReleased）
            const monitorReleased = Boolean(state.monitorReleases && state.monitorReleases[item.issue]);
            await syncFacesForItem(item, io, cfg, log, { ...opts, monitorReleased });
        } catch (e) {
            log(`#${item.issue}: pr projection failed: ${e.message}`);
        }
    }
}

/**
 * フェーズ適用後・merge 前進後の権威的な面同期（force）。結果の意図を item に反映してから
 * 投影する。PR が無ければ Issue ラベルのみ。失敗は warn に留める（Project 反映は別途済み）。合わせられたら true。
 */
async function syncFacesAfterIntents(item, intents, cfg, log) {
    try {
        const projected = applyIntentsToItem(item, intents);
        await syncFacesForItem(projected, await projectionIo(), cfg, log, { force: true });
        return true;
    } catch (e) {
        log(`#${item.issue}: face sync failed: ${e.message}`);
        return false;
    }
}

/**
 * 1 ポーリングサイクル。
 * @returns {{paused: boolean, picked: number[]}} このサイクルの要約
 *   - paused: pause 中で早期 return した（no-op）か
 *   - picked: このサイクルで dispatch を起動した issue 番号（並行上限内の actionable）
 */
async function tick(cfg, state, log, deps = {}) {
    // tick の中の gh の記録は、呼び出し元が `tick:<関数>` になる（#2697）
    return apiLedgerIo.withApiScope('tick', () => tickInScope(cfg, state, log, deps));
}

async function tickInScope(cfg, state, log, deps) {
    // Claude 使用率はローカルの小さな JSON（API 予算を消費しない）。毎 tick 読み直して
    // モニタが worker 完了を待たずライブ追従できるようにする（#1027）。pause 中も更新する
    // （稼働中 worker があれば statusline が書き続けるため）。rate 状態には依存させない。
    updateClaudeUsage(state, cfg, log);
    // 停止中に人間がマージしたものの片づけは、板の読み直しの側が行う（tidyWhilePaused）
    if (state.paused) {
        // 残りが少ないまま停止すると、板の読み直しも片づけも、再開まで止まったままになる。戻ったかだけを見る（rate_limit は 0 点）
        if (state.ratePlan && state.ratePlan.skipLowPriority) await refreshRateLimits(cfg, state, log, deps.rate);
        return { paused: true, picked: [] };
    }
    // レート残量の監視（rate_limit はレート消費なし）。残量僅少なら低優先処理をスキップする
    await refreshRateLimits(cfg, state, log);
    let items;
    try {
        items = await project.listItems(cfg.owner, cfg.project, await project.readToken());
        // 直後に走る refreshBoard が同じ listItems（~100 GraphQL pt）を撃ち直さず再利用できるよう
        // スナップショットを保存する（#read-GraphQL 予算節約 / shouldReuseItemsCache）。
        state.itemsCache = { items, at: cfg.now() };
    } catch (e) {
        log(`poll error: ${e.message}`);
        return { paused: false, picked: [] };
    }
    const itemsAt = state.itemsCache.at;
    // autopilot-assignee ディレクティブ（#938）: itemOwner/ownsItem が使う前に解決しておく
    // （2人以上 assign の item のみ本文 fetch）。
    items = await populateAssigneeDirectives(items, cfg, state, log);
    // closed 状態の確認は **対象限定のバッチ GraphQL**（非終端 + 🤖 ラベルの item・担当の New Item と、
    // モニターの答えの置き場にあって Project に無い Issue・#3795）。
    // 旧実装のリポジトリ全体 closed 一覧（最大 1000 件 × 毎 tick）は使わない。
    // 拾う判定より先に確かめる（#2540）: 閉じた Issue を stalled 復帰・selectActionable に渡すと、
    // reconcile より先に worker が起き、running に入った item を reconcile が飛ばしてしまう。
    // 返るのは autopilot-after の判定の文脈。stalled の復帰と着手の候補で同じものを使う（#3500）
    const afterCtx = await checkClosedStates(items, cfg, state, log);
    const { closedSet } = afterCtx;
    // 拾う判定に使う item（閉じた Issue を除く）。Close へそろえるのは下の applyClosedReconcile
    const openItems = excludeClosedItems(items, closedSet);
    // 設計中に閉じた EPIC の AI を止めて、知らせる（#6126・#6137・D28）
    designIo.designsClosed(designContext(cfg, state, log), closedSet);
    // ストール復帰（#995）: In Progress + 実作業系 AI Status のまま worker が不在の item を
    // 対応フェーズへ再ディスパッチする（#972 のデッドエンド解消）。dispatch は running を
    // 同期的に set するので、直後の running スナップショットに含まれ selectActionable /
    // detectStuck と二重ディスパッチせず、Blocked より再開を優先できる。
    // autopilot-after を待たせた stalled の item（#3500）。下で ⏳ とモニターの表示に使う
    const stalledWaits = new Map();
    await recoverStalledInFlightWorkers(openItems, cfg, state, log, { afterCtx, waits: stalledWaits })
        .catch((e) => log(`stalled recovery error: ${e.message}`));
    const running = new Set(state.running.keys());
    // モニターの「答えて先へ進める」で daemon が外した 🙋 は、一覧の読み直しが遅れても外れた扱いにする（U1）
    state.monitorReleases = pruneMonitorReleases(state.monitorReleases, items);
    const contexts = withMonitorReleases(
        markAutoMergeContexts(await collectGateContexts(cfg, items, running, state, log), DEFAULT_BASE_BRANCH),
        state.monitorReleases,
    );
    // 協調的チェックポイント（EPIC #906・#912）: Awaiting Continuation の item は continuation
    // ファイル（worktree 内）から元フェーズ・反復回数を読み、phaseForItem が implement 固定
    // フォールバックに頼らず正しいフェーズ（例 address-review）へ再開できるようにする。
    // isGateItem（Review/DoD/Blocked/Discussing）とは対象が重ならないので単純に merge する。
    Object.assign(contexts, await collectContinuationContexts(items, running, log));
    // 候補は上限なしで Board 順に列挙し、autopilot-after の未完了依存を持つ item を
    // スキップしながら空き容量まで拾う（依存でブロックされた分は次点候補が繰り上がる）
    const candidates = selectActionable(openItems, {
        paused: state.paused,
        running,
        limit: Infinity,
        contexts,
        assignee: cfg.assignee,
        statusOrder: cfg.statusOrder,
    });
    // 並列の計画（EPIC #2384）: 上限は settings.scheduler ← CLI --concurrency ← モニターの一時上書き。
    // recoverStalledInFlightWorkers・モニター表示が使う cfg.concurrency も全体の上限にそろえる。
    const limits = currentSchedulerLimits(cfg, state);
    cfg.concurrency = limits.maxTotal;
    // タスクなど Issue のフェーズではない worker も全体の上限に数える（runningWorkersForPlan）
    const capacity = Math.max(0, limits.maxTotal - runningWorkersForPlan(state).length);
    // autopilot-after ゲートで待たされている candidate を記録し、後で ⏳ waiting ラベルを
    // 依存状態へ合わせる（true=依存未完了で待ち / false=解決済み）。examined な candidate のみ。
    const waitingByIssue = new Map();
    // まだ解けていない依存の番号（モニターの「⏳ 先に済ませる Issue（#…）」に出す・#2970）。
    // 空きが無い tick は本文を読まない候補があるので、前の tick の値を引き継いで上書きする。
    // 閉じた・Project から消えた Issue の分は捨てる（覚えを増やし続けない）
    const openIssues = new Set(openItems.map((it) => it.issue));
    const afterWaits = new Map([...(state.waitingOn instanceof Map ? state.waitingOn : [])].filter(([n]) => openIssues.has(n)));
    // after が解けた候補（Project の並び）。優先度で並べ替えてから計画に渡す。
    const eligible = [];
    const directivesByIssue = new Map();
    for (const item of candidates) {
        // 設計中の EPIC は、枠を取らせずに飛ばす（#6126。dispatch でも止める）
        if (designIo.isDesignHeld(state, item, item.phase)) continue;
        const hasWaitLabel = (item.labels || []).includes(WAITING_LABEL);
        // 空きが無い tick は、⏳ を外すための再評価が要る候補だけ本文を読む（API 削減の趣旨を維持）。
        // 空きがあるときは優先度の継承（親）と重さの推定のために全候補を読む（TTL キャッシュつき）。
        if (capacity === 0 && !hasWaitLabel) continue;
        const directives = await getDirectives(cfg, state, item.issue, log);
        // 本文を一度も取れていない item は after を判定できない → この tick は候補から外す（#1309）。
        // ⏳ waiting ラベルの付け外しも判定できないので触らない（waitingByIssue に入れない）。
        if (directivesBlockDispatch(directives)) continue;
        const unresolved = await unresolvedAfterFor(item.issue, directives.after, afterCtx, cfg, log);
        waitingByIssue.set(item.issue, unresolved.length > 0);
        // モニターの「いま」の列と「⏳ 先に済ませる Issue（#…）」に出すため、未完了の先行 Issue を覚える（#2934・#2970）
        afterWaits.set(item.issue, unresolved);
        if (unresolved.length) {
            log(`#${item.issue}: autopilot-after 待ち (未完了: ${unresolved.map((n) => `#${n}`).join(', ')})`);
            continue;
        }
        if (capacity > 0) { eligible.push(item); directivesByIssue.set(item.issue, directives); }
    }
    const picked = planDispatch(eligible, directivesByIssue, items, limits, cfg, state, log);
    // 🙋 の item（ゴーサイン待ち・人間の作業）は候補に入らないが、依存が開いていれば ⏳ を付ける（#2970）。
    // 付けないと、モニターに「人間の番」と出て、人間が依存の済む前に進めてしまう。本文は getDirectives の
    // TTL キャッシュで読む（新しい定期の読み取りを足さない）。🙋 は外さない
    const hitlWaitItems = selectHitlAfterWaitItems(openItems, { running, assignee: cfg.assignee })
        .filter((it) => !waitingByIssue.has(it.issue));
    await collectHitlAfterWaits(hitlWaitItems, afterCtx, waitingByIssue, afterWaits, cfg, state, log);
    // stalled の復帰が autopilot-after で待たせた item（と、依存が解けて起動した item）も ⏳ を合わせる（#3500）
    const stalledWaitItems = openItems.filter((it) => stalledWaits.has(it.issue) && !waitingByIssue.has(it.issue));
    for (const it of stalledWaitItems) {
        const unresolved = stalledWaits.get(it.issue);
        if (!unresolved) continue; // 本文が取れず判定できない item は ⏳ を付け外ししない（#1309）
        waitingByIssue.set(it.issue, unresolved.length > 0);
        afterWaits.set(it.issue, unresolved);
    }
    // どちらにも入らない Status へ人間が動かした item の ⏳ は、ここで外す（#2972）。
    // 外さないと、依存が閉じても GitHub の Issue・Project の view に古い ⏳ が残る
    const staleWaitItems = collectStaleWaits(openItems, candidates.concat(hitlWaitItems, stalledWaitItems),
        { running, assignee: cfg.assignee }, waitingByIssue, afterWaits);
    state.waitingOn = afterWaits;
    // ⏳ waiting ラベルを依存状態へ合わせる（待ち=付与 / 解決=除去）。picked を dispatch する
    // **前**に実行するので、これから着手する item からは ⏳ が外れる（実行中は candidate に
    // 含まれないので二重には触らない）。
    await applyAfterWaitLabels(candidates.concat(hitlWaitItems, stalledWaitItems, staleWaitItems), waitingByIssue, cfg, log);
    for (const item of picked) {
        // fire-and-forget（running で重複防止）
        dispatch(item, cfg, state, log);
    }
    // topic 宛ての PR（Review + 🙋 なし）を CI 通過・コンフリクト無しで自動マージ（#2385）。
    // マージした PR は直後の merge-progression が Close + GitHub の Issue を閉じる。
    // 人間が 🙋 を外した topic 宛ての PR は、直しの回数を数え直す（#2721）。自動マージの直しの判断より先に
    await applyEpicHumanReleases(items, contexts, cfg, log)
        .catch((e) => log(`epic human release error: ${e.message}`));
    const autoMerged = await applyEpicAutoMerge(items, contexts, cfg, state, log, {
        resolveConflict: (it) => dispatchResolveConflict(it, cfg, state, log),
        hasCapacity: conflictCapacity(cfg, state, 'merge'),
        patchBoard: (issue, intents) => patchBoardCache(state, issue, intents),
        syncFaces: (it, intents) => syncFacesAfterIntents(it, intents, cfg, log),
        onDecisions: (epic, count) => recordEpicDecisionCount(state, epic, count),
    }).catch((e) => { log(`epic auto-merge error: ${e.message}`); return []; });
    // 子を topic に入れたら、topic → develop の draft PR を作る・本文を直す（#2473）
    const syncTargets = [];
    await applyEpicTopicPrs((autoMerged || []).filter((d) => d.action === 'merge'), cfg, log, {
        defaultBase: DEFAULT_BASE_BRANCH,
        statuses: Object.fromEntries(items.map((it) => [it.issue, it.status])),
        onFacts: (f) => syncTargets.push(topicSyncTarget(f)),
        onTopicPr: rememberTopicPrOf(state, log),
    }).catch((e) => log(`epic topic PR error: ${e.message}`));
    // topic → develop の PR が develop と競合していたら、develop を topic に取り込む（#2485）
    await applyEpicTopicSync(syncTargets, cfg, state, log, topicSyncDeps(cfg, state, log, items))
        .catch((e) => log(`epic topic sync error: ${e.message}`));
    // タスクの Issue（Kind=Task）: 予定が来たら聞き、ゴーサインが出ていれば実行する（#4644・組みこみも #4646）。
    // Issue の worker を先に計画し、残りの枠（全体・重い・空きメモリ）で始める（planExtraSlots）
    await taskIssuesIo.applyTaskIssues(openItems, cfg, state, log, {
        workerCommand,
        planSlots: (cands) => planExtraSlots(cands, cfg, state),
        checkTrust: (it, capture, onPlan) => checkIssueTrust(it, cfg, state, log, {
            onPlan,
            getIssueAuthorship: async (...args) => capture(await project.getIssueAuthorship(...args)),
        }),
        unresolvedAfter: (issue, body) => unresolvedAfterFor(issue, parseAfterIssues(body), afterCtx, cfg, log),
        enrollFollowUps: (result) => applyFollowUpEnroll(result, { answerStore: state.answerStore }, cfg, log),
    }).catch((e) => log(`task issue error: ${sanitizeForSurface(e.message || String(e), 300)}`));
    // 人間が手動 merge した leaf（と上の自動マージ）を Close へ前進 + GitHub issue も close（#843 Fix A）
    await applyMergeProgression(items, cfg, state, log, { itemsAt });
    // GitHub で closed な issue（EPIC・人手 close 含む）の Project Status を Close へ整合（#843 Fix B）
    await applyClosedReconcile(items, cfg, state, log, { closedSet, itemsAt });
    // 終わった worktree（cwd が消えた・終端 Issue）に残った dev server・ブラウザを止める（#1381・/proc を読むだけ）
    applyLeftoverSweep(items, state, log);
    // 非終端 item に 🤖 autopilot / 🧭 tracking ラベルを担保（問い合わせのラベル限定の前提）
    await applyLabelHealing(items, cfg, state, log);
    // In Progress + AI 作業中のまま止まった item を検知して Blocked へ（#816）
    await detectStuck(items, cfg, state, log);
    // Status=DoD の leaf に headful 検証の引き継ぎコメントを 1 回だけ投稿（#821・冪等）
    await applyDodHandoffs(items, cfg, state, log);
    // PR/Issue の面（ラベル/Draft/sticky）は低優先: レート残量が僅少ならこの tick はスキップ
    if (state.ratePlan && state.ratePlan.skipLowPriority) {
        log(`rate limit low (${state.ratePlan.minAt}=${state.ratePlan.minRemaining}) — PR 投影をスキップ`);
    } else {
        await applyPrProjection(items, cfg, state, log);
        // 終わってから日がたった項目のアーカイブも低い優先（#2706）
        await applyAutoArchive(items, cfg, state, log);
    }
    return { paused: false, picked: picked.map((it) => it.issue) };
}

/**
 * 終わってから日がたった Project の項目をアーカイブする（#2706）。一覧の取得はアーカイブしていない項目を全部読むので、
 * 終わった項目が積もると 1 回の点数が増える。選ぶのは phases.js の `selectArchivableItems`（閉じた時刻は一覧の REST の
 * 値を使い、新しい読み取りはしない）。人間がアーカイブを戻した項目は、しばらく選ばない（`archiveBookkeeping`）。
 * 覚え（アーカイブした・戻された）は daemon のメモリだけに持つ。
 * @param {object[]} items
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {{archiveItem?:Function, token?:string}} [deps]
 * @returns {Promise<number[]>} アーカイブした Issue
 */
async function applyAutoArchive(items, cfg, state, log, deps = {}) {
    const archive = deps.archiveItem || project.archiveItem;
    const now = cfg.now();
    const book = archiveBookkeeping(items, { now, archived: state.archivedItems, skipUntil: state.archiveSkipUntil });
    state.archivedItems = book.archived;
    state.archiveSkipUntil = book.skipUntil;
    for (const issue of book.restored) log(`#${issue}: Project のアーカイブが戻されたので、しばらく自動でアーカイブしない`);
    const targets = selectArchivableItems(items, {
        now,
        afterDays: cfg.archiveAfterDays != null ? cfg.archiveAfterDays : archiveAfterDays(process.env.AUTOPILOT_ARCHIVE_AFTER_DAYS),
        // 設計の途中で閉じられ、作りかけを残している EPIC も外す（#6137）
        running: new Set([...(state.running ? state.running.keys() : []), ...designIo.closedEpics(state)]),
        skipUntil: state.archiveSkipUntil,
    });
    if (!targets.length) return [];
    const token = deps.token || await project.botToken();
    const done = [];
    for (const item of targets) {
        try {
            await archive(cfg.projectId, item.itemId, token);
            state.archivedItems.set(item.issue, Number(new Date(now)));
            done.push(item.issue);
        } catch (e) {
            log(`#${item.issue}: Project のアーカイブに失敗: ${sanitizeForSurface(e.message)}`);
            break; // 上限などで失敗したら、この tick はやめる（次の tick でまた選ぶ）
        }
    }
    if (done.length) log(`閉じてから日がたった ${done.length} 項目を Project でアーカイブした（${done.map((n) => `#${n}`).join(' ')}）`);
    return done;
}

/**
 * 読み取りのトークンが tick の途中で「使い切り」になったら、次の見張りを待たずに計画へ写す（#2690）。
 * 使い切りのあいだは低い優先の処理（PR 面投影・俯瞰ボード）をすぐ止める。
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @returns {Function} project.onReadExhaustion に渡す関数
 */
function readExhaustionHandler(cfg, state, log) {
    return (exhaustion) => {
        state.readExhaustion = exhaustion;
        state.ratePlan = rateLimitPlan(withReadExhaustion(state.rateLimits || {}, exhaustion, nowOf(cfg)), cfg.rateThresholds);
        const notice = readFallbackNotice(exhaustion, nowOf(cfg));
        if (notice) log(`rate limit: ${notice}`);
    };
}

/**
 * Bot / 個人（読み取り）両トークンの rate_limit 残量を取得し、実行計画
 * （{@link rateLimitPlan}）を state に置く。rate_limit エンドポイント自体はレート消費なし。
 * 取得失敗は前回の計画を維持する（保守的に動き続ける）。
 */
async function refreshRateLimits(cfg, state, log, deps = {}) {
    const getRateLimit = deps.getRateLimit || project.getRateLimit;
    try {
        const botTok = deps.token || await project.botToken();
        const readTok = deps.readToken || await project.readToken();
        const limits = { bot: await getRateLimit(botTok) };
        if (readTok !== botTok) limits.read = await getRateLimit(readTok);
        state.rateLimits = limits;
        const prev = state.ratePlan || {};
        // rate_limit の口の答えより、実際の応答で分かった「使い切り」を優先する（#2690）
        const exhaustion = deps.readExhaustion !== undefined ? deps.readExhaustion : project.getReadExhaustion();
        state.readExhaustion = exhaustion;
        state.ratePlan = rateLimitPlan(withReadExhaustion(limits, exhaustion, nowOf(cfg)), cfg.rateThresholds);
        if (state.ratePlan.warn && !prev.warn) {
            log(`rate limit warning: ${state.ratePlan.minAt} remaining=${state.ratePlan.minRemaining}`);
        }
    } catch (e) {
        log(`rate limit check failed: ${e.message}`);
    }
}

// 俯瞰ボードの再取得は専用の短周期タイマーを持たない（旧: 60 秒ごと）。
// listItems は 1 回で ~100 GraphQL ポイント消費する重い問い合わせで、60 秒間隔だと
// 60 回/h × 100 = 6000 pt/h となり read トークンの GraphQL 予算 5000/h を単独で超過する
// （実測で read/graphql が数十分で枯渇 → skipLowPriority が発動しボードが stale 化していた）。
// そこで board 更新は **poll/tick の直後**（= interval ごと）と、モニタの「🔄 更新」ボタン
// （POST /refresh）による **オンデマンド** のみに限定し、見たいときだけ消費する。

/**
 * daemon がローカルで把握した intents を board キャッシュ（`state.board.items`）へ反映する（#888）。
 * worker 結果や merge 進行・closed 整合など Project を書き換えた局面で、**同じ intents** を
 * `applyIntentsToItem` で当該 issue のキャッシュ item にも適用する。これにより AI Status
 * （例 Implementing → Self-Reviewing）や Status が **refreshBoard を待たず** 次の poll（5 秒）で
 * monitor に live 反映される。**GraphQL / gh を一切呼ばない**（in-memory の更新のみ）。
 * キャッシュ未在（refreshBoard 前）や当該 issue がまだ無い場合はスキップする（次の refreshBoard で入る）。
 * @param {object} state daemon の可変状態（`state.board.items` を持ちうる）
 * @param {number} issue 対象 issue 番号
 * @param {Array<{field: string, value: string|null}>} intents applyResult 等が返した intents
 * @returns {boolean} キャッシュにパッチしたら true、スキップなら false
 */
function patchBoardCache(state, issue, intents) {
    if (!state || !state.board || !Array.isArray(state.board.items)) return false;
    if (!Array.isArray(intents) || !intents.length) return false;
    const idx = state.board.items.findIndex((it) => it && it.issue === issue);
    if (idx < 0) return false;
    // applyIntentsToItem はコピーを返す純粋関数 → 配列の参照を差し替える（元 item は破壊しない）
    state.board.items[idx] = applyIntentsToItem(state.board.items[idx], intents);
    return true;
}

/**
 * 分解が作った子の数を、板のキャッシュに写す（#6071）。次の読み直しまで子が 0 件のままだと、分解したばかりの EPIC が
 * 「子が 0 件なので AI が先へ進めない」と人間の番に出てしまう。もう子があるものは、読み直しに任せる。
 * @param {object} state
 * @param {number} issue
 * @param {number[]} [created] 結果の createdSubIssues
 */
function patchBoardKids(state, issue, created) {
    const it = state && state.board && (state.board.items || []).find((x) => x && x.issue === issue);
    if (!it || !Array.isArray(created) || !created.length || (it.subIssues && it.subIssues.total > 0)) return;
    it.subIssues = { total: created.length, completed: 0, percent: 0 };
}

/**
 * 💤 later の付け外し結果を board / items キャッシュの labels に反映する（#1190）。
 * ボード再取得（GraphQL）は撃たず in-memory のみ。items キャッシュも書き換えるのは、直後の
 * refreshBoard が古いスナップショットを再利用（shouldReuseItemsCache）して行を戻さないため。
 * @param {object} state
 * @param {number} issue
 * @param {boolean} later
 */
function patchLaterCache(state, issue, later) {
    const patch = (arr, withFlag) => {
        if (!Array.isArray(arr)) return;
        const idx = arr.findIndex((it) => it && it.issue === issue);
        if (idx < 0) return;
        const labels = withLaterLabel(arr[idx].labels, later);
        arr[idx] = withFlag ? { ...arr[idx], labels, later } : { ...arr[idx], labels };
    };
    if (state.board) patch(state.board.items, true);
    if (state.itemsCache) patch(state.itemsCache.items, false);
}

/**
 * モニターの ▲ / ▼（EPIC #2384）で item の Priority を 1 段動かす（または `priority` を直接設定する）。
 * 今の値は、自分に付いていなければ親（EPIC）から継いだ値・既定（P2）から動かす。EPIC を動かせば、
 * 自分の Priority を持たない sub-issue は継承で一緒に動く。書いたら tick / board のキャッシュにも
 * 反映し、refreshBoard を待たずにモニターへ出す。
 * @param {object} cfg
 * @param {object} state
 * @param {Function} log
 * @param {{issue:number, direction?:('up'|'down'), priority?:string}} req
 * @param {object} [deps] { setPriority }（テスト用）
 * @returns {Promise<{issue:number, priority:string, from:string}>}
 */
async function setItemPriority(cfg, state, log, req, deps = {}) {
    const setPriorityFn = deps.setPriority || project.setPriority;
    const issue = Number(req.issue);
    const pools = [
        (state.itemsCache && state.itemsCache.items) || [],
        (state.board && state.board.items) || [],
    ];
    const found = pools.map((arr) => arr.find((x) => x && x.issue === issue)).find(Boolean);
    if (!found || !found.itemId) throw new Error(`#${issue} は Project のキャッシュにありません（🔄 更新してから）`);
    const priorityByIssue = new Map();
    for (const arr of pools) for (const x of arr) if (x && x.priority) priorityByIssue.set(x.issue, x.priority);
    const cur = scheduler.effectivePriority(issue, { priorityByIssue, parentByIssue: state.parents || new Map() });
    const next = req.priority ? scheduler.normalizePriority(req.priority) : scheduler.shiftPriority(cur.priority, req.direction);
    if (!next) throw new Error(`priority が不正です: ${req.priority}`);
    await setPriorityFn({ projectId: cfg.projectId, fields: cfg.fields }, found.itemId, next);
    for (const arr of pools) for (const x of arr) if (x && x.issue === issue) x.priority = next;
    // ボードのキャッシュの実際に効く値も直す（直さないと、モニターは読み直すまで古い帯と ⋯ の値を出す・#3025）
    priorityByIssue.set(issue, next);
    for (const x of (state.board && state.board.items) || []) {
        if (x && x.effectivePriority) {
            x.effectivePriority = scheduler.effectivePriority(x.issue, { priorityByIssue, parentByIssue: state.parents || new Map() });
        }
    }
    log(`#${issue}: Priority ${cur.priority}${cur.source === 'own' ? '' : `（${cur.source}）`} → ${next}`);
    return { issue, priority: next, from: cur.priority };
}

/**
 * モニターから並列の上限を一時的に変える（EPIC #2384）。再起動で消える（ずっと変えるなら settings.json）。
 * 数でない値は無視し、null を渡したキーは上書きを外す。
 * @param {object} state
 * @param {object} body 例 { maxTotal: 4, maxHeavy: 1 }
 * @returns {object} いまの上書き
 */
function setSchedulerOverrides(state, body) {
    const next = { ...(state.schedulerOverrides || {}) };
    for (const [k, v] of Object.entries(body || {})) {
        if (!(k in scheduler.DEFAULT_SCHEDULER_LIMITS)) continue;
        if (v === null) delete next[k];
        else if (typeof v === 'number' && Number.isFinite(v) && v >= 0) next[k] = v;
    }
    state.schedulerOverrides = next;
    return next;
}

/**
 * `POST /later` の本体: Issue の 💤 later を目的の状態へ揃える（#1190）。
 * - **Issue 単位で直列化**: 同一 Issue の処理が走っている間に来たリクエストは並走させず、
 *   目標状態だけを上書きして（畳み込み）同じ Promise を待たせる。走行中の処理は終わった時点で
 *   目標が変わっていればもう一周する → 連打しても**最後に押した向き**へ収束する。
 * - **差分時のみ書き込み**: 現在のラベルを REST で読み（read トークン）、laterLabelDiff が
 *   空なら書かない。書き込みは Bot トークン（名義が見える操作）。
 * dispatch・ゲート等の autopilot 処理には一切影響しない（一覧分離のためだけのラベル）。
 * @param {object} cfg
 * @param {object} state daemon の可変状態（`laterOps` を持つ）
 * @param {function} log
 * @param {number} issue
 * @param {boolean} later
 * @param {object} [deps] { getIssueLabels, editLabels, token, readToken }（テスト用）
 * @returns {Promise<{issue: number, later: boolean, changed: boolean}>}
 */
function setLaterLabel(cfg, state, log, issue, later, deps = {}) {
    if (!state.laterOps) state.laterOps = new Map();
    const running = state.laterOps.get(issue);
    if (running) {
        running.target = Boolean(later);
        return running.promise;
    }
    const op = { target: Boolean(later) };
    state.laterOps.set(issue, op);
    op.promise = (async () => {
        const getLabels = deps.getIssueLabels || project.getIssueLabels;
        const edit = deps.editLabels || project.editLabels;
        let applied = null;
        let changed = false;
        try {
            while (applied !== op.target) {
                const target = op.target;
                const labels = await getLabels(cfg.repo, issue, deps.readToken || deps.token || await project.readToken());
                const diff = laterLabelDiff(labels, target);
                if (diff.add.length || diff.remove.length) {
                    await edit(cfg.repo, issue, 'issue', diff, deps.token || await project.botToken());
                    changed = true;
                    log(`#${issue}: ${target ? 'added' : 'removed'} later label`);
                }
                applied = target;
                patchLaterCache(state, issue, applied);
            }
            return { issue, later: applied, changed };
        } finally {
            state.laterOps.delete(issue);
        }
    })();
    return op.promise;
}

/**
 * Awaiting Continuation item の continuation ファイル（worktree 内・{@link continuationFilePath}）
 * から残タスク数を読む（#913）。GitHub API は使わずローカルファイルシステムのみを読むので
 * GraphQL / gh のレート消費は無い（{@link collectContinuationContexts} と同じ理由）。
 * worktree/ファイルが無い・解析できない場合は null（board 側は「—」表示にフォールバック）。
 * @param {number} issue
 * @param {function} log
 * @param {object} [deps] { execFileP, existsSync, readFileSync }（テスト用）
 * @returns {Promise<number|null>}
 */
async function readContinuationRemainingCount(issue, log, deps = {}) {
    const exec = deps.execFileP || execFileP;
    try {
        const { stdout } = await exec(WORKTREE_BIN, ['path', String(issue)], { encoding: 'utf8' });
        const parsed = readContinuationFromWorktree(stdout.trim(), issue, deps);
        return parsed && Array.isArray(parsed.remaining) ? parsed.remaining.length : null;
    } catch (e) {
        log(`#${issue}: board continuation lookup failed: ${e.message}`);
        return null;
    }
}

/**
 * 俯瞰ボードのデータを再構築して state.board に置く（Web モニタの `GET /board` が返す）。
 * 表示対象は非終端・非 Icebox かつ「自分が Assignees のいずれか」（selectBoardItems /
 * isAssignee・#938）の item を Board view の見た目順に並べ、sub-issue 進捗と連携 PR 群
 * （state/draft）をバッチ GraphQL で enrich する。共同担当（オーナーでない Assignees）も
 * 表示対象になるが、**この daemon が dispatch するのは自分がオーナーの item だけ**
 * （itemOwner/ownsItem）— 観察対象（他人が駆動する item）の状態は、この daemon 自身の
 * dispatch では更新されず、`refreshBoard` の周期実行（既定 5 分）または「🔄 更新」ボタン
 * （`POST /refresh`）でのみ最新化される（`patchBoardCache` は自 worker 実行分のみの
 * live 反映で、観察対象には効かない）。
 * 非デフォルト base 宛て PR は close リンクに出ないため、PR を持ちうる Status なのに
 * PR が見つからない item は head ブランチ検索で補完する（#831 と同じ理由）。
 * Awaiting Continuation（#906/#912）の item は continuation ファイルの残タスク数も
 * `continuationRemaining` として添える（#913・monitor.js のバッジ表示用）。
 * 再入防止つき（前回の refresh が走っていればスキップ）。読み取り専用（Project は書かない）。
 * ローカルの書き込みは、モニターの答えの置き場から閉じた Issue の項目を消すことだけ（#3786・{@link pruneClosedMonitorAnswers}）。
 */
async function refreshBoard(cfg, state, log, deps = {}) {
    if (state.boardRefreshing) return;
    // レート残量が僅少なら低優先のボード更新はスキップ（前回キャッシュを表示し続ける）
    if (state.ratePlan && state.ratePlan.skipLowPriority) {
        rememberBoardError(cfg, state, 'rate', 'GitHub API の残りが少ない');
        return;
    }
    state.boardRefreshing = true;
    const startedAt = nowOf(cfg);
    try {
        // ボードは読み取り専用。read（個人）トークンの GraphQL 予算に一点集中させないため、
        // 既定で Bot の GraphQL 予算へ振り分ける（project.boardToken / C）。
        const token = deps.token || await project.boardToken();
        const listItems = deps.listItems || project.listItems;
        const getBoardEnrichment = deps.getBoardEnrichment || project.getBoardEnrichment;
        const listHeadPrs = deps.listHeadPrs || project.listHeadPrs;
        // tick が直前に取得した item スナップショットが十分新しければ listItems を撃たず再利用する
        // （B・~100 GraphQL pt/サイクルの重複排除）。POST /refresh は forceFetch で最新を取り直す。
        const maxAgeMs = cfg.itemsCacheMs || Math.floor((cfg.intervalMs || 300_000) / 2);
        let items;
        if (shouldReuseItemsCache({ now: cfg.now(), cache: state.itemsCache, maxAgeMs, forceFetch: deps.forceFetch })) {
            items = state.itemsCache.items;
        } else {
            // モニターの「更新」（forceFetch）は、project.listItems の使い回し（#2705）も越えて取り直す
            items = await listItems(cfg.owner, cfg.project, token, { force: Boolean(deps.forceFetch) });
            state.itemsCache = { items, at: cfg.now() };
        }
        // 閉じた Issue の答え・質問をモニターの答えの置き場から片づける（#3786。起動時の最初の読み直しも通る）
        pruneClosedMonitorAnswers(items, state, log);
        // 先に表示対象へ絞る: selectBoardItems（= isAssignee）はディレクティブ非依存なので、
        // owner 解決の**前**に非終端 &「自分が Assignees のいずれか」だけへ限定できる。これで
        // 終端 Status や他人の multi-assignee item の本文 fetch を避ける（#938・
        // `.claude/rules/autopilot/github-api.md` の「終端 Status を定常問い合わせから除外」）。
        const visible = selectBoardItems(items, cfg.assignee);
        // autopilot-assignee ディレクティブ（#938）: owner 表示の前に、表示対象だけ解決する
        const withDirectives = await populateAssigneeDirectives(visible, cfg, state, log, { ...deps, token });
        const boardItems = orderItemsLikeBoard(withDirectives, cfg.statusOrder);
        let enrichment = {};
        let partial = null;
        const topicPrs = Object.fromEntries(boardItems.map((it) => [it.issue, releaseCheckHttp.topicPrNumber(state, it)]).filter(([, pr]) => pr));
        try {
            // 本文は EPIC（合意の行・#6029）と、人間の作業（予定・#6182）の分だけ頼む
            enrichment = await getBoardEnrichment(cfg.repo, boardItems.map((i) => i.issue), token,
                { bodyOf: boardItems.filter(epicDesignGate.isEpicLike).map((i) => i.issue), planOf: boardItems.filter(isHumanWork).map((i) => i.issue), topicPrs,
                    // 人間の番の PR の CI の様子（#6175）。問い合わせの回数は増えない
                    ciOf: boardItems.filter((i) => wantsCi({ ...i, tracker: isTrackerItem(i) })).map((i) => i.issue) });
        } catch (e) {
            log(`board enrichment failed: ${e.message}`);
            // PR・子の件数・親が消えると、作業机のボタンと並びが変わってしまう。前に読めた値を使う（#6028）
            partial = e;
            // 入れ直したあと、PR を一度も読めていない。マージしたかもしれない行を並べない（#6166・D34）
            if (!state.board) { rememberBoardError(cfg, state, 'partial', e.message); return; }
            for (const x of (state.board && state.board.items) || []) {
                enrichment[x.issue] = { subIssues: x.subIssues, prs: x.prs || [], parent: x.parent || null, agreed: x.agreed, topicPr: x.topicPr || null };
            }
        }
        let unread = 0;
        const stale = new Set(); // PR を読めず、前の様子を使っている行
        const rowBefore = new Map(((state.board && state.board.items) || []).map((x) => [x.issue, x]));
        const enriched = [];
        const titleOf = new Map(items.map((x) => [x.issue, x.title]));
        const boardPriorityByIssue = new Map(items.map((x) => [x.issue, x.priority || null]));
        for (const it of boardItems) {
            const extra = enrichment[it.issue] || { subIssues: { total: 0, completed: 0, percent: 0 }, prs: [] };
            // close リンクに PR が出ない（非デフォルト base 宛て等）item は head ブランチで補完
            const found = await mergedIo.completePrs(cfg, { ...it, hitl: Boolean(it.hitlLabel), tracker: isTrackerItem(it) }, extra.prs, rowBefore.get(it.issue) || null, { listHeadPrs, token, log });
            extra.prs = found.prs;
            if (found.unread && it.hitlLabel) unread++;
            if (found.failed) stale.add(it.issue);
            let continuationRemaining = null;
            if (it.aiStatus === AWAITING_CONTINUATION_STATUS) {
                continuationRemaining = await readContinuationRemainingCount(it.issue, log, deps);
            }
            const url = `https://github.com/${cfg.repo}/issues/${it.issue}`;
            // 人間が何待ちか（#1315）。取得済みの Project 状態・ラベル・PR から作る（追加の read なし）
            const waitReason = humanWaitReason(it);
            enriched.push({
                issue: it.issue,
                // Project の item id（モニターの「AI に任せる」が Status を書くときに使う・#2404）
                itemId: it.itemId || null,
                title: it.title,
                url,
                waitReason,
                waitUrl: humanWaitUrl(waitReason, url, extra.prs, `https://github.com/${cfg.repo}`),
                status: it.status || 'New Item',
                aiStatus: it.aiStatus || null,
                continuationRemaining,
                hitl: Boolean(it.hitlLabel),
                kind: it.kind || null,
                size: it.size || null,
                // 優先度（EPIC #2384）: 自分の値と、親 EPIC から継いだ実際に効く値（モニターの ▲▼ 用）
                priority: it.priority || null,
                effectivePriority: scheduler.effectivePriority(it.issue, {
                    priorityByIssue: boardPriorityByIssue,
                    parentByIssue: state.parents || new Map(),
                }),
                assignees: it.assignees || [],
                tracker: isTrackerItem(it),
                // autopilot-after ゲート待ち（daemon が毎 tick 維持する ⏳ ラベルをそのまま反映）。
                waiting: Array.isArray(it.labels) && it.labels.includes(WAITING_LABEL),
                // まだ済んでいない先行 Issue（tick が autopilot-after から知ったもの。追加の read なし・#2934・#2970）。⏳ の行だけに載せる
                waitingOn: (Array.isArray(it.labels) && it.labels.includes(WAITING_LABEL) && state.waitingOn instanceof Map
                    && state.waitingOn.get(it.issue)) || [],
                // おたがいを待つ輪の中なので待たない相手（#6028）。作業机の「後ろで待っている件数」には数える
                waitingLoop: splitAfterLoop(it.issue, state.afterGraph || new Map()).loop,
                // 人間の作業を、作業机にいつ出すか（Project の「次に見る日」・#6028）
                lookDate: it.lookDate || null,
                // Project の「EPIC なに待ち」。設計を頼む前に、だれが進めているかを知らせる（#6126・D29）
                epicWait: it.epicWait || null,
                // 💤 later（#1190）: モニタの [通常] / [あとでやる] タブ振り分け用。labels も渡し、
                // POST /later の成功時はキャッシュ上の labels を書き換えて追従させる。
                labels: Array.isArray(it.labels) ? it.labels : [],
                later: hasLaterLabel(it),
                owner: itemOwner(it),
                subIssues: extra.subIssues,
                prs: extra.prs,
                // PR を一度も読めていない（#6166・D34）
                ...(found.unread ? { prsUnread: true } : {}),
                // GitHub で閉じているか（停止中の片づけが見る・#6190）
                issueState: extra.issueState || null,
                // EPIC の topic → develop の PR（#6142）。読めなかったときは番号だけ。prs に混ぜると、PR を見てボタンや段を決める所の判断が変わる
                topicPr: releaseCheckHttp.topicPrRow(topicPrs[it.issue], extra.topicPr),
                // EPIC ごとにまとめる材料（#2388）。priority は #2386 が Project の Priority を載せる
                // 親の題名は、外の人のものを隠したあとの一覧から取る（#6032）
                // epic は、親が EPIC か（#6149）。分からなければ載せない
                parent: extra.parent ? { ...mergedIo.parentWithKind(state, extra.parent, items), title: titleOf.get(extra.parent.number) || '' } : null,
                // 本文に合意の行があるか（EPIC だけ。読めていなければ null・#6029）
                agreed: extra.agreed == null ? null : extra.agreed,
                // リリース確認（#2430）のプレビュー。段の結果か「確認の結果を書く」で知ったものだけ（定期では取らない）
                previewUrl: (state.releasePreviews && state.releasePreviews[it.issue]) || null,
                // リリース確認の確認ページ（#2474）。worker が作った artifact の URL（状態ファイルに残す）
                releasePageUrl: releasePageUrl(state.releasePages, it.issue),
                // 全部 OK でマージを待っている EPIC（#2544）。「作業机」の主ボタンを「GitHub で Approve してマージする」にする（#3259）
                releaseMerge: releaseCheckHttp.releaseMergeOf(state, it, extra.releaseComments, log, deps),
                // 人間が渡した答えを AI が読むのを待っている EPIC（#5614）。「作業机」の「AI に渡した」に出す
                releaseHandover: releaseCheckHttp.releaseHandoverOf(state, it),
                // topic → develop の PR は merged なのに開いたままの EPIC（#2544 の予備の口）。主ボタンを「EPIC を閉じる」にする
                epicCloseOffer: releaseCheckHttp.epicCloseOfferOf(state, it),
            });
            // AI が確かめ中・直し中・設計の相談の答え待ち などの印（#6030）
            epicTurnHttp.attachTurn(enriched[enriched.length - 1], extra.turn, cfg, state,
                partial && state.board ? state.board.items.find((x) => x.issue === it.issue) : null);
            attachReply(enriched[enriched.length - 1], extra.releaseComments, cfg, state,
                partial && state.board ? state.board.items.find((x) => x.issue === it.issue) : null);
        }
        mergedIo.attachMerged(enriched, cfg, state, startedAt);
        // 設計がまだの EPIC と、その子（#6029）。ボタンも、受ける口（planDelegate）も、この 1 つの値で決める
        const blocks = epicDesignGate.designBlocks(enriched);
        for (const x of enriched) x.designBlock = blocks[x.issue] || null;
        await hostTurnHttp.attachHosts(enriched, cfg, state, log, { ...deps, token });
        await humanPlanIo.attachPlans(enriched, enrichment, cfg, state, log, { ...deps, token });
        await screenSortIo.attachSorts(enriched, cfg, state, log, { ...deps, token });
        await designOrderIo.refreshDesignOrder(cfg, state, log, { ...deps, token });
        await attachHitlAnswered(enriched, cfg, state, log, { ...deps, token });
        mergedIo.attachMerged(enriched, cfg, state, startedAt); // 下の読み取りのあいだに戻ってきた回も拾う
        // CI・ぶつかりの理由と、直しの様子（#6175）。読めずに前の値を使っている行では、記録を進めない
        const careOpts = { items: enriched, env: deps.env, log };
        attachCare(enriched.filter((x) => !partial && !stale.has(x.issue)), state, { ...careOpts, at: startedAt });
        attachCare(enriched.filter((x) => partial || stale.has(x.issue)), state, { ...careOpts, at: null });
        state.board = { updatedAt: cfg.now(), items: enriched };
        designIo.reconcileDesigns(designContext(cfg, state, log));
        state.boardError = null;
        mergedIo.reconcileBoard(cfg, state, log, deps);
        if (partial || unread) rememberBoardError(cfg, state, 'partial', partial ? partial.message : `${unread} 件の PR を読めていません`);
    } catch (e) {
        log(`board refresh failed: ${e.message}`);
        rememberBoardError(cfg, state, 'github', e.message);
    } finally {
        state.boardRefreshing = false;
    }
}

/**
 * ボードを読めなかったことを覚える（#6028）。モニターは前の中身を残し、いつの時点かを見出しに出す。次に読めたら消える。
 * @param {object} cfg { now }
 * @param {object} state
 * @param {'github'|'rate'|'partial'} kind 読めなかった / 残りが少なくて読まなかった / PR と子の件数だけ読めなかった
 * @param {string} message
 */
function rememberBoardError(cfg, state, kind, message) {
    state.boardError = { at: nowOf(cfg), kind, message: sanitizeForSurface(String(message || ''), 300) };
}

/**
 * モニターの答えの置き場から、Project の Status が終端の Issue と、Project に無く GitHub で閉じた Issue の項目を消す
 * （#3786・#3795）。closedSet を持つのは tick だけ（{@link checkClosedStates}）で、ボードの読み直しは Status だけで決める。
 * 判定は phases.js の selectClosedAnswerIssues。worker が実行中の Issue は触らない。
 * @param {object[]} items listItems の結果
 * @param {object} state { answerStore, running }
 * @param {Function} log
 * @param {Set<number>} [closedSet] GitHub で閉じていると分かった番号
 * @returns {number[]} 消した Issue の番号
 */
function pruneClosedMonitorAnswers(items, state, log, closedSet) {
    const store = state && state.answerStore;
    if (!store || typeof store.prune !== 'function') return [];
    const running = state.running || new Map();
    const targets = selectClosedAnswerIssues(store.issues(), items, closedSet).filter((n) => !running.has(n));
    const removed = store.prune(targets);
    if (removed.length) log(`monitor answers: pruned closed issues ${removed.map((n) => `#${n}`).join(', ')}`);
    return removed;
}

/**
 * 分解済み EPIC（トラッカー）Issue に sub-issue 進捗 + Close 指示の sticky を維持する（#934）。
 * sub-issue 進捗は俯瞰ボードの enrichment（{@link refreshBoard} が既に取得済みの `state.board.items`）
 * をそのまま使うため、追加の GraphQL は発生しない（`.claude/rules/autopilot/github-api.md` 予算規約）。
 * 書き込みは `upsertMarkedComment` の冪等 upsert に委ね、本文が変わらない tick では PATCH しない。
 * 1 件の失敗は他を止めない。deps は injection 可能（テスト用）。
 * @param {object[]} boardItems refreshBoard が構築した board item（tracker/status/subIssues を含む）
 * @param {object} cfg
 * @param {function} log
 * @param {object} [deps] { token, readToken, upsertMarkedComment }
 */
async function applyTrackerStickies(boardItems, cfg, log, deps = {}) {
    const targets = (boardItems || []).filter(needsTrackerSticky);
    if (!targets.length) return;
    const token = deps.token || await project.botToken();
    const readToken = deps.readToken || deps.token || await project.readToken();
    const upsertMarkedComment = deps.upsertMarkedComment || project.upsertMarkedComment;
    for (const item of targets) {
        try {
            await upsertMarkedComment(
                cfg.repo, item.issue, [TRACKER_STICKY_MARKER], renderTrackerSticky(item), token,
                { readToken },
            );
        } catch (e) {
            log(`#${item.issue}: tracker sticky failed: ${e.message}`);
        }
    }
}

/**
 * {@link refreshBoard} 完了後にトラッカー sticky を投影するラッパー。board を更新する呼び出し
 * 箇所はすべてこれに置き換える（refreshBoard 自体は読み取り専用を保つ・単一責務）。
 * refreshBoard がレート僅少で内部スキップした場合は前回キャッシュのままなので、ここでも
 * 同条件で再投影をスキップする（同内容の再チェックで API を無駄遣いしない）。
 * deps は injection 可能（テスト用。refreshBoard と applyTrackerStickies 両方に渡る）。
 */
async function refreshBoardAndProjectTrackers(cfg, state, log, deps = {}) {
    const boardBefore = state.board;
    // ボードの読み直しの gh は、記録のトークンの種類が `board` になる（project.tokenKindOf・#2697）
    await apiLedgerIo.withApiScope('refreshBoard', () => refreshBoard(cfg, state, log, deps));
    if (state.ratePlan && state.ratePlan.skipLowPriority) return;
    await apiLedgerIo.withApiScope('trackerStickies',
        () => applyTrackerStickies(state.board ? state.board.items : [], cfg, log, deps));
    // 子が全部済んだトラッカーをリリース確認に入れる（#2430）。ボードの値だけで決める（追加の read なし）。
    // いま取り直したボードのときだけ見る。refreshBoard が別の再取得の最中で戻ったときの古いボードは、
    // dispatch の意図（NG から子を作って EPIC Decomposed に戻した）だけが当たり、子の数が古いままなので、
    // 作った子が済む前に次の round へ入ってしまう
    if (!state.board || state.board === boardBefore) return;
    asideIo.reconcileAside({ cfg, state, log });
    // 予定の日を「次に見る日」へ写す（#6182）
    await apiLedgerIo.withApiScope('humanPlan', () => humanPlanIo.reconcileLook(cfg, state, log, deps.humanPlan))
        .catch((e) => log(`human plan: ${e.message}`));
    const entered = await releaseCheckHttp.applyReleaseCheckEntries(
        state.board ? state.board.items : [], cfg, state, log, { patchBoardCache, ...(deps.releaseCheck || {}) },
    );
    if (entered.length && !state.paused && !deps.noTickAfterEntry) {
        runTickOnce(cfg, state, log).catch((e) => log(`tick after release check entry error: ${e.message}`));
    }
    // 人間が GitHub で topic → develop の PR をマージした Release Check の EPIC を閉じる（ほかの EPIC は「EPIC を閉じる」を出す・#2544）
    // 認証の失敗による停止では、片づけも進めない（#6190）
    if (mergeTidy.mayTidy(state)) {
        await releaseCheckHttp.applyReleaseMergedEpics(
            state.board ? state.board.items : [], cfg, state, log, { patchBoardCache, enrollFollowUps: delegateHttpContext(cfg, state, log).enrollFollowUps, ...(deps.releaseMerged || {}) },
        ).catch((e) => log(`release merged epics failed: ${e.message}`));
    }
    await apiLedgerIo.withApiScope('tidyWhilePaused', () => tidyWhilePaused(cfg, state, log, deps.tidy))
        .catch((e) => {
            if (isAuthError(e)) recordAuthFailure(state, e, log);
            log(`tidy while paused failed: ${sanitizeForSurface(e.message)}`);
        });
    // 閉じた EPIC の、確認で撮った画面を消す（#6075）
    releaseViewHttp.sweepReleaseShots(cfg, state, log);
    releaseDraftIo.reconcileDrafts({ state, log, now: cfg.now });
    // 人間の確認のあいだに版が変わったら、関わる観点だけを見直してもらう（#6078）
    await apiLedgerIo.withApiScope('watchVersions', () => releaseVersionIo.watchVersions(delegateHttpContext(cfg, state, log), deps.releaseVersions))
        .catch((e) => log(`release versions: ${e.message}`));
    // 小さな PR の人間の番のあいだに、見る点に関わる版が来たら、画面を撮り直す（#6119）
    await apiLedgerIo.withApiScope('watchScreens', () => screenCheckIo.watchScreens(delegateHttpContext(cfg, state, log), deps.screens))
        .catch((e) => log(`screen versions: ${e.message}`));
    // マージを待っているあいだに版が変わったら、関わる観点があれば受け入れ確認に戻す（#6080）
    await apiLedgerIo.withApiScope('watchApprovals', () => releaseApproveIo.watchApprovals(delegateHttpContext(cfg, state, log), deps.releaseApprovals))
        .catch((e) => log(`release approvals: ${e.message}`));
    // マージしたものが本番に出たかを追う（#6031）。EPIC を閉じたあとに見るので、閉じたばかりのものも載る
    await apiLedgerIo.withApiScope('trackFinished', () => finishedIo.trackFinished(cfg, state, log, deps.finished))
        .catch((e) => log(`finished: ${e.message}`));
    // リリース確認で待つ EPIC（と子を進めている途中の EPIC）の topic → develop の PR が develop と競合したら、
    // develop を topic に取りこむ。子のマージが起きないので、tick の取りこみの確かめには入らない（#3341）。
    // 取りこみは worker を起こすので、一時停止中は始めない
    if (!state.paused) {
        const boardItems = state.board ? state.board.items : [];
        const directives = state.directives instanceof Map ? state.directives : null;
        const baseOf = (n) => (directives && directives.get(n) ? directives.get(n).base : null);
        await applyEpicTopicConflictWatch(boardItems, cfg, state, log, {
            defaultBase: DEFAULT_BASE_BRANCH,
            topicOf: (epic) => epicTopicBranch(epic, boardItems, baseOf),
            applyTopicSync: (targets) => applyEpicTopicSync(targets, cfg, state, log, topicSyncDeps(cfg, state, log, boardItems)),
            ...(deps.topicConflict || {}),
        }).catch((e) => log(`epic topic conflict watch failed: ${e.message}`));
    }
}

/**
 * 定期（main loop）専用の board 追従（D）。誰もモニタを見ていない間は board の read
 * （listItems/enrichment）を撃たず、トラッカー sticky が古くなり過ぎないアップキープ間隔
 * （{@link BOARD_UPKEEP_MS}）を超えたときだけ 1 度走らせる。判定は純粋関数
 * {@link shouldRefreshBoardPeriodic} に委ね、ここは fire-and-forget の I/O のみ。
 * POST /refresh・POST /tick 直後・起動時はこの関数を通さず常に実行する。
 */
function maybeRefreshBoardPeriodic(cfg, state, log, deps = {}) {
    const run = shouldRefreshBoardPeriodic({
        now: cfg.now(),
        watchedAt: state.boardWatchedAt != null ? state.boardWatchedAt : null,
        lastBoardAt: state.board ? state.board.updatedAt : null,
        watchTtlMs: cfg.boardWatchTtlMs || BOARD_WATCH_TTL_MS,
        upkeepMs: cfg.boardUpkeepMs || BOARD_UPKEEP_MS,
    });
    if (run) refreshBoardAndProjectTrackers(cfg, state, log, deps);
}

/**
 * tick を1回だけ実行する（再入防止つき）。HTTP `POST /tick` と interval ループの両方から使い、
 * 手動 tick と定期 tick が重ならないようにする。実行中（state.ticking）なら tick を呼ばず busy を返す。
 * @param {object} cfg
 * @param {object} state running/paused/ticking を持つ可変状態
 * @param {function} log
 * @param {object} [deps] テスト用に tick を差し替え可能
 * @returns {Promise<object>} `{ran:false, busy:true}`（実行中）または `{ran:true, ...summary, running:number[]}`
 */
async function runTickOnce(cfg, state, log, deps = {}) {
    const tickFn = deps.tick || tick;
    const startDesign = deps.startNextDesign || (() => designIo.startNextDesign(designContext(cfg, state, log)));
    if (state.booting) return { ran: false, booting: true, running: [] };
    if (state.ticking) return { ran: false, busy: true };
    state.ticking = true;
    try {
        startAnswerReads(cfg, state, log);
        startTalkReads(cfg, state, log);
        const summary = await tickFn(cfg, state, log);
        // 頼まれた設計を始める・続ける（#6126）。閉じた EPIC の記録を片づけたあと
        startDesign();
        return { ran: true, ...summary, running: [...state.running.keys()] };
    } catch (e) {
        // tick 途中で bot-token 由来の認証エラー等が飛んでも **プロセスを落とさない**（#949）。
        // 認証系なら checkAuthHealth の onError と同じ経路（auto-pause）へ合流させ、
        // それ以外はサニタイズして log に残し、次 interval で通常継続する（無人運用）。
        if (isAuthError(e)) {
            recordAuthFailure(state, e, log);
            return { ran: false, authPaused: true, running: [...state.running.keys()] };
        }
        log(`tick error（プロセス継続）: ${sanitizeForSurface(`${(e && e.message) || e}`, 300)}`);
        // GitHub が落ちて巡回が失敗しても、頼まれた設計は試す。読めなければ、何を待っているかが画面に残る（#6216）
        try { startDesign(); } catch (err) { log(`design: 始められない: ${sanitizeForSurface(`${(err && err.message) || err}`, 300)}`); }
        return { ran: false, error: true, running: [...state.running.keys()] };
    } finally {
        state.ticking = false;
    }
}

/**
 * モニタ・/status に出す、Bot のトークンが取れないときの手順。起動待ちなら起動まで進む手順を返す。
 * @param {object} state
 * @returns {string|null}
 */
function reauthHintFor(state) {
    const kind = authNoticeKind(state);
    if (kind === 'boot-auth') return BOOT_REAUTH_HINT;
    if (kind === 'auth') return REAUTH_HINT;
    return null;
}

/**
 * `GET /board` のレスポンス（俯瞰ボード・読み取り専用）を組み立てる純粋関数。
 * items は refreshBoard のキャッシュ、running/paused/claudeUsage は live。
 * @param {object} cfg
 * @param {object} state
 * @returns {object}
 */
function boardResponse(cfg, state) {
    designIo.attachDesigns(cfg, state); // 巡回を待たずに、いまの段と番を見せる（#6126）
    return {
        updatedAt: state.board ? state.board.updatedAt : null,
        // ボードを読めなかったとき（#6028）。items は前に読めたもの
        boardError: state.boardError || null,
        // 設計を待つ EPIC の順番（#6029）。{ view, url, numbers, at, error, failedAt }。設定が無ければ null
        designOrder: designOrderIo.designOrderView(cfg, state),
        // 設計中に GitHub で閉じられた EPIC（#6137）。板に出なくなったものも知らせる
        designClosed: designIo.closedDesigns(state),
        paused: state.paused,
        pausedBy: state.pausedBy || (state.paused ? 'human' : null),
        authError: state.authError || null,
        reauthHint: reauthHintFor(state),
        booting: !!state.booting,
        bootWait: state.bootWait || null,
        pausedAt: state.pausedAt || null,
        notice: authNoticeKind(state),
        assignee: cfg.assignee,
        concurrency: cfg.concurrency,
        // モニターの見出しの「更新中…」と「（古い）」の印（#2681）。手元の状態を読むだけ（GitHub に触らない）
        ticking: !!state.ticking,
        boardRefreshing: !!state.boardRefreshing,
        intervalMs: cfg.intervalMs || null,
        running: [...state.running.entries()].map(([issue, v]) => ({
            issue, phase: v.phase, since: v.since,
            weight: (state.devServerIssues && state.devServerIssues.has(issue) && 'heavy')
                || (state.weights && state.weights.get(issue)) || null,
        })),
        // 並列の計画と理由・いまの上限（EPIC #2384）
        schedule: state.schedulePlan || null,
        schedulerLimits: currentSchedulerLimits(cfg, state),
        schedulerOverrides: state.schedulerOverrides || {},
        rate: state.ratePlan || null,
        // 「残API」の窓（#3076）: トークンごとの残り・枠・戻る時刻と、低い優先の確認を休む閾値。
        // 札（rate）と同じく、読み取りの「使い切り」を rate_limit の口の答えより優先する（#2690）
        rateLimits: state.rateLimits ? withReadExhaustion(state.rateLimits, state.readExhaustion, nowOf(cfg)) : null,
        rateThresholds: rateThresholdsOf(cfg.rateThresholds),
        // 「読み取りのトークンを使い切り・HH:MM まで Bot で読んでいます」（#2690）
        readFallback: readFallbackNotice(state.readExhaustion, nowOf(cfg)),
        claudeUsage: state.claudeUsage || null,
        usagePause: state.usagePause || null,
        usageOverrides: state.usageOverrides || {},
        version: state.version || null,
        autopilotUpdate: state.autopilotUpdate || null,
        depsDrift: state.depsDrift || null,
        items: state.board ? state.board.items : [],
        history: state.history || [],
        // マージしたもの。本番へ出るのを待っている・済み（#6031）
        finished: publicFinished(state.finished),
        // 人間のマージを受け取った知らせ（#6166）
        merged: mergedIo.mergedView(cfg, state),
        // マージした・閉じたあとの片づけが、まだ残っているもの（#6190）。stuck は、3 回続けて閉じられなかった
        mergeTidies: mergeTidy.tidyView(state),
        // 作業机の「いまはやらない」に外したものと、いまの用（#6033）
        ...asideIo.asideView(cfg, state),
        // EPIC ごとのまとめと現在地（#2388）
        epicGroups: groupItemsByEpic(state.board ? state.board.items : [], statusMaterialCtx(cfg, state)),
        currentStatus: state.currentStatus || null,
        // モニターで答える質問（答え待ちと、答えて worker を待っているもの）
        monitorQuestions: state.answerStore ? state.answerStore.list() : [],
        // 「作業机」の人間待ち（🙋）と「AI に任せる」が押せるか（#2404）
        humanWait: humanWaitRows(state.board ? state.board.items : [], {
            running: state.running.keys(),
            questionIssues: (state.answerStore ? state.answerStore.list() : []).filter((q) => q.status === 'open').map((q) => q.issue),
        }),
        // モニターの操作の失敗の一覧と、後ろで続けている操作（#2873。daemon のメモリを読むだけ）
        actions: state.actionLog ? state.actionLog.snapshot() : { failures: [], jobs: [] },
    };
}

/**
 * 応答を返したあとに後ろで失敗した操作（fire-and-forget の口）を、失敗の一覧に残す（#2873）。
 * 文は monitor-actions.js が {@link sanitizeForSurface} を通す。
 * @param {object} state
 * @param {object} p { action, issue, status, error }
 */
function recordActionFailure(state, p) {
    if (state && state.actionLog) state.actionLog.recordFailure(p);
}

/**
 * EPIC の「決定待ち」まとめコメントの件数を state に置く（#2385）。statusMaterialCtx の
 * decisionsByEpic（モニターの EPIC の欄・/status.json）が読む。daemon を起動し直すと消え、
 * 次に決定待ちを書いたときに戻る。
 */
function recordEpicDecisionCount(state, epic, count) {
    if (!state || !epic) return;
    if (!state.epicDecisions) state.epicDecisions = {};
    state.epicDecisions[epic] = count;
}

/** EPIC のまとめに渡す live の値（#2388）。決定待ち・止まった worker・dispatch の順は他の担当が state に載せる。 */
function statusMaterialCtx(cfg, state) {
    return {
        running: [...(state.running || new Map()).entries()].map(([issue, v]) => ({ issue, phase: v.phase, since: v.since })),
        history: state.history || [],
        concurrency: cfg.concurrency,
        now: typeof cfg.now === 'function' ? cfg.now() : 0,
        decisionsByEpic: state.epicDecisions || {},
    };
}

/**
 * `GET /status.json`（現在地の材料・#2388）。現在地を作る worker とモニタが読む。
 * @param {object} cfg
 * @param {object} state
 * @returns {object}
 */
function statusMaterialResponse(cfg, state) {
    const ctx = statusMaterialCtx(cfg, state);
    return buildStatusMaterial({
        ...ctx,
        items: state.board ? state.board.items : [],
        boardUpdatedAt: state.board ? state.board.updatedAt : null,
        blocked: state.blockedWorkers || [],
        order: state.priorityOrder || null,
        repo: cfg.repo,
        currentStatus: state.currentStatus || null,
    });
}

/**
 * `GET /status` のレスポンスを組み立てる純粋関数。
 * @param {object} cfg
 * @param {object} state
 * @returns {object}
 */
function statusResponse(cfg, state) {
    return {
        paused: state.paused,
        pausedBy: state.pausedBy || (state.paused ? 'human' : null),
        authError: state.authError || null,
        reauthHint: reauthHintFor(state),
        booting: !!state.booting,
        bootWait: state.bootWait || null,
        pausedAt: state.pausedAt || null,
        notice: authNoticeKind(state),
        assignee: cfg.assignee,
        concurrency: cfg.concurrency,
        rate: state.ratePlan || null,
        rateLimits: state.rateLimits || null,
        readFallback: readFallbackNotice(state.readExhaustion, nowOf(cfg)),
        claudeUsage: state.claudeUsage || null,
        usagePause: state.usagePause || null,
        usageOverrides: state.usageOverrides || {},
        version: state.version || null,
        autopilotUpdate: state.autopilotUpdate || null,
        depsDrift: state.depsDrift || null,
        running: [...state.running.entries()].map(([issue, v]) => ({ issue, phase: v.phase })),
        monitorQuestions: state.answerStore ? state.answerStore.list() : [],
    };
}

/**
 * `POST /answer` に渡す ctx（monitor-answers.js の handleAnswerHttp）。「答えて先へ進める」が通ったら
 * すぐ 1 tick 回して worker を起こす（interval を待たせない。再入は runTickOnce が防ぐ）。
 * @returns {object|null}
 */
function answerHttpContext(cfg, state, log) {
    if (!state.answerStore) return null;
    return {
        store: state.answerStore,
        now: cfg.now,
        onProceed: async (issue, entry, plan) => {
            const r = await monitorAnswers.proceedMonitorAnswer(issue, entry, plan, { cfg, state, log, now: cfg.now });
            if (r.status === 200 && !state.paused) {
                runTickOnce(cfg, state, log).catch((e) => log(`tick after answer error: ${e.message}`));
            }
            return r;
        },
        // おすすめと違う答えを下書きの学びとしてためる（#4512 の 3・4）
        onAnswered: (issue, entry, records) => learnTasks.recordMonitorAnswerDrafts(cfg.repoRoot, issue, entry, records, cfg.now(), log),
    };
}

/** モニターから頼む設計（design-io.js・#6126）に渡す ctx */
function designContext(cfg, state, log) {
    return {
        cfg, state, log,
        deps: {
            workerCommand, pickSlot: (cand) => planExtraSlots([cand], cfg, state).length > 0,
            checkTrust: (item) => apiLedgerIo.withApiScope('design', async () => {
                const trust = await checkIssueTrust(item, cfg, state, log);
                return trust === 'ok' ? checkOutsideText(item, undefined, cfg, state, log) : trust;
            }),
        },
    };
}

/** 渡された確認ページの答えを読み始め、読み終わったら続きを始める（#5614） */
function startAnswerReads(cfg, state, log) {
    releaseAnswerJob.startPendingAnswerReads(cfg, state, log, {
        onDone: () => {
            if (!state.paused) runTickOnce(cfg, state, log).catch((e) => log(`tick after release answer error: ${e.message}`));
        },
    });
}

/** 人間が話したことを、待っているだけ見分け始める。1 つ終わったら次へ（#6130） */
function startTalkReads(cfg, state, log) {
    talkSortJob.startTalkReads(cfg, state, log, { onDone: () => startTalkReads(cfg, state, log) });
}

/**
 * `POST /delegate` に渡す ctx（monitor-answers.js の handleDelegateHttp・#2404）。/answer と同じく、通ったら
 * pause 中でなければすぐ 1 tick 回す（pause 中は 🙋 を外して覚えるだけ。再開後の tick で進む）。
 * @returns {object}
 */
function delegateHttpContext(cfg, state, log) {
    let gate = null;
    return {
        cfg, state, log, now: cfg.now,
        enrollFollowUps: (result) => applyFollowUpEnroll(result, { answerStore: state.answerStore }, cfg, log),
        afterRelease: () => {
            if (state.paused) return;
            startAnswerReads(cfg, state, log);
            runTickOnce(cfg, state, log).catch((e) => log(`tick after delegate error: ${e.message}`));
        },
        fixScreen: (t) => fixScreenPr(t, cfg, state, log),
        // 小さな PR の直しも、コンフリクトの解消と同じ上限・空きメモリで始める（#5086）。数えるのは、始めるときだけ
        canFix: () => { gate = gate || conflictCapacity(cfg, state, 'screen'); return gate(); },
    };
}

/**
 * 人間の番の小さな PR の CI の失敗・コンフリクトを、行を残したまま直す（#6120）。始めるかは screen-fix-io.js の startFix が決める。
 * @param {{issue:number, itemId:string, pr:number, kind:('conflict'|'ci')}} t
 * @returns {Promise<boolean|null>} 直せたか。始められなかった（会話の書き手を確かめられない・ほかの worker が動いている）ときは null
 */
async function fixScreenPr({ issue, itemId, pr, kind }, cfg, state, log, deps = {}) {
    const row = ((state.board && state.board.items) || []).find((x) => x && x.issue === issue);
    if (!row || isHostOnlyItem(row)) return false;
    if (kind === 'conflict') {
        const from = cfg.now();
        await (deps.dispatch || dispatch)({ issue, phase: 'resolve-conflict', itemId, pr }, cfg, state, log);
        const run = (state.history || []).find((h) => h.issue === issue && h.phase === 'resolve-conflict' && h.startedAt >= from);
        // 始められなかったもの・認証の失敗で切れたものは、直せなかったことにしない（D69）
        if (run && (run.outcome === 'skipped' || (run.outcome === 'exception' && isAuthError(run.note)))) return null;
        return Boolean(run && run.outcome === 'done');
    }
    // 書き手を確かめているあいだに、同じ worktree で address-review などが始まらないよう、先に作業中にする
    if (state.running.has(issue)) return null;
    const held = { phase: 'resolve-conflict', session: `autopilot-resolve-conflict-${issue}`, since: cfg.now() };
    state.running.set(issue, held);
    try {
        const outside = await (deps.checkOutsideText || checkOutsideText)({ ...row, itemId }, pr, cfg, state, log);
        if (outside !== 'ok') return outside === 'block' ? false : null;
        return await (deps.runCiFix || runCiFix)({ issue, pr }, cfg, state, log, {
            ensureWorktree, execFileP, botGitBin: BOT_GIT_BIN, deliverCiFailures: project.deliverCiFailures, runConflictResolver, postIssueComment: project.postIssueComment,
            readToken: project.readToken, botToken: project.botToken, stopLeftovers: () => stopWorktreeLeftovers({ issues: [issue], runningIssues: [...state.running.keys()] }, log),
        });
    } finally {
        // runCiFix は自分の印に替えて、自分で外す。そのあとに始まったほかの worker の印を外さない
        if (state.running.get(issue) === held) {
            forgetConflictStop(state, issue);
            state.running.delete(issue);
        }
    }
}

/**
 * HTTP 制御サーバ（pause/resume/stop/inject/status）
 * @param {object} cfg 設定
 * @param {object} state 状態
 * @param {Function} log ログ
 * @param {object} [hooks] 待ち受けの結果を受ける
 * @param {Function} [hooks.onListening] listen に成功したとき（合言葉・PID のファイルはここで書く・#2940）
 * @param {Function} [hooks.getIssueMeta] GitHub の読み取りの差し替え（テスト用。hooks.readToken も）
 * @param {Function} [hooks.onListenError] listen に失敗したとき（EADDRINUSE など）。無ければ投げる
 * @returns {http.Server} サーバ
 */
function startHttp(cfg, state, log, hooks = {}) {
    // 書き込みの守り（EPIC #2384 U3）: 合言葉が無い cfg（テスト・別の起動経路）でもここで作り、
    // 守りを外した状態では決して待たない。
    if (!cfg.httpToken) cfg.httpToken = newHttpToken();
    const monitorHtml = monitorHtmlWithToken(cfg.httpToken);
    // HTTP の口から呼ばれた gh の記録は、呼び出し元が `http/<パス>:<関数>` になる（#2697）
    const server = http.createServer((req, res) => apiLedgerIo.withApiScope(
        `http${new URL(req.url, 'http://localhost').pathname}`, () => handleHttpRequest(req, res)));
    function handleHttpRequest(req, res) {
        const url = new URL(req.url, 'http://localhost');
        const send = (code, obj) => {
            res.writeHead(code, { 'content-type': 'application/json' });
            res.end(JSON.stringify(obj));
        };
        // ルーティングの手前の 1 か所で守る。あとから足される POST（ほかのモジュールの口も）に自動でかかる。
        // ポートは実際に待っているもの（cfg.port=0 のテストでも合う）。合言葉はログに出さない。
        const guard = checkHttpRequest({
            method: req.method, headers: req.headers, port: server.address().port,
            token: cfg.httpToken, allowedHosts: cfg.httpAllowedHosts || [],
        });
        if (!guard.ok) {
            log(`http rejected (${guard.reason}): ${req.method} ${url.pathname}`);
            return send(guard.status, { error: `forbidden: ${guard.reason}` });
        }
        // 守りを通った POST の失敗を記録し、`?async=1` の時間のかかる操作は 202 を先に返して後ろで続ける（#2873）
        return monitorActions.trackHttpAction(req, res, url, state.actionLog, routeHttpRequest);
    }
    function routeHttpRequest(req, res, url) {
        const send = (code, obj) => {
            res.writeHead(code, { 'content-type': 'application/json' });
            res.end(JSON.stringify(obj));
        };
        // 止まっている worker の一覧と、人間の答え（#2387。blocked-hub.js）
        if (handleBlockedHttp(req, res, url, state.blockedHub)) return;
        // モニターで質問に答える（POST /answer）。書き込みの受け口はここ 1 か所
        if (monitorAnswers.handleAnswerHttp(req, res, url, answerHttpContext(cfg, state, log))) return;
        // bin/autopilot-ask が Issue に書いた質問を置き場に載せる（POST /questions・#2565）
        if (monitorAnswers.handleQuestionsHttp(req, res, url, state.answerStore ? { store: state.answerStore, state, log } : null)) return;
        // モニターの「AI に任せる」（POST /delegate・#2404）。🙋 を外す流れは /answer と同じ（releaseHumanGate）
        if (monitorAnswers.handleDelegateHttp(req, res, url, delegateHttpContext(cfg, state, log))) return;
        // リリース確認の観点を見せる・結果を受ける（GET /release-check・POST /release-check/review・#2430）
        if (releaseCheckHttp.handleReleaseCheckHttp(req, res, url, delegateHttpContext(cfg, state, log))) return;
        // モニターの中で開く確認の画面と絵（GET /release-check/page・/release-check/shot・#6075）
        if (releaseViewHttp.handleReleaseViewHttp(req, res, url, { cfg, state, log, now: cfg.now })) return;
        // 設計の相談に「答えた」（POST /epic-turn/answered・#6030）
        if (epicTurnHttp.handleEpicTurnHttp(req, res, url, delegateHttpContext(cfg, state, log))) return;
        if (handleScreenViewHttp(req, res, url, delegateHttpContext(cfg, state, log))) return;
        // ホストの手が要る 1 件を読み直す（POST /host-turn/check・#6032）
        if (hostTurnHttp.handleHostTurnHttp(req, res, url, { cfg, state, log })) return;
        // 済みを、人間がモニターの画面で見た（POST /finished/seen・#6031）
        if (finishedIo.handleFinishedHttp(req, res, url, { cfg, state, log })) return;
        // GitHub の画面から戻ったときに、次の 1 件の PR だけを読み直す（POST /desk/reread・#6166）
        if (mergedIo.handleMergedHttp(req, res, url, { cfg, state, log })) return;
        // 作業机の「いまはやらない」（POST /aside・#6033）
        if (asideIo.handleAsideHttp(req, res, url, { cfg, state, log })) return;
        // 人間の作業の予定: 済み・AI の案（POST /human-plan/*・#6182）
        if (humanPlanIo.handleHumanPlanHttp(req, res, url, { cfg, state, log })) return;
        // 人間が話したこと（GET・POST /talks*・#6130）
        if (talkIo.handleTalkHttp(req, res, url, { cfg, state, log, onChange: () => startTalkReads(cfg, state, log), onMade: () => delegateHttpContext(cfg, state, log).afterRelease() })) return;
        // 設計の順番の［同期］（POST /design-order/sync・#6124）
        if (designOrderIo.handleDesignOrderHttp(req, res, url, { cfg, state, log })) return;
        // 設計を頼む（POST /design/ask・#6126）
        if (designIo.handleDesignHttp(req, res, url, designContext(cfg, state, log))) return;
        // タスクの下書き（POST /tasks/draft）。作る・ゴーサインを出すのは人間が GitHub で行う（#5042）
        if (taskIssuesIo.handleTaskIssuesHttp(req, res, url, { cfg, state, log })) return;
        // 学び・タスクの口（/learnings*・/tasks*）は learn-tasks.js が受ける
        if (learnTasks.handleLearnTasksHttp(req, res, url, { cfg, state, log, send, capture, deps: { workerCommand } })) return;
        if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
            // 合言葉入りの HTML なのでキャッシュさせない
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
            return res.end(monitorHtml);
        }
        if (req.method === 'GET' && url.pathname === '/log') {
            const issue = Number(url.searchParams.get('issue'));
            const r = state.running.get(issue);
            res.writeHead(r ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' });
            return res.end(r ? capture(r.session) : `#${issue} は実行中ではありません`);
        }
        if (req.method === 'GET' && url.pathname === '/daemon-log') {
            // モニターの下の帯に流す動作ログ（メモリの直近の行だけ・GitHub に触らない・#2668）
            const buf = state.daemonLog || { seq: 0, lines: [] };
            const since = url.searchParams.has('since') ? Number(url.searchParams.get('since')) : NaN;
            return send(200, { seq: buf.seq, lines: daemonLogSince(buf.lines, since) });
        }
        if (req.method === 'GET' && url.pathname === '/api-usage') {
            // GitHub API の使い方の集計（記録のファイルを読むだけ・GitHub に触らない・#2697）
            return send(200, apiLedgerIo.readApiUsage(apiLedgerIo.ledgerPath(project.REPO_ROOT), cfg.now()));
        }
        if (req.method === 'GET' && url.pathname === '/board') {
            // usage をライブ読取（ローカルファイル・API 予算ゼロ）してから返す。monitor の
            // 5 秒 poll でほぼライブ追従させる（worker 完了を待たない）（#1027）。
            updateClaudeUsage(state, cfg, log);
            // 観測時刻を記録する（D）: 誰も見ていない間は定期 refreshBoard を抑制して
            // board の read（listItems/enrichment）を撃たないため（shouldRefreshBoardPeriodic）。
            state.boardWatchedAt = cfg.now();
            // ホストから戻った結果も、巡回を待たずに出す（手元のファイルだけを見る・#6139）
            designIo.collectHosts(designContext(cfg, state, log));
            return send(200, boardResponse(cfg, state));
        }
        if (req.method === 'GET' && url.pathname === '/status') {
            return send(200, statusResponse(cfg, state));
        }
        if (req.method === 'GET' && url.pathname === '/status.json') {
            return send(200, statusMaterialResponse(cfg, state));
        }
        if (req.method === 'POST' && url.pathname === '/current-status') {
            // 「現在地を作る」（#2388）。人間が押したときだけ worker を 1 つ起動する（並行上限の外・Status は動かさない）
            // 「いまはできない」の断りは notNow を付ける（失敗の一覧に載せない・monitor-actions.js の isNotNowRefusal・#3026）
            if (state.currentStatusJob) return send(409, { error: 'already running', currentStatus: state.currentStatus, notNow: true });
            currentStatusJob.runCurrentStatusJob(cfg, state, log, { material: () => statusMaterialResponse(cfg, state) })
                .catch((e) => {
                    log(`current-status error: ${e.message}`);
                    recordActionFailure(state, { action: 'current-status', status: 500, error: e.message });
                });
            return send(202, { started: true, currentStatus: state.currentStatus });
        }
        // 起動待ちでも、人間の pause を外す /resume だけは通す（引き継いだ pause を外せるように・#2384）
        if (req.method === 'POST' && state.booting && BOOT_BLOCKED_PATHS.has(url.pathname)
            && !(url.pathname === '/resume' && state.pausedBy === 'human')) {
            // 起動待ち（#1510）: Project 情報がまだ無いので、Bot のトークンが取れるまで断る。
            return send(503, {
                booting: true,
                notNow: true, // 待てば通る（#3026）
                error: state.authError ? 'waiting for the bot token' : 'starting: loading project info',
            });
        }
        if (req.method === 'POST' && url.pathname === '/tick') {
            // 即時 tick: interval を待たずに 1 サイクル実行する（Web モニタの「今すぐ確認」）。
            // 再入防止つき。実行中なら 409 busy。pause 中は tick が早期 return し no-op（paused:true で返る）。
            runTickOnce(cfg, state, log)
                .then((result) => {
                    if (result.busy) return send(409, { ran: false, busy: true, error: 'tick already running', notNow: true });
                    send(200, result);
                    refreshBoardAndProjectTrackers(cfg, state, log); // 手動 tick 後もボードを追従（fire-and-forget）
                })
                .catch((e) => { log(`tick error: ${e.message}`); send(500, { error: e.message }); });
            return;
        }
        if (req.method === 'POST' && (url.pathname === '/failures/dismiss' || url.pathname === '/failures/clear')) {
            // 失敗の一覧の「片づける」（body: { id }）と「すべて片づける」（#2875）。daemon のメモリと置き場だけを変え、
            // GitHub には触らない。無い id は別のタブで片づけ済みとみなして 200（何度押しても同じ結果）。
            let raw = '';
            req.on('data', (c) => { raw += c; if (raw.length > 10_000) req.destroy(); });
            req.on('end', () => {
                if (!state.actionLog) return send(200, { dismissed: 0 });
                if (url.pathname === '/failures/clear') return send(200, { dismissed: state.actionLog.clearFailures() });
                let body;
                try { body = JSON.parse(raw || '{}'); } catch (e) { return send(400, { error: 'invalid json' }); }
                if (typeof body.id !== 'string' || !body.id || body.id.length > 100) return send(400, { error: 'id (string) required' });
                return send(200, { dismissed: state.actionLog.dismissFailure(body.id) ? 1 : 0 });
            });
            return;
        }
        if (req.method === 'POST' && url.pathname === '/pause') {
            state.paused = true; state.pausedBy = 'human'; log('paused');
            persistHumanPause(cfg, state, log); // 再起動をまたいで残す（#2384）
            return send(200, { paused: true, pausedBy: 'human' });
        }
        if (req.method === 'POST' && url.pathname === '/resume') {
            // usage の auto-pause 中は /resume で解除しない（次の再評価で即また pause される上、
            // 使用量が上限に近いことを見落とさせない）。強制再開（2 段階確認）へ誘導する（#1193）。
            if (state.pausedBy === 'usage') {
                return send(409, { paused: true, pausedBy: 'usage', forceResumeRequired: true,
                    error: 'usage auto-pause: use POST /force-resume' });
            }
            state.paused = false; state.pausedBy = null; state.authError = null; log('resumed');
            persistHumanPause(cfg, state, log);
            return send(200, { paused: false });
        }
        if (req.method === 'POST' && url.pathname === '/force-resume') {
            // 使用量が上限に近いことを承知で続ける（#1193）。超過中の枠は次のリセットまで自動 pause しない。
            updateClaudeUsage(state, cfg, log);
            return send(200, forceResumeUsage(state, cfg, log));
        }
        if (req.method === 'POST' && url.pathname === '/refresh') {
            // usage はローカルファイル読取（API 予算を消費しない）ので、レート状態に関わらず
            // まず更新する。「🔄 更新」ボタンで使用量も更新される（#1027・skipLowPriority 非適用）。
            updateClaudeUsage(state, cfg, log);
            // 俯瞰ボードを即時再取得する（モニタの「🔄 更新」ボタン）。board は専用タイマーを
            // 持たず poll/tick 後にのみ更新するため、ユーザーが見たいときはここで消費する。
            // listItems は ~100 GraphQL ポイントと重いので、オンデマンドに限定して節約する。
            if (state.ratePlan && state.ratePlan.skipLowPriority) {
                // レート残量が僅少なら refreshBoard は内部で no-op になる。正直にスキップを返す。
                return send(200, { refreshed: false, skipped: 'rate-limited', minRemaining: state.ratePlan.minRemaining });
            }
            // 「🔄 更新」は明示的な最新要求なので forceFetch=true で listItems を取り直す（B の
            // キャッシュ再利用をバイパス）。観測扱いにして直後の定期サイクルも追従させる（D）。
            state.boardWatchedAt = cfg.now();
            refreshBoardAndProjectTrackers(cfg, state, log, { forceFetch: true })
                .then(() => send(200, { refreshed: true, updatedAt: state.board ? state.board.updatedAt : null }))
                .catch((e) => { log(`refresh error: ${e.message}`); send(500, { error: e.message }); });
            return;
        }
        if (req.method === 'POST' && url.pathname === '/later') {
            // 「💤 あとで / ↩ 今やる」（#1190）。body: { issue, later: boolean }。
            // Issue 単位で直列化・畳み込み、差分時のみ書き込み（setLaterLabel）。
            let raw = '';
            req.on('data', (c) => { raw += c; if (raw.length > 10_000) req.destroy(); });
            req.on('end', () => {
                let body;
                try { body = JSON.parse(raw || '{}'); } catch (e) { return send(400, { error: 'invalid json' }); }
                const issue = Number(body.issue);
                if (!Number.isInteger(issue) || issue <= 0 || typeof body.later !== 'boolean') {
                    return send(400, { error: 'issue (number) and later (boolean) required' });
                }
                setLaterLabel(cfg, state, log, issue, body.later)
                    .then((r) => send(200, r))
                    .catch((e) => {
                        const msg = sanitizeForSurface(e.message);
                        log(`#${issue}: later error: ${msg}`);
                        send(500, { error: msg });
                    });
            });
            return;
        }
        if (req.method === 'POST' && (url.pathname === '/priority' || url.pathname === '/scheduler')) {
            // 優先度の ▲▼（body: { issue, direction: 'up'|'down' } か { issue, priority: 'P1' }）と、
            // 並列の上限の一時変更（body: { maxTotal, maxHeavy, ... }）（EPIC #2384）
            let raw = '';
            req.on('data', (c) => { raw += c; if (raw.length > 10_000) req.destroy(); });
            req.on('end', () => {
                let body;
                try { body = JSON.parse(raw || '{}'); } catch (e) { return send(400, { error: 'invalid json' }); }
                if (url.pathname === '/scheduler') {
                    const overrides = setSchedulerOverrides(state, body);
                    log(`scheduler overrides: ${JSON.stringify(overrides)}`);
                    return send(200, { overrides, limits: currentSchedulerLimits(cfg, state) });
                }
                const issue = Number(body.issue);
                if (!Number.isInteger(issue) || issue <= 0 || !(body.priority || ['up', 'down'].includes(body.direction))) {
                    return send(400, { error: 'issue and direction (up|down) or priority required' });
                }
                setItemPriority(cfg, state, log, body)
                    .then((r) => send(200, r))
                    .catch((e) => {
                        const msg = sanitizeForSurface(e.message);
                        log(`#${issue}: priority error: ${msg}`);
                        send(500, { error: msg });
                    });
            });
            return;
        }
        if (req.method === 'POST' && url.pathname === '/stop') {
            const issue = Number(url.searchParams.get('issue'));
            const r = state.running.get(issue);
            if (!r) return send(404, { error: 'not running', issue });
            // 止めた印を残す（#3500）。runner はこれを見て restart（attempt 2）せずに終わり、dispatch が
            // Blocked + 🙋 にする。印のあるあいだは stalled の復帰も起動し直さない（pruneStopRequests）。
            // running は dispatch の finally が消す（ここで消すと、Blocked にする前の tick が拾いうる）
            // 印を読むのは dispatch の run だけ。割り込みの resolve-conflict（Status を動かさない）には付けない。
            // 付けると読む run が無く、解消のあとに実作業系の AI Status へ戻った item の stalled の復帰を止め続ける。
            // resolve-conflict には別の印（state.conflictStops）を付け、runConflictResolver が読み、
            // 呼び出し側の finally が必ず捨てる（#3506）
            if (r.phase === 'resolve-conflict') {
                if (!(state.conflictStops instanceof Set)) state.conflictStops = new Set();
                state.conflictStops.add(issue);
            } else {
                if (!(state.stopRequests instanceof Set)) state.stopRequests = new Set();
                state.stopRequests.add(issue);
            }
            killSession(r.session);
            log(`force-stopped #${issue}`);
            return send(200, { stopped: issue });
        }
        if (req.method === 'POST' && url.pathname === '/inject') {
            // 割り込み投入: 並行上限を超えてよい
            const issue = Number(url.searchParams.get('issue'));
            const phase = url.searchParams.get('phase');
            if (!issue || !PHASE_BY_COMMAND[phase]) return send(400, { error: 'issue and valid phase required' });
            if (state.running.has(issue)) return send(409, { error: 'already running', issue, notNow: true });
            // Kind=Task はどのフェーズの対象でもない（#4642）。割り込みは phaseForItem を通らないので、ここで断る。
            // tick の一覧を先に見る（俯瞰ボードは、モニターが読まれていないあいだ古いまま・起動の直後は無い）
            const findIn = (list, n) => (Array.isArray(list) ? list.find((x) => x && x.issue === n) : null);
            const findAny = (n) => findIn(state.itemsCache && state.itemsCache.items, n) || findIn(state.board && state.board.items, n);
            const target = findAny(issue);
            if (isTaskItem(target)) return send(409, { error: 'Kind=Task is not handled by issue phases', issue });
            const start = () => {
                dispatch({ issue, phase }, cfg, state, log);
                log(`injected #${issue} (${phase})`);
                return send(202, { injected: issue, phase });
            };
            // 設計がまだの EPIC（と子）を、始める段に割り込ませない（#6029）。板は古いことがあるので、本文を読み直して決める
            if (!epicDesignGate.isDesignStart({ issue, ...target }, phase)) return start();
            const readMeta = async (n) => (hooks.getIssueMeta || project.getIssueMeta)(cfg.repo, n, await (hooks.readToken || project.readToken)());
            (async () => epicDesignGate.freshDesignBlock({ issue, ...target }, await readMeta(issue), { readMeta, known: findAny }))().then((epic) => {
                if (epic) return send(409, { error: `EPIC #${epic} has no agreement line`, code: 'undesigned', issue, message: delegateRefusalMessage('undesigned') });
                // 読んでいるあいだに、ほかの操作が同じ Issue を始めていたら重ねない
                if (state.running.has(issue)) return send(409, { error: 'already running', issue, notNow: true });
                return start();
            }).catch((e) => send(502, { error: sanitizeForSurface(e.message || '', 300), issue }));
            return;
        }
        if (req.method === 'POST' && url.pathname === '/resolve-conflict') {
            // モニタの「解消」ボタン（#1348）。Status と 🙋 は動かさない割り込みなので並行上限の外。
            const issue = Number(url.searchParams.get('issue'));
            if (!issue) return send(400, { error: 'issue required' });
            if (state.running.has(issue)) return send(409, { error: 'already running', issue, notNow: true });
            const it = state.board && Array.isArray(state.board.items) ? state.board.items.find((x) => x && x.issue === issue) : null;
            // EPIC のまとめの PR は板に載らないことがある（本文が Refs）。resolveEpicTopicConflict が PR を探してから決める
            // 小さなタスクの行は、自動の直しと同じ記録を通す（C3・#6175）。CI の失敗も受ける
            const asked = askFix(delegateHttpContext(cfg, state, log), issue);
            if (asked) return send(asked.status, asked.body);
            const noPr = !!it && prConflictState(it.prs) === null;
            if (noPr && !isEpicBoardItem(it)) return send(409, { error: 'no open PR', issue });
            // EPIC の topic → develop の PR は、develop を topic に取り込む PR を作って解く（#2536）。それ以外は従来どおり
            // 取り込みが走っている・取り込む PR を待っているときは、何を待っているかを応答で返す（モニターが見せる・#3308）
            log(`resolve-conflict requested #${issue}`);
            resolveEpicTopicConflict(it, cfg, state, log, { startSync: topicSyncDeps(cfg, state, log, state.board && state.board.items).startSync })
                .then((t) => {
                    if (!t && noPr) return send(409, { error: 'no open PR', issue });
                    if (!t) dispatch({ issue, phase: 'resolve-conflict', itemId: it && it.itemId }, cfg, state, log);
                    send(202, { resolving: issue, ...(t && t.already ? { already: true, message: t.message || '' } : {}) });
                })
                .catch((e) => {
                    log(`#${issue}: resolve-conflict error: ${sanitizeForSurface(e.message || '')}`);
                    recordActionFailure(state, { action: 'resolve-conflict', issue, status: 500, error: e.message });
                    send(202, { resolving: issue });
                });
            return;
        }
        if (req.method === 'POST' && url.pathname === '/shutdown') {
            // 安全停止: pkill -f は自己 kill するため使わず、この HTTP か PID ファイルで止める
            log('shutdown requested');
            send(200, { shutdown: true });
            // 意図的な停止 → EXIT_OK。supervisor は再起動せず停止のままにする（#953）。
            setTimeout(() => process.exit(EXIT_OK), 100);
            return;
        }
        send(404, { error: 'not found' });
    }
    // コンテナの 127.0.0.1 だけで待つ（bin/devc のトンネルはコンテナ内の localhost へつなぐ）。
    // 必要なら cfg.httpHost（env AUTOPILOT_HTTP_HOST）で変える。
    const host = cfg.httpHost || DEFAULT_HTTP_HOST;
    // 待ち受けに失敗したら（同じポートで別の daemon が動いているなど）、合言葉のファイルを書かずに呼び手へ返す（#2940）
    server.once('error', (e) => {
        if (!server.listening && hooks.onListenError) return hooks.onListenError(e);
        throw e;
    });
    server.listen(cfg.port, host, () => {
        log(`control server on ${host}:${server.address().port}`);
        if (hooks.onListening) hooks.onListening(server);
    });
    return server;
}

/**
 * 同じポートで既に待っているものがあるか（2 つ目の daemon を、何も書かずに止めるため・#2940）。
 * EADDRINUSE のときだけ true。ほかの失敗は false にして、本番の listen に判断を任せる。
 * @param {number} port ポート
 * @param {string} host 待ち受けのアドレス
 * @returns {Promise<boolean>} 使われていれば true
 */
function portInUse(port, host) {
    return new Promise((resolve) => {
        const probe = net.createServer();
        probe.once('error', (e) => resolve(e.code === 'EADDRINUSE'));
        probe.listen(port, host, () => probe.close(() => resolve(false)));
    });
}

/**
 * ファイルの中身が自分のもの（合言葉・PID）のときだけ消す。同じポートで起動された 2 つ目の daemon が
 * 終わるときに、動いている daemon のファイルを消さないため（#2940）。
 * @param {string} file 消すファイル
 * @param {string} own 自分が書いた中身（前後の空白は見ない）
 * @returns {boolean} 消したら true
 */
function removeOwnedFile(file, own) {
    let content;
    try { content = fs.readFileSync(file, 'utf8'); } catch { return false; }
    if (content.trim() !== String(own).trim()) return false;
    fs.rmSync(file, { force: true });
    return true;
}

/** 既定の待ち受けアドレス（EPIC #2384 U3） */
const DEFAULT_HTTP_HOST = '127.0.0.1';

/**
 * 起動ごとの合言葉（32 バイトの乱数を 16 進で）。
 * @returns {string} 64 文字の 16 進
 */
function newHttpToken() {
    return crypto.randomBytes(32).toString('hex');
}

/**
 * 合言葉のファイルのパス。CLI（curl）がここから読んで `X-Autopilot-Token` に付ける。
 * ポートごとに分けて、同じコンテナで別のポートの daemon を起こしても混ざらないようにする。
 * @param {number} port daemon のポート
 * @param {string} [dir] 置き場（既定は os.tmpdir()。PID ファイルと同じ）
 * @returns {string} 絶対パス
 */
function httpTokenFilePath(port, dir = os.tmpdir()) {
    return path.join(dir, `autopilot-http-token-${port}`);
}

/**
 * 合言葉を 0600 で書く。前の起動のファイルが残っていても、権限を 0600 に直してから上書きする。
 * @param {string} file 書き先
 * @param {string} token 合言葉
 */
function writeHttpTokenFile(file, token) {
    if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
    fs.writeFileSync(file, `${token}\n`, { mode: 0o600 });
    fs.chmodSync(file, 0o600);
}

/** PID ファイルのパス（停止スクリプトが参照） */
function pidFilePath() {
    return path.join(os.tmpdir(), 'autopilot-daemon.pid');
}

/**
 * Claude 使用率の受け渡しファイル（Issue #879）。worker の status line
 * （usage-statusline.sh）が rate_limits を書き出し、daemon がここから読む。
 * アカウント横断の値なので単一ファイル（どの worker が書いても最新が入ればよい）。
 * @returns {string} 絶対パス
 */
function usageFilePath() {
    return path.join(os.tmpdir(), 'autopilot-claude-usage.json');
}

/** デーモン起動 */
async function main(opts = {}) {
    // 動作ログの直近の行をメモリにも残し、モニターの下の帯に流す（#2668）
    const logHolder = {};
    const log = teeDaemonLog(opts.log || ((m) => process.stderr.write(`[autopilot-daemon] ${m}\n`)), logHolder, () => Date.now());
    // 信用しない書き手のため読まなかったコメントを、daemon のログに 1 行ずつ出す（#2900）
    project.setTrustLog(log);
    // projectId / fields / statusOrder は bot トークンが要るので、モニタを立てた後の
    // bootProjectInfo で入れる（Bot のトークンが取れない起動でもモニタを開けるように・#1510）。
    const cfg = {
        owner: opts.owner || 'smalruby',
        project: opts.project || 4,
        repo: opts.repo || 'smalruby/smalruby3-editor',
        // 全体の上限は settings.scheduler.maxTotal（既定 6）。--concurrency を明示したときだけそれで上書きする
        // （EPIC #2384）。tick ごとに currentSchedulerLimits で決め直す。
        cliConcurrency: opts.concurrency || null,
        concurrency: opts.concurrency || null,
        // 既定 5 分（単位は秒で CLI 指定 → ms）。実運用で 20 秒等の高頻度ポーリングは API を無駄に叩く。
        intervalMs: opts.intervalMs || 300_000,
        port: opts.port || 8787,
        projectId: null,
        fields: null,
        // enroll モデル: 開発者個人の daemon は自分がオーナーの item だけ処理する（未設定=全件）
        assignee: opts.assignee || process.env.AUTOPILOT_ASSIGNEE || null,
        statusOrder: [],
        now: () => Date.now(),
        // 稼働バージョン表示 + 更新検知（#885）: 動作中 checkout と監視ブランチ
        repoRoot: opts.repoRoot || project.REPO_ROOT,
        updateBranch: opts.updateBranch || DEFAULT_BASE_BRANCH,
    };
    // 同じポートで daemon が既に動いていれば、何も書かず・何も止めずに終わる（#2940）。
    // ここより後ろは PID・合言葉のファイルや worker の端末に触るので、先に確かめる。
    cfg.httpHost = opts.httpHost || process.env.AUTOPILOT_HTTP_HOST || DEFAULT_HTTP_HOST;
    if (await portInUse(cfg.port, cfg.httpHost)) {
        log(`port ${cfg.httpHost}:${cfg.port} is already in use (another daemon?). exit without touching its files.`);
        return { alreadyRunning: true };
    }
    // worker 設定（フェーズ別 model/effort・追加許可ディレクトリ）を読み込み、
    // プロンプト一式 + 解決済み設定を tmpdir へスナップショット（ブランチ切り替え非依存・C13）
    cfg.settings = loadSettings({ log });
    cfg.concurrency = currentSchedulerLimits(cfg, null).maxTotal;
    // 1 回の run の上限と checkpoint 信号の時刻（settings.json の watchdog・分単位）
    const runLimits = watchdogFromSettings(cfg.settings.watchdog);
    cfg.watchdog = { tMaxMs: runLimits.tMaxMs, tSoftMs: runLimits.tSoftMs };
    if (!cfg.stuckMs) cfg.stuckMs = runLimits.stuckMs;
    log(`run limits: max ${runLimits.tMaxMs / 60000} min, checkpoint at ${runLimits.tSoftMs / 60000} min`);
    try {
        const snap = snapshotRunAssets({ settings: cfg.settings });
        cfg.snapshotDir = snap.dir;
        cfg.promptDir = snap.promptDir;
        log(`run assets snapshot: ${snap.dir}`);
    } catch (e) {
        log(`snapshot failed (worktree 内プロンプトへフォールバック): ${e.message}`);
        cfg.snapshotDir = null;
        cfg.promptDir = undefined;
    }
    // 状態を読む前に、前の置き場（コンテナの作り直しで消える）の記録を写す
    try {
        const moved = currentStatusJob.migrateStateDir({ env: process.env });
        if (moved.length) log(`state: ${moved.length} 件の記録を ${currentStatusJob.stateDir()} に写した`);
    } catch (e) { log(`state: 前の置き場から写せなかった: ${e.message}`); }
    const state = {
        // booting は最初の Project 情報の取得が終わるまで true（その間の /tick 等を断る・#1510）
        paused: false, pausedBy: null, pausedAt: null, authError: null, booting: true, bootWait: null,
        running: new Map(), ticking: false, claudeUsage: null,
        // issue → この daemon が直前に反映した結果の実作業系 AI Status（受け渡しと stalled の区別・#2582）
        handOffs: new Map(),
        usagePause: null, usageOverrides: {},
        version: null, autopilotUpdate: null, depsDrift: null,
        daemonLog: logHolder.daemonLog,
    };
    // モニターの操作の失敗（#2873。直近の 50 件は再起動しても残し、daemon のログの該当の行を添える・#2875）と、
    // 後ろで続けている操作（メモリだけ）
    state.actionLog = monitorActions.createActionLog({
        now: cfg.now, log,
        logLines: () => (state.daemonLog ? state.daemonLog.lines : []),
        file: path.join(currentStatusJob.stateDir(), 'monitor-action-failures.json'),
    });
    // worker の端末（herdr | tmux）と、blocked で人間を待つ置き場（#2387）。
    // autopilot が止まるときは worker を全部一緒に止める（herdr は session ごと。ゾンビを残さない）。
    configureRunner(cfg.settings, log);
    // モニターで答える質問の置き場（再起動をまたいで残す）と、モニターで外した 🙋 の覚え（メモリだけ）
    state.answerStore = monitorAnswers.createAnswerStore({
        file: path.join(currentStatusJob.stateDir(), 'monitor-answers.json'), now: cfg.now, log,
    });
    state.monitorReleases = {};
    // 読み取りのトークンが上限に当たったら Bot へ切りかえた、を state と見張りの計画へ写す（#2690）
    project.onReadExhaustion(readExhaustionHandler(cfg, state, log));
    state.blockedHub = createBlockedHub({ now: cfg.now, log, file: path.join(os.tmpdir(), 'autopilot-blocked-log.jsonl') });
    // 現在地の artifact の URL・最終更新（#2388）は再起動をまたいで残す
    state.currentStatusState = currentStatusJob.loadCurrentStatusState(cfg);
    state.releasePages = releaseCheckHttp.loadReleasePages();
    state.releaseHandovers = releaseCheckHttp.loadReleaseHandovers();
    state.persistReleaseHandovers = true;
    state.releaseMerges = releaseCheckHttp.loadReleaseMerges();
    state.releasePlans = releaseCheckHttp.loadReleasePlans();
    state.persistReleasePlans = true;
    // daemon が作った topic → develop の PR（子が全部閉じたあとでもマージに気づくため・#3449）
    state.epicTopicPrs = releaseCheckHttp.loadEpicTopicPrs();
    // マージしたものと、人間が済みを見た日（#6031）
    state.finished = finishedIo.loadFinished();
    state.merged = mergedIo.loadMerged();
    // 小さなタスクの PR を、AI が直した回数と版（#6175）
    state.screenFixes = loadFixes();
    state.persistScreenFixes = true;
    // 途中で止まった、マージしたものの片づけ（#6190）
    state.mergeTidy = mergeTidy.loadTidies();
    // 人間が「いまはやらない」に外したもの（#6033）
    state.aside = asideIo.loadAside();
    state.designs = designIo.loadDesigns({ now: cfg.now(), log });
    // 確認の画面の書きかけ（#6076）
    state.releaseDrafts = releaseDraftIo.loadDrafts();
    state.releaseVersions = releaseVersionIo.loadVersions();
    // 人間が話したこと（#6130）。読みかけのものは、次の tick でもう一度読む
    state.talkStore = talkIo.createTalkStore({ log });
    talkSortJob.cleanTalkWork(cfg.repoRoot);
    state.persistReleaseDrafts = true;
    currentStatusJob.refreshCurrentStatusView(state);
    // プロセスレベルの安全網（#949/#953）: fire-and-forget な非同期経路のエラーを捕捉し、
    // 認証系は auto-pause で耐え、未知の非認証エラーは Node 準拠で exit（supervisor が再起動）。
    installProcessSafetyNet(state, log);
    // ゲート watermark を復元する（#1219）。最初の tick より前に行わないと、処理済みの
    // CHANGES_REQUESTED・発言で起動直後にゲートが再解除される。
    // 稼働バージョンを起動時に確定させる（= 動いているコード）。以降 working tree が進んでも
    // この値は動かさない（だからこそ表示 + 更新検知が有用）。#885
    state.version = await readVersion(cfg.repoRoot);
    log(`running version: ${state.version.branch || '?'} @ ${state.version.shortCommit || '?'}`);
    // 更新検知（起動直後に 1 回 + 以降 15 分間隔・unref タイマー）
    startUpdateChecks(cfg, state, log);
    // シグナルによる停止も意図的停止 → EXIT_OK（supervisor は再起動しない・#953）。
    process.on('SIGTERM', () => process.exit(EXIT_OK));
    process.on('SIGINT', () => process.exit(EXIT_OK));
    // 書き込みの守り（EPIC #2384 U3）: 合言葉を作って 0600 のファイルに置く（CLI 用）。中身はログに出さない。
    cfg.httpAllowedHosts = parseAllowedHosts(process.env.AUTOPILOT_HTTP_ALLOWED_HOSTS);
    cfg.httpToken = newHttpToken();
    const tokenFile = httpTokenFilePath(cfg.port);
    // 人間の一時停止を引き継ぐ（crash → supervisor の再起動で解けないように・#2384）。最初の tick より前。
    restoreHumanPause(cfg, state, log);
    // PID と合言葉のファイルは listen に成功してから書き、終わるときは中身が自分のものだけ消す（#2940）。
    // 先に書くと、同じポートで起動された 2 つ目の daemon が、動いている daemon のファイルを上書きして消してしまう。
    await new Promise((resolve) => startHttp(cfg, state, log, {
        onListening: () => {
            // worker を全部止める後始末も、待ち受けに成功してから付ける。listen に失敗した 2 つ目の daemon が
            // 終わるときに、herdr の session ごと動いている daemon の worker を止めないため（#2940）。
            process.on('exit', () => { try { shutdownTerminal(); } catch { /* noop */ } });
            // PID ファイルを書き、安全停止（kill "$(cat <pidfile>)" / POST /shutdown）を可能にする
            try {
                fs.writeFileSync(pidFilePath(), String(process.pid));
                process.on('exit', () => { try { removeOwnedFile(pidFilePath(), process.pid); } catch { /* noop */ } });
            } catch (e) { log(`pid file warn: ${e.message}`); }
            try {
                writeHttpTokenFile(tokenFile, cfg.httpToken);
                process.on('exit', () => { try { removeOwnedFile(tokenFile, cfg.httpToken); } catch { /* noop */ } });
                log(`http token file: ${tokenFile}`);
            } catch (e) { log(`http token file warn: ${e.message}`); }
            resolve();
        },
        onListenError: (e) => {
            // 確かめたあとに別の daemon が先に待ち受けた。ほかの daemon が動いているので、再起動しない（EXIT_OK）
            log(`control server listen failed: ${e.code || e.message}. exit without writing the token file.`);
            process.exit(e.code === 'EADDRINUSE' ? EXIT_OK : EXIT_CRASH);
        },
    }));
    // Bot のトークンが取れなければ、ここで取れるようになるまで待つ（定期の再試行・#1510）
    await bootProjectInfo(cfg, state, log, { once: !!opts.once });
    // 目印を信じる Bot を Bot の設定から決める（#2911。Bot のトークンが取れてから）
    await resolveAutopilotBotIdentity(log);
    log(`daemon up: project #${cfg.project}, assignee ${cfg.assignee || '(all)'}, concurrency ${cfg.concurrency}, interval ${cfg.intervalMs}ms, pid ${process.pid} (${pidFilePath()})`);
    // 俯瞰ボードは起動時に 1 度だけ即時取得する。以降は専用タイマーを持たず、
    // 各 poll/tick の直後（下の refreshBoard）と、モニタの「🔄 更新」ボタン
    // （POST /refresh）によるオンデマンドでのみ更新する（GraphQL 予算の節約）。
    // 初めの板が読めるまでは、マージされた小さな PR の残った言葉を見分けられない（screen-check-io.js の keepWords・#6119）
    state.boardBooting = !opts.once;
    refreshBoardAndProjectTrackers(cfg, state, log).finally(() => { state.boardBooting = false; });
    // 起動時の孤児 worker 自動復帰（#953）: crash → supervisor 再起動で in-memory running を
    // 失っても、in-flight のまま worker 不在の item を検出して対応フェーズへ再ディスパッチする。
    await recoverOrphanedWorkers(cfg, state, log).catch((e) => log(`orphan recovery error: ${e.message}`));
    // 既に子が topic に入っている EPIC の topic → develop の PR をそろえる（#2473・起動時に 1 回・fire-and-forget）。
    // 人間の一時停止中は GitHub に書かない（次の topic へのマージか、再開後の起動でそろう）
    if (!state.paused) {
        const bootSync = [];
        bootEpicTopicPrs(cfg, log, {
            defaultBase: DEFAULT_BASE_BRANCH, onFacts: (f) => bootSync.push(topicSyncTarget(f)), onTopicPr: rememberTopicPrOf(state, log),
        })
            // 起動時に競合を見つけたものは、取り込みの追跡に載せる（次の tick で取り込む・#2485）
            .then(() => applyEpicTopicSync(bootSync, cfg, state, log, topicSyncDeps(cfg, state, log, [])))
            .catch((e) => log(`epic topic PR (boot) error: ${e.message}`));
    }
    /* eslint-disable no-constant-condition */
    while (!opts.once) {
        // 認証ヘルスチェック（失効 → auto-pause / 回復 → auto-resume）を tick の前に行う。
        // auth で pause 中も interval ごとに再試行し、人間が再認証すれば自動で再開する。
        await checkAuthHealth(cfg, state, log);
        // runTickOnce 経由にして、定期 tick と手動 POST /tick が重ならないようにする（再入防止）
        await runTickOnce(cfg, state, log);
        // tick で Project が動いた直後はボードも追従させる（fire-and-forget）。ただし誰も
        // モニタを見ていない間は board の read を撃たない（D・トラッカー維持のアップキープ間隔は除く）。
        maybeRefreshBoardPeriodic(cfg, state, log);
        await sleep(cfg.intervalMs);
    }
    if (opts.once) {
        await checkAuthHealth(cfg, state, log);
        await runTickOnce(cfg, state, log);
        maybeRefreshBoardPeriodic(cfg, state, log);
    }
}

module.exports = {
    currentSchedulerLimits, readResources, conflictCapacity, planDispatch, setItemPriority, setSchedulerOverrides,
    main, tick, runTickOnce, dispatch, checkIssueTrust, checkOutsideText, handOverToHost, checkPendingQuestions, resolveAutopilotBotIdentity, applyMergeProgression, applyClosedReconcile, isIssueClosedAfterRun, triageParentItem, applyPrProjection,
    cleanupIssueWorktree,
    WORKTREE_ROOT, listProcesses, stopWorktreeLeftovers, applyLeftoverSweep,
    applyDodHandoffs, applyAutoArchive, detectStuck, recoverOrphanedWorkers, recoverStalledInFlightWorkers, rememberHandOff,
    markBlocked, epicRestartSteps, failureBlockBody, stoppedBlockBody, errorBlockBody, stuckBlockBody, getDirectives, forgetDirectives, populateAssigneeDirectives,
    applyLabelHealing, applyAfterWaitLabels, collectHitlAfterWaits, collectStaleWaits, checkClosedStates, unresolvedAfterFor,
    applyDecomposeSubIssueSetup,
    applyFollowUpEnroll,
    fastForwardTopicBase,
    resolveDispatchBase,
    isGateItem, collectGateContexts, checkAuthHealth, REAUTH_HINT, BOOT_REAUTH_HINT,
    bootProjectInfo, humanPauseFilePath, persistHumanPause, restoreHumanPause,
    recordAuthFailure, handleProcessError, installProcessSafetyNet,
    refreshBoard, recordHistory, refreshRateLimits, readExhaustionHandler, patchBoardCache, patchBoardKids, patchLaterCache, setLaterLabel,
    applyTrackerStickies, refreshBoardAndProjectTrackers, maybeRefreshBoardPeriodic,
    updateClaudeUsage, applyUsagePause, forceResumeUsage, boardResponse, statusResponse, startHttp,
    httpTokenFilePath, writeHttpTokenFile, removeOwnedFile, portInUse,
    statusMaterialResponse,
    checkForUpdate, startUpdateChecks, checkDepsDrift,
    ensureCheckpointCommit, readContinuationFromWorktree, applyCheckpointHandling,
    collectContinuationContexts, checkpointEscalationBody, trackerCheckpointEscalationBody,
    followBaseBranch,
    abortMerge,
    runConflictResolver,
    readRunResult,
    resolveInline,
    dispatchResolveConflict, fixScreenPr, delegateHttpContext,
};
