/**
 * Integration tests for the panel of the runtime warnings of the Ruby tab on a phone held sideways
 * (Issue #4703): opening the values at that time leaves the editor lines to read and keeps the zoom
 * buttons inside the editor, with and without the notice of the phone screen.
 */
import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = [
    'def ratio(hits, shots)',
    '  say(hits / shots)',
    'end',
    '',
    'when_flag_clicked do',
    '  @shots = 0',
    '  ratio(1, @shots)',
    'end',
    '',
].join('\n');

// The program stops far down, so the editor scrolls to the line it stopped at.
const LINES_ABOVE = 20;
const LONG_PROGRAM = `${'# memo\n'.repeat(LINES_ABOVE)}${PROGRAM}`;

const NOTICE_DISMISSED_KEY = 'smalruby:mobileModeNoticeDismissed';

// The most of the panel on a screen with room for it ($size-runtime-panel-max).
const PANEL_MAX_PX = 230;

let driver;

const exists = (testId) =>
    driver.executeScript(`return Boolean(document.querySelector('[data-testid="${testId}"]'));`);

const click = (testId) => driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click();`);

const waitFor = (testId) => driver.wait(() => exists(testId), 10000, `${testId} was not shown`);

const setScreen = (width, height) =>
    driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
    });

/**
 * Where the parts of the Ruby tab are, and whether a press at their middle reaches them.
 * @returns {Promise<object>} The parts.
 */
const measure = () =>
    driver.executeScript(`
        const find = (testId) => document.querySelector('[data-testid="' + testId + '"]');
        const part = (element) => {
            const { top, bottom, left, right, height } = element.getBoundingClientRect();
            const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
            return { top, bottom, left, right, height, pressable: element.contains(hit) };
        };
        const lineHeight = window.monacoEditor.getOption(window.monaco.editor.EditorOption.lineHeight);
        const editor = part(find('ruby-editor'));
        const row = find('ruby-runtime-warning-row');
        const stop = find('ruby-runtime-stop');
        const monacoRoot = document.querySelector('[data-testid="ruby-editor"] .monaco-editor');
        const lineTop =
            monacoRoot.getBoundingClientRect().top +
            window.monacoEditor.getTopForLineNumber(Number(row.dataset.line)) -
            window.monacoEditor.getScrollTop();
        return {
            editor,
            stoppedLine: { top: lineTop, bottom: lineTop + lineHeight },
            stopHead: part(stop.firstElementChild),
            editorLines: Math.floor(editor.height / lineHeight),
            more: part(find('ruby-toolbar-more-menu')),
            panel: part(find('ruby-runtime-warnings')),
            zoomButtons: ['ruby-screenshot', 'ruby-zoom-in', 'ruby-zoom-out', 'ruby-zoom-reset']
                .map(find)
                .filter(Boolean)
                .map(part),
        };
    `);

/**
 * Stops the program at a violation on a screen, with its values closed.
 * @param {object} screen - The screen.
 * @param {number} screen.width - The width.
 * @param {number} screen.height - The height.
 * @param {boolean} screen.notice - Whether the notice of the phone screen is shown.
 * @param {string} [screen.program] - The program.
 * @param {number} [screen.cursorLine] - The line of the script to run.
 * @param {string} [screen.query] - More of the query of the URL, such as `&features=handy`.
 */
const stopAtViolation = async ({ width, height, notice, query = '', program = PROGRAM, cursorLine = 6 }) => {
    await setScreen(width, height);
    const url = `${uri}?tab=ruby&ruby_version=2${query}`;
    await loadUri(url);
    await driver.executeScript(
        notice
            ? `localStorage.removeItem('${NOTICE_DISMISSED_KEY}');`
            : `localStorage.setItem('${NOTICE_DISMISSED_KEY}', 'true');`,
    );
    await loadUri(url);
    await fillInRubyProgram(program);
    await driver.executeScript(`window.monacoEditor.setPosition({lineNumber: ${cursorLine}, column: 1});`);
    await click('ruby-toolbar-execute');
    await waitFor('ruby-runtime-stop');
    await waitFor('ruby-runtime-warning-values');
};

const openValues = async () => {
    await click('ruby-runtime-warning-values');
    await waitFor('ruby-runtime-warning-details');
};

const expectZoomButtonsInEditor = ({ editor, more, zoomButtons }, count) => {
    expect(zoomButtons).toHaveLength(count);
    zoomButtons.forEach((button) => {
        expect(button.top).toBeGreaterThanOrEqual(editor.top);
        expect(button.bottom).toBeLessThanOrEqual(editor.bottom);
        expect(button.pressable).toBe(true);
    });
    expect(more.pressable).toBe(true);
};

describe('Runtime warnings of the Ruby tab on a phone held sideways (Issue #4703)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test.each([
        { width: 844, height: 390, notice: true, query: '', buttons: 3 },
        { width: 844, height: 390, notice: false, query: '', buttons: 3 },
        // The handy features add the camera over the zoom buttons.
        { width: 844, height: 390, notice: true, query: '&features=handy', buttons: 4 },
        { width: 844, height: 390, notice: false, query: '&features=handy', buttons: 4 },
        { width: 667, height: 375, notice: true, query: '', buttons: 3 },
    ])(
        'the values leave the stopped line to read: $width x $height, notice $notice$query',
        async ({ buttons, ...screen }) => {
            await stopAtViolation(screen);
            expect(await exists('mobile-mode-notice')).toBe(screen.notice);
            expectZoomButtonsInEditor(await measure(), buttons);

            await openValues();
            const opened = await measure();
            // The stopped line and the exception under it (3 lines) fit.
            expect(opened.editorLines).toBeGreaterThanOrEqual(4);
            expect(Math.abs(opened.editor.bottom - opened.panel.top)).toBeLessThanOrEqual(1);
            expectZoomButtonsInEditor(opened, buttons);

            // The last caller is read by scrolling inside the panel.
            const lastCaller = await driver.executeScript(`
                const callers = document.querySelectorAll('[data-testid="ruby-runtime-warning-details"] li');
                const last = callers[callers.length - 1];
                last.scrollIntoView({ block: 'nearest' });
                const { top, bottom } = last.getBoundingClientRect();
                return { top, bottom };
            `);
            expect(lastCaller.top).toBeGreaterThanOrEqual(opened.panel.top);
            expect(lastCaller.bottom).toBeLessThanOrEqual(opened.panel.bottom);

            await click('ruby-runtime-warning-values');
            await driver.wait(
                async () => !(await exists('ruby-runtime-warning-details')),
                10000,
                'The values did not close',
            );
            expectZoomButtonsInEditor(await measure(), buttons);
        },
    );

    test.each([{ notice: true }, { notice: false }])(
        'the line it stopped at far down stays in view under the values: notice $notice',
        async ({ notice }) => {
            const expectStopInView = async () => {
                await driver.wait(
                    async () => {
                        const { editor, stoppedLine, stopHead } = await measure();
                        return (
                            stoppedLine.top >= editor.top &&
                            stoppedLine.bottom <= editor.bottom &&
                            stopHead.height > 0 &&
                            stopHead.bottom <= editor.bottom
                        );
                    },
                    5000,
                    'The line it stopped at and its exception are out of the editor',
                );
            };
            await stopAtViolation({
                width: 844,
                height: 390,
                notice,
                program: LONG_PROGRAM,
                cursorLine: LINES_ABOVE + 6,
            });
            await expectStopInView();
            await openValues();
            await expectStopInView();
        },
    );

    test('the panel keeps its height and the editor does not scroll on a PC', async () => {
        await stopAtViolation({
            width: 1300,
            height: 600,
            notice: false,
            program: LONG_PROGRAM,
            cursorLine: LINES_ABOVE + 6,
        });
        const scrollTop = () => driver.executeScript('return window.monacoEditor.getScrollTop();');
        const before = await scrollTop();
        expect(before).toBeGreaterThan(0);
        await openValues();
        expect(await scrollTop()).toBe(before);
        const opened = await measure();
        expect(opened.panel.height).toBe(PANEL_MAX_PX);
        expectZoomButtonsInEditor(opened, 3);
        // One column, as before.
        expect(new Set(opened.zoomButtons.map(({ left }) => left)).size).toBe(1);
    });
});
