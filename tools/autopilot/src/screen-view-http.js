'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-view-http.js — 小さな PR の確認の画面の I/O（#6118・#6119）。判断は screen-view.js・screen-check.js。
 *
 * - {@link screenView}: `GET /release-check/page` が、EPIC でない Issue のときに使うデータ。人間が開いたときだけ PR の会話・版・Issue を 3 回読む。
 *   読めなければ、手元の絵と覚えている会話で作る（D22・D43）
 * - `POST /screen-check/open?issue=N`: ［画面を見る］を押したとき。行が見せている版と GitHub の版が違えば、開かずに知らせて行を新しくする（D15・D40）
 * - `POST /screen-check/switch?issue=N`: ［画面の確認に替える］（#6121・screen-switch-io.js）
 * - `POST /screen-check/new-issue`: 終わったあとに残った書きかけを、新しい Issue にする（D42）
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
const { humanReviewsOf } = require('./release-check');
const { talkTurn } = require('./release-turn');
const { turnFor, openDraft, draftOf } = require('./release-draft-io');
const { visibleAnswers, leftoverText, MAX_DRAFT_TEXT } = require('./release-draft');
const { talkOf } = require('./release-reply');
const { MARK_RULES } = require('./release-marks');
const { withCheck, beforeOfParts, joinTalk, checkView } = require('./screen-check');
const { screenApproveOf, lastAskOf } = require('./screen-approve');
const { switchOnce } = require('./screen-switch-io');
const { talksOf, rememberTalk, planFor, overTurn, newIssueOnce } = require('./screen-check-io');

const boardItem = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
/** 画面を見せる PR の分け（人間が先に見るもの・AI が前と後を撮ったもの）。撮っているあいだは 🙋 が無く板に載らないので、daemon の覚えも見る */
function shownSort(item, state) {
    const pr = (item.prs || []).find((p) => p.state === 'OPEN');
    const s = item.screenSort || (pr && state.screenSorts instanceof Map ? sortView(state.screenSorts.get(pr.number), pr.number) : null);
    return s && (s.kind === 'human' || s.shown) ? s : null;
}

/**
 * 画面と、答えを受ける口が使うデータ。EPIC と同じ関数で、PR の会話から作る（#6119）。
 * @param {object} ctx { cfg }
 * @param {object} item 板の行
 * @param {object} sort 板の screenSort
 * @param {object[]} comments PR の会話（Bot と信用する人のもの）
 * @param {object} plan screen-check.js の planRound
 * @returns {object} draftReleasePageData の形
 */
function screenData(ctx, item, sort, comments, plan) {
    const data = draftReleasePageData({ epic: item.issue, title: item.title || '', repo: ctx.cfg.repo, comments: withCheck(comments, plan), prNumber: sort.pr });
    const points = data.points.map((pt) => {
        const mine = (plan.state !== 'sent' && plan.points.find((p) => p.id === pt.id)) || { title: pt.title };
        return { ...pt, title: mine.title, ...(mine.parts ? { parts: mine.parts } : {}), before: pt.before || (mine.parts ? beforeOfParts(comments, mine) : null) };
    });
    return { ...data, points, decisions: [], checkUrl: data.trackerUrl, humanRound: true, personaRound: false, aspects: null };
}

/**
 * @param {object} ctx { cfg, state, log, env? }
 * @param {object} item 板の行
 * @param {{turn:object, theme?:string}} o
 * @param {object} [deps] GitHub の読み取りの差し替え
 * @returns {Promise<object|null>} テンプレートに入れるデータ。見せる画面の無い PR なら null
 */
