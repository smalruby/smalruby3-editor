/**
 * クラス管理（先生）の本文の幅と、ヘッダーと本文のあいだの帯の場所を測る (#5833)。
 *
 * 先生の画面を順に開き、4 つの大きさで次を測る。
 *   - 本文（main の中身）の左端と幅。どの画面でも同じで、1600px 以下・真ん中でなければ exit 1
 *   - 入力の欄の幅（data-testid か id ごと）。JSON に残し、BEFORE に前の JSON を渡すと比べる
 *   - 1300×600 で本文とページがスクロールしないか、確定のボタンの下端
 *   - 帯の場所: 空のとき高さ 0。ログイン切れの知らせを出すと本文がその分だけ下がり、知らせが本文・ヘッダーの操作に重ならないか
 *
 * classroom API は route interception でスタブする。プレビューで流す:
 *   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-content-width.mjs
 *   LOCALE=en / LABEL=before（結果とスクショの名前に付く） / CHECK=0（測るだけ） / BEFORE=<前の JSON> / SHOTS=0（撮らない）
 * 結果は tmp/content-width-<LABEL>-<LOCALE>.json とスクショ tmp/content-width-*.png。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8601';
const LOCALE = process.env.LOCALE || 'ja';
const LABEL = process.env.LABEL || 'after';
const CHECK = process.env.CHECK !== '0';
const SHOT_DIR = process.env.SHOT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
mkdirSync(SHOT_DIR, { recursive: true });
const VIEWPORTS = [
    [1300, 600],
    [1024, 600],
    [1920, 1080],
    [667, 320],
];
const MAX_WIDTH = 1600;
const SEATS = 40;
const tid = (id) => `[data-testid="${id}"]`;
const GROUPS = [
    {
        groupId: 'g1',
        name: '技術',
        section: '2年1組',
        year: 2026,
        studentCount: SEATS,
        status: 'active',
        schemaVersion: 2,
        topics: ['ネットワーク'],
    },
];
const summaryOf = (id, assignmentName) => ({
    classroomId: id,
    className: '技術',
    assignmentName,
    joinCode: 'abc234',
    studentCount: SEATS,
    googleClassroomCourseId: null,
    googleClassroomAlternateLink: null,
    createdAt: '2026-10-10T00:00:00.000Z',
    expiresAt: '2027-10-10T00:00:00.000Z',
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    sortDate: '2026-10-10T00:00:00.000Z',
    hasAssignment: true,
    status: 'active',
    role: 'owner',
});
const CLASSROOMS = [summaryOf('c1', 'メッセージで 2 人がやりとりする'), summaryOf('c2', 'チャットの設計')];

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const json = (url, body) => page.route(url, (r) => r.fulfill({ json: body }));
await json('**/notifications', { notifications: [], unreadCount: 0 });
await json('**/kick-requests/pending**', { requests: [], activeAssignmentCount: 2 });
await json('**/teacher/evaluation-quota', {});
await json('**/classroom-groups', { groups: GROUPS });
await json('**/classroom-groups/migrate', { migrated: 0 });
await json('**/classroom-groups/*/presence', { seats: [] });
await json('**/shared-assignments**', { items: [], assignments: [] });
await json('**/classrooms?**', { classrooms: CLASSROOMS });
await json(/\/classrooms$/, { classrooms: CLASSROOMS });
for (const c of CLASSROOMS) {
    const url = `**/classrooms/${c.classroomId}`;
    const members = Array.from({ length: SEATS }, (_, i) => ({
        memberId: `seat-${String(i + 1).padStart(2, '0')}`,
        displayName: String(i + 1).padStart(2, '0'),
        lastActiveAt: '2026-10-25T03:00:00.000Z',
    }));
    await json(url, c);
    await json(`${url}/members`, { members });
    await json(`${url}/kick-requests`, { requests: [] });
    await json(`${url}/grading`, { grading: null });
    await json(`${url}/assignment`, { pages: [{ text: '2 人でメッセージを送り合おう。', imageUrl: null }], starterUrl: null });
    await json(`${url}/submissions`, { submissions: [] });
}

