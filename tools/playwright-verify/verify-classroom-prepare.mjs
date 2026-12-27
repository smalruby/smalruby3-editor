// 授業の準備（EPIC #5413）: Google Classroom のクラスを探して、まとめて取り込む流れを、stg の API と本物の画面で確かめる（1 分ほど）。
// 人間のログインは要らない（google-classroom-mock.mjs）。場面ごとに「クラスが 1 つも無い先生」から始め、作ったものは最後に片づける。
//   node verify-classroom-prepare.mjs                 # dev server（stg の API を見る）
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-prepare.mjs
//   ONLY=lost node verify-classroom-prepare.mjs       # 名前に lost を含む場面だけ
//   DOCS_SHOTS=1 node verify-classroom-prepare.mjs    # + docs/classroom/screenshots の画像
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。dev server の .env に GOOGLE_CLIENT_ID が無ければ、`GOOGLE_CLIENT_ID=mock npm start` で起動する
// （Google の許可の画面はモックなので、値は何でもよい）。日付は 2027-04-05 に固定する（モックのクラスの名前が 2027 年度のため）。
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const envText = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
const DEV_TOKEN = ((envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1] || '').trim().replace(/^"|"$/g, '');
if (!DEV_TOKEN) throw new Error('.env に DEV_BYPASS_TOKEN が要る');
const BASE = (process.env.BASE || 'http://localhost:8601/').replace(/\/?$/, '/');
const SHOTS = fileURLToPath(new URL(process.env.DOCS_SHOTS ? '../../docs/classroom/screenshots/' : '../../tmp/verify-classroom-prepare/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });
const tid = (id) => `[data-testid="${id}"]`;
const TILE = 'label[data-course-id]';
// stg の課題の一覧（GET /classrooms）は、確認用の先生では返事に 10〜14 秒かかる。短いと、遅いだけで FAIL になる。
const WAIT = 45000;
let failed = 0;
// 失敗の文には、送ったヘッダー（ログインの値）が入ることがある。値を伏せてから出す。
const hide = (error) => String((error && error.message) || error).split(DEV_TOKEN).join('***').split('\n')[0];
process.on('unhandledRejection', (error) => {
    console.log(`FAIL ${hide(error)}`);
    process.exit(1);
});

const browser = await chromium.launch({
    headless: process.env.HEADLESS !== 'false',
    channel: process.env.CHANNEL || undefined,
    // devcontainer では、モックの route.fetch もプロキシを通さないと stg に届かない。
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } } : {}),
});

/** 先生 1 人ぶんの画面。クラスの一覧まで進めて返す。 */
const openTeacher = async (name, scenario) => {
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    await context.clock.setFixedTime(new Date('2027-04-05T09:00:00+09:00'));
    const google = await installGoogleClassroomMock(context, { credential: DEV_TOKEN, scenario, onlyMyClasses: true });
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    const check = (what, ok, note = '') => {
        if (!ok) failed++;
        console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${what}${ok || note === '' ? '' : ` — ${String(note).slice(0, 300)}`}`);
    };
    const click = async (id) => {
        await page.waitForSelector(tid(id), { timeout: WAIT });
        await page.click(tid(id), { timeout: WAIT }); // 読み終わるまで押せないものは、押せるのを待つ
    };
    const see = (id) => page.waitForSelector(tid(id), { timeout: WAIT });
    const text = async (id) => (await page.locator(tid(id)).innerText()).replace(/\s+/g, ' ');
    const tiles = () => page.locator(TILE).count();
    const shot = (file) => page.screenshot({ path: `${SHOTS}${file}` });
    /** 決定のボタンが 600px の中にあり、ページも画面の本文もスクロールしないか（R6）。 */
    const fits = (id) =>
        page.evaluate((selector) => {
            const button = document.querySelector(selector);
            const screen = button.closest('[data-testid^="classroom-phase-"]');
            const boxes = [];
            for (let el = button.parentElement; el; el = el.parentElement) {
                if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') boxes.push(el.className);
            }
            const bottom = Math.round(button.getBoundingClientRect().bottom);
            return { ok: bottom <= 600 && boxes.length === 0, bottom, boxes, screen: [screen.scrollHeight, screen.clientHeight] };
        }, tid(id));
    /** この先生のクラスを、stg のサーバーから読む。 */
    let api = '';
    page.on('request', (r) => {
        const m = r.url().match(/^(.*)\/classroom-groups$/);
        if (m) api = m[1];
    });
    const saved = async () => {
        const response = await fetch(`${api}/classroom-groups`, { headers: { Authorization: `Bearer ${DEV_TOKEN}` } });
        return (await response.json()).groups.filter((g) => google.created.groups.has(g.groupId));
    };
    /** n 回目のクラスの作成で、通信を 1 回切る。before: 届く前 / reply: 届いてから返事だけ捨てる。 */
    const cutCreate = async (nth, how) => {
        let count = 0;
        await page.route(/\/classroom-groups$/, async (route) => {
            if (route.request().method() !== 'POST' || ++count !== nth) return route.fallback();
            if (how === 'reply') {
                const response = await route.fetch().catch(() => null);
                if (response && response.ok()) google.created.groups.add((await response.json()).groupId);
            }
            return route.abort();
        });
    };
    const openImport = async () => {
        await click('classroom-class-import-gc');
        const hint = page.locator(tid('classroom-auth-hint-ok'));
        const next = page.locator([TILE, tid('classroom-google-reconnect')].join(',')).first();
        await hint.or(next).first().waitFor({ timeout: WAIT });
        if (await hint.isVisible()) await hint.click();
        await next.waitFor({ timeout: WAIT });
    };
    const importAll = async () => {
        await click('classroom-google-select-all');
        await click('classroom-google-import-confirm');
    };
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja`, { waitUntil: 'domcontentloaded' });
    await click('settings-menu');
    await click('settings-classroom-management');
    await click('google-mock-signin');
    await see('classroom-class-import-hero');
    return { page, google, check, click, see, text, tiles, shot, fits, saved, cutCreate, openImport, importAll };
};

