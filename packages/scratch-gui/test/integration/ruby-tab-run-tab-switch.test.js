/**
 * Integration tests for the runs of the Ruby tab when the student moves to another tab (Issue #4056):
 * a script started by the run button or by 「⤼ 1 行ずつ」 goes on, as a script started by the green
 * flag of the Code tab goes on in the Ruby tab. Leaving the tab made all the blocks again from the
 * Ruby the run had made into blocks already, and the script stopped without a word.
 */
import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, getDriver, getLogs, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = ['when_flag_clicked do', '  loop do', '    move(1)', '  end', 'end', ''].join('\n');

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const exists = (d, testId) => d.executeScript(`return !!document.querySelector('[data-testid="${testId}"]');`);

const spriteX = (d) => d.executeScript('return window.smalruby.vm.editingTarget.x;');

const threadCount = (d) => d.executeScript('return window.smalruby.vm.runtime.threads.length;');

const selectedTab = (d) =>
    d.executeScript('return document.querySelector(\'[role="tab"][aria-selected="true"]\')?.textContent?.trim();');

/**
 * Wait until the sprite moved on from the x it is at now.
 * @param {object} d - The driver.
 * @param {string} message - The message when it did not move.
 * @returns {Promise<void>} Resolves when it moved.
 */
const waitForMoving = async (d, message) => {
    const start = await spriteX(d);
    await d.wait(async () => (await spriteX(d)) > start + 5, 10000, message);
};

let driver;

describe('The runs of the Ruby tab go on in the other tabs (Issue #4056)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('a script started by the run button goes on in the Code tab and back in the Ruby tab', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 3, column: 1});');
        await driver.executeScript('window.smalruby.vm.editingTarget.setXY(0, 0);');

        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForMoving(driver, 'The run button did not start the script');

        await clickText('Code', '*[@role="tab"]');
        await driver.wait(async () => (await selectedTab(driver)) === 'Code', 10000, 'The Code tab was not opened');
        await waitForMoving(driver, 'The script stopped in the Code tab');
        expect(await threadCount(driver)).toBeGreaterThan(0);

        await clickText('Ruby', '*[@role="tab"]');
        await waitForMoving(driver, 'The script stopped back in the Ruby tab');

        await driver.executeScript('window.smalruby.vm.stopAll();');
        expect(await getLogs()).toEqual([]);
    });

    test('a script stopped by 1 行ずつ goes on in the Code tab', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await driver.executeScript('window.smalruby.vm.editingTarget.setXY(0, 0);');

        await clickByTestId(driver, 'ruby-toolbar-step');
        await driver.wait(() => exists(driver, 'ruby-toolbar-continue'), 10000, 'つづける was not shown');

        await clickText('Code', '*[@role="tab"]');
        await driver.wait(async () => (await selectedTab(driver)) === 'Code', 10000, 'The Code tab was not opened');
        await waitForMoving(driver, 'The script stopped by 1 行ずつ did not go on in the Code tab');

        await driver.executeScript('window.smalruby.vm.stopAll();');
        expect(await getLogs()).toEqual([]);
    });

    test('a run of edited Ruby still makes the edit into blocks for the Code tab', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 3, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForMoving(driver, 'The run button did not start the script');
        await driver.executeScript('window.smalruby.vm.stopAll();');

        // Edited after the run: the Code tab must get the new blocks.
        await fillInRubyProgram('when_flag_clicked do\n  turn_right(15)\nend\n');
        await clickText('Code', '*[@role="tab"]');
        await driver.wait(async () => (await selectedTab(driver)) === 'Code', 10000, 'The Code tab was not opened');
        const opcodes = await driver.executeScript(
            'return Object.values(window.smalruby.vm.editingTarget.blocks._blocks).map((b) => b.opcode);',
        );
        expect(opcodes).toContain('motion_turnright');
        expect(opcodes).not.toContain('motion_movesteps');
        expect(await getLogs()).toEqual([]);
    });
});
