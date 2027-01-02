'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-fix-io.js — 人間の番の小さなタスクの PR で、CI の失敗と develop とのぶつかりを、行を残したまま AI が直す I/O（#6120・#6175）。
 *
 * 始めてよいかは pr-care.js が決める。Status と 🙋 は変えない。新しい worker の段は作らず、いまの resolve-conflict を使う:
 * - ぶつかり: daemon.js の dispatchResolveConflict
 * - CI の失敗: EPIC の取り込む PR と同じ `ci-fix` の形（{@link runCiFix}）
 * 直して push すると PR の版が変わるので、そのあとは版の見張り（screen-check-io.js の watchScreens）が引き取る。
 * 記録は `screen-fixes.json`。入れ直しても、同じ版を 2 度直したり、2 回を超えて直したりしない（D8・D12）。
 */
const fs = require('fs');
const path = require('path');
const { stateDir } = require('./current-status-job');
const { sanitizeForSurface, isAuthError } = require('./phases');
const { latestPr, prApproved, fixOffer } = require('./human-action');
const { deskSize } = require('./monitor-desk');
const care = require('./pr-care');

/** 閉じた PR の記録を消すまでの日数 */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const fixesPath = (env) => path.join(stateDir(env), 'screen-fixes.json');
const fixesOf = (state) => { if (!(state.screenFixes instanceof Map)) state.screenFixes = new Map(); return state.screenFixes; };
const recOf = (state, pr) => fixesOf(state).get(pr) || care.emptyRec();
const nowOf = (ctx) => ((ctx.cfg && ctx.cfg.now) || ctx.now || Date.now)();
const rowOf = (state, issue) => ((state.board && state.board.items) || []).find((x) => x && x.issue === issue) || null;

/** 記録を読む。動いていた直しは入れ直しで切れているので、無かったことにする（D8） */
function loadFixes(deps = {}) {
    try {
        const v = JSON.parse(fs.readFileSync(fixesPath(deps.env), 'utf8'));
        return new Map(Object.entries(v).map(([n, r]) => [Number(n), care.dropFix({ ...care.emptyRec(), ...r })]));
    } catch { return new Map(); }
}

