'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-view-http.js — モニターの中で開く確認の画面の I/O（#6075）。判断は release-view.js、絵の置き場は release-shots-io.js。
 *
 * - `GET /release-check/page?issue=N`: 確認ページのテンプレートに、いまの観点と絵を入れて返す。人間が開いたときだけ
 *   GitHub を 3 回読む（会話・本文・PR の版）。GitHub には書かない
 * - `GET /release-check/shot?…`: 絵を 1 枚返す。決めた場所の中の画像だけ
 *
 * 画面はモニターの iframe に出す。中の文は GitHub から来るので、`sandbox`（allow-same-origin なし）で、モニターの合言葉と
 * POST の口に届かないようにする。URL をじかに開いたときも同じになるよう、応答の頭にも付ける。
 */
const fs = require('fs');
const path = require('path');
const project = require('./project');
const { sanitizeForSurface } = require('./phases');
const { draftReleasePageData, renderReleasePageHtml } = require('./release-page');
const { releasePageTemplateDir } = require('./release-check-http');
const { parseAgreedPictures, releaseViewData, viewTurn } = require('./release-view');
const { shotsRoot, listShots, readShot, readAgreed, sweepShots } = require('./release-shots-io');

const PAGE_HEADERS = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; "
        + "base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
};
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 出せないときの 1 枚（窓の中に出るので、JSON ではなく文にする） */
const notice = (status, message) => ({
    status,
    html: '<!doctype html><html lang="ja"><meta charset="utf-8"><title>確認の画面</title><style>:root{color-scheme:light dark}'
        + `body{font:15px/1.7 system-ui,sans-serif;margin:24px}</style><p>${escapeHtml(message)}</p></html>`,
});

/**
 * 確認の画面を 1 回作る。
 * @param {object} ctx { cfg, state, log, now, env? }
 * @param {{issue:string, theme?:string}} q
 * @param {object} [deps] GitHub の読み取りの差し替え
 * @returns {Promise<{status:number, html:string}>}
 */
async function releaseViewOnce(ctx, q, deps = {}) {
    const issue = /^[1-9]\d*$/.test(String(q.issue || '')) ? Number(q.issue) : null;
    if (!issue) return notice(400, 'Issue の番号が正しくありません。');
    const { cfg, state } = ctx;
    const item = ((state.board && state.board.items) || []).find((x) => x && x.issue === issue);
    if (!item) return notice(404, `#${issue} は、モニターの一覧にありません。`);
    const io = { readToken: project.readToken, listIssueComments: project.listIssueComments, getIssueMeta: project.getIssueMeta, getPrInfo: project.getPrInfo, ...deps };
    const pr = ((item.prs || []).find((p) => p && p.state === 'OPEN') || {}).number || (item.releaseMerge && item.releaseMerge.pr) || null;
    let comments;
    let meta;
    let head;
    try {
        const token = await io.readToken();
        // 本文・版は読めなくても画面は出せる（読めなかったと書く）。観点の会話だけは要る
        const soft = (what, p) => p.catch((e) => { ctx.log(`#${issue}: release view: ${what} not read: ${sanitizeForSurface(e.message)}`); return null; });
        [comments, meta, head] = await Promise.all([
            io.listIssueComments(cfg.repo, issue, token), soft('body', io.getIssueMeta(cfg.repo, issue, token)),
            pr ? soft('pr', io.getPrInfo(cfg.repo, pr, token)) : null,
        ]);
    } catch (e) {
        return notice(502, `いま GitHub を読めません（${sanitizeForSurface(e.message)}）。少し待ってから、開き直してください。`);
    }
    const data = draftReleasePageData({
        epic: issue, title: item.title || '', repo: cfg.repo, comments, prNumber: pr, generatedAt: new Date((ctx.now || Date.now)()).toISOString(),
    });
    if (!data.round) return notice(409, `#${issue} の確認は、まだ始まっていません。`);
    const view = releaseViewData({
        data, issue, pictures: meta ? parseAgreedPictures(meta.body) : null, records: listShots(shotsRoot(cfg.repoRoot, ctx.env), issue),
        hasPicture: (file) => Boolean(readAgreed(cfg.repoRoot, { issue, file })), head: head && head.headSha,
        turn: viewTurn(item, Boolean(state.running && state.running.has(issue))), pageUrl: item.releasePageUrl, theme: q.theme,
    });
    return { status: 200, html: renderReleasePageHtml(fs.readFileSync(path.join(releasePageTemplateDir(cfg), 'template.html'), 'utf8'), view) };
}

/**
 * 絵を 1 枚読む。断る理由は返さない（場所のあるなしを伝えない）。
 * @param {object} ctx { cfg, env? }
 * @param {URLSearchParams} q
 * @returns {{status:number, type?:string, data?:Buffer}}
 */
function releaseShotOnce(ctx, q) {
    const want = { issue: q.get('issue'), round: q.get('round'), version: q.get('version'), file: q.get('file') };
    const kind = q.get('kind');
    const r = kind === 'agreed' ? readAgreed(ctx.cfg.repoRoot, want) : kind === 'now' ? readShot(shotsRoot(ctx.cfg.repoRoot, ctx.env), want) : null;
    return r ? { status: 200, ...r } : { status: 404 };
}

/** daemon の HTTP に 2 つの口を足す。扱ったら true を返す */
function handleReleaseViewHttp(req, res, url, ctx) {
    if (url.pathname !== '/release-check/page' && url.pathname !== '/release-check/shot') return false;
    if (req.method !== 'GET') {
        res.writeHead(405, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'method not allowed' }));
        return true;
    }
    if (url.pathname === '/release-check/shot') {
        const r = releaseShotOnce(ctx, url.searchParams);
        res.writeHead(r.status, { 'content-type': r.type || 'text/plain', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        res.end(r.data || '');
        return true;
    }
    const send = (r) => { res.writeHead(r.status, PAGE_HEADERS); res.end(r.html); };
    releaseViewOnce(ctx, { issue: url.searchParams.get('issue'), theme: url.searchParams.get('theme') }, ctx.deps).then(send)
        .catch((e) => { ctx.log(`release view failed: ${sanitizeForSurface(e.message)}`); send(notice(500, '確認の画面を作れませんでした。autopilot の記録を見てください。')); });
    return true;
}

/** 閉じた Issue の絵を消す（板を読み直したあと）。失敗しても見まわりは止めない */
function sweepReleaseShots(cfg, state, log, env) {
    if (!cfg.repoRoot || !state.board) return;
    try {
        const gone = sweepShots({ root: shotsRoot(cfg.repoRoot, env), items: state.board.items, now: (cfg.now || Date.now)() });
        if (gone.length) log(`release shots removed: ${gone.map((n) => '#' + n).join(', ')}`);
    } catch (e) { log(`release shots sweep failed: ${e.message}`); }
}

module.exports = { releaseViewOnce, releaseShotOnce, handleReleaseViewHttp, sweepReleaseShots };
