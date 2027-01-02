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
const { sanitizeForSurface, HITL_LABEL } = require('./phases');
const { draftReleasePageData, renderReleasePageHtml } = require('./release-page');
const { releasePageTemplateDir } = require('./release-check-http');
const { parseAgreedPictures, releaseViewData } = require('./release-view');
const { takeFreshTurn } = require('./epic-turn-http');
const { releaseCheckView, isHumanReleaseRound, releaseCheckRounds, parseReleaseResultMarker } = require('./release-check');
const { answerTurn, talkTurn, githubTurn } = require('./release-turn');
const { visibleAnswers, leftoverText, MAX_DRAFT_TEXT, SEND_MAX } = require('./release-draft');
const { approveOf } = require('./release-approve');
const { turnFor, openDraft, draftOf } = require('./release-draft-io');
const { talkOf } = require('./release-reply');
const { MARK_RULES } = require('./release-marks');
const { reviewOf } = require('./release-review-http');
const { topicPrOf } = require('./release-version');
const { versionOf, settleVersion, closeForRecheck } = require('./release-version-io');
const { screenView } = require('./screen-view-http');
const { isSmall } = require('./screen-check-io');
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
    const onBoard = () => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue);
    const item = onBoard();
    const render = (view) => ({ status: 200, html: renderReleasePageHtml(fs.readFileSync(path.join(releasePageTemplateDir(cfg), 'template.html'), 'utf8'), view) });
    const first = turnFor(state, issue);
    // マージしたもの・閉じたものは、番だけを出す（観点は出さない）。GitHub は読まない
    if (['done', 'waiting'].includes(first.key) || (item && first.key === 'closed')) {
        const f = ((state.finished && state.finished.items) || {})[issue] || {};
        const data = draftReleasePageData({ epic: issue, title: (item && item.title) || f.title || '', repo: cfg.repo, comments: [], prNumber: f.pr || null });
        const over = releaseViewData({ data, issue, records: [], turn: first, pageUrl: item && item.releasePageUrl, theme: q.theme, marks: MARK_RULES, leftover: leftoverText(draftOf(state, issue), { reason: true }) });
        // 小さな PR は、残った書きかけを新しい Issue にできる（#6119・D42）
        over.monitor.newIssue = isSmall(state, issue);
        return render(over);
    }
    if (!item) return notice(404, `#${issue} は、モニターの一覧にありません。`);
    // EPIC を作らない小さな PR は、前の画面とあとの画面を並べる（#6118）
    const small = await screenView(ctx, item, { turn: first, theme: q.theme }, deps);
    if (small) return render(small);
    if (first.key === 'shooting') return notice(409, first.note); // 再起動のあとで、見る点をまだ覚えていない
    const io = { readToken: project.readToken, listIssueComments: project.listIssueComments, getIssueMeta: project.getIssueMeta, getPrInfo: project.getPrInfo, ...deps };
    const pr = (topicPrOf(item) || {}).number || null;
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
    // 板より新しい印があれば、それで番を決める（開いたときに、もう閉じているように）
    // 読んでいるあいだに板が読み直されていることがあるので、いまの板の行に映す
    takeFreshTurn(ctx, onBoard() || item, comments);
    const talk = releaseCheckView(comments);
    const review = reviewOf(comments, data.round);
    const was = draftOf(state, issue);
    const human = isHumanReleaseRound(data.round, talk.aiEndRound, talk.aiStartRound);
    let draft = openDraft(ctx, issue, data, { answered: Boolean(was && reviewOf(comments, was.round)), review });
    // 開いたときに、もう版が変わっていれば合わせる。確かめ直しを始める（GitHub に書く）のは、次に板を読み直したとき
    if (human && !review && head && !head.merged && turnFor(state, issue).open) {
        try { await settleVersion(ctx, { issue, round: data.round, points: data.points, head: head.headSha }, deps); } catch (e) { ctx.log(`#${issue}: release view: version not checked: ${sanitizeForSurface(e.message)}`); }
        if ((versionOf(state, issue) || {}).recheck) closeForRecheck(ctx, issue);
        draft = draftOf(state, issue);
    }
    const note = (versionOf(state, issue) || {}).round === data.round ? versionOf(state, issue).note : null;
    // 本文といっしょに読めた様子で、板より新しい「閉じた・🙋 が外れた」を映す。答えが届いている回は、🙋 だけが外れた途中かもしれない（［続きを送る］で進む）
    const fresh = (t) => (meta ? githubTurn(t, onBoard(), { closed: meta.state === 'CLOSED', boardAt: (state.board && state.board.updatedAt) || 0,
        hitl: !Array.isArray(meta.labels) || meta.labels.includes(HITL_LABEL) || (Boolean(review) && t.open) }) : t);
    const turn = head && head.merged ? answerTurn(null, { finished: {} })
        : talkTurn(fresh(turnFor(state, issue)), { human, reviewed: Boolean(review) });
    const over = ['waiting', 'done', 'closed'].includes(turn.key);
    const ok = ['approve', 'thinking'].includes(turn.key) ? parseReleaseResultMarker((releaseCheckRounds(comments).resultComment || {}).body) : null;
    const approve = ok && ok.allOk && ok.pr && ok.head ? { ...approveOf(comments, ok), reason: (draft && draft.notYet) || '' } : null;
    return render(releaseViewData({
        approve, leftover: over || approve ? leftoverText(draft, { reason: over }) : '',
        data, issue, pictures: meta ? parseAgreedPictures(meta.body) : null, records: listShots(shotsRoot(cfg.repoRoot, ctx.env), issue),
        hasPicture: (file) => Boolean(readAgreed(cfg.repoRoot, { issue, file })), head: head && head.headSha,
        note, turn, answers: visibleAnswers(draft, data), kept: review ? review.results.filter((r) => r.verdict === 'ok').map((r) => r.id) : [], pageUrl: item.releasePageUrl, theme: q.theme, marks: MARK_RULES, textMax: MAX_DRAFT_TEXT, sendMax: SEND_MAX,
        talk: talkOf(comments, data.round),
    }));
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
    const r = kind === 'agreed' ? readAgreed(ctx.cfg.repoRoot, want) : kind === 'now' ? readShot(shotsRoot(ctx.cfg.repoRoot, ctx.env), want)
        : kind === 'before' ? readShot(shotsRoot(ctx.cfg.repoRoot, ctx.env), { ...want, round: 'before' }) : null;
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