/** 直しが始まった・終わった・数え直したときに書く。書けなければ、次に変わったときにまた書く */
function saveFixes(ctx, pr, rec) {
    const { state } = ctx;
    const before = recOf(state, pr);
    fixesOf(state).set(pr, rec);
    const kept = (r) => JSON.stringify([r.count, r.conflict, r.ci]);
    if (!state.persistScreenFixes || kept(before) === kept(rec)) return;
    try {
        const now = nowOf(ctx);
        const old = (r) => Math.max(r.readAt, r.endedAt) < now - KEEP_MS;
        const out = Object.fromEntries([...fixesOf(state)].filter(([, r]) => (r.count || r.conflict || r.ci) && !old(r)));
        const file = fixesPath(ctx.env);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(out, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) { ctx.log(`screen fixes: save failed: ${e.message}`); }
}

/**
 * 板の行に、CI とぶつかりの様子（care）を載せる。相手は、人間の番の小さなタスク（D15・D68）。ほかは null。
 * @param {object[]} rows 書きかえる板の行
 * @param {object} state
 * @param {{at:(number|null), items?:object[], env?:object, log?:Function, now?:Function}} o at は読み始めた時刻。null は、GitHub を読めずに前の値を使っている回で、記録を進めない
 */
function attachCare(rows, state, { at, items = rows, env, log = () => {}, now } = {}) {
    const byIssue = {};
    for (const x of items) byIssue[x.issue] = x;
    for (const x of rows) {
        x.care = null;
        const open = latestPr(x.prs, 'OPEN');
        if (!open || open.base !== 'develop' || !care.wantsCi(x) || !(x.screenSort || deskSize(x, byIssue).key === 'small')) continue;
        if (at != null) {
            const rec = recOf(state, open.number);
            Object.assign(open, care.freshPr(rec, open, at));
            saveFixes({ state, env, log, now: now || (() => at) }, open.number, care.noteRead(rec, open, at));
        }
        x.care = care.careView(recOf(state, open.number), open, prApproved(x, open));
    }
}

/** 直しの様子が変わったら、次の読み直しを待たずに行へ映す */
function show(state, issue, pr, done) {
    const row = rowOf(state, issue);
    const open = row && row.care && latestPr(row.prs, 'OPEN');
    if (!open || open.number !== pr) return;
    if (done) Object.assign(open, { mergeable: open.mergeable === 'CONFLICTING' ? null : open.mergeable, ci: 'pending', ciOpen: false });
    row.care = care.careView(recOf(state, pr), open, prApproved(row, open));
}

/**
 * 直しを始める。終わるのは待たない。
 * @param {object} ctx { state, log, cfg, env?, fixScreen?, canFix? } fixScreen は `{issue, itemId, pr, kind}` を受けて直し、直せたか（始められなければ null）を返す。
 *   canFix は、重い worker をもう 1 つ始めてよいか（どちらも daemon が渡す）。develop が進むと一度に何本もぶつかるので、自動の直しは必ず通す
 * @param {object} item 板の行
 * @param {object} [o]
 * @param {boolean} [o.asked] 人間が ⋯ から頼んだもの
 * @param {{head:string, mergeable:string, ci:string, ciOpen:boolean, review?:string}} [o.live] いま GitHub から読んだ PR の様子（押したときの確かめ）。無ければ板の値
 * @param {number} [o.at] live を読み始めた時刻（直しが終わる前に読んだ様子で、2 回目を始めないため）
 * @returns {('running'|'failed'|'approved'|null)} 始められない（一時停止・ほかの worker が動いている・空きが無い・まだ待つ）ときは null。次の読み直しで、もう一度試す
 */
function startFix(ctx, item, { asked = false, live = null, at = 0 } = {}) {
    const { state } = ctx;
    const open = latestPr(item.prs, 'OPEN');
    if (!open) return null;
    const pr = live ? { ...open, ...live } : open;
    const number = pr.number;
    if (live) saveFixes(ctx, number, care.noteRead(recOf(state, number), pr, at));
    const rec = recOf(state, number);
    const approved = prApproved(item, pr);
    const kind = care.fixKindNow(rec, pr, { approved, asked });
    if (!kind) return care.careView(rec, pr, approved).fix || (approved ? 'approved' : null);
    if (state.paused || !ctx.fixScreen || (state.running && state.running.has(item.issue))) return null;
    if (!asked && ctx.canFix && !ctx.canFix()) return null;
    saveFixes(ctx, number, care.beginFix(rec, kind, pr.head));
    show(state, item.issue, number);
    ctx.log(`#${item.issue}: PR #${number} の${kind === 'ci' ? ' CI の失敗' : 'コンフリクト'}を、行を残したまま AI が直す${asked ? '（人間が頼んだ）' : ''}`);
    // すぐに呼ぶ。1 拍おくと、同じ回の次の行が canFix を見るときに、この直しがまだ動いている数に入っておらず、上限を超えて始まる
    new Promise((res) => { res(ctx.fixScreen({ issue: item.issue, itemId: item.itemId, pr: number, kind })); }).catch((e) => {
        ctx.log(`#${item.issue}: PR #${number} を直せない: ${sanitizeForSurface(e.message || '')}`);
        return false;
    }).then((ok) => {
        // 始められなかったもの・認証の停止で切れたものは、失敗にも回数にも数えない（D69）
        const cut = ok === null || (!ok && Boolean(state.authError || state.pausedBy === 'auth'));
        saveFixes(ctx, number, cut ? care.dropFix(recOf(state, number)) : care.endFix(recOf(state, number), ok, nowOf(ctx)));
        show(state, item.issue, number, !cut && ok);
    });
    return 'running';
}

/**
 * 人間が ⋯ から直しを頼んだ（`POST /resolve-conflict`・D13）。板の値だけで決める。
 * @param {object} ctx
 * @param {number} issue
 * @returns {{status:number, body:object}|null} 小さなタスクの行でなければ null（いままでの口に任せる）
 */
function askFix(ctx, issue) {
    const { state } = ctx;
    const row = rowOf(state, issue);
    if (!row || !row.care) return null;
    const no = (error, message) => ({ status: 409, body: { error, issue, notNow: true, message } });
    if (state.paused) return no('paused', '一時停止中です');
    const kind = fixOffer(row, []);
    if (!kind) return no('nothing to fix', '直すものがありません');
    return startFix(ctx, row, { asked: true }) === 'running' ? { status: 202, body: { resolving: issue, kind } } : no('already running', 'いま AI が作業しています。終わるまで待ってください');
}

/**
 * 落ちた CI を、resolve-conflict の worker（ci-fix の形）に 1 回直させて push する。直せなければ、理由を PR に書く。
 * @param {{issue:number, pr:number}} t
 * @param {object} cfg
 * @param {object} state running・conflictStops
 * @param {Function} log
 * @param {object} io daemon.js の部品 { ensureWorktree, execFileP, botGitBin, deliverCiFailures, runConflictResolver, postIssueComment, readToken, botToken, stopLeftovers }
 * @returns {Promise<boolean|null>} 直して push したか（CI を流し直しただけのときも true）。認証の失敗で切れたときは null（数えない・D69）
 */
async function runCiFix({ issue, pr }, cfg, state, log, io) {
    state.running.set(issue, { phase: 'resolve-conflict', session: `autopilot-resolve-conflict-${issue}`, since: cfg.now() });
    let cwd = null;
    let start = null;
    try {
        cwd = await io.ensureWorktree(issue, pr, 'develop');
        const git = async (...args) => String((await io.execFileP('git', args, { cwd, maxBuffer: 16 * 1024 * 1024 })).stdout).trim();
        if (await git('status', '--porcelain', '-uno')) throw new Error('worktree にコミットしていない変更があります');
        // 前の段の worktree が残っていることがあるので、GitHub の PR の先頭に合わせてから直す
        const branch = await git('rev-parse', '--abbrev-ref', 'HEAD');
        await git('fetch', 'origin', branch);
        await git('merge', '--ff-only', `origin/${branch}`);
        start = await git('rev-parse', 'HEAD');
        const file = await io.deliverCiFailures(cfg.repo, pr, cwd, issue, await io.readToken());
        const r = await io.runConflictResolver({ issue, cwd, baseBranch: 'develop', baseRef: 'origin/develop', files: [], pr: null, cfg, log, ciFix: { pr, file },
            shouldStop: () => state.conflictStops instanceof Set && state.conflictStops.has(issue) });
        if (!r.ok) throw new Error(r.reason || '直せませんでした');
        if (await git('rev-parse', 'HEAD') !== start) await io.execFileP(io.botGitBin, ['push', 'origin', 'HEAD'], { cwd, maxBuffer: 16 * 1024 * 1024 });
        log(`#${issue}: PR #${pr} の CI の失敗を直した: ${sanitizeForSurface(r.summary || '', 200)}`);
        return true;
    } catch (e) {
        const reason = sanitizeForSurface(e.message || String(e));
        log(`#${issue}: PR #${pr} の CI の失敗を直せない: ${reason}`);
        // push していない直しかけを残すと、次の直しに混ざる。始めに変更が無いことは確かめてある
        if (start) await io.execFileP('git', ['reset', '--hard', start], { cwd }).catch(() => {});
        if (isAuthError(e)) return null;
        try { await io.postIssueComment(cfg.repo, pr, `⚠️ CI の失敗を、AI が直せませんでした: ${reason}\n\nモニターの作業机の、この行の ⋯ から、もう一度頼めます。`, await io.botToken()); } catch (err) { log(`#${issue}: 直せなかった知らせを書けない: ${err.message}`); }
        return false;
    } finally {
        if (state.conflictStops instanceof Set) state.conflictStops.delete(issue);
        state.running.delete(issue);
        if (io.stopLeftovers) await Promise.resolve(io.stopLeftovers()).catch(() => {});
    }
}

module.exports = { loadFixes, attachCare, startFix, askFix, runCiFix };
