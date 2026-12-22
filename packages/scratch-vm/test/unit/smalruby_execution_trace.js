const test = require('tap').test;

const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const ExecutionTrace = require('../../src/smalruby/execution-trace');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');

const block = (opcode, { next = null, parent = null, inputs = {}, fields = {}, topLevel = false } = {}) => ({
    opcode,
    next,
    parent,
    inputs,
    fields,
    shadow: false,
    topLevel,
    ...(topLevel ? { x: 0, y: 0 } : {}),
});

// goukei ← 0
// 3 回繰り返す:
//   goukei を 1 増やす
//   A に "x" を追加する
// もし goukei > 2 ならば i ← 9
// 0 秒待つ
const makeProject = () => ({
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: { goukeiId: ['goukei', 5], iId: ['i', 0] },
            lists: { listId: ['A', []] },
            broadcasts: {},
            blocks: {
                hat: block('event_whenflagclicked', { next: 'set', topLevel: true }),
                set: block('data_setvariableto', {
                    next: 'repeat',
                    parent: 'hat',
                    inputs: { VALUE: [1, [10, '0']] },
                    fields: { VARIABLE: ['goukei', 'goukeiId'] },
                }),
                repeat: block('control_repeat', {
                    next: 'if',
                    parent: 'set',
                    inputs: { TIMES: [1, [6, '3']], SUBSTACK: [2, 'change'] },
                }),
                change: block('data_changevariableby', {
                    next: 'add',
                    parent: 'repeat',
                    inputs: { VALUE: [1, [4, '1']] },
                    fields: { VARIABLE: ['goukei', 'goukeiId'] },
                }),
                add: block('data_addtolist', {
                    parent: 'change',
                    inputs: { ITEM: [1, [10, 'x']] },
                    fields: { LIST: ['A', 'listId'] },
                }),
                if: block('control_if', {
                    next: 'wait',
                    parent: 'repeat',
                    inputs: { CONDITION: [2, 'gt'], SUBSTACK: [2, 'setI'] },
                }),
                gt: block('operator_gt', {
                    parent: 'if',
                    inputs: { OPERAND1: [3, 'readGoukei', [10, '']], OPERAND2: [1, [10, '2']] },
                }),
                readGoukei: block('data_variable', { parent: 'gt', fields: { VARIABLE: ['goukei', 'goukeiId'] } }),
                setI: block('data_setvariableto', {
                    parent: 'if',
                    inputs: { VALUE: [1, [10, '9']] },
                    fields: { VARIABLE: ['i', 'iId'] },
                }),
                wait: block('control_wait', { parent: 'if', inputs: { DURATION: [1, [5, '0']] } }),
            },
            comments: {},
            currentCostume: 0,
            costumes: [],
            sounds: [],
            volume: 100,
        },
    ],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
});

const loadProject = async () => {
    const vm = new VirtualMachine();
    // Skip the project validator (it wants costumes) and install the targets directly.
    const { targets, extensions } = await sb3.deserialize(makeProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    // _step() runs nothing until the step time is set (vm.start() sets it).
    vm.runtime.currentStepTime = 1000 / 30;
    return vm;
};

const run = (vm, steps = 10) => {
    vm.greenFlag();
    for (let i = 0; i < steps; i++) vm.runtime._step();
};

test('off by default: the block functions are the original ones', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    t.equal(trace.enabled, false);
    t.notOk(Object.prototype.hasOwnProperty.call(vm.runtime, 'getOpcodeFunction'), 'nothing is replaced');
    t.equal(vm.runtime.getOpcodeFunction('data_setvariableto'), vm.runtime._primitives.data_setvariableto);
    run(vm);
    t.same(trace.records, [], 'nothing is recorded');
    vm.quit();
    t.end();
});

