/**
 * 高校の情報Ⅰのワークシート（プログラミング以外の単元）の PDF と、見た目を確かめる PNG を作る。
 *
 *   out/<名前>.pdf               … 生徒用（A4 縦・1 枚 = 1 つの題）
 *   out/<名前>-teacher.pdf       … 先生用（答えの赤字と教員用メモ）
 *   out/preview/<名前>[-teacher].png … 画面で見たときの全体（確認用）
 *
 * このディレクトリの *.html を全部描く（template.html・correspondence.html も。対応表は生徒用だけ）。
 * 1 枚の紙面（.sheet）から中身がはみ出したら、その名前を出して終了コード 1 で終える。out/ は git に入れない。
 * 実行: node assignments/src/hs-info1-worksheet/render.mjs [名前.html ...]
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertPublic } from '../check-public.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
assertPublic(DIR);
const OUT = `${DIR}/out`;
const PREVIEW = `${OUT}/preview`;
fs.mkdirSync(PREVIEW, { recursive: true });

const names = process.argv.slice(2).length
    ? process.argv.slice(2).map((f) => path.basename(f))
    : fs.readdirSync(DIR).filter((f) => f.endsWith('.html'));

const overflows = [];
const b = await chromium.launch({
    headless: true,
    channel: 'chromium',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'],
});
try {
    for (const name of names) {
        const base = name.replace(/\.html$/, '');
        const modes = name === 'correspondence.html' ? [false] : [false, true];
        for (const teacher of modes) {
            const suffix = teacher ? '-teacher' : '';
            const p = await b.newPage({ viewport: { width: 900, height: 1123 }, deviceScaleFactor: 2 });
            await p.goto(`file://${DIR}/${name}${teacher ? '?teacher' : ''}`, { waitUntil: 'load' });
            const over = await p.$$eval('.sheet', (sheets) =>
                sheets
                    .map((s, i) => ({ i: i + 1, over: s.scrollHeight - s.clientHeight }))
                    .filter((s) => s.over > 1),
            );
            for (const o of over) overflows.push(`${name}${suffix} sheet ${o.i}: ${o.over}px`);
            await p.screenshot({ path: `${PREVIEW}/${base}${suffix}.png`, fullPage: true });
            const file = `${OUT}/${base}${suffix}.pdf`;
            await p.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
            console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
            await p.close();
        }
    }
} finally {
    await b.close();
}
if (overflows.length) {
    console.error(`overflow (the content does not fit in A4):\n  ${overflows.join('\n  ')}`);
    process.exit(1);
}
console.log('done');
