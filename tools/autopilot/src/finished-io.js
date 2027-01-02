'use strict';
/**
 * finished-io.js — マージから本番に出るまでの追いかけ（finished.js）の I/O（#6031）。板を読み直したあとの {@link trackFinished}・
 * EPIC を閉じたときの {@link noteMergedEpic}・「モニターで見た」の口（`POST /finished/seen`）・状態ファイル。
 *
 * GitHub を読むのは、終わったばかりの Issue があるとき（1 件につき 1 回）と、本番へ出るのを待つものがあるあいだだけ。
 * 読んだ run とマージの入った・入っていないは覚え、同じものを読み直さない。
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const project = require('./project');
const { isTrackerItem, sanitizeForSurface } = require('./phases');
const { stateDir } = require('./current-status-job');
const { deskSize } = require('./monitor-desk');
const { parentWithKind } = require('./merged-io');
const {
    SITE_WORKFLOW, INFRA_WORKFLOW, LOOK_BACK_DAYS, DAY_MS, SLACK_MS,
    deployTargets, selectFinishedCandidates, checkedKey, mergedPrNumber, runDeployFacts, runDeployFailures, runsToRead, applyDeploys, applyFailures, reconcileFinished, markSeen,
} = require('./finished');

/** 1 回の読み直しで調べる「終わったばかりの Issue」と、中を読む run の数。残りは次の読み直しで続ける */
const MAX_CANDIDATES = 20;
const MAX_RUNS = 20;

const finishedPath = (env) => path.join(stateDir(env), 'finished.json');

/** 記録を読む。無い・壊れているときは空で、first が true（前の何日分もを並べないため） */
function loadFinished(deps = {}) {
    try {
        const v = JSON.parse(fs.readFileSync(finishedPath(deps.env), 'utf8'));
        if (v && typeof v.items === 'object' && v.items) return { items: v.items, checked: v.checked || {}, counted: v.counted || {}, first: Boolean(v.first) };
    } catch { /* 初めて・壊れている */ }
    return { items: {}, checked: {}, counted: {}, first: true };
}

/** 変わったときだけ書く。書いている途中で止まっても、前の記録が壊れないように、隣に書いてから名前を変える */
function saveFinished(state, next, log, deps = {}) {
    const json = JSON.stringify({ first: next.first, items: next.items, checked: next.checked, counted: next.counted }, null, 2);
    state.finished = { ...next, saved: json };
    if (next.saved === json) return;
    try {
        const file = finishedPath(deps.env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, json);
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) {
        state.finished.saved = null;
        log(`finished: save failed: ${e.message}`);
    }
}

/** エディタが変わるファイルか。分け方の正は scripts/release-gate.mjs と ci-cd.yml の paths-ignore なので、同じものを使う */
async function siteFileTest(repoRoot) {
    const gate = await import(pathToFileURL(path.join(repoRoot, 'scripts', 'release-gate.mjs')).href);
    const ignore = gate.readPathsIgnore(fs.readFileSync(path.join(repoRoot, '.github', 'workflows', SITE_WORKFLOW), 'utf8'));
    return (f) => !ignore.some((p) => gate.matchesGlob(f, p));
}

/** デプロイできる CDK プロジェクトか（cdk.json がある）。手元にまだ無いものは、出ないと言い切らない */
function isCdkProject(repoRoot, name) {
    const dir = path.join(repoRoot, 'infra', name);
    return !fs.existsSync(dir) || fs.existsSync(path.join(dir, 'cdk.json'));
}

const newEntry = (it, size, pr, now) => ({
    issue: it.issue, title: it.title || `#${it.issue}`, url: it.url || null, size, priority: it.priority || null, pr, addedAt: now,
    sha: null, mergedAt: null, targets: null, deployed: {}, doneAt: null, seenOn: null,
});

/**
 * マージした EPIC を、閉じたときにすぐ載せる（次の読み直しまでの数分、流れからカードが消えないように）。
 * @param {object} state finished が無ければ何もしない
 * @param {object} item 板の item
 * @param {number} pr マージした topic → develop の PR
 * @param {number} now
 * @param {object} [deps] { env, log }
 */
function noteMergedEpic(state, item, pr, now, deps = {}) {
    if (!state || !state.finished || !pr || state.finished.items[item.issue]) return;
    saveFinished(state, { ...state.finished, items: { ...state.finished.items, [item.issue]: newEntry(item, 'epic', pr, now) } }, deps.log || (() => {}), deps);
}

