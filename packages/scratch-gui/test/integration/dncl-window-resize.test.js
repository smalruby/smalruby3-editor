import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram, getErrors } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = 'x = 1\n表示する(x)\nx = x + 1\n表示する(x)\n';
// The last line makes no Ruby, so the text is only in the editor (Issue #2774).
const WITH_ERROR = 'x = 1\n表示する(x)\ny = ☆ + 2\n';

const getEditorValue = (d) => d.executeScript('return window.monacoEditor && window.monacoEditor.getValue()');

const waitForEditorValue = (d, predicate, message) =>
    d.wait(async () => predicate((await getEditorValue(d)) || ''), 10000, message);

const waitForMonacoLanguage = (d, expected) =>
    d.wait(
        () =>
            d.executeScript(
                `return window.monacoEditor && window.monacoEditor.getModel().getLanguageId() === '${expected}'`,
            ),
        10000,
        `Monaco language did not become "${expected}"`,
    );

// The layout changes after the window does, so the checks wait for the editor made anew (the old
// one still holds the program until it is thrown away).
const markEditor = (d) => d.executeScript('window.__dnclResizeOldEditor = window.monacoEditor;');

const waitForNewEditor = (d, message) =>
    d.wait(
        () =>
            d.executeScript(
                'return Boolean(window.monacoEditor) && window.monacoEditor !== window.__dnclResizeOldEditor',
            ),
        10000,
        message,
    );

const hasSideRail = (d) =>
    d.executeScript('return Boolean(document.querySelector(\'[data-testid="mobile-side-rail"]\'))');

const isTextWithError = (v) => v.includes('y = ☆ + 2') && v.includes('表示する(x)');

const waitForErrorOnLine3 = (d, message) =>
    d.wait(async () => (await getErrors()).some((e) => e.line === 3), 10000, message);

const isProgram = (v) => v.includes('x = x + 1') && v.split('表示する(x)').length === 3;

let driver;

describe('The Japanese tab keeps its program when the window becomes narrow and wide (Issue #2765)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('going through the phone layout and back shows the program again', async () => {
        await driver.manage().window().setRect({ width: 1400, height: 900 });
        await loadUri(`${uri}?locale=ja&tab=japanese`);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram(PROGRAM);
        await waitForEditorValue(driver, isProgram, 'The program was not written');

        // Narrower than 744px draws the phone layout, which makes the editor anew.
        await markEditor(driver);
        await driver.manage().window().setRect({ width: 500, height: 900 });
        await waitForNewEditor(driver, 'The editor was not made anew in the phone layout');
        expect(await hasSideRail(driver)).toBe(true);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(driver, isProgram, 'The program was not shown in the phone layout');

        await markEditor(driver);
        await driver.manage().window().setRect({ width: 1400, height: 900 });
        await waitForNewEditor(driver, 'The editor was not made anew after the window became wide');
        expect(await hasSideRail(driver)).toBe(false);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(driver, isProgram, 'The program was not shown after the window became wide');
    });

    // Issue #2774: the lines that make no Ruby are not in the blocks, but they are kept.
    test('going through the phone layout and back keeps the text with an error', async () => {
        await driver.manage().window().setRect({ width: 1400, height: 900 });
        await loadUri(`${uri}?locale=ja&tab=japanese`);
        await waitForMonacoLanguage(driver, 'dncl');
        await fillInRubyProgram(PROGRAM);
        await waitForEditorValue(driver, isProgram, 'The program was not written');
        await fillInRubyProgram(WITH_ERROR);
        await waitForErrorOnLine3(driver, 'The line that cannot be read was not marked');

        await markEditor(driver);
        await driver.manage().window().setRect({ width: 500, height: 900 });
        await waitForNewEditor(driver, 'The editor was not made anew in the phone layout');
        expect(await hasSideRail(driver)).toBe(true);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(driver, isTextWithError, 'The text with an error was lost in the phone layout');
        await waitForErrorOnLine3(driver, 'The line was not marked in the phone layout');

        await markEditor(driver);
        await driver.manage().window().setRect({ width: 1400, height: 900 });
        await waitForNewEditor(driver, 'The editor was not made anew after the window became wide');
        expect(await hasSideRail(driver)).toBe(false);
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(
            driver,
            isTextWithError,
            'The text with an error was lost after the window became wide',
        );
        await waitForErrorOnLine3(driver, 'The line was not marked after the window became wide');
    });
});
