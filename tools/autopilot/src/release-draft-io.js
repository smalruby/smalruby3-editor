'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-draft-io.js — 確認の画面の書きかけの置き場と口（#6076・EPIC #6006 の B12）。判断は release-draft.js・release-turn.js。
 *
 * 書きかけは daemon の状態ファイル `release-drafts.json` に、Issue ごとに 1 つ置く。GitHub には書かない（読みもしない）ので、
 * GitHub を読めないあいだも書ける。答えを選んだ時刻・画面を開け閉めした時刻も入るので、公開の Issue に写さない。
 */
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const { publicFinished } = require('./finished');
const { answerTurn } = require('./release-turn');
const d = require('./release-draft');

const draftsPath = (env) => path.join(stateDir(env), 'release-drafts.json');

/** 読む。無い・壊れているときは空 */
function loadDrafts(deps = {}) {
    try {
        const v = JSON.parse(fs.readFileSync(draftsPath(deps.env), 'utf8'));
        return Object.fromEntries(Object.entries((v && v.items) || {}).filter(([, x]) => x && Number.isInteger(x.round) && x.results && x.decisions));
    } catch { return {}; }
}

/**
 * 変わったときだけ書く。書けなければ投げる（「保存しました」と言わないため）。メモリには残す。
 * daemon でも env を渡したテストでもないとき（ほかのテスト）は、ファイルに触らない。
 */
function saveDrafts({ state, env }, next) {
    if (next === state.releaseDrafts) return;
    state.releaseDrafts = next;
    if (!state.persistReleaseDrafts && !env) return;
    const file = draftsPath(env);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ items: next }), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
}

const draftOf = (state, issue) => (state.releaseDrafts && state.releaseDrafts[issue]) || null;

/** 1 件を置きかえる（null なら消す） */
function putDraft(ctx, issue, draft) {
    const all = ctx.state.releaseDrafts || {};
    if ((all[issue] || null) === draft) return;
    const { [issue]: _, ...rest } = all;
    saveDrafts(ctx, draft ? { ...rest, [issue]: draft } : rest);
}

/** 板・動いている worker・マージしたものから、いまの番を決める（モニターの画面と同じ判断） */
function turnFor(state, issue) {
    const item = ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;
    const run = state.running && state.running.get ? state.running.get(issue) : null;
    return answerTurn(item, { running: run ? run.phase : null, finished: publicFinished(state.finished).find((f) => f.issue === issue) || null });
}

/**
 * 確認の画面を開いたとき・送るときの書きかけ。次の回へ持ち越し、AI の番に変わったあとに選んだ答えを消す。
 * @param {object} ctx { state, log, env? }
 * @param {number} issue
 * @param {object} data draftReleasePageData
 * @param {{answered:boolean, review:(object|null)}} o answered は書きかけの回の答えがもう届いているか、review はいまの回の届いている答え
 * @returns {object|null}
 */
function openDraft(ctx, issue, data, { answered, review }) {
    let draft = d.settleDraft(d.carryDraft(draftOf(ctx.state, issue), data, { answered }), turnFor(ctx.state, issue).at);
    // 答えを書いた直後に daemon が落ちると、送った言葉が残っている。もう一度出さない
    if (review) draft = d.dropSent(draft, review);
    try { putDraft(ctx, issue, draft); } catch (e) { ctx.log(`#${issue}: release draft not saved: ${e.message}`); }
    return draft;
}

/**
 * `POST /release-check/draft` を 1 回受ける。
 * @param {object} ctx { state, log, now?, env? }
 * @param {object} body release-draft.js の cleanPatch。`current` は窓がいま開いている回（前の回の言葉をあとから渡すとき、round より大きい）
 * @returns {{status:number, body:object}}
 */
