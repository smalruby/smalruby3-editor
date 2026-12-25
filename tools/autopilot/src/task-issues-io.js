'use strict';
/**
 * task-issues-io.js — タスクの Issue（Kind=Task）を動かす I/O（#4644・EPIC #4430）。
 *
 * 判断は task-issues.js の純粋関数に置き、ここは GitHub の読み書きと worker の起動だけを持つ。
 * daemon の tick から {@link applyTaskIssues} を 1 回呼ぶ（新しいタイマーは持たない）。
 * モニターの「＋ タスクを作る」と「実行してよい」は {@link handleTaskIssuesHttp} が受ける（#4647）。
 *
 * 次の予定・回数・始めたかどうかは、Bot のコメントの目印が正。メモリの控え（`state.learnTasks.taskIssues`）は、
 * API を節約し、モニターに出すためのもので、捨てても Issue から作り直せる。書く順の決まり:
 *  - 🙋 → `waiting` の目印（逆だと、🙋 を付けそこねたときに人間を待たずに動く）
 *  - `running` の目印 → worker（逆だと、途中で落ちたときに二重に動く）
 *  - 読むときは、コメント → 🙋 と本文 → 書き手（`waiting` が見えたなら、その前に付けた 🙋 も必ず見える。
 *    本文を読んだあとの書きかえは、書き手の確かめに出る）
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const project = require('./project');
const T = require('./task-issues');
const { taskWeight } = require('./tasks');
const {
    sanitizeForSurface, HITL_LABEL, AUTOPILOT_LABEL, AFTER_RELEASE_LABEL, TASK_KIND, isAutopilotBot, selectTaskIssueItems,
} = require('./phases');
const {
    runDetachedWorker, runBuiltinTask, alignToDevelop, learnTasksState, readBody, DEFAULT_TASK_CONCURRENCY,
} = require('./learn-tasks');
const { markBoardReleased, surfaceError } = require('./monitor-answers');

const execFileP = promisify(execFile);

/** 自分が書いた目印がコメントの一覧にまだ出ないとき、古い一覧とみなして待つ時間（人間が消したときに固まらないよう限る） */
const STALE_LIST_MS = 10 * 60 * 1000;

function memo(state) {
    const s = learnTasksState(state);
    // facts: issue → 控え / jobs: issue → 書き終えていない結果 / written: issue → 最後に書いた目印
    if (!s.taskIssues) s.taskIssues = { facts: new Map(), jobs: new Map(), written: new Map(), busy: false, ready: false };
    return s.taskIssues;
}

const ioOf = (deps) => ({ ...project, ...(deps.io || {}) });
const workerKey = (issue) => `task-issue-${issue}`;
const errorText = (e) => sanitizeForSurface((e && e.message) || String(e), 300);

/**
 * 担当の Kind=Task の Issue を 1 回りする。
 * @param {object[]} items GitHub で開いている Project item
 * @param {object} cfg { repo, assignee, now, taskConcurrency }
 * @param {object} state daemon の状態
 * @param {function} log
 * @param {object} deps { workerCommand, planSlots, checkTrust(item, capture) → 'ok'|'unavailable'|'block',
 *   unresolvedAfter(issue, body), recordQuestions(issue, result), enrollFollowUps(result) }。テストは io・runPhase・runBuiltinTask・await も
 */
async function applyTaskIssues(items, cfg, state, log, deps = {}) {
    const m = memo(state);
    if (m.busy) return;
    m.busy = true;
    try {
        for (const job of [...m.jobs.values()]) await finishRun(job, cfg, state, log, deps);
        const targets = selectTaskIssueItems(items, { assignee: cfg.assignee });
        const keep = new Set(targets.map((it) => it.issue));
        for (const n of [...m.facts.keys()]) {
            if (!keep.has(n) && !isActive(n, state)) await forget(n, cfg, state, log, deps);
        }
        for (const item of targets) {
            if (isActive(item.issue, state)) continue;
            try { await stepTaskIssue(item, cfg, state, log, deps); }
            catch (e) { log(`task #${item.issue}: 次の tick でやり直します: ${errorText(e)}`); }
        }
        m.ready = true;
    } finally {
        m.busy = false;
    }
}

