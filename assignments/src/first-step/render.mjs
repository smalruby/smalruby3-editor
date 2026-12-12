/**
 * 「はじめの一歩」の資料の PDF と、見た目を確かめる PNG を作る。
 *
 *   out/assignments/kyou-kara-programmer/first-step/student/map.pdf     … スモウルビーの地図（A4 横・1 枚）
 *   out/assignments/kyou-kara-programmer/first-step/teacher/script.pdf  … 最初の 5 分の台本（先生用・A4 縦・1 枚）
 *   out/preview/map.png, out/preview/script.png … 見た目の確認用
 *
 * out/ は git に入れない。できた PDF は publish.py で assignments/ へ置く。
 * 実行: node assignments/src/first-step/render.mjs
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertPublic } from '../check-public.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
assertPublic(DIR);
// out/assignments/ の下は、公開の置き場（assignments/<単元>/<時間>/）と同じ形にする
const OUT = `${DIR}/out/assignments/kyou-kara-programmer/first-step`;
const PREVIEW = `${DIR}/out/preview`;
fs.mkdirSync(`${OUT}/student`, { recursive: true });
fs.mkdirSync(`${OUT}/teacher`, { recursive: true });
fs.mkdirSync(PREVIEW, { recursive: true });

// 紙面上の大きさに対して残す画素の倍率（3 ≒ 288dpi）。写真は 2 倍で撮ってあるので、地図ではほぼそのまま
const SCALE = 3;
const downscaleImages = (page) =>
    page.evaluate(async (scale) => {
        for (const img of [...document.querySelectorAll('img')]) {
            const r = img.getBoundingClientRect();
            if (!img.naturalWidth || !r.width) continue;
            const w = Math.round(r.width * scale);
            if (img.naturalWidth <= w * 1.1) continue;
            const c = document.createElement('canvas');
            c.width = w;
            c.height = Math.round((img.naturalHeight * w) / img.naturalWidth);
            const ctx = c.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, c.width, c.height);
            await new Promise((res) => {
                img.onload = res;
                img.src = c.toDataURL('image/png');
            });
        }
    }, SCALE);

const PAGES = [
    { html: 'map.html', pdf: 'student/map.pdf', png: 'map.png', width: 1123, height: 794, landscape: true },
    { html: 'script.html', pdf: 'teacher/script.pdf', png: 'script.png', width: 794, height: 1123, landscape: false },
];

const b = await chromium.launch({
    headless: true,
    channel: 'chromium',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'],
});
try {
    for (const pg of PAGES) {
        const p = await b.newPage({ viewport: { width: pg.width, height: pg.height }, deviceScaleFactor: 2 });
        await p.goto(`file://${DIR}/${pg.html}`, { waitUntil: 'load' });
        if (pg.html === 'map.html') await p.waitForSelector('body[data-ready="1"]');
        await p.waitForTimeout(500);
        // 1 枚に収まっているか（はみ出したら止める）
        const over = await p.evaluate(() => {
            const s = document.querySelector('.sheet');
            return [...s.querySelectorAll('*')].filter((el) => {
                const r = el.getBoundingClientRect();
                const sr = s.getBoundingClientRect();
                return r.height > 0 && (r.bottom > sr.bottom + 0.5 || r.right > sr.right + 0.5);
            }).map((el) => el.className || el.tagName);
        });
        if (over.length && !process.env.FORCE) throw new Error(`${pg.html}: overflows the page: ${over.join(', ')}`);
        await p.screenshot({ path: `${PREVIEW}/${pg.png}` });
        await downscaleImages(p);
        const file = `${OUT}/${pg.pdf}`;
        await p.pdf({ path: file, format: 'A4', landscape: pg.landscape, printBackground: true, preferCSSPageSize: true });
        console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
        await p.close();
    }
} finally {
    await b.close();
}
console.log('done');
