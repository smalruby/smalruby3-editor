'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-sort-io.js — 小さな PR の分け（screen-sort.js・#6117）の I/O。review / address-review のあとに PR へ目印つきで残し、
 * 板の item に `screenSort` を載せる。判断は screen-sort.js。
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const project = require('./project');
const { sanitizeForSurface, stickyUpsertPlan, isCheckpointResult, isShotWaiting } = require('./phases');
const { latestOf, shotTitle } = require('./release-view');
const { shotsRoot, listShots, listBefore } = require('./release-shots-io');
const { staleMsOf } = require('./epic-turn-http');
const { screenSortErrors } = require('./contract');
const { settlePoints } = require('./screen-check');
const { rememberTalk, refreshTalk } = require('./screen-check-io');
const { fixOnRow } = require('./screen-fix-io');
const { priorAnswers } = require('./release-version');
const { fileAreas, decideSort, sortTarget, releaseWhen, renderSortComment, sortComments, latestSort, sortView, shortHead, shotSort } = require('./screen-sort');

const GUIDE_SOURCE_RE = /<!-- Built by guide\/src\/build\.mjs from (\S+) /;

const loadGate = (repoRoot) => import(pathToFileURL(path.join(repoRoot, 'scripts', 'release-gate.mjs')).href);
const pathsIgnoreOf = (gate, repoRoot) => gate.readPathsIgnore(fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'ci-cd.yml'), 'utf8'));

/** 使い方のページ（guide/）のもとになる docs の文書。作ったページの頭のコメントから拾う（docs/docs-site/README.md） */
function guideSources(repoRoot) {
    const dir = path.join(repoRoot, 'guide');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name, 'index.html'))
        .filter((f) => fs.existsSync(f)).map((f) => (GUIDE_SOURCE_RE.exec(fs.readFileSync(f, 'utf8')) || [])[1]).filter(Boolean);
}

/** エディタか公開のページが変わるファイルか。分け方の正は scripts/release-gate.mjs（読むだけ） */
async function siteFileTest(repoRoot) {
    const gate = await loadGate(repoRoot);
    const ignore = pathsIgnoreOf(gate, repoRoot);
    const pages = new Set(guideSources(repoRoot));
    return (f) => pages.has(f) || gate.classifyFiles([f], ignore).deployedFiles.length > 0;
}

/** PR の変えたファイルの分け。名前を変えた・動かしたファイルは、元の場所でも分ける（エディタから外へ出したものを見落とさない。release-gate.yml と同じ） */
async function areasOf(pull, cfg, deps = {}) {
    const files = (pull.files || []).flatMap((f) => (f.previous ? [f.path, f.previous] : [f.path]));
    const fileCount = { listed: (pull.files || []).length, changed: pull.changedFiles || 0 };
    return { files, fileCount, areas: fileAreas(files, { isSite: await (deps.siteFileTest || siteFileTest)(cfg.repoRoot), incomplete: fileCount.listed < fileCount.changed }) };
}

const sortsOf = (state) => { if (!(state.screenSorts instanceof Map)) state.screenSorts = new Map(); return state.screenSorts; };

/** 親の Issue と、EPIC かを見分ける材料。閉じてアーカイブされた親は一覧に無いので、ラベル（分解した EPIC には 🧭 が残る）を読む */
async function parentOf(issue, cfg, state, deps, readToken) {
    const known = state.parents instanceof Map ? state.parents.get(issue) : null;
    const number = known || await (deps.getParentIssueNumber || project.getParentIssueNumber)(cfg.repo, issue, readToken);
    if (!number) return null;
    const item = ((state.itemsCache && state.itemsCache.items) || []).find((x) => x.issue === number);
    return { number, item: item || { kind: null, labels: (await (deps.getIssueMeta || project.getIssueMeta)(cfg.repo, number, readToken)).labels } };
}

/**
 * review / address-review の結果から PR を分け、PR の 1 つのコメントに残す。失敗しても run の反映は止めない（ログだけ）。
 * @param {object} item
 * @param {object} result 検証済みの結果（`screenSort` は、形が違うことがある）
 * @param {{pr:(number|null), epicFlow:boolean}} info
 * @param {object} cfg { repo, repoRoot, now }
 * @param {object} state screenSorts（PR → 分け）と板の行を書く
 * @param {Function} log
 * @param {object} [deps] { readToken, token, getParentIssueNumber, getIssueMeta, getPrFacts, applyCommentPlans }
 * @returns {Promise<object|null>} いまの分け。残せなければ、覚えている前の分け。分けない PR は null
 */
