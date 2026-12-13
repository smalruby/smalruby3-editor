/**
 * Integration tests for opening a challenge from the lesson URL (`?lesson=<course>/<lesson>/<challenge>`, #3615).
 *
 * The challenge is decided while the default project is still loading at startup. Starting the
 * challenge must wait for the new project it asks for, and apply the setup (replace the cat, add the
 * program and the lists) only once. Applying it also to the default project left two sprites
 * ("Retro Robot" and "Retro Robot2") with no program in the one being edited.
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
                    ' s.vm.runtime.getTargetForStage() !== null && arguments[0];',
                challengeId,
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

// The setup runs after the task bar appears (the program is converted from Ruby), so wait for it
const waitForProject = (expected) =>
    driver.wait(
        async () => {
            const project = await readProject();
            return project.blocks > 0 && (!expected.lists || project.lists > 0) ? project : null;
        },
        30000,
        'the program of the challenge was not added',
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
        { lesson: 'kotoba-yosou-ai/lm-l1/lm-l1-make', sprite: 'Retro Robot', lists: true },
        { lesson: 'chat/chat-l1/chat-l1-sequence', sprite: null, lists: false },
    ];

    test.each(cases)('$lesson starts with one sprite and its program', async ({ lesson, sprite, lists }) => {
        const challengeId = lesson.split('/')[2];
        await openByUrl(lesson);
        await waitForLesson(challengeId);
        await waitForProject({ lists });
        // Wait a little more so that a second setup (the bug) would have added its sprite too
        await driver.sleep(2000);
        const project = await readProject();
        expect(project.names).toHaveLength(1);
        if (sprite) expect(project.names).toEqual([sprite]);
        expect(project.editing).toBe(project.names[0]);
        expect(project.blocks).toBeGreaterThan(0);
        if (lists) expect(project.lists).toBeGreaterThan(0);
    });
});
