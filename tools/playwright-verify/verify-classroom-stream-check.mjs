// The two columns of［ストリーム］and「確かめること」(#6001). The classroom API is stubbed with page.route, so no
// login or stg data is needed.
//
// Checks the order of「確かめること」, where its entries lead, 「ありません」and「数の分からない課題があります」, the
// requests made by opening a class, the keyboard order, and the layout at 4 window sizes (long names, no overlap,
// the main button in the window, the page does not scroll).
//
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-stream-check.mjs
//   LOCALE=en node ...      # English
//   CARDS_ONLY=1 node ...   # only the requests and the words of today's card, to compare two builds
//                           # (the states of posting need Google: verify-classroom-today.mjs)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const SHOT_DIR = process.env.SHOT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
const LOCALE = process.env.LOCALE || 'ja';
// Only the requests, and the words of today's card in each of its states: also works on another build, to compare.
const CARDS_ONLY = process.env.CARDS_ONLY === '1';
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const iso = (days) => new Date(Date.now() + days * DAY).toISOString();
const LONG = '双方向性のあるコンテンツのプログラミングによる問題の解決と、メッセージで 2 人がやりとりするチャットの改良';
const row = (classroomId, over = {}) => ({
    classroomId,
    className: '技術',
    assignmentName: `課題 ${classroomId}`,
    joinCode: 'c7d9bw',
    studentCount: 40,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: null,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(-30),
    sortDate: iso(-20),
    expiresAt: iso(80),
    unreturnedCount: 0,
    ...over,
});
const SETS = {
    full: [
        row('c1', { sortDate: iso(0), assignmentName: 'ネットワークを利用したプログラム（メッシュ）' }),
        row('c2', { sortDate: iso(-9), unreturnedCount: 12, assignmentName: LONG }),
        row('c3', { sortDate: iso(-3), unreturnedCount: 3, expiresAt: iso(5), assignmentName: LONG }),
        row('c4', { unreturnedCount: 2, lessonDateUndecided: true }),
        row('c5', { unreturnedCount: 7, expiresAt: iso(-1) }),
        row('c6', { unreturnedCount: undefined }),
        row('c9', { status: 'archived', unreturnedCount: 4, expiresAt: iso(2), archivedAt: iso(-4) }),
    ],
    none: [row('c1', { sortDate: iso(0) })],
    unknown: [row('c1', { sortDate: iso(0) }), row('c2', { unreturnedCount: undefined })],
    undecided: [row('c1', { lessonDateUndecided: true, assignmentName: LONG })],
    empty: [],
    failed: [], // the list answers 500
    expired: [row('c1', { expiresAt: iso(-1) })],
    previous: [row('c1', { sortDate: iso(-2) })],
    next: [row('c1', { sortDate: iso(-7) }), row('c2', { lessonDateUndecided: true })],
    last: [row('c1', { sortDate: iso(-7), topic: 'T' })],
};
let set = 'full';

