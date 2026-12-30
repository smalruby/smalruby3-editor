// メッシュブーストのロケット（#5222）の画面を確かめる。30 秒ほどで終わる。
// クラスの API とメッシュのサーバーには送らない（課題への参加は localStorage、メッシュの接続とブーストは
// 画面の中の本物の拡張の状態を直接変える）。サーバーを通した確認は verify-mesh-v2-boost.mjs。
// 使い方: BASE_URL=https://preview.smalruby.app/<slug>/ node verify-mesh-boost-screen.mjs
import { mkdirSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8601/';
const SHOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '.screenshots');
mkdirSync(SHOT_DIR, { recursive: true });

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    headless: process.env.HEADLESS !== 'false',
    channel: process.env.CHANNEL || undefined,
});

let failed = false;
const check = (name, ok, detail = '') => {
    if (!ok) failed = true;
    console.log(`${ok ? '✓' : '✗'} ${name} ${detail}`);
};

const ROCKET = '[data-testid^="mesh-boost-"]';
const BOOSTING = '[data-testid="mesh-boost-boosting"]';
const RESTING = '[data-testid="mesh-boost-resting"]';

const open = async ({ viewport, colorScheme = 'light', joined = true, mobile = false }) => {
    const context = await browser.newContext({ viewport, colorScheme, hasTouch: mobile, isMobile: mobile });
    const page = await context.newPage();
    page.on('pageerror', (error) => check('画面のエラーが無い', false, error.message));
    await page.route('**/graphql', (route) => route.abort());
    await page.route('**/classrooms/**', (route) => route.fulfill({ json: { valid: true } }));
    if (joined) {
        await page.addInitScript(() => {
            if (window.top !== window) return; // Google のログインなどの iframe では書けない
            const session = {
                classroomId: 'c1',
                className: '技術',
                assignmentName: 'メッシュ',
                joinCode: 'abc234',
                role: 'student',
                seatNumber: 7,
                memberId: 'seat-07',
                sessionToken: 'stub',
                joinedAt: new Date().toISOString(),
            };
            window.localStorage.setItem('smalruby:classroom', JSON.stringify(session));
        });
    }
    const url = new URL(BASE_URL);
    url.search = '?no_beforeunload=1&locale=ja&tab=ruby&class_hours=sun-sat%2000:00-24:00';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.smalruby && window.smalruby.vm, null, { timeout: 60000 });
    await page.evaluate(async () => {
        await window.smalruby.vm.extensionManager.loadExtensionURL('meshV2');
        const mesh = window.smalruby.vm.runtime.peripheralExtensions.meshV2;
        mesh.meshService.groupId = 'g1';
        mesh.setConnectionState('connected');
    });
    await page.waitForTimeout(500);
    return page;
};
const service = (page, fn, arg) =>
    page.evaluate(
        ([body, value]) =>
            new Function('service', 'value', body)(
                window.smalruby.vm.runtime.peripheralExtensions.meshV2.meshService,
                value,
            ),
        [fn, arg],
    );
const contextOf = (page) => service(page, 'return service._boostContext');
const header = (page) => page.locator('[class*="stage-header_stage-header-wrapper"]').first();
const enterFullScreen = (page) => page.locator('[class*="stage-header_right-section"] button').click();
const shot = (page, name) => page.screenshot({ path: resolve(SHOT_DIR, `${name}.png`) });

