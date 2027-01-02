// ［授業］で選んだ課題の保存期限の知らせ（期限が近い・期限切れ）の折り返し方を測る（#6047）。
// API は page.route でまねる（ログインも stg も要らない）。
//
// 測るもの: 印（⚠・砂時計）と文の 1 行めが同じ段にあること・［全作品ダウンロード］が枠からはみ出さないこと・
// ダウンロード中（「1/1」のような数）でも同じこと。幅 1300・1024（右の枠）と 1000・667（開いた行）、文字の大きさ 16px と 20px（「大」）。
// 課題の画面の保存期限の 1 行も、同じ幅で測る。
//
//   node verify-classroom-retention-notice.mjs                 # ja・en・ja-Hira を並べて流す（画面 3 枚）
//   LOCALES=en node verify-classroom-retention-notice.mjs
//   node on-preview.mjs --pr <PR> verify-classroom-retention-notice.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const LOCALES = (process.env.LOCALES || 'ja,en,ja-Hira').split(',');
const SIZES = [[1300, 600], [1024, 600], [1000, 600], [667, 320]];
const FONTS = [16, 20];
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
    ...over,
});
const classrooms = [
    assignment({ classroomId: 'c1', assignmentName: 'くり返しで図形をかこう', joinCode: 'kx7p2m', sortDate: iso(now - 80 * DAY), expiresAt: iso(now + 5 * DAY) }),
    assignment({ classroomId: 'c2', assignmentName: '変数で点数を数えよう', joinCode: 'q8wz3e', sortDate: iso(now - 95 * DAY), expiresAt: iso(now - 2 * DAY) }),
];
const members = [1, 2, 3].map((n) => ({ memberId: `seat-0${n}`, joinedAt: iso(now) }));
const submissions = members.map((m, i) => ({
    submissionId: `s${i}`,
    memberId: m.memberId,
    status: 'submitted',
    submittedAt: iso(now),
    projectUrl: `https://works.invalid/${i}.sb3`,
}));
const tid = (id) => `[data-testid="${id}"]`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const failures = [];

