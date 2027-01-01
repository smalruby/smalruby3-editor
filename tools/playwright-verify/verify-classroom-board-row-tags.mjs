// The count tags of the rows on［授業］(#5245): with a long assignment name, a tag that does not
// fit is hidden whole — no tag is cut in the middle — at every width from 560 to 1300 px.
// jsdom has no layout, so the visible part of each tag is measured in a real browser.
// The classroom API is stubbed with page.route, so only the dev server is needed.
//
//   node verify-classroom-board-row-tags.mjs                  # ja and en, 560–1300 px in steps of 20
//   LOCALES=ja-Hira STEP=10 node verify-classroom-board-row-tags.mjs
//   BASE=http://localhost:8621 node verify-classroom-board-row-tags.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const LOCALES = (process.env.LOCALES || 'ja,en').split(',');
const STEP = Number(process.env.STEP || 20);
const MIN_WIDTH = 560;
const MAX_WIDTH = 1300;
const ROW_HEIGHT = 43;
const LONG_NAME = 'ネットワークを利用した双方向性のあるコンテンツのプログラム';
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
    createdAt: iso(now - 10 * DAY),
    expiresAt: iso(now + 80 * DAY),
    sortDate: iso(now),
    unreturnedCount: 12,
    ...over,
});
const classrooms = [
    // Every mark at once: today's lesson date, the deadline tag (3 days left) and three count tags.
    assignment({ classroomId: 'c1', assignmentName: LONG_NAME, joinCode: 'abc234', expiresAt: iso(now + 3 * DAY) }),
    // Only the not-returned tag (the counts of a row are read when it is opened).
    assignment({
        classroomId: 'c2',
        assignmentName: LONG_NAME,
        joinCode: 'kx7p2m',
        sortDate: iso(now - 9 * DAY),
        unreturnedCount: 1,
    }),
    // A name of middle length: the tag is the first to give way at the narrow widths.
    assignment({
        classroomId: 'c4',
        assignmentName: 'チャットアプリを作ろう',
        joinCode: 'h2nd5r',
        sortDate: iso(now - 15 * DAY),
        unreturnedCount: 1,
    }),
    // A short name: there is always room, so its tag must be shown (hiding every tag is not a pass).
    assignment({ classroomId: 'c3', assignmentName: 'アニメーション', joinCode: 'q8wz3e', sortDate: iso(now - 20 * DAY) }),
];
// 今日入った生徒（今日の課題の「参加」は、その日に入った生徒を数える）。
const members = Array.from({ length: 24 }, (_, i) => ({ memberId: `seat-${String(i + 1).padStart(2, '0')}`, joinedAt: iso(now) }));
const submissions = members
    .slice(0, 12)
    .map((m, i) => ({ submissionId: `s${i}`, memberId: m.memberId, status: 'submitted', submittedAt: iso(now) }));

const tid = (id) => `[data-testid="${id}"]`;

/** The visible part of every count tag, and the height and the name of every row. */
const measureRows = () =>
    [...document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"]')].map((row) => {
        const id = row.getAttribute('data-testid').replace('classroom-board-row-toggle-', '');
        const box = document.querySelector(`[data-testid="classroom-board-row-tags-${id}"]`);
        const clip = box?.getBoundingClientRect();
        const tags = [...(box?.children || [])].map((tag) => {
            const r = tag.getBoundingClientRect();
            const height = Math.max(0, Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top));
            const width = Math.max(0, Math.min(r.right, clip.right) - Math.max(r.left, clip.left));
            const shown = height > 0.5 && width > 0.5;
            return {
                text: tag.textContent,
                shown,
                cut: shown && (r.height - height > 0.5 || r.width - width > 0.5),
                part: `${width.toFixed(1)}x${height.toFixed(1)} of ${r.width.toFixed(1)}x${r.height.toFixed(1)}`,
            };
        });
        return { id, height: row.getBoundingClientRect().height, title: row.querySelector('[title]')?.title, tags };
    });

