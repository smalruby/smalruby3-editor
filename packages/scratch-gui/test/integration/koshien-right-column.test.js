// The practice game of the Smalruby Koshien in the right column (#3640, docs/design-system/code-tab.md
// 「甲子園の練習ゲームの右の列」): adding the extension makes the column the practice game, `>_` shows the
// console alone and closing it brings back the game or the stage the person chose, the strip shows the stage and the
// button brings the game back, and the green flag keeps the stage the person chose (#4435). The Japanese tab shows
// the console first, with the button of the game (#4208), and leaving it brings back what the column showed before
// (#3741). The console and the game the person closed stay closed (#4435).
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, clickXpath, getDriver, getLogs, Key, loadUri } = seleniumHelper;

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

// to the Japanese tab (its column is the console first, with the button of the game #4208) and back to the Code tab
const throughJapaneseTab = async () => {
    await clickByTestId('gui-tab-japanese');
    await waitFor(() => isTabSelected('gui-tab-japanese'), 'The Japanese tab was not opened');
    await waitFor(() => existsByTestId('smalruby-console'), 'The Japanese tab did not show the console');
    expect(await existsByTestId('koshien-right-column-game')).toBe(false);
    expect(await existsByTestId('koshien-practice-game-button')).toBe(true);
    await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
    await waitFor(() => isCodeTabSelected(), 'The Code tab was not opened');
    await sleep(500);
};

const addKoshienExtension = async () => {
    await clickXpath('//button[@title="Add Extension"]');
    await clickText('Smalruby Koshien');
    await sleep(1000);
};

// the place (x, y) of the green flag, the stop button, `>_` and the button of the practice game (if any)
const buttonPlaces = () =>
    driver.executeScript(`
        const at = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return [Math.round(r.x), Math.round(r.y)];
        };
        return {
            flag: at(document.querySelector('img[title="Go"]')),
            stop: at(document.querySelector('img[title="Stop"]')),
            console: at(document.querySelector('[data-testid="smalruby-console-button"]')),
            game: at(document.querySelector('[data-testid="koshien-practice-game-button"]')),
        };
    `);

const setStageSize = async (title) => {
    await clickXpath(`//*[@title="${title}"]`);
    await sleep(300);
};

// shows a match in the practice game, with the player in or out of the water, as the extension does
const showPracticeGame = async (inWater) => {
    await driver.executeScript(
        `
        const pawn = {
            x: 1, y: 1, score: 30, status: 'playing', dynamiteLeft: 2, bombLeft: 2,
            actionsUsed: 0, actionsLimit: 2, canMove: true, inWater: false,
        };
        window.smalruby.vm.runtime.emit('KOSHIEN_MOCK_STATE', {
            connected: true,
            strategy: 'goal',
            myMap: Array.from({ length: 17 }, () => Array(17).fill(-1)),
            game: {
                turn: 3,
                maxTurn: 50,
                over: false,
                goal: [15, 15],
                rows: Array(17).fill('0'.repeat(17)),
                pawns: [
                    { ...pawn, side: 1, isUser: true, name: 'player1', inWater: arguments[0] },
                    { ...pawn, side: 2, isUser: false, name: 'rival', x: 15 },
                ],
                fiend: { x: 8, y: 8, state: 'normal' },
            },
            journal: [{ turn: 1, kind: 'action', text: 'マップ取得 (1:1)' }],
        });
    `,
        inWater,
    );
    await sleep(100);
};

// the places of what must not move when the wide log is turned, and the heights of the pawns and of the journal
const practiceGamePlaces = () =>
    driver.executeScript(`
        const rect = (name) => {
            const el = document.querySelector('[data-testid="koshien-practice-game-' + name + '"]');
            const r = el.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height];
        };
        return {
            fixed: { board: rect('canvas'), turn: rect('turn'), wide: rect('wide-journal') },
            pawns: rect('pawns')[3],
            journal: rect('journal')[3],
        };
    `);

