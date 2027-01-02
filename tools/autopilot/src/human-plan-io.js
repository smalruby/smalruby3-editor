'use strict';
/**
 * human-plan-io.js — 人間の作業の予定（human-plan.js）の I/O（#6182）。板への載せ方・「次に見る日」への写し・モニターの口
 * `POST /human-plan/{done,draft,accept,reject}?issue=N`・AI に案を書いてもらう job（`autopilot-human-plan`）。
 *
 * 済みと案は、Issue の Bot のコメント 1 つに書く。GitHub に書けなければ断り、行は残す（D61・D91・D96）。
 * AI には、daemon が書いた人を確かめた文だけをファイルで渡す（外の人の文は渡さない・D94）。AI は案をファイルに書くだけで、
 * 予定にするのは、人間が［これでよい］を押したとき。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const project = require('./project');
const { rateLimitSurfaceMessage, sanitizeForSurface, stickyUpsertPlan } = require('./phases');
const { jstDateKey } = require('./recheck');
const { buildClaudeCommand } = require('./settings');
const { readResultFile } = require('./contract');
const { readBody } = require('./learn-tasks');
const P = require('./human-plan');

const HUMAN_PLAN_PHASE = 'human-plan';
const LOOK_FIELD = '次に見る日';
/** 案を待つ長さ（D93） */
const DRAFT_LIMIT_MS = 30 * 60_000;

const ioOf = (deps = {}) => ({
    getBoardEnrichment: project.getBoardEnrichment, resolvePermissions: project.resolvePermissions, applyCommentPlans: project.applyCommentPlans,
    setDateField: project.setDateField, updateIssueBody: project.updateIssueBody, listIssueComments: project.listIssueComments,
    botToken: project.botToken, readToken: project.readToken, readExhaustion: project.getReadExhaustion, setTimer: setTimeout, clearTimer: clearTimeout, ...deps,
});
const jobsOf = (state) => { if (!(state.humanPlanJobs instanceof Map)) state.humanPlanJobs = new Map(); return state.humanPlanJobs; };
/** 案を書けなかったもの。番号 → 人間に見せる理由（worker が書いた「足りないこと」など。無ければ空） */
const failedOf = (state) => { if (!(state.humanPlanFailed instanceof Map)) state.humanPlanFailed = new Map(); return state.humanPlanFailed; };
const rowOf = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
const refuse = (error, code) => ({ status: 409, body: { error, code, notNow: true } });
const authStopped = (state) => state.pausedBy === 'auth' || Boolean(state.authError) || Boolean(state.booting);

/** 予定に、案を作っている様子を足す */
const withJob = (state, issue, plan) => plan && { ...plan, drafting: jobsOf(state).has(issue), draftFailed: failedOf(state).has(issue), draftWhy: failedOf(state).get(issue) || '' };

/** いまの板の行に映す（書いているあいだに板が読み直されていることがあるので、行は毎回引き直す） */
function show(state, issue, plan, lookDate) {
    const x = rowOf(state, issue);
    if (x) {
        x.humanPlan = withJob(state, issue, plan || x.humanPlan);
        if (lookDate !== undefined) x.lookDate = lookDate;
    }
    // 板は tick の一覧を使い回すことがある。前の日に戻さない
    const cached = ((state.itemsCache && state.itemsCache.items) || []).find((i) => i && i.issue === issue);
    if (cached && lookDate !== undefined) cached.lookDate = lookDate;
}

/**
 * 板の item に予定（humanPlan）を載せる（refreshBoard から呼ぶ）。読めなかった・権限を確かめられなかったときは、前に読めたものを残す
 * （まだ一度も読めていなければ null。いままでどおり「次に見る日」だけで決める）。
 * @param {object[]} items 板の item（書きかえる）
 * @param {object} enrichment 番号 → getBoardEnrichment の結果
 */
async function attachPlans(items, enrichment, cfg, state, log, deps = {}) {
    const targets = items.filter(P.isHumanWork);
    const source = (x) => (enrichment[x.issue] || {}).plan || null;
    let permissions = null;
    try {
        const users = targets.map(source).filter(Boolean).flatMap((s) => [s.author, ...s.editors]).filter(Boolean);
        permissions = await ioOf(deps).resolvePermissions(cfg.repo, users, deps.token, { strict: true });
    } catch (e) { log(`human plan: permissions failed: ${sanitizeForSurface(e.message || '')}`); }
    for (const x of targets) {
        const s = source(x);
        x.humanPlan = withJob(state, x.issue, s && permissions ? P.buildPlan(s, permissions) : (rowOf(state, x.issue) || {}).humanPlan || null);
    }
}

