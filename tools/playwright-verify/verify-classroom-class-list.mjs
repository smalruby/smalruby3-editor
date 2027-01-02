// The class list (#1959: EPIC #1956 Q4・Q5・Q12) at the lesson PC size (1300x600). The
// classroom API is stubbed with page.route, so no login or stg data is needed — only the
// dev server.
//
// Scenarios:
//   eight     8 classes: every card is on screen (4 x 2), the 「確認が必要な課題」 band shows the
//             assignments with submissions not returned (`unreturnedCount` of GET /classrooms,
//             #1972), ［開く］ opens the assignment's members, the main button is visible and the
//             page / body do not scroll (R6). Takes the docs screenshot 0210 with DOCS_SHOTS=1.
//             The cards of the classes with a lesson ahead have the next lesson line (#5494), and
//             a lesson that is over is marked as the last one (#5502).
//   loading   the cards keep their height when the assignments arrive, with or without the
//             next lesson line (docs/design-system/components/loading.md).
//   many      11 classes: only the card frame scrolls.
//   oldapi    GET /classrooms without `unreturnedCount` (before #1972): no band.
//   empty     no class: the empty message.
//   failed    the class list cannot be read (#5483): it is said with ［もう一度読み込む］ (docs 0419), not
//             「まだクラスがありません」, and the assignments are not said to be in no class. The button reads again.
//   waiting   a notification of みんなの課題 pressed before the classes arrive waits for them (#5483).
//   archived  「アーカイブ済みのクラス」 switches to the archived cards with ［元に戻す］ (docs 0216),
//             and ⋮ › アーカイブ on a card asks first (docs 0235).
//   menu      ⋮ on a card can be pressed where it is seen (#6319): every corner of its item is the item
//             itself (not cut by the card or the frame, nothing over it), on every card, at 1300x600,
//             1024x600, 1023x600 and 667x320 (a phone on its side). The same for the ⋮ of the assignments and topics.
//   long      long class names and sections are cut with「…」 on one line.
//   keyboard  Tab reaches the cards and their buttons; Enter opens ⋮, Escape closes it.
//
//   node verify-classroom-class-list.mjs                  # headless, asserts (exit 1 on a failure)
//   DOCS_SHOTS=1 node verify-classroom-class-list.mjs     # + docs/classroom/screenshots
//   LOCALE=en node verify-classroom-class-list.mjs        # the badges wrap under the longer English summary, so the checks that
//                                                         # need 8 cards on one screen or an unchanged card height fail
//   LOCALE=ja-Hira node verify-classroom-class-list.mjs   # ひらがなで測る (DOCS_SHOTS は ja のときだけ)
//   PART=menu (or PART=list) node verify-classroom-class-list.mjs   # only the menu scenario (or all the others)
//   BASE=http://localhost:8621 node verify-classroom-class-list.mjs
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

const CLASS_DEFS = [
    ['技術', '2年1組', 40, { googleClassroomCourseId: 'gc1' }],
    ['情報', '1年A', 38, { genai: { enabled: true, service: 'gemini' } }],
    ['総合', '', 32, {}],
    ['技術', '2年2組', 39, { role: 'co-teacher' }],
    ['技術', '2年3組', 40, {}],
    ['プログラミング部', '', 12, {}],
    ['技術', '1年1組', 40, {}],
    ['情報', '1年B', 37, {}],
    ['技術', '3年1組', 36, {}],
    ['技術', '3年2組', 35, {}],
    ['理科', '2年1組', 40, {}],
];
const LONG_NAME = '技術・家庭科（情報の技術）プログラミングによる問題の解決と双方向性のあるコンテンツ';
const LONG_SECTION = '2年1組 A コース（火曜 3・4 時間目）';

