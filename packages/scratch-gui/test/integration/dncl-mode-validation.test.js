import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const {
    /* eslint-disable no-unused-vars */
    clickText,
    clickButton,
    clickXpath,
    findByText,
    findByXpath,
    getDriver,
    getLogs,
    loadUri,
    waitForLoadingFinished,
    notExistsByXpath,
    scope,
    /* eslint-enable no-unused-vars */
} = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram, getErrors } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const waitForEditorValue = (d, expected) =>
    d.wait(
        async () => {
            const value = await d.executeScript('return window.monacoEditor && window.monacoEditor.getValue()');
            return value && value.includes(expected);
        },
        10000,
        `Editor value did not contain "${expected}"`,
    );

const waitForActiveState = (d, testId, expected) =>
    d.wait(
        () =>
            d.executeScript(
                `return (document.querySelector('[data-testid="${testId}"]')` +
                    `?.className?.includes('Active') ?? false) === ${expected}`,
            ),
        10000,
        `Button ${testId} Active state did not become ${expected}`,
    );

/**
 * Click the Code tab using a stable selector instead of XPath text matching.
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const clickCodeTab = (d) => d.executeScript(`document.querySelector('[role="tab"]').click()`);

/**
 * Click the Ruby tab (the label is locale-dependent).
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const clickRubyTab = (d) => clickByTestId(d, 'gui-tab-ruby');

/**
 * Click the Japanese tab (docs/dncl/design.md 1 章).
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const clickJapaneseTab = (d) => clickByTestId(d, 'gui-tab-japanese');

const isTabSelected = (d, testId) =>
    d.executeScript(
        `return document.querySelector('[data-testid="${testId}"]')?.getAttribute('aria-selected') === 'true'`,
    );

const waitForTabSelected = (d, testId) =>
    d.wait(() => isTabSelected(d, testId), 10000, `Tab ${testId} was not selected`);

const waitForCodeTabSelected = (d) =>
    d.wait(
        () =>
            d.executeScript(`return document.querySelector('[role="tab"]').getAttribute('aria-selected') === 'true'`),
        10000,
        'The Code tab was not selected',
    );

const existsByTestId = (d, testId) =>
    d.executeScript(`return document.querySelector('[data-testid="${testId}"]') !== null`);

const waitForTestIdPresence = (d, testId, expected) =>
    d.wait(
        async () => (await existsByTestId(d, testId)) === expected,
        10000,
        `Element ${testId} did not become ${expected ? 'present' : 'absent'}`,
    );

/**
 * Stub window.confirm so native dialogs do not block Selenium, recording call count.
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 * @param {boolean} result - Value the stubbed confirm should return.
 */
const setConfirmResult = (d, result) =>
    d.executeScript(
        `window.__confirmCalls = 0; window.confirm = () => { window.__confirmCalls += 1; return ${result}; }`,
    );

const getConfirmCallCount = (d) => d.executeScript('return window.__confirmCalls || 0');

const isExtensionLibraryOpen = (d) =>
    d.executeScript(`return document.querySelector('[class*="library-scroll-grid"]') !== null`);

// The palette of the Japanese mode has 5 categories (control, operators, variables, my blocks and the
// console, B32): more than that means that the full palette is back.
const DNCL_TOOLBOX_CATEGORY_COUNT = 5;

const getToolboxCategoryCount = (d) =>
    d.executeScript(
        `const toolbox = document.querySelector('.blocklyToolbox');` +
            `if (!toolbox || toolbox.style.display === 'none') return 0;` +
            `return toolbox.querySelectorAll('.blocklyToolboxCategory').length;`,
    );

// Whether the palette is narrowed to the Japanese mode (no more categories than the Japanese mode has).
const isPaletteNarrowed = async (d) => (await getToolboxCategoryCount(d)) <= DNCL_TOOLBOX_CATEGORY_COUNT;

// The names on the cards of the extension library.
const getExtensionLibraryNames = (d) =>
    d.executeScript(
        `return [...document.querySelectorAll('[class*="library-item_library-item-extension"]')]` +
            `.map((item) => item.innerText.split('\\n')[0].trim());`,
    );

const waitForMonacoLanguage = (d, expected) =>
    d.wait(
        async () => {
            const lang = await d.executeScript(
                'return window.monacoEditor && window.monacoEditor.getModel().getLanguageId()',
            );
            return lang === expected;
        },
        10000,
        `Monaco language did not become "${expected}"`,
    );

/**
 * Wait until the visit of the Japanese tab opened from another tab has started: it starts once its
 * Japanese is written (`window.smalruby.japaneseVisitStarted` of ruby-tab.jsx).
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const waitForJapaneseVisit = (d) =>
    d.wait(
        () => d.executeScript('return Boolean(window.smalruby?.japaneseVisitStarted?.())'),
        10000,
        'The visit of the Japanese tab did not start',
    );

/**
 * Wait until no script of the project runs any more, so that nothing more is printed.
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const waitForThreadsDone = (d) =>
    d.wait(
        () => d.executeScript('return window.smalruby.vm.runtime.threads.length === 0'),
        10000,
        'The program did not end',
    );

/**
 * Rewrite the program of the Japanese tab and put it back, as a student who writes there. Leaving the
 * Japanese tab untouched gives the usual mode back (Issue #4404): the tests of what the Japanese mode
 * does on the other tabs write in the Japanese tab first.
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const touchJapaneseTab = async (d) => {
    await waitForMonacoLanguage(d, 'dncl');
    await waitForJapaneseVisit(d);
    await d.executeScript(
        'const text = window.monacoEditor.getValue();' +
            "window.monacoEditor.setValue(text + '\\n');" +
            'window.monacoEditor.setValue(text);',
    );
};

/**
 * Load the editor in Ruby mode (not DNCL), clearing any localStorage state.
 * Uses locale=ja because furigana/DNCL modes are only available in Japanese locales.
 * @param {import('selenium-webdriver').WebDriver} d - WebDriver instance.
 */
const loadInRubyMode = async () => {
    // Use rubyMode=ruby to ensure we start in Ruby mode, regardless of localStorage
    // locale=ja is required because DNCL mode is hidden for non-Japanese locales
    // tab=ruby opens Ruby tab directly (avoids locale-dependent tab label)
    await loadUri(`${uri}?rubyMode=ruby&locale=ja&tab=ruby`);
};

