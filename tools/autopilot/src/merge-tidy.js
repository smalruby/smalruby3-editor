'use strict';
/**
 * merge-tidy.js — 人間がマージしたもの（と、GitHub で閉じたもの）の片づけの続き（#6190・EPIC #6055 の M6・M7）。
 *
 * 片づけは「行（Project の Status）→ Issue を閉じる → 🙋 を外す → worktree」の順。始める前に残りを `merge-tidy.json` に書き、
 * 済んだものから消す。途中で失敗しても、daemon を入れ直しても、残りだけを次の回で続ける。
 * 相手を選んで始めるのは daemon.js の applyMergeProgression / applyClosedReconcile。ここは覚えと 1 件ぶんの進め方。
 */
const fs = require('fs');
const path = require('path');
const { isAuthError, sanitizeForSurface, selectMergeCandidates } = require('./phases');
const { stateDir } = require('./current-status-job');

/** 続けてこの回数閉じられなければ、人間に「GitHub で閉じてください」と頼む（D27） */
const STUCK_CLOSE_FAILS = 3;
/** 印（🙋・PR の面）を合わせ直す回数。閉じることと違い、残っても先へ進めるので、いつまでもは続けない */
const LABEL_TRIES = 5;
/** 一覧を取った時刻の見込みのずれ。読み始めが書く前で、読み終えが書いたあとの一覧もあるので、少し長めに見る */
const LIST_SLACK_MS = 2 * 60_000;

const CLOSE_INTENTS = [
    { field: 'Status', value: 'Close' },
    { field: 'AI Status', value: null },
];

const tidyPath = (env) => path.join(stateDir(env), 'merge-tidy.json');

/** 覚えを読む。無い・壊れているときは空。形の違う項目は捨てる */
function loadTidies(file = tidyPath()) {
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')).entries; } catch { /* 初めて・壊れている */ }
    const entries = Object.fromEntries(Object.entries(saved && typeof saved === 'object' ? saved : {})
        .filter(([n, e]) => /^\d+$/.test(n) && e && Array.isArray(e.left) && ['merged', 'closed'].includes(e.kind)));
    return { entries, file };
}

/** 覚えを置く所。起動のときに読んでいなければ（テストなど）、メモリだけに持つ */
function storeOf(state) {
    return state.mergeTidy || (state.mergeTidy = { entries: {}, file: null });
}

/** 隣に書いてから名前を変える（書いている途中で止まっても、前の覚えが壊れないように） */
function save(state, log) {
    const { entries, file } = storeOf(state);
    if (!file) return;
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify({ entries }, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    } catch (e) { log(`merge tidy: save failed: ${e.message}`); }
}

/**
 * いま片づけてよいか（純粋関数・M6・D22・D23）。人間・使用量の停止では片づける。認証の失敗がいちばん強く、
 * 人間の停止と重なったとき（`pausedBy` は human のまま `authError` だけが付く）も、起動待ちでも、何も書かない。
 * @param {object} state
 * @returns {boolean}
 */
function mayTidy(state) {
    return !(state.booting || state.pausedBy === 'auth' || state.authError);
}

/**
 * 停止中に片づける相手を、読み直したばかりの板から選ぶ（純粋関数・追加の問い合わせなし）。マージしていないと板で分かるものは
 * 外す（連携 PR に出ないものも、板が枝の名前で探し終えている）。残ったものは、daemon.js が GitHub に確かめてから片づける。
 * @param {object[]} items Project の一覧
 * @param {object[]} boardItems 板の行（`prs`・`issueState`）
 * @returns {{merged:object[], closed:Set<number>}}
 */
function pausedTargets(items, boardItems) {
    const rows = new Map((boardItems || []).map((x) => [x.issue, x]));
    const mayBeMerged = ({ prs }) => !(prs || []).some((p) => p.state === 'OPEN') && (prs || []).some((p) => p.state === 'MERGED');
    return {
        merged: selectMergeCandidates(items).filter((it) => rows.has(it.issue) && mayBeMerged(rows.get(it.issue))),
        closed: new Set([...rows.values()].filter((x) => x.issueState === 'CLOSED').map((x) => x.issue)),
    };
}

/** この一覧を取ったあとに、もう片づけたか（前に取った一覧のまま、もう 1 回片づけないため）。本当に次のマージなら、次の回に片づく */
function tidiedSince(state, issue, itemsAt) {
    const at = state.tidied instanceof Map ? state.tidied.get(issue) : undefined;
    return at !== undefined && itemsAt != null && at + LIST_SLACK_MS >= itemsAt;
}

/** 1 つの Issue を、同時に 2 か所で片づけない。ほかが片づけていれば何もしない */
async function withClaim(state, issue, fn) {
    const busy = state.tidyBusy || (state.tidyBusy = new Set());
    if (busy.has(issue)) return undefined;
    busy.add(issue);
    try { return await fn(); } finally { busy.delete(issue); }
}

/** 片づけを始める前に、残りを書いておく */
function begin(state, item, kind, { close, now, log }) {
    const left = ['status', ...(close ? ['close'] : []), 'label', 'worktree'];
    const entry = { kind, itemId: item.itemId || null, itemKind: item.kind || null, size: item.size || null, left, closeFails: 0, labelFails: 0, at: now };
    storeOf(state).entries[item.issue] = entry;
    save(state, log);
    return entry;
}

function drop(state, issue, log) {
    delete storeOf(state).entries[issue];
    save(state, log);
}

