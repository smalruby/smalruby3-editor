// A class with no assignment leads to the standard assignments (#3430・EPIC #2086) at the lesson
// PC size (1300x600). The classroom API is stubbed with page.route, so no login or stg data is
// needed — only the dev server (which also serves the repository's assignments/ at /assignments/).
//
// Checks: ［授業］ shows the hint and［📘 標準課題から作る］(a secondary button) under the empty
// text; ［ストリーム］ shows them in the empty list (not in「今日の課題」); both open the screen
// 「標準課題から作成」, and closing it from the stream comes back to［授業］. Measures R6 (the
// button's bottom, no page / main scroll). Takes the docs screenshots with DOCS_SHOTS=1.
//
//   node verify-classroom-standard-empty.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node verify-classroom-standard-empty.mjs    # + docs/classroom/screenshots
//   LOCALE=ja-Hira node verify-classroom-standard-empty.mjs  # ひらがなで測る
//   BASE=http://localhost:8621 node verify-classroom-standard-empty.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const LOCALE = process.env.LOCALE || 'ja';
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1' && LOCALE === 'ja';
const VIEWPORT = { width: 1300, height: 600 };
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
// ここに用意の無い口は空で答える（stg を向いた dev server では、にせのトークンが 401 になってログアウトするため）。
await page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }));
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
await page.route('**/kick-requests/pending', (r) => r.fulfill({ json: { requests: [] } }));
await page.route('**/classroom-groups', (r) =>
    r.fulfill({
        json: {
            groups: [
                { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 30, status: 'active', schemaVersion: 2, topics: [] },
            ],
        },
    }),
);
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms: [] } }));
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms: [] } }));
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3430-${name}${LOCALE === 'ja' ? '' : `-${LOCALE}`}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
const measure = (button) =>
    page.evaluate((sel) => {
        const se = document.scrollingElement;
        const main = document.querySelector('[data-testid="classroom-teacher-modal"] main');
        const btn = document.querySelector(sel);
        return {
            bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
            label: btn ? btn.textContent.trim() : null,
            secondary: btn ? getComputedStyle(btn).backgroundColor : null,
            mainOk: main ? main.scrollHeight <= main.clientHeight : false,
            main: main ? `${main.scrollHeight}/${main.clientHeight}` : '-',
            pageOk: se.scrollHeight <= se.clientHeight,
            current: document.querySelector('[data-testid="classroom-board-current"]')?.textContent || '',
        };
    }, tid(button));
const ok = (m) => m.bottom !== null && m.bottom <= VIEWPORT.height && m.pageOk && m.mainOk;
const r6 = (m) =>
    `button bottom=${m.bottom}/${VIEWPORT.height} label=${m.label} bg=${m.secondary} ` +
    `page=${m.pageOk ? 'no scroll' : 'SCROLLS'} main=${m.main}`;

try {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });

    // ［ストリーム］ (a class opens on it): the way is in the empty list, not in「今日の課題」.
    await page.waitForSelector(tid('classroom-board-stream-empty-standard-open'), { timeout: 20000 });
    await page.waitForTimeout(300);
    let m = await measure('classroom-board-stream-empty-standard-open');
    record('stream: hint and button in the empty list', ok(m) && !m.current.includes('📘'), r6(m));
    await shot('stream-empty', '0274-board-stream-empty-standard.png');

    await page.locator(tid('classroom-board-stream-empty-standard-open')).click();
    await page.waitForSelector(tid('classroom-standard-view'), { timeout: 20000 });
    await page.locator(tid('classroom-standard-cancel')).click();
    await page.waitForSelector(tid('classroom-board-list'), { timeout: 20000 });
    const selected = await page.getAttribute(tid('classroom-board-tab-classwork'), 'aria-selected');
    record('stream: the screen opens; closing it comes back to［授業］', selected === 'true', `classwork selected=${selected}`);

    // ［授業］: the way is under the empty text.
    m = await measure('classroom-board-empty-standard-open');
    record('classwork: hint and button under the empty text', ok(m), r6(m));
    await shot('classwork-empty', '0275-board-classwork-empty-standard.png');
    await page.locator(tid('classroom-board-empty-standard-open')).click();
    await page.waitForSelector(tid('classroom-standard-view'), { timeout: 20000 });
    record('classwork: the button opens 標準課題から作成', true, '');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
