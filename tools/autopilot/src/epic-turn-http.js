'use strict';
/**
 * epic-turn-http.js — 印（epic-turn.js）の I/O（#6030）。板を読み直すときの組み立て・1 つのコメントの書きかえ・
 * モニターの「答えた」（`POST /epic-turn/answered?issue=N`）。判断は epic-turn.js の純粋関数。
 */
const project = require('./project');
const { isAutopilotBot, sanitizeForSurface, escapeMarkers, stickyUpsertPlan } = require('./phases');
const { epicHalted } = require('./human-action');
const { TURN_MARKER, nextTurn, renderTurnComment, latestTurn, newerTurn, isConfirming, isCheckTurn, boardTurn, mergeHeldByFix } = require('./epic-turn');

/** 止まったとみなすまでの分（settings の turnStaleMinutes が無いとき） */
const DEFAULT_STALE_MINUTES = 120;

const staleMsOf = (cfg) => {
    const m = Number(cfg.settings && cfg.settings.turnStaleMinutes);
    return (m > 0 ? m : DEFAULT_STALE_MINUTES) * 60_000;
};
const mapOf = (state, key) => { if (!(state[key] instanceof Map)) state[key] = new Map(); return state[key]; };

const boardItem = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
const raiseFloor = (state, issue, at) => {
    const floors = mapOf(state, 'turnFloor');
    floors.set(issue, Math.max(floors.get(issue) || 0, at || 0));
    return floors.get(issue);
};

/** 覚えている印（いちばん新しいもの）を、板の item の turn と、マージの材料に映す */
function showMark(x, cfg, state, now) {
    const mark = mapOf(state, 'turnMarks').get(x.issue) || null;
    // 人間が答えを渡した・worker が全部 OK を返したあとは、それより前の確かめの印を使わない（D22）。どちらの時刻も状態ファイルに
    // 残るので、daemon を再起動しても同じになる
    raiseFloor(state, x.issue, Math.max((x.releaseHandover && x.releaseHandover.at) || 0, (x.releaseMerge && x.releaseMerge.at) || 0));
    if (mergeHeldByFix(x.releaseMerge, mark)) x.releaseMerge = null;
    const confirming = isConfirming(x);
    // 作る段で見た印は、受け入れ確認に進んでも使わない（D23）
    const floor = raiseFloor(state, x.issue, mark && !confirming ? mark.at : 0);
    x.turn = boardTurn(mark, {
        now, staleMs: staleMsOf(cfg), confirming,
        floor: x.epicCloseOffer ? Infinity : floor, // マージ済みなら、確かめの印は残っていても使わない（D1）
        // 合意の行が無い Backlog の EPIC は、確認の行を出さない（D47）ので、設計の印を隠さない
        // 止まったこと（🙋 を外しても同じ・#6071）も、確認の行と同じく印より先に出す
        humanFirst: confirming && (Boolean(x.hitl) || epicHalted(x)) && !(x.status === 'Backlog' && x.agreed !== true),
    });
}

/**
 * 板の item に、印・渡した答えの止まり・マージの材料の差し止めを重ねる（refreshBoard から呼ぶ）。
 * @param {object} x 板の item（書きかえる）
 * @param {object|null} found いま読めた印。範囲から外れて読めなければ、前に見た印を使う
 * @param {object} cfg { now, settings }
 * @param {object} state turnMarks（見た印）・turnFloor（この時刻までの確かめの印は使わない）を持つ
 * @param {object|null} kept GitHub を読めなかったときの、前の板の item。時計だけで番を変えない（D38）
 */
function attachTurn(x, found, cfg, state, kept) {
    const now = cfg.now();
    const marks = mapOf(state, 'turnMarks');
    const mark = newerTurn(marks.get(x.issue) || null, found || null);
    if (mark) marks.set(x.issue, mark);
    if (kept) {
        if (mergeHeldByFix(x.releaseMerge, mark)) x.releaseMerge = null;
        x.turn = kept.turn || null;
        if (x.releaseHandover) x.releaseHandover = { ...x.releaseHandover, stale: Boolean(kept.releaseHandover && kept.releaseHandover.stale) };
        return;
    }
    showMark(x, cfg, state, now);
    if (x.releaseHandover) x.releaseHandover = { ...x.releaseHandover, stale: now - x.releaseHandover.at >= staleMsOf(cfg) };
}

/**
 * この時刻までの確かめの印を使わない。worker が結果を返した・人間が答えを渡したときに呼ぶ（セッションが付けっぱなしにした印で、
 * 人間の番を隠さない・D22）。板の次の読み直しを待たずに、いま出ている印も外す。
 */
function dropCheckMarks(state, issue, at) {
    raiseFloor(state, issue, at);
    const it = boardItem(state, issue);
    if (it && isCheckTurn(it.turn) && it.turn.at <= at) it.turn = null;
}

