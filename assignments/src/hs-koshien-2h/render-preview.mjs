/**
 * worksheet.html から印刷用の成果物を生成する。
 *
 *   生徒用（既定）  → out/preview/worksheet-preview.pdf   + out/preview/preview-pages/page-NN.png
 *   先生用（答え入り）→ out/preview/worksheet-teacher.pdf  + out/preview/preview-teacher/page-NN.png
 *
 * 各シートの実測高さも出力する。**794x1123px が A4 縦 1 枚**で、これを超えたページは
 * 印刷時に次ページへあふれる（コンテンツの上限はおよそ 1070px）。
 *
 * 実行: node assignments/src/hs-koshien-2h/render-preview.mjs
 * 注意: chromium は channel 指定が必要（headless_shell はこの環境で SIGSEGV）。
 *       起動が稀に落ちるので失敗したら再実行する。
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
// 確認用の生成物は out/preview/ に書く（git に入れない）
const PREVIEW = `${DIR}/out/preview`;
const MODES = [
    { name: '生徒用', teacher: false, pdf: `${PREVIEW}/worksheet-preview.pdf`, pages: `${PREVIEW}/preview-pages` },
    { name: '先生用', teacher: true, pdf: `${PREVIEW}/worksheet-teacher.pdf`, pages: `${PREVIEW}/preview-teacher` },
];

const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu'] });

for (const m of MODES) {
    fs.mkdirSync(m.pages, { recursive: true });
    const p = await b.newPage({ viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 1.5 });
    await p.goto(`file://${DIR}/worksheet.html`, { waitUntil: 'load' });
    await p.waitForTimeout(2500);
    // mock-maps.js が読めないと、練習マップが白紙の方眼のままになる
    const maps = await p.evaluate(() => (window.KOSHIEN_MAPS || []).length);
    if (!maps) throw new Error('practice maps were not loaded from mock-maps.js');
    // 先生用は body.teacher（答えが赤字で出て、ふりかえり枠が指導メモに入れ替わる）
    await p.evaluate((t) => document.body.classList.toggle('teacher', t), m.teacher);
    await p.waitForTimeout(500);

    const n = await p.locator('.sheet').count();
    console.log(`=== ${m.name}（${n} ページ）`);
    let over = [];
    for (let i = 0; i < n; i++) {
        const s = p.locator('.sheet').nth(i);
        const bb = await s.boundingBox();
        if (bb.height > 1124) over.push(i);
        console.log(`  page ${String(i).padStart(2, '0')}: ${Math.round(bb.width)}x${Math.round(bb.height)}` +
            (bb.height > 1124 ? '  <= A4 1 枚を超過' : ''));
        await s.screenshot({ path: `${m.pages}/page-${String(i).padStart(2, '0')}.png` });
    }
    // 方眼の左右の余白（.side）は position:absolute なので、文があふれてもページの高さに出ない。枠と比べて確かめる
    const sideOver = await p.evaluate(() =>
        [...document.querySelectorAll('.big-box .side')]
            .filter((s) => s.getBoundingClientRect().bottom > s.parentElement.getBoundingClientRect().bottom ||
                s.scrollWidth > s.clientWidth)
            .map((s) => s.textContent.trim().slice(0, 20)));
    await p.pdf({ path: m.pdf, format: 'A4', printBackground: true });
    console.log(`  → ${m.pdf}`);
    if (over.length) console.log(`  ⚠️ あふれているページ: ${over.join(', ')}`);
    if (sideOver.length) console.log(`  ⚠️ 方眼の枠からあふれている余白の文: ${sideOver.join(' / ')}`);
    await p.close();
}

await b.close();
console.log('done');