function draftOnce(ctx, body) {
    const now = (ctx.now || Date.now)();
    const p = d.cleanPatch(body, now);
    if (!p.ok) return { status: 400, body: { error: p.error, message: '書きかけの形が正しくないので、保存できませんでした。' } };
    const turn = turnFor(ctx.state, p.issue);
    // 書きかけが無いまま前の回の言葉を受けると、前の回の書きかけができて、いまの回の答えを断り続ける
    // スマホは、窓を開かずに写す（current が無い）ので、確認の版の覚えからも、いまの回を知る
    const seen = (ctx.state.releaseVersions || {})[p.issue] || {};
    const current = Math.max(Number.isInteger(body.current) ? body.current : 0, seen.round || 0);
    const was = draftOf(ctx.state, p.issue) || (current > p.round ? { round: current, results: {}, decisions: {}, comment: '', events: [] } : null);
    if (turn.key === 'closed' && !was && !((ctx.state.board || {}).items || []).some((x) => x && x.issue === p.issue)) {
        return { status: 404, body: { error: 'not a board item', code: 'unknown-item', issue: p.issue, message: `#${p.issue} は、モニターの一覧にありません。` } };
    }
    const stale = Boolean(was && was.round !== p.round);
    let next;
    let kept = [];
    if (stale) {
        // 古い回の画面で書いた言葉。番号が合わないので、気づきの欄に移す
        const words = Object.values(p.results).filter((r) => r.verdict !== 'ok').map(d.wordsOf).filter(Boolean)
            .concat([p.comment, p.notYet].filter((t) => t && t.trim()).map((t) => t.trim())).filter((t) => !was.comment.includes(t));
        next = words.length ? { ...was, comment: [was.comment, ...words].filter(Boolean).join('\n'), updatedAt: now } : was;
    } else {
        const old = d.beforeMove(d.withoutLong(p), seen.round === p.round ? seen.moved : null, now);
        const n = d.newerOnly(was, old.patch, now);
        kept = [...new Set([...n.kept, ...old.ids])];
        next = { ...d.settleDraft(d.applyPatch(was, n.patch, { now, shut: !turn.open }), turn.at), times: n.times };
    }
    // 小さな PR の番号。閉じて板から消えたあとの古い画面から、新しい Issue にするとき、元の PR を書けるように（#6119）
    const row = ((ctx.state.board || {}).items || []).find((x) => x && x.issue === p.issue);
    if (next && !next.pr && row && row.screenSort && row.screenSort.kind === 'human') next = { ...next, pr: row.screenSort.pr };
    try { putDraft(ctx, p.issue, next); } catch (e) {
        ctx.log(`#${p.issue}: release draft not saved: ${e.message}`);
        return { status: 500, body: { error: 'draft not saved', issue: p.issue, message: '書きかけを保存できませんでした。窓を閉じずに、もう一度書いてください。' } };
    }
    if (stale) {
        return { status: 409, body: { error: 'the round has changed', code: 'stale-round', notNow: true, issue: p.issue,
            message: '観点が新しくなりました。開き直してください。書いた言葉は「ほかに気づいたこと」に移してあります。' } };
    }
    if (p.long.length) {
        return { status: 400, body: { error: 'too long to keep', code: 'too-long', notNow: true, issue: p.issue, long: [...new Set(p.long.map((x) => x.id))], message: d.longText(p.long), turn } };
    }
    return { status: 200, body: { ok: true, issue: p.issue, turn, ...(kept.length ? { kept } : {}) } };
}

/** 板を読み直したあとに呼ぶ。AI の番に変わったあとに選んだ答えを消し、閉じて 30 日たった書きかけを片づける。読めなかったときは何もしない */
function reconcileDrafts(ctx) {
    const { state, log } = ctx;
    if (!state.board || state.boardError || !Object.keys(state.releaseDrafts || {}).length) return;
    const all = state.releaseDrafts;
    const settled = Object.fromEntries(Object.entries(all).map(([n, x]) => [n, d.settleDraft(x, turnFor(state, Number(n)).at)]));
    const next = d.pruneDrafts(settled, state.board.items, (ctx.now || Date.now)());
    if (Object.keys(next).length === Object.keys(all).length && Object.keys(next).every((n) => next[n] === all[n])) return;
    try { saveDrafts(ctx, next); } catch (e) { log(`release drafts not saved: ${e.message}`); }
}

module.exports = { loadDrafts, draftOf, putDraft, turnFor, openDraft, draftOnce, reconcileDrafts };
