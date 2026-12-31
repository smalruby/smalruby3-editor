/**
 * クラス管理（先生）の紫のヘッダーが、スマホの横で画面に収まるかを測る (#5595)。
 *
 * 短い名前・長いクラス名・49 字の課題名で、クラスの画面・課題を作成・クラスの設定・課題詳細・採点を開き、
 * スマホの大きさで次を見る。1 つでも外れたら exit 1。
 *   - ベルと名前のボタンが画面の中にあり、押すとお知らせとログアウトが開く（重なりも見る: elementFromPoint）
 *   - 「クラス管理」が切れない。課題名は縮んでも 5rem、クラス名は「…」が見える 2 文字分は残り、組はふつうの長さなら切れない
 * 1024×600・1300×600 では、いまいる所の左端・幅を出す（前の版と比べる）。
 *
 * 「課題名 › Google Classroom に共有」の 4 段は Google のログインが要るので、課題詳細のいまいる所に 1 段足して測る。
 * classroom API は route interception でスタブする。プレビューで流す:
 *   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-classroom-header-narrow.mjs
 *   LOCALES=ja,ja-Hira,en（3 つまで。同時に測る） / LABEL=before（スクショの名前に付く） / CHECK=0（測るだけ）
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:8601';
const LOCALES = (process.env.LOCALES || 'ja,ja-Hira,en').split(',');
const LABEL = process.env.LABEL || 'after';
const CHECK = process.env.CHECK !== '0';
const SHOT_DIR = process.env.SHOT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tmp');
mkdirSync(SHOT_DIR, { recursive: true });
const PHONES = [
    [667, 320],
    [740, 360],
    [844, 390],
    [932, 430],
];
const WIDE = [
    [1024, 600],
    [1300, 600],
];
const tid = (id) => `[data-testid="${id}"]`;
const CLASSES = [
    { id: 'short', name: '技術', section: '2年1組', assignment: 'チャットの設計' },
    { id: 'middle', name: '技術', section: '2年3組（月曜日）', assignment: '03_使用者の働きかけと応答する' },
    { id: 'long', name: '技術・家庭科（情報の技術とプログラミング）', section: '2年1組', assignment: '長い課題名'.repeat(10).slice(0, 49) },
];
const GROUPS = CLASSES.map(({ id, name, section }) => ({
    groupId: id,
    name,
    section,
    year: 2026,
    studentCount: 3,
    status: 'active',
    schemaVersion: 2,
    topics: [],
}));
const CLASSROOMS = CLASSES.map(({ id, name, assignment }) => ({
    classroomId: `c-${id}`,
    className: name,
    assignmentName: assignment,
    joinCode: 'abc234',
    studentCount: 3,
    googleClassroomCourseId: null,
    googleClassroomAlternateLink: null,
    createdAt: '2026-10-10T00:00:00.000Z',
    expiresAt: '2027-10-10T00:00:00.000Z',
    coTeacherEmails: [],
    groupId: id,
    topic: null,
    sortDate: '2026-10-10T00:00:00.000Z',
    hasAssignment: true,
    status: 'active',
    role: 'owner',
}));

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const failures = [];
const errors = [];

const run = async (locale) => {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(String(e)));

    const json = (url, body) => page.route(url, (r) => r.fulfill({ json: body }));
    await json('**/notifications', { notifications: [], unreadCount: 0 });
    await json('**/kick-requests/pending**', { requests: [], activeAssignmentCount: 1 });
    await json('**/teacher/evaluation-quota', {});
    await json('**/classroom-groups', { groups: GROUPS });
    await json('**/classroom-groups/migrate', { migrated: 0 });
    await json('**/classroom-groups/*/presence', { seats: [] });
    await json('**/classrooms?**', { classrooms: CLASSROOMS });
    await json(/\/classrooms$/, { classrooms: CLASSROOMS });
    for (const c of CLASSROOMS) {
        const url = `**/classrooms/${c.classroomId}`;
        await json(url, c);
        await json(`${url}/members`, { members: [] });
        await json(`${url}/kick-requests`, { requests: [] });
        await json(`${url}/grading`, { grading: null });
        await json(`${url}/assignment`, { pages: [{ text: 'つくろう。', imageUrl: null }], starterUrl: null });
        await json(`${url}/submissions`, { submissions: [] });
    }

    const click = (id) => page.locator(tid(id)).first().click();
    const see = (id) => page.locator(tid(id)).first().waitFor();
    const measure = () =>
        page.evaluate(() => {
            const $ = (id) => document.querySelector(`[data-testid="${id}"]`);
            const box = (el) => {
                const r = el.getBoundingClientRect();
                return { left: r.left, right: r.right, width: r.width, cut: el.scrollWidth > el.clientWidth + 1 };
            };
            const pressable = (id) => {
                const el = $(id);
                const r = el.getBoundingClientRect();
                const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
                return r.left >= 0 && r.right <= innerWidth && !!at && el.contains(at);
            };
            const crumbs = $('classroom-breadcrumbs');
            const places = [...crumbs.children].filter((el) => !el.hasAttribute('aria-hidden')).map((el) => ({ text: el.textContent, ...box(el) }));
            const className = crumbs.querySelector('[class*="breadcrumb-class-name"]');
            const detail = crumbs.querySelector('[class*="breadcrumb-class-detail"]');
            return {
                bell: pressable('classroom-notifications-button'),
                avatar: pressable('classroom-avatar-button'),
                avatarRight: box($('classroom-avatar-button')).right,
                fits: $('classroom-teacher-header').scrollWidth <= innerWidth,
                pathCut: box(crumbs).cut || box(crumbs.parentElement).cut,
                places,
                className: className ? box(className) : null,
                section: detail ? box(detail) : null,
            };
        });

    // Too narrow for「…」: 「技術」 looks like a class named 「技」
    const noDots = (m) => !!m.className?.cut && m.className.width < 29;

    // The size is drawn after two frames
    const settle = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    const take = async (name, { long = false } = {}) => {
        for (const [width, height] of [...PHONES, ...WIDE]) {
            await page.setViewportSize({ width, height });
            await settle();
            const m = await measure();
            const where = `${locale} ${name} ${width}x${height}`;
            const phone = width < 1024;
            const last = m.places[m.places.length - 1];
            const ng = [];
            if (!m.bell) ng.push('bell');
            if (!m.avatar) ng.push('avatar');
            if (!m.fits) ng.push('header is wider than the screen');
            if (m.places[0].cut) ng.push('「クラス管理」 is cut');
            if (phone && m.pathCut) ng.push('the path is cut without「…」');
            if (phone && m.places.length > 2 && last.cut && last.width < 79) ng.push('the current place is too narrow');
            if (phone && noDots(m)) ng.push('the class is cut without「…」');
            if (phone && !long && m.section?.cut) ng.push('the section is cut');
            console.log(
                `${ng.length ? 'NG' : 'ok'}  ${where}: avatar ${Math.round(m.avatarRight)} | ` +
                    `${m.places.map((p) => `${Math.round(p.left)}+${Math.round(p.width)}${p.cut ? '…' : ''}`).join(' › ')}` +
                    `${m.section?.cut ? ' (section …)' : ''} ${ng.join(', ')}`,
            );
            if (ng.length) failures.push(`${where}: ${ng.join(', ')}`);
            if (name.endsWith('-detail'))
                await page.screenshot({ path: resolve(SHOT_DIR, `header-narrow-${LABEL}-${locale}-${name}-${width}x${height}.png`) });
        }
    };
    /** Really press the bell and the avatar on every phone size. */
    const press = async (name) => {
        for (const [width, height] of PHONES) {
            await page.setViewportSize({ width, height });
            let ok = true;
            try {
                await page.locator(tid('classroom-notifications-button')).click({ timeout: 3000 });
                await page.locator(tid('classroom-notifications-panel')).waitFor({ timeout: 3000 });
                await page.keyboard.press('Escape');
                await page.locator(tid('classroom-avatar-button')).click({ timeout: 3000 });
                const logout = await page.locator(tid('classroom-teacher-logout')).boundingBox({ timeout: 3000 });
                ok = logout.x >= 0 && logout.x + logout.width <= width;
                await page.keyboard.press('Escape');
            } catch (_e) {
                ok = false;
            }
            console.log(`${ok ? 'ok' : 'NG'}  ${locale} ${name} ${width}x${height}: the bell and the avatar open`);
            if (!ok) failures.push(`${locale} ${name} ${width}x${height}: press`);
        }
    };
    const wide = () => page.setViewportSize({ width: 1300, height: 600 });

    await wide();
    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.locator(tid('settings-menu')).click({ timeout: 40000 });
    await click('settings-classroom-management');
    for (const { id } of CLASSES) {
        // The longest section does not fit beside the English words on the smallest phones: it ends with「…」
        const long = id === 'middle';
        await click(`classroom-class-open-${id}`);
        await click('classroom-board-tab-classwork');
        await take(`${id}-class`);
        await wide();
        await click('classroom-board-create-menu');
        await click('classroom-board-create');
        await see('classroom-close-row-close');
        await take(`${id}-create`, { long });
        await wide();
        await click('classroom-close-row-close');
        await click('classroom-board-class-settings');
        await see('classroom-board-settings-view');
        await take(`${id}-settings`, { long });
        await wide();
        await click('classroom-close-row-close');
        await click(`classroom-board-row-toggle-c-${id}`);
        await click(`classroom-board-open-c-${id}`);
        await see('classroom-phase-teacher-detail');
        await take(`${id}-detail`, { long });
        await press(`${id}-detail`);
        // One more place under the assignment, like「Google Classroom に共有」
        await page.setViewportSize({ width: 667, height: 320 });
        await page.evaluate(() => {
            const crumbs = document.querySelector('[data-testid="classroom-breadcrumbs"]');
            const link = crumbs.querySelector('button').cloneNode();
            const current = crumbs.lastElementChild;
            link.textContent = current.textContent;
            link.dataset.copy = '1';
            const separator = crumbs.querySelector('[aria-hidden]').cloneNode(true);
            separator.dataset.copy = '1';
            crumbs.insertBefore(link, current);
            crumbs.insertBefore(separator, current);
            current.dataset.text = current.textContent;
            current.firstChild.data = 'Google Classroom に共有';
        });
        const m = await measure();
        const ok = m.bell && m.avatar && !m.pathCut && !m.places[0].cut && !noDots(m);
        console.log(`${ok ? 'ok' : 'NG'}  ${locale} ${id} 4 places 667x320: ${m.places.map((p) => Math.round(p.width)).join(' › ')}`);
        if (!ok) failures.push(`${locale} ${id}: 4 places`);
        await page.screenshot({ path: resolve(SHOT_DIR, `header-narrow-${LABEL}-${locale}-${id}-4places-667x320.png`) });
        await page.evaluate(() => {
            document.querySelectorAll('[data-copy]').forEach((el) => el.remove());
            const current = document.querySelector('[data-testid="classroom-breadcrumbs"]').lastElementChild;
            current.firstChild.data = current.dataset.text;
        });
        await wide();
        await click('classroom-board-tab-grading');
        await click(`classroom-gradebook-open-c-${id}`);
        await see('classroom-eval-steps');
        await take(`${id}-grading`, { long });
        await press(`${id}-grading`);
        await wide();
        await click('classroom-breadcrumb-class-list');
        await see(`classroom-class-open-${id}`);
    }
    await ctx.close();
};

// The languages do not depend on each other: one screen each, at most three at the same time
await Promise.all(LOCALES.slice(0, 3).map(run));
if (errors.length) failures.push(`page errors: ${errors.join(' | ')}`);
await browser.close();
if (failures.length) console.log(`\nNG: ${failures.length}\n${failures.join('\n')}`);
process.exit(CHECK && failures.length ? 1 : 0);
