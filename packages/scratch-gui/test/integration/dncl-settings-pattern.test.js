import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

// The patterns of settings of the Japanese mode (Issue #1757, #2606): picking one in
// the popup of 「問題の約束」 writes the sentences at the top and the same program by them.
// The popup opens from 「変える」 of the toolbar, or, when the toolbar is too narrow for the
// rules (a 1024px window, Issue #3556), from 「問題の約束を変える…」 of the ⋯ menu.
// The program is written for this test; no question of the test is used.
const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const CODE = ['A = [5, 6]', '表示する(A[0])'].join('\n');

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const existsByTestId = (d, testId) =>
    d.executeScript(`return document.querySelector('[data-testid="${testId}"]') !== null`);

const editorValue = (d) => d.executeScript('return window.monacoEditor.getValue()');

const waitFor = (d, check, message) => d.wait(check, 10000, message);

const bandText = (d) =>
    d.executeScript('return document.querySelector(\'[data-testid="ruby-tab-problem-settings"]\').textContent');

/**
 * Open the popup of the rules: from 「変える」 of the toolbar when the rules are there,
 * otherwise from the first item of the ⋯ menu.
 * @param {object} d - The driver.
 */
const openProblemSettings = async (d) => {
    if (await existsByTestId(d, 'ruby-tab-problem-settings-change')) {
        await clickByTestId(d, 'ruby-tab-problem-settings-change');
        return;
    }
    await clickByTestId(d, 'ruby-toolbar-more-menu');
    await waitFor(d, () => existsByTestId(d, 'ruby-toolbar-menu-problem-settings'), 'The menu did not open');
    await clickByTestId(d, 'ruby-toolbar-menu-problem-settings');
};

/**
 * Open the popup of the rules, pick a pattern and decide.
 * @param {object} d - The driver.
 * @param {string} id - The pattern (`example`, `index-from-one`).
 */
const pickPattern = async (d, id) => {
    await openProblemSettings(d);
    const testId = `problem-settings-modal-pattern-${id}`;
    await waitFor(d, () => existsByTestId(d, testId), 'The popup did not open');
    await d.executeScript(`document.querySelector('[data-testid="${testId}"] input').click()`);
    await clickByTestId(d, 'problem-settings-modal-ok');
    await waitFor(d, async () => !(await existsByTestId(d, testId)), 'The popup did not close');
};

let driver;

describe('Japanese mode: the patterns of settings', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('writes the sentences at the top and the program by them, and back', async () => {
        await loadUri(`${uri}?rubyMode=dncl&locale=ja&tab=ruby`);
        await waitFor(
            driver,
            () =>
                driver.executeScript(
                    'return !!window.monacoEditor && window.monacoEditor.getModel().getLanguageId() === "dncl"',
                ),
            'The Japanese mode did not start',
        );
        await driver.executeScript(`window.monacoEditor.setValue(${JSON.stringify(CODE)});`);

        expect(await bandText(driver)).toContain('添字は 0 から');
        await pickPattern(driver, 'index-from-one');
        await waitFor(
            driver,
            async () => (await editorValue(driver)).startsWith('# すべての配列の添字は 1 から始まる。'),
            'The sentence was not written',
        );
        const value = await editorValue(driver);
        // The auto-correct (on by default) keeps what is written in the comments: the `，` stays.
        expect(value).toContain('# 「and」は「かつ」を意味する論理演算子であり，');
        expect(value.endsWith('A = [5, 6]\n表示する(A[1])')).toBe(true);

        await waitFor(
            driver,
            async () => (await bandText(driver)).includes('添字は 1 から'),
            'The band did not show the rules',
        );
        await pickPattern(driver, 'example');
        await waitFor(
            driver,
            async () => !(await editorValue(driver)).includes('添字は 1 から始まる'),
            'The sentences stayed',
        );
        expect(await editorValue(driver)).toBe(CODE);

        expect(await getLogs()).toEqual([]);
    });
});
