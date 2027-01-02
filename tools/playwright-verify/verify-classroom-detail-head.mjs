// 課題の画面の上の 1 行と、要るときだけの 1 段を、幅と言語を替えて測る（#6320・EPIC #5787 の C1・C2・C9）。
// クラス管理の API は全部にせもの。ログインも stg のデータも要らない。
//
//   node tools/playwright-verify/on-preview.mjs --pr <PR> verify-classroom-detail-head.mjs
//   LOCALES=ja node verify-classroom-detail-head.mjs            # 言語をしぼる（既定は ja,en,ja-Hira）
//
// 見ること: 1024px 以上は ✕〜⋮ が 1 行・重ならない・参加コードが切れない（長い課題名・直しているときも）。
// 4 種類の知らせが重なっても 1 段。ページと本文がスクロールしない。⋮ の中が画面に収まる。キーボードだけで動かせる。
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const BASE = process.env.BASE || 'http://localhost:8601';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(ROOT, 'tmp/detail-head');
mkdirSync(SHOT_DIR, { recursive: true });
const LOCALES = (process.env.LOCALES || 'ja,en,ja-Hira').split(',');
const SIZES = [[1300, 600], [1024, 600], [1920, 1080], [667, 320]];
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const LONG = 'メッセージで 2 人がやりとりするチャットアプリを作って、となりの班とつないでみよう（第 3 時・発展）';

const base = {
    className: '技術', studentCount: 40, coTeacherEmails: [], groupId: 'g1', topic: null, hasAssignment: true, status: 'active',
    role: 'owner', createdAt: iso(-10 * DAY), sortDate: iso(0), expiresAt: iso(80 * DAY), meshGroupLimit: 6,
};
const classrooms = [
    { ...base, classroomId: 'c1', groupId: 'g2', assignmentName: 'メッセージで 2 人がやりとりする', joinCode: 'k3x2mh' },
    { ...base, classroomId: 'c2', assignmentName: LONG, joinCode: 'mwmwmw', expiresAt: iso(5 * DAY), recommendedForSharing: true },
];
classrooms.push({ ...base, classroomId: 'c3', groupId: 'g3', assignmentName: LONG, joinCode: 'mwmwmw', role: 'co-teacher' });
const group = { year: 2026, section: '2年1組', status: 'active', schemaVersion: 2, topics: [] };
const groups = [
    { ...group, groupId: 'g1', name: '技術', googleClassroomCourseId: 'course', googleClassroomLinkedByMe: true },
    { ...group, groupId: 'g2', name: '情報' },
    // ほかの先生がつないだクラス（共同の先生・#5905）
    { ...group, groupId: 'g3', name: '共同', googleClassroomCourseId: 'course', googleClassroomLinkedByMe: false, googleClassroomLinkedBy: 'yamada-hanako@example.ed.jp' },
];
const members = Array.from({ length: 36 }, (_, i) => ({
    memberId: `seat-${String(i + 1).padStart(2, '0')}`, displayName: `なまえ${i + 1}`, joinedAt: iso(0), lastActiveAt: iso(0),
}));
const submissions = members.filter((_, i) => i % 3 === 0).map((m, i) => ({
    submissionId: `s${i}`, memberId: m.memberId, status: 'submitted', submittedAt: iso(0), projectName: `作品${i}`,
    projectUrl: `https://example.invalid/${i}.sb3`,
}));

let failed = 0;
let total = 0;
const record = (name, ok, detail = '') => {
    total++;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};
const tid = (id) => `[data-testid="${id}"]`;
const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', args: ['--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const json = (pattern, body) =>
    page.route(pattern, (r) => r.fulfill({ json: typeof body === 'function' ? body(r.request().url()) : body }));
