'use strict';
/**
 * release-check-http.js — 分解済み EPIC のリリース確認（#2430）の I/O。
 *
 * - {@link applyReleaseCheckEntries}: 子が全部済んだトラッカーの AI Status を Release Check にする
 *   （俯瞰ボードの再取得のあと。ボードが持つ sub-issue の数とラベル、既に読んだ本文のキャッシュだけで決めるので、
 *   追加の read は無い）
 * - `GET /release-check?issue=N`: モニターの「確認の結果を書く」を押したときだけ、トラッカーのコメントを
 *   1 回読んで、観点とプレビューの URL を返す（定期では取らない・`.claude/rules/autopilot/github-api.md`）
 * - `POST /release-check/review`: 結果を目印付きのコメントとして Bot で書き、🙋 を外す
 *   （外す流れは「AI に任せる」と同じ monitor-answers.js の releaseHumanGate）
 *
 * - `POST /release-check/merge-check?issue=N`（#2544・#3259）: 全部 OK の EPIC の topic → develop の PR を、トラッカー・PR を
 *   読み直して確かめ、通れば PR の URL を返す（{@link releaseMergeCheckOnce}）。develop は人間の Approve が必須なので
 *   Bot はマージしない・何も書かない。モニターが PR を開き、人間が GitHub で Approve してマージする。
 *   merged を見て EPIC を Close にして閉じるのは {@link applyReleaseMergedEpics}
 * - `POST /release-check/ai-redo?issue=N`（#3944）: 人間の回に入ったリリース確認を、新しい決まりの AI の回からやり直す。
 *   トラッカーに目印を Bot で書いて 🙋 を外す（{@link releaseAiRedoOnce}。CLI は `tools/autopilot/bin/release-ai-redo`）
 * - `POST /release-check/undo?issue=N`（#5614）: AI に渡した答えを、読み始める前に取り消す（{@link releaseUndoOnce}）
 * - `POST /release-check/close?issue=N`（#2544 の予備の口）: topic → develop の PR は merged なのに EPIC が開いたままのとき、
 *   確かめてから同じ形で閉じる（{@link releaseCloseOnce}）
 * - 確認ページ（artifact・#2474）: URL を EPIC ごとに状態ファイル（`$AUTOPILOT_STATE_DIR/release-check-pages.json`）に
 *   持ち、release-check の worker に `AUTOPILOT_ARTIFACT_URL` で渡す（{@link releasePageEnv}）。worker が結果の
 *   `artifactUrl` で返した URL を覚える（{@link rememberReleasePage}）。ページの答え（db）は worker が ArtifactData で読み、
 *   {@link postReleasePageAnswer}（`bin/release-page-answer.js`）でモニターの結果と同じ目印のコメントにする
 *
 * 判断は release-check.js / release-page.js の純粋関数。daemon からは呼び出しだけにする。
 */

const fs = require('fs');
const path = require('path');
const project = require('./project');
const { shortVersion, sameVersion, pendingRecheck, touchedPoints } = require('./release-version');
const { latestTurn, mergeHeldByFix } = require('./epic-turn');
const { takeFreshTurn, dropCheckMarks } = require('./epic-turn-http');
const { noteMergedEpic } = require('./finished-io');
const { sanitizeForSurface, HITL_LABEL, TERMINAL_STATUSES, isAutopilotBot, delegateRefusalMessage } = require('./phases');
const {
    selectReleaseCheckEntries, releaseCheckView, normalizeReleaseReviewBody, planReleaseReviewPost,
    renderReleaseReviewComment, releaseCheckRounds, parseReleaseResultMarker, handledPrFeedbackRefs, selectPrFeedback,
    unknownPrFeedbackAuthors, isAiReleaseRound, isHumanReleaseRound, planReleaseAiRedo, releaseAiRedoMarker, pointFiles,
} = require('./release-check');
const {
    releaseMergeReadiness, planReleaseMerge, releaseMergeCloseIntents, epicTopicBranch, selectTopicMergeTrackers,
    selectMergedReleaseEpics, selectEpicCloseOffers, planEpicClose, EPIC_CLOSE_REFUSE_TEXT, releaseMergeCandidate,
} = require('./release-merge');
const { isHeld, mergeCheckHeld } = require('./talk-fix-io');
const { answerToReviewBody, planReleasePageState, releasePageUrl, releaseMonitorUrl } = require('./release-page');
const { stateDir } = require('./current-status-job');
const { buildTimingRecord } = require('./release-timing');
const { saveTimingRecord } = require('./release-timing-io');
const { missingPoints } = require('./release-draft');
const { approveWords, planBack } = require('./release-approve');

/** 既定の GitHub の I/O（テストは deps で差し替える。実 GitHub に触るテストを書かない） */
function defaultIo() {
    return {
        botToken: project.botToken, readToken: project.readToken, applyIntents: project.applyIntents,
        listIssueComments: project.listIssueComments, postIssueComment: project.postIssueComment,
        getEpicMergeFacts: project.getEpicMergeFacts, listPrFeedbackSources: project.listPrFeedbackSources,
        listSubIssueBodies: project.listSubIssueBodies,
        createIssue: project.createIssue,
        addFollowUps: (epic, issues, cfg) => require('./deferral').addToFollowUpEpic(epic, issues, cfg, { next: false }),
        editLabels: project.editLabels, closeIssue: project.closeIssue, findMergedTopicPr: project.findMergedTopicPr,
        resolvePermissions: project.resolvePermissions, setPrDraft: project.setPrDraft,
        getIssueMeta: project.getIssueMeta, getPrInfo: project.getPrInfo,
    };
}

/** 同じトラッカーに結果を重ねて送らない */
const inFlight = new Set();
/** 走っている「認める」の確かめ（Issue → Promise）。［まだ出さない］は、断らずに終わるのを待つ（D41） */
const checking = new Map();

/**
 * 子が全部済んだトラッカーをリリース確認に入れる。1 件の失敗はほかを止めない。
 * @param {object[]} boardItems refreshBoard が作った board の item
 * @param {object} cfg { projectId, fields }
 * @param {object} state board キャッシュの追従に使う
 * @param {function} log
 * @param {object} [deps] { botToken, applyIntents, patchBoardCache }
 * @returns {Promise<number[]>} 入れたトラッカーの番号
 */
async function applyReleaseCheckEntries(boardItems, cfg, state, log, deps = {}) {
    // 親を autopilot-after で待つ子（#2459）は、dispatch の計画が既に読んだ本文のキャッシュだけで見る
    const directives = state && state.directives instanceof Map ? state.directives : null;
    const afterOf = (n) => (directives && directives.get(n) ? directives.get(n).after : null);
    // モニターで話したことが済むまで、確認に入れない（#6274）
    const entries = selectReleaseCheckEntries(boardItems, { afterOf, held: (n) => isHeld(state || {}, { issue: n }, 'release-check') });
    if (!entries.length) return [];
    const io = { ...defaultIo(), ...deps };
    const token = await io.botToken();
    const done = [];
    for (const { item, intents, releaseHitl } of entries) {
        try {
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, item.itemId, intents, token);
            for (const { field, value } of intents) if (field === 'AI Status') item.aiStatus = value;
            if (deps.patchBoardCache) deps.patchBoardCache(state, item.issue, intents);
            log(`#${item.issue}: all sub-issues done -> AI Status=Release Check`);
            done.push(item.issue);
        } catch (e) {
            log(`#${item.issue}: release check entry failed: ${sanitizeForSurface(e.message)}`);
            continue;
        }
        // AI の回は autopilot が確かめる（release-check.js の isAiReleaseRound・#3911）。🙋 を外して release-check を起こす。
        // 外せなくても入れたことは戻さない（🙋 ありの Release Check は人間の番で、モニターの「AI に渡す」で進められる）
        if (!releaseHitl) continue;
        try {
            await io.editLabels(cfg.repo, item.issue, 'issue', { remove: [HITL_LABEL] }, token);
            item.hitl = false;
            item.hitlLabel = false;
            if (Array.isArray(item.labels)) item.labels = item.labels.filter((l) => l !== HITL_LABEL);
            log(`#${item.issue}: release check — removed ${HITL_LABEL} so autopilot checks the AI rounds`);
        } catch (e) {
            log(`#${item.issue}: release check — removing ${HITL_LABEL} failed: ${sanitizeForSurface(e.message)}`);
        }
    }
    return done;
}