/** 押したときに、その 1 件だけを読み直す。板は最大で数分古いので、あいだに人間が予定を書きかえていることがある */
async function readFresh(cfg, issue, io, token) {
    const extra = (await io.getBoardEnrichment(cfg.repo, [issue], token, { planOf: [issue] }))[issue];
    if (!extra || !extra.plan) throw new Error(`#${issue} を読めませんでした`);
    const permissions = await io.resolvePermissions(cfg.repo, [extra.plan.author, ...extra.plan.editors].filter(Boolean), token, { strict: true });
    return { closed: extra.issueState === 'CLOSED', raw: extra.plan, permissions, plan: P.buildPlan(extra.plan, permissions) };
}

/** 控えのコメントを書きかえる。返すのは書いた控え */
async function writeRecord(cfg, issue, change, io) {
    let rec = null;
    await io.applyCommentPlans(cfg.repo, issue, (comments) => {
        rec = change(P.planRecordOf(comments));
        const body = P.renderPlanRecord(rec);
        return [{ body, ...stickyUpsertPlan(comments.filter(P.isPlanComment), body) }];
    }, await io.botToken(), { readToken: await io.readToken() });
    return rec;
}

/** 「次に見る日」を書く。書けなくても済みは残っているので、次の読み直し（{@link reconcileLook}）でもう一度書く */
async function writeLook(cfg, state, issue, at, io, log) {
    const x = rowOf(state, issue);
    if (!at || !x || !x.itemId || x.lookDate === at || !(cfg.fields && cfg.fields[LOOK_FIELD])) return;
    try {
        await io.setDateField({ projectId: cfg.projectId, fields: cfg.fields }, x.itemId, LOOK_FIELD, at, await io.botToken());
        show(state, issue, null, at);
    } catch (e) { log(`#${issue}: ${LOOK_FIELD} failed: ${sanitizeForSurface(e.message || '')}`); }
}

/**
 * 予定の日を「次に見る日」へ写す（板を読み直したあとに呼ぶ）。人間が替えた日は戻さない（D58）。担当が自分のものだけを書く。
 * 記録のためのものなので、人間の停止中でも書く（認証の停止中は書けない）。
 */
async function reconcileLook(cfg, state, log, deps = {}) {
    if (!state.board || state.boardError || authStopped(state) || !(cfg.fields && cfg.fields[LOOK_FIELD])) return;
    const io = ioOf(deps);
    const today = jstDateKey(cfg.now());
    for (const x of state.board.items.filter((i) => P.isHumanWork(i) && i.humanPlan && (!cfg.assignee || i.owner === cfg.assignee))) {
        const c = P.planLookChange(x.humanPlan, x.lookDate, today);
        if (!c || inFlight.has(x.issue)) continue;
        inFlight.add(x.issue);
        try {
            if (c.record) {
                const rec = await writeRecord(cfg, x.issue, (r) => ({ ...r, ...c.rec }), io);
                show(state, x.issue, { ...x.humanPlan, look: rec.look, was: rec.was });
            }
            await writeLook(cfg, state, x.issue, c.at, io, log);
        } catch (e) {
            log(`#${x.issue}: human plan date failed: ${sanitizeForSurface(e.message || '')}`);
        } finally { inFlight.delete(x.issue); }
    }
}

const CHANGED = 'することが、押す前に変わりました。新しい中身を見てから、もう一度押してください';

/** 済み（W4）。同じ行から押したものだけを受ける（D85） */
async function markDone({ cfg, state, log, io, issue, id }, f) {
    const next = P.humanPlanNext(f.plan);
    if (!next || next.id !== id) { show(state, issue, f.plan); return refuse(CHANGED, 'changed'); }
    const look = (rowOf(state, issue) || {}).lookDate;
    const rec = await writeRecord(cfg, issue, (r) => P.recordDone({ ...f.plan, done: [...new Set([...r.done, ...f.plan.done])] }, id, look), io);
    show(state, issue, P.buildPlan(f.raw, f.permissions, rec));
    await writeLook(cfg, state, issue, rec.look, io, log);
    return { status: 200, body: { ok: true, issue, next: rec.look } };
}