const makeGroups = (n, { long = false } = {}) =>
    CLASS_DEFS.slice(0, n).map(([name, section, studentCount, over], i) => ({
        groupId: `g${i + 1}`,
        name: long && i < 2 ? LONG_NAME : name,
        section: long && i < 2 ? LONG_SECTION : section,
        year: 2026,
        studentCount,
        status: 'active',
        schemaVersion: 2,
        topics: [],
        role: 'owner',
        createdAt: iso(now - (60 - i) * DAY),
        ...over,
    }));

const assignment = (over) => ({
    studentCount: 30,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(now - 10 * DAY),
    expiresAt: iso(now + 80 * DAY),
    ...over,
});
const makeClassrooms = (groups) => {
    const list = [];
    groups.forEach((g, i) => {
        if (i === 6) return; // 技術 1年1組 has no assignment yet
        list.push(
            assignment({
                classroomId: `c${i + 1}a`,
                groupId: g.groupId,
                className: g.name,
                assignmentName: i % 2 ? '双方向のコンテンツ' : 'ねこを動かそう',
                joinCode: `ab${i}cde`,
                sortDate: iso(now - (i + 1) * DAY),
            }),
        );
        if (i < 5) {
            list.push(
                assignment({
                    classroomId: `c${i + 1}b`,
                    groupId: g.groupId,
                    className: g.name,
                    assignmentName: 'チャットアプリを作ろう',
                    joinCode: `xy${i}zwq`,
                    sortDate: iso(now + (i + 2) * DAY),
                }),
            );
        }
    });
    return list;
};
// unreturnedCount (#1972): c1a has 12 not returned, c2a 25, the others are all returned.
// c3a stands for a lesson assignment: it has no count and is left out of the band.
const withCounts = (classrooms) =>
    classrooms.map((c) => (c.classroomId === 'c3a' ? c : { ...c, unreturnedCount: { c1a: 12, c2a: 25 }[c.classroomId] || 0 }));

const results = [];
const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};

// `hold`: a promise the list of assignments waits for (the loading scenario).
// `failGroups`: GET /classroom-groups answers 500. `holdGroups`: a promise it waits for.
const state = { groups: [], classrooms: [], hold: null, failGroups: false, holdGroups: null, notifications: [] };
const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
// Anything not stubbed below: the real API would answer 401 to the stub token and log out.
await page.route((url) => /classroom/.test(url.host), (r) => r.fulfill({ json: {} }));
await page.route('**/notifications', (r) => r.fulfill({ json: { notifications: state.notifications, unreadCount: state.notifications.length } }));
await page.route('**/kick-requests/pending', (r) => r.fulfill({ json: { requests: [] } }));
await page.route('**/classroom-groups', async (r) => {
    await state.holdGroups;
    await r.fulfill(state.failGroups ? { status: 500, json: { error: 'stub' } } : { json: { groups: state.groups } });
});
await page.route('**/shared-assignments**', (r) => r.fulfill({ json: { assignments: [], items: [] } }));
await page.route('**/classroom-groups/migrate', (r) => r.fulfill({ json: { migrated: 0 } }));
const fulfillClassrooms = async (r) => {
    await state.hold;
    await r.fulfill({ json: { classrooms: state.classrooms } });
};
await page.route('**/classrooms?**', fulfillClassrooms);
await page.route(/\/classrooms$/, fulfillClassrooms);
// The assignment detail opened from the band.
await page.route(/\/classrooms\/[^/?]+$/, (r) => {
    const id = r.request().url().match(/classrooms\/([^/?]+)$/)[1];
    return r.fulfill({ json: state.classrooms.find((c) => c.classroomId === id) || {} });
});
await page.route(/\/classrooms\/[^/]+\/members$/, (r) => r.fulfill({ json: { members: [] } }));
await page.route(/\/classrooms\/[^/]+\/submissions$/, (r) => r.fulfill({ json: { submissions: [] } }));
await page.route(/\/classrooms\/[^/]+\/kick-requests$/, (r) => r.fulfill({ json: { requests: [] } }));
await page.route(/\/classrooms\/[^/]+\/assignment$/, (r) => r.fulfill({ json: { assignment: null } }));