function boardItem(state, issue) {
    return state.board && Array.isArray(state.board.items) ? state.board.items.find((x) => x && x.issue === issue) || null : null;
}

/**
 * プレビューの URL を覚え、board のキャッシュにも載せる（モニターの行のリンク）。
 * 値は worker の結果から来るので、`javascript:` などをリンクにしないよう http(s) だけを受ける。
 */
function rememberPreview(state, issue, url) {
    if (typeof url !== 'string' || !/^https?:\/\/[^\s"'<>]+$/i.test(url)) return;
    if (!state.releasePreviews) state.releasePreviews = {};
    state.releasePreviews[issue] = url;
    const it = boardItem(state, issue);
    if (it) it.previewUrl = url;
}

/**
 * `GET /release-check?issue=N` を 1 回受ける。
 * @param {object} ctx { cfg, state }
 * @param {number|string} issueRaw
 * @param {object} [deps]
 * @returns {Promise<{status:number, body:object}>}
 */
async function releaseCheckViewOnce(ctx, issueRaw, deps = {}) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const { cfg, state } = ctx;
    const io = { ...defaultIo(), ...deps };
    if (!boardItem(state, issue)) return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue } };
    try {
        const view = releaseCheckView(await io.listIssueComments(cfg.repo, issue, await io.readToken()));
        if (view.check) rememberPreview(state, issue, view.check.previewUrl);
        // 読んだときの版（#6078）。送るときに付けてもらい、そのあいだに変わっていれば断る
        const seen = shortVersion((state.releaseVersions && state.releaseVersions[issue] || {}).version);
        return { status: 200, body: { issue, ...view, ...(seen ? { version: seen } : {}) } };
    } catch (e) {
        return { status: 502, body: { error: sanitizeForSurface(e.message), issue } };
    }
}

/**
 * 人間の回の答えから、下書きの学びをためる（#4512 の 1・2）。人間の NG と、決定待ちでおすすめと違う答えを、理由が無くてもためる。
 * 置き場は main checkout（`cfg.repoRoot`）。無いとき（テスト・古い呼び出し）はためない。失敗しても結果の書き込みは止めない。
 * @param {object} ctx { cfg, log, now? }
 * @param {{issue:number, round:number, view:object, n:object, ai:boolean}} p
 * @param {object} [deps] { recordReleaseAnswerDrafts }
 */
function recordReleaseDrafts(ctx, p, deps = {}) {
    const { cfg } = ctx;
    if (!cfg || !cfg.repoRoot || p.ai || p.n.source === 'ai') return;
    if (!isHumanReleaseRound(p.round, p.view.aiEndRound, p.view.aiStartRound)) return;
    const record = deps.recordReleaseAnswerDrafts || require('./learn-tasks').recordReleaseAnswerDrafts;
    const now = typeof cfg.now === 'function' ? cfg.now() : Date.now();
    record(cfg.repoRoot, {
        epic: p.issue, round: p.round, human: true,
        points: (p.view.check && p.view.check.points) || [], results: p.n.results, decisions: p.n.decisions,
    }, now, ctx.log);
}

/**
 * 人間の回にかかった時間を残す（release-timing.js）。依頼の時刻は、その round の観点のコメントを作った時刻。
 * 公開の Issue には書かず、状態の置き場にだけ残す。失敗しても結果の書き込みは止めない。
 * @param {object} ctx { cfg, log, now? }
 * @param {{issue:number, round:number, view:object, n:object, ai:boolean, comments:object[], answer?:object}} p
 * @param {object} [deps] { saveTimingRecord }
 */
function recordReleaseTiming(ctx, p, deps = {}) {
    const { cfg } = ctx;
    if (!cfg || !cfg.repoRoot || p.ai || p.n.source === 'ai') return;
    if (!isHumanReleaseRound(p.round, p.view.aiEndRound, p.view.aiStartRound)) return;
    try {
        const check = p.comments.find((c) => c.id === p.view.check.id) || {};
        const a = p.answer || {};
        (deps.saveTimingRecord || saveTimingRecord)(cfg.repoRoot, buildTimingRecord({
            epic: p.issue, round: p.round, requestedAt: check.created_at || check.createdAt, submittedAt: a.submittedAt || (ctx.now ? ctx.now() : Date.now()),
            timing: a.timing, ng: p.n.results.filter((x) => x.verdict === 'ng').length,
        }));
    } catch (e) { if (ctx.log) ctx.log(`#${p.issue}: release timing not saved: ${e.message}`); }
}

/** 押したときに読み直したら、AI が確かめ・直しを始めていた（#6030・D1）。頼まずに断る */
function refuseAiTurn(issue, log) {
    log(`#${issue}: refused (ai-turn): the AI has started checking or fixing`);
    return { status: 409, body: { error: delegateRefusalMessage('ai-turn'), code: 'ai-turn', issue, notNow: true } };
}

/** `POST /release-check/review`。本体は release-review-http.js（このファイルの部品を使うので、呼ぶときに読む） */
function releaseReviewOnce(ctx, body, deps) {
    return require('./release-review-http').releaseReviewOnce(ctx, body, deps);
}

/**
 * `POST /release-check/ai-redo?issue=N` を 1 回受ける（#3944）。人間の回に入ったリリース確認を、新しい決まりの AI の回から
 * やり直す。トラッカーに目印（`<!-- autopilot-release-ai-redo from=N -->`）を Bot で書いてから 🙋 を外す
 * （{@link releaseReviewOnce} と同じく、外すのに失敗しても押し直せば続きから進む。同じ目印はもう一度書かない）。
 * 書くのも外すのも daemon（単一ライター）。人間の回で 🙋 が付いている Release Check の EPIC だけを受ける。
 * @param {object} ctx { cfg, state, log, afterRelease() }
 * @param {number|string} issueRaw
 * @param {object} [deps] I/O の差し替え（releaseHumanGate も）
 * @returns {Promise<{status:number, body:object}>}
 */
