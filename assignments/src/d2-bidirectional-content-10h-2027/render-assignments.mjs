/**
 * worksheet.html から「スモウルビー標準課題」用の時間ごとの PDF を作る。
 *
 *   out/assignments/chat-2027/<時間>/student/worksheet.pdf  … 生徒用（その時間のページだけ）
 *   out/assignments/chat-2027/<時間>/teacher/worksheet.pdf  … 先生用（答え・指導メモ入り）
 *   out/assignments/chat-2027/<時間>/<聞き手>/worksheet.pptx … 同じページの PowerPoint（Google スライドに直せる。../worksheet-slides.mjs）
 *   out/assignments/chat-2027/teacher/rubric.pdf            … 評価規準・ルーブリック（rubric.html から）
 *
 * out/assignments/ の下は、公開の置き場（assignments/<単元>/）と同じ形にする。出力先の out/ は git に入れない。
 * できた PDF は publish-assignments.py で `assignments/<単元>/v<版>/` と `assignments/<単元>/`（最新）へ置く。
 *
 * 紙面の画像は高解像度（deviceScaleFactor 6〜12）で撮ってあり、そのまま PDF にすると大きいので、
 * 印刷に要る解像度（紙面での大きさ × SCALE）まで縮めてから PDF にする。原本の HTML と画像は変えない。
 *
 * 実行: node assignments/src/d2-bidirectional-content-10h-2027/render-assignments.mjs [--slides-only]
 *   --slides-only: .pptx だけを作る（PDF と rubric.pdf を作り直さない）
 * 注意: chromium は channel 指定が必要（headless_shell はこの環境で SIGSEGV）。
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertPublic } from '../check-public.mjs';
import { writeWorksheetSlides } from '../worksheet-slides.mjs';
import { FIT_CSS } from './fit-css.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const UNIT = 'chat-2027';
const OUT = `${DIR}/out/assignments/${UNIT}`;

// 時間 → ワークシートの紙面（0〜13 の通し番号）。「困りごとカード」が 2 なので、紙面に印刷した番号 2〜12 は 1 つずつずれる
// （印刷した 5 ページ = 6）。前の時間の続きを使う時間にも、同じページを入れる（その時間の資料だけで授業ができるように）
const HOURS = [
    { name: 'find-someone', pages: [0, 1, 2] },
    { name: 'first-lessons', pages: [3] },
    { name: 'input-message', pages: [4, 5] },
    { name: 'mesh-connect', pages: [6] },
    { name: 'mesh-chat', pages: [6, 7] },
    { name: 'design', pages: [8, 9] },
    { name: 'build', pages: [10] },
    { name: 'debug', pages: [10] },
    { name: 'evaluate', pages: [11, 12] },
    { name: 'improve', pages: [12, 13] },
];
const SHEETS = 14;

// PowerPoint の記入欄のうち、この紙面だけの形（../worksheet-slides.mjs の measureFields）
const FIELDS = {
    boxes: '.w4 > div, .why .bx, .idea .wbox, .write:not(:has(.rules))', // 困りごとの枠・なぜなぜ図・出た考え
    lines: '.kadai .ln i', // 課題の文
    checks: '.card .lead', // 困りごとカードの「どこで見つけた？」
    blanks: '.card .ct span', // 困りごとカードの「年・組・番・氏名」
};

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
// キャラクターはスモウルビーのシマラビ・シマネコ（Scratch のキャラクターは CC0 にできない）。
assertPublic(DIR);

const HTML = `${DIR}/worksheet.html`;
const SLIDES_ONLY = process.argv.includes('--slides-only');

const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu', '--disable-web-security', '--allow-file-access-from-files'] });
try {
    await writeWorksheetSlides(b, {
        html: HTML,
        hours: HOURS,
        outDir: OUT,
        sheets: SHEETS,
        title: '双方向性のあるコンテンツのプログラミングによる問題解決 ワークシート',
        css: FIT_CSS,
        fields: FIELDS,
    });
    if (SLIDES_ONLY) {
        await b.close();
        console.log('done (slides only)');
        process.exit(0);
    }
    for (const teacher of [false, true]) {
        const p = await b.newPage({ viewport: { width: 1000, height: 1400 } });
        await p.goto(`file://${HTML}`, { waitUntil: 'load' });
        await p.addStyleTag({ content: FIT_CSS });
        await p.waitForTimeout(2000);
        await p.evaluate((t) => document.body.classList.toggle('teacher', t), teacher);
        await p.waitForTimeout(300);
        await downscaleImages(p);
        const n = await p.locator('.sheet').count();
        if (n !== SHEETS) throw new Error(`expected ${SHEETS} sheets, got ${n}`);
        // A4 縦 1 枚（794x1123px）を超えたページは、印刷で次のページへあふれる
        const over = await p.evaluate(() =>
            [...document.querySelectorAll('.sheet')].flatMap((s, i) => (s.getBoundingClientRect().height > 1124 ? [i] : [])),
        );
        if (over.length) throw new Error(`${teacher ? 'teacher' : 'student'} sheets taller than A4: ${over.join(', ')}`);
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

    // 評価規準・ルーブリック（rubric.html）も公開する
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
