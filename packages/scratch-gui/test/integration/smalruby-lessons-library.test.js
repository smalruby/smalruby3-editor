/**
 * Integration tests for the lessons library (レッスン表) and the "Lessons" menu-bar entry.
 * メニューから開く → チャレンジを押す → レッスンモード（課題バー）→ やめる → レッスン表にもどる、
 * と、記録（localStorage）に合わせた「できた」と進み具合の表示。
 */
import path from 'path';
import { Key } from 'selenium-webdriver';
import SeleniumHelper from '../helpers/selenium-helper';

const { findByXpath, getDriver, getLogs, loadUri, waitForLoadingFinished } = new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');

const CHALLENGE_ID = 'blocks-l1-click-say';
const PROGRESS_KEY = 'smalruby:lessonProgress';

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

let driver;

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const countByTestId = (d, testId) =>
    d.executeScript(`return document.querySelectorAll('[data-testid="${testId}"]').length`);

const textByTestId = (d, testId) =>
    d.executeScript(`return document.querySelector('[data-testid="${testId}"]').textContent`);

// コースの見出しの「n / m」（コース全体の進み具合）
const courseProgressText = (d) => textByTestId(d, 'lessons-library-course-progress-text');

const visibleChallengeIds = (d) =>
    d.executeScript(
        `return Array.from(document.querySelectorAll('[data-testid^="lessons-library-challenge-blocks"]'))
            .map(el => el.dataset.testid.replace('lessons-library-challenge-', ''));`,
    );

// lessonId は 11 のチャレンジが 1 つのレッスンだったころの値（読むときに今の定義で読みかえる・#1529）
const record = (completedAt) => ({ completedAt, courseId: 'kyou-kara-programmer', lessonId: 'blocks-l1' });

