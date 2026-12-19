/**
 * Integration tests for the lesson goal monitor (src/lib/lessons/goal-monitor.js).
 *
 * The lesson UI that opens a challenge does not exist yet, so the goal is attached to the
 * live VM through the debug hook `window.smalruby.lessonGoal` (exposed by the always-mounted
 * LessonGoalWatcher). A Ruby program is put into the project through the Ruby tab, then run
 * by the green flag / a key press, and the monitor must report the goal as met.
 *
 * Browser logs are not asserted here: like the other Ruby tab tests, opening the build from
 * `file://` makes the self-hosted Monaco editor worker fail to load (see
 * helpers/ignorable-severe-logs.js), which is unrelated to the goal monitor.
 */
import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, getDriver, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);

const uri = `${path.resolve(__dirname, '../../build/index.html')}?no_beforeunload=1&tab=ruby`;

let driver;

const waitForLessonGoalHook = () =>
    driver.wait(
        () =>
            driver.executeScript(
                'return Boolean(window.smalruby && window.smalruby.vm && window.smalruby.lessonGoal);',
            ),
        20000,
        'window.smalruby.lessonGoal did not become available',
    );

// Put the Ruby program into the current sprite. The conversion to blocks happens when
// switching to the Code tab; wait until the sprite actually has the hat block.
const putRubyProgram = async (code, hatOpcode) => {
    await rubyHelper.fillInRubyProgram(code);
    await clickText('Code', '*[@role="tab"]');
    await driver.wait(
        () =>
            driver.executeScript(
                `const blocks = window.smalruby.vm.editingTarget.blocks._blocks;
                 return Object.values(blocks).some((b) => b.opcode === arguments[0]);`,
                hatOpcode,
            ),
        15000,
        `the Ruby program was not converted to blocks (${hatOpcode} not found)`,
    );
    await driver.sleep(500);
};

const attachGoal = (goal) =>
    driver.executeScript(
        `window.__lessonGoalDone = false;
         window.smalruby.lessonGoal.attach(arguments[0], () => { window.__lessonGoalDone = true; });`,
        goal,
    );

const isGoalDone = () => driver.executeScript('return window.__lessonGoalDone === true;');

const waitForGoalDone = () => driver.wait(isGoalDone, 10000, 'goal was not satisfied');

// The goals of `rubyEdited` (#3059): the goal itself, and `said` on its own monitor to know the
// script did run, so that "not satisfied" is not only "not run yet".
const attachRubyEditedGoals = (text) =>
    driver.executeScript(
        `window.__rubyEditedDone = false;
         window.__saidDone = false;
         window.smalruby.lessonGoal.attach([{type: 'rubyEdited'}], () => { window.__rubyEditedDone = true; });
         window.smalruby.lessonGoal.attach([{type: 'said', text: arguments[0]}], () => { window.__saidDone = true; });`,
        text,
    );

const isRubyEditedDone = () => driver.executeScript('return window.__rubyEditedDone === true;');

const waitForSaid = () =>
    driver.wait(
        () => driver.executeScript('return window.__saidDone === true;'),
        10000,
        'the script did not run (said was not satisfied)',
    );

