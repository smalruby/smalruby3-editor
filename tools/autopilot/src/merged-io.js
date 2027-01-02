'use strict';
// SPDX-License-Identifier: MIT
/**
 * merged-io.js — 人間がマージしたあとの記録（merged.js）の置き場・板の PR の補い・GitHub の画面から戻ったときの
 * 1 件だけの読み直し（`POST /desk/reread`）の I/O（#6166・EPIC #6055 の M1・M4・M5・B1）。
 *
 * 記録は daemon の状態ファイル `merged.json`。入れ直しても、知らせと、親の種類（閉じた親は板から消える）が残る。
 * 読み直しは**表示を直すだけ**で、Issue を閉じる・Status を動かすのは、いままでどおり tick の片づけ（D19）。
 */
const fs = require('fs');
const path = require('path');
const project = require('./project');
const apiLedgerIo = require('./api-ledger-io');
const { stateDir } = require('./current-status-job');
const { PR_SYNC_STATUSES, isTrackerItem, isTaskItem, sanitizeForSurface } = require('./phases');
const { latestPr } = require('./human-action');
const { publicFinished } = require('./finished');
const { tidyView } = require('./merge-tidy');
const { wantsCi } = require('./pr-care');
const { attachCare } = require('./screen-fix-io');
const { emptyMerged, noteMerged, reconcileMerged, settledPr, mergedNotices, parentIsEpic, canReread } = require('./merged');

const mergedPath = (env) => path.join(stateDir(env), 'merged.json');
const nowOf = (cfg) => (cfg && cfg.now ? cfg.now() : Date.now());

/** 記録を読む。無い・壊れているときは空（知らせが出ないだけで、行は板の PR から決まる） */
function loadMerged(deps = {}) {
    try {
        const v = JSON.parse(fs.readFileSync(mergedPath(deps.env), 'utf8'));
        const obj = (x) => (x && typeof x === 'object' ? x : {});
        return { items: obj(v && v.items), settled: obj(v && v.settled), parents: obj(v && v.parents) };
    } catch { return emptyMerged(); }
}

/** 変わったときだけ書く（控えの parents は板を組み立てる途中で足すので、前に書いた中身と比べる）。書けなければ、次の回にまた書く */
function saveMerged(state, next, log, deps = {}) {
    state.merged = next;
    const json = JSON.stringify(next, null, 2);
    if (state.mergedSaved === json) return;
    try {
        const file = mergedPath(deps.env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, json);
        fs.renameSync(`${file}.tmp`, file);
        state.mergedSaved = json;
    } catch (e) {
        log(`merged: save failed: ${e.message}`);
    }
}

/**
 * 1 件の PR の一覧をそろえる（新しい順）。close リンクに出ない PR（topic 宛て・`Refs #N` の infra）は、枝から探す。
 * 人間の番なのに開いている PR が見えないときも枝を見る。マージずみだけを見て、新しい PR を見落とさないため（D32）。
 * 枝を読めなければ前の様子のまま（M4）。前が無ければ unread（マージずみかもしれない行を出さない・D34）。
 * @param {object} cfg
 * @param {object} it { issue, status, hitl, kind, labels, tracker }
 * @param {object[]} prs 板の問い合わせに出た PR
 * @param {object|null} before 前の板の行
 * @param {{listHeadPrs:Function, token:string, log:Function}} io
 * @returns {Promise<{prs:object[], unread:boolean, failed:boolean}>}
 */
async function completePrs(cfg, it, prs, before, { listHeadPrs, token, log }) {
    const sort = (list) => [...list].sort((a, b) => b.number - a.number);
    const wants = PR_SYNC_STATUSES.has(it.status) && !isTrackerItem(it) && !isTaskItem(it)
        && (!prs.length || (it.hitl && !latestPr(prs, 'OPEN')));
    if (!wants) return { prs: sort(prs), unread: false, failed: false };
    try {
        const heads = await listHeadPrs(cfg.repo, it.issue, token, { ci: wantsCi(it) });
        return { prs: sort([...prs, ...heads.filter((h) => !prs.some((p) => p.number === h.number))]), unread: false, failed: false };
    } catch (e) {
        log(`#${it.issue}: board head pr lookup failed: ${sanitizeForSurface(e.message)}`);
        const known = before && !before.prsUnread;
        return { prs: known ? before.prs || [] : [], unread: !known, failed: true };
    }
}

/**
 * 板の行の親に、EPIC かどうかを足す（B1・D35）。分かった答えは控えに残し、ラベルを読めない回に使う。
 * @param {object} state merged.parents を書きかえる（書き出すのは {@link reconcileBoard}）
 * @param {{number:number, title?:string, epic?:boolean}|null} parent
 * @param {object[]} items Project の一覧
 * @returns {{number:number, epic?:boolean}|null}
 */
function parentWithKind(state, parent, items) {
    if (!parent) return null;
    const store = state.merged || emptyMerged();
    const epic = parentIsEpic(parent, { item: items.find((x) => x.issue === parent.number) || null, label: parent.epic, kept: store.parents });
    if (epic == null) return { number: parent.number };
    if (state.merged && store.parents[parent.number] !== epic) state.merged = { ...store, parents: { ...store.parents, [parent.number]: epic } };
    return { number: parent.number, epic };
}

