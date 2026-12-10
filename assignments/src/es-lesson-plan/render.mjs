/**
 * 小学生向けの標準課題（指導案）の PDF と、見た目を確かめる PNG を作る。
 *
 *   out/<名前>.pdf          … 指導案（A4 縦・複数ページ。ページの余白は lesson-plan.css の @page）
 *   out/preview/<名前>.png  … 画面で見たときの全体（確認用）
 *
 * このディレクトリの *.html を全部描く（template.html も）。out/ は git に入れない。
 * 公開（assignments/<課題 id>/ へ置く）は、コースができたときにそのコースの Issue で行う。
 * 実行: node assignments/src/es-lesson-plan/render.mjs [名前.html ...]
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

const b = await chromium.launch({
    headless: true,
    channel: 'chromium',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'],
});
try {
    for (const name of names) {
        const base = name.replace(/\.html$/, '');
        const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
        await p.goto(`file://${DIR}/${name}`, { waitUntil: 'load' });
        await p.screenshot({ path: `${PREVIEW}/${base}.png`, fullPage: true });
        const file = `${OUT}/${base}.pdf`;
        await p.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
        console.log(`${file}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
        await p.close();
    }
} finally {
    await b.close();
}
console.log('done');