describe('Smalruby Lessons Library', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('menu bar → library → challenge → lesson mode → quit → back to the library', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await waitForLoadingFinished();
        await driver.executeScript(`window.localStorage.removeItem(${JSON.stringify(PROGRESS_KEY)})`);

        // 「レッスン」のボタン。はじめての人向けの吹き出しは出さない (#1512)
        await findByXpath(byTestId('menu-bar-lessons'));
        expect(await countByTestId(driver, 'lessons-tooltip')).toBe(0);
        expect(await countByTestId(driver, 'lessons-library')).toBe(0);

        await clickByTestId(driver, 'menu-bar-lessons');
        await findByXpath(byTestId('lessons-library'));
        expect(await courseProgressText(driver)).toBe('0 / 13');
        expect(await countByTestId(driver, 'lessons-library-challenge-done')).toBe(0);
        expect(await countByTestId(driver, 'lessons-library-course-done')).toBe(0);
        // 本文は不透明（青いオーバーレイが透けない）
        const bodyBackground = await driver.executeScript(
            `return getComputedStyle(document.querySelector('[data-testid="lessons-library"]')).backgroundColor`,
        );
        expect(bodyBackground).not.toBe('rgba(0, 0, 0, 0)');

        // 検索: 名前の部分一致。合うチャレンジだけ・合わないレッスンは隠す・無ければその旨
        const search = await driver.findElement({ css: '[data-testid="lessons-library-search"] input' });
        await search.sendKeys('quiz');
        await driver.sleep(300);
        expect(await visibleChallengeIds(driver)).toEqual(['blocks-l1-quiz']);
        expect(await countByTestId(driver, 'lessons-library-lesson-blocks-l1')).toBe(0);
        await search.sendKeys('zzz');
        await driver.sleep(300);
        expect(await textByTestId(driver, 'lessons-library-no-match')).toBe('No challenges match "quizzzz"');
        await driver.executeScript(`document.querySelector('[data-testid="lessons-library-search"] button').click()`);
        await driver.sleep(300);
        expect(await countByTestId(driver, 'lessons-library-no-match')).toBe(0);
        // レッスン 0 の 8 つ（コースの数には入れない・#2134）+ 13
        expect((await visibleChallengeIds(driver)).length).toBe(21);

        // チャレンジを押す → レッスン表が閉じてレッスンモードに入る
        await clickByTestId(driver, `lessons-library-challenge-${CHALLENGE_ID}`);
        await findByXpath(byTestId('lesson-task-bar'));
        await driver.sleep(1000);
        expect(await countByTestId(driver, 'lessons-library')).toBe(0);
        expect(await textByTestId(driver, 'lesson-task-bar-position')).toBe('3 of 4');

        // 別のタブが書いた記録のつもりで localStorage に 2 つ入れておく
        const progress = {
            version: 1,
            challenges: {
                'blocks-l1-click-say': record('2026-11-10T00:00:00.000Z'),
                'blocks-l1-repeat': record('2026-11-10T00:00:01.000Z'),
                'blocks-l1-quiz': record('2026-11-10T00:00:02.000Z'),
            },
        };
        await driver.executeScript(
            `window.localStorage.setItem(${JSON.stringify(PROGRESS_KEY)}, ${JSON.stringify(JSON.stringify(progress))})`,
        );

        // やめる → レッスン表にもどり、記録を取り込んで「できた」が出る
        await clickByTestId(driver, 'lesson-task-bar-quit');
        await findByXpath(byTestId('lessons-library'));
        await driver.sleep(500);
        expect(await countByTestId(driver, 'lesson-task-bar')).toBe(0);
        expect(await courseProgressText(driver)).toBe('3 / 13');
        expect(await countByTestId(driver, 'lessons-library-challenge-done')).toBe(3);
        expect(await countByTestId(driver, 'lessons-library-challenge-required')).toBe(0);

        // 既知の無害なログ (Google Drive の初期化失敗など) は getLogs() が除く
        expect(await getLogs()).toEqual([]);
    });

    test('lesson 0 and 1 fit in 1300×600 without scrolling, the later lessons are folded, and the cards are a color band + the name', async () => {
        await driver.manage().window().setRect({ width: 1300, height: 600 });
        await loadUri(`${uri}?no_beforeunload=1`);
        await waitForLoadingFinished();
        await driver.executeScript(`window.localStorage.removeItem(${JSON.stringify(PROGRESS_KEY)})`);
        await clickByTestId(driver, 'menu-bar-lessons');
        await findByXpath(byTestId('lessons-library'));
        await driver.sleep(500);

        // 最初に開くレッスン 0 と、次のレッスン 1 のカードがスクロールせずに見える（いちばん下のカードが画面の中）。
        const fit = await driver.executeScript(
            `const cards = Array.from(document.querySelectorAll(
                '[data-testid="lessons-library-lesson-blocks-l0"] [data-testid^="lessons-library-challenge-"], [data-testid="lessons-library-lesson-blocks-l1"] [data-testid^="lessons-library-challenge-"]'));
            return {
                innerHeight: window.innerHeight,
                bottom: Math.max(...cards.map(el => el.getBoundingClientRect().bottom)),
            };`,
        );
        expect(fit.bottom).toBeLessThanOrEqual(fit.innerHeight);

        // たたみ方（#2148）: はじめはレッスン 0 と 1 だけ開き、2・3 は 1 行にたたむ。見出しを押すと開く
        expect(
            await driver.executeScript(
                `return ['l0', 'l1', 'l2', 'l3'].map((id) =>
                    document.querySelector('[data-testid="lessons-library-lesson-blocks-' + id + '"]').dataset.expanded);`,
            ),
        ).toEqual(['true', 'true', 'false', 'false']);
        await clickByTestId(driver, 'lessons-library-lesson-toggle-blocks-l2');
        await clickByTestId(driver, 'lessons-library-lesson-toggle-blocks-l3');
        await driver.sleep(300);

        // 帯の色 = 多く使うブロックのなかまの色（#1543）。絵は無い。「きょうからプログラマー」のカードを見る
        // （下に「チャットをつくろう」のコースも並ぶ）
        const bands = await driver.executeScript(
            `return Array.from(document.querySelectorAll(
                '[data-testid="lessons-library-course-kyou-kara-programmer"] [data-testid^="lessons-library-lesson-blocks-l"]:not([data-testid="lessons-library-lesson-blocks-l0"]) [data-testid="lessons-library-card-band"]'))
                .map(el => [el.dataset.category, getComputedStyle(el).backgroundColor, el.getBoundingClientRect().width]);`,
        );
        expect(bands.map(([category]) => category)).toEqual([
            'sound',
            'motion',
            'looks',
            'control',
            'motion',
            'control',
            'sensing',
            'sensing',
            'variables',
            'events',
            'motion',
            'extensions',
            'lists',
        ]);
        expect(bands[0][1]).toBe('rgb(207, 99, 207)');
        expect(bands[1][1]).toBe('rgb(76, 151, 255)');
        bands.forEach(([, , width]) => expect(width).toBe(10));
        expect(await countByTestId(driver, 'lessons-library-card-art')).toBe(0);
    });

    test('the genre links fit in one row at 1300x600 and the cards wrap at 800x600 (#3286)', async () => {
        await driver.manage().window().setRect({ width: 1300, height: 600 });
        await loadUri(`${uri}?no_beforeunload=1`);
        await waitForLoadingFinished();
        await clickByTestId(driver, 'menu-bar-lessons');
        await findByXpath(byTestId('lessons-library-category-nav'));
        await driver.sleep(300);

        // 上の段はジャンルへのリンクだけ（点線のコースのボタンは無い）。全部が画面の中に見える
        const nav = await driver.executeScript(
            `const nav = document.querySelector('[data-testid="lessons-library-category-nav"]');
            const links = Array.from(nav.querySelectorAll('[data-testid^="lessons-library-category-nav-"]'));
            return {
                innerWidth: window.innerWidth,
                courseNav: Boolean(document.querySelector('[data-testid="lessons-library-course-nav"]')),
                links: links.map((el) => el.dataset.testid.replace('lessons-library-category-nav-', '')),
                maxRight: Math.max(...links.map((el) => el.getBoundingClientRect().right)),
                dashed: links.filter((el) => getComputedStyle(el).borderStyle === 'dashed').length,
                scroll: nav.scrollWidth - nav.clientWidth,
            };`,
        );
        expect(nav.courseNav).toBe(false);
        expect(nav.links).toEqual(['basics', 'sound-and-shapes', 'apps-and-games', 'hardware']);
        expect(nav.maxRight).toBeLessThanOrEqual(nav.innerWidth);
        expect(nav.dashed).toBe(0);
        expect(nav.scroll).toBeLessThanOrEqual(0);

        // ジャンルのリンクを押すと、そのジャンルに印が付く
        await clickByTestId(driver, 'lessons-library-category-nav-hardware');
        await driver.sleep(300);
        expect(
            await driver.executeScript(
                `return document.querySelector('[data-testid="lessons-library-category-nav-hardware"]')
                    .getAttribute('aria-current')`,
            ),
        ).toBe('true');

        // 800x600 でも、開いたレッスンのカードは画面の中で折り返す（はみ出さない）
        await driver.manage().window().setRect({ width: 800, height: 600 });
        await driver.sleep(500);
        const cards = await driver.executeScript(
            `const cards = Array.from(document.querySelectorAll('[data-testid^="lessons-library-challenge-blocks-"]'))
                .filter((el) => el.offsetParent !== null);
            return {
                innerWidth: window.innerWidth,
                count: cards.length,
                maxRight: Math.max(...cards.map((el) => el.getBoundingClientRect().right)),
                library: document.querySelector('[data-testid="lessons-library"]').getBoundingClientRect().width,
            };`,
        );
        expect(cards.count).toBeGreaterThan(0);
        expect(cards.maxRight).toBeLessThanOrEqual(cards.innerWidth);
        expect(cards.library).toBeLessThanOrEqual(cards.innerWidth);
        await driver.manage().window().setRect({ width: 1300, height: 600 });
    });

    test('the browser back button closes only the message window, then the library (#5183)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await waitForLoadingFinished();
        await findByXpath(byTestId('menu-bar-lessons'));
        await clickByTestId(driver, 'menu-bar-lessons');
        await findByXpath(byTestId('lessons-library-announcement'));

        // 窓のカードまでスクロールして、本物のクリックで開く
        const card = await driver.findElement({ css: '[data-testid="lessons-library-announcement"] button' });
        await driver.executeScript(`arguments[0].scrollIntoView({ block: 'center' })`, card);
        const cardTop = () => driver.executeScript(`return arguments[0].getBoundingClientRect().top`, card);
        const topBefore = await cardTop();
        const openMessage = async () => {
            await card.click();
            await findByXpath(byTestId('lessons-library-message'));
        };
        const goBack = async () => {
            await driver.executeScript('window.history.back()');
            await driver.sleep(500);
        };

        await openMessage();
        await goBack();
        expect(await countByTestId(driver, 'lessons-library-message')).toBe(0);
        expect(await countByTestId(driver, 'lessons-library')).toBe(1);
        expect(await cardTop()).toBeCloseTo(topBefore, 0);
        expect(await driver.executeScript(`return document.activeElement === arguments[0]`, card)).toBe(true);

        await goBack();
        expect(await countByTestId(driver, 'lessons-library')).toBe(0);
        // エディターのページに残っている
        expect(await countByTestId(driver, 'menu-bar-lessons')).toBe(1);
    });

    // Safari の UA のとき、react-modal は自分でフォーカスを動かす（headless の既定の UA も Safari と見なされる）
    test.each([
        [
            'Chrome',
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
        ],
        [
            'Safari',
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
                'Version/18.0 Safari/605.1.15',
        ],
    ])('the message window can be used with the keyboard only (%s, #5186)', async (_name, userAgent) => {
        const originalUserAgent = await driver.executeScript('return navigator.userAgent');
        await driver.sendDevToolsCommand('Network.setUserAgentOverride', { userAgent });
        try {
            await loadUri(`${uri}?no_beforeunload=1`);
            await waitForLoadingFinished();
            await findByXpath(byTestId('menu-bar-lessons'));
            await clickByTestId(driver, 'menu-bar-lessons');
            await findByXpath(byTestId('lessons-library-announcement'));
            expect(await driver.executeScript('return navigator.userAgent')).toBe(userAgent);

            const card = await driver.findElement({ css: '[data-testid="lessons-library-announcement"] button' });
            const press = (...keys) =>
                driver
                    .actions()
                    .sendKeys(...keys)
                    .perform();
            const pressShiftTab = () =>
                driver.actions().keyDown(Key.SHIFT).sendKeys(Key.TAB).keyUp(Key.SHIFT).perform();
            const focusIsInWindow = () =>
                driver.executeScript(
                    `return document.querySelector('[data-testid="lessons-library-message"]')
                        .closest('.scratch-editor-modal').contains(document.activeElement);`,
                );

            for (const closeKey of [Key.ENTER, Key.SPACE]) {
                await driver.executeScript(`arguments[0].focus()`, card);
                await press(Key.ENTER);
                await findByXpath(byTestId('lessons-library-message'));
                for (const pressKey of [() => press(Key.TAB), pressShiftTab, () => press(Key.TAB, Key.TAB)]) {
                    await pressKey();
                    expect(await focusIsInWindow()).toBe(true);
                }
                expect(await driver.executeScript(`return document.activeElement.getAttribute('aria-label')`)).toBe(
                    'Close',
                );
                await press(closeKey);
                await driver.sleep(300);
                // 窓だけが閉じ、同じキーでカードをもう一度押さない
                expect(await countByTestId(driver, 'lessons-library-message')).toBe(0);
                expect(await countByTestId(driver, 'lessons-library')).toBe(1);
                expect(await driver.executeScript(`return document.activeElement === arguments[0]`, card)).toBe(true);
            }
        } finally {
            await driver.sendDevToolsCommand('Network.setUserAgentOverride', { userAgent: originalUserAgent });
        }
    });

    test('?locale=ja-Hira opens the library in hiragana', async () => {
        await loadUri(`${uri}?no_beforeunload=1&locale=ja-Hira`);
        await waitForLoadingFinished();
        await driver.executeScript(`window.localStorage.removeItem(${JSON.stringify(PROGRESS_KEY)})`);

        await findByXpath(byTestId('menu-bar-lessons'));
        await clickByTestId(driver, 'menu-bar-lessons');
        await findByXpath(byTestId('lessons-library'));
        expect(await courseProgressText(driver)).toBe('0 / 13');
        expect(
            await driver.executeScript(
                `return document.querySelector('[data-testid="lessons-library-search"] input').placeholder`,
            ),
        ).toBe('けんさく');
        expect(await textByTestId(driver, 'lessons-library-lesson-blocks-l2')).toContain('えらんで たずねよう');
    });

    // 省略（…）された「関連する教材」の題の中の読み上げの文字が、レッスン表の中身を横に広げない。
    // ブラウザのウィンドウは 500px より狭くできないので、画面の大きさは DevTools で決める
    test.each(['ja', 'ja-Hira', 'en'])(
        'the library does not move sideways at the widths of phones (%s)',
        async (locale) => {
            const setPhone = (width, height) =>
                driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
                    width,
                    height,
                    deviceScaleFactor: 1,
                    mobile: true,
                });
            try {
                await setPhone(375, 667);
                await loadUri(`${uri}?no_beforeunload=1&locale=${locale}`);
                await findByXpath(byTestId('mobile-side-rail-menu'));
                await waitForLoadingFinished();
                await clickByTestId(driver, 'mobile-side-rail-menu');
                await findByXpath(byTestId('mobile-drawer-lessons'));
                await clickByTestId(driver, 'mobile-drawer-lessons');
                await findByXpath(byTestId('lessons-library-content'));
                // たたんだコースも開いて、全部のコースの「関連する教材」を出す
                await driver.executeScript(
                    `document.querySelectorAll('[data-testid^="lessons-library-course-toggle-"][aria-expanded="false"]')
                        .forEach((el) => el.click());`,
                );
                for (const [width, height] of [
                    [375, 667],
                    [360, 640],
                ]) {
                    await setPhone(width, height);
                    await driver.sleep(500);
                    const layout = await driver.executeScript(
                        `const content = document.querySelector('[data-testid="lessons-library-content"]');
                        const texts = Array.from(content.querySelectorAll('[data-testid="lesson-materials-text"]'));
                        return {
                            innerWidth: window.innerWidth,
                            overflow: content.scrollWidth - content.clientWidth,
                            hasOmittedMaterial: texts.some((el) => el.scrollWidth > el.clientWidth),
                        };`,
                    );
                    expect(layout).toEqual({ innerWidth: width, overflow: 0, hasOmittedMaterial: true });
                }
            } finally {
                await driver.sendDevToolsCommand('Emulation.clearDeviceMetricsOverride', {});
            }
        },
        60000,
    );
});
