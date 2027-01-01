// クラスの［いまの様子］の、「未接続」の札とメッシュの数（#5764）を、画面の形で確かめる。
// classroom API とメッシュの API はスタブ（page.route）なので、stg にも本番にも送らない。30 秒の読み直しは、
// ブラウザの時計を進めて待たずに起こす（全部で 1 分ほど）。
// - 40 席で、まだの人が 0・1・10・20・21・40 人でも、席の位置・大きさが、メッシュを使わないときと同じ（A12）
// - 札と出席番号が重ならない・文字がはみ出さない・ページが送れない。日本語・ひらがな・英語 × 1300×600・1024×600
// - 読めなかったときの知らせが出ても、席が動かない（A8）・同じ課題は 30 秒に 1 回だけ読む（A9）
// - 課題が 2 つで片方だけメッシュ・「—」の席（A11）。合意した絵と同じ場面で、docs の 0292 を撮る（DOCS_SHOTS=1）
// 使い方: node on-preview.mjs --pr <PR> verify-classroom-now-mesh.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = resolve(process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'verify-classroom-now-mesh'));
mkdirSync(SHOT_DIR, { recursive: true });
const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/?$/, '/');
const API = (process.env.API || 'https://stg.classroom.api.smalruby.app').replace(/\/$/, '');

const SEATS = 40;
const COUNTS = [0, 1, 10, 20, 21, 40];
const LOCALES = (process.env.LOCALES || 'ja,ja-Hira,en').split(',');
const VIEWPORTS = [
    { width: 1300, height: 600 },
    { width: 1024, height: 600 },
];
const NOW = 'classroom-board-now';
const tid = (id) => `[data-testid="${id}"]`;
const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