const measure = () =>
    page.evaluate(() => {
        const root = document.querySelector('[data-testid="classroom-teacher-modal"]');
        const main = root.querySelector('main');
        const band = root.querySelector('[data-testid="classroom-teacher-band"]');
        // The screen itself: inside the wrappers of the modal, after the row of tabs.
        let screen = main;
        do screen = [...screen.children].filter((el) => el.getClientRects().length).pop();
        while (/main-(relative|fill)/.test(screen.className));
        const r = screen.getBoundingClientRect();
        const css = getComputedStyle(screen);
        const left = r.left + parseFloat(css.paddingLeft);
        const fields = {};
        for (const el of main.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select')) {
            const key = el.dataset.testid || el.id;
            if (key && el.getClientRects().length) fields[key] = Math.round(el.getBoundingClientRect().width * 10) / 10;
        }
        const grid = root.querySelector('[class*="presence-grid_"]');
        return {
            screen: { left: r.left, width: r.width, right: r.right },
            text: { left, width: r.right - parseFloat(css.paddingRight) - left },
            fields,
            seatColumns: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : null,
            main: [main.scrollHeight, main.clientHeight],
            mainTop: main.getBoundingClientRect().top,
            bandHeight: band ? band.getBoundingClientRect().height : null,
            pageOk: document.scrollingElement.scrollHeight <= document.scrollingElement.clientHeight,
            sideways: main.scrollWidth <= main.clientWidth,
        };
    });
// The store of the page, from the fiber of the root.
const showAlert = (show) =>
    page.evaluate((visible) => {
        const host = [...document.querySelectorAll('body *')].find((el) => Object.keys(el).some((k) => k.startsWith('__reactContainer$')));
        let fiber = host[Object.keys(host).find((k) => k.startsWith('__reactContainer$'))];
        const queue = [fiber];
        let store = null;
        while (queue.length && !store) {
            fiber = queue.shift();
            store = fiber.memoizedProps?.store?.dispatch ? fiber.memoizedProps.store : null;
            if (fiber.child) queue.push(fiber.child);
            if (fiber.sibling) queue.push(fiber.sibling);
        }
        store.dispatch({
            type: `scratch-gui/alerts/${visible ? 'SHOW_ALERT' : 'CLOSE_ALERTS_WITH_ID'}`,
            alertId: 'classroomTeacherSessionExpired',
        });
    }, show);
// The alert against everything that can be pressed in the header and the screen, and the way out of the screen.
const measureAlert = () =>
    page.evaluate(() => {
        const root = document.querySelector('[data-testid="classroom-teacher-modal"]');
        const main = root.querySelector('main');
        const alert = document.querySelector('[class*="alert_alert_"]').getBoundingClientRect();
        const box = main.getBoundingClientRect();
        const covered = [...root.querySelectorAll('header button, main button, main input, main select, main textarea, main a')]
            .filter((el) => {
                if (el.closest('[data-testid="classroom-teacher-band"]')) return false;
                const r = el.getBoundingClientRect();
                if (!r.width || r.bottom <= box.top - 60) return false;
                // Scrolled out of its frame: not there to press.
                if (main.contains(el) && (r.bottom <= box.top || r.top >= box.bottom)) return false;
                return r.left < alert.right && r.right > alert.left && r.top < alert.bottom && r.bottom > alert.top;
            })
            .map((el) => el.dataset.testid || el.textContent.trim().slice(0, 20));
        const overMain = alert.bottom > box.top + 0.5 && alert.top < box.bottom;
        return { alert: { top: alert.top, bottom: alert.bottom }, mainTop: box.top, mainHeight: box.height, overMain, covered };
    });

