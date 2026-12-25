/**
 * 「日本語の表記と Python の対応表」の PDF と、見た目を確かめる PNG を作る。
 *
 *   out/hs-ja-python.pdf                   … 対応表（A4 縦・2 枚）
 *   out/preview/page-1.png, page-2.png     … 見た目の確認用
 *
 * 先に build.mjs で table.json から table.html を作り直す。out/ は git に入れない。
 * 高校の単元のワークシートができたら、その単元の公開スクリプトがこの PDF を資料に入れる。
 * 実行: node assignments/src/hs-ja-python/render.mjs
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

const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu'] });
try {
    const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
    await p.goto(`file://${DIR}/table.html`, { waitUntil: 'load' });
    await p.waitForTimeout(300);
    // どのページも 1 枚に収まっているか（はみ出したら止める）
    const over = await p.evaluate(() =>
        [...document.querySelectorAll('.sheet')].flatMap((s, i) => {
            const sr = s.getBoundingClientRect();
            const foot = s.querySelector('.foot').getBoundingClientRect();
            return [...s.querySelectorAll('table, ul, pre')]
                .filter((el) => {
                    const r = el.getBoundingClientRect();
                    return r.bottom > foot.top - 2 || r.right > sr.right + 0.5 || el.scrollWidth > el.clientWidth + 1;
                })
                .map((el) => `page ${i + 1}: ${el.tagName}`);
        }),
    );
    if (over.length && !process.env.FORCE) throw new Error(`table.html overflows: ${over.join(', ')}`);
    const sheets = await p.$$('.sheet');
    for (const [i, s] of sheets.entries()) await s.screenshot({ path: `${PREVIEW}/page-${i + 1}.png` });
    const file = `${OUT}/hs-ja-python.pdf`;
    await p.pdf({ path: file, format: 'A4', printBackground: true, preferCSSPageSize: true });
    console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
} finally {
    await b.close();
}
console.log('done');
