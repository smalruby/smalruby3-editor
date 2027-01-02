// レッスン表の、高校の「情報」の知らせ（EPIC #5970 の S5・A3・A5・A10〜A12）を確かめる。
//   - 出る: 「チャット」「センサー」の最初・途中・全部終えたあと。開いた直後に、スクロールしなくても見える。
//   - 出ない: まだ始めていない・ほかのコースだけ・Ruby と日本語の一覧・英語の表示・スマホの大きさ。
//   - 探しているあいだは、ジャンルの段と一緒に消えて戻る。同じタブで記録が変われば、その場で出る。
//   - ジャンルの段とほかのものの場所・大きさが、知らせの無い版と同じ。BEFORE=<その版の URL> と比べる
//     （無ければ、同じ版で知らせを消したときと比べる）。
//     BEFORE のプレビューは、その PR がマージされると消える（開けないと、エディタを待つ所で時間切れになる）。
//   - 押すと新しいタブで案内が開き、元のタブの表の位置と作品は変わらない。
// 3 つの部分（出る条件・日本語の場所・にほんごの場所）を、別々の画面で同時に進める（画面は 3 枚まで）。
// クラスの課題だけのレッスン表は、単体テスト（lessons-library.test.jsx）で確かめる。
//
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-lessons-high-school.mjs
//   DOCS_SHOTS=1 を付けると docs/lessons/screenshots も撮る
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.BASE || 'http://localhost:8601').replace(/\/$/, '');
const BEFORE = (process.env.BEFORE || '').replace(/\/$/, '');
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = process.env.SHOT_DIR || resolve(REPO_ROOT, 'tmp');
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
    results.push(ok);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const tid = (id) => `[data-testid="${id}"]`;
const NOTICE = tid('high-school-joho-notice');
const NAV = tid('lessons-library-category-nav');
const CONTENT = tid('lessons-library-content');

const COURSES = ['chat-wo-tsukurou', 'jidou-sensor-motor'];
const recordOf = (ids, courseId) => ({
    version: 1,
    challenges: Object.fromEntries(
        ids.map((id) => [id, { completedAt: '2026-12-01T00:00:00.000Z', courseId, lessonId: 'x' }]),
    ),
});

const browser = await chromium.launch({ headless: process.env.HEADLESS !== '0' });

/** 1 枚の画面（localStorage は画面ごとに別）と、その操作。 */
const makeScreen = async () => {
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP' });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    const writeRecord = (progress) =>
        page.evaluate((value) => {
            if (value) localStorage.setItem('smalruby:lessonProgress', JSON.stringify(value));
            else localStorage.removeItem('smalruby:lessonProgress');
        }, progress);

    const openEditor = async (base, { locale = 'ja', progress = null, query = '' } = {}) => {
        // 記録は、エディタを開く前に、同じ置き場の軽いページで書く
        await page.goto(`${base}/guide/high-school-joho/`, { waitUntil: 'domcontentloaded' });
        await writeRecord(progress);
        await page.goto(`${base}/?no_beforeunload=1&class_hours=off&locale=${locale}${query}`, {
            waitUntil: 'domcontentloaded',
        });
        await page.locator('[class*="gui_editor-wrapper"], [class*="mobile"]').first().waitFor();
    };
    const openSheet = async () => {
        await page.locator(tid('menu-bar-lessons')).click();
        await page.locator(tid('lessons-library')).waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
    };
    const closeSheet = async () => {
        await page.goBack();
        await page.locator(tid('lessons-library')).waitFor({ state: 'detached' });
    };
    /** 知らせが、画面の中で、何にも隠れずに見えているか。 */
    const shown = () =>
        page.evaluate((selector) => {
            const el = document.querySelector(selector);
            if (!el || getComputedStyle(el).visibility !== 'visible') return false;
            const r = el.getBoundingClientRect();
            const inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
            return inside && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }, NOTICE);
    /** 知らせのほかの、data-testid のある全部のものの場所と大きさ。 */
    const rects = () =>
        page.evaluate((selector) => {
            const sheet = document.querySelector('[data-testid="lessons-library"]');
            return [...sheet.querySelectorAll('[data-testid]')]
                .filter((el) => !el.closest(selector))
                .map((el) => {
                    // ジャンルの段は、リンクの場所で比べる（包む要素の作りは前と違う）
                    if (el.dataset.testid === 'lessons-library-category-nav') return null;
                    const r = el.getBoundingClientRect();
                    return [el.dataset.testid, r.left, r.top, r.width, r.height]
                        .map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))
                        .join(' ');
                })
                .filter(Boolean);
        }, NOTICE);
    const row = () =>
        page.evaluate(
            ([notice, nav, content]) => {
                const links = [...document.querySelectorAll(`${nav} button`)].map((el) => el.getBoundingClientRect());
                const el = document.querySelector(notice);
                const r = el && el.getBoundingClientRect();
                const lines = el ? new Set([...el.getClientRects()].map((x) => Math.round(x.top))).size : 0;
                return {
                    gap: r ? Math.round(r.left - Math.max(...links.map((x) => x.right))) : null,
                    right: r ? Math.round(innerWidth - r.right) : null,
                    height: r ? Math.round(r.height) : null,
                    linkLines: new Set(links.map((x) => Math.round(x.top))).size,
                    rowBottom: document.querySelector(content).getBoundingClientRect().top,
                };
            },
            [NOTICE, NAV, CONTENT],
        );

    return { context, page, writeRecord, openEditor, openSheet, closeSheet, shown, rects, row };
};

