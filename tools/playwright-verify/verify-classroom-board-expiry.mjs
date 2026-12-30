// The retention marks on the closed rows of［授業］(#3903) at the lesson PC size
// (1300x600). The classroom API is stubbed with page.route, so no login or stg data
// is needed — only the dev server.
//
// Checks that the near mark (pale red pill + ⚠) and the expired mark (grey pill +
// hourglass) differ by colour and icon, that the expired rows are dimmed, that the
// marks stay on one line and the rows keep the same height, and that the page does
// not scroll (R6). Opens an expired row and checks the grey line inside (#4043), then the
// assignment detail of the same expired assignment (#4059), and that the download buttons
// (expired and near, on the board and in the detail) change their background on hover so
// it can be told from white (#4137). Takes the docs screenshot with DOCS_SHOTS=1 (ja only).
//
//   node verify-classroom-board-expiry.mjs                  # headless, asserts (ja)
//   LOCALE=ja-Hira node verify-classroom-board-expiry.mjs   # ひらがな
//   LOCALE=en node verify-classroom-board-expiry.mjs        # English
//   DOCS_SHOTS=1 node verify-classroom-board-expiry.mjs     # + docs/classroom/screenshots
//   BASE=http://localhost:8621 node verify-classroom-board-expiry.mjs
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

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const assignment = (over) => ({
    className: '技術',
    studentCount: 30,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(now - 90 * DAY),
    expiresAt: iso(now + 80 * DAY),
    ...over,
});
const classrooms = [
    assignment({ classroomId: 'c1', assignmentName: 'ねこを動かそう', joinCode: 'abc234', sortDate: iso(now - 2 * DAY) }),
    assignment({ classroomId: 'c2', assignmentName: 'くり返しで図形をかこう', joinCode: 'kx7p2m', sortDate: iso(now - 80 * DAY), expiresAt: iso(now + 5 * DAY), unreturnedCount: 2 }),
    assignment({ classroomId: 'c3', assignmentName: '変数で点数を数えよう', joinCode: 'q8wz3e', sortDate: iso(now - 95 * DAY), expiresAt: iso(now - 2 * DAY) }),
    assignment({ classroomId: 'c4', assignmentName: 'クイズを作ろう', joinCode: 'h2nd5r', topic: '第2回 クイズ', sortDate: iso(now - 1 * DAY) }),
    assignment({ classroomId: 'c5', assignmentName: 'おしゃべりロボット', joinCode: 'r7tq4w', topic: '第2回 クイズ', sortDate: iso(now - 96 * DAY), expiresAt: iso(now - 1 * DAY) }),
    assignment({ classroomId: 'c6', assignmentName: 'ボタンで切りかえよう', joinCode: 'm3vb8z', topic: '第2回 クイズ', sortDate: iso(now - 82 * DAY), expiresAt: iso(now + 3 * DAY) }),
];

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
            groups: [{ groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 30, status: 'active', schemaVersion: 2, topics: ['第2回 クイズ'] }],
        },
    }),
);
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms\/c\d$/, (r) => {
    const id = r.request().url().match(/classrooms\/(c\d)$/)[1];
    return r.fulfill({ json: classrooms.find((c) => c.classroomId === id) || {} });
});
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));
await page.route(/\/classrooms\/c\d\/members$/, (r) => r.fulfill({ json: { members: [] } }));
await page.route(/\/classrooms\/c\d\/submissions$/, (r) => r.fulfill({ json: { submissions: [] } }));
await page.route(/\/classrooms\/c\d\/assignment$/, (r) => r.fulfill({ json: { assignment: { pages: [{ text: '' }] } } }));

const tid = (id) => `[data-testid="${id}"]`;

