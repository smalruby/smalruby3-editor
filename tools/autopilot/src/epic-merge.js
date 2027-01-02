'use strict';
/**
 * epic-merge.js — EPIC 単位の確認（#2385）の daemon 側の実行（I/O のつなぎ）。
 *
 * 判断はすべて epic-flow.js の純粋関数。ここは「選ぶ → 計画 → project.js で実行」の形で、
 * daemon.js からは呼び出しだけにする（daemon.js を同時に触る担当とぶつからないよう、
 * daemon.js の apply* ステップと同じ形の関数をこのファイルに置く）。I/O はすべて deps で
 * 差し替えられる（テストは実 GitHub に触らない）。
 *
 * - {@link applyEpicRunSideEffects}: run の結果の decisions・直しが上限に来たとき（Must が残った・CI が落ちたまま）の止め方を、
 *   EPIC の「決定待ち」まとめコメントと sub-issue のコメントに書く
 * - {@link applyEpicHumanReleases}: 人間が 🙋 を外したら、Must の直しの回数を数え直す印を PR に書く（#2721）
 * - {@link applyEpicAutoMerge}: topic 宛ての PR（Review + 🙋 なし）を、CI 通過・コンフリクト無しで
 *   マージする（Close と Issue を閉じるのは同じ tick の merge-progression）
 * - {@link applyEpicTopicPrs}: 子を topic にマージしたあと、topic → develop の draft PR を作る・本文を直す
 *   （人間が作った PR なら進み具合のコメントを書く・#2473）。起動時は {@link bootEpicTopicPrs}
 * - {@link applyEpicTopicSync}: topic → develop の PR が develop と競合していたら、develop を topic に取り込む
 *   PR を作り（{@link runTopicSync}）、CI のあと topic にマージする（#2485）
 * - {@link applyEpicTopicConflictWatch}: 子のマージが起きない EPIC（リリース確認で待つ・EPIC Decomposed）の
 *   topic → develop の PR を間をあけて読み、競合していたら {@link applyEpicTopicSync} に渡す（#3341）
 */

const project = require('./project');
const {
    EPIC_DECISIONS_MARKER, decisionsFromResult, daemonDecision, findEpicDecisionsComment,
    nextEpicDecisionsBody, renderUnsavedDecisionsComment, mustExhaustedBody, fixExhaustedEscalation, autoMergePlan, selectAutoMergeCandidates, mustFixPlan, isEpicFlowBase,
    selectHumanReleases, fixResetPlan, fixResetRound, renderFixResetComment, roundSinceReset, fixResetRoundFromUnlabels,
} = require('./epic-flow');
const { nextReviewFindingsRound, sanitizeForSurface, escapeMarkers, selectRequestedReviews, unknownAuthorRequestedReviews } = require('./phases');
const { deferredState, isDeferredDecision, applyDeferrals, addToFollowUpEpic } = require('./deferral');
const { countEpicDecisions } = require('./epic-summary');
const {
    EPIC_PR_STATUS_MARKER, epicPrPlan, topicMergeTargets, topicSyncBranch, renderTopicSyncBody, topicSyncPlan, topicConflictButtonPlan,
    MAX_TOPIC_SYNC_FIXES, topicSyncFixMarker, countTopicSyncFixes,
    topicSyncHandoffMarker, hasTopicSyncHandoffComment, shouldPostTopicSyncHandoff,
    epicConflictSyncTarget, isEpicBoardItem, shouldWatchTopicConflicts, selectTopicConflictWatch, topicPrForEpic, topicConflictSyncTarget,
} = require('./epic-pr');

/**
 * EPIC の「決定待ち」まとめコメントに決定待ちを書き足す（書くのは daemon だけ）。
 * 親が無い（EPIC の子でない）ときは何もしない。書けなかったら（長さの上限・GitHub の失敗）、黙って失わないよう、
 * 中身を EPIC の別のコメントに残す（#5335）。
 * @param {number} issue sub-issue の番号
 * @param {object[]} entries 正規化済みの決定待ち
 * @returns {Promise<number|null>} 書いた EPIC の番号
 */
async function appendEpicDecisions(issue, entries, cfg, log, deps = {}) {
    if (!entries || !entries.length) return null;
    const readTok = deps.readToken || await project.readToken();
    const botTok = deps.token || await project.botToken();
    const getParent = deps.getParentIssueNumber || project.getParentIssueNumber;
    const listComments = deps.listIssueComments || project.listIssueComments;
    const upsert = deps.upsertMarkedComment || project.upsertMarkedComment;
    const epic = await getParent(cfg.repo, issue, readTok);
    if (!epic) {
        log(`#${issue}: 親の EPIC が無いので決定待ちは書きません（${entries.length} 件）`);
        return null;
    }
    try {
        const comments = await listComments(cfg.repo, epic, readTok);
        const existing = findEpicDecisionsComment(comments);
        const body = nextEpicDecisionsBody(existing, entries);
        // EPIC の欄（epic-summary.js）の「決定待ち」の数へつなぐ。変わらなくても数は知らせる
        const count = countEpicDecisions(body || (existing && existing.body) || '');
        if (deps.onDecisions) deps.onDecisions(epic, count);
        if (!body) return epic;
        await upsert(cfg.repo, epic, [EPIC_DECISIONS_MARKER], body, botTok, { readToken: readTok });
        log(`#${issue}: EPIC #${epic} の決定待ちに ${entries.length} 件を書きました（全部で ${count} 件）`);
    } catch (e) {
        log(`#${issue}: EPIC #${epic} の決定待ちのまとめコメントに書けない（${sanitizeForSurface(e.message || '')}）→ 別のコメントに ${entries.length} 件を残します`);
        const post = deps.postIssueComment || project.postIssueComment;
        await post(cfg.repo, epic, renderUnsavedDecisionsComment(entries), botTok);
    }
    return epic;
}

/** レビューの相談と見送りを後続の EPIC へ出す（#5391・判断と手順は deferral.js） */
async function deferToFollowUp(item, result, outcome, info, cfg, log, deps) {
    return applyDeferrals(item, result, outcome, info, cfg, log, {
        token: deps.token || await project.botToken(),
        readToken: deps.readToken || await project.readToken(),
        listIssueComments: deps.listIssueComments || project.listIssueComments,
        getParentIssueNumber: deps.getParentIssueNumber || project.getParentIssueNumber,
        createIssue: deps.createIssue || project.createIssue,
        postIssueComment: deps.postIssueComment || project.postIssueComment,
        addToFollowUpEpic: deps.addToFollowUpEpic || addToFollowUpEpic,
        enroll: deps.enroll || (async () => {}),
    });
}

/** PR で、レビューの相談を後続へ回してやり直した回数（#5391）。読めなければ 0 */
async function epicDeferRuns({ epicFlow, phase, pr }, cfg, log, deps = {}) {
    if (!epicFlow || !pr || !['review', 'address-review'].includes(phase)) return 0;
    try {
        const listComments = deps.listIssueComments || project.listIssueComments;
        return deferredState(await listComments(cfg.repo, pr, deps.readToken || await project.readToken())).runs;
    } catch (e) {
        log(`PR #${pr}: 後続へ出した記録の読み取りに失敗: ${sanitizeForSurface(e.message || '')}`);
        return 0;
    }
}

/**
 * run の結果の副作用（EPIC の流れ）。decisions と daemon が作る決定待ち（Must が残った・
 * CI が落ちたまま・想定外の 🙋）を EPIC に書き、直しが上限で止めたときは sub-issue に説明を残す。
 * 失敗しても run の反映は止めない（ログだけ）。
 * @param {object} item
 * @param {object} result 検証済み結果
 * @param {object} outcome epic-flow.js の resolveRunOutcome の結果
 * @param {{pr?: number|null}} info
 */
