'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-version-io.js — 確認の版の I/O（#6078）。どの観点を見直すかの判断は release-version.js、答えの戻し方は release-draft.js。
 *
 * - 変わったファイルは、手元の git から読む（{@link changeBetween}）。GitHub の API は使わない（上限を使わず、300 件で切れもしない）
 * - 「どの版まで見たか」は daemon の状態ファイル `release-versions.json` に、Issue ごとに 1 つ置く。無くしても、次に見た版から数え直すだけ
 * - 人間の番のあいだに、観点に関わる所が変わったら、daemon が確かめ直しを始める（{@link startRecheck}）。途中で失敗したら
 *   `recheck` が残り、次に板を読み直したとき（{@link watchVersions}）か、［答えを送る］を押したときに続きから進む
 */
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const execFileP = promisify(require('child_process').execFile);
const project = require('./project');
const { sanitizeForSurface } = require('./phases');
const { releaseCheckView, isHumanReleaseRound, pointFiles } = require('./release-check');
const { stateDir } = require('./current-status-job');
const { turnFor, openDraft, draftOf, putDraft } = require('./release-draft-io');
const { resetPoints } = require('./release-draft');
const { draftReleasePageData } = require('./release-page');
const v = require('./release-version');

const versionsPath = (env) => path.join(stateDir(env), 'release-versions.json');

function loadVersions(deps = {}) {
    try {
        const j = JSON.parse(fs.readFileSync(versionsPath(deps.env), 'utf8'));
        return Object.fromEntries(Object.entries((j && j.items) || {}).filter(([, x]) => x && v.shortVersion(x.version)));
    } catch { return {}; }
}

const versionOf = (state, issue) => (state.releaseVersions && state.releaseVersions[issue]) || null;

/** 1 件を置きかえる（null なら消す）。書けなくても止めない（メモリには残り、失っても次に見た版から数え直す） */
function putVersion({ state, env, log }, issue, rec) {
    const { [issue]: was, ...rest } = state.releaseVersions || {};
    if (JSON.stringify(was || null) === JSON.stringify(rec)) return;
    state.releaseVersions = rec ? { ...rest, [issue]: rec } : rest;
    if (!state.persistReleaseDrafts && !env) return;
    try {
        const file = versionsPath(env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify({ items: state.releaseVersions }), { mode: 0o600 });
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) { log(`#${issue}: release version not saved: ${e.message}`); }
}

/**
 * 版と版のあいだに変わったファイル。手元に無い版は、先に取ってくる。
 * @param {string} repoRoot
 * @param {string} from 前の版
 * @param {string} to いまの版（手元に無いときは 40 桁が要る）
 * @param {{git?:Function}} [deps]
 * @returns {Promise<{own:string[], develop:string[]}|null>} null は、前の版をたどれない（作り直されたブランチなど）。取ってこられないときは投げる
 */
async function changeBetween(repoRoot, from, to, deps = {}) {
    if (!v.shortVersion(from) || !v.shortVersion(to)) return null;
    const git = deps.git || (async (args) => (await execFileP('git', ['-C', repoRoot, ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 })).stdout);
    const has = (sha) => git(['cat-file', '-e', `${sha}^{commit}`]).then(() => true, () => false);
    if (!(await has(to)) || !(await has(from))) {
        await git(['fetch', '-q', '--no-tags', 'origin', 'develop', ...(to.length === 40 ? [to] : [])]);
        if (!(await has(to)) || !(await has(from))) return null;
    }
    const names = async (a, b) => (await git(['diff', '--name-only', '--no-renames', '-z', a, b])).split('\0').filter(Boolean);
    try {
        const base = async (sha) => (await git(['merge-base', 'origin/develop', sha])).trim();
        const [b1, b2] = [await base(from), await base(to)];
        const files = await names(from, to);
        const before = new Set(await names(b1, from));
        const after = new Set(await names(b2, to));
        if (b1 !== b2) {
            // 文言のファイルのように両方が触るものは、topic の直しが前と同じなら、develop から来ただけの変更
            const patch = async (a, b, f) => v.patchLines(await git(['diff', '-U0', '--no-renames', '--no-ext-diff', a, b, '--', f]));
            for (const f of files.filter((x) => before.has(x) && after.has(x))) {
                if (await patch(b1, from, f) === await patch(b2, to, f)) { before.delete(f); after.delete(f); }
            }
        }
        return v.splitChange(files, before, after);
    } catch { return null; }
}

/** 会話の、いまの回の観点（人間の回だけ）。無ければ null */
function humanPoints(comments) {
    const view = releaseCheckView(comments);
    if (!view.check || view.reviewed || !isHumanReleaseRound(view.check.round, view.aiEndRound, view.aiStartRound)) return null;
    return { round: view.check.round, points: view.check.points.map((p) => ({ id: p.id, files: pointFiles(p.body) })) };
}

