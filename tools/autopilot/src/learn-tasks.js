'use strict';
/**
 * learn-tasks.js — 学び（M6 / R1）とタスク（E1）の I/O（EPIC #2384）。
 *
 * 判断は純粋関数（`learnings.js` / `tasks.js`）に置き、ここは置き場の読み書き・worker の起動・
 * GitHub（project.js 経由）・HTTP の口だけを持つ。daemon.js からは次の 3 か所だけでつなぐ:
 *  - tick の中で {@link applyDueTasks}（時刻が来たタスクを worker で実行）
 *  - startHttp の先頭で {@link handleLearnTasksHttp}（`/learnings*` と `/tasks*`）
 *  - モニターは `monitor-learn-tasks.js` の HTML / JS を埋め込む
 *
 * 状態はメモリ（`state.learnTasks`）と、gitignore された tmp/ のファイルに持つ:
 *  - 学び: `tmp/autopilot-learnings/<id>.json`（1 件 1 ファイル）と `.pr.json`（作った PR）・`.review.json`（学びの見直し・#4488）
 *  - タスクの定義: `tools/autopilot/tasks.json`（repo 共通）+ `tmp/autopilot-tasks.local.json`（手元）
 *  - タスクの実行の記録: `tmp/autopilot-tasks-state.json`
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const project = require('./project');
const { readResultFile } = require('./contract');
const { sanitizeForSurface, HITL_LABEL, AUTOPILOT_LABEL, ownsItem, issueTrustPlan, issueTrustLogins } = require('./phases');
const { isArtifactUrl } = require('./current-status');
const L = require('./learnings');
const T = require('./tasks');
const C = require('./credentials');
const credentialsIo = require('./credentials-io');
const J = require('./judgment-ledger');
const judgmentIo = require('./judgment-ledger-io');
const SEO = require('./seo-monthly');
const WX = require('./weekly-x-post');
const R = require('./recheck');

const execFileP = promisify(execFile);

const TASKS_REPO_FILE = 'tools/autopilot/tasks.json';
const TASKS_LOCAL_FILE = 'tmp/autopilot-tasks.local.json';
const TASKS_STATE_FILE = 'tmp/autopilot-tasks-state.json';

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
            taskRuns: new Map(), forced: [], learningsBusy: null, lastLearningsError: null,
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
 * Issue に結びつかない worker（タスク・学びの PR）を 1 回走らせる。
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
        ? L.renderAgreedLearningsWorkFile(review.agreed || [], { issue: review.issue, url: review.url, repo: cfg.repo, entries })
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
            writeJson(prRecordPath(root), { number: n, ids, key, review: review ? review.issue : null, createdAt: new Date(cfg.now()).toISOString() });
            log(`learnings: PR #${n} を作りました（${ids.length} 件）`);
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
 * 学びの PR を確かめる（モニターのボタン・`POST /learnings/check`・#3259）。develop は人間の Approve が必須なので、
 * Bot はマージしない。モニターが PR を開き、人間が GitHub で Approve してマージする。
 * - マージされていたら、PR に入れた学びと記録を消す（学びの worktree も片づける）
 * - 閉じられていたら記録だけ消す（学びは残る＝次に PR にし直せる）
 * - 開いていれば、マージしてよいか（CI・変えたファイル）を返す。読むだけで何も書かない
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
    if (outcome.action === 'close') {
        // 全部「捨てる」・「書かない」だった: 書くものが無いので、学びを片づけて Issue を閉じる
        removeLearnings(root, rec.ids);
        writeReviewRecord(root, null);
        try {
            const token = await io.botToken();
            await io.postIssueComment(cfg.repo, rec.issue, '見直しの答えでは、書く学びがありませんでした（全部「捨てる」か「書かない」）。ためた学びを片づけて閉じます。', token);
            await io.closeIssue(cfg.repo, rec.issue, token);
        } catch (e) { log(`learnings-review #${rec.issue}: 閉じられませんでした: ${sanitizeForSurface(e.message, 200)}`); }
    }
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

function loadTasks(root) {
    const repo = readJson(path.join(root, TASKS_REPO_FILE), { tasks: [] });
    const local = readJson(path.join(root, TASKS_LOCAL_FILE), { tasks: [] });
    return T.mergeTaskDefs((repo && repo.tasks) || [], (local && local.tasks) || []);
}

/** モニターで作ったタスクを手元の定義に足す（同じ id は置きかえ） */
function addLocalTask(root, task) {
    const file = path.join(root, TASKS_LOCAL_FILE);
    const cur = readJson(file, { tasks: [] }) || { tasks: [] };
    const tasks = (cur.tasks || []).filter((t) => t.id !== task.id);
    tasks.push(task);
    writeJson(file, { ...cur, tasks });
}

