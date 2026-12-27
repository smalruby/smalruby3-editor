// 授業の準備（EPIC #5413）: Google Classroom のクラスをまとめて取り込み、続けて標準課題を割り当てる流れを、stg の API と本物の画面で確かめる（2 分ほど）。
// 人間のログインは要らない（google-classroom-mock.mjs）。場面ごとに「クラスが 1 つも無い先生」から始め、作ったものは最後に片づける。
//   node verify-classroom-prepare.mjs                 # dev server（stg の API を見る）
//   BASE=https://preview.smalruby.app/<slug>/ node verify-classroom-prepare.mjs
//   ONLY=lost node verify-classroom-prepare.mjs       # 名前に lost を含む場面だけ（割り当ては ONLY=assign）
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
    await page.goto(`${BASE}?no_beforeunload=1&locale=ja`, { waitUntil: 'domcontentloaded' });
    await click('settings-menu');
    await click('settings-classroom-management');
    await click('google-mock-signin');
    await see('classroom-class-import-hero');
    return { page, google, check, click, see, text, tiles, shot, fits, saved, savedAssignments, cutCreate, cutAssign, openImport, importAll, importFor, choose };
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
                await t.click('classroom-google-import-retry');
                await t.see('classroom-standard-assign-submit');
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
        await t.page.waitForSelector(tid('classroom-standard-assign-finish'), { timeout: 2 * WAIT });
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
                await t.click(button);
                await t.page.waitForSelector(tid('classroom-standard-assign-finish'), { timeout: 2 * WAIT });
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
        const list = async () => {
            await t.see('classroom-class-list');
            await t.page.waitForSelector(tid('classroom-class-list-loading'), { state: 'detached' });
        };
        await t.choose(one, 'sensor-control');
        await t.choose(one, 'chat', 2);
        await t.cutAssign('create', SENSOR + 3, 'reply');
        await t.click('classroom-standard-assign-submit');
        await t.click('classroom-standard-assign-leave');
        await t.see(`classroom-class-left-${one}`);
        await list();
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
        await t.page.waitForSelector(tid('classroom-standard-assign-finish'), { timeout: 2 * WAIT });
        const made = await t.savedAssignments();
        t.check('P7・P12 続きで 2 つとも、1 つずつ順にそろう', inOrder(made, one, 'sensor-control', SENSOR) && inOrder(made, one, 'chat', CHAT) && made.length === SENSOR + CHAT, brief(made));
        await t.click('classroom-standard-assign-finish');
        await list();
        t.check('P7 そろうと「途中です」が消える', (await t.page.locator(tid(`classroom-class-left-${one}`)).count()) === 0);
        await t.click('classroom-class-unassigned-action');
        await t.see('classroom-standard-assign-submit');
        const title = await t.text('classroom-phase-teacher-standard-assign');
        const selects = await t.page.locator('[data-testid^="classroom-standard-assign-select-"]').count();
        t.check('P9 まだのクラスだけが割り当ての画面に並ぶ', selects === 1 && title.includes('３年２組 に標準課題を割り当てる'), title);
        await t.choose(two, 'koshien');
        await t.click('classroom-standard-assign-submit');
        await t.click('classroom-standard-assign-finish');
        await list();
        t.check('P11 全部のクラスに課題があると、案内が消える', (await t.page.locator(tid('classroom-class-unassigned')).count()) === 0);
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
