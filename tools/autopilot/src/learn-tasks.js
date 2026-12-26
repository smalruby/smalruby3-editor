'use strict';
/**
 * learn-tasks.js — 学び（M6 / R1）とタスク（E1）の I/O（EPIC #2384）。
 *
 * 判断は純粋関数（`learnings.js`・`credentials.js` など）に置き、ここは置き場の読み書き・worker の起動・
 * GitHub（project.js 経由）・HTTP の口だけを持つ。次の 3 か所だけでつなぐ:
 *  - task-issues-io.js が、予定の来た組みこみのタスクを {@link runBuiltinTask} で動かす（#4646）
 *  - startHttp の先頭で {@link handleLearnTasksHttp}（`/learnings*` と `/tasks*`）
 *  - モニターは `monitor-learn-tasks.js` の HTML / JS を埋め込む
 *
 * 学びはメモリ（`state.learnTasks`）と、gitignore された tmp/ のファイルに持つ:
 *  - 学び: `tmp/autopilot-learnings/<id>.json`（1 件 1 ファイル）と `.pr.json`（作った PR）・`.review.json`（学びの見直し・#4488）
 * タスクの定義と記録は Issue（Kind=Task）が正で、手元のファイルに持たない（#4646）。組みこみのタスクも、前に作った Issue を
 * 毎回 Bot の目印から見つけ直す。
 */

const fs = require('fs');
const { StringDecoder } = require('string_decoder');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const project = require('./project');
const { readResultFile } = require('./contract');
const { sanitizeForSurface, HITL_LABEL, AUTOPILOT_LABEL, ownsItem, isTaskItem, issueTrustPlan, issueTrustLogins } = require('./phases');
const { isArtifactUrl } = require('./current-status');
const L = require('./learnings');
const C = require('./credentials');
const credentialsIo = require('./credentials-io');
const J = require('./judgment-ledger');
const judgmentIo = require('./judgment-ledger-io');
const SEO = require('./seo-monthly');
const WX = require('./weekly-x-post');
const R = require('./recheck');
const TI = require('./task-issues');

const execFileP = promisify(execFile);

/** タスクを同時にいくつ走らせるか（Issue の worker とは別に数える） */
const DEFAULT_TASK_CONCURRENCY = 1;

function rootOf(cfg) {
    return (cfg && cfg.repoRoot) || project.REPO_ROOT;
}

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
    fs.renameSync(tmp, file);
}

function lt(state) {
    if (!state.learnTasks) {
        state.learnTasks = {
            taskRuns: new Map(), recheckWaiting: [], learningsBusy: null, lastLearningsError: null,
        };
    }
    return state.learnTasks;
}

// ---------------------------------------------------------------- 学び（置き場）

function learningsDir(root) {
    return path.join(root, L.LEARNINGS_DIR);
}