/** 自分が起こした worker が動いているか、結果をまだ書き終えていない */
function isActive(issue, state) {
    return learnTasksState(state).taskRuns.has(T.taskRunKey(issue)) || memo(state).jobs.has(issue);
}

/**
 * もう動かさない Issue の控えを捨て、worktree を消す（Issue ごとに作るので、残すとたまり続ける）。
 * コミットしていない変更・どのブランチにも無いコミットがあれば残す。ブランチは消さない。
 */
async function forget(n, cfg, state, log, deps) {
    const m = memo(state);
    m.facts.delete(n);
    m.written.delete(n);
    const exec = deps.execFileP || execFileP;
    const root = cfg.repoRoot || project.REPO_ROOT;
    const bin = path.join(root, 'bin', 'autopilot-worktree');
    const run = async (cmd, args, cwd) => String((await exec(cmd, args, { cwd, encoding: 'utf8' })).stdout || '').trim();
    try {
        const wt = await run(bin, ['path', workerKey(n)], root);
        if (!wt || !fs.existsSync(wt)) return;
        if (await run('git', ['status', '--porcelain'], wt)
            || await run('git', ['rev-list', '--max-count=1', 'HEAD', '--not', '--branches', '--remotes'], wt)) {
            log(`task #${n}: コミット・push していない変更があるので worktree を残します`);
            return;
        }
        await run(bin, ['remove', workerKey(n)], root);
    } catch (e) { log(`task #${n}: worktree を片づけられませんでした: ${errorText(e)}`); }
}