async function releaseAiRedoOnce(ctx, issueRaw, deps = {}) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const { cfg, state, log } = ctx;
    const io = { ...defaultIo(), ...deps };
    const item = boardItem(state, issue);
    if (!item) return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue } };
    if (item.aiStatus !== 'Release Check' || !item.hitl) {
        return { status: 409, body: { error: 'not waiting for a release check', code: 'not-release-check', issue } };
    }
    if (state.running && typeof state.running.has === 'function' && state.running.has(issue)) {
        return { status: 409, body: { error: 'a worker is running on this EPIC', code: 'busy', issue, notNow: true } };
    }
    // 止まった EPIC は 🙋 を外しても AI が動かない（#6089）。番の判断は、ほかの口と同じものを使う
    const turn = require('./release-draft-io').turnFor(state, issue);
    if (turn.code === 'halted') {
        log(`#${issue}: release AI redo refused (halted)`);
        return { status: 409, body: { error: 'the EPIC is stopped', code: 'halted', issue, notNow: true, message: turn.note, turn } };
    }
    if (inFlight.has(issue)) return { status: 409, body: { error: 'already sending', code: 'in-flight', issue, notNow: true } };
    inFlight.add(issue);
    try {
        let plan;
        try {
            const comments = await io.listIssueComments(cfg.repo, issue, await io.readToken());
            if (takeFreshTurn(ctx, item, comments)) return refuseAiTurn(issue, log);
            plan = planReleaseAiRedo(comments);
            if (plan.action === 'skip' && plan.reason !== 'already') {
                const error = plan.reason === 'no-check' ? 'the release check has not started yet' : 'already in the AI rounds';
                return { status: 409, body: { error, code: `redo-${plan.reason}`, issue } };
            }
            if (plan.action === 'post') {
                const text = `${releaseAiRedoMarker(plan.from)}\n`
                    + `リリース確認を round ${plan.from} から AI の回でやり直します（#3944）。AI で確かめられるものは autopilot が確かめ、`
                    + 'NG が 0 になったら、人間の回の観点を「相談するもの・AI では確かめられないもの・最後の通しの確認」にまとめ直します。\n'
                    + 'まだ送っていない確認ページの答えは使いません。送った答えは引き継ぎます。';
                await io.postIssueComment(cfg.repo, issue, text, await io.botToken());
            }
        } catch (e) {
            const error = sanitizeForSurface(e.message);
            log(`#${issue}: release AI redo failed: ${error}`);
            return { status: 502, body: { error, issue } };
        }
        const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
        const r = await release(issue, ctx, deps, { intents: [], itemId: item.itemId });
        if (!r.ok) {
            log(`#${issue}: release AI redo: 🙋 release failed: ${r.error}`);
            return { status: 502, body: { error: r.error, issue } };
        }
        setReleaseHandover(state, issue, null, log);
        dropCheckMarks(state, issue, (ctx.now || Date.now)());
        log(`#${issue}: release AI redo from round ${plan.from} (${plan.action}) -> 🙋 released`);
        if (ctx.afterRelease) ctx.afterRelease(issue);
        return { status: 200, body: { ok: true, issue, from: plan.from, action: plan.action } };
    } finally {
        inFlight.delete(issue);
    }
}

/**
 * EPIC を終わらせる（モニターから押したとき・人間が GitHub でマージしたとき・「EPIC を閉じる」の共通）。
 * 🙋 を外して Issue を閉じ、Status=Close・AI Status を空にする。
 *
 * Issue を閉じてから Project を Close にする: 閉じられなかったときに Project だけ Close になると、開いた Issue が
 * 終端の Status に残り、どの口からも閉じられなくなる。閉じられなければ Project は動かさず、「EPIC を閉じる」の材料
 * （PR の番号）を残す（次のボードの更新で取り直すか、人間が押す）。閉じたあとに Project が失敗しても closed-reconcile がそろえる。
 * @param {object} ctx { cfg, state, log }
 * @param {object} item board item
 * @param {object} io I/O
 * @param {string} token Bot のトークン
 * @param {number} [pr] マージ済みの topic → develop の PR（閉じられなかったときの材料）
 * @returns {Promise<string[]>} 失敗した段の理由
 */
async function finishEpicMerge(ctx, item, io, token, pr) {
    const { cfg, state, log } = ctx;
    // 確認が済む前にマージされたときは、残った気になる所を先にフォローアップへ移す（#6080・D25）。閉じると、板から外れてやり直せない
    const held = await require('./release-left').keepLeft(ctx, item, io);
    if (held) return [held];
    const failed = [];
    const intents = releaseMergeCloseIntents();
    const step = async (name, fn) => {
        try { await fn(); return true; } catch (e) { failed.push(`${name}: ${sanitizeForSurface(e.message)}`); return false; }
    };
    await step('hitl', async () => {
        if (!item.hitl && !(item.labels || []).includes(HITL_LABEL)) return;
        await io.editLabels(cfg.repo, item.issue, 'issue', { remove: [HITL_LABEL] }, token);
        item.hitl = false;
        if (Array.isArray(item.labels)) item.labels = item.labels.filter((l) => l !== HITL_LABEL);
    });
    const closed = await step('close', () => io.closeIssue(cfg.repo, item.issue, token));
    if (closed) {
        await step('project', async () => {
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, item.itemId, intents, token);
            item.status = 'Close';
            item.aiStatus = null;
            if (io.patchBoardCache) io.patchBoardCache(state, item.issue, intents);
        });
    }
    // PR はもうマージ済みなので「GitHub で Approve してマージする」の材料は消す
    forgetReleaseMerge(state, item.issue, io);
    if (closed) forgetEpicTopicPr(state, item.issue, io);
    // 板からは消えるので、「本番へ出るのを待っています」をすぐ出せるように覚える（#6031）
    if (closed) noteMergedEpic(state, item, pr, cfg.now ? cfg.now() : Date.now(), { env: io.env, log });
    if (closed) setEpicCloseOffer(state, item, null);
    else if (pr) setEpicCloseOffer(state, item, { pr });
    for (const f of failed) log(`#${item.issue}: EPIC close after merge: ${f}`);
    return failed;
}

/** 「EPIC を閉じる」の材料を置く・消す（board の item にも載せる）。daemon のメモリだけ（ボードの更新で取り直す） */
function setEpicCloseOffer(state, item, offer) {
    if (!state) return;
    const issue = item.issue;
    if (offer) state.epicCloseOffers = { ...(state.epicCloseOffers || {}), [issue]: offer };
    else if (state.epicCloseOffers && state.epicCloseOffers[issue]) {
        state.epicCloseOffers = { ...state.epicCloseOffers };
        delete state.epicCloseOffers[issue];
    }
    const it = boardItem(state, issue);
    for (const x of new Set([item, it].filter(Boolean))) x.epicCloseOffer = offer || null;
}

/**
 * board の item に載せる「EPIC を閉じる」の材料（終端でないときだけ）。
 * @param {object} state
 * @param {{issue:number, status?:string}} it Project の item
 * @returns {object|null}
 */
function epicCloseOfferOf(state, it) {
    if (!it || TERMINAL_STATUSES.has(it.status)) return null;
    return (state.epicCloseOffers && state.epicCloseOffers[it.issue]) || null;
}

/**
 * `POST /release-check/merge-check?issue=N` を 1 回受ける（#3259）。押したときだけトラッカーと PR を読み直し、
 * {@link planReleaseMerge} で確かめる。読むだけで、GitHub に何も書かない（develop へのマージは人間が GitHub で行う）。
 * 通れば PR の URL・確かめた topic の SHA（短い形）・注意（時間の外・workflow のファイル・draft）を返す。
 * @param {object} ctx { cfg, state, log, now }
 * @param {number|string} issueRaw
 * @param {object} [deps] I/O の差し替え
 * @param {{auto?:boolean}} [o] auto は、画面を開いているあいだの自動の確かめ。小さな PR だけが見る（screen-approve-io.js の settle・#6214）
 * @returns {Promise<{status:number, body:object}>}
 */
function releaseMergeCheckOnce(ctx, issueRaw, deps = {}, { auto = false } = {}) {
    const issue = Number(issueRaw);
    const running = checking.get(issue);
    // ほかの窓と重なったら、同じ結果を返す。自動の確かめは「もう一度押すと」で止まっても押す人がいないので、続きを確かめる
    if (running) return auto ? running.then((r) => (r.body.again ? releaseMergeCheckOnce(ctx, issueRaw, deps, { auto }) : r)) : running;
    const p = mergeCheck(ctx, issueRaw, deps, auto).finally(() => checking.delete(issue));
    checking.set(issue, p);
    return p;
}

