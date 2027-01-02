// 「標準課題から作成」(#3036・EPIC #2086) at the lesson PC size (1300x600). The classroom
// API is stubbed with page.route, so no login or stg data is needed — only the dev server
// (which also serves the repository's assignments/ at /assignments/).
//
// Measures (R6): the bottom of the main button ［作成］／［N 件を作成］, that the page and the
// modal's main do not scroll, and that only the list of units and hours scrolls inside its
// frame. The 8 hours of a unit are in the frame without scrolling, at 1300x600 (#6000), and the
// two columns are checked at the other sizes too. Then creates one unit and checks the success
// alert, the 📘 marks and the open row (the first one made) on the board; and once more with a
// failure in the middle.
// Takes the docs screenshots with DOCS_SHOTS=1.
//
//   node verify-classroom-standard-assignments.mjs                 # headless, asserts
//   DOCS_SHOTS=1 node verify-classroom-standard-assignments.mjs    # + docs/classroom/screenshots
//   LOCALE=ja-Hira node verify-classroom-standard-assignments.mjs  # ひらがなで測る
//   BASE=http://localhost:8621 node verify-classroom-standard-assignments.mjs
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
    assignment({ classroomId: 'c1', assignmentName: 'ねこを動かそう', joinCode: 'abc234', sortDate: iso(now - 2 * DAY) }),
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
        lessonDateUndecided: body.lessonDateUndecided === true,
        meshGroupLimit: body.meshGroupLimit,
        standardSource: body.standardSource,
        status: 'active',
        createdAt: iso(now),
        expiresAt: iso(now + 90 * DAY),
    };
    return r.fulfill({ json: created });
});
const patched = [];
// The assignment screen (#3470): GET / PATCH of one assignment.
await page.route(/\/classrooms\/s[0-9]+$/, (r) => {
    const id = r.request().url().split('/').pop();
    if (r.request().method() === 'PATCH') {
        patched.push({ id, ...r.request().postDataJSON() });
        return r.fulfill({ json: {} });
    }
    const i = Number(id.slice(1)) - 1;
    const body = posted[i] || {};
    return r.fulfill({
        json: {
            classroomId: id,
            className: body.className,
            assignmentName: body.assignmentName,
            joinCode: `std${String(i + 1).padStart(3, '0')}`,
            studentCount: 30,
            groupId: body.groupId,
            topic: body.topic || null,
            sortDate: body.sortDate,
            lessonDateUndecided: body.lessonDateUndecided === true,
            standardSource: body.standardSource,
            status: 'active',
            createdAt: iso(now),
            expiresAt: iso(now + 90 * DAY),
            archivedAt: null,
        },
    });
});
let failPutFrom = Infinity; // この回数めの PUT から失敗させる
await page.route(/\/classrooms\/[a-z0-9]+\/assignment$/, (r) => {
    if (r.request().method() === 'PUT' && put.length + 1 >= failPutFrom) return r.fulfill({ status: 500, json: {} });
    if (r.request().method() === 'PUT') put.push(r.request().postDataJSON());
    return r.fulfill({ json: {} });
});
await page.route(/\/classrooms\/[a-z0-9]+\/(members|submissions)$/, (r) => r.fulfill({ json: { members: [], submissions: [] } }));
await page.route(/\/kick-requests/, (r) => r.fulfill({ json: { requests: [] } }));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-3036-${name}${LOCALE === 'ja' ? '' : `-${LOCALE}`}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};
// R6: main button bottom, the modal's main / the sub view / the page do not scroll, the list frame scrolls.
const measure = () =>
    page.evaluate(() => {
        const se = document.scrollingElement;
        const main = document.querySelector('[data-testid="classroom-teacher-modal"] main');
        const view = document.querySelector('[data-testid="classroom-standard-view"]');
        const btn = document.querySelector('[data-testid="classroom-standard-create"]');
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const detail = document.querySelector('[data-testid="classroom-standard-detail"]');
        return {
            bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
            label: btn ? btn.textContent.trim() : null,
            mainOk: main ? main.scrollHeight <= main.clientHeight : false,
            main: main ? `${main.scrollHeight}/${main.clientHeight}` : '-',
            viewOk: view ? view.scrollHeight <= view.clientHeight : false,
            view: view ? `${view.scrollHeight}/${view.clientHeight}` : '-',
            list: list ? `${list.scrollHeight}/${list.clientHeight}` : '-',
            listScrolls: list ? list.scrollHeight > list.clientHeight : false,
            detail: detail ? `${detail.scrollHeight}/${detail.clientHeight}` : '-',
            pageOk: se.scrollHeight <= se.clientHeight,
            path: document.querySelector('[data-testid="classroom-teacher-header"] [data-testid="classroom-breadcrumbs"]')?.textContent,
            bg: view ? getComputedStyle(view).backgroundColor : null,
        };
    });
