'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-switch-io.js — 「PR を見る」の行を、人間が画面の確認に替える I/O（#6121・EPIC #6034 の D5・D6・D22・D44）。判断は screen-sort.js の switchSort。
 *
 * `POST /screen-check/switch?issue=N`: 替えたことを PR の分けのコメントに残し（閉じるまで効く。取り消しは無い）、いまの版の画面がまだ無ければ、
 * 🙋 を外して画面を撮る段へ移す。もとの分け方と理由を、学びの下書きにためる。
 * コメントを先に書くので、途中で失敗しても、もう一度押すと続きから進む（学びは鍵で 1 つだけ）。
 */
const project = require('./project');
const { sanitizeForSurface, stickyUpsertPlan, HITL_LABEL } = require('./phases');
const { SORT_LABELS, sortComments, latestSort, renderSortComment, shortHead, switchSort } = require('./screen-sort');
const { areasOf, remember } = require('./screen-sort-io');
const { rememberTalk, startShoot, overTurn } = require('./screen-check-io');
const { recordScreenSwitchDraft } = require('./learn-tasks');
const { isReturned, returnedWords } = require('./epic-return-io');

/**
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {string|number} issueRaw
 * @param {object} [deps] I/O の差し替え
 * @returns {Promise<{status:number, body:object}>} body.shooting は、AI が画面を撮る番になったか
 */
async function switchOnce(ctx, issueRaw, deps = {}) {
    const { inFlight } = require('./release-check-http'); // 読み込みが循環するので、ここで読む
    const { cfg, state } = ctx;
    const issue = /^[1-9]\d*$/.test(String(issueRaw || '')) ? Number(issueRaw) : null;
    if (!issue) return { status: 400, body: { error: 'issue (positive integer) required' } };
    const io = { ...project, ...deps };
    const rowOf = () => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
    const refuse = (code, message) => { ctx.log(`#${issue}: screen switch refused (${code})`); return { status: 409, body: { error: `refused: ${code}`, code, issue, notNow: true, message } }; };
    const broken = (e, message) => { const error = sanitizeForSurface(e.message || ''); ctx.log(`#${issue}: screen switch failed: ${error}`); return { status: 502, body: { error, issue, message } }; };
    const busy = () => (state.running && state.running.has(issue) ? refuse('ai-turn', 'いま AI が作業しています。終わってから、もう一度押してください。') : null);

    const sort = (rowOf() || {}).screenSort;
    if (!sort) return { status: 404, body: { error: 'no screen sort', issue, message: '画面の確認の分けが無い PR なので、替えられません。モニターを更新して、状態を確かめてください。' } };
    if (!sort.swap) return refuse('already', 'もう画面の確認になっています。');
    // 替えると Status を書くので、止めた作業が動きだし、取り消しても前の様子に戻らない（#6277）
    const held = () => (isReturned(state, issue) ? refuse('returned', `${returnedWords(state, issue)}ので、替えられません。「聞く・頼む」の窓の［続きから動かす］で取り消せます。`) : null);
    if (held()) return held();
    if (inFlight.has(issue)) return refuse('in-flight', 'いま、ほかの操作を送っています。終わるまで待ってください。');
    if (busy()) return busy();
    inFlight.add(issue);
    try {
        const pr = sort.pr;
        let facts; let meta; let areas; let readToken;
        try {
            readToken = await io.readToken();
            [facts, meta] = await Promise.all([io.getEpicMergeFacts(cfg.repo, pr, readToken), io.getIssueMeta(cfg.repo, issue, readToken)]);
            ({ areas } = await areasOf(facts, cfg, deps));
        } catch (e) { return broken(e, 'いま GitHub を読めないので、替えませんでした。少し待ってから、もう一度押してください。'); }
        const over = overTurn({ merged: facts.state === 'MERGED', closed: facts.state !== 'OPEN' }, meta, pr);
        if (over) return refuse(over.code, `替えませんでした。${over.note}`);
        if (!areas.site.length && !areas.incomplete) return refuse('no-screen', `${areas.label}の変更なので、見る画面がありません。替えませんでした。`);
        if (!(meta.labels || []).includes(HITL_LABEL)) return refuse('ai-turn', '替えませんでした。GitHub で 🙋 がもう外れていて、AI の番になっています。');
        // 読んでいるあいだに、worker が始まった・板が読み直されたことがある
        const row = rowOf();
        if (held()) return held();
        if (!row || busy()) return busy() || refuse('gone', '替えませんでした。モニターを更新して、状態を確かめてください。');
        const head = shortHead(facts.headRefOid);
        let next = null;
        try {
            await io.applyCommentPlans(cfg.repo, pr, (comments) => {
                const prior = latestSort(comments);
                if (!prior) throw new Error('分けのコメントが無い');
                rememberTalk(state, issue, pr, comments);
                next = switchSort(prior, areas, { ready: row.status === 'DoD' && Boolean(head) && prior.shot === head });
                const body = renderSortComment(next);
                return [{ body, ...stickyUpsertPlan(sortComments(comments), body) }];
            }, await io.botToken(), { readToken });
        } catch (e) { return broken(e, '替えたことを GitHub に書けませんでした。もう一度押してください。'); }
        remember(state, issue, pr, next);
        recordScreenSwitchDraft(cfg.repoRoot, { issue, pr, from: { label: SORT_LABELS[next.from.kind], reason: next.from.reason } }, (ctx.now || Date.now)(), ctx.log);
        if (!next.shot) {
            try { await startShoot(ctx, row, { pr, sort: next, head, ids: [], why: `人間が、PR #${pr} を画面の確認に替えたので、画面を撮る` }, deps); }
            catch (e) { return broken(e, '替えたことは PR に残しました。AI に渡すところで失敗しました。もう一度押すと、続きから進みます。'); }
        } else ctx.log(`#${issue}: 人間が、PR #${pr} を画面の確認に替えた`);
        return { status: 200, body: { ok: true, issue, shooting: !next.shot } };
    } finally { inFlight.delete(issue); }
}

module.exports = { switchOnce };
