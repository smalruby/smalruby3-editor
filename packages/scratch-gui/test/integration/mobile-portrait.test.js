/**
 * 縦向きのスマホで「このまま使う」を押したあとの画面（#4833）。
 *   - 「ウェルカムをもう一度見る」でウェルカムが出て、ボタンが画面に収まる。
 *   - ウェルカムの 3 枚のカードが、縦向きでも横向きでも枠からはみ出さない（#4923）。
 *   - 「いまはスマホ用の画面です」の知らせが、1 字ずつ折れて画面をふさがない。
 * 文の折れ方は実際のレイアウトで決まるので、ブラウザで測る。
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { clickXpath, findByXpath, getDriver } = new SeleniumHelper();

const uri = process.env.ROOT_URL ?? `file://${path.resolve(__dirname, '../../build/index.html')}`;

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

let driver;

// ウィンドウの最小の幅より狭くできるよう、画面の大きさを DevTools で上書きする
const setScreen = (width, height) =>
    driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
    });

const openEditor = async (width, height, { locale = 'ja', params = '' } = {}) => {
    const editorUri = `${uri}?no_beforeunload=1&locale=${locale}${params}`;
    await setScreen(width, height);
    await driver.sendDevToolsCommand('Emulation.setScrollbarsHidden', { hidden: true });
    // 前の試験で「このまま使う」や知らせを閉じた記録を消してから開く
    await driver.get(editorUri);
    await driver.executeScript('window.localStorage.clear(); window.sessionStorage.clear();');
    await driver.get(editorUri);
    await findByXpath(byTestId('mobile-mode-notice'));
};

const count = (testId) =>
    driver.executeScript(`return document.querySelectorAll('[data-testid="${testId}"]').length;`);

// ドロワーは横から出てくるので、途中の位置を押さないよう、スクリプトで押す
const clickByScript = async (testId) =>
    driver.executeScript('arguments[0].click();', await findByXpath(byTestId(testId)));

// 要素が画面の中にあり、真ん中がほかのものに隠れていない（押せる）か
const usable = (testIds) =>
    driver.executeScript(
        `return arguments[0].filter((testId) => {
            const el = document.querySelector('[data-testid="' + testId + '"]');
            const r = el.getBoundingClientRect();
            if (r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight) return false;
            const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            return el.contains(at);
        });`,
        testIds,
    );

// 文の行ごとの四角から、要素の中の文の行の数を数える
const countLines = (selector) =>
    driver.executeScript(
        `const range = document.createRange();
        range.selectNodeContents(document.querySelector(arguments[0]));
        return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;`,
        selector,
    );

// ウェルカムの 3 枚のカードの置かれ方。
// left / right: 枠とカードの左右のあいだ、cut: 端が切れているか、下に隠れて見えない文、
// scrolls: カードの列が横に動く幅
const measureWelcomeCards = () =>
    driver.executeScript(
        `const modal = document.querySelector('[data-testid="welcome-modal"]');
        const box = (el) => el.getBoundingClientRect();
        const frame = box(modal.querySelector('[data-testid="welcome-modal-header"]'));
        const cards = Array.from(modal.querySelectorAll('h3')).map((h) => h.parentElement);
        const list = cards[0].parentElement;
        const bottom = box(list.parentElement).bottom;
        const cut = cards.flatMap((card) =>
            Array.from(card.querySelectorAll('h3, p'))
                .filter((el) => {
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    const text = box(range);
                    return text.left < box(card).left || text.right > box(card).right || text.bottom > bottom;
                })
                .map((el) => el.textContent),
        );
        return {
            cards: cards.length,
            cut,
            left: box(cards[0]).left - frame.left,
            right: frame.right - box(cards[cards.length - 1]).right,
            scrolls: list.scrollWidth - list.clientWidth,
            widths: cards.map((card) => box(card).width),
        };`,
    );

const measureNotice = async () => ({
    height: await driver.executeScript(
        `return document.querySelector('[data-testid="mobile-mode-notice"]').getBoundingClientRect().height;`,
    ),
    lines: await countLines('[data-testid="mobile-mode-notice"] > :first-child'),
});

const NOTICE_BUTTONS = ['mobile-mode-notice-switch', 'mobile-mode-notice-dismiss', 'mobile-mode-notice-close'];
const WELCOME_BUTTONS = ['welcome-modal-start-lessons', 'welcome-modal-learn-more', 'welcome-modal-later'];
const PRIMARY_BUTTON = '[data-testid="welcome-modal-start-lessons"]';

describe('the editor on a phone held in portrait', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test.each([
        [320, 568],
        [375, 667],
        [414, 896],
    ])('shows the notice and the welcome after "use as is" at %ix%i', async (width, height) => {
        await openEditor(width, height);
        await clickXpath(byTestId('mobile-orientation-gate-dismiss'));

        const notice = await measureNotice();
        expect(notice.lines).toBeLessThanOrEqual(3);
        expect(notice.height).toBeLessThan(height / 4);
        expect(await usable(NOTICE_BUTTONS)).toEqual(NOTICE_BUTTONS);
        await clickXpath(byTestId('mobile-mode-notice-dismiss'));

        await clickXpath(byTestId('mobile-side-rail-menu'));
        await clickByScript('mobile-drawer-toggle-help');
        await clickByScript('mobile-drawer-help-show-welcome');
        await findByXpath(byTestId('welcome-modal'));
        expect(await usable(WELCOME_BUTTONS)).toEqual(WELCOME_BUTTONS);
        // 主ボタンの文字が折れない
        expect(await countLines(PRIMARY_BUTTON)).toBe(1);
        await clickXpath(byTestId('welcome-modal-later'));
        expect(await count('welcome-modal')).toBe(0);
    });

    // ダイアログは開いたまま、画面の大きさだけを変えて測る
    test.each(['ja', 'ja-Hira', 'en'])('keeps the three welcome cards inside the dialog (%s)', async (locale) => {
        await openEditor(320, 568, { locale, params: '&welcome=1' });
        await clickXpath(byTestId('mobile-orientation-gate-dismiss'));
        await findByXpath(byTestId('welcome-modal'));

        for (const [width, height] of [
            [320, 568],
            [375, 667],
            [414, 896],
            [500, 800],
            [568, 320],
            [667, 375],
            [844, 390],
        ]) {
            await setScreen(width, height);
            await driver.wait(() => driver.executeScript('return window.innerWidth === arguments[0];', width), 5000);
            const { cards, cut, left, right, scrolls, widths } = await measureWelcomeCards();
            // 落ちたときにどの画面か分かるよう、画面の大きさも比べる
            expect({
                screen: `${width}x${height}`,
                cards,
                cut,
                insideWithEvenMargins: left >= 8 && Math.abs(left - right) < 1,
                sameWidth: Math.max(...widths) - Math.min(...widths) < 1,
                scrolls,
                usable: await usable(WELCOME_BUTTONS),
                // 縦向きでは主ボタンの文字が折れない（横向きは言語によって 2 行になる）
                primaryInOneLine: width > height || (await countLines(PRIMARY_BUTTON)) === 1,
            }).toEqual({
                screen: `${width}x${height}`,
                cards: 3,
                cut: [],
                insideWithEvenMargins: true,
                sameWidth: true,
                scrolls: 0,
                usable: WELCOME_BUTTONS,
                primaryInOneLine: true,
            });
        }
    });

    test('keeps the notice in one row in landscape (568x320)', async () => {
        await openEditor(568, 320);
        expect(await count('mobile-orientation-gate')).toBe(0);
        const notice = await measureNotice();
        expect(Math.round(notice.height)).toBe(52);
        expect(await usable(NOTICE_BUTTONS)).toEqual(NOTICE_BUTTONS);
    });
});