const tid = (id) => `[data-testid="${id}"]`;
const shot = async (name, docsName) => {
    await page.screenshot({ path: resolve(SHOT_DIR, `issue-1959-${name}${LOCALE === 'ja' ? '' : `-${LOCALE}`}.png`) });
    if (DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS_DIR, docsName) });
};

const openList = async ({ groups, classrooms }) => {
    state.groups = groups;
    state.classrooms = classrooms;
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForTimeout(2500);
    // The dev server's warning overlay would swallow the clicks.
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-phase-teacher-class-list'), { timeout: 20000 });
    await page.waitForTimeout(800);
};

// R6: the main button's bottom, the body (the class list screen) and the page, and the card frame.
const measure = () =>
    page.evaluate(() => {
        const se = document.scrollingElement;
        const body = document.querySelector('[data-testid="classroom-phase-teacher-class-list"]');
        const btn = document.querySelector('[data-testid="classroom-class-create"]');
        const frame = document.querySelector('[data-testid="classroom-class-list-scroll"]');
        const cards = Array.from(document.querySelectorAll('[data-testid^="classroom-class-card-"]'));
        const frameRect = frame ? frame.getBoundingClientRect() : null;
        const visible = cards.filter((c) => {
            const r = c.getBoundingClientRect();
            return frameRect && r.top >= frameRect.top - 1 && r.bottom <= frameRect.bottom + 1;
        });
        const lastBottom = cards.length ? Math.max(...cards.map((c) => c.getBoundingClientRect().bottom)) : null;
        const card = cards[0] ? cards[0].getBoundingClientRect() : null;
        return {
            title: document.querySelector('[data-testid="classroom-phase-teacher-class-list"] h2')?.textContent,
            bottom: btn ? Math.round(btn.getBoundingClientRect().bottom) : null,
            bodyOk: body ? body.scrollHeight <= body.clientHeight : false,
            body: body ? `${body.scrollHeight}/${body.clientHeight}` : '-',
            frame: frame ? `${frame.scrollHeight}/${frame.clientHeight}` : '-',
            frameScrolls: frame ? frame.scrollHeight > frame.clientHeight : false,
            pageOk: se.scrollHeight <= se.clientHeight && se.scrollWidth <= se.clientWidth,
            cards: cards.length,
            visible: visible.length,
            lastBottom: lastBottom === null ? null : Math.round(lastBottom),
            cardSize: card ? `${Math.round(card.width)}x${Math.round(card.height)}` : '-',
            band: document.querySelector('[data-testid="classroom-review-band"]')?.innerText.replace(/\s+/g, ' '),
        };
    });
const r6 = (m) => m.bottom !== null && m.bottom <= VIEWPORT.height && m.bodyOk && m.pageOk;
const r6Detail = (m) =>
    `create bottom=${m.bottom}/${VIEWPORT.height} page=${m.pageOk ? 'no scroll' : 'SCROLLS'} body=${m.body} frame=${m.frame} cards=${m.visible}/${m.cards} visible card=${m.cardSize} last-card bottom=${m.lastBottom}`;

