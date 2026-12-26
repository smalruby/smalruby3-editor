import path from 'path';
import { By, Key, until } from 'selenium-webdriver';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { currentRubyProgram, fillInRubyProgram } = rubyHelper;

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

// A run writes this program again from the blocks: the first line becomes 2 lines.
const PROGRAM_OF_ONE_LINE_ASSIGNMENTS = ['a = 1, b = 2', 'c = a + b', '表示する(c)'].join('\n');
const PROGRAM_WRITTEN_AGAIN = ['a = 1', 'b = 2', 'c = a + b', '表示する(c)'].join('\n');

// Still going when the tab is left (a loop that draws nothing goes round many times a frame).
const LONG_PROGRAM = [
    'kosu = 0',
    'i を 1 から 10000000 まで 1 ずつ増やしながら繰り返す:',
    '    kosu = kosu + 1',
].join('\n');
const ASKING_PROGRAM = ['y = 1', 'x = 【外部からの入力】', '表示する(x)'].join('\n');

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
            rowLines: [...document.querySelectorAll('[data-testid="dncl-trace-row"]')]
                .map(it => Number(it.dataset.line)).filter(Boolean),
            compared: texts('dncl-trace-compare-cell'),
            stale: Boolean(document.querySelector('[data-testid="dncl-trace-stale"]')),
        };
    `);

const startWithProgram = async (d, program = PROGRAM) => {
    await loadUri(START_URI);
    await waitFor(d, () => exists(d, 'gui-tab-japanese'), 'The page was not shown');
    // The switch 「実行回数とトレース」 is read when the page opens.
    await d.executeScript(`localStorage.setItem('smalruby:dnclTraceShown', 'true')`);
    await loadUri(START_URI);
    await waitFor(d, () => exists(d, 'gui-tab-japanese'), 'The page was not shown');
    await pause(1500);
    await openJapaneseTab(d);
    await fillInRubyProgram(program);
    await pause(500);
};

const run = async (d) => {
    await clickByTestId(d, 'ruby-toolbar-execute');
    await waitFor(d, async () => (await readRun(d)).badges.length > 0, 'The program did not run');
    await pause(1000);
};

const INTERRUPTED = '実行が途中で終わりました。もう一度 ▶（実行）を押しましょう。';

// ② 実行する (or the step shown now): its text, and whether the run can be compared.
const readStep = (d) =>
    d.executeScript(`
        const find = testId => document.querySelector('[data-testid="' + testId + '"]');
        const compare = find('dncl-trace-to-compare');
        return {
            phase: find('dncl-trace-prediction')?.dataset.phase,
            note: find('dncl-trace-run-note')?.textContent,
            canCompare: Boolean(compare) && !compare.disabled,
        };
    `);

const waitForNote = (d, pattern) =>
    waitFor(d, async () => pattern.test((await readStep(d)).note || ''), `The text did not become ${pattern}`);

const makePrediction = async (d) => {
    await clickByTestId(d, 'dncl-trace-make');
    await waitFor(d, () => exists(d, 'dncl-trace-to-run'), 'The table to predict was not made');
    await clickByTestId(d, 'dncl-trace-to-run');
    await waitFor(d, () => exists(d, 'dncl-trace-run-note'), 'The step to run was not shown');
};

// The rows of the table to predict: what is written in their cells, and the step shown.
const readPrediction = (d) =>
    d.executeScript(`
        const find = testId => document.querySelector('[data-testid="' + testId + '"]');
        return {
            phase: find('dncl-trace-prediction')?.dataset.phase,
            hasTable: Boolean(find('dncl-trace-to-run')),
            fillAll: Boolean(find('dncl-trace-fill-all')?.checked),
            values: [...document.querySelectorAll('[data-testid="dncl-trace-predict-input"]')].map(it => it.value),
        };
    `);
const NO_PREDICTION = { phase: 'predict', hasTable: false, fillAll: true, values: [] };

// A table to predict only what is shown (not the first choice), with a value written in it.
const writePrediction = async (d) => {
    await clickByTestId(d, 'dncl-trace-fill-output');
    await clickByTestId(d, 'dncl-trace-make');
    await waitFor(d, () => exists(d, 'dncl-trace-predict-input'), 'The table to predict was not made');
    await (await d.findElement(By.css('[data-testid="dncl-trace-predict-input"]'))).sendKeys('17');
    const written = await readPrediction(d);
    expect(written).toMatchObject({ phase: 'predict', hasTable: true, fillAll: false });
    expect(written.values).toContain('17');
    return written;
};

const openFileMenu = (d) =>
    d
        .findElement(By.xpath('//div[contains(@class, "menu-bar_menu-bar-item")][.//*[text()="ファイル"]]'))
        .then((menu) => menu.click());

// The page asks whether to throw the changed program away.
const acceptReplacing = async (d) => {
    try {
        await d.wait(until.alertIsPresent(), 2000);
    } catch (_e) {
        return;
    }
    await d.switchTo().alert().accept();
};

const selectTarget = async (d, isStage) => {
    await d.executeScript(
        `const vm = window.smalruby.vm;
        vm.setEditingTarget(vm.runtime.targets.find(it => it.isStage === arguments[0]).id);`,
        isStage,
    );
    await pause(1500);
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

    // Issue #4985: the run has to take the lines of the Japanese it wrote again, not the ones before.
    test('the badges and the rows of the table are on the lines written again by the run', async () => {
        await startWithProgram(driver, PROGRAM_OF_ONE_LINE_ASSIGNMENTS);
        await run(driver);

        expect((await currentRubyProgram()).trimEnd()).toBe(PROGRAM_WRITTEN_AGAIN);
        const { badges, rowLines, stale } = await readRun(driver);
        expect({ badges, rowLines, stale }).toEqual({
            badges: [1, 2, 3, 4].map((line) => [line, 1, false]),
            rowLines: [1, 2, 3, 4],
            stale: false,
        });
    });

    // Issue #4988: the values up to there are not told as the result of the run.
    test.each([
        ['with a prediction', true],
        ['without a prediction', false],
    ])('a long run ends midway when the tab is left (%s)', async (_name, predicts) => {
        await startWithProgram(driver, LONG_PROGRAM);
        if (predicts) await makePrediction(driver);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForNote(driver, /^実行しています。/);
        await pause(500);
        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        await waitForNote(driver, /^実行が途中で/);
        expect(await readStep(driver)).toEqual({ phase: 'run', note: INTERRUPTED, canCompare: false });
        expect((await readRun(driver)).rows.length).toBeGreaterThan(0);
    });

    test('a run stopped after a line ends midway when the tab is left; the next run is the result', async () => {
        await startWithProgram(driver);
        await makePrediction(driver);
        await clickByTestId(driver, 'ruby-toolbar-step-line');
        await waitForNote(driver, /1 行進める/);
        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        await waitForNote(driver, /^実行が途中で/);
        expect(await readStep(driver)).toEqual({ phase: 'run', note: INTERRUPTED, canCompare: false });

        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitFor(
            driver,
            async () => (await readStep(driver)).phase === 'compare',
            'The run was not compared with the prediction',
        );
        expect(await exists(driver, 'dncl-trace-summary')).toBe(true);
    });

    test('the text stays after going to the other tabs once the run ended, or while it waits for an input', async () => {
        await startWithProgram(driver);
        await run(driver);
        const { note } = await readStep(driver);
        expect(note).toMatch(/^実行した結果です。/);
        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        expect((await readStep(driver)).note).toBe(note);

        await startWithProgram(driver, ASKING_PROGRAM);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForNote(driver, /入力を待っています/);
        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        await waitForNote(driver, /入力を待っています/);
    });

    // Issue #5028: the program is made into blocks already, so the run goes on outside the Japanese tab.
    test('a run that goes on to its end after the tab is left is the result, with all its rows', async () => {
        await startWithProgram(driver, ASKING_PROGRAM);
        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForNote(driver, /入力を待っています/);
        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        await waitForNote(driver, /入力を待っています/);
        const input = await driver.findElement(By.css('[data-testid="smalruby-console-input"]'));
        await input.sendKeys('3', Key.ENTER);
        await waitForNote(driver, /^実行した結果です。/);
        const { badges, rowLines } = await readRun(driver);
        expect(badges).toEqual([1, 2, 3].map((line) => [line, 1, false]));
        expect(rowLines).toEqual([1, 2, 3]);
    });

    // Issue #4989: the prediction is of the program of its project.
    test('the prediction stays after going to the stage and to the Code tab', async () => {
        await startWithProgram(driver);
        const written = await writePrediction(driver);

        await selectTarget(driver, true);
        await selectTarget(driver, false);
        expect(await readPrediction(driver)).toEqual(written);

        await openOtherTab(driver, CODE_TAB);
        await openJapaneseTab(driver);
        expect(await readPrediction(driver)).toEqual(written);
    });

    test('a new project and another project start over from the first step', async () => {
        await startWithProgram(driver);
        await writePrediction(driver);
        await openFileMenu(driver);
        await driver.findElement(By.xpath('//li[.//*[text()="新規"] or text()="新規"]')).then((item) => item.click());
        await acceptReplacing(driver);
        await waitFor(
            driver,
            async () => !(await readPrediction(driver)).hasTable,
            'The prediction stayed in the new project',
        );
        expect(await readPrediction(driver)).toEqual(NO_PREDICTION);

        await startWithProgram(driver);
        await writePrediction(driver);
        await openFileMenu(driver);
        await driver
            .findElement(
                By.xpath('//li[.//*[text()="コンピューターから読み込む"] or text()="コンピューターから読み込む"]'),
            )
            .then((item) => item.click());
        await acceptReplacing(driver);
        const input = await driver.findElement(By.xpath('//input[@accept=".sb,.sb2,.sb3"]'));
        await input.sendKeys(path.resolve(__dirname, '../fixtures/project1.sb3'));
        await acceptReplacing(driver);
        await waitFor(
            driver,
            async () => !(await readPrediction(driver)).hasTable,
            'The prediction stayed in the project opened',
        );
        expect(await readPrediction(driver)).toEqual(NO_PREDICTION);
    });
});
