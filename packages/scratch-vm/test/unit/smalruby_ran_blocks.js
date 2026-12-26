// The sequencer tells runtime._smalrubyRanBlock each block a thread runs (the Ruby tab lights the
// lines of the blocks that ran in a frame).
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

const changeBy = (next, parent) =>
    block('data_changevariableby', next, parent, {
        inputs: { VALUE: [1, [4, '1']] },
        fields: { VARIABLE: ['v', 'vId'] },
    });

// The sprite: when the flag is clicked, forever { v += 1, v += 1 } (a loop without a wait).
const makeProject = () => ({
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: { vId: ['v', 0] },
            lists: {},
            broadcasts: {},
            blocks: {},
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
                hat: block('event_whenflagclicked', 'forever', null),
                forever: block('control_forever', null, 'hat', { inputs: { SUBSTACK: [2, 'c1'] } }),
                c1: changeBy('c2', 'forever'),
                c2: changeBy(null, 'c1'),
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
    vm.runtime.currentStepTime = 1000 / 30;
    return vm;
};

test('each block a thread runs is told, the inner blocks of a loop too', async (t) => {
    const vm = await loadProject();
    const ran = [];
    vm.runtime._smalrubyRanBlock = (thread, blockId) => ran.push([thread.target.getName(), blockId]);
    vm.greenFlag();
    vm.runtime._step();
    const ids = ran.map(([, id]) => id);
    t.ok(ids.includes('forever'));
    t.ok(ids.includes('c1'), 'the inner blocks ran within the frame');
    t.ok(ids.includes('c2'));
    t.ok(ran.every(([name]) => name === 'Cat'));
    t.end();
});

test('without the hook the scripts run as usual', async (t) => {
    const vm = await loadProject();
    vm.greenFlag();
    vm.runtime._step();
    t.ok(Number(vm.runtime.getTargetForStage().lookupVariableById('vId').value) > 0);
    t.end();
});

test('a block the step run holds back is not told', async (t) => {
    const vm = await loadProject();
    const ran = [];
    vm.runtime._smalrubyRanBlock = (thread, blockId) => ran.push(blockId);
    vm.greenFlag();
    StepRun.of(vm.runtime).pause();
    vm.runtime._step();
    vm.runtime._step();
    t.same(
        ran.filter((id) => id !== 'hat'),
        [],
    );
    t.end();
});
