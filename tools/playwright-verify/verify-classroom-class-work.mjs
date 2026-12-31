/**
 * 標準課題を作っている途中・クラスをアーカイブしている途中は、クラス管理のほかの画面へ移れない (#5912)。
 *
 * サーバーの答えを止めておき、途中の画面を 1300×600 と 667×320 で見る:
 *   - タブ・✕・［キャンセル］・クラス名・「クラス管理」・お知らせの 1 件・「お知らせを開く」が押せず、薄く見える
 *   - 「← エディタに戻る」は押せて、戻しても同じ画面のまま押せない。答えが届いたら［授業］の一覧と知らせ
 *   - 途中でも、Tab で「← エディタに戻る」→ ベル → アバター → 本文と進み（アーカイブの途中は本文に押せるものが無く、先頭へ回る）、Shift+Tab で戻れる。押せないタブには入らない (#5930)。
 *     途中でないときは、Tab で選ばれたタブ 1 つ（クラスの設定では先頭）に入り、矢印・Home・End・Enter で動く。
 *     react-modal は Safari のとき Tab を自分で動かすので、Safari と Chrome の UA の両方で見る
 *   - 作れなかったとき・アーカイブできなかったときは、すぐ押せる。アーカイブできたらクラス一覧
 *
 * classroom API は route interception でスタブする。標準課題の目録と中身はプレビューのものを読む。
 *   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-class-work.mjs
 * スクショは tmp/class-work-*.png。
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8601';
const SHOT_DIR = process.env.SHOT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
mkdirSync(SHOT_DIR, { recursive: true });
const tid = (id) => `[data-testid="${id}"]`;
const group = {
    groupId: 'g1',
    name: '技術',
    section: '2年1組',
    year: 2026,
    studentCount: 40,
    status: 'active',
    schemaVersion: 2,
    topics: [],
};
const classrooms = [];

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const failures = [];
const expect = (what, ok) => {
    console.log(`${ok ? 'ok' : 'NG'}  ${what}`);
    if (!ok) failures.push(what);
};

// An answer kept back until the script says so.
let held = null;
const hold = () =>
    new Promise((release) => {
        held = release;
    });
const answer = async (value) => {
    for (let i = 0; i < 100 && !held; i++) await page.waitForTimeout(100);
    if (!held) throw new Error('the request did not come');
    const release = held;
    held = null;
    release(value);
};

const json = (url, body) => page.route(url, (r) => r.fulfill({ json: body }));
await json('**/notifications', {
    notifications: [
        {
            notificationId: 'n1',
            title: '課題がもうすぐ消えます',
            link: { kind: 'classroom', classroomId: 'c1' },
            createdAt: '2026-10-10T00:00:00.000Z',
        },
    ],
    unreadCount: 1,
});
await json('**/kick-requests/pending**', { requests: [], activeAssignmentCount: 0 });
await json('**/teacher/evaluation-quota', {});
await page.route('**/classroom-groups', (r) => r.fulfill({ json: { groups: [group] } }));
await json('**/classroom-groups/migrate', { migrated: 0 });
await json('**/classroom-groups/*/presence', { seats: [] });
await page.route(/\/classroom-groups\/g1$/, async (r) => {
    const saved = await hold();
    if (!saved) return r.fulfill({ status: 500, json: { error: 'stub' } });
    group.status = 'archived';
    return r.fulfill({ json: group });
});
await page.route(/\/classrooms(\?.*)?$/, async (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: { classrooms } });
    const saved = await hold();
    if (!saved) return r.fulfill({ status: 500, json: { error: 'stub' } });
    const sent = r.request().postDataJSON();
    const made = {
        ...sent,
        classroomId: `c${classrooms.length + 1}`,
        joinCode: 'abc234',
        createdAt: '2026-12-31T00:00:00.000Z',
        expiresAt: '2027-12-31T00:00:00.000Z',
        groupId: 'g1',
        status: 'active',
        role: 'owner',
        coTeacherEmails: [],
    };
    classrooms.push(made);
    return r.fulfill({ json: made });
});
await page.route(/\/classrooms\/c\d+(\/.*)?$/, (r) => r.fulfill({ json: { members: [], submissions: [] } }));

const click = (id) => page.locator(tid(id)).first().click();
const see = (id) => page.locator(tid(id)).first().waitFor();
const gone = (id) => page.locator(tid(id)).first().waitFor({ state: 'detached' });
const look = (id) =>
    page
        .locator(tid(id))
        .first()
        .evaluate((el) => {
            const style = getComputedStyle(el);
            return { disabled: el.disabled, cursor: style.cursor, opacity: style.opacity, color: style.color };
        });