/** 案を予定にする・捨てる（W5・D60・D91・D92） */
async function settleDraft({ cfg, state, log, io, issue, id }, f, accept) {
    if (!f.plan.draft || f.plan.draftId !== id) { show(state, issue, f.plan); return refuse(f.plan.entries.length ? '人間が予定を書いたので、案は使いません' : CHANGED, 'changed'); }
    const drop = (r) => ({ ...r, draft: null });
    if (!accept) {
        show(state, issue, P.buildPlan(f.raw, f.permissions, await writeRecord(cfg, issue, drop, io)));
        return { status: 200, body: { ok: true, issue } };
    }
    if (f.plan.outside) return refuse(OUTSIDE, 'outside');
    const raw = { ...f.raw, body: P.appendPlanLines(f.raw.body, f.plan.draft) };
    await io.updateIssueBody(cfg.repo, issue, raw.body, await io.botToken());
    // 本文に書けたら予定になっている。控えを書けなくても、案は本文の予定に負けて消える（D92）
    const today = jstDateKey(cfg.now());
    const { lookDate } = rowOf(state, issue) || {};
    let rec = { done: f.plan.done, look: f.plan.look, was: f.plan.was, draft: null };
    try {
        rec = await writeRecord(cfg, issue, (r) => ({ ...drop(r), look: f.plan.draft[0].at, was: lookDate && lookDate <= today ? lookDate : null }), io);
    } catch (e) { log(`#${issue}: human plan record failed: ${sanitizeForSurface(e.message || '')}`); }
    show(state, issue, P.buildPlan(raw, f.permissions, rec));
    if (!lookDate || lookDate <= today) await writeLook(cfg, state, issue, rec.look, io, log);
    return { status: 200, body: { ok: true, issue } };
}

const OUTSIDE = '書きこみの権限が無い外の人が、この Issue の本文を書いたか、書きかえています。AI にはその文を渡せず、予定を足しても使えません。自分の Issue に書き直してください';

/** worker に案を書いてもらう。返すのは、形を確かめた案 */
async function runDraft({ cfg, state, log, io, issue }, f, live) {
    const row = rowOf(state, issue) || {};
    const comments = await io.listIssueComments(cfg.repo, issue, await io.readToken());
    // repo の tmp/ の中で動かす。OS の一時フォルダでは Claude が「このフォルダを信用するか」を聞いて終わってしまう
    const root = cfg.repoRoot ? path.join(cfg.repoRoot, 'tmp') : os.tmpdir();
    fs.mkdirSync(root, { recursive: true });
    const work = fs.mkdtempSync(path.join(root, `autopilot-human-plan-${issue}-`));
    try {
        const resultFile = path.join(work, 'result.json');
        const answerFile = path.join(work, 'plan.json');
        const materialFile = path.join(work, 'material.json');
        fs.writeFileSync(materialFile, JSON.stringify({
            issue, title: row.title || '', today: jstDateKey(cfg.now()), lookDate: row.lookDate || null, body: f.raw.body,
            comments: comments.filter((c) => !P.isPlanComment(c)).slice(-20).map((c) => ({ login: c.user && c.user.login, createdAt: c.createdAt || null, body: String(c.body).slice(0, 4000) })),
        }, null, 2));
        const custom = process.env.AUTOPILOT_CLAUDE_CMD;
        // 時間切れのあとに頼み直した worker と、端末を取り合わない（名前は作業フォルダごとに変える。前の worker は shouldStop で止める）
        const session = `autopilot-${HUMAN_PLAN_PHASE}-${issue}-${path.basename(work).slice(-6)}`;
        const res = await (io.runPhase || require('./runner').runPhase)({
            session, cwd: work, skill: 'autopilot-human-plan', issue: 0, resultFile, log, shouldStop: () => !live(),
            watchdog: { ...cfg.watchdog, tMaxMs: DRAFT_LIMIT_MS, tSoftMs: DRAFT_LIMIT_MS },
            command: custom || buildClaudeCommand(cfg.settings, HUMAN_PLAN_PHASE, { extraDirs: [cfg.snapshotDir].filter(Boolean), snapshotDir: cfg.snapshotDir }),
            promptDir: custom ? undefined : cfg.promptDir,
            env: {
                AUTOPILOT_ISSUE: '0', AUTOPILOT_PHASE: HUMAN_PLAN_PHASE, AUTOPILOT_RESULT_FILE: resultFile, AUTOPILOT_REPO: cfg.repo,
                AUTOPILOT_MATERIAL_FILE: materialFile, AUTOPILOT_ANSWER_FILE: answerFile,
            },
            blocked: state.blockedHub ? state.blockedHub.channel(0, HUMAN_PLAN_PHASE, session) : undefined,
        });
        if (!res || !res.ok) throw new Error((res && res.reason) || 'worker が終わりませんでした');
        const parsed = readResultFile(resultFile);
        if (!parsed.ok) throw new Error(parsed.errors.join('; '));
        if (parsed.result.signal !== 'done') {
            const why = parsed.result.reason || parsed.result.error || parsed.result.summary || '';
            throw Object.assign(new Error(why || 'worker が案を書けませんでした'), { why });
        }
        const draft = P.normalizeDraft(JSON.parse(fs.readFileSync(answerFile, 'utf8')).plan);
        if (!draft) throw new Error('案の形が違います');
        return draft;
    } finally {
        fs.rmSync(work, { recursive: true, force: true });
    }
}