test('records each stack block in the order it ran, with the changed values', async (t) => {
    const vm = await loadProject();
    // Run once before enabling so that the execute caches are already filled.
    run(vm);
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    const stageId = vm.runtime.getTargetForStage().id;
    t.same(
        trace.records.map((r) => r.blockId),
        [
            'set',
            'repeat',
            'change',
            'add',
            'repeat',
            'change',
            'add',
            'repeat',
            'change',
            'add',
            'repeat',
            'if',
            'setI',
            'wait',
        ],
        'reporters are not records; the wait that yields is recorded once, when it is done',
    );
    t.same(
        trace.records.map((r) => r.step),
        trace.records.map((r, i) => i),
    );
    const [set, repeat1, change1, add1] = trace.records;
    t.equal(set.opcode, 'data_setvariableto');
    t.equal(set.targetId, stageId);
    t.equal(set.topBlockId, 'hat');
    t.same(set.changes, [{ targetId: stageId, id: 'goukeiId', name: 'goukei', type: '', value: '0', previous: 3 }]);
    t.same(repeat1.changes, [], 'a block that changes nothing has no changes');
    t.same(change1.changes, [
        { targetId: stageId, id: 'goukeiId', name: 'goukei', type: '', value: 1, previous: '0' },
    ]);
    t.same(add1.changes, [
        {
            targetId: stageId,
            id: 'listId',
            name: 'A',
            type: 'list',
            value: ['x', 'x', 'x', 'x'],
            previous: ['x', 'x', 'x'],
        },
    ]);
    t.same(trace.records[6].changes[0].value, ['x', 'x', 'x', 'x', 'x'], 'a list value is a copy at that time');
    t.same(
        trace.initial.map((v) => [v.name, v.value]),
        [
            ['goukei', 3],
            ['i', '9'],
            ['A', ['x', 'x', 'x']],
        ],
        'the values when the recording started',
    );
    vm.quit();
    t.end();
});

test('records the variable a block sets even when it sets the same value again', async (t) => {
    const vm = await loadProject();
    // The first run leaves i at 9: the second run sets it to 9 again.
    run(vm);
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    const stageId = vm.runtime.getTargetForStage().id;
    const setI = trace.records.find((r) => r.blockId === 'setI');
    t.same(
        setI.changes,
        [{ targetId: stageId, id: 'iId', name: 'i', type: '', value: '9', previous: '9' }],
        'the same value is a change of the line that set it',
    );
    const wait = trace.records.find((r) => r.blockId === 'wait');
    t.same(wait.changes, [], 'a block that does not set a variable still has no changes');
    vm.quit();
    t.end();
});

test('records the list a block changes even when the list stays the same', async (t) => {
    const vm = await loadProject();
    const stage = vm.runtime.getTargetForStage();
    const blocks = stage.blocks;
    // A ← (empty): delete all of an empty list.
    blocks.getBlock('add').opcode = 'data_deletealloflist';
    stage.lookupVariableById('listId').value = [];
    run(vm);
    stage.lookupVariableById('listId').value = [];
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    const clear = trace.records.find((r) => r.blockId === 'add');
    t.same(clear.changes, [{ targetId: stage.id, id: 'listId', name: 'A', type: 'list', value: [], previous: [] }]);
    vm.quit();
    t.end();
});

test('records the branch a block took and its plain inputs', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    const repeats = trace.records.filter((r) => r.blockId === 'repeat');
    t.same(
        repeats.map((r) => [r.branch, r.loop]),
        [
            [1, true],
            [1, true],
            [1, true],
            [null, true],
        ],
        'a loop records each time it went into its branch, and the last check without one',
    );
    const ifRecord = trace.records.find((r) => r.blockId === 'if');
    t.same([ifRecord.branch, ifRecord.loop], [1, false]);
    t.equal(ifRecord.inputs.CONDITION, true, 'the value of the condition');
    t.equal(trace.records.find((r) => r.blockId === 'add').inputs.ITEM, 'x');
    t.notOk('VARIABLE' in trace.records[0].inputs, 'an object field is not copied');
    vm.quit();
    t.end();
});

test('counts how many times each block ran', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    t.equal(trace.countOf('change'), 3);
    t.equal(trace.countOf('repeat'), 3, 'a loop counts the times it repeated');
    t.equal(trace.countOf('setI'), 1);
    t.equal(trace.countOf('gt'), 0, 'reporters are not counted');
    t.equal(trace.countOf('nothing'), 0);
    vm.quit();
    t.end();
});

test('the limit stops the records but not the counts', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable({ limit: 3 });
    run(vm);
    t.equal(trace.records.length, 3);
    t.equal(trace.truncated, true);
    t.equal(trace.countOf('change'), 3, 'the counts go on');
    trace.enable();
    t.equal(trace.records.length, 0, 'enabling again starts a new recording');
    t.equal(trace.truncated, false);
    t.equal(trace.limit, ExecutionTrace.DEFAULT_LIMIT);
    vm.quit();
    t.end();
});

test('disable restores the original block functions and keeps the records', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    const count = trace.records.length;
    trace.disable();
    t.notOk(Object.prototype.hasOwnProperty.call(vm.runtime, 'getOpcodeFunction'));
    run(vm);
    t.equal(trace.records.length, count, 'nothing more is recorded, and the records stay');
    trace.clear();
    t.same(trace.records, []);
    t.equal(trace.countOf('change'), 0);
    vm.quit();
    t.end();
});