await json((url) => /classroom/.test(url.host), {});
await json('**/notifications', { notifications: [], unreadCount: 0 });
await json(/\/kick-requests/, { requests: [] });
await json('**/classroom-groups', { groups });
await json('**/classroom-groups/migrate', { migrated: 0 });
await json(/\/classrooms(\?.*)?$/, { classrooms });
await json(/\/classrooms\/c\d$/, (u) => classrooms.find((c) => u.endsWith(c.classroomId)));
await json(/\/members$/, { members });
await json(/\/submissions$/, { submissions });
await json(/\/assignment$/, { assignment: { pages: [{ text: 'ねこが 10 歩ずつ動くようにしよう。' }, { text: '音を鳴らそう。' }] } });
await json(/\/today-lesson$/, {
    groupId: 'g1', todayAssignmentId: 'c2', sortDate: iso(0), lessonDateUndecided: false,
});
// 配信は必ず失敗する（下の 1 段に 4 種類を重ねるため）。
await page.route(/\/google-assignment$/, (r) => r.fulfill({ status: 403, json: { error: 'x' } }));
// Google の先生としてログインする（?devlogin= では Google の先生にならず、配信が始まらない）。トークンは、期限だけを書いたにせもの。
const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, email: 'sensei@example.com' })).toString('base64url');
const TOKEN = `stub.${payload}.stub`;
await installGoogleClassroomMock(ctx, { credential: TOKEN });
await ctx.addInitScript((idToken) => {
    localStorage.setItem('smalruby:classroomTeacher', JSON.stringify({ provider: 'google' }));
    sessionStorage.setItem('smalruby:classroomTeacherToken', JSON.stringify({ provider: 'google', idToken }));
}, TOKEN);

const HEAD = ['classroom-close-row-close', 'classroom-detail-assignment-name', 'classroom-tab-description',
    'classroom-tab-members', 'classroom-detail-join-code', 'classroom-detail-project', 'classroom-assignment-save', 'classroom-detail-more-menu'];
const measure = () =>
    page.evaluate((ids) => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        const items = ids.map(q).filter(Boolean).map((el) => {
            const b = el.getBoundingClientRect();
            return { id: el.dataset.testid, l: b.left, r: b.right, t: b.top, b: b.bottom };
        });
        const mid = items.map((i) => (i.t + i.b) / 2);
        const overlap = [];
        for (const a of items)
            for (const b of items)
                if (a.id < b.id && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlap.push(`${a.id}×${b.id}`);
        const code = q('classroom-detail-join-code');
        const row = q('classroom-close-row').getBoundingClientRect();
        const notices = q('classroom-detail-notices');
        const noticeRow = q('classroom-detail-notices-row');
        const se = document.scrollingElement;
        const main = document.querySelector('[data-testid="classroom-teacher-modal"] main');
        const name = q('classroom-detail-assignment-name');
        const pane = q('classroom-detail-two-pane').getBoundingClientRect();
        return {
            spread: Math.round(Math.max(...mid) - Math.min(...mid)),
            right: Math.round(Math.max(...items.map((i) => i.r))),
            bottom: Math.round(Math.max(...items.map((i) => i.b))),
            overlap,
            code: `${Math.round(code.getBoundingClientRect().width)}:${code.scrollWidth}/${code.clientWidth}`,
            codeOk: code.scrollWidth <= code.clientWidth + 1 && [...code.querySelectorAll('*')].every((e) => e.getBoundingClientRect().right <= code.getBoundingClientRect().right + 1),
            name: Math.round(name.getBoundingClientRect().width),
            row: Math.round(row.height),
            left: Math.round(row.left), rowRight: Math.round(row.right),
            notices: notices ? Math.round(notices.getBoundingClientRect().height) : 0,
            shown: noticeRow ? [...noticeRow.querySelectorAll('[data-notice]')].map((e) => e.dataset.notice).join() : '',
            noticeText: noticeRow ? noticeRow.innerText.replace(/\s+/g, ' ') : '',
            noticeFits: !noticeRow || noticeRow.scrollWidth <= noticeRow.clientWidth + 1,
            page: `${se.scrollHeight}/${se.clientHeight}`, pageOk: se.scrollHeight <= se.clientHeight && se.scrollWidth <= se.clientWidth,
            body: `${main.scrollHeight}/${main.clientHeight}`, bodyOk: main.scrollHeight <= main.clientHeight,
            pane: Math.round(pane.top), w: window.innerWidth,
        };
    }, HEAD);