// 単元 1 つの行が、一覧の枠の中に切れずに入っているか（枠と、単元の見出し・各行の上下の端）。
const measureUnit = (unit) =>
    page.evaluate((name) => {
        const box = (el) => {
            const b = el.getBoundingClientRect();
            return [Math.round(b.top * 10) / 10, Math.round(b.bottom * 10) / 10];
        };
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const series = list.querySelector(`[data-testid="classroom-standard-series-${name}"]`);
        const frame = box(list);
        const head = box(series.firstElementChild);
        const rows = [...series.querySelectorAll('[role="button"]')].map(box);
        const inside = rows.filter(([top, bottom]) => top >= head[1] - 1 && bottom <= frame[1]).length;
        return { scrollTop: list.scrollTop, frame, head, rows, inside };
    }, unit);
// 左右の枠の位置と幅（1023px 以下は上下に並ぶ）。
const measureFrames = () =>
    page.evaluate(() => {
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const l = list.getBoundingClientRect();
        const b = list.nextElementSibling.getBoundingClientRect();
        const btn = document.querySelector('[data-testid="classroom-standard-create"]').getBoundingClientRect();
        const box = (e) => ['left', 'top', 'width', 'height'].map((k) => Math.round(e[k]));
        return {
            list: box(l),
            body: box(b),
            side: b.left >= l.right,
            wide: Math.max(0, ...[...document.querySelectorAll('main, [data-testid="classroom-standard-list"]')].map((e) => e.scrollWidth - e.clientWidth)),
            button: [Math.round(btn.right), Math.round(btn.bottom)],
        };
    });