const failures = [];
const check = (ok, label, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`);
    if (!ok) failures.push(label);
};

const iso = (ms) => new Date(ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;
const assignment = (classroomId, assignmentName, joinCode, age) => ({
    classroomId, assignmentName, joinCode, className: '技術', studentCount: SEATS, groupId: 'g1', status: 'active',
    role: 'owner', hasAssignment: true, topic: null, coTeacherEmails: [], googleClassroomCourseId: null,
    createdAt: iso(Date.now() - 9 * DAY), sortDate: iso(Date.now() - age * DAY), expiresAt: iso(Date.now() + 80 * DAY),
});
const classrooms = [
    assignment('c1', 'チャットをつくろう', 'ABC234', 0),
    assignment('c2', 'お絵かき', 'def345', 1),
    assignment('c3', 'アニメーション', 'ghi456', 2),
    assignment('c4', 'クイズ', 'xyz567', 3),
];
const group = {
    groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: SEATS, status: 'active', schemaVersion: 2, topics: [],
};

// いま席に出ている課題（出席番号 → 課題）と、課題のメッシュにつながっている番号（null は読めない）
let opened = {};
let connected = {};
const asked = [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
const json = (route, body) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', channel: process.env.CHANNEL || undefined });
const context = await browser.newContext({ viewport: VIEWPORTS[0], locale: 'ja-JP' });
const page = await context.newPage();
page.on('pageerror', (e) => check(false, 'ページのエラーが無い', e.message));
await page.clock.install();

await page.route('**/graphql', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { domain } = JSON.parse(request.postData()).variables;
    asked.push(domain);
    const seats = domain in connected ? connected[domain] : [];
    const nodes = (seats || []).map((n) => ({ __typename: 'ConnectedNode', id: `abcdefs${String(n).padStart(2, '0')}`, isHost: false }));
    const data = { listConnectedNodesByDomain: nodes };
    return json(route, seats === null ? { data, errors: [{ message: 'TooManyItems' }] } : { data });
});
await page.route(`${API}/**`, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = request.url().slice(API.length).split('?')[0];
    if (path === '/classrooms') return json(route, { classrooms });
    if (path === '/classroom-groups') return json(route, { groups: [group] });
    if (path === '/classroom-groups/migrate') return json(route, { migrated: 0 });
    if (path === '/classroom-groups/g1/presence') {
        const seats = Object.entries(opened).map(([n, classroomId]) => ({ seatNumber: Number(n), classroomId, lastActiveAt: iso(Date.now()) }));
        return json(route, { seats });
    }
    if (path === '/notifications') return json(route, { notifications: [], unreadCount: 0 });
    if (path === '/kick-requests/pending') return json(route, { requests: [] });
    if (/\/members$/.test(path)) return json(route, { members: [] });
    if (/\/submissions$/.test(path)) return json(route, { submissions: [] });
    const one = classrooms.find((c) => path === `/classrooms/${c.classroomId}`);
    return json(route, one || {});
});

// 30 秒たったことにして、席とメッシュを読み直させる
const nextRead = async () => {
    await page.clock.fastForward(30000);
    await page.waitForTimeout(250);
};

const measure = () =>
    page.evaluate((now) => {
        const el = (id) => document.querySelector(`[data-testid="${now}${id}"]`);
        const box = (node) => node.getBoundingClientRect();
        const textBox = (node) => {
            const r = document.createRange();
            r.selectNodeContents(node);
            return r.getBoundingClientRect();
        };
        const round = (v) => Math.round(v * 10) / 10;
        const grid = el('-grid');
        const seats = [...grid.children].map((li) => li.querySelector('button') || li);
        const tagged = [];
        let gap = Infinity;
        let inside = true;
        for (const seat of seats) {
            const [number] = seat.children;
            const tag = number.querySelector('span');
            if (!tag) continue;
            tagged.push(Number(seat.dataset.testid.split('-').at(-1)));
            gap = Math.min(gap, box(tag).left - textBox(number.firstChild).right);
            const [t, s] = [box(tag), box(seat)];
            if (t.right > s.right - 1 || t.top < s.top + 1 || t.bottom > textBox(seat.children[1]).top + 3) inside = false;
        }
        const count = el('-mesh');
        const lead = document.querySelector(`[data-testid="${now}"] p`);
        const legend = el('-legend');
        const frame = grid.parentElement;
        const page_ = document.scrollingElement;
        return {
            seats: seats.map((s) => [box(s).left, box(s).top, box(s).width, box(s).height].map(round)).join('|'),
            frame: [box(frame).top, box(frame).height].map(round).join(),
            legendBottom: round(box(legend).bottom),
            tagged,
            gap: gap === Infinity ? null : round(gap),
            inside,
            count: count && count.textContent,
            leadGap: count ? round(box(el('-mesh-failed') || count).left - textBox(lead).right) : null,
            countInside: !count || box(count).right <= box(frame).right + 1,
            failed: !!el('-mesh-failed'),
            scrolls: page_.scrollHeight > page_.clientHeight || page_.scrollWidth > page_.clientWidth,
        };
    }, NOW);
const fits = (m) =>
    m.inside && m.countInside && !m.scrolls && m.legendBottom <= 600 && (m.gap === null || m.gap >= 0) && (m.leadGap === null || m.leadGap >= 4);

for (const locale of LOCALES) {
    opened = Object.fromEntries(range(1, SEATS).map((n) => [n, 'c1']));
    connected = {};
    await page.setViewportSize(VIEWPORTS[0]);
    await page.goto(`${BASE}?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => sessionStorage.removeItem('smalruby:classroomMeshSeen'));
    await page.click(tid('classroom-teacher-menu-button'), { timeout: 90000 });
    await page.click(tid('classroom-teacher-menu-class-list'));
    await page.click(tid('classroom-class-open-g1'));
    await page.click(tid('classroom-board-tab-now'));
    await page.waitForSelector(tid(`${NOW}-grid`));
    await page.waitForTimeout(300);

    // メッシュを使わないときの席の位置（どちらの大きさでも、ここから動かない）
    const plain = [];
    for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(100);
        plain.push(await measure());
    }
    check(plain.every((m) => m.count === null && m.tagged.length === 0), `${locale} メッシュを使わないと、何も出ない`);

    for (const count of [...COUNTS, null]) {
        if (count !== null) connected = { abc234: range(count + 1, SEATS) };
        else connected = { abc234: null };
        const before = asked.length;
        await nextRead();
        const reads = asked.slice(before);
        check(reads.join() === 'abc234', `${locale} 30 秒に 1 回、席に出ている課題だけを読む`, reads.join() || 'なし');
        for (const [i, viewport] of VIEWPORTS.entries()) {
            await page.setViewportSize(viewport);
            await page.waitForTimeout(100);
            const m = await measure();
            const label = `${locale} ${viewport.width}×${viewport.height} ${count === null ? '読めない' : `まだ ${count} 人`}`;
            const expected = count === null ? 40 : count;
            const ok = fits(m) && m.tagged.length === expected && m.failed === (count === null);
            check(ok, `${label}: 札が重ならず、はみ出さない`, `${m.count} 札との間 ${m.gap} 説明との間 ${m.leadGap}${ok ? '' : ` ${JSON.stringify({ ...m, seats: undefined })}`}`);
            check(m.seats === plain[i].seats, `${label}: 席の位置と大きさが同じ`);
            check(count === null || m.frame === plain[i].frame, `${label}: 席の枠の大きさが同じ`, m.frame);
            if (locale !== 'ja-Hira' && [21, null].includes(count)) {
                await page.screenshot({ path: resolve(SHOT_DIR, `${locale}-${viewport.width}-${count ?? 'failed'}.png`) });
            }
        }
    }

    // 合意した絵と同じ場面: 27 人がチャット（13 人がつながっている）・2 人がクイズ（メッシュなし）・ほかは「—」
    const closed = [4, 8, 12, 16, 20, 24, 28, 32];
    const chat = range(1, 35).filter((n) => !closed.includes(n));
    const off = [2, 3, 6, 9, 11, 14, 15, 18, 21, 23, 26, 29, 30, 33];
    opened = Object.fromEntries([...chat.map((n) => [n, 'c1']), [8, 'c4'], [20, 'c4']]);
    connected = { abc234: chat.filter((n) => !off.includes(n)) };
    await nextRead();
    await nextRead();
    await page.setViewportSize(VIEWPORTS[0]);
    await page.mouse.move(1200, 400);
    await page.waitForTimeout(100);
    const scene = await measure();
    check(fits(scene) && scene.tagged.join() === off.join() && /13 \/ 27$/.test(scene.count), `${locale} 課題が 2 つで片方だけメッシュ`, scene.count);
    await page.screenshot({ path: resolve(SHOT_DIR, `${locale}-scene.png`) });
    if (process.env.DOCS_SHOTS && locale === 'ja') {
        await page.screenshot({ path: resolve(REPO_ROOT, 'docs/classroom/screenshots/0292-board-now-mesh.png') });
    }
}

await browser.close();
console.log(failures.length ? `NG ${failures.length} 件` : 'すべて PASS');
process.exit(failures.length ? 1 : 0);
