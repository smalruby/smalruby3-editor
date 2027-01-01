// 「標準課題から作成」で、このクラスで作成済みの時間に「✓ 作成済み」を付け、単元の見出しの
// チェックでは作成済みを外す（#3432）。授業 PC の 1300x600 で確かめる。クラス管理の API は
// page.route で差しかえるので、ログインも stg のデータも要らない（dev server だけ。dev server は
// リポジトリの assignments/ を /assignments/ に出す）。
//
// 第 1 時（chat-intro）を作ってあるクラスで、札・右の枠の知らせ・見出しのチェックで外れること・
// 件数の文・主ボタンの下端（R6）・作ったあとの知らせを確かめる。何もチェックしないと作れないこと、
// 作成済みにチェックを入れると作る前に確認のダイアログが出ること（#3467）も確かめる。DOCS_SHOTS=1 で docs の画像も撮る。
//
//   node verify-classroom-standard-created.mjs
//   DOCS_SHOTS=1 node verify-classroom-standard-created.mjs
//   LOCALE=ja-Hira node verify-classroom-standard-created.mjs
//   BASE=http://localhost:8621 node verify-classroom-standard-created.mjs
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
    createdAt: iso(now - 10 * DAY),
    expiresAt: iso(now + 80 * DAY),
    ...over,
});
const classrooms = [
    assignment({
        classroomId: 'c1',
        assignmentName: '双方向性のあるコンテンツとスモウルビー',
        joinCode: 'abc234',
        sortDate: iso(now - 2 * DAY),
        standardSource: { id: 'chat-intro', version: '1.0.0' },
        unreturnedCount: 0,
    }),
];
const posted = [];
const put = [];

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
// 下に書いていない API も本物には届けない（プレビューで流すと stg が stub-token を 401 で断り、ログインの画面に戻るため）
await page.route(
    (url) => url.origin !== new URL(BASE).origin && url.protocol.startsWith('http'),
    (r) => (['fetch', 'xhr', 'preflight'].includes(r.request().resourceType()) ? r.fulfill({ json: {} }) : r.fallback()),
);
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
await page.route('**/classrooms?**', (r) => r.fulfill({ json: { classrooms } }));
await page.route(/\/classrooms$/, (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: { classrooms } });
    const body = r.request().postDataJSON();
    posted.push(body);
    const created = {
        classroomId: `s${posted.length}`,
        className: body.className,
        assignmentName: body.assignmentName,
        joinCode: `std${String(posted.length).padStart(3, '0')}`,
        studentCount: 30,
        groupId: body.groupId,
        topic: body.topic || null,
        sortDate: body.sortDate,
        meshGroupLimit: body.meshGroupLimit,
        standardSource: body.standardSource,
        status: 'active',
        createdAt: iso(now),
        expiresAt: iso(now + 90 * DAY),
    };
    return r.fulfill({ json: created });
});
await page.route(/\/classrooms\/[a-z0-9]+\/assignment$/, (r) => {
    if (r.request().method() === 'PUT') put.push(r.request().postDataJSON());
    return r.fulfill({ json: {} });
});
await page.route(/\/classrooms\/[a-z0-9]+\/(members|submissions)$/, (r) => r.fulfill({ json: { members: [], submissions: [] } }));
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3432-${name}${LOCALE === 'ja' ? '' : `-${LOCALE}`}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
// 中学校に絞ると、8 時間の単元がいちばん上に出る。札が付いても、8 行とも送らずに見える（#6000）。
const recordAllInSight = async (tagged) => {
    await page.selectOption(tid('classroom-standard-school'), 'jhs');
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => {
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const rows = [...list.querySelectorAll('[data-testid="classroom-standard-series-chat"] [role="button"]')];
        const bottom = (el) => Math.round(el.getBoundingClientRect().bottom);
        return {
            tags: list.querySelectorAll('[data-testid^="classroom-standard-created-chat-"]').length,
            scrollTop: list.scrollTop,
            frame: bottom(list),
            rows: rows.map(bottom),
        };
    });
    record(
        `the 8 hours are in the frame without scrolling, ${tagged} of them created`,
        at.tags === tagged && at.scrollTop === 0 && at.rows.length === 8 && at.rows.every((b) => b <= at.frame),
        JSON.stringify(at),
    );
};
const text = (id) => page.$eval(tid(id), (el) => el.textContent.trim()).catch(() => null);

