import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = 'x = 1\n表示する(x)\nx = x + 1\n表示する(x)\n';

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
        await driver.manage().window().setRect({ width: 500, height: 900 });
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(driver, isProgram, 'The program was not shown in the phone layout');

        await driver.manage().window().setRect({ width: 1400, height: 900 });
        await waitForMonacoLanguage(driver, 'dncl');
        await waitForEditorValue(driver, isProgram, 'The program was not shown after the window became wide');
    });
});
