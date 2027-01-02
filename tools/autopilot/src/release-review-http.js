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
const { talkTurn, answerTurn, githubTurn } = require('./release-turn');
const { turnFor, openDraft, draftOf, putDraft } = require('./release-draft-io');
const d = require('./release-draft');
const { unknownMarks } = require('./release-marks');
const { shotsRoot, listShots } = require('./release-shots-io');
const { sameVersion, shortVersion, changeText, topicPrOf } = require('./release-version');
const { versionOf, putVersion, settleVersion, startRecheck } = require('./release-version-io');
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

/** 画面からの送り方（`seen` は画面に見えていた答え、`resume` は続きだけ）を確かめる */
function screenRequest(b) {
    return Number.isInteger(b.issue) && b.issue > 0 && Number.isInteger(b.round) && b.round > 0 ? { ok: true, issue: b.issue, round: b.round } : { ok: false, error: 'issue and round (positive integers) required' };
}

/** 自動の送り直しで届いた、時間のたった答え。回・番・版が合うと分かってから断り、送ってよいかを画面で聞く（#6129・D22・D25） */
const LATE = { code: 'late', message: '時間がたった答えなので、まだ送っていません。よければ、もう一度押してください。' };

/**
 * 1 回の送信を受ける。画面が付けた番号（`id`）を覚え、返事だけが戻らずに送り直した答えは、もう届いていると返す（#6129・D26）。
 * 中身は {@link receive}。
 */
async function releaseReviewOnce(ctx, body, deps = {}) {
    const store = ctx.state.answerStore;
    const b = body && typeof body === 'object' ? body : {};
    const id = store && typeof b.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(b.id) ? b.id : null;
    if (id && store.delivered(b.issue, id)) return { status: 200, body: { ok: true, delivered: true, issue: b.issue, round: b.round, turn: turnFor(ctx.state, b.issue) } };
    const r = await receive(ctx, body, deps);
    // 質問の回と取りちがえないように、名前を付けて覚える
    if (id && r.status === 200 && r.body.ok) store.markDelivered(b.issue, `look:${b.round}`, id);
    return r;
}

/**
 * 1 回の送信を受ける。🙋 待ちの Release Check のトラッカーで、round がいまの観点と同じときだけ受ける。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease() }
 * @param {object} body
 * @param {object} [deps] I/O の差し替え（releaseHumanGate も）
 * @returns {Promise<{status:number, body:object}>} 断るときは code・message（人間向け）・turn（いまの番）を返す
 */