const first = await makeScreen();
const ids = await (async () => {
    const { page, openEditor, openSheet, shown } = first;
    // 記録は、チャレンジの id をその版の定義から読む（レッスン表に出ているカードから集める）
    await openEditor(BASE);
    await openSheet();
    check('A11 まだ 1 つもできていないと出ない', !(await shown()) && (await page.locator(NOTICE).count()) === 0);
    const found = await page.evaluate((courses) => {
        const found = {};
        for (const id of ['kyou-kara-programmer', ...courses]) {
            const course = document.querySelector(`[data-testid="lessons-library-course-${id}"]`);
            found[id] = [...course.querySelectorAll('[data-testid^="lessons-library-challenge-"]')]
                .map((el) => el.dataset.testid.replace('lessons-library-challenge-', ''))
                .filter((x) => /-l\d/.test(x));
        }
        return found;
    }, COURSES);
    console.log('チャレンジの数', Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.length])));
    return found;
})();
const chat = ids[COURSES[0]];
const half = recordOf(chat.slice(0, Math.ceil(chat.length / 2)), COURSES[0]);

const conditions = async () => {
    const { context, page, writeRecord, openEditor, openSheet, closeSheet, shown } = first;

    await openEditor(BASE, { progress: recordOf(ids['kyou-kara-programmer'], 'kyou-kara-programmer') });
    await openSheet();
    check('A11 「きょうからプログラマー」だけでは出ない', (await page.locator(NOTICE).count()) === 0);

    for (const courseId of COURSES) {
        const all = ids[courseId];
        for (const [when, done] of [
            ['最初（レッスン 0）', all.slice(0, 1)],
            ['途中', all.slice(0, Math.ceil(all.length / 2))],
            ['全部終えたあと', all],
        ]) {
            // 記録は増えるだけなので、コースごとに 1 回だけ読み込み、あとは表を開くときに読ませる
            if (done.length === 1) await openEditor(BASE, { progress: recordOf(done, courseId) });
            else await writeRecord(recordOf(done, courseId));
            await openSheet();
            check(`A10 ${courseId} ${when}: 開いた直後に見える`, await shown(), `${done.length} / ${all.length}`);
            await closeSheet();
            await openSheet();
            check(`A10 ${courseId} ${when}: 開き直しても見える`, await shown());
            await closeSheet();
        }
    }

    // ほかの一覧・探しているあいだ
    await openEditor(BASE, { progress: half });
    await openSheet();
    const color = await page.locator(NOTICE).evaluate((el) => getComputedStyle(el).color);
    check('色: 淡い地の上なので濃いほうの青（#2F6ABC）', color === 'rgb(47, 106, 188)', color);
    for (const language of ['ruby', 'dncl']) {
        await page.locator(tid(`lessons-library-tab-${language}`)).click();
        check(`A11 ${language} の一覧では出ない`, (await page.locator(NOTICE).count()) === 0);
    }
    await page.locator(tid('lessons-library-tab-blocks')).click();
    check('ブロックへ戻ると出る', await shown());
    const input = page.locator(`${tid('lessons-library-search')} input`);
    await input.fill('メッシュでメッセージ');
    check(
        'D2 ジャンルの段が消えたら一緒に消える',
        (await page.locator(NAV).count()) === 0 && (await page.locator(NOTICE).count()) === 0,
    );
    await input.fill('');
    await page.waitForTimeout(400);
    check('D2 探すのをやめると戻る', await shown());

    // 英語の表示
    await openEditor(BASE, { locale: 'en', progress: half });
    await openSheet();
    check('D21 英語の表示では出ない', (await page.locator(NOTICE).count()) === 0);

    // 途中のレッスンから開いて、押す
    await page.setViewportSize({ width: 1300, height: 650 });
    const current = chat[Math.ceil(chat.length / 2)];
    await openEditor(BASE, { progress: half, query: `&lesson=${current}` });
    await page.waitForTimeout(3000);
    if (!(await page.locator(tid('lessons-library')).count())) await openSheet();
    await page.locator(CONTENT).evaluate((el) => {
        el.scrollTop += 120;
    });
    await page.waitForTimeout(300);
    const state = () =>
        page.evaluate(
            (content) => ({
                scrollTop: document.querySelector(content).scrollTop,
                url: location.href,
                open: document.querySelectorAll('[aria-expanded="true"]').length,
                progress: localStorage.getItem('smalruby:lessonProgress'),
            }),
            CONTENT,
        );
    const before = await state();
    const [guide] = await Promise.all([context.waitForEvent('page'), page.locator(NOTICE).click()]);
    await guide.waitForLoadState('domcontentloaded');
    check(
        'A5 案内が新しいタブで開く',
        new URL(guide.url()).pathname.endsWith('/guide/high-school-joho/') &&
            new URL(guide.url()).search === '?from=lessons',
        `${guide.url()} ${await guide.title()}`,
    );
    await guide.close();
    check(
        'D14 元のタブの表の位置・開き方・記録は変わらない',
        JSON.stringify(await state()) === JSON.stringify(before),
        JSON.stringify(before).slice(0, 160),
    );

    if (process.env.DOCS_SHOTS === '1') {
        await page.setViewportSize({ width: 1300, height: 600 });
        await openEditor(BASE, { progress: half });
        await openSheet();
        await page.mouse.move(650, 590);
        await page.screenshot({
            path: resolve(REPO_ROOT, 'docs/lessons/screenshots/0316-lessons-library-high-school-1300x600.png'),
        });
    }
};

