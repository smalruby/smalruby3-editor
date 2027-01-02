'use strict';
/**
 * task-issues-io.js — タスクの Issue（Kind=Task）を動かす I/O（#4644・EPIC #4430）。
 *
 * 判断は task-issues.js の純粋関数に置き、ここは GitHub の読み書きと worker の起動だけを持つ。
 * daemon の tick から {@link applyTaskIssues} を 1 回呼ぶ（新しいタイマーは持たない）。
 * タスクの Issue は、人間が作り・人間が本文を書き・人間が 🙋 を外したときだけ動かす（#5042）。そのため daemon は、
 * タスクの Issue を作らず、ゴーサインの 🙋 を外さない。モニターには下書きを返すだけ（{@link handleTaskIssuesHttp}）。
 *
 * 次の予定・回数・始めたかどうかは、Bot のコメントの目印が正。メモリの控え（`state.learnTasks.taskIssues`）は、
 * API を節約し、モニターに出すためのもので、捨てても Issue から作り直せる。書く順の決まり:
 *  - 🙋 → `waiting` の目印（逆だと、🙋 を付けそこねたときに人間を待たずに動く）
 *  - `running` の目印 → worker（逆だと、途中で落ちたときに二重に動く）
 *  - 読むときは、コメント → 🙋 と本文 → 書き手（`waiting` が見えたなら、その前に付けた 🙋 も必ず見える。
 *    本文を読んだあとの書きかえは、書き手の確かめに出る）
 *  - 始める直前に、🙋 を外したのが人間かを読む（`checkRelease`）
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const project = require('./project');
const T = require('./task-issues');
const { taskWeight } = require('./tasks');
const {
    sanitizeForSurface, HITL_LABEL, AFTER_RELEASE_LABEL, isAutopilotBot, selectTaskIssueItems, hitlReleasePlan,
} = require('./phases');
const {
    runDetachedWorker, runBuiltinTask, alignToDevelop, learnTasksState, readBody, DEFAULT_TASK_CONCURRENCY,
} = require('./learn-tasks');

const execFileP = promisify(execFile);

/** 自分が書いた目印がコメントの一覧にまだ出ないとき、古い一覧とみなして待つ時間（人間が消したときに固まらないよう限る） */
const STALE_LIST_MS = 10 * 60 * 1000;

function memo(state) {
    const s = learnTasksState(state);
    // lastDone: issue → モニターで済みにした回（最後に人間かホストがすること・#6138）
    // facts: issue → 控え / jobs: issue → 書き終えていない結果 / written: issue → 最後に書いた目印
    if (!s.taskIssues) s.taskIssues = { facts: new Map(), jobs: new Map(), written: new Map(), lastDone: new Map(), busy: false, ready: false };
    return s.taskIssues;
}

const ioOf = (deps) => ({ ...project, ...(deps.io || {}) });
const workerKey = (issue) => `task-issue-${issue}`;
/** モニターで話して作ったタスクなら、その話を済みにする（#6138）。本文はもう読んであるので、GitHub は読まない */
const linkTalk = (...args) => require('./talk-task-io').linkTaskTalk(...args);
const errorText = (e) => sanitizeForSurface((e && e.message) || String(e), 300);

/**
 * 担当の Kind=Task の Issue を 1 回りする。
 * @param {object[]} items GitHub で開いている Project item
 * @param {object} cfg { repo, assignee, now, taskConcurrency }
 * @param {object} state daemon の状態
 * @param {function} log
 * @param {object} deps { workerCommand, planSlots, checkTrust(item, capture, onPlan) → 'ok'|'unavailable'|'block',
 *   unresolvedAfter(issue, body), enrollFollowUps(result) }。テストは io・runPhase・runBuiltinTask・await も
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

/** 読んだコメントが、モニターで済ませたより前のものでも、済んだ番を戻さない */
const lastsOf = (m, n, lasts) => T.keepLasts(lasts.rows, m.lastDone.get(n) || 0, lasts.more);