async function recordSort(item, result, { pr, epicFlow }, cfg, state, log, deps = {}) {
    if (!['review', 'address-review'].includes(result.phase) || result.signal === 'error' || isCheckpointResult(result)) return null;
    if (epicFlow || !pr) return null;
    try {
        const readToken = deps.readToken || await project.readToken();
        if (!sortTarget({ epicFlow, pr, parent: await parentOf(item.issue, cfg, state, deps, readToken) })) return null;
        const errors = result.screenSort == null ? ['screenSort が無い'] : screenSortErrors(result.screenSort);
        if (errors.length) log(`#${item.issue}: 画面の確認の分け方を読めない（${sanitizeForSurface(errors.join('; '), 200)}）`);
        const clean = (p) => ({ title: sanitizeForSurface(p.title), files: (p.files || []).map((f) => sanitizeForSurface(f)) });
        const facts = errors.length ? null : { ...result.screenSort, reason: sanitizeForSurface(result.screenSort.reason), points: (result.screenSort.points || []).map(clean) };
        const pull = await (deps.getPrFacts || project.getEpicMergeFacts)(cfg.repo, pr, readToken);
        const { files, fileCount, areas } = await areasOf(pull, cfg);
        const gate = await loadGate(cfg.repoRoot);
        const when = releaseWhen(gate.releaseDecision({ files, now: new Date(cfg.now()), pathsIgnore: pathsIgnoreOf(gate, cfg.repoRoot), fileCount }), { page: areas.site.length > 0 });
        let sort = null;
        await (deps.applyCommentPlans || project.applyCommentPlans)(cfg.repo, pr, (comments) => {
            const prior = latestSort(comments);
            const same = !facts && result.phase === 'address-review' && prior && prior.head && prior.head === shortHead(pull.headRefOid);
            sort = same ? prior : { ...decideSort({ areas, facts, prior }), when, head: pull.headRefOid, ...(prior && prior.shot === shortHead(pull.headRefOid) ? { shot: prior.shot, before: prior.before } : { shot: null }) };
            // 返事だけで版が同じでも、AI が確かめたのは前の点だけ。点が増えていれば撮り直す（#6121）
            if (!same && sort.kind === 'ai' && sort.shot && !sort.points.every((p) => prior.points.some((q) => shotTitle(q.title) === shotTitle(p.title)))) sort.shot = null;
            // 前に答えた点と合わせる（［気になる］の点を落とさない・#6119）。撮る段は、ここで決めた題で撮る
            if (!same && sort.kind === 'human') sort.points = settlePoints(priorAnswers(comments, Infinity), sort.points, (prior && prior.points) || []);
            // 直しの一言。PR に直接書いて戻したとき、［よい］のままなら行に添える（D31）
            const said = result.phase === 'address-review' ? sanitizeForSurface(String(result.summary || ''), 160).replace(/\s+/g, ' ').trim() : '';
            if (said) sort = { ...sort, reply: said, replyAt: cfg.now() };
            else if (prior && prior.reply) sort = { ...sort, reply: prior.reply, replyAt: prior.replyAt };
            rememberTalk(state, item.issue, pr, comments);
            const body = renderSortComment(sort);
            return [{ body, ...stickyUpsertPlan(sortComments(comments), body) }];
        }, deps.token || await project.botToken(), { readToken });
        remember(state, item.issue, pr, sort);
        log(`#${item.issue}: PR #${pr} の画面の確認 = ${sort.kind}`);
        return sort;
    } catch (e) {
        log(`#${item.issue}: 画面の確認の分け方を残せない: ${sanitizeForSurface(e.message || '')}`);
        return sortsOf(state).get(pr) || null;
    }
}

/** 分けを覚え、板の行にすぐ映す */
function remember(state, issue, pr, sort) {
    sortsOf(state).set(pr, sort);
    const row = ((state.board && state.board.items) || []).find((x) => x.issue === issue);
    if (row) row.screenSort = sortView(sort, pr);
}

/**
 * 見る点の、あとの画面（か撮れない訳）をいちばん最近に置いた版。撮っているあいだに PR が進むと、いまの版とは違う。
 * いまの版で残すと、次の段で「もう撮ってある」とみなして、古い絵のまま人間に渡してしまう。
 * 見る点ごとに、その版のあとの画面があるか（sides）と、前の画面が全部あるか（before）も見る。訳が置いてある点は、絵があっても確かめられていない。
 */
function takenShots(issue, sort, cfg, env) {
    const root = shotsRoot(cfg.repoRoot, env);
    const of = (list, p) => list.filter((r) => r.title === shotTitle(p.title));
    const after = listShots(root, issue);
    const mine = sort.points.flatMap((p) => of(after, p));
    const taken = mine.length ? latestOf(mine).version : null;
    const sides = sort.points.map((p) => {
        const now = of(after, p).filter((r) => r.version === taken);
        const gap = now.find((r) => r.missing);
        return { title: p.title, ok: now.some((r) => r.file) && !gap, why: gap ? gap.missing : 'まだ撮れていない' };
    });
    const before = listBefore(root, issue);
    return { taken, sides, before: sort.points.every((p) => of(before, p).some((r) => r.file)) };
}

