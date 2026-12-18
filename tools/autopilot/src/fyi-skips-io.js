'use strict';
/**
 * fyi-skips-io.js — 見送った FYI の台帳の I/O（#3911 の P6）。判断は `fyi-skips.js`（純粋関数）。
 *
 * 置き場は daemon と同じ checkout（main checkout）の `tmp/autopilot-fyi-skips.jsonl`。worker は worktree で動くので、
 * 既定の root は git の共通のディレクトリ（`git rev-parse --git-common-dir`）の親にする（worktree をまたいで数えるため）。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const F = require('./fyi-skips');

/**
 * 台帳を置く checkout の root。`dir` が worktree でも main checkout を返す。git が無ければ `dir`。
 * @param {string} dir
 * @returns {string}
 */
function mainRootOf(dir) {
    try {
        const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir, encoding: 'utf8' }).trim();
        return path.dirname(common);
    } catch (e) {
        return dir;
    }
}

/** @param {string} root @returns {string} */
function fyiSkipsPath(root) { return path.join(root, F.FYI_SKIPS_FILE); }

/**
 * 台帳を読む。無ければ空。
 * @param {string} root
 * @returns {object[]}
 */
function readFyiSkips(root) {
    try {
        return F.parseFyiSkips(fs.readFileSync(fyiSkipsPath(root), 'utf8'));
    } catch (e) {
        return [];
    }
}

/**
 * 1 件を足す（1 行の追記）。
 * @param {string} root
 * @param {object} input {@link F.newFyiSkipEntry} の input
 * @param {number} nowMs
 * @returns {{ok:boolean, entry?:object, errors?:string[]}}
 */
function addFyiSkip(root, input, nowMs) {
    const entry = F.newFyiSkipEntry(input, { nowMs });
    const v = F.validateFyiSkip(entry);
    if (!v.ok) return { ok: false, errors: v.errors };
    const file = fyiSkipsPath(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
    return { ok: true, entry };
}

module.exports = { mainRootOf, fyiSkipsPath, readFyiSkips, addFyiSkip };