// Presses a ⋮ and looks at its items where they are drawn: a locator's click scrolls to the item, and
// jsdom has no layout, so neither sees an item that is cut off. Returns what is wrong, or null.
// `scroll`: on a phone the frame of the assignments is lower than the list, so each item may be scrolled to first.
const cutMenu = async (menuId, scroll) => {
    await page.locator(tid(menuId)).click({ timeout: 5000 });
    await page.waitForSelector(tid(`${menuId}-list`), { timeout: 5000 });
    const wrong = await page.evaluate(([listId, scrollFirst]) => {
        const list = document.querySelector(`[data-testid="${listId}"]`);
        const seen = [];
        for (const item of list.querySelectorAll('[role="menuitem"]')) {
            if (scrollFirst) item.scrollIntoView({ block: 'nearest' });
            const r = item.getBoundingClientRect();
            const points = [
                [r.left + 3, r.top + 3],
                [r.right - 3, r.top + 3],
                [r.left + 3, r.bottom - 3],
                [r.right - 3, r.bottom - 3],
            ];
            const cut = points.filter(([x, y]) => !item.contains(document.elementFromPoint(x, y)));
            if (cut.length) seen.push(`${item.dataset.testid}:${cut.map((p) => p.map(Math.round)).join('/')}`);
        }
        return seen.join(' ') || null;
    }, [`${menuId}-list`, scroll]);
    await page.keyboard.press('Escape');
    await page.waitForSelector(tid(`${menuId}-list`), { state: 'detached', timeout: 5000 });
    return wrong;
};
const checkMenus = async (name, prefix, shotName, scroll = false) => {
    const ids = await page.evaluate(
        (p) => Array.from(document.querySelectorAll(`button[data-testid^="${p}"]`)).map((e) => e.dataset.testid),
        prefix,
    );
    const wrong = [];
    for (const id of ids) {
        const cut = await cutMenu(id, scroll).catch((e) => e.message.split('\n')[0]);
        if (cut) wrong.push(`${id} → ${cut}`);
    }
    record(name, ids.length > 0 && wrong.length === 0, `menus=${ids.length} cut=${wrong.length} ${wrong.slice(0, 3).join(' | ')}`);
    // The last one, open.
    if (ids.length) {
        await page.locator(tid(ids[ids.length - 1])).click({ timeout: 5000 }).catch(() => {});
        await shot(shotName);
        await page.keyboard.press('Escape');
    }
};
const MENU_SIZES = [
    [1300, 600],
    [1024, 600],
    [1023, 600],
    [667, 320],
];

// PART=menu / PART=list runs one half, so the two can run side by side.
const PART = process.env.PART || 'all';
const menuPart = async () => {
    const menuGroups = makeGroups(11).map((g) => ({ ...g, topics: ['はじめ', 'おわり'] }));
    const menuClassrooms = makeClassrooms(menuGroups);
    for (let i = 0; i < 12; i++) {
        menuClassrooms.push({ ...menuClassrooms[0], classroomId: `m${i}`, joinCode: `mn${i}`, topic: i < 6 ? 'はじめ' : 'おわり' });
    }
    await openList({ groups: menuGroups, classrooms: menuClassrooms });
    for (const [width, height] of MENU_SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(500);
        await checkMenus(`⋮ of the class cards ${width}x${height}`, 'classroom-class-menu-', `menu-${width}`);
        const spill = await page.evaluate(() =>
            Array.from(document.querySelectorAll('[data-testid^="classroom-class-card-"]')).filter((card) => {
                const c = card.getBoundingClientRect();
                return Array.from(card.querySelectorAll('button')).some((b) => {
                    const r = b.getBoundingClientRect();
                    return r.right > c.right + 0.5 || r.left < c.left - 0.5 || r.bottom > c.bottom + 0.5;
                });
            }).length,
        );
        record(`nothing sticks out of the cards ${width}x${height}`, spill === 0, `cards=${spill}`);
    }
    await page.setViewportSize(VIEWPORT);
    await page.locator(tid('classroom-class-open-g1')).click();
    await page.locator(tid('classroom-board-tab-classwork')).click({ timeout: 10000 });
    await page.waitForSelector(tid('classroom-topic-menu-おわり'), { timeout: 10000 });
    await shot('menu-classwork');
    for (const [width, height] of MENU_SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(500);
        await checkMenus(`⋮ of the topics ${width}x${height}`, 'classroom-topic-menu-', `topic-menu-${width}`, height < 600);
        await checkMenus(`⋮ of the assignments ${width}x${height}`, 'classroom-board-row-menu-', `row-menu-${width}`, height < 600);
    }
    await page.setViewportSize(VIEWPORT);
};