async function applyEpicRunSideEffects(item, result, outcome, info, cfg, log, deps = {}) {
    try {
        const where = { issue: item.issue, pr: info && info.pr };
        const deferred = info && info.epicFlow ? await deferToFollowUp(item, result, outcome, info, cfg, log, deps) : [];
        // 後続の Issue にしたものは、番号の付いた記録（follow-up）に置きかえる
        const own = deferred.length ? { ...result, decisions: (result.decisions || []).filter((d) => !isDeferredDecision(d)) } : result;
        const entries = [...decisionsFromResult(own, where), ...decisionsFromResult({ decisions: deferred }, where)];
        if (outcome && outcome.escalation) entries.push(daemonDecision(outcome.escalation, where));
        if (outcome && outcome.warnings && outcome.warnings.includes('unexpected-hitl')) {
            entries.push(daemonDecision({ kind: 'unexpected-hitl', reason: sanitizeForSurface(result.reason || result.summary || '', 200) }, where));
        }
        const epic = await appendEpicDecisions(item.issue, entries.filter(Boolean), cfg, log, deps);
        if (outcome && outcome.escalation && outcome.escalation.kind === 'must-exhausted') {
            const post = deps.postIssueComment || project.postIssueComment;
            await post(cfg.repo, item.issue, mustExhaustedBody(outcome.escalation, epic), deps.token || await project.botToken());
        }
    } catch (e) {
        log(`#${item.issue}: EPIC の決定待ちの書き込みに失敗: ${sanitizeForSurface(e.message || '')}`);
    }
}

/**
 * 人間が 🙋 を外した topic 宛ての PR に、Must の直しの回数を数え直す印を書く tick ステップ（#2721）。
 * 直しの上限で止めた sub-issue も、CI のログ待ちなどで止めたものも、人間の答えのあとにもう一度直せるようにする。
 * 選ぶのは epic-flow.js の selectHumanReleases、書くかは fixResetPlan（冪等）。印の round は ctx の
 * `fixBaseRound` にも入れ、同じ tick の {@link applyEpicAutoMerge} がコメントの読み直しを待たずに使う。
 * @param {object[]} items
 * @param {object} contexts issue → gate ctx（markAutoMergeContexts 済み・in place で `fixBaseRound` を足す）
 * @param {object} deps { listIssueComments, postIssueComment, token, readToken }
 * @returns {Promise<Array<{issue:number, pr:number, round:number}>>} 印を書いたもの
 */
async function applyEpicHumanReleases(items, contexts, cfg, log, deps = {}) {
    const targets = selectHumanReleases(items, contexts);
    if (!targets.length) return [];
    const readTok = deps.readToken || await project.readToken();
    const listComments = deps.listIssueComments || project.listIssueComments;
    const post = deps.postIssueComment || project.postIssueComment;
    const done = [];
    for (const item of targets) {
        const ctx = contexts[item.issue];
        try {
            const comments = await listComments(cfg.repo, ctx.pr, readTok);
            const plan = fixResetPlan(comments);
            if (plan.action === 'post') {
                await post(cfg.repo, ctx.pr, renderFixResetComment(plan.round), deps.token || await project.botToken());
                log(`#${item.issue}: 人間が 🙋 を外した → PR #${ctx.pr} の直しの回数を数え直す（round ${plan.round} まで）`);
                done.push({ issue: item.issue, pr: ctx.pr, round: plan.round });
            }
            ctx.fixBaseRound = plan.action === 'post' ? plan.round : fixResetRound(comments);
        } catch (e) {
            log(`#${item.issue}: 直しの回数の数え直しに失敗: ${sanitizeForSurface(e.message || '')}`);
        }
    }
    return done;
}

/**
 * review の run の結果を反映するときの数え直しの印の round（resolveRunOutcome の `fixBaseRound`・#2721）。
 * EPIC の流れの review のときだけ PR のコメントを読む。読めなければ 0（従来どおり全部の round で数える）。
 * @param {{epicFlow: boolean, phase: string, pr: (number|null)}} p
 * @param {object} deps { listIssueComments, readToken }
 * @returns {Promise<number>}
 */
async function epicFixBaseRound({ epicFlow, phase, pr }, cfg, log, deps = {}) {
    if (!epicFlow || phase !== 'review' || !pr) return 0;
    try {
        const listComments = deps.listIssueComments || project.listIssueComments;
        return fixResetRound(await listComments(cfg.repo, pr, deps.readToken || await project.readToken()));
    } catch (e) {
        log(`PR #${pr}: 数え直しの印の読み取りに失敗: ${sanitizeForSurface(e.message || '')}`);
        return 0;
    }
}

/**
 * 🙋 を Issue と PR の両方から外した人間の解除を timeline から見つけ、数え直しの印を書く（#2725）。
 * Review + 🙋 なしは自動マージ待ちのふだんの形なので {@link applyEpicHumanReleases} では見つからない。
 * 読むのは直しの回数が尽きたときだけ（API の予算・{@link applyEpicAutoMerge} から呼ぶ）。判断は epic-flow.js の
 * fixResetRoundFromUnlabels。読めなければ 0（従来どおり止める）。
 * @param {object} item
 * @param {number} pr
 * @param {object[]} comments PR の会話コメント（`createdAt` 付き）
 * @param {object} cfg daemon の設定（`repo`）
 * @param {Function} log
 * @param {object} deps { getHitlUnlabels, postIssueComment, token, readToken }
 * @returns {Promise<number>} 書いた印の round（書かなければ 0）
 */
async function humanUnlabelReset(item, pr, comments, cfg, log, deps = {}) {
    try {
        const getUnlabels = deps.getHitlUnlabels || project.getHitlUnlabels;
        const faces = await getUnlabels(cfg.repo, { issue: item.issue, pr }, deps.readToken || await project.readToken());
        const round = fixResetRoundFromUnlabels(comments, [...((faces && faces.issue) || []), ...((faces && faces.pr) || [])]);
        if (!round) return 0;
        const post = deps.postIssueComment || project.postIssueComment;
        await post(cfg.repo, pr, renderFixResetComment(round), deps.token || await project.botToken());
        log(`#${item.issue}: 人間が 🙋 を両方の面から外していた → PR #${pr} の直しの回数を数え直す（round ${round} まで）`);
        return round;
    } catch (e) {
        log(`#${item.issue}: 🙋 を外した記録の読み取りに失敗: ${sanitizeForSurface(e.message || '')}`);
        return 0;
    }
}

/**
 * topic 宛ての PR を自動でマージする tick ステップ。
 * - `merge` → PR をマージ（同じ tick の merge-progression が Close + Issue を閉じる）
 * - `conflict` → resolve-conflict を起動（空きがあるとき）
 * - `fix`（CI 失敗・Request changes）→ In Progress + Addressing Comments（直しが 3 回を超えたら止める）
 * - `wait` / `skip` → 何もしない
 * @param {object[]} items
 * @param {object} contexts issue → gate ctx（markAutoMergeContexts 済み）
 * @param {object} deps { resolveConflict(item), hasCapacity(), syncFaces(item, intents), patchBoard(issue, intents), ... }
 */