/** 撮り終えたあとの分け（screen-sort.js の shotSort）を、置き場の絵から決める */
function afterShot(issue, pr, prior, head, cfg, state, env) {
    if (!prior || prior.kind === 'none') return prior;
    const shoots = state.screenShoots instanceof Map ? state.screenShoots : new Map();
    const next = shotSort(prior, { head, asked: shoots.get(pr) || null, ...takenShots(issue, prior, cfg, env) });
    return { ...next, reason: sanitizeForSurface(next.reason) };
}

/**
 * 画面を撮り終えた版を、分けのコメントに残す（verify のあと・#6118）。版が同じあいだは撮り直さない。
 * @returns {Promise<object|null>} いまの分け。分けの無い PR（手で DoD にしたもの）は null
 */
async function recordShot(item, pr, cfg, state, log, deps = {}) {
    if (!pr) return null;
    try {
        const readToken = deps.readToken || await project.readToken();
        const pull = await (deps.getPrFacts || project.getEpicMergeFacts)(cfg.repo, pr, readToken, {}, { files: false });
        let sort = null;
        await (deps.applyCommentPlans || project.applyCommentPlans)(cfg.repo, pr, (comments) => {
            const prior = latestSort(comments);
            rememberTalk(state, item.issue, pr, comments);
            const head = shortHead(pull.headRefOid);
            sort = afterShot(item.issue, pr, prior, head, cfg, state, deps.env);
            if (sort === prior) return [];
            const body = renderSortComment(sort);
            return [{ body, ...stickyUpsertPlan(sortComments(comments), body) }];
        }, deps.token || await project.botToken(), { readToken });
        if (sort) remember(state, item.issue, pr, sort);
        return sort;
    } catch (e) {
        log(`#${item.issue}: 画面を撮った版を残せない: ${sanitizeForSurface(e.message || '')}`);
        // 絵はもう置き場にある。書けなかっただけで［画面を見る］が消えないように、手元では撮ったことにする
        const known = sortsOf(state).get(pr);
        if (known && known.kind !== 'none' && known.head) remember(state, item.issue, pr, afterShot(item.issue, pr, known, shortHead(known.head), cfg, state, deps.env));
        return sortsOf(state).get(pr) || null;
    }
}

/** 画面を撮る前のまま長く動いていないものに shotStale を載せる（D44）。待ち始めは daemon の覚えなので、再起動で数え直す */
function markShotWaits(items, cfg, state) {
    const waits = state.shotWaits instanceof Map ? state.shotWaits : new Map();
    state.shotWaits = new Map();
    for (const x of items) {
        if (!isShotWaiting(x) || x.hitl || (state.running && state.running.has(x.issue))) continue;
        const since = waits.has(x.issue) ? waits.get(x.issue) : cfg.now();
        state.shotWaits.set(x.issue, since);
        x.shotStale = cfg.now() - since >= staleMsOf(cfg);
    }
}

/**
 * 板の item に、いまの分け（screenSort）を載せる（refreshBoard から呼ぶ）。daemon が覚えていない PR だけ、コメントを 1 回読む
 * （再起動のあと。目印が無い PR も「無い」と覚えるので、1 周ごとの読み取りは増えない）。
 * @param {object[]} items 板の item（書きかえる）
 * @param {object} deps { token, listIssueComments }
 */
async function attachSorts(items, cfg, state, log, deps = {}) {
    const sorts = sortsOf(state);
    markShotWaits(items, cfg, state);
    for (const x of items) {
        x.screenSort = null;
        const pr = (x.prs || []).find((p) => p.state === 'OPEN');
        if (!pr || pr.base !== 'develop' || !x.hitl || !['Review', 'DoD'].includes(x.status) || x.kind === 'EPIC' || x.tracker || x.kind === 'Task') continue;
        if (!sorts.has(pr.number)) {
            try {
                const comments = await (deps.listIssueComments || project.listIssueComments)(cfg.repo, pr.number, deps.token);
                sorts.set(pr.number, latestSort(comments));
                rememberTalk(state, x.issue, pr.number, comments);
            }
            catch (e) {
                log(`PR #${pr.number}: 画面の確認の分け方を読めない: ${sanitizeForSurface(e.message || '')}`);
                // 読めないあいだに、ボタンが前の形へ戻らないようにする（D22）
                const was = ((state.board && state.board.items) || []).find((y) => y.issue === x.issue);
                if (was && was.screenSort && was.screenSort.pr === pr.number) x.screenSort = was.screenSort;
                continue;
            }
        }
        const sort = sorts.get(pr.number);
        const check = sort && sort.kind === 'human' && sort.shot ? await refreshTalk({ cfg, state, log }, pr, sort, deps) : null;
        x.screenSort = sortView(sort, pr.number, check);
        if (x.screenSort) Object.assign(x.screenSort, fixOnRow(state, pr));
    }
}

module.exports = { siteFileTest, areasOf, remember, recordSort, recordShot, attachSorts };
