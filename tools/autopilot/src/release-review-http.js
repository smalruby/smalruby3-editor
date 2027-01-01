'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-review-http.js — 人間が送った確認の答えを受ける口 `POST /release-check/review`（#6076・#2430）。
 *
 * モニターの中の確認の画面（`{issue, round, seen}`）と、予備の「確認の結果を書く」（`{issue, round, results, …}`）が同じ道を通る。
 * 順番は、いまの番の確かめ → GitHub の読み直し → 答えをコメントに書く → 書きかけを消す → 🙋 を外す。途中で失敗しても、
 * 同じ回の答えは二重に書かず、押し直せば続きから進む。先に届いた答えを使い、違う答えをあとから重ねない。
 */
const { releaseCheckView, normalizeReleaseReviewBody, planReleaseReviewPost, renderReleaseReviewComment, parseReleaseReview, isHumanReleaseRound } = require('./release-check');
const { sanitizeForSurface, HITL_LABEL } = require('./phases');
const { draftReleasePageData } = require('./release-page');
const { askedItemCount } = require('./release-timing');
const { takeFreshTurn } = require('./epic-turn-http');
const { talkTurn, answerTurn } = require('./release-turn');
const { turnFor, openDraft, draftOf, putDraft } = require('./release-draft-io');
const d = require('./release-draft');
const { unknownMarks } = require('./release-marks');
const { shotsRoot, listShots } = require('./release-shots-io');
const http = require('./release-check-http');

/** この回の、もう Issue にある答え（無ければ null） */
function reviewOf(comments, round) {
    const plan = planReleaseReviewPost(comments, round);
    if (plan.action !== 'skip') return null;
    const c = comments.find((x) => x.id === plan.existingId);
    return (c && parseReleaseReview(c.body)) || { round, results: [], comment: '' };
}

/** 同じ答えか（押し直し）。出ていた決定待ちの一覧は札にだけ使うので比べない */
function sameReview(a, b) {
    const shape = (r) => JSON.stringify([(r.results || []).map((x) => [x.id, x.verdict, x.note || '', x.marks || [], Boolean(x.unverified), Boolean(x.resolved), x.aspects || null]),
        (r.decisions || []).map((x) => [x.id, x.choice, x.alternative || '', x.note || '']), r.comment || '']);
    return shape(a) === shape(b);
}

/** 置き場に無い絵に付いた印（AI が絵をたどれないので、送る前に断る）。「R2 の印 1」の形で返す */
function lostMarks(ctx, issue, results) {
    if (!results.some((r) => r.marks)) return [];
    const records = listShots(shotsRoot(ctx.cfg.repoRoot, ctx.env), issue);
    return results.flatMap((r) => unknownMarks(r.marks, records).map((m) => `${r.id} の印 ${m.n}`));
}

/** topic → develop の PR の番号（無ければ null） */
function topicPrOf(item) {
    return ((item.prs || []).find((p) => p && p.state === 'OPEN') || {}).number || (item.releaseMerge && item.releaseMerge.pr) || null;
}

/** 画面からの送り方（`seen` は画面に見えていた答え、`resume` は続きだけ）を確かめる */
function screenRequest(b) {
    return Number.isInteger(b.issue) && b.issue > 0 && Number.isInteger(b.round) && b.round > 0 ? { ok: true, issue: b.issue, round: b.round } : { ok: false, error: 'issue and round (positive integers) required' };
}

/**
 * 1 回の送信を受ける。🙋 待ちの Release Check のトラッカーで、round がいまの観点と同じときだけ受ける。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease() }
 * @param {object} body
 * @param {object} [deps] I/O の差し替え（releaseHumanGate も）
 * @returns {Promise<{status:number, body:object}>} 断るときは code・message（人間向け）・turn（いまの番）を返す
 */
