'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-check-io.js — 小さな PR の画面の確認の I/O（#6119）。判断は screen-check.js。
 *
 * - {@link refreshTalk}: 板の行に、答えの様子を載せる。PR の会話は daemon が覚え、変わったファイルは手元の git で見るので、GitHub を読み足さない
 * - {@link screenReviewOnce}: `POST /release-check/review` のうち、小さな PR の答え
 * - {@link watchScreens}: 人間の番のあいだに、見る点に関わる版が来たら、画面を撮る段へ戻す
 * - {@link keepWords}: 直している途中にマージされたとき、残った言葉を Issue にする
 * - {@link newIssueOnce}: `POST /screen-check/new-issue`。終わったあとに残った書きかけを Issue にする
 */
const project = require('./project');
const { setTimeout: sleep } = require('timers/promises');
const { sanitizeForSurface, getAutopilotBot, isAutopilotMarkerComment, HITL_LABEL } = require('./phases');
const { normalizeReleaseReviewBody, renderReleaseReviewComment, humanReviewsOf } = require('./release-check');
const { shortVersion, touchedPoints, changeText } = require('./release-version');
const { changeBetween } = require('./release-version-io');
const { answerTurn } = require('./release-turn');
const { turnFor, openDraft, draftOf, putDraft } = require('./release-draft-io');
const d = require('./release-draft');
const { SHOOT } = require('./screen-sort');
const c = require('./screen-check');
const { startFix } = require('./screen-fix-io');
const { humanAction } = require('./human-action');
const { latestSort } = require('./screen-sort');

const MAX_WORDS = 20000;
const KEEP_TRIES = 3;
const KEEP_WAIT_MS = 5000;
const LEFT_HEAD = '<!-- autopilot-screen-left ';

const mapOf = (state, name) => { if (!(state[name] instanceof Map)) state[name] = new Map(); return state[name]; };
const talksOf = (state) => mapOf(state, 'screenTalks');
const rowOf = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
const log = (ctx, issue, text) => ctx.log(`#${issue}: ${sanitizeForSurface(text)}`);

/** PR の会話を覚える（ほかの用で読んだものを使い回す）。作り直した PR があれば、前の PR の会話は忘れる（prOf が古いほうを返さないように） */
function rememberTalk(state, issue, pr, comments) {
    const talks = talksOf(state);
    for (const [n, t] of talks) if (t.issue === issue && n !== pr) talks.delete(n);
    talks.set(pr, { issue, comments, plan: null, key: null });
}

/** 会話と版から、いまの回を決める。版を手元に取ってこられなければ投げる */
async function planFor(cfg, comments, points, head, deps) {
    const changes = {};
    for (const v of c.versionsNeeded(comments)) changes[v] = await (deps.changeBetween || changeBetween)(cfg.repoRoot, v, head);
    return c.planRound({ comments, points, changes });
}

/**
 * 覚えている会話から、答えの様子を出す。版と見る点が同じあいだは、計算し直さない。
 * @returns {Promise<object|null>} screen-check.js の checkView。分からなければ null（答えられるものとして出し、送るときに確かめる）
 */
async function refreshTalk({ cfg, state, log: say }, pr, sort, deps = {}) {
    const talk = talksOf(state).get(pr.number);
    if (!talk) return null;
    const head = pr.head || sort.head || sort.shot;
    const key = JSON.stringify([head, sort.points, sort.shot]);
    try {
        if (talk.key !== key) { talk.plan = await planFor(cfg, talk.comments, sort.points, head, deps); talk.key = key; }
    } catch (e) { say(`PR #${pr.number}: 画面の確認の版を比べられない: ${sanitizeForSurface(e.message || '')}`); return null; }
    return c.checkView(talk.plan, sort);
}

/** 撮った版から、いまの版までに変わった、見る点。撮り直しても同じ版が撮れなかったときは、くり返さない */
async function movedPoints({ cfg, state }, { pr, sort, from, head }, deps) {
    if (!shortVersion(head) || shortVersion(from) === shortVersion(head)) return [];
    if (from === sort.shot && mapOf(state, 'screenShoots').get(pr) === shortVersion(head)) return [];
    const points = sort.points.map((p, i) => ({ id: `R${i + 1}`, files: c.filesLine(p.files) }));
    return touchedPoints(points, await (deps.changeBetween || changeBetween)(cfg.repoRoot, from, head)).ids;
}

