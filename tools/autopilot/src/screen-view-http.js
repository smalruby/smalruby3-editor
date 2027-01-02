'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-view-http.js — 小さな PR の確認の画面の I/O（#6118）。判断は screen-view.js。
 *
 * - {@link screenView}: `GET /release-check/page` が、EPIC でない Issue のときに使うデータ。手元の絵と板だけで作り、GitHub を読まない
 *   （読めないあいだも開ける・D22）
 * - `POST /screen-check/open?issue=N`: ［画面を見る］を押したとき。行が見せている版と GitHub の版が違えば、開かずに知らせて行を新しくする（D15・D40）
 */
const project = require('./project');
const { sanitizeForSurface } = require('./phases');
const { draftReleasePageData } = require('./release-page');
const { releaseViewData } = require('./release-view');
const { shortVersion, sameVersion } = require('./release-version');
const { previewUrlForBranch } = require('./epic-pr');
const { sortView } = require('./screen-sort');
const { screenPageData } = require('./screen-view');
const { shotsRoot, listShots, listBefore } = require('./release-shots-io');

const boardItem = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
/** 人間が先に見る PR の分け。撮っているあいだは 🙋 が無く板に載らないので、daemon の覚えも見る */
function humanSort(item, state) {
    const pr = (item.prs || []).find((p) => p.state === 'OPEN');
    const s = item.screenSort || (pr && state.screenSorts instanceof Map ? sortView(state.screenSorts.get(pr.number), pr.number) : null);
    return s && s.kind === 'human' ? s : null;
}

/**
 * @param {object} ctx { cfg, state, env? }
 * @param {object} item 板の行
 * @param {{turn:object, theme?:string}} o
 * @returns {object|null} テンプレートに入れるデータ。人間が先に見る PR でなければ null
 */
function screenView(ctx, item, { turn, theme }) {
    const sort = humanSort(item, ctx.state);
    if (!sort) return null;
    const root = shotsRoot(ctx.cfg.repoRoot, ctx.env);
    const pr = (item.prs || []).find((x) => x.number === sort.pr) || {};
    const d = screenPageData({ sort, item, after: listShots(root, item.issue), before: listBefore(root, item.issue), previewUrl: pr.branch ? previewUrlForBranch(pr.branch) : null });
    const data = { ...draftReleasePageData({ epic: item.issue, title: item.title || '', repo: ctx.cfg.repo, comments: [], prNumber: sort.pr }), round: 1, previewUrl: d.previewUrl, points: d.list };
    const view = releaseViewData({ data, issue: item.issue, records: [], hasPicture: () => false, pictures: [], head: d.head, turn, theme });
    const src = (kind, s) => '/release-check/shot?' + new URLSearchParams({ issue: String(item.issue), kind, ...(kind === 'now' ? { round: String(s.round) } : {}), version: s.version, file: s.file });
    const withSrc = (side, kind) => ({ ...side, shots: side.shots.map((s) => ({ src: src(kind, s), caption: s.caption, version: s.version, round: s.round })) });
    for (const [id, p] of Object.entries(d.points)) view.monitor.points[id] = { ...p, agreed: withSrc(p.agreed, 'before'), now: withSrc(p.now, 'now') };
    view.monitor.small = d.small;
    return view;
}

/**
 * ［画面を見る］を押したとき。GitHub を読めなければ、確かめずに開く。
 * @param {object} ctx { cfg, state, log }
 * @param {string} issueRaw
 * @param {object} [deps] { readToken, getPrInfo }
 * @returns {Promise<{status:number, body:object}>} body.open が false なら開かない
 */
async function openScreenOnce(ctx, issueRaw, deps = {}) {
    const issue = /^[1-9]\d*$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const item = boardItem(ctx.state, issue);
    const sort = item && humanSort(item, ctx.state);
    if (!sort) return { status: 404, body: { error: 'no screens to look at', issue, message: '見る画面がありません。モニターを更新して、状態を確かめてください' } };
    let pull = null;
    try { pull = await (deps.getPrInfo || project.getPrInfo)(ctx.cfg.repo, sort.pr, await (deps.readToken || project.readToken)()); }
    catch (e) { ctx.log(`#${issue}: screen view: version not read: ${sanitizeForSurface(e.message)}`); }
    // 読んでいるあいだに板が読み直されていることがあるので、いまの板の行を見る
    const row = (((boardItem(ctx.state, issue) || item).prs) || []).find((p) => p.number === sort.pr);
    if (!pull || !pull.headSha || !row || !row.head || sameVersion(row.head, pull.headSha)) return { status: 200, body: { ok: true, issue, open: true } };
    const from = shortVersion(row.head);
    row.head = pull.headSha;
    return { status: 200, body: { ok: true, issue, open: false, message: `#${issue} の PR の版が変わりました（${from} → ${shortVersion(pull.headSha)}）。行を新しくしました。もう一度押すと開きます` } };
}

/** daemon の HTTP に `POST /screen-check/open` を足す。扱ったら true */
function handleScreenViewHttp(req, res, url, ctx) {
    if (!ctx || url.pathname !== '/screen-check/open') return false;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    req.resume();
    openScreenOnce(ctx, url.searchParams.get('issue'), ctx.deps).then((r) => send(r.status, r.body)).catch((e) => send(500, { error: sanitizeForSurface(e.message) }));
    return true;
}

module.exports = { screenView, openScreenOnce, handleScreenViewHttp };