/** AI に頼む（W5・D60・D93）。頼んだらすぐ返し、案は後ろで待つ */
function startDraft(c, f) {
    const { cfg, state, log, io, issue } = c;
    if (f.plan.entries.length || f.plan.draft) { show(state, issue, f.plan); return refuse(CHANGED, 'changed'); }
    if (f.plan.outside) return refuse(OUTSIDE, 'outside');
    const jobs = jobsOf(state);
    const job = {};
    const live = () => jobs.get(issue) === job;
    const end = (failed, plan, why) => {
        io.clearTimer(job.timer);
        if (!live()) return;
        jobs.delete(issue);
        if (failed) failedOf(state).set(issue, sanitizeForSurface(why || ''));
        show(state, issue, plan);
    };
    failedOf(state).delete(issue);
    jobs.set(issue, job);
    job.timer = io.setTimer(() => { log(`#${issue}: human plan draft: timed out`); end(true); }, DRAFT_LIMIT_MS);
    if (job.timer && job.timer.unref) job.timer.unref();
    job.promise = (async () => {
        try {
            const draft = await runDraft(c, f, live);
            if (!live()) return;
            const now = await readFresh(cfg, issue, io, await io.readToken());
            if (!live()) return;
            // 書いているあいだに人間が予定を書いたら、人間のものを使う（D92）
            if (now.plan.entries.length || now.closed) { end(false, now.plan); return; }
            const rec = await writeRecord(cfg, issue, (r) => ({ ...r, draft }), io);
            log(`#${issue}: human plan draft written (${draft.length})`);
            end(false, P.buildPlan(now.raw, now.permissions, rec));
        } catch (e) {
            log(`#${issue}: human plan draft failed: ${sanitizeForSurface(e.message || '')}`);
            end(true, null, e.why);
        }
    })();
    show(state, issue, f.plan);
    return { status: 200, body: { ok: true, issue } };
}

const inFlight = new Set();

/**
 * モニターの 1 回の操作。
 * @param {object} ctx { cfg, state, log }
 * @param {'done'|'draft'|'accept'|'reject'} action
 * @param {number|string} issueRaw
 * @param {object} body { id }。done は押した行の予定の印、accept・reject は案の印
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function humanPlanOnce({ cfg, state, log }, action, issueRaw, body, deps) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    const id = body && typeof body.id === 'string' ? body.id : null;
    if (!issue || (action !== 'draft' && !id)) return { status: 400, body: { error: 'issue (positive integer) and id required' } };
    const row = rowOf(state, issue);
    if (!row || !P.isHumanWork(row) || !row.humanPlan) return refuse('この Issue は、いま人間の作業ではありません。モニターを更新してください', 'not-hand');
    if (action === 'draft' && state.paused) return refuse('一時停止中です。再開してから、もう一度押してください', 'paused');
    if (authStopped(state)) return refuse('GitHub に書けないため、いまは受けられません（認証の失敗で止まっています）', 'auth');
    if (action === 'draft' && jobsOf(state).has(issue)) return refuse('AI が案を書いています', 'drafting');
    if (inFlight.has(issue)) return refuse('前の操作を送っています', 'in-flight');
    inFlight.add(issue);
    try {
        const io = ioOf(deps);
        const c = { cfg, state, log, io, issue, id };
        const f = await readFresh(cfg, issue, io, await io.readToken());
        if (f.closed) { row.status = 'Close'; return refuse('この Issue は、もう閉じています', 'closed'); }
        const r = action === 'done' ? await markDone(c, f) : action === 'draft' ? startDraft(c, f) : await settleDraft(c, f, action === 'accept');
        log(`#${issue}: human plan ${action}: ${r.status === 200 ? 'ok' : r.body.code}`);
        return r;
    } catch (e) {
        log(`#${issue}: human plan ${action} failed: ${sanitizeForSurface(e.message || '')}`);
        // gh のコマンド行（Issue の本文が入る）は画面に出さない。詳しくはログに残す
        const io = ioOf(deps);
        const limit = rateLimitSurfaceMessage(e, { exhaustion: io.readExhaustion(), nowMs: cfg.now() });
        return { status: 502, body: { error: limit || 'GitHub を読めないか、書けませんでした。少し待ってから、もう一度押してください', issue } };
    } finally {
        inFlight.delete(issue);
    }
}

/** daemon の HTTP に `POST /human-plan/*` を足す。扱ったら true */
function handleHumanPlanHttp(req, res, url, ctx) {
    const m = /^\/human-plan\/(done|draft|accept|reject)$/.exec(url.pathname);
    if (!ctx || !m) return false;
    const send = (r) => { res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(r.body)); };
    if (req.method !== 'POST') { req.resume(); send({ status: 405, body: { error: 'method not allowed' } }); return true; }
    readBody(req, (body) => { humanPlanOnce(ctx, m[1], url.searchParams.get('issue'), body, ctx.deps).then(send); });
    return true;
}

module.exports = { HUMAN_PLAN_PHASE, attachPlans, reconcileLook, humanPlanOnce, handleHumanPlanHttp };
