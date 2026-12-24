/**
 * Integration tests for opening a challenge from the lesson URL (`?lesson=<course>/<lesson>/<challenge>`, #3615).
 *
 * The challenge is decided while the default project is still loading at startup. Starting the
 * challenge must wait for the new project it asks for, and apply the setup (replace the cat, add the
 * program) only once. Applying it also to the default project left the cat and two sprites
 * ("Shimaraby" and "Shimaraby2") with no program in the one being edited.
 */
import path from 'path';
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

// The project after the start: the sprites, and the blocks of the one being edited
const readProject = () =>
    driver.executeScript(`
        const vm = window.smalruby.vm;
        const sprites = vm.runtime.targets.filter(t => t.isOriginal && !t.isStage);
        const editing = vm.editingTarget;
        return {
            names: sprites.map(t => t.getName()),
            editing: editing ? editing.getName() : null,
            blocks: editing ? Object.keys(editing.blocks._blocks).length : 0,
        };
    `);

// The setup runs after the task bar appears (the program is converted from Ruby), so wait until the cat
// is replaced, and the program is added for the challenges that start with one
const waitForProject = ({ program }) =>
    driver.wait(
        async () => {
            const project = await readProject();
            const replaced = project.names.length > 0 && !project.names.includes('Sprite1');
            return replaced && (!program || project.blocks > 0) ? project : null;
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
        // The cat becomes Shimaraby with a program
        { lesson: 'kyou-kara-programmer/blocks-l0/blocks-l0-tabs', program: true },
        // The cat becomes Shimaraby (no program at the start). The student page of the chat unit links here
        { lesson: 'chat-wo-tsukurou/chat-l3/chat-l3-local-message', program: false },
    ];

    test.each(cases)('$lesson starts with one sprite (and its program)', async ({ lesson, program }) => {
        const challengeId = lesson.split('/')[2];
        await openByUrl(lesson);
        await waitForLesson(challengeId);
        await waitForProject({ program });
        // Wait a little more so that a second setup (the bug) would have added its sprite too
        await driver.sleep(2000);
        const project = await readProject();
        expect(project.names).toHaveLength(1);
        expect(project.editing).toBe(project.names[0]);
        if (program) expect(project.blocks).toBeGreaterThan(0);
    });
});