/**
 * 「認める」だったのに、見る点に関わる版になって、答え直しになった訳の文（#6214）。一時停止中は撮り直しが始まらないので、板だけが新しい版を読んで番が変わる。
 * 撮った版で「認める」になっていなかったもの（一度も答えていない・［気になる］の直しをもう一度見る番）は null。GitHub は読まない（覚えている会話と手元の git で見る）。
 * @param {object} ctx { cfg, state, log }
 * @param {number} issue
 * @param {string|null} head いまの版。null なら板の行の版
 * @param {object} deps I/O の差し替え
 * @returns {Promise<string|null>}
 */
async function reopenedText(ctx, issue, head, deps) {
    const { cfg, state } = ctx;
    const row = rowOf(state, issue);
    const sort = row && row.screenSort;
    const talk = sort && talksOf(state).get(sort.pr);
    const now = head || ((row && row.prs) || []).filter((p) => sort && p.number === sort.pr).map((p) => p.head)[0];
    if (!talk || !now || !sort.shot || shortVersion(now) === shortVersion(sort.shot)) return null;
    try {
        if ((await planFor(cfg, talk.comments, sort.points, sort.shot, deps)).state !== 'ok') return null;
        const ids = (await planFor(cfg, talk.comments, sort.points, now, deps)).points.filter((p) => !p.carriedFrom).map((p) => p.id);
        return ids.length ? `版が変わりました（${shortVersion(sort.shot)} → ${shortVersion(now)}）。${ids.join('・')} に関わるので、もう一度見てもらいます。` : null;
    } catch (e) { log(ctx, issue, `画面の確認の版を比べられない: ${e.message || ''}`); return null; }
}

/** 見る点に関わらない版でも、全部［よい］のあとと「AI が確かめる」PR なら、AI がその版を 1 回確かめる（D16・D34・D38）。同じ版では、くり返さない */
function needsLook(state, { pr, sort, head }) {
    return Boolean((sort.kind === 'ai' || (sort.check && sort.check.state === 'ok')) && shortVersion(head) && shortVersion(sort.shot) !== shortVersion(head) && mapOf(state, 'screenShoots').get(pr) !== shortVersion(head));
}

/** 画面を撮る段へ戻す。選んだ答えは、関わる点だけを戻し、言葉と印は残す（D13） */
async function startShoot(ctx, item, { pr, sort, head, ids, why }, deps) {
    const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
    const r = await release(item.issue, ctx, deps, { intents: SHOOT, itemId: item.itemId });
    if (!r.ok) throw new Error(r.error);
    mapOf(ctx.state, 'screenShoots').set(pr, shortVersion(head));
    const row = rowOf(ctx.state, item.issue);
    if (row) Object.assign(row, { aiStatus: 'Running DoD', hitl: false });
    const draft = draftOf(ctx.state, item.issue);
    if (draft && ids.length) { try { putDraft(ctx, item.issue, d.resetPoints(draft, ids, sort.shot)); } catch (e) { log(ctx, item.issue, `release draft not saved: ${e.message}`); } }
    log(ctx, item.issue, why || `PR #${pr} の版が ${shortVersion(head)} に変わり、${ids.length ? `${ids.join('・')} に関わる` : 'マージを頼む前にもう一度確かめる'}ので、画面を撮り直す`);
    if (ctx.afterRelease) ctx.afterRelease(item.issue);
}

/**
 * 板を読み直したあとに呼ぶ。人間の番で版が変わっていれば、関わる点があるとき（全部［よい］のあとと「AI が確かめる」PR なら、いつも）撮り直す。
 * CI が落ちた・ぶつかったものは、行を残したまま AI が直す（{@link watchFixes}）。版も CI もぶつかりも板に入っている（追加の読み取りは無い）。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease?, fixScreen? }
 * @param {object} [deps]
 */
