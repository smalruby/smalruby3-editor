// ［授業］の「左に一覧・右に選んだ課題」（#6002）を、API を page.route でまねて確かめる（ログインも stg も要らない）。
//
// 測るもの: 1300×600 で見える行の数・題の見える文字数・主ボタンの下端・スクロールする枠・［授業］を開いたときの通信の回数・
// 遅い答え・失敗・別の端末で消した課題・幅の変化・キーボード。1024×600・1920×1080・667×320 でも収まりを見る。
//
//   node verify-classroom-board-list-detail.mjs             # ja と en を並べて流す
//   LOCALES=en node verify-classroom-board-list-detail.mjs
//   ONLY=unit LOCALES=ja,en,ja-Hira node verify-classroom-board-list-detail.mjs   # 標準課題 8 件の行だけ（#6046）
//   ONLY=unit STATES='^now' node verify-classroom-board-list-detail.mjs   # その中の場面を絞る（正規表現）。分けて流せる
//   BASE=http://localhost:8621 node verify-classroom-board-list-detail.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8601';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
const LOCALES = (process.env.LOCALES || 'ja,en').split(',');
mkdirSync(SHOT_DIR, { recursive: true });

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const TOPIC = '情報の技術 双方向性のあるコンテンツ';
const assignment = (n, over) => ({
    classroomId: `c${n}`,
    className: '技術',
    assignmentName: `課題${n}`,
    joinCode: `abc23${String.fromCharCode(97 + n)}`,
    studentCount: 30,
    googleClassroomCourseId: null,
    coTeacherEmails: [],
    groupId: 'g1',
    topic: TOPIC,
    hasAssignment: true,
    status: 'active',
    role: 'owner',
    createdAt: iso(now - 40 * DAY),
    expiresAt: iso(now + 80 * DAY),
    unreturnedCount: 0,
    ...over,
});
const LONG_NAME = 'ねこを動かしてステージの端まで歩いて戻るアニメーションを作ろう';
const STATES = new RegExp(process.env.STATES || '.');
// 見出しは 1 つ。c1 が今日の課題。
const makeClassrooms = () => [
    assignment(1, { assignmentName: LONG_NAME, sortDate: iso(now), unreturnedCount: 3 }),
    assignment(2, { assignmentName: LONG_NAME, sortDate: iso(now - 7 * DAY), unreturnedCount: 12 }),
    assignment(3, { assignmentName: LONG_NAME, sortDate: iso(now - 14 * DAY), expiresAt: iso(now + 5 * DAY), unreturnedCount: 2 }),
    assignment(4, { assignmentName: 'チャットアプリ', sortDate: iso(now - 21 * DAY), unreturnedCount: 1 }),
    assignment(5, { assignmentName: LONG_NAME, sortDate: iso(now - 28 * DAY), hasLesson: true, recommendedForSharing: true }),
    assignment(6, { assignmentName: LONG_NAME, sortDate: iso(now - 30 * DAY), expiresAt: iso(now - DAY) }),
    assignment(7, { assignmentName: 'ふりかえり', sortDate: iso(now - 33 * DAY), unreturnedCount: undefined }),
    assignment(8, { assignmentName: '次の課題', sortDate: iso(now + 7 * DAY) }),
];
const members = Array.from({ length: 24 }, (_, i) => ({ memberId: `seat-${String(i + 1).padStart(2, '0')}`, joinedAt: iso(now) }));
const submissions = members
    .slice(0, 12)
    .map((m, i) => ({ submissionId: `s${i}`, memberId: m.memberId, status: 'submitted', submittedAt: iso(now) }));
const tid = (id) => `[data-testid="${id}"]`;

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const failures = [];