/** 控えを置く。GitHub を待つあいだに済ませた番が、待つ前の控えから戻らないように、いつもここを通す */
function putFacts(m, n, f) {
    m.facts.set(n, f.lasts ? { ...f, lasts: lastsOf(m, n, f.lasts) } : f);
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
    m.lastDone.delete(n);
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
    const known = m.facts.get(n);
    // 止めているあいだも、用意のできた番は残す
    const base = { issue: n, title: item.title, status: item.status, ...(known && known.lasts ? { lasts: known.lasts } : {}) };
    const token = await io.readToken();
    let meta = await io.getIssueMeta(cfg.repo, n, token);
    if (meta.state === 'CLOSED') { await forget(n, cfg, state, log, deps); return; }
    let hitl = meta.labels.includes(HITL_LABEL);
    if (meta.labels.includes(AFTER_RELEASE_LABEL)) { putFacts(m, n, { ...base, held: 'after-release' }); return; }
    // 信用できずに止めた（か、人間が止めた）もの。🙋 が外れたら確かめ直す
    if (item.status === 'Blocked' && hitl) {
        let held = T.blockedTaskHold(m.facts.get(n));
        if (held === undefined) held = T.blockedTaskHold(m.facts.get(n), T.latestTaskRecord(await io.listIssueComments(cfg.repo, n, token)));
        if (held) { putFacts(m, n, { ...base, held }); return; }
    }

    // 本文が前に読んだときと同じで、することが無ければ、コメントと書き手は読まない（毎 tick の API を 1 回にする）
    const cached = m.facts.get(n);
    if (cached && (!cached.held || cached.held === 'after') && cached.sha === T.taskBodySha(meta.body)) {
        linkTalk(state, n, meta.body, cfg, log); // 前の tick で書けなかったとき
        if (cached.held) { // 先の Issue を待つあいだ（何日も続く）も読み直さない
            const waitingOn = await deps.unresolvedAfter(n, meta.body);
            if (waitingOn.length) { putFacts(m, n, { ...cached, ...base, waitingOn }); return; }
        }
        const f = { ...cached, ...base, held: undefined, waitingOn: undefined };
        if (!f.errors) f.step = T.taskStepPlan(f.task, f.record, { ...f, nowMs: cfg.now(), hitl }).action;
        putFacts(m, n, f);
        if (f.errors || !['ask', 'go', 'interrupted'].includes(f.step)) return;
        if (f.step === 'go' && !hasSlot(f, meta.body, cfg, state, deps)) return;
    }

    const comments = await io.listIssueComments(cfg.repo, n, token);
    meta = await io.getIssueMeta(cfg.repo, n, token);
    hitl = meta.labels.includes(HITL_LABEL);
    let authorship = null;
    let why = null;
    const trust = await deps.checkTrust({ ...item, phase: 'task' }, (a) => { authorship = a; return a; }, (p) => { why = T.untrustedTaskWhy(p); });
    if (trust !== 'ok') { putFacts(m, n, { ...base, why, held: trust === 'block' ? 'untrusted' : 'unavailable' }); return; }
    linkTalk(state, n, meta.body, cfg, log);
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
        putFacts(m, n, { ...base, sha, errors: parsed.errors });
        return;
    }

    const latest = T.latestTaskComment(comments);
    const edits = ((authorship && authorship.edits) || []).map((e) => e.at).filter(Number.isFinite);
    const created = Date.parse(meta.createdAt || '');
    const f = {
        ...base, sha, what: T.taskWhatText(meta.body), task: parsed.task, record: latest ? latest.record : null, last: T.latestTaskResult(comments),
        lasts: lastsOf(m, n, T.taskLasts(comments)),
        sinceMs: edits.length ? Math.max(...edits) : (Number.isFinite(created) ? created : undefined),
    };
    const plan = T.taskStepPlan(f.task, f.record, { ...f, nowMs: cfg.now(), hitl });
    f.step = plan.action;
    putFacts(m, n, f);
    if (plan.action === 'interrupted') {
        await finishRun(newJob(f, f.record, {
            state: 'failed', summary: '実行の途中で autopilot が止まりました。どこまで済んだか分からないので、もう一度は動かしません。',
        }), cfg, state, log, deps);
        return;
    }
    if (plan.action !== 'ask' && plan.action !== 'go') return;
    const waitingOn = deps.unresolvedAfter ? await deps.unresolvedAfter(n, meta.body) : [];
    if (waitingOn.length) { putFacts(m, n, { ...f, held: 'after', waitingOn }); return; }
    if (plan.action === 'ask') { await askGo(f, plan, meta.body, hitl, cfg, state, log, deps); return; }
    if (!hasSlot(f, meta.body, cfg, state, deps)) return;
    if (!await checkRelease(f, plan, meta.body, cfg, state, log, deps)) return;
    if (f.task.builtin) { await startBuiltin(f, plan, latest, cfg, state, log, deps); return; }
    const handoff = T.latestHostHandoff(comments, plan.run);
    let host = handoff ? { dir: handoff.dir, step: T.hostHandoffStep(handoff, hasHostResult(handoff.dir, cfg)) } : null;
    if (host && host.step === 'missing') {
        if (f.record.state === 'asked') { await backToHost(f, handoff, cfg, state, log, deps); return; }
        host = null; // 本文を直して聞き直し、ゴーサインが出た。前の頼みは待たない
    }
    await startRun(f, plan, { body: meta.body, comments, latest, host }, cfg, state, log, deps);
}

