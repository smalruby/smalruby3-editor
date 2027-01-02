// 課題の画面に保存していない変更があるとき、どこを押して離れても「変更を破棄しますか？」と聞くか（#5831）。
// 画面の大きさ 3 つと、日本語・英語、キーボードだけの操作で確かめる。クラスの API は page.route で答えるので、ログインは要らない。
//
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-leave-assignment.mjs
// 最後に部分の名前（ja・small・other・en）を付けると、そこだけを流す（全部で 1 分半ほど）。
//   BASE=http://localhost:8621 node tools/playwright-verify/verify-classroom-leave-assignment.mjs
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8601';
const SHOT_DIR = process.env.SHOT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
mkdirSync(SHOT_DIR, { recursive: true });
const T = 15000;
const iso = (days) => new Date(Date.now() + days * 86400000).toISOString();
const classrooms = ['c1', 'c2'].map((classroomId, i) => ({
    classroomId,
    assignmentName: `課題${i + 1}`,
    joinCode: `abc23${i}`,
    className: '技術',
    studentCount: 20,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(-10),
    sortDate: iso(-2 - i),
    expiresAt: iso(80),
    meshGroupLimit: 6,
}));
const group = { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', status: 'active', schemaVersion: 2, topics: [] };
const notifications = [
    { notificationId: 'n1', title: 'お知らせ', body: '課題2', link: { kind: 'classroom', classroomId: 'c2' }, readAt: null, createdAt: iso(-1) },
    { notificationId: 'n2', title: 'リンクの無いお知らせ', body: '', link: null, readAt: null, createdAt: iso(-2) },
];

const only = process.argv[2];
const part = (name) => !only || only === name;

let failed = 0;
const record = (name, ok, detail = '') => {
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', args: ['--disable-dev-shm-usage'] });
const page = await (await browser.newContext({ locale: 'ja-JP' })).newPage();
page.on('pageerror', (e) => record('pageerror', false, e.message));
await page.route((url) => /classroom/.test(url.host), (route) => {
    const path = new URL(route.request().url()).pathname;
    const id = (path.match(/\/classrooms\/(c\d)/) || [])[1];
    let json = {};
    if (/\/notifications$/.test(path)) json = { notifications, unreadCount: 2 };
    else if (/\/kick-requests/.test(path)) json = { requests: [] };
    else if (/\/classroom-groups$/.test(path)) json = { groups: [group] };
    else if (/\/classrooms$/.test(path)) json = { classrooms };
    else if (/\/members$/.test(path)) json = { members: [] };
    else if (/\/submissions$/.test(path)) json = { submissions: [] };
    else if (/\/assignment$/.test(path)) json = { assignment: { pages: [{ text: 'はじめの説明' }] } };
    else if (id && /\/c\d$/.test(path)) json = classrooms.find((c) => c.classroomId === id);
    return route.fulfill({ json });
});

const tid = (id) => `[data-testid="${id}"]`;
const wait = (id) => page.waitForSelector(tid(id), { timeout: T });
const gone = (id) => page.waitForSelector(tid(id), { state: 'detached', timeout: T });
const click = (id) => page.locator(tid(id)).first().click({ timeout: T });
const QUESTION = 'classroom-close-row-discard-message';
const TEXT = 'textarea[data-testid^="classroom-assignment-page-text"]';
const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));

/** クラスの画面から課題1 を開き、［説明］を直す（dirty = false なら直さない）。 */
const openDetail = async (dirty = true) => {
    if (!(await page.$(tid('classroom-board')))) {
        await click('classroom-class-open-g1');
        await wait('classroom-board');
    }
    await click('classroom-board-tab-classwork');
    if ((await page.getAttribute(tid('classroom-board-row-toggle-c1'), 'aria-expanded')) !== 'true') {
        await click('classroom-board-row-toggle-c1');
    }
    await click('classroom-board-open-c1');
    await wait('classroom-phase-teacher-detail');
    await click('classroom-tab-description');
    await page.waitForFunction((s) => document.querySelector(s)?.value === 'はじめの説明', TEXT, { timeout: T });
    if (dirty) await page.locator(TEXT).first().fill('書きかけ');
};
/** 書きかけのまま画面を狭める。667×320 の［メンバー］は、右の欄が［説明］のタブに重なって押せないため、広い画面で開いておく。 */
const openDetailAt = async (width, height) => {
    await page.setViewportSize({ width: 1300, height: 600 });
    await openDetail();
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
};
const toBoard = async () => {
    if ((await page.$(tid('classroom-board'))) || (await page.$(tid('classroom-class-open-g1')))) return;
    // お知らせの一覧の「クラス管理」だけ、名前が違う。
    await click((await page.$(tid('classroom-breadcrumb-top'))) ? 'classroom-breadcrumb-top' : 'classroom-breadcrumb-class-list');
    if (await page.$(tid(QUESTION))) await click('classroom-close-row-discard');
    await wait('classroom-class-open-g1');
};