const check = async (label, wide) => {
    const m = await measure();
    const ok = m.overlap.length === 0 && m.right <= m.w && m.codeOk && m.pageOk && (!wide || (m.spread <= 3 && m.bodyOk)) && m.noticeFits;
    record(label, ok, JSON.stringify(m));
    return m;
};
const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, `${name}.png`) });
const openDetail = async (groupId, id) => {
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await page.locator(tid(`classroom-class-open-${groupId}`)).click();
    await page.locator(tid('classroom-board-tab-classwork')).click();
    await page.locator(tid(`classroom-board-row-toggle-${id}`)).click();
    await page.locator(tid(`classroom-board-open-${id}`)).click();
    await page.waitForSelector(tid('classroom-phase-teacher-detail'));
    await page.waitForTimeout(1000);
};
const focused = () => page.evaluate(() => document.activeElement?.dataset.testid ?? document.activeElement?.tagName);

try {
    for (const locale of LOCALES) {
        await page.setViewportSize({ width: 1300, height: 600 });
        await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}`, { waitUntil: 'load' });
        await page.waitForSelector(tid('classroom-teacher-menu-button'), { timeout: 30000 });
        await page.waitForTimeout(1500);

        // 知らせが無い課題: 段ごと出ない。
        await openDetail('g2', 'c1');
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(400);
            const m = await check(`${locale} ${width} ふつう・メンバー`, width >= 1024);
            record(`${locale} ${width} 知らせが無ければ段が無い`, m.notices === 0);
            await shot(`${locale}-${width}-plain-members`);
        }
        // 共同の先生: 共有できない理由が長くても、参加コードははみ出さず、段は 1 つ（#5905）。
        await page.setViewportSize({ width: 1300, height: 600 });
        await openDetail('g3', 'c3');
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(400);
            await check(`${locale} ${width} 共同の先生`, width >= 1024);
            await shot(`${locale}-${width}-coteacher`);
        }
        await page.setViewportSize({ width: 1300, height: 600 });
        // 4 種類を重ねる: ⋮ から今日の課題にして、配信を失敗させる。
        await openDetail('g1', 'c2');
        await page.click(tid('classroom-detail-more-menu'));
        await page.waitForTimeout(200);
        await shot(`${locale}-1300-menu`);
        await page.click(tid('classroom-detail-make-today'));
        await page.waitForFunction(() => document.querySelector('[data-testid="classroom-detail-notices-row"]')?.querySelector('[data-notice]'));
        await page.waitForTimeout(2000);
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            const wide = width >= 1024;
            await page.click(tid('classroom-tab-members'));
            await page.waitForTimeout(400);
            await check(`${locale} ${width} 長い名前・4 種類・メンバー`, wide);
            await shot(`${locale}-${width}-long-members`);
            if (await page.$(tid('classroom-detail-notices-more'))) {
                await page.click(tid('classroom-detail-notices-more'));
                await page.waitForTimeout(200);
                const p = await page.$eval(tid('classroom-detail-notices-panel'), (e) => {
                    const b = e.getBoundingClientRect();
                    return { l: Math.round(b.left), r: Math.round(b.right), b: Math.round(b.bottom), text: e.innerText.replace(/\s+/g, ' ') };
                });
                // 1023px 以下は本文ごと送って読める。
                const reached = await page.$eval(tid('classroom-detail-notices-panel'), (e) => {
                    const at = document.querySelector('[data-testid="classroom-teacher-modal"] main');
                    const top = at.scrollTop;
                    at.scrollTop = at.scrollHeight;
                    const bottom = e.getBoundingClientRect().bottom;
                    at.scrollTop = top;
                    return bottom;
                });
                record(`${locale} ${width} 「ほか N 件」の中が読める`, p.l >= 0 && p.r <= width && (wide ? p.b : reached) <= height, JSON.stringify(p));
                const kinds = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-notice]')].map((e) => e.dataset.notice))]);
                record(`${locale} ${width} 4 種類が、段と「ほか N 件」に分かれて全部ある`, ['retention', 'postProblem', 'post', 'share'].every((k) => kinds.includes(k)), kinds.join());
                await shot(`${locale}-${width}-more`);
                await page.keyboard.press('Escape');
                await page.waitForTimeout(150);
                record(`${locale} ${width} Esc で閉じてボタンへ戻る`, !(await page.$(tid('classroom-detail-notices-panel'))) && (await focused()) === 'classroom-detail-notices-more');
            }
            await page.locator(tid('classroom-detail-assignment-name')).focus();
            await page.waitForTimeout(200);
            await check(`${locale} ${width} 長い名前を直している`, wide);
            const note = await page.evaluate(() => {
                const at = (id) => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
                return { bottom: at('classroom-detail-assignment-name-save-hint').bottom, top: at('classroom-detail-notices').top };
            });
            record(`${locale} ${width} 課題名の下の注記が、下の段に重ならない`, note.bottom <= note.top + 0.5, JSON.stringify(note));
            await shot(`${locale}-${width}-long-editing`);
            await page.keyboard.press('Escape');
            await page.click(tid('classroom-tab-description'), { timeout: 5000 });
            await page.waitForTimeout(600);
            const d = await check(`${locale} ${width} 長い名前・説明`, wide);
            const save = await page.$eval(tid('classroom-assignment-save'), (e) => Math.round(e.getBoundingClientRect().bottom));
            record(`${locale} ${width} ［課題を保存］が見える`, save > 0 && save <= height, `bottom=${save}/${height} row=${d.row}`);
            await shot(`${locale}-${width}-long-description`);
            await page.click(tid('classroom-detail-more-menu'));
            await page.waitForTimeout(200);
            const list = await page.$eval(tid('classroom-detail-more-menu-list'), (e) => {
                const b = e.getBoundingClientRect();
                return { l: Math.round(b.left), r: Math.round(b.right), b: Math.round(b.bottom), scroll: e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY) };
            });
            record(`${locale} ${width} ⋮ の中が画面に収まる`, list.l >= 0 && list.r <= width && list.b <= height, JSON.stringify(list));
            await shot(`${locale}-${width}-menu-open`);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(150);
            record(`${locale} ${width} ⋮ は Esc で閉じ、フォーカスが戻る`, !(await page.$(tid('classroom-detail-more-menu-list'))) && (await focused()) === 'classroom-detail-more-menu');
        }
        await page.setViewportSize({ width: 1300, height: 600 });
        // キーボードだけ: 課題名から Tab で順に進み、［全画面で映す］を開いて閉じる。
        await page.locator(tid('classroom-close-row-close')).focus();
        const order = [];
        for (let i = 0; i < 8; i++) {
            await page.keyboard.press('Tab');
            order.push(await focused());
            if (order.at(-1) === 'classroom-detail-more-menu') break;
        }
        record(`${locale} Tab の順`, order[0] === 'classroom-detail-assignment-name' && order.includes('classroom-detail-project') && order.at(-1) === 'classroom-detail-more-menu', order.join(' → '));
        await page.locator(tid('classroom-detail-project')).focus();
        await page.keyboard.press('Enter');
        await page.waitForSelector(tid('classroom-projection'));
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        record(`${locale} 映す画面を閉じると、元のタブと元のボタンに戻る`, (await focused()) === 'classroom-detail-project' && (await page.getAttribute(tid('classroom-tab-description'), 'aria-selected')) === 'true');
    }
} finally {
    await browser.close();
}
console.log(`\n${total - failed}/${total} checks passed`);
process.exit(failed ? 1 : 0);