/**
 * ボタンを押したときに読み直したコメントの印を、板に映す（D1）。板は最大で数分古いので、そのあいだに AI が確かめ・直しを
 * 始めていることがある。人間が見ていた板に無かったものだけを返す（板に出ていたなら、分かって押している）。
 * @param {object} ctx { cfg, state, now }
 * @param {object} item 板の item（書きかえる）
 * @param {object[]} comments listIssueComments の結果
 * @returns {object|null} 新しく始まっていた「確かめ中・直し中」。あれば、頼まずに断る
 */
function takeFreshTurn({ cfg, state, now }, item, comments) {
    const marks = mapOf(state, 'turnMarks');
    const mark = newerTurn(marks.get(item.issue) || null, latestTurn(comments, isAutopilotBot));
    if (!mark) return null;
    marks.set(item.issue, mark);
    const seen = isCheckTurn(item.turn);
    showMark(item, cfg, state, (now || Date.now)());
    return !seen && isCheckTurn(item.turn) && !item.turn.stale ? item.turn : null;
}

/**
 * 印を書きかえる。コメントは 1 つだけで、重なっていれば 1 つにまとめる。
 * @param {string} repo
 * @param {number} issue
 * @param {object} change nextTurn の change
 * @param {number} now
 * @param {string} token Bot のトークン
 * @param {object} [deps] { applyCommentPlans, readToken, from: string[]（いまの印がこの状態のときだけ書く） }
 * @returns {Promise<object|null>} 書いたあとの印。from に合わなければ、いまの印
 */
async function writeTurnMark(repo, issue, change, now, token, deps = {}) {
    let out = null;
    await (deps.applyCommentPlans || project.applyCommentPlans)(repo, issue, (comments) => {
        const cur = latestTurn(comments, isAutopilotBot);
        if (deps.from && !(cur && deps.from.includes(cur.state))) { out = cur; return []; }
        out = nextTurn(cur, change, now);
        const body = renderTurnComment(out).split('\n').map((l, i) => (i ? escapeMarkers(l) : l)).join('\n');
        const mine = comments.filter((c) => isAutopilotBot(c.user) && String(c.body).startsWith(TURN_MARKER));
        return [{ body, ...stickyUpsertPlan(mine, body) }];
    }, token, { readToken: deps.readToken });
    return out;
}

const inFlight = new Set();

/**
 * `POST /epic-turn/answered?issue=N`: 人間が相談のページで答えた。ページの答えは daemon から読めないので、人間に押してもらって
 * 「AI の番」に替える。押したときに GitHub の印を読み直し、もう変わっていれば書かない（D1）。
 * @param {object} ctx { cfg, state, log, now }
 * @param {number|string} issueRaw
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function turnAnsweredOnce(ctx, issueRaw, deps = {}) {
    const issue = /^\d+$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const { cfg, state, log } = ctx;
    const item = boardItem(state, issue);
    if (!item || !item.turn || item.turn.state !== 'asking') {
        return { status: 409, body: { error: 'not waiting for an answer', code: 'not-asking', issue, message: '答えを待っている相談がありません。モニターを更新して、状態を確かめてください' } };
    }
    if (inFlight.has(issue)) return { status: 409, body: { error: 'already sending', code: 'in-flight', issue, notNow: true } };
    inFlight.add(issue);
    try {
        const now = (ctx.now || Date.now)();
        const mark = await writeTurnMark(cfg.repo, issue, { state: 'reading' }, now, await (deps.botToken || project.botToken)(),
            { applyCommentPlans: deps.applyCommentPlans, readToken: await (deps.readToken || project.readToken)(), from: ['asking'] });
        if (mark) mapOf(state, 'turnMarks').set(issue, mark);
        // 書いているあいだに板が読み直されていることがあるので、いまの板の行も直す
        for (const x of new Set([item, boardItem(state, issue)].filter(Boolean))) showMark(x, cfg, state, now);
        const unchanged = !(mark && mark.state === 'reading' && mark.at === now);
        log(`#${issue}: design consultation ${unchanged ? 'already moved on' : 'answered -> reading'}`);
        return { status: 200, body: { ok: true, issue, unchanged } };
    } catch (e) {
        const error = sanitizeForSurface(e.message);
        log(`#${issue}: turn mark failed: ${error}`);
        return { status: 502, body: { error, issue } };
    } finally {
        inFlight.delete(issue);
    }
}

/** daemon の HTTP に `POST /epic-turn/answered` を足す。扱ったら true */
function handleEpicTurnHttp(req, res, url, ctx) {
    if (!ctx || url.pathname !== '/epic-turn/answered') return false;
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST') { send(405, { error: 'method not allowed' }); return true; }
    req.resume();
    turnAnsweredOnce(ctx, url.searchParams.get('issue'), ctx.deps).then((r) => send(r.status, r.body)).catch((e) => send(500, { error: sanitizeForSurface(e.message) }));
    return true;
}

module.exports = { staleMsOf, attachTurn, dropCheckMarks, takeFreshTurn, writeTurnMark, turnAnsweredOnce, handleEpicTurnHttp };
