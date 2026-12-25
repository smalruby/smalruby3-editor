/**
 * On a phone held sideways the trace of the Japanese tab is beside the editor. The lines of the
 * program are read without scrolling sideways there (Issue #4806).
 */
import path from 'path';
import { By } from 'selenium-webdriver';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickXpath, getDriver, loadUri } = seleniumHelper;
const { fillInRubyProgram } = new RubyHelper(seleniumHelper);

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = [
    'Data = [3, 7, 2]',
    'kosu = 0',
    'i を 0 から 2 まで 1 ずつ増やしながら繰り返す:',
    '    もし Data[i] > 3 ならば:',
    '        kosu = kosu + 1',
    '表示する(kosu)',
    '',
].join('\n');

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
        () => driver.executeScript('return window.innerWidth === arguments[0]', width),
        10000,
        `The page did not become ${width}px wide`,
    );
};

/**
 * The font size of the editor, and by how many px the right end of the longest line is hidden
 * (0 or less: every line is seen whole). The scroll position is put back to the left first.
 * @returns {Promise<{fontSize: number, hidden: number, width: number}>} The measures.
 */
const measure = () =>
    driver.executeScript(`
        const editor = window.monacoEditor;
        const options = window.monaco.editor.EditorOption;
        const model = editor.getModel();
        const layout = editor.getLayoutInfo();
        editor.setScrollLeft(0);
        const ends = [];
        for (let line = 1; line <= model.getLineCount(); line++) {
            const at = editor.getScrolledVisiblePosition({
                lineNumber: line, column: model.getLineMaxColumn(line)
            });
            if (at) ends.push(at.left);
        }
        return {
            fontSize: editor.getOption(options.fontSize),
            hidden: Math.max(...ends) - (layout.width - layout.verticalScrollbarWidth),
            width: layout.width
        };
    `);

const waitForFontSize = (expected) =>
    driver.wait(
        async () => (await measure()).fontSize === expected,
        10000,
        `The font size of the editor did not become ${expected}`,
    );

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
    const url = `${uri}?locale=ja&tab=japanese&no_beforeunload=1&class_hours=off`;
    await loadUri(url);
    await driver.executeScript(`
        window.localStorage.removeItem('smalruby:rubyFontSize');
        window.localStorage.setItem('smalruby:dnclTraceShown', 'true');
        // The notice of the phone layout covers the toolbar until it is closed.
        window.localStorage.setItem('smalruby:mobileModeNoticeDismissed', 'true');
    `);
    await loadUri(url);
    await waitForJapaneseEditor(false);
    // loadUri sets the size of the window, so the page gets its size after it. The phone layout
    // makes the editor anew.
    await setViewport(width, height);
    await waitForJapaneseEditor(phone);
    await fillInRubyProgram(PROGRAM);
};

// 「表示を最初に戻す」 of the drawer, pressed while the Japanese tab stays open.
const resetDisplayFromDrawer = async () => {
    await clickXpath('//*[@data-testid="mobile-side-rail-menu"]');
    // The drawer slides in from the left.
    await driver.wait(
        () =>
            driver.executeScript(`
                const drawer = document.querySelector('[data-testid="mobile-drawer"]');
                return Boolean(drawer) && drawer.getBoundingClientRect().left >= 0;
            `),
        10000,
        'The drawer did not open',
    );
    if (!(await driver.findElements(By.css('[data-testid="mobile-drawer-reset-display"]'))).length) {
        await clickXpath('//*[@data-testid="mobile-drawer"]//button[contains(., "設定")]');
    }
    await clickXpath('//*[@data-testid="mobile-drawer-reset-display"]');
    await clickXpath('//*[@data-testid="confirm-dialog-confirm"]');
    await waitForJapaneseEditor(true);
};

describe('The editor beside the trace of the Japanese tab (Issue #4806)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('shows every line whole at 844x390, and the switch puts the letters back', async () => {
        await openJapaneseTab(844, 390, true);
        await waitForFontSize(12);
        await driver.wait(async () => (await measure()).hidden <= 0, 10000, 'A line is cut at the right');

        await clickXpath('//*[@data-testid="ruby-toolbar-run-counts"]');
        await waitForFontSize(16);
    });

    test('keeps the size chosen with the zoom buttons', async () => {
        await openJapaneseTab(844, 390, true);
        await waitForFontSize(12);
        await clickXpath('//button[@data-testid="ruby-zoom-in"]');
        await waitForFontSize(14);
        await clickXpath('//button[@data-testid="ruby-zoom-in"]');
        await waitForFontSize(16);
        await clickXpath('//button[@data-testid="ruby-zoom-reset"]');
        await waitForFontSize(12);
    });

    test('goes back to the first size with the display reset, from 16px too (Issue #4987)', async () => {
        await openJapaneseTab(844, 390, true);
        await waitForFontSize(12);
        for (const size of [14, 16]) {
            await clickXpath('//button[@data-testid="ruby-zoom-in"]');
            await waitForFontSize(size);
        }
        await resetDisplayFromDrawer();
        await waitForFontSize(12);

        await clickXpath('//*[@data-testid="ruby-toolbar-run-counts"]');
        await waitForFontSize(16);
    });

    // Safari on iOS zooms the page in when a text field with letters under 16px takes the focus, and
    // the lines are cut again. Safari has no EditContext, so Monaco types into a hidden textarea.
    test('keeps the hidden text field of the editor at 16px, but not the text being composed', async () => {
        await openJapaneseTab(844, 390, true);
        await waitForFontSize(12);
        await driver.executeScript('window.monacoEditor.updateOptions({ editContext: false });');
        const sizes = await driver.wait(
            () =>
                driver.executeScript(`
                    const field = window.monacoEditor.getDomNode().querySelector('textarea.inputarea');
                    // Monaco writes the size of the letters inline when it draws the new textarea.
                    if (!field || !field.style.fontSize) return null;
                    const sizeOf = () => window.getComputedStyle(field).fontSize;
                    const typing = sizeOf();
                    // Monaco shows the textarea over the line with this class during a composition.
                    field.classList.add('ime-input');
                    const composing = sizeOf();
                    field.classList.remove('ime-input');
                    return { typing, composing };
                `),
            10000,
            'The editor drew no hidden textarea',
        );
        expect(sizes).toEqual({ typing: '16px', composing: '12px' });
    });

    test('leaves the letters as they are on a wide screen', async () => {
        await openJapaneseTab(1280, 800, false);
        expect((await measure()).fontSize).toBe(16);
    });
});