async function watchScreens(ctx, deps = {}) {
    const { state } = ctx;
    // 直しの空き待ちの印は、巡回のたびに決め直す（コンフリクトが無くなったあとまで、重い枠を空けさせない）
    if (state.conflictWait) state.conflictWait.screen = false;
    if (!state.board || state.boardError || state.paused) return;
    const { inFlight } = require('./release-check-http'); // 読み込みが循環するので、ここで読む
    for (const item of state.board.items) {
        const s = item.screenSort;
        if (inFlight.has(item.issue)) continue; // 答えを送っている途中。送る口が、自分で版を確かめる
        if (item.status !== 'DoD' || !item.hitl || !s || s.kind === 'none' || !s.shot || (state.running && state.running.has(item.issue))) continue;
        const pr = (item.prs || []).find((p) => p.number === s.pr && p.state === 'OPEN');
        if (!pr || !pr.head) continue;
        try {
            const ids = s.kind === 'ai' ? [] : await movedPoints(ctx, { pr: s.pr, sort: s, from: s.shot, head: pr.head }, deps);
            if (ids.length || needsLook(state, { pr: s.pr, sort: s, head: pr.head })) await startShoot(ctx, item, { pr: s.pr, sort: s, head: pr.head, ids }, deps);
        } catch (e) { log(ctx, item.issue, `画面の版の見張り: ${e.message || ''}`); }
    }
    watchFixes(ctx, inFlight);
}

/**
 * CI の失敗・develop とのぶつかりを直し始める（C2・#6175）。相手は care の付いた行で、行が「確かめる」のものだけ
 * （質問の答え待ち・答えたあと 🙋 が残った行・閉じた PR では始めない）。
 */
function watchFixes(ctx, inFlight) {
    const { state } = ctx;
    const questions = (state.answerStore ? state.answerStore.list() : []).filter((q) => q && q.status !== 'answered').map((q) => q.issue);
    for (const item of state.board.items) {
        if (!item.care || !item.hitl || inFlight.has(item.issue)) continue;
        const a = humanAction(item, { questions });
        if (a && a.kind === 'check' && !a.reminder && !a.prClosed) startFix(ctx, item);
    }
}

/** 小さな PR の番号。板の行・daemon の覚え・書きかけの順に探す（閉じたあとの古い画面からも届くため） */
function prOf(state, issue) {
    const row = rowOf(state, issue);
    const s = row && row.screenSort;
    const talk = [...talksOf(state)].find(([, t]) => t.issue === issue);
    return (s && s.pr) || (talk && talk[0]) || (draftOf(state, issue) || {}).pr || null;
}
/** 小さな PR の確認の画面を持つ Issue か。EPIC・子・いままでどおりの PR は外す */
const isSmall = (state, issue) => { const row = rowOf(state, issue); return !(row && (row.kind === 'EPIC' || row.tracker)) && prOf(state, issue) != null; };

/** もう届いている答えと、同じものか */
const sameResults = (a, b) => {
    const shape = (r) => JSON.stringify([(r.results || []).map((x) => [x.id, x.verdict, x.note || '', x.marks || []]), r.comment || '']);
    return shape(a) === shape(b);
};

/**
 * 答えを 1 回受ける。形は EPIC と同じ（`{issue, round, seen}` か `{issue, round, resume:true}`）。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {object} body
 * @param {object} deps I/O の差し替え
 * @returns {Promise<{status:number, body:object}>}
 */
