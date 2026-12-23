#!/usr/bin/env node
'use strict';
// SPDX-License-Identifier: MIT
/**
 * 学びの見直しのページ（#4488）の HTML を作る・送られた答えから次の段を決める。learnings-review の worker が使う。
 *
 *   learnings-review-page.js --data data.json --out page.html [--template template.html]
 *       データを確かめて（normalizeLearningsReviewPage）テンプレートに埋め込み、確かめたデータを data.json に書き戻す
 *   learnings-review-page.js --data data.json --answer answer.json
 *       ArtifactData で読んだ db の文書（answers/round-N の中身）から次の段（wait / revise / pr）を 1 行の JSON で出す
 */
const fs = require('fs');
const path = require('path');
const L = require('../src/learnings');
const { embedTemplateData } = require('../src/current-status');

function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : null;
}

const dataFile = arg('data');
const out = arg('out');
const answerFile = arg('answer');
if (!dataFile || (!out && !answerFile)) {
    process.stderr.write('usage: --data <data.json> (--out <page.html> | --answer <answer.json>)\n');
    process.exit(2);
}
const page = L.normalizeLearningsReviewPage(JSON.parse(fs.readFileSync(dataFile, 'utf8')));
if (!page.ok) {
    process.stderr.write(`invalid page data: ${page.errors.join('; ')}\n`);
    process.exit(1);
}
if (out) {
    const template = arg('template') || path.join(__dirname, '..', 'templates', 'learnings-review', 'template.html');
    fs.writeFileSync(out, embedTemplateData(fs.readFileSync(template, 'utf8'), L.LEARNINGS_REVIEW_TOKEN, page.data));
    fs.writeFileSync(dataFile, JSON.stringify(page.data, null, 2));
    process.stdout.write(`html: ${out} (round ${page.data.round}, rows ${page.data.learnings.length})\n`);
} else {
    const doc = JSON.parse(fs.readFileSync(answerFile, 'utf8'));
    const answer = L.normalizeLearningsReviewAnswer(doc, page.data.round);
    process.stdout.write(JSON.stringify({ round: page.data.round, answer, ...L.learningsReviewNextStep(answer, page.data) }) + '\n');
}