const run = async ({ name, viewport, colorScheme }) => {
    const page = await open({ viewport, colorScheme });
    const label = (text) => `[${name}] ${text}`;
    const before = await header(page).innerHTML();
    await service(page, "service._startOwnBoost('auto')");
    await page.waitForTimeout(200);
    check(label('ふだんの画面はブースト中も同じ'), (await header(page).innerHTML()) === before);
    check(label('課題に入っていると知らせる'), JSON.stringify(await contextOf(page)) === '{"inAssignment":true,"fullScreen":false}');

    await enterFullScreen(page);
    await page.locator(BOOSTING).waitFor();
    check(label('全画面と知らせる'), (await contextOf(page)).fullScreen);
    check(label('3分'), (await page.locator(BOOSTING).innerText()).replace(/\s/g, '') === '3分');
    const boxes = await page.evaluate(() => {
        const row = document.querySelector('[data-testid^="mesh-boost-"]').parentElement;
        const band = document.querySelector('[class*="stage-header-wrapper-overlay"]').getBoundingClientRect();
        const items = [...row.children].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
        return {
            order: [...row.children].findIndex((el) => el.matches('[data-testid^="mesh-boost-"]')),
            overlap: items.some((r, i) => i > 0 && r.left < items[i - 1].right - 0.5),
            outside: items.some((r) => r.top < band.top || r.bottom > band.bottom),
        };
    });
    check(label('旗・停止の次で、重ならず、帯からはみ出さない'), boxes.order === 1 && !boxes.overlap && !boxes.outside, JSON.stringify(boxes));
    await shot(page, `boost-boosting-${name}`);

    await service(page, 'service._setBoostEnd(value)', 119000);
    await page.waitForTimeout(1300);
    check(label('2分'), (await page.locator(BOOSTING).innerText()).replace(/\s/g, '') === '2分');
    await service(page, 'service._setBoostEnd(value)', 1000);
    await page.locator(RESTING).waitFor();
    await shot(page, `boost-resting-${name}`);
    check(label('アラートを出さない'), (await page.locator('[class*="alert_alert_"]').count()) === 0);
    await page.locator(RESTING).focus();
    await page.keyboard.press('Enter');
    await page.locator(BOOSTING).waitFor();
    check(label('押すと、また始まる'), await service(page, "return service.isBoosting() && service._boostSignal.kind === 'manual'"));
    const focused = await page.evaluate(() => document.activeElement.dataset.testid);
    check(label('フォーカスは全画面をやめるボタンへ'), focused === 'stage-header-unfullscreen', focused);

    await page.locator('[data-testid="stage-header-unfullscreen"]').click();
    await page.waitForTimeout(300);
    check(label('全画面をやめると消える'), (await page.locator(ROCKET).count()) === 0);
    check(label('全画面をやめたと知らせる'), !(await contextOf(page)).fullScreen);
    await page.context().close();
};

const runOutside = async () => {
    const page = await open({ viewport: { width: 1280, height: 800 }, joined: false });
    await service(page, "service._startOwnBoost('auto')");
    await enterFullScreen(page);
    await page.waitForTimeout(300);
    check('課題に入っていなければ出さない', (await page.locator(ROCKET).count()) === 0);
    check('課題に入っていないと知らせる', !(await contextOf(page)).inAssignment);
    await page.context().close();
};

const runPhone = async () => {
    const page = await open({ viewport: { width: 844, height: 390 }, mobile: true });
    await service(page, "service._startOwnBoost('auto')");
    await page.locator('[aria-label="play"]').first().click();
    await page.waitForTimeout(500);
    check('スマホの再生の画面には出さない', (await page.locator(ROCKET).count()) === 0);
    // 課題に入っていることも見る（何も知らせていないときの初めの値と見分けるため）
    check('スマホの再生の画面を全画面と知らせない', JSON.stringify(await contextOf(page)) === '{"inAssignment":true,"fullScreen":false}');
    await page.context().close();
};

try {
    // ブラウザを重ねすぎないよう、2 つずつ
    const sizes = [
        { name: '1280x800', viewport: { width: 1280, height: 800 } },
        { name: 'dark-1280x800', viewport: { width: 1280, height: 800 }, colorScheme: 'dark' },
        { name: 'ipad-1024x768', viewport: { width: 1024, height: 768 } },
        { name: 'ipad-portrait-768x1024', viewport: { width: 768, height: 1024 } },
    ];
    await Promise.all(sizes.slice(0, 2).map(run));
    await Promise.all(sizes.slice(2).map(run));
    await Promise.all([runOutside(), runPhone()]);
} catch (error) {
    check('途中で止まった', false, error.stack);
} finally {
    await browser.close();
}
process.exit(failed ? 1 : 0);