const detailOf = (name) => page.waitForFunction(
    ([sel, value]) => document.querySelector(sel)?.value === value,
    [tid('classroom-detail-assignment-name'), name],
    { timeout: T },
);
// 離れる所: 押し方・［キャンセル］でフォーカスが戻る所・［破棄］で着く所。
const WAYS = [
    { name: '✕', press: () => click('classroom-close-row-close'), back: 'classroom-close-row-close', arrive: () => wait('classroom-board') },
    { name: 'クラス名', press: () => click('classroom-breadcrumb-assignments'), back: 'classroom-breadcrumb-assignments', arrive: () => wait('classroom-board') },
    { name: 'クラス管理', press: () => click('classroom-breadcrumb-class-list'), back: 'classroom-breadcrumb-class-list', arrive: () => wait('classroom-class-open-g1') },
    {
        name: 'お知らせの一覧',
        press: async () => {
            await click('classroom-notifications-button');
            await click('classroom-notifications-menu-button');
            await click('classroom-notifications-open-all');
        },
        back: 'classroom-notifications-button',
        arrive: () => gone('classroom-phase-teacher-detail'),
    },
    {
        name: 'お知らせの行き先',
        press: async () => {
            await click('classroom-notifications-button');
            // ［キャンセル］のあとは、同じお知らせの説明から開く。
            if (!(await page.$(tid('classroom-notification-detail')))) {
                await page.locator(`${tid('classroom-notifications-panel')} li button`).first().click({ timeout: T });
            }
            await click('classroom-notification-go');
        },
        back: 'classroom-notifications-button',
        arrive: () => detailOf('課題2'),
    },
];

/** 確認の文と 2 つのボタンが画面の中にあり、ほかのものに隠れていないか。 */
const questionBox = () =>
    page.evaluate(() => {
        const ids = ['classroom-close-row-discard-message', 'classroom-close-row-discard-cancel', 'classroom-close-row-discard'];
        const se = document.scrollingElement;
        return {
            text: document.querySelector(`[data-testid="${ids[0]}"]`)?.textContent,
            visible: ids.map((id) => {
                const el = document.querySelector(`[data-testid="${id}"]`);
                const r = el.getBoundingClientRect();
                const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && el.contains(top);
            }),
            bottom: Math.round(document.querySelector(`[data-testid="${ids[2]}"]`).getBoundingClientRect().bottom),
            pageScrolls: se.scrollHeight > se.clientHeight,
            // 課題名の欄に重なっていないか。
            overlapsName: (() => {
                const a = document.querySelector(`[data-testid="${ids[0]}"]`).getBoundingClientRect();
                const b = document.querySelector('[data-testid="classroom-detail-assignment-name"]').getBoundingClientRect();
                return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
            })(),
        };
    });

const checkWay = async (label, way, width, height) => {
    await openDetailAt(width, height);
    await way.press();
    await wait(QUESTION);
    const box = await questionBox();
    record(`${label} ${way.name}: 聞く`, box.visible.every(Boolean) && !box.pageScrolls && !box.overlapsName, JSON.stringify(box));
    await click('classroom-close-row-discard-cancel');
    await gone(QUESTION);
    const at = await focused();
    const kept = await page.inputValue(TEXT);
    record(`${label} ${way.name}:［キャンセル］で残る`, at === way.back && kept === '書きかけ', `focus=${at} text=${kept}`);
    await way.press();
    await wait(QUESTION);
    await click('classroom-close-row-discard');
    await way.arrive();
    record(`${label} ${way.name}:［破棄］で押した所へ移る`, !(await page.$(tid(QUESTION))));
    await toBoard();
};

const start = async (locale) => {
    await page.setViewportSize({ width: 1300, height: 600 });
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
    await click('classroom-teacher-menu-button');
    await click('classroom-teacher-menu-class-list');
    await wait('classroom-class-open-g1');
};

