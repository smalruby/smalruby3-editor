'use strict';
// SPDX-License-Identifier: MIT
/** release-timing-io.js — リリース確認の人間の回にかかった時間の記録の読み書き（判断は release-timing.js）。 */
const fs = require('fs');
const path = require('path');
const { addTimingRecord } = require('./release-timing');

/** 記録の置き場。worker の worktree ではなく main checkout の状態の置き場にそろえる */
function timingPath(repoRoot, env = process.env) {
    return path.join(env.AUTOPILOT_STATE_DIR || path.join(repoRoot, 'tmp', 'autopilot-state'), 'release-timing.json');
}

/** 記録を読む。ファイルが無ければ空。壊れているときは投げる（空として上書きして消さない） */
function loadTimingRecords(repoRoot, env = process.env) {
    let text;
    try { text = fs.readFileSync(timingPath(repoRoot, env), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    const v = JSON.parse(text);
    if (!v || !Array.isArray(v.records)) throw new Error('release-timing.json の形が違います');
    return v.records;
}

/** 記録を 1 件足して保存する。途中で止まっても壊れないよう、別の名前で書いてから置きかえる */
function saveTimingRecord(repoRoot, r, env = process.env) {
    const next = addTimingRecord(loadTimingRecords(repoRoot, env), r);
    if (!next.changed) return false;
    const file = timingPath(repoRoot, env);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ schema: 1, records: next.records }, null, 2));
    fs.renameSync(tmp, file);
    return true;
}

module.exports = { timingPath, loadTimingRecords, saveTimingRecord };
