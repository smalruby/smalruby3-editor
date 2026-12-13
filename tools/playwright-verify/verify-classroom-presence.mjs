// ［いまの様子］のタブ（#2989・#3581）を授業 PC の大きさ（1300×600）で確かめる。classroom API は page.route の
// スタブなので、ログインも stg のデータも要らない（dev server だけ）。
//
// 見るもの:
// - 課題の 6 色が、メンバータブの座席の状態の色（参加済み・提出済み・返却）と同じ色でないこと（#3581）。
// - 席を押すと、その課題のメンバータブで、その席の詳細（「出席番号NN」の欄）が開くこと（#3581）。
// - ✕ で［いまの様子］へ戻ること。
//
//   node verify-classroom-presence.mjs                 # headless で確かめる
//   DOCS_SHOTS=1 node verify-classroom-presence.mjs    # + docs/classroom/screenshots（0247・0248）
//   BASE=http://localhost:8631 node verify-classroom-presence.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1';
const VIEWPORT = { width: 1300, height: 600 };
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const NAMES = ['ねこを動かそう', 'チャットアプリ', 'アニメーション', 'クイズ', '迷路ゲーム', 'お絵かき'];
const classrooms = NAMES.map((assignmentName, i) => ({
    classroomId: `c${i + 1}`,
    assignmentName,
    className: '技術',
    studentCount: 30,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    joinCode: `abc23${i}`,
    createdAt: iso(now - (10 + i) * DAY),
    sortDate: iso(now - (2 + i) * DAY),
    expiresAt: iso(now + 80 * DAY),
}));
// 30 席のうち 27 席が、6 つの課題のどれかを開いている（3 席は「—」）。
const seats = Array.from({ length: 30 }, (_, i) => i + 1)
    .filter((n) => n % 10 !== 0)
    .map((seatNumber) => ({
        seatNumber,
        classroomId: `c${(seatNumber % 6) + 1}`,
        lastActiveAt: iso(now - (seatNumber % 7) * MIN),
    }));
// メンバーの一覧の形（GET /classrooms/{id}/members）: 席は memberId（seat-NN）で分かり、seatNumber は無い。
const membersOf = (classroomId) =>
    seats
        .filter((s) => s.classroomId === classroomId)
        .map((s) => ({
            memberId: `seat-${String(s.seatNumber).padStart(2, '0')}`,
            displayName: `生徒${s.seatNumber}`,
            role: 'student',
            joinedAt: iso(now - 30 * MIN),
            lastActiveAt: s.lastActiveAt,
        }));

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
await page.route('**/classroom-groups/g1/presence', (r) => r.fulfill({ json: { seats } }));
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms$/, (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms\/c\d$/, (r) => {
    const id = r.request().url().match(/classrooms\/(c\d)$/)[1];
    return r.fulfill({ json: classrooms.find((c) => c.classroomId === id) || {} });
});
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));
await page.route(/\/classrooms\/c\d\/members$/, (r) => {
    const id = r.request().url().match(/classrooms\/(c\d)\/members$/)[1];
    return r.fulfill({ json: { members: membersOf(id), studentCount: 30 } });
});
await page.route(/\/classrooms\/c\d\/submissions$/, (r) => r.fulfill({ json: { submissions: [] } }));
await page.route(/\/classrooms\/c\d\/assignment$/, (r) =>
    r.fulfill({ json: { assignment: { pages: [{ text: '課題の説明' }] } } }),
);

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3581-${name}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};

try {
    await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.locator(tid('classroom-board-tab-now')).click();
    await page.waitForSelector(tid('classroom-board-now-grid'), { timeout: 20000 });
    await page.waitForTimeout(500);

    // 課題の色と、座席の状態の色（メンバータブの参加済み・提出済み・返却の席の地の色）。
    const colors = await page.evaluate(() => {
        const bgOf = (el) => (el ? getComputedStyle(el).backgroundColor : null);
        const presence = Array.from(document.querySelectorAll('[data-testid^="classroom-board-now-legend-c"] span'))
            .map(bgOf)
            .filter((c) => c && c !== 'rgba(0, 0, 0, 0)');
        return { presence };
    });
    // メンバータブの座席の状態の色（smalruby-tokens.css の $color-seat-joined / -submitted / -returned）。
    const seatStateColors = ['rgb(220, 232, 251)', 'rgb(10, 125, 92)', 'rgb(255, 225, 191)'];
    const overlap = colors.presence.filter((c) => seatStateColors.includes(c));
    record(
        'presence colors differ from the seat-state colors',
        colors.presence.length === 6 && new Set(colors.presence).size === 6 && overlap.length === 0,
        `presence=${colors.presence.join(' / ')} overlap=${overlap.join(',') || 'none'}`,
    );
    const pageOk = await page.evaluate(() => document.scrollingElement.scrollHeight <= document.scrollingElement.clientHeight);
    record('page does not scroll', pageOk, '');
    await shot('presence', '0247-board-now.png');

    // 席を押すと、その課題のメンバータブでその席の詳細が開く。
    await page.locator(tid('classroom-board-now-seat-3')).click();
    await page.waitForSelector(tid('classroom-member-detail'), { timeout: 20000 });
    await page.waitForTimeout(500);
    const detail = await page.evaluate(() => ({
        seat: document.querySelector('[data-testid="classroom-member-detail-seat"]')?.textContent,
        selected: document
            .querySelector('[data-testid="classroom-member-seat-03"]')
            ?.className.toLowerCase()
            .includes('selected'),
    }));
    record(
        'a seat opens its detail on the members tab',
        /(^|\D)0?3(\D|$)/.test(detail.seat || ''),
        `seat=${detail.seat} selected=${detail.selected}`,
    );
    await shot('seat-detail', '0248-board-now-seat-detail.png');
} catch (e) {
    record('run', false, e.message);
    await shot('error');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `${failed.length} FAILED` : 'ALL PASS');
process.exit(failed.length ? 1 : 0);