try {
    const sizes = [...(part('ja') ? [[1300, 600]] : []), ...(part('small') ? [[1024, 600], [667, 320]] : [])];
    if (only !== 'en') await start('ja');
    for (const [width, height] of sizes) {
        const label = `${width}x${height}`;
        for (const way of width === 1300 ? WAYS : [WAYS[0], WAYS[2], WAYS[4]]) await checkWay(label, way, width, height);
        await openDetailAt(width, height);
        await click('classroom-breadcrumb-assignments');
        await wait(QUESTION);
        await page.waitForTimeout(400); // 確認が開く動き（0.15 秒）のあとに撮る
        await page.screenshot({ path: resolve(SHOT_DIR, `leave-assignment-${label}.png`) });
        await click('classroom-close-row-discard');
        await wait('classroom-board');
    }

    if (part('other')) {
        await page.setViewportSize({ width: 1300, height: 600 });
        await page.waitForTimeout(800);
        // 変更が無ければ、聞かずに移る。
        for (const way of WAYS) {
            await openDetail(false);
            await way.press();
            await way.arrive();
            record(`変更なし ${way.name}: 聞かない`, !(await page.$(tid(QUESTION))));
            await toBoard();
        }

        // 押しても画面が移らないお知らせでは、書きかけがあっても聞かない。
        await openDetail();
        await click('classroom-notifications-button');
        await click('classroom-notification-item-n2');
        await wait('classroom-notification-detail');
        record('リンクの無いお知らせ: 青いボタンが無い', !(await page.$(tid('classroom-notification-go'))));
        await click('classroom-notification-close');
        await gone('classroom-notifications-panel');
        record('リンクの無いお知らせ: 聞かずに、書きかけが残る', !(await page.$(tid(QUESTION))) && (await page.inputValue(TEXT)) === '書きかけ');
        await toBoard();

        // 聞いているあいだに別の所を押す: 確認は 1 つ・最後に押した所へ。
        await openDetail();
        await click('classroom-close-row-close');
        await wait(QUESTION);
        await click('classroom-breadcrumb-class-list');
        record('別の所を押しても確認は 1 つ', (await page.locator(tid(QUESTION)).count()) === 1, `focus=${await focused()}`);
        await click('classroom-close-row-discard');
        await wait('classroom-class-open-g1');
        record('最後に押した所へ移る', true);

        // キーボードだけ: Enter で押し、Esc でとどまり、Tab と Enter で［破棄］。
        await openDetail();
        await page.locator(tid('classroom-breadcrumb-assignments')).focus();
        await page.keyboard.press('Enter');
        await wait(QUESTION);
        record('キーボード:［キャンセル］にフォーカス', (await focused()) === 'classroom-close-row-discard-cancel');
        await page.keyboard.press('Escape');
        await gone(QUESTION);
        record('キーボード: Esc でとどまる', (await focused()) === 'classroom-breadcrumb-assignments', `focus=${await focused()}`);
        await page.keyboard.press('Enter');
        await wait(QUESTION);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await wait('classroom-board');
        // フォーカスは、画面が移ったあとに動く。
        await page.waitForFunction(() => document.activeElement?.closest('main'), null, { timeout: 3000 }).catch(() => {});
        const inMain = await page.evaluate(() => (document.activeElement?.closest('main') ? 'main' : document.activeElement?.outerHTML.slice(0, 160)));
        record('キーボード:［破棄］のあと、フォーカスが移った画面にある', inMain === 'main', `focus=${inMain}`);

        // 「← エディタに戻る」は聞かない。メニューバーからの移動は聞く。
        await openDetail();
        await click('classroom-teacher-back-to-editor');
        await gone('classroom-teacher-modal');
        record('「← エディタに戻る」は聞かない', true);
        await click('classroom-teacher-menu-button');
        await click('classroom-teacher-menu-class-list');
        await wait(QUESTION);
        record('メニューバーからの移動: 聞く', (await page.inputValue(TEXT)) === '書きかけ', `focus=${await focused()}`);
        await click('classroom-close-row-discard');
        await wait('classroom-class-open-g1');
        record('メニューバーからの移動:［破棄］で移る', true);
    }

    if (part('en')) {
        await start('en');
        for (const [width, height] of [[1024, 600], [667, 320]]) {
            await checkWay(`en ${width}x${height}`, WAYS[1], width, height);
            await openDetailAt(width, height);
            await click('classroom-breadcrumb-assignments');
            await wait(QUESTION);
            await page.waitForTimeout(400); // 確認が開く動き（0.15 秒）のあとに撮る
            await page.screenshot({ path: resolve(SHOT_DIR, `leave-assignment-en-${width}x${height}.png`) });
            await click('classroom-close-row-discard');
            await wait('classroom-board');
        }
    }
} catch (e) {
    record('途中で止まった', false, e.message);
    await page.screenshot({ path: resolve(SHOT_DIR, 'leave-assignment-error.png') });
} finally {
    await browser.close();
}
console.log(failed ? `${failed} 件 NG` : 'すべて OK');
process.exit(failed ? 1 : 0);