/** 閉じる。返事が切れたときは、閉じているかを読んでから決める（D28）。数えるのは、開いたままと分かった回だけ（D70） */
async function closeOnce(entry, issue, io) {
    try {
        await io.closeIssue(issue);
        return true;
    } catch (e) {
        io.log(`#${issue}: gh issue close failed: ${sanitizeForSurface(e.message)}`);
        if (isAuthError(e)) throw e;
    }
    let now;
    try { now = (await io.getIssueStates([issue]) || {})[issue]; } catch (e) {
        if (isAuthError(e)) throw e;
        return false;
    }
    if (now === 'OPEN') entry.closeFails += 1;
    return now === 'CLOSED';
}

/**
 * 残りを順に進める。Status を書けなければ、そこで止める（閉じる前に行を消す）。閉じられなくても、印と worktree は進める。
 * @param {object} state
 * @param {object} item Project の item（続きからのときは覚えから作ったもの）
 * @param {object} io { log, now（いまの時刻を返す関数）, writeStatus, closeIssue, getIssueStates, syncFaces, cleanup }
 * @returns {Promise<boolean>} 認証が切れていたら false（この回はやめる）
 */
async function runSteps(state, item, io) {
    const { issue } = item;
    const entry = storeOf(state).entries[issue];
    const done = (step) => { entry.left = entry.left.filter((s) => s !== step); save(state, io.log); };
    try {
        if (entry.left.includes('status')) {
            await io.writeStatus(item, CLOSE_INTENTS, entry.kind);
            item.status = 'Close';
            (state.tidied || (state.tidied = new Map())).set(issue, io.now()); // 始めた時刻でなく、書けた時刻
            done('status');
        }
        if (entry.left.includes('close')) {
            if (await closeOnce(entry, issue, io)) done('close');
            else save(state, io.log);
        }
        if (entry.left.includes('label')) {
            // 片づけは前進のしるし → 人間の番は解除。🙋 を両面から落とす（force 同期・#813）
            const ok = await io.syncFaces({ ...item, hitlLabel: false }, CLOSE_INTENTS) !== false;
            if (!ok) entry.labelFails += 1;
            if (ok || entry.labelFails >= LABEL_TRIES) done('label');
            else save(state, io.log);
        }
        // 終わった Issue の worktree とローカルブランチ（#1362・🧱 infra も対象）。失敗しても、片づけは止めない
        if (entry.left.includes('worktree')) { await io.cleanup(item); done('worktree'); }
    } catch (e) {
        io.log(`#${issue}: ${entry.kind === 'merged' ? 'merge progression' : 'closed reconcile'} failed: ${sanitizeForSurface(e.message)}`);
        if (isAuthError(e)) return false;
    }
    if (!entry.left.length) drop(state, issue, io.log);
    return true;
}

/**
 * 前の回の残りを続ける（M7）。GitHub のいまの様子を読んでから進め、読めない回は数えずに待つ。人間が開き直していたら
 * やめる（D29）。新しい PR が開いていたら、それがマージされるまで待つ。
 * @param {object[]} items Project の一覧（あれば、その item の Status も合わせて直す）
 * @param {object} state
 * @param {object} io {@link runSteps} のものと { getMergeFacts }
 */
async function resumeTidies(items, state, io) {
    for (const issue of Object.keys(storeOf(state).entries).map(Number)) {
        if (!mayTidy(state)) return;
        if (state.running && state.running.has(issue)) continue;
        const go = await withClaim(state, issue, async () => {
            const entry = storeOf(state).entries[issue];
            if (!entry) return true;
            let facts;
            try { facts = await io.getMergeFacts(issue); } catch (e) {
                io.log(`#${issue}: merge tidy: GitHub を読めないので、次の回に続ける: ${sanitizeForSurface(e.message)}`);
                return !isAuthError(e);
            }
            if (facts.reopened || (entry.kind === 'closed' && facts.state === 'OPEN')) {
                io.log(`#${issue}: 人間が開き直したので、片づけをやめる`);
                drop(state, issue, io.log);
                return true;
            }
            if (facts.state === 'CLOSED') entry.left = entry.left.filter((s) => s !== 'close');
            else if (entry.kind === 'merged' && !facts.merged) return true;
            const listed = (items || []).find((x) => x && x.issue === issue);
            // 印は、いま付いているものを読み直して外す（labels を渡さない）
            const item = { issue, itemId: entry.itemId, kind: entry.itemKind, size: entry.size, status: 'Close', aiStatus: null };
            const ok = await runSteps(state, item, io);
            if (listed && !(entry.left.includes('status'))) listed.status = 'Close';
            return ok;
        });
        if (go === false) return;
    }
}

/**
 * モニターに渡す、片づいていないもの（`GET /board` の `mergeTidies`）。`stuck` なら「GitHub で閉じてください」と頼む（D27）。
 * @param {object} state
 * @returns {Array<{issue:number, kind:string, left:string[], closeFails:number, stuck:boolean, at:number}>}
 */
function tidyView(state) {
    return Object.entries((state.mergeTidy && state.mergeTidy.entries) || {}).map(([n, e]) => ({
        issue: Number(n), kind: e.kind, left: e.left, closeFails: e.closeFails || 0, stuck: (e.closeFails || 0) >= STUCK_CLOSE_FAILS, at: e.at,
    }));
}

const hasTidy = (state, issue) => Boolean(storeOf(state).entries[issue]);

module.exports = {
    STUCK_CLOSE_FAILS, LABEL_TRIES, CLOSE_INTENTS, loadTidies, mayTidy, pausedTargets, tidiedSince, withClaim, begin, runSteps, resumeTidies, tidyView, hasTidy,
};