async function screenView(ctx, item, { turn: first, theme }, deps = {}) {
    const { cfg, state } = ctx;
    const sort = shownSort(item, state);
    if (!sort) return null;
    const { issue } = item;
    const io = { ...project, ...deps };
    const pr = (item.prs || []).find((x) => x.number === sort.pr) || {};
    // 読めないあいだも、覚えているもので開く（D22・D43）。送るときに、もう一度確かめる
    let pull = null; let comments = null; let meta = null;
    try {
        const token = await io.readToken();
        [comments, pull, meta] = await Promise.all([io.listIssueComments(cfg.repo, sort.pr, token), io.getPrInfo(cfg.repo, sort.pr, token), io.getIssueMeta(cfg.repo, issue, token)]);
        rememberTalk(state, issue, sort.pr, comments);
    } catch (e) { ctx.log(`#${issue}: screen view: GitHub not read: ${sanitizeForSurface(e.message)}`); }
    const over = pull && overTurn(pull, meta, sort.pr);
    if (!comments) comments = (talksOf(state).get(sort.pr) || {}).comments || null;
    let plan = null;
    try { if (comments) plan = await planFor(cfg, comments, sort.points, (pull && pull.headSha) || pr.head || sort.shot, deps); } catch (e) { ctx.log(`#${issue}: screen view: version not checked: ${sanitizeForSurface(e.message)}`); }
    let turn = over || first;
    // 読んでいるあいだに変わったことも入れて、番を決め直す
    if (!over && sort.kind === 'human' && turn.tone === 'human' && plan) {
        const row = boardItem(state, issue) || item;
        if (row.screenSort) row.screenSort = { ...row.screenSort, check: checkView(plan, sort) };
        turn = talkTurn(turnFor(state, issue), { human: true, reviewed: plan.state === 'sent' });
        if (turn.resume) turn.note = turn.note.replace('Issue に', 'PR に');
    }
    // 会話を読めず、覚えも無いときは、前の答えが分からない。絵だけを見せる
    if (!plan && turn.open) turn = { ...turn, open: false, code: 'unread', note: 'いま GitHub を読めないので、画面だけを出しています。少し待ってから開き直すと、答えられます。' };
    const known = plan || { round: 1, state: 'open', points: sort.points.map((p, i) => ({ ...p, id: `R${i + 1}`, carriedFrom: null })) };
    const data = screenData(ctx, item, sort, comments || [], known);
    const review = known.state === 'sent' ? humanReviewsOf(comments).filter((x) => x.round === known.round).pop().review : null;
    const was = draftOf(state, issue);
    const answered = Boolean(was && humanReviewsOf(comments || []).some((x) => x.round === was.round));
    const draft = plan && !over && sort.kind === 'human' ? openDraft(ctx, issue, data, { answered, review }) : was;
    const root = shotsRoot(cfg.repoRoot, ctx.env);
    const after = listShots(root, issue);
    const talk = joinTalk(talkOf(withCheck(comments || [], known), known.round), data.points);
    const d = screenPageData({ sort, item, after, before: listBefore(root, issue), previewUrl: pr.branch ? previewUrlForBranch(pr.branch) : null, points: data.points, talks: talk.points });
    // 「認める」（#6120）。いつ本番に出るかは、開いたあとの確かめ（merge-check）で入る
    const at = (pull && pull.headSha) || d.head;
    const approve = turn.key === 'approve' ? { ...screenApproveOf(comments || [], { round: known.round, pr: sort.pr, head: at }), reason: (draft && draft.notYet) || '', reply: checkView(known, sort).reply } : null;
    const view = releaseViewData({
        approve, data: { ...data, previewUrl: d.previewUrl }, issue, records: after, hasPicture: () => false, pictures: [], head: at, turn, theme, talk,
        answers: visibleAnswers(draft, data), kept: review ? review.results.filter((r) => r.verdict === 'ok').map((r) => r.id) : [],
        marks: MARK_RULES, textMax: MAX_DRAFT_TEXT, leftover: over || approve ? leftoverText(draft, { reason: Boolean(over) }) : '',
    });
    const src = (kind, s) => '/release-check/shot?' + new URLSearchParams({ issue: String(issue), kind, ...(kind === 'now' ? { round: String(s.round) } : {}), version: s.version, file: s.file });
    // 印を付けられるのは、いまの画面だけ（file を渡す）
    const withSrc = (side, kind, mark) => side && { ...side, shots: side.shots.map((s) => ({ src: src(kind, s), caption: s.caption, version: s.version, round: s.round, ...(mark ? { file: s.file } : {}) })) };
    for (const [id, p] of Object.entries(d.points)) view.monitor.points[id] = { ...view.monitor.points[id], ...p, agreed: withSrc(p.agreed, 'before'), before: withSrc(p.before, 'now'), now: withSrc(p.now, 'now', true) };
    view.monitor.small = d.small;
    view.monitor.lastAsk = lastAskOf(comments || [], approve && known.round);
    view.monitor.newIssue = Boolean(over);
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
    const sort = item && shownSort(item, ctx.state);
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

/** daemon の HTTP に `POST /screen-check/open`・`/switch`・`/new-issue` を足す。扱ったら true */
function handleScreenViewHttp(req, res, url, ctx) {
    if (!ctx || !['/screen-check/open', '/screen-check/switch', '/screen-check/new-issue'].includes(url.pathname)) return false;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    const run = url.pathname === '/screen-check/open' ? () => openScreenOnce(ctx, url.searchParams.get('issue'), ctx.deps)
        : url.pathname === '/screen-check/switch' ? () => switchOnce(ctx, url.searchParams.get('issue'), ctx.deps) : (raw) => {
        let body = null;
        try { body = JSON.parse(raw); } catch { /* 形の誤りとして断る */ }
        return newIssueOnce(ctx, body, ctx.deps);
    };
    let raw = '';
    req.on('data', (x) => { raw += x; if (raw.length > 200000) req.destroy(); });
    req.on('end', () => run(raw).then((r) => send(r.status, r.body)).catch((e) => send(500, { error: sanitizeForSurface(e.message) })));
    return true;
}

module.exports = { screenView, screenData, openScreenOnce, handleScreenViewHttp };