function loadTaskState(root) {
    return readJson(path.join(root, TASKS_STATE_FILE), {}) || {};
}

function saveTaskState(root, st) {
    writeJson(path.join(root, TASKS_STATE_FILE), st);
}

function tasksResponse(cfg, state) {
    const root = rootOf(cfg);
    const { tasks, invalid } = loadTasks(root);
    const s = lt(state);
    return {
        // まだ tick が見ていない新しい定義も「次の実行」を出せるよう、記録には書かずに種を足して見せる
        tasks: T.taskRows(tasks, T.seedTaskState(tasks, loadTaskState(root), cfg.now()).state, { running: [...s.taskRuns.keys()], forced: s.forced }),
        invalid,
        // 確かめ直しを待つ Issue と次の日（組み込みのタスク recheck が前の回に残したもの・#4299）
        rechecks: rechecksFromTaskState(tasks, loadTaskState(root)),
    };
}

/**
 * タスクの記録から、確かめ直しを待つ一覧を取り出す。組み込みの recheck のタスクが無ければ空。
 * @returns {object[]}
 */
function rechecksFromTaskState(tasks, st) {
    const def = (tasks || []).find((t) => t && t.builtin === 'recheck');
    const rows = def && st && st[def.id] && st[def.id].recheckWaiting;
    return Array.isArray(rows) ? rows : [];
}

/**
 * 時刻が来たタスク・「いま実行」を押されたタスクを worker で実行する（tick から呼ぶ・fire-and-forget）。
 * pause 中は tick が先に return するので呼ばれない。
 */
async function applyDueTasks(cfg, state, log, deps = {}) {
    const root = rootOf(cfg);
    const s = lt(state);
    const { tasks, invalid } = loadTasks(root);
    for (const bad of invalid) log(`task ${bad.id}: 定義が正しくないので飛ばします（${bad.errors.join('; ')}）`);
    const seeded = T.seedTaskState(tasks, loadTaskState(root), cfg.now());
    if (seeded.changed) saveTaskState(root, seeded.state);
    const picks = T.dueTasks(tasks, seeded.state, {
        nowMs: cfg.now(), running: [...s.taskRuns.keys()], forced: s.forced,
        limit: cfg.taskConcurrency || DEFAULT_TASK_CONCURRENCY,
    });
    // 並列の計画（scheduler.js）: Issue の worker と同じ上限（全体・重い・空きメモリ）に数える。
    // 枠が無ければ始めない（「いま実行」は forced に残り、次の tick で試す）
    let allowed = picks;
    if (deps.planSlots && picks.length) {
        const ok = new Set(deps.planSlots(picks.map((pk) => ({
            issue: `task:${pk.id}`, weight: T.taskWeight(tasks.find((t) => t.id === pk.id)),
        }))));
        allowed = picks.filter((pk) => ok.has(`task:${pk.id}`));
    }
    const started = [];
    for (const pick of allowed) {
        const def = tasks.find((t) => t.id === pick.id);
        s.forced = s.forced.filter((id) => id !== pick.id);
        const p = runTask(def, pick.reason, cfg, state, log, deps);
        s.taskRuns.set(def.id, { since: cfg.now(), reason: pick.reason, session: `autopilot-task-${def.id}`, weight: T.taskWeight(def), promise: p });
        started.push(pick.id);
        if (deps.await) await p;
    }
    return started;
}

