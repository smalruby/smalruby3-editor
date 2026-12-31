// 映す画面の［メッシュの様子］（#5765）を、画面の形で確かめる。
// classroom API とメッシュの API はスタブ（page.route）なので、stg にも本番にも送らない。30 秒の読み直しは、
// ブラウザの時計を進めて待たずに起こす（1 分ほど）。
// - 開いた直後は出ていない・押すと出る・もう一度押すと消える・閉じて開き直すと出ていない（A6）
// - まだの人が 0・1・10・20・21・40 人でも、枠の大きさが同じで、参加コード・数の札・席の位置が、枠を出す前と同じ（A12）
// - 枠が参加コード・数の札・下の案内に重ならず、文字がはみ出さない。日本語・ひらがな・英語 × 5 つの画面の大きさ
// - 読めなかったときの知らせ（A8）・30 秒に 1 回だけ読む（A9）・メッシュを使わない課題ではボタンも出ない（A1）
// - BEFORE_URL に変える前の版の URL を渡すと、参加コード・数の札・席・［閉じる］の位置を、その版と比べる
// - 合意した絵と同じ場面で、docs の 0424 を撮る（DOCS_SHOTS=1）
// 使い方: node on-preview.mjs --pr <PR> verify-classroom-projection-mesh.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = resolve(process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp', 'verify-classroom-projection-mesh'));
mkdirSync(SHOT_DIR, { recursive: true });
const BASE = (process.env.BASE_URL || 'http://localhost:8601').replace(/\/?$/, '/');
const BEFORE = process.env.BEFORE_URL ? process.env.BEFORE_URL.replace(/\/?$/, '/') : null;

const SEATS = 40;
const COUNTS = [0, 1, 10, 20, 21, 40];
const LOCALES = (process.env.LOCALES || 'ja,ja-Hira,en').split(',');
const VIEWPORTS = [[1300, 600], [1024, 600], [1366, 768], [1366, 650], [1920, 1080]].map(([width, height]) => ({ width, height }));
const tid = (id) => `[data-testid="${id}"]`;
const P = 'classroom-projection';
const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

const failures = [];
const check = (ok, label, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : ` — ${detail}`}`);
    if (!ok) failures.push(label);
};

const iso = (ms) => new Date(ms).toISOString();
const DAY = 24 * 60 * 60 * 1000;
const classroom = {
    classroomId: 'c1', assignmentName: 'ねこを動かそう', joinCode: 'ABC234', className: '技術', studentCount: SEATS, groupId: 'g1',
    status: 'active', role: 'owner', hasAssignment: true, topic: null, coTeacherEmails: [], googleClassroomCourseId: null,
    createdAt: iso(Date.now() - 9 * DAY), sortDate: iso(Date.now()), expiresAt: iso(Date.now() + 80 * DAY),
};
const group = {
    groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: SEATS, status: 'active', schemaVersion: 2, topics: [],
};

// 今日入った番号・提出した番号・メッシュにつながっている番号（null は読めない）
let joined = [];
let submitted = [];
let connected = [];
let reads = 0;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
const json = (route, body) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const seatId = (n) => `seat-${String(n).padStart(2, '0')}`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false', channel: process.env.CHANNEL || undefined });
const context = await browser.newContext({ viewport: VIEWPORTS[0], locale: 'ja-JP' });
const page = await context.newPage();
page.on('pageerror', (e) => check(false, 'ページのエラーが無い', e.message));
await page.clock.install();

await page.route('**/graphql', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    reads += 1;
    const nodes = (connected || []).map((n) => ({ __typename: 'ConnectedNode', id: `abcdefs${String(n).padStart(2, '0')}`, isHost: false }));
    const data = { listConnectedNodesByDomain: nodes };
    return json(route, connected === null ? { data, errors: [{ message: 'TooManyItems' }] } : { data });
});
await page.route(/^https:\/\/(stg\.)?classroom\.api\.smalruby\.app\//, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(request.url()).pathname;
    if (path === '/classrooms') return json(route, { classrooms: [classroom] });
    if (path === '/classroom-groups') return json(route, { groups: [group] });
    if (path === '/classroom-groups/migrate') return json(route, { migrated: 0 });
    if (path === '/classroom-groups/g1/presence') return json(route, { seats: [] });
    if (path === '/notifications') return json(route, { notifications: [], unreadCount: 0 });
    if (path === '/kick-requests/pending') return json(route, { requests: [] });
    const now = iso(Date.now());
    if (/\/members$/.test(path)) {
        return json(route, { members: joined.map((n) => ({ memberId: seatId(n), displayName: `なまえ${n}`, joinedAt: now, lastActiveAt: now })) });
    }
    if (/\/submissions$/.test(path)) {
        return json(route, { submissions: submitted.map((n) => ({ submissionId: `s${n}`, memberId: seatId(n), status: 'submitted', submittedAt: now })) });
    }
    return json(route, path === '/classrooms/c1' ? classroom : {});
});

// 30 秒たったことにして、生徒とメッシュを読み直させる
const nextRead = async () => {
    await page.clock.fastForward(30000);
    await page.waitForTimeout(250);
};
const resize = async (viewport) => {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(80);
};
const sizeOf = ({ width, height }) => `${width}×${height}`;

const openProjection = async (base, locale) => {
    await page.setViewportSize(VIEWPORTS[0]);
    await page.goto(`${base}?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => sessionStorage.removeItem('smalruby:classroomMeshSeen'));
    await page.click(tid('classroom-teacher-menu-button'), { timeout: 60000 });
    await page.click(tid('classroom-teacher-menu-class-list'));
    await page.click(tid('classroom-class-open-g1'));
    await page.click(tid('classroom-board-tab-classwork'));
    await page.click(tid('classroom-board-row-toggle-c1'));
    await page.click(tid('classroom-board-open-c1'));
    await page.click(tid('classroom-detail-project'));
    await page.waitForSelector(tid(P));
    await page.waitForTimeout(500);
};