const CONFIRM = {
    create: 'classroom-board-create-submit',
    standard: 'classroom-standard-create',
    passcode: 'classroom-passcode-lookup',
    settings: 'classroom-class-settings-save',
    'list-settings': 'classroom-class-settings-save',
    description: 'classroom-assignment-save',
    grading: 'classroom-eval-confirm',
};
const rows = [];
const alerts = [];
const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, `content-width-${LABEL}-${LOCALE}-${name}.png`) });
const confirmOf = async (name) => {
    const button = CONFIRM[name] && page.locator(tid(CONFIRM[name])).first();
    if (!button || !(await button.count())) return null;
    const box = await button.boundingBox();
    return box ? Math.round((box.y + box.height) * 10) / 10 : null;
};
// Two frames: the layout of the new size (or of the alert) is done.
const settle = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
// The pictures take most of the time: only the sizes that show the width and the place of the alert.
const SHOTS = process.env.SHOTS === '0' ? [] : ['1300x600', '1920x1080'];
const ALERT_SHOTS = process.env.SHOTS === '0' ? [] : ['1300x600', '667x320'];
const take = async (name) => {
    for (const [width, height] of VIEWPORTS) {
        const size = `${width}x${height}`;
        await page.setViewportSize({ width, height });
        await settle();
        rows.push({ name, size, ...(await measure()), confirm: await confirmOf(name) });
        if (SHOTS.includes(size)) await shot(`${name}-${size}`);
        await showAlert(true);
        await settle();
        alerts.push({ name, size, ...(await measureAlert()), confirm: await confirmOf(name) });
        if (ALERT_SHOTS.includes(size)) await shot(`${name}-${size}-alert`);
        await showAlert(false);
    }
    await page.setViewportSize({ width: 1300, height: 600 });
    await settle();
};
const click = (id) => page.locator(tid(id)).first().click();
const see = (id) => page.locator(tid(id)).first().waitFor();
const closeRow = () => click('classroom-close-row-close');

await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
await page.locator(tid('settings-menu')).click({ timeout: 40000 });
await click('settings-classroom-management');
await see('classroom-class-open-g1');
await take('class-list');
await click('classroom-class-settings-open-g1');
await see('classroom-class-settings-save');
await take('list-settings');
await closeRow();
await click('classroom-notifications-button');
await click('classroom-notifications-menu-button');
await click('classroom-notifications-open-all');
await see('classroom-notifications-page');
await take('notifications');
await click('classroom-breadcrumb-top');
await click('classroom-class-open-g1');
await see('classroom-board-stream');
await take('stream');
await click('classroom-board-tab-now');
await page.waitForTimeout(300);
await take('now');
await click('classroom-board-tab-classwork');
await take('classwork');
for (const [name, item] of [
    ['create', 'classroom-board-create'],
    ['standard', 'classroom-board-create-standard'],
    ['reuse', 'classroom-board-reuse'],
    ['catalog', 'classroom-board-shared-catalog'],
    ['passcode', 'classroom-board-passcode-import'],
]) {
    await click('classroom-board-create-menu');
    if (!(await page.locator(tid(item)).count())) {
        console.log(`skip ${name}: not in the menu`);
        await page.keyboard.press('Escape');
        continue;
    }
    await click(item);
    await see(name === 'catalog' ? 'shared-catalog-close' : 'classroom-close-row-close');
    await page.waitForTimeout(300);
    await take(name);
    await click(name === 'catalog' ? 'shared-catalog-close' : 'classroom-close-row-close');
}
await click('classroom-board-class-settings');
await see('classroom-board-settings-view');
await take('settings');
await closeRow();
await click('classroom-board-row-toggle-c1');
await click('classroom-board-open-c1');
await see('classroom-phase-teacher-detail');
await click('classroom-tab-members');
await take('members');
await click('classroom-tab-description');
await page.waitForTimeout(400);
await take('description');
await closeRow();
await see('classroom-board-create-menu');
await click('classroom-board-tab-grading');
await see('classroom-phase-teacher-evaluation');
await page.waitForTimeout(400);
await take('gradebook');
await click('classroom-gradebook-open-c1');
await see('classroom-eval-steps');
await take('grading');
await browser.close();