let failed = 0;
const check = (name, ok, detail = '') => {
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};
const tid = (id) => `[data-testid="${id}"]`;
const CARD = 'classroom-board-retention-card';

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const requests = [];
const answer = (json) => (r) => {
    const { pathname, search } = new URL(r.request().url());
    requests.push(`${r.request().method()} ${pathname.replace(/^.*?(?=\/classroom)/, '')}${search}`);
    return r.fulfill({ json: typeof json === 'function' ? json(r) : json });
};
await page.route((url) => /classroom/.test(url.host), answer({}));
await page.route('**/notifications', answer({ notifications: [], unreadCount: 0 }));
await page.route('**/classroom-groups', answer(() => ({
    groups: [
        {
            groupId: 'g1',
            name: '技術',
            year: 2026,
            section: '2年1組',
            studentCount: 40,
            status: 'active',
            schemaVersion: 2,
            topics: ['T'],
        },
    ],
})));
await page.route('**/classroom-groups/migrate', answer({ migrated: 0 }));
await page.route('**/classrooms?**', (r) =>
    set === 'failed' ? r.fulfill({ status: 500, json: {} }) : answer(() => ({ classrooms: SETS[set] }))(r),
);
// The answer of the server to making an assignment: without the not-returned count (#6048).
await page.route(/\/classrooms$/, (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    const { unreturnedCount, ...created } = row('c8', { hasAssignment: false, sortDate: iso(0), createdAt: iso(0) });
    return answer(created)(r);
});
await page.route(/\/classrooms\/c\d$/, answer((r) => SETS[set].find((c) => r.request().url().endsWith(c.classroomId)) || {}));
await page.route(/\/kick-requests/, answer({ requests: [] }));
// c3 を右に出すと、読んだ提出の数が一覧の「返却していない」に書きもどる（#6002）ので、一覧の 3 と合わせる。
const seats = ['seat-01', 'seat-02', 'seat-03'];
const onlyC3 = (key, items) => (r) => r.fulfill({ json: { [key]: /\/c3\//.test(r.request().url()) ? items : [] } });
await page.route(/\/classrooms\/c\d\/members$/, onlyC3('members', seats.map((memberId) => ({ memberId, joinedAt: iso(-3) }))));
await page.route(
    /\/classrooms\/c\d\/submissions$/,
    onlyC3('submissions', seats.map((memberId) => ({ submissionId: memberId, memberId, status: 'submitted', submittedAt: iso(-3) }))),
);
await page.route(/\/classrooms\/c\d\/assignment$/, answer({ assignment: null }));

/** Loads the page with a set of assignments and opens the class. Returns the requests of opening it. */
const openClass = async (name) => {
    set = name;
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.waitForSelector(tid('classroom-teacher-menu-button'), { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(1000);
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.waitForSelector(tid('classroom-class-open-g1'), { timeout: 20000 });
    await page.waitForTimeout(800);
    requests.length = 0;
    await page.click(tid('classroom-class-open-g1'));
    await page.waitForSelector(tid('classroom-board-current'));
    await page.waitForTimeout(1200);
    return [...requests];
};
const has = async (id) => !!(await page.$(tid(id)));
const text = (id) => page.$eval(tid(id), (el) => el.textContent.trim());
const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, `issue-6001-${name}-${LOCALE}.png`) });
const toStream = () => page.click(tid('classroom-board-tab-stream'));

const layout = () =>
    page.evaluate((cardId) => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        const box = (id) => {
            const r = q(id).getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
        };
        const card = q(cardId);
        const overlaps = [...card.querySelectorAll('li button')].filter((b) => {
            const [chip, name] = [...b.children].map((c) => c.getBoundingClientRect());
            const cut = b.children[1].scrollWidth > b.children[1].clientWidth;
            return chip.right > name.left || name.right > b.getBoundingClientRect().right + 1 || (cut && name.width < 120);
        }).length;
        const board = q('classroom-board');
        const record = q('classroom-board-stream');
        const main = q('classroom-board-current-fullscreen') || q('classroom-board-suggest-today');
        return {
            band: box('classroom-board-stream-band'),
            card: box(cardId),
            today: box('classroom-board-current'),
            record: box('classroom-board-stream'),
            overlaps,
            // Scrolls sideways (the text cut with「…」does not).
            sideways: [board, ...board.querySelectorAll('*')].filter(
                (el) => el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX),
            ).length,
            mainBottom: main && Math.round(main.getBoundingClientRect().bottom),
            board: `${board.scrollHeight}/${board.clientHeight}`,
            boardFits: board.scrollHeight <= board.clientHeight,
            recordScroll: `${record.scrollHeight}/${record.clientHeight}`,
            pageFits: document.scrollingElement.scrollHeight <= document.scrollingElement.clientHeight,
        };
    }, CARD);