async function mergeCheck(ctx, issueRaw, deps, auto) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const { cfg, state, log } = ctx;
    const io = { ...defaultIo(), ...deps };
    const item = boardItem(state, issue);
    if (!item) return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue } };
    // EPIC を作らない小さな PR は、会話が PR にある（#6120）
    if (require('./screen-check-io').isSmall(state, issue)) return require('./screen-approve-io').screenMergeCheck(ctx, issue, deps, { auto });
    const turnNow = () => require('./release-draft-io').turnFor(state, issue);
    const no = (code, error, message, more) => ({ status: 409, body: { error, code, issue, notNow: true, message: message || error, turn: turnNow(), ...more } }); // 自動でも確かめるので、断りを失敗の一覧にためない
    if (item.aiStatus !== 'Release Check' || !item.hitl) return no('not-release-check', 'not waiting for a release check', turnNow().note);
    if (state.running && typeof state.running.has === 'function' && state.running.has(issue)) {
        return no('busy', 'a worker is running on this EPIC', turnNow().note);
    }
    const held = mergeCheckHeld(state, issue);
    if (held) return no('talk-waiting', 'waiting for what was asked on the monitor', held);
    const now = turnNow();
    if (now.code === 'halted') return no('halted', 'the EPIC is stopped', now.note);
    if (inFlight.has(issue)) return no('in-flight', 'already sending', 'いま、ほかの操作を送っています。終わるまで待ってください');
    inFlight.add(issue);
    try {
        let plan;
        let words = null;
        let version = null;
        try {
            const readTok = await io.readToken();
            const comments = await io.listIssueComments(cfg.repo, issue, readTok);
            // 板を読んだあとで AI が直し始めていることがある（#6030・D48）。直す前の中身をマージさせない
            const turn = latestTurn(comments, isAutopilotBot);
            const started = takeFreshTurn(ctx, item, comments);
            if (mergeHeldByFix((state.releaseMerges && state.releaseMerges[issue]) || {}, turn)) {
                const fixing = turn.state === 'fixing';
                log(`#${issue}: release merge check refused (${fixing ? 'fixing' : 'fixed-after-ok'})`);
                return no(fixing ? 'fixing' : 'fixed-after-ok', fixing ? '全部 OK のあとで、AI が直しています。直ったら、もう一度確かめてください'
                    : '全部 OK のあとで、AI が直しました。確認ページで、直したところを確かめてください');
            }
            if (started) return refuseAiTurn(issue, log);
            const r = releaseCheckRounds(comments);
            const marker = r.resultComment ? parseReleaseResultMarker(r.resultComment.body) : null;
            let prFeedback = [];
            let unknownFeedback = [];
            let pr = null;
            if (marker && marker.allOk && marker.pr) {
                const src = await io.listPrFeedbackSources(cfg.repo, marker.pr, readTok);
                const handled = handledPrFeedbackRefs({
                    epic: issue, existingBodies: await io.listSubIssueBodies(cfg.repo, issue, readTok), comments,
                });
                // 書きこみの権限がある人のレビュー・コメントだけを直しにする（#2900）
                const permissions = await io.resolvePermissions(cfg.repo,
                    [...(src.reviews || []), ...(src.reviewComments || []), ...(src.issueComments || [])].map((x) => x && x.user), readTok);
                prFeedback = selectPrFeedback({ ...src, handled, permissions });
                // 権限を確かめられなかった人のものは、黙って落とさずに待たせる
                unknownFeedback = unknownPrFeedbackAuthors({ ...src, handled, permissions });
                if (unknownFeedback.length) {
                    log(`#${issue}: release merge check waits: permission unknown for ${unknownFeedback.map((f) => `${f.author}:${f.ref}`).join(', ')}`);
                }
                pr = await io.getEpicMergeFacts(cfg.repo, marker.pr, readTok);
            }
            if (pr && pr.state === 'MERGED') {
                log(`#${issue}: release merge check: PR #${pr.number} is already merged`);
                const turn = require('./release-turn').answerTurn(null, { finished: {} });
                return no('merged', turn.note, null, { turn });
            }
            const readiness = releaseMergeReadiness({ comments, prFeedback, unknownFeedback });
            // マージを待っているあいだに版が変わっていれば、先に合わせる（#6080・D8）
            if (readiness.ready && pr && pr.state === 'OPEN' && pr.number === readiness.pr && shortVersion(pr.headRefOid)) {
                const s = await require('./release-approve-io').settleApproval(ctx, issue, pr.headRefOid, comments, deps);
                if (s.state === 'reopened') return no('version-changed', s.message);
                // 合わせた版だけを、確かめたことにする（合わせているあいだに進んだ版は、planReleaseMerge が head-changed で断る）
                readiness.head = s.head;
            }
            if (pr && readiness.head) {
                version = shortVersion(readiness.head);
                words = approveWords({ pr: pr.number, head: readiness.head, labels: pr.labels || [], files: pr.files });
            }
            plan = planReleaseMerge({ readiness, pr, epic: issue });
        } catch (e) {
            const error = sanitizeForSurface(e.message);
            log(`#${issue}: release merge check failed: ${error}`);
            return { status: 502, body: { error, issue, message: 'いま GitHub を読めないので、確かめられませんでした。少し待つと、もう一度確かめます' } };
        }
        if (plan.action === 'refuse') {
            log(`#${issue}: release merge check refused (${plan.code})`);
            return no(plan.code, plan.reason, null, { words, version });
        }
        log(`#${issue}: release merge check passed for PR #${plan.pr} (${plan.head}) -> the human approves and merges on GitHub`);
        return {
            status: 200,
            body: {
                ok: true, issue, pr: plan.pr, head: plan.head, notes: plan.notes, reason: plan.reason, words, version, turn: turnNow(),
                url: `https://github.com/${cfg.repo}/pull/${plan.pr}`,
            },
        };
    } finally {
        inFlight.delete(issue);
    }
}

/**
 * `POST /release-check/close?issue=N` を 1 回受ける（「EPIC を閉じる」・#2544 の予備の口）。topic → develop の PR は
 * merged なのに EPIC が開いたままのとき。押したときに PR を読み直して確かめてから、{@link finishEpicMerge} と同じ形で閉じる。
 * 開いたままの子は閉じない（確かめの文で見せてある）。
 * @param {object} ctx { cfg, state, log }
 * @param {number|string} issueRaw
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function releaseCloseOnce(ctx, issueRaw, deps = {}) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const { cfg, state, log } = ctx;
    const io = { ...defaultIo(), ...deps };
    const item = boardItem(state, issue);
    if (!item) return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue } };
    const offer = epicCloseOfferOf(state, item);
    if (!offer || !offer.pr) return { status: 409, body: { error: EPIC_CLOSE_REFUSE_TEXT['no-offer'], code: 'no-offer', issue } };
    if (state.running && typeof state.running.has === 'function' && state.running.has(issue)) {
        return { status: 409, body: { error: 'a worker is running on this EPIC', code: 'busy', issue, notNow: true } };
    }
    if (inFlight.has(issue)) return { status: 409, body: { error: 'already sending', code: 'in-flight', issue, notNow: true } };
    inFlight.add(issue);
    try {
        let plan;
        try {
            const facts = await io.getEpicMergeFacts(cfg.repo, offer.pr, await io.readToken(), {}, { files: false });
            plan = planEpicClose({ item, pr: facts, epic: issue });
        } catch (e) {
            const error = sanitizeForSurface(e.message);
            log(`#${issue}: epic close check failed: ${error}`);
            return { status: 502, body: { error, issue } };
        }
        if (plan.action === 'refuse') {
            log(`#${issue}: epic close refused (${plan.code})`);
            return { status: 409, body: { error: plan.reason, code: plan.code, issue } };
        }
        const failed = await finishEpicMerge(ctx, item, io, await io.botToken(), plan.pr);
        log(`#${issue}: EPIC closed from the monitor (PR #${plan.pr} was merged)`);
        if (failed.length) return { status: 502, body: { error: `EPIC を閉じきれませんでした（${failed.join(' / ')}）`, issue, pr: plan.pr, failed } };
        return { status: 200, body: { ok: true, issue, pr: plan.pr, closed: true, failed } };
    } finally {
        inFlight.delete(issue);
    }
}

/**
 * topic → develop の PR を人間が GitHub でマージしていたら、EPIC を終わらせる（#2544）。
 * 見るのは終端でない 🧭 トラッカーで、1 件につき 1 回だけ読む: 覚えた PR（全部 OK の材料・「EPIC を閉じる」の材料）が
 * あればその PR の状態、無ければ topic（子の `autopilot-base:` のキャッシュ）→ develop の merged な PR。
 * Release Check の EPIC は自動で閉じ、ほかの EPIC（古い EPIC・途中で人間がマージしたもの）は開いたままの子が
 * あり得るので「EPIC を閉じる」の材料を置いて人間に確かめる（{@link selectEpicCloseOffers}）。
 * @param {object[]} boardItems
 * @param {object} cfg
 * @param {object} state
 * @param {function} log
 * @param {object} [deps] I/O の差し替え（patchBoardCache も）
 * @returns {Promise<number[]>} 終わらせた EPIC
 */