/** 終わったばかりの Issue を、マージしたものと、そうでないもの（checked）に分ける */
async function addCandidates(store, ctx) {
    const { cfg, state, log, io, token, now, items } = ctx;
    const all = selectFinishedCandidates(items, { assignee: cfg.assignee, now, store });
    const list = all.slice(0, MAX_CANDIDATES);
    if (!list.length) { store.first = false; return; }
    if (all.length > list.length) log(`finished: ${all.length - list.length} more to check on the next refresh`);
    const byIssue = Object.fromEntries(items.map((x) => [x.issue, { ...x, tracker: isTrackerItem(x) }]));
    const extra = await io.getBoardEnrichment(cfg.repo, list.map((x) => x.issue), token);
    for (const it of list) {
        const x = extra[it.issue] || { prs: [], parent: null };
        const size = deskSize({ ...byIssue[it.issue], parent: parentWithKind(state, x.parent, items) }, byIssue).key;
        try {
            let pr = null;
            if (size === 'epic') {
                const known = state.epicTopicPrs && state.epicTopicPrs[it.issue];
                pr = mergedPrNumber(x.prs.filter((p) => p.base === 'develop'), store.counted[it.issue]) || (known && known.pr) || null;
            } else if (size === 'small') {
                pr = mergedPrNumber(x.prs, store.counted[it.issue])
                    || mergedPrNumber(await io.listHeadPrs(cfg.repo, it.issue, token), store.counted[it.issue]);
            }
            // 画面を見ないままマージした小さな PR（screen-check-io.js の keepWords が見つける・#6120）
            const unseen = state.screenUnseen instanceof Map && state.screenUnseen.get(it.issue) === pr;
            if (pr) store.items[it.issue] = { ...newEntry(it, size, pr, now), url: `https://github.com/${cfg.repo}/issues/${it.issue}`, ...(unseen ? { unseen } : {}) };
            else store.checked[it.issue] = checkedKey(it);
        } catch (e) {
            log(`#${it.issue}: merged PR lookup failed: ${sanitizeForSurface(e.message)}`);
        }
    }
    store.first = store.first && all.length > list.length;
}

/** 載せたばかりのものに、マージの commit と出る先を足す。マージされていなければ外す */
async function fillMerges(store, { cfg, log, io, token, now, items }) {
    const fresh = Object.values(store.items).filter((e) => !e.sha);
    if (!fresh.length) return;
    let isSite = null;
    for (const e of fresh) {
        try {
            const m = await io.getMergedPr(cfg.repo, e.pr, token);
            if (!m || now - m.mergedAt > LOOK_BACK_DAYS * DAY_MS) {
                const it = items.find((x) => x.issue === e.issue);
                delete store.items[e.issue];
                if (it) store.checked[e.issue] = checkedKey(it);
                continue;
            }
            isSite = isSite || await io.siteFileTest(cfg.repoRoot);
            const files = await io.listPrFiles(cfg.repo, e.pr, token);
            const targets = deployTargets(files, { isSite, isCdk: (p) => isCdkProject(cfg.repoRoot, p), truncated: files.length < m.changedFiles });
            store.items[e.issue] = applyDeploys({ ...e, sha: m.sha, mergedAt: m.mergedAt, targets }, { site: null, infra: {} });
        } catch (err) {
            log(`#${e.issue}: merged PR #${e.pr} could not be read: ${sanitizeForSurface(err.message)}`);
        }
    }
}

