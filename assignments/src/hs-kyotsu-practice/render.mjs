/**
 * 「共通テストの形の練習問題」の PDF と、見た目を確かめる PNG を作る。
 *
 *   out/hs-kyotsu-practice.pdf           … 生徒用（1 セット = A4 縦 1 枚）
 *   out/hs-kyotsu-practice-answers.pdf   … 先生用の答えと解説
 *   out/preview/<practice|answers>-<N>.png … 見た目の確認用
 *
 * 先に build.mjs で problems.json から HTML を作り直す。out/ は git に入れない。
 * 高校の単元ができたら、その単元の公開スクリプトがこの PDF を資料に入れる。
 * 実行: node assignments/src/hs-kyotsu-practice/render.mjs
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

const FILES = [
    { html: 'practice.html', pdf: 'hs-kyotsu-practice.pdf', png: 'practice' },
    { html: 'answers.html', pdf: 'hs-kyotsu-practice-answers.pdf', png: 'answers' },
];

const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu'] });
try {
    for (const f of FILES) {
        const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
        await p.goto(`file://${DIR}/${f.html}`, { waitUntil: 'load' });
        await p.waitForTimeout(300);
        // どのページも 1 枚に収まっているか（はみ出したら止める）
        const over = await p.evaluate(() =>
            [...document.querySelectorAll('.sheet')].flatMap((s, i) => {
                const sr = s.getBoundingClientRect();
                const foot = s.querySelector('.foot').getBoundingClientRect();
                return [...s.children]
                    .filter((el) => !el.classList.contains('foot'))
                    .filter((el) => {
                        const r = el.getBoundingClientRect();
                        return r.bottom > foot.top - 2 || r.right > sr.right + 0.5 || el.scrollWidth > el.clientWidth + 1;
                    })
                    .map((el) => `page ${i + 1}: ${el.tagName}.${el.className}`);
            }),
        );
        if (over.length && !process.env.FORCE) throw new Error(`${f.html} overflows: ${over.join(', ')}`);
        const sheets = await p.$$('.sheet');
        for (const [i, s] of sheets.entries()) await s.screenshot({ path: `${PREVIEW}/${f.png}-${i + 1}.png` });
        const file = `${OUT}/${f.pdf}`;
        await p.pdf({ path: file, format: 'A4', printBackground: true, preferCSSPageSize: true });
        console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
        await p.close();
    }
} finally {
    await b.close();
}
console.log('done');
