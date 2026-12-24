import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');
const START_URI = `${uri}?locale=ja&rubyMode=ruby&japanese_tab_lock_minutes=0`;

// Counts the elements bigger than 3 of [3, 7, 2].
const PROGRAM = [
    'Data = [3, 7, 2]',
    'kosu = 0',
    'i を 0 から 2 まで 1 ずつ増やしながら繰り返す:',
    '    もし Data[i] > 3 ならば:',
    '        kosu = kosu + 1',
    '表示する(kosu)',
].join('\n');

const CODE_TAB = 0;
const COSTUMES_TAB = 1;
const SOUNDS_TAB = 2;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const exists = (d, testId) => d.executeScript(`return Boolean(document.querySelector('[data-testid="${testId}"]'))`);

const waitFor = (d, condition, message) => d.wait(condition, 10000, message);

const waitForJapanese = (d) =>
    waitFor(
        d,
        () =>
            d.executeScript(`
                const editor = window.monacoEditor;
                return document.querySelector('[data-testid="gui-tab-japanese"]')?.getAttribute('aria-selected') ===
                    'true' && Boolean(editor) && editor.getModel().getLanguageId() === 'dncl';
            `),
        'The Japanese tab was not opened',
    );

const openJapaneseTab = async (d) => {
    await clickByTestId(d, 'gui-tab-japanese');
    await waitForJapanese(d);
    // The Japanese of the program is written once the Ruby is ready.
    await pause(700);
};

const openOtherTab = async (d, index) => {
    await d.executeScript(`document.querySelectorAll('[role="tab"]')[${index}].click()`);
    await waitFor(
        d,
        () =>
            d.executeScript(
                `return document.querySelectorAll('[role="tab"]')[${index}].getAttribute('aria-selected') === 'true'`,
            ),
        `The tab ${index} was not opened`,
    );
    await pause(700);
};

// The badges of the run counts (the decorations of the lines) and the trace of the screen.
const readRun = (d) =>
    d.executeScript(`
        const badges = window.monacoEditor.getModel().getAllDecorations()
            .filter(it => /dncl-run-count/.test(it.options.linesDecorationsClassName || ''))
            .map(it => {
                const name = it.options.linesDecorationsClassName;
                return [it.range.startLineNumber, Number(/dncl-run-count-(\\d+)/.exec(name)[1]), /stale/.test(name)];
            })
            .sort((a, b) => a[0] - b[0]);
        const texts = testId => [...document.querySelectorAll('[data-testid="' + testId + '"]')].map(it => it.textContent);
        return {
            badges,
            rows: texts('dncl-trace-row'),
            compared: texts('dncl-trace-compare-cell'),
            stale: Boolean(document.querySelector('[data-testid="dncl-trace-stale"]')),
        };
    `);

const startWithProgram = async (d) => {
    await loadUri(START_URI);
    await waitFor(d, () => exists(d, 'gui-tab-japanese'), 'The page was not shown');
    // The switch 「実行回数とトレース」 is read when the page opens.
    await d.executeScript(`localStorage.setItem('smalruby:dnclTraceShown', 'true')`);
    await loadUri(START_URI);
    await waitFor(d, () => exists(d, 'gui-tab-japanese'), 'The page was not shown');
    await pause(1500);
    await openJapaneseTab(d);
    await fillInRubyProgram(PROGRAM);
    await pause(500);
};

const run = async (d) => {
    await clickByTestId(d, 'ruby-toolbar-execute');
    await waitFor(d, async () => (await readRun(d)).badges.length > 0, 'The program did not run');
    await pause(1000);
};

let driver;

describe('The run counts and the trace across the tabs (Issue #4802)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('the badges and the table stay after going to the other tabs again and again', async () => {
        await startWithProgram(driver);
        await run(driver);
        const before = await readRun(driver);
        expect(before.badges).toHaveLength(6);
        expect(before.rows.length).toBeGreaterThan(0);
        expect(before.stale).toBe(false);

        for (const tab of [CODE_TAB, CODE_TAB, COSTUMES_TAB, COSTUMES_TAB, SOUNDS_TAB]) {
            await openOtherTab(driver, tab);
            await openJapaneseTab(driver);
            expect(await readRun(driver)).toEqual(before);
        }
        expect(await getLogs()).toEqual([]);
    });

    test('the comparison with the prediction goes on after going to the other tabs twice', async () => {
        await startWithProgram(driver);
        await clickByTestId(driver, 'dncl-trace-make');
        await pause(300);
        await run(driver);
        await driver.executeScript(
            `document.querySelector('[data-testid="dncl-trace-step"][data-step="compare"]').click()`,
        );
        await pause(300);
        const before = await readRun(driver);
        expect(before.compared.length).toBeGreaterThan(0);

        for (const tab of [CODE_TAB, COSTUMES_TAB]) {
            await openOtherTab(driver, tab);
            await openJapaneseTab(driver);
            expect(await readRun(driver)).toEqual(before);
        }
    });

    test('the badges and the table stay when the Japanese tab is left before its program is written', async () => {
        await startWithProgram(driver);
        await run(driver);
        const before = await readRun(driver);

        await openOtherTab(driver, CODE_TAB);
        // Left at once, while the program is still checked.
        await clickByTestId(driver, 'gui-tab-japanese');
        await openOtherTab(driver, CODE_TAB);
        await pause(1500);
        await openJapaneseTab(driver);
        expect(await readRun(driver)).toEqual(before);
    });

    test('the badges and the table stay when the Japanese tab is left at once and opened again', async () => {
        await startWithProgram(driver);
        await run(driver);
        const before = await readRun(driver);
        expect(before.badges).toHaveLength(6);

        await openOtherTab(driver, CODE_TAB);
        // Left before the editor is told the program is written in Ruby for a moment, and opened again.
        await driver.executeAsyncScript(`
            const done = arguments[0];
            const wait = () => new Promise(resolve => setTimeout(resolve, 0));
            const openJapanese = () => document.querySelector('[data-testid="gui-tab-japanese"]').click();
            (async () => {
                openJapanese();
                await wait();
                document.querySelectorAll('[role="tab"]')[${CODE_TAB}].click();
                await wait();
                openJapanese();
                done();
            })();
        `);
        await waitForJapanese(driver);
        await pause(1500);
        expect(await readRun(driver)).toEqual(before);
    });

    test('without a run, a later visit left untouched still gives the usual mode back', async () => {
        await startWithProgram(driver);
        await openOtherTab(driver, CODE_TAB);
        expect(await exists(driver, 'dncl-mode-notice')).toBe(true);
        await openJapaneseTab(driver);
        await openOtherTab(driver, CODE_TAB);
        expect(await exists(driver, 'dncl-mode-notice')).toBe(false);
    });
});