async function applyEpicAutoMerge(items, contexts, cfg, state, log, deps = {}) {
    const running = new Set(state.running ? state.running.keys() : []);
    const candidates = selectAutoMergeCandidates(items, running, contexts);
    if (!candidates.length) return [];
    const readTok = deps.readToken || await project.readToken();
    const botTok = deps.token || await project.botToken();
    const getFacts = deps.getPrMergeFacts || project.getPrMergeFacts;
    const merge = deps.mergePr || project.mergePr;
    const applyIntents = deps.applyIntents || project.applyIntents;
    const findItemId = deps.findItemId || project.findItemId;
    const listComments = deps.listIssueComments || project.listIssueComments;
    const listReviews = deps.listPrReviews || project.listPrReviews;
    const resolvePermissions = deps.resolvePermissions || project.resolvePermissions;
    const now = (cfg.now || Date.now)();
    const pctx = { projectId: cfg.projectId, fields: cfg.fields };
    const done = [];
    // 「Actions が起動していないかも」はモニターの daemon のログに PR ごとに 1 回だけ出す（tick ごとに繰り返さない）
    if (!state.ciNotStartedWarned) state.ciNotStartedWarned = new Set();
    for (const item of candidates) {
        const pr = contexts[item.issue].pr;
        let plan;
        try {
            const facts = await getFacts(cfg.repo, pr, readTok);
            if (facts && facts.reviewDecision === 'CHANGES_REQUESTED') {
                const reviews = await listReviews(cfg.repo, pr, readTok);
                // 書きこみの権限がある人の Request changes だけを数える（外部の人のレビューで止めない・#2900）
                const permissions = await resolvePermissions(cfg.repo, reviews.map((r) => r && r.user), readTok);
                const prComments = await listComments(cfg.repo, pr, readTok);
                facts.unhandledRequestedReviews = selectRequestedReviews(reviews, prComments, permissions).length;
                // 権限を確かめられない人の Request changes は、指示にはしないがマージも待つ
                facts.unknownRequestedReviews = unknownAuthorRequestedReviews(reviews, prComments, permissions).length;
            }
            plan = autoMergePlan(facts, { nowMs: now });
        } catch (e) {
            log(`#${item.issue}: 自動マージの確認に失敗: ${sanitizeForSurface(e.message || '')}`);
            continue;
        }
        try {
            const warnKey = `${pr}`;
            if (plan.ciNotStarted) {
                if (!state.ciNotStartedWarned.has(warnKey)) {
                    state.ciNotStartedWarned.add(warnKey);
                    log(`#${item.issue}: PR #${pr} を topic へマージせずに待っています: ${plan.reason}`);
                }
            } else {
                state.ciNotStartedWarned.delete(warnKey);
            }
            if (plan.action === 'merge') {
                await merge(cfg.repo, pr, botTok);
                log(`#${item.issue}: PR #${pr} を topic へ自動マージ（${plan.reason}）`);
                done.push({ issue: item.issue, action: 'merge', base: contexts[item.issue].prBase || null });
            } else if (plan.action === 'conflict') {
                if (deps.resolveConflict && (!deps.hasCapacity || deps.hasCapacity())) {
                    log(`#${item.issue}: PR #${pr} がコンフリクト → resolve-conflict`);
                    deps.resolveConflict({ ...item, pr });
                    done.push({ issue: item.issue, action: 'conflict' });
                }
            } else if (plan.action === 'fix') {
                // 直した回数は PR のレビューのまとめコメントの round から数える（状態ファイルを持たない）
                // 人間が 🙋 を外したあとは、数え直しの印の round を 1 回目として数える（#2721）
                const comments = await listComments(cfg.repo, pr, readTok);
                let base = Math.max(fixResetRound(comments), Number(contexts[item.issue].fixBaseRound) || 0);
                let round = Math.max(1, roundSinceReset(nextReviewFindingsRound(comments) - 1, base) - deferredState(comments).runs);
                let next = mustFixPlan({ mustCount: 1, round });
                if (next !== 'fix') {
                    // 🙋 を両方の面から外した解除は Review + 🙋 なし（自動マージ待ち）と見分けがつかないので、
                    // 直しの回数が尽きたときだけ timeline を読み、人間が外していれば数え直す（#2725）
                    const reset = await humanUnlabelReset(item, pr, comments, cfg, log, { ...deps, readToken: readTok });
                    if (reset > base) {
                        base = reset;
                        round = Math.max(1, roundSinceReset(nextReviewFindingsRound(comments) - 1, base) - deferredState(comments).runs);
                        next = mustFixPlan({ mustCount: 1, round });
                    }
                }
                const intents = next === 'fix'
                    ? [{ field: 'Status', value: 'In Progress' }, { field: 'AI Status', value: 'Addressing Comments' }]
                    : [{ field: 'Status', value: 'Blocked' }, { field: 'AI Status', value: null }];
                const itemId = item.itemId || await findItemId(cfg.owner, cfg.project, item.issue, readTok);
                await applyIntents(pctx, itemId, intents, botTok);
                if (deps.patchBoard) deps.patchBoard(item.issue, intents);
                if (deps.syncFaces) await deps.syncFaces({ ...item, hitlLabel: next !== 'fix' }, intents);
                if (next !== 'fix') {
                    await applyEpicRunSideEffects(item, { reason: plan.reason }, {
                        escalation: fixExhaustedEscalation(plan, round),
                    }, { pr }, cfg, log, deps);
                }
                log(`#${item.issue}: PR #${pr} は ${plan.reason} → ${next === 'fix' ? 'address-review で直す' : '止める（直しが上限）'}`);
                done.push({ issue: item.issue, action: next });
            }
        } catch (e) {
            log(`#${item.issue}: 自動マージの処理に失敗: ${sanitizeForSurface(e.message || '')}`);
        }
    }
    return done;
}

/**
 * 子を topic にマージしたあと、topic → develop の draft PR を作る・本文を直す（#2473）。
 * 判断は epic-pr.js の epicPrPlan。EPIC ごとに 1 回だけ見る。失敗はログだけ（tick を止めない）。
 * @param {Array<{issue:number, base:string}>} targets topic にマージした子と、その topic
 * @param {object} deps { defaultBase, statuses（issue → Project の Status）, getParentIssueNumber, getEpicPrFacts,
 *   createDraftPr, updatePrBody, upsertMarkedComment, token, readToken }
 * @returns {Promise<Array<{epic:number, action:string, pr:(number|null)}>>}
 */
async function applyEpicTopicPrs(targets, cfg, log, deps = {}) {
    const list = (targets || []).filter((t) => t && (t.issue || t.epic) && t.base);
    if (!list.length) return [];
    const base = deps.defaultBase || 'develop';
    const readTok = deps.readToken || await project.readToken();
    const getParent = deps.getParentIssueNumber || project.getParentIssueNumber;
    const getFacts = deps.getEpicPrFacts || project.getEpicPrFacts;
    const create = deps.createDraftPr || project.createDraftPr;
    const update = deps.updatePrBody || project.updatePrBody;
    const upsert = deps.upsertMarkedComment || project.upsertMarkedComment;
    const seen = new Set();
    const done = [];
    for (const t of list) {
        try {
            // t.epic があれば親を読まない（develop を取り込んだあとに本文を直すとき・#2485）
            const epic = t.epic || await getParent(cfg.repo, t.issue, readTok);
            if (!epic || seen.has(epic)) continue;
            seen.add(epic);
            const facts = await getFacts(cfg.repo, epic, t.base, base, readTok);
            const plan = epicPrPlan(facts, { base, statuses: deps.statuses });
            // 競合の確かめ（applyEpicTopicSync）へ、読んだ事実をそのまま渡す（read を増やさない）
            if (deps.onFacts) deps.onFacts({ epic, topic: t.base, base, facts, plan });
            // PR の番号を知らせる（daemon が EPIC ごとに覚え、子が全部閉じたあとでもマージに気づけるように・#3449）
            if (deps.onTopicPr && plan.pr) deps.onTopicPr({ epic, topic: t.base, pr: plan.pr });
            if (plan.action === 'skip') {
                done.push({ epic, action: 'skip', pr: plan.pr || null });
                continue;
            }
            const botTok = deps.token || await project.botToken();
            let pr = plan.pr || null;
            if (plan.action === 'create') {
                pr = await create(cfg.repo, { head: t.base, base, title: plan.title, body: plan.body }, botTok);
                log(`EPIC #${epic}: ${t.base} → ${base} の draft PR #${pr} を作りました`);
                if (deps.onTopicPr && pr) deps.onTopicPr({ epic, topic: t.base, pr });
            } else if (plan.action === 'update') {
                await update(cfg.repo, pr, plan.body, botTok);
                log(`EPIC #${epic}: PR #${pr} の本文を直しました（${plan.reason}）`);
            } else if (plan.action === 'comment') {
                await upsert(cfg.repo, pr, [EPIC_PR_STATUS_MARKER], plan.body, botTok, { readToken: readTok });
                log(`EPIC #${epic}: 人間の PR #${pr} に進み具合のコメントを書きました`);
            }
            done.push({ epic, action: plan.action, pr });
        } catch (e) {
            log(`#${t.issue}: topic → ${base} の PR の更新に失敗: ${sanitizeForSurface(e.message || '')}`);
        }
    }
    return done;
}

