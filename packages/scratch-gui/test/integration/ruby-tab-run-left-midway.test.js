import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');
const START_URI = `${uri}?locale=ja&rubyMode=ruby&japanese_tab_lock_minutes=0`;

// Runs on until it is stopped, for all the time the test takes.
const JAPANESE_PROGRAM = [
    's = 0',
    'i を 1 から 40000000 まで 1 ずつ増やしながら繰り返す:',
    '    s = s + i',
    '表示する(s)',
].join('\n');
const RUBY_PROGRAM = ['loop do', '  move(1)', 'end'].join('\n');

// A run inside a method glows by the id of the `def`, not of the script it started from (Issue #4829).
const METHOD_PROGRAM = ['foo', '', 'def foo', '  loop do', '    move(1)', '  end', 'end'].join('\n');
const ASKING_METHOD_PROGRAM = ['foo', '', 'def foo', '  ask("name?")', '  move(1)', 'end'].join('\n');

// The script that is lit last (the green flag) ends while the other one runs on, with a clone (Issue #4902).
const TWO_SCRIPTS_PROGRAM = [
    'self.when(:flag_clicked) do',
    '  create_clone("_myself_")',
    '  broadcast("go")',
    'end',
    '',
    'self.when(:receive, "go") do',
    '  loop do',
    '    move(1)',
    '  end',
    'end',
].join('\n');

const JAPANESE_TAB = 'gui-tab-japanese';
const RUBY_TAB = 'gui-tab-ruby';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const waitFor = (d, condition, message) => d.wait(condition, 10000, message);

const openTextTab = async (d, testId, language) => {
    await clickByTestId(d, testId);
    await waitFor(
        d,
        () =>
            d.executeScript(`
                const editor = window.monacoEditor;
                return document.querySelector('[data-testid="${testId}"]')?.getAttribute('aria-selected') === 'true' &&
                    Boolean(editor) && editor.getModel().getLanguageId() === '${language}';
            `),
        `The tab ${testId} was not opened`,
    );
    // The program is written in the language of the tab once the Ruby is ready.
    await pause(700);
};

const openCodeTab = async (d) => {
    await d.executeScript(`document.querySelectorAll('[role="tab"]')[0].click()`);
    await waitFor(
        d,
        () =>
            d.executeScript(
                `return document.querySelectorAll('[role="tab"]')[0].getAttribute('aria-selected') === 'true'`,
            ),
        'The Code tab was not opened',
    );
    await pause(700);
};

// Whether the button of the toolbar says it stops the run, and the threads that run.
const readRun = (d) =>
    d.executeScript(`
        return {
            stops: document.querySelector('[data-testid="ruby-toolbar-execute"]').getAttribute('aria-label') ===
                '実行を停止',
            threads: window.smalruby.vm.runtime.threads.filter(it => !it.updateMonitor && !it.isKilled).length,
        };
    `);

const waitForRun = (d, running, message) =>
    waitFor(
        d,
        async () => {
            const run = await readRun(d);
            return run.stops === running && run.threads > 0 === running;
        },
        message,
    );

const isAsking = (d) =>
    d.executeScript(`return Boolean(document.querySelector('[class*="question_question-input"]'))`);

const load = async (d, traceShown, startUri = START_URI) => {
    await loadUri(startUri);
    await waitFor(
        d,
        () => d.executeScript(`return Boolean(document.querySelector('[data-testid="${JAPANESE_TAB}"]'))`),
        'The page was not shown',
    );
    // The switch 「実行回数とトレース」 is read when the page opens.
    await d.executeScript(`localStorage.setItem('smalruby:dnclTraceShown', '${traceShown}')`);
    await loadUri(startUri);
    await waitFor(
        d,
        () => d.executeScript(`return Boolean(document.querySelector('[data-testid="${JAPANESE_TAB}"]'))`),
        'The page was not shown',
    );
    await pause(1500);
};

let driver;

describe('The run button while the program runs (Issue #4803, #4829)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test.each([
        ['off', false],
        ['on', true],
    ])('the Japanese program can be run again, with the run counts %s', async (_name, traceShown) => {
        await load(driver, traceShown);
        await openTextTab(driver, JAPANESE_TAB, 'dncl');
        await fillInRubyProgram(JAPANESE_PROGRAM);
        await pause(500);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, true, 'The program did not run');

        await openCodeTab(driver);
        await openTextTab(driver, JAPANESE_TAB, 'dncl');
        await waitForRun(driver, false, 'The button still stops a run that is gone');

        // One press runs it from the start, and one more stops it.
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, true, 'The program did not run again');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, false, 'The program did not stop');
        expect(await getLogs()).toEqual([]);
    });

    test('the Ruby program can be run again', async () => {
        await load(driver, false);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        await fillInRubyProgram(RUBY_PROGRAM);
        await pause(500);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, true, 'The program did not run');

        await openCodeTab(driver);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        // The button tells whether the program runs, whether or not leaving the tab stopped it.
        await waitFor(
            driver,
            async () => {
                const run = await readRun(driver);
                return run.stops === run.threads > 0;
            },
            'The button does not tell whether the program runs',
        );
        if ((await readRun(driver)).stops) {
            await clickByTestId(driver, 'ruby-toolbar-execute');
            await waitForRun(driver, false, 'The program did not stop');
        }
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, true, 'The program did not run again');
        expect(await getLogs()).toEqual([]);
    });

    test('the Ruby program that runs inside a method stops with one press', async () => {
        await load(driver, false);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        await fillInRubyProgram(METHOD_PROGRAM);
        await pause(500);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, true, 'The program did not run');
        await pause(500);

        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, false, 'The program did not stop');
        await pause(500);
        expect(await readRun(driver)).toEqual({ stops: false, threads: 0 });
        expect(await getLogs()).toEqual([]);
    });

    test('the question asked in a method is dropped with one press, after leaving the tab too', async () => {
        await load(driver, false);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        await fillInRubyProgram(ASKING_METHOD_PROGRAM);
        await pause(500);
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, true, 'The program did not run');
        await waitFor(driver, () => isAsking(driver), 'The question was not asked');

        await openCodeTab(driver);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        expect(await readRun(driver)).toEqual({ stops: true, threads: 1 });

        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, false, 'The program did not stop');
        await waitFor(driver, async () => !(await isAsking(driver)), 'The question was left');
        expect(await getLogs()).toEqual([]);
    });

    test('the button stops the script that runs on after another one is over', async () => {
        // The hats outside a class are the Ruby of v1: with v2 the tab asks to change to it.
        await load(driver, false, `${START_URI}&ruby_version=1`);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        await fillInRubyProgram(TWO_SCRIPTS_PROGRAM);
        await pause(500);
        // Leaving the tab makes the blocks the green flag runs.
        await openCodeTab(driver);
        await openTextTab(driver, RUBY_TAB, 'smalruby');
        await driver.executeScript(`document.querySelector('[class*="green-flag_green-flag"]').click()`);
        await waitFor(driver, async () => (await readRun(driver)).threads > 0, 'The program did not run');
        await pause(1000);
        expect(await readRun(driver)).toEqual({ stops: true, threads: 2 });

        // One press stops the sprite and its clone.
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRun(driver, false, 'The program did not stop');
        await pause(500);
        expect(await readRun(driver)).toEqual({ stops: false, threads: 0 });
        expect(await getLogs()).toEqual([]);
    });
});
