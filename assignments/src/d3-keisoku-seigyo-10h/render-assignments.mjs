/**
 * worksheet.html から「スモウルビー標準課題」用の時間ごとの PDF を作る。
 *
 *   out/assignments/sensor-control/<時間>/student/worksheet.pdf  … 生徒用（その時間のページだけ）
 *   out/assignments/sensor-control/<時間>/teacher/worksheet.pdf  … 先生用（答え・指導メモ入り）
 *   out/assignments/sensor-control/<時間>/<聞き手>/worksheet.pptx … 同じページの PowerPoint（Google スライドに直せる。../worksheet-slides.mjs）
 *   out/assignments/sensor-control/teacher/rubric.pdf            … 評価規準・ルーブリック（rubric.html から）
 *
 * out/assignments/ の下は、公開の置き場（assignments/<単元>/）と同じ形にする。出力先の out/ は git に入れない。
 * できた PDF は publish-assignments.py で `assignments/<単元>/v<版>/` と `assignments/<単元>/`（最新）へ置く。
 *
 * 紙面の画像は高解像度（deviceScaleFactor 6〜12）で撮ってあり、そのまま PDF にすると大きいので、
 * 印刷に要る解像度（紙面での大きさ × SCALE）まで縮めてから PDF にする。原本の HTML と画像は変えない。
 *
 * 実行: node assignments/src/d3-keisoku-seigyo-10h/render-assignments.mjs [--slides-only]
 *   --slides-only: .pptx だけを作る（PDF と rubric.pdf を作り直さない）
 * 注意: chromium は channel 指定が必要（headless_shell はこの環境で SIGSEGV）。
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertPublic } from '../check-public.mjs';
import { writeWorksheetSlides } from '../worksheet-slides.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const UNIT = 'sensor-control';
const OUT = `${DIR}/out/assignments/${UNIT}`;

// 課題 → ワークシートのページ（0〜12 の通し番号）。第 1〜5 時は 1 時間が 1 つの課題、
// 問題解決の第 6〜10 時（8〜12 ページ）は 1 つの課題（5 時間）
const HOURS = [
    { name: 'intro', pages: [0, 1, 2] },
    { name: 'sensor-led', pages: [3, 4] },
    { name: 'auto-light', pages: [5] },
    { name: 'motor', pages: [6] },
    { name: 'iot', pages: [7] },
    { name: 'problem-solving', pages: [8, 9, 10, 11, 12] },
];

// 紙面上の大きさ（CSS px）に対して何倍の画素を残すか。3 ≒ 288dpi
const SCALE = 3;

const downscaleImages = async (page) => {
    await page.evaluate(async (scale) => {
        const imgs = [...document.querySelectorAll('img')];
        for (const img of imgs) {
            if (!img.complete || !img.naturalWidth) continue;
            if (img.src.endsWith('.svg')) continue;
            const r = img.getBoundingClientRect();
            if (!r.width) continue;
            const w = Math.round(r.width * scale);
            if (img.naturalWidth <= w * 1.1) continue;
            const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, w, h);
            const url = c.toDataURL('image/png');
            await new Promise((res) => {
                img.onload = res;
                img.src = url;
            });
        }
    }, SCALE);
};

// 標準課題は CC0 で公開する。公開しない資料への参照は原本に書かない（../check-public.mjs が検査する）。
// この単元は見本の作品のファイル名も書かない（check-public.mjs の UNIT_EXTRA）。
assertPublic(DIR);

const HTML = `${DIR}/worksheet.html`;
const SLIDES_ONLY = process.argv.includes('--slides-only');

const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu', '--disable-web-security', '--allow-file-access-from-files'] });
try {
    await writeWorksheetSlides(b, { html: HTML, hours: HOURS, outDir: OUT, sheets: 13, title: '計測・制御のプログラミングによる問題解決 ワークシート' });
    if (SLIDES_ONLY) {
        await b.close();
        console.log('done (slides only)');
        process.exit(0);
    }
    for (const teacher of [false, true]) {
        const p = await b.newPage({ viewport: { width: 1000, height: 1400 } });
        await p.goto(`file://${HTML}`, { waitUntil: 'load' });
        await p.waitForTimeout(2000);
        await p.evaluate((t) => document.body.classList.toggle('teacher', t), teacher);
        await p.waitForTimeout(300);
        await downscaleImages(p);
        const n = await p.locator('.sheet').count();
        if (n !== 13) throw new Error(`expected 13 sheets, got ${n}`);
        for (const h of HOURS) {
            const dir = `${OUT}/${h.name}/${teacher ? 'teacher' : 'student'}`;
            fs.mkdirSync(dir, { recursive: true });
            await p.evaluate((pages) => {
                document.querySelectorAll('.sheet').forEach((s, i) => {
                    s.style.display = pages.includes(i) ? '' : 'none';
                    // 最後に見せるページの後ろで改ページしない（白紙ページ防止）
                    s.style.pageBreakAfter = i === pages[pages.length - 1] ? 'auto' : '';
                });
            }, h.pages);
            const file = `${dir}/worksheet.pdf`;
            await p.pdf({ path: file, format: 'A4', printBackground: true });
            console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
        }
        await p.close();
    }

    // 評価規準・ルーブリック（rubric.html）
    const rubric = `${DIR}/rubric.html`;
    if (fs.existsSync(rubric)) {
        const p = await b.newPage();
        await p.goto(`file://${rubric}`, { waitUntil: 'load' });
        fs.mkdirSync(`${OUT}/teacher`, { recursive: true });
        const file = `${OUT}/teacher/rubric.pdf`;
        await p.pdf({ path: file, format: 'A4', printBackground: true, preferCSSPageSize: true });
        console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
        await p.close();
    }
} finally {
    await b.close();
}
console.log('done');