test('works together with the runtime checks, in either order, without recording twice', async (t) => {
    for (const order of [
        ['trace', 'checks'],
        ['checks', 'trace'],
    ]) {
        const vm = await loadProject();
        const trace = ExecutionTrace.of(vm.runtime);
        const checks = RuntimeChecks.of(vm.runtime);
        for (const name of order) (name === 'trace' ? trace : checks).enable();
        run(vm);
        t.equal(trace.countOf('change'), 3, `${order.join(' then ')}: counted once`);
        checks.disable();
        trace.disable();
        t.notOk(checks.enabled);
        t.equal(vm.runtime.getOpcodeFunction('data_addtolist'), vm.runtime._primitives.data_addtolist);
        vm.quit();
    }
    t.end();
});

test('a block function that calls another wrapped one is recorded once', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    // Like the mesh extension: it keeps the function it looked up and calls it from its own.
    const inner = vm.runtime.getOpcodeFunction('data_changevariableby');
    vm.runtime._primitives.data_changevariableby = (args, util) => inner(args, util);
    trace.enable();
    run(vm);
    t.equal(trace.countOf('change'), 3);
    t.equal(trace.records.filter((r) => r.blockId === 'change').length, 3);
    vm.quit();
    t.end();
});

test('the monitors and the hats checked each frame are not records', async (t) => {
    const vm = new VirtualMachine();
    const project = makeProject();
    // A hat whose condition is checked every frame (the timer is never above it here).
    project.targets[0].blocks.timerHat = block('event_whengreaterthan', {
        topLevel: true,
        inputs: { VALUE: [1, [4, '100000']] },
        fields: { WHENGREATERTHANMENU: ['TIMER', null] },
    });
    // The monitor of a variable runs its reporter every frame.
    project.monitors = [
        {
            id: 'goukeiId',
            mode: 'default',
            opcode: 'data_variable',
            params: { VARIABLE: 'goukei' },
            spriteName: null,
            value: 0,
            width: 0,
            height: 0,
            x: 0,
            y: 0,
            visible: true,
        },
    ];
    const { targets, extensions } = await sb3.deserialize(project, vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm, 20);
    const opcodes = trace.records.map((r) => r.opcode);
    t.notOk(opcodes.includes('data_variable'), 'the monitor is not recorded');
    t.notOk(opcodes.includes('event_whengreaterthan'), 'the hat is not recorded');
    t.equal(trace.countOf('goukeiId'), 0, 'the monitor is not counted');
    t.equal(trace.countOf('timerHat'), 0, 'the hat is not counted');
    t.equal(trace.countOf('change'), 3, 'the program is still recorded');
    vm.quit();
    t.end();
});

// The order the blocks of the project run in (see the test of the records above).
const FULL_RUN = [
    'set',
    'repeat',
    'change',
    'add',
    'repeat',
    'change',
    'add',
    'repeat',
    'change',
    'add',
    'repeat',
    'if',
    'setI',
    'wait',
];

// Step the frames without the green flag (which starts the program over).
const steps = (vm, count) => {
    for (let i = 0; i < count; i++) vm.runtime._step();
};

test('stepping stops the thread after each block until it is stepped again', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    const paused = [];
    trace.startStepping({ onPause: (record) => paused.push(record.blockId) });
    t.equal(trace.stepping, true);
    run(vm);
    t.same(
        trace.records.map((r) => r.blockId),
        ['set'],
        'the thread waits after the first block',
    );
    t.equal(trace.paused, true);
    t.same(paused, ['set'], 'told where it stopped');
    t.equal(vm.runtime.threads.length, 1, 'the thread is still there');
    for (let i = 1; i < FULL_RUN.length; i++) {
        trace.step();
        steps(vm, 5);
        t.same(
            trace.records.map((r) => r.blockId),
            FULL_RUN.slice(0, i + 1),
            `step ${i}: one more block`,
        );
    }
    t.equal(trace.paused, false, 'the last block ends the script: it does not wait');
    t.same(paused, FULL_RUN.slice(0, -1));
    t.equal(vm.runtime.threads.length, 0, 'the thread is done');
    t.equal(trace.countOf('repeat'), 3);
    t.equal(vm.runtime.getTargetForStage().lookupVariableById('iId').value, '9');
    vm.quit();
    t.end();
});