const perCourse = (groups) => {
    const ids = groups.map((g) => g.googleClassroomCourseId);
    return { total: ids.length, unique: new Set(ids).size };
};
const IMPORTED = 7; // モックの「技術2027」のクラス

const SCENES = {
    // P1・P2・P4・P11・P13: はじめての先生が、探して、全部選んで、1 回で取り込む。
    ok: async (t) => {
        t.check('P1 取り込みがいちばん目立つ', (await t.text('classroom-class-import-hero')).includes('2027年度のクラスを、Google Classroom から取り込みましょう。'));
        const heroFit = await t.fits('classroom-class-import-gc');
        t.check('P1 取り込みのボタンが 1300×600 に収まる', heroFit.ok, JSON.stringify(heroFit));
        await t.page.waitForSelector(`${tid('classroom-class-import-gc')}:enabled`);
        await t.shot('0388-teacher-class-list-import-first.png');
        await t.openImport();
        t.check('P2 「技術」に合うクラスだけが出る', (await t.tiles()) === 9, await t.tiles());
        await t.page.fill(tid('classroom-google-search'), '2年1');
        t.check('P2 半角でも全角の組を絞れる', (await t.tiles()) === 3, await t.tiles());
        await t.page.fill(tid('classroom-google-search'), '音楽');
        t.check('P3 合うクラスが無いと全部を出して伝える', (await t.tiles()) === 11 && (await t.text('classroom-google-search-note')).includes('合うクラスが無い'));
        await t.page.fill(tid('classroom-google-search'), '技術');
        const headings = await t.page.locator('h3').allInnerTexts();
        t.check('P4 学年で分かれる', headings.join('/') === '1年/2年/3年/そのほか/前の年度の名前のクラス', headings.join('/'));
        await t.click('classroom-google-select-all');
        await t.page.locator(TILE, { hasText: '研究会' }).click();
        const fit = await t.fits('classroom-google-import-confirm');
        t.check('決定のボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        console.log(`     決定のボタンの下端 ${fit.bottom}px・本文 ${fit.screen.join('/')}`);
        await t.page.evaluate((s) => document.querySelector(s).scrollTo(0, 0), tid('classroom-google-course-scroll'));
        await t.shot('0389-teacher-google-courses.png');
        await t.click('classroom-google-import-confirm');
        await t.see('classroom-class-list');
        const groups = await t.saved();
        const seats = groups.map((g) => `${g.section}:${g.studentCount}`).sort().join(' ');
        t.check('P4・P13 組の名前と席の数が入る', seats === '１年１組:34 １年２組:35 ２年１組:36 ２年２組:31 ２年３組:30 ３年１組:29 ３年２組:40', seats);
        t.check('P11 今年度のクラスがあると、いまの一覧', (await t.page.locator(tid('classroom-class-import-hero')).count()) === 0);
        await t.openImport();
        t.check('P4 取り込み済みは選べない', (await t.page.locator(`${TILE} input:disabled`).count()) === IMPORTED);
    },
    ...Object.fromEntries(
        ['before', 'reply'].map((how) => [
            // P7: 途中で切れたら、まだの分だけやり直す。
            `lost-${how}`,
            async (t) => {
                await t.openImport();
                await t.page.locator(TILE, { hasText: '研究会' }).waitFor();
                await t.cutCreate(3, how);
                await t.importAll();
                await t.see('classroom-google-import-retry');
                const status = await t.page.locator('[data-testid^="classroom-google-import-item-"]').allInnerTexts();
                const done = status.filter((s) => s.includes('取り込みました')).length;
                t.check('P7 できた分とまだの分が分かる', done === 2 && status.filter((s) => s.includes('まだです')).length === 6, status.join('/'));
                const fit = await t.fits('classroom-google-import-retry');
                t.check('P7 やり直すボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
                if (how === 'before') await t.shot('0390-teacher-google-courses-stopped.png');
                await t.click('classroom-google-import-retry');
                await t.see('classroom-class-list');
                const count = perCourse(await t.saved());
                t.check('P7 やり直すと、どのクラスも 1 つずつ', count.total === 8 && count.unique === 8, JSON.stringify(count));
            },
        ]),
    ),
    // P7: 返事が失われたあと「取り込めた分だけで進む」。もう一度開いても 2 つにならない。
    'lost-leave': async (t) => {
        await t.openImport();
        await t.cutCreate(2, 'reply');
        await t.importAll();
        await t.click('classroom-google-import-leave');
        await t.see('classroom-class-list');
        await t.page.waitForFunction((s) => document.querySelectorAll(s).length === 2, '[data-testid^="classroom-class-card-"]', { timeout: WAIT });
        await t.openImport();
        t.check('P7 返事だけ失われたクラスも取り込み済み', (await t.page.locator(`${TILE} input:disabled`).count()) === 2);
        await t.importAll();
        await t.see('classroom-class-list');
        const count = perCourse(await t.saved());
        t.check('P7 2 つにならない', count.total === 8 && count.unique === 8, JSON.stringify(count));
    },
    // P4: 120 クラスある先生でも、最後のクラスまで取り込める。
    many: async (t) => {
        await t.openImport();
        t.check('P4 120 クラスが出る', (await t.tiles()) === 120, await t.tiles());
        const fit = await t.fits('classroom-google-import-cancel');
        t.check('120 クラスでもボタンの帯が見える', fit.ok, JSON.stringify(fit));
        await t.page.fill(tid('classroom-google-search'), '120組');
        await t.importAll();
        await t.see('classroom-class-list');
        const groups = await t.saved();
        t.check('P4 最後のクラスを取り込める', groups.length === 1 && groups[0].section === '120組', JSON.stringify(groups.map((g) => g.section)));
    },
    // P10: Google で困ったとき、理由とつなぎ直しが出て、続けられる。1 つの画面で、困りごとを次々に変える。
    denied: async (t) => {
        const lose = (route) => route.abort();
        await t.openImport();
        for (const [scenario, words] of [
            ['denied', '許可が足りません'],
            ['expired', '許可の時間が切れました'],
            ['unchecked', '許可が足りません'],
            ['closed', 'まだ Google Classroom とつながっていません'],
            ['offline', '通信できませんでした'],
        ]) {
            if (scenario === 'offline') await t.page.route(/\/google-courses$/, lose);
            if (scenario !== 'denied') {
                await t.google.set(scenario === 'offline' ? 'ok' : scenario);
                await t.click('classroom-google-reconnect');
                // 前の困りごとの文が消えて、次の文が出るのを待つ。出なければ下の確認で落ちる。
                await t.page.getByText(words).first().waitFor().catch(() => {});
            }
            const shown = await t.text('classroom-phase-teacher-google-courses');
            t.check(`P10 ${scenario}「${words}」`, shown.includes(words), shown);
            if (scenario === 'denied') await t.shot('0391-teacher-google-courses-denied.png');
        }
        await t.page.unroute(/\/google-courses$/, lose);
        await t.click('classroom-google-reconnect');
        await t.page.waitForSelector(TILE);
        t.check('P10 つなぎ直すと続けられる', (await t.tiles()) === 9);
    },
    empty: async (t) => {
        await t.openImport();
        const shown = await t.text('classroom-phase-teacher-google-courses');
        t.check('P10 クラスが無い', shown.includes('先生として入っているクラスがありません'), shown);
        await t.click('classroom-google-create-own');
        await t.see('classroom-class-create-dialog');
        t.check('P10 自分でクラスを作成できる', true);
    },
};

/** 1 つの場面。どこで落ちても、作ったものを片づける。 */
const run = async ([name, scene]) => {
    let teacher = null;
    try {
        teacher = await openTeacher(name, ['many', 'denied', 'empty'].includes(name) ? name : 'ok');
        await scene(teacher);
    } catch (error) {
        failed++;
        console.log(`FAIL ${name}: ${hide(error)}`);
        if (teacher) await teacher.page.screenshot({ path: fileURLToPath(new URL(`../../tmp/verify-classroom-prepare-${name}-failed.png`, import.meta.url)) }).catch(() => {});
    } finally {
        if (teacher) {
            await teacher.google.cleanup().catch((error) => console.log(`WARN ${name}: ${hide(error)}`));
            await teacher.page.context().close();
        }
    }
};
// エディタを同時に開くのは 3 つまで（コンテナのメモリのため）。
const queue = Object.entries(SCENES).filter(([name]) => !process.env.ONLY || name.includes(process.env.ONLY));
await Promise.all(
    Array.from({ length: 3 }, async () => {
        while (queue.length > 0) await run(queue.shift());
    }),
);
await browser.close();
console.log(failed ? `${failed} 件 FAIL` : '全部 PASS');
process.exit(failed ? 1 : 0);
