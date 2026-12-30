// 授業の準備（EPIC #5413）: Google Classroom のクラスをまとめて取り込み、続けて標準課題を割り当てる流れを、stg の API と本物の画面で確かめる（全部で 6 分ほど。ONLY で分けると 1〜2 分）。
// 人間のログインは要らない（google-classroom-mock.mjs）。場面ごとに「クラスが 1 つも無い先生」から始め、作ったものは最後に片づける。
//   node verify-classroom-prepare.mjs                 # dev server（stg の API を見る）
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-prepare.mjs
//   ONLY=lost node verify-classroom-prepare.mjs       # 名前に lost を含む場面だけ（割り当ては ONLY=assign。ONLY=odd,plain のように並べてもよい）
//   DOCS_SHOTS=1 node verify-classroom-prepare.mjs    # + docs/classroom/screenshots の画像
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。dev server の .env に GOOGLE_CLIENT_ID が無ければ、`GOOGLE_CLIENT_ID=mock npm start` で起動する
// （Google の許可の画面はモックなので、値は何でもよい）。.env の CLASSROOM_API_ENDPOINT がダミーなら、stg の URL も同じように渡す。日付は 2027-04-05 に固定する（モックのクラスの名前が 2027 年度のため）。
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { installGoogleClassroomMock } from './google-classroom-mock.mjs';

