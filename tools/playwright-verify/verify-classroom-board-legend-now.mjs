// ［授業］with many assignments and［いまの様子］with 30+ seats at the lesson PC
// size (1300x600) (#3582, EPIC #2704 R12). The classroom API is stubbed with
// page.route, so no login or stg data is needed — only the dev server.
//
// Measures (R6): the page and the board do not scroll; only the list frame
// (［授業］) / the seat grid (［いまの様子］) may scroll; the tab row and the
// legend stay visible (their bottom is within 600px). Takes the docs
// screenshots with DOCS_SHOTS=1.
//
//   node verify-classroom-board-legend-now.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node verify-classroom-board-legend-now.mjs    # + docs/classroom/screenshots (0373 / 0374)
//   LOCALE=ja-Hira node verify-classroom-board-legend-now.mjs  # ひらがなで測る (既定は ja。DOCS_SHOTS は ja のときだけ)
//   BASE=http://localhost:8621 node verify-classroom-board-legend-now.mjs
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
const SEATS = 32;
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const assignment = (over) => ({
    className: '技術',
    studentCount: SEATS,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(now - 30 * DAY),
    expiresAt: iso(now + 80 * DAY),
    ...over,
});
// 7 assignments (the release check R12): 3 without a topic, 4 in two topics.
const classrooms = [
    ['c1', '課題A 図形をかこう', null, 1],
    ['c2', '課題B 迷路', null, 3],
    ['c3', '課題C 九九の表', null, 5],
    ['c4', '課題D クイズ', '単元1 くりかえし', 8],
    ['c5', '課題E 時計', '単元1 くりかえし', 10],
    ['c6', '課題F じゃんけん', '単元2 条件分岐', 12],
    ['c7', '課題G 数あてゲーム', '単元2 条件分岐', 14],
].map(([classroomId, assignmentName, topic, ago], i) =>
    assignment({
        classroomId,
        assignmentName,
        topic,
        joinCode: `abc23${i}`,
        sortDate: iso(now - ago * DAY),
    }),
);
// Who has which assignment open now: 28 of the 32 seats, over 4 assignments.
const OPEN = ['c2', 'c2', 'c2', 'c4', 'c4', 'c6', 'c7'];
const seats = Array.from({ length: SEATS }, (_, i) => i + 1)
    .filter((n) => n % 8 !== 0)
    .map((seatNumber) => ({ seatNumber, classroomId: OPEN[seatNumber % OPEN.length] }));

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
await page.route('**/kick-requests/pending', (r) => r.fulfill({ json: { requests: [] } }));
await page.route('**/classroom-groups', (r) =>
    r.fulfill({
        json: {
            groups: [
                {
                    groupId: 'g1',
                    name: '技術',
                    year: 2026,
                    section: '2年1組',
                    studentCount: SEATS,
                    status: 'active',
                    schemaVersion: 2,
                    topics: ['単元1 くりかえし', '単元2 条件分岐'],
                    todayAssignmentId: 'c2',
                },
            ],
        },
    }),
);
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
await page.route('**/classroom-groups/g1/presence', (r) => r.fulfill({ json: { seats } }));
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms\/c\d$/, (r) => {
    const id = r.request().url().match(/classrooms\/(c\d)$/)[1];
    return r.fulfill({ json: classrooms.find((c) => c.classroomId === id) || {} });
});
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));
await page.route(/\/classrooms\/c\d\/members$/, (r) => r.fulfill({ json: { members: [] } }));
await page.route(/\/classrooms\/c\d\/submissions$/, (r) => r.fulfill({ json: { submissions: [] } }));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3582-${name}${LOCALE === 'ja' ? '' : `-${LOCALE}`}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
// The frame that may scroll, the legend and the tab row; the page and the board must not scroll.
const measure = (frameId, legendId) =>
    page.evaluate(
        ([frameSel, legendSel]) => {
            const se = document.scrollingElement;
            const body = document.querySelector('[data-testid="classroom-board"]');
            const frame = document.querySelector(frameSel);
            const legend = document.querySelector(legendSel);
            const tab = document.querySelector('[data-testid="classroom-board-tab-classwork"]');
            // ［＋ 作成 ▾］(the primary button) is shown only on［授業］.
            const primary = document.querySelector('[data-testid="classroom-board-create-menu"]');
            const box = (el) => (el ? el.getBoundingClientRect() : null);
            return {
                pageOk: se.scrollHeight <= se.clientHeight,
                bodyOk: body ? body.scrollHeight <= body.clientHeight : false,
                body: body ? `${body.scrollHeight}/${body.clientHeight}` : '-',
                frame: frame ? `${frame.scrollHeight}/${frame.clientHeight}` : '-',
                frameScrolls: frame ? frame.scrollHeight > frame.clientHeight : false,
                legendInFrame: frame && legend ? frame.contains(legend) : null,
                legendTop: legend ? Math.round(box(legend).top) : null,
                legendBottom: legend ? Math.round(box(legend).bottom) : null,
                tabBottom: tab ? Math.round(box(tab).bottom) : null,
                primaryBottom: primary ? Math.round(box(primary).bottom) : null,
            };
        },
        [tid(frameId), tid(legendId)],
    );
const inView = (m) =>
    m.pageOk && m.bodyOk && m.legendBottom !== null && m.legendBottom <= VIEWPORT.height && m.tabBottom !== null && m.tabBottom > 0;

try {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    // The dev server's warning overlay would swallow the clicks.
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });

    // ［授業］: 7 assignments. Only the list frame scrolls; the legend is below the frame.
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.waitForSelector(tid('classroom-board-legend'), { timeout: 10000 });
    await page.waitForTimeout(800);
    const rows = await page.$$eval('[data-testid^="classroom-board-row-toggle-"]', (els) => els.length);
    const cw = await measure('classroom-board-list', 'classroom-board-legend');
    record(
        '［授業］ 7 assignments: legend stays visible below the list frame',
        rows === classrooms.length &&
            inView(cw) &&
            cw.legendInFrame === false &&
            cw.primaryBottom !== null &&
            cw.primaryBottom <= VIEWPORT.height,
        `rows=${rows} tab bottom=${cw.tabBottom} +作成 bottom=${cw.primaryBottom} legend=${cw.legendTop}-${cw.legendBottom}/${VIEWPORT.height} in frame=${cw.legendInFrame} list=${cw.frame} (scrolls=${cw.frameScrolls}) board=${cw.body} page=${cw.pageOk ? 'no scroll' : 'SCROLLS'}`,
    );
    await shot('classwork', '0373-board-classwork-legend.png');

    // ［いまの様子］: 32 seats. Only the seat grid may scroll; the legend stays visible.
    await page.locator(tid('classroom-board-tab-now')).click();
    await page.waitForSelector(tid('classroom-board-now-grid'), { timeout: 10000 });
    await page.waitForTimeout(800);
    const seatCount = await page.$$eval('[data-testid^="classroom-board-now-seat-"]', (els) => els.length);
    const now32 = await measure('classroom-board-now-grid', 'classroom-board-now-legend');
    record(
        `［いまの様子］ ${SEATS} seats: grid and legend fit`,
        seatCount === SEATS && inView(now32) && now32.legendInFrame === false,
        `seats=${seatCount} tab bottom=${now32.tabBottom} legend=${now32.legendTop}-${now32.legendBottom}/${VIEWPORT.height} grid=${now32.frame} (scrolls=${now32.frameScrolls}) board=${now32.body} page=${now32.pageOk ? 'no scroll' : 'SCROLLS'}`,
    );
    await shot('now', '0374-board-now-seats.png');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