/**
 * 🙋 を外したのが、書きこみの権限がある人間か（#5042）。違えば 🙋 を付け直して人間に知らせ、false を返す。
 * 予定どおりに動く 2 回目からも見る（人間が 🙋 で止めたタスクを、Bot が外して動かさないように）。
 */
async function checkRelease(f, plan, body, cfg, state, log, deps) {
    const io = ioOf(deps);
    const release = hitlReleasePlan(await io.getHitlEvents(cfg.repo, f.issue, await io.readToken()));
    if (release.action === 'ok') return true;
    if (release.action === 'unavailable') {
        log(`task #${f.issue}: 🙋 を外した人をまだ確かめられないので、次の tick で見直します`);
        return false;
    }
    log(`task #${f.issue}: 🙋 を外したのが人間だと確かめられません（${release.login || '記録なし'}）。動かさずに聞き直します`);
    if (f.record.state !== 'asked') { await askGo(f, { ...plan, refused: release }, body, false, cfg, state, log, deps); return false; }
    const token = await io.botToken();
    await io.editLabels(cfg.repo, f.issue, 'issue', { add: [HITL_LABEL] }, token);
    putFacts(memo(state), f.issue, { ...f, step: 'asked' });
    await io.postIssueComment(cfg.repo, f.issue, T.renderTaskReleaseRefusedComment(release), token);
    return false;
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
    putFacts(memo(state), f.issue, { ...f, step: 'asked' });
    if (!handoff.noticed) await io.postIssueComment(cfg.repo, f.issue, T.renderHostMissingComment(handoff.dir), token);
    log(`task #${f.issue}: ホストの RESULT.md が無いので、済みにせず 🙋 に戻しました`);
}

/** 目印を書いたことを控える（次の tick の判断と、古い一覧の見分けに使う） */
function remember(f, rec, cfg, state) {
    const m = memo(state);
    m.written.set(f.issue, { marker: T.taskMarker(rec), at: cfg.now() });
    putFacts(m, f.issue, { ...f, record: T.parseTaskMarker(T.taskMarker(rec)) });
}

async function askGo(f, plan, body, hitl, cfg, state, log, deps) {
    const io = ioOf(deps);
    const rec = { run: plan.run, at: cfg.now(), next: plan.next, state: 'waiting', sha: f.sha };
    const comment = T.renderTaskAskComment(rec, { task: f.task, body, changed: plan.changed, refused: plan.refused, last: f.last });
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
                    issue: f.issue, task: f.task, run: rec.run, body: src.body, comments: src.comments, host: src.host,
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
        // 失敗は、毎回は聞かないので 🙋 で人間に知らせて止める。組みこみの定期だけは、1 時間後にやり直す（nextRunAfterResult）
        const stopped = rec.state === 'failed' && (once || !f.task.builtin);
        if (rec.state === 'asked' || stopped) {
            await step('hitl', () => io.editLabels(cfg.repo, f.issue, 'issue', { add: [HITL_LABEL] }, token));
        }
        await step('comment', async () => {
            const links = result ? [result.prUrl, ...(result.createdSubIssues || []).map((x) => `#${x}`),
                ...(result.followUps || []).map((x) => `#${x.number}`)].filter(Boolean) : [];
            const comment = T.renderTaskResultComment(rec, {
                type: f.task.type, issue: f.issue, summary: outcome.summary, links, builtin: f.task.builtin, last: f.task.last,
                ...(result ? { questions: result.questions, assist: result.assist } : {}),
            });
            await writeResult(job, comment, cfg, io, token);
            // 次の tick の taskStepPlan と同じ答えにする（それまでモニターが「予定を待つ」と出さないように）。一度きりは、もう予定が無い
            const next = rec.state === 'asked' ? 'asked' : stopped && !once ? 'paused' : 'idle';
            // 動かしているあいだに前の番を済ませていることがあるので、いまの控えに足す
            const before = (m.facts.get(f.issue) || f).lasts || { rows: [], more: 0 };
            const prepared = T.parseTaskLast(comment);
            const lasts = prepared ? lastsOf(m, f.issue, { rows: [prepared, ...before.rows.filter((x) => x.run !== prepared.run)], more: before.more }) : before;
            remember({ ...f, last: T.parseTaskResult(comment), step: next, lasts }, rec, cfg, state);
        });
        // 最後に人間かホストがすることが残っていれば、済ませたときに閉じる（finishLast）
        if (once && rec.state === 'done' && !f.task.last) await step('close', () => io.closeIssue(cfg.repo, f.issue, token));
    } catch (e) {
        log(`task #${f.issue}: 結果を書けませんでした。次の tick で書き直します: ${errorText(e)}`);
        return;
    } finally {
        job.busy = false;
    }
    m.jobs.delete(f.issue);
    log(`task #${f.issue}: ${rec.state}（${rec.run} 回目）${outcome.summary ? ` — ${sanitizeForSurface(outcome.summary, 200)}` : ''}`);
    // follow-up の失敗で、書き終えた結果を書き直さない
    try {
        if (result && (result.followUps || []).length && deps.enrollFollowUps) await deps.enrollFollowUps({ ...result, issue: f.issue });
    } catch (e) { log(`task #${f.issue}: follow-up を載せられませんでした: ${errorText(e)}`); }
}