async function receive(ctx, body, deps = {}) {
    // 全部［よい］のあとの［まだ出さない］（#6080）
    // EPIC を作らない小さな PR は、会話が PR にある（#6119・#6120）
    const small = Boolean(body && Number.isInteger(body.issue) && require('./screen-check-io').isSmall(ctx.state, body.issue));
    if (body && body.notYet) return small ? require('./screen-approve-io').screenNotYet(ctx, body, deps) : require('./release-approve-io').notYetOnce(ctx, body, deps);
    if (small) return require('./screen-check-io').screenReviewOnce(ctx, body, deps);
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
            const { number: n } = topicPrOf(item) || {};
            [comments, meta, pr] = await Promise.all([io.listIssueComments(cfg.repo, issue, token), io.getIssueMeta(cfg.repo, issue, token), n ? io.getPrInfo(cfg.repo, n, token) : null]);
        } catch (e) { return broken(e, 'いま GitHub を読めないので、送りませんでした。書いたものは残っています。少し待ってから、もう一度押してください。'); }
        const view = releaseCheckView(comments);
        if (!view.check || view.check.round !== round) return refuse('stale-round', '観点が新しくなっています。送りませんでした。開き直して、いまの観点に答えてください。書いたものは残っています。');
        if (pr && pr.merged) { turn = answerTurn(null, { finished: {} }); return shut(); }
        const seenOnGithub = (hitl) => githubTurn(turn, onBoard(), { closed: meta.state === 'CLOSED', hitl, boardAt: (state.board && state.board.updatedAt) || 0 });
        if (meta.state === 'CLOSED') { turn = seenOnGithub(true); return shut(); }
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
            turn = seenOnGithub(false);
            return refuse('not-release-check', '送りませんでした。GitHub で 🙋 がもう外れていて、AI の番になっています。書いたものは残っています。');
        }
        const talk = talkTurn(turn, { human, reviewed: Boolean(before) });
        const first = () => {
            turn = talk;
            return refuse('already-answered', 'この回の答えは、先に届いたものを使います。いま書いたものは送っていません（残っています）。'
                + (screen ? '' : '作業机の行の ⋯ の「確認の画面を開く」で、') + '［続きを送る］を押すと、届いている答えで AI が動きます。');
        };
        // 送る直前に版が変わっていたら、送らずに知らせ、関わる観点だけを見直してもらう（B5）
        const moved = async (points, seen) => {
            const head = pr && pr.headSha;
            if (!shortVersion(head)) return null;
            // 覚えが無い（置き場を失った）ときは、画面が見ていた版から数える
            if (!versionOf(state, issue) && shortVersion(seen)) putVersion(ctx, issue, { round, version: seen });
            const fresh = await settleVersion(ctx, { issue, round, points, head }, deps);
            const rec = versionOf(state, issue);
            const closing = Boolean(rec.recheck);
            if (!closing && !fresh && (!shortVersion(seen) || sameVersion(seen, head))) return null;
            if (closing) await startRecheck(ctx, issue, comments, { ...deps, getIssueLabels: async () => meta.labels || [] });
            turn = turnFor(state, issue);
            const note = rec.note || { from: shortVersion(seen) || shortVersion(head), to: shortVersion(head), points: [] };
            const text = changeText(note, { sent: points.some((p) => p.before && note.points.includes(p.id)) });
            const next = closing ? 'AI が確かめて、画面を撮り直します。済むまで、答える所は閉じています。' : screen ? '確かめてから、もう一度送ってください。' : '開き直して、いまの画面を見てから答えてください。';
            return { message: `送りませんでした。${text}${next}`, version: shortVersion(head), change: { ...note, text } };
        };
        let n = req; let data = null;
        if (screen) {
            // AI の回でも、答えがもう届いていれば続きは進める（画面に［続きを送る］が出ている・talkTurn）
            if (!human && !before) { turn = talk; return shut(); }
            data = draftReleasePageData({ epic: issue, title: item.title || '', repo: cfg.repo, comments, prNumber: (topicPrOf(item) || {}).number || null });
            if (before) {
                // 引き継いだ観点は、ページの答えにだけ入っていることがある。この回に答えたものではないので比べない
                const own = { ...before, results: before.results.filter((r) => !data.points.some((p) => p.id === r.id && Number.isInteger(p.carriedFrom))) };
                // 書いたときと同じ形にそろえてから比べる（前後の空白だけの違いを、別の答えと見ない）
                if (!body.resume && !sameReview(own, normalizeReleaseReviewBody({ issue, round, ...d.answersToSend(d.visibleAnswers({ round, ...body.seen }, data), data) }))) return first();
                n = before;
            } else {
                if (!body.seen) return refuse('no-answer', 'この回の答えが、まだ届いていません。開き直して、答えを送ってください。');
                openDraft(ctx, issue, data, { answered: false, review: null });
                let change;
                try { change = await moved(data.points, body.seen.version); } catch (e) { return broken(e, 'いまの版を確かめられないので、送りませんでした。書いたものは残っています。少し待ってから、もう一度押してください。'); }
                const now = d.visibleAnswers(draftOf(state, issue), data);
                if (change) return refuse('version-changed', change.message, { answers: now, version: change.version, change: change.change });
                if (!d.sameAnswers(body.seen, now, data)) return refuse('draft-changed', '別の画面で書きかえられていたので、送りませんでした。いまの中身に直しました。確かめてから、もう一度送ってください。', { answers: now });
                const lack = d.lacking(now, data);
                const why = d.lackingText(lack) || d.tooLongText(now);
                if (why) return refuse('incomplete', `送りませんでした。${why}`, { lacking: lack });
                n = normalizeReleaseReviewBody({ issue, round, ...d.answersToSend(now, data), source: 'monitor', version: shortVersion(pr && pr.headSha) || undefined });
                if (!n.ok) return { status: 400, body: { error: n.error, issue } };
            }
        } else if (before) {
            if (!sameReview(before, n)) return first();
        } else if (human && n.source !== 'ai') {
            const missing = d.missingPoints(view.check.points, n.results.map((r) => r.id));
            if (missing.length) return refuse('incomplete', `送りませんでした。${missing.join('・')} に、まだ答えていません。`, { lacking: { points: missing, words: [], decisions: [] } });
            const points = draftReleasePageData({ epic: issue, repo: cfg.repo, comments }).points;
            let change;
            try { change = await moved(points, n.version); } catch (e) { return broken(e, 'いまの版を確かめられないので、送りませんでした。少し待ってから、もう一度押してください。'); }
            if (change) return refuse('version-changed', change.message, { version: change.version, change: change.change });
            if (!n.version && pr && shortVersion(pr.headSha)) n = { ...n, version: shortVersion(pr.headSha) };
        }
        const draft = draftOf(state, issue);
        if (!before) {
            if (body.late === true) return refuse(LATE.code, LATE.message);
            const lost = lostMarks(ctx, issue, n.results);
            if (lost.length) return refuse('unknown-picture', `送りませんでした。${lost.join('・')} は、絵が置き場にありません（撮り直したときなど）。その印を取り消すか、いまの絵に付け直してください。`);
            try {
                await io.postIssueComment(cfg.repo, issue, renderReleaseReviewComment({
                    round, results: n.results, comment: n.comment, login: cfg.assignee || null, decisions: n.decisions, source: n.source, shownDecisions: n.shownDecisions, version: n.version,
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

module.exports = { releaseReviewOnce, lostMarks, reviewOf };
