// 先生の「課題の状況」のパネルの、メッシュの数と、まだつながっていない番号（#5763）を、画面の形で確かめる。
// classroom API とメッシュの API はスタブ（page.route）なので、stg にも本番にも送らない。40 秒ほど。
// - 40 席・席を待つ生徒 3 人で、まだの人が 0・1・10・20・21・40 人でも、枠の高さと席の位置が変わらない（A12）
// - 番号と座席が、送らずに見える・左下の知らせのボタンが押せる・ステージの上のボタンに重ならない（A10）
// - 文字がはみ出さない・番号が重ならない。日本語・ひらがな・英語 × 1300×600・1024×600
// - レッスンの課題（札が 1 行多い）でも、番号と座席が送らずに見える（A10）
// - 読めなかったときの知らせ（A8）・メッシュを使わない課題では何も出ない（A1）
// 使い方: node on-preview.mjs --pr <PR> verify-teacher-status-panel-mesh.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = resolve(process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'verify-teacher-status-panel-mesh'));
mkdirSync(SHOT_DIR, { recursive: true });
const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/?$/, '/');
// プレビューは stg の API を見る。手元の dev server で別の宛先にしているときは API で渡す
const API = (process.env.API || 'https://stg.classroom.api.smalruby.app').replace(/\/$/, '');

const SEATS = 40;
const COUNTS = [0, 1, 10, 20, 21, 40];
const LOCALES = (process.env.LOCALES || 'ja,ja-Hira,en').split(',');
const VIEWPORTS = [
    { width: 1300, height: 600 },
    { width: 1024, height: 600 },
];
const tid = (id) => `[data-testid="${id}"]`;
const PANEL = 'classroom-teacher-panel';