const envText = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
const DEV_TOKEN = ((envText.match(/^DEV_BYPASS_TOKEN=(.+)$/m) || [])[1] || '').trim().replace(/^"|"$/g, '');
if (!DEV_TOKEN) throw new Error('.env に DEV_BYPASS_TOKEN が要る');
const BASE = (process.env.BASE || 'http://localhost:8601/').replace(/\/?$/, '/');
const TMP_SHOTS = fileURLToPath(new URL('../../tmp/verify-classroom-prepare/', import.meta.url));
const DOCS = fileURLToPath(new URL('../../docs/classroom/screenshots/', import.meta.url));
mkdirSync(TMP_SHOTS, { recursive: true });
// docs に置くのは、番号の付いた画像だけ。ほかは目で確かめるためのもの。
const shotPath = (file) => `${process.env.DOCS_SHOTS && /^\d{4}-/.test(file) ? DOCS : TMP_SHOTS}${file}`;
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
const openTeacher = async (name, { scenario = 'ok', locale = 'ja', now = '2027-04-05' } = {}) => {
    const context = await browser.newContext({ viewport: { width: 1300, height: 600 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    await context.clock.setFixedTime(new Date(`${now}T09:00:00+09:00`));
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
    const shot = (file) => page.screenshot({ path: shotPath(file) });
    /** 決定のボタンが 600px の中にあり、ページも画面の本文もスクロールせず、横にもはみ出さないか（R6）。 */
    const fits = (id, on = page) =>
        on.evaluate((selector) => {
            const button = document.querySelector(selector);
            const screen = button.closest('[data-testid^="classroom-phase-"], [data-testid="classroom-standard-view"]');
            const boxes = [];
            for (let el = button.parentElement; el; el = el.parentElement) {
                if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') boxes.push(el.className);
            }
            const bottom = Math.round(button.getBoundingClientRect().bottom);
            const wide = [...screen.querySelectorAll('*')]
                .filter((el) => {
                    const box = el.getBoundingClientRect();
                    const scrolls = ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1;
                    return box.width > 0 && (scrolls || box.right > window.innerWidth + 1);
                })
                .map((el) => el.dataset.testid || el.tagName);
            const ok = bottom <= 600 && boxes.length === 0 && wide.length === 0;
            return { ok, bottom, boxes, wide, screen: [screen.scrollHeight, screen.clientHeight] };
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
    /** この先生の課題を、stg のサーバーから読む。 */
    const savedAssignments = async () => {
        const response = await fetch(`${api}/classrooms`, { headers: { Authorization: `Bearer ${DEV_TOKEN}` } });
        return (await response.json()).classrooms.filter((c) => google.created.groups.has(c.groupId));
    };
    /** 課題作りの n 回目（kind: create = 作る / fill = 中身を入れる）で、通信を 1 回切る。how は cutCreate と同じ。 */
    const cutAssign = async (kind, nth, how) => {
        const [url, method] = kind === 'create' ? [/\/classrooms$/, 'POST'] : [/\/classrooms\/[^/]+\/assignment$/, 'PUT'];
        let count = 0;
        const handler = async (route) => {
            if (route.request().method() !== method || ++count !== nth) return route.fallback();
            if (how === 'reply') {
                const response = await route.fetch().catch(() => null);
                if (response && response.ok() && kind === 'create') google.created.classrooms.add((await response.json()).classroomId);
            }
            return route.abort();
        };
        await page.route(url, handler);
        return () => page.unroute(url, handler);
    };
    /** n 回目のクラスの作成で、1 回失敗させる。before: 届く前に切る / reply: 届いてから返事だけ捨てる / refuse: サーバーが断る（500）。 */
    const cutCreate = async (nth, how) => {
        let count = 0;
        await page.route(/\/classroom-groups$/, async (route) => {
            if (route.request().method() !== 'POST' || ++count !== nth) return route.fallback();
            if (how === 'reply') {
                const response = await route.fetch().catch(() => null);
                if (response && response.ok()) google.created.groups.add((await response.json()).groupId);
            }
            if (how === 'refuse') return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, json: { error: 'refused' } });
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
    /** 探す言葉に合うクラスを取り込み、割り当ての画面まで進めて、クラスを組の名前で引けるようにする。 */
    const importFor = async (word) => {
        await openImport();
        await page.fill(tid('classroom-google-search'), word);
        await importAll();
        await see('classroom-standard-assign-submit');
        return Object.fromEntries((await saved()).map((g) => [g.section, g.groupId]));
    };
    /** クラスの slot 番目の標準課題を選ぶ。2 つ目は、足してから選ぶ。 */
    const choose = async (groupId, unit, slot = 1) => {
        if (slot === 2) await click(`classroom-standard-assign-add-${groupId}`);
        await page.selectOption(tid(`classroom-standard-assign-select-${groupId}-${slot}`), unit);
    };
    /** Google Classroom のクラスを、渡したものに替える（人数・名前・作った日が変わったクラスを見るため。保存は本物のサーバー）。 */
    const replaceCourses = (courses) =>
        page.route(/\/google-courses$/, async (route) => {
            const response = await route.fetch().catch(() => null);
            if (!response || !response.ok()) return route.abort();
            return route.fulfill({ response, json: { courses } });
        });
    /** やり直すボタンを押し、押したボタンが消える（動き始める）のを待つ。待たないと、残っている「止まった画面」を読んで、また止まったとまちがえる。 */
    const again = async (retryId) => {
        const button = await page.waitForSelector(tid(retryId));
        await button.click();
        await button.waitForElementState('hidden'); // 押したその要素を見るので、すぐにまた止まって新しいボタンが出ても待ち続けない
    };
    /** doneId が出るのを待つ。stg との通信が本当に切れたときは、WARN を出して、画面のとおりに続きをする（ほかの理由で止まったら FAIL）。 */
    const goOn = async (what, doneId, retryId) => {
        const done = page.locator(tid(doneId));
        const retry = page.locator(tid(retryId));
        for (let cuts = 0; cuts < 3; cuts++) {
            await done.or(retry).waitFor({ timeout: 2 * WAIT });
            if (await done.isVisible()) return;
            const why = await text('classroom-error');
            if (!/通信できませんでした|Could not connect/.test(why)) throw new Error(`${what}が止まった: ${why}`);
            console.log(`WARN ${name}: stg との通信が切れたので、${what}の続きをした`);
            await again(retryId);
        }
        throw new Error(`${what}が 3 回止まった`);
    };
    const finished = () => goOn('課題の作成', 'classroom-standard-assign-finish', 'classroom-standard-assign-retry');
    const imported = () => goOn('取り込み', 'classroom-standard-assign-submit', 'classroom-google-import-retry');
    /** クラスの一覧を、課題まで読み終わるのを待つ。 */
    const list = async () => {
        await see('classroom-class-list');
        await page.waitForSelector(tid('classroom-class-list-loading'), { state: 'detached' });
    };
    const signIn = async (ready = 'classroom-class-import-hero') => {
        await page.goto(`${BASE}?no_beforeunload=1&locale=${locale}`, { waitUntil: 'domcontentloaded' });
        await click('settings-menu');
        await click('settings-classroom-management');
        await click('google-mock-signin');
        await see(ready);
    };
    /** 同じ先生が、同じブラウザの別のタブでクラスの一覧を開く。ready が出たら返す。 */
    const openTab = async (ready) => {
        const tab = await context.newPage();
        tab.setDefaultTimeout(WAIT);
        await tab.goto(`${BASE}?no_beforeunload=1&locale=${locale}`, { waitUntil: 'domcontentloaded' });
        for (const id of ['settings-menu', 'settings-classroom-management', 'google-mock-signin']) await tab.click(tid(id));
        await tab.waitForSelector(tid(ready));
        return tab;
    };
    await signIn();
    return { again, finished, imported, list, openTab, replaceCourses, signIn, page, google, check, click, see, text, tiles, shot, fits, saved, savedAssignments, cutCreate, cutAssign, openImport, importAll, importFor, choose };
};

const perCourse = (groups) => {
    const ids = groups.map((g) => g.googleClassroomCourseId);
    return { total: ids.length, unique: new Set(ids).size };
};
/** 1 つのクラスの課題が、単元の第 1 時から順に、1 つずつ、中身つき・授業日は未定で、同じトピックにあるか。 */
const inOrder = (assignments, groupId, unit, count) => {
    const mine = assignments
        .filter((a) => a.groupId === groupId && a.standardSource?.id.startsWith(`${unit}-`))
        .sort((a, b) => (a.sortDate < b.sortDate ? -1 : 1));
    const order = INDEX.units.find((u) => u.name === unit).times.map((time) => time.id);
    return (
        mine.length === count &&
        mine.every((a, i) => a.standardSource.id === order[i] && a.hasAssignment && a.lessonDateUndecided) &&
        new Set(mine.map((a) => a.topic)).size === 1 &&
        !!mine[0].topic
    );
};
const brief = (assignments) => assignments.map((a) => `${a.standardSource?.id}${a.hasAssignment ? '' : '(空)'}`).sort().join(' ');
const INDEX = JSON.parse(readFileSync(new URL('../../assignments/index.json', import.meta.url), 'utf8'));
const CHAT = 8;
const SENSOR = 6;
const KOSHIEN = 2;
const IMPORTED = 7; // モックの「技術2027」のクラス

/** Google Classroom のセクションに入れられる、長い組の名前（50 文字）。 */
const LONG_SECTION = '技術・家庭（技術分野）とても長いセクションの名前の組'.repeat(2).slice(0, 50);
/** el の中の words が、右に何 px 隠れているか（画面の中で動く）。無ければ -1。 */
const hiddenPixels = (el, words) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const start = node.data.indexOf(words);
        if (start < 0) continue;
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + words.length);
        const { right } = range.getBoundingClientRect();
        let edge = Infinity;
        for (let box = node.parentElement; box !== el.parentElement; box = box.parentElement) {
            if (getComputedStyle(box).overflowX !== 'visible' || box === el) edge = Math.min(edge, box.getBoundingClientRect().right);
        }
        return Math.max(0, Math.ceil(right - edge - 0.5));
    }
    return -1;
};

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
        await t.see('classroom-standard-assign-submit');
        const selects = t.page.locator('[data-testid^="classroom-standard-assign-select-"]');
        const chosen = await selects.evaluateAll((all) => all.map((el) => el.selectedOptions[0].textContent));
        t.check('P5 続けて標準課題の画面で、最初は「なにもしない」', chosen.length === IMPORTED && chosen.every((c) => c === 'なにもしない'), chosen.join('/'));
        const assignFit = await t.fits('classroom-standard-assign-submit');
        t.check('P5 決定のボタンの帯が 1300×600 に収まる', assignFit.ok, JSON.stringify(assignFit));
        console.log(`     割り当ての決定のボタンの下端 ${assignFit.bottom}px・本文 ${assignFit.screen.join('/')}`);
        t.check('P9 いま決めなくてよいことが出る', (await t.text('classroom-standard-assign-later-note')).includes('いま全部を決めなくても大丈夫です。あとからでも'));
        await t.click('classroom-standard-assign-later');
        await t.see('classroom-class-list');
        t.check('P9 あとで決めても、クラスが残る', (await t.page.locator('[data-testid^="classroom-class-card-"]').count()) >= IMPORTED);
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
                await t.again('classroom-google-import-retry');
                await t.imported();
                const count = perCourse(await t.saved());
                t.check('P7 やり直すと、どのクラスも 1 つずつ', count.total === 8 && count.unique === 8, JSON.stringify(count));
            },
        ]),
    ),
    // P7: 1 つのクラスだけがサーバーに断られても、うしろのクラスを取り込む。やり直すと、残りの 1 つだけ。
    refused: async (t) => {
        await t.openImport();
        await t.cutCreate(2, 'refuse');
        await t.importAll();
        await t.see('classroom-google-import-retry');
        const status = await t.page.locator('[data-testid^="classroom-google-import-item-"]').allInnerTexts();
        const left = status.map((s) => s.includes('まだです'));
        t.check('P7 断られた 2 番目だけが「まだです」', left.length === 8 && left.every((l, i) => l === (i === 1)), status.join('/'));
        t.check('P7 断られた理由が出る', (await t.text('classroom-error')) !== '');
        await t.shot('refused.png');
        const before = (await t.saved()).map((g) => g.groupId);
        t.check('P7 うしろのクラスも取り込まれている', before.length === 7, before.length);
        await t.again('classroom-google-import-retry');
        await t.imported();
        const groups = await t.saved();
        const count = perCourse(groups);
        t.check('P7 やり直すと、残りの 1 つだけが取り込まれる', count.total === 8 && count.unique === 8 && before.every((id) => groups.some((g) => g.groupId === id)), JSON.stringify(count));
    },
    // P7: 返事が失われたあと「取り込めた分だけで進む」。もう一度開いても 2 つにならない。
    'lost-leave': async (t) => {
        await t.openImport();
        await t.cutCreate(2, 'reply');
        await t.importAll();
        await t.click('classroom-google-import-leave');
        await t.see('classroom-standard-assign-submit');
        t.check('P7 返事だけ失われたクラスも、割り当ての画面に出る', (await t.page.locator('[data-testid^="classroom-standard-assign-select-"]').count()) === 2);
        await t.click('classroom-standard-assign-later');
        await t.see('classroom-class-list');
        await t.page.waitForFunction((s) => document.querySelectorAll(s).length === 2, '[data-testid^="classroom-class-card-"]', { timeout: WAIT });
        await t.openImport();
        t.check('P7 返事だけ失われたクラスも取り込み済み', (await t.page.locator(`${TILE} input:disabled`).count()) === 2);
        await t.importAll();
        await t.see('classroom-standard-assign-submit');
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
        await t.see('classroom-standard-assign-submit');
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
            // Google に断られたアカウントで黙って進まないように、次は選び直せる。時間切れのあとは、いつもの形（#5444）。
            const asked = (await t.google.prompts()).join(',');
            if (scenario === 'expired') t.check('P10 断られたあとは、アカウントを選ぶ窓が出る', asked === ',select_account', asked);
            if (scenario === 'unchecked') t.check('P10 時間切れのあとは、アカウントを選ばせない', asked === ',select_account,,consent', asked);
        }
        await t.page.unroute(/\/google-courses$/, lose);
        await t.click('classroom-google-reconnect');
        await t.page.waitForSelector(TILE);
        t.check('P10 つなぎ直すと続けられる', (await t.tiles()) === 9);
    },
    // P6・P8・P12・P13: 選んだクラスにだけ、1 回で作る。1 つのクラスに 2 つ。
    'assign-ok': async (t) => {
        const id = await t.importFor('3年');
        const [one, two] = [id['３年１組'], id['３年２組']];
        await t.choose(one, 'sensor-control');
        await t.click(`classroom-standard-assign-add-${one}`);
        await t.click('classroom-standard-assign-submit');
        t.check('P12 足したのに選んでいないと知らせる', (await t.page.locator('[id$="-2-error"]').innerText()).includes('2 つ目の標準課題を選んでください'));
        const second = tid(`classroom-standard-assign-select-${one}-2`);
        t.check('P12 同じ標準課題は選べない', await t.page.locator(`${second} option[value="sensor-control"]`).isDisabled());
        await t.page.selectOption(second, 'chat');
        await t.shot('0392-teacher-standard-assign.png');
        await t.click('classroom-standard-assign-submit');
        await t.finished();
        const made = await t.savedAssignments();
        t.check('P6・P12 2 つとも第 1 時から順にできる', inOrder(made, one, 'sensor-control', SENSOR) && inOrder(made, one, 'chat', CHAT), brief(made));
        t.check('P5 選ばなかったクラスには何も作らない', made.length === SENSOR + CHAT, brief(made));
        const shown = await t.text('classroom-phase-teacher-standard-assign');
        t.check('P8 準備ができたことと、次にすること', shown.includes('授業の準備ができました') && shown.includes('授業の日に、クラスを開いてください。'), shown);
        t.check('P13 人数が取れないクラスの席の断り', (await t.text(`classroom-standard-assign-item-${two}`)).includes('40 席にしました'));
        const fit = await t.fits('classroom-standard-assign-finish');
        t.check('P8 ボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        await t.shot('0394-teacher-standard-assign-done.png');
        await t.click('classroom-standard-assign-finish');
        const card = t.page.locator(tid(`classroom-class-card-${one}`));
        await card.getByText(`課題 ${SENSOR + CHAT} 件`).waitFor().catch(() => {});
        t.check('P8 一覧に課題の数が出る', (await card.innerText()).includes(`課題 ${SENSOR + CHAT} 件`), await card.innerText());
        await t.click(`classroom-class-open-${one}`);
        await t.click('classroom-board-tab-classwork');
        const marks = t.page.locator('[data-testid^="classroom-board-standard-mark-"]');
        await marks.nth(SENSOR + CHAT - 1).waitFor().catch(() => {});
        const times = (await marks.allInnerTexts()).map((s) => (s.match(/第\s*(\d+)\s*時/) || [])[1]).join(' ');
        const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1).join(' ');
        t.check('P6 クラスの画面で、単元ごとに第 1 時から順に並ぶ', [`${upTo(SENSOR)} ${upTo(CHAT)}`, `${upTo(CHAT)} ${upTo(SENSOR)}`].includes(times), times);
        const undecided = await t.page.locator('[data-testid^="classroom-board-row-date-undecided-"]').count();
        t.check('P6 クラスの画面で、授業日はどれも未定', undecided === SENSOR + CHAT, undecided);
        await t.shot('assign-ok-class.png');
    },
    // P7: 課題作りが何度切れても、まだの分だけができて、2 つずつにならない。
    ...Object.fromEntries(
        [
            ['assign-cut-first', [['create', 1, 'reply'], ['fill', 3, 'before'], ['offline'], ['fill', 6, 'before']]],
            ['assign-cut-middle', [['create', 3, 'reply'], ['fill', 2, 'reply'], ['create', 5, 'reply']]],
        ].map(([name, cuts]) => [
            name,
            async (t) => {
                const id = await t.importFor('3年');
                const [one, two] = [id['３年１組'], id['３年２組']];
                await t.choose(one, 'chat');
                await t.choose(two, 'sensor-control');
                let button = 'classroom-standard-assign-submit';
                for (const [kind, nth, how] of cuts) {
                    const lose = (route) => route.abort();
                    if (kind === 'offline') await t.page.route(/\/classrooms(\/.*)?$/, lose);
                    const restore = kind === 'offline' ? () => t.page.unroute(/\/classrooms(\/.*)?$/, lose) : await t.cutAssign(kind, nth, how);
                    await t.click(button);
                    button = 'classroom-standard-assign-retry';
                    await t.page.waitForSelector(tid(button), { state: 'detached' }).catch(() => {});
                    await t.see(button);
                    await restore();
                    const rows = await t.page.locator('[data-testid^="classroom-standard-assign-item-"]').allInnerTexts();
                    const shown = await t.text('classroom-phase-teacher-standard-assign');
                    t.check(
                        `P7・P8 ${kind} ${nth || ''} ${how || ''} で切れると、あと何件かが出て、できたと言わない`,
                        rows.length === 2 && /あと \d+ 件（\d+ 件のうち）/.test(rows.join(' ')) && shown.includes('通信できませんでした') && !shown.includes('準備ができました'),
                        shown,
                    );
                }
                const fit = await t.fits(button);
                t.check('P7 やり直すボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
                if (name === 'assign-cut-first') await t.shot('0393-teacher-standard-assign-stopped.png');
                await t.again(button);
                await t.finished();
                const made = await t.savedAssignments();
                t.check('P7 どの課題も 1 つずつ、第 1 時から順にそろう', inOrder(made, one, 'chat', CHAT) && inOrder(made, two, 'sensor-control', SENSOR) && made.length === CHAT + SENSOR, brief(made));
                const left = await t.page.evaluate(() => localStorage.getItem('smalruby:classroomStandardPlans'));
                t.check('全部できたら、端末の控えが消える', left === null, left);
            },
        ]),
    ),
    // P7・P9・P12: あとにしたクラスを、クラスの一覧から続ける（2 つ目の途中で切れたクラスと、まだ何も無いクラス）。
    'assign-later': async (t) => {
        const id = await t.importFor('3年');
        const [one, two] = [id['３年１組'], id['３年２組']];
        await t.choose(one, 'sensor-control');
        await t.choose(one, 'chat', 2);
        await t.cutAssign('create', SENSOR + 3, 'reply');
        await t.click('classroom-standard-assign-submit');
        await t.click('classroom-standard-assign-leave');
        await t.see(`classroom-class-left-${one}`);
        await t.list();
        const left = await t.text(`classroom-class-left-${one}`);
        // 返事だけ失われた 1 件も、中身がまだ無いので残りに入る。
        t.check('P7 途中のクラスのカードに、あと何件かが出る', left.includes(`途中です。あと ${CHAT - 2} 件`), left);
        const band = await t.text('classroom-class-unassigned');
        t.check('P11 まだ課題が無いクラスだけを案内に数える', band.includes('標準課題をまだ割り当てていないクラスが 1 あります。'), band);
        t.check('P11 主ボタンは「クラスを作成」のまま', (await t.page.locator('[class*="primary-button"]:visible').allInnerTexts()).join('/').includes('クラスを作成'));
        const fit = await t.fits('classroom-class-create');
        t.check('一覧が 1300×600 に収まる（枠の中だけがスクロールする）', fit.ok, JSON.stringify(fit));
        console.log(`     主ボタンの下端 ${fit.bottom}px・本文 ${fit.screen.join('/')}`);
        await t.shot('0395-teacher-class-list-standard-left.png');
        await t.click(`classroom-class-continue-${one}`);
        await t.finished();
        const made = await t.savedAssignments();
        t.check('P7・P12 続きで 2 つとも、1 つずつ順にそろう', inOrder(made, one, 'sensor-control', SENSOR) && inOrder(made, one, 'chat', CHAT) && made.length === SENSOR + CHAT, brief(made));
        await t.click('classroom-standard-assign-finish');
        await t.list();
        t.check('P7 そろうと「途中です」が消える', (await t.page.locator(tid(`classroom-class-left-${one}`)).count()) === 0);
        await t.click('classroom-class-unassigned-action');
        await t.see('classroom-standard-assign-submit');
        const title = await t.text('classroom-phase-teacher-standard-assign');
        const selects = await t.page.locator('[data-testid^="classroom-standard-assign-select-"]').count();
        t.check('P9 まだのクラスだけが割り当ての画面に並ぶ', selects === 1 && title.includes('３年２組 に標準課題を割り当てる'), title);
        await t.choose(two, 'koshien');
        await t.click('classroom-standard-assign-submit');
        await t.click('classroom-standard-assign-finish');
        await t.list();
        t.check('P11 全部のクラスに課題があると、案内が消える', (await t.page.locator(tid('classroom-class-unassigned')).count()) === 0);
    },
    // P7: 取り込んでいる途中に、別のタブで同じクラスを取り込む。2 つ目のタブは作らずに伝え、終わったあとは進める。
    'import-tabs': async (t) => {
        let goOn;
        const gate = new Promise((resolve) => (goOn = resolve));
        let creates = 0;
        await t.page.route(/\/classroom-groups$/, async (route) => {
            if (route.request().method() === 'POST' && ++creates === 2) await gate;
            return route.fallback();
        });
        await t.openImport();
        await t.page.fill(tid('classroom-google-search'), '3年');
        const count = await t.tiles();
        const tab = await t.openTab('classroom-class-import-gc');
        await tab.click(tid('classroom-class-import-gc'));
        await tab.fill(tid('classroom-google-search'), '3年');
        await tab.click(tid('classroom-google-select-all'));
        await t.importAll();
        await t.see('classroom-google-importing');
        await tab.click(tid('classroom-google-import-confirm'));
        const told = await tab.locator(tid('classroom-google-import-busy')).innerText();
        t.check('P7 ほかのタブで取り込んでいることを伝える', told.includes('ほかのタブで作っているところです。'), told);
        const fit = await t.fits('classroom-google-import-retry', tab);
        t.check('P7 ほかのタブで取り込んでいるときの決定のボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        console.log(`     ほかのタブで取り込んでいるときの決定のボタンの下端 ${fit.bottom}px・本文 ${fit.screen.join('/')}`);
        await tab.screenshot({ path: shotPath('import-tabs-busy.png') });
        goOn();
        await t.imported();
        await tab.click(tid('classroom-google-import-retry'));
        await tab.waitForSelector(tid('classroom-standard-assign-submit'), { timeout: 2 * WAIT });
        const made = perCourse(await t.saved());
        t.check('P7 2 つのタブで押しても、クラスは 1 つずつ', count > 1 && made.total === count && made.unique === count, JSON.stringify({ count, ...made }));
    },
    // P7: 作っている途中に、別のタブで［続きを作る］を押す。2 つ目のタブは作らずに伝え、終わったあとは続きを作れる。
    'assign-tabs': async (t) => {
        const one = (await t.importFor('3年'))['３年１組'];
        await t.choose(one, 'chat');
        let goOn;
        const gate = new Promise((resolve) => (goOn = resolve));
        let creates = 0;
        await t.page.route(/\/classrooms$/, async (route) => {
            if (route.request().method() === 'POST' && ++creates === 3) await gate;
            return route.fallback();
        });
        await t.click('classroom-standard-assign-submit');
        const tab = await t.openTab(`classroom-class-continue-${one}`);
        await tab.click(tid(`classroom-class-continue-${one}`));
        const told = await tab.locator(tid('classroom-standard-assign-busy')).innerText();
        t.check('P7 ほかのタブで作っていることを伝える', told.includes('ほかのタブで作っているところです。'), told);
        const fit = await t.fits('classroom-standard-assign-retry', tab);
        t.check('P7 ほかのタブで作っているときの決定のボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        console.log(`     ほかのタブで作っているときの決定のボタンの下端 ${fit.bottom}px・本文 ${fit.screen.join('/')}`);
        await tab.screenshot({ path: shotPath('assign-tabs-busy.png') });
        goOn();
        await t.finished();
        await tab.click(tid('classroom-standard-assign-retry'));
        await tab.waitForSelector(tid('classroom-standard-assign-finish'), { timeout: 2 * WAIT });
        const made = await t.savedAssignments();
        t.check('P7 2 つのタブで押しても、課題は 1 つずつ', inOrder(made, one, 'chat', CHAT) && made.length === CHAT, brief(made));
    },
    // P7: 作っている途中に、別のタブのクラスの画面で「標準課題から作成」を押す。失敗に見せずに伝え、終わったあとは続きを作れる（#5457）。
    'assign-class-tabs': async (t) => {
        const one = (await t.importFor('3年'))['３年１組'];
        await t.choose(one, 'chat');
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        let creates = 0;
        await t.page.route(/\/classrooms$/, async (route) => {
            if (route.request().method() === 'POST' && ++creates === 3) await gate;
            return route.fallback();
        });
        await t.click('classroom-standard-assign-submit');
        const tab = await t.openTab(`classroom-class-open-${one}`);
        for (const id of [`classroom-class-open-${one}`, 'classroom-board-tab-classwork', 'classroom-board-create-menu', 'classroom-board-create-standard']) await tab.click(tid(id));
        // 日付が 2027-04-05 なので、chat は「前の年度版」の中（このクラスの課題をまだ 1 つも読んでいなければ、閉じている）。
        await tab.waitForSelector(tid('classroom-standard-previous'));
        if (!(await tab.locator(tid('classroom-standard-previous')).evaluate((el) => el.open))) await tab.click(tid('classroom-standard-previous-toggle'));
        await tab.click(tid('classroom-standard-series-check-chat'));
        const create = tab.locator(tid('classroom-standard-create'));
        const summary = tab.locator(tid('classroom-standard-summary'));
        // 知らせの前とあとで、動いてはいけないもの（一覧・右の枠・2 つのボタン）の場所。
        const places = async () => {
            const boxes = {};
            for (const id of ['list', 'detail', 'cancel', 'create']) boxes[id] = await tab.locator(tid(`classroom-standard-${id}`)).boundingBox();
            return JSON.stringify(boxes);
        };
        await tab.waitForSelector(tid('classroom-standard-detail-goal'));
        const before = await places();
        await create.click();
        const busy = tab.locator(tid('classroom-standard-busy'));
        const told = await busy.innerText();
        t.check('P7 クラスの画面でも、ほかのタブで作っていることを伝える', told.includes('ほかのタブで作っているところです。'), told);
        t.check('P7 失敗（赤い字）に見せない', (await tab.locator(tid('classroom-error')).count()) === 0);
        t.check('P7 チェックが残り、もう一度押せる', /\d+ 件を作成/.test(await create.innerText()) && (await create.isEnabled()), await create.innerText());
        const [note, button] = [await busy.boundingBox(), await create.boundingBox()];
        const gap = Math.round(button.x - (note.x + note.width));
        const middle = Math.round(Math.abs(note.y + note.height / 2 - (button.y + button.height / 2)));
        t.check('P7 知らせが、押したボタンと同じ帯の、すぐ左に出る', gap >= 0 && gap <= 24 && middle <= 2, `間 ${gap}px・上下のずれ ${middle}px`);
        t.check('P7 知らせは、件数の文の代わりに出る', (await summary.count()) === 0);
        const after = await places();
        t.check('P7 知らせが出ても、一覧・右の枠・ボタンが動かない', after === before, `${before} → ${after}`);
        const fit = await t.fits('classroom-standard-create', tab);
        t.check('P7 知らせが出ても、決定のボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        console.log(`     知らせが出ているときの決定のボタンの下端 ${fit.bottom}px・本文 ${fit.screen.join('/')}`);
        await tab.screenshot({ path: shotPath('assign-class-tabs-busy.png') });
        // 1300×600 の画面を 200% に拡大したときの幅。知らせが折り返さないと、押すボタンが画面の外へ出る。
        await tab.setViewportSize({ width: 650, height: 600 });
        const narrow = await create.boundingBox();
        t.check('P7 狭い画面でも、知らせがボタンを画面の外へ押し出さない', narrow.x + narrow.width <= 650, `ボタンの右端 ${Math.round(narrow.x + narrow.width)}px`);
        await tab.setViewportSize({ width: 1300, height: 600 });
        release();
        await t.finished();
        // 本当の失敗（通信）は、赤い字のまま。
        const lose = (route) => route.abort();
        await tab.route(/\/classrooms$/, lose);
        await create.click();
        const error = tab.locator(tid('classroom-error'));
        const why = await error.innerText();
        const color = await error.evaluate((el) => getComputedStyle(el).color);
        t.check('P7 通信が切れたときは赤い字で出て、ほかのタブの知らせは消える', why !== '' && /^rgb\((1[5-9]\d|2\d\d), \d{1,2}, \d{1,2}\)$/.test(color) && (await busy.count()) === 0, `${why} ${color}`);
        t.check('P7 知らせが消えると、件数の文に戻る', /\d+ 件を選んでいます/.test(await summary.innerText()));
        await tab.unroute(/\/classrooms$/, lose);
        await create.click();
        await tab.waitForSelector(tid('classroom-standard-success'), { timeout: 2 * WAIT });
        const made = await t.savedAssignments();
        t.check('P7 クラスの画面から押しても、課題は 1 つずつ', inOrder(made, one, 'chat', CHAT) && made.length === CHAT, brief(made));
    },
    // B1・B3（EPIC #5480）: ［あとで決める］のクラスは数え続け、「なにもしない」のまま終えたクラスは数えない。あとから割り当てても席の断りが出る。
    'assign-nothing': async (t) => {
        const row = (courseId, section, studentCount) => ({ courseId, name: '技術', section, studentCount, creationTime: null });
        await t.replaceCourses([row('nothing-61', '３年１組', 61), row('nothing-0', '３年２組', 0), row('nothing-30', '３年３組', 30)]);
        const id = await t.importFor('3年');
        const [over, unknown, plain] = [id['３年１組'], id['３年２組'], id['３年３組']];
        await t.click('classroom-standard-assign-later');
        await t.list();
        const band = await t.text('classroom-class-unassigned');
        t.check('B1 ［あとで決める］のクラスは、これまでどおり数える', band.includes('クラスが 3 あります'), band);
        await t.click('classroom-class-unassigned-action');
        await t.see('classroom-standard-assign-submit');
        await t.choose(over, 'koshien');
        await t.choose(unknown, 'koshien');
        await t.click('classroom-standard-assign-submit');
        await t.finished();
        const [first, second, third] = [await t.text(`classroom-standard-assign-item-${over}`), await t.text(`classroom-standard-assign-item-${unknown}`), await t.text(`classroom-standard-assign-item-${plain}`)];
        t.check('B3 あとから割り当てても、50 席の断りが出る', first.includes('50 人を超えているので、50 席にしました'), first);
        t.check('B3 あとから割り当てても、40 席の断りが出る', second.includes('40 席にしました'), second);
        t.check('B3 当たらないクラスには出ない', third.includes('なにもしない') && !third.includes('席'), third);
        const fit = await t.fits('classroom-standard-assign-finish');
        t.check('B3 ボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        await t.shot('assign-nothing-done.png');
        await t.click('classroom-standard-assign-finish');
        const none = async () => {
            await t.list();
            await t.page.locator(tid(`classroom-class-card-${over}`)).getByText(`課題 ${KOSHIEN} 件`).waitFor();
            return (await t.page.locator(tid('classroom-class-unassigned')).count()) === 0;
        };
        t.check('B1 「なにもしない」のまま終えたクラスは、案内に数えない', await none());
        await t.shot('assign-nothing-list.png');
        await t.signIn('classroom-class-create');
        t.check('B1 開き直しても、案内は出ない', await none());
    },
    // B2（EPIC #5480）: クラスを選ぶ画面で、ほかの Google アカウントを選び直す。
    'choose-account': async (t) => {
        const prompts = async () => (await t.google.prompts()).join(',');
        const link = 'classroom-google-choose-account';
        /** 場面を変えて押し、選ぶ窓を求めてから、次の画面が出るのを待つ。 */
        const press = async (button, scenario, next) => {
            const before = (await t.google.prompts()).length;
            await t.google.set(scenario);
            await t.click(button);
            await t.page.waitForFunction((n) => (window.googleMockPrompts || []).length > n, before, { timeout: 5000 }).catch(() => {});
            await t.see(next);
        };
        await t.openImport();
        t.check('B2 文字のリンクがある', (await t.text(link)) === 'ほかの Google アカウントを選ぶ', await t.text(link));
        await press(link, 'many', 'classroom-google-import-confirm');
        t.check('B2 押すと、アカウントを選ぶ窓が出る', (await prompts()) === ',select_account', await prompts());
        t.check('B2 選んだアカウントのクラスに替わる', (await t.tiles()) === 120, await t.tiles());
        const fit = await t.fits('classroom-google-import-confirm');
        t.check('B2 決定のボタンが 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        console.log(`     決定のボタンの下端 ${fit.bottom}px・本文 ${fit.screen.join('/')}`);
        await t.shot('choose-account.png');
        await press(link, 'closed', 'classroom-google-import-confirm');
        t.check('B2 窓を閉じると、前の一覧に戻る', (await t.tiles()) === 120 && (await t.page.locator(tid('classroom-error')).count()) === 0, await t.tiles());
        await press(link, 'empty', 'classroom-google-no-courses');
        t.check('B2 選んだアカウントにクラスが無いと、次に押すものが分かる', (await t.page.locator(tid(link)).count()) === 0 && (await t.page.locator(tid('classroom-google-reconnect')).isVisible()));
        await press('classroom-google-reconnect', 'ok', 'classroom-google-import-confirm');
        t.check('B2 つなぎ直すと、またアカウントを選べる', (await prompts()).endsWith('select_account') && (await t.tiles()) === 9, await prompts());
        await press(link, 'denied', 'classroom-google-reconnect');
        t.check('B2 断られたアカウントでは、前の一覧を出さない', (await t.tiles()) === 0 && (await t.text('classroom-error')).includes('許可が足りません'));
        await press('classroom-google-reconnect', 'ok', 'classroom-google-import-confirm');
        // 1300×600 の画面を 200% に拡大したときの幅でも、リンクが画面の外に出ない。
        await t.page.setViewportSize({ width: 650, height: 600 });
        const box = await t.page.locator(tid(link)).boundingBox();
        t.check('B2 幅 650 でも、リンクが全部見える', box.x >= 0 && box.x + box.width <= 650, JSON.stringify(box));
        await t.shot('choose-account-650.png');
        await t.page.setViewportSize({ width: 1300, height: 600 });
        await t.page.fill(tid('classroom-google-search'), '3年');
        await t.importAll();
        await t.imported();
        t.check('B2 選び直したあとに取り込める', (await t.saved()).length === 2, (await t.saved()).length);
    },
    // P7・P9: 途中のクラスを、クラスの画面の「標準課題から作成」から続ける。
    'assign-class': async (t) => {
        const one = (await t.importFor('3年'))['３年１組'];
        await t.choose(one, 'chat');
        await t.cutAssign('create', 3, 'reply');
        await t.click('classroom-standard-assign-submit');
        await t.click('classroom-standard-assign-leave');
        await t.click(`classroom-class-open-${one}`);
        await t.click('classroom-board-tab-classwork');
        await t.click('classroom-board-create-menu');
        await t.click('classroom-board-create-standard');
        await t.see('classroom-standard-created-chat-intro');
        await t.click('classroom-standard-series-check-chat');
        await t.click('classroom-standard-create');
        await t.page.waitForSelector(tid('classroom-standard-success'), { timeout: 2 * WAIT });
        const made = await t.savedAssignments();
        t.check('P7・P9 クラスの画面からの続きで、1 つずつ順にそろう', inOrder(made, one, 'chat', CHAT) && made.length === CHAT, brief(made));
        await t.click('classroom-breadcrumb-class-list');
        await t.see(`classroom-class-card-${one}`);
        await t.page.waitForSelector(tid('classroom-class-list-loading'), { state: 'detached' });
        t.check('P7 そろうと「途中です」が消える', (await t.page.locator(tid(`classroom-class-left-${one}`)).count()) === 0);
    },
    // P7: 中身を入れた返事だけ失われた課題を、クラスの画面でもう一度作ろうとしたとき。2 つにせず、もうあることを伝える。
    'assign-there': async (t) => {
        const one = (await t.importFor('3年'))['３年１組'];
        await t.click('classroom-standard-assign-later');
        await t.click(`classroom-class-open-${one}`);
        await t.click('classroom-board-tab-classwork');
        await t.click('classroom-board-create-menu');
        await t.click('classroom-board-create-standard');
        await t.click('classroom-standard-previous-toggle'); // 日付が 2027-04-05 なので、chat は「前の年度版」の中
        await t.click('classroom-standard-item-check-chat-intro');
        await t.cutAssign('fill', 1, 'reply');
        await t.click('classroom-standard-create');
        await t.page.waitForSelector(`${tid('classroom-standard-create')}:not([disabled])`, { timeout: WAIT });
        await t.click('classroom-standard-create');
        const told = await t.text('classroom-standard-success');
        t.check('P7 もうある課題を選んでいたら、そう伝える', told.includes('選んだ 1 件は、もう作成済みです。'), told);
        const made = await t.savedAssignments();
        t.check('P7 同じ課題が 2 つできない', made.length === 1 && made[0].hasAssignment, brief(made));
    },
    // P7・P9・P11: 取り込みも課題作りも途中で切れて、別の日に一覧から続ける。前の画面で残したものを、次の画面が引きつぐ。
    through: async (t) => {
        await t.openImport();
        await t.page.fill(tid('classroom-google-search'), '2年');
        await t.cutCreate(3, 'reply');
        await t.importAll();
        await t.click('classroom-google-import-leave');
        await t.see('classroom-standard-assign-submit');
        const selects = t.page.locator('[data-testid^="classroom-standard-assign-select-"]');
        t.check('P7 取り込めた分（返事だけ失われたものを含む）で進む', (await selects.count()) === 3, await selects.count());
        const id = Object.fromEntries((await t.saved()).map((g) => [g.section, g.groupId]));
        const [one, two] = [id['２年１組'], id['２年２組']];
        await t.choose(one, 'chat');
        await t.choose(two, 'sensor-control');
        const restore = await t.cutAssign('create', CHAT + 2, 'reply');
        await t.click('classroom-standard-assign-submit');
        await t.see('classroom-standard-assign-leave');
        await restore();
        const rows = [await t.text(`classroom-standard-assign-item-${one}`), await t.text(`classroom-standard-assign-item-${two}`)];
        t.check('P7 できたクラスとまだのクラスの件数が分かる', rows[0].includes(`✓ ${CHAT} 件できました`) && rows[1].includes(`あと ${SENSOR - 1} 件（${SENSOR} 件のうち）`), rows.join(' / '));
        await t.click('classroom-standard-assign-leave');
        // 別の日に開き直す（ログインからやり直す）。
        await t.signIn('classroom-class-create');
        await t.list();
        await t.see(`classroom-class-left-${two}`);
        t.check('P7 開き直しても、途中のクラスに残りの件数が出る', (await t.text(`classroom-class-left-${two}`)).includes(`あと ${SENSOR - 1} 件`), await t.text(`classroom-class-left-${two}`));
        t.check('P7 できあがったクラスには出ない', (await t.page.locator(tid(`classroom-class-left-${one}`)).count()) === 0);
        t.check('P11 課題がまだ無いクラスだけを数える', (await t.text('classroom-class-unassigned')).includes('クラスが 1 あります'), await t.text('classroom-class-unassigned'));
        await t.click(`classroom-class-continue-${two}`);
        await t.finished();
        await t.click('classroom-standard-assign-finish');
        await t.list();
        // 取り込みの残りも、あとから取り込む。
        await t.openImport();
        await t.page.fill(tid('classroom-google-search'), '2年');
        t.check('P4 取り込み済みは、全部選ぶに入らない', (await t.page.locator(`${TILE} input:disabled`).count()) === 3 && (await t.page.locator('label', { has: t.page.locator(tid('classroom-google-select-all')) }).innerText()).includes('1 クラス'));
        await t.importAll();
        await t.see('classroom-standard-assign-submit');
        t.check('P5 いま取り込んだクラスだけが並ぶ', (await selects.count()) === 1, await selects.count());
        await t.click('classroom-standard-assign-later');
        await t.list();
        t.check('P9 決めなかったクラスを、まとめて続けられる', (await t.text('classroom-class-unassigned')).includes('クラスが 2 あります'), await t.text('classroom-class-unassigned'));
        await t.click('classroom-class-unassigned-action');
        await t.see('classroom-standard-assign-submit');
        t.check('P9 まだのクラスが 2 つ並ぶ', (await selects.count()) === 2, await selects.count());
        for (const select of await selects.all()) await select.selectOption('koshien');
        await t.click('classroom-standard-assign-submit');
        await t.finished();
        const count = perCourse(await t.saved());
        t.check('P7 どのクラスも 1 つずつ', count.total === 4 && count.unique === 4, JSON.stringify(count));
        const made = await t.savedAssignments();
        t.check('P7 どの課題も 1 つずつ、第 1 時から順にそろう', inOrder(made, one, 'chat', CHAT) && inOrder(made, two, 'sensor-control', SENSOR) && made.length === CHAT + SENSOR + 2 * KOSHIEN, brief(made));
    },
    // P4・P13: 人数・名前・順番が変わったクラス。画面が崩れず、サーバーに断られない。
    odd: async (t) => {
        const long = 'あいうえおかきくけこ'.repeat(6);
        const row = (courseId, name, section, studentCount, creationTime = '2027-04-01T01:00:00.000Z') => ({ courseId, name, section, studentCount, creationTime });
        await t.replaceCourses([
            row('odd-1', '技術', '３年１組', 61),
            row('odd-2', '技術', '2年1組', 50),
            row('odd-3', '技術 1年2組', null, 1),
            row('odd-4', '技術', '１年１組', 30),
            row('odd-5', `技術${long}`, long, 0),
            row('odd-6', '技術', '2年2組', 30, '2026-04-02T01:00:00.000Z'),
            row('odd-7', '技術', '２年２組', 30, '2027-04-02T01:00:00.000Z'),
        ]);
        await t.openImport();
        const headings = await t.page.locator('h3').allInnerTexts();
        t.check('P4 順がばらばらでも、名前に学年があっても、学年の順に分かれる', headings.join('/') === '1年/2年/3年/そのほか', headings.join('/'));
        const twins = await t.page.locator(TILE, { hasText: /[2２]組/ }).allInnerTexts();
        t.check('P4 同じ名前と組の 2 つには、作った年月が出る', twins.join().includes('2026年4月') && twins.join().includes('2027年4月'), twins.join());
        await t.click('classroom-google-select-all');
        const fit = await t.fits('classroom-google-import-confirm');
        t.check('長い名前でも、画面からはみ出さない', fit.ok, JSON.stringify(fit));
        await t.shot('odd-courses.png');
        await t.click('classroom-google-import-confirm');
        await t.see('classroom-standard-assign-submit');
        const groups = await t.saved();
        const seats = groups.map((g) => `${g.googleClassroomCourseId}:${g.studentCount}`).sort().join(' ');
        t.check('P4・P13 古いほうは取り込まず、席は 50 まで・取れないと 40', seats === 'odd-1:50 odd-2:50 odd-3:1 odd-4:30 odd-5:40 odd-7:30', seats);
        const cut = groups.find((g) => g.googleClassroomCourseId === 'odd-5');
        t.check('P4 50 文字を超える名前と組も取り込める', cut.name.length === 50 && cut.section.length === 50, `${cut.name.length}/${cut.section.length}`);
        const three = groups.find((g) => g.googleClassroomCourseId === 'odd-1').groupId;
        await t.choose(three, 'koshien');
        const assignFit = await t.fits('classroom-standard-assign-submit');
        t.check('長い名前でも、割り当ての画面からはみ出さない', assignFit.ok, JSON.stringify(assignFit));
        await t.shot('odd-assign.png');
        await t.click('classroom-standard-assign-submit');
        await t.finished();
        t.check('P13 50 人を超えるクラスの席の断り', (await t.text(`classroom-standard-assign-item-${three}`)).includes('50 人を超えているので、50 席にしました'));
        const doneFit = await t.fits('classroom-standard-assign-finish');
        t.check('長い名前でも、終わりの画面からはみ出さない', doneFit.ok, JSON.stringify(doneFit));
        await t.shot('odd-done.png');
        await t.click('classroom-standard-assign-finish');
        await t.list();
        const listFit = await t.fits('classroom-class-create');
        t.check('長い名前でも、クラスの一覧からはみ出さない', listFit.ok, JSON.stringify(listFit));
        await t.shot('odd-list.png');
    },
    // P13: 50 人を超えるクラスは、取り込む前のタイルで 50 席と分かる（50 人ちょうどには出ない）。どの言語でも切れない。
    // セクションが 50 文字でも、切れるのはセクションだけで、人数と席は全部見える。
    ...Object.fromEntries(
        Object.entries({
            ja: ['61 人・50 席まで', '34 人', '人数が取れないので 40 席'],
            hira: ['61 人・50 席まで', '34 人', '人数が取れないので 40 席'],
            en: ['50 seats (61 students)', '34 students', '40 seats (students unknown)'],
        }).map(([lang, [words, students, unknown]]) => [
            `seats-${lang}`,
            async (t) => {
                const row = (courseId, section, studentCount) => ({ courseId, name: '技術2027', section, studentCount, creationTime: null });
                await t.replaceCourses([row('seats-61', '３年１組', 61), row('seats-50', '３年２組', 50), row('seats-0', '３年３組', 0), row('long-61', LONG_SECTION, 61), row('long-34', LONG_SECTION, 34), row('long-0', LONG_SECTION, 0)]);
                await t.openImport();
                await t.page.fill(tid('classroom-google-search'), '技術');
                const over = await t.text('classroom-google-course-seats-61');
                t.check('P13 50 人を超えると、タイルで 50 席と分かる', over.includes(words), over);
                const full = await t.text('classroom-google-course-seats-50');
                t.check('P13 50 人ちょうどには出ない', !/席|seats/.test(full), full);
                const cut = await t.page.locator(`${TILE}[data-course-id^="seats-"] span`).evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
                t.check('P13 タイルの文が切れない', cut.length === 0, cut.join());
                for (const [id, seats] of [['long-61', words], ['long-34', students], ['long-0', unknown]]) {
                    const hidden = await t.page.locator(tid(`classroom-google-course-${id}`)).evaluate(hiddenPixels, seats);
                    t.check(`P13 セクションが長くても「${seats}」が切れずに見える`, hidden === 0, `${hidden}px 隠れている`);
                }
                const heights = await t.page.locator(TILE).evaluateAll((els) => els.map((el) => el.offsetHeight));
                t.check('P13 セクションが長くても、行が増えない', new Set(heights).size === 1, heights.join('/'));
                const fit = await t.fits('classroom-google-import-confirm');
                t.check('1300×600 に収まり、はみ出さない', fit.ok, JSON.stringify(fit));
                await t.shot(`seats-${lang}.png`);
                // タイルが狭い幅（スマホ・拡大率 125% のノート PC）でも、組の番号と席の両方が読める。
                for (const width of [360, 1280, 1536]) {
                    await t.page.setViewportSize({ width, height: 800 });
                    const lost = await t.page.locator(`${TILE}[data-course-id^="seats-"] span`).evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
                    const hidden = await t.page.locator(tid('classroom-google-course-long-0')).evaluate(hiddenPixels, unknown);
                    t.check(`P13 幅 ${width} でも、短いセクションと席が切れない`, lost.length === 0 && hidden === 0, `${lost.join()} / 席は ${hidden}px 隠れている`);
                    await t.shot(`seats-${lang}-${width}.png`);
                }
            },
        ]),
    ),
    // P3・P4: 「技術」も学年も無いとき。分けずに全部を出し、そのまま取り込める。
    plain: async (t) => {
        await t.replaceCourses(['ものづくり A', 'ものづくり B', '情報'].map((name, i) => ({ courseId: `plain-${i}`, name, section: null, studentCount: 20, creationTime: null })));
        await t.openImport();
        const note = await t.text('classroom-google-search-note');
        t.check('P3 「技術」が無いと、全部を出して伝える', (await t.tiles()) === 3 && note.includes('「技術」に合うクラスが無いので、全部のクラスを出しています。'), note);
        t.check('P4 学年が読めないと、分けずに並べる', (await t.page.locator('h3').count()) === 0);
        await t.importAll();
        await t.see('classroom-standard-assign-submit');
        t.check('P3 そのまま取り込める', (await t.saved()).length === 3);
    },
    // P13: 名簿だけ読めないとき。止めずに 40 席で進む。
    noroster: async (t) => {
        await t.importFor('3年1');
        const groups = await t.saved();
        t.check('P13 名簿が読めないクラスの席は 40', groups.length === 1 && groups[0].studentCount === 40, JSON.stringify(groups.map((g) => g.studentCount)));
    },
    // P1・P4: 前の年度に取り込んだクラスだけがある先生の、次の 4 月。
    'next-year': async (t) => {
        await t.importFor('3年1');
        await t.page.context().clock.setFixedTime(new Date('2027-04-05T09:00:00+09:00'));
        await t.signIn();
        const hero = await t.text('classroom-class-import-hero');
        t.check('P1 前の年度のクラスだけなら、取り込みがいちばん目立つ', hero.includes('2027年度のクラスを'), hero);
        await t.list();
        t.check('P11 前の年度のクラスは、案内に数えない', (await t.page.locator(tid('classroom-class-unassigned')).count()) === 0);
        const fit = await t.fits('classroom-class-import-gc');
        t.check('前の年度のカードがあっても 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        await t.shot('next-year-list.png');
        await t.openImport();
        await t.page.fill(tid('classroom-google-search'), '3年');
        const tile = t.page.locator(TILE, { hasText: '３年１組' });
        t.check('P4 前の年度に取り込んだことが分かり、全部選ぶに入らない', (await tile.innerText()).includes('前の年度に取り込み済み') && (await t.page.locator('label', { has: t.page.locator(tid('classroom-google-select-all')) }).innerText()).includes('1 クラス'));
        await tile.click();
        await t.click('classroom-google-import-confirm');
        await t.see('classroom-standard-assign-submit');
        const years = (await t.saved()).map((g) => g.year).sort().join('/');
        t.check('P4 自分で選べば、今年度のクラスとして取り込める', years === '2026/2027', years);
    },
    // P4・P7: 今年度に取り込んだクラスをアーカイブしてから、もう一度取り込みの画面を開く。知らないうちに 2 つ目を作らない。
    archived: async (t) => {
        const ids = await t.importFor('3年1');
        await t.signIn('classroom-class-list');
        await t.list();
        const id = ids['３年１組'];
        await t.click(`classroom-class-menu-${id}`);
        await t.click(`classroom-class-archive-${id}`);
        await t.click('classroom-class-archive-confirm');
        const hero = await t.text('classroom-class-import-hero');
        t.check('P1 今年度のクラスがアーカイブ済みだけなら、取り込みがいちばん目立つ', hero.includes('2027年度のクラスを'), hero);
        await t.openImport();
        await t.page.fill(tid('classroom-google-search'), '3年');
        const tile = t.page.locator(TILE, { hasText: '３年１組' });
        const shown = await tile.innerText();
        t.check('P4 アーカイブしたことが、タイルで分かる', shown.includes('取り込んでアーカイブ済み'), shown);
        await t.click('classroom-google-select-all');
        t.check('P7 全部選ぶに入らない', !(await tile.locator('input').isChecked()) && (await t.text('classroom-google-import-confirm')).includes('1 クラス'));
        const fit = await t.fits('classroom-google-import-confirm');
        t.check('札が出ても 1300×600 に収まる', fit.ok, JSON.stringify(fit));
        await t.shot('archived-select.png');
        await t.click('classroom-google-select-all');
        await tile.click();
        await t.click('classroom-google-import-confirm');
        await t.imported();
        const states = (await t.saved()).map((g) => g.status).sort().join('/');
        t.check('P4 自分で選べば、もう一度取り込める', states === 'active/archived', states);
    },
    // どの画面も、English と「にほんご」で崩れない（先生の画面は「にほんご」でも漢字かな交じり）。
    ...Object.fromEntries(
        ['en', 'hira'].map((lang) => [
            `lang-${lang}`,
            async (t) => {
                const titles = INDEX.units.map((u) => u.title);
                const look = async (what, phase, button) => {
                    const fit = await t.fits(button);
                    t.check(`${what}が 1300×600 に収まり、はみ出さない`, fit.ok, JSON.stringify(fit));
                    await t.shot(`lang-${lang}-${what}.png`);
                    let shown = await t.text(phase);
                    // クラスと標準課題の名前は、どの言語でも日本語のまま。それを除いた文を見る。
                    for (const name of [...titles, '技術', '家庭科研究会', '学級活動', '生徒会', '年度', '年', '組', '・']) shown = shown.split(name).join('');
                    if (lang === 'hira') return t.check(`${what}は漢字かな交じり`, /[一-龠]/.test(shown), shown);
                    return t.check(`${what}に日本語が残っていない`, !/[ぁ-んァ-ヶ一-龠]/.test(shown), shown);
                };
                await t.page.waitForSelector(`${tid('classroom-class-import-gc')}:enabled`);
                await look('1-一覧', 'classroom-phase-teacher-class-list', 'classroom-class-import-gc');
                await t.openImport();
                await t.page.fill(tid('classroom-google-search'), '3年');
                await t.click('classroom-google-select-all');
                await look('2-選ぶ', 'classroom-phase-teacher-google-courses', 'classroom-google-import-confirm');
                await t.cutCreate(2, 'before');
                await t.click('classroom-google-import-confirm');
                await t.see('classroom-google-import-retry');
                await look('3-取り込みが途中', 'classroom-phase-teacher-google-courses', 'classroom-google-import-retry');
                await t.again('classroom-google-import-retry');
                await t.imported();
                const id = Object.fromEntries((await t.saved()).map((g) => [g.section, g.groupId]));
                await t.choose(id['３年２組'], 'koshien');
                await t.click(`classroom-standard-assign-add-${id['３年２組']}`);
                await t.click('classroom-standard-assign-submit');
                await look('4-割り当て', 'classroom-phase-teacher-standard-assign', 'classroom-standard-assign-submit');
                await t.page.selectOption(tid(`classroom-standard-assign-select-${id['３年２組']}-2`), '');
                const restore = await t.cutAssign('create', 1, 'before');
                await t.click('classroom-standard-assign-submit');
                await t.see('classroom-standard-assign-retry');
                await restore();
                await look('5-作成が途中', 'classroom-phase-teacher-standard-assign', 'classroom-standard-assign-retry');
                await t.click('classroom-standard-assign-leave');
                await t.list();
                await t.see(`classroom-class-left-${id['３年２組']}`);
                await look('6-続き', 'classroom-phase-teacher-class-list', 'classroom-class-create');
                await t.click(`classroom-class-continue-${id['３年２組']}`);
                await t.finished();
                await look('7-終わり', 'classroom-phase-teacher-standard-assign', 'classroom-standard-assign-finish');
                await t.click('classroom-standard-assign-finish');
                // 許可は 1 時間使い回すので、場面を変えずに、読むところで通信を切る。
                await t.page.route(/\/google-courses$/, (route) => route.abort());
                await t.click('classroom-class-import-gc');
                await t.see('classroom-google-reconnect');
                await look('8-つなげない', 'classroom-phase-teacher-google-courses', 'classroom-google-reconnect');
            },
        ]),
    ),
    empty: async (t) => {
        await t.openImport();
        const shown = await t.text('classroom-phase-teacher-google-courses');
        t.check('P10 クラスが無い', shown.includes('先生として入っているクラスがありません'), shown);
        await t.click('classroom-google-create-own');
        await t.see('classroom-class-create-dialog');
        t.check('P10 自分でクラスを作成できる', true);
    },
    // P10: クラスの無いアカウントを選んだ先生が、［もう一度つなぐ］でアカウントを選び直して続けられる（#5444）。
    'empty-reconnect': async (t) => {
        const prompts = async () => (await t.google.prompts()).join(',');
        // 場面を変えてつなぎ直す。許可の窓を求めてから、次の画面が出るのを待つ（求めなければ下の確認で落ちる）。
        const reconnect = async (scenario, id) => {
            const before = (await t.google.prompts()).length;
            await t.google.set(scenario);
            await t.click('classroom-google-reconnect');
            await t.page.waitForFunction((n) => (window.googleMockPrompts || []).length > n, before, { timeout: 5000 }).catch(() => {});
            await t.see(id);
        };
        await t.openImport();
        t.check('P10 はじめは、いつものとおり許可を求める', (await prompts()) === '', await prompts());
        const fit = await t.fits('classroom-google-reconnect');
        t.check('R6 クラスが無い画面が 600px に収まる', fit.ok, JSON.stringify(fit));
        await t.shot('empty.png');
        await reconnect('empty', 'classroom-google-no-courses');
        t.check('P10 ［もう一度つなぐ］で、アカウントを選ぶ窓が出る', (await prompts()) === ',select_account', await prompts());
        await reconnect('closed', 'classroom-google-not-connected');
        await reconnect('ok', 'classroom-google-import-confirm');
        t.check('P10 窓を閉じても、次にまた選べる', (await prompts()) === ',select_account,select_account,select_account', await prompts());
        t.check('P10 選び直したアカウントのクラスが出る', (await t.tiles()) === 9, await t.tiles());
        await t.click('classroom-google-import-cancel');
        await t.openImport();
        t.check('P10 クラスがあるときは、許可を何度も聞かない', (await t.tiles()) === 9 && (await t.google.prompts()).length === 4, await prompts());
    },
};

/** はじめの画面を、いつもの（クラスが 11 個ある先生・日本語・2027-04-05）から変える場面。 */
const OPTIONS = {
    many: { scenario: 'many' },
    denied: { scenario: 'denied' },
    empty: { scenario: 'empty' },
    'empty-reconnect': { scenario: 'empty' },
    noroster: { scenario: 'noroster' },
    'next-year': { now: '2026-04-06' },
    'lang-en': { locale: 'en' },
    'lang-hira': { locale: 'ja-Hira' },
    'seats-en': { locale: 'en' },
    'seats-hira': { locale: 'ja-Hira' },
};

/** 1 つの場面。どこで落ちても、作ったものを片づける。 */
const run = async ([name, scene]) => {
    let teacher = null;
    try {
        teacher = await openTeacher(name, OPTIONS[name]);
        await scene(teacher);
    } catch (error) {
        failed++;
        console.log(`FAIL ${name}: ${hide(error)}`);
        if (teacher) await teacher.page.screenshot({ path: fileURLToPath(new URL(`../../tmp/verify-classroom-prepare-${name}-failed.png`, import.meta.url)) }).catch(() => {});
    } finally {
        if (teacher) {
            // 1 回の通信の切れで、作ったものを stg に残さない（片づけは、もう一度しても同じ結果になる）。
            const { cleanup } = teacher.google;
            await cleanup().catch(cleanup).catch((error) => console.log(`WARN ${name}: 片づけられずに残った: ${hide(error)}`));
            await teacher.page.context().close();
        }
    }
};
// エディタを同時に開くのは 3 つまで（コンテナのメモリのため）。
const queue = Object.entries(SCENES).filter(([name]) => !process.env.ONLY || process.env.ONLY.split(',').some((word) => name.includes(word)));
await Promise.all(
    Array.from({ length: 3 }, async () => {
        while (queue.length > 0) await run(queue.shift());
    }),
);
await browser.close();
console.log(failed ? `${failed} 件 FAIL` : '全部 PASS');
process.exit(failed ? 1 : 0);
