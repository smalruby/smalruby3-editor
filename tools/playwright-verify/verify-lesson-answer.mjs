// 答えを書く問題の画面（docs/lessons/README.md の「答えを書く問題」）を、レッスンの並びどおりに最後まで解いて確かめる。
//   node on-preview.mjs --pr <PR> verify-lesson-answer.mjs            # 1024x600 と 1366x650
//   SIZE=1024x600 MODE=keyboard node on-preview.mjs --pr <PR> verify-lesson-answer.mjs
// MODE: mouse（まちがえてから正解する）/ keyboard（Tab と Enter だけ。マウスを使わない）。既定は大きさごとに両方。
// 画像は SHOT_DIR（既定は tmp/lesson-answer）。DOCS_SHOTS=1 で docs/lessons/screenshots も撮り直す。
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(ROOT, 'tmp', 'lesson-answer');
const DOCS_DIR = resolve(ROOT, 'docs/lessons/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const SIZES = (process.env.SIZE || '1024x600,1366x650').split(',');
const MODES = (process.env.MODE || 'mouse,keyboard').split(',');
mkdirSync(SHOT_DIR, { recursive: true });

// 欄の順の答え（正しさは単体テストが本物の VM と比べている）
const COURSES = [
    {
        start: 'trace-table/trace-table-l1/trace-table-l1-table',
        challenges: [
            ['trace-table-l1-table', [30, 60, 100, 150]],
            ['trace-table-l1-count', [5, 1]],
            ['trace-table-l2-table', [600, 800, 1000, 1100, 1200]],
            ['trace-table-l2-count', [2, 4]],
            ['trace-table-l3-table', [24, 31, 43, 55, 62, 74]],
            ['trace-table-l3-count', [2, 8]],
        ],
    },
    {
        start: 'array-index/array-index-l1/array-index-l1-table',
        challenges: [
            ['array-index-l1-table', [25, 2, 27, 26, 2, 27, 28, 5, 28]],
            ['array-index-l2-table', [4, 5, -1, 1, 8, 4, 4, 2, 6, 8, -2, 2]],
            ['array-index-l3-table', [4, 0, 1, 0, 1, 4, 0, 2, 1, 2, 2, 0, 3, 1, 2]],
        ],
    },
];
const DOCS = {
    'trace-table-l1-table': '1201-answer-table-1366x650.png',
    'trace-table-l1-table-wrong': '1202-answer-table-wrong-1366x650.png',
    'trace-table-l1-table-right': '1203-answer-table-right-1366x650.png',
    'trace-table-l2-count': '1204-answer-count-1366x650.png',
    'array-index-l3-table': '1205-answer-table-wide-1024x600.png',
};

const problems = [];
const id = (name) => `[data-testid="lesson-answer-${name}"]`;
const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });

const run = async (size, mode, course) => {
    const [width, height] = size.split('x').map(Number);
    const context = await browser.newContext({ viewport: { width, height }, locale: 'ja-JP' });
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${size} ${mode}: ${e.message}`));
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&lesson=${course.start}`, { waitUntil: 'domcontentloaded' });
    const check = (name, ok, more = '') => {
        if (!ok) problems.push(`${size} ${mode} ${name} ${more}`);
    };
    const shot = async (name) => {
        await page.screenshot({ path: resolve(SHOT_DIR, `${size}-${mode}-${name}.png`) });
        const file = DOCS[name];
        if (DOCS_SHOTS && mode === 'mouse' && file && file.includes(size)) {
            await page.screenshot({ path: resolve(DOCS_DIR, file) });
        }
    };
    const isShown = (selector) =>
        page.$eval(selector, (el) => {
            const box = el.getBoundingClientRect();
            const panel = el.closest('[data-testid="lesson-answer-panel"]').getBoundingClientRect();
            return box.top >= panel.top - 1 && box.bottom <= panel.bottom + 1;
        });
    const tabTo = async (selector) => {
        for (let i = 0; i < 40; i++) {
            if (await page.evaluate((s) => Boolean(document.activeElement.closest(s)), selector)) return;
            await page.keyboard.press('Tab');
        }
        throw new Error(`${selector} に Tab で行けない`);
    };

    for (const [challengeId, answers] of course.challenges) {
        const firstField = `${id('panel')} input`;
        await page.waitForFunction(
            // 前のチャレンジの画面から入れかわるのを待つ（書いた答えも結果も無く、欄の数が合う）
            ([s, count]) => {
                const inputs = [...document.querySelectorAll(s)];
                const isNew = !document.querySelector('[data-testid="lesson-answer-message"]');
                return isNew && inputs.length === count && inputs.every((input) => input.value === '');
            },
            [firstField, answers.length],
            { timeout: 60000 },
        );
        await page.waitForTimeout(300);
        const fit = await page.evaluate(() => {
            const over = (el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight];
            const at = (name) => over(document.querySelector(`[data-testid="lesson-answer-${name}"]`));
            return {
                page: document.documentElement.scrollWidth - window.innerWidth,
                panel: at('panel'),
                program: at('program'),
                table: over(document.querySelector('[data-testid="lesson-answer-table"]').parentElement),
            };
        });
        const over = [fit.page, ...fit.panel, ...fit.program, fit.table[0]];
        check(`${challengeId} 送らずに全部見える`, Math.max(...over) <= 0, JSON.stringify(fit));
        check(`${challengeId} 答える前は動かせない`, (await page.getAttribute(id('run'), 'aria-disabled')) === 'true');
        await shot(challengeId);

        if (mode === 'keyboard') {
            await tabTo(firstField);
            for (const answer of answers) {
                await page.keyboard.type(String(answer));
                await page.keyboard.press('Enter');
            }
            await page.keyboard.press('Space');
        } else {
            const fields = page.locator(firstField);
            await page.click(id('check'));
            check(`${challengeId} 空を知らせる`, (await page.textContent(id('message'))).includes('空いています'));
            for (let i = 0; i < answers.length; i++) await fields.nth(i).fill('99');
            await page.click(id('check'));
            await page.waitForTimeout(200);
            check(`${challengeId} まちがいのあと［答えを見て、まねる］が見える`, await isShown(id('reveal')));
            check(`${challengeId} まちがいの印`, (await page.locator(`${firstField}[aria-invalid="true"]`).count()) >= 1);
            await shot(`${challengeId}-wrong`);
            for (let i = 0; i < answers.length; i++) await fields.nth(i).fill(String(answers[i]));
            await page.click(id('run'));
            await page.click(id('check'));
        }
        await page.waitForSelector(id('next'));
        await page.waitForTimeout(200);
        check(`${challengeId} 正解`, (await page.textContent(id('message'))).includes('正解です'));
        check(`${challengeId} ［次へ］が見える`, await isShown(id('next')));
        await shot(`${challengeId}-right`);
        if (mode === 'keyboard') {
            await tabTo(id('next'));
            await page.keyboard.press('Enter');
        } else {
            await page.click(id('next'));
        }
    }
    await page.waitForSelector('[data-testid="lessons-library"]', { timeout: 10000 });
    await shot(`${course.start.split('/')[0]}-library`);

    // レッスンをおえると、元の画面（タブ・エディタ・ステージ）にもどる
    await page.keyboard.press('Escape');
    await page.click('[data-testid="lesson-task-bar-end"]');
    await page.waitForSelector(id('screen'), { state: 'detached' });
    check('おえたあと、下の画面を使える', (await page.locator('[inert]').count()) === 0);
    await page.click('[data-testid="gui-tab-ruby"]');
    await shot(`${course.start.split('/')[0]}-end`);
    await context.close();
};

for (const size of SIZES) {
    for (const mode of MODES) {
        for (const course of COURSES) {
            await run(size, mode, course).catch((e) => problems.push(`${size} ${mode} ${course.start}: ${e.message}`));
            console.log(`${size} ${mode} ${course.start.split('/')[0]}: 済み`);
        }
    }
}
await browser.close();
console.log(problems.length === 0 ? 'OK' : `NG\n${problems.join('\n')}`);
process.exit(problems.length === 0 ? 0 : 1);
