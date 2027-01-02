// 作品をスマホで見せる（docs/play/README.md の「見せる」）を、stg の API で通しで確かめる。人間のログインは要らない。1 分ほど。
//   node tools/playwright-verify/on-preview.mjs --pr <PR> tools/playwright-verify/verify-play-share-e2e.mjs
//   student  切 → 入 → 提出していない作品で、途中でやめる・出す → スマホのページで動く → 開きなおす → やめる → 割りこまれる・取り消せない → 失敗 → 切にする → クラスから出る
//   teacher  クラスの設定で入にする → メンバー・採点から開いた作品で出す → ほかの作品では出ない
// 前提: .env に DEV_BYPASS_TOKEN（ログに出さない）。DOCS_SHOTS=1 で docs/play/screenshots/ の 03xx を撮り直す。
import { fileURLToPath } from 'node:url';
import { qrSvg } from '../../assignments/src/pages/qrcode.mjs';
import { api, askAsStudent, BASE, browser, runScenes, tid, WAIT } from './classroom-lesson-kit.mjs';

const DOCS = fileURLToPath(new URL('../../docs/play/screenshots/', import.meta.url));
const ENTRY = 'file-menu-play-share';
const ALERT = `${tid('play-share-modal')} [role="alert"]`;
const PLAY = `${BASE}play/`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 「ファイル」メニューを開いて、入口があるか。 */
const openFileMenu = async (page) => {
    await page.locator('[class*="menu-bar_file-group"]').getByText('ファイル', { exact: true }).click();
    await page.getByText('コンピューターに保存する', { exact: true }).waitFor();
    return (await page.locator(tid(ENTRY)).count()) > 0;
};
const closeFileMenu = async (page) => {
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 590);
    await sleep(200);
};
const hasEntry = async (page) => {
    const has = await openFileMenu(page);
    await closeFileMenu(page);
    return has;
};
const openWindow = async (page) => {
    await openFileMenu(page);
    await page.click(tid(ENTRY));
    await page.waitForSelector(tid('play-share-modal'));
};
const shoot = async (t, page, file, forDocs = true) => {
    await sleep(500);
    await page.screenshot({ path: process.env.DOCS_SHOTS && forDocs ? `${DOCS}${file}` : t.shotPath(file) });
};
const stateOf = async (id) => {
    const response = await fetch('https://stg.classroom.api.smalruby.app/play/open', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    });
    return response.status;
};
/** 確かめの窓で押して、サーバーが返した値を受け取る。 */
const issue = async (page) => {
    const [response] = await Promise.all([
        page.waitForResponse((r) => /\/play-share\/[^/]+\/complete$/.test(r.url()) && r.request().method() === 'POST'),
        page.click(tid('play-share-issue')),
    ]);
    const share = await response.json();
    await page.waitForSelector(tid('play-share-code'));
    return share;
};
/** 預けている途中に［やめて、作品を直す］を押す。開けるものが残らず、開きなおすと確かめから始まる。 */
const checkCancel = async (t, page) => {
    const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
    const cancelDuring = async (what, pattern, hold) => {
        let reached;
        const waiting = new Promise((resolve) => (reached = resolve));
        await page.route(pattern, (route) => hold(route, reached).catch(() => {}));
        const [created] = await Promise.all([
            page.waitForResponse((r) => /\/play-share$/.test(r.url()) && r.request().method() === 'POST'),
            page.click(tid('play-share-issue')),
        ]);
        const { shareId } = await created.json();
        await waiting;
        const before = await stateOf(shareId);
        await page.click(tid('play-share-cancel'));
        await page.waitForSelector(tid('play-share-modal'), { state: 'detached' });
        await sleep(4000); // 遅らせた分がすぎるまで
        is(`やめると開けない（${what}）`, await stateOf(shareId), 404);
        await page.unroute(pattern);
        await openWindow(page);
        t.check(`開きなおすと確かめから始まる（${what}）`,
            await page.locator(tid('play-share-issue')).isEnabled() && (await page.locator(ALERT).count()) === 0);
        return before;
    };
    await cancelDuring('作品を置いている途中', /[?&]X-Amz-Signature=/, async (route, reached) => {
        if (route.request().method() !== 'PUT') return route.continue();
        reached();
        await sleep(3000);
        return route.continue();
    });
    const opened = await cancelDuring('サーバーで確定したあと、返事が届く前', '**/play-share/*/complete', async (route, reached) => {
        if (route.request().method() !== 'POST') return route.continue();
        const response = await route.fetch();
        reached();
        await sleep(3000);
        return route.fulfill({ response });
    });
    is('（やめる前は開けていた）', opened, 200);
};
/** 預けている途中に、同じ席のほかの画面で出しなおされた。課題が終わったとは言わず、もう一度押すと出せる。 */
const checkReplaced = async (t, page, classroomId) => {
    const pattern = /[?&]X-Amz-Signature=/;
    let release;
    const released = new Promise((resolve) => (release = resolve));
    await page.route(pattern, async (route) => {
        if (route.request().method() === 'PUT') await released;
        await route.continue().catch(() => {});
    });
    const [created] = await Promise.all([
        page.waitForResponse((r) => /\/play-share$/.test(r.url()) && r.request().method() === 'POST'),
        page.click(tid('play-share-issue')),
    ]);
    const sessionToken = (await created.request().allHeaders()).authorization.replace(/^Bearer /, '');
    await askAsStudent('POST', `/classrooms/${classroomId}/play-share`, { projectName: 'ほかの画面', size: 100 }, sessionToken);
    release();
    await page.waitForSelector(ALERT);
    const text = await page.locator(ALERT).innerText();
    t.check('A2 ほかの画面で出しなおされたら、そのわけが出る', text.includes('ほかの画面で出しなおしていないか'), text);
    await shoot(t, page, 'replaced-1300x600.png', false);
    await page.unroute(pattern);
    const share = await issue(page);
    t.check('A2 もう一度押すと、出せる', (await stateOf(share.shareId)) === 200);
    t.check('A2 出せたら、わけは消える', (await page.locator(ALERT).count()) === 0);
    await page.click(tid('play-share-stop'));
    await page.waitForSelector(tid('play-share-issue'));
};
/** ［やめて、作品を直す］の取り消しだけが届かなかった。まだ開けることと、次に押すものが分かる。 */
const checkStillOpen = async (t, page) => {
    const complete = '**/play-share/*/complete';
    let confirmed;
    const waiting = new Promise((resolve) => (confirmed = resolve));
    await page.route(complete, async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        const response = await route.fetch();
        confirmed(await response.json());
        await sleep(3000);
        return route.fulfill({ response }).catch(() => {});
    });
    await page.route('**/play-share', (route) => (route.request().method() === 'DELETE' ? route.abort() : route.continue()));
    await page.click(tid('play-share-issue'));
    const { shareId } = await waiting;
    await page.click(tid('play-share-cancel'));
    await sleep(4000); // 確定の返事を遅らせた分がすぎるまで
    await openWindow(page);
    await page.waitForSelector(ALERT);
    const text = await page.locator(ALERT).innerText();
    t.check('A2 取り消せなかったら、まだ開けることと、押すものが出る', text.includes('まだ開けます') && text.includes('［見せるのをやめる］'), text);
    t.check('A2 QR コードが見え、まだ開ける', await page.locator(tid('play-share-qr')).isVisible() && (await stateOf(shareId)) === 200);
    const bottom = await fits(page, 'play-share-close');
    t.check('A2 わけが出ていても、窓が 1300×600 に収まる', bottom <= 600, bottom);
    console.log(`     わけが出ているときの［閉じる］の下端: ${bottom}px`);
    await shoot(t, page, '0307-still-open-1300x600.png');
    await page.unroute(complete);
    // ［見せるのをやめる］の失敗でも、同じ文が出る
    await page.click(tid('play-share-close'));
    await openWindow(page);
    t.check('A8 閉じて開きなおすと、わけは消える', (await page.locator(ALERT).count()) === 0);
    await page.click(tid('play-share-stop'));
    await page.waitForSelector(ALERT);
    const stopText = await page.locator(ALERT).innerText();
    t.check('A8 ［見せるのをやめる］に失敗したら、まだ開けることと、押すものが出る',
        stopText === text && (await stateOf(shareId)) === 200, stopText);
    await page.unroute('**/play-share');
    await page.click(tid('play-share-stop'));
    await page.waitForSelector(tid('play-share-issue'));
    t.check('A8 ［見せるのをやめる］で開けなくなり、わけが消える',
        (await stateOf(shareId)) === 404 && (await page.locator(ALERT).count()) === 0);
};
const newPage = async (t, options) => {
    const context = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...options });
    t.context.once('close', () => context.close().catch(() => {}));
    const page = await context.newPage();
    page.setDefaultTimeout(WAIT);
    return page;
};
const setPlayShare = (t, enabled) => api('PATCH', `/classroom-groups/${t.group.groupId}`, { playShare: { enabled } });
const fits = (page, id) =>
    page.locator(tid(id)).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));

