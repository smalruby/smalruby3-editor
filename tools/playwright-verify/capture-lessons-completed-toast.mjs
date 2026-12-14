// Retake the「できた！」(completed toast) screenshots of docs/lessons at the lesson PC size (1300x600).
// Only the dev server is needed: each shot opens a fresh page (empty lesson record), opens the
// challenge and marks challenges done through the debug hook `window.smalruby.lessonGoal`.
//
//   node capture-lessons-completed-toast.mjs                  # → tmp/lessons-completed-toast/
//   DOCS_SHOTS=1 node capture-lessons-completed-toast.mjs     # + docs/lessons/screenshots
//   ONLY=0101,0104 node capture-lessons-completed-toast.mjs   # only some of them
//   BASE=http://localhost:8611 node capture-lessons-completed-toast.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'lessons-completed-toast');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/lessons/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const VIEWPORT = { width: 1300, height: 600 };
mkdirSync(SHOT_DIR, { recursive: true });

const L1 = ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say', 'blocks-l1-repeat'];

// done: challenges marked done before; open: the challenge the toast is for; choose: the index of
// the quiz choice to press, if any (key-sound's answer is 0, repeat's is 2: courses.js).
const SHOTS = [
    { id: '0101', file: '0101-completed-toast-1300x600.png', open: 'blocks-l1-arrow-move' },
    { id: '0103', file: '0103-completed-toast-lesson-1300x600.png', done: L1.slice(0, 3), open: 'blocks-l1-repeat' },
    { id: '0104', file: '0104-completed-toast-quiz-1300x600.png', open: 'blocks-l1-key-sound' },
    { id: '0105', file: '0105-completed-toast-quiz-wrong-1300x600.png', open: 'blocks-l1-key-sound', choose: 2 },
    {
        id: '0106',
        file: '0106-completed-toast-quiz-lesson-correct-1300x600.png',
        done: L1.slice(0, 3),
        open: 'blocks-l1-repeat',
        choose: 2,
    },
    {
        id: '0107',
        file: '0107-completed-toast-quiz-programmer-1300x600.png',
        open: 'blocks-l1-repeat',
        choose: 2,
    },
    // The practice board shows when the Artec Robo extension is loaded and no Studuino is connected.
    {
        id: '0108',
        file: '0108-completed-toast-practice-board-1300x600.png',
        open: 'ctrl-l1-measure',
        extension: 'smalrubotS1',
    },
];

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
let failed = 0;
for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.id)) continue;
    const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
    const page = await ctx.newPage();
    try {
        await page.goto(`${BASE}/?no_beforeunload=1&locale=ja`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean(window.smalruby?.vm && window.smalruby?.lessonGoal), null, {
            timeout: 60000,
        });
        await page.evaluate(
            ({ open, done }) => {
                window.smalruby.lessonGoal.openChallenge(open);
                for (const id of done) window.smalruby.lessonGoal.markCompleted(id);
            },
            { open: shot.open, done: shot.done || [] },
        );
        await page.waitForTimeout(1500);
        // The first challenge of some courses offers the readiness check first: start without it.
        const skip = page.locator('[data-testid="lesson-readiness-offer-skip"]');
        if (await skip.count()) await skip.click();
        if (shot.extension) {
            await page.evaluate((id) => window.smalruby.vm.extensionManager.loadExtensionURL(id), shot.extension);
            await page.locator('[data-testid="studuino-practice-board"]').waitFor({ timeout: 15000 });
            await page.waitForTimeout(500);
        }
        await page.evaluate((open) => window.smalruby.lessonGoal.markCompleted(open), shot.open);
        const toast = page.locator('[data-testid="lesson-completed-toast"]');
        await toast.waitFor({ timeout: 10000 });
        await page.waitForFunction(
            () => getComputedStyle(document.querySelector('[data-testid="lesson-completed-toast"]')).opacity === '1',
            null,
            { timeout: 10000 },
        );
        if (shot.choose !== undefined) {
            await page.locator(`[data-testid="lesson-quiz-choice"][data-index="${shot.choose}"]`).click();
            await page.waitForTimeout(400);
        }
        // Move the mouse away so no button shows its hover state.
        await page.mouse.move(1290, 590);
        await page.waitForTimeout(300);
        const text = (await toast.innerText()).replace(/\s+/g, ' ');
        console.log(`${shot.id}: ${text}`);
        await page.screenshot({ path: resolve(SHOT_DIR, shot.file) });
        if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, shot.file) });
    } catch (e) {
        failed++;
        console.log(`FAIL ${shot.id}: ${e.message}`);
        await page.screenshot({ path: resolve(SHOT_DIR, `fail-${shot.file}`) }).catch(() => {});
    }
    await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