const run = async (locale) => {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const cdp = await ctx.newCDPSession(page);
    const record = (name, ok, detail = '') => {
        console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
        if (!ok) failures.push(name);
    };
    page.on('pageerror', (e) => record('no page error', false, e.message));
    // 作品の取得は答えないままにして、ダウンロード中の「1/1」で止める。
    await page.route('https://works.invalid/**', () => {});
    await page.route((url) => /classroom/.test(url.host), (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (body) => route.fulfill({ json: body });
        if (path.endsWith('/notifications')) return json({ notifications: [], unreadCount: 0 });
        if (/kick-requests/.test(path)) return json({ requests: [] });
        if (path.endsWith('/presence')) return json({ seats: [] });
        if (path.endsWith('/migrate')) return json({ migrated: 0 });
        if (path.endsWith('/classroom-groups')) {
            return json({ groups: [{ groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 30, status: 'active', schemaVersion: 2, topics: [] }] });
        }
        if (path.endsWith('/classrooms')) return json({ classrooms });
        if (path.endsWith('/members')) return json({ members });
        if (path.endsWith('/submissions')) return json({ submissions });
        if (path.endsWith('/assignment')) return json({ assignment: { pages: [{ text: 'ねこを動かそう。' }] } });
        return json(classrooms.find((c) => path.endsWith(`/${c.classroomId}`)) || {});
    });

    /** 知らせの印・文の 1 行め・ボタンの位置を読む。文は、印とボタンの外にある文字。 */
    const measure = (box) =>
        page.$eval(tid(box), (el) => {
            el.scrollIntoView({ block: 'nearest' });
            const button = el.querySelector('button');
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const texts = [];
            while (walker.nextNode()) {
                const node = walker.currentNode;
                if (!button.contains(node) && node.data.replace(/[⚠\u200b\s]/g, '')) texts.push(node);
            }
            const range = document.createRange();
            const lines = texts.flatMap((node) => {
                range.selectNodeContents(node);
                return [...range.getClientRects()];
            });
            const icon = el.querySelector('[data-icon]');
            const warn = [...el.querySelectorAll('span')].find((s) => s.textContent === '⚠');
            const mark = (icon || warn).getBoundingClientRect();
            const frame = el.getBoundingClientRect();
            const b = button.getBoundingClientRect();
            const first = lines[0];
            const round = (n) => Math.round(n * 10) / 10;
            const middle = (r) => r.top + r.height / 2;
            return {
                markOff: round(middle(mark) - middle(first)),
                beside: mark.right <= first.left + 1,
                lines: new Set(lines.map((r) => Math.round(r.top))).size,
                buttonBelow: b.top >= Math.max(...lines.map((r) => r.bottom)) - 1,
                buttonIn: b.left >= frame.left - 0.5 && b.right <= frame.right + 0.5 && b.bottom <= frame.bottom + 0.5,
                fits: el.scrollWidth <= el.clientWidth,
                button: button.textContent,
                w: round(frame.width),
                h: round(frame.height),
                x: [mark, first, b].map((r) => `${round(r.left - frame.left)},${round(r.top - frame.top)}`).join(' '),
            };
        });
    // 同じ段: 印と 1 行めの真ん中の高さの差が 4px 以内。
    const isGood = (m) => Math.abs(m.markOff) <= 4 && m.beside && m.buttonIn && m.fits;

    const openClasswork = async () => {
        await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
        await page.waitForSelector(tid('classroom-teacher-menu-button'), { timeout: 60000 });
        await page.waitForTimeout(1500);
        await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
        await page.waitForSelector(tid('classroom-teacher-menu-class-list'), { state: 'attached' });
        await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
        await page.locator(tid('classroom-class-open-g1')).click();
        await page.locator(tid('classroom-board-tab-classwork')).click();
        await page.waitForSelector(tid('classroom-board-pane'));
    };
    const eachSize = async (name, box) => {
        for (const font of FONTS) {
            await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
            for (const [width, height] of SIZES) {
                await page.setViewportSize({ width, height });
                await page.waitForSelector(tid(box));
                await page.waitForTimeout(300);
                const m = await measure(box);
                record(`${name} ${width}x${height} ${font}px`, isGood(m), JSON.stringify(m));
                if (process.env.SHOTS !== '0') {
                    await page.screenshot({ path: resolve(SHOT_DIR, `issue-6047-${name.replace(/[^\w-]+/g, '-')}-${width}-${font}.png`) });
                }
            }
        }
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
        await page.setViewportSize({ width: 1300, height: 600 });
        await page.waitForTimeout(300);
    };

    for (const [id, kind] of [['c1', 'near'], ['c2', 'expired']]) {
        await openClasswork();
        const row = page.locator(tid(`classroom-board-row-toggle-${id}`));
        if ((await row.getAttribute('aria-pressed')) !== 'true') await row.click();
        await eachSize(`${locale} ${kind}`, `classroom-board-expiry-${id}`);
        await page.locator(tid(`classroom-board-open-${id}`)).click();
        await page.waitForSelector(tid('classroom-retention-banner-download'));
        await eachSize(`${locale} ${kind} detail`, 'classroom-retention-banner');
        await page.locator(tid('classroom-close-row-close')).click();
        await page.locator(tid(`classroom-board-download-${id}`)).click();
        await page.waitForFunction((sel) => /^\d+\/\d+$/.test(document.querySelector(sel)?.textContent || ''), tid(`classroom-board-download-${id}`));
        await eachSize(`${locale} ${kind} downloading`, `classroom-board-expiry-${id}`);
    }
    await ctx.close();
};

try {
    const done = await Promise.allSettled(LOCALES.map(run));
    done.forEach((d, i) => {
        if (d.status === 'rejected') {
            failures.push(LOCALES[i]);
            console.log(`FAIL [${LOCALES[i]}] ${d.reason.message}`);
        }
    });
} finally {
    await browser.close();
}
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