const failures = [];
const check = (ok, label, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`);
    if (!ok) failures.push(label);
};

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const seatId = (n) => `seat-${String(n).padStart(2, '0')}`;
const assignment = (id, assignmentName, joinCode, age) => ({
    classroomId: id, className: '1年1組', assignmentName, joinCode, studentCount: SEATS, groupId: 'g1', status: 'active',
    sortDate: iso(now - age),
});
const classrooms = [
    assignment('c1', 'じゃんけんゲーム', 'ABC234', 0),
    assignment('c2', 'お絵かき', 'xyz567', 86400000),
    { ...assignment('c3', 'レッスンをやろう', 'les345', 2 * 86400000), hasLesson: true },
];
const MESH_DOMAINS = ['abc234', 'les345'];
const members = Array.from({ length: SEATS }, (_, i) => ({
    memberId: seatId(i + 1), seatNumber: i + 1, nickname: `せいと${i + 1}`, lastActiveAt: iso(now - 60000),
}));
const submissions = members
    .filter((_, i) => i % 3 === 0)
    .map((m) => ({ memberId: m.memberId, submissionId: `s-${m.memberId}`, submittedAt: iso(now), status: 'submitted' }));
const CHALLENGES = ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say', 'blocks-l1-repeat'];
const lesson = {
    courseId: 'kyou-kara-programmer', challengeIds: CHALLENGES, requiredChallengeIds: CHALLENGES.slice(0, 2),
    completion: { type: 'count', count: 2 }, submitWork: true, scoring: null,
};
const progress = members.map(({ memberId, seatNumber }) => ({
    memberId, seatNumber, challenges: {}, updatedAt: iso(now - 60000),
    current: { challengeId: CHALLENGES[seatNumber % 4], openedAt: iso(now - (seatNumber % 4 ? 2 : 14) * 60000) },
}));
const requests = ['c1', 'c3'].flatMap((classroomId) => [5, 12, 27].map((seat, i) => ({
    requestId: `${classroomId}-r${i + 1}`, classroomId, groupId: 'g1', className: '1年1組', assignmentName: 'じゃんけんゲーム',
    seatNumber: seat, occupantName: `せいと${seat}`, reason: 'わたしの席です', createdAt: iso(now - (3 - i) * 60000),
})));

// いま、つながっていない人の数。null は読めない（一部だけ返ってエラー）
let missing = 0;
const asked = [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
const json = (route, body) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', channel: process.env.CHANNEL || undefined });
const context = await browser.newContext({ viewport: VIEWPORTS[0], locale: 'ja-JP' });
const page = await context.newPage();
page.on('pageerror', (e) => check(false, 'ページのエラーが無い', e.message));

await page.route('**/graphql', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { variables } = JSON.parse(request.postData());
    asked.push(variables.domain);
    const connected = MESH_DOMAINS.includes(variables.domain) ? SEATS - (missing ?? 0) : 0;
    const nodes = members.slice(SEATS - connected).map(({ seatNumber }) => ({
        __typename: 'ConnectedNode', id: `abcdefs${String(seatNumber).padStart(2, '0')}`, isHost: seatNumber === SEATS,
    }));
    const data = { listConnectedNodesByDomain: nodes };
    return json(route, missing === null ? { data, errors: [{ message: 'TooManyItems' }] } : { data });
});
await page.route(`${API}/**`, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = request.url().slice(API.length).split('?')[0];
    if (path === '/classrooms') return json(route, { classrooms });
    if (path === '/kick-requests/pending') return json(route, { requests, activeAssignmentCount: 3 });
    if (path === '/classrooms/c1/members') return json(route, { members });
    if (path === '/classrooms/c1/submissions') return json(route, { submissions });
    if (path === '/classrooms/c3/members') return json(route, { members });
    if (path === '/classrooms/c3/submissions') return json(route, { submissions });
    if (path === '/classrooms/c3/lesson-progress') return json(route, { lesson, progress });
    if (path === '/classrooms/c2/members') return json(route, { members: members.slice(0, 5) });
    if (path === '/classrooms/c2/submissions') return json(route, { submissions: [] });
    return json(route, path === '/notifications' ? { notifications: [] } : {});
});

const refresh = async () => {
    const before = asked.length;
    await page.click(tid(`${PANEL}-refresh`));
    await page.waitForFunction((s) => !document.querySelector(s).disabled, tid(`${PANEL}-refresh`));
    if (asked.length === before) throw new Error('↻ でメッシュを読まなかった');
    await page.waitForTimeout(80);
};

const measure = () =>
    page.evaluate((panelId) => {
        const el = (id) => document.querySelector(`[data-testid="${panelId}${id}"]`);
        const rect = (node) => node.getBoundingClientRect();
        const panel = rect(el(''));
        const body = rect(el('-body'));
        const box = el('-mesh-box');
        const bottom = Math.min(body.bottom, window.innerHeight);
        const seats = [...el('-grid').children].map(rect);
        const numbers = [...document.querySelectorAll(`[data-testid="${panelId}-mesh-missing"]`)].map((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return rect(range);
        });
        const inside = (r) => r.top >= body.top && r.bottom <= bottom && r.left >= 0 && r.right <= window.innerWidth;
        const texts = [...box.children].filter((n) => n.scrollWidth > n.clientWidth);
        const last = rect(box.lastElementChild);
        return {
            boxHeight: rect(box).height,
            seats: seats.map((r) => [r.left - panel.left, r.top - panel.top].map((v) => Math.round(v * 10) / 10)).join(),
            allSeatsSeen: el('-body').scrollTop === 0 && seats.every(inside),
            boxSeen: inside(rect(box)),
            textFits: texts.length === 0 && last.bottom <= rect(box).bottom,
            numbersApart: numbers.every((r, i) =>
                numbers.every((q, j) => i >= j || r.right + 2 <= q.left || q.right + 2 <= r.left || Math.abs(r.top - q.top) >= 18)),
            shownNumbers: numbers.length,
            tag: el('-mesh').textContent,
            panel: `${panel.top}-${panel.bottom}`,
            // ステージの上のボタンの帯（パネルの下になっていないか）
            clearOfStageButtons: panel.top >= rect(document.querySelector('[class*="stage-header_stage-size-row"]')).bottom,
        };
    }, PANEL);

for (const locale of LOCALES) {
    missing = 0;
    await page.setViewportSize(VIEWPORTS[0]);
    await page.goto(`${BASE}?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'domcontentloaded' });
    await page.click(tid('classroom-teacher-menu-button'), { timeout: 90000 });
    await page.click(tid('classroom-teacher-menu-status-panel'));
    await page.selectOption(tid(`${PANEL}-assignment`), 'c1');
    await page.waitForSelector(tid(`${PANEL}-mesh-box`));
    await page.waitForFunction((s) => document.querySelectorAll(s).length === 3, tid(`${PANEL}-kick-request`), { timeout: 30000 });
    for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        const where = `${locale} ${viewport.width}×${viewport.height}`;
        const all = [];
        for (const count of COUNTS) {
            missing = count;
            await refresh();
            const m = await measure();
            all.push(m);
            const expected = count <= 20 ? count : 0;
            const ok = m.allSeatsSeen && m.boxSeen && m.textFits && m.numbersApart && m.clearOfStageButtons && m.shownNumbers === expected;
            check(ok, `${where} まだ ${count} 人: 番号と 40 席が送らずに見え、文字がはみ出さない`, ok ? m.tag : JSON.stringify(m));
            if (locale !== 'ja-Hira' && viewport.width === 1300 && [0, 20, 21].includes(count)) {
                await page.mouse.move(600, 300);
                await page.screenshot({ path: resolve(SHOT_DIR, `${locale}-${count}.png`) });
                const doc = { 20: '0290-teacher-status-panel-mesh', 21: '0291-teacher-status-panel-mesh-many' }[count];
                if (process.env.DOCS_SHOTS && locale === 'ja' && doc) {
                    await page.screenshot({ path: resolve(REPO_ROOT, 'docs/classroom/screenshots', `${doc}.png`) });
                }
            }
        }
        check(new Set(all.map((m) => m.boxHeight)).size === 1, `${where} 枠の高さが同じ`, all[0].boxHeight);
        check(new Set(all.map((m) => m.seats)).size === 1, `${where} 席の位置が同じ`);
        missing = null;
        await refresh();
        const failed = await measure();
        check(failed.tag === all.at(-1).tag && !!(await page.$(tid(`${PANEL}-mesh-error`))),
            `${where} 読めないと、前の数を残して知らせる`, await page.textContent(tid(`${PANEL}-mesh-error`)));
        check(failed.allSeatsSeen, `${where} 知らせが出ても 40 席が見える`);
        if (locale === 'ja' && viewport.width === 1300) await page.screenshot({ path: resolve(SHOT_DIR, 'ja-failed.png') });
        const lastKick = page.locator(tid(`${PANEL}-kick-approve`)).last();
        await lastKick.click({ trial: true });
        check(true, `${where} 送ると、最後の［席を用意する］まで押せる`);
        await page.$eval(tid(`${PANEL}-body`), (el) => el.scrollTo(0, 0));
        const toast = await page.evaluate(() => {
            const button = document.querySelector('[data-testid="classroom-teacher-kick-toast-approve"]');
            if (!button) return 'なし';
            const r = button.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return button.contains(top) ? 'ok' : 'おおわれている';
        });
        check(toast === 'ok', `${where} 左下の知らせのボタンが押せる`, toast);
    }
    // レッスンの課題は「課題クリア」「止まっている」の札が 1 行増える。いちばん低い 600px の 2 つの幅で
    missing = 20;
    await page.selectOption(tid(`${PANEL}-assignment`), 'c3');
    await page.waitForSelector(tid(`${PANEL}-lesson-summary`));
    await page.waitForSelector(tid(`${PANEL}-mesh-box`));
    for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        const where = `${locale} ${viewport.width}×${viewport.height} レッスンの課題`;
        const all = [];
        for (const count of [20, 21, null]) {
            missing = count;
            await refresh();
            const m = await measure();
            all.push(m);
            const ok = m.allSeatsSeen && m.boxSeen && m.textFits && m.numbersApart && m.clearOfStageButtons;
            check(ok, `${where} ${count === null ? '読めない' : `まだ ${count} 人`}: 番号と 40 席が送らずに見える`, ok ? m.tag : JSON.stringify(m));
        }
        check(all[0].boxHeight === all[1].boxHeight && all[0].seats === all[1].seats, `${where} 枠の高さと席の位置が同じ`);
        if (locale === 'ja' && viewport.width === 1300) await page.screenshot({ path: resolve(SHOT_DIR, 'ja-lesson.png') });
        const lastKick = page.locator(tid(`${PANEL}-kick-approve`)).last();
        await lastKick.click({ trial: true });
        check(true, `${where} 送ると、最後の［席を用意する］まで押せる`);
        await page.$eval(tid(`${PANEL}-body`), (el) => el.scrollTo(0, 0));
    }
}

// メッシュを使わない課題では、札も枠も出ない
await page.selectOption(tid(`${PANEL}-assignment`), 'c2');
await page.waitForFunction((s) => /5/.test(document.querySelector(s)?.textContent || ''), tid(`${PANEL}-seated`));
await refresh();
check(asked.at(-1) === 'xyz567' && !(await page.$(tid(`${PANEL}-mesh`))) && !(await page.$(tid(`${PANEL}-mesh-box`))),
    'メッシュを使わない課題では、何も出ない');

await browser.close();
console.log(failures.length ? `NG ${failures.length} 件` : 'すべて PASS');
process.exit(failures.length ? 1 : 0);