/**
 * いまの版に合わせる。変わっていれば、関わる観点の選んだ答えを戻し（印と言葉は残す・D6）、見た版を進める。
 * 人間の番のまま変わったものは `recheck` に残す（AI の番をはさんだものは、AI がもう確かめてある・D31）。
 * @param {object} ctx { cfg, state, log, now?, env? }
 * @param {{issue:number, round:number, points:object[], head:string}} p points は `{id, files}`
 * @param {{changeBetween?:Function}} [deps]
 * @returns {Promise<{from:string, to:string, points:string[]}|null>} 変わっていなければ null。変わったファイルを取ってこられなければ投げる
 */
async function settleVersion(ctx, { issue, round, points, head }, deps = {}) {
    if (!v.shortVersion(head)) return null;
    const rec = versionOf(ctx.state, issue);
    if (!rec || v.sameVersion(rec.version, head)) {
        // 新しい回になったら、前の回の知らせは消す
        const keep = rec && (rec.round === round || rec.round == null);
        putVersion(ctx, issue, { round, version: head, ...(keep && rec.note ? { note: rec.note } : {}), ...(keep && rec.recheck ? { recheck: rec.recheck } : {}), ...(keep && rec.moved ? { moved: rec.moved } : {}) });
        return null;
    }
    const between = deps.changeBetween || changeBetween;
    const ids = v.touchedPoints(points, await between(ctx.cfg.repoRoot, rec.version, head)).ids;
    // 調べているあいだに、ほかの経路（板の読み直し・画面・送る口）が版を進めていれば、それに合わせる（確かめ直しを 2 回始めない）
    if (versionOf(ctx.state, issue) !== rec) return settleVersion(ctx, { issue, round, points, head }, deps);
    const sameRound = rec.round === round || rec.round == null;
    const change = { from: v.shortVersion(rec.version), to: v.shortVersion(head), points: ids };
    const draft = draftOf(ctx.state, issue);
    // 戻した答え・残した言葉が本当にあった観点。画面の知らせの文を、あったことに合わせる
    const mine = (id) => (draft && draft.round === round && draft.results[id]) || { note: '' };
    const had = { reset: ids.filter((id) => mine(id).verdict), words: ids.filter((id) => mine(id).note.trim() || (mine(id).marks || []).length) };
    if (draft && draft.round === round) putDraft(ctx, issue, resetPoints(draft, ids, change.from));
    const join = (old) => ({ ...change, from: old ? old.from : change.from, points: points.map((p) => p.id).filter((id) => ids.includes(id) || (old && old.points.includes(id))) });
    const need = sameRound && !rec.ai && ids.length ? join(rec.recheck) : sameRound && !rec.ai && rec.recheck ? { ...rec.recheck, to: change.to } : null;
    const both = (old) => ({ ...join(old), ...Object.fromEntries(['reset', 'words'].map((k) => [k, [...new Set([...((old && old[k]) || []), ...had[k]])]])) });
    const note = sameRound ? (ids.length || !rec.note ? both(rec.note) : { ...rec.note, to: change.to }) : null;
    // 見直しになった時刻。スマホに残っていた前の答えが、あとから届いたときに使う（release-draft.js の beforeMove・#6129）
    const now = (ctx.now || Date.now)();
    const moved = { ...(sameRound && rec.moved), ...Object.fromEntries(ids.map((id) => [id, now])) };
    putVersion(ctx, issue, { round, version: head, ...(note ? { note } : {}), ...(need ? { recheck: need } : {}), ...(Object.keys(moved).length ? { moved } : {}) });
    ctx.log(`#${issue}: release check version ${change.from} -> ${change.to}: ${ids.length ? ids.join(',') : 'no point touched'}`);
    return change;
}

/** 確かめ直しが始まるまで、板の行を「AI が確かめ中」にしておく（画面も受け口も、同じ答える番の判断で閉じる） */
function closeForRecheck(ctx, issue) {
    const item = ((ctx.state.board && ctx.state.board.items) || []).find((x) => x && x.issue === issue);
    if (item) item.turn = { state: 'checking', at: (ctx.now || Date.now)(), stale: false, pr: null, note: null };
}

/** 確かめ直しを始めている途中の Issue（頼みのコメントを書いているあいだに、ほかの経路から重ねて書かない） */
const starting = new Set();

/**
 * 残っている確かめ直しを始める。頼むコメントを書いてから 🙋 を外す（順を逆にすると、何を確かめるか分からないまま AI が動く）。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {number} issue
 * @param {object[]} comments いまの会話（同じ頼みを二重に書かない）
 * @param {object} [deps]
 * @returns {Promise<boolean>} 始めたか（頼むものが無い・失敗したときは false。失敗したら `recheck` が残る）
 */
