// The stop button of the Ruby tab, with a run that is inside a method (Issue #4829): the script that
// glows is the one of the `def`, not the one the run started from.
import VM from '@smalruby/scratch-vm';
import {
    findGlowingRun,
    isGlowingRunGone,
    stopFromToolbar,
} from '../../../../src/containers/ruby-tab/dncl-run-in-order';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    currentCostume: 0,
    costumes: [costume],
    sounds: [],
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const LOOP = ['def foo', '  loop do', '    move(1)', '  end', 'end', ''];
const ASK = ['def foo', '  ask("name?")', 'end', ''];

describe('Stopping a run inside a method from the toolbar', () => {
    let vm;
    let sprite;
    let glowId;
    let litThread;
    let question;

    const apply = async (code) => {
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };
    const step = (times = 3) => {
        for (let i = 0; i < times; i++) vm.runtime._step();
    };
    const topBlockOf = (opcode) =>
        sprite.blocks.getScripts().find((id) => sprite.blocks.getBlock(id).opcode === opcode);
    const running = () => vm.runtime.threads.filter((it) => !it.isKilled && it.status !== 4);
    const stop = () => stopFromToolbar(vm.runtime, sprite, glowId, { wholeProgram: false, litThread });

    beforeAll(() => loadPrism());

    beforeEach(async () => {
        vm = new VM();
        // The test steps the VM by itself: with no time for a step (set by `start`), no thread runs.
        vm.runtime.currentStepTime = 1000 / 30;
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        sprite = vm.runtime.targets.find((it) => !it.isStage);
        vm.setEditingTarget(sprite.id);
        glowId = null;
        litThread = null;
        question = null;
        vm.on('SCRIPT_GLOW_ON', ({ id }) => {
            glowId = id;
            litThread = findGlowingRun(vm.runtime.threads, id);
        });
        vm.runtime.on('QUESTION', (text) => {
            question = text;
        });
    });

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('stops the run and starts no script', async () => {
        await apply([...LOOP, 'foo'].join('\n'));
        vm.runtime.toggleScript(topBlockOf('procedures_call'), { target: sprite, stackClick: true });
        step();
        expect(glowId).toBe(topBlockOf('procedures_definition'));

        stop();
        step();
        expect(running()).toEqual([]);
    });

    test('stops the run of a hat', async () => {
        await apply([...LOOP, 'self.when(:flag_clicked) do', '  foo', 'end'].join('\n'));
        vm.greenFlag();
        step();
        expect(glowId).toBe(topBlockOf('procedures_definition'));

        stop();
        step();
        expect(running()).toEqual([]);
    });

    test('stops the wait for the answer and drops the question', async () => {
        await apply([...ASK, 'foo'].join('\n'));
        vm.runtime.toggleScript(topBlockOf('procedures_call'), { target: sprite, stackClick: true });
        step();
        expect(question).not.toBeNull();

        stop();
        step();
        expect(running()).toEqual([]);
        expect(question).toBeNull();
    });

    test('still stops the wait after the blocks are made again', async () => {
        const code = [...ASK, 'foo'].join('\n');
        await apply(code);
        vm.runtime.toggleScript(topBlockOf('procedures_call'), { target: sprite, stackClick: true });
        step();
        await apply(code);
        step();
        expect(running()).toHaveLength(1);
        expect(isGlowingRunGone(vm.runtime.threads, glowId, litThread)).toBe(false);

        stop();
        step();
        expect(running()).toEqual([]);
        expect(question).toBeNull();
        expect(isGlowingRunGone(vm.runtime.threads, glowId, litThread)).toBe(true);
    });

    // The green flag puts a new thread in the place of the old one, and no SCRIPT_GLOW_ON comes: the
    // script of the method glows on.
    test('still stops the run that the green flag started over', async () => {
        const code = [...ASK, 'self.when(:flag_clicked) do', '  foo', 'end'].join('\n');
        await apply(code);
        vm.greenFlag();
        step();
        vm.greenFlag();
        expect(isGlowingRunGone(vm.runtime.threads, glowId, litThread)).toBe(false);
        step();
        await apply(code);
        step();
        expect(running()).toHaveLength(1);
        expect(isGlowingRunGone(vm.runtime.threads, glowId, litThread)).toBe(false);

        stop();
        step();
        expect(running()).toEqual([]);
        expect(question).toBeNull();
    });

    test('keeps the other scripts of the sprite running', async () => {
        await apply([...LOOP, 'foo', '', 'self.when(:flag_clicked) do', '  loop do', '  end', 'end'].join('\n'));
        vm.greenFlag();
        step();
        vm.runtime.toggleScript(topBlockOf('procedures_call'), { target: sprite, stackClick: true });
        step();
        expect(glowId).toBe(topBlockOf('procedures_definition'));

        stop();
        step();
        expect(running().map((it) => it.topBlock)).toEqual([topBlockOf('event_whenflagclicked')]);
    });
});