try {
    const opened = await openClass('full');
    console.log(`requests of opening the class (${opened.length}): ${opened.join(' , ')}`);
    if (CARDS_ONLY) {
        for (const name of ['none', 'previous', 'next', 'last', 'undecided', 'expired', 'empty']) {
            await openClass(name);
            const words = await page.$eval(tid('classroom-board-current'), (el) => el.innerText.split(/\s*\n\s*/).sort().join(' | '));
            console.log(`card ${name}: ${words}`);
        }
    } else {
        const entries = await page.$$eval(`${tid(CARD)} li button`, (els) => els.map((e) => e.getAttribute('data-testid').replace('classroom-board-', '')));
        check(
            'the order: deadlines (archived too), then not returned (newest lesson first, undecided last)',
            entries.join() === 'retention-card-item-c9,retention-card-item-c3,check-unreturned-c3,check-unreturned-c2,check-unreturned-c4',
            entries.join(),
        );
        check('an unknown count is told next to them', await has('classroom-board-check-unknown'), await text(CARD));

        for (const [width, height] of [[1300, 600], [1024, 600], [1920, 1080], [667, 320], [844, 390]]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(400);
            const l = await layout();
            const size = `${width}x${height}`;
            check(`${size}: names and tags do not overlap, nothing leaves the window`, l.overlaps === 0 && l.sideways === 0, `overlaps=${l.overlaps} sideways=${l.sideways}`);
            if (width >= 1024) {
                check(`${size}: left 440px, today's assignment on the right`, Math.round(l.card.width) === 440 && l.today.left > l.card.right && Math.round(l.band.top) === Math.round(l.today.top), `card=${Math.round(l.card.width)} today left=${Math.round(l.today.left)}`);
                check(`${size}: main button in the window, no scroll outside the record`, l.mainBottom <= height && l.boardFits && l.pageFits, `main bottom=${l.mainBottom}/${height} board=${l.board} record=${l.recordScroll}`);
            } else {
                check(`${size}: one column, today's assignment on top`, l.today.bottom <= l.band.top && l.band.bottom <= l.card.top && l.card.bottom <= l.record.top, `today=${Math.round(l.today.top)} class=${Math.round(l.band.top)} check=${Math.round(l.card.top)} record=${Math.round(l.record.top)}`);
            }
            await shot(`full-${size}`);
        }
        await page.setViewportSize({ width: 1300, height: 600 });

        await page.click(tid(`${CARD}-item-c3`));
        await page.waitForSelector(tid('classroom-board-open-c3'));
        check('a deadline opens its row on［授業］', (await page.getAttribute(tid('classroom-board-tab-classwork'), 'aria-selected')) === 'true');
        await toStream();
        await page.click(tid(`${CARD}-item-c9`));
        await page.waitForSelector(tid('classroom-board-restore-c9'));
        check('a deadline of an archived one opens the archived list', true);

        // Keyboard only: the class and the checks (left), then today's assignment (right).
        await toStream();
        await page.focus(tid(`${CARD}-item-c9`));
        const order = [];
        for (let i = 0; i < 6; i++) {
            order.push(await page.evaluate(() => document.activeElement.getAttribute('data-testid')));
            await page.keyboard.press('Tab');
        }
        check('Tab goes down the list, then to the card on the right', /check-unreturned-c4/.test(order[4]) && /classroom-board-current/.test(order[5]), order.join());
        await page.focus(tid('classroom-board-check-unreturned-c2'));
        await page.keyboard.press('Enter');
        await page.waitForSelector(tid('classroom-breadcrumb-assignment-name'));
        await page.waitForTimeout(500);
        check('not returned opens［メンバー］', await page.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((t) => /member/.test(t.getAttribute('data-testid')))));
        await shot('members');
        await page.keyboard.press('Tab');
        await page.click(tid('classroom-close-row-close'));
        await page.waitForSelector(tid('classroom-board-open-c2'));
        check('✕ comes back to［授業］with that row open', (await page.getAttribute(tid('classroom-board-tab-classwork'), 'aria-selected')) === 'true');

        for (const [name, none, unknown] of [['none', true, false], ['unknown', false, true], ['undecided', true, false], ['empty', true, false], ['failed', false, true]]) {
            await openClass(name);
            // A failed list is asked for again a few times before it is given up.
            if (name === 'failed') await page.waitForSelector(tid('classroom-board-check-loading'), { state: 'detached', timeout: 20000 });
            check(`${name}: what it says`, (await has(`${CARD}-none`)) === none && (await has('classroom-board-check-unknown')) === unknown, await text(CARD));
            await shot(name);
        }

        // Right after making an assignment nobody has submitted: its count is known (#6048). An old one stays unknown.
        for (const [name, none] of [['none', true], ['unknown', false]]) {
            await openClass(name);
            await page.click(tid('classroom-board-tab-classwork'));
            await page.click(tid('classroom-board-create-menu'));
            await page.click(tid('classroom-board-create'));
            await page.fill(tid('classroom-board-create-name'), 'new');
            await page.click(tid('classroom-board-create-submit'));
            await page.waitForSelector(tid('classroom-board-open-c8'), { state: 'attached', timeout: 10000 });
            const tagged = await page.$$eval('[data-testid*="tag-unreturned-c8"]', (els) => els.map((e) => e.textContent).join());
            check(`${name} + a new one: no tag of not returned on it`, tagged === '', tagged);
            await toStream();
            await page.waitForTimeout(300);
            check(`${name} + a new one: what it says`, (await has(`${CARD}-none`)) === none && (await has('classroom-board-check-unknown')) === !none, await text(CARD));
        }
    }
} finally {
    await browser.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
