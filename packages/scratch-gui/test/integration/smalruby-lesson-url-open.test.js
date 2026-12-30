/**
 * Integration tests for opening a challenge from the lesson URL (`?lesson=<course>/<lesson>/<challenge>`, #3615).
 *
 * The challenge is decided while the default project is still loading at startup. Starting the
 * challenge must wait for the new project it asks for, and apply the setup (replace the cat, add the
 * program and the lists) only once. Applying it also to the default project left the cat and two
 * sprites ("Shimaraby" and "Shimaraby2") with no program in the one being edited.
 */
import path from 'path';
import { By, until } from 'selenium-webdriver';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver } = seleniumHelper;

const base = `${path.resolve(__dirname, '../../build/index.html')}?no_beforeunload=1`;

let driver;

const waitForLesson = (challengeId) =>
    driver.wait(
        () =>
            driver.executeScript(
                'const s = window.smalruby;' +
                    'return Boolean(s && s.vm && document.querySelector(\'[data-testid="lesson-task-bar"]\')) &&' +
                    ' s.vm.runtime.getTargetForStage() !== null;',
            ),
        30000,
        `the lesson ${challengeId} did not start`,
    );

// The project after the start: the sprites, and the blocks and the lists of the one being edited
const readProject = () =>
    driver.executeScript(`
        const vm = window.smalruby.vm;
        const sprites = vm.runtime.targets.filter(t => t.isOriginal && !t.isStage);
        const editing = vm.editingTarget;
        const lists = t => Object.values(t.variables).filter(v => v.type === 'list').length;
        return {
            names: sprites.map(t => t.getName()),
            editing: editing ? editing.getName() : null,
            blocks: editing ? Object.keys(editing.blocks._blocks).length : 0,
            lists: (editing ? lists(editing) : 0) + lists(vm.runtime.getTargetForStage()),
        };
    `);

// The setup runs after the task bar appears (the program is converted from Ruby), so wait until the cat
// is replaced, and the program and the lists are added for the challenges that start with them
const waitForProject = ({ program, lists }) =>
    driver.wait(
        async () => {
            const project = await readProject();
            const replaced = project.names.length > 0 && !project.names.includes('Sprite1');
            const ready = (!program || project.blocks > 0) && (!lists || project.lists > 0);
            return replaced && ready ? project : null;
        },
        30000,
        'the setup of the challenge was not applied',
    );

const openByUrl = async (lesson) => {
    await driver.get(`file://${base}&lesson=${lesson}`);
};

describe('Lessons: opening a challenge from the lesson URL (#3615)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    const cases = [
        // The cat becomes Retro Robot with the AI program and the textbook lists
        { lesson: 'kotoba-yosou-ai/lm-l1/lm-l1-make', program: true, lists: true },
        // The cat becomes Shimaraby with a program
        { lesson: 'kyou-kara-programmer/blocks-l0/blocks-l0-tabs', program: true, lists: false },
        // The cat becomes Shimaraby (no program at the start). The student page of the chat unit links here
        { lesson: 'chat-wo-tsukurou/chat-l3/chat-l3-local-message', program: false, lists: false },
    ];

    test.each(cases)('$lesson starts with one sprite (and its program)', async ({ lesson, program, lists }) => {
        const challengeId = lesson.split('/')[2];
        await openByUrl(lesson);
        await waitForLesson(challengeId);
        await waitForProject({ program, lists });
        // Wait a little more so that a second setup (the bug) would have added its sprite too
        await driver.sleep(2000);
        const project = await readProject();
        expect(project.names).toHaveLength(1);
        expect(project.editing).toBe(project.names[0]);
        if (program) expect(project.blocks).toBeGreaterThan(0);
        if (lists) expect(project.lists).toBeGreaterThan(0);
    });

    // The koshien extension is not loaded yet when the page opens. Without it the question blocks have
    // no definition, and the question is shown without its picture (#5054)
    test('the readiness check of the koshien Ruby course draws the blocks of every question', async () => {
        await openByUrl('koshien-ni-chousen-ruby/koshien-ruby-l0/koshien-ruby-l0-readiness');
        await waitForLesson('koshien-ruby-l0-readiness');
        for (let index = 0; index < 4; index++) {
            const panel = `[data-testid="lesson-readiness-check"][data-index="${index}"]`;
            await driver.wait(
                () =>
                    driver.executeScript(
                        'return document.querySelectorAll(arguments[0]).length > 0;',
                        `${panel} [data-testid="lesson-hint-blocks"] .blocklyBlockCanvas path`,
                    ),
                30000,
                `question ${index + 1} has no picture of its blocks`,
            );
            await driver.executeScript(
                'document.querySelector(arguments[0]).click();',
                `${panel} [data-testid="lesson-quiz-choice"]`,
            );
            const next = await driver.wait(
                until.elementLocated(By.css(`${panel} [data-testid="lesson-readiness-check-next"]`)),
                10000,
            );
            await driver.executeScript('arguments[0].click();', next);
        }
    });
});
