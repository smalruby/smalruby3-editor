'use strict';
// SPDX-License-Identifier: MIT
/**
 * screen-fix-io.js — 人間の番の小さな PR で、CI の失敗とコンフリクトを、行を残したまま AI が直す I/O（#6120・D41）。
 *
 * Status と 🙋 は変えない。新しい worker の段は作らず、いまの resolve-conflict を使う:
 * - コンフリクト: モニターの「コンフリクトを解消」と同じ（daemon.js の dispatchResolveConflict）
 * - CI の失敗: EPIC の取り込む PR と同じ `ci-fix` の形（{@link runCiFix}）
 * 直して push すると PR の版が変わるので、そのあとは版の見張り（screen-check-io.js の watchScreens）が引き取る。
 * 始めた記録は daemon のメモリだけに持つ（再起動すると、同じ版をもう 1 回だけ直しに行く）。
 */
const { sanitizeForSurface } = require('./phases');
const { shortVersion } = require('./release-version');
const { MAX_CI_FIXES } = require('./screen-approve');
const { takeReturnStop } = require('./epic-return-io');

const fixesOf = (state) => { if (!(state.screenFixes instanceof Map)) state.screenFixes = new Map(); return state.screenFixes; };

/** いまの版への直しの様子。始めていなければ null */
function fixOf(state, pr, kind, head) {
    const f = fixesOf(state).get(pr);
    return f && f.key === `${kind}:${shortVersion(head)}` ? f.state : null;
}

/**
 * 板の行に載せる様子（`{fix, fixKind}`）。版が進んだあとは出さない。
 * GitHub は develop が進むたびに mergeable を計算し直す（UNKNOWN）ので、何を直しているかは mergeable でなく記録で決める
 */
function fixOnRow(state, pr) {
    const conflict = fixOf(state, pr.number, 'conflict', pr.head);
    if (conflict && (conflict === 'running' || pr.mergeable !== 'MERGEABLE')) return { fix: conflict, fixKind: 'conflict' };
    const ci = pr.mergeable === 'CONFLICTING' ? null : fixOf(state, pr.number, 'ci', pr.head);
    return ci ? { fix: ci, fixKind: 'ci' } : null;
}

/**
 * 直しを始める。同じ版では 1 回だけ、CI は 1 つの PR で 2 回まで。終わるのは待たない。
 * @param {object} ctx { state, log, fixScreen?, canFix? } fixScreen は `{issue, itemId, pr, kind}` を受けて直し、直せたか（始められなければ null）を返す。
 *   canFix は、重い worker をもう 1 つ始めてよいか（どちらも daemon が渡す）。develop が進むと一度に何本もコンフリクトするので、必ず通す
 * @param {object} item 板の行
 * @param {{pr:number, kind:('conflict'|'ci'), head:string}} p
 * @returns {string|null} 'running' | 'done' | 'failed'。始められない（一時停止・ほかの worker が動いている・空きが無い）ときは null。次の板の読み直しか確かめで、もう一度試す
 */
function startFix(ctx, item, { pr, kind, head }) {
    const { state } = ctx;
    const was = fixOf(state, pr, kind, head);
    if (was) return was;
    if (state.paused || !ctx.fixScreen || (state.running && state.running.has(item.issue))) return null;
    const one = kind === 'ci' ? 1 : 0;
    const count = ((fixesOf(state).get(pr) || {}).count || 0) + one;
    if (count <= MAX_CI_FIXES && ctx.canFix && !ctx.canFix()) return null;
    const f = { key: `${kind}:${shortVersion(head)}`, state: 'running', count };
    fixesOf(state).set(pr, f);
    const show = () => {
        const row = ((state.board && state.board.items) || []).find((x) => x && x.issue === item.issue);
        if (row && row.screenSort && row.screenSort.pr === pr && fixesOf(state).get(pr) === f) row.screenSort = { ...row.screenSort, fix: f.state, fixKind: kind };
    };
    if (count > MAX_CI_FIXES) { f.state = 'failed'; show(); return f.state; }
    show();
    ctx.log(`#${item.issue}: PR #${pr} の${kind === 'ci' ? ' CI の失敗' : 'コンフリクト'}を、行を残したまま AI が直す（${shortVersion(head)}）`);
    Promise.resolve().then(() => ctx.fixScreen({ issue: item.issue, itemId: item.itemId, pr, kind })).then((ok) => {
        // 始められなかったものは、失敗にも回数にも数えない
        if (ok === null) Object.assign(f, { key: null, state: null, count: f.count - one });
        else f.state = ok ? 'done' : 'failed';
    }, (e) => {
        f.state = 'failed';
        ctx.log(`#${item.issue}: PR #${pr} を直せない: ${sanitizeForSurface(e.message || '')}`);
    }).then(show);
    return f.state;
}

/**
 * 落ちた CI を、resolve-conflict の worker（ci-fix の形）に 1 回直させて push する。直せなければ、理由を PR に書く。
 * @param {{issue:number, pr:number}} t
 * @param {object} cfg
 * @param {object} state running・conflictStops
 * @param {Function} log
 * @param {object} io daemon.js の部品 { ensureWorktree, execFileP, botGitBin, deliverCiFailures, runConflictResolver, postIssueComment, readToken, botToken, stopLeftovers }
 * @returns {Promise<boolean|null>} 直して push したか（CI を流し直しただけのときも true）。EPIC にしたので止めた（#6277）ときは null（「続きから動かす」で、同じ版をまた直しに行く）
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
        const returned = takeReturnStop(state, issue);
        log(`#${issue}: PR #${pr} の CI の失敗を${returned ? '直すのを、EPIC にしたので止めた' : `直せない: ${reason}`}`);
        // push していない直しかけを残すと、次の直しに混ざる。始めに変更が無いことは確かめてある
        if (start) await io.execFileP('git', ['reset', '--hard', start], { cwd }).catch(() => {});
        if (returned) return null;
        try { await io.postIssueComment(cfg.repo, pr, `⚠️ CI の失敗を、AI が直せませんでした: ${reason}\n\nモニターの確認の画面の［まだ出さない］に書くと、AI がもう一度直します。`, await io.botToken()); } catch (err) { log(`#${issue}: 直せなかった知らせを書けない: ${err.message}`); }
        return false;
    } finally {
        if (state.conflictStops instanceof Set) state.conflictStops.delete(issue);
        state.running.delete(issue);
        if (io.stopLeftovers) await Promise.resolve(io.stopLeftovers()).catch(() => {});
    }
}

module.exports = { fixOf, fixOnRow, startFix, runCiFix };