/**
 * 起動時に 1 回だけ: 最近マージされた PR から、子が topic に入っている EPIC を見つけ、topic → develop の PR を
 * そろえる（daemon を入れる前に子が topic に入った EPIC のため・#2473）。
 * @param {object} deps applyEpicTopicPrs の deps + { listRecentMergedPrs }
 */
async function bootEpicTopicPrs(cfg, log, deps = {}) {
    const base = deps.defaultBase || 'develop';
    const readTok = deps.readToken || await project.readToken();
    const listMerged = deps.listRecentMergedPrs || project.listRecentMergedPrs;
    const targets = topicMergeTargets(await listMerged(cfg.repo, readTok), (b) => isEpicFlowBase(b, base));
    return applyEpicTopicPrs(targets, cfg, log, { ...deps, readToken: readTok });
}

/**
 * applyEpicTopicPrs が読んだ事実から、develop との追従を見る対象を作る（#2485）。
 * topic → develop の PR（目印付きを先に）と、develop を取り込む open な PR の番号。
 * @param {{epic:number, topic:string, base:string, facts:object, plan:object}} f
 * @returns {{epic:number, topic:string, base:string, topicPr:(object|null), syncPr:(number|null)}}
 */
function topicSyncTarget({ epic, topic, base, facts, plan }) {
    const prs = (facts && facts.topicPrs) || [];
    const number = plan && plan.pr;
    const topicPr = (number && prs.find((p) => p && p.number === number)) || null;
    return { epic, topic, base, topicPr: topicPr ? { number: topicPr.number, mergeable: topicPr.mergeable || null } : null,
        syncPr: (facts && facts.syncPr) || null };
}

/**
 * topic → develop の PR が develop と競合していたら、develop を topic に取り込む（#2485）。
 * GitHub は競合している PR では `pull_request` の workflow を動かさないので、そのままではプレビューが作られない。
 * 判断は epic-pr.js の topicSyncPlan。見る対象は、子を topic にマージした直後の EPIC（targets）と、
 * まだ片付いていない取り込み（`state.topicSyncs`）だけ（read は PR の数だけ・github-api.md）。
 * - resolve: {@link runTopicSync} を走らせる（空きがあるとき・fire-and-forget）
 * - merge: 取り込む PR を topic にマージし、topic → develop の PR の本文を直す
 * - hitl: EPIC に理由を書いて人間に任せる。追跡は消さずに `handedOff` を付けて残し、取り込む PR が open のあいだは
 *   PR 1 本ぶんの read で見続ける。人間が直して CI が通れば merge に進む（#3306）。コメントは同じ取り込み・同じ理由で
 *   1 回だけ（{@link shouldPostTopicSyncHandoff}。daemon の再起動で追跡を失っても、EPIC のコメントの目印で書き直さない）
 * - wait: 次の tick でもう一度見る
 * @param {object[]} targets {@link topicSyncTarget} の結果
 * @param {object} deps { startSync(target), hasCapacity(), isRunning(epic), isReturned(epic), getPrMergeFacts, mergePr, postIssueComment,
 *   listIssueComments, refreshTopicPr(epic, topic), token, readToken }
 * @returns {Promise<Array<{epic:number, action:string, reason:string}>>}
 */
