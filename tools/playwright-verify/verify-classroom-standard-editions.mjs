// 標準課題の年度版（#5550）: 「標準課題から作成」と「クラスに割り当てる」の 2 つの画面の並びを、3 月 31 日と
// 4 月 1 日の日付（?assignments_date=）で、授業 PC の大きさ（1300x600）で確かめる。クラスの API は page.route の
// スタブなので、ログインも stg のデータも要らない（目録は、開いた画面と同じ所の assignments/ を読む）。
//
//   node /app/tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-standard-editions.mjs
//   BASE=http://localhost:8601 node verify-classroom-standard-editions.mjs
//   ONLY=assign node verify-classroom-standard-editions.mjs     # 名前に assign を含む場面だけ
//   DOCS_SHOTS=1 node verify-classroom-standard-editions.mjs    # + docs/classroom/screenshots
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = resolve(ROOT, 'tmp/verify-classroom-standard-editions');
const DOCS = resolve(ROOT, 'docs/classroom/screenshots');
mkdirSync(SHOTS, { recursive: true });
const DAY = 24 * 60 * 60 * 1000;
const WAIT = 20000;
const OLD = '双方向性のあるコンテンツ（チャットを作ろう）';
const NEW = '双方向性のあるコンテンツ（だれかのためのチャット・2027年度版）';
const tid = (id) => `[data-testid="${id}"]`;
const iso = (ms) => new Date(ms).toISOString();

let failed = 0;
const pages = new Map(); // 開いている画面（落ちたときに、画面を残して閉じる）
const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });

const open = async (name, { date, made, locale = 'ja', viewport = { width: 1300, height: 600 } }) => {
    const context = await browser.newContext({ viewport, locale: 'ja-JP', timezoneId: 'America/Los_Angeles' });
    await installGoogleClassroomMock(context, { credential: 'stub-token' });
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    const check = (what, ok, note = '') => {
        if (!ok) failed++;
        console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${what} ${typeof note === 'string' ? note : JSON.stringify(note)}`);
    };
    pages.set(name, page);
    page.on('pageerror', (e) => check('画面の例外', false, e.message));
    const now = Date.now();
    const classrooms = made.map((id, i) => ({
        classroomId: `c${i + 1}`,
        groupId: 'g1',
        className: '技術',
        assignmentName: id,
        joinCode: `abc23${i}`,
        studentCount: 30,
        coTeacherEmails: [],
        googleClassroomCourseId: null,
        topic: null,
        hasAssignment: true,
        status: 'active',
        role: 'owner',
        createdAt: iso(now - 10 * DAY),
        expiresAt: iso(now + 80 * DAY),
        sortDate: iso(now - 9 * DAY),
        lessonDateUndecided: true,
        standardSource: { id, version: '1.0.0' },
    }));
    const today = new Date();
    const schoolYear = today.getFullYear() - (today.getMonth() < 3 ? 1 : 0); // 前の年度のクラスには案内が出ない
    const group = (groupId, section, over) => ({
        groupId, name: '技術', year: schoolYear, section, studentCount: 30, status: 'active', schemaVersion: 2, topics: [], ...over,
    });
    // g2 は取り込んだばかりで、課題がまだ無い（一覧の案内から「クラスに割り当てる」を開ける）
    const groups = [group('g1', '2年1組'), group('g2', '2年2組', { googleClassroomCourseId: 'gc2' })];
    const json = (pattern, body) => page.route(pattern, (r) => r.fulfill({ json: body }));
    // 下に書いていない API も本物には届けない（stub-token では 401 になり、ログインの画面に戻るため）
    await page.route(
        (url) => url.origin !== new URL(BASE).origin && url.protocol.startsWith('http'),
        (r) => (['fetch', 'xhr', 'preflight'].includes(r.request().resourceType()) ? r.fulfill({ json: {} }) : r.fallback()),
    );
    await json('**/notifications', { notifications: [], unreadCount: 0 });
    await json(/\/kick-requests/, { requests: [] });
    await json('**/classroom-groups', { groups });
    await json('**/classroom-groups/migrate', { migrated: 0 });
    await json(/\/classrooms(\?.*)?$/, { classrooms });
    await json(/\/classrooms\/[a-z0-9]+\/(members|submissions)$/, { members: [], submissions: [] });
    const query = `no_beforeunload=1&locale=${locale}&assignments_date=${date}`;
    await page.goto(`${BASE}/?${query}`, { waitUntil: 'domcontentloaded' });
    // 「クラスに割り当てる」の案内は、Google の先生にだけ出る（?devlogin= では出ない）
    for (const id of ['settings-menu', 'settings-classroom-management', 'google-mock-signin']) await page.click(tid(id));
    await page.waitForSelector(tid('classroom-class-open-g1'));
    const shot = async (docsName) => {
        await page.screenshot({ path: resolve(SHOTS, `${name}.png`) });
        if (process.env.DOCS_SHOTS && docsName) await page.screenshot({ path: resolve(DOCS, docsName) });
    };
    return { page, check, shot, close: () => { pages.delete(name); return context.close(); } };
};

// 一覧の単元の並び（前に出ているもの・「前の年度版」の中）と、年度の札
const readList = (page) =>
    page.evaluate(() => {
        const names = (root) =>
            [...root.querySelectorAll('[data-testid^="classroom-standard-series-check-"]')].map((e) => e.dataset.seriesId);
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const fold = document.querySelector('[data-testid="classroom-standard-previous"]');
        const previous = fold ? names(fold) : [];
        return {
            front: names(list).filter((n) => !previous.includes(n)),
            previous,
            open: !!fold && fold.open,
            toggle: fold ? fold.querySelector('summary').textContent : null,
            years: [...list.querySelectorAll('[data-testid^="classroom-standard-series-"]')]
                .filter((e) => e.tagName === 'DIV')
                .map((e) => (e.textContent.match(/[・·] ?(\d{4}年度版|\d{4} edition) ?[・·]/) || [])[1] || null),
            current: list.querySelector('[aria-pressed="true"]')?.dataset.itemId,
        };
    });

const createScreen = async (name, options, { front, previous, foldOpen, docs, toggle = '前の年度版（1）' }) => {
    const { page, check, shot, close } = await open(name, options);
    await page.click(tid('classroom-class-open-g1'));
    await page.click(tid('classroom-board-tab-classwork'));
    await page.click(tid('classroom-board-create-menu'));
    await page.click(tid('classroom-board-create-standard'));
    await page.waitForSelector(tid('classroom-standard-detail-goal'));
    await page.selectOption(tid('classroom-standard-school'), 'jhs');
    await page.waitForSelector(tid('classroom-standard-detail-goal'));
    const seen = await readList(page);
    check('単元の並び', seen.front.join() === front.join() && seen.previous.join() === previous.join(), seen);
    check('年度の札がどれにもある', seen.years.length === front.length + previous.length && seen.years.every(Boolean), seen.years);
    check('前の年度版の開き方', seen.open === foldOpen && (previous.length === 0 || seen.toggle === toggle), [seen.open, seen.toggle]);
    if (previous.length > 0) {
        if (!foldOpen) await page.click(tid('classroom-standard-previous-toggle'));
        const row = page.locator(tid(`classroom-standard-series-check-${previous[0]}`));
        await row.waitFor();
        await page.waitForTimeout(700); // 見出しを枠の上へ寄せる動きが終わるまで
        await row.check();
        const label = await page.locator(tid('classroom-standard-create')).innerText();
        check('前の年度版を選べる', /[1-8]/.test(label), label);
        const box = await page.evaluate(() => {
            const list = document.querySelector('[data-testid="classroom-standard-list"]').getBoundingClientRect();
            const head = document.querySelector('[data-testid="classroom-standard-previous-toggle"]').getBoundingClientRect();
            return { list: Math.round(list.top), head: Math.round(head.top), bottom: Math.round(list.bottom) };
        });
        if (!foldOpen) check('開いた見出しが枠の中に見える', box.head >= box.list - 1 && box.head < box.bottom, box);
    }
    const fit = await page.evaluate(() => {
        const button = document.querySelector('[data-testid="classroom-standard-create"]');
        const view = document.querySelector('[data-testid="classroom-standard-view"]');
        const list = document.querySelector('[data-testid="classroom-standard-list"]');
        const se = document.scrollingElement;
        return {
            bottom: Math.round(button.getBoundingClientRect().bottom),
            view: [view.scrollHeight, view.clientHeight],
            list: [list.scrollHeight, list.clientHeight],
            wide: list.scrollWidth - list.clientWidth,
            page: [se.scrollHeight, se.clientHeight],
        };
    });
    const { height } = page.viewportSize();
    check(
        `R6: 主ボタンが ${height} の中・スクロールは一覧の枠だけ`,
        fit.bottom <= height && fit.view[0] <= fit.view[1] && fit.page[0] <= fit.page[1] && fit.wide <= 0,
        fit,
    );
    await shot(docs);
    await close();
};

const assignScreen = async (name, options, expected) => {
    const { page, check, shot, close } = await open(name, options);
    await page.locator(tid('classroom-class-unassigned')).locator('button').click();
    const select = tid('classroom-standard-assign-select-g2-1');
    await page.waitForSelector(select);
    const seen = await page.$eval(select, (el) =>
        [...el.querySelectorAll('optgroup')].map((g) => [g.label, ...[...g.children].map((o) => o.textContent)]),
    );
    check('選ぶ欄の並び', JSON.stringify(seen.slice(1).filter(([l]) => l !== '高校')) === JSON.stringify(expected), seen);
    check('年度がどれにもある', seen.every(([, ...titles]) => titles.every((t) => t.includes('年度版'))));
    // 閉じた欄の幅に、いちばん長い題の年度まで入るか（右の矢印のぶんを引く）
    const room = await page.$eval(select, (el) => {
        const style = getComputedStyle(el);
        const pen = document.createElement('canvas').getContext('2d');
        pen.font = style.font;
        const longest = Math.max(...[...el.options].map((o) => pen.measureText(o.textContent).width));
        return [Math.round(longest), Math.round(el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20)];
    });
    check('いちばん長い題の年度まで見える', room[0] <= room[1], room);
    await page.selectOption(select, 'chat');
    const fit = await page.evaluate((id) => {
        const box = document.querySelector(id).getBoundingClientRect();
        return [Math.round(box.bottom), Math.round(document.querySelector('[data-testid="classroom-standard-assign-submit"]').getBoundingClientRect().bottom), Math.round(box.right), window.innerWidth];
    }, select);
    check('R6: 主ボタンが見え、選ぶ欄が横にはみ出さない', fit[1] <= 600 && fit[2] <= fit[3], fit);
    await shot();
    await close();
};

const MARCH = '2027-03-31';
const APRIL = '2027-04-01';
const before = { front: ['chat', 'chat-2027', 'sensor-control'], previous: [], foldOpen: false };
const after = { front: ['chat-2027', 'sensor-control'], previous: ['chat'] };
const sensor = '計測・制御のプログラミングによる問題解決（自動でセンサーとモーターでうごかそう）（2026年度版）';
const scenes = [
    ['create-march', createScreen, { date: MARCH, made: [] }, before],
    ['create-april', createScreen, { date: APRIL, made: [] }, { ...after, foldOpen: false }],
    ['create-april-made', createScreen, { date: APRIL, made: ['chat-intro'] }, { ...after, foldOpen: true, docs: '0404-board-standard-previous-editions.png' }],
    ['create-april-en', createScreen, { date: APRIL, made: [], locale: 'en' }, { ...after, foldOpen: false, toggle: 'Previous editions (1)' }],
    ['assign-march', assignScreen, { date: MARCH, made: [] }, [['中学校', `${OLD}（2026年度版）`, NEW, sensor]]],
    ['assign-april', assignScreen, { date: APRIL, made: [] }, [['中学校', NEW, sensor], ['前の年度版', `${OLD}（2026年度版）`]]],
    // パソコンの最低の大きさ（.claude/rules/scratch-gui/mobile-ui.md）でも、年度が切れない
    ['assign-april-1024', assignScreen, { date: APRIL, made: [], viewport: { width: 1024, height: 600 } }, [['中学校', NEW, sensor], ['前の年度版', `${OLD}（2026年度版）`]]],
].filter(([name]) => !process.env.ONLY || name.includes(process.env.ONLY));
// エディタを同時に開くのは 3 つまで（コンテナのメモリのため）。
await Promise.all(
    Array.from({ length: 3 }, async () => {
        while (scenes.length > 0) {
            const [name, scene, ...args] = scenes.shift();
            await scene(name, ...args).catch(async (error) => {
                failed++;
                console.log(`FAIL ${name}: ${String(error.message).slice(0, 900)}`);
                const page = pages.get(name);
                if (!page) return;
                await page.screenshot({ path: resolve(SHOTS, `${name}-failed.png`) }).catch(() => {});
                await page.context().close();
            });
        }
    }),
);
await browser.close();
console.log(failed ? `${failed} 件 FAIL` : '全部 PASS');
process.exit(failed ? 1 : 0);