async function applyReleaseMergedEpics(boardItems, cfg, state, log, deps = {}) {
    const trackers = selectTopicMergeTrackers(boardItems);
    if (!trackers.length) return [];
    const io = { ...defaultIo(), ...deps };
    const directives = state && state.directives instanceof Map ? state.directives : null;
    const baseOf = (n) => (directives && directives.get(n) ? directives.get(n).base : null);
    // 覚えた PR: 「EPIC を閉じる」の材料・全部 OK の材料
    const known = (n) => {
        const x = (state.epicCloseOffers && state.epicCloseOffers[n]) || (state.releaseMerges && state.releaseMerges[n]);
        return x && x.pr ? x.pr : null;
    };
    // daemon が作った/直した topic → develop の PR は、topic の名前を数えられないときだけ使う（#3449。子が全部閉じると
    // 名前を数えられず、確認ページを通さずにマージされると全部 OK の材料も無い）。名前が分かるときは topic から探し、
    // 人間が PR を作り直してマージした場合も見落とさない
    const remembered = (n) => {
        const x = state.epicTopicPrs && state.epicTopicPrs[n];
        return x && x.pr ? x.pr : null;
    };
    const lookups = trackers.map((t) => {
        const topic = epicTopicBranch(t.issue, boardItems, baseOf);
        return { t, pr: known(t.issue) || (topic ? null : remembered(t.issue)), topic };
    }).filter((x) => x.pr || x.topic);
    if (!lookups.length) return [];
    const readTok = await io.readToken();
    const merged = {};
    for (const { t, pr, topic } of lookups) {
        try {
            if (pr) {
                const facts = await io.getEpicMergeFacts(cfg.repo, pr, readTok, {}, { files: false });
                if (facts && facts.state === 'MERGED' && facts.baseRefName === 'develop') merged[t.issue] = pr;
            } else {
                const n = await io.findMergedTopicPr(cfg.repo, topic, 'develop', readTok);
                if (n) merged[t.issue] = n;
            }
        } catch (e) {
            log(`#${t.issue}: merged topic PR lookup failed: ${sanitizeForSurface(e.message)}`);
        }
    }
    for (const [issue, offer] of Object.entries(selectEpicCloseOffers(boardItems, merged))) {
        const item = trackers.find((t) => t.issue === Number(issue));
        if (!(state.epicCloseOffers && state.epicCloseOffers[issue])) log(`#${issue}: topic → develop PR #${offer.pr} is merged -> offer "close the EPIC"`);
        setEpicCloseOffer(state, item, offer);
    }
    const targets = selectMergedReleaseEpics(boardItems, merged);
    if (!targets.length) return [];
    const token = await io.botToken();
    const done = [];
    for (const { item, pr } of targets) {
        log(`#${item.issue}: topic → develop PR #${pr} was merged -> close the EPIC`);
        const failed = await finishEpicMerge({ cfg, state, log }, item, io, token, pr);
        if (!failed.length) done.push(item.issue);
    }
    return done;
}

/** 全部 OK の材料の状態ファイル（daemon の再起動をまたいで「GitHub で Approve してマージする」を出し続ける） */
function releaseMergesPath(env) { return path.join(stateDir(env), 'release-check-merges.json'); }

