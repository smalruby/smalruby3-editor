/**
 * While the Japanese program is stepped one line at a time, the band of the step is over the trace.
 * The trace stays inside the window, and its last row (the line that just ran) is read whole (Issue #5124).
 */
import path from 'path';
import { By } from 'selenium-webdriver';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickXpath, getDriver, loadUri } = seleniumHelper;
const { fillInRubyProgram } = new RubyHelper(seleniumHelper);

const uri = path.resolve(__dirname, '../../build/index.html');
const URL = `${uri}?locale=ja&tab=japanese&no_beforeunload=1&class_hours=off`;

// Every line changes a variable, so every step adds a row: enough rows to scroll on every size.
const LINES = 12;
const PROGRAM = `${Array.from({ length: LINES }, (_, index) => `a = ${index + 1}`).join('\n')}\n`;
const STEPS = LINES - 1;

let driver;

// The window is made larger by its frame, so the page itself has the size.
const setViewport = async (width, height) => {
    await driver.manage().window().setRect({ width, height });
    const inner = await driver.executeScript('return [window.innerWidth, window.innerHeight];');
    await driver
        .manage()
        .window()
        .setRect({ width: width + (width - inner[0]), height: height + (height - inner[1]) });
    await driver.wait(
        () =>
            driver.executeScript(
                'return window.innerWidth === arguments[0] && window.innerHeight === arguments[1]',
                width,
                height,
            ),
        10000,
        `The page did not become ${width}x${height}`,
    );
};

const waitForJapaneseEditor = (phone) =>
    driver.wait(
        () =>
            driver.executeScript(
                `const editor = window.monacoEditor;
                const rail = document.querySelector('[data-testid="mobile-side-rail"]');
                return Boolean(rail) === arguments[0] && Boolean(editor && editor.getModel()) &&
                    document.contains(editor.getDomNode()) && editor.getModel().getLanguageId() === 'dncl';`,
                phone,
            ),
        20000,
        'The Japanese tab did not open',
    );

const openJapaneseTab = async (width, height, phone) => {
    await loadUri(URL);
    await driver.executeScript(`
        window.localStorage.setItem('smalruby:dnclTraceShown', 'true');
        // The notice of the phone layout covers the toolbar until it is closed.
        window.localStorage.setItem('smalruby:mobileModeNoticeDismissed', 'true');
    `);
    await loadUri(URL);
    await waitForJapaneseEditor(false);
    // loadUri sets the size of the window, so the page gets its size after it.
    await setViewport(width, height);
    await waitForJapaneseEditor(phone);
    await fillInRubyProgram(PROGRAM);
};

const stepLine = async (testId, count) => {
    await clickXpath(`//*[@data-testid="${testId}"]`);
    await driver.wait(
        async () => {
            const [status] = await driver.findElements(By.css('[data-testid="dncl-step-bar-status"]'));
            return Boolean(status) && (await status.getText()).includes(`${count} 歩め`);
        },
        10000,
        `The program did not stop at the step ${count}`,
    );
};

/**
 * The height of the editor, and the edges of the trace once its table is scrolled to the last row.
 * @returns {Promise<object>} The measures, in px of the window.
 */
const measure = () =>
    driver.executeScript(`
        const trace = document.querySelector('[data-testid="dncl-trace-prediction"]');
        const rows = [...trace.querySelectorAll('[data-testid="dncl-trace-row"]')];
        const body = trace.lastElementChild;
        const last = rows[rows.length - 1];
        // Only the table is scrolled: scrollIntoView would also move the panel out of the window into it.
        if (last) body.scrollTop += last.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom;
        const bodyBox = body.getBoundingClientRect();
        const row = last && last.getBoundingClientRect();
        return {
            windowHeight: window.innerHeight,
            editorHeight: window.monacoEditor.getDomNode().getBoundingClientRect().height,
            traceBottom: trace.getBoundingClientRect().bottom,
            bodyTop: bodyBox.top,
            bodyBottom: bodyBox.bottom,
            rows: rows.length,
            rowTop: row && row.top,
            rowBottom: row && row.bottom
        };
    `);

describe('The trace under the band of the step of the Japanese tab (Issue #5124)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test.each([
        [1300, 600, false],
        [844, 390, true],
    ])('stays in the window at %ix%i, and the last row is seen whole', async (width, height, phone) => {
        await openJapaneseTab(width, height, phone);
        const before = await measure();
        expect(before.traceBottom).toBeLessThanOrEqual(before.windowHeight);

        await stepLine('ruby-toolbar-step-line', 1);
        for (let count = 2; count <= STEPS; count++) {
            await stepLine('dncl-step-bar-step', count);
        }
        const stopped = await measure();
        // Half a pixel is left for the rounding of the browser.
        expect(stopped.traceBottom).toBeLessThanOrEqual(stopped.windowHeight + 0.5);
        expect(stopped.traceBottom).toBeCloseTo(before.traceBottom, 0);
        expect(stopped.editorHeight).toBeCloseTo(before.editorHeight, 0);
        expect(stopped.rows).toBeGreaterThanOrEqual(STEPS);
        expect(stopped.rowTop).toBeGreaterThanOrEqual(stopped.bodyTop - 0.5);
        expect(stopped.rowBottom).toBeLessThanOrEqual(Math.min(stopped.bodyBottom, stopped.windowHeight) + 0.5);

        // The band goes away at the end of the program.
        await clickXpath('//*[@data-testid="dncl-step-bar-to-end"]');
        await driver.wait(
            async () => !(await driver.findElements(By.css('[data-testid="dncl-step-bar"]'))).length,
            10000,
            'The band of the step did not go away',
        );
        const ended = await measure();
        expect(ended.traceBottom).toBeCloseTo(before.traceBottom, 0);
        expect(ended.editorHeight).toBeCloseTo(before.editorHeight, 0);
    });
});
