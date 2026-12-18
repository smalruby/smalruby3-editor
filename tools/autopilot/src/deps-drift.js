'use strict';
/**
 * deps-drift.js — 共有の node_modules（main checkout）と develop の lock のずれの判断（Issue #4088）。
 *
 * なぜ: 軽量の worktree は root の node_modules を main へ symlink して共有する。develop の lock が
 * 変わったあと、ずれは worktree を作るときの warn と `check-deps` でしか分からず、誰も気づかないまま
 * 古い版でテストが流れ続けた（2026-12-14 に lock が変わり、12-18 まで気づかなかった）。
 * daemon が更新の確認のついでに比べ、ずれていればモニターの下の帯に札を出す。
 *
 * 直すこと（main で `npm ci`）は自動で流さない。node_modules は全 worktree で共有し、install を同時に
 * 走らせない決まりがあるため。人間待ち（🙋）にもせず、札と手順を出すだけにする。
 *
 * 純粋関数だけ（I/O・時計なし）。lock の読み取り・比べる時刻は daemon が渡す。
 */

const { compareInstalledToLock } = require('./lockfile');

/** 札とモーダルに出す理由の数の上限（件数は全部数える）。 */
const MAX_REASONS = 10;

/**
 * 直し方の手順（モーダルに出す）。自動では流さない。
 * @type {string[]}
 */
const DEPS_FIX_STEPS = Object.freeze([
    'ほかで npm install / npm ci が走っていないことを確かめる（worker の --full の worktree・人間の作業を含む。同時に走らせない）。',
    'main checkout（/app）の package-lock.json が origin/develop と同じかを確かめる（git -C /app diff --quiet origin/develop -- package-lock.json）。違えば先に /app の develop で git pull する（npm ci は /app の lock で入れるので、/app が古いままだと札は消えない）。',
    'main checkout（/app）で npm ci を 1 回流す。',
    'bin/autopilot-worktree check-deps . で一致したことを確かめる（次の確認で札も消える）。',
]);

/**
 * 比べ直すかを決める鍵。lock の blob（`git rev-parse <ref>:package-lock.json`）と、入っている版の
 * ファイルの更新時刻が同じなら、結果も同じなので比べ直さない（数 MB の JSON を 15 分ごとに読まない）。
 * @param {(string|null)} lockBlobId
 * @param {(number|null)} installedMtimeMs 入っている版のファイルの更新時刻（無ければ null）
 * @returns {(string|null)} 鍵（lock の blob が分からなければ null = いつも比べる）
 */
function depsDriftKey(lockBlobId, installedMtimeMs) {
    if (!lockBlobId) return null;
    return `${lockBlobId}:${installedMtimeMs == null ? 'none' : installedMtimeMs}`;
}

/**
 * 入っている版と lock から、モニターに出す状態を作る。
 * @param {object} args
 * @param {(object|null)} args.installed `node_modules/.package-lock.json` の中身（無ければ null）
 * @param {(object|null)} args.lock 比べる相手の `package-lock.json` の中身（読めなければ null）
 * @param {number} args.checkedAt 確かめた時刻（ms epoch）
 * @param {string} [args.ref] lock を読んだ ref（表示用。既定 `origin/develop`）
 * @param {(string|null)} [args.error] 読めなかった理由（サニタイズ済み）
 * @returns {{drift:boolean, count:number, reasons:string[], checkedAt:number, ref:string,
 *   error:(string|null), label:(string|null), title:(string|null), steps:string[]}}
 */
function depsDriftStatus({ installed, lock, checkedAt, ref = 'origin/develop', error = null }) {
    const base = { checkedAt, ref, error: error || null, steps: DEPS_FIX_STEPS };
    if (!lock || typeof lock !== 'object') {
        return { ...base, drift: false, count: 0, reasons: [], label: null, title: null,
            error: error || 'lock を読めない' };
    }
    let reasons;
    if (!installed || typeof installed !== 'object') {
        reasons = ['共有の node_modules に .package-lock.json が無い（npm ci をしていない）'];
    } else {
        reasons = compareInstalledToLock(installed, lock).reasons;
    }
    const count = reasons.length;
    if (count === 0) {
        return { ...base, drift: false, count: 0, reasons: [], label: null, title: null };
    }
    return {
        ...base,
        drift: true,
        count,
        reasons: reasons.slice(0, MAX_REASONS),
        label: `📦 依存のずれ（${count} 件）`,
        title: `共有の node_modules が ${ref} の package-lock.json と違う版です。押すと直し方`,
    };
}

module.exports = { MAX_REASONS, DEPS_FIX_STEPS, depsDriftKey, depsDriftStatus };