/** 全部 OK の材料を読む。無い・壊れているときは空 */
function loadReleaseMerges(deps = {}) {
    try {
        const v = JSON.parse((deps.readFileSync || fs.readFileSync)(releaseMergesPath(deps.env), 'utf8'));
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

function saveReleaseMerges(merges, deps = {}) {
    const file = releaseMergesPath(deps.env);
    (deps.mkdirSync || fs.mkdirSync)(path.dirname(file), { recursive: true });
    (deps.writeFileSync || fs.writeFileSync)(file, JSON.stringify(merges, null, 2));
}

/**
 * release-check の結果から、モニターの「GitHub で Approve してマージする」を出す材料を覚える（全部 OK のときだけ。
 * ほかの結果なら消す）。board のキャッシュにも載せる。押したときは daemon が改めて確かめる。
 * @returns {boolean} 変わったか
 */
function rememberReleaseMerge(state, issue, result, log = () => {}, deps = {}) {
    const found = releaseMergeCandidate(result);
    // いつ全部 OK になったか。そのあとで直したら、確かめ直すまでマージへ進めない（epic-turn.js の mergeHeldByFix・#6030）
    return setReleaseMerge(state, issue, found && deps.now ? { ...found, at: deps.now } : found, log, deps);
}

/** 全部 OK の材料を置きかえる（null なら消す）。変わったら true */
function setReleaseMerge(state, issue, cand, log = () => {}, deps = {}) {
    const cur = state.releaseMerges && state.releaseMerges[issue];
    if (!cand && !cur) return false;
    if (cand && cur && JSON.stringify(cand) === JSON.stringify(cur)) return false;
    state.releaseMerges = { ...(state.releaseMerges || {}) };
    if (cand) state.releaseMerges[issue] = cand;
    else delete state.releaseMerges[issue];
    const it = boardItem(state, issue);
    if (it) it.releaseMerge = cand;
    try { saveReleaseMerges(state.releaseMerges, deps); } catch (e) { log(`#${issue}: release merge save failed: ${e.message}`); }
    if (cand) log(`#${issue}: release check all OK -> PR #${cand.pr} can be merged from the monitor`);
    return true;
}

/**
 * 人間の回が全部 OK なら、topic → develop の PR の draft を外す（人間がすぐ Approve してマージできるように）。
 * 🧭 トラッカーの PR は Status の投影（daemon.js の applyPrProjection）の対象外なので、ここで外す。
 * 外すのは、確かめた版（headSha）のままの、develop 宛ての open な draft だけ。マージはしない（人間が行う）。
 * 失敗しても結果の扱いは止めない（モニターの確かめが「draft です」と案内する）。
 * @returns {Promise<boolean>} 外したか
 */
async function readyReleasePr(issue, result, cfg, log = () => {}, deps = {}) {
    const cand = releaseMergeCandidate(result);
    if (!cand) return false;
    const io = { ...defaultIo(), ...deps };
    try {
        const pr = await io.getEpicMergeFacts(cfg.repo, cand.pr, await io.readToken(), {}, { files: false });
        if (!pr || !pr.isDraft || pr.state !== 'OPEN' || pr.baseRefName !== 'develop') return false;
        if (!pr.headRefOid || !String(pr.headRefOid).toLowerCase().startsWith(cand.head)) return false;
        await io.setPrDraft(cfg.repo, cand.pr, 'ready', await io.botToken());
        log(`#${issue}: release check all OK -> PR #${cand.pr} is ready for review`);
        return true;
    } catch (e) {
        log(`#${issue}: PR #${cand.pr} could not be marked ready: ${sanitizeForSurface(e.message)}`);
        return false;
    }
}

/** 見つけた代わりの案の状態ファイル（案のコメントが板の 10 件の外に出たあとで daemon を起動し直しても、案が返ったと出し続ける・#6101） */
function releasePlansPath(env) { return path.join(stateDir(env), 'release-check-plans.json'); }

/** 見つけた案を読む。無い・壊れているときは空（板のコメントから見つけ直す） */
function loadReleasePlans(deps = {}) {
    try {
        const v = JSON.parse((deps.readFileSync || fs.readFileSync)(releasePlansPath(deps.env), 'utf8'));
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

/** 見つけた案を覚える（null なら忘れる）。同じなら書かない。書けなくても、メモリの値で動き続ける */
function setReleasePlan(state, issue, plan, log = () => {}, deps = {}) {
    const now = state.releasePlans || {};
    if (JSON.stringify(now[issue] || null) === JSON.stringify(plan)) return;
    state.releasePlans = { ...now, [issue]: plan };
    if (!plan) delete state.releasePlans[issue];
    if (!state.persistReleasePlans) return;
    try {
        const file = releasePlansPath(deps.env);
        (deps.mkdirSync || fs.mkdirSync)(path.dirname(file), { recursive: true });
        (deps.writeFileSync || fs.writeFileSync)(file, JSON.stringify(state.releasePlans, null, 2));
    } catch (e) { log(`#${issue}: release plan save failed: ${e.message}`); }
}

/** 材料を消す（EPIC を終わらせたあと） */
function forgetReleaseMerge(state, issue, deps = {}) {
    setReleasePlan(state, issue, null, undefined, deps);
    if (!state.releaseMerges || !state.releaseMerges[issue]) return;
    state.releaseMerges = { ...state.releaseMerges };
    delete state.releaseMerges[issue];
    const it = boardItem(state, issue);
    if (it) it.releaseMerge = null;
    try { saveReleaseMerges(state.releaseMerges, deps); } catch { /* 次の結果で上書きされる */ }
}

/** daemon が作った・直した topic → develop の PR の状態ファイル（EPIC ごと・#3449） */
function epicTopicPrsPath(env) { return path.join(stateDir(env), 'epic-topic-prs.json'); }

/**
 * 覚えた topic → develop の PR を読む。無い・壊れているときは空。
 * @param {object} [deps] { env, readFileSync }
 * @returns {object} `{ "<epic>": {pr, topic} }`
 */
function loadEpicTopicPrs(deps = {}) {
    try {
        const v = JSON.parse((deps.readFileSync || fs.readFileSync)(epicTopicPrsPath(deps.env), 'utf8'));
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

function saveEpicTopicPrs(prs, deps = {}) {
    const file = epicTopicPrsPath(deps.env);
    (deps.mkdirSync || fs.mkdirSync)(path.dirname(file), { recursive: true });
    (deps.writeFileSync || fs.writeFileSync)(file, JSON.stringify(prs, null, 2));
}

/**
 * daemon が作った・直した topic → develop の PR を EPIC ごとに覚える（#3449）。子が全部閉じて topic の名前を数えられなく
 * なっても、{@link applyReleaseMergedEpics} がこの PR の merged を見て EPIC を閉じられる。同じなら書かない。
 * @param {object} state
 * @param {number} epic
 * @param {number} pr
 * @param {string} topic
 * @param {function} [log]
 * @param {object} [deps] { env, writeFileSync, mkdirSync }
 * @returns {boolean} 変わったか
 */
function rememberEpicTopicPr(state, epic, pr, topic, log = () => {}, deps = {}) {
    if (!state || !epic || !pr) return false;
    const cur = state.epicTopicPrs && state.epicTopicPrs[epic];
    if (cur && cur.pr === pr && cur.topic === (topic || null)) return false;
    state.epicTopicPrs = { ...(state.epicTopicPrs || {}), [epic]: { pr, topic: topic || null } };
    try { saveEpicTopicPrs(state.epicTopicPrs, deps); } catch (e) { log(`#${epic}: topic PR save failed: ${e.message}`); }
    return true;
}

/** 板といっしょに読む topic → develop の PR の番号（#6142）。全部 OK でマージを待っていれば、確かめた PR を見る。分からなければ null */
function topicPrNumber(state, it) {
    const merge = it.aiStatus === 'Release Check' && it.hitlLabel ? state.releaseMerges && state.releaseMerges[it.issue] : null;
    const { pr } = merge || (state.epicTopicPrs && state.epicTopicPrs[it.issue]) || {};
    return Number.isInteger(pr) && pr > 0 ? pr : null;
}

/** 板の行に載せる topic → develop の PR。読めなかった・番号が変わったばかりなら、番号だけを持つ（state は null） */
function topicPrRow(number, read) {
    if (!number) return null;
    return read && read.number === number ? read : { number, state: null };
}

/** 覚えた topic → develop の PR を忘れる（EPIC を閉じたあと） */
function forgetEpicTopicPr(state, epic, deps = {}) {
    if (!state.epicTopicPrs || !state.epicTopicPrs[epic]) return;
    state.epicTopicPrs = { ...state.epicTopicPrs };
    delete state.epicTopicPrs[epic];
    try { saveEpicTopicPrs(state.epicTopicPrs, deps); } catch { /* 次に覚えるときに上書きされる */ }
}

/**
 * board の item に載せる材料（Release Check + 🙋 のときだけ）。いまの版への代わりの案が返っていれば、その番号を plan に足す（#6101）。
 * 案は、板を読む 1 回の問い合わせに入っているコメントから見つけ、ほかのコメントに押し出されても分かるように覚えておく（GitHub の読み取りを増やさない）。
 * @param {object} state releasePlans（見つけた案）を書く
 * @param {{issue:number, aiStatus?:string, hitlLabel?:boolean}} it Project の item
 * @param {object[]} [comments] phases.js の normalizeBoardEnrichment の releaseComments
 * @param {function} [log]
 * @param {object} [deps] { env, writeFileSync, mkdirSync }
 * @returns {object|null}
 */
function releaseMergeOf(state, it, comments, log, deps) {
    if (!it || it.aiStatus !== 'Release Check' || !it.hitlLabel) return null;
    const merge = (state.releaseMerges && state.releaseMerges[it.issue]) || null;
    if (!merge) return null;
    const found = planBack(comments, merge);
    if (found) setReleasePlan(state, it.issue, found, log, deps);
    const plan = (state.releasePlans || {})[it.issue];
    return plan && plan.round === merge.round && sameVersion(plan.head, merge.head) ? { ...merge, plan: plan.n } : merge;
}

/** 答えを渡した記録（トラッカーのコメントの 1 行目）。`state` は sent（渡した）か undone（取り消した）。書くのは daemon だけ */
function releaseHandoverMarker(state) { return `<!-- autopilot-release-handover state=${state} -->`; }

/** 答えを渡した EPIC の状態ファイル（daemon の再起動をまたいで残す） */
function releaseHandoversPath(env) { return path.join(stateDir(env), 'release-handovers.json'); }

function loadReleaseHandovers(deps = {}) {
    try {
        const v = JSON.parse((deps.readFileSync || fs.readFileSync)(releaseHandoversPath(deps.env), 'utf8'));
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

/**
 * 人間が答えを AI に渡したことを覚える・忘れる（#5614）。worker が読み終わるまで、モニターの「AI に渡した」に出し、
 * 軽い作業・直しと同じ段として先に始める。
 * @param {object} state
 * @param {number} issue
 * @param {{at:number}|null} handover null なら忘れる
 * @param {function} [log]
 * @param {object} [deps] { env, writeFileSync, mkdirSync }
 */
function setReleaseHandover(state, issue, handover, log = () => {}, deps = {}) {
    const now = state.releaseHandovers || {};
    if (!handover && !now[issue]) return;
    state.releaseHandovers = { ...now, [issue]: handover };
    if (!handover) delete state.releaseHandovers[issue];
    const it = boardItem(state, issue);
    if (it) it.releaseHandover = handover;
    if (handover) dropCheckMarks(state, issue, handover.at); // 前の確かめの印で、人間の番に戻さない（#6030・D22）
    if (!state.persistReleaseHandovers && !deps.writeFileSync) return;
    try {
        const file = releaseHandoversPath(deps.env);
        (deps.mkdirSync || fs.mkdirSync)(path.dirname(file), { recursive: true });
        (deps.writeFileSync || fs.writeFileSync)(file, JSON.stringify(state.releaseHandovers, null, 2));
    } catch (e) { log(`#${issue}: release handover save failed: ${e.message}`); }
}

/** board の item に載せる「答えを渡した」。🙋 が戻った・リリース確認でなくなったものには載せない */
function releaseHandoverOf(state, it) {
    if (!it || it.aiStatus !== 'Release Check' || it.hitlLabel) return null;
    return (state.releaseHandovers && state.releaseHandovers[it.issue]) || null;
}

/**
 * `POST /release-check/undo?issue=N` を 1 回受ける（#5614）。渡した答えを AI がまだ読み始めていなければ、🙋 を付け直して
 * 「確認ページを開く / 答えを AI に渡す」から選び直せるようにする。確認ページの答えには触らない。
 * @param {object} ctx { cfg, state, log }
 * @param {number|string} issueRaw
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function releaseUndoOnce(ctx, issueRaw, deps = {}) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const { cfg, state, log } = ctx;
    const io = { ...defaultIo(), ...deps };
    const item = boardItem(state, issue);
    if (!item) return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue } };
    if (item.aiStatus !== 'Release Check' || !(state.releaseHandovers && state.releaseHandovers[issue])) {
        return { status: 409, body: { error: 'no answer has been handed over', code: 'no-handover', issue, message: 'AI に渡した答えがありません。モニターを更新して、状態を確かめてください' } };
    }
    if (state.running && state.running.has(issue)) {
        return { status: 409, body: { error: 'a worker is running on this EPIC', code: 'busy', issue, notNow: true, message: 'AI がもう答えを読み始めています。終わるのを待ってください' } };
    }
    if (inFlight.has(issue)) return { status: 409, body: { error: 'already sending', code: 'in-flight', issue, notNow: true } };
    inFlight.add(issue);
    try {
        const token = await io.botToken();
        await io.editLabels(cfg.repo, issue, 'issue', { add: [HITL_LABEL] }, token);
        if (state.monitorReleases) delete state.monitorReleases[issue];
        setReleaseHandover(state, issue, null, log, deps);
        item.hitl = true;
        item.hitlLabel = true;
        // 🙋 が無いあいだに板を読み直すと消えている。［まだ出さない］の取り消しは「認める」に戻す（#6080）
        item.releaseMerge = releaseMergeOf(state, item);
        if (Array.isArray(item.labels) && !item.labels.includes(HITL_LABEL)) item.labels = [...item.labels, HITL_LABEL];
        log(`#${issue}: release handover undone -> 🙋`);
        // 記録が書けなくても、取り消しは済んでいる
        await io.postIssueComment(cfg.repo, issue, `${releaseHandoverMarker('undone')}\n↩ ${deps.undoText || '人間がモニターで、答えを AI に渡すのを取り消しました。もう一度渡すまで、AI は進めません。'}`, token)
            .catch((e) => log(`#${issue}: release undo comment failed: ${sanitizeForSurface(e.message)}`));
        return { status: 200, body: { ok: true, issue } };
    } catch (e) {
        const error = sanitizeForSurface(e.message);
        log(`#${issue}: release undo failed: ${error}`);
        return { status: 502, body: { error, issue } };
    } finally {
        inFlight.delete(issue);
    }
}

/** 確認ページの URL の状態ファイル（daemon の再起動をまたいで残す） */
function releasePagesPath(env) { return path.join(stateDir(env), 'release-check-pages.json'); }

/**
 * 確認ページの URL を読む。無い・壊れているときは空。
 * @param {object} [deps] { env, readFileSync }
 * @returns {object} `{ "<epic>": {url, round, updatedAt} }`
 */
function loadReleasePages(deps = {}) {
    try {
        const v = JSON.parse((deps.readFileSync || fs.readFileSync)(releasePagesPath(deps.env), 'utf8'));
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

function saveReleasePages(pages, deps = {}) {
    const file = releasePagesPath(deps.env);
    (deps.mkdirSync || fs.mkdirSync)(path.dirname(file), { recursive: true });
    (deps.writeFileSync || fs.writeFileSync)(file, JSON.stringify(pages, null, 2));
}

/** テンプレートの場所。daemon のスナップショットにあればそれ、無ければ repo（current-status と同じ） */
function releasePageTemplateDir(cfg = {}) {
    const snap = cfg.snapshotDir && path.join(cfg.snapshotDir, 'templates', 'release-check');
    if (snap && fs.existsSync(snap)) return snap;
    return path.join(__dirname, '..', 'templates', 'release-check');
}

/**
 * release-check の worker に足す環境変数。URL が空なら初回（worker が新しく作る）。
 * @param {object} state daemon の state（releasePages）
 * @param {number} issue トラッカーの番号
 * @param {object} cfg
 * @returns {object}
 */
function releasePageEnv(state, issue, cfg = {}) {
    return {
        AUTOPILOT_ARTIFACT_URL: releasePageUrl(state.releasePages, issue) || '',
        AUTOPILOT_RELEASE_PAGE_TEMPLATE: path.join(releasePageTemplateDir(cfg), 'template.html'),
        AUTOPILOT_RELEASE_PAGE_RENDER: path.join(__dirname, '..', 'bin', 'release-page-render.js'),
        AUTOPILOT_RELEASE_PAGE_ANSWER: path.join(__dirname, '..', 'bin', 'release-page-answer.js'),
        // 送ったあとの「モニターで開く」（#2687）。この EPIC の行で探した状態で開く
        AUTOPILOT_MONITOR_URL: releaseMonitorUrl(Number(cfg.port) || 8787, issue) || '',
    };
}

/**
 * worker の結果の `artifactUrl` を覚え、状態ファイルと board のキャッシュ（「作業机」のボタン）に載せる。
 * 同じ EPIC の 2 回目からは同じ場所を上書きする（URL が変わらなければ値もそのまま）。
 * @param {object} state
 * @param {number} issue
 * @param {object} result 結果ファイル（`artifactUrl`・`round`）
 * @param {number} now
 * @param {function} [log]
 * @param {object} [deps] { env, writeFileSync, mkdirSync }
 * @returns {boolean} 覚えたか
 */
function rememberReleasePage(state, issue, result, now, log = () => {}, deps = {}) {
    const r = result || {};
    const plan = planReleasePageState(state.releasePages, { issue, round: r.round, artifactUrl: r.artifactUrl, now });
    if (!plan.changed) return false;
    state.releasePages = plan.pages;
    const it = boardItem(state, issue);
    if (it) it.releasePageUrl = plan.pages[issue].url;
    try { saveReleasePages(plan.pages, deps); } catch (e) { log(`#${issue}: release page save failed: ${e.message}`); }
    log(`#${issue}: release page ${plan.pages[issue].url}`);
    return true;
}

/**
 * claude.ai のページの答えが、前の版を見たもので、そのあと観点に関わる所が変わっているか（D26）。関わらない変更なら受け取る
 * （ページは、関わる所が変わったときにだけ作り直すので、全部を断ると、ページからは二度と送れなくなる）。
 * @returns {Promise<{from:string, to:string, points:string[]}|null>}
 */
async function staleAnswer({ cfg }, { round, points, version, comments, answer, pr }, io) {
    if (!version) {
        // 版を持たない前からのページ: 送ったあとに確かめ直しが始まっていれば、前の版を見た答え
        const at = Number(answer.submittedAt) || Infinity;
        return pendingRecheck(comments.filter((c) => !c.created_at || Date.parse(c.created_at) > at), round);
    }
    const head = pr ? (await io.getPrInfo(cfg.repo, pr, await io.readToken())).headSha : null;
    if (!shortVersion(head) || sameVersion(version, head)) return null;
    const between = io.changeBetween || require('./release-version-io').changeBetween;
    const ids = touchedPoints(points.map((x) => ({ id: x.id, files: pointFiles(x.body) })), await between(cfg.repoRoot, version, head)).ids;
    return ids.length ? { from: version, to: shortVersion(head), points: ids } : null;
}

/**
 * 確認ページで送られた答え（db の文書）を、モニターの結果と同じ目印のコメントとしてトラッカーに Bot で書く。
 * release-check の worker が ArtifactData で読んだ文書を渡す（daemon は db を読めない）。🙋 は外さない
 * （worker は 🙋 が外れて起きている）。同じ round の結果が既にあれば書かない（モニターから先に送った場合も）。
 * @param {{cfg:object}} ctx
 * @param {{issue:number, answer:object, source?:string}} p answer は db の文書の中身。source が `ai` なら、AI の回
 *   （release-check.js の isAiReleaseRound・#3911）で worker が自分で確かめた答え（db には無く、worker がファイルで渡す）
 * @param {object} [deps] I/O の差し替え（listIssueComments / postIssueComment / readToken / botToken）
 * @returns {Promise<{ok:boolean, action?:'post'|'skip'|'none', round?:number, error?:string, ng?:number}>}
 *   action=none は送った答えがその round に無い（下書きのまま・round が違う）。action=incomplete は、人間の回で答えていない観点
 *   （missing）がある。書くと答えていない観点まで「よい」と扱われるので、書かずに人間に返す（#6076）
 */
async function postReleasePageAnswer(ctx, p, deps = {}) {
    const { cfg } = ctx;
    const io = { ...defaultIo(), ...deps };
    const comments = await io.listIssueComments(cfg.repo, p.issue, await io.readToken());
    const view = releaseCheckView(comments);
    if (!view.check) return { ok: false, error: 'no release check comment' };
    const round = view.check.round;
    const ai = p.source === 'ai';
    // AI が書いた答えは AI の回だけ受ける（人間の回に AI が判定を書いて、人間の確認を飛ばさない）
    if (ai && !isAiReleaseRound(round, view.aiEndRound, view.aiStartRound)) return { ok: false, error: `round ${round} is not an AI round`, round };
    const body = answerToReviewBody(p.answer, { issue: p.issue, round });
    if (!body) return { ok: true, action: 'none', round };
    const n = normalizeReleaseReviewBody({ ...body, source: ai ? 'ai' : 'page' });
    if (!n.ok) return { ok: false, error: n.error, round };
    const post = planReleaseReviewPost(comments, round);
    if (!ai && post.action === 'post' && isHumanReleaseRound(round, view.aiEndRound, view.aiStartRound)) {
        const missing = missingPoints(view.check.points, n.results.map((r) => r.id));
        if (missing.length) return { ok: true, action: 'incomplete', round, missing };
        const old = await staleAnswer(ctx, { ...p, round, points: view.check.points, version: n.version, comments }, io);
        if (old) return { ok: true, action: 'stale-version', round, ...old };
    }
    if (post.action === 'post') {
        const text = renderReleaseReviewComment({
            round, results: n.results, comment: n.comment, decisions: n.decisions, source: n.source, login: ai ? null : cfg.assignee || null,
            shownDecisions: n.shownDecisions, version: n.version,
        });
        await io.postIssueComment(cfg.repo, p.issue, text, await io.botToken());
    }
    recordReleaseDrafts(ctx, { issue: p.issue, round, view, n, ai }, deps);
    recordReleaseTiming(ctx, { issue: p.issue, round, view, n, ai, comments, answer: p.answer }, deps);
    return { ok: true, action: post.action, round, ng: n.results.filter((x) => x.verdict === 'ng').length };
}

/** JSON の POST を読む（大きすぎる body は断る） */
function readJson(req, max, cb) {
    let size = 0;
    const chunks = [];
    let over = false;
    req.on('data', (c) => { size += c.length; if (size > max) over = true; else chunks.push(c); });
    req.on('end', () => {
        if (over) return cb(new Error('body too large'));
        try { cb(null, JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { cb(e); }
    });
}

/**
 * daemon の HTTP に `GET /release-check`・`POST /release-check/review`・`POST /release-check/merge-check`・`POST /release-check/close`・`POST /release-check/ai-redo`（#3944）を足す。扱ったら true を返す。
 * @param {object} req
 * @param {object} res
 * @param {URL} url
 * @param {object} ctx { cfg, state, log, now, afterRelease, deps }
 * @returns {boolean}
 */
function handleReleaseCheckHttp(req, res, url, ctx) {
    const paths = ['/release-check', '/release-check/review', '/release-check/merge-check', '/release-check/close', '/release-check/ai-redo',
        '/release-check/undo', '/release-check/draft'];
    if (!ctx || !paths.includes(url.pathname)) return false;
    const send = (code, obj) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(obj));
    };
    const fail = (e) => send(500, { error: String((e && e.message) || e) });
    if (url.pathname === '/release-check') {
        if (req.method !== 'GET') { send(405, { error: 'method not allowed' }); return true; }
        releaseCheckViewOnce(ctx, url.searchParams.get('issue'), ctx.deps).then((r) => send(r.status, r.body)).catch(fail);
        return true;
    }
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    readJson(req, 512 * 1024, (err, body) => {
        if (err) return send(400, { error: `bad body: ${err.message}`, message: '書いた言葉が長すぎて、受け取れませんでした。短くしてください。書いたものは、この画面に残っています。' });
        if (url.pathname === '/release-check/draft') { const r = require('./release-draft-io').draftOnce(ctx, body); return send(r.status, r.body); }
        const issue = url.searchParams.get('issue');
        const run = url.pathname === '/release-check/merge-check' ? releaseMergeCheckOnce(ctx, issue, ctx.deps, { auto: url.searchParams.get('auto') === '1' })
            : url.pathname === '/release-check/close' ? releaseCloseOnce(ctx, issue, ctx.deps)
                : url.pathname === '/release-check/ai-redo' ? releaseAiRedoOnce(ctx, issue, ctx.deps)
                    : url.pathname === '/release-check/undo' ? releaseUndoOnce(ctx, issue, ctx.deps)
                        : releaseReviewOnce(ctx, body, ctx.deps);
        run.then((r) => send(r.status, r.body)).catch(fail);
    });
    return true;
}

module.exports = {
    defaultIo, inFlight, checking, recordReleaseDrafts, recordReleaseTiming, releaseHandoverMarker, loadReleaseHandovers, setReleaseHandover, releaseHandoverOf, releaseUndoOnce,
    applyReleaseCheckEntries, releaseCheckViewOnce, releaseReviewOnce, releaseAiRedoOnce, handleReleaseCheckHttp, rememberPreview,
    releasePagesPath, loadReleasePages, saveReleasePages, releasePageTemplateDir, releasePageEnv, rememberReleasePage,
    postReleasePageAnswer, releaseMergeCheckOnce, applyReleaseMergedEpics, finishEpicMerge, releaseMergesPath, loadReleaseMerges,
    epicTopicPrsPath, loadEpicTopicPrs, rememberEpicTopicPr, forgetEpicTopicPr, topicPrNumber, topicPrRow,
    saveReleaseMerges, rememberReleaseMerge, setReleaseMerge, readyReleasePr, forgetReleaseMerge, loadReleasePlans, releaseMergeOf, releaseCloseOnce, epicCloseOfferOf,
};
