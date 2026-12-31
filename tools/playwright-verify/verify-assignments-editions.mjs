// 標準課題のページの年度版（#5551）: 年度の札・前の年度版・前後の案内・別名の URL・「関連する教材」を、ブラウザで確かめる。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-assignments-editions.mjs
// STATIC_ONLY=1 で、別名とエディタを飛ばす（assignments/ を静的に配るだけのサーバーで、ページだけを見るとき）。
// SHOTS=<ディレクトリ> で、docs の画像を撮る。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assignments');
const { SHOTS, STATIC_ONLY } = process.env;
const APRIL = '?assignments_date=2027-04-01';
const MARCH = '?assignments_date=2027-03-31';

let failed = 0;
const check = (name, actual, expected) => {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (!ok) failed++;
    console.log(`${ok ? 'ok' : 'NG'} ${name}${ok ? '' : `\n   actual   ${JSON.stringify(actual)}\n   expected ${JSON.stringify(expected)}`}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
// 日本でない時間帯の端末で見る（日付は日本時間で比べる）
const context = await browser.newContext({ timezoneId: 'America/Los_Angeles', viewport: { width: 1300, height: 600 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const open = (rel) => page.goto(`${BASE}/assignments/${rel}`);
const state = () =>
    page.evaluate(() => {
        const names = (root) => [...root.querySelectorAll('[data-unit]')].map((c) => c.dataset.unit);
        const previous = document.querySelector('[data-previous]');
        const guide = (selector) => {
            const box = document.querySelector(selector);
            return box && box.offsetParent ? `${box.innerText.replace(/\s+/g, '')} ${box.querySelector('a').getAttribute('href')}` : null;
        };
        return {
            front: names(document.querySelector('[data-editions] > .cards')),
            previous: previous && previous.offsetParent ? names(previous) : [],
            newer: guide('[data-newer]'),
            older: guide('[data-older]'),
        };
    });
const NEWER = 'これは2026年度版です。2027年度版のページを見る ../../chat-2027/teacher/';
const OLDER = '8時間の2026年度版は、こちらにあります。2026年度版のページを見る ../../chat/teacher/';

try {
    for (const [rel, expected] of [
        [`jhs/${MARCH}`, { front: ['chat', 'chat-2027', 'sensor-control'], previous: [], newer: null, older: null }],
        [`jhs/${APRIL}`, { front: ['chat-2027', 'sensor-control'], previous: ['chat'], newer: null, older: null }],
        [`chat/teacher/${MARCH}`, { front: ['chat-2027', 'sensor-control'], previous: [], newer: null, older: null }],
        [`chat/teacher/${APRIL}`, { front: ['chat-2027', 'sensor-control'], previous: [], newer: NEWER, older: null }],
        [`chat-2027/teacher/${MARCH}`, { front: ['chat', 'sensor-control'], previous: [], newer: null, older: OLDER }],
        [`chat-2027/teacher/${APRIL}`, { front: ['sensor-control'], previous: ['chat'], newer: null, older: OLDER }],
    ]) {
        await open(rel);
        check(rel, await state(), expected);
    }

    // 指定が無いときは端末の時計（ロサンゼルスの 3/31 8:00 = 日本の 4/1 0:00）
    await page.clock.setFixedTime(new Date('2027-03-31T14:59:59Z'));
    await open('jhs/');
    check('3/31 23:59:59 in Japan', (await state()).previous, []);
    await page.clock.setFixedTime(new Date('2027-03-31T15:00:00Z'));
    await open('jhs/');
    check('4/1 0:00:00 in Japan', (await state()).previous, ['chat']);
    await page.locator('[data-previous] summary').click();
    check('the previous edition opens', await page.locator('[data-previous] [data-unit="chat"]').isVisible(), true);

    // 授業 PC の 1 画面目にタブの行が残る・対象の画面の大きさで横にはみ出さない
    for (const rel of [`chat/teacher/${MARCH}`, `chat/teacher/${APRIL}`, `chat-2027/teacher/${APRIL}`]) {
        await open(rel);
        const bottom = await page.evaluate(() => document.querySelector('.tab-row').getBoundingClientRect().bottom);
        console.log(`   ${rel}: the bottom of the tab row is at ${Math.round(bottom)}px of 600px`);
    }
    for (const viewport of [{ width: 1024, height: 600 }, { width: 667, height: 320 }]) {
        await page.setViewportSize(viewport);
        for (const rel of [`jhs/${APRIL}`, `chat/teacher/${APRIL}`, `chat-2027/teacher/${APRIL}`]) {
            await open(rel);
            const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            check(`${rel} fits ${viewport.width}px`, over <= 0, true);
        }
    }

    if (SHOTS) {
        const shot = async (name, rel, width, height, fullPage) => {
            await page.setViewportSize({ width, height });
            await open(rel);
            await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
        };
        await shot('0302-teacher-school-jhs', `jhs/${MARCH}`, 1300, 900, true);
        await shot('0303-teacher-unit-chat', `chat/teacher/${MARCH}`, 1300, 900, true);
        await shot('0313-teacher-school-jhs-april', `jhs/${APRIL}`, 1300, 900, false);
        await shot('0314-teacher-unit-chat-april', `chat/teacher/${APRIL}`, 1300, 600, false);
        await shot('0315-teacher-unit-chat-2027', `chat-2027/teacher/${APRIL}`, 1300, 600, false);
        await shot('phone-jhs', `jhs/${APRIL}`, 667, 320, true);
    }

    if (!STATIC_ONLY) {
        // 別名: ページが開き、canonical は年度の無い URL。資料は、元の URL と別名の両方で、手元のファイルと同じ中身
        const units = ['chat', 'sensor-control', 'kyou-kara-programmer', 'koshien'];
        const canonical = () => page.locator('link[rel="canonical"]').getAttribute('href');
        for (const unit of units) {
            for (const dir of ['', 'teacher/']) {
                const response = await open(`${unit}-2026/${dir}`);
                check(`${unit}-2026/${dir}`, [response.status(), await canonical()], [
                    200,
                    `https://smalruby.app/assignments/${unit}/${dir}`,
                ]);
            }
        }
        const files = units.flatMap((unit) =>
            fs
                .readdirSync(path.join(ROOT, unit), { recursive: true })
                .filter((f) => /\.(pdf|pptx|json)$/.test(f))
                .map((f) => ({ unit, file: f })),
        );
        const sha = (unit, file) =>
            createHash('sha256').update(fs.readFileSync(path.join(ROOT, unit, file))).digest('hex');
        const targets = files.flatMap(({ unit, file }) => {
            const hash = sha(unit, file);
            return [unit, `${unit}-2026`].map((dir) => ({ url: `${BASE}/assignments/${dir}/${file}`, hash }));
        });
        const wrong = await page.evaluate(async (list) => {
            const bad = [];
            const queue = [...list];
            const worker = async () => {
                for (let t = queue.shift(); t; t = queue.shift()) {
                    const res = await fetch(t.url, { cache: 'no-store' });
                    const digest = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
                    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
                    if (res.status !== 200 || hex !== t.hash) bad.push(`${res.status} ${t.url}`);
                }
            };
            await Promise.all(Array.from({ length: 8 }, worker));
            return bad;
        }, targets);
        check(`${targets.length} files have the contents of the repository`, wrong, []);

        // 「関連する教材」（エディタ）
        await page.setViewportSize({ width: 1300, height: 700 });
        for (const [date, unit] of [['2027-03-31', 'chat'], ['2027-04-01', 'chat-2027']]) {
            await page.goto(`${BASE}/?no_beforeunload=1&lesson=chat-wo-tsukurou&assignments_date=${date}`);
            await page.getByTestId('lesson-materials-next').first().click({ timeout: 60000 });
            check(
                `related materials on ${date}`,
                await page.getByTestId('lesson-materials-link').first().getAttribute('href'),
                `https://smalruby.app/assignments/${unit}/`,
            );
        }
    }
    check('no errors on the pages', errors, []);
} finally {
    await browser.close();
}
console.log(failed ? `${failed} NG` : 'all ok');
process.exit(failed ? 1 : 0);