async function releaseReviewOnce(ctx, body, deps = {}) {
    const screen = Boolean(body && typeof body === 'object' && (body.seen || body.resume === true));
    const req = screen ? screenRequest(body) : normalizeReleaseReviewBody(body);
    if (!req.ok) return { status: 400, body: { error: req.error } };
    const { cfg, state, log } = ctx;
    const { issue, round } = req;
    const io = { ...http.defaultIo(), ...deps };
    const onBoard = () => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue);
    let item = onBoard();
    let turn = turnFor(state, issue);
    if (!item && turn.key === 'closed') return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue } };
    const refuse = (code, message, more) => {
        log(`#${issue}: release review refused (${code})`);
        return { status: 409, body: { error: `refused: ${code}`, code, issue, notNow: true, message, turn, ...more } };
    };
    const shut = () => refuse(turn.code, `送りませんでした。${turn.note}書いたものは残っています。`);
    const broken = (e, message) => {
        const error = sanitizeForSurface(e.message);
        log(`#${issue}: release review failed: ${error}`);
        return { status: 502, body: { error, issue, message, turn } };
    };
    if (!turn.open) return shut();
    if (http.inFlight.has(issue)) return refuse('in-flight', 'いま送っています。終わるまで待ってください。');
    http.inFlight.add(issue);
    try {
        let comments; let meta; let pr;
        try {
            const token = await io.readToken();
            const n = topicPrOf(item);
            [comments, meta, pr] = await Promise.all([io.listIssueComments(cfg.repo, issue, token), io.getIssueMeta(cfg.repo, issue, token), n ? io.getPrInfo(cfg.repo, n, token) : null]);
        } catch (e) { return broken(e, 'いま GitHub を読めないので、送りませんでした。書いたものは残っています。少し待ってから、もう一度押してください。'); }
        const view = releaseCheckView(comments);
        if (!view.check || view.check.round !== round) return refuse('stale-round', '観点が新しくなっています。送りませんでした。開き直して、いまの観点に答えてください。書いたものは残っています。');
        if (pr && pr.merged) { turn = answerTurn(null, { finished: {} }); return shut(); }
        if (meta.state === 'CLOSED') { turn = answerTurn(null, {}); return shut(); }
        // 読んでいるあいだに板が読み直されていることがあるので、いまの板の行に印を映す
        item = onBoard();
        if (!item) { turn = turnFor(state, issue); return shut(); }
        // 板は数分古いことがある。押したあとに読み直した印で、もう一度番を決める（D1・D44）
        takeFreshTurn(ctx, item, comments);
        turn = turnFor(state, issue);
        if (!turn.open) return shut();
        const human = isHumanReleaseRound(round, view.aiEndRound, view.aiStartRound);
        const before = reviewOf(comments, round);
        // 答えを書いたあと 🙋 を外す途中で落ちた回は、片方だけ外れていることがある。続きは進める
        if (!before && !(meta.labels || []).includes(HITL_LABEL)) {
            turn = answerTurn({ ...item, hitl: false }, {});
            return refuse('not-release-check', '送りませんでした。GitHub で 🙋 がもう外れていて、AI の番になっています。書いたものは残っています。');
        }
        const talk = talkTurn(turn, { human, reviewed: Boolean(before) });
        const first = () => {
            turn = talk;
            return refuse('already-answered', 'この回の答えは、先に届いたものを使います。いま書いたものは送っていません（残っています）。'
                + (screen ? '' : '作業机の行の ⋯ の「確認の画面を開く」で、') + '［続きを送る］を押すと、届いている答えで AI が動きます。');
        };
        let n = req; let data = null;
        if (screen) {
            // AI の回でも、答えがもう届いていれば続きは進める（画面に［続きを送る］が出ている・talkTurn）
            if (!human && !before) { turn = talk; return shut(); }
            data = draftReleasePageData({ epic: issue, title: item.title || '', repo: cfg.repo, comments, prNumber: topicPrOf(item) });
            if (before) {
                // 書いたときと同じ形にそろえてから比べる（前後の空白だけの違いを、別の答えと見ない）
                if (!body.resume && !sameReview(before, normalizeReleaseReviewBody({ issue, round, ...d.answersToSend(d.visibleAnswers({ round, ...body.seen }, data), data) }))) return first();
                n = before;
            } else {
                if (!body.seen) return refuse('no-answer', 'この回の答えが、まだ届いていません。開き直して、答えを送ってください。');
                const draft = openDraft(ctx, issue, data, { answered: false, review: null });
                const now = d.visibleAnswers(draft, data);
                if (!d.sameAnswers(body.seen, now, data)) return refuse('draft-changed', '別の画面で書きかえられていたので、送りませんでした。いまの中身に直しました。確かめてから、もう一度送ってください。', { answers: now });
                const lack = d.lacking(now, data);
                const why = d.lackingText(lack) || d.tooLongText(now);
                if (why) return refuse('incomplete', `送りませんでした。${why}`, { lacking: lack });
                n = normalizeReleaseReviewBody({ issue, round, ...d.answersToSend(now, data), source: 'monitor' });
                if (!n.ok) return { status: 400, body: { error: n.error, issue } };
            }
        } else if (before) {
            if (!sameReview(before, n)) return first();
        } else if (human && n.source !== 'ai') {
            const missing = d.missingPoints(view.check.points, n.results.map((r) => r.id));
            if (missing.length) return refuse('incomplete', `送りませんでした。${missing.join('・')} に、まだ答えていません。`, { lacking: { points: missing, words: [], decisions: [] } });
        }
        const draft = draftOf(state, issue);
        if (!before) {
            const lost = lostMarks(ctx, issue, n.results);
            if (lost.length) return refuse('unknown-picture', `送りませんでした。${lost.join('・')} は、絵が置き場にありません（撮り直したときなど）。その印を取り消すか、いまの絵に付け直してください。`);
            try {
                await io.postIssueComment(cfg.repo, issue, renderReleaseReviewComment({
                    round, results: n.results, comment: n.comment, login: cfg.assignee || null, decisions: n.decisions, source: n.source, shownDecisions: n.shownDecisions,
                }), await io.botToken());
            } catch (e) { return broken(e, '答えを GitHub に書けませんでした。書いたものは残っています。もう一度押してください。'); }
            const at = (ctx.now || Date.now)();
            http.recordReleaseDrafts(ctx, { issue, round, view, n, ai: false }, deps);
            http.recordReleaseTiming(ctx, { issue, round, view, n, ai: false, comments, answer: data && draft ? { submittedAt: at, timing: { items: askedItemCount(data), events: [...draft.events, { type: 'submit', at }] } } : undefined }, deps);
        }
        if (draft && draft.round === round) {
            try { putDraft(ctx, issue, d.dropSent(draft, n)); } catch (e) { log(`#${issue}: release draft not saved: ${e.message}`); }
        }
        const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
        const r = await release(issue, ctx, { ...deps, getIssueLabels: async () => meta.labels || [] }, { intents: [], itemId: item.itemId });
        if (!r.ok) {
            turn = talkTurn(turn, { human, reviewed: true });
            return broken(new Error(r.error), '答えは Issue に書きました。AI に渡すところで失敗しました。もう一度押すと、続きから送ります（二重には書きません）。');
        }
        const ng = n.results.filter((x) => x.verdict === 'ng').length;
        const action = before ? 'skip' : 'post';
        http.setReleaseHandover(state, issue, { at: (ctx.now || Date.now)(), read: 'done' }, log);
        log(`#${issue}: release review round ${round} (${action}, NG ${ng}) -> 🙋 released`);
        turn = turnFor(state, issue);
        if (ctx.afterRelease) ctx.afterRelease(issue);
        return { status: 200, body: { ok: true, issue, round, action, ng, turn } };
    } finally {
        http.inFlight.delete(issue);
    }
}

module.exports = { releaseReviewOnce, reviewOf, topicPrOf };