const r6 = (m) =>
    `create bottom=${m.bottom}/${VIEWPORT.height} label=${m.label} page=${m.pageOk ? 'no scroll' : 'SCROLLS'} ` +
    `main=${m.main} view=${m.view} list=${m.list} detail=${m.detail}`;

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
    const items = await page.$$eval('[data-testid="classroom-board-create-menu-list"] [role="menuitem"]', (els) =>
        els.map((e) => e.getAttribute('data-testid')),
    );
    record(
        'create menu: 標準課題 after レッスン',
        items.indexOf('classroom-board-create-standard') === items.indexOf('classroom-board-create-lesson') + 1,
        items.join(' / '),
    );
    // 目録が読めないとき（D10）: 説明の文は残り、その場で読み直せる。
    await page.route('**/assignments/index.json*', (r) => r.abort(), { times: 1 });
    await page.locator(tid('classroom-board-create-standard')).click();
    await page.waitForSelector(tid('classroom-standard-reload'), { timeout: 20000 });
    const hintShown = () => page.evaluate(() => {
        const body = document.querySelector('[data-testid="classroom-standard-list"]').nextElementSibling;
        return body.lastElementChild.textContent.trim();
    });
    const failedHint = await hintShown();
    await shot('standard-index-failed');
    await page.locator(tid('classroom-standard-reload')).click();
    await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
    await page.waitForTimeout(500);
    record(
        'the catalog could not be read: the explanation stays, and it is read again there',
        failedHint.length > 20 && failedHint === (await hintShown()) && !(await page.$(tid('classroom-standard-error'))),
        failedHint,
    );
    record(
        'nothing is checked at first, and the first hour is shown',
        (await page.locator(`${tid('classroom-standard-list')} input:checked`).count()) === 0 &&
            (await page.locator(tid('classroom-standard-create')).isDisabled()),
        await page.locator(`${tid('classroom-standard-detail')} h4`).innerText(),
    );

    let m = await measure();
    record(
        'standard screen (nothing checked)',
        m.bottom !== null && m.bottom <= VIEWPORT.height && m.pageOk && m.mainOk && m.viewOk && m.listScrolls,
        `${r6(m)} path=${m.path} bg=${m.bg}`,
    );
    await shot('standard');

    // 中学校に絞ると、8 時間の単元がいちばん上に出る。8 行とも、送らずに見える（#6000）。
    const seriesId = 'chat';
    await page.selectOption(tid('classroom-standard-school'), 'jhs');
    await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
    await page.waitForTimeout(300);
    const u = await measureUnit(seriesId);
    record(
        'the 8 hours of a unit are in the frame without scrolling',
        u.scrollTop === 0 && u.rows.length === 8 && u.inside === 8,
        JSON.stringify(u),
    );
    for (const [width, height] of [[1024, 600], [1920, 1080], [1023, 768], [667, 320], [1300, 600]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        const f = await measureFrames();
        const wideEnough = width >= 1024;
        record(
            `the two frames at ${width}x${height}`,
            f.side === wideEnough && (!wideEnough || f.list[2] === 440) && f.wide === 0 && f.button[0] <= width &&
                (height < 500 || f.button[1] <= height),
            JSON.stringify(f),
        );
        await shot(`frames-${width}x${height}`);
    }

    // キーボードだけで: 行へ移って Enter で右が替わる。チェックの欄は Space。チェックでは右は替わらない。
    const title = () => page.locator(`${tid('classroom-standard-detail')} h4`).innerText();
    const before = await title();
    await page.locator(tid('classroom-standard-school')).focus();
    const focused = () => page.evaluate(() => document.activeElement.dataset.testid || '');
    const press = async (target) => {
        for (let i = 0; i < 12 && (await focused()) !== target; i++) await page.keyboard.press('Tab');
        return (await focused()) === target;
    };
    const toCheck = await press('classroom-standard-item-check-chat-input-output');
    await page.keyboard.press('Space');
    const same = (await title()) === before;
    const checkedByKey = await page.locator(tid('classroom-standard-item-check-chat-input-output')).isChecked();
    const toRow = await press('classroom-standard-item-chat-message');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    record(
        'keyboard: Tab, Space checks (the detail stays), Enter shows the detail',
        toCheck && same && checkedByKey && toRow && (await title()) !== before,
        `${before} -> ${await title()}`,
    );
    await page.locator(tid('classroom-standard-item-check-chat-input-output')).uncheck();

    // ✕ と［キャンセル］で［授業］に戻る。学校の種類は覚えている。
    for (const close of ['classroom-close-row-close', 'classroom-standard-cancel']) {
        await page.locator(tid(close)).click();
        const back = await page.locator(tid('classroom-board-list')).isVisible();
        await page.locator(tid('classroom-board-create-menu')).click();
        await page.locator(tid('classroom-board-create-standard')).click();
        await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
        const school = await page.locator(tid('classroom-standard-school')).inputValue();
        record(`${close} goes back to the board, the school type is kept`, back && school === 'jhs', school);
    }

    // Check a whole unit: the main button says［N 件を作成］.
    await page.locator(tid(`classroom-standard-series-check-${seriesId}`)).check();
    await page.locator(tid('classroom-standard-item-chat-message')).click();
    await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
    await page.waitForTimeout(300);
    m = await measure();
    const count = await page.$$eval(`${tid(`classroom-standard-series-${seriesId}`)} input[type="checkbox"]:checked`, (els) => els.length - 1);
    record(
        'standard screen (a unit checked)',
        m.bottom !== null && m.bottom <= VIEWPORT.height && m.pageOk && m.mainOk && m.viewOk && m.label.includes(String(count)),
        `${r6(m)} checked=${count}`,
    );
    await shot('standard-checked', '0267-board-standard-assignments.png');

    await page.locator(tid('classroom-standard-create')).click();
    await page.waitForSelector(tid('classroom-standard-success'), { timeout: 20000 });
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => ({
        alert: document.querySelector('[data-testid="classroom-standard-success"]')?.textContent,
        marks: Array.from(document.querySelectorAll('[data-testid^="classroom-board-standard-mark-"]')).map((e) => e.textContent),
        topic: Array.from(document.querySelectorAll('[data-testid^="classroom-board-section-standard-"]')).map((e) => e.textContent),
        rows: Array.from(document.querySelectorAll('[data-testid^="classroom-board-row-name-"]')).map((e) => e.textContent),
        undecided: document.querySelectorAll('[data-testid^="classroom-board-row-date-undecided-"]').length,
    }));
    const teacherOnly = put.some((p) => /script|rubric/.test(JSON.stringify(p.pages)));
    record(
        'created a unit in the series order',
        posted.length === count &&
            put.length === count &&
            posted.every((p) => p.topic && p.standardSource && p.sortDate) &&
            new Set(posted.map((p) => p.topic)).size === 1 &&
            // The lesson date is left undecided (#3470); the sort key goes up in the series order.
            posted.every((p) => p.lessonDateUndecided === true) &&
            posted.every((p, i) => i === 0 || p.sortDate > posted[i - 1].sortDate) &&
            after.undecided === count &&
            !teacherOnly &&
            after.marks.length === count &&
            after.topic.length === 1,
        `POST=${posted.length} PUT=${put.length} topic=${posted[0] && posted[0].topic} teacher materials in pages=${teacherOnly} ` +
            `alert=${after.alert} marks=${after.marks.join(',')} topic marks=${after.topic.join(',')}`,
    );
    // 作った中のいちばん前の時間の課題が右に出て、その行が一覧の枠の中に見える（D10）。
    const openedRow = (id) =>
        page.evaluate((rowId) => {
            const list = document.querySelector('[data-testid="classroom-board-list"]').getBoundingClientRect();
            const row = document.querySelector(`[data-testid="classroom-board-row-${rowId}"]`).getBoundingClientRect();
            const ids = [...document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"][aria-pressed="true"]')]
                .map((e) => e.dataset.testid.replace('classroom-board-row-toggle-', ''));
            const at = [row.top, row.bottom, list.top, list.bottom].map(Math.round);
            return { ids, at, seen: at[0] >= at[2] - 1 && at[1] <= at[3] + 1 };
        }, id);
    const first = await openedRow('s1');
    record('the first one made is open, and in sight', first.ids.join() === 's1' && first.seen, JSON.stringify(first));
    await shot('standard-created', '0268-board-standard-created.png');

    // The assignment screen of the first session: ［今日にする］ decides the lesson date in one click (#3470).
    await page.locator(tid('classroom-board-open-s1')).click();
    await page.locator(tid('classroom-detail-more-menu')).click(); // 授業日は ⋮ の中（#6320）
    await page.waitForSelector(tid('classroom-detail-lesson-date-undecided'), { timeout: 20000 });
    await page.waitForTimeout(500);
    const d = await page.evaluate(() => {
        const btn = document.querySelector('[data-testid="classroom-detail-lesson-date-today"]');
        const se = document.scrollingElement;
        return {
            line: document.querySelector('[data-testid="classroom-detail-lesson-date-undecided"]').textContent,
            bottom: Math.round(btn.getBoundingClientRect().bottom),
            pageOk: se.scrollHeight <= se.clientHeight,
        };
    });
    record(
        'assignment screen: the undecided lesson date and［今日にする］',
        d.bottom <= VIEWPORT.height && d.pageOk,
        `line=${d.line} today bottom=${d.bottom}/${VIEWPORT.height} page=${d.pageOk ? 'no scroll' : 'SCROLLS'}`,
    );
    await shot('detail-lesson-date-undecided', '0278-detail-lesson-date-undecided.png');
    await page.locator(tid('classroom-detail-lesson-date-today')).click();
    await page.waitForTimeout(500);
    await page.locator(tid('classroom-detail-more-menu')).click(); // 直ったあとの ⋮ の中も見る
    const p0 = patched[patched.length - 1] || {};
    record(
        '［今日にする］ saves today and clears undecided',
        p0.id === 's1' && p0.lessonDateUndecided === false && typeof p0.sortDate === 'string' &&
            !(await page.$(tid('classroom-detail-lesson-date-undecided'))),
        JSON.stringify(p0),
    );
    await page.keyboard.press('Escape');

    // 途中で失敗したとき（D10）: できた分は残り、失敗を伝え、できた中のいちばん前の行が開く。
    await page.locator(tid('classroom-close-row-close')).click();
    await page.locator(tid('classroom-board-create-menu')).click();
    await page.locator(tid('classroom-board-create-standard')).click();
    await page.waitForSelector(tid('classroom-standard-detail-goal'), { timeout: 20000 });
    await page.locator(tid('classroom-standard-series-check-sensor-control')).check();
    const madeBefore = posted.length;
    failPutFrom = put.length + 3;
    await page.locator(tid('classroom-standard-create')).click();
    await page.waitForSelector(tid('classroom-standard-success'), { timeout: 20000 });
    await page.waitForTimeout(700);
    const firstId = `s${madeBefore + 1}`;
    const partly = await openedRow(firstId);
    const told = await page.locator(tid('classroom-error')).first().innerText().catch(() => '');
    record(
        'stopped in the middle: what was made stays, the failure is told, the first one made is open',
        posted.length === madeBefore + 3 && partly.ids.join() === firstId && partly.seen && told.length > 0,
        `POST=${posted.length - madeBefore} told=${told} ${JSON.stringify(partly)}`,
    );
    await shot('standard-stopped');
} finally {
    await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed at ${VIEWPORT.width}x${VIEWPORT.height} (${LOCALE})`);
process.exit(failed.length ? 1 : 0);
