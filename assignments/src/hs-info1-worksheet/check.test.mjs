/**
 * 高校の情報Ⅰのワークシート（プログラミング以外）の原本の形を確かめる。
 * 実行: node --test assignments/src/hs-info1-worksheet/check.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertPublic } from '../check-public.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(DIR, name), 'utf8');
const worksheets = fs
    .readdirSync(DIR)
    .filter((f) => /^w\d{2}-.+\.html$/.test(f))
    .sort();

test('has the template, the shared css and the correspondence table', () => {
    for (const name of ['template.html', 'worksheet.css', 'correspondence.html', 'render.mjs']) {
        assert.ok(fs.existsSync(path.join(DIR, name)), `${name} is missing`);
    }
});

test('has the five worksheets of the issue', () => {
    assert.deepEqual(worksheets, [
        'w01-binary.html',
        'w02-data-analysis.html',
        'w03-open-data.html',
        'w04-information-system.html',
        'w05-random-simulation.html',
    ]);
});

test('every worksheet uses the shared css, says CC0 and has teacher answers', () => {
    for (const name of ['template.html', ...worksheets]) {
        const html = read(name);
        assert.match(html, /<link rel="stylesheet" href="worksheet\.css">/, `${name}: css`);
        assert.match(html, /CC0 1\.0/, `${name}: CC0`);
        assert.match(html, /class="teacher-note"/, `${name}: teacher note`);
        assert.match(html, /<script src="worksheet\.js"><\/script>/, `${name}: toggle script`);
    }
    for (const name of worksheets) {
        assert.match(read(name), /class="ans/, `${name}: answers for teachers`);
    }
});

test('every worksheet states the three curriculum references in its footer', () => {
    for (const name of worksheets) {
        const foot = read(name).match(/<div class="foot">([\s\S]*?)<\/div>/g) || [];
        assert.ok(foot.length > 0, `${name}: footer`);
        for (const f of foot) {
            assert.match(f, /研修用教材 第 \d 章/, `${name}: training material chapter`);
            assert.match(f, /学習指導要領 \(\d\)/, `${name}: current course of study`);
            assert.match(f, /次の情報Ⅰ（仮称）\(\d\)/, `${name}: next course of study`);
        }
    }
});

test('the correspondence table links every worksheet', () => {
    const table = read('correspondence.html');
    for (const name of worksheets) {
        assert.ok(table.includes(`href="${name}"`), `${name} is not in correspondence.html`);
    }
    for (const chapter of [1, 2, 3, 4]) {
        assert.ok(table.includes(`第 ${chapter} 章`), `chapter ${chapter} is not in correspondence.html`);
    }
});

test('the sources have no words that must not be public', () => {
    assert.doesNotThrow(() => assertPublic(DIR));
});