async function applyEpicTopicSync(targets, cfg, state, log, deps = {}) {
    if (!state.topicSyncs) state.topicSyncs = {};
    await flushTopicSyncNotices(cfg, state, log, deps);
    const byEpic = new Map();
    for (const [k, v] of Object.entries(state.topicSyncs)) byEpic.set(Number(k), { ...v, epic: Number(k) });
    for (const t of targets || []) if (t && t.epic && t.topic) byEpic.set(t.epic, { ...(byEpic.get(t.epic) || {}), ...t });
    if (!byEpic.size) return [];
    const getFacts = deps.getPrMergeFacts || project.getPrMergeFacts;
    const merge = deps.mergePr || project.mergePr;
    const post = deps.postIssueComment || project.postIssueComment;
    const listComments = deps.listIssueComments || project.listIssueComments;
    const done = [];
    for (const t of byEpic.values()) {
        // 同じ tick の前の項目や起動時の確認が始めたものも見る（取り込みを二重に走らせない）
        const live = state.topicSyncs[t.epic];
        if (t.running || (live && live.running)) continue;
        // 設計に戻した EPIC（#6276）。追跡だけを残し、動きだしたら続きから見る
        if (deps.isReturned && deps.isReturned(t.epic)) {
            state.topicSyncs[t.epic] = live || { topic: t.topic, base: t.base, topicPr: t.topicPr || null, syncPr: t.syncPr || null, polled: true };
            continue;
        }
        try {
            const readTok = deps.readToken || await project.readToken();
            let syncPr = null;
            if (t.syncPr) syncPr = await getFacts(cfg.repo, t.syncPr, readTok);
            let topicPr = t.topicPr || null;
            // 前の tick で mergeable が計算中だったものは、topic → develop の PR だけ読み直す
            if (!syncPr && topicPr && topicPr.mergeable !== 'CONFLICTING' && topicPr.mergeable !== 'MERGEABLE' && t.polled) {
                const f = await getFacts(cfg.repo, topicPr.number, readTok);
                topicPr = { number: topicPr.number, mergeable: (f && f.mergeable) || null };
            }
            // AI が CI を直した回数（#5086）。メモリに無い（再起動した・取り込みを解き直した）ときだけ、目印を読んで数える。
            // もう人間に渡した PR は、使い切ったものとして AI が直し始めない
            let fixes = t.handedOff && t.hitlCause === 'ci' ? MAX_TOPIC_SYNC_FIXES : t.fixes;
            if (deps.startFix && fixes == null && topicSyncPlan({ topicPr, syncPr, fixes: 0 }).action === 'fix') {
                fixes = hasTopicSyncHandoffComment(await listComments(cfg.repo, t.epic, readTok), t.syncPr, 'ci')
                    ? MAX_TOPIC_SYNC_FIXES
                    : countTopicSyncFixes(await listComments(cfg.repo, t.syncPr, readTok), t.syncPr);
            }
            // まだ数えていない（fixes == null）のは、直し始める所まで来ていないとき。0 回として見る。渡さないと「使い切った」と
            // 見なされ、1 つ落ちてほかのチェックが走っているあいだに、1 度も直さずに人間へ渡していた
            const plan = topicSyncPlan({ topicPr, syncPr, ...(deps.startFix ? { fixes: fixes == null ? 0 : fixes } : {}) });
            // 読んでいるあいだに、もう 1 つの呼び出し（tick と競合の見張り・#3341）が取り込みを始めていたら触らない
            // （二重に始めない・running の追跡を上書きしない）
            if (state.topicSyncs[t.epic] && state.topicSyncs[t.epic].running) continue;
            const keep = { topic: t.topic, base: t.base, topicPr, syncPr: t.syncPr || null,
                ...(fixes == null || t.handedOff ? {} : { fixes }), ...(t.fixNotes ? { fixNotes: t.fixNotes } : {}),
                // 人間に渡したことは、取り込む PR を見ているあいだ残す（同じコメントを書き直さない・#3306）
                ...(t.handedOff ? { handedOff: true, hitlCause: t.hitlCause || null } : {}) };
            if (plan.action === 'none') {
                delete state.topicSyncs[t.epic];
                // 人間が取り込む PR を自分でマージしたときも、topic → develop の PR の本文（プレビューの状態）を直す
                if (syncPr && syncPr.state === 'MERGED') {
                    log(`EPIC #${t.epic}: 取り込む PR #${t.syncPr} は ${t.topic} へマージ済み → 追跡をやめる`);
                    if (deps.refreshTopicPr) await deps.refreshTopicPr(t.epic, t.topic);
                }
                // 人間が取り込む PR をマージせずに閉じたら、競合の見張りがすぐ作り直さないよう失敗と同じく覚える
                // （始め直すのはモニターのボタン・#3341）
                if (syncPr && syncPr.state === 'CLOSED') {
                    state.topicSyncFailed = { ...(state.topicSyncFailed || {}), [t.epic]: (cfg.now || Date.now)() };
                }
            } else if (plan.action === 'wait') {
                state.topicSyncs[t.epic] = { ...keep, polled: true };
            } else if (plan.action === 'resolve') {
                // EPIC の worker（release-check など）が動いているあいだは始めない（state.running を同じ番号で使うため）
                const busy = deps.isRunning && deps.isRunning(t.epic);
                if (deps.startSync && !busy && (!deps.hasCapacity || deps.hasCapacity())) {
                    state.topicSyncs[t.epic] = { ...keep, running: true };
                    log(`EPIC #${t.epic}: topic → ${t.base} の PR #${topicPr.number} が競合 → ${t.base} を ${t.topic} に取り込む`);
                    deps.startSync({ epic: t.epic, topic: t.topic, base: t.base, topicPr: topicPr.number });
                } else {
                    state.topicSyncs[t.epic] = { ...keep, polled: true };
                }
            } else if (plan.action === 'fix') {
                // 始められないときは追跡を残し、次の巡回で見直す
                const busy = deps.isRunning && deps.isRunning(t.epic);
                if (!busy && (!deps.hasCapacity || deps.hasCapacity())) {
                    state.topicSyncs[t.epic] = { ...keep, running: true };
                    log(`EPIC #${t.epic}: 取り込む PR #${t.syncPr}: ${plan.reason}`);
                    deps.startFix({ epic: t.epic, topic: t.topic, base: t.base, syncPr: t.syncPr, fixes, fixNotes: t.fixNotes || [] });
                } else {
                    state.topicSyncs[t.epic] = keep;
                }
            } else if (plan.action === 'merge') {
                await merge(cfg.repo, t.syncPr, deps.token || await project.botToken());
                delete state.topicSyncs[t.epic];
                log(`EPIC #${t.epic}: ${t.base} を取り込む PR #${t.syncPr} を ${t.topic} へマージ（${plan.reason}${t.handedOff ? '・人間が直した' : ''}）`);
                if (deps.refreshTopicPr) await deps.refreshTopicPr(t.epic, t.topic);
            } else if (plan.action === 'hitl') {
                const cause = plan.cause || null;
                let posted = false;
                // 書けずに例外で抜けても次の tick でもう一度見るよう、書く前に追跡に載せる（#5071）
                state.topicSyncs[t.epic] = { ...keep, polled: true };
                if (shouldPostTopicSyncHandoff(t, plan)) {
                    // メモリに無い（再起動した・前の理由が違う）ときだけ、EPIC のコメントを 1 回読んで目印を確かめる
                    const comments = await listComments(cfg.repo, t.epic, readTok);
                    if (!hasTopicSyncHandoffComment(comments, t.syncPr, cause)) {
                        await post(cfg.repo, t.epic, topicSyncHitlBody(t, plan.reason, cause), deps.token || await project.botToken());
                        posted = true;
                    }
                }
                // 追跡は消さない。取り込む PR が open のあいだ見続け、人間が直したら merge する（#3306）
                state.topicSyncs[t.epic] = { ...keep, handedOff: true, hitlCause: cause };
                if (posted) log(`EPIC #${t.epic}: ${t.base} の取り込みを人間に渡す（${plan.reason}）`);
            }
            done.push({ epic: t.epic, action: plan.action, reason: plan.reason });
        } catch (e) {
            log(`EPIC #${t.epic}: ${t.base || 'develop'} への追従の確認に失敗: ${sanitizeForSurface(e.message || '')}`);
        }
    }
    return done;
}

/**
 * 書けなかった「取り込みに失敗した」の知らせ（`state.topicSyncNotices`・EPIC ごとに本文）を書き直す（#5071）。
 * 取り込みの失敗は 1 日は自動で始め直さないので、知らせが書けないままだと人間から見えない。
 * 書いているあいだに別の呼び出し（tick と競合の見張り）が重ねて書かないよう、先に取り出し、書けなければ戻す。
 * @param {object} deps { postIssueComment, token, botToken }
 */
async function flushTopicSyncNotices(cfg, state, log, deps = {}) {
    const post = deps.postIssueComment || project.postIssueComment;
    for (const [epic, body] of Object.entries(state.topicSyncNotices || {})) {
        if (!(epic in state.topicSyncNotices)) continue;
        delete state.topicSyncNotices[epic];
        try {
            await post(cfg.repo, Number(epic), body, deps.token || await (deps.botToken || project.botToken)());
            log(`EPIC #${epic}: 書けなかった取り込みの失敗の知らせを書き直しました`);
        } catch (e) {
            // 待つあいだに始め直していたら、前の失敗の知らせは戻さない
            const live = (state.topicSyncs || {})[epic];
            if (!(epic in state.topicSyncNotices) && !(live && live.running)) state.topicSyncNotices[epic] = body;
            log(`EPIC #${epic}: 取り込みの失敗の知らせをまた書けません（次の巡回で書き直す）: ${sanitizeForSurface(e.message || '')}`);
        }
    }
}

/**
 * 取り込みを人間に渡すときのコメント（EPIC の Issue に書く）。すべきことを理由（`cause`）に合わせる（#3306）。
 * 取り込む PR があるときは目印（{@link topicSyncHandoffMarker}）を付け、同じ取り込み・同じ理由で書き直さない。
 * @param {object} t 追跡（topic / base / topicPr / syncPr）
 * @param {string} reason
 * @param {('ci'|'conflict'|null)} [cause]
 * @returns {string}
 */
function topicSyncHitlBody(t, reason, cause = null) {
    const pr = t.syncPr ? `取り込む PR #${t.syncPr}` : `topic → ${t.base} の PR${t.topicPr ? ` #${t.topicPr.number}` : ''}`;
    const todo = cause === 'ci'
        ? `${pr} の落ちたテストを直してください。CI が通れば daemon が \`${t.topic}\` にマージします。`
        : `${pr} を見て、競合を解いてください。競合しているあいだは CI が動かず、プレビューが作られません。`;
    return [
        ...(t.syncPr && cause ? [topicSyncHandoffMarker(t.syncPr, cause)] : []),
        `🙋 \`${t.base}\` を topic ブランチ \`${t.topic}\` に取り込めませんでした（${escapeMarkers(sanitizeForSurface(reason || '', 300))}）。`,
        '',
        todo,
        ...(cause === 'ci' && (t.fixNotes || []).length
            ? ['', 'AI が直そうとして分かったこと:', ...t.fixNotes.map((n) => `- ${escapeMarkers(sanitizeForSurface(n, 500)).replace(/\s*\n\s*/g, ' ')}`)] : []),
    ].join('\n');
}