const measure = () =>
    page.evaluate((prefix) => {
        const el = (id) => document.querySelector(`[data-testid="${prefix}${id}"]`);
        const round = (v) => Math.round(v * 10) / 10;
        const at = (node) => {
            const r = node.getBoundingClientRect();
            return [r.left, r.top, r.width, r.height].map(round).join();
        };
        const textBox = (node) => {
            const r = document.createRange();
            r.selectNodeContents(node);
            return r.getBoundingClientRect();
        };
        const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const code = el('-code');
        const hint = code.nextElementSibling;
        const box = el('-mesh');
        const m = {
            // 札は、まだの人の数では変わらない（提出と参加の数だけで決まる）
            place: [el('-counts'), el('-legend'), el('-seats'), el('-close')].map(at).join('|') + `|${at(el('-seat-1'))}|${at(el('-seat-40'))}`,
            texts: [code.previousElementSibling, code, hint].map((n) => { const r = textBox(n); return [r.left, r.top, r.width, r.height].map(round).join(); }).join('|'),
            button: el('-mesh-button') && at(el('-mesh-button')),
            failed: !!el('-mesh-failed'),
            box: null,
        };
        if (!box) return m;
        const r = box.getBoundingClientRect();
        const leaves = [...box.querySelectorAll('span, div')].filter((n) => n.children.length === 0 && n.textContent).map(textBox);
        const inside = leaves.every((t) => t.left >= r.left + 1 && t.right <= r.right - 1 && t.top >= r.top - 1 && t.bottom <= r.bottom + 1);
        const apart = leaves.every((a, i) => leaves.every((b, j) => i >= j || Math.min(a.right, b.right) - Math.max(a.left, b.left) <= 0 || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) <= Math.min(a.height, b.height) * 0.3));
        const missing = [...box.querySelectorAll(`[data-testid="${prefix}-mesh-missing"]`)];
        return {
            ...m,
            box: at(box),
            inside,
            apart,
            clear: ![textBox(code), textBox(hint), el('-counts').getBoundingClientRect()].some((other) => overlaps(r, other)),
            numbers: missing.length,
            font: missing.length ? round(parseFloat(getComputedStyle(missing[0]).fontSize)) : null,
            text: box.textContent,
        };
    }, P);

