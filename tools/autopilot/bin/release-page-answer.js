#!/usr/bin/env node
'use strict';
// SPDX-License-Identifier: MIT
/**
 * 確認ページ（#2474）で送られた答えを、トラッカーにリリース確認の結果のコメントとして Bot で書く。
 * release-check の worker が ArtifactData で読んだ db の文書（`answers/round-N` の中身）を JSON ファイルで渡す。
 *
 *   release-page-answer.js --issue N --answer answer.json [--repo o/r] [--source ai] [--pr <topic → develop の PR>]
 *
 * `--source ai` は、AI の回（`isAiReleaseRound`。NG が 0 になるまで・上限 4 回）で worker が自分で確かめた答え（同じ形のファイル）を、AI の結果として書く。
 *
 * 出力は 1 行の JSON（`{ok, action:'post'|'skip'|'none'|'incomplete'|'stale-version', round, ng}`）。action=none は送った答えが無い（下書き）。
 * action=incomplete は、人間の回なのに一部の観点にしか答えが無い（何も書かない。足りない観点は `missing`）。
 * action=stale-version は、前の版を見て送った答えで、そのあと `points` の観点に関わる所が変わった（何も書かない・#6078）。`--pr` を渡すと確かめる。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { postReleasePageAnswer } = require('../src/release-check-http');

function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : null;
}

const issue = Number(arg('issue'));
const file = arg('answer');
const repo = arg('repo') || process.env.AUTOPILOT_REPO || 'smalruby/smalruby3-editor';
const source = arg('source') === 'ai' ? 'ai' : null;
if (!Number.isInteger(issue) || issue <= 0 || !file) {
    process.stderr.write('usage: --issue <N> --answer <answer.json> [--repo o/r]\n');
    process.exit(2);
}
const answer = JSON.parse(fs.readFileSync(file, 'utf8'));
// 結果のコメントの「誰の確認か」はモニターと同じ担当（daemon の cfg.assignee と同じ env）
const assignee = process.env.AUTOPILOT_ASSIGNEE || null;
// 人間の回の答えを下書きの学びとしてためる置き場（#4512）。worker の worktree ではなく main checkout の tmp/
let repoRoot = null;
try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
    repoRoot = path.dirname(common);
} catch { /* git の外: ためない */ }
const log = (m) => process.stderr.write(`release-page-answer: ${m}\n`);
postReleasePageAnswer({ cfg: { repo, assignee, repoRoot }, log }, { issue, answer, source, pr: Number(arg('pr')) || null }).then((r) => {
    process.stdout.write(JSON.stringify(r) + '\n');
    process.exit(r.ok ? 0 : 1);
}).catch((e) => {
    process.stderr.write(`release-page-answer: ${e.message}\n`);
    process.exit(1);
});