async function screenReviewOnce(ctx, body, deps = {}) {
    // release-review-http.js・screen-view-http.js が、この部品を読み込むので、ここで読む
    const http = require('./release-check-http');
    const { screenData } = require('./screen-view-http');
    const { lostMarks } = require('./release-review-http');
    const { cfg, state } = ctx;
    const { issue, round } = body || {};
    if (!Number.isInteger(issue) || !Number.isInteger(round) || round < 1 || !(body.seen || body.resume === true)) return { status: 400, body: { error: 'issue, round and seen (or resume) required' } };
    const io = { ...http.defaultIo(), ...deps };
    let turn = turnFor(state, issue);
    const refuse = (code, message, more) => { log(ctx, issue, `screen review refused (${code})`); return { status: 409, body: { error: `refused: ${code}`, code, issue, notNow: true, message, turn, ...more } }; };
    const broken = (e, message) => { const error = sanitizeForSurface(e.message); log(ctx, issue, `screen review failed: ${error}`); return { status: 502, body: { error, issue, message, turn } }; };
    const shut = () => refuse(turn.code, `送りませんでした。${turn.note}書いたものは残っています。`);
    const pr = prOf(state, issue);
    if (!turn.open) return shut();
    if (http.inFlight.has(issue)) return refuse('in-flight', 'いま送っています。終わるまで待ってください。');
    http.inFlight.add(issue);
    try {
        let comments; let meta; let pull;
        try {
            const token = await io.readToken();
            [comments, meta, pull] = await Promise.all([io.listIssueComments(cfg.repo, pr, token), io.getIssueMeta(cfg.repo, issue, token), io.getPrInfo(cfg.repo, pr, token)]);
        } catch (e) { return broken(e, 'いま GitHub を読めないので、送りませんでした。書いたものは残っています。少し待ってから、もう一度押してください。'); }
        const over = overTurn(pull, meta, pr);
        if (over) { turn = { ...over, boardAt: (state.board && state.board.updatedAt) || 0 }; return shut(); }
        turn = turnFor(state, issue);
        const item = rowOf(state, issue);
        const sort = item && item.screenSort;
        if (!turn.open || !sort) return shut();
        rememberTalk(state, issue, pr, comments);
        const last = humanReviewsOf(comments).filter((x) => x.round === round).pop();
        let n = last ? { ...last.review } : null;
        const head = pull.headSha;
        let plan;
        try { plan = await planFor(cfg, comments, sort.points, head, deps); } catch (e) { return broken(e, 'いまの版を確かめられないので、送りませんでした。書いたものは残っています。少し待ってから、もう一度押してください。'); }
        if (n) {
            // 答えたときの回の見る点（コメントに残したもの）で、同じ形にそろえてから比べる
            const then = screenData(ctx, item, sort, comments, { ...plan, round, state: 'sent' });
            const own = body.seen && normalizeReleaseReviewBody({ issue, round, ...d.answersToSend(d.visibleAnswers({ round, ...body.seen }, then), then) });
            if (plan.state !== 'sent' || (!body.resume && !(own.ok && sameResults(n, own)))) {
                return refuse('already-answered', 'この回の答えは、先に届いたものを使います。いま書いたものは送っていません（残っています）。開き直すと、いまの様子が見られます。');
            }
        } else {
            if (!(meta.labels || []).includes(HITL_LABEL)) {
                turn = { ...answerTurn({ ...item, hitl: false }, {}), boardAt: (state.board && state.board.updatedAt) || 0 };
                return refuse('ai-turn', '送りませんでした。GitHub で 🙋 がもう外れていて、AI の番になっています。書いたものは残っています。');
            }
            if (!body.seen || plan.round !== round || plan.state !== 'open') return refuse('stale-round', '見る点が新しくなっています。送りませんでした。開き直して、いまの点に答えてください。書いたものは残っています。');
            // 前の版を見て送ったもの（D23）。撮った版からも変わっていれば、撮り直す
            let moved; let stale;
            const to = shortVersion(head);
            const seen = shortVersion(body.seen.version);
            try {
                moved = await movedPoints(ctx, { pr, sort, from: sort.shot, head }, deps);
                // AI がコンフリクトを解消している途中の版。いま撮る段へ移すと、終わった worker が AI Status を戻してしまう（終わると watchScreens が引き取る）
                if (moved.length && state.running && state.running.has(issue)) return refuse('version-changed', `送りませんでした。版が変わりました（${seen && seen !== to ? seen : shortVersion(sort.shot)} → ${to}）。AI がコンフリクトを解消しているところです。終わるまで待ってください。書いたものは残っています。`);
                stale = await movedPoints(ctx, { pr, sort, from: shortVersion(body.seen.version) || sort.shot, head }, deps);
                if (moved.length) await startShoot(ctx, item, { pr, sort, head, ids: moved }, deps);
            } catch (e) { return broken(e, '版が変わっていますが、画面を撮り直す段へ進められませんでした。書いたものは残っています。少し待ってから、もう一度押してください。'); }
            if (moved.length || stale.length) {
                const change = { from: shortVersion(body.seen.version) || sort.shot, to: shortVersion(head), points: moved.length ? moved : stale };
                turn = turnFor(state, issue);
                const text = changeText(change, { sent: false });
                return refuse('version-changed', `送りませんでした。${text}${moved.length ? 'AI が画面を撮り直します。' : ''}書いた言葉は残っています。`, { change: { ...change, text }, reload: true });
            }
            const data = screenData(ctx, item, sort, comments, plan);
            openDraft(ctx, issue, data, { answered: false, review: null });
            const now = d.visibleAnswers(draftOf(state, issue), data);
            if (!d.sameAnswers(body.seen, now, data)) return refuse('draft-changed', '別の画面で書きかえられていたので、送りませんでした。いまの中身に直しました。確かめてから、もう一度送ってください。', { answers: now });
            const lack = d.lacking(now, data);
            const why = d.lackingText(lack) || d.tooLongText(now);
            if (why) return refuse('incomplete', `送りませんでした。${why}`, { lacking: lack });
            n = normalizeReleaseReviewBody({ issue, round, ...d.answersToSend(now, data), source: 'monitor', version: shortVersion(head) || undefined });
            if (!n.ok) return { status: 400, body: { error: n.error, issue } };
            const lost = lostMarks(ctx, issue, n.results);
            if (lost.length) return refuse('unknown-picture', `送りませんでした。${lost.join('・')} は、絵が置き場にありません（撮り直したときなど）。その印を取り消すか、いまの絵に付け直してください。`);
            const text = `${renderReleaseReviewComment({ round, results: n.results, comment: n.comment, login: cfg.assignee || null, decisions: [], source: n.source, version: n.version })}\n\n${c.checkSection(plan)}`;
            try { await io.postIssueComment(cfg.repo, pr, text, await io.botToken()); } catch (e) { return broken(e, '答えを GitHub に書けませんでした。書いたものは残っています。もう一度押してください。'); }
            const bot = getAutopilotBot();
            rememberTalk(state, issue, pr, [...comments, { id: null, body: text, user: { login: bot.login, type: 'Bot', ...(bot.id != null ? { id: bot.id } : {}) }, createdAt: new Date((ctx.now || Date.now)()).toISOString() }]);
        }
        const ng = n.results.filter((x) => x.verdict === 'ng').length;
        const all = !ng && !String(n.comment || '').trim();
        if (!all) {
            const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
            const r = await release(issue, ctx, { ...deps, getIssueLabels: async () => meta.labels || [] }, { intents: [], itemId: item.itemId });
            if (!r.ok) return broken(new Error(r.error), '答えは PR に書きました。AI に渡すところで失敗しました。もう一度押すと、続きから送ります（二重には書きません）。');
            const row = rowOf(state, issue);
            if (row) row.hitl = false;
        } else item.screenSort = { ...sort, check: await refreshTalk(ctx, (item.prs || []).find((p) => p.number === pr) || { number: pr, head }, sort, deps) };
        const draft = draftOf(state, issue);
        if (draft) { try { putDraft(ctx, issue, d.dropSent(draft, n)); } catch (e) { log(ctx, issue, `release draft not saved: ${e.message}`); } }
        log(ctx, issue, `PR #${pr} の画面の確認 ${round} 回目（気になる ${ng}）${all ? '' : ' -> 🙋 released'}`);
        turn = turnFor(state, issue);
        if (!all && ctx.afterRelease) ctx.afterRelease(issue);
        return { status: 200, body: { ok: true, issue, round, action: last ? 'skip' : 'post', ng, allOk: all, turn } };
    } finally { http.inFlight.delete(issue); }
}