let failures = 0;
const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
try {
    // The locales are measured side by side (one page each) to finish sooner.
    const measureLocale = async (locale) => {
        const ctx = await browser.newContext({ viewport: { width: MAX_WIDTH, height: 600 }, locale: 'ja-JP' });
        const page = await ctx.newPage();
        // ここに用意の無い口は空で答える（stg を向いた dev server では、にせのトークンが 401 になってログアウトするため）。
        await page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }));
        await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
        await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));
        await page.route('**/classroom-groups', (r) =>
            r.fulfill({
                json: {
                    groups: [
                        {
                            groupId: 'g1',
                            name: '技術',
                            year: 2026,
                            section: '2年1組',
                            studentCount: 30,
                            status: 'active',
                            schemaVersion: 2,
                            topics: [],
                        },
                    ],
                },
            }),
        );
        await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
        await page.route(/\/classrooms(\?.*)?$/, (r) => r.fulfill({ json: { classrooms } }));
        await page.route(/\/classrooms\/c\d$/, (r) =>
            r.fulfill({ json: classrooms.find((c) => r.request().url().endsWith(c.classroomId)) }),
        );
        await page.route(/\/classrooms\/c\d\/members$/, (r) => r.fulfill({ json: { members } }));
        await page.route(/\/classrooms\/c\d\/submissions$/, (r) => r.fulfill({ json: { submissions } }));
        await page.route(/\/classrooms\/c\d\/assignment$/, (r) =>
            r.fulfill({ json: { assignment: { pages: [{ text: '課題' }] } } }),
        );

        await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
        await page.waitForSelector(tid('classroom-teacher-menu-button'), { timeout: 60000 });
        await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
        await page.waitForTimeout(2000);
        await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
        await page.waitForSelector(tid('classroom-teacher-menu-class-list'), { state: 'attached' });
        await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
        await page.locator(tid('classroom-class-open-g1')).click();
        await page.locator(tid('classroom-board-tab-classwork')).click();
        await page.waitForSelector(tid('classroom-board-pane-tag-joined-c1'), { state: 'attached' });

        for (let width = MIN_WIDTH; width <= MAX_WIDTH; width += STEP) {
            await page.setViewportSize({ width, height: 600 });
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
            const rows = await page.evaluate(measureRows);
            const problems = [];
            if (rows.length !== classrooms.length) problems.push(`${rows.length} rows`);
            for (const row of rows) {
                // 左右に並べる幅（1024px 以上）の行は低く、札は 1 つ。保存期限の札がある c1 には数の札を出さない（#6002）。
                const beside = width >= 1024;
                // c1 は「今日の課題」と保存期限の両方があり、英語では 2 行になる（消さずに下の行へ回す）。
                if (Math.abs(row.height - (beside ? rows.at(-1).height : ROW_HEIGHT)) > 0.5 && !(beside && row.id === 'c1')) problems.push(`${row.id} height=${row.height}`);
                const name = classrooms.find((c) => c.classroomId === row.id)?.assignmentName;
                if (row.title !== name) problems.push(`${row.id} title=${row.title}`);
                if (beside ? row.tags.length !== (row.id === 'c1' ? 0 : 1) : row.tags.length === 0) {
                    problems.push(`${row.id} has ${row.tags.length} tags`);
                }
                if (row.id === 'c3' && !row.tags.every((tag) => tag.shown)) problems.push('c3 hides its tag');
                for (const tag of row.tags) if (tag.cut) problems.push(`${row.id}「${tag.text}」cut: ${tag.part}`);
            }
            if (problems.length) failures++;
            const shown = rows.map((row) => `${row.id}=${row.tags.filter((t) => t.shown).length}/${row.tags.length}`);
            console.log(`${problems.length ? 'FAIL' : 'PASS'} ${locale} ${width}px shown ${shown.join(' ')} ${problems.join(' / ')}`);
            if ([580, 1000, 1300].includes(width)) {
                await page.screenshot({ path: resolve(SHOT_DIR, `board-row-tags-${locale}-${width}.png`) });
            }
        }
        await ctx.close();
    };
    await Promise.all(LOCALES.map(measureLocale));
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} widths failed` : '\nall widths passed');
process.exit(failures ? 1 : 0);