// 場所: 知らせの無い版と比べる
const SIZES = [
    [1300, 600],
    [1300, 650],
    [1024, 600],
    [1023, 700],
    [900, 700],
    [820, 700],
    [760, 700],
    [744, 700],
    [744, 1024],
    [743, 430],
    [667, 320],
    // 文字を大きくしたとき（ルートの文字の大きさ %）
    [1024, 600, 150],
    [1024, 600, 200],
    [1024, 600, 300],
];
const places = async (locale) => {
    const { context, page, openEditor, openSheet, shown, rects, row } = await makeScreen();
    const measured = {};
    for (const [version, base] of [
        ['before', BEFORE || BASE],
        ['after', BASE],
    ]) {
        await page.setViewportSize({ width: 1300, height: 600 });
        await openEditor(base, { locale, progress: half });
        await openSheet();
        for (const [width, height, percent = 100] of SIZES) {
            const size = `${width}x${height}${percent === 100 ? '' : `-${percent}%`}`;
            await page.setViewportSize({ width, height });
            await page.evaluate((p) => {
                document.documentElement.style.fontSize = `${p}%`;
            }, percent);
            await page.waitForTimeout(500);
            // 幅を変えるとスクロールの位置がずれるので、いちばん上にそろえて比べる
            await page.locator(CONTENT).evaluate((el) => {
                el.scrollTop = 0;
            });
            await page.waitForTimeout(200);
            if (version === 'before' && !BEFORE) {
                await page.addStyleTag({ content: `.no-notice ${NOTICE} { display: none; }` });
                await page.evaluate(() => document.documentElement.classList.add('no-notice'));
            }
            measured[`${version} ${size}`] = { rects: await rects(), row: await row(), shown: await shown() };
            if (version === 'after')
                await page.screenshot({ path: `${SHOT_DIR}/lessons-high-school-${locale}-${size}.png` });
        }
    }
    for (const [width, height, percent = 100] of SIZES) {
        const size = `${width}x${height}${percent === 100 ? '' : `-${percent}%`}`;
        const a = measured[`before ${size}`];
        const b = measured[`after ${size}`];
        const moved = b.rects.filter((r, i) => r !== a.rects[i]);
        check(
            `A12 ${locale} ${size}: ほかのものの場所と大きさが前と同じ`,
            moved.length === 0 && a.rects.length === b.rects.length && a.row.rowBottom === b.row.rowBottom,
            `${b.rects.length} 個・段の下 ${a.row.rowBottom} → ${b.row.rowBottom}${moved.length ? `・違い ${moved.slice(0, 3)} / ${a.rects.length}` : ''}`,
        );
        const phone = width <= 743 || (width <= 950 && height <= 500);
        if (phone) check(`D1 ${locale} ${size}: スマホの大きさでは出ない`, !b.shown);
        else {
            if (width >= 1024 && percent === 100) check(`D1 D23 ${locale} ${size}: 必ず出る`, b.shown);
            check(
                `A12 ${locale} ${size}: 出ていれば 1 行で、ジャンルに重ならない`,
                !b.shown || (b.row.height < (24 * percent) / 100 && b.row.gap >= 12),
                `${b.shown ? '出る' : '出ない'} ${JSON.stringify(b.row)}`,
            );
        }
    }
    await context.close();
};

await Promise.all([conditions(), places('ja'), places('ja-Hira')]);
await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`${results.length - failed} / ${results.length} PASS`);
process.exit(failed ? 1 : 0);