/** マージ・閉じたと、GitHub を読んで分かったときの番。まだ開いていれば null */
function overTurn(pull, meta, pr) {
    if (pull && pull.merged) return answerTurn(null, { finished: {} });
    if (meta && meta.state === 'CLOSED') return answerTurn(null, {});
    return pull && pull.closed ? answerTurn({ kind: 'Issue', status: 'DoD', hitl: true, prs: [{ number: pr, state: 'CLOSED' }] }, {}) : null;
}

/**
 * マージに気づいたときに呼ぶ。AI に届いたまま直っていない言葉を、1 つの新しい Issue にする（D19）。済んだことは PR の目印に残す。
 * マージせずに閉じた PR・EPIC・EPIC の子では、何もしない。
 * @param {object} ctx { cfg, state, log, enrollFollowUps }
 * @param {object} item tick か run の item
 * @param {object} [deps] `pr` は分かっている PR の番号（run が持っているもの）。無ければ板の行の、いちばん新しい開いている・マージ済みの PR
 * @returns {Promise<string|null>} 失敗した訳（次の tick でやり直す）。null なら先へ進んでよい
 */
async function keepWords(ctx, item, deps = {}) {
    const { cfg, state } = ctx;
    const { issue } = item;
    if (item.kind === 'EPIC' || item.kind === 'Task' || item.tracker) return null;
    const row = rowOf(state, issue);
    const pr = deps.pr || Math.max(0, ...((row || item).prs || []).filter((p) => p.base === 'develop' && p.state !== 'CLOSED').map((p) => p.number)) || prOf(state, issue);
    // 起動した直後は、板がまだ無い（か、PR の様子を読めていない）ので PR が分からない。閉じてしまうと、もう見直さない
    if (!pr) return state.boardBooting && (!state.board || state.boardError) ? '板をまだ読んでいない' : null;
    const tries = mapOf(state, 'screenKeepTries');
    const made = mapOf(state, 'screenKept');
    const io = { ...project, ...deps };
    let answered = humanReviewsOf((talksOf(state).get(pr) || {}).comments || []).length > 0;
    try {
        const token = await io.readToken();
        const comments = await io.listIssueComments(cfg.repo, pr, token);
        answered = humanReviewsOf(comments).length > 0;
        // 見ないままマージされたら、本番待ちの行に印を付ける（D18）。マージしたものだけが「済み」に載るので、ここでは確かめない
        const unseen = !answered && (latestSort(comments) || {}).kind === 'human';
        if (unseen) mapOf(state, 'screenUnseen').set(issue, pr); else mapOf(state, 'screenUnseen').delete(issue);
        // 答えの無い PR（画面の確認をしていないもの・EPIC の子）は、ここで終わる
        if (!answered || comments.some((x) => isAutopilotMarkerComment(x) && String(x.body || '').startsWith(LEFT_HEAD))) return null;
        const pull = await io.getPrInfo(cfg.repo, pr, token);
        if (!pull.merged) return null;
        const left = c.wordsLeft(comments, Date.parse(pull.mergedAt || '') || null);
        if (left.length) {
            const text = left.map((x) => `${x.title ? `「${x.title}」: ` : 'ほかに気づいたこと: '}${x.text}`).join('\n');
            const n = made.get(pr) || await io.createIssue(cfg.repo, c.wordsIssue({ issue, pr, title: (row || item).title, text, why: 'AI が直す前に develop へマージされたので、残しました。' }), await io.botToken());
            made.set(pr, n);
            await (deps.enrollFollowUps || ctx.enrollFollowUps)({ issue, phase: 'address-review', followUps: [{ number: n, mode: 'autopilot' }] });
            await io.postIssueComment(cfg.repo, pr, `${LEFT_HEAD}issue=${n} -->\n📌 直している途中でマージされたので、残った気になる所（${left.map((x) => ({ C: '気づき', N: 'まだ出さない理由' }[x.id] || x.id)).join('・')}）を #${n} に移しました。`, await io.botToken());
            log(ctx, issue, `PR #${pr} が直しの途中でマージされたので、残った言葉を #${n} にした`);
        }
    } catch (e) {
        tries.set(pr, (tries.get(pr) || 0) + 1);
        log(ctx, issue, `残った言葉を Issue にできない（${tries.get(pr)}/${KEEP_TRIES}）: ${e.message || ''}`);
        if (tries.get(pr) < KEEP_TRIES) return '残った言葉を Issue にできない';
        // あきらめて閉じる。黙って失わないよう、PR に残す（EPIC の keepLeft と同じ）
        if (answered) {
            try { await io.postIssueComment(cfg.repo, pr, '⚠️ 直している途中でマージされましたが、残った気になる所を、新しい Issue にできませんでした。この PR の、いちばん新しい確認の答えの［気になる］と気づきを見て、要るものを Issue にしてください。', await io.botToken()); } catch (err) { log(ctx, issue, `残った言葉の知らせを書けない: ${err.message}`); }
        }
    }
    tries.delete(pr);
    return null;
}