for (const locale of LOCALES) {
    joined = range(1, SEATS);
    submitted = range(1, 12);
    connected = [];
    let before = null;
    if (BEFORE) {
        await openProjection(BEFORE, locale);
        before = [];
        for (const viewport of VIEWPORTS) {
            await resize(viewport);
            before.push(await measure());
        }
    }
    await openProjection(BASE, locale);
    const plain = [];
    for (const [i, viewport] of VIEWPORTS.entries()) {
        await resize(viewport);
        plain.push(await measure());
        if (before) {
            const same = before[i].place === plain[i].place && before[i].texts === plain[i].texts;
            check(same, `${locale} ${sizeOf(viewport)}: 参加コード・札・席の位置が、変える前の版と同じ`, same ? '' : `\n  前 ${before[i].place} ${before[i].texts}\n  後 ${plain[i].place} ${plain[i].texts}`);
        }
    }
    check(plain.every((m) => m.button === null && m.box === null), `${locale} メッシュを使わない課題では、ボタンも出ない`);

    connected = [1];
    await nextRead();
    await resize(VIEWPORTS[0]);
    const opened = await measure();
    check(opened.button !== null && opened.box === null, `${locale} ボタンは出るが、枠は出ていない`);
    await page.click(tid(`${P}-mesh-button`));
    check((await measure()).box !== null, `${locale} 押すと枠が出る`);
    await page.click(tid(`${P}-mesh-button`));
    check((await measure()).box === null, `${locale} もう一度押すと消える`);
    await page.click(tid(`${P}-mesh-button`));
    await page.click(tid(`${P}-close`));
    await page.click(tid('classroom-detail-project'));
    await page.waitForTimeout(100);
    const again = await measure();
    check(again.button !== null && again.box === null, `${locale} 閉じて開き直すと、出ていない`);
    await page.click(tid(`${P}-mesh-button`));

    const sizes = VIEWPORTS.map(() => new Set());
    for (const count of [...COUNTS, null]) {
        connected = count === null ? null : range(count + 1, SEATS);
        const readsBefore = reads;
        await nextRead();
        check(reads - readsBefore === 1, `${locale} 30 秒に 1 回だけ読む`, reads - readsBefore);
        for (const [i, viewport] of VIEWPORTS.entries()) {
            await resize(viewport);
            const m = await measure();
            sizes[i].add(m.box);
            // 読めないときは、前（40 人）の内容が残る
            const expected = count === null || count > 20 ? 0 : count;
            const ok = m.box && m.inside && m.apart && m.clear && m.numbers === expected && m.failed === (count === null) && m.place === plain[i].place && m.texts === plain[i].texts;
            check(!!ok, `${locale} ${sizeOf(viewport)} ${count === null ? '読めない' : `まだ ${count} 人`}`, ok ? `${m.box} 番号 ${m.font ?? '-'}px` : JSON.stringify({ ...m, plain: plain[i].place }));
            if (locale !== 'ja-Hira' && [20, 21, null].includes(count)) {
                await page.screenshot({ path: resolve(SHOT_DIR, `${locale}-${viewport.width}x${viewport.height}-${count ?? 'failed'}.png`) });
            }
        }
    }
    check(sizes.every((s) => s.size === 1), `${locale} 枠の大きさと位置が、何人でも同じ`);

    // 合意した絵と同じ場面: 24 人が参加・12 人が提出・10 人がつながっている
    joined = range(1, 24);
    submitted = range(1, 24).filter((n) => n % 2 === 1);
    const off = [2, 4, 5, 6, 8, 10, 12, 13, 14, 16, 18, 20, 22, 24];
    connected = joined.filter((n) => !off.includes(n));
    await nextRead();
    await nextRead();
    await resize(VIEWPORTS[0]);
    await page.mouse.move(700, 25);
    await page.waitForTimeout(100);
    const scene = await measure();
    check(scene.numbers === 14 && /10 \/ 24/.test(scene.text) && scene.clear, `${locale} 合意した絵と同じ場面`, scene.text);
    await page.screenshot({ path: resolve(SHOT_DIR, `${locale}-scene.png`) });
    if (process.env.DOCS_SHOTS && locale === 'ja') {
        await page.screenshot({ path: resolve(REPO_ROOT, 'docs/classroom/screenshots/0424-detail-projection-mesh.png') });
    }
}

await browser.close();
console.log(failures.length ? `NG ${failures.length} 件` : 'すべて PASS');
process.exit(failures.length ? 1 : 0);