async function stepTaskIssue(item, cfg, state, log, deps) {
    const io = ioOf(deps);
    const m = memo(state);
    const n = item.issue;
    const base = { issue: n, title: item.title, status: item.status };
    const token = await io.readToken();
    let meta = await io.getIssueMeta(cfg.repo, n, token);
    if (meta.state === 'CLOSED') { await forget(n, cfg, state, log, deps); return; }
    let hitl = meta.labels.includes(HITL_LABEL);
    if (meta.labels.includes(AFTER_RELEASE_LABEL)) { m.facts.set(n, { ...base, held: 'after-release' }); return; }
    // 信用できずに止めた（か、人間が止めた）もの。🙋 が外れたら確かめ直す
    if (item.status === 'Blocked' && hitl) {
        let held = T.blockedTaskHold(m.facts.get(n));
        if (held === undefined) held = T.blockedTaskHold(m.facts.get(n), T.latestTaskRecord(await io.listIssueComments(cfg.repo, n, token)));
        if (held) { m.facts.set(n, { ...base, held }); return; }
    }

    // 本文が前に読んだときと同じで、することが無ければ、コメントと書き手は読まない（毎 tick の API を 1 回にする）
    const cached = m.facts.get(n);
    if (cached && (!cached.held || cached.held === 'after') && cached.sha === T.taskBodySha(meta.body)) {
        if (cached.held) { // 先の Issue を待つあいだ（何日も続く）も読み直さない
            const waitingOn = await deps.unresolvedAfter(n, meta.body);
            if (waitingOn.length) { m.facts.set(n, { ...cached, ...base, waitingOn }); return; }
        }
        const f = { ...cached, ...base, held: undefined, waitingOn: undefined };
        if (!f.errors) f.step = T.taskStepPlan(f.task, f.record, { ...f, nowMs: cfg.now(), hitl }).action;
        m.facts.set(n, f);
        // 答えたあとに 🙋 が付いているなら、また人間の番（置き場に「答えた」が残ると、モニターで押せない）
        if (f.step === 'asked' && state.answerStore) state.answerStore.reopen(n);
        if (f.errors || !['ask', 'go', 'interrupted'].includes(f.step)) return;
        if (f.step === 'go' && !hasSlot(f, meta.body, cfg, state, deps)) return;
    }

    const comments = await io.listIssueComments(cfg.repo, n, token);
    meta = await io.getIssueMeta(cfg.repo, n, token);
    hitl = meta.labels.includes(HITL_LABEL);
    let authorship = null;
    const trust = await deps.checkTrust({ ...item, phase: 'task' }, (a) => { authorship = a; return a; });
    if (trust !== 'ok') { m.facts.set(n, { ...base, held: trust === 'block' ? 'untrusted' : 'unavailable' }); return; }
    const written = m.written.get(n);
    if (written && cfg.now() - written.at < STALE_LIST_MS
        && !comments.some((c) => isAutopilotBot(c.user) && String(c.body || '').startsWith(written.marker))) {
        log(`task #${n}: コメントの一覧がまだ古いので、次の tick で見直します`);
        return;
    }

    const sha = T.taskBodySha(meta.body);
    const parsed = T.parseTaskDirectives(meta.body);
    if (!parsed.ok) {
        if (!T.hasTaskInvalidComment(comments, sha)) {
            const bot = await io.botToken();
            await io.editLabels(cfg.repo, n, 'issue', { add: [HITL_LABEL] }, bot);
            await io.postIssueComment(cfg.repo, n, T.renderTaskInvalidComment(sha, parsed.errors), bot);
            log(`task #${n}: 本文の予定を読めません（${parsed.errors.length} 件）`);
        }
        m.facts.set(n, { ...base, sha, errors: parsed.errors });
        return;
    }

    const latest = T.latestTaskComment(comments);
    const edits = ((authorship && authorship.edits) || []).map((e) => e.at).filter(Number.isFinite);
    const created = Date.parse(meta.createdAt || '');
    const f = {
        ...base, sha, what: T.taskWhatText(meta.body), task: parsed.task, record: latest ? latest.record : null, last: T.latestTaskResult(comments),
        sinceMs: edits.length ? Math.max(...edits) : (Number.isFinite(created) ? created : undefined),
    };
    const plan = T.taskStepPlan(f.task, f.record, { ...f, nowMs: cfg.now(), hitl });
    f.step = plan.action;
    m.facts.set(n, f);
    if (plan.action === 'interrupted') {
        await finishRun(newJob(f, f.record, {
            state: 'failed', summary: '実行の途中で autopilot が止まりました。どこまで済んだか分からないので、もう一度は動かしません。',
        }), cfg, state, log, deps);
        return;
    }
    if (plan.action !== 'ask' && plan.action !== 'go') return;
    const waitingOn = deps.unresolvedAfter ? await deps.unresolvedAfter(n, meta.body) : [];
    if (waitingOn.length) { m.facts.set(n, { ...f, held: 'after', waitingOn }); return; }
    if (plan.action === 'ask') { await askGo(f, plan, meta.body, hitl, cfg, state, log, deps); return; }
    if (f.task.builtin) {
        if (hasSlot(f, meta.body, cfg, state, deps)) await startBuiltin(f, plan, latest, cfg, state, log, deps);
        return;
    }
    const handoff = T.latestHostHandoff(comments, n, plan.run);
    let host = handoff ? { dir: handoff.dir, step: T.hostHandoffStep(handoff, hasHostResult(handoff.dir, cfg)) } : null;
    if (host && host.step === 'missing') {
        if (f.record.state === 'asked') { await backToHost(f, handoff, cfg, state, log, deps); return; }
        host = null; // 本文を直して聞き直し、ゴーサインが出た。前の頼みは待たない
    }
    if (hasSlot(f, meta.body, cfg, state, deps)) await startRun(f, plan, { body: meta.body, comments, latest, host }, cfg, state, log, deps);
}

/** ホストの Claude が RESULT.md を書いたか。中身は読まない（確かめるのは worker） */
function hasHostResult(dir, cfg) {
    try {
        const st = fs.statSync(path.join(cfg.repoRoot || project.REPO_ROOT, dir, 'RESULT.md'));
        return st.isFile() && st.size > 0;
    } catch { return false; }
}