// 白（ふだんの地）とのコントラスト比。hover の地が見分けられるかを数で確かめる（#4137）。
// 半透明の色は白の上に重ねた色で比べる。
const parseRgb = (s) => {
    const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number);
    return [r, g, b].map((c) => c * a + 255 * (1 - a));
};
const luminance = (rgb) => {
    const [r, g, b] = rgb.map((c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastWithWhite = (s) => Math.round((1.05 / (luminance(parseRgb(s)) + 0.05)) * 100) / 100;
// 近い行の hover（hsla(10, 85%, 55%, 0.1)）は白に約 1.14:1。期限切れもこれと同じくらいの差にする。
const HOVER_MIN_CONTRAST = 1.1;
const NEAR_HOVER = 'rgba(238, 75, 43, 0.1)';
const EXPIRED_HOVER = 'rgb(236, 238, 243)';

// ボタンのふだんの地と hover の地を読む（#4137）。
const hoverColors = async (selector) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(100);
    const before = await page.$eval(selector, (el) => getComputedStyle(el).backgroundColor);
    await page.hover(selector);
    await page.waitForTimeout(100);
    const after = await page.$eval(selector, (el) => getComputedStyle(el).backgroundColor);
    await page.mouse.move(0, 0);
    return { before, after, contrast: contrastWithWhite(after) };
};
const recordHover = (name, h, expected) =>
    record(name, h.before === 'rgb(255, 255, 255)' && h.after === expected && h.contrast >= HOVER_MIN_CONTRAST, JSON.stringify(h));

const openClasswork = async () => {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.waitForSelector(tid('classroom-board-expiry-mark-c3'), { timeout: 10000 });
    await page.waitForTimeout(500);
};

try {
    await openClasswork();

    const m = await page.evaluate(() => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        const mark = (id) => {
            const el = q(`classroom-board-expiry-mark-${id}`);
            if (!el) return null;
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return {
                kind: el.getAttribute('data-expiry'),
                icon: el.querySelector('[data-icon]')?.getAttribute('data-icon'),
                bg: cs.backgroundColor,
                color: cs.color,
                radius: cs.borderRadius,
                height: Math.round(r.height),
                right: Math.round(r.right),
                text: el.textContent.trim(),
            };
        };
        const row = (id) => {
            const li = q(`classroom-board-row-${id}`);
            const main = q(`classroom-board-row-toggle-${id}`);
            const name = main.querySelector('span');
            return {
                expired: li.getAttribute('data-expired'),
                nameOpacity: getComputedStyle(name).opacity,
                height: Math.round(main.getBoundingClientRect().height),
                fits: main.scrollWidth <= main.clientWidth,
            };
        };
        const btn = q('classroom-board-create-menu');
        const body = q('classroom-board');
        const se = document.scrollingElement;
        return {
            marks: { c2: mark('c2'), c3: mark('c3'), c5: mark('c5'), c6: mark('c6'), c1: mark('c1') },
            rows: { c1: row('c1'), c2: row('c2'), c3: row('c3'), c4: row('c4'), c5: row('c5'), c6: row('c6') },
            bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
            pageOk: se.scrollHeight <= se.clientHeight,
            bodyOk: body ? body.scrollHeight <= body.clientHeight : false,
        };
    });
    const { marks, rows } = m;
    record(
        'near marks: pale red pill with ⚠',
        ['c2', 'c6'].every((id) => marks[id]?.kind === 'near' && marks[id].icon === 'warning' && marks[id].bg === 'rgb(255, 241, 242)' && marks[id].color === 'rgb(161, 18, 27)'),
        `c2=${JSON.stringify(marks.c2)}`,
    );
    record(
        'expired marks: grey pill with an hourglass',
        ['c3', 'c5'].every((id) => marks[id]?.kind === 'expired' && marks[id].icon === 'hourglass' && marks[id].bg === 'rgb(236, 238, 243)' && marks[id].color === 'rgb(92, 98, 117)'),
        `c3=${JSON.stringify(marks.c3)}`,
    );
    record('no mark on a far deadline', marks.c1 === null, `c1=${JSON.stringify(marks.c1)}`);
    record(
        'expired rows are dimmed, the others are not',
        rows.c3.expired === 'true' && rows.c5.expired === 'true' && rows.c3.nameOpacity === '0.55' && rows.c2.nameOpacity === '1' && rows.c1.expired === null,
        `c3 name opacity=${rows.c3.nameOpacity} c2=${rows.c2.nameOpacity}`,
    );
    const heights = Object.values(rows).map((r) => r.height);
    record(
        'marks on one line, rows keep one height, nothing overflows',
        Object.values(marks).every((x) => x === null || x.height <= 22) && Math.max(...heights) - Math.min(...heights) <= 1 && Object.values(rows).every((r) => r.fits),
        `mark heights=${Object.values(marks).map((x) => (x ? x.height : '-')).join(',')} row heights=${heights.join(',')}`,
    );
    record('R6: page does not scroll, create menu visible', m.bottom !== null && m.bottom <= VIEWPORT.height && m.pageOk && m.bodyOk, `create-menu bottom=${m.bottom}/${VIEWPORT.height} page=${m.pageOk ? 'no scroll' : 'SCROLLS'}`);

    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3903-board-expiry-${LOCALE}.png`) });
    if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, '0279-board-expiry-marks.png') });

    // 期限の切れた行を開いた中（#4043）: 赤い警告ではなく、札と同じ灰色と砂時計の 1 行。
    // 過ぎた日付を「〜に削除されます」と書かず、［全作品ダウンロード］は残す。
    await page.locator(tid('classroom-board-row-toggle-c3')).click();
    await page.waitForSelector(tid('classroom-board-expiry-c3'), { timeout: 10000 });
    await page.waitForTimeout(300);
    const opened = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="classroom-board-expiry-c3"]');
        const cs = getComputedStyle(el);
        const dl = document.querySelector('[data-testid="classroom-board-download-c3"]');
        const r = el.getBoundingClientRect();
        return {
            kind: el.getAttribute('data-expiry'),
            icon: el.querySelector('[data-icon]')?.getAttribute('data-icon'),
            bg: cs.backgroundColor,
            color: cs.color,
            weight: cs.fontWeight,
            text: el.textContent.trim(),
            download: !!dl,
            fits: el.scrollWidth <= el.clientWidth,
            height: Math.round(r.height),
        };
    });
    record(
        'opened expired row: grey line with an hourglass, not red (#4043)',
        opened.kind === 'expired' && opened.icon === 'hourglass' && opened.bg === 'rgb(236, 238, 243)' && opened.color === 'rgb(92, 98, 117)' && Number(opened.weight) < 600 && !opened.text.includes('⚠'),
        JSON.stringify({ ...opened, text: undefined }),
    );
    record('opened expired row: keeps the download button, fits', opened.download && opened.fits, `text=${opened.text}`);
    // 期限の切れた行の［全作品ダウンロード］の hover が、白い地と見分けられる（#4137）。
    recordHover('opened expired row: download hover differs from white (#4137)', await hoverColors(tid('classroom-board-download-c3')), EXPIRED_HOVER);
    await page.locator(tid('classroom-board-row-c3')).scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-4043-board-expired-open-${LOCALE}.png`) });
    if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, '0280-board-expired-open.png') });

    // 期限の切れた課題の課題詳細（#4059）: 赤い ⚠ と「期限を過ぎると」の未来の形ではなく、
    // ボードの開いた中と同じ灰色と砂時計の 1 行。［全作品ダウンロード］は残す。
    await page.locator(tid('classroom-board-open-c3')).click();
    await page.waitForSelector(tid('classroom-detail-expires-at'), { timeout: 10000 });
    await page.waitForTimeout(500);
    const detail = await page.evaluate(() => {
        const line = document.querySelector('[data-testid="classroom-detail-expires-at"]');
        const banner = document.querySelector('[data-testid="classroom-retention-banner"]');
        const cs = getComputedStyle(line);
        const bs = banner ? getComputedStyle(banner) : null;
        const r = line.getBoundingClientRect();
        const se = document.scrollingElement;
        return {
            kind: line.getAttribute('data-expiry'),
            icon: line.querySelector('[data-icon]')?.getAttribute('data-icon'),
            bg: cs.backgroundColor,
            color: bs && bs.color,
            weight: bs && bs.fontWeight,
            text: line.textContent.trim(),
            download: !!document.querySelector('[data-testid="classroom-retention-banner-download"]'),
            height: Math.round(r.height),
            pageOk: se.scrollHeight <= se.clientHeight,
        };
    });
    record(
        'detail of an expired assignment: grey line with an hourglass, not red (#4059)',
        detail.kind === 'expired' && detail.icon === 'hourglass' && detail.bg === 'rgb(236, 238, 243)' && detail.color === 'rgb(92, 98, 117)' && Number(detail.weight) < 600 && !detail.text.includes('⚠'),
        JSON.stringify({ ...detail, text: undefined }),
    );
    record('detail of an expired assignment: keeps the download button, one line, no page scroll', detail.download && detail.height <= 30 && detail.pageOk, `text=${detail.text}`);
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-4059-detail-expired-${LOCALE}.png`) });
    if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, '0281-detail-expired-retention.png') });
    recordHover('detail of an expired assignment: download hover differs from white (#4137)', await hoverColors(tid('classroom-retention-banner-download')), EXPIRED_HOVER);

    // 期限が近い行と課題詳細の［全作品ダウンロード］は、ボードと同じ淡い赤の hover（#4137）。
    await openClasswork();
    await page.locator(tid('classroom-board-row-toggle-c2')).click();
    await page.waitForSelector(tid('classroom-board-download-c2'), { timeout: 10000 });
    await page.waitForTimeout(300);
    recordHover('opened near row: download hover is pale red (#4137)', await hoverColors(tid('classroom-board-download-c2')), NEAR_HOVER);
    await page.locator(tid('classroom-board-open-c2')).click();
    await page.waitForSelector(tid('classroom-retention-banner-download'), { timeout: 10000 });
    await page.waitForTimeout(500);
    recordHover('detail of a near assignment: download hover is pale red like the board (#4137)', await hoverColors(tid('classroom-retention-banner-download')), NEAR_HOVER);
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
