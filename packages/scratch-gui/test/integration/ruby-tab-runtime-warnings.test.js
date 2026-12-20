/**
 * Integration tests for the runtime warnings of the Ruby tab (Issue #2915): a run started on the
 * Ruby tab tells the blocks that silently give a wrong result on the panel under the editor and
 * with wavy lines; a run started on the other tabs runs as Scratch runs it.
 */
import path from 'path';
import { By, Key } from 'selenium-webdriver';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, findByXpath, getDriver, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

const PROGRAM = ['when_flag_clicked do', '  say(7 / 0)', 'end', ''].join('\n');

// A comment line with nothing to run (Issue #4132). It is written as the run writes it again from the
// blocks (the comment of the hat, on the line before it): the runs do not edit the editor, and an edit
// takes the wavy lines away by itself. Written under the script, it went to the top with a blank line
// after it, and the next run wrote it again without the blank line.
const COMMENT_PROGRAM = ['# memo', 'when_flag_clicked do', '  say(7 / 0)', 'end', ''].join('\n');

const METHOD_PROGRAM = [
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

// Loops for ever when it goes on, so a run that stops shows that it stopped at the violation.
const STOP_PROGRAM = ['when_flag_clicked do', '  forever do', '    say(7 / 0)', '  end', 'end', ''].join('\n');

const stopText = (d) =>
    d.executeScript(
        'const zone = document.querySelector(\'[data-testid="ruby-runtime-stop"]\');' +
            'return zone ? zone.textContent : null;',
    );

const warningException = (d) =>
    d.executeScript(
        'const name = document.querySelector(\'[data-testid="ruby-runtime-warning-exception"]\');' +
            'return name ? name.textContent : null;',
    );

const threadCount = (d) => d.executeScript('return window.smalruby.vm.runtime.threads.length;');

const waitForStopped = (d, message) =>
    d.wait(async () => (await threadCount(d)) === 0 && (await stopText(d)) !== null, 10000, message);

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const warningRows = (d) =>
    d.executeScript(
        'return [...document.querySelectorAll(\'[data-testid="ruby-runtime-warning-row"]\')]' +
            '.map((row) => ({sprite: row.dataset.sprite, line: row.dataset.line}));',
    );

const waitForRows = (d, count) =>
    d.wait(async () => (await warningRows(d)).length === count, 10000, `The panel did not show ${count} rows`);

const runtimeMarkerLines = (d) =>
    d.executeScript(
        'const model = window.monacoEditor.getModel();' +
            "return window.monaco.editor.getModelMarkers({resource: model.uri, owner: 'smalruby-ruby-runtime-warning'})" +
            '.map((marker) => marker.startLineNumber);',
    );

const badges = (d) =>
    d.executeScript(
        'return [...document.querySelectorAll(\'[data-testid="stage-runtime-warning-badge"]\')]' +
            ".map((badge) => ({text: badge.textContent, button: badge.tagName === 'BUTTON'}));",
    );

const editingTargetName = (d) => d.executeScript('return window.smalruby.vm.editingTarget.getName();');

const openRubyTab = async (d) => {
    await clickByTestId(d, 'gui-tab-ruby');
    await d.wait(() => d.executeScript('return Boolean(window.monacoEditor && window.smalruby);'), 10000);
};

let driver;

describe('Runtime warnings of the Ruby tab (Issue #2915)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('the run button tells the warning on its line with a wavy line', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');

        await waitForRows(driver, 1);
        const [row] = await warningRows(driver);
        expect(row.line).toBe('2');
        // `7 / 0` is not written again as `7 / 0.0` (Issue #4048), and the line is found.
        await driver.wait(
            async () => (await runtimeMarkerLines(driver)).includes(2),
            10000,
            'The wavy line was not put on line 2',
        );
    });

    test('running twice keeps 7 / 0 and how Ruby does it (Issue #4048)', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        const rowText = () =>
            driver.executeScript(
                'const row = document.querySelector(\'[data-testid="ruby-runtime-warning-row"]\');' +
                    'return row ? row.textContent : null;',
            );
        for (let run = 0; run < 2; run++) {
            await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
            await clickByTestId(driver, 'ruby-toolbar-execute');
            await waitForRows(driver, 1);
            await driver.wait(async () => /ZeroDivisionError/.test((await rowText()) || ''), 10000);
        }
        // Running does not write the divisor again as 0.0.
        expect(await driver.executeScript('return window.monacoEditor.getValue();')).toContain('say(7 / 0)');
    });

    test('the stage and the sprite list show a badge on the sprite warned about (Issue #2920)', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);

        // One badge over the stage (a button) and one on the item of the sprite in the list.
        await driver.wait(
            async () => (await badges(driver)).length === 2,
            10000,
            'The badges were not shown on the stage and in the sprite list',
        );
        const shown = await badges(driver);
        expect(shown.map((badge) => badge.text)).toEqual(['⚠ 1', '⚠ 1']);
        expect(shown.filter((badge) => badge.button)).toHaveLength(1);

        // Pressing the badge on the stage goes back to the sprite from the stage.
        await driver.executeScript(
            'window.smalruby.vm.setEditingTarget(window.smalruby.vm.runtime.getTargetForStage().id);',
        );
        await driver.wait(async () => (await editingTargetName(driver)) === 'Stage', 10000);
        await driver.executeScript(
            'document.querySelector(\'button[data-testid="stage-runtime-warning-badge"]\').click();',
        );
        await driver.wait(
            async () => (await editingTargetName(driver)) === 'Sprite1',
            10000,
            'Pressing the badge did not go to the sprite',
        );

        // A new run empties the panel and takes the badges away.
        await fillInRubyProgram(['when_flag_clicked do', '  say(7 / 1)', 'end', ''].join('\n'));
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await driver.wait(
            async () => (await badges(driver)).length === 0,
            10000,
            'The badges stayed after a run without warnings',
        );
    });

    test('pressing the badge on the stage leaves the keys with the game (Issue #4054)', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        await driver.wait(
            async () => (await badges(driver)).length === 2,
            10000,
            'The badges were not shown on the stage and in the sprite list',
        );
        const code = await driver.executeScript('return window.monacoEditor.getValue();');
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 1, column: 1});');

        // A press with the mouse, as a student playing the game presses it.
        await driver.findElement(By.css('button[data-testid="stage-runtime-warning-badge"]')).click();
        await driver.wait(
            () => driver.executeScript('return window.monacoEditor.getPosition().lineNumber === 2;'),
            10000,
            'Pressing the badge did not go to the line',
        );
        expect(await driver.executeScript('return window.monacoEditor.hasTextFocus();')).toBe(false);
        expect(await driver.executeScript('return document.activeElement === document.body;')).toBe(true);

        // The arrow keys and the space of a game do not go into the code.
        await driver.actions().sendKeys(Key.ARROW_RIGHT, Key.ARROW_RIGHT, Key.SPACE).perform();
        expect(await driver.executeScript('return window.monacoEditor.getValue();')).toBe(code);

        // From the Code tab, the badge brings the Ruby tab up, and the tab coming into view does
        // not take the focus to the editor either.
        await clickText('Code', '*[@role="tab"]');
        await findByXpath('//li[@role="tab" and @aria-selected="true"]/span[text()="Code"]');
        await driver.findElement(By.css('button[data-testid="stage-runtime-warning-badge"]')).click();
        await findByXpath('//li[@role="tab" and @aria-selected="true"]/span[text()="Ruby"]');
        await driver.sleep(500);
        expect(await driver.executeScript('return window.monacoEditor.hasTextFocus();')).toBe(false);
        expect(await driver.executeScript('return document.activeElement === document.body;')).toBe(true);
        const shownCode = await driver.executeScript('return window.monacoEditor.getValue();');
        await driver.actions().sendKeys(Key.ARROW_RIGHT, Key.ARROW_RIGHT, Key.SPACE).perform();
        expect(await driver.executeScript('return window.monacoEditor.getValue();')).toBe(shownCode);
    });

    test('pressing the badge of another sprite leaves the keys with the game too (Issue #4054)', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        await driver.wait(
            () => driver.executeScript('return window.smalruby.vm.editingTarget.blocks.getScripts().length === 1;'),
            10000,
            'The Ruby was not made into blocks',
        );
        const firstName = await editingTargetName(driver);
        // A second sprite with the warned program; the first one gets a program without a warning.
        await driver.executeScript(
            'const vm = window.smalruby.vm; const first = vm.editingTarget.id;' +
                'return vm.duplicateSprite(first).then(() => vm.setEditingTarget(first));',
        );
        await driver.wait(async () => (await editingTargetName(driver)) === firstName, 10000);
        await fillInRubyProgram(['when_flag_clicked do', '  say(7 / 1)', 'end', ''].join('\n'));
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await driver.wait(
            async () => (await badges(driver)).length === 0,
            10000,
            'The badges stayed after a run without warnings',
        );

        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await waitForRows(driver, 1);
        const [row] = await warningRows(driver);
        expect(row.sprite).not.toBe(firstName);
        await driver.wait(async () => (await badges(driver)).length === 2, 10000);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 1, column: 1});');

        // A press with the mouse on the badge of the other sprite: the editor switches to that
        // sprite, and the errors cleared then do not take the focus to the editor either.
        await driver.findElement(By.css('button[data-testid="stage-runtime-warning-badge"]')).click();
        await driver.wait(
            async () => (await editingTargetName(driver)) === row.sprite,
            10000,
            'Pressing the badge did not go to the other sprite',
        );
        // Longer than the wait of the Ruby tab for the line of the other sprite.
        await driver.sleep(2500);
        expect(await driver.executeScript('return window.monacoEditor.hasTextFocus();')).toBe(false);
        const code = await driver.executeScript('return window.monacoEditor.getValue();');
        await driver.actions().sendKeys(Key.ARROW_RIGHT, Key.ARROW_RIGHT, Key.SPACE).perform();
        expect(await driver.executeScript('return window.monacoEditor.getValue();')).toBe(code);
    });

    test('a row opens the values at that time and the methods it was called from (Issue #2919)', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(METHOD_PROGRAM);
        // The run button runs the script the cursor is in: the script that calls the method.
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 6, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');

        await waitForRows(driver, 1);
        await clickByTestId(driver, 'ruby-runtime-warning-values');
        await driver.wait(
            () =>
                driver.executeScript(
                    'return Boolean(document.querySelector(\'[data-testid="ruby-runtime-warning-details"]\'));',
                ),
            10000,
            'The values did not open',
        );
        const details = await driver.executeScript(
            'const details = document.querySelector(\'[data-testid="ruby-runtime-warning-details"]\');' +
                "return {values: [...details.querySelectorAll('td')].map((cell) => cell.textContent)," +
                "callers: [...details.querySelectorAll('li')].map((li) => li.textContent)};",
        );
        expect(details.values).toEqual(['hits', '1', 'shots', '0']);
        expect(details.callers).toHaveLength(3);
        expect(details.callers[0]).toMatch(/^def ratio\(hits, shots\)/);
        expect(details.callers[1]).toMatch(/^ratio\(1, @shots\)/);
        expect(details.callers[2]).toMatch(/^when_flag_clicked do/);
    });

    test('the green flag tells the line, the values and the callers of a sprite with a method (Issue #4053)', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(METHOD_PROGRAM);
        // The run button makes the Ruby into blocks.
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 6, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        const firstName = await editingTargetName(driver);
        // The other sprite finds its lines by converting the Ruby of its blocks again: the inputs of
        // the method and its call are named by the ids of the arguments, made again each time.
        await driver.executeScript(
            'const vm = window.smalruby.vm; const first = vm.editingTarget.id;' +
                'return vm.duplicateSprite(first).then(() => vm.setEditingTarget(first));',
        );
        await driver.wait(async () => (await editingTargetName(driver)) === firstName, 10000);

        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await waitForRows(driver, 2);
        const rows = await warningRows(driver);
        // The sprite in the editor finds its line the same way on the green flag.
        const first = rows.find((row) => row.sprite === firstName);
        expect(first).toBeDefined();
        expect(first.line).toBe('2');
        const other = rows.find((row) => row.sprite !== firstName);
        expect(other).toBeDefined();
        expect(other.line).toBe('2');

        const row = `[data-testid="ruby-runtime-warning-row"][data-sprite="${other.sprite}"]`;
        await driver.executeScript(
            `document.querySelector('${row} [data-testid="ruby-runtime-warning-values"]').click();`,
        );
        await driver.wait(
            () =>
                driver.executeScript(
                    `return Boolean(document.querySelector('${row} [data-testid="ruby-runtime-warning-details"]'));`,
                ),
            10000,
            'The values did not open',
        );
        const details = await driver.executeScript(
            `const details = document.querySelector('${row} [data-testid="ruby-runtime-warning-details"]');` +
                "return {values: [...details.querySelectorAll('td')].map((cell) => cell.textContent)," +
                "callers: [...details.querySelectorAll('li')].map((li) => li.textContent)};",
        );
        expect(details.values).toEqual(['hits', '1', 'shots', '0']);
        expect(details.callers).toHaveLength(3);
        expect(details.callers[0]).toMatch(/^def ratio\(hits, shots\)/);
        expect(details.callers[1]).toMatch(/^ratio\(1, @shots\)/);
        expect(details.callers[2]).toMatch(/^when_flag_clicked do/);
    });

    test('the green flag on the Ruby tab tells the warnings of every sprite', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        // The run button makes the Ruby into blocks.
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        await driver.wait(
            () => driver.executeScript('return window.smalruby.vm.editingTarget.blocks.getScripts().length === 1;'),
            10000,
            'The Ruby was not made into blocks',
        );
        const firstName = await editingTargetName(driver);
        // A second sprite with the same program, then back to the first.
        await driver.executeScript(
            'const vm = window.smalruby.vm; const first = vm.editingTarget.id;' +
                'return vm.duplicateSprite(first).then(() => vm.setEditingTarget(first));',
        );
        await driver.wait(async () => (await editingTargetName(driver)) === firstName, 10000);

        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await waitForRows(driver, 2);
        const rows = await warningRows(driver);
        const other = rows.find((row) => row.sprite !== firstName);
        expect(other).toBeDefined();
        expect(other.line).toBe('2');

        // Pressing the tag of the other sprite selects it.
        await driver.executeScript(
            `document.querySelector('[data-testid="ruby-runtime-warning-row"][data-sprite="${other.sprite}"] [data-testid="ruby-runtime-warning-sprite"]').click();`,
        );
        await driver.wait(
            async () => (await editingTargetName(driver)) === other.sprite,
            10000,
            'The other sprite was not selected',
        );
    });

    test('the green flag on the code tab runs without the checks', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await clickText('Code', '*[@role="tab"]');
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await driver.sleep(1000);
        await openRubyTab(driver);

        expect(
            await driver.executeScript('return document.querySelector(\'[data-testid="ruby-runtime-warnings"]\');'),
        ).toBe(null);
    });

    // The rows of the last run of the Ruby tab are not taken for the warnings of a later run that
    // was not watched or did not start (Issue #4049).
    test('the green flag on the code tab takes the rows of the last run of the Ruby tab away', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);

        await clickText('Code', '*[@role="tab"]');
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await driver.sleep(1000);
        await openRubyTab(driver);

        expect(
            await driver.executeScript('return document.querySelector(\'[data-testid="ruby-runtime-warnings"]\');'),
        ).toBe(null);
        expect(await runtimeMarkerLines(driver)).toEqual([]);
    });

    test('a run that does not start for an error of the conversion takes the rows away', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        await driver.wait(
            () => driver.executeScript('return window.smalruby.vm.editingTarget.blocks.getScripts().length === 1;'),
            10000,
            'The Ruby was not made into blocks',
        );

        // `go_to(@x)` cannot be made into blocks: the run button does not run the program.
        await driver.executeScript(
            "const model = window.monacoEditor.getModel(); model.setValue(model.getValue() + 'go_to(@x)\\n');" +
                'window.monacoEditor.setPosition({lineNumber: 2, column: 1});',
        );
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await driver.wait(
            () =>
                driver.executeScript(
                    'return document.querySelector(\'[data-testid="ruby-runtime-warnings"]\') === null;',
                ),
            10000,
            'The rows of the last run stayed after the error of the conversion',
        );
        expect(await runtimeMarkerLines(driver)).toEqual([]);
    });

    test('the green flag that does not start for an error of the conversion takes the rows away', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 2, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        await driver.wait(
            () => driver.executeScript('return window.smalruby.vm.editingTarget.blocks.getScripts().length === 1;'),
            10000,
            'The Ruby was not made into blocks',
        );

        // The green flag converts the Ruby first (controls.jsx): `go_to(@x)` stops it there.
        await driver.executeScript(
            "const model = window.monacoEditor.getModel(); model.setValue(model.getValue() + 'go_to(@x)\\n');",
        );
        await driver.findElement({ css: '[class*="green-flag_green-flag_"]' }).click();
        await driver.wait(
            () =>
                driver.executeScript(
                    'return document.querySelector(\'[data-testid="ruby-runtime-warnings"]\') === null;',
                ),
            10000,
            'The rows of the last run stayed after the green flag did not start',
        );
        expect(await runtimeMarkerLines(driver)).toEqual([]);
    });

    // The cursor line has no script to run (a comment only): nothing starts, so the rows of the last
    // run are not taken for the warnings of this one, as for an error of the conversion (Issue #4106).
    test('the run button on a line with no script takes the rows of the last run away', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        // The comment is written from the start: the run does not need an edit of the editor, which
        // takes the wavy lines away by itself (Issue #4132).
        await fillInRubyProgram(COMMENT_PROGRAM);
        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 3, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForRows(driver, 1);
        await driver.wait(
            async () => (await runtimeMarkerLines(driver)).includes(3),
            10000,
            'The wavy line was not put on line 3',
        );

        // Move the cursor only, to the comment line.
        const editorText = () => driver.executeScript('return window.monacoEditor.getValue();');
        const textBefore = await editorText();
        const commentLine = await driver.executeScript(
            'return window.monacoEditor.getModel().getLinesContent().findIndex(l => l.trim() === "# memo") + 1;',
        );
        expect(commentLine).toBeGreaterThan(0);
        await driver.executeScript(`window.monacoEditor.setPosition({lineNumber: ${commentLine}, column: 1});`);
        expect((await runtimeMarkerLines(driver)).length).toBeGreaterThan(0);
        expect(
            await driver.executeScript(
                'return Boolean(document.querySelector(\'[data-testid="ruby-runtime-warnings"]\'));',
            ),
        ).toBe(true);

        await clickByTestId(driver, 'ruby-toolbar-execute');
        await driver.wait(
            () =>
                driver.executeScript(
                    'return document.querySelector(\'[data-testid="ruby-runtime-warnings"]\') === null;',
                ),
            10000,
            'The rows of the last run stayed after a run that did not start',
        );
        await driver.wait(
            async () => (await runtimeMarkerLines(driver)).length === 0,
            10000,
            'The wavy lines of the last run stayed after a run that did not start',
        );
        await findByXpath('//*[contains(text(), "This line cannot be executed.")]');
        // The press did not write the program again: the fix took the wavy lines away, not an edit.
        expect(await editorText()).toBe(textBefore);
    });

    // There is no switch 違反で停止: a run started on the Ruby tab always stops (Issue #4432).
    test('a run of the Ruby tab stops every script at the violation and shows the exception under its line', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(STOP_PROGRAM);
        await driver.wait(
            () => driver.executeScript('return Boolean(window.smalruby && window.smalruby.vm.editingTarget);'),
            10000,
        );
        await clickByTestId(driver, 'ruby-toolbar-more-menu');
        expect(
            await driver.executeScript(
                'return document.querySelectorAll(\'[data-testid="ruby-toolbar-stop-on-violation"],' +
                    ' [data-testid="ruby-toolbar-menu-stop-on-violation"]\').length;',
            ),
        ).toBe(0);
        await clickByTestId(driver, 'ruby-toolbar-more-menu');

        await driver.executeScript('window.monacoEditor.setPosition({lineNumber: 1, column: 1});');
        await clickByTestId(driver, 'ruby-toolbar-execute');
        await waitForStopped(driver, 'The run button did not stop at the violation');
        expect(await stopText(driver)).toMatch(/^ZeroDivisionError/);
        // The panel shows the rows a moment after the zone (FLUSH_MS and a render of React).
        await driver.wait(
            async () => (await warningException(driver)) !== null,
            10000,
            'The panel did not show the exception',
        );
        expect(await warningException(driver)).toBe('ZeroDivisionError');

        // The green flag on the Ruby tab stops there again.
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await waitForStopped(driver, 'The green flag did not stop at the violation again');
        expect(await stopText(driver)).toMatch(/^ZeroDivisionError/);
    });

    test('the green flag on the code tab does not stop at the violation', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(STOP_PROGRAM);
        await clickText('Code', '*[@role="tab"]');
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await driver.sleep(1000);
        expect(await threadCount(driver)).toBeGreaterThan(0);
        await driver.executeScript('window.smalruby.vm.stopAll();');
    });

    // The rule is decided when the run starts (b09 of EPIC #2859).
    test('a run started on the Ruby tab still stops after moving to the code tab', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        // It breaks the check a moment after it starts, when the code tab is open.
        await fillInRubyProgram(
            ['when_flag_clicked do', '  sleep(1.5)', '  forever do', '    say(7 / 0)', '  end', 'end', ''].join('\n'),
        );
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await clickText('Code', '*[@role="tab"]');
        await driver.wait(
            async () => (await threadCount(driver)) === 0,
            10000,
            'The run of the Ruby tab did not stop on the code tab',
        );
    });

    // The stop mode ends once nothing runs on the code tab. A script clicked there that breaks a check
    // in its first step goes on: PROJECT_RUN_START comes only after that step.
    test('a script clicked on the code tab after the run of the Ruby tab stopped there does not stop', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(
            [
                'when_flag_clicked do',
                '  sleep(1.5)',
                '  say(7 / 0)',
                'end',
                '',
                'when_clicked do',
                '  forever do',
                '    say(7 / 0)',
                '  end',
                'end',
                '',
            ].join('\n'),
        );
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await clickText('Code', '*[@role="tab"]');
        await driver.wait(
            async () => (await threadCount(driver)) === 0,
            10000,
            'The run of the Ruby tab did not end on the code tab',
        );
        await driver.sleep(500);
        await driver.executeScript(
            'const vm = window.smalruby.vm; const target = vm.editingTarget;' +
                'const topId = target.blocks.getScripts().find(' +
                "(id) => target.blocks.getBlock(id).opcode === 'event_whenthisspriteclicked');" +
                'vm.runtime.toggleScript(topId, {target, stackClick: true});',
        );
        await driver.sleep(1000);
        expect(await threadCount(driver)).toBeGreaterThan(0);
        await driver.executeScript('window.smalruby.vm.stopAll();');
    });

    test('a run started on the code tab does not stop after moving to the Ruby tab', async () => {
        await loadUri(`${uri}?tab=ruby&ruby_version=2`);
        await fillInRubyProgram(
            ['when_flag_clicked do', '  sleep(1.5)', '  forever do', '    say(7 / 0)', '  end', 'end', ''].join('\n'),
        );
        await clickText('Code', '*[@role="tab"]');
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await openRubyTab(driver);
        await driver.sleep(2500);
        expect(await threadCount(driver)).toBeGreaterThan(0);
        await driver.executeScript('window.smalruby.vm.stopAll();');
    });
});