/** RESULT.md が無いまま 🙋 が外れた: 済みにも頼み直しにもせず、🙋 を付け直して待つ（#4645）。🙋 → 説明の順に書く */
async function backToHost(f, handoff, cfg, state, log, deps) {
    const io = ioOf(deps);
    const token = await io.botToken();
    await io.editLabels(cfg.repo, f.issue, 'issue', { add: [HITL_LABEL] }, token);
    if (state.monitorReleases) delete state.monitorReleases[f.issue]; // 🙋 はもう一度人間の番を表す
    if (state.answerStore) state.answerStore.reopen(f.issue);
    memo(state).facts.set(f.issue, { ...f, step: 'asked' });
    if (!handoff.noticed) await io.postIssueComment(cfg.repo, f.issue, T.renderHostMissingComment(handoff.dir), token);
    log(`task #${f.issue}: ホストの RESULT.md が無いので、済みにせず 🙋 に戻しました`);
}

/** 目印を書いたことを控える（次の tick の判断と、古い一覧の見分けに使う） */
function remember(f, rec, cfg, state) {
    const m = memo(state);
    m.written.set(f.issue, { marker: T.taskMarker(rec), at: cfg.now() });
    m.facts.set(f.issue, { ...f, record: T.parseTaskMarker(T.taskMarker(rec)) });
}

async function askGo(f, plan, body, hitl, cfg, state, log, deps) {
    const io = ioOf(deps);
    const rec = { run: plan.run, at: cfg.now(), next: plan.next, state: 'waiting', sha: f.sha };
    const comment = T.renderTaskAskComment(rec, { task: f.task, body, changed: plan.changed, last: f.last });
    const token = await io.botToken();
    if (!hitl) await io.editLabels(cfg.repo, f.issue, 'issue', { add: [HITL_LABEL] }, token);
    await io.postIssueComment(cfg.repo, f.issue, comment, token);
    remember({ ...f, step: 'waiting' }, rec, cfg, state);
    log(`task #${f.issue}: ゴーサインを聞きました（${plan.run} 回目${plan.changed ? '・本文が変わったので聞き直し' : ''}）`);
}

/** 並列の枠があるか。重さ・空きメモリの計画も同じものを通す */
function hasSlot(f, body, cfg, state, deps) {
    if (learnTasksState(state).taskRuns.size >= (cfg.taskConcurrency || DEFAULT_TASK_CONCURRENCY)) return false;
    if (!deps.planSlots) return true;
    const issue = `task:${T.taskRunKey(f.issue)}`;
    return deps.planSlots([{ issue, weight: weightOf(f, body) }]).includes(issue);
}

// 組みこみの本文は worker に渡さない説明なので、中の言葉から重さを推測しない
const weightOf = (f, body) => (f.task.builtin ? f.task.weight || 'light' : taskWeight({ weight: f.task.weight, title: f.title, prompt: body }));

/**
 * 組みこみのタスクを daemon の中で行う（#4646）。`running` の目印は書かない: どれも、その月・その週の Issue があれば
 * 作らないなど、何度動かしても同じ結果になるので、途中で落ちたら次の tick で動かしなおすほうがよい。
 */
async function startBuiltin(f, plan, latest, cfg, state, log, deps) {
    const s = learnTasksState(state);
    const key = T.taskRunKey(f.issue);
    const name = f.task.builtin;
    const rec = { run: plan.run, at: cfg.now(), next: plan.next, state: 'running', sha: f.sha };
    const run = { since: cfg.now(), reason: 'due', session: null, weight: weightOf(f) };
    s.taskRuns.set(key, run);
    log(`task #${f.issue}: 組みこみの ${name} を動かします（${plan.run} 回目）`);
    run.promise = (async () => {
        let outcome;
        try {
            const r = await (deps.runBuiltinTask || runBuiltinTask)(name, cfg, state, log, { daemonState: state, ...deps });
            outcome = { state: r.signal === 'done' ? 'done' : 'failed', summary: r.summary || '' };
        } catch (e) {
            outcome = { state: 'failed', summary: errorText(e) };
        }
        const job = newJob(f, rec, outcome);
        // 結果のコメントは 1 つを書きかえる（毎時のタスクで積もらせない）。聞いたコメントは、何に同意したかの記録として残す
        job.editId = latest.record.state === 'waiting' ? null : latest.comment.id;
        memo(state).jobs.set(f.issue, job);
        s.taskRuns.delete(key);
        await finishRun(job, cfg, state, log, deps);
    })();
    if (deps.await) await run.promise;
}