/**
 * develop を topic に取り込む PR を作る（#2485・I/O）。`autopilot-resolve-conflict` と同じやり方（merge で解く・
 * rebase しない）。取り込むブランチ（{@link topicSyncBranch}）を topic から作り、専用の worktree で develop を merge し、
 * 競合したら resolve-conflict の worker に解かせ、push して topic 宛ての PR（draft にしない）を作る。
 * 失敗したら EPIC に理由を書いて人間に渡す。書けなければ覚えて、次の巡回で書き直す（{@link flushTopicSyncNotices}）。
 * Bot のトークンは書きこみの直前に毎回取る。寿命は 1 時間で、worker を待つあいだに切れるため（#5071）。
 * 取り込む PR がもうある（`t.syncPr`・競合で人間に渡したものをモニターのボタンで解き直す・#3308）ときは、
 * ブランチも PR も作らず、topic と develop の競合をどちらも resolve-conflict の worker に解かせて push だけする。
 * 解けなければ追跡を人間に渡したまま残す（tick が取り込む PR を見続ける）。
 * @param {{epic:number, topic:string, base:string, topicPr:(number|null), syncPr?:(number|null)}} t
 * @param {object} deps { execFileP, followBaseBranch, runConflictResolver, abortMerge, hasSession, createBranch, createDraftPr,
 *   postIssueComment, worktreeBin, botGitBin, token, botToken, stopLeftovers }
 * @returns {Promise<{ok:boolean, pr?:number, reason?:string}>}
 */
async function runTopicSync(t, cfg, state, log, deps = {}) {
    const exec = deps.execFileP;
    const sync = topicSyncBranch(t.topic, t.base);
    const key = `sync-${t.epic}`;
    const session = `autopilot-resolve-conflict-${t.epic}`;
    const botTok = async () => deps.token || (deps.botToken || project.botToken)();
    const createBranch = deps.createBranch || project.createBranchFrom;
    const create = deps.createDraftPr || project.createDraftPr;
    const post = deps.postIssueComment || project.postIssueComment;
    const opts = { maxBuffer: 16 * 1024 * 1024 };
    if (!state.topicSyncs) state.topicSyncs = {};
    if (state.running) state.running.set(t.epic, { phase: 'resolve-conflict', session, since: (cfg.now || Date.now)() });
    // 始め直したので、前の失敗の書けなかった知らせは古い
    if (state.topicSyncNotices) delete state.topicSyncNotices[t.epic];
    const existing = t.syncPr || null;
    const finish = (res) => {
        if (res.ok && res.pr) state.topicSyncs[t.epic] = { topic: t.topic, base: t.base, topicPr: null, syncPr: res.pr };
        else if (existing) {
            state.topicSyncs[t.epic] = { topic: t.topic, base: t.base, topicPr: null, syncPr: existing, handedOff: true, hitlCause: 'conflict' };
        } else delete state.topicSyncs[t.epic];
        return res;
    };
    // 人間に渡さず、次の巡回で始め直す
    const later = (reason) => {
        state.topicSyncs[t.epic] = { topic: t.topic, base: t.base, syncPr: null, polled: true,
            topicPr: t.topicPr ? { number: t.topicPr, mergeable: null } : null };
        return { ok: false, reason };
    };
    const fail = async (reason) => {
        if (deps.stoppedByReturn && deps.stoppedByReturn()) {
            log(`EPIC #${t.epic}: 設計に戻したので、${t.base} の取り込みを止めた`);
            return existing ? finish({ ok: false, reason }) : later(reason);
        }
        log(`EPIC #${t.epic}: ${t.base} の取り込みに失敗: ${sanitizeForSurface(reason)}`);
        // 競合の見張り（applyEpicTopicConflictWatch）が同じ失敗をすぐ繰り返さないよう覚える（#3341）
        state.topicSyncFailed = { ...(state.topicSyncFailed || {}), [t.epic]: (cfg.now || Date.now)() };
        // 取り込む PR があるときは目印を付ける（tick の applyEpicTopicSync が同じ競合で書き直さない・#3308）
        const body = topicSyncHitlBody({ ...t, topicPr: t.topicPr ? { number: t.topicPr } : null }, reason, existing ? 'conflict' : null);
        try {
            await post(cfg.repo, t.epic, body, await botTok());
        } catch (e) {
            state.topicSyncNotices = { ...(state.topicSyncNotices || {}), [t.epic]: body };
            log(`EPIC #${t.epic}: comment failed（次の巡回で書き直す）: ${sanitizeForSurface(e.message || '')}`);
        }
        return finish({ ok: false, reason });
    };
    try {
        // 取り込むブランチを topic の先頭から作る（もうあれば、下で topic を merge して追いつかせる）
        if (!existing) {
            let tok;
            try { tok = await botTok(); } catch (e) {
                // まだ何もしていないので、1 日止める失敗（#3341）に数えず、追跡を残して次の巡回で始め直す（#5071）
                const reason = sanitizeForSurface(e.message || '');
                log(`EPIC #${t.epic}: Bot のトークンが取れず、${t.base} の取り込みを始められません（次の巡回で始め直す）: ${reason}`);
                return later(reason);
            }
            await createBranch(cfg.repo, sync, t.topic, tok).catch((e) => log(`EPIC #${t.epic}: ${sync} はもうあります（${sanitizeForSurface(e.message || '', 120)}）`));
        }
        await exec(deps.worktreeBin, ['create', key, '--branch', sync], opts);
        const cwd = String((await exec(deps.worktreeBin, ['path', key], { encoding: 'utf8' })).stdout).trim();
        const say = (m) => log(`EPIC #${t.epic}: ${m}`);
        // 前の取り込みが解消の途中で止まると、マージの途中のまま残り、毎回 skipped-dirty で断られ続ける（#5071）。
        // この worktree は取り込み専用なので、worker が生きていなければマージの前に戻す。マージの途中でない変更は触らない
        if (!(deps.hasSession && deps.hasSession(session))) {
            const left = await deps.abortMerge(cwd);
            if (left !== 'none') say(`中断したマージが ${key} に残っていた → ${left === 'aborted' ? 'マージの前に戻した' : '戻せなかった'}`);
        }
        // 取り込む PR がもうあるときは、手元のブランチを先に origin のブランチへ追いつかせる。worktree は手元に残った
        // ブランチを checkout するので、人間に渡したあとで人間が PR のブランチに push していると、古いまま merge して
        // push が断られる（#3308 のレビュー）
        if (existing) {
            const own = await deps.followBaseBranch(cwd, sync, say);
            if (own.status === 'conflict' || own.status === 'skipped-dirty') {
                return await fail(`${sync} を origin の ${sync} に追いつかせられません（${own.status}）`);
            }
        }
        const summaries = [];
        // merge 途中で止まった競合を resolve-conflict の worker に解かせる（merge で解く・rebase しない）
        const resolve = async (branch, f) => {
            const r = await deps.runConflictResolver({
                issue: t.epic, cwd, baseBranch: branch, baseRef: f.baseRef, files: f.files, pr: null, cfg, log,
                // 人間が POST /stop で止めたら、restart せずに merge を中断して返る（#3506）
                shouldStop: () => state.conflictStops instanceof Set && state.conflictStops.has(t.epic),
            });
            if (r.ok && r.summary) summaries.push(r.summary);
            return r;
        };
        // topic との競合も解く。取り込む PR があるときのほか、前に PR 作りで失敗して残ったブランチでも、
        // そのあと topic が進むと起きる（解かないと、始め直すたびに同じところで止まる・#5071）
        const up = await deps.followBaseBranch(cwd, t.topic, say, { keepConflict: true });
        if (up.status === 'skipped-dirty') {
            return await fail(`${sync} を ${t.topic} に追いつかせられません（${up.status}）`);
        }
        if (up.status === 'conflict') {
            const r = await resolve(t.topic, up);
            if (!r.ok) return await fail(r.reason || `${t.topic} との競合を解けませんでした`);
        }
        const follow = await deps.followBaseBranch(cwd, t.base, say, { keepConflict: true });
        if (follow.status === 'skipped-dirty') return await fail('取り込む worktree に未コミットの変更があります');
        // 追従済みでも、前に push や PR 作りで失敗した跡がありうる（#5071）。取り込む PR があれば push し（最新なら何も起きない）、
        // 無ければ、取り込むブランチが topic より進んでいるときだけ push して PR を作る
        if (follow.status === 'current' && !existing) {
            const ahead = Number(String((await exec('git', ['rev-list', '--count', `${up.baseRef}..HEAD`], { ...opts, cwd })).stdout).trim());
            if (!ahead) return finish({ ok: true, reason: `${t.topic} は ${t.base} を取り込み済み` });
        }
        if (follow.status === 'conflict') {
            const r = await resolve(t.base, follow);
            if (!r.ok) return await fail(r.reason || '競合を解けませんでした');
        }
        const summary = summaries.join('\n');
        await exec(deps.botGitBin, ['push', 'origin', `HEAD:refs/heads/${sync}`], { ...opts, cwd });
        if (existing) {
            log(`EPIC #${t.epic}: 取り込む PR #${existing} のブランチを追従させて push しました（CI のあと ${t.topic} にマージする）`);
            return finish({ ok: true, pr: existing });
        }
        const pr = await create(cfg.repo, {
            head: sync, base: t.topic, draft: false,
            title: `chore: merge ${t.base} into ${t.topic}`,
            body: renderTopicSyncBody({ epic: t.epic, topic: t.topic, base: t.base, topicPr: t.topicPr, summary }),
        }, await botTok());
        log(`EPIC #${t.epic}: ${t.base} を取り込む PR #${pr} を ${t.topic} 宛てに作りました`);
        return finish({ ok: true, pr });
    } catch (e) {
        return await fail(e.message || String(e));
    } finally {
        // resolve-conflict の止めた印は、取り込みの終わりで必ず捨てる（#3506）
        if (state.conflictStops instanceof Set) state.conflictStops.delete(t.epic);
        if (state.running) state.running.delete(t.epic);
        if (deps.stopLeftovers) deps.stopLeftovers();
    }
}

