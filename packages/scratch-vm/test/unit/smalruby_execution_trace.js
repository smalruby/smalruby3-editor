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