/** ためた学びを全部読む（壊れたファイルは飛ばす） */
function listLearnings(root) {
    const dir = learningsDir(root);
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')); } catch { return []; }
    const out = [];
    for (const n of names) {
        const e = readJson(path.join(dir, n), null);
        if (e && L.validateLearning(e).ok) out.push(e);
    }
    return out.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

/**
 * 学びを 1 件ためる。指揮役（autopilot スキル）が決定ページの答えを反映したあと、
 * `POST /learnings` か `tools/autopilot/bin/autopilot-learn` で呼ぶ。
 */
function addLearning(root, input, nowMs, suffix) {
    const entry = L.newLearningEntry(input, { nowMs, suffix: suffix || Math.random().toString(36).slice(2, 8) });
    const v = L.validateLearning(entry);
    if (!v.ok) return { ok: false, errors: v.errors };
    writeJson(path.join(learningsDir(root), L.learningFileName(entry)), entry);
    return { ok: true, entry };
}

function seenPath(root) {
    return path.join(learningsDir(root), L.LEARNINGS_SEEN_FILE);
}

/**
 * 下書きの学びをためる（#4512）。出どころと ref の鍵を `.seen.json` に覚え、同じ答えを 2 度ためない
 * （学びを PR にして置き場から消したあとも鍵は残る）。判断は learnings.js の `planDraftLearnings`。
 * @param {string} root main checkout
 * @param {object[]} inputs {@link L.newLearningEntry} の input（source.origin と source.ref が要る。`draft: false` でなければ下書きにする）
 * @param {number} nowMs
 * @returns {{added: object[], skipped: number, errors: string[]}} skipped は鍵が無い・もうためてあるもの。
 *   errors は形が悪くてためられなかったもの（鍵は覚えないので、直せばためられる）
 */
function addDraftLearnings(root, inputs, nowMs) {
    const prev = readJson(seenPath(root), {});
    const seenKeys = Array.isArray(prev && prev.keys) ? prev.keys : [];
    const plan = L.planDraftLearnings(inputs, seenKeys);
    if (!plan.add.length) return { added: [], skipped: plan.skipped, errors: [] };
    const added = [];
    const keys = [];
    const errors = [];
    plan.add.forEach((input, i) => {
        const r = addLearning(root, { ...input, draft: input.draft !== false }, nowMs, `d${i}${Math.random().toString(36).slice(2, 7)}`);
        if (r.ok) { added.push(r.entry); keys.push(plan.keys[i]); } else errors.push(...r.errors);
    });
    if (keys.length) writeJson(seenPath(root), { keys: L.nextSeenKeys(seenKeys, keys) });
    return { added, skipped: plan.skipped, errors };
}

/**
 * 下書きをためて、失敗しても投げない（答えの受け付け・結果の反映を止めない）。ためたらログに出す。
 * @param {string} root
 * @param {object[]} inputs
 * @param {number} nowMs
 * @param {function} [log]
 * @param {string} [what] ログの名前
 * @returns {{added: object[], skipped: number}}
 */
function recordDraftLearnings(root, inputs, nowMs, log, what) {
    if (!inputs || !inputs.length) return { added: [], skipped: 0 };
    try {
        const r = addDraftLearnings(root, inputs, nowMs);
        if (r.added.length && log) log(`learnings: ${what || 'drafts'} から下書きの学びを ${r.added.length} 件ためました`);
        if (r.errors.length && log) log(`learnings: ${what || 'drafts'} の下書きの形が悪くてためられませんでした: ${sanitizeForSurface(r.errors.join('; '), 200)}`);
        return r;
    } catch (e) {
        if (log) log(`learnings: ${what || 'drafts'} の下書きをためられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        return { added: [], skipped: inputs.length };
    }
}

/** モニターの質問の答え（#4512 の 3・4）から下書きをためる。daemon の `POST /answer` が答えを書けたあとに呼ぶ */
function recordMonitorAnswerDrafts(root, issue, entry, records, nowMs, log) {
    return recordDraftLearnings(root, L.draftsFromMonitorAnswer(issue, entry, records), nowMs, log, `#${issue} のモニターの答え`);
}

/** worker の結果の `learningDrafts`（#4512 の 5）から下書きをためる。daemon が結果を反映したあとに呼ぶ */
function recordResultDrafts(root, issue, result, nowMs, log) {
    return recordDraftLearnings(root, L.draftsFromResult(issue, result), nowMs, log, `#${issue} の結果`);
}

/** 確認ページ・モニターの「確認の結果を書く」の答え（#4512 の 1・2）から下書きをためる */
function recordReleaseAnswerDrafts(root, p, nowMs, log) {
    return recordDraftLearnings(root, L.draftsFromReleaseAnswer(p), nowMs, log, `#${p && p.epic} の確認の結果`);
}

function prRecordPath(root) {
    return path.join(learningsDir(root), L.LEARNINGS_PR_FILE);
}

function readPrRecord(root) {
    return readJson(prRecordPath(root), null);
}

function removeLearnings(root, ids) {
    for (const id of ids || []) {
        try { fs.rmSync(path.join(learningsDir(root), `${id}.json`), { force: true }); } catch { /* noop */ }
    }
}

function reviewRecordPath(root) {
    return path.join(learningsDir(root), L.LEARNINGS_REVIEW_FILE);
}

/** 学びの見直しの記録（#4488）。無ければ null */
function readReviewRecord(root) {
    return readJson(reviewRecordPath(root), null);
}

function writeReviewRecord(root, rec) {
    if (rec) writeJson(reviewRecordPath(root), rec);
    else fs.rmSync(reviewRecordPath(root), { force: true });
}

function learningsResponse(cfg, state) {
    const root = rootOf(cfg);
    const entries = listLearnings(root);
    const pr = readPrRecord(root);
    const review = readReviewRecord(root);
    const s = lt(state);
    const plan = L.learningsPrPlan(entries, { nowMs: cfg.now(), pr, review, threshold: cfg.learningsThreshold });
    const action = L.learningsAction({
        plan, pr, review, creating: s.learningsBusy === 'create', reviewing: s.learningsBusy === 'review', merging: s.learningsBusy === 'check',
    });
    return {
        count: entries.length,
        plan,
        pr,
        review: review ? { issue: review.issue, stage: review.stage, url: review.url || null, round: review.round, lastError: review.lastError || null } : null,
        action,
        error: s.lastLearningsError,
        // 出どころごとの件数（#4512）。ためる数を人間と決める材料にする
        byOrigin: L.countLearningsByOrigin(entries),
        entries: entries.map((e) => ({
            id: e.id, kind: e.kind, areas: e.areas, text: e.text.slice(0, 200), origin: L.learningOrigin(e), draft: Boolean(e.draft),
        })),
    };
}

// ---------------------------------------------------------------- worker 共通

/**
 * Issue のフェーズではない worker（`AUTOPILOT_ISSUE=0`。タスク・確かめ直し・学びの見直しと PR）を 1 回走らせる。
 * worktree は `bin/autopilot-worktree create <key>` で作る（Issue と同じ軽い作り方）。
 * `p.state` があれば、blocked で人間を待つときモニターに出す（`state.blockedHub`・#2387）。
 * @returns {Promise<{ok: boolean, result?: object, reason?: string, cwd?: string}>}
 */
async function runDetachedWorker(p, deps) {
    const { key, phase, skill, env, cfg, log, prepare, base } = p;
    const exec = deps.execFileP || execFileP;
    const root = rootOf(cfg);
    const bin = path.join(root, 'bin', 'autopilot-worktree');
    const args = ['create', key];
    if (base) args.push(base);
    await exec(bin, args, { cwd: root, maxBuffer: 16 * 1024 * 1024 });
    const { stdout } = await exec(bin, ['path', key], { cwd: root, encoding: 'utf8' });
    const cwd = String(stdout).trim();
    if (prepare) await prepare(cwd);
    const resultDir = path.join(cwd, 'tmp');
    fs.mkdirSync(resultDir, { recursive: true });
    const resultFile = path.join(resultDir, `autopilot-result-${key}.json`);
    const { command, promptDir } = deps.workerCommand(cfg, phase, cwd);
    const runPhase = deps.runPhase || require('./runner').runPhase;
    const res = await runPhase({
        session: `autopilot-${key}`, cwd, command, promptDir, skill, issue: 0, resultFile,
        env: { AUTOPILOT_ISSUE: '0', AUTOPILOT_PHASE: phase, AUTOPILOT_RESULT_FILE: resultFile,
            AUTOPILOT_REPO: cfg.repo, ...env },
        log: (m) => log(`${key}: ${m}`), watchdog: cfg.watchdog,
        // blocked で人間を待つ口（モニターの「止まっている worker」・#2387）
        blocked: p.state && p.state.blockedHub ? p.state.blockedHub.channel(0, phase, `autopilot-${key}`) : undefined,
    });
    if (!res.ok) return { ok: false, reason: res.reason, cwd };
    const parsed = (deps.readResultFile || readResultFile)(resultFile);
    if (!parsed.ok) return { ok: false, reason: parsed.errors.join('; '), cwd };
    return { ok: true, result: parsed.result, cwd };
}

// ---------------------------------------------------------------- 学びの PR

/**
 * 学びを PR にする worker を起こす（モニターのボタン・`POST /learnings/pr`）。
 * worker は `docs/autopilot/learned/<area>.md` をまとめ直し、develop 宛ての PR を作る。
 * 作った PR は `.pr.json` に残し、そこに入れた学びは次の PR に数えない。
 */
async function startLearningsPr(cfg, state, log, deps = {}) {
    const s = lt(state);
    if (s.learningsBusy) return { started: false, error: 'busy', notNow: true }; // もう作っている（#3026）
    const root = rootOf(cfg);
    const entries = listLearnings(root);
    const pr = readPrRecord(root);
    // 見直しで合意した文だけを書く（#4488）。見直しの記録が `pr` の段なら、その学びと合意した文を使う
    const review = deps.review || null;
    if (!review) {
        const plan = L.learningsPrPlan(entries, { nowMs: cfg.now(), pr, threshold: cfg.learningsThreshold });
        if (!plan.ready && !deps.force) return { started: false, error: plan.reason };
    } else if (pr && pr.number) {
        return { started: false, error: `学びの PR #${pr.number} がまだ開いています` };
    }
    s.learningsBusy = 'create';
    s.lastLearningsError = null;
    const stamp = new Date(cfg.now()).toISOString().replace(/[-:T]/g, '').slice(0, 12);
    const key = `learnings-${stamp}`;
    const ids = review ? review.ids : entries.map((e) => e.id);
    const work = review
        ? L.renderAgreedLearningsWorkFile(review.agreed || [], { issue: review.issue, url: review.url, repo: cfg.repo, entries, rejected: review.rejected || [] })
        : L.renderLearningsWorkFile(entries);
    const run = (async () => {
        try {
            const r = await runDetachedWorker({
                key, phase: 'learnings', skill: 'autopilot-learnings', cfg, log, state,
                env: {
                    AUTOPILOT_LEARNINGS_WORK_FILE: `tmp/autopilot-learnings-work.md`,
                    ...(review ? { AUTOPILOT_LEARNINGS_REVIEW_ISSUE: String(review.issue), AUTOPILOT_ARTIFACT_URL: review.url || '' } : {}),
                },
                prepare: async (cwd) => {
                    fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
                    fs.writeFileSync(path.join(cwd, 'tmp', 'autopilot-learnings-work.md'), work);
                },
            }, deps);
            if (!r.ok) throw new Error(r.reason);
            const n = Number(r.result.pr);
            if (r.result.signal !== 'done' || !Number.isInteger(n) || n <= 0) {
                throw new Error(r.result.error || r.result.reason || 'worker did not report a PR number');
            }
            const rec = { number: n, ids, key, review: review ? review.issue : null, createdAt: new Date(cfg.now()).toISOString() };
            if (review) {
                rec.handedOff = false;
                rec.reasonRequest = L.renderLearningReasonRequest(
                    L.learningsAdrItems(review.agreed || [], review.rejected || [], entries), { issue: review.issue });
            }
            writeJson(prRecordPath(root), rec);
            log(`learnings: PR #${n} を作りました（${ids.length} 件）`);
            await handOffLearningsPr(cfg, s, log, rec, deps);
        } catch (e) {
            s.lastLearningsError = sanitizeForSurface(e.message || String(e), 300);
            log(`learnings: PR の作成に失敗: ${s.lastLearningsError}`);
        } finally {
            s.learningsBusy = null;
        }
    })();
    if (deps.await) await run;
    return { started: true, key, count: ids.length };
}

/**
 * 見直しから作った学びの PR を、人間のレビュー待ち（Review・🙋）に渡す（#5055）。人間が理由をコメントして 🙋 を外すと、
 * ふつうの PR と同じく address-review が動く（見直しの Issue は Backlog のままだと、🙋 を外しても何も起きない）。
 * - PR を作った worktree を先に片づける（同じブランチを 2 つの worktree で取り出せず、address-review が始まらないため。ブランチは残す）
 * - 🙋 は Issue と PR の両方に、Status を動かす前に付ける（片方でも無いとゲートが開いているとみなされる）
 * - 理由を頼むコメントは、Bot の目印があれば書かない（1 回だけ）
 * 途中で失敗したら `handedOff: false` のまま残し、「PR を開く」を押したときに続きをする。どの段も 2 度行ってよい。
 */
async function handOffLearningsPr(cfg, s, log, rec, deps = {}) {
    const root = rootOf(cfg);
    const io = { ...project, ...(deps.io || {}) };
    if (rec.handedOff !== false) return; // 見直しを通らない PR・渡し終えた PR
    try {
        await (deps.execFileP || execFileP)(path.join(root, 'bin', 'autopilot-worktree'), ['remove', rec.key], { cwd: root });
        const token = await io.botToken();
        await io.editLabels(cfg.repo, rec.review, 'issue', { add: [HITL_LABEL] }, token);
        await io.editLabels(cfg.repo, rec.number, 'pr', { add: [HITL_LABEL] }, token);
        if (rec.reasonRequest && !L.findLearningReasonRequest(await io.listIssueComments(cfg.repo, rec.number, await io.readToken()))) {
            await io.postIssueComment(cfg.repo, rec.number, rec.reasonRequest, token);
        }
        const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, rec.review, token);
        await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId,
            [{ field: 'Status', value: 'Review' }, { field: 'AI Status', value: null }], token);
        writeJson(prRecordPath(root), { ...rec, handedOff: true });
    } catch (e) {
        s.lastLearningsError = `学びの PR #${rec.number} をレビュー待ちに渡せませんでした（「PR を開く」を押すとやり直します）: ${sanitizeForSurface(e.message || String(e), 200)}`;
        log(`learnings: ${s.lastLearningsError}`);
    }
}

/**
 * 学びの PR を確かめる（モニターのボタン・`POST /learnings/check`・#3259）。develop は人間の Approve が必須なので、
 * Bot はマージしない。モニターが PR を開き、人間が GitHub で Approve してマージする。
 * - マージされていたら、PR に入れた学びと記録を消す（学びの worktree も片づける）
 * - 閉じられていたら記録だけ消す（学びは残る＝次に PR にし直せる）
 * - 開いていれば、マージしてよいか（CI・変えたファイル）を返す。書くのは、作ったときに失敗した引き渡しの続きだけ（{@link handOffLearningsPr}）
 */
async function checkLearningsPr(cfg, state, log, deps = {}) {
    const s = lt(state);
    if (s.learningsBusy) return { merged: false, error: 'busy', notNow: true };
    const root = rootOf(cfg);
    const rec = readPrRecord(root);
    if (!rec || !rec.number) return { merged: false, error: '学びの PR はありません' };
    const url = `https://github.com/${cfg.repo}/pull/${rec.number}`;
    s.learningsBusy = 'check';
    try {
        const p = deps.project || project;
        const info = await p.getPrMergeStatus(cfg.repo, rec.number, await p.readToken());
        if (info.merged || info.state === 'closed') {
            if (info.merged) removeLearnings(root, rec.ids);
            fs.rmSync(prRecordPath(root), { force: true });
            // 見直しの記録も片づける（マージで「捨てる」の学びも消える・PR の Closes で見直しの Issue が閉じる・#4488）。
            // 閉じられただけなら、合意の段に戻して PR を作り直せるようにする
            const review = readReviewRecord(root);
            if (review && review.issue === rec.review) {
                if (info.merged) {
                    writeReviewRecord(root, null);
                    if (review.key) {
                        (deps.execFileP || execFileP)(path.join(root, 'bin', 'autopilot-worktree'), ['remove', review.key, '--delete-branch'], { cwd: root })
                            .catch(() => { /* 片付けの失敗は致命ではない */ });
                    }
                } else writeReviewRecord(root, { ...review, stage: 'pr' });
            }
            if (info.merged && rec.key) {
                log(`learnings: PR #${rec.number} は develop にマージされました。学びを片づけます`);
                const exec = deps.execFileP || execFileP;
                exec(path.join(root, 'bin', 'autopilot-worktree'), ['remove', rec.key, '--delete-branch'], { cwd: root })
                    .catch(() => { /* 片付けの失敗は致命ではない */ });
            }
            return {
                merged: Boolean(info.merged), cleared: true, pr: rec.number, url,
                reason: info.merged ? `PR #${rec.number} はマージされました。学びを片づけました` : `PR #${rec.number} は閉じられていました（学びは残します）`,
            };
        }
        if (rec.handedOff === false) {
            s.lastLearningsError = null;
            await handOffLearningsPr(cfg, s, log, rec, deps);
        }
        const verdict = L.canMergeLearningsPr({ ...info, checks: L.summarizeChecks(info.checkRuns) });
        return {
            merged: false, ready: verdict.ok, pr: rec.number, url,
            reason: verdict.ok ? `${verdict.reason}。GitHub で Approve してマージしてください` : verdict.reason,
        };
    } catch (e) {
        const msg = sanitizeForSurface(e.message || String(e), 300);
        s.lastLearningsError = msg;
        return { merged: false, error: msg };
    } finally {
        s.learningsBusy = null;
    }
}

// ---------------------------------------------------------------- 学びの見直し（#4488）

/**
 * 見直しの worker を 1 回走らせ、結果を記録・Issue に反映する。判断は `learnings.js` の `planLearningsReviewOutcome`。
 * worktree は見直しの Issue ごとに 1 つ（`learnings-review-<N>`・2 回目からも同じものを使う）。
 * @param {'draft'|'answers'} mode draft = ページを作る（作り直す）、answers = 送られた答えを読んで次の段を決める
 */
async function runLearningsReviewRound(cfg, state, log, rec, mode, deps = {}) {
    const s = lt(state);
    const root = rootOf(cfg);
    const io = { ...project, ...(deps.io || {}) };
    const entries = listLearnings(root).filter((e) => rec.ids.includes(e.id));
    const workRel = 'tmp/autopilot-learnings-review-work.md';
    s.learningsBusy = 'review';
    writeReviewRecord(root, { ...rec, stage: 'reviewing' });
    let outcome;
    try {
        const run = await runDetachedWorker({
            key: rec.key, phase: 'learnings-review', skill: 'autopilot-learnings-review', cfg, log, state,
            env: {
                AUTOPILOT_LEARNINGS_REVIEW_ISSUE: String(rec.issue),
                AUTOPILOT_LEARNINGS_REVIEW_ROUND: String(rec.round),
                AUTOPILOT_LEARNINGS_REVIEW_MODE: mode,
                AUTOPILOT_LEARNINGS_REVIEW_WORK_FILE: workRel,
                AUTOPILOT_ARTIFACT_URL: rec.url || '',
            },
            prepare: async (cwd) => {
                fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
                fs.writeFileSync(path.join(cwd, workRel),
                    L.renderLearningsReviewWorkFile(entries, { issue: rec.issue, round: rec.round, repo: cfg.repo, url: rec.url || null }));
            },
        }, deps).catch((e) => ({ ok: false, reason: e.message || String(e) }));
        outcome = L.planLearningsReviewOutcome(rec, run, { mode, now: cfg.now(), isArtifactUrl });
        writeReviewRecord(root, outcome.rec);
        if (outcome.action === 'comment') {
            const token = await io.botToken();
            await io.postIssueComment(cfg.repo, rec.issue, outcome.comment, token);
            await io.editLabels(cfg.repo, rec.issue, 'issue', { add: [HITL_LABEL] }, token);
        }
        if (outcome.action === 'failed') {
            s.lastLearningsError = sanitizeForSurface(outcome.error, 300);
            log(`learnings-review #${rec.issue}: 失敗: ${s.lastLearningsError}`);
        } else log(`learnings-review #${rec.issue}: ${outcome.action}（${outcome.rec.stage}・${outcome.rec.round} 回目）`);
    } catch (e) {
        s.lastLearningsError = sanitizeForSurface(e.message || String(e), 300);
        log(`learnings-review #${rec.issue}: 失敗: ${s.lastLearningsError}`);
    } finally {
        s.learningsBusy = null;
    }
    if (!outcome) return null;
    if (outcome.action === 'pr') await startLearningsPr(cfg, state, log, { ...deps, await: true, review: outcome.rec });
    return outcome;
}

/**
 * 「📝 学びを PR にする」: 学びの見直しの Issue を作り、見直しの worker にページを作らせる（#4488 の 1・2）。
 * Issue は Kind=Issue・Status=Backlog・🙋（人間の番。daemon の Issue のフェーズは動かない）・担当は daemon の担当。
 */
async function startLearningsReview(cfg, state, log, deps = {}) {
    const s = lt(state);
    if (s.learningsBusy) return { started: false, error: 'busy', notNow: true };
    const root = rootOf(cfg);
    const entries = listLearnings(root);
    const pr = readPrRecord(root);
    const review = readReviewRecord(root);
    const plan = L.learningsPrPlan(entries, { nowMs: cfg.now(), pr, review, threshold: cfg.learningsThreshold });
    if (!plan.ready && !deps.force) return { started: false, error: plan.reason };
    if (review && review.issue) return { started: false, error: `学びの見直し #${review.issue} の途中です` };
    // `?force=1` でも、学びが 1 件も無ければ空の見直しの Issue を作らない
    if (!entries.length) return { started: false, error: 'ためた学びはありません' };
    const io = { ...project, ...(deps.io || {}) };
    s.learningsBusy = 'review';
    let rec;
    try {
        const token = await io.botToken();
        const number = await io.createIssue(cfg.repo, {
            title: L.learningsReviewIssueTitle(entries.length),
            body: L.learningsReviewIssueBody(entries, { repo: cfg.repo }),
            labels: [AUTOPILOT_LABEL, HITL_LABEL],
            assignees: cfg.assignee ? [cfg.assignee] : [],
        }, token);
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId,
                [{ field: 'Status', value: 'Backlog' }, { field: 'Kind', value: 'Issue' }], token);
        } catch (e) {
            log(`learnings-review: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        rec = { issue: number, ids: entries.map((e) => e.id), key: `learnings-review-${number}`, stage: 'reviewing', round: 1, url: null,
            createdAt: new Date(cfg.now()).toISOString() };
        writeReviewRecord(root, rec);
        log(`learnings-review: 見直しの Issue #${number} を作りました（${rec.ids.length} 件）`);
    } catch (e) {
        s.lastLearningsError = sanitizeForSurface(e.message || String(e), 300);
        s.learningsBusy = null;
        return { started: false, error: s.lastLearningsError };
    }
    s.learningsBusy = null;
    const run = runLearningsReviewRound(cfg, state, log, rec, 'draft', deps);
    if (deps.await) await run;
    return { started: true, issue: rec.issue, count: rec.ids.length };
}

/**
 * 見直しの続き（モニターの「📨 答えを送った」・「🔁 やり直す」・「合意した学びを PR にする」）。
 * 人間が Issue を閉じていたら記録を消す（学びは残る）。
 */
async function continueLearningsReview(cfg, state, log, deps = {}) {
    const s = lt(state);
    if (s.learningsBusy) return { started: false, error: 'busy', notNow: true };
    const root = rootOf(cfg);
    const rec = readReviewRecord(root);
    if (!rec || !rec.issue) return { started: false, error: '学びの見直しはありません' };
    const io = { ...project, ...(deps.io || {}) };
    // Issue を読むあいだに 2 回目の押下（別のタブ）が来ても、同じ worker を 2 つ起こさない。
    // 読み終えたら外し、そのまま（await を挟まずに）次の段を起こす（そちらがまた立てる）
    s.learningsBusy = 'review';
    let closed = false;
    try {
        const meta = await io.getIssueMeta(cfg.repo, rec.issue, await io.readToken());
        closed = meta.state === 'CLOSED';
    } catch (e) { log(`learnings-review #${rec.issue}: Issue を読めませんでした（続けます）: ${sanitizeForSurface(e.message, 200)}`); }
    s.learningsBusy = null;
    if (closed) {
        writeReviewRecord(root, null);
        return { started: false, error: `学びの見直し #${rec.issue} は閉じられていました（学びは残します）` };
    }
    if (rec.stage === 'pr') {
        return startLearningsPr(cfg, state, log, { ...deps, review: rec });
    }
    const mode = L.learningsReviewMode(rec);
    const run = runLearningsReviewRound(cfg, state, log, rec, mode, deps);
    if (deps.await) await run;
    return { started: true, issue: rec.issue, mode };
}

// ---------------------------------------------------------------- タスク

function tasksResponse(cfg, state) {
    const s = lt(state);
    return {
        // 確かめ直しを待つ Issue と次の日（組みこみのタスク recheck の前の回の結果・#4299）。再起動のあとは次の回まで空
        rechecks: s.recheckWaiting,
        // Kind=Task の Issue（#4644）。task-issues-io.js が tick で読んだ控えから作る（ここでは GitHub に触らない）
        issues: [...((s.taskIssues && s.taskIssues.facts.values()) || [])]
            .map((f) => TI.taskIssueRow(f, { running: s.taskRuns.has(TI.taskRunKey(f.issue)) })),
        // 起動して最初の tick が済むまで、`issues` の空は「無い」を意味しない（#4647）
        issuesReady: Boolean(s.taskIssues && s.taskIssues.ready),
    };
}

/** 何度も使う worktree は、変更が残っていなければ最新の develop にそろえて始める */
async function alignToDevelop(cwd, name, log, deps = {}) {
    const exec = deps.execFileP || execFileP;
    try {
        const { stdout } = await exec('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
        if (!String(stdout).trim()) {
            await exec('git', ['fetch', '-q', 'origin', 'develop'], { cwd });
            await exec('git', ['checkout', '-q', '--detach', 'origin/develop'], { cwd });
        }
    } catch (e) { log(`${name}: develop へそろえられませんでした（続けます）: ${e.message}`); }
}

/**
 * 組みこみのタスクを daemon の中で行う（#3355）。どれも何度動かしても同じ結果になる（その月・その週の Issue があれば作らない など）。
 * @param {string} name tasks.js の BUILTIN_TASKS
 * @param {object} cfg
 * @param {object} state daemon の状態
 * @param {function} log
 * @param {object} [deps]
 * @returns {Promise<{signal: string, summary: string}>}
 */
async function runBuiltinTask(name, cfg, state, log, deps = {}) {
    if (name === 'credential-expiry') return runCredentialExpiryCheck(cfg, log, deps);
    if (name === 'judgment-check') return runJudgmentCheck(cfg, log, deps);
    if (name === 'seo-monthly') return runSeoMonthly(cfg, log, deps);
    if (name === 'weekly-x-post') return runWeeklyXPost(cfg, state, log, deps);
    if (name === 'recheck') return runRecheck(cfg, state, log, deps);
    return { signal: 'error', summary: `unknown builtin: ${name}` };
}

/**
 * 組みこみのタスクが前に作った Issue の候補を探す（#4646）。開いた人間待ちの一覧（search の索引の遅れを補う）と、
 * 題の search（閉じた・🙋 を外したものも含む）の両方を使い、片方が落ちてももう片方で探す。
 * @param {object} io
 * @param {object} cfg
 * @param {{name: string, phrase: string, assignee?: string}} q phrase はその種類のどの題にも入る句。assignee は一覧を絞る担当
 * @param {function} log
 * @returns {Promise<object[]|null>} 両方とも落ちたら null（作るか・やめるかは呼び出し側が決める）
 */
async function findCandidates(io, cfg, q, log) {
    const lookups = [
        ['開いた人間待ちの Issue', async () => io.listOpenIssuesByLabel(cfg.repo, { label: HITL_LABEL, assignee: q.assignee }, await io.readToken())],
        [`題が「${q.phrase}」の Issue`, async () => io.searchIssuesByTitle(cfg.repo, q.phrase, await io.readToken())],
    ];
    const out = [];
    let failed = 0;
    for (const [what, fn] of lookups) {
        try {
            out.push(...((await fn()) || []));
        } catch (e) {
            failed += 1;
            log(`task ${q.name}: ${what}を探せませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
    }
    return failed === lookups.length ? null : out;
}

/**
 * 鍵と読むだけの PAT の期限を確かめ、残りが 14 日を切ったら人間待ちの Issue を出す（#3355）。
 * 判断は credentials.js の `credentialAlertPlan`。Issue を作る・Project に入れる・🙋 を付けるのは daemon（単一ライター）。
 * 前の知らせは、Bot が作った開いた Issue と、その中の目印（どの対象をどの段まで知らせたか）から読み戻す（#4646）。
 * 開発者ごとに daemon が動くので、それぞれが自分の環境の鍵と PAT だけを見る。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {function} log
 * @param {object} [deps] テスト用（collect / io）
 */
async function runCredentialExpiryCheck(cfg, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = 'task credential-expiry';
    const collect = deps.collectCredentialExpiry || credentialsIo.collectCredentialExpiry;
    const report = await collect({ env: process.env, nowMs: cfg.now() }, { gh: deps.credentialGh || credentialsIo.projectGh });
    const opts = { assignee: cfg.assignee };
    let plan = C.credentialAlertPlan(report, null, opts);
    if (plan.action === 'create') {
        const candidates = await findCandidates(io, cfg,
            { name: 'credential-expiry', phrase: C.CREDENTIAL_ALERT_SEARCH_PHRASE, assignee: cfg.assignee || undefined }, log);
        // 探せなくても知らせは止めない（週 1 回なので、逃すと次は 7 日後になる）
        if (!candidates) log(`${name}: 開いた Issue を探せませんでした（作ります）`);
        const issue = C.pickCredentialAlertIssue(candidates, cfg.assignee);
        if (issue != null) {
            const token = await io.readToken();
            const [meta, comments] = [await io.getIssueMeta(cfg.repo, issue, token), await io.listIssueComments(cfg.repo, issue, token)];
            plan = C.credentialAlertPlan(report, { issue, notices: C.credentialNotices(meta.body, comments) }, opts);
        }
    }
    if (plan.action === 'create') {
        const token = await io.botToken();
        const number = await io.createIssue(cfg.repo, {
            title: plan.title, body: plan.body, labels: [HITL_LABEL],
            assignees: cfg.assignee ? [cfg.assignee] : [],
        }, token);
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, C.credentialAlertIntents(), token);
        } catch (e) {
            log(`${name}: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        log(`${name}: 人間待ちの Issue #${number} を作りました`);
    } else if (plan.action === 'comment') {
        await io.postIssueComment(cfg.repo, plan.issue, plan.comment, await io.botToken());
        log(`${name}: #${plan.issue} にコメントを足しました（${plan.stage}）`);
    }
    const summary = C.credentialSummary(report, plan);
    return { signal: 'done', summary };
}

/**
 * AI の迷った判断・見送りの台帳（main checkout の `tmp/autopilot-judgments.jsonl`）がたまったら、確かめの Issue を作り、
 * 鍵ごとの質問をモニターの「答える」に出す（#4281）。判断は judgment-ledger.js の `judgmentCheckPlan`。
 * Issue を作る・Project に入れる・🙋 を付けるのは daemon（単一ライター）。前の確かめの Issue は Bot の目印から見つけ直し、
 * 開いているあいだは次を出さない（人間に同じことを重ねて聞かない）。聞いた判断は台帳に印（`asked`）を足して数えない。
 * 人間が答えて 🙋 を外すと、worker が答えを手本の文書（`JUDGMENT_PERSONA_DOC`）に書いて PR にする（Issue の本文の手順）。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now, repoRoot }
 * @param {function} log
 * @param {object} [deps] テスト用（io / recordQuestions）。daemonState は task-issues-io.js が渡す daemon の状態（質問の置き場）
 */
async function runJudgmentCheck(cfg, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const root = rootOf(cfg);
    const entries = judgmentIo.readJudgments(root);
    const opts = { assignee: cfg.assignee };
    let plan = J.judgmentCheckPlan(entries, opts);
    if (plan.action === 'create') {
        const candidates = await findCandidates(io, cfg,
            { name: 'judgment-check', phrase: J.JUDGMENT_CHECK_SEARCH_PHRASE, assignee: cfg.assignee || undefined }, log);
        // 平日は毎日動くので、探せないときは聞かずに次の回へ（二重に聞かない側に倒す）
        if (!candidates) return { signal: 'error', summary: '前の確かめの Issue を探せなかったので、聞かずに次の回に回す' };
        plan = J.judgmentCheckPlan(entries, { ...opts, openIssue: J.pickJudgmentCheckIssue(candidates, cfg.assignee) });
    }
    if (plan.action === 'wait') return { signal: 'done', summary: `確かめの #${plan.issue} の答え待ち（まだ聞いていない判断 ${plan.pending} 件）` };
    if (plan.action === 'none') return { signal: 'done', summary: `まだ聞くほどたまっていない（まだ聞いていない判断 ${plan.pending} 件）` };
    const token = await io.botToken();
    const number = await io.createIssue(cfg.repo, {
        title: plan.title, body: plan.body, labels: [HITL_LABEL], assignees: cfg.assignee ? [cfg.assignee] : [],
    }, token);
    // 聞いた印は Issue を作れたらすぐ足す（質問の書き込みに失敗しても、Issue の本文に具体例があるので同じことを二重に聞かない）
    judgmentIo.appendAsked(root, plan.asked.map((a) => ({ ...a, issue: number })), cfg.now());
    try {
        const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
        await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, J.judgmentCheckIntents(), token);
    } catch (e) {
        log(`task judgment-check: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
    }
    // learnOrigin（#4512）: 人間が「合っている」以外を選んだ答えを、出どころ judgment-check の下書きの学びにする
    const result = {
        signal: 'hitl', phase: 'session', reason: 'AI の迷った判断がたまったので、人間の判断を確かめたい', questions: plan.questions,
        learnOrigin: 'judgment-check',
    };
    try {
        const record = deps.recordQuestions || ((n, r) => {
            const store = deps.daemonState && deps.daemonState.answerStore;
            if (!store) return null;
            return require('./monitor-answers').recordHitlQuestions(n, r, { cfg, store, log });
        });
        await record(number, result);
    } catch (e) {
        log(`task judgment-check: #${number} に質問を出せませんでした: ${sanitizeForSurface(e.message, 200)}`);
    }
    log(`task judgment-check: 確かめの Issue #${number} を作りました（${plan.keys.join(', ')}）`);
    return { signal: 'done', summary: `確かめの Issue #${number} を作った（${plan.keys.join('・')}）` };
}

/**
 * その月の「SEO の月次」の人間待ちの Issue を作る（#4238）。判断は seo-monthly.js の `seoMonthlyPlan`。
 * Issue を作る・Project に入れる・🙋 を付けるのは daemon（単一ライター）。手元に記録は持たず、Bot が作ったその月の Issue を
 * 目印か題で探す（閉じた・🙋 を外したものも。月に 1 つにするため担当で絞らない・#4244・#4646）。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {function} log
 * @param {object} [deps] テスト用（io）
 * @returns {Promise<{signal: string, summary: string}>}
 */
async function runSeoMonthly(cfg, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = 'task seo-monthly';
    const nowMs = cfg.now();
    const month = SEO.seoMonthKey(nowMs);
    const candidates = await findCandidates(io, cfg, { name: 'seo-monthly', phrase: SEO.SEO_MONTHLY_SEARCH_PHRASE }, log);
    if (!candidates) log(`${name}: その月の Issue を探せませんでした（作ります）`); // 月 1 回なので、逃すと次は来月になる
    const plan = SEO.seoMonthlyPlan(nowMs, {
        issue: SEO.findSeoMonthlyIssue(candidates, month),
        prevIssue: SEO.findSeoMonthlyIssue(candidates, SEO.previousMonthKey(month)),
    });
    let number = plan.issue;
    if (plan.action === 'create') {
        const token = await io.botToken();
        number = await io.createIssue(cfg.repo, {
            title: plan.title, body: plan.body, labels: [HITL_LABEL],
            assignees: cfg.assignee ? [cfg.assignee] : [],
        }, token);
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, SEO.seoMonthlyIntents(), token);
        } catch (e) {
            log(`${name}: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        log(`${name}: 人間待ちの Issue #${number} を作りました（${plan.month}）`);
    }
    return { signal: 'done', summary: SEO.seoMonthlySummary(plan, number) };
}

/**
 * その週の「今週のスモウルビー」の X の文案を入れた人間待ちの Issue を作る（#4420）。判断は weekly-x-post.js の
 * `weeklyXPostPlan`。その週の Issue の探し方は SEO の月次と同じ（手元に記録は持たない・担当で絞らない）。
 * 作るときだけ、先週 develop にマージした PR を読み（読み取りのトークン）、軽い worker に 1 つ選んで文案を書かせる。
 * PR を読めない・worker が落ちた・文案が決まりに合わないときは、決まった文案で作る（週 1 回なので逃さない）。
 * 使う人に見える PR が無い・worker が紹介するものが無いと答えた週は休む（Issue を作らない）。
 * Issue を作る・Project に入れるのは daemon（単一ライター）。worker は結果を返すだけ。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {object} state daemon の状態（worker の blocked をモニターに出す）
 * @param {function} log
 * @param {object} [deps] テスト用（io・runWeeklyXPostWorker）と worker の起動（workerCommand）
 * @returns {Promise<{signal: string, summary: string}>}
 */
async function runWeeklyXPost(cfg, state, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = 'task weekly-x-post';
    const nowMs = cfg.now();
    const candidates = await findCandidates(io, cfg, { name: 'weekly-x-post', phrase: WX.WEEKLY_X_POST_SEARCH_PHRASE }, log);
    if (!candidates) log(`${name}: その週の Issue を探せませんでした（作ります）`);
    const plan = WX.weeklyXPostPlan(nowMs, { issue: WX.findWeeklyXPostIssue(candidates, WX.weeklyXPostWeekKey(nowMs)) });
    let number = plan.issue;
    if (plan.action === 'create') {
        let material = null;
        let materialError = false;
        try {
            const prs = await io.listMergedPullRequests(cfg.repo,
                { base: 'develop', from: plan.range.from, to: plan.range.to }, await io.readToken());
            material = WX.selectWeeklyMaterial(prs);
        } catch (e) {
            materialError = true;
            log(`${name}: 先週の PR を取れませんでした（決まった文案で作ります）: ${sanitizeForSurface(e.message, 200)}`);
        }
        const rest = (reason) => ({ signal: 'done', summary: WX.weeklyXPostSummary({ action: 'rest', week: plan.week, reason }) });
        let post = null;
        if (material) {
            if (!material.items.length) return rest('使う人に見える PR が無い');
            try {
                const r = await (deps.runWeeklyXPostWorker || runWeeklyXPostWorker)(plan.week, material, WX.pastWeeklyXPostIssues(candidates), cfg, state, log, deps);
                if (!r.ok) throw new Error(r.reason || 'worker failed');
                const res = WX.normalizeWeeklyXPostResult(r.result, material);
                if (res.outcome === 'skip') return rest(res.reason);
                if (res.outcome === 'invalid') throw new Error(res.errors.join('・'));
                post = res;
            } catch (e) {
                log(`${name}: worker の文案を使えません（決まった文案で作ります）: ${sanitizeForSurface(e.message || String(e), 200)}`);
            }
        }
        const { title, body } = WX.renderWeeklyXPostIssue(plan.week, { material, materialError, post, repo: cfg.repo });
        const token = await io.botToken();
        number = await io.createIssue(cfg.repo, {
            title, body, labels: [HITL_LABEL], assignees: cfg.assignee ? [cfg.assignee] : [],
        }, token);
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, WX.weeklyXPostIntents(), token);
        } catch (e) {
            log(`${name}: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        log(`${name}: 人間待ちの Issue #${number} を作りました（${plan.week} の週）`);
    }
    return { signal: 'done', summary: WX.weeklyXPostSummary(plan, number) };
}

/**
 * 「今週のスモウルビー」の文案を書く worker を 1 つ走らせる（`autopilot-weekly-x-post`）。最新の develop にそろえて始める。
 * @returns {Promise<{ok: boolean, result?: object, reason?: string}>}
 */
async function runWeeklyXPostWorker(week, material, past, cfg, state, log, deps = {}) {
    const promptRel = 'tmp/autopilot-weekly-x-post.md';
    return runDetachedWorker({
        key: 'weekly-x-post', phase: 'weekly-x-post', skill: 'autopilot-weekly-x-post', cfg, log, state,
        env: { AUTOPILOT_X_POST_PROMPT_FILE: promptRel },
        prepare: async (cwd) => {
            await alignToDevelop(cwd, 'weekly-x-post', log, deps);
            fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
            fs.writeFileSync(path.join(cwd, promptRel), WX.weeklyXPostPromptText(week, material, past));
        },
    }, deps);
}

/**
 * 確かめ直す日が来た Issue を、軽い worker で 1 件ずつ確かめる（#4287）。判断は recheck.js の純粋関数。
 * 候補は、tick の Project の一覧（`state.itemsCache`）のうち Status が Icebox / Backlog で自分の担当のものと、
 * 本文に `autopilot-recheck` を含む `🤖 autopilot` の開いた Issue（検索の API 1 回）の重なり。コメント（目印）は本文の日が来たものだけ読む。
 * 書くのは daemon（単一ライター）: 目印付きのコメント・Status（Sprint Backlog へ。開いた PR があれば Blocked へ・#4313）・🙋。worker は結果を返すだけ。
 * 信用しない書き手の Issue は、本文の条件を worker に渡さずに飛ばす（#2901）。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {object} state daemon の状態（`itemsCache` と、続けて失敗した回数 `learnTasks.recheckFailures`）
 * @param {function} log
 * @param {object} [deps] テスト用（io・runWorker）と worker の起動（workerCommand）
 * @returns {Promise<{signal: string, summary: string}>}
 */
async function runRecheck(cfg, state, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = 'task recheck';
    const nowMs = cfg.now();
    const s = lt(state);
    if (!s.recheckFailures) s.recheckFailures = new Map();
    const items = (state.itemsCache && state.itemsCache.items) || [];
    if (!items.length) return { signal: 'done', summary: 'Project の一覧がまだ無いので、次の回に確かめる' };
    // Kind=Task は autopilot が進める Issue ではないので、確かめ直しで Status を動かさない（#4642）
    const byIssue = new Map(items
        .filter((it) => it && !isTaskItem(it) && R.RECHECK_STATUSES.includes(it.status) && ownsItem(it, cfg.assignee))
        .map((it) => [it.issue, it]));
    if (!byIssue.size) { s.recheckWaiting = []; return { signal: 'done', summary: R.recheckSummary([]) }; }
    const readTok = await io.readToken();
    const found = await io.searchOpenIssuesByText(cfg.repo, 'autopilot-recheck', readTok);
    const candidates = [];
    const waiting = [];
    for (const f of found) {
        const item = byIssue.get(f.number);
        const directive = item ? R.parseRecheckDirective(f.body) : null;
        if (!directive) continue;
        // 目印の日はいつも本文の日より後なので、本文の日が来ていなければコメントを読まない（API を節約）。
        // そのときの予定は本文の日のまま（目印はまだ無い）
        if (!R.isRecheckDue(directive.at, nowMs)) {
            waiting.push({ issue: f.number, title: f.title, status: item.status, what: directive.what, schedule: R.recheckSchedule(directive, null) });
            continue;
        }
        const comments = await io.listIssueComments(cfg.repo, f.number, readTok);
        const c = { issue: f.number, status: item.status, hitlLabel: Boolean(item.hitlLabel), itemId: item.itemId, title: f.title, directive,
            schedule: R.recheckSchedule(directive, R.latestRecheckRecord(comments)) };
        candidates.push(c);
        waiting.push({ issue: c.issue, title: c.title, status: c.status, what: directive.what, schedule: c.schedule });
    }
    const results = [];
    for (const c of R.selectDueRechecks(candidates, nowMs)) {
        const authorship = await io.getIssueAuthorship(cfg.repo, c.issue, readTok);
        const permissions = authorship
            ? await io.resolvePermissions(cfg.repo, issueTrustLogins(authorship).map((login) => ({ login })), readTok) : {};
        if (issueTrustPlan(authorship, permissions).action !== 'ok') {
            log(`${name}: #${c.issue} は書き手を信用できない（または確かめられない）ので確かめ直さない`);
            continue;
        }
        let res;
        try {
            const r = await (deps.runWorker || runRecheckWorker)(c, cfg, state, log, deps);
            if (!r.ok) throw new Error(r.reason || 'worker failed');
            res = R.normalizeRecheckResult(r.result);
            s.recheckFailures.delete(c.issue);
        } catch (e) {
            const n = (s.recheckFailures.get(c.issue) || 0) + 1;
            s.recheckFailures.set(c.issue, n);
            log(`${name}: #${c.issue} の確かめに失敗（${n} 回目）: ${sanitizeForSurface(e.message || String(e), 200)}`);
            if (n < R.RECHECK_FAILURES_BEFORE_HITL) { results.push({ issue: c.issue, action: 'failed' }); continue; }
            s.recheckFailures.delete(c.issue);
            res = { outcome: 'unknown', findings: `worker が ${n} 回続けて失敗した: ${e.message || e}` };
        }
        // 開いた PR がある Issue は戻し先が変わる（#4313）。Status を動かしうるときだけ調べ、調べられなければ書かずに次の回へ
        let pr = null;
        if (R.recheckNeedsPr(c.schedule, res)) {
            try {
                const found = await io.findPrForIssue(cfg.repo, c.issue, readTok);
                pr = found && found.number ? found.number : null;
            } catch (e) {
                log(`${name}: #${c.issue} の PR を調べられなかったので、次の回にもう一度確かめる: ${sanitizeForSurface(e.message || String(e), 200)}`);
                results.push({ issue: c.issue, action: 'failed' });
                continue;
            }
        }
        const plan = R.recheckOutcomePlan(c.schedule, res, nowMs, { status: c.status, hitlLabel: c.hitlLabel, pr });
        const token = await io.botToken();
        await io.postIssueComment(cfg.repo, c.issue, plan.comment, token);
        // 🙋 を先に付けてから Status を動かす（Blocked へ移したあと 🙋 が付く前の tick で、解除と読まれて動き出さないように・#4313）
        if (plan.addHitl) await io.editLabels(cfg.repo, c.issue, 'issue', { add: [HITL_LABEL] }, token);
        if (plan.addPrHitl) await io.editLabels(cfg.repo, plan.addPrHitl, 'pr', { add: [HITL_LABEL] }, token);
        if (plan.intents.length) {
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, c.itemId, plan.intents, token);
        }
        log(`${name}: #${c.issue} → ${plan.action}${plan.nextAt ? `（次は ${plan.nextAt}）` : ''}`);
        results.push({ issue: c.issue, action: plan.action, nextAt: plan.nextAt, pr: plan.action === 'ready' ? pr : null });
        // 確かめた結果で予定を進める（まだなら次の日・済んだ / 人間に返したなら一覧から外す。失敗はそのまま）
        const w = waiting.find((x) => x.issue === c.issue);
        if (w) {
            w.schedule = plan.action === 'reschedule'
                ? { ...c.schedule, at: plan.nextAt, attempt: (c.schedule.attempt || 0) + 1, active: true }
                : { ...c.schedule, active: false };
        }
    }
    // 確かめ直しを待つ Issue と次の日（モニターのタスクの欄に出す・#4299）。次の回に作り直せるので、メモリにだけ控える（#4646）
    s.recheckWaiting = R.recheckWaitingList(waiting);
    return { signal: 'done', summary: R.recheckSummary(results) };
}

/**
 * 確かめ直しの worker を 1 つ走らせる（`autopilot-recheck`）。worktree は `recheck-<N>`、develop にそろえて始める。
 * @returns {Promise<{ok: boolean, result?: object, reason?: string}>}
 */
async function runRecheckWorker(c, cfg, state, log, deps = {}) {
    const promptRel = `tmp/autopilot-recheck-${c.issue}.md`;
    return runDetachedWorker({
        key: `recheck-${c.issue}`, phase: 'recheck', skill: 'autopilot-recheck', cfg, log, state,
        env: { AUTOPILOT_RECHECK_ISSUE: String(c.issue), AUTOPILOT_RECHECK_PROMPT_FILE: promptRel },
        prepare: async (cwd) => {
            await alignToDevelop(cwd, `recheck #${c.issue}`, log, deps);
            fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
            fs.writeFileSync(path.join(cwd, promptRel), R.recheckPromptText({ issue: c.issue, title: c.title, what: c.directive.what }));
        },
    }, deps);
}

/**
 * 並列の計画に数える、Issue のフェーズではない実行中の worker（タスクと、学びの見直し・PR）。
 * @returns {{issue: string, weight: string}[]}
 */
function runningWorkers(state) {
    const s = lt(state);
    const out = [...s.taskRuns.entries()].map(([id, r]) => ({ issue: `task:${id}`, weight: r.weight || 'light' }));
    if (s.learningsBusy === 'create' || s.learningsBusy === 'review') out.push({ issue: 'learnings', weight: 'light' });
    return out;
}

// ---------------------------------------------------------------- HTTP

function readBody(req, cb) {
    // 日本語の 1 文字の途中で分かれて届いても、文字化けさせない（タスクの Issue の本文になる・#4647）
    const utf8 = new StringDecoder('utf8');
    let raw = '';
    req.on('data', (c) => { raw += utf8.write(c); if (raw.length > 60_000) req.destroy(); });
    req.on('end', () => {
        let body;
        try { body = JSON.parse(raw || '{}'); } catch { return cb(null); }
        cb(body);
    });
}

/**
 * `/learnings*` と `/tasks*` を受ける。受けたら true（daemon の startHttp は先頭でこれを呼ぶ）。
 * タスクの下書き（`POST /tasks/draft`）は、先に task-issues-io.js が受ける（#4647）。
 * @param {object} ctx { cfg, state, log, send, capture, deps }
 */
function handleLearnTasksHttp(req, res, url, ctx) {
    const { cfg, state, log, send } = ctx;
    const deps = ctx.deps || {};
    const p = url.pathname;
    if (!p.startsWith('/learnings') && !p.startsWith('/tasks')) return false;
    const root = rootOf(cfg);
    const fail = (e) => send(500, { error: sanitizeForSurface(e.message || String(e), 300) });
    if (req.method === 'GET' && p === '/learnings') { send(200, learningsResponse(cfg, state)); return true; }
    if (req.method === 'POST' && p === '/learnings') {
        readBody(req, (body) => {
            if (!body) return send(400, { error: 'invalid json' });
            // ref があれば、同じ出どころ・ref の答えを 2 度ためない（#4512）
            const d = body && body.source && body.source.ref
                ? addDraftLearnings(root, [{ ...body, source: { origin: 'manual', ...body.source }, draft: Boolean(body.draft) }], cfg.now())
                : null;
            const r = !d ? addLearning(root, body, cfg.now())
                : d.added.length ? { ok: true, entry: d.added[0] }
                    : d.errors.length ? { ok: false, errors: d.errors } : { ok: true, entry: null, skipped: true };
            if (!r.ok) return send(400, { error: r.errors.join('; ') });
            if (r.skipped) return send(200, { ok: true, id: null, skipped: true });
            log(`learnings: 1 件ためました（${r.entry.kind} / ${r.entry.areas.join(',')}）`);
            return send(200, { ok: true, id: r.entry.id });
        });
        return true;
    }
    if (req.method === 'POST' && p === '/learnings/pr') {
        // PR にする前に見直す（#4488）: 見直しが無ければ作り、途中なら続きを進める
        const rec = readReviewRecord(root);
        const go = rec && rec.issue ? continueLearningsReview : startLearningsReview;
        go(cfg, state, log, { ...deps, force: url.searchParams.get('force') === '1' })
            .then((r) => send(r.started ? 200 : 409, r)).catch(fail);
        return true;
    }
    if (req.method === 'POST' && p === '/learnings/check') {
        checkLearningsPr(cfg, state, log, deps).then((r) => send(200, r)).catch(fail);
        return true;
    }
    if (req.method === 'GET' && p === '/tasks') { send(200, tasksResponse(cfg, state)); return true; }
    if (req.method === 'GET' && p === '/tasks/log') {
        const id = url.searchParams.get('id') || '';
        const r = lt(state).taskRuns.get(id);
        res.writeHead(r ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' });
        // 組みこみのタスクは daemon の中で動くので、見せる画面が無い
        if (r && !r.session) res.end('組みこみのタスクは autopilot の中で動くので、worker の画面はありません。daemon のログを見てください。');
        else res.end(r && ctx.capture ? ctx.capture(r.session) : `タスク ${id} は実行中ではありません`);
        return true;
    }
    return false;
}

module.exports = {
    listLearnings,
    addLearning,
    addDraftLearnings,
    recordDraftLearnings,
    recordMonitorAnswerDrafts,
    recordResultDrafts,
    recordReleaseAnswerDrafts,
    readPrRecord,
    readReviewRecord,
    learningsResponse,
    startLearningsReview,
    continueLearningsReview,
    runLearningsReviewRound,
    startLearningsPr,
    checkLearningsPr,
    tasksResponse,
    runBuiltinTask,
    runDetachedWorker,
    alignToDevelop,
    learnTasksState: lt,
    readBody,
    DEFAULT_TASK_CONCURRENCY,
    runningWorkers,
    handleLearnTasksHttp,
};
