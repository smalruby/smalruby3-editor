/**
 * worksheet.html から印刷用の成果物を生成する。
 *
 *   生徒用（既定）  → out/preview/worksheet-preview.pdf   + out/preview/preview-pages/page-NN.png
 *   先生用（答え入り）→ out/preview/worksheet-teacher.pdf  + out/preview/preview-teacher/page-NN.png
 *
 * 各シートの実測高さも出力する。**794x1123px が A4 縦 1 枚**で、これを超えたページは
 * 印刷時に次ページへあふれる（コンテンツの上限はおよそ 1070px）。
 *
 * 実行: node assignments/src/d2-bidirectional-content-10h-2027/render-preview.mjs
 * あふれているページがあれば、終了コード 1 で終わる。
 * 注意: chromium は channel 指定が必要（headless_shell はこの環境で SIGSEGV）。
 *       起動が稀に落ちるので失敗したら再実行する。
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FIT_CSS } from './fit-css.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
// 確認用の生成物は out/preview/ に書く（git に入れない）
const PREVIEW = `${DIR}/out/preview`;
const MODES = [
    { name: '生徒用', teacher: false, pdf: `${PREVIEW}/worksheet-preview.pdf`, pages: `${PREVIEW}/preview-pages` },
    { name: '先生用', teacher: true, pdf: `${PREVIEW}/worksheet-teacher.pdf`, pages: `${PREVIEW}/preview-teacher` },
];

let failed = false;
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu'] });

for (const m of MODES) {
    fs.mkdirSync(m.pages, { recursive: true });
    const p = await b.newPage({ viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 1.5 });
    await p.goto(`file://${DIR}/worksheet.html`, { waitUntil: 'load' });
    await p.addStyleTag({ content: FIT_CSS });
    await p.waitForTimeout(2500);
    // 先生用は body.teacher（答えが赤字で出て、ふりかえり枠が指導メモに入れ替わる）
    await p.evaluate((t) => document.body.classList.toggle('teacher', t), m.teacher);
    await p.waitForTimeout(500);

    const n = await p.locator('.sheet').count();
    console.log(`=== ${m.name}（${n} ページ）`);
    const over = [];
    for (let i = 0; i < n; i++) {
        const s = p.locator('.sheet').nth(i);
        const bb = await s.boundingBox();
        if (bb.height > 1124) over.push(i);
        console.log(`  page ${String(i).padStart(2, '0')}: ${Math.round(bb.width)}x${Math.round(bb.height)}` +
            (bb.height > 1124 ? '  <= A4 1 枚を超過' : ''));
        await s.screenshot({ path: `${m.pages}/page-${String(i).padStart(2, '0')}.png` });
    }
    await p.pdf({ path: m.pdf, format: 'A4', printBackground: true });
    console.log(`  → ${m.pdf}`);
    if (over.length) {
        console.log(`  ⚠️ あふれているページ: ${over.join(', ')}`);
        failed = true;
    }
    await p.close();
}

await b.close();
if (failed) process.exit(1);
console.log('done');