async function startRecheck(ctx, issue, comments, deps = {}) {
    const rec = versionOf(ctx.state, issue);
    if (!rec || !rec.recheck) return false;
    closeForRecheck(ctx, issue);
    if (starting.has(issue)) return false;
    starting.add(issue);
    const ask = { round: rec.round, ...rec.recheck };
    const io = { botToken: project.botToken, postIssueComment: project.postIssueComment, ...deps };
    try {
        const open = v.pendingRecheck(comments, rec.round);
        if (!open || open.to !== ask.to || ask.points.some((id) => !open.points.includes(id))) {
            await io.postIssueComment(ctx.cfg.repo, issue, v.recheckComment(ask), await io.botToken());
        }
        const release = deps.releaseHumanGate || require('./monitor-answers').releaseHumanGate;
        const r = await release(issue, ctx, deps, { intents: [] });
        if (!r.ok) throw new Error(r.error);
    } catch (e) {
        ctx.log(`#${issue}: release recheck not started: ${sanitizeForSurface(e.message)}`);
        return false;
    } finally { starting.delete(issue); }
    // ここからは AI の番。戻ってきたときの版は、AI が確かめたものとして扱う
    const { recheck: _, ...rest } = versionOf(ctx.state, issue);
    putVersion(ctx, issue, { ...rest, ai: true });
    ctx.log(`#${issue}: release recheck started (${ask.points.join(',')}) -> 🙋 released`);
    if (ctx.afterRelease) ctx.afterRelease(issue);
    return true;
}

/**
 * 板を読み直したあとに呼ぶ。人間の番の確認で版が変わっていれば、関わる観点を決めて、要れば確かめ直しを始める（D7）。
 * 版は板の読み取りに入っている（追加の読み取りは無い）。変わっていたときだけ、会話を 1 回読む。
 * @param {object} ctx { cfg, state, log, now?, env?, afterRelease? }
 * @param {object} [deps]
 */
async function watchVersions(ctx, deps = {}) {
    const { state, cfg, log } = ctx;
    if (!state.board || state.boardError) return;
    const io = { readToken: project.readToken, listIssueComments: project.listIssueComments, ...deps };
    for (const n of Object.keys(state.releaseVersions || {})) {
        const it = state.board.items.find((x) => x && x.issue === Number(n));
        if (!it || it.status === 'Close' || it.status === 'Done') putVersion(ctx, Number(n), null);
    }
    for (const item of state.board.items) {
        if (!item || item.aiStatus !== 'Release Check') continue;
        const { issue } = item;
        const rec = versionOf(state, issue);
        const turn = turnFor(state, issue);
        if (!turn.open) {
            // 答えを読んでいるだけのあいだは、AI は画面を確かめていない（読んで人間の番に戻ることがある）
            if (turn.tone === 'ai' && turn.key !== 'reading' && rec && !rec.ai && !rec.recheck) putVersion(ctx, issue, { ...rec, ai: true });
            continue;
        }
        const head = ((item.prs || []).find((p) => p && p.state === 'OPEN') || {}).head;
        if (!v.shortVersion(head)) continue;
        if (!rec) { putVersion(ctx, issue, { round: null, version: head }); continue; }
        if (v.sameVersion(rec.version, head) && !rec.recheck) {
            if (rec.ai) { const { ai: _, ...rest } = rec; putVersion(ctx, issue, rest); }
            continue;
        }
        try {
            const comments = await io.listIssueComments(cfg.repo, issue, await io.readToken());
            const now = humanPoints(comments);
            // AI の回・答えがもう届いた回には、戻す答えも確かめ直しも無い。版だけ進める（読み直すたびに会話を読まない）
            if (!now) { putVersion(ctx, issue, { round: null, version: head }); continue; }
            // 前の回の書きかけは、先にいまの回の番号に合わせる。合わせないまま版を進めると、関わる観点の答えが戻らない（D31）
            const was = draftOf(state, issue);
            if (was && was.round !== now.round) {
                const { reviewOf } = require('./release-review-http');
                openDraft(ctx, issue, draftReleasePageData({ epic: issue, repo: cfg.repo, comments }), { answered: Boolean(reviewOf(comments, was.round)), review: null });
            }
            await settleVersion(ctx, { issue, ...now, head }, deps);
            await startRecheck(ctx, issue, comments, deps);
        } catch (e) { log(`#${issue}: release version not checked: ${sanitizeForSurface(e.message)}`); }
    }
}

module.exports = { loadVersions, versionOf, putVersion, changeBetween, humanPoints, settleVersion, closeForRecheck, startRecheck, watchVersions };
