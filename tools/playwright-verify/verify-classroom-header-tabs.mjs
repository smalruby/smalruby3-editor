/**
 * クラス管理（先生）のクラスのタブが、どの画面でも同じ場所にあるかを測る (#5832)。
 *
 * クラスの画面（ストリーム・授業・いまの様子・採点簿）、その上に開く画面（課題を作成・標準課題・再利用・クラスの設定）、
 * 課題の詳細（メンバー・説明）、課題の採点を順に開き、7 つの大きさで次を測る。
 *   - タブの並びの左端・上端・下端。1024px 以上では、全部の画面で左端と上端が同じでなければ exit 1
 *   - タブの並びが 1 つだけか、組（セクション）が切れていないか、帯が横にはみ出していないか
 *   - 組が長いクラス（#5906）でも、クラス名が「1 文字と…」より短くならないか
 *   - 1300×600 で本文（main）とページがスクロールしないか（値を出す。長い一覧は枠の中でスクロールする）
 *   - 1300×600 で見えている操作（data-testid の付いたボタン・リンク・入力）の一覧。前と後で比べる
 * 最後に、課題の画面からタブで移る・設定を開いたままタブを押す・キーボードだけで移る、を本物の画面で押す。
 *
 * classroom API は route interception でスタブする。プレビューで流す:
 *   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-header-tabs.mjs
 *   LOCALE=en / LABEL=before（結果とスクショの名前に付く） / CHECK=0（測るだけ。タブが帯に無い前の版で使う）
 * 結果は tmp/header-tabs-<LABEL>-<LOCALE>.json とスクショ tmp/header-tabs-*.png。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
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
    [1199, 600],
    [1200, 600],
    [1400, 600],
    [1920, 1080],
    [667, 320],
];
const SEATS = 40;
const tid = (id) => `[data-testid="${id}"]`;
const GROUPS = [
    { groupId: 'g1', name: '技術', section: '2年1組' },
    { groupId: 'g2', name: '技術・家庭科（情報の技術とプログラミング）', section: '2年1組' },
    { groupId: 'g3', name: '技術・家庭科（情報の技術とプログラミング）', section: '2年3組（月曜日・前期・情報処理室）' },
    { groupId: 'g4', name: '技術', section: '2年3組（月曜日・前期・情報処理室を使うクラス）' },
].map((g) => ({ ...g, year: 2026, studentCount: SEATS, status: 'active', schemaVersion: 2, topics: [] }));
const summaryOf = (id, groupId, assignmentName) => ({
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
    groupId,
    topic: null,
    sortDate: '2026-10-10T00:00:00.000Z',
    hasAssignment: true,
    status: 'active',
    role: 'owner',
});
const CLASSROOMS = [summaryOf('c1', 'g1', 'メッセージで 2 人がやりとりする'), summaryOf('c2', 'g1', 'チャットの設計')];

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
        const $ = (id, root = document) => root.querySelector(`[data-testid="${id}"]`);
        const rect = (el) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height };
        };
        const root = $('classroom-teacher-modal');
        const main = root.querySelector('main');
        const header = $('classroom-teacher-header');
        const lists = root.querySelectorAll('[data-testid="classroom-class-tabs"]');
        const crumb = $('classroom-breadcrumbs');
        const detail = crumb && crumb.querySelector('[class*="breadcrumb-class-detail"]');
        const className = crumb && crumb.querySelector('[class*="breadcrumb-class-name"]');
        const nameCut = !!className && className.scrollWidth > className.clientWidth + 1;
        const table = ($('classroom-gradebook') || {}).parentElement || root.querySelector('[class*="gradebook-area"]');
        // The things in the header, from left to right, must not lie over each other.
        const parts = [...header.querySelectorAll('button, [aria-current="page"]')]
            .map(rect)
            .filter((r) => r.right - r.left > 2)
            .sort((a, b) => a.left - b.left);
        const slot = crumb && crumb.parentElement.getBoundingClientRect();
        return {
            tabs: lists.length ? rect(lists[0]) : null,
            tabLists: lists.length,
            inHeader: lists.length ? header.contains(lists[0]) : null,
            section: detail
                ? detail.scrollWidth <= detail.clientWidth + 1 && rect(detail).right <= slot.right + 1 ? 'whole' : 'cut'
                : 'none',
            // Narrower than 2em there is no room for「…」:「技術」looks like a class named「技」
            nameReads: !nameCut || rect(className).right - rect(className).left >= 2 * parseFloat(getComputedStyle(className).fontSize) - 1,
            headerFits: header.scrollWidth <= header.clientWidth && parts.every((r) => r.right <= innerWidth + 1),
            overlap: parts.some((r, i) => i > 0 && parts[i - 1].right > r.left + 1),
            main: [main.scrollHeight, main.clientHeight],
            pageOk: document.scrollingElement.scrollHeight <= document.scrollingElement.clientHeight,
            tableHeight: table ? table.getBoundingClientRect().height : null,
        };
    });
const operations = () =>
    page.evaluate(() =>
        [
            ...new Set(
                [...document.querySelectorAll('[data-testid="classroom-teacher-modal"] :is(button, a, input, select, textarea)[data-testid]')]
                    .filter((el) => el.getClientRects().length)
                    .map((el) => el.dataset.testid),
            ),
        ].sort(),
    );

const rows = [];
const ops = {};
const take = async (name) => {
    ops[name] = await operations();
    for (const [width, height] of VIEWPORTS) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(120);
        rows.push({ name, size: `${width}x${height}`, ...(await measure()) });
        await page.screenshot({ path: resolve(SHOT_DIR, `header-tabs-${LABEL}-${LOCALE}-${name}-${width}x${height}.png`) });
    }
    await page.setViewportSize({ width: 1300, height: 600 });
    await page.waitForTimeout(120);
};
const click = (id) => page.locator(tid(id)).first().click();
const see = (id) => page.locator(tid(id)).first().waitFor();
const closeRow = () => click('classroom-close-row-close');

await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load' });
await page.locator(tid('settings-menu')).click({ timeout: 40000 });
await click('settings-classroom-management');
await click('classroom-class-open-g2');
await see('classroom-board');
await take('long-name');
for (const [id, name] of [
    ['g3', 'long-both'],
    ['g4', 'long-section'],
]) {
    await click('classroom-breadcrumb-class-list');
    await click(`classroom-class-open-${id}`);
    await see('classroom-board');
    await take(name);
    await click('classroom-board-class-settings');
    await see('classroom-board-settings-view');
    await take(`${name}-settings`);
    await closeRow();
}
await click('classroom-breadcrumb-class-list');
await click('classroom-class-open-g1');
await see('classroom-board-stream');
await take('stream');
await click('classroom-board-tab-now');
await take('now');
await click('classroom-board-tab-classwork');
await take('classwork');
for (const [name, item] of [
    ['create', 'classroom-board-create'],
    ['standard', 'classroom-board-create-standard'],
    ['reuse', 'classroom-board-reuse'],
]) {
    await click('classroom-board-create-menu');
    await click(item);
    await see('classroom-close-row-close');
    await take(name);
    await closeRow();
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
const column = page.locator('[data-testid^="classroom-gradebook-open-"], [data-testid^="classroom-gradebook-column-"]').first();
if (await column.count()) {
    await column.click();
    await see('classroom-eval-steps');
    await take('grading');
}

const failures = [];
const expect = (what, ok) => {
    console.log(`${ok ? 'ok' : 'NG'}  ${what}`);
    if (!ok) failures.push(what);
};
if (CHECK) {
    for (const [width, height] of VIEWPORTS) {
        const size = `${width}x${height}`;
        const at = rows.filter((r) => r.size === size);
        const placesOf = (list) => [...new Set(list.map((r) => `${r.tabs?.left.toFixed(1)},${r.tabs?.top.toFixed(1)}`))];
        const places = placesOf(at.filter((r) => !r.name.startsWith('long-')));
        expect(`${size}: one row of tabs on every screen`, at.every((r) => r.tabLists === 1));
        expect(`${size}: in the header = ${width >= 1024}`, at.every((r) => r.inHeader === width >= 1024));
        if (width >= 1024) {
            expect(`${size}: the tabs stay in place (${places.join(' / ')})`, places.length === 1);
            for (const name of ['long-both', 'long-section']) {
                const own = placesOf(at.filter((r) => r.name.startsWith(name)));
                expect(`${size}: ${name}: the tabs stay in place (${own.join(' / ')})`, own.length === 1);
            }
            // The longest section ends with「…」under 1400px, and「…情報処理室）」only under 1200px
            const mayCut = (r) => (r.name.startsWith('long-section') && width < 1400) || (r.name.startsWith('long-both') && width < 1200);
            const cut = at.filter((r) => r.section !== 'whole' && !mayCut(r)).map((r) => r.name);
            expect(`${size}: the section is whole ${cut.join(' ')}`, cut.length === 0);
            const noDots = at.filter((r) => !r.nameReads).map((r) => r.name);
            expect(`${size}: a character and「…」of the class name are left ${noDots.join(' ')}`, noDots.length === 0);
            const bad = at.filter((r) => !r.headerFits || r.overlap).map((r) => r.name);
            expect(`${size}: the header fits ${bad.join(' ')}`, bad.length === 0);
        }
        expect(`${size}: the page does not scroll`, at.every((r) => r.pageOk));
    }

    const selected = () => page.locator(`${tid('classroom-class-tabs')} [aria-selected="true"]`).getAttribute('data-tab');
    const tab = (name) => click(`classroom-board-tab-${name}`);
    await tab('grading');
    expect('the grading of an assignment → ［採点］ = the gradebook', (await page.locator(tid('classroom-eval-steps')).count()) === 0);
    await tab('classwork');
    await see('classroom-board-create-menu');
    if (!(await page.locator(tid('classroom-board-open-c1')).count())) await click('classroom-board-row-toggle-c1');
    await click('classroom-board-open-c1');
    await see('classroom-phase-teacher-detail');
    expect('an assignment: ［授業］ is selected', (await selected()) === 'classwork');
    await tab('classwork');
    await see('classroom-board-open-c1');
    expect('［授業］ comes back with the row open', true);
    await click('classroom-board-class-settings');
    await tab('now');
    expect('a tab closes the settings', (await selected()) === 'now' && !(await page.locator(tid('classroom-board-settings-view')).count()));

    // Keyboard only: from the way back to the editor, Tab reaches the tabs; arrows and Enter move.
    await page.locator(tid('classroom-teacher-back-to-editor')).focus();
    const focused = () => page.evaluate(() => document.activeElement.dataset.testid);
    for (let i = 0; i < 4 && !(await focused())?.startsWith('classroom-board-tab-'); i++) await page.keyboard.press('Tab');
    expect('Tab goes to the selected tab', (await focused()) === 'classroom-board-tab-now');
    await page.screenshot({ path: resolve(SHOT_DIR, `header-tabs-${LABEL}-${LOCALE}-focus-1300x600.png`) });
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    expect('Home + Enter goes to［ストリーム］', (await selected()) === 'stream' && (await focused()) === 'classroom-board-tab-stream');
    expect(`no page errors ${errors.join(' | ')}`, errors.length === 0);
}
await browser.close();

console.log('\n| 画面 | 大きさ | タブの左端・上端・下端 | 組 | main の scrollHeight / clientHeight | 表の高さ |\n|---|---|---|---|---|---|');
const n = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : '-');
for (const r of rows) {
    const t = r.tabs || {};
    console.log(`| ${r.name} | ${r.size} | ${n(t.left)}・${n(t.top)}・${n(t.bottom)} | ${r.section} | ${r.main.join(' / ')} | ${n(r.tableHeight)} |`);
}
writeFileSync(resolve(SHOT_DIR, `header-tabs-${LABEL}-${LOCALE}.json`), JSON.stringify({ rows, ops }, null, 1));
if (failures.length) console.log(`\nNG: ${failures.length}`);
process.exit(failures.length ? 1 : 0);