let driver;

describe('the Japanese tab (DNCL) and the check on switching to it', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('valid code allows DNCL switch', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\nconsole.puts("hello")\n');
        await waitForEditorValue(driver, '@x = 10');

        // The Ruby tab has no Japanese button any more: Japanese is the Japanese tab
        expect(await existsByTestId(driver, 'ruby-toolbar-mode-dncl')).toBe(false);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForTestIdPresence(driver, 'ruby-tab-language-band', true);
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(true);
        // The console is the stage of the Japanese tab
        await waitForTestIdPresence(driver, 'smalruby-console', true);
        // and back in the Ruby tab the program is Ruby again, on the stage
        await clickRubyTab(driver);
        await waitForMonacoLanguage(driver, 'smalruby');
        await waitForEditorValue(driver, '@x = 10');
        await waitForTestIdPresence(driver, 'ruby-tab-language-band', false);
        await waitForTestIdPresence(driver, 'smalruby-console', false);
    });

    test('the console fills the right column in every tab, and the button keeps it hidden across the tabs', async () => {
        const isInSlot = () =>
            driver.executeScript(
                'return document.querySelector(\'[data-testid="smalruby-console-slot"] [data-testid="smalruby-console"]\') !== null',
            );
        const isVisibleByTestId = (testId) =>
            driver.executeScript(
                `const e = document.querySelector('[data-testid="${testId}"]'); return e !== null && !e.hidden`,
            );
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\n');
        await waitForEditorValue(driver, '@x = 10');

        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForTestIdPresence(driver, 'smalruby-console', true);
        expect(await isInSlot()).toBe(true);
        // The sprites and backdrops wait behind the strip
        expect(await isVisibleByTestId('japanese-right-column-strip')).toBe(true);
        expect(await isVisibleByTestId('japanese-right-column-targets')).toBe(false);
        // The sprites are used with the stage, never with the console: the strip hides the console
        await clickByTestId(driver, 'japanese-right-column-show-targets');
        await waitForTestIdPresence(driver, 'smalruby-console', false);
        expect(await isVisibleByTestId('japanese-right-column-targets')).toBe(true);

        // A program that prints nothing: the button is there, and shows and hides (B07)
        await clickByTestId(driver, 'smalruby-console-button');
        await waitForTestIdPresence(driver, 'smalruby-console', true);
        // only the console again
        expect(await isVisibleByTestId('japanese-right-column-targets')).toBe(false);
        await clickByTestId(driver, 'smalruby-console-button');
        await waitForTestIdPresence(driver, 'smalruby-console', false);
        expect(await existsByTestId(driver, 'smalruby-console-button')).toBe(true);

        // It stays hidden after the Code tab (B08)
        await touchJapaneseTab(driver);
        await clickCodeTab(driver);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForJapaneseVisit(driver);
        expect(await existsByTestId(driver, 'smalruby-console')).toBe(false);

        await clickByTestId(driver, 'smalruby-console-button');
        await waitForTestIdPresence(driver, 'smalruby-console', true);

        // The Code tab keeps the console shown, and only the console: it fills the column in place of
        // the stage and the sprites, behind the strip
        await touchJapaneseTab(driver);
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'smalruby-console', true);
        expect(await isInSlot()).toBe(true);
        expect(await isVisibleByTestId('japanese-right-column-strip')).toBe(true);
        expect(await isVisibleByTestId('japanese-right-column-targets')).toBe(false);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');

        // The Ruby tab gives the stage and the sprites back
        await clickRubyTab(driver);
        await waitForTestIdPresence(driver, 'smalruby-console', false);
        await waitForTestIdPresence(driver, 'japanese-right-column-strip', false);
        expect(await isVisibleByTestId('japanese-right-column-targets')).toBe(true);
    });

    test('a monitor shown while the console hides the stage gets its own place (#2655)', async () => {
        const showMonitor = (name) =>
            driver.executeScript(
                `const vm = window.smalruby.vm;` +
                    `const v = Object.values(vm.editingTarget.variables).find(x => x.name === '${name}');` +
                    `vm.runtime.flyoutBlocks.changeBlock({id: v.id, element: 'checkbox', value: true});`,
            );
        const monitorPlaces = () =>
            driver.executeScript(
                `return [...document.querySelectorAll('[class*="monitor_monitor-container"]')]` +
                    `.map(e => e.style.left + ',' + e.style.top)`,
            );
        await loadInRubyMode(driver);
        await fillInRubyProgram('@first = 1\n@second = 2\nconsole.puts(@first)\n');
        await waitForEditorValue(driver, '@second = 2');
        await clickCodeTab(driver);
        // The program prints, so the console extension comes with its button
        await waitForTestIdPresence(driver, 'smalruby-console-button', true);
        await clickByTestId(driver, 'smalruby-console-button');
        await waitForTestIdPresence(driver, 'smalruby-console', true);

        // The stage is hidden behind the console, but keeps its size for the monitors
        await showMonitor('first');
        await driver.wait(async () => (await monitorPlaces()).length === 1, 10000, 'The first monitor was not shown');
        await clickByTestId(driver, 'smalruby-console-button');
        await waitForTestIdPresence(driver, 'smalruby-console', false);
        // The second monitor is placed away from the first, which the layout knows
        await showMonitor('second');
        await driver.wait(
            async () => (await monitorPlaces()).length === 2,
            10000,
            'The second monitor was not shown',
        );
        const [first, second] = await monitorPlaces();
        expect(second).not.toEqual(first);
    });

    test('the Japanese mode loads the console extension, and the project saves it only when the program prints', async () => {
        const isConsoleExtensionLoaded = () =>
            driver.executeScript("return window.smalruby.vm.extensionManager.isExtensionLoaded('smalrubyConsole')");
        const isConsoleExtensionSaved = () =>
            driver.executeScript(
                "return JSON.parse(window.smalruby.vm.toJSON()).extensions.includes('smalrubyConsole')",
            );
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\n');
        await waitForEditorValue(driver, '@x = 10');

        // Opening the Japanese tab loads the extension, so that the palette has the console (B32)
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForTestIdPresence(driver, 'smalruby-console', true);
        await driver.wait(isConsoleExtensionLoaded, 10000, 'The console extension was not loaded');

        // A program that does not print or read keeps the project without the extension
        await fillInRubyProgram('x = 3\n');
        await waitForEditorValue(driver, 'x = 3');
        await clickCodeTab(driver);
        await driver.wait(
            () =>
                driver.executeScript(
                    'return Object.values(window.smalruby.vm.editingTarget.blocks._blocks)' +
                        ".some((b) => b.opcode === 'data_setvariableto')",
                ),
            10000,
            'The program was not converted into blocks',
        );
        expect(await isConsoleExtensionSaved()).toBe(false);

        // A program that prints is saved with the extension
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram('表示する("こんにちは")\n');
        await waitForEditorValue(driver, '表示する("こんにちは")');
        await clickCodeTab(driver);
        await driver.wait(isConsoleExtensionSaved, 10000, 'The project was not saved with the extension');
    });

    // A new project in the Japanese mode: the palette has the console from the start (B32).
    test('the palette of a new project in the Japanese mode has the console', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        await clickCodeTab(driver);
        await driver.wait(
            () =>
                driver.executeScript(
                    "return [...document.querySelectorAll('.blocklyToolbox .blocklyToolboxCategory')]" +
                        ".some((e) => e.textContent.includes('コンソール'))",
                ),
            10000,
            'The palette has no console',
        );
        expect(
            await driver.executeScript(
                "return window.smalruby.vm.extensionManager.isExtensionLoaded('smalrubyConsole')",
            ),
        ).toBe(true);
    });

    // The Japanese program has no hat, so the green flag runs it as the run button does (Issue #2552).
    test('the green flag runs the Japanese program on the Japanese tab', async () => {
        const consoleLines = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-line"]\')]' +
                    '.map((e) => e.textContent)',
            );
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\n');
        await waitForEditorValue(driver, '@x = 10');
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram('表示する("こんにちは")\n');
        await waitForEditorValue(driver, '表示する("こんにちは")');

        await driver.executeScript('window.smalruby.vm.greenFlag()');
        await driver.wait(
            async () => (await consoleLines()).some((line) => line.includes('こんにちは')),
            10000,
            'The green flag did not run the Japanese program',
        );

        // The green flag starts over: the lines of the last run are cleared.
        await driver.executeScript('window.smalruby.vm.greenFlag()');
        await driver.wait(
            async () => (await consoleLines()).some((line) => line.includes('こんにちは')),
            10000,
            'The second green flag did not run the Japanese program',
        );
        await waitForThreadsDone(driver);
        expect((await consoleLines()).filter((line) => line.includes('こんにちは'))).toHaveLength(1);
    });

    // In the Japanese mode the green flag runs the Japanese program on the Code tab too, as if it had
    // a green flag hat (Issue #2858). The warnings find their lines through the blocks last made from
    // the Japanese: leaving the Japanese tab makes them again, and so does a run there.
    test('the green flag runs the Japanese program on the Code tab', async () => {
        const consoleLines = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-line"]\')]' +
                    '.map((e) => e.textContent)',
            );
        const warningLineNumbers = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-warning"]\')]' +
                    '.map((e) => { const n = e.querySelector(\'[data-testid="smalruby-console-warning-line"]\');' +
                    ' return n ? n.textContent : null; })',
            );
        const runOnCodeTab = async (message) => {
            await driver.executeScript('window.smalruby.vm.greenFlag()');
            await driver.wait(
                async () => {
                    const lines = await consoleLines();
                    return (
                        lines.some((line) => line.includes('はじめ')) && lines.some((line) => line.includes('おわり'))
                    );
                },
                10000,
                message,
            );
            await driver.wait(async () => (await warningLineNumbers()).length > 0, 10000, 'No runtime warning');
        };
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\n');
        await waitForEditorValue(driver, '@x = 10');
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram(
            '回数 = 0\n言う内容 = "abc"\n表示する("はじめ")\n表示する(言う内容[回数 - 1])\n表示する("おわり")\n',
        );
        await waitForEditorValue(driver, '表示する("おわり")');

        // Leaving the Japanese tab made the blocks: the green flag on the Code tab tells the line.
        await clickCodeTab(driver);
        await runOnCodeTab('The green flag did not run the Japanese program on the Code tab');
        const lines = await consoleLines();
        expect(lines.findIndex((line) => line.includes('はじめ'))).toBeLessThan(
            lines.findIndex((line) => line.includes('おわり')),
        );
        const firstNumbers = await warningLineNumbers();
        expect(firstNumbers).toHaveLength(1);
        expect(firstNumbers[0]).toContain('4');

        // Write the program again and run it on the Japanese tab, as a student does: the run and leaving
        // the tab make the blocks again with new ids, and the green flag on the Code tab still tells the line.
        // A run of the Japanese tab stops at the violation (Issue #4432), so it never prints "さいご".
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram(
            '回数 = 0\n言う内容 = "abc"\n表示する("はじめ")\n表示する(言う内容[回数 - 1])\n表示する("おわり")\n表示する("さいご")\n',
        );
        await waitForEditorValue(driver, '表示する("さいご")');
        const warningTexts = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-warning"]\')]' +
                    '.map((e) => e.textContent)',
            );
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await driver.wait(
            async () => (await warningTexts()).some((text) => text.includes('ここで止めました')),
            10000,
            'The run button did not run the Japanese program to the violation',
        );
        expect((await consoleLines()).some((line) => line.includes('さいご'))).toBe(false);
        await clickCodeTab(driver);
        await runOnCodeTab('The second green flag did not run the Japanese program on the Code tab');
        const numbers = await warningLineNumbers();
        expect(numbers).toHaveLength(1);
        expect(numbers[0]).toContain('4');
    });

    // The green flag also starts the "when green flag clicked" scripts of the other targets: their
    // warnings are told even when the editing sprite has no Japanese program (Issue #4128).
    describe('the green flag with no Japanese program in the editing sprite (Issue #4128)', () => {
        // The stage clones a sprite that is not there, again and again: the Japanese cannot write it.
        const addStageScript = () =>
            driver.executeScript(
                'const blocks = window.smalruby.vm.runtime.getTargetForStage().blocks;' +
                    "blocks.createBlock({ id: 'flag4128', opcode: 'event_whenflagclicked', inputs: {}, fields: {}," +
                    " next: 'forever4128', parent: null, shadow: false, topLevel: true, x: 0, y: 0 });" +
                    "blocks.createBlock({ id: 'forever4128', opcode: 'control_forever', inputs: { SUBSTACK:" +
                    " { name: 'SUBSTACK', block: 'clone4128', shadow: null } }, fields: {}, next: null," +
                    " parent: 'flag4128', shadow: false, topLevel: false });" +
                    "blocks.createBlock({ id: 'clone4128', opcode: 'control_create_clone_of', inputs: { CLONE_OPTION:" +
                    " { name: 'CLONE_OPTION', block: 'menu4128', shadow: 'menu4128' } }, fields: {}, next: null," +
                    " parent: 'forever4128', shadow: false, topLevel: false });" +
                    "blocks.createBlock({ id: 'menu4128', opcode: 'control_create_clone_of_menu', inputs: {}, fields:" +
                    " { CLONE_OPTION: { name: 'CLONE_OPTION', value: 'ないスプライト' } }, next: null," +
                    " parent: 'clone4128', shadow: true, topLevel: false });",
            );
        const warnings = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-warning"]\')]' +
                    '.map((e) => ({ text: e.textContent,' +
                    ' line: e.querySelector(\'[data-testid="smalruby-console-warning-line"]\') !== null }))',
            );
        const expectStageWarning = async (message) => {
            await driver.executeScript('window.smalruby.vm.greenFlag()');
            await driver.wait(
                async () => (await warnings()).some((warning) => warning.text.includes('ないスプライト')),
                10000,
                message,
            );
            await driver.executeScript('window.smalruby.vm.stopAll()');
            const told = (await warnings()).filter((warning) => warning.text.includes('ないスプライト'));
            expect(told).toHaveLength(1);
            // The block is not in the program of the editor: the warning has no line number.
            expect(told[0].line).toBe(false);
        };
        const openJapaneseTabWithStageScript = async () => {
            await loadUri(`${uri}?locale=ja&tab=japanese`);
            await waitForMonacoLanguage(driver, 'dncl');
            await addStageScript();
            expect(
                await driver.executeScript('return window.monacoEditor && window.monacoEditor.getValue().trim()'),
            ).toBe('');
        };

        test('the Japanese tab tells the warnings of the other targets', async () => {
            await openJapaneseTabWithStageScript();
            await expectStageWarning('The green flag on the Japanese tab did not tell the warning of the stage');
        });

        test('the Code tab tells the warnings of the other targets', async () => {
            await openJapaneseTabWithStageScript();
            await clickCodeTab(driver);
            await waitForTestIdPresence(driver, 'dncl-mode-notice', true);
            await expectStageWarning('The green flag on the Code tab did not tell the warning of the stage');
        });
    });

    // A run that does not start says nothing about the program: the warnings of the last run left on
    // the console would be taken for those of this one, as on the Ruby tab (Issue #4704).
    describe('a run of the Japanese tab that does not start clears the console (Issue #4704)', () => {
        const DIVISION = 'B = 0\n表示する("はじめ")\nA = 7 / B\n';
        const consoleTexts = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-lines"] [data-kind]\')]' +
                    '.map((e) => e.textContent)',
            );
        const waitForWarning = (label) =>
            driver.wait(
                async () => (await consoleTexts()).some((text) => text.includes('⚠') && text.includes(label)),
                10000,
                `The warning of line ${label} was not told`,
            );
        const waitForClearedConsole = (message) =>
            driver.wait(async () => (await consoleTexts()).length === 0, 10000, message);
        const waitForAlert = (text) =>
            driver.wait(
                () => driver.executeScript('return document.body.innerText.includes(arguments[0])', text),
                10000,
                `The alert "${text}" was not shown`,
            );
        const pressRunButton = () => clickByTestId(driver, 'ruby-toolbar-execute');
        // The flag of the stage controls converts the program before the VM starts it.
        const pressGreenFlag = () =>
            driver.executeScript('document.querySelector(\'[class*="green-flag_green-flag"]\').click()');
        const writeProgram = async (program, shown) => {
            await fillInRubyProgram(program);
            await waitForEditorValue(driver, shown);
        };
        const runToWarning = async () => {
            await loadUri(`${uri}?locale=ja&tab=japanese`);
            await waitForMonacoLanguage(driver, 'dncl');
            await writeProgram(DIVISION, 'A = 7 / B');
            await pressRunButton();
            await waitForWarning('(03)');
            await waitForThreadsDone(driver);
        };
        const waitForErrors = () =>
            driver.wait(async () => (await getErrors()).length > 0, 10000, 'The error was not shown');

        test.each([
            ['the run button', pressRunButton],
            ['the green flag', pressGreenFlag],
        ])('%s with an error of the program, and the next run tells only its own warnings', async (_name, press) => {
            await runToWarning();
            await writeProgram('A = 乱数(0)\n', 'A = 乱数(0)');
            await waitForErrors();
            await press();
            await waitForClearedConsole('The warning of the last run stayed after the run that did not start');

            await writeProgram('B = 0\nA = 5 / B\n', 'A = 5 / B');
            await press();
            await waitForWarning('(02)');
            const texts = await consoleTexts();
            expect(texts).toHaveLength(1);
            expect(texts[0]).toContain('5 / 0');
        });

        test.each([
            ['an empty program', '\n', ''],
            ['a comment only', '# メモ\n', '# メモ'],
        ])('the run button with %s', async (_name, program, shown) => {
            await runToWarning();
            await writeProgram(program, shown);
            await driver.wait(
                async () =>
                    !(await driver.executeScript('return window.monacoEditor.getValue()')).includes('A = 7 / B'),
                10000,
                'The program was not written again',
            );
            await pressRunButton();
            await waitForAlert('この行は実行できません');
            await waitForClearedConsole('The warning of the last run stayed after the run that did not start');
        });

        test('the green flag with an empty program', async () => {
            await runToWarning();
            await writeProgram('\n', '');
            await pressGreenFlag();
            await waitForClearedConsole('The warning of the last run stayed after the green flag');
        });
    });

    // A function definition splits the program into scripts: they run one by one, in the written
    // order, or the later script without a loop would end first (Issue #2647).
    test('the Japanese program runs its scripts in the written order', async () => {
        const consoleLines = () =>
            driver.executeScript(
                'return [...document.querySelectorAll(\'[data-testid="smalruby-console-line"]\')]' +
                    '.map((e) => e.textContent)',
            );
        const program = [
            '表示する(二倍(3))',
            '関数 二倍(n):',
            '    n * 2 を返す',
            '合計 = 0',
            'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    合計 = 合計 + i * 10',
            '表示する("大きい", 合計)',
            '関数 あいさつ(名前):',
            '    表示する("やあ " + 名前)',
            'あいさつ("たろう")',
            '',
        ].join('\n');
        const waitForThreeLines = (message) =>
            driver.wait(async () => (await consoleLines()).length >= 3, 10000, message);
        const expectWrittenOrder = async () => {
            await waitForThreadsDone(driver);
            const lines = await consoleLines();
            expect(lines).toHaveLength(3);
            expect(lines[0]).toContain('6');
            expect(lines[1]).toContain('大きい');
            expect(lines[2]).toContain('やあ たろう');
        };
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\n');
        await waitForEditorValue(driver, '@x = 10');
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram(program);
        await waitForEditorValue(driver, 'あいさつ("たろう")');

        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForThreeLines('The run button did not run the whole program');
        await expectWrittenOrder();

        // The cleared console can fill again faster than a WebDriver round trip, so watch
        // for the clearing in the page, set up before the green flag is pressed.
        await driver.executeScript(
            'window.__consoleCleared = false;' +
                'const count = () => document.querySelectorAll(\'[data-testid="smalruby-console-line"]\').length;' +
                'const observer = new MutationObserver(() => {' +
                '    if (count() < 3) { window.__consoleCleared = true; observer.disconnect(); }' +
                '});' +
                'observer.observe(document.body, { childList: true, subtree: true });' +
                'window.smalruby.vm.greenFlag();',
        );
        await driver.wait(
            () => driver.executeScript('return window.__consoleCleared === true'),
            10000,
            'The green flag did not start the program over',
        );
        await waitForThreeLines('The green flag did not run the whole program');
        await expectWrittenOrder();
    });

    // Stopping the program leaves the rest of its scripts unstarted (Issue #2647).
    test('stopping the Japanese program does not start the rest of its scripts', async () => {
        const program = [
            '数 = 0',
            'i を 1 から 100000000 まで 1 ずつ増やしながら繰り返す:',
            '    数 = i',
            '関数 二倍(n):',
            '    n * 2 を返す',
            '終わり = 1',
            '',
        ].join('\n');
        const variableValue = (name) =>
            driver.executeScript(
                'const variables = window.smalruby.vm.runtime.targets.flatMap((t) => Object.values(t.variables));' +
                    `const variable = variables.find((v) => v.name === '${name}');` +
                    'return variable ? variable.value : null;',
            );
        await loadInRubyMode(driver);
        await fillInRubyProgram('@x = 10\n');
        await waitForEditorValue(driver, '@x = 10');
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram(program);
        await waitForEditorValue(driver, '終わり = 1');

        await driver.executeScript('window.smalruby.vm.greenFlag()');
        await driver.wait(async () => Number(await variableValue('数')) > 0, 10000, 'The loop did not start');
        await driver.executeScript('window.smalruby.vm.stopAll()');
        // A fixed wait on purpose: this checks that something does NOT happen (the loop does not go on
        // after the stop). Nothing marks "the loop did not go on", so there is nothing to wait for;
        // give a running loop time to show itself, then check the values.
        await driver.sleep(1000);
        expect(Number(await variableValue('数'))).toBeLessThan(100000000);
        expect(String(await variableValue('終わり'))).not.toBe('1');
    });

    // The "forever" block is `1 == 1 の間繰り返す` (Issue #4982).
    test('"forever" of the Ruby tab opens in the Japanese tab, runs there and stops', async () => {
        const counter = () =>
            driver.executeScript(
                'const variables = window.smalruby.vm.runtime.targets.flatMap((t) => Object.values(t.variables));' +
                    "const variable = variables.find((v) => v.name === '数');" +
                    'return variable ? Number(variable.value) : 0;',
            );
        const runningThreads = () => driver.executeScript('return window.smalruby.vm.runtime.threads.length;');
        await loadInRubyMode(driver);
        await fillInRubyProgram('@数 = 0\nloop do\n  @数 += 1\nend\n');
        await waitForEditorValue(driver, 'loop do');
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(driver, '1 == 1 の間繰り返す:');

        await driver.executeScript('window.smalruby.vm.greenFlag()');
        await driver.wait(async () => (await counter()) > 1, 10000, 'The endless loop did not start');
        const opcodes = await driver.executeScript(
            'return Object.values(window.smalruby.vm.editingTarget.blocks._blocks).map((b) => b.opcode);',
        );
        expect(opcodes).toContain('control_forever');
        await clickXpath('//img[contains(@class, "stop-all_stop-all")]');
        await driver.wait(async () => (await runningThreads()) === 0, 10000, 'The endless loop did not stop');
        const stopped = await counter();
        // A fixed wait on purpose, as in the test above: the loop must not go on.
        await driver.sleep(500);
        expect(await counter()).toBe(stopped);
    });

    test('invalid code blocks DNCL switch and shows errors', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('move(10)\n');
        await waitForEditorValue(driver, 'move(10)');

        await clickJapaneseTab(driver);
        // Validation is async; wait for it to complete and errors to appear
        await driver.wait(
            async () => {
                const errors = await getErrors();
                return errors.length > 0;
            },
            15000,
            'DNCL validation errors did not appear',
        );

        // The program cannot be written in Japanese: back in the Ruby tab with the errors
        await waitForTabSelected(driver, 'gui-tab-ruby');
        // and the stage stays (the console is for the program in Japanese)
        expect(await existsByTestId(driver, 'smalruby-console')).toBe(false);
        expect(await driver.executeScript('return window.monacoEditor.getModel().getLanguageId()')).toBe('smalruby');

        const errors = await getErrors();
        // The command is named (issue #1679). Message is locale-dependent;
        // check for either Japanese or English.
        expect(
            errors[0].message.includes('「move」は日本語タブでは書けない命令です') ||
                errors[0].message.includes('"move" is a command that cannot be written in Japanese mode'),
        ).toBe(true);
    });

    test('when_flag_clicked blocks DNCL switch', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('when_flag_clicked do\n  console.puts("hello")\nend\n');
        await waitForEditorValue(driver, 'when_flag_clicked');

        await clickJapaneseTab(driver);
        await driver.wait(
            async () => {
                const errors = await getErrors();
                return errors.length > 0;
            },
            15000,
            'DNCL validation errors did not appear',
        );

        await waitForTabSelected(driver, 'gui-tab-ruby');
    });

    // Issue #5078: `$点` made a variable of the stage on the Code tab, so `@点` has no blocks. The reason
    // is told on its line (not "not supported in the Japanese tab"), and following it opens the tab.
    test.each([
        ['a variable', '$点 = 1', '@点 = 1', '点'],
        ['a list', '$点 = [1]', '@点 = [1]', '点'],
        [
            'a list of koshien',
            'koshien.calc_route(result: $最短経路)\nkoshien.move_to($最短経路[1])',
            'koshien.calc_route(result: @最短経路)\nkoshien.move_to(@最短経路[1])',
            '最短経路',
        ],
    ])('%s left on the stage is told by its scope (#5078)', async (_name, before, after, name) => {
        // Emptying a list is a block the Japanese does not have: the tab must not be locked by it
        await loadUri(`${uri}?rubyMode=ruby&locale=ja&tab=ruby&japanese_tab_lock_minutes=0`);
        await fillInRubyProgram(before);
        await waitForEditorValue(driver, `$${name}`);
        await clickCodeTab(driver);
        await waitForCodeTabSelected(driver);
        expect(
            await driver.executeScript(
                `return Object.values(window.smalruby.vm.runtime.getTargetForStage().variables)
                    .some((variable) => variable.name === '${name}')`,
            ),
        ).toBe(true);

        await clickRubyTab(driver);
        await waitForTabSelected(driver, 'gui-tab-ruby');
        // The Ruby made from the blocks ends with a newline
        await waitForEditorValue(driver, `${before}\n`);
        await fillInRubyProgram(`@a = 1\n${after}\n`);
        await clickJapaneseTab(driver);
        await driver.wait(async () => (await getErrors()).length > 0, 15000, 'The error did not appear');
        await waitForTabSelected(driver, 'gui-tab-ruby');
        const errors = await getErrors();
        expect(errors.map(({ line, message }) => ({ line, message }))).toEqual([
            {
                line: 2,
                message:
                    `「@${name}」、変数のスコープは変更できません。\n` +
                    '変数をいったん削除してから、正しいスコープで作り直してください。',
            },
        ]);
        // The program is kept
        expect(await driver.executeScript('return window.monacoEditor.getValue()')).toBe(`@a = 1\n${after}\n`);

        // Deleting the variable of the stage, as the words tell, opens the Japanese tab
        await driver.executeScript(`
            const { vm } = window.smalruby;
            const stage = vm.runtime.getTargetForStage();
            const variable = Object.values(stage.variables).find(({ name }) => name === '${name}');
            vm.editingTarget.blocks.deleteAllBlocks();
            stage.deleteVariable(variable.id);
        `);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(true);
    });

    // `@` / `$` typed in the Japanese mode are told while typing, at the character (issue #1674).
    test('an @ typed in DNCL mode is marked at the @', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram('x = 1\ny = @z\n');
        await waitForEditorValue(driver, 'y = @z');
        await driver.wait(
            async () => (await getErrors()).some((error) => error.line === 2),
            10000,
            'The error of @ did not appear',
        );
        const error = (await getErrors()).find((e) => e.line === 2);
        expect(error.column).toBe(5);
        expect(error.message).toBe('日本語タブでは変数に「@」は使えません');
    });

    test('an old link ?rubyMode=dncl&tab=ruby opens the Japanese tab, and the Ruby tab shows Ruby', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(true);

        await clickRubyTab(driver);
        await waitForMonacoLanguage(driver, 'smalruby');
    });

    test('DNCL to Ruby switch restores block palette and extension button on Code tab', async () => {
        // Start in DNCL mode
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');

        // Switch back to Ruby mode
        await clickRubyTab(driver);
        await waitForMonacoLanguage(driver, 'smalruby');

        // Switch to Code tab
        await clickCodeTab(driver);

        // Wait for the extension button to be visible and clickable (not disabled)
        await driver.wait(
            () =>
                driver.executeScript(
                    `const btn = document.querySelector('[class*="extension-button_extension-button-container"]');` +
                        `return btn && btn.style.display !== 'none' && !btn.className.includes('Disabled');`,
                ),
            10000,
            'Extension button did not become visible and enabled after leaving DNCL mode',
        );

        // Verify block palette (toolbox) is visible and has multiple categories
        const categoryCount = await driver.executeScript(
            `const toolbox = document.querySelector('.blocklyToolbox');` +
                `if (!toolbox || toolbox.style.display === 'none') return 0;` +
                `return toolbox.querySelectorAll('.blocklyToolboxCategory').length;`,
        );
        // Non-DNCL mode should have more categories than DNCL mode (which filters heavily)
        expect(categoryCount).toBeGreaterThan(DNCL_TOOLBOX_CATEGORY_COUNT);
    });

    test('notice banner is shown on Code tab in DNCL mode', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        await clickCodeTab(driver);

        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);
        // The blocks are narrowed while DNCL mode is on
        expect(await isPaletteNarrowed(driver)).toBe(true);
    });

    test('banner exit button: cancel keeps DNCL mode', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);

        await clickByTestId(driver, 'dncl-mode-notice-exit-button');
        await waitForTestIdPresence(driver, 'dncl-mode-notice-exit-cancel', true);
        await clickByTestId(driver, 'dncl-mode-notice-exit-cancel');
        await waitForTestIdPresence(driver, 'dncl-mode-notice-exit-cancel', false);

        // Banner stays and blocks remain restricted
        expect(await existsByTestId(driver, 'dncl-mode-notice')).toBe(true);
        expect(await isPaletteNarrowed(driver)).toBe(true);
    });

    test('banner exit button: confirming exits DNCL mode and restores full toolbox', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);

        await clickByTestId(driver, 'dncl-mode-notice-exit-button');
        await waitForTestIdPresence(driver, 'dncl-mode-notice-exit-confirm', true);
        await clickByTestId(driver, 'dncl-mode-notice-exit-confirm');

        // Banner disappears and full toolbox is restored without tab switching
        await waitForTestIdPresence(driver, 'dncl-mode-notice', false);
        await driver.wait(
            async () => (await getToolboxCategoryCount(driver)) > DNCL_TOOLBOX_CATEGORY_COUNT,
            10000,
            'Toolbox categories were not restored after exiting DNCL mode via banner',
        );
        expect(await isPaletteNarrowed(driver)).toBe(false);
    });

    // The Japanese mode writes the console and koshien: the extension button opens the library with
    // only them, and the Japanese mode goes on (no confirm).
    test('extension button opens the library with the console and koshien only', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);

        await setConfirmResult(driver, false);
        await clickByTestId(driver, 'extension-button');
        await driver.wait(() => isExtensionLibraryOpen(driver), 10000, 'Extension library did not open');
        expect(await getConfirmCallCount(driver)).toBe(0);
        expect((await getExtensionLibraryNames(driver)).sort()).toEqual(['コンソール', 'スモウルビー甲子園'].sort());
        expect(await existsByTestId(driver, 'dncl-mode-notice')).toBe(true);
    });

    test('Ruby tab shows Ruby code after exiting DNCL mode via banner', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');

        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);
        await clickByTestId(driver, 'dncl-mode-notice-exit-button');
        await waitForTestIdPresence(driver, 'dncl-mode-notice-exit-confirm', true);
        await clickByTestId(driver, 'dncl-mode-notice-exit-confirm');
        await waitForTestIdPresence(driver, 'dncl-mode-notice', false);

        // The Ruby tab shows Ruby
        await clickRubyTab(driver);
        await waitForMonacoLanguage(driver, 'smalruby');
    });

    test('the Japanese tab narrows the blocks of the Code tab until the Ruby tab is opened', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('x = 1\n');
        await waitForEditorValue(driver, 'x = 1');

        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        // Leaving the Japanese tab for the Code tab after writing there keeps writing in Japanese
        await touchJapaneseTab(driver);
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);

        // The Ruby tab writes in Ruby: the Code tab has all its blocks again
        await clickRubyTab(driver);
        await waitForMonacoLanguage(driver, 'smalruby');
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', false);
        await driver.wait(
            async () => (await getToolboxCategoryCount(driver)) > DNCL_TOOLBOX_CATEGORY_COUNT,
            10000,
            'Toolbox categories were not restored after the Ruby tab',
        );
    });

    // The Japanese tab checks the program before it shows it in Japanese. Leaving it for the Code tab
    // during the check keeps writing in Japanese: the notice and the narrowed blocks stay (issue #2607).
    test('leaving the Japanese tab for the Code tab right away keeps the notice', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('x = 1\n');
        await waitForEditorValue(driver, 'x = 1');
        await clickJapaneseTab(driver);
        await touchJapaneseTab(driver);
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);

        // Back to the Japanese tab and away again before the check starts (it waits for a frame)
        await driver.executeScript(`
            document.querySelector('[data-testid="gui-tab-japanese"]').click();
            document.querySelector('[role="tab"]').click();
        `);
        // A fixed wait on purpose: this checks that something does NOT happen (the cancelled check does
        // not take the notice and the narrowed blocks away). The check leaves no mark when it is dropped,
        // so there is nothing to wait for; give a check that wrongly ran time to finish, then look.
        await driver.sleep(2000);
        expect(await existsByTestId(driver, 'dncl-mode-notice')).toBe(true);
        expect(await isPaletteNarrowed(driver)).toBe(true);
    });

    // "Use all blocks" pressed on the Code tab before the check of the Japanese tab ends: the check
    // does not narrow the blocks again (issue #2607).
    test('use all blocks during the check of the Japanese tab keeps all the blocks', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('x = 1\n');
        await waitForEditorValue(driver, 'x = 1');
        await clickJapaneseTab(driver);
        await touchJapaneseTab(driver);
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);

        // Answer in the page, as soon as the prompt is there: the check must not end before the answer
        await driver.executeAsyncScript(`
            const done = arguments[arguments.length - 1];
            const answer = () => {
                const confirm = document.querySelector('[data-testid="dncl-mode-notice-exit-confirm"]');
                if (!confirm) return setTimeout(answer, 0);
                confirm.click();
                done();
            };
            document.querySelector('[data-testid="gui-tab-japanese"]').click();
            document.querySelector('[role="tab"]').click();
            document.querySelector('[data-testid="dncl-mode-notice-exit-button"]').click();
            answer();
        `);
        // A fixed wait on purpose: this checks that something does NOT happen (the check does not bring
        // the notice back or narrow the blocks again). The check leaves no mark when it is dropped, so
        // there is nothing to wait for; give a check that wrongly ran time to finish, then look.
        await driver.sleep(2000);
        expect(await existsByTestId(driver, 'dncl-mode-notice')).toBe(false);
        expect(await isPaletteNarrowed(driver)).toBe(false);
    });

    // The console extension added for `表示する` belongs to the Japanese tab (issue #2607).
    test('the console extension added by the Japanese tab keeps the notice and the restriction', async () => {
        await loadInRubyMode(driver);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForJapaneseVisit(driver);
        await fillInRubyProgram('表示する("こんにちは")\n');
        await waitForEditorValue(driver, '表示する("こんにちは")');
        await clickCodeTab(driver);
        await driver.wait(
            () =>
                driver.executeScript(
                    "return window.smalruby.vm.extensionManager.isExtensionLoaded('smalrubyConsole')",
                ),
            10000,
            'The console extension was not added',
        );
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);
        expect(await isPaletteNarrowed(driver)).toBe(true);

        // Back and forth again, writing each time: the notice is shown each time the Code tab is opened
        await clickJapaneseTab(driver);
        await touchJapaneseTab(driver);
        await clickCodeTab(driver);
        await waitForTestIdPresence(driver, 'dncl-mode-notice', true);
        expect(await isPaletteNarrowed(driver)).toBe(true);
    });

    // Issue #2654: from the Code tab, blocks that cannot be written in Japanese keep the student in the
    // Code tab, which tells the block (in the name of the block) and how to fix it.
    test('a lone input keeps the Code tab and tells the block under the notice', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('@a = 1\n\nconsole.gets\n');
        await waitForEditorValue(driver, 'console.gets');
        await clickCodeTab(driver);
        await driver.wait(
            () =>
                driver.executeScript(
                    `return document.querySelector('[role="tab"]').getAttribute('aria-selected') === 'true'`,
                ),
            10000,
            'The Code tab was not selected',
        );

        await clickJapaneseTab(driver);
        await waitForTestIdPresence(driver, 'dncl-code-tab-problem', true);
        // Back in the Code tab, not in the Ruby tab nor in the Japanese tab
        expect(
            await driver.executeScript(
                `return document.querySelector('[role="tab"]').getAttribute('aria-selected') === 'true'`,
            ),
        ).toBe(true);
        expect(await isTabSelected(driver, 'gui-tab-ruby')).toBe(false);
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(false);
        const detail = await driver.executeScript(
            `return document.querySelector('[data-testid="dncl-code-tab-problem-detail"]').textContent`,
        );
        expect(detail).toContain('「入力する」のブロックが、それだけで置かれています。');
        expect(detail).not.toContain('console');
        // The block is glowed in the script area
        await driver.wait(
            () =>
                driver.executeScript(`return document.querySelector('.blocklyMainBackground') !== null &&
                document.querySelector('[filter="url(#blocklyStackGlowFilter)"]') !== null`),
            10000,
            'The block was not glowed',
        );

        // Deleting the block takes the row away, and then the Japanese tab opens
        await driver.executeScript(`
            const target = window.smalruby.vm.editingTarget;
            const lone = Object.values(target.blocks._blocks)
                .find(b => b.topLevel && b.opcode === 'smalrubyConsole_input');
            window.smalruby.vm.runtime.getEditingTarget().blocks.deleteBlock(lone.id);
            window.smalruby.vm.emitWorkspaceUpdate();
        `);
        await waitForTestIdPresence(driver, 'dncl-code-tab-problem', false);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(true);
    });

    // Issue #5078: a definition copied on the Code tab makes two functions of the same name, which have
    // no blocks. The Code tab tells that reason, not "not supported in the Japanese tab".
    test('two definitions of the same function are told by their name on the Code tab (#5078)', async () => {
        await loadInRubyMode(driver);
        await fillInRubyProgram('def self.foo\nend\n');
        await waitForEditorValue(driver, 'def self.foo');
        await clickCodeTab(driver);
        await waitForCodeTabSelected(driver);
        // The script area has to show the blocks before and after the copy, or its update undoes the copy
        const waitForDefinitions = (count) =>
            driver.wait(
                () =>
                    driver.executeScript(`
                        const ids = Object.values(window.smalruby.vm.editingTarget.blocks._blocks)
                            .filter((b) => b.opcode === 'procedures_definition').map((b) => b.id);
                        return ids.length === ${count} && ids.every((id) =>
                            [...document.querySelectorAll('.blocklyBlockCanvas [data-id]')]
                                .some((e) => e.getAttribute('data-id') === id));
                    `),
                10000,
                `${count} definitions were not shown`,
            );
        await waitForDefinitions(1);
        await driver.executeScript(`
            const { blocks } = window.smalruby.vm.editingTarget;
            const all = Object.values(blocks._blocks);
            const definition = all.find((b) => b.opcode === 'procedures_definition');
            const prototype = all.find((b) => b.opcode === 'procedures_prototype');
            const copy = (block, changes) => ({ ...JSON.parse(JSON.stringify(block)), ...changes });
            const input = { name: 'custom_block', block: 'copy-prototype', shadow: 'copy-prototype' };
            blocks.createBlock(copy(definition, { id: 'copy', y: 400, inputs: { custom_block: input } }));
            blocks.createBlock(copy(prototype, { id: 'copy-prototype', parent: 'copy' }));
            window.smalruby.vm.emitWorkspaceUpdate();
        `);
        await waitForDefinitions(2);

        await clickJapaneseTab(driver);
        await waitForTestIdPresence(driver, 'dncl-code-tab-problem', true);
        const detail = await driver.executeScript(
            `return document.querySelector('[data-testid="dncl-code-tab-problem-detail"]').textContent`,
        );
        expect(detail).toBe('「foo」というブロック定義はすでに存在しています。\n別の名前を使ってください。');
        await waitForCodeTabSelected(driver);

        await driver.executeScript(`
            window.smalruby.vm.editingTarget.blocks.deleteBlock('copy');
            window.smalruby.vm.emitWorkspaceUpdate();
        `);
        await clickJapaneseTab(driver);
        await waitForMonacoLanguage(driver, 'dncl');
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(true);
    });

    test('DNCL to furigana switch restores block palette on Code tab', async () => {
        // Start in DNCL mode
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitForMonacoLanguage(driver, 'dncl');

        // Switch to furigana mode
        await clickRubyTab(driver);
        await clickByTestId(driver, 'ruby-toolbar-mode-furigana');
        await waitForActiveState(driver, 'ruby-toolbar-mode-furigana', true);

        // Switch to Code tab
        await clickCodeTab(driver);

        // Wait for extension button to be visible and not disabled
        await driver.wait(
            () =>
                driver.executeScript(
                    `const btn = document.querySelector('[class*="extension-button_extension-button-container"]');` +
                        `return btn && btn.style.display !== 'none' && !btn.className.includes('Disabled');`,
                ),
            10000,
            'Extension button did not become visible and enabled after leaving DNCL mode',
        );

        // Verify block palette has full categories
        const categoryCount = await driver.executeScript(
            `const toolbox = document.querySelector('.blocklyToolbox');` +
                `if (!toolbox || toolbox.style.display === 'none') return 0;` +
                `return toolbox.querySelectorAll('.blocklyToolboxCategory').length;`,
        );
        expect(categoryCount).toBeGreaterThan(DNCL_TOOLBOX_CATEGORY_COUNT);
    });
});
