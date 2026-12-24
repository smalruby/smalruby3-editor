import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

// Start in the usual mode whatever the test before left (`rubyMode=ruby`; a retried test starts after
// one that wrote in Japanese). The Ruby `x = 3` is "set x to 3", which the Japanese cannot write, and
// would keep the Japanese tab from being pressed in the tests after (lib/japanese-tab-lock.js): these
// tests are not of that lock (`japanese_tab_lock_minutes=0`).
const START_URI = `${uri}?locale=ja&rubyMode=ruby&japanese_tab_lock_minutes=0`;

const getMonacoLanguage = (d) =>
    d.executeScript('return window.monacoEditor && window.monacoEditor.getModel().getLanguageId()');

const waitForMonacoLanguage = (d, expected) =>
    d.wait(
        async () => (await getMonacoLanguage(d)) === expected,
        10000,
        `Monaco language did not become "${expected}"`,
    );

const isTabSelected = (d, testId) =>
    d.executeScript(
        `return document.querySelector('[data-testid="${testId}"]')?.getAttribute('aria-selected') === 'true'`,
    );

const isCodeTabSelected = (d) =>
    d.executeScript(`return document.querySelector('[role="tab"]')?.getAttribute('aria-selected') === 'true'`);

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The blocks workspace, found through the React fiber of the Blocks container (as in
// palette-toggle-position.test.js), and what the palette shows.
const PALETTE_SCRIPT = `
    const fiberRoot = document.querySelector('.index_app_ZUgsL');
    const fiberKey = Object.keys(fiberRoot).find(k => k.startsWith('__reactContainer'));
    let blocksInst = null;
    function walk(fiber, depth) {
        if (!fiber || depth > 5000) return;
        const inst = fiber.stateNode;
        if (inst && typeof inst === 'object' && inst.workspace && inst.flyoutWorkspace) blocksInst = inst;
        if (fiber.child) walk(fiber.child, depth + 1);
        if (fiber.sibling) walk(fiber.sibling, depth + 1);
    }
    if (fiberKey) walk(fiberRoot[fiberKey].stateNode.current, 0);
    const ws = blocksInst && blocksInst.workspace;
    const palette = () => {
        const item = ws.getToolbox().getSelectedItem();
        return {
            category: item ? item.getName() : null,
            viewTop: Math.round(ws.getFlyout().getWorkspace().getMetrics().viewTop),
        };
    };
`;

const readPalette = (d) => d.executeScript(`${PALETTE_SCRIPT} return palette();`);

// Scroll a little into a category the Japanese palette does not have (the selection follows).
const selectLooksAndScroll = (d) =>
    d.executeScript(`${PALETTE_SCRIPT}
        const toolbox = ws.getToolbox();
        const item = toolbox.getToolboxItems().find(it => it.getId && it.getId() === 'looks');
        const flyout = ws.getFlyout();
        const top = flyout.getCategoryScrollPosition(item.getName()) * flyout.getWorkspace().scale;
        flyout.getWorkspace().scrollbar.setY(top + 40);
        return palette();
    `);

// Select "見た目" by scrolling a little into it, and read the palette once it settles.
const scrollIntoLooks = async (d) => {
    await selectLooksAndScroll(d);
    await pause(500);
    return readPalette(d);
};

// The palette is made a moment after the page is shown.
const waitForPalette = async (d) => {
    for (let tries = 0; tries < 30; tries++) {
        const made = await d.executeScript(
            `${PALETTE_SCRIPT} return Boolean(ws) && ws.getToolbox().getToolboxItems().some(it => it.getId() === 'looks');`,
        );
        if (made) return;
        await pause(500);
    }
    const seen = await d.executeScript(
        `${PALETTE_SCRIPT} return [location.href, Boolean(ws), ws && ws.getToolbox().getToolboxItems().map(it => it.getId()), localStorage.getItem('smalruby:dnclMode'), document.querySelector('[role="tab"]')?.getAttribute('aria-selected')];`,
    );
    throw new Error(`The palette was not made: ${JSON.stringify(seen)}`);
};

const noticeShown = (d) =>
    d.executeScript(`return Boolean(document.querySelector('[data-testid="dncl-mode-notice"]'))`);

// The console the Japanese tab showed in place of the stage.
const consoleShown = (d) =>
    d.executeScript(`return Boolean(document.querySelector('[data-testid="smalruby-console"]'))`);

const openJapaneseTab = async (d) => {
    await clickByTestId(d, 'gui-tab-japanese');
    await d.wait(() => isTabSelected(d, 'gui-tab-japanese'), 10000, 'The Japanese tab was not opened');
    await waitForMonacoLanguage(d, 'dncl');
    // The Japanese of the program is written once the Ruby is ready.
    await pause(500);
};

const waitForRubyTab = async (d) => {
    await d.wait(() => isTabSelected(d, 'gui-tab-ruby'), 10000, 'The Ruby tab was not opened');
    await waitForMonacoLanguage(d, 'smalruby');
    await pause(500);
};

const openCodeTab = async (d) => {
    await d.executeScript(`document.querySelector('[role="tab"]').click()`);
    await d.wait(() => isCodeTabSelected(d), 10000, 'The Code tab was not opened');
    await pause(1000);
};

// Load the project now in the editor again, with the mark of a project made in the Japanese mode
// (#4397 writes it in extensionStorage.smalrubyJapaneseMode). window.smalruby is there once the Ruby tab
// has been opened.
const reloadAsMadeInJapanese = async (d) => {
    await d.executeScript(`
        const project = JSON.parse(window.smalruby.vm.toJSON());
        project.extensionStorage = { ...(project.extensionStorage || {}), smalrubyJapaneseMode: { written: true } };
        window.__madeInJapaneseLoaded = false;
        window.smalruby.vm.loadProject(project).then(() => { window.__madeInJapaneseLoaded = true; });
    `);
    await d.wait(() => d.executeScript('return window.__madeInJapaneseLoaded'), 10000, 'The project was not loaded');
    await pause(1000);
};

// Load the project now in the editor again without the mark of a project made in the Japanese mode
// (a file or a new project opened after a project made in Japanese).
const reloadWithoutMark = async (d) => {
    await d.executeScript(`
        const project = JSON.parse(window.smalruby.vm.toJSON());
        const storage = { ...(project.extensionStorage || {}) };
        delete storage.smalrubyJapaneseMode;
        project.extensionStorage = storage;
        window.__unmarkedLoaded = false;
        window.smalruby.vm.loadProject(project).then(() => { window.__unmarkedLoaded = true; });
    `);
    await d.wait(() => d.executeScript('return window.__unmarkedLoaded'), 10000, 'The project was not loaded');
    await pause(1000);
};

let driver;

describe('Leaving the Japanese tab without making anything (Issue #4404)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('back on the Code tab the usual palette comes back where it was', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1500);
        await waitForPalette(driver);
        const before = await scrollIntoLooks(driver);
        expect(before.category).toBe('見た目');

        await openJapaneseTab(driver);
        expect(await consoleShown(driver)).toBe(true);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        // The usual mode shows the stage again.
        expect(await consoleShown(driver)).toBe(false);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('false');
        const after = await readPalette(driver);
        expect(after.category).toBe(before.category);
        expect(Math.abs(after.viewTop - before.viewTop)).toBeLessThanOrEqual(2);
        expect(await getLogs()).toEqual([]);
    });

    test('with no category selected yet (just opened), the palette does not run off to the console (Issue #4501)', async () => {
        // A new page: the console extension is not loaded yet, and no category is selected.
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1500);
        await waitForPalette(driver);
        const before = await readPalette(driver);
        expect(before.category).toBeNull();

        await openJapaneseTab(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        const after = await readPalette(driver);
        expect(after.category).not.toBe('コンソール');
        expect(Math.abs(after.viewTop - before.viewTop)).toBeLessThanOrEqual(2);
        expect(await getLogs()).toEqual([]);
    });

    test('back on the Ruby tab the palette is where it was when the Code tab is opened again', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1500);
        await waitForPalette(driver);
        const before = await scrollIntoLooks(driver);

        await openJapaneseTab(driver);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForMonacoLanguage(driver, 'smalruby');
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        const after = await readPalette(driver);
        expect(after.category).toBe(before.category);
        expect(Math.abs(after.viewTop - before.viewTop)).toBeLessThanOrEqual(2);
    });

    test('Ruby edited before the Japanese tab, the palette comes back where it was on the Code tab', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1500);
        await waitForPalette(driver);
        const before = await scrollIntoLooks(driver);

        // The edited Ruby is made into blocks on the way to the Code tab, through the Japanese tab.
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await fillInRubyProgram('x = 3\n');
        await openJapaneseTab(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        expect(await consoleShown(driver)).toBe(false);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('false');
        const after = await readPalette(driver);
        expect(after.category).toBe(before.category);
        expect(Math.abs(after.viewTop - before.viewTop)).toBeLessThanOrEqual(2);
    });

    test('back on the Ruby tab through the Code tab, the undo does not bring the Japanese back', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);
        // A program written in the Japanese tab, and made into Ruby by the Ruby tab.
        await openJapaneseTab(driver);
        await fillInRubyProgram('x = 3\n');
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);

        await openJapaneseTab(driver);
        const japanese = await driver.executeScript('return window.monacoEditor.getModel().getValue()');
        expect(japanese).toContain('x');
        await openCodeTab(driver);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        const ruby = await driver.executeScript('return window.monacoEditor.getModel().getValue()');
        expect(ruby).toContain('x = 3');

        await driver.executeScript(`window.monacoEditor.trigger('test', 'undo', null)`);
        await pause(300);
        expect(await driver.executeScript('return window.monacoEditor.getModel().getValue()')).toBe(ruby);
    });

    test('a project made in the Japanese mode stays in the Japanese mode, left untouched (Issue #4442)', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);
        await reloadAsMadeInJapanese(driver);

        await openJapaneseTab(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(true);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('true');
        expect(await getLogs()).toEqual([]);
    });

    test('a project made in the Japanese mode, left with "use all blocks", leaves when left untouched (Issue #4470)', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);
        await reloadAsMadeInJapanese(driver);

        await openJapaneseTab(driver);
        await openCodeTab(driver);
        expect(await noticeShown(driver)).toBe(true);
        // The student leaves the Japanese mode with the "use all blocks" of the band (and says yes to its question).
        await clickByTestId(driver, 'dncl-mode-notice-exit-button');
        await driver.wait(
            () =>
                driver.executeScript(
                    `return document.querySelector('[data-testid="dncl-mode-notice-exit-confirm"]') !== null`,
                ),
            10000,
            'The question was not shown',
        );
        await clickByTestId(driver, 'dncl-mode-notice-exit-confirm');
        await driver.wait(async () => !(await noticeShown(driver)), 10000, 'The band was not closed');

        await openJapaneseTab(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('false');
        expect(await getLogs()).toEqual([]);
    });

    test('a project made in the Japanese mode, left with the Ruby tab, leaves when left untouched (Issue #4470)', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);
        await reloadAsMadeInJapanese(driver);

        await openJapaneseTab(driver);
        // The Ruby tab writes the program in Ruby: the student left the Japanese mode.
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);

        await openJapaneseTab(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('false');
        expect(await getLogs()).toEqual([]);
    });

    test('a project with no mark opened in the Japanese tab after a project made in Japanese, the first way back leaves (Issue #4521)', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);
        await reloadAsMadeInJapanese(driver);

        await openJapaneseTab(driver);
        await reloadWithoutMark(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(false);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('false');
        expect(await getLogs()).toEqual([]);
    });

    test('a project made in Japanese opened in the Japanese tab after another, it stays in the Japanese mode (Issue #4521)', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);
        await clickByTestId(driver, 'gui-tab-ruby');
        await waitForRubyTab(driver);
        await openCodeTab(driver);
        await reloadAsMadeInJapanese(driver);

        await openJapaneseTab(driver);
        await reloadAsMadeInJapanese(driver);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(true);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('true');
        expect(await getLogs()).toEqual([]);
    });

    test('rewritten in the Japanese tab, the Code tab stays in the Japanese mode', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);

        await openJapaneseTab(driver);
        await fillInRubyProgram('x = 3\n');
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(true);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('true');
    });

    test('run in the Japanese tab, the Code tab stays in the Japanese mode', async () => {
        await loadUri(START_URI);
        await driver.wait(() => isCodeTabSelected(driver), 10000, 'The Code tab was not shown');
        await pause(1000);

        await openJapaneseTab(driver);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await pause(1000);
        await openCodeTab(driver);

        expect(await noticeShown(driver)).toBe(true);
        expect(await driver.executeScript(`return localStorage.getItem('smalruby:dnclMode')`)).toBe('true');
    });
});