const listPart = async () => {
    // eight
    const eight = makeGroups(8);
    await openList({ groups: eight, classrooms: withCounts(makeClassrooms(eight)) });
    await page.waitForSelector(tid('classroom-review-item-c1a'), { timeout: 10000 });
    let m = await measure();
    const expectedTitle = LOCALE === 'en' ? 'Classes' : 'クラス';
    record('eight classes on one screen', r6(m) && m.cards === 8 && m.visible === 8 && !m.frameScrolls && m.title === expectedTitle, `title=${m.title} ${r6Detail(m)}`);
    // The next lesson line (#5494): only on the classes whose today's assignment is over and have a lesson ahead.
    const lines = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid^="classroom-class-next-lesson-"]')).map((e) =>
            e.getAttribute('data-testid').replace('classroom-class-next-lesson-', ''),
        ),
    );
    record('next lesson lines', lines.join() === 'g1,g2,g3,g4,g5', `classes=${lines.join(',')}`);
    // Every today's assignment here is over: its date is marked as the last lesson (#5502). g7 has no assignment.
    const previous = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid^="classroom-class-next-g"]')).map((e) => ({
            text: e.textContent,
            oneLine: e.getBoundingClientRect().height < 2 * parseFloat(getComputedStyle(e).fontSize),
        })),
    );
    const previousMark = LOCALE === 'en' ? /\(last lesson \d+\/\d+\): / : /前回 \d+\/\d+「/;
    record(
        'the last lesson is marked, on one line',
        previous.length === 8 && previous.every((p, i) => p.oneLine && previousMark.test(p.text) === (i !== 6)),
        previous.map((p) => `${p.text}${p.oneLine ? '' : ' (WRAPS)'}`).join(' | '),
    );
    const band = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid^="classroom-review-item-"]')).map((e) =>
            e.getAttribute('data-testid').replace('classroom-review-item-', ''),
        ),
    );
    record('needs-review band', band.join() === 'c1a,c2a', `items=${band.join(',')} text=${m.band}`);
    const bandColors = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid^="classroom-class-band-"]')).map((e) => getComputedStyle(e).backgroundColor),
    );
    record('class colors', new Set(bandColors).size === 8, bandColors.join(' '));
    await shot('eight', '0210-teacher-class-list.png');

    // ［開く］ opens the assignment on its members (where submissions are returned).
    await page.locator(tid('classroom-review-open-c2a')).click();
    await page.waitForSelector(tid('classroom-phase-teacher-detail'), { timeout: 10000 }).catch(() => {});
    const opened = await page.evaluate(() => ({
        detail: !!document.querySelector('[data-testid="classroom-phase-teacher-detail"]'),
        members: document.querySelector('[data-testid="classroom-tab-members"]')?.getAttribute('aria-selected') ||
            document.querySelector('[data-testid="classroom-tab-members"]')?.className || '',
    }));
    record('open the assignment from the band', opened.detail, JSON.stringify(opened));

    // oldapi
    await openList({ groups: eight, classrooms: makeClassrooms(eight) });
    const oldBand = await page.evaluate(() => !!document.querySelector('[data-testid="classroom-review-band"]'));
    m = await measure();
    record('older API: no band', !oldBand && r6(m) && m.visible === 8, `band=${oldBand} ${r6Detail(m)}`);

    // many
    const many = makeGroups(11);
    await openList({ groups: many, classrooms: withCounts(makeClassrooms(many)) });
    m = await measure();
    record('eleven classes: only the card frame scrolls', r6(m) && m.cards === 11 && m.frameScrolls, r6Detail(m));
    await shot('many');

    // empty
    await openList({ groups: [], classrooms: [] });
    m = await measure();
    const empty = await page.evaluate(() => !!document.querySelector('[data-testid="classroom-class-list-empty"]'));
    record('no class', r6(m) && empty && !m.band, `empty=${empty} band=${m.band || 'none'} ${r6Detail(m)}`);
    await shot('empty');

    // loading
    const cardHeights = () =>
        page.evaluate(() =>
            Array.from(document.querySelectorAll('[data-testid^="classroom-class-card-"]')).map((e) =>
                Math.round(e.getBoundingClientRect().height),
            ),
        );
    let arrive;
    state.hold = new Promise((done) => {
        arrive = done;
    });
    await openList({ groups: eight, classrooms: withCounts(makeClassrooms(eight)) });
    await page.waitForSelector(tid('classroom-class-loading-g1'), { timeout: 10000 });
    const loadingHeights = await cardHeights();
    arrive();
    state.hold = null;
    await page.waitForSelector(tid('classroom-class-next-lesson-g1'), { timeout: 10000 });
    const loadedHeights = await cardHeights();
    record('cards keep their height when the assignments arrive', loadingHeights.length === 8 && loadingHeights.join() === loadedHeights.join(), `loading=${loadingHeights.join()} loaded=${loadedHeights.join()}`);

    // failed
    const has = (id) => page.evaluate((s) => !!document.querySelector(s), tid(id));
    state.failGroups = true;
    await openList({ groups: eight, classrooms: withCounts(makeClassrooms(eight)) });
    await page.waitForSelector(tid('classroom-class-list-failed'), { timeout: 10000 });
    m = await measure();
    const failedText = await page.locator(tid('classroom-class-list-failed')).innerText();
    const wrong = [];
    for (const id of ['classroom-class-list-empty', 'classroom-ungrouped-list', 'classroom-class-import-hero']) {
        if (await has(id)) wrong.push(id);
    }
    record('classes not read', r6(m) && wrong.length === 0, `text=${failedText.replace(/\s+/g, ' ')} wrong=${wrong.join() || 'none'} ${r6Detail(m)}`);
    await shot('failed', '0419-teacher-class-list-failed.png');
    state.failGroups = false;
    await page.locator(tid('classroom-class-list-reload')).click();
    await page.waitForSelector(tid('classroom-class-card-g1'), { timeout: 10000 });
    m = await measure();
    record('read again', m.cards === 8 && !(await has('classroom-class-list-failed')), r6Detail(m));

    // waiting
    let groupsArrive;
    state.holdGroups = new Promise((done) => {
        groupsArrive = done;
    });
    state.notifications = [
        { notificationId: 'n1', title: 'おすすめに選ばれました', body: '', createdAt: iso(now), link: { kind: 'shared-mine' } },
    ];
    // The notifications are read once a day.
    await page.evaluate(() => localStorage.clear());
    await openList({ groups: eight, classrooms: withCounts(makeClassrooms(eight)) });
    await page.locator(tid('classroom-notifications-button')).click();
    await page.locator(tid('classroom-notification-item-n1')).click();
    await page.waitForTimeout(500);
    const waiting = { loading: await has('classroom-class-list-loading-whole'), error: await has('classroom-error') };
    await shot('waiting');
    groupsArrive();
    state.holdGroups = null;
    await page.waitForSelector(tid('shared-catalog'), { timeout: 10000 }).catch(() => {});
    const catalog = await has('shared-catalog');
    record('a notification waits for the classes', waiting.loading && !waiting.error && catalog, JSON.stringify({ ...waiting, catalog }));
    await shot('waited');
    state.notifications = [];

    // archived
    const withArchived = makeGroups(5).map((g, i) => (i >= 3 ? { ...g, status: 'archived' } : g));
    await openList({ groups: withArchived, classrooms: withCounts(makeClassrooms(withArchived)) });
    await page.locator(tid('classroom-show-archived')).click();
    await page.waitForTimeout(300);
    const arch = await page.evaluate(() => ({
        list: !!document.querySelector('[data-testid="classroom-archived-class-list"]'),
        cards: Array.from(document.querySelectorAll('[data-testid^="classroom-class-card-"]')).map((e) =>
            e.getAttribute('data-testid').replace('classroom-class-card-', ''),
        ),
        restore: document.querySelectorAll('[data-testid^="classroom-class-restore-"]').length,
        menus: document.querySelectorAll('[data-testid^="classroom-class-menu-"]').length,
        band: !!document.querySelector('[data-testid="classroom-review-band"]'),
    }));
    m = await measure();
    record('archived classes', arch.list && arch.cards.join() === 'g4,g5' && arch.restore === 2 && arch.menus === 0 && !arch.band && r6(m), `${JSON.stringify(arch)} ${r6Detail(m)}`);
    await shot('archived', '0216-class-list-archived.png');

    // archive from ⋮ (confirm dialog, not red)
    await page.locator(tid('classroom-show-archived')).click();
    await page.locator(tid('classroom-class-menu-g1')).click();
    await page.locator(tid('classroom-class-archive-g1')).click();
    const dlg = await page.evaluate(() => {
        const confirm = document.querySelector('[data-testid="classroom-class-archive-confirm"]');
        return {
            open: !!document.querySelector('[data-testid="classroom-class-archive-dialog"]'),
            focus: document.activeElement?.getAttribute('data-testid'),
            bg: confirm ? getComputedStyle(confirm).backgroundColor : null,
            bottom: confirm ? Math.round(confirm.getBoundingClientRect().bottom) : null,
        };
    });
    record('archive confirmation from ⋮', dlg.open && dlg.focus === 'classroom-class-archive-confirm' && dlg.bottom <= VIEWPORT.height, JSON.stringify(dlg));
    // The dialog fades in; a shot taken at once is half transparent.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
    await shot('archive-dialog', '0235-class-card-archive-confirm.png');
    await page.keyboard.press('Escape');

    // long
    const long = makeGroups(8, { long: true });
    await openList({ groups: long, classrooms: withCounts(makeClassrooms(long)) });
    m = await measure();
    const cut = await page.evaluate(() => {
        const name = document.querySelector('[data-testid="classroom-class-band-g1"] span');
        const band = document.querySelector('[data-testid="classroom-class-band-g1"]');
        return {
            cut: name.scrollWidth > name.clientWidth,
            oneLine: getComputedStyle(name).whiteSpace === 'nowrap',
            bandH: Math.round(band.getBoundingClientRect().height),
        };
    });
    record('long class names', r6(m) && m.visible === 8 && cut.cut && cut.oneLine && cut.bandH === 64, `${JSON.stringify(cut)} ${r6Detail(m)}`);
    await shot('long');

    // keyboard
    const kb = makeGroups(8);
    await openList({ groups: kb, classrooms: makeClassrooms(kb) });
    await page.locator(tid('classroom-class-open-g1')).focus();
    const seen = [];
    for (let i = 0; i < 4; i++) {
        seen.push(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')));
        await page.keyboard.press('Tab');
    }
    // seen: open-g1, evaluate-g1, settings-open-g1, menu-g1
    await page.locator(tid('classroom-class-menu-g1')).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const menuOpen = await page.evaluate(() => !!document.querySelector('[data-testid="classroom-class-menu-g1-list"]'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const menuClosed = await page.evaluate(() => !document.querySelector('[data-testid="classroom-class-menu-g1-list"]'));
    record(
        'keyboard',
        seen.join() === 'classroom-class-open-g1,classroom-class-evaluate-g1,classroom-class-settings-open-g1,classroom-class-menu-g1' && menuOpen && menuClosed,
        `tab order=${seen.join(' → ')} ⋮ enter=${menuOpen} escape=${menuClosed}`,
    );
};

try {
    if (PART !== 'list') await menuPart();
    if (PART !== 'menu') await listPart();
} catch (e) {
    record('script', false, e.message);
} finally {
    await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed (locale=${LOCALE})`);
process.exit(failed.length ? 1 : 0);