/** 本番へ出るのを待つものがあるあいだだけ、デプロイの run を読む */
async function followDeploys(store, { cfg, state, log, io, token }) {
    const memo = state.finishedRuns || (state.finishedRuns = { facts: new Map(), within: new Map() });
    const waiting = (wf) => Object.values(store.items).filter((e) => e.sha && !e.doneAt
        && (wf === SITE_WORKFLOW ? e.targets.site && !e.deployed.site : e.targets.infra.some((p) => !e.deployed[`infra/${p}`])));
    for (const wf of [SITE_WORKFLOW, INFRA_WORKFLOW]) {
        if (!waiting(wf).length) continue;
        try {
            let read = 0;
            for (const run of runsToRead(await io.listDeployRuns(cfg.repo, wf, token), Math.min(...waiting(wf).map((e) => e.mergedAt)))) {
                if (!waiting(wf).length) break;
                const key = `${run.id}:${run.attempt}`;
                if (!memo.facts.has(key)) {
                    if (read++ >= MAX_RUNS) { log(`finished: more than ${MAX_RUNS} runs of ${wf}; the rest on the next refresh`); break; }
                    const jobs = await io.listRunJobs(cfg.repo, run.id, token);
                    memo.facts.set(key, { ...runDeployFacts(jobs), failed: runDeployFailures(jobs, run.event) });
                }
                const facts = memo.facts.get(key);
                const went = facts.site || Object.keys(facts.infra).length > 0;
                const at = { ...run, url: `https://github.com/${cfg.repo}/actions/runs/${run.id}` };
                for (const e of waiting(wf).filter((x) => run.createdAt >= x.mergedAt - SLACK_MS)) {
                    // 出たことにも、失敗にも当たらない run では、commit が入っているかを聞かない
                    if (!went && applyFailures(e, facts.failed, at) === e) continue;
                    const pair = `${e.sha}..${run.sha}`;
                    if (!memo.within.has(pair)) memo.within.set(pair, e.sha === run.sha || await io.isCommitIn(cfg.repo, e.sha, run.sha, token));
                    if (!memo.within.get(pair)) continue;
                    const next = applyFailures(applyDeploys(e, facts), facts.failed, at);
                    store.items[e.issue] = next;
                    if (next.doneAt) log(`#${e.issue}: PR #${e.pr} is in production`);
                }
            }
        } catch (e) {
            log(`finished: deploy runs of ${wf} could not be read: ${sanitizeForSurface(e.message)}`);
        }
    }
    if (!waiting(SITE_WORKFLOW).length && !waiting(INFRA_WORKFLOW).length) { memo.facts.clear(); memo.within.clear(); }
}

/**
 * 板を読み直したあとに呼ぶ。読めなかったものは前の記録のまま残し、次の読み直しでまた見る（D26）。
 * @param {object} cfg { repo, repoRoot, assignee, now }
 * @param {object} state finished（loadFinished の結果。無ければ何もしない）・itemsCache・epicTopicPrs
 * @param {Function} log
 * @param {object} [deps] I/O の差し替え
 */
async function trackFinished(cfg, state, log, deps = {}) {
    if (!state.finished || state.finishedBusy || !state.itemsCache || !state.itemsCache.items) return;
    state.finishedBusy = true;
    try {
        const io = { ...project, siteFileTest, ...deps };
        const now = cfg.now();
        const ctx = { cfg, state, log, io, now, items: state.itemsCache.items, token: deps.token || await project.boardToken() };
        const before = state.finished;
        const store = reconcileFinished(before, ctx.items, { now, itemsAt: state.itemsCache.at });
        try { await addCandidates(store, ctx); } catch (e) { log(`finished: closed issues could not be read: ${sanitizeForSurface(e.message)}`); }
        await fillMerges(store, ctx);
        await followDeploys(store, ctx);
        // 読んでいるあいだに足されたもの（EPIC を閉じた・見た日）を、古い中身で消さない
        for (const [n, e] of Object.entries(state.finished.items)) {
            if (!before.items[n]) store.items[n] = store.items[n] || e;
            else if (store.items[n] && e.seenOn && !store.items[n].seenOn) store.items[n] = { ...store.items[n], seenOn: e.seenOn };
        }
        saveFinished(state, store, log, deps);
    } finally {
        state.finishedBusy = false;
    }
}

/**
 * `POST /finished/seen?issues=1,2&date=YYYY-MM-DD`: 済みを、人間がモニターの画面で見た。
 * @param {object} ctx { cfg, state, log, env }
 * @param {object} q { issues, date }
 * @returns {{status:number, body:object}}
 */
function finishedSeenOnce({ cfg, state, log, env }, { issues, date }) {
    const nums = String(issues || '').split(',').filter((s) => /^\d+$/.test(s)).map(Number);
    const r = state.finished && nums.length ? markSeen(state.finished, nums, date, cfg.now()) : null;
    if (!r) return { status: 400, body: { error: 'issues (numbers) and date (YYYY-MM-DD, near today) required' } };
    if (r.changed.length) saveFinished(state, r.store, log, { env });
    return { status: 200, body: { ok: true, changed: r.changed } };
}

/** daemon の HTTP に `POST /finished/seen` を足す。扱ったら true */
function handleFinishedHttp(req, res, url, ctx) {
    if (url.pathname !== '/finished/seen') return false;
    req.resume();
    const r = req.method === 'POST' ? finishedSeenOnce(ctx, { issues: url.searchParams.get('issues'), date: url.searchParams.get('date') })
        : { status: 405, body: { error: 'method not allowed' } };
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(r.body));
    return true;
}

module.exports = { loadFinished, trackFinished, noteMergedEpic, finishedSeenOnce, handleFinishedHttp };
