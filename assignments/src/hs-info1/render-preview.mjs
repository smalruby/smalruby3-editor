/**
 * 高校「情報I」の 2 単元の原本（ワークシート・評価規準）を PDF と PNG にして、A4 1 枚に収まるかを確かめる。
 *
 *   <単元>/out/preview/worksheet-student.pdf  + student/page-NN.png（生徒用）
 *   <単元>/out/preview/worksheet-teacher.pdf  + teacher/page-NN.png（先生用・記入例入り）
 *   <単元>/out/preview/rubric.pdf             + rubric/page-NN.png
 *
 * **794x1123px が A4 縦 1 枚**で、これを超えたページは印刷で次のページへあふれる。
 * PDF を作る前に check-public.mjs で、公開してはいけない語が残っていないかを確かめる。
 *
 * 実行: node assignments/src/hs-info1/render-preview.mjs [algorithm|network]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
import { assertPublic } from '../check-public.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const UNITS = ['algorithm', 'network'];
const only = process.argv[2];
const units = only ? UNITS.filter((u) => u === only) : UNITS;
if (!units.length) throw new Error(`unknown unit: ${only}（${UNITS.join(' / ')}）`);

assertPublic(DIR);

const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--no-sandbox', '--disable-gpu'] });
let overflow = 0;

for (const unit of units) {
    const out = path.join(DIR, unit, 'out', 'preview');
    const modes = [
        { name: '生徒用', file: 'worksheet.html', teacher: false, pdf: 'worksheet-student.pdf', pages: 'student' },
        { name: '先生用', file: 'worksheet.html', teacher: true, pdf: 'worksheet-teacher.pdf', pages: 'teacher' },
        { name: '評価規準', file: 'rubric.html', teacher: false, pdf: 'rubric.pdf', pages: 'rubric' },
    ];
    for (const m of modes) {
        const pagesDir = path.join(out, m.pages);
        fs.mkdirSync(pagesDir, { recursive: true });
        const p = await b.newPage({ viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 1.5 });
        await p.goto(`file://${path.join(DIR, unit, m.file)}`, { waitUntil: 'load' });
        await p.evaluate((t) => document.body.classList.toggle('teacher', t), m.teacher);
        await p.waitForTimeout(300);
        const n = await p.locator('.sheet').count();
        console.log(`=== ${unit} ${m.name}（${n} ページ）`);
        for (let i = 0; i < n; i++) {
            const s = p.locator('.sheet').nth(i);
            const bb = await s.boundingBox();
            const over = bb.height > 1124;
            if (over) overflow++;
            console.log(`  page ${String(i).padStart(2, '0')}: ${Math.round(bb.width)}x${Math.round(bb.height)}${over ? '  <= A4 1 枚を超えた' : ''}`);
            await s.screenshot({ path: path.join(pagesDir, `page-${String(i).padStart(2, '0')}.png`) });
        }
        await p.pdf({ path: path.join(out, m.pdf), format: 'A4', printBackground: true });
        await p.close();
    }
}

await b.close();
if (overflow) {
    console.log(`⚠️ A4 1 枚を超えたページが ${overflow} あります`);
    process.exitCode = 1;
} else {
    console.log('done: どのページも A4 1 枚に収まっています');
}