test('stepping asks whether to stop after a block, with the block that runs next', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    const asked = [];
    trace.startStepping({
        shouldPause: (record, next) => {
            asked.push([record.blockId, next.blockId, next.again]);
            return record.blockId !== 'change';
        },
    });
    run(vm);
    trace.step();
    steps(vm, 5);
    trace.step();
    steps(vm, 5);
    t.same(
        trace.records.map((r) => r.blockId),
        ['set', 'repeat', 'change', 'add'],
        'it did not stop after change',
    );
    t.same(asked.slice(0, 4), [
        ['set', 'repeat', false],
        ['repeat', 'change', false],
        ['change', 'add', false],
        ['add', 'repeat', true],
    ]);
    vm.quit();
    t.end();
});

test('after the limit of the records, stepping is still told which block was a loop', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable({ limit: 1 });
    const asked = [];
    trace.startStepping({
        shouldPause: (record, next) => {
            asked.push([record.blockId, Boolean(record.loop), next.blockId]);
            return false;
        },
    });
    run(vm);
    t.equal(trace.truncated, true);
    t.same(asked.slice(0, 2), [
        ['set', false, 'repeat'],
        ['repeat', true, 'change'],
    ]);
    vm.quit();
    t.end();
});

test('stopping the stepping runs the rest of the program', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    trace.startStepping();
    run(vm);
    trace.step();
    steps(vm, 3);
    trace.stopStepping();
    t.equal(trace.stepping, false);
    steps(vm, 20);
    t.same(
        trace.records.map((r) => r.blockId),
        FULL_RUN,
    );
    t.equal(vm.runtime.threads.length, 0);
    vm.quit();
    t.end();
});

test('the stop button and disable end the stepping', async (t) => {
    const vm = await loadProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    trace.startStepping();
    run(vm);
    t.equal(trace.paused, true);
    vm.runtime.stopAll();
    t.equal(trace.paused, false, 'a stopped thread is not waiting');
    trace.disable();
    t.equal(trace.stepping, false);
    vm.quit();
    t.end();
});

// 関数 f():
//   y ← 2
//   (を返す: stop this script)
// f()
// x ← 1
const makeFunctionProject = () => {
    const project = makeProject();
    const mutation = { tagName: 'mutation', children: [], proccode: 'f', argumentids: '[]', warp: 'false' };
    project.targets[0].variables = { xId: ['x', 0], yId: ['y', 0] };
    project.targets[0].lists = {};
    project.targets[0].blocks = {
        hat: block('event_whenflagclicked', { next: 'call', topLevel: true }),
        call: { ...block('procedures_call', { next: 'setX', parent: 'hat' }), mutation },
        setX: block('data_setvariableto', {
            parent: 'call',
            inputs: { VALUE: [1, [10, '1']] },
            fields: { VARIABLE: ['x', 'xId'] },
        }),
        def: block('procedures_definition', { next: 'setY', topLevel: true, inputs: { custom_block: [1, 'proto'] } }),
        proto: {
            ...block('procedures_prototype', { parent: 'def' }),
            shadow: true,
            mutation: { ...mutation, argumentnames: '[]', argumentdefaults: '[]' },
        },
        setY: block('data_setvariableto', {
            next: 'stop',
            parent: 'def',
            inputs: { VALUE: [1, [10, '2']] },
            fields: { VARIABLE: ['y', 'yId'] },
        }),
        stop: {
            ...block('control_stop', { parent: 'setY', fields: { STOP_OPTION: ['this script', null] } }),
            mutation: { tagName: 'mutation', children: [], hasnext: 'false' },
        },
    };
    return project;
};

const loadFunctionProject = async () => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeFunctionProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    return vm;
};

test('a call is recorded once: going back to it after a return is not a run of it', async (t) => {
    const vm = await loadFunctionProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    run(vm);
    t.same(
        trace.records.map((r) => r.blockId),
        ['call', 'def', 'setY', 'stop', 'setX'],
    );
    t.equal(trace.countOf('call'), 1);
    vm.quit();
    t.end();
});

test('stepping goes on from a return to the block after the call', async (t) => {
    const vm = await loadFunctionProject();
    const trace = ExecutionTrace.of(vm.runtime);
    trace.enable();
    const paused = [];
    trace.startStepping({ onPause: (record) => paused.push(record.blockId) });
    run(vm);
    for (let i = 0; i < 10; i++) {
        trace.step();
        steps(vm, 5);
    }
    t.same(paused, ['call', 'def', 'setY', 'stop'], 'it does not stop at the call again');
    t.same(
        trace.records.map((r) => r.blockId),
        ['call', 'def', 'setY', 'stop', 'setX'],
    );
    t.equal(vm.runtime.threads.length, 0);
    vm.quit();
    t.end();
});
