// 開け閉めする部品を開いたら、見出しが枠の上に来る（#3014）の確認。
// 「この課題を共有」のフォームを 1300×600 で開き、「詳しい設定」を開く前と後を撮って、
// 見出しの位置（スクロールする枠の上端からの距離）を測る。閉じたときに動かないことも見る。
//
// Requires the dev server + the stg classroom API (DEV_BYPASS_TOKEN in the root .env).
//
//   node verify-classroom-reveal-on-expand.mjs
//
// Env: HEADLESS / CHANNEL / SLOWMO / BASE_URL / LOCALE (ja-JP for docs screenshots)
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const log = (...a) => console.log('[reveal]', ...a);
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const SHOTS = resolve(__dirname, '.screenshots');
mkdirSync(SHOTS, { recursive: true });

const envText = readFileSync(resolve(REPO_ROOT, '.env'), 'utf8');
const tokenMatch = envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m);
const DEV_TOKEN = tokenMatch ? tokenMatch[1].trim().replace(/^"|"$/g, '') : null;
if (!DEV_TOKEN) throw new Error('DEV_BYPASS_TOKEN missing in .env');

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601';
const TEACHER_URL = `${BASE_URL}/?no_beforeunload=1&devlogin=${encodeURIComponent(DEV_TOKEN)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launchOpts = { headless: process.env.HEADLESS !== 'false' };
if (process.env.CHANNEL) launchOpts.channel = process.env.CHANNEL;
if (process.env.SLOWMO) launchOpts.slowMo = Number(process.env.SLOWMO);

const STAMP = `${Date.now()}`.slice(-6);
const tid = (id) => `[data-testid="${id}"]`;

const browser = await chromium.launch(launchOpts);
const page = await browser.newPage({
    viewport: { width: 1300, height: 600 },
    ...(process.env.LOCALE ? { locale: process.env.LOCALE } : {}),
});
page.on('pageerror', (e) => log('[pageerror]', e.message));
const shot = async (name) => {
    const p = resolve(SHOTS, `reveal-${name}.png`);
    await page.screenshot({ path: p });
    log('screenshot:', p);
};

// The summary's distance from the top of the box that scrolls, and that box's scrollTop.
const measure = () =>
    page.evaluate(() => {
        const summary = document.querySelector('[data-testid="shared-form-advanced-toggle"]');
        let box = summary.parentElement;
        while (box && box !== document.body) {
            const { overflowY } = getComputedStyle(box);
            if (/(auto|scroll|overlay)/.test(overflowY) && box.scrollHeight > box.clientHeight) break;
            box = box.parentElement;
        }
        if (!box || box === document.body) return { scrolls: false };
        return {
            scrolls: true,
            box: `${box.tagName.toLowerCase()}.${String(box.className).split(' ')[0]}`,
            scrollTop: Math.round(box.scrollTop),
            maxScroll: box.scrollHeight - box.clientHeight,
            headingFromTop: Math.round(summary.getBoundingClientRect().top - box.getBoundingClientRect().top),
            open: summary.parentElement.open,
        };
    });

let ok = false;
try {
    await page.goto(TEACHER_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[class*="gui_editor-wrapper"]', { timeout: 90000 });
    await sleep(1500);
    await page.click(tid('settings-menu'));
    await sleep(300);
    await page.click(tid('settings-classroom-management'));
    await page.waitForSelector(tid('classroom-phase-teacher-class-list'), { timeout: 60000 });

    log('creating a class + assignment...');
    await page.click(tid('classroom-class-create'));
    await page.fill(tid('classroom-class-create-name'), `展開検証${STAMP}`);
    await page.fill(tid('classroom-class-create-count'), '5');
    await page.click(tid('classroom-class-create-submit'));
    await page.waitForSelector(tid('classroom-board'), { timeout: 30000 });
    await page.click(tid('classroom-board-create'));
    await page.fill(tid('classroom-board-create-name'), `展開課題${STAMP}`);
    await page.click(tid('classroom-board-create-submit'));
    await page.waitForSelector('[data-testid^="classroom-board-open-"]', { timeout: 30000 });
    await sleep(800);
    await page.click('[data-testid^="classroom-board-open-"]');
    await page.waitForSelector(tid('classroom-description-editor'), { timeout: 20000 });
    await page.fill(tid('classroom-assignment-page-text-0'), 'ねこを10歩動かすプログラムを作ろう');
    await page.click(tid('classroom-assignment-save'));
    await sleep(1500);

    await page.click(tid('classroom-share-assignment'));
    await page.waitForSelector(tid('shared-form'), { timeout: 10000 });
    await sleep(500);
    const before = await measure();
    log('before:', JSON.stringify(before));
    await shot('share-form-closed');

    await page.click(tid('shared-form-advanced-toggle'));
    await sleep(1000); // let the smooth scroll finish
    const opened = await measure();
    log('opened:', JSON.stringify(opened));
    await shot('share-form-opened');
    if (!opened.open) throw new Error('the advanced settings did not open');
    if (opened.scrolls) {
        const atTop = opened.headingFromTop <= 2 || opened.scrollTop >= opened.maxScroll - 1;
        if (!atTop) throw new Error(`the heading did not come to the top (${opened.headingFromTop}px)`);
        log('OK: the heading came to the top of the scroll box (or as far as it scrolls)');
    }

    await page.click(tid('shared-form-advanced-toggle'));
    await sleep(800);
    const closed = await measure();
    log('closed:', JSON.stringify(closed));
    if (closed.scrolls && opened.scrolls && closed.scrollTop > opened.scrollTop + 1) {
        throw new Error('closing moved the screen down');
    }
    ok = true;
} catch (e) {
    log('FAILED:', e.message);
    await shot('error').catch(() => {});
} finally {
    await browser.close();
}
process.exit(ok ? 0 : 1);
