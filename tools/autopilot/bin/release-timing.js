#!/usr/bin/env node
'use strict';
// SPDX-License-Identifier: MIT
/**
 * リリース確認の人間の回にかかった時間を、EPIC・round ごとの表で出す（読むだけ）。
 *
 *   release-timing.js [--epic N] [--json]
 *
 * 人間の作業の時刻なので、出力を公開の Issue・PR に貼らない。
 */
const path = require('path');
const { execFileSync } = require('child_process');
const { summarizeTiming, renderTimingTable } = require('../src/release-timing');
const { loadTimingRecords } = require('../src/release-timing-io');

const i = process.argv.indexOf('--epic');
const epic = i > 0 ? Number(process.argv[i + 1]) : null;
if (i > 0 && !(Number.isInteger(epic) && epic > 0)) {
    process.stderr.write('usage: release-timing.js [--epic <N>] [--json]\n');
    process.exit(2);
}
const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: __dirname, encoding: 'utf8' }).trim();
const summary = summarizeTiming(loadTimingRecords(path.dirname(common)).filter((r) => epic == null || r.epic === epic));
if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
else process.stdout.write(summary.length ? `${renderTimingTable(summary)}\n` : '記録はまだありません。\n');