const STAGE_SIZES = ['Switch to small stage', 'Switch to middle stage', 'Switch to large stage'];
const WINDOWS = [
    { width: 1280, height: 800 },
    { width: 1300, height: 600 },
];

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

        // the green flag while the stage is shown keeps the stage the person chose (#4435)
        await clickByTestId('koshien-right-column-show-targets');
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not show the stage',
        );
        await clickXpath('//img[@title="Go"]');
        await sleep(500);
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);
        expect(await stageHidden()).toBe(false);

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

        // the Ruby tab keeps the console opened with `>_` too (#4732)
        await clickByTestId('gui-tab-ruby');
        await waitFor(() => isTabSelected('gui-tab-ruby'), 'The Ruby tab was not opened');
        await sleep(500);
        expect(await existsByTestId('smalruby-console')).toBe(true);
        await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
        await waitFor(() => isCodeTabSelected(), 'The Code tab was not opened');
        await sleep(500);
        expect(await existsByTestId('smalruby-console')).toBe(true);
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);

        expect(await getLogs()).toEqual([]);
    });

    // docs/design-system/code-tab.md「タブを移ったとき」: the Japanese tab shows the console first, and the button
    // of the game turns its column into the practice game, as in the Code tab (#4208)
    test('the button shows the practice game in the Japanese tab too', async () => {
        await loadUri(`${uri}?locale=ja`);
        await clickByTestId('extension-button');
        await clickText('スモウルビー甲子園');
        await sleep(1000);
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');

        await clickByTestId('gui-tab-japanese');
        await waitFor(() => isTabSelected('gui-tab-japanese'), 'The Japanese tab was not opened');
        await waitFor(() => existsByTestId('smalruby-console'), 'The Japanese tab did not show the console');
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);

        // the button: the practice game with the strip, in place of the console
        await clickByTestId('koshien-practice-game-button');
        await waitFor(
            () => existsByTestId('koshien-right-column-game'),
            'The button did not show the game in the Japanese tab',
        );
        expect(await existsByTestId('smalruby-console')).toBe(false);
        expect(await existsByTestId('koshien-right-column-strip')).toBe(true);

        // `>_`: the console alone; closing it brings the game back
        await clickByTestId('smalruby-console-button');
        await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);
        await clickByTestId('smalruby-console-button');
        await waitFor(
            () => existsByTestId('koshien-right-column-game'),
            'Closing the console did not bring the game',
        );
        expect(await existsByTestId('smalruby-console')).toBe(false);

        // back to the Code tab: the game stays
        await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
        await waitFor(() => isCodeTabSelected(), 'The Code tab was not opened');
        await sleep(500);
        expect(await existsByTestId('koshien-right-column-game')).toBe(true);
        expect(await existsByTestId('smalruby-console')).toBe(false);

        expect(await getLogs()).toEqual([]);
    });

    // the right column follows what the person did (#4435): the game and the console the person closed are not shown
    // again by `>_`, the tabs or the green flag
    test('the game and the console the person closed stay closed', async () => {
        await loadUri(`${uri}?locale=ja`);
        await clickByTestId('extension-button');
        await clickText('スモウルビー甲子園');
        await sleep(1000);
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');

        // the Japanese tab: the console, then the game with its button
        await clickByTestId('gui-tab-japanese');
        await waitFor(() => isTabSelected('gui-tab-japanese'), 'The Japanese tab was not opened');
        await waitFor(() => existsByTestId('smalruby-console'), 'The Japanese tab did not show the console');
        await clickByTestId('koshien-practice-game-button');
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The button did not show the game');

        // the game is closed (the strip): the stage and the sprites
        await clickByTestId('koshien-right-column-show-targets');
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not show the stage',
        );

        // `>_` shows the console, `>_` closes it: the stage, not the game
        await clickByTestId('smalruby-console-button');
        await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');
        await clickByTestId('smalruby-console-button');
        await waitFor(async () => !(await existsByTestId('smalruby-console')), '`>_` did not close the console');
        await sleep(500);
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);
        expect(await stageHidden()).toBe(false);

        // to the Code tab and back: the console the person closed and the game stay closed
        await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
        await waitFor(() => isCodeTabSelected(), 'The Code tab was not opened');
        await clickByTestId('gui-tab-japanese');
        await waitFor(() => isTabSelected('gui-tab-japanese'), 'The Japanese tab was not opened');
        await sleep(500);
        expect(await existsByTestId('smalruby-console')).toBe(false);
        expect(await existsByTestId('koshien-right-column-game')).toBe(false);

        // the person shows them again
        await clickByTestId('koshien-practice-game-button');
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The button did not show the game');
        await clickByTestId('smalruby-console-button');
        await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');

        expect(await getLogs()).toEqual([]);
    });

    // docs/adr/0012-let-space-switch-checkboxes.ja.md: a button of the column pressed by the mouse gives the keys back
    // to the project; pressed by the keyboard it keeps the focus (#4984)
    test('the buttons keep the focus only when they are pressed by the keyboard', async () => {
        await loadUri(uri);
        await addKoshienExtension();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');
        const findByTestId = (testId) => driver.findElement({ css: `[data-testid="${testId}"]` });
        const focused = () =>
            driver.executeScript(
                `return document.activeElement === document.body ? 'body' : document.activeElement.dataset.testid`,
            );

        // a real click of the mouse, not `element.click()`
        await findByTestId('smalruby-console-button').click();
        await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');
        expect(await focused()).toBe('body');
        await findByTestId('koshien-practice-game-button').click();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The game did not come back');
        expect(await focused()).toBe('body');

        await findByTestId('smalruby-console-button').sendKeys(Key.ENTER);
        await waitFor(() => existsByTestId('smalruby-console'), '`>_` was not pressed by Enter');
        expect(await focused()).toBe('smalruby-console-button');

        // the links of the strips go away when they are pressed: by the keyboard, the focus goes to the button that
        // brings the column back; by the mouse, the keys go to the project (#5017)
        await findByTestId('japanese-right-column-show-targets').sendKeys(Key.ENTER);
        await waitFor(async () => !(await existsByTestId('smalruby-console')), 'The strip did not hide the console');
        expect(await focused()).toBe('smalruby-console-button');
        await findByTestId('koshien-practice-game-button').click();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The game did not come back');
        await findByTestId('koshien-right-column-show-targets').sendKeys(Key.ENTER);
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not hide the practice game',
        );
        expect(await focused()).toBe('koshien-practice-game-button');
        await findByTestId('koshien-practice-game-button').click();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The game did not come back');
        await findByTestId('koshien-right-column-show-targets').click();
        await waitFor(
            async () => !(await existsByTestId('koshien-right-column-game')),
            'The strip did not hide the practice game',
        );
        expect(await focused()).toBe('body');
        expect(await getLogs()).toEqual([]);
    });

    // docs/adr/0012-let-space-switch-checkboxes.ja.md: the console of the full screen goes away with the button that
    // closes it: by the keyboard, the focus goes to a button of the bar of the full screen, not behind it (#5076)
    test('closing the console of the full screen by the keyboard keeps the focus in the bar', async () => {
        // a retry starts in the same browser, which remembers the Japanese mode at the end of the test: `>_` would stay
        await loadUri(uri);
        await driver.executeScript(`localStorage.removeItem('smalruby:dnclMode')`);
        await loadUri(`${uri}?locale=ja`);
        await clickByTestId('extension-button');
        await clickText('スモウルビー甲子園');
        await sleep(1000);
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');
        const findByTestId = (testId) => driver.findElement({ css: `[data-testid="${testId}"]` });
        const focused = () =>
            driver.executeScript(
                `return document.activeElement === document.body ? 'body' : document.activeElement.dataset.testid`,
            );
        const showConsoleInFullScreen = async () => {
            if (!(await existsByTestId('smalruby-console'))) await clickByTestId('smalruby-console-button');
            await waitFor(() => existsByTestId('smalruby-console'), 'The console was not shown');
            await driver.findElement({ css: '[class*="stage-header_right-section"] button' }).click();
            await waitFor(() => existsByTestId('smalruby-console-close'), 'The console is not over the stage');
        };
        const waitForClosed = () =>
            waitFor(async () => !(await existsByTestId('smalruby-console')), 'The console was not closed');
        const leaveFullScreen = async () => {
            await findByTestId('stage-header-unfullscreen').click();
            await waitFor(() => existsByTestId('koshien-practice-game-button'), 'The full screen was not left');
        };

        // only the Koshien: `>_` goes away with the console, so the focus goes to the button out of the full screen
        for (const testId of ['smalruby-console-close', 'smalruby-console-button']) {
            await showConsoleInFullScreen();
            await findByTestId(testId).sendKeys(Key.ENTER);
            await waitForClosed();
            expect(await existsByTestId('smalruby-console-button')).toBe(false);
            expect(await focused()).toBe('stage-header-unfullscreen');
            await leaveFullScreen();
        }
        // by the mouse, the keys go to the project
        await showConsoleInFullScreen();
        await findByTestId('smalruby-console-close').click();
        await waitForClosed();
        expect(await focused()).toBe('body');
        await leaveFullScreen();

        // the Japanese tab: `>_` stays, and the next Tab goes to the next button of the bar
        await clickByTestId('gui-tab-japanese');
        await waitFor(() => isTabSelected('gui-tab-japanese'), 'The Japanese tab was not opened');
        await sleep(500);
        await showConsoleInFullScreen();
        await findByTestId('smalruby-console-close').sendKeys(Key.ENTER);
        await waitForClosed();
        expect(await focused()).toBe('smalruby-console-button');
        await findByTestId('smalruby-console-button').sendKeys(Key.TAB);
        expect(await focused()).toBe('stage-header-unfullscreen');

        // the program waits for an answer: the stage that comes back asks for it, and its field keeps the focus
        await leaveFullScreen();
        await showConsoleInFullScreen();
        await driver.executeScript(`window.smalruby.vm.runtime.emit('QUESTION', '')`);
        await waitFor(() => existsByTestId('smalruby-console-input'), 'The console does not ask');
        await findByTestId('smalruby-console-close').sendKeys(Key.ENTER);
        await waitForClosed();
        expect(
            await driver.executeScript(
                `return document.activeElement.closest('[class*="question_question-input"]') !== null`,
            ),
        ).toBe(true);
        expect(await getLogs()).toEqual([]);
    });

    // docs/design-system/code-tab.md「右の列の幅」: the buttons next to the flag do not move (#4040)
    test('switching the column does not move the buttons next to the flag', async () => {
        await loadUri(uri);
        await addKoshienExtension();
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');
        for (const rect of WINDOWS) {
            await driver.manage().window().setRect(rect);
            await sleep(500);
            for (const size of STAGE_SIZES) {
                await setStageSize(size);
                const where = `${rect.width}x${rect.height}, ${size}`;
                const game = await buttonPlaces();
                expect({ where, game: game.game }).toEqual({ where, game: expect.any(Array) });

                await clickByTestId('koshien-right-column-show-targets');
                await waitFor(async () => !(await stageHidden()), 'The strip did not show the stage');
                await sleep(300);
                expect({ where, stage: await buttonPlaces() }).toEqual({ where, stage: game });

                await clickByTestId('smalruby-console-button');
                await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');
                await sleep(300);
                expect({ where, console: await buttonPlaces() }).toEqual({ where, console: game });

                await clickByTestId('smalruby-console-button');
                await waitFor(async () => !(await existsByTestId('smalruby-console')), 'The console was not closed');
                await clickByTestId('koshien-practice-game-button');
                await waitFor(() => existsByTestId('koshien-right-column-game'), 'The game did not come back');
                await sleep(300);
                expect({ where, back: await buttonPlaces() }).toEqual({ where, back: game });

                // the board, the scores and the texts stay in the column (with the small stage too)
                const fits = await driver.executeScript(`
                    const column = document.querySelector('[data-testid="koshien-right-column-game"]');
                    const game = document.querySelector('[data-testid="koshien-practice-game"]');
                    return game.getBoundingClientRect().right <= column.getBoundingClientRect().right + 1 &&
                        game.scrollWidth <= game.clientWidth + 1;
                `);
                expect({ where, fits }).toEqual({ where, fits: true });
            }
        }
        expect(await getLogs()).toEqual([]);
    });

    // docs/design-system/code-tab.md「ログを広げる」: the hidden pawns are still measured, so the board, the scores
    // and the switch stay where they are when the switch is turned off, even when the pawns became higher or lower
    // while the log was wide (#4221)
    test('turning the wide log off does not move the board after the pawns changed their height', async () => {
        await loadUri(`${uri}?locale=ja`);
        await clickByTestId('extension-button');
        await clickText('スモウルビー甲子園');
        await sleep(1000);
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The practice game is not in the column');
        // the Ruby tab puts the VM in window.smalruby
        await clickByTestId('gui-tab-ruby');
        await waitFor(() => driver.executeScript('return !!window.smalruby?.vm'), 'The VM is not exposed');
        await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
        await waitFor(() => isCodeTabSelected(), 'The Code tab was not opened');
        await waitFor(() => existsByTestId('koshien-right-column-game'), 'The game did not come back');

        const small = '小さいステージに切り替える';
        const middle = '中サイズのステージに切り替える';
        const large = '大きなステージに切り替え';
        const turnWideLog = async () => {
            await clickByTestId('koshien-practice-game-wide-journal');
            await sleep(100);
        };
        for (const rect of [
            { width: 1300, height: 600 },
            { width: 1920, height: 1080 },
        ]) {
            await driver.manage().window().setRect(rect);
            await sleep(500);
            for (const [from, to] of [
                [small, middle],
                [middle, large],
                [large, small],
            ]) {
                const where = `${rect.width}x${rect.height}, ${from} -> ${to}`;
                await setStageSize(from);
                await showPracticeGame(false);
                const shown = await practiceGamePlaces();
                await turnWideLog();
                const wide = await practiceGamePlaces();
                // the pawns give their place to the log, and nothing else moves
                expect({ where, higher: wide.journal > shown.journal }).toEqual({ where, higher: true });
                expect({ where, fixed: wide.fixed }).toEqual({ where, fixed: shown.fixed });

                // into the water, and the column as wide as the other stage: the lines of the pawns wrap differently
                await showPracticeGame(true);
                await setStageSize(to);
                const before = await practiceGamePlaces();
                await turnWideLog();
                const after = await practiceGamePlaces();
                expect({ where, fixed: after.fixed }).toEqual({ where, fixed: before.fixed });
                // the hidden pawns are laid out as the shown ones
                expect({ where, pawns: after.pawns }).toEqual({ where, pawns: before.pawns });
            }
        }
        expect(await getLogs()).toEqual([]);
    });

    test('without the Koshien, the console does not move the buttons next to the flag', async () => {
        await loadUri(uri);
        // the console extension shows `>_`
        await clickXpath('//button[@title="Add Extension"]');
        await clickXpath('//*[contains(@class, "library-item_library-item-name")][normalize-space(.)="Console"]');
        await sleep(1000);
        await waitFor(() => existsByTestId('smalruby-console-button'), '`>_` is not shown');
        if (await existsByTestId('smalruby-console')) {
            await clickByTestId('smalruby-console-button');
            await waitFor(async () => !(await existsByTestId('smalruby-console')), 'The console was not closed');
        }
        for (const rect of WINDOWS) {
            await driver.manage().window().setRect(rect);
            await sleep(500);
            for (const size of STAGE_SIZES) {
                await setStageSize(size);
                const where = `${rect.width}x${rect.height}, ${size}`;
                const stage = await buttonPlaces();
                await clickByTestId('smalruby-console-button');
                await waitFor(() => existsByTestId('smalruby-console'), '`>_` did not show the console');
                await sleep(300);
                expect({ where, console: await buttonPlaces() }).toEqual({ where, console: stage });
                await clickByTestId('smalruby-console-button');
                await waitFor(async () => !(await existsByTestId('smalruby-console')), 'The console was not closed');
            }
        }
        expect(await getLogs()).toEqual([]);
    });
});