/**
 * 取り込む PR の CI が落ちたときに、resolve-conflict の worker に 1 回直させて push する（#5086）。
 * 手元で全部のテストを流さず CI に任せるので、落ちたら CI のまとめを読んで直す。回数は始める前に PR へ目印で残す
 * （途中で落ちても数え、直し続けない）。直せなければ残りの回数を使わず、理由を持って次の巡回で人間に渡す。
 * 例外は投げない。
 * @param {{epic:number, topic:string, base:string, syncPr:number, fixes:number, fixNotes:string[]}} t
 * @param {object} deps {@link runTopicSync} と同じもの + { deliverCiFailures }
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
async function runTopicSyncFix(t, cfg, state, log, deps = {}) {
    const exec = deps.execFileP;
    const sync = topicSyncBranch(t.topic, t.base);
    const key = `sync-${t.epic}`;
    const session = `autopilot-resolve-conflict-${t.epic}`;
    const botTok = async () => deps.token || (deps.botToken || project.botToken)();
    const post = deps.postIssueComment || project.postIssueComment;
    const deliver = deps.deliverCiFailures || project.deliverCiFailures;
    const round = t.fixes + 1;
    const opts = { maxBuffer: 16 * 1024 * 1024 };
    if (!state.topicSyncs) state.topicSyncs = {};
    state.running.set(t.epic, { phase: 'resolve-conflict', session, since: (cfg.now || Date.now)() });
    const finish = (fixes, note) => {
        state.topicSyncs[t.epic] = { topic: t.topic, base: t.base, topicPr: null, syncPr: t.syncPr, fixes,
            fixNotes: note ? [...(t.fixNotes || []), note] : (t.fixNotes || []) };
    };
    let cwd = null;
    let start = null;
    try {
        try {
            await post(cfg.repo, t.syncPr, `${topicSyncFixMarker(t.syncPr, round)}\n🔧 CI が落ちたので、AI が直します（${round}/${MAX_TOPIC_SYNC_FIXES} 回目）。`, await botTok());
        } catch (e) {
            log(`EPIC #${t.epic}: CI の直しを始められません（次の巡回でやり直す）: ${sanitizeForSurface(e.message || '')}`);
            finish(t.fixes);
            return { ok: false, reason: 'comment failed' };
        }
        await exec(deps.worktreeBin, ['create', key, '--branch', sync], opts);
        cwd = String((await exec(deps.worktreeBin, ['path', key], { encoding: 'utf8' })).stdout).trim();
        if (!(deps.hasSession && deps.hasSession(session))) await deps.abortMerge(cwd);
        const own = await deps.followBaseBranch(cwd, sync, (m) => log(`EPIC #${t.epic}: ${m}`));
        if (own.status === 'conflict' || own.status === 'skipped-dirty') {
            throw new Error(`${sync} を origin の ${sync} に追いつかせられません（${own.status}）`);
        }
        const head = async () => String((await exec('git', ['rev-parse', 'HEAD'], { ...opts, cwd })).stdout).trim();
        start = await head();
        const file = await deliver(cfg.repo, t.syncPr, cwd, t.epic, deps.readToken || await project.readToken());
        const r = await deps.runConflictResolver({
            issue: t.epic, cwd, baseBranch: t.base, baseRef: `origin/${t.base}`, files: [], pr: null, cfg, log,
            ciFix: { pr: t.syncPr, file },
            shouldStop: () => state.conflictStops instanceof Set && state.conflictStops.has(t.epic),
        });
        if (!r.ok) throw new Error(r.reason || '直せませんでした');
        // commit が無いのは、一時的な失敗と見て CI を流し直したとき。push するものは無い
        if (await head() !== start) await exec(deps.botGitBin, ['push', 'origin', `HEAD:refs/heads/${sync}`], { ...opts, cwd });
        log(`EPIC #${t.epic}: 取り込む PR #${t.syncPr} の CI を直した（${round}/${MAX_TOPIC_SYNC_FIXES} 回目）。CI を待つ`);
        finish(round, r.summary);
        return { ok: true };
    } catch (e) {
        const reason = sanitizeForSurface(e.message || String(e));
        const returned = Boolean(deps.stoppedByReturn && deps.stoppedByReturn());
        log(`EPIC #${t.epic}: ${returned ? '設計に戻したので、' : ''}取り込む PR #${t.syncPr} の CI を${returned ? '直すのを止めた' : `直せません → 人間に渡す: ${reason}`}`);
        // この worktree は取り込み専用。push していない直しかけを残すと、次の取り込みが断られるので戻す
        if (cwd && start) await exec('git', ['reset', '--hard', start], { ...opts, cwd }).catch(() => {});
        if (returned) finish(t.fixes);
        else finish(MAX_TOPIC_SYNC_FIXES, reason);
        return { ok: false, reason };
    } finally {
        if (state.conflictStops instanceof Set) state.conflictStops.delete(t.epic);
        state.running.delete(t.epic);
        if (deps.stopLeftovers) deps.stopLeftovers();
    }
}

/**
 * モニターの解消ボタン（POST /resolve-conflict）を EPIC の行で押したとき、topic → develop の PR のコンフリクトを
 * develop を topic に取り込む経路（{@link runTopicSync}）で解く（#2536・I/O）。相手かどうかは
 * {@link epicConflictSyncTarget}。read は EPIC の OPEN の PR 1 件の `gh pr view` だけ（EPIC でなければ読まない）。
 * 板に PR が載っていないときは、先に develop 宛ての open な PR の一覧を 1 回読んで探す（{@link topicPrForEpic}）。
 * 始めたら `state.topicSyncs` に載せ、取り込む PR のマージは tick の {@link applyEpicTopicSync} が続ける。
 * @param {object} item board item（issue / kind / tracker / subIssues / prs）
 * @param {object} deps { startSync(target), getFacts(repo, pr, token), listOpenTopicPrs(repo, base, token), readToken }
 * @returns {Promise<object|null>} 始めた（もう走っていれば already: true）相手。相手でなければ null（呼び出し側が従来の resolve-conflict に回す）
 */