const TABS = ['stream', 'classwork', 'now', 'grading'].map((name) => `classroom-board-tab-${name}`);
const PATH = ['classroom-breadcrumb-class-list', 'classroom-breadcrumb-assignments', 'classroom-close-row-close'];
const NOTICES = ['classroom-notification-item-n1', 'classroom-notifications-open-all'];
const SIZES = [
    [1300, 600],
    [667, 320],
];

const BACK = 'classroom-teacher-back-to-editor';
const BELL = 'classroom-notifications-button';
const AVATAR = 'classroom-avatar-button';
const AGENTS = {
    safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    chrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};
// react-modal reads the user agent at every Tab key, so it can be changed without a reload.
const setAgent = (value) =>
    page.evaluate((ua) => Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua }), value);
const focused = () =>
    page.evaluate(() => {
        const el = document.activeElement;
        const id = el.getAttribute('data-testid');
        return { id, tab: el.getAttribute('role') === 'tab' ? id : null, inMain: !!el.closest('main') };
    });
/** Where the Tab key goes from `from`. */
const walk = async (from, key, steps) => {
    await page.locator(tid(from)).first().focus();
    const stops = [];
    for (let i = 0; i < steps; i++) {
        await page.keyboard.press(key);
        stops.push(await focused());
    }
    return stops;
};
const eachAgentAndSize = async (check) => {
    for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(200);
        for (const [agent, ua] of Object.entries(AGENTS)) {
            await setAgent(ua);
            await check(`${agent} ${width}x${height}`);
        }
    }
    await page.setViewportSize({ width: 1300, height: 600 });
};
/**
 * During the work the Tab key passes the tabs by, and does not stop in front of them. After the
 * avatar comes the screen, or the first button again when nothing in the screen can be pressed.
 */
const checkKeysLocked = (name, hasStopInMain) =>
    eachAgentAndSize(async (where) => {
        const stops = await walk(BACK, 'Tab', 4);
        const seen = JSON.stringify(stops.map((stop) => stop.id));
        const afterAvatar = hasStopInMain ? stops[2].inMain && stops[3].inMain : stops[2].id === BACK && stops[3].id === BELL;
        expect(`${name} ${where}: Tab goes to the bell, the avatar and on ${seen}`,
            stops[0].id === BELL && stops[1].id === AVATAR && afterAvatar);
        expect(`${name} ${where}: Tab does not go into a tab`, !stops.some((stop) => stop.tab));
        const [back] = await walk(BELL, 'Shift+Tab', 1);
        expect(`${name} ${where}: Shift+Tab goes back to the editor button (${back.id})`, back.id === BACK);
    });
/** Without the work, Tab goes into one tab, and the arrows, Home and End move between them. */
const checkKeysOpen = (name, stopId) =>
    eachAgentAndSize(async (where) => {
        const stops = (await walk(BACK, 'Tab', 7)).filter((stop) => stop.tab).map((stop) => stop.tab);
        expect(`${name} ${where}: Tab goes into one tab (${stops})`, stops.length === 1 && stops[0] === stopId);
        const shown = [];
        for (const id of TABS) if (await page.locator(tid(id)).count()) shown.push(id);
        await page.locator(tid(stopId)).focus();
        const moved = [];
        for (const key of ['Home', 'ArrowRight', 'End', 'ArrowRight', 'ArrowLeft']) {
            await page.keyboard.press(key);
            moved.push((await focused()).tab);
        }
        const last = shown[shown.length - 1];
        expect(`${name} ${where}: the arrows, Home and End move (${moved})`,
            moved.join() === [shown[0], shown[1], last, shown[0], last].join());
    });

/** Every way out is off and looks off, in both sizes. */
const checkLocked = async (name, ids, before) => {
    for (const [width, height] of SIZES) {
        const size = `${width}x${height}`;
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(200);
        await page.screenshot({ path: resolve(SHOT_DIR, `class-work-${name}-${size}.png`) });
        await click('classroom-notifications-button');
        await click('classroom-notifications-menu-button');
        for (const id of [...ids, ...NOTICES]) {
            const now = await look(id);
            const was = before[size][id];
            const differs = !was || now.opacity !== was.opacity || now.color !== was.color;
            expect(`${name} ${size}: ${id} is off and looks off ${JSON.stringify(now)}`,
                now.disabled && now.cursor !== 'pointer' && differs);
        }
        expect(`${name} ${size}: back to the editor can be pressed`, !(await look('classroom-teacher-back-to-editor')).disabled);
        await page.screenshot({ path: resolve(SHOT_DIR, `class-work-${name}-notices-${size}.png`) });
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await gone('classroom-notifications-panel');
    }
    await page.setViewportSize({ width: 1300, height: 600 });
};
/** How the same buttons look when they can be pressed. */
const looksOf = async (ids) => {
    const looks = {};
    for (const [width, height] of SIZES) {
        const size = `${width}x${height}`;
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(200);
        await click('classroom-notifications-button');
        await click('classroom-notifications-menu-button');
        looks[size] = {};
        for (const id of [...ids, ...NOTICES]) {
            looks[size][id] = await look(id);
            if (looks[size][id].disabled) expect(`${size}: ${id} can be pressed before`, false);
        }
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await gone('classroom-notifications-panel');
    }
    await page.setViewportSize({ width: 1300, height: 600 });
    return looks;
};
const checkOpen = async (name, ids) => {
    const off = [];
    for (const id of ids) if ((await look(id)).disabled) off.push(id);
    expect(`${name}: everything can be pressed ${off.join(' ')}`, off.length === 0);
};
const selected = () =>
    page.locator(`${tid('classroom-class-tabs')} [aria-selected="true"]`).first().getAttribute('data-tab');
