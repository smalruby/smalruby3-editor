// The practice game of the Smalruby Koshien in the right column (#3640, docs/design-system/code-tab.md
// 「甲子園の練習ゲームの右の列」): adding the extension makes the column the practice game, `>_` shows the
// console alone and closing it brings the game back, the strip shows the stage and the button brings the game
// back, and the green flag while the stage is shown shows the game. The Japanese tab shows the console, and
// leaving it brings back what the column showed before (#3741).
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, clickXpath, getDriver, getLogs, loadUri } = seleniumHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

let driver;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const existsByTestId = (testId) =>
    driver.executeScript(`return document.querySelector('[data-testid="${testId}"]') !== null`);

const clickByTestId = (testId) => driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

// the stage wrapper is kept in the tree but moved out of the column (stage.css `.hidden-for-console`)
const stageHidden = () =>
    driver.executeScript(
        `const el = document.querySelector('[class*="stage_stage-wrapper"]');` +
            `return !!el && getComputedStyle(el).visibility === 'hidden';`,
    );

const waitFor = (fn, message) => driver.wait(fn, 5000, message);

const isTabSelected = (testId) =>
    driver.executeScript(
        `return document.querySelector('[data-testid="${testId}"]')?.getAttribute('aria-selected') === 'true'`,
    );

const isCodeTabSelected = () =>
    driver.executeScript(`return document.querySelector('[role="tab"]')?.getAttribute('aria-selected') === 'true'`);

// to the Japanese tab (its column is the console, with no button of the game) and back to the Code tab
const throughJapaneseTab = async () => {
    await clickByTestId('gui-tab-japanese');
    await waitFor(() => isTabSelected('gui-tab-japanese'), 'The Japanese tab was not opened');
    await waitFor(() => existsByTestId('smalruby-console'), 'The Japanese tab did not show the console');
    expect(await existsByTestId('koshien-right-column-game')).toBe(false);
    expect(await existsByTestId('koshien-practice-game-button')).toBe(false);
    await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
    await waitFor(() => isCodeTabSelected(), 'The Code tab was not opened');
    await sleep(500);
};

const addKoshienExtension = async () => {
    await clickXpath('//button[@title="Add Extension"]');
    await clickText('Smalruby Koshien');
    await sleep(1000);
};

describe('Koshien practice game in the right column', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('the column shows the practice game, the console, and the stage in turn', async () => {
        await loadUri(uri);
        expect(await existsByTestId('koshien-practice-game-button')).toBe(false);

        // adding the extension: the column is the practice game, with no floating panel and no console
        await addKoshienExtension();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');
        expect(await existsByTestId('koshien-mock-panel')).toBe(false);
        expect(await existsByTestId('smalruby-console')).toBe(false);
        expect(await existsByTestId('koshien-practice-game-not-started')).toBe(true);
        expect(await existsByTestId('koshien-right-column-strip')).toBe(true);
        expect(await existsByTestId('koshien-practice-game-button')).toBe(true);
        expect(await stageHidden()).toBe(true);

        // `>_`: the console alone; closing it brings the game back
        await clickByTestId('smalruby-console-button');
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The game did not give way to the console',
        );
        expect(await existsByTestId('smalruby-console')).toBe(true);
        await clickByTestId('smalruby-console-button');
        await waitFor(
            () => existsByTestId('koshien-right-column-game'),
            'Closing the console did not bring the game',
        );

        // the strip: the stage and the sprites, with no strip; the button brings the game back
        await clickByTestId('koshien-right-column-show-targets');
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not show the stage',
        );
        expect(await existsByTestId('koshien-right-column-strip')).toBe(false);
        expect(await stageHidden()).toBe(false);
        await clickByTestId('koshien-practice-game-button');
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The button did not bring the game back');
        expect(await stageHidden()).toBe(true);

        // the green flag while the stage is shown shows the game
        await clickByTestId('koshien-right-column-show-targets');
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not show the stage',
        );
        await clickXpath('//img[@title="Go"]');
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The green flag did not show the game');

        expect(await getLogs()).toEqual([]);
    });

    test('leaving the Japanese tab brings back the game, the stage, or the console as before', async () => {
        await loadUri(`${uri}?locale=ja`);
        await clickByTestId('extension-button');
        await clickText('スモウルビー甲子園');
        await sleep(1000);
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');

        // the game
        await throughJapaneseTab();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The game did not come back');
        expect(await existsByTestId('smalruby-console')).toBe(false);

        // the stage the strip showed
        await clickByTestId('koshien-right-column-show-targets');
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not show the stage',
        );
        await throughJapaneseTab();
        await waitFor(async () => !(await stageHidden()), 'The stage did not come back');
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);
        expect(await existsByTestId('smalruby-console')).toBe(false);

        // the console opened with `>_`
        await clickByTestId('koshien-practice-game-button');
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The button did not bring the game back');
        await clickByTestId('smalruby-console-button');
        await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');
        await throughJapaneseTab();
        expect(await existsByTestId('smalruby-console')).toBe(true);
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);

        expect(await getLogs()).toEqual([]);
    });
});
