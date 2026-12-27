#!/usr/bin/env node
/**
 * クラス管理の画面カタログ（docs/classroom/screens/）を保つ道具。
 *
 *   bin/screen-catalog check [<画面>…]   data-testid のずれを知らせる（知らせるだけ。いつも終了コード 0。--strict で 1）
 *   bin/screen-catalog shots <画面>…     その画面の画像だけを撮り直し、見た目が変わったものだけを残す
 *
 * <画面> はファイルの名前（例 student-seat）。shots は dev server（http://localhost:8601）が要る。
 * 環境変数 BASE で、ブランチのプレビューの URL も使える（API は撮影のスクリプトが偽の答えを返す）。
 * shots は devcontainer の中で動かす。Mac では文字の形が違い、どの画像も変わったことになるため（--any-host で試すことはできる）。
 */
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, symlinkSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {keepOldImage, missingInCatalog, parseCatalog, testIdsInSource, unknownInSource} from './catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCREENS = path.join(ROOT, 'docs/classroom/screens');
const SHOTS = 'docs/classroom/screenshots';
const VERIFY = path.join(ROOT, 'tools/playwright-verify');
const read = file => readFileSync(file, 'utf8');
const git = (...args) => execFileSync('git', args, {cwd: ROOT, maxBuffer: 1 << 28});

const names = () =>
    readdirSync(SCREENS)
        .filter(f => f.endsWith('.md') && f !== 'README.md')
        .map(f => f.slice(0, -3));

const pick = wanted => {
    const all = names();
    const bad = wanted.filter(w => !all.includes(w));
    if (bad.length) throw new Error(`画面が無い: ${bad.join(' ')}（ある画面: ${all.join(' ')}）`);
    return wanted.length ? wanted : all;
};

const check = args => {
    const strict = args.includes('--strict');
    const screens = pick(args.filter(a => !a.startsWith('--')));
    const files = git('ls-files', 'packages/scratch-gui/src/components', 'packages/scratch-gui/src/containers')
        .toString()
        .split('\n')
        .filter(f => /\.jsx?$/.test(f) && existsSync(path.join(ROOT, f)));
    const allSource = files.map(f => read(path.join(ROOT, f))).join('\n');
    // まだ移していない画面の名前は testing.md にある
    const documented = [
        ...names().flatMap(n => parseCatalog(read(path.join(SCREENS, `${n}.md`))).mentioned),
        ...parseCatalog(read(path.join(ROOT, 'docs/classroom/testing.md'))).mentioned,
    ];
    let count = 0;
    for (const name of screens) {
        const c = parseCatalog(read(path.join(SCREENS, `${name}.md`)));
        const out = [];
        for (const part of c.parts) {
            const file = files.find(f => f.endsWith(`/${part}`));
            if (!file) out.push(`部品のファイルが無い: ${part}`);
            else for (const id of missingInCatalog(testIdsInSource(read(path.join(ROOT, file))), documented)) out.push(`カタログに無い: ${id}（${part}）`);
        }
        for (const id of unknownInSource(c.testIds, allSource)) out.push(`コードに無い: ${id}`);
        for (const image of c.images) if (!existsSync(path.join(ROOT, SHOTS, image))) out.push(`画像が無い: ${image}`);
        if (out.length) console.log(`docs/classroom/screens/${name}.md\n${out.map(o => `  ${o}`).join('\n')}`);
        count += out.length;
    }
    console.log(count ? `screen-catalog: ずれが ${count} 件。画面を変えたなら、その画面のファイルを直してください` : `screen-catalog: ずれは無い（${screens.length} 画面）`);
    return strict && count ? 1 : 0;
};

/** 撮り直した画像を前のものと比べ、見た目が変わっていなければ前のものへ戻す */
const settleImage = (file, wanted) => {
    const abs = path.join(ROOT, file);
    if (!wanted) return git('checkout', '--', file) && 'ほかの画面の画像なので戻した';
    const require = createRequire(path.join(ROOT, 'package.json'));
    const {PNG} = require('pngjs');
    const module = require('pixelmatch');
    const pixelmatch = module.default || module;
    const old = git('show', `HEAD:${file}`);
    const before = PNG.sync.read(old);
    const after = PNG.sync.read(readFileSync(abs));
    const same = before.width === after.width && before.height === after.height;
    const changed = same ? pixelmatch(before.data, after.data, null, before.width, before.height, {threshold: 0.1}) : 0;
    if (!keepOldImage(before, after, changed)) return '変わった';
    writeFileSync(abs, old);
    return '見た目は同じなので、前の画像のまま';
};

/** 撮影の道具（playwright）。worktree には無いので、main の checkout に入れてあるものへ symlink する（gitignore 済み） */
const preparePlaywright = () => {
    const here = path.join(VERIFY, 'node_modules');
    if (existsSync(path.join(here, 'playwright'))) return;
    const main = path.dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir').toString().trim());
    const shared = path.join(main, 'tools/playwright-verify/node_modules');
    if (existsSync(here) || !existsSync(path.join(shared, 'playwright')))
        throw new Error('playwright が無い。main の checkout の tools/playwright-verify で npm install してください（同じ所の README.md）');
    symlinkSync(shared, here);
};

const shots = argv => {
    const args = argv.filter(a => a !== '--any-host');
    if (!existsSync('/.dockerenv') && !argv.includes('--any-host'))
        throw new Error('撮り直しは devcontainer の中で動かしてください（ホストでは文字の形が違い、どの画像も変わったことになる）');
    if (!args.length) throw new Error('撮り直す画面の名前を指定してください');
    if (git('status', '--porcelain', '--', SHOTS).toString().trim()) throw new Error(`${SHOTS} に、まだコミットしていない変更があります。先にコミットしてください`);
    const catalogs = pick(args).map(n => ({name: n, ...parseCatalog(read(path.join(SCREENS, `${n}.md`)))}));
    const scripts = [...new Set(catalogs.flatMap(c => c.scripts))].filter(s => s.startsWith('verify-') && existsSync(path.join(VERIFY, s)));
    if (!scripts.length) throw new Error('この画面には、撮り直すスクリプトがありません（ファイルの頭の「画像の撮り直し」）');
    preparePlaywright();
    let failed = 0;
    for (const script of scripts) {
        console.log(`▶ ${script}`);
        const r = spawnSync('node', [script], {cwd: VERIFY, stdio: 'inherit', env: {...process.env, DOCS_SHOTS: '1'}});
        if (r.status !== 0) failed++;
    }
    const wanted = new Set(catalogs.flatMap(c => c.images));
    const touched = git('status', '--porcelain', '--', SHOTS).toString().split('\n').filter(Boolean);
    if (!touched.length) console.log('変わった画像は無い');
    for (const line of touched) {
        const file = line.slice(3);
        console.log(`${path.basename(file)}: ${line.startsWith('??') ? '新しい画像' : settleImage(file, wanted.has(path.basename(file)))}`);
    }
    if (failed) console.log(`screen-catalog: ${failed} 本のスクリプトが失敗した。上の出力を確かめてください`);
    return failed ? 1 : 0;
};

const [command, ...args] = process.argv.slice(2);
try {
    if (command === 'check') process.exitCode = check(args);
    else if (command === 'shots') process.exitCode = shots(args);
    else {
        console.error('使い方: bin/screen-catalog check [--strict] [<画面>…] | bin/screen-catalog shots <画面>…');
        process.exitCode = 2;
    }
} catch (error) {
    console.error(`screen-catalog: ${error.message}`);
    process.exitCode = 2;
}