/** run の終わりに呼ぶ {@link keepWords}。このあと Issue を Close にすると次の tick では見直さないので、失敗したらその場でやり直す */
async function keepWordsNow(ctx, item, deps = {}) {
    while (await keepWords(ctx, item, deps)) await (deps.sleep || sleep)(KEEP_WAIT_MS);
}

/**
 * 終わったあとの画面に残った書きかけを、新しい Issue にする（D42）。
 * @param {object} ctx { cfg, state, log, enrollFollowUps }
 * @param {{issue:number, words:string}} body
 * @param {object} [deps]
 * @returns {Promise<{status:number, body:object}>}
 */
async function newIssueOnce(ctx, body, deps = {}) {
    const http = require('./release-check-http');
    const { cfg, state } = ctx;
    const { issue } = body || {};
    const words = body && typeof body.words === 'string' ? body.words.trim() : '';
    if (!Number.isInteger(issue) || issue < 1 || !words) return { status: 400, body: { error: 'issue and words required', message: '言葉がありません。' } };
    if (words.length > MAX_WORDS) return { status: 400, body: { error: 'words too long', message: '言葉が長すぎます。短くしてください。' } };
    const pr = prOf(state, issue);
    if (!pr) return { status: 404, body: { error: 'not a small PR', issue, message: '元の PR が分からないので、作れませんでした。写して、新しい Issue に書いてください。' } };
    const io = { ...project, ...deps };
    if (http.inFlight.has(issue)) return { status: 409, body: { error: 'in flight', issue, notNow: true, message: 'いま作っています。終わるまで待ってください。' } };
    http.inFlight.add(issue);
    try {
        const token = await io.readToken();
        if (!['waiting', 'done', 'closed'].includes(turnFor(state, issue).key)) {
            // 板は数分古いことがある。断った画面から、そのまま押せるように、GitHub で確かめる
            const [pull, meta] = await Promise.all([io.getPrInfo(cfg.repo, pr, token), io.getIssueMeta(cfg.repo, issue, token)]);
            if (!overTurn(pull, meta, pr)) return { status: 409, body: { error: 'still open', issue, notNow: true, message: 'まだ終わっていません。画面を開き直して、答えを送ってください。' } };
        }
        const made = mapOf(state, 'screenIssues');
        const key = `${issue}\n${words}`;
        let n = (made.get(key) || {}).n;
        if (!n) {
            n = await io.createIssue(cfg.repo, c.wordsIssue({ issue, pr, title: (rowOf(state, issue) || {}).title || (((state.finished && state.finished.items) || {})[issue] || {}).title,
                text: words, why: 'PR が終わったあとに書いたので、その PR には届いていません。' }), await io.botToken());
            made.set(key, { n });
        }
        if (!made.get(key).done) {
            await (deps.enrollFollowUps || ctx.enrollFollowUps)({ issue, phase: 'address-review', followUps: [{ number: n, mode: 'autopilot' }] });
            made.set(key, { n, done: true });
            try { putDraft(ctx, issue, null); } catch (e) { log(ctx, issue, `release draft not saved: ${e.message}`); }
            log(ctx, issue, `終わったあとの書きかけを #${n} にした`);
        }
        return { status: 200, body: { ok: true, issue, number: n, url: `https://github.com/${cfg.repo}/issues/${n}` } };
    } catch (e) {
        const error = sanitizeForSurface(e.message);
        log(ctx, issue, `新しい Issue を作れない: ${error}`);
        return { status: 502, body: { error, issue, message: '新しい Issue を作れませんでした。書いたものは残っています。少し待ってから、もう一度押してください。' } };
    } finally { http.inFlight.delete(issue); }
}

module.exports = { talksOf, rememberTalk, planFor, refreshTalk, movedPoints, reopenedText, needsLook, startShoot, watchScreens, prOf, isSmall, overTurn, screenReviewOnce, keepWords, keepWordsNow, newIssueOnce };