// ---------------------------------------------------------------- モニターの操作（#4647）

/**
 * モニターの「＋ タスクの下書きを作る」: 入力を確かめ、人間が GitHub で Issue を作るための題・本文・URL を返す（#5042）。
 * GitHub には何も書かない（daemon が書くと Bot の名義になり、そのタスクは動かない）。
 * @param {object|null} input {@link T.taskIssueFromInput}
 * @returns {{status: number, body: object}}
 */
function draftTaskIssue(input, cfg) {
    const made = T.taskIssueFromInput(input);
    if (!made.ok) return { status: 400, body: { error: made.errors.join(' ') } };
    const link = T.newIssueUrl(`https://github.com/${cfg.repo}`, made, { labels: [HITL_LABEL], assignee: cfg.assignee });
    return { status: 200, body: { ok: true, title: made.title, body: made.body, ...link } };
}

/**
 * モニターの［済ませた］［渡した］: 最後に人間かホストがすることを、見えていた回まで済みにする（#6138）。ゴーサインではない（🙋 も予定も変えない）。
 * 一度きりのタスクは、ここで閉じる。コメント → 閉じる の順に書き、途中で止まったら番を残す（もう一度押せる）。
 * @param {object|null} input { issue, run } run は、押した画面に出ていたいちばん新しい回
 * @returns {Promise<{status: number, body: object}>}
 */
async function finishLast(input, cfg, state, log, deps = {}) {
    const io = ioOf(deps);
    const m = memo(state);
    const { issue: n, run } = input || {};
    const f = m.facts.get(n);
    const rows = (f && f.lasts && f.lasts.rows) || [];
    if (!Number.isInteger(run) || !rows.some((r) => r.run === run)) return { status: 409, body: { error: 'nothing to finish', message: 'もう済んでいるか、様子が変わりました。いまの様子を見てください。', notNow: true } };
    if (m.finishing && m.finishing.has(n)) return { status: 409, body: { error: 'busy', message: 'いま書いているところです。少し待ってください。', notNow: true } };
    (m.finishing || (m.finishing = new Set())).add(n);
    try {
        const token = await io.botToken();
        const posted = m.lastPosted || (m.lastPosted = new Map());
        if ((posted.get(n) || 0) < run) {
            await io.postIssueComment(cfg.repo, n, T.renderTaskLastDoneComment(run), token);
            posted.set(n, run);
        }
        const closes = f.task && f.task.type === 'once' && !isActive(n, state) && !T.keepLasts(rows, run).rows.length;
        if (closes) await io.closeIssue(cfg.repo, n, token);
        m.lastDone.set(n, run);
        const now = m.facts.get(n);
        if (now) putFacts(m, n, now);
        log(`task #${n}: 最後にすることを済みにしました（${run} 回目まで）`);
        return { status: 200, body: { ok: true, closed: closes } };
    } catch (e) {
        log(`task #${n}: 最後にすることを済みにできませんでした: ${errorText(e)}`);
        return { status: 502, body: { error: 'not finished', message: 'GitHub に書けなかったので、済みにできませんでした。もう一度押してください。' } };
    } finally {
        m.finishing.delete(n);
    }
}

/**
 * `POST /tasks/draft`（下書き）と `POST /tasks/last-done`（最後にすることを済みにする）を受ける。受けたら true。
 * @param {object} ctx { cfg, state, log }
 */
function handleTaskIssuesHttp(req, res, url, ctx) {
    if (req.method !== 'POST' || !['/tasks/draft', '/tasks/last-done'].includes(url.pathname)) return false;
    readBody(req, async (body) => {
        const r = body ? (url.pathname === '/tasks/draft' ? draftTaskIssue(body, ctx.cfg) : await finishLast(body, ctx.cfg, ctx.state, ctx.log)) : { status: 400, body: { error: '送られた中身を読めません' } };
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.body));
    });
    return true;
}

module.exports = { applyTaskIssues, draftTaskIssue, finishLast, handleTaskIssuesHttp };
