// 先生の［メンバー］に出る、出した作品の名前の一覧と、開いた作品の名前（EPIC #5545 の A5・A6）を 1300×600 で確かめる。
//   - 提出した席だけの番号と名前。名前なし・印の無い古い提出・退室した生徒・返却済み・0 件・40 件・作品を出さない課題。
//   - 押すと作品とコメントの欄に替わり、［◀ 一覧］で同じ行に戻る。
//   - 開いた作品の名前が、画像の上に見出しの大きさで出る。長い名前は 1 行にし、全体はホバーで出る。
// 返却・知らせ・前のコメントとの重なりは verify-classroom-return.mjs。classroom API は page.route で差しかえる。
//
//   node verify-classroom-work-list.mjs
//   DOCS_SHOTS=1 node verify-classroom-work-list.mjs     # + docs/classroom/screenshots
//   LOCALE=en node verify-classroom-work-list.mjs
//   VIEWPORT=768x1024 node verify-classroom-work-list.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const DOCS_DIR = resolve(REPO_ROOT, 'docs/classroom/screenshots');
const LOCALE = process.env.LOCALE || 'ja';
const [width, height] = (process.env.VIEWPORT || '1300x600').split('x').map(Number);
const DOCS_SHOTS = process.env.DOCS_SHOTS === '1' && LOCALE === 'ja' && width === 1300 && height === 600;
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
    results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const tid = (id) => `[data-testid="${id}"]`;
const seatId = (n) => `seat-${String(n).padStart(2, '0')}`;
const NO_NAME = LOCALE === 'en' ? 'Name not changed' : '名前はそのまま';
const LONG_NAME = 'ねこがめいろをぬけてゴールをめざすゲーム（音つき・かぎをとってドアをあける・2 面あり）';

const base = {
    className: '技術', joinCode: 'abc234', studentCount: 40,
    createdAt: '2026-11-01T00:00:00.000Z', expiresAt: '2027-11-01T00:00:00.000Z', sortDate: '2026-11-01T00:00:00.000Z',
    coTeacherEmails: [], groupId: 'g1', topic: null, hasAssignment: true, status: 'active', role: 'owner',
};
const image =
    `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#4c97ff"/></svg>')}`;
const work = (n, projectName, projectNameWritten, status = 'submitted') => ({
    submissionId: `s${n}`, memberId: seatId(n), status, submittedAt: '2026-12-29T03:29:00.000Z',
    projectName, projectNameWritten, projectUrl: `https://example.invalid/${n}.sb3`,
    thumbnailUrl: image, screenshotUrls: [image], teacherComment: null,
});
const ASSIGNMENT = 'ねこ迷路ゲーム';
const cases = {
    mixed: {
        members: [3, 5, 7, 11],
        submissions: [
            work(9, '転校生が、話しかけやすくなるチャット', true), // 退室した生徒
            work(3, 'おじいちゃん世代のための、ゆっくりチャット', true),
            work(5, '前の課題名', false),
            work(7, 'だまされたくない人のためのチャット', true, 'returned'),
            work(12, ASSIGNMENT, null),
            work(13, '印の無い古い提出の名前', null),
            work(14, LONG_NAME, true),
        ],
    },
    none: { members: [3], submissions: [] },
    full: {
        members: Array.from({ length: 40 }, (_, i) => i + 1),
        submissions: Array.from({ length: 40 }, (_, i) => work(i + 1, i % 3 ? `${LONG_NAME}${i}` : 'ねこ', true)),
    },
    lesson: { members: [3], submissions: [], hasLesson: true },
};
const lesson = {
    courseId: 'kyou-kara-programmer', challengeIds: ['blocks-l1-key-sound'], requiredChallengeIds: [],
    completion: { type: 'all' }, submitWork: false, scoring: null,
};
const classrooms = Object.keys(cases).map((id) => ({
    ...base, classroomId: id, assignmentName: ASSIGNMENT, hasLesson: !!cases[id].hasLesson,
}));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height } });
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => check('page error', false, e.message));
await page.route(/\/\/[^/]*classroom\.api\.smalruby\.app\//, (r) => {
    const path = new URL(r.request().url()).pathname;
    const one = path.match(/\/classrooms\/([a-z]+)(?:\/([a-z-]+))?$/);
    const data = one && cases[one[1]];
    if (path.endsWith('/notifications')) return r.fulfill({ json: { notifications: [], unreadCount: 0 } });
    if (path.endsWith('/classroom-groups/migrate')) return r.fulfill({ json: { migrated: 0 } });
    if (path.endsWith('/classroom-groups')) {
        const group = { groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 40, status: 'active' };
        return r.fulfill({ json: { groups: [{ ...group, schemaVersion: 2, topics: [], coTeacherEmails: [] }] } });
    }
    if (path.endsWith('/classrooms')) return r.fulfill({ json: { classrooms } });
    if (!data) return r.abort();
    const lastActiveAt = new Date().toISOString();
    const members = data.members.map((n) => ({ memberId: seatId(n), displayName: '', lastActiveAt, submittedAt: '2026-12-29T03:29:00.000Z' }));
    const answers = {
        undefined: classrooms.find((c) => c.classroomId === one[1]),
        members: { members },
        submissions: { submissions: data.submissions },
        'kick-requests': { requests: [] },
        assignment: { assignment: { pages: [{ text: 'x' }], ...(data.hasLesson && { lesson }) }, pages: [], starterUrl: null },
        'lesson-progress': { lesson, progress: [] },
    };
    return answers[one[2]] ? r.fulfill({ json: answers[one[2]] }) : r.abort();
});