async function resolveEpicTopicConflict(item, cfg, state, log, deps = {}) {
    if (!isEpicBoardItem(item)) return null;
    const open = (item.prs || []).filter((p) => p && p.state === 'OPEN');
    const read = async () => deps.readToken || project.readToken();
    let pr = open.find((p) => p.mergeable === 'CONFLICTING') || open[0];
    if (!pr) {
        // まとめの PR は本文が `Refs #<EPIC>` なので、Issue を閉じる PR だけを集める板には載らない。見張りと同じ探し方で見つける
        const prs = await (deps.listOpenTopicPrs || project.listOpenTopicPrs)(cfg.repo, 'develop', await read());
        pr = topicPrForEpic(item.issue, prs);
    }
    if (!pr) return null;
    const getFacts = deps.getFacts || ((repo, n, tok) => project.getEpicMergeFacts(repo, n, tok, {}, { files: false }));
    const facts = await getFacts(cfg.repo, pr.number, await read());
    const t = epicConflictSyncTarget(item, facts);
    if (!t) return null;
    if (!state.topicSyncs) state.topicSyncs = {};
    // 走っている、または取り込む PR を作って CI 待ち（syncPr）なら始め直さない（epic-pr.js の topicConflictButtonPlan）。
    // topic → develop の PR は取り込む PR を topic にマージするまで CONFLICTING のままなので、行にはまたボタンが出る。
    // 始め直すと runTopicSync が「取り込み済み」で追跡を消し、取り込む PR が topic にマージされないまま残る。
    // ただし競合で人間に渡した取り込む PR は、同じ PR のブランチを解き直す（PR を作り直さない・#3308）
    const live = state.topicSyncs[t.epic];
    const plan = topicConflictButtonPlan(live ? { topic: t.topic, ...live } : null);
    if (plan.action === 'already') {
        log(`EPIC #${t.epic}: 解消ボタン → 何もしない（${plan.message}）`);
        return { ...t, already: true, message: plan.message };
    }
    let syncPr = plan.action === 'resolve-existing' ? plan.syncPr : null;
    if (!syncPr) {
        // daemon の再起動で追跡を失っても、取り込む PR が開いていれば作り直さずにそれを使う（作ると重なって失敗する）
        const findOpen = deps.findOpenPr || project.findOpenPr;
        const open = await findOpen(cfg.repo, topicSyncBranch(t.topic, t.base), t.topic, await read());
        syncPr = (open && open.number) || null;
    }
    // 人間がボタンで始め直したので、前の失敗の覚え（#3341）は消す
    if (state.topicSyncFailed) delete state.topicSyncFailed[t.epic];
    state.topicSyncs[t.epic] = { topic: t.topic, base: t.base, topicPr: { number: t.topicPr, mergeable: facts.mergeable || null },
        syncPr, running: true };
    const target = syncPr ? { ...t, syncPr } : t;
    log(`EPIC #${t.epic}: 解消ボタン → ${t.base} を ${t.topic} に取り込む（topic → ${t.base} の PR #${t.topicPr}`
        + `${syncPr ? `・取り込む PR #${syncPr} のブランチを解いて push する` : ''}）`);
    deps.startSync(target);
    return target;
}

/**
 * 子のマージが起きない EPIC（リリース確認で待つ・EPIC Decomposed）の topic → develop の PR が develop と競合したら、
 * develop を topic に取りこむ（#3341）。{@link applyEpicTopicSync} は子を topic にマージした直後の EPIC しか見ないので、
 * 子が全部済んだあとに develop が進んで競合すると、CI が動かずプレビューが作られないまま止まっていた。
 * 選ぶのは epic-pr.js の {@link selectTopicConflictWatch} / {@link topicPrForEpic}、対象にするかは
 * {@link topicConflictSyncTarget}（純粋関数）。read は {@link shouldWatchTopicConflicts} の間隔ごとに develop 宛ての
 * open な PR の一覧 1 回と、競合していた EPIC ごとに取りこむ PR がもうあるかの 1 回だけ（`.claude/rules/autopilot/github-api.md`）。
 * @param {object[]} boardItems ボードの item
 * @param {object} deps { topicOf(epic), listOpenTopicPrs, findOpenPr, applyTopicSync(targets), readToken, now, defaultBase }
 * @returns {Promise<Array<{epic:number, action:string, reason?:string}>>} applyTopicSync の結果
 */
async function applyEpicTopicConflictWatch(boardItems, cfg, state, log, deps = {}) {
    const now = (deps.now || cfg.now || Date.now)();
    const base = deps.defaultBase || 'develop';
    if (!shouldWatchTopicConflicts({ now, lastAt: state.topicConflictWatchAt })) return [];
    const epics = selectTopicConflictWatch(boardItems, { now, tracked: state.topicSyncs || {}, failed: state.topicSyncFailed || {} });
    if (!epics.length) return [];
    state.topicConflictWatchAt = now;
    const listOpen = deps.listOpenTopicPrs || project.listOpenTopicPrs;
    const findOpen = deps.findOpenPr || project.findOpenPr;
    const readTok = deps.readToken || await project.readToken();
    let prs;
    try {
        prs = await listOpen(cfg.repo, base, readTok);
    } catch (e) {
        log(`topic → ${base} の PR の競合の確かめに失敗: ${sanitizeForSurface(e.message || '')}`);
        return [];
    }
    const targets = [];
    for (const epic of epics) {
        try {
            const hint = deps.topicOf ? deps.topicOf(epic) : null;
            const topicPr = topicPrForEpic(epic, prs, hint);
            if (!topicPr || !topicConflictSyncTarget({ epic, topic: topicPr.topic, base, topicPr })) continue;
            const sync = await findOpen(cfg.repo, topicSyncBranch(topicPr.topic, base), topicPr.topic, readTok);
            const t = topicConflictSyncTarget({ epic, topic: topicPr.topic, base, topicPr, syncPr: sync ? sync.number : null });
            log(`EPIC #${epic}: topic → ${base} の PR #${topicPr.number} が ${base} と競合 → 取りこみの対象にする`
                + (t.syncPr ? `（取りこむ PR #${t.syncPr} を見る）` : ''));
            targets.push(t);
        } catch (e) {
            log(`EPIC #${epic}: topic → ${base} の PR の競合の確かめに失敗: ${sanitizeForSurface(e.message || '')}`);
        }
    }
    if (!targets.length) return [];
    const apply = deps.applyTopicSync || ((ts) => applyEpicTopicSync(ts, cfg, state, log, deps.topicSyncDeps || {}));
    return apply(targets);
}

module.exports = {
    appendEpicDecisions, applyEpicRunSideEffects, applyEpicHumanReleases, epicFixBaseRound, epicDeferRuns, applyEpicAutoMerge, applyEpicTopicPrs, bootEpicTopicPrs,
    topicSyncTarget, applyEpicTopicSync, runTopicSync, runTopicSyncFix, resolveEpicTopicConflict, topicSyncHitlBody,
    applyEpicTopicConflictWatch,
};
