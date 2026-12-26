// The Tab key does not go behind the full screen (#5105, docs/adr/0013-keep-tab-inside-the-full-screen.ja.md): the
// parts of the editor that the stage of the full screen covers are out of the order of Tab until it is left.
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, clickXpath, getDriver, getLogs, Key, loadUri } = seleniumHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

// more than the parts of any full screen here, so that the focus goes around at least once
const PRESSES = 16;

let driver;

const byTestId = (testId) => driver.findElement({ css: `[data-testid="${testId}"]` });

const exists = (css) => driver.executeScript('return document.querySelector(arguments[0]) !== null', css);

const existsByTestId = (testId) => exists(`[data-testid="${testId}"]`);

const waitFor = (fn, message) => driver.wait(fn, 10000, message);

// the part that has the focus, and whether the person sees it: the point at its center belongs to it
const focusedPart = () =>
    driver.executeScript(`
        const el = document.activeElement;
        if (!el || el === document.body || el === document.documentElement) return null;
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const name = el.dataset.testid || el.getAttribute('aria-label') || el.querySelector('img')?.alt;
        return {
            name: el.tagName.toLowerCase() + ':' + (name || String(el.getAttribute('class'))),
            seen: hit !== null && (el.contains(hit) || hit.contains(el)),
        };
    `);

const pressTab = async (backward) => {
    const actions = driver.actions();
    if (backward) await actions.keyDown(Key.SHIFT).sendKeys(Key.TAB).keyUp(Key.SHIFT).perform();
    else await actions.sendKeys(Key.TAB).perform();
};

// presses Tab over and over from the part, and gives what had the focus
const walk = async (element, { backward = false, presses = PRESSES } = {}) => {
    await driver.executeScript('arguments[0].focus()', element);
    const parts = [];
    for (let i = 0; i < presses; i++) {
        await pressTab(backward);
        const part = await focusedPart();
        if (part) parts.push(part);
    }
    return parts;
};

const expectTabStaysInFullScreen = async (...expectedNames) => {
    for (const backward of [false, true]) {
        const parts = await walk(await byTestId('stage-header-unfullscreen'), { backward });
        const hidden = parts.filter(({ seen }) => !seen).map(({ name }) => name);
        expect({ backward, hidden }).toEqual({ backward, hidden: [] });
        const names = parts.map(({ name }) => name);
        for (const name of expectedNames) expect(names).toContainEqual(expect.stringContaining(name));
    }
};

const enterFullScreen = async () => {
    await driver.findElement({ css: '[class*="stage-header_right-section"] button' }).click();
    await waitFor(() => existsByTestId('stage-header-unfullscreen'), 'The full screen was not shown');
};

const leaveFullScreen = async () => {
    await byTestId('stage-header-unfullscreen').click();
    await waitFor(() => exists('[class*="stage-header_right-section"]'), 'The full screen was not left');
};

describe('The Tab key in the full screen', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('stays in the full screen, and goes to all the parts again after it', async () => {
        await loadUri(uri);
        const greenFlagRow = () => driver.findElement({ css: '[class*="stage-header_right-section"] button' });
        const before = await walk(await greenFlagRow());
        // the fields of the sprite, right behind the full screen
        expect(before.map(({ name }) => name)).toContainEqual(expect.stringContaining('input:'));

        await enterFullScreen();
        await expectTabStaysInFullScreen('stage-header-unfullscreen');

        // the keys of the game still go to the project
        await driver.executeScript('document.activeElement.blur()');
        await driver.actions().keyDown(Key.ARROW_RIGHT).perform();
        expect(
            await driver.executeScript(
                `return window.smalruby.vm.runtime.ioDevices.keyboard.getKeyIsDown('right arrow')`,
            ),
        ).toBe(true);
        await driver.actions().keyUp(Key.ARROW_RIGHT).perform();

        await leaveFullScreen();
        expect(await walk(await greenFlagRow())).toEqual(before);
        expect(await getLogs()).toEqual([]);
    });

    test('goes to the answer field of the stage, and not behind the full screen', async () => {
        await loadUri(uri);
        await enterFullScreen();
        await driver.executeScript(`window.smalruby.vm.runtime.emit('QUESTION', 'name?')`);
        await waitFor(() => exists('[class*="question_question-input"] input'), 'The stage does not ask');
        await expectTabStaysInFullScreen('stage-header-unfullscreen', 'input:');
        expect(await getLogs()).toEqual([]);
    });

    test('does not go behind the console, to the slider of the stage', async () => {
        await loadUri(uri);
        await clickXpath('//button[@title="Add Extension"]');
        await clickText('Smalruby Koshien');
        await waitFor(() => existsByTestId('smalruby-console-button'), 'There is no button of the console');
        // the checkbox of a variable in the palette, and then "slider" in the menu of its monitor
        await waitFor(
            () =>
                driver.executeScript(`
                    const runtime = window.smalruby.vm.runtime;
                    const id = Object.keys(runtime.getTargetForStage().variables)[0];
                    if (!runtime.monitorBlocks.getBlock(id)) return false;
                    runtime.monitorBlocks.changeBlock({ id, element: 'checkbox', value: true });
                    return runtime.requestUpdateMonitor(new Map([['id', id], ['mode', 'slider']]));
                `),
            'The monitor of the variable was not shown',
        );
        await waitFor(() => exists('[class*="stage_monitor-wrapper"] input[type="range"]'), 'There is no slider');

        // without the console, the slider is a part of the full screen
        await enterFullScreen();
        await expectTabStaysInFullScreen('stage-header-unfullscreen', 'input:');
        await leaveFullScreen();

        await byTestId('smalruby-console-button').click();
        await waitFor(() => existsByTestId('smalruby-console'), 'The console was not shown');
        await enterFullScreen();
        await waitFor(() => existsByTestId('smalruby-console-close'), 'The console is not over the stage');
        await expectTabStaysInFullScreen('stage-header-unfullscreen', 'smalruby-console-close');

        await driver.executeScript(`window.smalruby.vm.runtime.emit('QUESTION', '')`);
        await waitFor(() => existsByTestId('smalruby-console-input'), 'The console does not ask');
        await expectTabStaysInFullScreen('stage-header-unfullscreen', 'smalruby-console-input');
        expect(await getLogs()).toEqual([]);
    });

    test('goes to the full screen and the side rail of the phone, which are on the screen', async () => {
        await loadUri(uri);
        await driver.manage().window().setRect({ width: 844, height: 490 });
        await waitFor(() => existsByTestId('mobile-side-rail'), 'The phone layout is not shown');
        // the notice of the phone layout is over the full screen until it is closed
        if (await existsByTestId('mobile-mode-notice-close')) await byTestId('mobile-mode-notice-close').click();
        await byTestId('mobile-side-rail-play').click();
        await waitFor(() => existsByTestId('stage-header-unfullscreen'), 'The play view was not shown');
        await expectTabStaysInFullScreen('stage-header-unfullscreen', 'mobile-side-rail-play');

        // the drawer still opens over the full screen, and Tab goes into it
        await byTestId('mobile-side-rail-menu').click();
        await waitFor(() => exists('[data-testid="mobile-drawer"][data-state="open"]'), 'The drawer was not opened');
        const names = (await walk(await byTestId('mobile-side-rail-menu'), { presses: 30 })).map(({ name }) => name);
        expect(names).toContainEqual(expect.stringContaining('mobile-drawer-close'));
        expect(await getLogs()).toEqual([]);
    });
});