const shoot = async (name, doc) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: resolve(SHOT_DIR, `work-list-${LOCALE}-${width}-${name}.png`) });
    if (DOCS_SHOTS && doc) await page.screenshot({ path: resolve(DOCS_DIR, doc) });
};
await page.goto(`${BASE}/?no_beforeunload=1&locale=${LOCALE}&devlogin=stub-token`, { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector(tid('settings-menu'));
await page.waitForTimeout(1500);
await page.click(tid('settings-menu'));
await page.click(tid('settings-classroom-management'));
await page.click(tid('classroom-class-open-g1'));
const open = async (id) => {
    await page.click(tid('classroom-board-tab-classwork'));
    const opener = page.locator(tid(`classroom-board-open-${id}`));
    if (!(await opener.isVisible())) await page.click(tid(`classroom-board-row-toggle-${id}`));
    await opener.click();
    await page.waitForSelector(tid('classroom-members-grid'));
};
const close = () => page.locator(`${tid('classroom-close-row')} button`).first().click();
const list = page.locator(tid('classroom-work-list'));
const readRows = () =>
    page.$$eval('[data-testid^="classroom-work-list-seat-"]', (els) =>
        els.map((el) => [el.dataset.memberId, el.querySelector('[data-testid="classroom-work-list-name"]').textContent].join(' ')),
    );
// 右の列とページがスクロールしないか（一覧の行の枠だけは、件数で長くなるので例外・R6）
const measure = () =>
    page.evaluate(() => {
        const rows = document.querySelector('[data-testid="classroom-work-list-rows"]');
        const pane = document.querySelector('[data-testid="classroom-work-list"]').parentElement;
        const hint = document.querySelector('[data-testid="classroom-work-list-hint"]').getBoundingClientRect();
        const size = (el) => `${el.scrollHeight}/${el.clientHeight}`;
        return {
            rows: size(rows), pane: size(pane), page: size(document.scrollingElement), hint: Math.round(hint.bottom),
            fits: pane.scrollHeight <= pane.clientHeight && hint.bottom <= innerHeight,
            scrolls: rows.scrollHeight > rows.clientHeight,
            wide: rows.scrollWidth <= rows.clientWidth,
        };
    });

// --- いろいろな提出 ---
await open('mixed');
await list.waitFor();
const names = await readRows();
check('番号の順に、名前か「名前はそのまま」が出る', JSON.stringify(names) === JSON.stringify([
    'seat-03 おじいちゃん世代のための、ゆっくりチャット', `seat-05 ${NO_NAME}`, 'seat-07 だまされたくない人のためのチャット',
    'seat-09 転校生が、話しかけやすくなるチャット', `seat-12 ${NO_NAME}`, 'seat-13 印の無い古い提出の名前', `seat-14 ${LONG_NAME}`,
]), names.join(' / '));
check('見出しに件数が出る', (await page.locator(tid('classroom-work-list-title')).textContent()).includes('7'));
let m = await measure();
check('右の列とページはスクロールしない', m.fits && m.wide, JSON.stringify(m));
await shoot('mixed', '0419-teacher-members-work-list.png');

// --- 開く・戻る ---
await page.click(tid('classroom-work-list-seat-03'));
const back = page.locator(tid('classroom-member-detail-back'));
await back.waitFor();
const opened = await page.evaluate(() => {
    const at = (id) => document.querySelector(`[data-testid="${id}"]`);
    const name = at('classroom-member-detail-project-name');
    const box = (el) => el.getBoundingClientRect();
    return {
        text: name.textContent, size: getComputedStyle(name).fontSize,
        above: box(name).bottom <= box(at('classroom-member-detail-thumbnail')).top,
        header: Math.round(box(at('classroom-member-detail-seat').parentElement).height),
        button: Math.round(box(at('classroom-member-detail-return')).bottom),
        focus: document.activeElement.dataset.testid,
    };
});
check('名前が、画像の上に見出しの大きさで出る', opened.above && parseFloat(opened.size) >= 16, JSON.stringify(opened));
check('［返却する］が見える', opened.button <= height, `${opened.button}px`);
check('フォーカスは［◀ 一覧］', opened.focus === 'classroom-member-detail-back');
await shoot('opened', '0420-teacher-member-work-name.png');
await back.click();
check('［◀ 一覧］で、同じ行に戻る',
    (await page.evaluate(() => document.activeElement.dataset.testid)) === 'classroom-work-list-seat-03');
await page.click(tid('classroom-member-seat-14'));
await page.hover(tid('classroom-member-detail-project-name'));
check('長い名前の全体が、ホバーで出る', (await page.locator(tid('truncated-text-tooltip')).textContent()) === LONG_NAME);
await shoot('long');
await page.mouse.move(1, 1);
await close();

// --- 0 件・40 件・作品を出さない課題 ---
await open('none');
await list.waitFor();
check('0 件なら、まだ無いと出る', await page.locator(tid('classroom-work-list-empty')).isVisible());
await shoot('none');
await close();
await open('full');
await page.locator(tid('classroom-work-list-seat-40')).waitFor();
m = await measure();
check('40 件でも、一覧の行だけがスクロールする', m.fits && m.scrolls && m.wide, JSON.stringify(m));
await shoot('full');
await page.click(tid('classroom-work-list-seat-40'));
check('いちばん下の行を開いても、見出しから見える',
    (await page.locator(tid('classroom-member-detail-seat')).boundingBox()).y >= 0 && (await back.isVisible()));
await back.click();
const last = await page.locator(tid('classroom-work-list-seat-40')).boundingBox();
check('戻ると、同じ行が見える', last.y > 0 && last.y + last.height <= height, JSON.stringify(last));
await close();
await open('lesson');
await page.waitForTimeout(500);
check('作品を出さない課題では、一覧を出さない', (await list.count()) === 0);
await shoot('lesson');

await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