/** 読み直しの途中に、戻ったときの読み直しが入っていたら、新しいほうを使う。開き直した Issue には、前のマージの番号を付ける（D72） */
function attachMerged(rows, cfg, state, startedAt) {
    for (const row of rows) {
        const r = state.prReads && state.prReads.get(row.issue);
        if (r && r.at >= startedAt) Object.assign(row, { prs: r.prs, topicPr: r.topicPr });
        const n = state.merged ? settledPr(state.merged, row, nowOf(cfg)) : 0;
        if (n) row.settledPr = n;
    }
    for (const [n, r] of state.prReads || []) if (r.at < startedAt) state.prReads.delete(n);
}

/** 板が変わったあとに、記録を合わせて書き出す。state.merged が無ければ何もしない */
function reconcileBoard(cfg, state, log, deps = {}) {
    if (!state.merged || !state.board) return;
    const items = state.itemsCache ? state.itemsCache.items : null;
    saveMerged(state, reconcileMerged(state.merged, { rows: state.board.items, items, now: nowOf(cfg), tidies: tidyView(state) }), log, deps);
}

/** tick が、板より先にマージに気づいて片づけるとき（applyMergeProgression）。人間の番だったものだけ、知らせを残す */
function noteProgressed(issue, cfg, state, log, deps = {}) {
    const row = state.merged && state.board && state.board.items.find((x) => x.issue === issue);
    if (!row || !row.hitl) return;
    const pr = latestPr(row.prs, 'OPEN') || latestPr(row.prs);
    saveMerged(state, noteMerged(state.merged, row, { now: nowOf(cfg), pr: pr ? pr.number : 0 }), log, deps);
}

/** `GET /board` に載せる知らせ */
function mergedView(cfg, state) {
    return state.merged ? mergedNotices(state.merged, state.board ? state.board.items : [], nowOf(cfg),
        { finished: publicFinished(state.finished), tidies: tidyView(state) }) : [];
}

/**
 * `POST /desk/reread?issue=N`: 次の 1 件の PR だけを 1 回読み直し、板の行を直す（M5）。
 * 読まなかった・読めなかったときも失敗にしない（戻るたびに失敗の一覧へ残ってしまう）。次の板の読み直しで分かる。
 * @param {object} ctx { cfg, state, log, env }
 * @param {number} issue
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{read:boolean}>}
 */
async function rereadOnce({ cfg, state, log }, issue, deps = {}) {
    const find = () => (state.board ? state.board.items.find((x) => x.issue === issue) : null);
    const row = find();
    if (!row || isTaskItem(row) || !((row.prs || []).length || row.topicPr)) return { read: false };
    const asked = state.rereadAt || (state.rereadAt = new Map());
    const now = nowOf(cfg);
    const ok = canReread({ now, last: asked.get(issue), pausedBy: state.authError ? 'auth' : state.pausedBy, skipLowPriority: state.ratePlan && state.ratePlan.skipLowPriority });
    if (!ok) return { read: false };
    asked.set(issue, now); // 読めなかった回も数える（D18）
    try {
        const token = deps.token || await project.boardToken();
        const number = row.topicPr ? row.topicPr.number : null;
        const extra = (await (deps.getBoardEnrichment || project.getBoardEnrichment)(cfg.repo, [issue], token, { topicPrs: number ? { [issue]: number } : {}, ciOf: wantsCi(row) ? [issue] : [] }))[issue];
        if (!extra) return { read: false };
        const got = await completePrs(cfg, row, extra.prs || [], row, { listHeadPrs: deps.listHeadPrs || project.listHeadPrs, token, log });
        if (got.failed) return { read: false };
        const live = find(); // 読んでいるあいだに、板が入れかわっていることがある
        if (!live) return { read: false };
        live.prs = got.prs;
        if (extra.topicPr && live.topicPr && extra.topicPr.number === live.topicPr.number) live.topicPr = extra.topicPr;
        // 画面の確認の分けは、前の PR のもの。新しい PR の分けは、次の板の読み直しで付く
        const open = latestPr(live.prs, 'OPEN');
        if (open && live.screenSort && live.screenSort.pr !== open.number) live.screenSort = null;
        delete live.prsUnread;
        // 直し始めるのは、次の板の読み直し（D19）
        attachCare([live], state, { at: now, items: state.board.items, env: deps.env, log });
        (state.prReads || (state.prReads = new Map())).set(issue, { at: nowOf(cfg), prs: live.prs, topicPr: live.topicPr || null });
        reconcileBoard(cfg, state, log, deps);
        return { read: true };
    } catch (e) {
        log(`#${issue}: desk reread failed: ${sanitizeForSurface(e.message)}`);
        return { read: false };
    }
}

/** daemon の HTTP に `POST /desk/reread` を足す。扱ったら true */
function handleMergedHttp(req, res, url, ctx) {
    if (url.pathname !== '/desk/reread') return false;
    req.resume();
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const issue = url.searchParams.get('issue') || '';
    if (req.method !== 'POST') send(405, { error: 'method not allowed' });
    else if (!/^[1-9]\d*$/.test(issue)) send(400, { error: 'issue (number) required' });
    else apiLedgerIo.withApiScope('deskReread', () => rereadOnce(ctx, Number(issue))).then((r) => send(200, r));
    return true;
}

module.exports = { loadMerged, completePrs, parentWithKind, attachMerged, reconcileBoard, noteProgressed, mergedView, rereadOnce, handleMergedHttp };
