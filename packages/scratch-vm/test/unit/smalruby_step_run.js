const test = require('tap').test;

const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const StepRun = require('../../src/smalruby/step-run');

const block = (opcode, next, parent, rest = {}) => ({
    opcode,
    next,
    parent,
    inputs: {},
    fields: {},
    shadow: false,
    topLevel: parent === null,
    ...(parent === null ? { x: 0, y: 0 } : {}),
    ...rest,
});

const changeBy = (varName, varId, next, parent) =>
    block('data_changevariableby', next, parent, {
        inputs: { VALUE: [1, [4, '1']] },
        fields: { VARIABLE: [varName, varId] },
    });

// The sprite: when the flag is clicked, v = 1, v += 1, v += 1.
// The stage: when the flag is clicked, forever w += 1.
const makeProject = () => ({
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: { vId: ['v', 0], wId: ['w', 0] },
            lists: {},
            broadcasts: {},
            blocks: {
                stageHat: block('event_whenflagclicked', 'forever', null),
                forever: block('control_forever', null, 'stageHat', { inputs: { SUBSTACK: [2, 'w1'] } }),
                w1: changeBy('w', 'wId', null, 'forever'),
            },
            comments: {},
            currentCostume: 0,
            costumes: [],
            sounds: [],
            volume: 100,
        },
        {
            isStage: false,
            name: 'Cat',
            variables: {},
            lists: {},
            broadcasts: {},
            blocks: {
                hat: block('event_whenflagclicked', 's1', null),
                s1: block('data_setvariableto', 's2', 'hat', {
                    inputs: { VALUE: [1, [10, '1']] },
                    fields: { VARIABLE: ['v', 'vId'] },
                }),
                s2: changeBy('v', 'vId', 's3', 's1'),
                s3: changeBy('v', 'vId', null, 's2'),
            },
            comments: {},
            currentCostume: 0,
            costumes: [],
            sounds: [],
            volume: 100,
            visible: true,
            x: 0,
            y: 0,
            size: 100,
            direction: 90,
            draggable: false,
            rotationStyle: 'all around',
            layerOrder: 1,
        },
    ],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
});

const loadProject = async () => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    // _step() runs nothing until the step time is set (vm.start() sets it).
    vm.runtime.currentStepTime = 1000 / 30;
    const stage = vm.runtime.getTargetForStage();
    const cat = vm.runtime.getSpriteTargetByName('Cat');
    const value = (id) => Number(stage.lookupVariableById(id).value);
    const events = [];
    vm.runtime.on(StepRun.STEP_RUN_STATE, (e) => events.push(e.paused));
    const ofCat = (thread) => thread.target === cat;
    return { vm, cat, value, events, ofCat };
};

const steps = (vm, n = 3) => {
    for (let i = 0; i < n; i++) vm.runtime._step();
};

test('off: the scripts run as usual', async (t) => {
    const { vm, value } = await loadProject();
    vm.greenFlag();
    steps(vm);
    t.equal(value('vId'), 3);
    t.ok(value('wId') > 0);
    t.equal(StepRun.of(vm.runtime).active, false);
    t.end();
});

test('pause: no script runs a block', async (t) => {
    const { vm, value, events } = await loadProject();
    vm.greenFlag();
    StepRun.of(vm.runtime).pause();
    steps(vm, 5);
    t.equal(value('vId'), 0);
    t.equal(value('wId'), 0);
    t.same(events, [true]);
    t.equal(vm.runtime.threads.length, 2, 'the scripts are kept');
    t.end();
});

test('step: the followed thread goes on one block at a time', async (t) => {
    const { vm, value, ofCat, cat } = await loadProject();
    vm.greenFlag();
    const stepRun = StepRun.of(vm.runtime);
    stepRun.pause();
    steps(vm);
    // The green flag ran the hats when it started the scripts: the cat is before s1.
    t.equal(value('vId'), 0);
    t.ok(stepRun.step(ofCat));
    t.equal(stepRun.followedThread.target, cat, 'the thread of the preferred sprite is followed');
    steps(vm);
    t.equal(value('vId'), 1, 's1 ran');
    t.equal(stepRun.followedThread.peekStack(), 's2');
    t.ok(stepRun.paused);
    const w = value('wId');
    steps(vm, 3);
    t.equal(value('wId'), w, 'the other scripts are stopped too');
    t.equal(value('vId'), 1);

    t.ok(stepRun.step(ofCat));
    steps(vm);
    t.equal(value('vId'), 2, 's2 ran');
    t.equal(stepRun.followedThread.peekStack(), 's3');
    t.end();
});

test('step: the end of the followed thread stops the other scripts', async (t) => {
    const { vm, value, ofCat } = await loadProject();
    vm.greenFlag();
    const stepRun = StepRun.of(vm.runtime);
    stepRun.pause();
    steps(vm);
    for (let i = 0; i < 2; i++) {
        stepRun.step(ofCat);
        steps(vm);
    }
    t.equal(stepRun.followedThread.peekStack(), 's3');
    stepRun.step(ofCat);
    steps(vm, 3);
    t.equal(value('vId'), 3, 's3 ran');
    t.ok(stepRun.paused, 'still stopped: the stage script is stopped');
    const w = value('wId');
    steps(vm, 3);
    t.equal(value('wId'), w);
    // The next step follows the stage script, as no script of the cat runs.
    t.ok(stepRun.step(ofCat));
    t.equal(stepRun.followedThread.target, vm.runtime.getTargetForStage());
    t.end();
});

test('resume: the scripts go on', async (t) => {
    const { vm, value, events } = await loadProject();
    vm.greenFlag();
    const stepRun = StepRun.of(vm.runtime);
    stepRun.pause();
    steps(vm);
    stepRun.resume();
    steps(vm);
    t.equal(value('vId'), 3);
    t.same(events, [true, false]);
    t.end();
});

test('stopping all the scripts or a new green flag turns the step run off', async (t) => {
    const { vm, value, events } = await loadProject();
    vm.greenFlag();
    const stepRun = StepRun.of(vm.runtime);
    stepRun.pause();
    vm.stopAll();
    t.equal(stepRun.paused, false);
    t.same(events, [true, false]);
    stepRun.pause();
    vm.greenFlag();
    steps(vm);
    t.equal(value('vId'), 3);
    t.end();
});

test('step: false when no script runs', async (t) => {
    const { vm, ofCat } = await loadProject();
    const stepRun = StepRun.of(vm.runtime);
    t.equal(stepRun.step(ofCat), false);
    t.equal(stepRun.paused, false);
    t.end();
});

test('begin: a script started from its hat stops on the block after the hat', async (t) => {
    const { vm, value, cat, ofCat } = await loadProject();
    vm.runtime.toggleScript('hat', { target: cat, stackClick: true });
    const stepRun = StepRun.of(vm.runtime);
    t.ok(stepRun.begin(ofCat));
    steps(vm, 3);
    t.equal(stepRun.followedThread.peekStack(), 's1');
    t.equal(value('vId'), 0);
    t.ok(stepRun.paused);
    t.end();
});

test('begin: a script without a hat stops before its first block', async (t) => {
    const { vm, value, cat, ofCat } = await loadProject();
    vm.runtime.toggleScript('s2', { target: cat, stackClick: true });
    const stepRun = StepRun.of(vm.runtime);
    t.ok(stepRun.begin(ofCat));
    steps(vm, 3);
    t.equal(stepRun.followedThread.peekStack(), 's2');
    t.equal(value('vId'), 0);
    t.ok(stepRun.step(ofCat));
    steps(vm);
    t.equal(value('vId'), 1, 's2 ran');
    t.end();
});