async function startRun(f, plan, src, cfg, state, log, deps) {
    const io = ioOf(deps);
    const s = learnTasksState(state);
    const key = T.taskRunKey(f.issue);
    const rec = { run: plan.run, at: cfg.now(), next: plan.next, state: 'running', sha: f.sha };
    // 枠は書く前に取る（書いているあいだにほかの処理が枠を数えても、上限を超えないように）
    const run = { since: cfg.now(), reason: 'due', session: `autopilot-${workerKey(f.issue)}`, weight: weightOf(f, src.body) };
    s.taskRuns.set(key, run);
    try {
        const token = await io.botToken();
        const asked = f.record.state === 'waiting' ? src.latest.comment : null;
        const comment = T.renderTaskStartedComment(rec, asked && asked.body);
        if (asked) await io.applyUpsertPlan(cfg.repo, f.issue, { action: 'patch', keepId: asked.id, deleteIds: [] }, comment, token);
        else await io.postIssueComment(cfg.repo, f.issue, comment, token);
    } catch (e) {
        s.taskRuns.delete(key);
        throw e;
    }
    remember(f, rec, cfg, state);
    if (state.answerStore) state.answerStore.take(f.issue); // 答えた質問をモニターから片づける（答えはコメントで渡る）
    log(`task #${f.issue}: 実行します（${plan.run} 回目）`);
    run.promise = runTaskIssue(f, rec, src, cfg, state, log, deps);
    if (deps.await) await run.promise;
}

async function runTaskIssue(f, rec, src, cfg, state, log, deps) {
    const promptRel = `tmp/autopilot-task-issue-${f.issue}.md`;
    let outcome;
    let result = null;
    try {
        const r = await runDetachedWorker({
            key: workerKey(f.issue), phase: 'task', skill: 'autopilot-task', cfg, log, state,
            env: { AUTOPILOT_TASK_ID: T.taskRunKey(f.issue), AUTOPILOT_TASK_ISSUE: String(f.issue), AUTOPILOT_TASK_PROMPT_FILE: promptRel },
            prepare: async (cwd) => {
                await alignToDevelop(cwd, `task #${f.issue}`, log, deps);
                fs.mkdirSync(path.join(cwd, 'tmp'), { recursive: true });
                fs.writeFileSync(path.join(cwd, promptRel), T.taskPromptText({
                    issue: f.issue, title: f.title, task: f.task, run: rec.run, body: src.body, comments: src.comments, host: src.host,
                }));
            },
        }, deps);
        if (!r.ok) throw new Error(r.reason);
        result = r.result;
        outcome = T.taskOutcome(result);
    } catch (e) {
        outcome = { state: 'failed', summary: errorText(e) };
    }
    const job = newJob(f, rec, outcome, result);
    memo(state).jobs.set(f.issue, job); // taskRuns から外す前に置く（あいだの tick が「途中で止まった」と見ないように）
    learnTasksState(state).taskRuns.delete(T.taskRunKey(f.issue));
    await finishRun(job, cfg, state, log, deps);
}

/** 1 回の実行の結果を書く仕事。済んだ段を `done` に覚え、失敗したら次の tick で続きから書く */
function newJob(f, started, outcome, result = null) {
    const rec = { ...started, next: T.nextRunAfterResult(f.task, started.at, outcome.state), state: outcome.state };
    return { f, rec, outcome, result, done: new Set(), busy: false };
}

/** 結果のコメントを書く。書きかえる先（組みこみ）が消されていたら、新しく書く */
async function writeResult(job, comment, cfg, io, token) {
    if (job.editId) {
        try {
            await io.applyUpsertPlan(cfg.repo, job.f.issue, { action: 'patch', keepId: job.editId, deleteIds: [] }, comment, token);
            return;
        } catch (e) {
            if (!/\b404\b/.test(String(e && e.message))) throw e;
            job.editId = null;
        }
    }
    await io.postIssueComment(cfg.repo, job.f.issue, comment, token);
}

