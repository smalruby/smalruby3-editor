#!/usr/bin/env node
'use strict';
// SPDX-License-Identifier: MIT
/**
 * リリース確認の確認ページ（#2474）のデータの下書きと HTML を作る。release-check の worker が使う。
 *
 *   release-page-render.js --comments comments.json --epic N [--title T] [--repo o/r] [--pr N] [--pr-url U] [--monitor-url U]
 *     [--evaluations evaluations.json] [--version <PR の headRefOid>] --draft data.json
 *       トラッカーの会話コメント（REST の JSON 配列）から、テンプレートのデータの下書きを書く。
 *       観点の相談（#5319）か、新しい決定待ち（#5331）に AI の評価が無ければ、理由を出して終了コード 1 で止まる。
 *       決定待ちのまとめコメントは daemon だけが書くので、足りない評価は --evaluations（`{"D3":{"teacher","student","basis"}}`）で補う
 *   release-page-render.js --data data.json --out page.html [--template template.html]
 *       データをテンプレートに埋め込んで HTML を書く
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { draftReleasePageData, pageDecisionProblems, renderReleasePageHtml } = require('../src/release-page');
const { loadTimingRecords } = require('../src/release-timing-io');
const { consultationProblems, releaseCheckView } = require('../src/release-check');

function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : null;
}

const comments = arg('comments');
const draft = arg('draft');
const data = arg('data');
const out = arg('out');
const template = arg('template') || process.env.AUTOPILOT_RELEASE_PAGE_TEMPLATE
    || path.join(__dirname, '..', 'templates', 'release-check', 'template.html');

if (comments && draft) {
    const epic = Number(arg('epic'));
    if (!Number.isInteger(epic) || epic <= 0) {
        process.stderr.write('--epic (positive integer) required\n');
        process.exit(2);
    }
    const commentList = JSON.parse(fs.readFileSync(comments, 'utf8'));
    // 評価の無い相談を人間に出さない（#5319）。観点のコメントを直してから、下書きを作り直す
    const { check } = releaseCheckView(commentList);
    const pointProblems = check ? consultationProblems(check.points) : [];
    const pr = arg('pr');
    const evaluations = arg('evaluations');
    // めやすの時間は前の確認の記録から出す。読めなくても、めやすを出さないだけでページは作る
    let timingRecords = [];
    try {
        const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
        timingRecords = loadTimingRecords(path.dirname(common));
    } catch (e) { process.stderr.write(`release-page-render: no timing records: ${e.message}\n`); }
    const d = draftReleasePageData({
        timingRecords,
        epic, title: arg('title') || '', repo: arg('repo') || process.env.AUTOPILOT_REPO || '',
        comments: commentList,
        version: arg('version'), // 見ている版。前の版を見て送った答えを断るために、ページの答えに付ける（#6078）
        prNumber: pr && /^\d+$/.test(pr) ? Number(pr) : null, prUrl: arg('pr-url'), generatedAt: new Date().toISOString(),
        // 送ったあとの「モニターで開く」（#2687）。daemon が AUTOPILOT_MONITOR_URL で渡す
        monitorUrl: arg('monitor-url') || process.env.AUTOPILOT_MONITOR_URL || null,
        evaluations: evaluations ? JSON.parse(fs.readFileSync(evaluations, 'utf8')) : null,
    });
    const decisionProblems = pageDecisionProblems(d);
    if (pointProblems.length || decisionProblems.length) {
        const lines = ['評価の無い相談があるので、確認ページを作らない。'];
        if (pointProblems.length) lines.push('観点のコメントを直してから流し直す:', ...pointProblems);
        if (decisionProblems.length) lines.push('決定待ち（D<番号>）の評価を JSON に書き、--evaluations で渡して流し直す:', ...decisionProblems);
        process.stderr.write(`${lines.join('\n')}\n`);
        process.exit(1);
    }
    fs.writeFileSync(draft, JSON.stringify(d, null, 2));
    process.stdout.write(`draft: ${draft} (round ${d.round}, points ${d.points.length}, decisions ${d.decisions.length})\n`);
} else if (data && out) {
    const d = JSON.parse(fs.readFileSync(data, 'utf8'));
    fs.writeFileSync(out, renderReleasePageHtml(fs.readFileSync(template, 'utf8'), d));
    process.stdout.write(`html: ${out}\n`);
} else {
    process.stderr.write('usage: --comments <comments.json> --epic <N> --draft <data.json> | --data <data.json> --out <page.html>\n');
    process.exit(2);
}