const SCENES = {
    student: async (t) => {
        const [c1] = t.ids;
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        const { joinCode } = await api('GET', `/classrooms/${c1}`);
        const page = await newPage(t, { viewport: { width: 1300, height: 600 } });
        page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
        await page.addInitScript(() => window.localStorage.setItem('smalruby:classHours', 'sun-sat 00:00-24:00'));
        const load = async (query = '') => {
            await page.goto(`${BASE}?no_beforeunload=1&locale=ja${query}`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => window.smalruby?.vm?.editingTarget);
            await sleep(1500); // 設定を読みなおす通信
        };
        const closeClass = async () => {
            const close = page.locator('[class*="modal_header-item-close"] [role="button"]');
            if (await close.count()) await close.first().click();
            await page.waitForSelector(tid('classroom-modal'), { state: 'detached' });
        };
        await load(`&classcode=${joinCode}`);
        await page.click(tid('classroom-seat-7'));
        await page.click(tid('classroom-confirm-seat'));
        await page.waitForSelector(tid('classroom-start-main'));
        await closeClass();
        is('A1 はじめは切で、出ない', await hasEntry(page), false);
        await setPlayShare(t, true);
        await load();
        await closeClass();
        is('A1 入にして読みなおすと、出る', await openFileMenu(page), true);
        await shoot(t, page, '0301-file-menu-1300x600.png');
        await page.click(tid(ENTRY));
        await page.waitForSelector(`${tid('play-share-confirm')} img`);
        await shoot(t, page, '0302-check-1300x600.png');

        // つながらない → もう一度押す
        await page.route('**/play-share', (route) => route.abort());
        await page.click(tid('play-share-issue'));
        await page.waitForSelector(ALERT);
        t.check('A2 つながらないと、わけが出る', (await page.locator(ALERT).innerText()).includes('つながりませんでした'));
        await page.unroute('**/play-share');

        await checkCancel(t, page);
        const before = await api('GET', `/classrooms/${c1}/submissions`);
        const share = await issue(page);
        const counted = await page.evaluate(() => JSON.stringify(
            (window.dataLayer || []).filter((e) => e.event === 'play_share')
                .map((e) => Object.fromEntries(Object.entries(e).filter(([key]) => !key.startsWith('gtm.'))))));
        t.check('A9 出した数だけを 1 回数える', counted === '[{"event":"play_share","action":"issued"}]', counted);
        await shoot(t, page, '0303-qr-1300x600.png');
        t.check('A2 QR コードの窓が 1300×600 に収まる', (await fits(page, 'play-share-close')) <= 600, await fits(page, 'play-share-close'));
        const src = decodeURIComponent(await page.locator(tid('play-share-qr')).getAttribute('src'));
        is('A3 QR コードの中身は、同じプレビューの /play/ と値だけ', src.split(',').slice(1).join(','), qrSvg(`${PLAY}#${share.shareId}`, { size: 232 }));
        is('A3 合言葉のページ', await page.locator(tid('play-share-address')).innerText(), PLAY.replace(/^https?:\/\//, '').replace(/\/$/, ''));
        is('A2 合言葉', (await page.locator(tid('play-share-code')).innerText()).replace(' ', ''), share.code);
        const minutes = Math.round((Date.parse(share.expiresAt) - Date.now()) / 60000);
        t.check('A2 1 時間使える', minutes >= 58 && minutes <= 60, minutes);
        const after = await api('GET', `/classrooms/${c1}/submissions`);
        is('提出は増えない・変わらない', after.submissions.length, before.submissions.length);

        // スマホの人
        const phone = await newPage(t, { viewport: { width: 667, height: 320 }, hasTouch: true, isMobile: true });
        await phone.goto(`${PLAY}#${share.shareId}`);
        await phone.click(tid('play-start'));
        await phone.waitForSelector(tid('play-restart'));
        t.check('A3 同じプレビューの /play/ で動く', await phone.locator('canvas').first().isVisible());
        await phone.goto('about:blank');
        await phone.goto(PLAY);
        await phone.fill(tid('play-code-input'), share.code);
        await phone.click(tid('play-code-open'));
        await phone.waitForSelector(tid('play-start'));
        t.check('A3 合言葉でも開ける', true);

        // 閉じて開きなおす・読みこみなおす
        await page.click(tid('play-share-close'));
        await openWindow(page);
        await page.waitForSelector(tid('play-share-reopened'));
        await shoot(t, page, '0304-qr-again-1300x600.png');
        await load();
        await closeClass();
        await openWindow(page);
        is('A2 読みこみなおしても、同じ合言葉が見える', (await page.locator(tid('play-share-code')).innerText()).replace(' ', ''), share.code);
        await page.click(tid('play-share-stop'));
        await page.waitForSelector(tid('play-share-issue'));
        is('A8 やめると開けない', await stateOf(share.shareId), 404);

        await checkReplaced(t, page, c1);
        await checkStillOpen(t, page);

        // やめたあと、その場で出しなおす。席の外で使えなくなったら、開きなおしたときに分かる
        const second = await issue(page);
        is('出しなおしたものは開ける', await stateOf(second.shareId), 200);
        await page.click(tid('play-share-close'));
        await setPlayShare(t, false);
        is('A8 切にすると、すぐ開けない', await stateOf(second.shareId), 404);
        await openWindow(page);
        await page.locator(`${tid('play-share-modal')} [role="status"]`).waitFor();
        await page.click(tid('play-share-issue'));
        await page.waitForSelector(ALERT);
        t.check('A1 切のあと出そうとすると、わけが出る', (await page.locator(ALERT).innerText()).includes('切'));
        await page.click(tid('play-share-cancel'));
        is('A1 閉じると、メニューからも消える', await hasEntry(page), false);

        // クラスから出る
        await setPlayShare(t, true);
        await load();
        await closeClass();
        await openWindow(page);
        const third = await issue(page);
        await page.click(tid('play-share-close'));
        const keep = await page.evaluate(() => window.localStorage.getItem('smalruby:classroom'));
        t.check('出しているあいだは、端末に残る', keep.includes(third.code));
        await page.click(tid('classroom-menu-button'));
        await page.click(tid('classroom-leave'));
        await page.click(tid('classroom-leave-confirm'));
        await page.waitForSelector(tid('classroom-join-code-input'));
        is('A8 クラスから出ると開けない', await stateOf(third.shareId), 404);
        await closeClass();
        is('A1 参加していなければ、出ない', await hasEntry(page), false);
        t.check('端末のどこにも合言葉が残らない', !(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes(third.code));
    },

    teacher: async (t) => {
        const [c1] = t.ids;
        const is = (what, actual, expected) => t.check(what, actual === expected, `${actual}`);
        const { page } = t;
        // クラスの設定
        await t.click('classroom-board-class-settings');
        await t.see('classroom-class-play-share');
        is('A1 古いクラス（設定が無い）は切', await page.locator(tid('classroom-class-play-share')).getAttribute('aria-checked'), 'false');
        await t.click('classroom-class-play-share');
        await t.see('classroom-class-play-share-unsaved');
        await shoot(t, page, '0305-class-settings-1300x600.png');
        await Promise.all([
            page.waitForResponse((r) => r.request().method() === 'PATCH' && /\/classroom-groups\//.test(r.url())),
            t.click('classroom-class-settings-save'),
        ]);
        const { groups } = await api('GET', '/classroom-groups');
        is('A1 保存される', groups.find((g) => g.groupId === t.group.groupId).playShare.enabled, true);

        // 2 人の生徒が、同じ名前で出しておく
        const { joinCode } = await api('GET', `/classrooms/${c1}`);
        const sb3 = await page.evaluate(async () => {
            const blob = await window.smalruby.vm.saveProjectSb3();
            return [...new Uint8Array(await blob.arrayBuffer())];
        });
        for (const seatNumber of [7, 8]) {
            const { sessionToken } = await askAsStudent('POST', '/classrooms/join', { joinCode, seatNumber });
            const made = await askAsStudent('POST', `/classrooms/${c1}/submissions`, { projectName: 'おみくじ', projectNameWritten: true, screenshotCount: 0 }, sessionToken);
            await fetch(made.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(sb3) });
        }

        // メンバーから開く
        await t.click('classroom-board-tab-classwork');
        await t.click(`classroom-board-row-toggle-${c1}`);
        await t.click(`classroom-board-open-${c1}`);
        await t.click('classroom-tab-members');
        await t.click('classroom-member-seat-07');
        await t.click('classroom-member-detail-open');
        await t.see('classroom-teacher-work-bar');
        await openWindow(page);
        await checkCancel(t, page);
        const first = await issue(page);
        is('A12 メンバーから開いた作品で出せる（題は生徒が書いた名前）', first.projectName, 'おみくじ');
        is('A12 開ける', await stateOf(first.shareId), 200);
        await shoot(t, page, '0306-teacher-qr-1300x600.png');
        await t.click('play-share-close');

        // 採点から開く
        await t.click('classroom-teacher-work-bar-back');
        await t.click('classroom-breadcrumb-class-list');
        await t.click(`classroom-class-evaluate-${t.group.groupId}`);
        await t.click(`classroom-gradebook-open-${c1}`);
        await t.click('classroom-eval-load');
        await t.see('classroom-eval-result');
        await t.click(`classroom-eval-cell-button-7-${c1}`);
        await t.click('classroom-eval-detail-open-work');
        await t.see('classroom-teacher-work-bar');
        await openWindow(page);
        await t.see('play-share-reopened');
        await t.click('play-share-stop');
        const second = await issue(page);
        is('A12 採点から開いた作品で出せる', await stateOf(second.shareId), 200);
        is('A8 前のものは開けない', await stateOf(first.shareId), 404);
        await t.click('play-share-close');

        // 別の生徒の作品を開いたら、前の生徒の QR コードを出さない
        await t.click('classroom-teacher-work-bar-back');
        await t.click(`classroom-eval-cell-button-8-${c1}`);
        await t.click('classroom-eval-detail-open-work');
        await t.see('classroom-teacher-work-bar');
        await openWindow(page);
        await t.see('play-share-confirm');
        is('A12 別の生徒の作品では、前の生徒の QR コードが出ない', await page.locator(tid('play-share-code')).count(), 0);
        await t.click('play-share-cancel');
        is('A12 出すまでは、前のものがまだ開ける', await stateOf(second.shareId), 200);

        // ほかの作品を読みこんだら、出ない
        await page.evaluate(async () => {
            const { vm } = window.smalruby;
            await vm.loadProject(await (await vm.saveProjectSb3()).arrayBuffer());
        });
        await sleep(500);
        is('A12 ほかの作品では出ない', await hasEntry(page), false);
        await setPlayShare(t, false);
        is('A8 切にすると、先生のものも開けない', await stateOf(second.shareId), 404);
    },
};

const rounds = [{ name: '第1時', topic: '双方向', days: 0 }];
await runScenes(
    Object.fromEntries(
        Object.entries(SCENES).map(([name, scene]) => [
            name,
            (t) => scene({ ...t, shotPath: (file) => fileURLToPath(new URL(`../../tmp/verify-play-share-e2e/${file}`, import.meta.url)) }),
        ]),
    ),
    { student: { rounds, linked: false }, teacher: { rounds, linked: false } },
);
