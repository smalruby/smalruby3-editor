const test = require('tap').test;

const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');
const {
    MAX_CALLS,
    MAX_ITEMS,
    MAX_TEXT,
    MAX_VALUES,
    takeSnapshot,
} = require('../../src/smalruby/runtime-checks/snapshot');

const LONG_TEXT = 'x'.repeat(100);
const MANY_ITEMS = Array.from({ length: 15 }, (_, i) => String(i + 1));

// when flag clicked: shots = 0; accuracy(5)
// def accuracy(hits): result = hits / shots; result = A[-1] (the list has 15 items)
const makeProject = () => ({
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: { shotsId: ['shots', 0], resultId: ['result', 0], textId: ['text', LONG_TEXT] },
            lists: { listId: ['A', MANY_ITEMS] },
            broadcasts: {},
            blocks: {
                hat: {
                    opcode: 'event_whenflagclicked',
                    next: 'setShots',
                    parent: null,
                    inputs: {},
                    fields: {},
                    shadow: false,
                    topLevel: true,
                    x: 0,
                    y: 0,
                },
                setShots: {
                    opcode: 'data_setvariableto',
                    next: 'call',
                    parent: 'hat',
                    inputs: { VALUE: [1, [10, '0']] },
                    fields: { VARIABLE: ['shots', 'shotsId'] },
                    shadow: false,
                    topLevel: false,
                },
                call: {
                    opcode: 'procedures_call',
                    next: null,
                    parent: 'setShots',
                    inputs: { argH: [1, [10, '5']] },
                    fields: {},
                    shadow: false,
                    topLevel: false,
                    mutation: {
                        tagName: 'mutation',
                        children: [],
                        proccode: 'accuracy %s',
                        argumentids: '["argH"]',
                        warp: 'false',
                    },
                },
                def: {
                    opcode: 'procedures_definition',
                    next: 'setResult',
                    parent: null,
                    inputs: { custom_block: [1, 'proto'] },
                    fields: {},
                    shadow: false,
                    topLevel: true,
                    x: 0,
                    y: 300,
                },
                proto: {
                    opcode: 'procedures_prototype',
                    next: null,
                    parent: 'def',
                    inputs: {},
                    fields: {},
                    shadow: true,
                    topLevel: false,
                    mutation: {
                        tagName: 'mutation',
                        children: [],
                        proccode: 'accuracy %s',
                        argumentids: '["argH"]',
                        argumentnames: '["hits"]',
                        argumentdefaults: '[""]',
                        warp: 'false',
                    },
                },
                setResult: {
                    opcode: 'data_setvariableto',
                    next: 'setLast',
                    parent: 'def',
                    inputs: { VALUE: [3, 'divide', [10, '']] },
                    fields: { VARIABLE: ['result', 'resultId'] },
                    shadow: false,
                    topLevel: false,
                },
                divide: {
                    opcode: 'operator_divide',
                    next: null,
                    parent: 'setResult',
                    inputs: { NUM1: [3, 'hits', [4, '']], NUM2: [3, [12, 'shots', 'shotsId'], [4, '']] },
                    fields: {},
                    shadow: false,
                    topLevel: false,
                },
                hits: {
                    opcode: 'argument_reporter_string_number',
                    next: null,
                    parent: 'divide',
                    inputs: {},
                    fields: { VALUE: ['hits', null] },
                    shadow: false,
                    topLevel: false,
                },
                setLast: {
                    opcode: 'data_setvariableto',
                    next: null,
                    parent: 'setResult',
                    inputs: { VALUE: [3, 'item', [10, '']] },
                    fields: { VARIABLE: ['result', 'resultId'] },
                    shadow: false,
                    topLevel: false,
                },
                item: {
                    opcode: 'data_itemoflist',
                    next: null,
                    parent: 'setLast',
                    inputs: { INDEX: [1, [7, '-1']] },
                    fields: { LIST: ['A', 'listId'] },
                    shadow: false,
                    topLevel: false,
                },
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

const runProject = async (listen) => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, listen);
    RuntimeChecks.of(vm.runtime).enable();
    vm.greenFlag();
    for (let i = 0; i < 5; i++) vm.runtime._step();
    return vm;
};

test('snapshot: the values of the expression and the calls, taken while the block runs', async (t) => {
    const taken = [];
    const vm = await runProject((event) => {
        t.type(event.snapshot, 'function', 'the event can take the snapshot');
        taken.push({ checkId: event.checkId, snapshot: event.snapshot() });
    });
    t.same(
        taken.map((e) => e.checkId),
        ['C3', 'C1'],
    );
    t.same(taken[0].snapshot, {
        values: [
            { kind: 'argument', name: 'hits', value: '5', truncated: false },
            { kind: 'variable', id: 'shotsId', name: 'shots', value: '0', truncated: false },
        ],
        calls: [{ blockId: 'call', proccode: 'accuracy %s', definitionId: 'def' }],
        callsOmitted: 0,
        topBlockId: 'hat',
    });
    const list = taken[1].snapshot.values[0];
    t.same(list, {
        kind: 'list',
        id: 'listId',
        name: 'A',
        items: MANY_ITEMS.slice(0, MAX_ITEMS),
        length: 15,
        truncated: false,
    });
    t.same(taken[1].snapshot.calls, [{ blockId: 'call', proccode: 'accuracy %s', definitionId: 'def' }]);
    vm.quit();
    t.end();
});

test('snapshot: nothing is taken unless the listener asks', async (t) => {
    let taken = 0;
    const Checks = t.mockRequire('../../src/smalruby/runtime-checks', {
        '../../src/smalruby/runtime-checks/snapshot': {
            takeSnapshot: () => {
                taken += 1;
                return null;
            },
        },
    });
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    const events = [];
    vm.runtime.on(Checks.RUNTIME_CHECK_VIOLATION, (event) => events.push(event));
    new Checks(vm.runtime).enable();
    vm.greenFlag();
    for (let i = 0; i < 5; i++) vm.runtime._step();
    t.equal(events.length, 2, 'the violations are told');
    t.equal(taken, 0, 'no snapshot is taken while no one asks');
    events[0].snapshot();
    t.equal(taken, 1, 'it is taken when asked');
    vm.quit();
    t.end();
});

test('takeSnapshot: a long text is cut, and only so many values are kept', (t) => {
    const variables = {};
    const blocks = {
        top: { id: 'top', opcode: 'operator_join', inputs: {}, fields: {} },
    };
    // A chain of joins, each with a variable in it.
    let parent = blocks.top;
    for (let i = 0; i < MAX_VALUES + 3; i++) {
        variables[`v${i}`] = { id: `v${i}`, name: `v${i}`, type: '', value: i === 0 ? LONG_TEXT : i };
        blocks[`r${i}`] = {
            id: `r${i}`,
            opcode: 'data_variable',
            inputs: {},
            fields: { VARIABLE: { id: `v${i}`, value: `v${i}` } },
        };
        blocks[`j${i}`] = { id: `j${i}`, opcode: 'operator_join', inputs: {}, fields: {} };
        parent.inputs.STRING1 = { name: 'STRING1', block: `r${i}` };
        parent.inputs.STRING2 = { name: 'STRING2', block: `j${i}` };
        parent = blocks[`j${i}`];
    }
    const target = { blocks: { getBlock: (id) => blocks[id] }, lookupVariableById: (id) => variables[id] };
    const snapshot = takeSnapshot({ blockId: 'top', target, thread: null });
    t.equal(snapshot.values.length, MAX_VALUES);
    t.same(snapshot.values[0], {
        kind: 'variable',
        id: 'v0',
        name: 'v0',
        value: 'x'.repeat(MAX_TEXT),
        truncated: true,
    });
    t.same(snapshot.calls, []);
    t.equal(snapshot.topBlockId, null);
    t.end();
});

test('takeSnapshot: the same variable is told once, and a broken block is skipped', (t) => {
    const blocks = {
        add: {
            id: 'add',
            opcode: 'operator_add',
            inputs: { NUM1: { block: 'a' }, NUM2: { block: 'b' }, NUM3: { block: 'missing' } },
            fields: {},
        },
        a: { id: 'a', opcode: 'data_variable', inputs: {}, fields: { VARIABLE: { id: 'v', value: 'v' } } },
        b: { id: 'b', opcode: 'data_variable', inputs: {}, fields: { VARIABLE: { id: 'v', value: 'v' } } },
    };
    const target = {
        blocks: { getBlock: (id) => blocks[id] },
        lookupVariableById: (id) => (id === 'v' ? { id: 'v', name: 'v', type: '', value: 3 } : null),
    };
    t.same(takeSnapshot({ blockId: 'add', target, thread: null }).values, [
        { kind: 'variable', id: 'v', name: 'v', value: 3, truncated: false },
    ]);
    t.end();
});

test('takeSnapshot: a method that calls itself deeply keeps only the innermost calls', (t) => {
    const blocks = {
        def: { id: 'def', opcode: 'procedures_definition', inputs: {}, fields: {} },
        here: { id: 'here', opcode: 'operator_divide', inputs: {}, fields: {} },
    };
    const stack = [];
    for (let i = 0; i < MAX_CALLS + 5; i++) {
        blocks[`call${i}`] = {
            id: `call${i}`,
            opcode: 'procedures_call',
            inputs: {},
            fields: {},
            mutation: { proccode: 'count down %s' },
        };
        stack.push(`call${i}`);
    }
    stack.push('here');
    const container = { getBlock: (id) => blocks[id], getProcedureDefinition: () => 'def' };
    const target = { blocks: container, lookupVariableById: () => null };
    const thread = { stack, blockContainer: container, topBlock: 'hat', getParam: () => null };
    const snapshot = takeSnapshot({ blockId: 'here', target, thread });
    t.equal(snapshot.calls.length, MAX_CALLS);
    t.equal(snapshot.callsOmitted, 5);
    t.equal(snapshot.calls[0].blockId, 'call5');
    t.equal(snapshot.calls[MAX_CALLS - 1].blockId, `call${MAX_CALLS + 4}`);
    t.end();
});

test('takeSnapshot: an argument read outside a call is the value the block read (0)', (t) => {
    // The run button of the Ruby tab runs the script at the cursor: on the line of a `def`, it runs
    // the body of the method without a call, and the argument reads 0 (Issue #4053).
    const blocks = {
        divide: {
            id: 'divide',
            opcode: 'operator_divide',
            inputs: { NUM1: { block: 'ten' }, NUM2: { block: 'count' } },
            fields: {},
        },
        ten: { id: 'ten', opcode: 'math_number', inputs: {}, fields: { NUM: { value: '10' } } },
        count: {
            id: 'count',
            opcode: 'argument_reporter_string_number',
            inputs: {},
            fields: { VALUE: { value: 'count' } },
        },
    };
    const container = { getBlock: (id) => blocks[id], getProcedureDefinition: () => null };
    const target = { blocks: container, lookupVariableById: () => null };
    const thread = { stack: ['def', 'divide'], blockContainer: container, topBlock: 'def', getParam: () => null };
    const snapshot = takeSnapshot({ blockId: 'divide', target, thread });
    t.same(snapshot.values, [{ kind: 'argument', name: 'count', value: 0, truncated: false }]);
    t.same(snapshot.calls, []);
    t.equal(snapshot.topBlockId, 'def');
    t.end();
});