const clickByTestId = (testId) =>
    driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click();`);

// The run button of the Ruby tab runs the script at the cursor.
const runLineFromRubyTab = async (lineNumber) => {
    await driver.executeScript('window.monacoEditor.setPosition({lineNumber: arguments[0], column: 1});', lineNumber);
    await clickByTestId('ruby-toolbar-execute');
};

const SAY_PROGRAM = 'when_flag_clicked do\n  say("書きかえた")\nend\n';

describe('Lesson goal monitor', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('uses + said: blocks run from the green flag script and the spoken text', async () => {
        await loadUri(uri);
        await waitForLessonGoalHook();
        await putRubyProgram('when_flag_clicked do\n  move(10)\n  say("こんにちは")\nend\n', 'event_whenflagclicked');

        await attachGoal([
            { type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['motion_movesteps', 'looks_say'] },
            { type: 'said', text: 'こんにちは' },
        ]);
        await driver.sleep(500);
        expect(await isGoalDone()).toBe(false);

        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await waitForGoalDone();
        expect(await isGoalDone()).toBe(true);
    });

    test('uses with a key trigger and argument matcher: the block ran with y > 0 from the space key', async () => {
        await loadUri(uri);
        await waitForLessonGoalHook();
        await putRubyProgram('when_key_pressed("space") do\n  self.y += 10\nend\n', 'event_whenkeypressed');

        await attachGoal([
            {
                type: 'uses',
                trigger: { hat: 'event_whenkeypressed', key: 'space' },
                blocks: [{ opcode: 'motion_changeyby', args: { DY: { gt: 0 } } }],
            },
        ]);
        // Running the script another way (green flag) must not count as the key.
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await driver.sleep(500);
        expect(await isGoalDone()).toBe(false);

        await driver.executeScript(
            `const vm = window.smalruby.vm;
             vm.postIOData('keyboard', { key: ' ', isDown: true });
             setTimeout(() => vm.postIOData('keyboard', { key: ' ', isDown: false }), 100);`,
        );
        await waitForGoalDone();
        expect(await isGoalDone()).toBe(true);
    });

    test('variable: the stage variable reaches the value after the script changed it', async () => {
        await loadUri(uri);
        await waitForLessonGoalHook();
        await putRubyProgram(
            'when_flag_clicked do\n  $回数 = 0\n  3.times do\n    $回数 += 1\n  end\nend\n',
            'event_whenflagclicked',
        );

        await attachGoal([
            {
                type: 'uses',
                trigger: { hat: 'event_whenflagclicked' },
                blocks: [{ opcode: 'data_changevariableby', count: 3 }],
            },
            { type: 'variable', name: '回数', value: { gte: 3 } },
        ]);
        await driver.executeScript('window.smalruby.vm.greenFlag();');
        await waitForGoalDone();
        expect(await isGoalDone()).toBe(true);
    });

    describe('rubyEdited: the Ruby edited in the Ruby tab and run (#3059)', () => {
        test('editing the Ruby and running it by the run button of the Ruby tab satisfies rubyEdited', async () => {
            await loadUri(uri);
            await waitForLessonGoalHook();
            await attachRubyEditedGoals('書きかえた');
            await rubyHelper.fillInRubyProgram(SAY_PROGRAM);

            await runLineFromRubyTab(2);
            await waitForSaid();
            await driver.wait(isRubyEditedDone, 10000, 'rubyEdited was not satisfied');
            expect(await isRubyEditedDone()).toBe(true);
        });

        test('running the Ruby by the run button of the Ruby tab without editing it does not satisfy rubyEdited', async () => {
            await loadUri(uri);
            await waitForLessonGoalHook();
            // The blocks are made from the Ruby before the goal is attached: the Ruby tab then
            // shows the Ruby of the blocks, not changed.
            await putRubyProgram(SAY_PROGRAM, 'event_whenflagclicked');
            await clickByTestId('gui-tab-ruby');
            await driver.wait(
                async () => (await rubyHelper.currentRubyProgram()).includes('書きかえた'),
                10000,
                'the Ruby tab did not show the program',
            );
            await driver.sleep(500);
            await attachRubyEditedGoals('書きかえた');

            await runLineFromRubyTab(2);
            await waitForSaid();
            await driver.sleep(500);
            expect(await isRubyEditedDone()).toBe(false);
        });

        test('editing the Ruby and running it by the green flag on the Ruby tab satisfies rubyEdited', async () => {
            await loadUri(uri);
            await waitForLessonGoalHook();
            await attachRubyEditedGoals('書きかえた');
            await rubyHelper.fillInRubyProgram(SAY_PROGRAM);

            await driver.findElement({ css: '[class*="green-flag_green-flag_"]' }).click();
            await waitForSaid();
            await driver.wait(isRubyEditedDone, 10000, 'rubyEdited was not satisfied');
            expect(await isRubyEditedDone()).toBe(true);
        });
    });

    test('completing the open challenge shows "You did it!" and records it', async () => {
        // 前の記録がある状態で起動し（Redux の写しに入る）、localStorage だけを消してから始める。jest.retryTimes で
        // 流し直したときと同じ状態で、写しにある記録でも localStorage に書き戻すことを確かめる（#2978）
        await loadUri(uri);
        await driver.executeScript(
            `window.localStorage.setItem('smalruby:lessonProgress', JSON.stringify({
                version: 1,
                challenges: {'blocks-l1-key-sound': {completedAt: '2026-01-01T00:00:00.000Z'}},
            }));`,
        );
        await loadUri(uri);
        await waitForLessonGoalHook();
        await driver.executeScript(`
            window.localStorage.removeItem('smalruby:lessonProgress');
            window.smalruby.lessonGoal.openChallenge('blocks-l1-key-sound');
        `);
        await driver.executeScript(`window.smalruby.lessonGoal.markCompleted('blocks-l1-key-sound');`);

        const toast = await driver.wait(
            () => driver.findElement({ css: '[data-testid="lesson-completed-toast"]' }),
            10000,
            'the completed toast did not appear',
        );
        // The toast fades in from opacity 0, which WebDriver counts as not displayed.
        await driver.wait(
            () =>
                driver.executeScript(
                    `const el = document.querySelector('[data-testid="lesson-completed-toast"]');` +
                        "return Boolean(el) && getComputedStyle(el).opacity === '1';",
                ),
            10000,
            'the completed toast did not finish fading in',
        );
        expect(await toast.isDisplayed()).toBe(true);
        expect(await toast.getAttribute('data-challenge-id')).toBe('blocks-l1-key-sound');
        // チャレンジの名前は出さない（課題バーに出ている）
        expect(await toast.getText()).not.toContain('Play a sound with a key');

        const saved = await driver.executeScript(
            `return JSON.parse(window.localStorage.getItem('smalruby:lessonProgress'));`,
        );
        // 写しにあった前の記録を書き戻す（できた日時は最初のまま）
        expect(saved.challenges['blocks-l1-key-sound']).toEqual(
            expect.objectContaining({
                completedAt: '2026-01-01T00:00:00.000Z',
                courseId: 'kyou-kara-programmer',
                lessonId: 'blocks-l1',
            }),
        );

        await driver.executeScript(`document.querySelector('[data-testid="lesson-completed-toast-close"]').click();`);
        // 閉じるのを待つ（決まった時間だけ待つと、遅い CI で落ちる。落ちると jest.retryTimes で流し直し、
        // 前の試行の記録が写しに残ったまま始まる・#2978）
        await driver.wait(
            async () => (await driver.findElements({ css: '[data-testid="lesson-completed-toast"]' })).length === 0,
            5000,
            'the completed toast did not close',
        );
        await driver.executeScript(`window.smalruby.lessonGoal.closeLesson();`);
    });
});