async function finishRun(job, cfg, state, log, deps) {
    if (job.busy) return;
    job.busy = true;
    const io = ioOf(deps);
    const m = memo(state);
    const { f, rec, outcome, result } = job;
    const once = f.task.type === 'once';
    const step = async (name, fn) => { if (!job.done.has(name)) { await fn(); job.done.add(name); } };
    m.jobs.set(f.issue, job);
    try {
        const token = await io.botToken();
        // 一度きりの失敗は、ほかに人間が気づく機会が無いので 🙋。定期の失敗は、次に聞くときに前回の結果として出る
        // （組みこみは聞かないので、1 時間後にやり直す・nextRunAfterResult）
        if (rec.state === 'asked' || (rec.state === 'failed' && once)) {
            await step('hitl', () => io.editLabels(cfg.repo, f.issue, 'issue', { add: [HITL_LABEL] }, token));
        }
        await step('comment', async () => {
            const links = result ? [result.prUrl, ...(result.createdSubIssues || []).map((x) => `#${x}`),
                ...(result.followUps || []).map((x) => `#${x.number}`)].filter(Boolean) : [];
            const host = result && result.assist && result.assist.kind === 'host' ? result.assist : null;
            const comment = T.renderTaskResultComment(rec, { type: f.task.type, summary: outcome.summary, links, host, builtin: f.task.builtin });
            await writeResult(job, comment, cfg, io, token);
            remember({ ...f, last: T.parseTaskResult(comment), step: rec.state === 'asked' ? 'asked' : 'idle' }, rec, cfg, state);
        });
        if (once && rec.state === 'done') await step('close', () => io.closeIssue(cfg.repo, f.issue, token));
    } catch (e) {
        log(`task #${f.issue}: 結果を書けませんでした。次の tick で書き直します: ${errorText(e)}`);
        return;
    } finally {
        job.busy = false;
    }
    m.jobs.delete(f.issue);
    log(`task #${f.issue}: ${rec.state}（${rec.run} 回目）${outcome.summary ? ` — ${sanitizeForSurface(outcome.summary, 200)}` : ''}`);
    // 質問・follow-up の失敗で、書き終えた結果を書き直さない
    try {
        if (result && result.signal === 'hitl' && deps.recordQuestions) await deps.recordQuestions(f.issue, result);
        if (result && (result.followUps || []).length && deps.enrollFollowUps) await deps.enrollFollowUps({ ...result, issue: f.issue });
    } catch (e) { log(`task #${f.issue}: 質問・follow-up を載せられませんでした: ${errorText(e)}`); }
}

// ---------------------------------------------------------------- モニターの操作（#4647）

/**
 * モニターの「実行してよい」: 人間が見た回・見た本文のゴーサイン待ちなら 🙋 を外す。実行は tick が行う。
 * 画面の控えは古いことがあるので、押されたときに Issue を読み直して決める（読む順は {@link applyTaskIssues} と同じ）。
 * @param {{issue: number, run: number, sha: string}|null} body
 * @returns {Promise<{status: number, body: object}>}
 */
async function approveTaskIssue(body, cfg, state, log, deps = {}) {
    const { issue, run, sha } = body || {};
    const m = memo(state);
    const f = m.facts.get(issue);
    if (!f) return { status: 404, body: { error: 'この daemon が動かすタスクの Issue ではありません' } };
    const io = ioOf(deps);
    const refuse = (error) => ({ status: 409, body: { error, notNow: true, issue } });
    if (isActive(issue, state)) return refuse('もう実行しています');
    const token = await io.readToken();
    const comments = await io.listIssueComments(cfg.repo, issue, token);
    const meta = await io.getIssueMeta(cfg.repo, issue, token);
    const record = T.latestTaskRecord(comments);
    const plan = T.taskApprovePlan(record,
        { state: meta.state, hitl: meta.labels.includes(HITL_LABEL), sha: T.taskBodySha(meta.body) }, { run, sha });
    if (plan.action === 'refuse') return refuse(plan.message);
    if (plan.action === 'release') {
        await io.editLabels(cfg.repo, issue, 'issue', { remove: [HITL_LABEL] }, await io.botToken());
        log(`task #${issue}: モニターでゴーサインが出ました（${run} 回目）`);
    }
    // 組みこみは予定より前に聞くので、ゴーサインが出てもまだ始まらないことがある（`idle`）。この本文は聞いたときに読めている
    const { task } = T.parseTaskDirectives(meta.body);
    const step = T.taskStepPlan(task, record, { sha, sinceMs: f.sinceMs, nowMs: cfg.now(), hitl: false }).action;
    // 読んでいるあいだに tick が控えを進めていれば、戻さない
    if (m.facts.get(issue) === f) m.facts.set(issue, { ...f, step });
    markBoardReleased(state, issue);
    return { status: 200, body: { ok: true, issue, starts: step === 'go' } };
}