const run = async (locale) => {
    const log = [];
    const record = (name, ok, detail = '') => {
        log.push(`${ok ? 'PASS' : 'FAIL'} [${locale}] ${name} ${detail}`);
        if (!ok) failures.push(`[${locale}] ${name}`);
    };
    // HeadlessChrome の UA は、react-modal が Safari と見分けて Tab を自前で動かす。ja はふつうの Chrome の UA、
    // en はそのままにして、両方の動き（右の題から Tab で右のボタンへ進む）を確かめる。
    const userAgent = (await (await browser.newContext()).newPage().then(async (probe) => {
        const ua = await probe.evaluate(() => navigator.userAgent);
        await probe.context().close();
        return ua;
    })).replace('HeadlessChrome', locale === 'en' ? 'HeadlessChrome' : 'Chrome');
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', userAgent });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => record('no page error', false, e.message));
    let classrooms = makeClassrooms();
    const requests = [];
    // 課題ごとの答え方: { delay, status }。
    const answer = {};
    await page.route((url) => /classroom/.test(url.host), async (route) => {
        const url = new URL(route.request().url());
        requests.push(`${route.request().method()} ${url.pathname}`);
        const path = url.pathname;
        const one = path.match(/\/classrooms\/(c\d+)(\/\w+)?$/);
        const json = (body, status = 200) => route.fulfill({ json: body, status }).catch(() => {});
        if (path.endsWith('/notifications')) return json({ notifications: [], unreadCount: 0 });
        if (/kick-requests/.test(path)) return json({ requests: [] });
        if (path.endsWith('/presence')) {
            return json({ seats: [{ seatNumber: 1, classroomId: 'c4', lastActiveAt: iso(now) }, { seatNumber: 2, classroomId: 'c1', lastActiveAt: iso(now) }] });
        }
        if (path.endsWith('/migrate')) return json({ migrated: 0 });
        if (path.endsWith('/classroom-groups')) {
            return json({ groups: [{ groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 30, status: 'active', schemaVersion: 2, topics: [TOPIC] }] });
        }
        if (path.endsWith('/classrooms')) return json({ classrooms });
        if (!one) return json({});
        const how = answer[one[1]] || {};
        if (how.delay) await new Promise((done) => setTimeout(done, how.delay));
        if (how.status) return json({ error: 'x' }, how.status);
        if (one[2] === '/members') return json({ members: members.slice(0, how.joined || 24) });
        if (one[2] === '/submissions') return json({ submissions });
        if (one[2] === '/assignment') return json({ assignment: { pages: [{ text: `${one[1]} の説明: ねこが 10 歩ずつ動くようにしよう。` }] } });
        return json(classrooms.find((c) => c.classroomId === one[1]) || {});
    });
    const shot = (name) => page.screenshot({ path: resolve(SHOT_DIR, `issue-6002-${name}-${locale}.png`) });
    const click = (id) => page.locator(tid(id)).click();
    const pane = () =>
        page.evaluate(() => {
            const q = (id) => document.querySelector(`[data-testid="${id}"]`);
            const pressed = [...document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"][aria-pressed="true"]')];
            return {
                detail: document.querySelector('[data-testid="classroom-board-pane"] [data-testid^="classroom-board-row-detail-"]')?.dataset.testid.split('-').pop(),
                pressed: pressed.map((e) => e.dataset.testid.split('-').pop()).join(),
                counts: document.querySelector('[data-testid="classroom-board-pane"] [data-testid^="classroom-board-row-counts-"]')?.textContent,
                failed: !!q('classroom-board-pane-failed'),
                focus: document.activeElement?.dataset?.testid,
            };
        });
    const isShown = (p, id) => p.detail === id && p.pressed === id;
    const waitCounts = (id, pattern) =>
        page.waitForFunction(
            ([sel, source]) => new RegExp(source).test(document.querySelector(sel)?.textContent || ''),
            [tid(`classroom-board-row-counts-${id}`), pattern],
        );
    const summaryReads = () => requests.filter((r) => /\/classrooms\/c\d+\/(members|submissions|assignment)$/.test(r));

    await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
    await page.waitForSelector(tid('classroom-teacher-menu-button'), { timeout: 60000 });
    await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
    await page.waitForTimeout(1500);
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForSelector(tid('classroom-teacher-menu-class-list'), { state: 'attached' });
    await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
    await click('classroom-class-open-g1');
    await page.waitForTimeout(800);

    // B10: ［授業］を開いたときの通信。
    requests.length = 0;
    await click('classroom-board-tab-classwork');
    await waitCounts('c1', '24/30');
    await page.waitForTimeout(700);
    record('opening［授業］reads the one on the right only', summaryReads().length === 3 && summaryReads().every((r) => r.includes('/c1/')), `${requests.length} requests: ${requests.join(', ')}`);
    let p = await pane();
    record("today's assignment is on the right", isShown(p, 'c1'), JSON.stringify(p));

    // 1300×600: 収まり・行の数・題の文字数・選んだ行の色。
    const fit = () =>
        page.evaluate(() => {
            const q = (id) => document.querySelector(`[data-testid="${id}"]`);
            const box = (el) => el?.getBoundingClientRect();
            const list = q('classroom-board-list');
            const frame = box(list);
            const rows = [...document.querySelectorAll('li[data-testid^="classroom-board-row-"]')];
            const se = document.scrollingElement;
            const board = q('classroom-board');
            const primary = document.querySelector('[data-testid="classroom-board-pane"] [data-testid^="classroom-board-open-c"]');
            const nameOf = (li) => {
                const name = li.querySelector('[data-testid^="classroom-board-name-"]');
                const style = getComputedStyle(name);
                const g = document.createElement('canvas').getContext('2d');
                g.font = style.font;
                return Math.floor(name.getBoundingClientRect().width / g.measureText('あ').width * 10) / 10;
            };
            return {
                visible: rows.filter((r) => box(r).top >= frame.top - 1 && box(r).bottom <= frame.bottom + 1).length,
                rows: rows.length,
                heights: rows.map((r) => Math.round(box(r).height)),
                names: Object.fromEntries(rows.map((r) => [r.dataset.testid.split('-').pop(), nameOf(r)])),
                overflow: rows.filter((r) => r.scrollWidth > r.clientWidth + 1).map((r) => r.dataset.testid),
                tags: Object.fromEntries(rows.map((r) => {
                    const el = r.querySelector('[data-testid^="classroom-board-row-tags-"]');
                    const tag = el?.firstElementChild;
                    return [r.dataset.testid.split('-').pop(), el ? (box(tag).top < box(el).bottom - 1 ? 'tag' : '…') : '-'];
                })),
                create: Math.round(box(q('classroom-board-create-menu')).bottom),
                open: primary && Math.round(box(primary).bottom),
                legend: q('classroom-board-legend') && Math.round(box(q('classroom-board-legend')).bottom),
                list: `${list.scrollHeight}/${list.clientHeight}`,
                board: `${board.scrollHeight}/${board.clientHeight}`,
                boardOk: board.scrollHeight <= board.clientHeight,
                pageOk: se.scrollHeight <= se.clientHeight,
                vh: window.innerHeight,
            };
        });
    let f = await fit();
    record('1300x600: fits, 6 rows or more in sight', f.visible >= 6 && f.create <= 600 && f.open <= 600 && f.legend <= 600 && f.boardOk && f.pageOk && !f.overflow.length, JSON.stringify(f));
    record('titles keep 8 characters', Object.entries(f.names).every(([id, n]) => n >= 8 || ['c4', 'c7', 'c8'].includes(id)), JSON.stringify(f.names));
    const bg = (id) => page.$eval(tid(`classroom-board-row-toggle-${id}`), (el) => `${getComputedStyle(el).backgroundColor} ${getComputedStyle(el).borderTopColor}`);
    await page.locator(tid('classroom-board-row-toggle-c2')).hover();
    const colors = { chosen: await bg('c1'), hover: await bg('c2'), plain: await bg('c4') };
    record('the chosen row differs from a plain and a hovered one', new Set(Object.values(colors)).size === 3 && colors.chosen.split(')')[0] !== colors.hover.split(')')[0], JSON.stringify(colors));
    await page.mouse.move(5, 300);
    await shot('1300x600');

    // 別の行を続けて押す。遅れた答えは右に混ざらない。
    answer.c2 = { delay: 1500, joined: 7 };
    await click('classroom-board-row-toggle-c2');
    p = await pane();
    record('slow: the title comes before the counts', isShown(p, 'c2') && !/\d/.test(p.counts), JSON.stringify(p));
    await shot('slow');
    await click('classroom-board-row-toggle-c4');
    await waitCounts('c4', '24/30');
    await page.waitForTimeout(1700);
    p = await pane();
    record('a late answer does not change the right', isShown(p, 'c4') && /24\/30/.test(p.counts), JSON.stringify(p));
    answer.c2 = {};

    // もう一度押す: 通信は 1 回・フォーカスは見出しへ・失敗しても前の数。
    answer.c4 = { delay: 400 };
    requests.length = 0;
    await click('classroom-board-row-toggle-c4');
    await click('classroom-board-row-toggle-c4');
    await page.waitForTimeout(900);
    p = await pane();
    record('the same row twice: read once, the focus on the heading', summaryReads().length === 3 && p.focus === 'classroom-board-pane-title', `${summaryReads().length} requests focus=${p.focus}`);
    answer.c4 = { status: 404 };
    await click('classroom-board-row-toggle-c4');
    await page.waitForSelector(tid('classroom-board-pane-failed'));
    p = await pane();
    record('a failed read keeps the counts and says so', /24\/30/.test(p.counts) && p.failed, JSON.stringify(p));
    await shot('failed');
    answer.c4 = {};

    // ほかの画面から戻る。
    await click('classroom-board-open-c4');
    await page.waitForSelector(tid('classroom-phase-teacher-detail'));
    await click('classroom-close-row-close');
    await page.waitForSelector(tid('classroom-board-pane'));
    record('back from the assignment', isShown(await pane(), 'c4'));
    for (const tab of ['stream', 'now', 'grading']) {
        await click(`classroom-board-tab-${tab}`);
        await page.waitForTimeout(400);
        await click('classroom-board-tab-classwork');
        await page.waitForSelector(tid('classroom-board-pane'));
        p = await pane();
        record(`back from ${tab}`, isShown(p, 'c4'), JSON.stringify(p));
    }
    await click('classroom-board-row-fullscreen-c4');
    await page.waitForSelector(tid('classroom-projection'));
    await click('classroom-projection-close');
    await page.waitForSelector(tid('classroom-board-pane'));
    record('back from the full screen', isShown(await pane(), 'c4'));
    await click('classroom-board-edit-description-c4');
    await page.waitForSelector(tid('classroom-description-editor'));
    record('［説明を直す］opens the description', true);
    await click('classroom-close-row-close');
    await page.waitForSelector(tid('classroom-board-pane'));
    await click('classroom-board-open-grading-c4');
    await page.waitForSelector(tid('classroom-phase-teacher-evaluation'));
    await page.waitForTimeout(600);
    await shot('grading');
    record('［採点］opens the grading screen', true, (await page.textContent(tid('classroom-teacher-header'))).slice(0, 80));
    await click('classroom-board-tab-classwork');
    await page.waitForSelector(tid('classroom-board-pane'));

    // ⋮・これからの課題・＋作成 はいままでどおり。
    await click('classroom-board-row-menu-c4');
    record('the row menu opens', await page.locator(tid('classroom-board-topic-c4')).isVisible());
    const menu = await page.$eval(tid('classroom-board-topic-c4'), (el) => el.getBoundingClientRect().right <= innerWidth);
    record('the row menu is inside the window', menu);
    await page.keyboard.press('Escape');

    // キーボードだけ。
    await page.focus(tid('classroom-board-row-toggle-c3'));
    await page.keyboard.press('Enter');
    await waitCounts('c3', '24/30');
    p = await pane();
    record('keyboard: Enter on a row', isShown(p, 'c3') && p.focus === 'classroom-board-row-toggle-c3', JSON.stringify(p));
    await shot('urgent');
    await page.keyboard.press('Enter');
    p = await pane();
    await page.keyboard.press('Tab');
    const next = await page.evaluate(() => document.activeElement?.dataset?.testid);
    record('keyboard: Enter again goes to the right, Tab to its buttons', p.focus === 'classroom-board-pane-title' && next === 'classroom-board-row-fullscreen-c3', `${p.focus} -> ${next}`);

    // ほかの大きさ。
    for (const [width, height] of [[1024, 600], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(300);
        f = await fit();
        record(`${width}x${height}: fits`, f.create <= height && f.open <= height && f.boardOk && f.pageOk && !f.overflow.length, JSON.stringify(f));
        await shot(`${width}x${height}`);
    }
    // 1 列の幅: 右にあった課題の行が開いている。広げると右に戻る。
    for (const [width, height] of [[1000, 600], [667, 320]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        const narrow = await page.evaluate(() => ({
            pane: !!document.querySelector('[data-testid="classroom-board-pane"]'),
            open: [...document.querySelectorAll('[data-testid^="classroom-board-row-toggle-"][aria-expanded="true"]')].map((e) => e.dataset.testid.split('-').pop()).join(),
            wide: document.scrollingElement.scrollWidth <= innerWidth,
        }));
        record(`${width}x${height}: its row is open`, !narrow.pane && narrow.open === 'c3' && narrow.wide, JSON.stringify(narrow));
        await shot(`${width}x${height}`);
    }
    await page.setViewportSize({ width: 1300, height: 600 });
    await page.waitForSelector(tid('classroom-board-pane'));
    record('widened: back on the right', isShown(await pane(), 'c3'));

    // 別の端末で消した課題: 一覧を読み直すと、次の課題が右に出る。
    classrooms = classrooms.filter((c) => c.classroomId !== 'c3');
    answer.c3 = { status: 404 };
    await click('classroom-board-row-toggle-c3');
    await page.waitForSelector(tid('classroom-board-pane-failed'));
    record('deleted on another device: says that it could not be read', true);
    await page.$eval(tid('classroom-teacher-back-to-editor'), (el) => el.click());
    await page.waitForTimeout(500);
    await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
    await page.waitForTimeout(300);
    await page.$eval(tid('classroom-teacher-menu-resume'), (el) => el.click());
    await page.waitForSelector(tid('classroom-board-pane'));
    await page.waitForTimeout(600);
    p = await pane();
    record('hidden and shown again: the same one', p.detail === 'c3' || p.detail === 'c1', JSON.stringify(p));
    // 一覧を読み直す（クラス一覧から入り直す）と、消えた課題は無く、自動で決めた課題が出る。
    await click('classroom-close-row-close').catch(() => {});

    // ログイン切れ。
    if (await page.$(tid('classroom-board-row-toggle-c2'))) {
        answer.c2 = { status: 401 };
        await click('classroom-board-row-toggle-c2');
        await page.waitForTimeout(1500);
        const band = await page.evaluate(() => document.querySelector('[data-testid="classroom-teacher-band"]')?.textContent || '');
        log.push(`INFO [${locale}] login expired: band=${band} ${JSON.stringify(await pane())}`);
        await shot('login-expired');
    }
    await ctx.close();
    return log;
};

// 標準課題の 8 時間ぶんは同じ日に作るので、保存期限も全部の行で同時に近づく（#6046）。どの状態でも行が伸びず、
// 6 行以上が見えること・「第 N 時」の位置がそろうこと・課題名が 8 文字残ることを、1300×600 で確かめる。
const UNIT = JSON.parse(readFileSync(resolve(REPO_ROOT, 'assignments/index.json'), 'utf8')).units.find((u) => u.name === 'chat');
const unitClassrooms = (over) =>
    UNIT.times.map((time, i) =>
        assignment(i + 1, {
            assignmentName: time.title,
            standardSource: { id: time.id, version: time.contentVersion },
            sortDate: iso(now - 7 * i * DAY),
            ...over,
        }),
    );
// 期限（無し・近い）× 授業日（日付・未定）× 印（無し・レッスン・共有おすすめ・両方）の 16 通り（#6058）と、切れた一覧。
// 標準課題から作った直後は、授業日が「未定」（英語は Undecided で、日付より長い）。「共有おすすめ」も長い（英語は Sharing recommended）。
const NEAR = { expiresAt: iso(now + 3 * DAY) };
const EXPIRED = { expiresAt: iso(now - DAY) };
const UNDECIDED = { lessonDateUndecided: true };
const MARKS = {
    none: { unreturnedCount: 12 },
    lesson: { hasLesson: true },
    share: { recommendedForSharing: true, unreturnedCount: 12 },
    'lesson-share': { hasLesson: true, recommendedForSharing: true },
};
const UNIT_STATES = Object.fromEntries(
    [
        ['plain', {}],
        ['plain-undecided', UNDECIDED],
        ['near', NEAR],
        ['near-undecided', { ...NEAR, ...UNDECIDED }],
        ['expired', EXPIRED],
    ].flatMap(([state, over]) => Object.entries(MARKS).map(([marks, mark]) => [`${state}-${marks}`, { ...over, ...mark }])),
);
// 授業中: どの課題にも、いま開いている生徒がいる（3 人と 30 人の行が交互）。「いま N 人」は、どの行でも全文を見せる（#6157）。
// 今日の課題（c1。授業日が未定の一覧には無い）にも 3 人と 30 人の両方を出す。
Object.entries(MARKS).forEach(([marks, mark]) => {
    UNIT_STATES[`now-3-${marks}`] = { ...mark, now: [3, 30] };
    UNIT_STATES[`now-30-${marks}`] = { ...mark, now: [30, 3] };
    UNIT_STATES[`now-undecided-${marks}`] = { ...UNDECIDED, ...mark, now: [30, 3] };
});
// 右の題が、横の印に押されて縮まない（縮むと縦に伸び、下のボタンが画面の外へ出る）。
const measurePane = () => {
    const box = (id) => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();
    const buttons = [...document.querySelectorAll('[data-testid="classroom-board-pane"] button')];
    return {
        title: Math.round((box('classroom-board-pane-title').width / box('classroom-board-pane').width) * 100),
        // いつも見える下の段のボタン。中の［全作品ダウンロード］は、右の枠の中で送れる。
        bottom: Math.round(buttons.at(-1).getBoundingClientRect().bottom),
    };
};
const measureUnit = () => {
    const box = (el) => el.getBoundingClientRect();
    const frame = box(document.querySelector('[data-testid="classroom-board-list"]'));
    const g = document.createElement('canvas').getContext('2d');
    return [...document.querySelectorAll('li[data-testid^="classroom-board-row-"]')].map((li) => {
        const part = (name) => li.querySelector(`[data-testid^="classroom-board-${name}-"]`);
        const row = box(part('row-toggle'));
        // 見えている部分が丸ごと行の中にあるか。
        const whole = (el) => !!el && box(el).width > 0 && box(el).left >= row.left && box(el).right <= row.right + 0.5 && box(el).bottom <= row.bottom + 0.5;
        const name = part('name');
        g.font = getComputedStyle(name).font;
        const expiry = part('expiry-mark');
        // 期限が近い札の場所。切れた札は縮まないので、場所は無い。
        const slot = expiry?.dataset.expiry === 'near' ? expiry.parentElement : null;
        const shown = slot && box(expiry).top >= box(slot).bottom - 1 ? slot.firstElementChild : expiry;
        // 印と同じ段の数の札が、入らずに「…」だけになっているのに、「…」より広い。
        const tags = part('row-tags');
        const emptyTagTakesRoom =
            !!tags && !!part('share-suggested') && box(tags).top < box(part('share-suggested')).bottom && box(tags.firstElementChild).top >= box(tags).bottom - 1 && box(tags).width > 28;
        return {
            id: li.dataset.testid.split('-').pop(),
            inSight: box(li).top >= frame.top - 1 && box(li).bottom <= frame.bottom + 1,
            height: Math.round(row.height),
            name: Math.floor((box(name).width / g.measureText('あ').width) * 10) / 10,
            nameWhole: name.scrollWidth <= name.clientWidth,
            number: part('standard-mark') && [Math.round(box(part('standard-mark')).left - row.left), Math.round(box(part('standard-mark')).top - row.top)].join(),
            numberFirst: !!part('standard-mark') && box(part('standard-mark')).right <= box(name).left,
            current: whole(part('current-mark')),
            // 授業日まで、名前と同じ段にある。
            oneLine: box(part('row-date')).top < box(name).bottom,
            share: part('share-suggested') && {
                whole: whole(part('share-suggested')) && box(part('share-suggested')).width >= 24,
                title: part('share-suggested').title === part('share-suggested').textContent,
                width: Math.round(box(part('share-suggested')).width),
                cut: part('share-suggested').scrollWidth > part('share-suggested').clientWidth,
                // 入らない札（数の札の「…」・レッスンの行の「⚠ …」）が空きを取ったまま、印が縮んでいないか。
                needless: part('share-suggested').scrollWidth > part('share-suggested').clientWidth && (emptyTagTakesRoom || (!!(part('lesson-mark') || part('current-mark')) && !!part('standard-mark') && box(slot || name).top < box(name).bottom && !!slot && shown !== expiry && box(slot).width > 40)),
            },
            nowWhole: !!part('row-tag-now') && box(part('row-tag-now')).top < box(tags).bottom - 1 && box(part('row-tag-now')).right <= box(tags).right + 0.5 && whole(part('row-tag-now')),
            dateCut: part('row-date').scrollWidth > part('row-date').clientWidth,
            // 行の中の並び（印・名前・札・授業日）が重ならない。
            overlap: [...part('row-toggle').children].some((x, i, all) =>
                all.slice(i + 1).some((y) => {
                    const [p, q] = [box(x), box(y)];
                    return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5;
                }),
            ),
            pin: !!part('pin'),
            date: whole(part('row-date')) && Math.round(box(part('row-date')).top - row.top),
            dateRight: Math.round(row.right - box(part('row-date')).right),
            expiry: expiry && {
                kind: expiry.dataset.expiry,
                title: slot?.title,
                top: Math.round(box(shown).top - row.top),
                width: Math.round(box(shown).width),
                whole: whole(shown) && (!slot || Math.abs(box(part('row-date')).left - box(slot).right) <= 8) && (!slot || Math.abs(box(shown).right - box(slot).right) <= 1),
                // 近い期限の札は、入らなければ「⚠ …」。文字は全部見えるか、全部隠れるかのどちらか。
                text: shown === expiry ? 'text' : '…',
                // 2 段めに回ったのに「⚠ …」のままなら、空きがあるのに縮めている。
                needless: shown !== expiry && box(slot).top >= box(name).bottom - 1,
            },
        };
    });
};
const runUnit = async (locale) => {
    const log = [];
    const record = (name, ok, detail = '') => {
        log.push(`${ok ? 'PASS' : 'FAIL'} [${locale}] ${name} ${detail}`);
        if (!ok) failures.push(`[${locale}] ${name}`);
    };
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    let classrooms = [];
    let seats = [];
    await page.route((url) => /classroom/.test(url.host), (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (body) => route.fulfill({ json: body }).catch(() => {});
        if (path.endsWith('/notifications')) return json({ notifications: [], unreadCount: 0 });
        if (/kick-requests/.test(path)) return json({ requests: [] });
        if (path.endsWith('/presence')) return json({ seats });
        if (path.endsWith('/migrate')) return json({ migrated: 0 });
        if (path.endsWith('/classroom-groups')) {
            return json({ groups: [{ groupId: 'g1', name: '技術', year: 2026, section: '2年1組', studentCount: 30, status: 'active', schemaVersion: 2, topics: [TOPIC] }] });
        }
        if (path.endsWith('/classrooms')) return json({ classrooms });
        if (path.endsWith('/members')) return json({ members });
        if (path.endsWith('/submissions')) return json({ submissions });
        if (path.endsWith('/assignment')) return json({ assignment: { pages: [{ text: '課題' }] } });
        return json(classrooms.find((c) => path.endsWith(`/${c.classroomId}`)) || {});
    });
    const states = Object.entries(UNIT_STATES).filter(([name]) => STATES.test(name));
    // 絞りこみの書きまちがいで、何も確かめずに「all passed」にしない。
    if (!states.length) throw new Error(`no state matches STATES=${process.env.STATES}`);
    for (const [state, over] of states) {
        classrooms = unitClassrooms(over);
        seats = over.now ? classrooms.flatMap((c, i) => Array.from({ length: over.now[i % 2] }, (_, k) => ({ seatNumber: k + 1, classroomId: c.classroomId }))) : [];
        await page.goto(`${BASE}/?no_beforeunload=1&locale=${locale}&devlogin=stub-token`, { waitUntil: 'load' });
        await page.waitForSelector(tid('classroom-teacher-menu-button'), { timeout: 60000 });
        await page.addStyleTag({ content: '#webpack-dev-server-client-overlay { display: none !important; }' });
        await page.waitForTimeout(800);
        await page.$eval(tid('classroom-teacher-menu-button'), (el) => el.click());
        await page.waitForSelector(tid('classroom-teacher-menu-class-list'), { state: 'attached' });
        await page.$eval(tid('classroom-teacher-menu-class-list'), (el) => el.click());
        await page.locator(tid('classroom-class-open-g1')).click();
        await page.locator(tid('classroom-board-tab-classwork')).click();
        await page.waitForSelector(tid('classroom-board-standard-mark-c8'));
        await page.waitForTimeout(500);
        if (over.now) await page.waitForSelector(tid('classroom-board-row-tag-now-c8'), { state: 'attached' });
        for (const width of [1300, 1024]) {
            await page.setViewportSize({ width, height: 600 });
            await page.waitForTimeout(200);
            const rows = await page.evaluate(measureUnit);
            const inSight = rows.filter((r) => r.inSight).length;
            const name = `unit ${state} ${width}px`;
            const expired = state.startsWith('expired');
            // 「保存期限切れ」は縮めないので、入らない行は 2 段になる。全部の行が切れた一覧だけ、5 行までよい。
            record(`${name}: ${expired ? 5 : 6} rows or more in sight`, rows.length === 8 && inSight >= (expired ? 5 : 6) && rows.every((r) => r.height <= 58), `${inSight} rows, heights ${rows.map((r) => r.height).join()}`);
            record(`${name}: 「第 N 時」 in one place, before the name`, new Set(rows.map((r) => r.number)).size === 1 && rows.every((r) => r.numberFirst), rows.map((r) => r.number).join(' '));
            record(`${name}: names keep 8 characters`, rows.every((r) => r.name >= 8 || r.nameWhole), rows.map((r) => r.name).join());
            record(`${name}: 📌, the date and 「今日の課題」 stay`, rows.every((r) => r.pin && r.date !== false) && new Set(rows.map((r) => r.dateRight)).size === 1 && rows.filter((r) => r.current).length === (expired || over.lessonDateUndecided ? 0 : 1), rows.map((r) => `${r.date}/${r.dateRight}`).join(' '));
            record(`${name}: nothing overlaps`, rows.every((r) => !r.overlap), rows.map((r) => r.overlap).join());
            // 授業日は、英語の「Undecided」が印・札と並びきらない場面だけ縮む。
            record(`${name}: the lesson date is whole`, rows.every((r) => !r.dateCut) || (locale === 'en' && ['near-undecided-lesson-share', 'now-undecided-lesson', 'now-undecided-lesson-share'].includes(state)), rows.map((r) => r.dateCut).join());
            // 「第 N 時」・レッスンの印・「いま N 人」が並ぶ、今日の課題でない行だけは、「共有おすすめ」を出さない（右の題の横で読める）。
            const gone = (r) => !!over.now && !!over.hasLesson && !r.current;
            if (over.recommendedForSharing) {
                record(
                    `${name}: 「共有おすすめ」 stays, its whole text in the title and on the right`,
                    rows.every((r) => (gone(r) ? !r.share : r.share?.whole && r.share.title && !r.share.needless)) && !!(await page.$(tid('classroom-board-pane-share-suggested'))),
                    rows.map((r) => `${r.share?.cut ? '…' : ''}${r.share?.width}`).join(' '),
                );
            }
            if (over.now) {
                record(`${name}: 「いま N 人」 is whole`, rows.every((r) => r.nowWhole), rows.map((r) => r.nowWhole).join());
                record(`${name}: only 「今日の課題」 takes a second line`, rows.every((r) => r.oneLine || r.current), rows.map((r) => r.oneLine).join());
            }
            if (over.expiresAt) {
                const kind = expired ? 'expired' : 'near';
                record(
                    `${name}: the deadline is the one tag, not cut`,
                    rows.every((r) => r.expiry?.kind === kind && r.expiry.whole && !r.expiry.needless && (expired ? r.expiry.text === 'text' : !!r.expiry.title)) && !(await page.$('[data-testid^="classroom-board-row-tags-"]')),
                    rows.map((r) => `${r.expiry?.text}:${r.expiry?.width}@${r.expiry?.top}`).join(' '),
                );
            }
            await page.screenshot({ path: resolve(SHOT_DIR, `issue-6046-${state}-${width}-${locale}.png`) });
        }
        if (state === 'near-share') {
            // 印が 2 つ並ぶ右の題。ブラウザの文字サイズが「大」（20px）でも見る。
            for (const size of [16, 20]) {
                await page.addStyleTag({ content: `html { font-size: ${size}px !important; }` });
                for (const width of [1300, 1024]) {
                    await page.setViewportSize({ width, height: 600 });
                    await page.waitForTimeout(200);
                    const pane = await page.evaluate(measurePane);
                    record(`unit ${state} ${width}px, text ${size}px: the title on the right is not squeezed, the buttons stay in sight`, pane.title >= 45 && pane.bottom <= 600, JSON.stringify(pane));
                }
            }
        }
        await page.setViewportSize({ width: 1300, height: 600 });
    }
    await ctx.close();
    return log;
};

const ONLY = process.env.ONLY;
const jobs = LOCALES.flatMap((locale) => [
    ...(ONLY === 'unit' ? [] : [{ locale, start: run }]),
    ...(ONLY === 'rest' ? [] : [{ locale, start: runUnit }]),
]);
try {
    const logs = await Promise.allSettled(jobs.map(({ locale, start }) => start(locale)));
    logs.forEach((l, i) => {
        if (l.status === 'fulfilled') console.log(l.value.join('\n'));
        else {
            failures.push(jobs[i].locale);
            console.log(`FAIL [${jobs[i].locale}] ${l.reason.message}`);
        }
    });
} finally {
    await browser.close();
}
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