const hideAndShow = async () => {
    await click('classroom-teacher-back-to-editor');
    await gone('classroom-teacher-modal');
    await click('settings-menu');
    await click('settings-classroom-management');
    await see('classroom-teacher-modal');
};

await page.goto(`${BASE}/?no_beforeunload=1&locale=ja&devlogin=stub-token`, { waitUntil: 'load' });
await page.locator(tid('settings-menu')).click({ timeout: 40000 });
await click('settings-classroom-management');
await click('classroom-class-open-g1');
await click('classroom-board-tab-classwork');
await click('classroom-board-create-menu');
await click('classroom-board-create-standard');
const checks = page.locator('[data-testid^="classroom-standard-item-check-"]');
await checks.first().waitFor();
await checks.first().check();

const standardIds = [...TABS, ...PATH, 'classroom-standard-cancel'];
const standardLooks = await looksOf(standardIds);
await checkKeysOpen('standard before', 'classroom-board-tab-classwork');

// Nothing is made: everything can be pressed at once.
await click('classroom-standard-create');
await answer(false);
await see('classroom-error');
await checkOpen('failed', standardIds);
await checkKeysOpen('failed', 'classroom-board-tab-classwork');
expect('failed: the standard assignments stay', await page.locator(tid('classroom-standard-view')).isVisible());

await click('classroom-standard-create');
for (let i = 0; i < 100 && !held; i++) await page.waitForTimeout(100);
await checkLocked('standard', standardIds, standardLooks);
await checkKeysLocked('standard', true);
await hideAndShow();
await see('classroom-standard-view');
await checks.first().waitFor();
expect('shown again: the choice stays', await checks.first().isChecked());
await checkLocked('standard-again', standardIds, standardLooks);
await answer(true);
await see('classroom-standard-success');
expect('made: ［授業］', (await selected()) === 'classwork' && !(await page.locator(tid('classroom-standard-view')).count()));
await checkOpen('made', [...TABS, PATH[0]]);
await page.screenshot({ path: resolve(SHOT_DIR, 'class-work-made-1300x600.png') });
await checkKeysOpen('made', 'classroom-board-tab-classwork');
for (const name of ['stream', 'classwork']) {
    await page.locator(tid(`classroom-board-tab-${name}`)).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    expect(`made: Enter opens the tab ${name}`, (await selected()) === name);
}

// Archiving the class.
const archive = async () => {
    await click('classroom-class-settings-archive');
    await click('classroom-class-settings-archive');
};
await click('classroom-board-class-settings');
await see('classroom-board-settings-view');
const settingsIds = [...TABS, ...PATH];
const settingsLooks = await looksOf(settingsIds);
await checkKeysOpen('settings', TABS[0]);
await archive();
for (let i = 0; i < 100 && !held; i++) await page.waitForTimeout(100);
await checkLocked('archive', settingsIds, settingsLooks);
// Every field and button of the class settings is off while the class is archived.
await checkKeysLocked('archive', false);
await answer(false);
await see('classroom-error');
await checkOpen('archive failed', settingsIds);
await checkKeysOpen('archive failed', TABS[0]);
// The confirmation may still be open after a failure.
await click('classroom-class-settings-archive');
if (!held && (await page.locator(tid('classroom-class-settings-archive-confirm-message')).count())) {
    await click('classroom-class-settings-archive');
}
await answer(true);
await see('classroom-show-archived');
expect('archived: the class list', !(await page.locator(tid('classroom-class-tabs')).count()));
expect(`no page errors ${errors.join(' | ')}`, errors.length === 0);

await browser.close();
if (failures.length) {
    console.error(`\nNG: ${failures.length}\n${failures.join('\n')}`);
    process.exit(1);
}
console.log('\nall ok');