try {
    // 2027年度版が前に出る前の並びに固定する（4 月 1 日からの並びは verify-classroom-standard-editions.mjs）。
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token&assignments_date=2027-03-31`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.waitForSelector(tid('classroom-board'), { timeout: 20000 });
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.locator(tid('classroom-board-create-menu')).click();
    await page.waitForTimeout(300);
    await page.locator(tid('classroom-board-create-standard')).click();
    await page.waitForSelector(tid('classroom-standard-created-chat-intro'), { timeout: 20000 });
    await page.locator(tid('classroom-standard-item-chat-intro')).click();
    await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
    await page.waitForTimeout(300);

    await recordAllInSight(1);
    await page.selectOption(tid('classroom-standard-school'), 'all');
    await page.locator(tid('classroom-standard-item-chat-intro')).click();
    await page.waitForTimeout(300);

    const tags = await page.$$eval('[data-testid^="classroom-standard-created-"]', (els) =>
        els.map((e) => e.getAttribute('data-testid').replace('classroom-standard-created-', '')),
    );
    record('only the created hour has the tag', tags.join(',') === 'chat-intro', `tags=${tags.join(',')} text=${await text('classroom-standard-created-chat-intro')}`);
    const info = await text('classroom-standard-detail-created');
    record('the detail says it is created', !!info, `info=${info} summary=${await text('classroom-standard-summary')}`);
    await shot('detail');

    // #3467: nothing checked → the main button cannot be pressed (the shown one is not created).
    const noneDisabled = await page.$eval(tid('classroom-standard-create'), (el) => el.disabled);
    record('nothing checked: the main button is disabled', noneDisabled, `summary=${await text('classroom-standard-summary')}`);
    // #3467: a created hour checked → the confirm dialog asks first; Cancel creates nothing.
    await page.locator(tid('classroom-standard-item-check-chat-intro')).check();
    await page.locator(tid('classroom-standard-create')).click();
    await page.waitForSelector(tid('classroom-standard-created-confirm'), { timeout: 5000 });
    await page.waitForTimeout(300);
    const confirmText = await text('classroom-standard-created-confirm');
    record('a created hour checked: the dialog asks before creating', !!confirmText, `dialog=${confirmText}`);
    await shot('created-confirm', '0277-board-standard-created-confirm.png');
    await page.locator(tid('classroom-standard-created-confirm-cancel')).click();
    await page.waitForTimeout(300);
    const dialogGone = !(await page.$(tid('classroom-standard-created-confirm')));
    record('Cancel closes the dialog and creates nothing', dialogGone && posted.length === 0, `POST=${posted.length}`);
    await page.locator(tid('classroom-standard-item-check-chat-intro')).uncheck();

    await page.locator(tid('classroom-standard-series-check-chat')).check();
    await page.waitForTimeout(300);
    const state = await page.evaluate(() => {
        const btn = document.querySelector('[data-testid="classroom-standard-create"]');
        const se = document.scrollingElement;
        // R6: the modal's main and the sub view do not scroll; the list and the detail are frames of their own.
        const main = document.querySelector('[data-testid="classroom-teacher-modal"] main');
        const view = document.querySelector('[data-testid="classroom-standard-view"]');
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const detail = document.querySelector('[data-testid="classroom-standard-detail"]');
        const sc = (el) => (el ? `${el.scrollHeight}/${el.clientHeight}` : '-');
        return {
            mainOk: main ? main.scrollHeight <= main.clientHeight : false,
            viewOk: view ? view.scrollHeight <= view.clientHeight : false,
            frames: `main=${sc(main)} view=${sc(view)} list=${sc(list)} detail=${sc(detail)}`,
            intro: document.querySelector('[data-testid="classroom-standard-item-check-chat-intro"]').checked,
            checked: document.querySelectorAll('[data-testid^="classroom-standard-item-check-chat-"]:checked').length,
            series: document.querySelector('[data-testid="classroom-standard-series-check-chat"]').checked,
            label: btn.textContent.trim(),
            bottom: Math.round(btn.getBoundingClientRect().bottom),
            pageOk: se.scrollHeight <= se.clientHeight,
            tagFits: (() => {
                const row = document.querySelector('[data-testid="classroom-standard-item-chat-intro"]');
                const tag = document.querySelector('[data-testid="classroom-standard-created-chat-intro"]');
                const r = row.getBoundingClientRect();
                const t = tag.getBoundingClientRect();
                return t.right <= r.right && t.top >= r.top && t.bottom <= r.bottom;
            })(),
        };
    });
    record(
        'the unit check leaves out the created hour',
        !state.intro && state.checked === 7 && state.series && state.label.includes('7'),
        `intro=${state.intro} checked=${state.checked} series=${state.series} label=${state.label} summary=${await text('classroom-standard-summary')}`,
    );
    record(
        'R6: the main button is in the window, main and the view do not scroll, the tag fits its row',
        state.bottom <= VIEWPORT.height && state.pageOk && state.mainOk && state.viewOk && state.tagFits,
        `bottom=${state.bottom}/${VIEWPORT.height} page=${state.pageOk ? 'no scroll' : 'SCROLLS'} ${state.frames} tagFits=${state.tagFits}`,
    );
    await shot('unit-checked', '0276-board-standard-created-mark.png');

    await page.locator(tid('classroom-standard-create')).click();
    await page.waitForSelector(tid('classroom-standard-success'), { timeout: 20000 });
    await page.waitForTimeout(500);
    const alert = await text('classroom-standard-success');
    record(
        'created 7, the alert says 1 was not created',
        posted.length === 7 && !posted.some((p) => p.standardSource.id === 'chat-intro') && /1/.test(alert),
        `POST=${posted.length} alert=${alert}`,
    );
    await shot('created');

    // #6048: nobody has submitted to the ones just made, so the stream does not say that a count is unknown.
    await page.locator(tid('classroom-board-tab-stream')).click();
    await page.waitForSelector(tid('classroom-board-retention-card'));
    record(
        'the stream says there is nothing to check right after making them',
        !!(await page.$(tid('classroom-board-retention-card-none'))) && !(await page.$(tid('classroom-board-check-unknown'))),
        await text('classroom-board-retention-card'),
    );
    await page.locator(tid('classroom-board-tab-classwork')).click();

    await page.locator(tid('classroom-board-create-menu')).click();
    await page.locator(tid('classroom-board-create-standard')).click();
    await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
    await recordAllInSight(8);
    await shot('all-created');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
