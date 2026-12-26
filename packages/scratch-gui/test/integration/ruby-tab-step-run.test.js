/**
 * Integration tests for the step run of the Ruby tab (Issue #2922): 「⤼ 1 行ずつ」 starts the script at
 * the cursor stopped on its first line and goes on one line at a time; 「⏵ つづける」 lets it go on.
 * The line it is stopped on is lit as the lines running now (Issue #2921).
 */
import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = ['when_flag_clicked do', '  move(10)', '  move(10)', '  move(10)', 'end', ''].join('\n');

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const exists = (d, testId) => d.executeScript(`return !!document.querySelector('[data-testid="${testId}"]');`);

const spriteX = (d) => d.executeScript('return window.smalruby.vm.editingTarget.x;');

const litLines = (d) =>
    d.executeScript(
        'return [...document.querySelectorAll(".ruby-running-line-number")].map((e) => e.textContent.trim());',
    );

const waitForLit = (d, line) =>
    d.wait(async () => (await litLines(d)).includes(line), 10000, `Line ${line} was not lit`);

let driver;

describe('Step run of the Ruby tab (Issue #2922)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('1 行ずつ starts stopped on the first line, goes on one line, and つづける goes on', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await driver.executeScript('window.smalruby.vm.editingTarget.setXY(0, 0);');
        expect(await exists(driver, 'ruby-toolbar-continue')).toBe(false);

        await clickByTestId(driver, 'ruby-toolbar-step');
        await driver.wait(() => exists(driver, 'ruby-toolbar-continue'), 10000, 'つづける was not shown');
        await waitForLit(driver, '2');
        expect(await spriteX(driver)).toBe(0);

        await clickByTestId(driver, 'ruby-toolbar-step');
        await waitForLit(driver, '3');
        expect(await spriteX(driver)).toBe(10);

        await clickByTestId(driver, 'ruby-toolbar-continue');
        await driver.wait(async () => (await spriteX(driver)) === 30, 10000, 'The script did not go on');
        await driver.wait(
            async () => !(await exists(driver, 'ruby-toolbar-continue')),
            10000,
            'つづける was still shown after the end of the script',
        );
        expect(await getLogs()).toEqual([]);
    });

    test('a loop without a wait lights its inner lines, not only the line of the loop (Issue #4055)', async () => {
        const program = [
            'when_flag_clicked do',
            '  loop do',
            '    move(1)',
            '    turn_right(1)',
            '  end',
            'end',
            '',
        ].join('\n');
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(program);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForLit(driver, '3');
        // Looked at many times: the inner lines are lit together with the loop, every time.
        for (let i = 0; i < 10; i++) {
            const lit = await litLines(driver);
            expect(lit).toEqual(expect.arrayContaining(['3', '4']));
            await driver.sleep(50);
        }
        await driver.executeScript('window.smalruby.vm.stopAll();');
        expect(await getLogs()).toEqual([]);
    });

    test('the stop button stops a script stopped by 1 行ずつ', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-step');
        await driver.wait(() => exists(driver, 'ruby-toolbar-continue'), 10000, 'つづける was not shown');
        await driver.executeScript('window.smalruby.vm.stopAll();');
        await driver.wait(
            async () => !(await exists(driver, 'ruby-toolbar-continue')),
            10000,
            'つづける was still shown after stopping',
        );
        expect(await driver.executeScript('return window.smalruby.vm.runtime.threads.length;')).toBe(0);
    });
});
