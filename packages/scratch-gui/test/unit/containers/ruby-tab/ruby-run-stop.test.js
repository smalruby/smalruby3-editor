// The stop button of the Ruby tab, with a run that is inside a method (Issue #4829): the script that
// glows is the one of the `def`, not the one the run started from.
import VM from '@smalruby/scratch-vm';
import {
    findGlowingRun,
    isGlowingRunGone,
    nextGlow,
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
            litThread = findGlowingRun(vm.runtime.threads, id, null, vm.editingTarget);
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

    // A clone shares the blocks of its sprite, so the ids of their scripts are the same (Issue #4841).
    // The thread of the front layer comes first: the sprite, unless the clones went to the front.
    describe.each([
        ['behind', false],
        ['in front of', true],
    ])('with clones %s the sprite', (_, inFront) => {
        const CLONES = [
            'self.when(:flag_clicked) do',
            '  2.times do',
            '    create_clone("_myself_")',
            '  end',
            'end',
            '',
        ];
        const receive = (...body) => ['self.when(:receive, "go") do', ...body, 'end'];
        // Who runs which script, in the order of the threads.
        const runs = () =>
            running().map(
                (it) => `${it.target === sprite ? 'sprite' : 'clone'} ${sprite.blocks.getBlock(it.topBlock).opcode}`,
            );
        const go = () => {
            vm.runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'go' });
            step();
        };
        const makeClones = async (lines) => {
            await apply([...CLONES, ...lines].join('\n'));
            vm.greenFlag();
            step();
            if (inFront) sprite.sprite.clones.slice(1).forEach((clone) => clone.goToFront());
        };
        const RECEIVED = 'event_whenbroadcastreceived';
        const spriteAndClones = inFront
            ? [`clone ${RECEIVED}`, `clone ${RECEIVED}`, `sprite ${RECEIVED}`]
            : [`sprite ${RECEIVED}`, `clone ${RECEIVED}`, `clone ${RECEIVED}`];

        test('stops the runs of the sprite and of its clones at once', async () => {
            await makeClones(receive('  loop do', '    move(1)', '  end'));
            go();
            expect(runs()).toEqual(spriteAndClones);

            stop();
            step();
            expect(runs()).toEqual([]);
        });

        test('stops them at once inside a method', async () => {
            await makeClones([...LOOP, ...receive('  foo')]);
            go();
            expect(runs()).toEqual(spriteAndClones);
            expect(glowId).toBe(topBlockOf('procedures_definition'));

            stop();
            step();
            expect(runs()).toEqual([]);
        });

        test('drops the questions of the clones', async () => {
            await makeClones(receive('  ask("name?")'));
            go();
            expect(runs()).toEqual(spriteAndClones);
            expect(question).not.toBeNull();

            stop();
            step();
            expect(runs()).toEqual([]);
            expect(question).toBeNull();
        });

        test('keeps the clones that run another script, in the same method too', async () => {
            await makeClones([...LOOP, 'self.when(:start_as_a_clone) do', '  foo', 'end', '', ...receive('  foo')]);
            go();
            expect(runs()).toEqual([
                'clone control_start_as_clone',
                'clone control_start_as_clone',
                ...spriteAndClones,
            ]);

            stop();
            step();
            expect(runs()).toEqual(['clone control_start_as_clone', 'clone control_start_as_clone']);
        });

        test('takes the run for gone when only the clones run on', async () => {
            await makeClones(receive('  loop do', '    move(1)', '  end'));
            go();
            vm.runtime.stopForTarget(sprite);
            expect(runs()).toEqual([`clone ${RECEIVED}`, `clone ${RECEIVED}`]);
            expect(isGlowingRunGone(vm.runtime.threads, glowId, litThread)).toBe(true);
        });

        // The run that lit the glow is over within the frame: no thread is left to tell the sprite by.
        test('keeps the clones in the method after a short run of the sprite', async () => {
            await makeClones([
                'def foo',
                '  move(1)',
                'end',
                '',
                'self.when(:start_as_a_clone) do',
                '  loop do',
                '    foo',
                '  end',
                'end',
                '',
                ...receive('  foo'),
            ]);
            vm.runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: 'go' });
            step(1);
            expect(glowId).toBe(topBlockOf('procedures_definition'));
            expect(litThread).toBeNull();
            expect(isGlowingRunGone(vm.runtime.threads, glowId, litThread, sprite)).toBe(true);

            stop();
            step();
            expect(runs()).toEqual(['clone control_start_as_clone', 'clone control_start_as_clone']);
        });
    });

    // The button goes over to a script of the sprite that still glows, when the glow it follows goes off
    // (Issue #4902).
    describe('when the script that glowed last is over', () => {
        const LOOPS = (opcode) => [`self.when(${opcode}) do`, '  loop do', '    move(1)', '  end', 'end', ''];
        const RECEIVED = 'event_whenbroadcastreceived';
        let glow;

        beforeEach(() => {
            glow = null;
            vm.on('SCRIPT_GLOW_ON', () => {
                glow = { id: glowId, thread: litThread };
            });
            vm.on('SCRIPT_GLOW_OFF', ({ id }) => {
                if (glow && glow.id === id) glow = nextGlow(vm.runtime.threads, id, glow.thread, vm.editingTarget);
            });
        });

        const press = () =>
            stopFromToolbar(vm.runtime, sprite, glow.id, { wholeProgram: false, litThread: glow.thread });

        test('goes over to the script that runs on, and stops it with its clone', async () => {
            await apply(
                [
                    ...LOOPS(':receive, "go"'),
                    'self.when(:flag_clicked) do',
                    '  create_clone("_myself_")',
                    '  broadcast("go")',
                    'end',
                ].join('\n'),
            );
            vm.greenFlag();
            step(5);
            expect(glowId).toBe(topBlockOf('event_whenflagclicked'));
            expect(running()).toHaveLength(2);
            expect(glow.id).toBe(topBlockOf(RECEIVED));
            expect(glow.thread.target).toBe(sprite);

            press();
            step();
            expect(running()).toEqual([]);
            expect(glow).toBeNull();
        });

        test('goes over to the other script when the one that glows is stopped', async () => {
            await apply([...LOOPS(':flag_clicked'), ...LOOPS(':receive, "go"')].join('\n'));
            vm.greenFlag();
            step();
            vm.runtime.startHats(RECEIVED, { BROADCAST_OPTION: 'go' });
            step();
            expect(glow.id).toBe(topBlockOf(RECEIVED));

            press();
            step();
            expect(glow.id).toBe(topBlockOf('event_whenflagclicked'));
            press();
            step();
            expect(running()).toEqual([]);
            expect(glow).toBeNull();
        });

        test('is off when only a clone runs on', async () => {
            await apply(
                [
                    ...LOOPS(':start_as_a_clone'),
                    'self.when(:flag_clicked) do',
                    '  create_clone("_myself_")',
                    'end',
                ].join('\n'),
            );
            vm.greenFlag();
            step(5);
            expect(running()).toHaveLength(1);
            expect(glow).toBeNull();
        });
    });

    // The same .sprite3 opened twice makes two sprites whose blocks have the same ids.
    test.each([0, 1])('keeps the other sprite with the same ids running (sprite %i)', async (index) => {
        await apply(['self.when(:flag_clicked) do', '  loop do', '    move(1)', '  end', 'end'].join('\n'));
        const project = JSON.parse(vm.toJSON());
        const json = project.targets.find((it) => !it.isStage);
        await vm.loadProject({
            ...project,
            targets: [...project.targets, { ...json, name: 'Sprite2', layerOrder: 2 }],
        });
        const sprites = vm.runtime.targets.filter((it) => !it.isStage);
        sprite = sprites[index];
        vm.setEditingTarget(sprite.id);
        vm.greenFlag();
        step();
        expect(running()).toHaveLength(2);

        stop();
        step();
        expect(running().map((it) => it.target)).toEqual([sprites[1 - index]]);
    });
});