async function runTask(def, reason, cfg, state, log, deps = {}) {
    const root = rootOf(cfg);
    const s = lt(state);
    const startedAt = cfg.now();
    let outcome = 'failed';
    let summary = null;
    log(`task ${def.id}: 実行します（${reason === 'forced' ? 'いま実行' : '予定の時刻'}）`);
    let extra = null;
    try {
        if (def.builtin) {
            // 組み込みのタスクは worker を起こさずに daemon が行う（#3355）
            const r = await runBuiltinTask(def, cfg, loadTaskState(root)[def.id], log, { daemonState: state, ...deps }, state);
            outcome = r.signal;
            summary = r.summary;
            extra = r.record;
            return;
        }
        const promptRel = `tmp/autopilot-task-${def.id}.md`;
        const r = await runDetachedWorker({
            key: `task-${def.id}`, phase: 'task', skill: 'autopilot-task', cfg, log, state,
            env: { AUTOPILOT_TASK_ID: def.id, AUTOPILOT_TASK_PROMPT_FILE: promptRel },
            prepare: async (cwd) => {
                // 何度も走る定期タスクは、変更が残っていなければ最新の develop にそろえて始める
                const exec = deps.execFileP || execFileP;
                try {
                    const { stdout } = await exec('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
                    if (!String(stdout).trim()) {
                        await exec('git', ['fetch', '-q', 'origin', 'develop'], { cwd });
                        await exec('git', ['checkout', '-q', '--detach', 'origin/develop'], { cwd });
                    }
                } catch (e) { log(`task ${def.id}: develop へそろえられませんでした（続けます）: ${e.message}`); }
                const text = def.prompt
                    ? def.prompt
                    : fs.readFileSync(path.join(cwd, def.promptFile), 'utf8');
                fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
                fs.writeFileSync(path.join(cwd, promptRel), `# タスク: ${def.title}\n\n${text}\n`);
            },
        }, deps);
        if (!r.ok) throw new Error(r.reason);
        outcome = r.result.signal;
        summary = r.result.summary || r.result.reason || r.result.error || null;
    } catch (e) {
        summary = sanitizeForSurface(e.message || String(e), 300);
    } finally {
        const st = loadTaskState(root);
        st[def.id] = T.recordTaskRun(st[def.id], { def, reason, startedAt, endedAt: cfg.now(), outcome, summary });
        if (extra) st[def.id] = { ...st[def.id], ...extra };
        saveTaskState(root, st);
        s.taskRuns.delete(def.id);
        log(`task ${def.id}: ${outcome}${summary ? ` — ${summary}` : ''}`);
    }
}

/**
 * 組み込みのタスクを daemon の中で行う（#3355）。
 * @returns {Promise<{signal: string, summary: string, record?: object}>} record はタスクの記録に足す値
 */
async function runBuiltinTask(def, cfg, prevState, log, deps = {}, state = {}) {
    if (def.builtin === 'credential-expiry') return runCredentialExpiryCheck(cfg, prevState, log, deps);
    if (def.builtin === 'judgment-check') return runJudgmentCheck(cfg, prevState, log, deps);
    if (def.builtin === 'seo-monthly') return runSeoMonthly(def, cfg, prevState, log, deps);
    if (def.builtin === 'weekly-x-post') return runWeeklyXPost(def, cfg, prevState, log, deps, state);
    if (def.builtin === 'recheck') return runRecheck(def, cfg, state, log, deps);
    return { signal: 'error', summary: `unknown builtin: ${def.builtin}` };
}

/**
 * 鍵と読むだけの PAT の期限を確かめ、残りが 14 日を切ったら人間待ちの Issue を出す（#3355）。
 * 判断は credentials.js の `credentialAlertPlan`。Issue を作る・Project に入れる・🙋 を付けるのは daemon
 * （単一ライター）。前の知らせの記録はタスクの記録（`tmp/autopilot-tasks-state.json`）の `credentialAlert` に持つ。
 * 開発者ごとに daemon が動くので、それぞれが自分の環境の鍵と PAT だけを見る。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {object} prevState このタスクの前の記録
 * @param {function} log
 * @param {object} [deps] テスト用（collect / io）
 */
async function runCredentialExpiryCheck(cfg, prevState, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const collect = deps.collectCredentialExpiry || credentialsIo.collectCredentialExpiry;
    const report = await collect({ env: process.env, nowMs: cfg.now() }, { gh: deps.credentialGh || credentialsIo.projectGh });
    const prev = (prevState && prevState.credentialAlert) || null;
    let issueOpen = false;
    if (prev && Number.isInteger(prev.issue)) {
        try {
            issueOpen = (await io.getIssueMeta(cfg.repo, prev.issue, await io.readToken())).state === 'OPEN';
        } catch (e) {
            // 確かめられないときは開いているとみなす（二重に Issue を作らない側に倒す）
            issueOpen = true;
            log(`task credential-expiry-check: #${prev.issue} の状態を確かめられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
    }
    let plan = C.credentialAlertPlan(report, prev, { issueOpen, assignee: cfg.assignee });
    if (plan.action === 'create') {
        // 記録が消えた・前の Issue が閉じたときも、同じ担当の開いた人間待ちの Issue があれば作らない（二重にしない）
        let found = null;
        try {
            found = C.pickCredentialAlertIssue(await io.listOpenIssuesByLabel(cfg.repo,
                { label: HITL_LABEL, assignee: cfg.assignee || undefined }, await io.readToken()), cfg.assignee);
        } catch (e) {
            // 探せなくても知らせは止めない（週 1 回なので、逃すと次は 7 日後になる）
            log(`task credential-expiry-check: 開いた Issue を探せませんでした（作ります）: ${sanitizeForSurface(e.message, 200)}`);
        }
        if (found != null) {
            plan = C.credentialAlertPlan(report, { issue: found, stage: plan.stage, ids: plan.record.ids },
                { issueOpen: true, assignee: cfg.assignee });
            log(`task credential-expiry-check: 開いた人間待ちの Issue #${found} があるので作りません`);
        }
    }
    let record = plan.record;
    if (plan.action === 'create') {
        const token = await io.botToken();
        const number = await io.createIssue(cfg.repo, {
            title: plan.title, body: plan.body, labels: [HITL_LABEL],
            assignees: cfg.assignee ? [cfg.assignee] : [],
        }, token);
        record = { ...plan.record, issue: number };
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, C.credentialAlertIntents(), token);
        } catch (e) {
            log(`task credential-expiry-check: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        log(`task credential-expiry-check: 人間待ちの Issue #${number} を作りました`);
    } else if (plan.action === 'comment') {
        await io.postIssueComment(cfg.repo, plan.issue, plan.comment, await io.botToken());
        log(`task credential-expiry-check: #${plan.issue} にコメントを足しました（${plan.stage}）`);
    }
    const summary = C.credentialSummary(report, plan);
    return { signal: 'done', summary, record: { credentialAlert: record } };
}

/**
 * AI の迷った判断・見送りの台帳（main checkout の `tmp/autopilot-judgments.jsonl`）がたまったら、確かめの Issue を作り、
 * 鍵ごとの質問をモニターの「答える」に出す（#4281）。判断は judgment-ledger.js の `judgmentCheckPlan`。
 * Issue を作る・Project に入れる・🙋 を付けるのは daemon（単一ライター）。前の確かめは記録の `judgmentCheck` に持ち、
 * その Issue が開いているあいだは次を出さない（人間に同じことを重ねて聞かない）。聞いた判断は台帳に印（`asked`）を足して数えない。
 * 人間が答えて 🙋 を外すと、worker が答えを手本の文書（`JUDGMENT_PERSONA_DOC`）に書いて PR にする（Issue の本文の手順）。
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now, repoRoot }
 * @param {object} prevState このタスクの前の記録
 * @param {function} log
 * @param {object} [deps] テスト用（io / recordQuestions）。daemonState は runTask が渡す daemon の状態（質問の置き場）
 */
async function runJudgmentCheck(cfg, prevState, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const root = rootOf(cfg);
    const entries = judgmentIo.readJudgments(root);
    const prev = (prevState && prevState.judgmentCheck) || null;
    let issueOpen = false;
    if (prev && Number.isInteger(prev.issue)) {
        try {
            issueOpen = (await io.getIssueMeta(cfg.repo, prev.issue, await io.readToken())).state === 'OPEN';
        } catch (e) {
            issueOpen = true; // 確かめられないときは開いているとみなす（二重に聞かない側に倒す）
            log(`task judgment-check: #${prev.issue} の状態を確かめられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
    }
    const plan = J.judgmentCheckPlan(entries, prev, { issueOpen });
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
    return { signal: 'done', summary: `確かめの Issue #${number} を作った（${plan.keys.join('・')}）`, record: { judgmentCheck: { issue: number, keys: plan.keys } } };
}

/**
 * その月の「SEO の月次」の人間待ちの Issue を作る（#4238）。判断は seo-monthly.js の `seoMonthlyPlan`。
 * Issue を作る・Project に入れる・🙋 を付けるのは daemon（単一ライター）。月ごとの Issue の番号は
 * タスクの記録（`tmp/autopilot-tasks-state.json`）の `seoMonthly` に持つ。記録が無いときは、Bot が作った
 * その月の Issue を目印か題で探す。開いた人間待ちの一覧に加えて、題の search で閉じた・🙋 を外したものも探す
 * （開発者ごとに daemon が動いても、月に 1 つにするため担当で絞らない・#4244）。
 * @param {object} def タスクの定義（ログの名前に使う）
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {object} prevState このタスクの前の記録
 * @param {function} log
 * @param {object} [deps] テスト用（io）
 * @returns {Promise<{signal: string, summary: string, record: {seoMonthly: object}}>}
 */
async function runSeoMonthly(def, cfg, prevState, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = `task ${def.id}`;
    const prev = (prevState && prevState.seoMonthly) || null;
    const nowMs = cfg.now();
    let plan = SEO.seoMonthlyPlan(nowMs, prev);
    if (plan.action === 'create') {
        // 開いた人間待ちの一覧（search の索引の遅れを補う）と、閉じた・🙋 を外したものも含む search の両方で探す（#4244）。
        // どちらかが落ちても、もう片方で探す。両方とも落ちたら作る（月 1 回なので、逃すと次は来月になる）
        const candidates = [];
        const lookups = [
            ['開いた人間待ちの Issue', async () => io.listOpenIssuesByLabel(cfg.repo, { label: HITL_LABEL }, await io.readToken())],
            ['題が月次の Issue', async () => io.searchIssuesByTitle(cfg.repo, SEO.SEO_MONTHLY_SEARCH_PHRASE, await io.readToken())],
        ];
        let failed = 0;
        for (const [what, fn] of lookups) {
            try {
                candidates.push(...((await fn()) || []));
            } catch (e) {
                failed += 1;
                log(`${name}: ${what}を探せませんでした: ${sanitizeForSurface(e.message, 200)}`);
            }
        }
        if (failed === lookups.length) log(`${name}: その月の Issue を探せませんでした（作ります）`);
        plan = SEO.seoMonthlyPlan(nowMs, prev, {
            issue: SEO.findSeoMonthlyIssue(candidates, plan.month),
            prevIssue: SEO.findSeoMonthlyIssue(candidates, SEO.previousMonthKey(plan.month)),
        });
    }
    let record = plan.record;
    let number = plan.issue;
    if (plan.action === 'create') {
        const token = await io.botToken();
        number = await io.createIssue(cfg.repo, {
            title: plan.title, body: plan.body, labels: [HITL_LABEL],
            assignees: cfg.assignee ? [cfg.assignee] : [],
        }, token);
        record = SEO.recordSeoMonthlyIssue(plan.record, plan.month, number);
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, SEO.seoMonthlyIntents(), token);
        } catch (e) {
            log(`${name}: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        log(`${name}: 人間待ちの Issue #${number} を作りました（${plan.month}）`);
    }
    return { signal: 'done', summary: SEO.seoMonthlySummary(plan, number), record: { seoMonthly: record } };
}

/**
 * その週の「今週のスモウルビー」の X の文案を入れた人間待ちの Issue を作る（#4420）。判断は weekly-x-post.js の
 * `weeklyXPostPlan`。週ごとの Issue の番号はタスクの記録の `weeklyXPost` に持つ。記録が無いときは、SEO の月次と同じく
 * 開いた人間待ちの一覧と題の search の両方で、Bot が作ったその週の Issue を探す（担当で絞らない）。
 * 作るときだけ、先週 develop にマージした PR を読み（読み取りのトークン）、軽い worker に 1 つ選んで文案を書かせる。
 * PR を読めない・worker が落ちた・文案が決まりに合わないときは、決まった文案で作る（週 1 回なので逃さない）。
 * 使う人に見える PR が無い・worker が紹介するものが無いと答えた週は休む（Issue を作らない）。
 * Issue を作る・Project に入れるのは daemon（単一ライター）。worker は結果を返すだけ。
 * @param {object} def タスクの定義（ログの名前に使う）
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {object} prevState このタスクの前の記録
 * @param {function} log
 * @param {object} [deps] テスト用（io・runWeeklyXPostWorker）と worker の起動（workerCommand）
 * @param {object} [state] daemon の状態（worker の blocked をモニターに出す）
 * @returns {Promise<{signal: string, summary: string, record: {weeklyXPost: object}}>}
 */
async function runWeeklyXPost(def, cfg, prevState, log, deps = {}, state = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = `task ${def.id}`;
    const prev = (prevState && prevState.weeklyXPost) || null;
    const nowMs = cfg.now();
    let plan = WX.weeklyXPostPlan(nowMs, prev);
    if (plan.action === 'create') {
        const candidates = [];
        const lookups = [
            ['開いた人間待ちの Issue', async () => io.listOpenIssuesByLabel(cfg.repo, { label: HITL_LABEL }, await io.readToken())],
            ['題が「今週のスモウルビー」の Issue', async () => io.searchIssuesByTitle(cfg.repo, WX.WEEKLY_X_POST_SEARCH_PHRASE, await io.readToken())],
        ];
        let failed = 0;
        for (const [what, fn] of lookups) {
            try {
                candidates.push(...((await fn()) || []));
            } catch (e) {
                failed += 1;
                log(`${name}: ${what}を探せませんでした: ${sanitizeForSurface(e.message, 200)}`);
            }
        }
        if (failed === lookups.length) log(`${name}: その週の Issue を探せませんでした（作ります）`);
        plan = WX.weeklyXPostPlan(nowMs, prev, { issue: WX.findWeeklyXPostIssue(candidates, plan.week) });
    }
    let record = plan.record;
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
        const rest = (reason) => ({ signal: 'done', summary: WX.weeklyXPostSummary({ action: 'rest', week: plan.week, reason }), record: { weeklyXPost: plan.record } });
        let post = null;
        if (material) {
            if (!material.items.length) return rest('使う人に見える PR が無い');
            try {
                const r = await (deps.runWeeklyXPostWorker || runWeeklyXPostWorker)(plan.week, material, prev, cfg, state, log, deps);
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
        record = WX.recordWeeklyXPostIssue(plan.record, plan.week, number);
        try {
            const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, number, token);
            await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId, WX.weeklyXPostIntents(), token);
        } catch (e) {
            log(`${name}: #${number} を Project に入れられませんでした: ${sanitizeForSurface(e.message, 200)}`);
        }
        log(`${name}: 人間待ちの Issue #${number} を作りました（${plan.week} の週）`);
    }
    return { signal: 'done', summary: WX.weeklyXPostSummary(plan, number), record: { weeklyXPost: record } };
}

/**
 * 「今週のスモウルビー」の文案を書く worker を 1 つ走らせる（`autopilot-weekly-x-post`）。最新の develop にそろえて始める。
 * @returns {Promise<{ok: boolean, result?: object, reason?: string}>}
 */
async function runWeeklyXPostWorker(week, material, prev, cfg, state, log, deps = {}) {
    const promptRel = 'tmp/autopilot-weekly-x-post.md';
    return runDetachedWorker({
        key: 'weekly-x-post', phase: 'weekly-x-post', skill: 'autopilot-weekly-x-post', cfg, log, state,
        env: { AUTOPILOT_X_POST_PROMPT_FILE: promptRel },
        prepare: async (cwd) => {
            const exec = deps.execFileP || execFileP;
            try {
                const { stdout } = await exec('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
                if (!String(stdout).trim()) {
                    await exec('git', ['fetch', '-q', 'origin', 'develop'], { cwd });
                    await exec('git', ['checkout', '-q', '--detach', 'origin/develop'], { cwd });
                }
            } catch (e) { log(`weekly-x-post: develop へそろえられませんでした（続けます）: ${e.message}`); }
            fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
            fs.writeFileSync(path.join(cwd, promptRel), WX.weeklyXPostPromptText(week, material, prev));
        },
    }, deps);
}

/**
 * 確かめ直す日が来た Issue を、軽い worker で 1 件ずつ確かめる（#4287）。判断は recheck.js の純粋関数。
 * 候補は、tick の Project の一覧（`state.itemsCache`）のうち Status が Icebox / Backlog で自分の担当のものと、
 * 本文に `autopilot-recheck` を含む `🤖 autopilot` の開いた Issue（検索の API 1 回）の重なり。コメント（目印）は本文の日が来たものだけ読む。
 * 書くのは daemon（単一ライター）: 目印付きのコメント・Status（Sprint Backlog へ。開いた PR があれば Blocked へ・#4313）・🙋。worker は結果を返すだけ。
 * 信用しない書き手の Issue は、本文の条件を worker に渡さずに飛ばす（#2901）。
 * @param {object} def タスクの定義
 * @param {object} cfg { repo, owner, project, projectId, fields, assignee, now }
 * @param {object} state daemon の状態（`itemsCache` と、続けて失敗した回数 `learnTasks.recheckFailures`）
 * @param {function} log
 * @param {object} [deps] テスト用（io・runWorker）と worker の起動（workerCommand）
 * @returns {Promise<{signal: string, summary: string}>}
 */
async function runRecheck(def, cfg, state, log, deps = {}) {
    const io = { ...project, ...(deps.io || {}) };
    const name = `task ${def.id}`;
    const nowMs = cfg.now();
    const s = lt(state);
    if (!s.recheckFailures) s.recheckFailures = new Map();
    const items = (state.itemsCache && state.itemsCache.items) || [];
    if (!items.length) return { signal: 'done', summary: 'Project の一覧がまだ無いので、次の回に確かめる' };
    const byIssue = new Map(items
        .filter((it) => it && R.RECHECK_STATUSES.includes(it.status) && ownsItem(it, cfg.assignee))
        .map((it) => [it.issue, it]));
    // 確かめ直しを待つ Issue と次の日（モニターのタスクの欄に出す・#4299）。タスクの記録に残す
    if (!byIssue.size) return { signal: 'done', summary: R.recheckSummary([]), record: { recheckWaiting: [] } };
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
    return { signal: 'done', summary: R.recheckSummary(results), record: { recheckWaiting: R.recheckWaitingList(waiting) } };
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
            const exec = deps.execFileP || execFileP;
            try {
                const { stdout } = await exec('git', ['status', '--porcelain'], { cwd, encoding: 'utf8' });
                if (!String(stdout).trim()) {
                    await exec('git', ['fetch', '-q', 'origin', 'develop'], { cwd });
                    await exec('git', ['checkout', '-q', '--detach', 'origin/develop'], { cwd });
                }
            } catch (e) { log(`recheck #${c.issue}: develop へそろえられませんでした（続けます）: ${e.message}`); }
            fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
            fs.writeFileSync(path.join(cwd, promptRel), R.recheckPromptText({ issue: c.issue, title: c.title, what: c.directive.what }));
        },
    }, deps);
}

/**
 * 並列の計画に数える、Issue に結びつかない実行中の worker（タスクと学びの PR）。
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
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 60_000) req.destroy(); });
    req.on('end', () => {
        let body;
        try { body = JSON.parse(raw || '{}'); } catch { return cb(null); }
        cb(body);
    });
}

/**
 * `/learnings*` と `/tasks*` を受ける。受けたら true（daemon の startHttp は先頭でこれを呼ぶ）。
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
    if (req.method === 'POST' && p === '/tasks') {
        readBody(req, (body) => {
            if (!body) return send(400, { error: 'invalid json' });
            const r = T.taskFromInput(body, cfg.now());
            if (!r.ok) return send(400, { error: r.errors.join('; ') });
            addLocalTask(root, r.task);
            log(`task ${r.task.id}: 手元の定義に足しました（${T.scheduleLabel(r.task)}）`);
            return send(200, { ok: true, task: r.task });
        });
        return true;
    }
    if (req.method === 'POST' && p === '/tasks/run') {
        const id = url.searchParams.get('id') || '';
        const { tasks } = loadTasks(root);
        if (!tasks.some((t) => t.id === id)) { send(404, { error: 'no such task', id }); return true; }
        const s = lt(state);
        if (!s.forced.includes(id)) s.forced.push(id);
        // tick を待たずにすぐ始める（pause 中は積むだけで、再開したら走る）
        if (!state.paused && !state.booting) applyDueTasks(cfg, state, log, deps).catch((e) => log(`task run error: ${e.message}`));
        send(200, { queued: id });
        return true;
    }
    if (req.method === 'GET' && p === '/tasks/log') {
        const id = url.searchParams.get('id') || '';
        const r = lt(state).taskRuns.get(id);
        res.writeHead(r ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(r && ctx.capture ? ctx.capture(r.session) : `タスク ${id} は実行中ではありません`);
        return true;
    }
    return false;
}

module.exports = {
    TASKS_REPO_FILE,
    TASKS_LOCAL_FILE,
    TASKS_STATE_FILE,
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
    loadTasks,
    addLocalTask,
    loadTaskState,
    tasksResponse,
    applyDueTasks,
    runTask,
    runBuiltinTask,
    runCredentialExpiryCheck,
    runJudgmentCheck,
    runSeoMonthly,
    runRecheck,
    runDetachedWorker,
    runningWorkers,
    handleLearnTasksHttp,
};