/**
 * モニターの「＋ タスクを作る」: Kind=Task の Issue を作って Project に入れる。🙋 は付けない（予定が来たら tick が聞く）。
 * @param {object|null} input {@link T.taskIssueFromInput}
 * @returns {Promise<{status: number, body: object}>}
 */
async function createTaskIssue(input, cfg, log, deps = {}) {
    const made = T.taskIssueFromInput(input);
    if (!made.ok) return { status: 400, body: { error: made.errors.join(' ') } };
    // Kind を書けないと、作った Issue がタスクにならない。作る前に確かめる
    const kind = cfg.fields && cfg.fields.Kind;
    if (!kind || !kind.options || !kind.options[TASK_KIND]) {
        return { status: 500, body: { error: `Project の Kind に選択肢 ${TASK_KIND} がないので作れません。GitHub の Project の設定で足し、daemon を再起動してください` } };
    }
    const io = ioOf(deps);
    const token = await io.botToken();
    const issue = await io.createIssue(cfg.repo, {
        title: made.title, body: made.body, labels: [AUTOPILOT_LABEL], assignees: cfg.assignee ? [cfg.assignee] : [],
    }, token);
    log(`task #${issue}: モニターからタスクの Issue を作りました`);
    try {
        const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, issue, token);
        // Kind が先（Status だけの Issue を、ふつうの Issue として扱わせない）
        await io.applyIntents({ projectId: cfg.projectId, fields: cfg.fields }, itemId,
            [{ field: 'Kind', value: TASK_KIND }, { field: 'Status', value: 'Backlog' }], token);
    } catch (e) {
        log(`task #${issue}: Project に入れられませんでした: ${errorText(e)}`);
        return { status: 502, body: { issue, error: `Issue #${issue} は作りましたが、Project に入れられませんでした。もう一度作らず、`
            + `GitHub で #${issue} を Project に入れて Kind を ${TASK_KIND}、Status を Backlog にしてください（${errorText(e)}）` } };
    }
    return { status: 200, body: { ok: true, issue } };
}

/**
 * `POST /tasks`（作る）と `POST /tasks/go`（実行してよい）を受ける。受けたら true。
 * @param {object} ctx { cfg, state, log, afterRelease() }
 */
function handleTaskIssuesHttp(req, res, url, ctx, deps = {}) {
    const run = {
        '/tasks': (body) => createTaskIssue(body, ctx.cfg, ctx.log, deps),
        '/tasks/go': (body) => approveTaskIssue(body, ctx.cfg, ctx.state, ctx.log, deps),
    }[url.pathname];
    if (req.method !== 'POST' || !run) return false;
    const send = (code, obj) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(obj));
    };
    // 起動待ちのあいだは Project の情報と Bot のトークンが無い
    if (ctx.state.booting) { send(503, { error: '起動しています。少し待ってから押してください', notNow: true }); return true; }
    readBody(req, (body) => {
        if (!body) { send(400, { error: '送られた中身を読めません' }); return; }
        run(body).then((r) => {
            send(r.status, r.body);
            if (r.status === 200 && url.pathname === '/tasks/go' && ctx.afterRelease) ctx.afterRelease();
        }).catch((e) => send(500, { error: surfaceError(e, ctx, ioOf(deps)) }));
    });
    return true;
}

module.exports = { applyTaskIssues, approveTaskIssue, createTaskIssue, handleTaskIssuesHttp };
