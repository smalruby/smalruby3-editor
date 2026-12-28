// The day with no assignment of today's lesson date (#4364・#4629) at the lesson PC size
// (1300x600). The classroom API is stubbed with page.route, so no login or stg data is
// needed — only the dev server (which also serves the repository's assignments/ at
// /assignments/, for the 「第何時」 of the standard assignments).
//
// The nearest lesson date is in the past and has two standard assignments (第 1 時・第 2 時).
// Checks that the teacher's［授業］ puts 第 1 時 at the top with the「今日の課題」mark and
// 第 2 時 right under it, and that the student's class assignment list shows 第 1 時 on the
// band with its lesson date and 第 2 時 at the top of the rows (so「上から 2 つ目」is the same
// assignment for both). Takes the docs screenshots with DOCS_SHOTS=1 (ja only).
//
//   node capture-classroom-current-assignment-docs.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node capture-classroom-current-assignment-docs.mjs    # + docs/classroom/screenshots
//   BASE=http://localhost:8621 node capture-classroom-current-assignment-docs.mjs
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
const midnight = new Date();
midnight.setHours(0, 0, 0, 0);
// The lesson dates are at 0:00 of the day (as［今日にする］ saves them).
const lessonDay = (offset) => new Date(midnight.getTime() + offset * DAY).toISOString();
const iso = (ms) => new Date(ms).toISOString();
const now = Date.now();
const TOPIC = '双方向性のあるコンテンツ（チャットを作ろう）';
const standard = (id) => ({ id, version: '1.0.0' });
// No assignment today and none later: the nearest lesson date is 4 days ago, with 第 1 時 and
// 第 2 時 of the same unit. 第 3 時・第 4 時 are older (the lesson before).
const ITEMS = [
    { classroomId: 'c1', name: '双方向性のあるコンテンツとスモウルビー', id: 'chat-intro', day: -4, status: 'inProgress' },
    { classroomId: 'c2', name: '使用者の働きかけと応答', id: 'chat-input-output', day: -4, status: 'todo' },
    { classroomId: 'c3', name: 'メッセージで 2 人がやりとりする', id: 'chat-message', day: -11, status: 'submitted' },
    { classroomId: 'c4', name: 'ネットワークを利用したプログラム（メッシュ）', id: 'chat-mesh', day: -11, status: 'returned' },
];

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};
const tid = (id) => `[data-testid="${id}"]`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
try {
    // ---------- teacher:［授業］ ----------
    {
        const classrooms = ITEMS.map((a) => ({
            classroomId: a.classroomId,
            assignmentName: a.name,
            className: '技術',
            studentCount: 30,
            googleClassroomCourseId: null,
            coTeacherEmails: [],
            groupId: 'g1',
            topic: TOPIC,
            hasAssignment: true,
            status: 'active',
            role: 'owner',
            standardSource: standard(a.id),
            joinCode: `abc23${a.classroomId.slice(1)}`,
            createdAt: iso(now - 20 * DAY),
            expiresAt: iso(now + 80 * DAY),
            sortDate: lessonDay(a.day),
        }));
        const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => console.log('[pageerror]', e.message));
        await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: [], unreadCount: 0 } }));
        await page.route('**/kick-requests/pending', (r) => r.fulfill({ json: { requests: [] } }));
        await page.route('**/classroom-groups', (r) =>
            r.fulfill({
                json: {
                    groups: [
                        { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 30, status: 'active', schemaVersion: 2, topics: [TOPIC] },
                    ],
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
        await page.route(/\/classrooms\/c\d\/assignment$/, (r) => r.fulfill({ json: { assignment: { pages: [{ text: 'x' }] } } }));
        await page.route(/\/presence/, (r) => r.fulfill({ json: { presence: [] } }));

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
        // Wait for the 「第何時」 marks (the catalog is read after the list).
        await page.waitForFunction(() => document.querySelectorAll('[data-testid="classroom-board"] li, [data-testid^="classroom-board-row-toggle-"]').length >= 4);
        await page.waitForTimeout(1500);
        const board = await page.evaluate(() => ({
            order: Array.from(document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"]')).map((e) =>
                e.getAttribute('data-testid').replace('classroom-board-row-toggle-', ''),
            ),
            marks: Array.from(document.querySelectorAll('[data-testid^="classroom-board-current-mark-"]')).map((e) =>
                e.getAttribute('data-testid').replace('classroom-board-current-mark-', ''),
            ),
        }));
        record(
            'teacher［授業］: 第 1 時 at the top with the mark, then 第 2 時',
            board.order.slice(0, 2).join() === 'c1,c2' && board.marks.join() === 'c1',
            `order=${board.order.join(',')} marks=${board.marks.join(',')}`,
        );
        await page.screenshot({ path: resolve(SHOT_DIR, 'issue-4629-board-current-past.png') });
        if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, '0282-board-current-past-lesson-date.png') });
        await ctx.close();
    }

    // ---------- student: the class assignment list ----------
    {
        const ctx = await browser.newContext({ viewport: VIEWPORT });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => console.log('[pageerror]', e.message));
        const current = ITEMS[0];
        await page.route('**/classrooms/lookup', (r) =>
            r.fulfill({
                json: {
                    classroomId: 'c1',
                    groupId: 'g1',
                    className: '技術',
                    assignmentName: current.name,
                    studentCount: 30,
                    takenSeats: [1, 2, 3],
                    activeKickRequestIds: [],
                    expiresAt: null,
                },
            }),
        );
        await page.route('**/lesson-progress', (r) => r.fulfill({ json: { challenges: {}, current: null, updatedAt: null } }));
        await page.route('**/continuable-submissions', (r) => r.fulfill({ json: { submissions: [] } }));
        await page.route('**/classrooms/c1/assignment', (r) =>
            r.fulfill({ json: { assignment: { pages: [{ text: 'x' }] }, peerView: 'always' } }),
        );
        await page.route('**/classrooms/verify-session', (r) =>
            r.fulfill({ json: { valid: true, hasAssignment: true, submission: null, todayAssignmentId: null } }),
        );
        await page.route('**/classrooms/c1/class-assignments', (r) =>
            r.fulfill({
                json: {
                    groupId: 'g1',
                    className: '技術',
                    topics: [TOPIC],
                    todayAssignmentId: null,
                    assignments: ITEMS.map((a) => ({
                        classroomId: a.classroomId,
                        name: a.name,
                        topic: TOPIC,
                        sortDate: lessonDay(a.day),
                        status: a.status,
                        standardSource: standard(a.id),
                    })),
                },
            }),
        );
        const session = {
            role: 'student',
            classroomId: 'c1',
            className: '技術',
            assignmentName: current.name,
            joinCode: 'abc231',
            seatNumber: 7,
            memberId: 'seat-07',
            sessionToken: 'stub',
            joinedAt: new Date().toISOString(),
            groupId: 'g1',
            classYear: 2026,
        };
        await page.addInitScript((s) => {
            if (window.sessionStorage.getItem('__seeded')) return;
            window.sessionStorage.setItem('__seeded', '1');
            window.localStorage.setItem('smalruby:classroom', JSON.stringify(s));
        }, session);
        await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}`, { waitUntil: 'load' });
        await page.locator(tid('classroom-menu-button')).waitFor({ state: 'visible', timeout: 30000 });
        await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
        // A block in the project, so the welcome back is the one of a work in progress.
        await page.waitForFunction(() => window.smalruby && window.smalruby.vm, { timeout: 30000 });
        await page.evaluate(() => {
            const vm = window.smalruby.vm;
            const target = vm.editingTarget || vm.runtime.targets[vm.runtime.targets.length - 1];
            target.blocks.createBlock({
                id: 'docs-block',
                opcode: 'motion_movesteps',
                inputs: {},
                fields: {},
                next: null,
                parent: null,
                shadow: false,
                topLevel: true,
                x: 0,
                y: 0,
            });
        });
        await page.$eval(tid('classroom-menu-button'), (el) => el.click());
        await page.locator(tid('classroom-modal')).waitFor({ state: 'visible', timeout: 10000 });
        await page.locator(tid('classroom-open-class-assignments')).waitFor({ timeout: 15000 });
        await page.locator(tid('classroom-open-class-assignments')).click();
        await page.locator(tid('class-assignments-today')).waitFor({ timeout: 10000 });
        await page.waitForTimeout(1500);
        // The assignments already taught start folded; the order is checked (and shown in the docs) opened.
        const folded = await page.locator('[data-testid^="class-assignment-row-"]').count();
        await page.locator(tid('class-assignments-past-toggle')).click();
        await page.locator(tid('class-assignment-row-c2')).waitFor();
        const list = await page.evaluate(() => ({
            band: document.querySelector('[data-testid="class-assignments-today"]')?.textContent,
            date: document.querySelector('[data-testid="class-assignments-today-date"]')?.textContent,
            rows: Array.from(document.querySelectorAll('[data-testid^="class-assignment-row-"]')).map((e) =>
                e.getAttribute('data-testid').replace('class-assignment-row-', ''),
            ),
        }));
        record(
            'student list: 第 1 時 on the band with its lesson date, 第 2 時 first in the folded past rows',
            /双方向性のあるコンテンツとスモウルビー/.test(list.band || '') && /授業日/.test(list.date || '') && list.rows[0] === 'c2' && folded === 0,
            `band=${list.band} date=${list.date} rows=${list.rows.join(',')}`,
        );
        await page.screenshot({ path: resolve(SHOT_DIR, 'issue-4629-student-list-past-date.png') });
        if (DOCS_SHOTS) await page.screenshot({ path: resolve(DOCS_DIR, '0387-student-class-assignments-past-date.png') });
        await ctx.close();
    }
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