const failures = [];
const expect = (what, ok) => {
    console.log(`${ok ? 'ok' : 'NG'}  ${what}`);
    if (!ok) failures.push(what);
};
const n = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : '-');
if (CHECK) {
    for (const [width, height] of VIEWPORTS) {
        const size = `${width}x${height}`;
        const at = rows.filter((r) => r.size === size);
        const lefts = [...new Set(at.map((r) => n(r.text.left)))];
        const widths = [...new Set(at.map((r) => n(r.screen.width)))];
        expect(`${size}: the same left edge on every screen (${lefts.join(' / ')})`, lefts.length === 1);
        // A screen whose page scrolls has the scroll bar at its right: at most its width narrower.
        expect(`${size}: the same width (${widths.join(' / ')})`, Math.max(...widths) - Math.min(...widths) <= 17);
        expect(`${size}: at most ${MAX_WIDTH}px`, Math.max(...widths) <= MAX_WIDTH);
        const off = at.filter((r) => Math.abs(r.screen.left - (width - r.screen.right)) > 17).map((r) => r.name);
        expect(`${size}: in the middle ${off.join(' ')}`, off.length === 0);
        expect(`${size}: no sideways scroll`, at.every((r) => r.sideways && r.pageOk));
        expect(`${size}: the empty band has no height`, at.every((r) => r.bandHeight === 0));
        const over = alerts.filter((r) => r.size === size && (r.overMain || r.covered.length));
        expect(`${size}: the alert covers nothing ${over.map((r) => `${r.name}:${r.covered}`).join(' ')}`, over.length === 0);
    }
    const pc = rows.filter((r) => r.size === '1300x600');
    const scrolled = pc.filter((r) => r.main[0] > r.main[1]).map((r) => r.name);
    expect(`1300x600: the page of class management does not scroll ${scrolled.join(' ')}`, scrolled.length === 0);
    expect('1300x600: the confirm button is in the window', pc.every((r) => r.confirm === null || r.confirm <= 600));
    const hidden = alerts.filter((r) => r.size === '1300x600' && r.confirm !== null && r.confirm > 600).map((r) => r.name);
    expect(`1300x600: also with the alert ${hidden.join(' ')}`, hidden.length === 0);
    expect(`no page errors ${errors.join(' | ')}`, errors.length === 0);
}
if (process.env.BEFORE) {
    const before = JSON.parse(readFileSync(process.env.BEFORE, 'utf8')).rows;
    for (const r of rows) {
        const b = before.find((x) => x.name === r.name && x.size === r.size);
        if (!b) continue;
        const changed = Object.keys(r.fields).filter((k) => Math.abs(r.fields[k] - (b.fields[k] ?? -1)) > 1);
        if (changed.length) console.log(`field ${r.name} ${r.size}: ${changed.map((k) => `${k} ${b.fields[k]} → ${r.fields[k]}`).join(', ')}`);
        if (b.seatColumns !== r.seatColumns) console.log(`seat columns ${r.size}: ${b.seatColumns} → ${r.seatColumns}`);
    }
}
console.log('\n| 画面 | 大きさ | 本文の左端 | 枠の幅 | main の scrollHeight / clientHeight | 確定の下端 | 知らせが出たときの main の上端・確定の下端 | 重なった操作 |\n|---|---|---|---|---|---|---|---|');
for (const [i, r] of rows.entries()) {
    const a = alerts[i];
    console.log(
        `| ${r.name} | ${r.size} | ${n(r.text.left)} | ${n(r.screen.width)} | ${r.main.join(' / ')} | ${n(r.confirm)} | ${n(a.mainTop)}・${n(a.confirm)} | ${a.covered.join(' ')} |`,
    );
}
writeFileSync(resolve(SHOT_DIR, `content-width-${LABEL}-${LOCALE}.json`), JSON.stringify({ rows, alerts }, null, 1));
if (failures.length) console.log(`\nNG: ${failures.length}`);
process.exit(failures.length ? 1 : 0);
