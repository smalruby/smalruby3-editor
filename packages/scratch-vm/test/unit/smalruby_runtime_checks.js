const test = require('tap').test;

const Runtime = require('../../src/engine/runtime');
const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');
const {
    CHECKS,
    LIST_ITEM_LIMIT,
    judgeIndexNotInteger,
    judgeIndexOutOfRange,
    judgeListLimit,
} = require('../../src/smalruby/runtime-checks/checks');

const WATCHED = [
    'operator_letter_of',
    'data_itemoflist',
    'data_replaceitemoflist',
    'data_deleteoflist',
    'data_insertatlist',
];

const listFacts = (operation, index, length) => ({
    kind: 'list',
    operation,
    index,
    length,
    lengthOffset: operation === 'insert' ? 1 : 0,
    name: 'A',
});

test('C1 judge: string index', (t) => {
    const facts = (index) => ({ kind: 'string', operation: 'read', index, length: 3 });
    t.equal(judgeIndexOutOfRange(facts(1)), null, 'first letter is in range');
    t.equal(judgeIndexOutOfRange(facts('3')), null, 'last letter is in range');
    t.same(judgeIndexOutOfRange(facts(0)), { kind: 'string', operation: 'read', index: 0, length: 3 });
    t.same(judgeIndexOutOfRange(facts(-1)), { kind: 'string', operation: 'read', index: -1, length: 3 });
    t.same(judgeIndexOutOfRange(facts(4)), { kind: 'string', operation: 'read', index: 4, length: 3 });
    t.ok(judgeIndexOutOfRange({ kind: 'string', operation: 'read', index: 1, length: 0 }), 'empty string');
    t.end();
});

test('C1 judge: list read / replace / delete', (t) => {
    for (const operation of ['read', 'replace', 'delete']) {
        t.equal(judgeIndexOutOfRange(listFacts(operation, 1, 3)), null, `${operation} 1 of 3`);
        t.equal(judgeIndexOutOfRange(listFacts(operation, 3, 3)), null, `${operation} 3 of 3`);
        t.same(
            judgeIndexOutOfRange(listFacts(operation, 0, 3)),
            { kind: 'list', operation, index: 0, length: 3, name: 'A' },
            `${operation} 0 of 3`,
        );
        t.ok(judgeIndexOutOfRange(listFacts(operation, 4, 3)), `${operation} 4 of 3`);
        t.ok(judgeIndexOutOfRange(listFacts(operation, -1, 3)), `${operation} -1 of 3`);
        t.ok(judgeIndexOutOfRange(listFacts(operation, 1, 0)), `${operation} 1 of empty`);
    }
    t.end();
});

test('C1 judge: list insert accepts one past the end', (t) => {
    t.equal(judgeIndexOutOfRange(listFacts('insert', 1, 0)), null, 'insert 1 into empty');
    t.equal(judgeIndexOutOfRange(listFacts('insert', 4, 3)), null, 'insert 4 into 3');
    t.ok(judgeIndexOutOfRange(listFacts('insert', 5, 3)), 'insert 5 into 3');
    t.ok(judgeIndexOutOfRange(listFacts('insert', 0, 3)), 'insert 0 into 3');
    t.end();
});

test('C1 judge: the special list indexes follow Scratch', (t) => {
    t.equal(judgeIndexOutOfRange(listFacts('delete', 'all', 0)), null, 'delete all is fine');
    t.ok(judgeIndexOutOfRange(listFacts('read', 'all', 3)), 'read all is invalid');
    t.equal(judgeIndexOutOfRange(listFacts('read', 'last', 3)), null);
    t.ok(judgeIndexOutOfRange(listFacts('read', 'last', 0)), 'last of empty');
    t.end();
});

test('C2 judge: an index that is not an integer', (t) => {
    const facts = (index, kind = 'list', operation = 'read') =>
        kind === 'list' ? { kind, operation, index, length: 3, name: 'A' } : { kind, operation, index, length: 3 };
    t.equal(judgeIndexNotInteger(facts(1)), null, 'an integer');
    t.equal(judgeIndexNotInteger(facts('2')), null, 'an integer as text');
    t.equal(judgeIndexNotInteger(facts(' 3 ')), null, 'an integer as text with spaces');
    t.equal(judgeIndexNotInteger(facts(9)), null, 'out of range is C1, not C2');
    t.equal(judgeIndexNotInteger(facts(-1)), null, 'a negative integer is C1, not C2');
    t.same(judgeIndexNotInteger(facts(2.5)), { kind: 'list', operation: 'read', index: 2.5, used: 2, name: 'A' });
    t.same(judgeIndexNotInteger(facts('1.5', 'string')), {
        kind: 'string',
        operation: 'read',
        index: '1.5',
        used: 1,
    });
    t.same(judgeIndexNotInteger(facts(-0.5, 'list', 'replace')), {
        kind: 'list',
        operation: 'replace',
        index: -0.5,
        used: -1,
        name: 'A',
    });
    t.same(judgeIndexNotInteger(facts('x')), { kind: 'list', operation: 'read', index: 'x', used: 0, name: 'A' });
    t.ok(judgeIndexNotInteger(facts('')), 'an empty text');
    t.ok(judgeIndexNotInteger(facts('x', 'string')), 'a text on a string');
    t.end();
});

test('C2 judge: the special list indexes are not C2', (t) => {
    for (const index of ['all', 'last', 'random', 'any']) {
        t.equal(judgeIndexNotInteger({ kind: 'list', operation: 'delete', index, length: 3 }), null, index);
    }
    t.ok(judgeIndexNotInteger({ kind: 'string', operation: 'read', index: 'last', length: 3 }), 'not on a string');
    t.end();
});

test('C8 judge: the most items an array can have', (t) => {
    const facts = (operation, length, index = 1) => ({ operation, index, length, name: 'A' });
    t.equal(LIST_ITEM_LIMIT, 200000);
    t.equal(judgeListLimit(facts('add', 0)), null);
    t.equal(judgeListLimit(facts('add', LIST_ITEM_LIMIT - 1)), null, 'the last item can be added');
    t.same(judgeListLimit(facts('add', LIST_ITEM_LIMIT)), {
        operation: 'add',
        length: LIST_ITEM_LIMIT,
        limit: LIST_ITEM_LIMIT,
        name: 'A',
    });
    t.equal(judgeListLimit(facts('insert', LIST_ITEM_LIMIT - 1, 1)), null);
    t.same(judgeListLimit(facts('insert', LIST_ITEM_LIMIT, 1)), {
        operation: 'insert',
        dropped: 'last',
        index: 1,
        length: LIST_ITEM_LIMIT,
        limit: LIST_ITEM_LIMIT,
        name: 'A',
    });
    t.equal(
        judgeListLimit(facts('insert', LIST_ITEM_LIMIT, LIST_ITEM_LIMIT + 1)).dropped,
        'item',
        'inserting one past the end at the limit adds nothing',
    );
    t.equal(judgeListLimit(facts('insert', LIST_ITEM_LIMIT, 0)), null, 'out of range is C1, not C8');
    t.equal(judgeListLimit(facts('insert', LIST_ITEM_LIMIT, 'x')), null, 'out of range is C1, not C8');
    t.end();
});

test('check table: every row has id, message, opcodes and a judge', (t) => {
    const ids = new Set();
    for (const check of CHECKS) {
        t.type(check.id, 'string');
        t.notOk(ids.has(check.id), `${check.id} is unique`);
        ids.add(check.id);
        t.type(check.message, 'string');
        t.type(check.judge, 'function');
        for (const opcode of Object.keys(check.opcodes)) {
            t.type(check.opcodes[opcode], 'function', `${check.id} ${opcode}`);
        }
    }
    const c1 = CHECKS.find((c) => c.id === 'C1');
    t.same(Object.keys(c1.opcodes).sort(), WATCHED.slice().sort(), 'C1 watches the 5 blocks');
    const c2 = CHECKS.find((c) => c.id === 'C2');
    t.same(Object.keys(c2.opcodes).sort(), WATCHED.slice().sort(), 'C2 watches the same blocks as C1');
    const c8 = CHECKS.find((c) => c.id === 'C8');
    t.same(Object.keys(c8.opcodes).sort(), ['data_addtolist', 'data_insertatlist'], 'C8 watches add and insert');
    t.end();
});

test('disabled: the primitives are the originals', (t) => {
    const runtime = new Runtime();
    const originals = WATCHED.map((op) => runtime._primitives[op]);
    const checks = RuntimeChecks.of(runtime);
    t.equal(RuntimeChecks.of(runtime), checks, 'one instance per runtime');
    t.equal(checks.enabled, false);

    checks.enable();
    t.equal(checks.enabled, true);
    WATCHED.forEach((op, i) => t.not(runtime._primitives[op], originals[i], `${op} is wrapped`));

    checks.disable();
    t.equal(checks.enabled, false);
    WATCHED.forEach((op, i) => t.equal(runtime._primitives[op], originals[i], `${op} is restored`));

    checks.setEnabled(true);
    checks.setEnabled(true);
    checks.setEnabled(false);
    WATCHED.forEach((op, i) => t.equal(runtime._primitives[op], originals[i], `${op} is restored again`));
    t.end();
});

test('disable keeps a primitive that someone else replaced later', (t) => {
    const runtime = new Runtime();
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const other = () => 'other';
    runtime._primitives.operator_letter_of = other;
    checks.disable();
    t.equal(runtime._primitives.operator_letter_of, other);
    t.end();
});

test('enabled: wrapped blocks keep the result and report violations', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const list = { id: 'list-a', name: 'A', value: ['x', 'y', 'z'] };
    const util = {
        target: { id: 'sprite', lookupOrCreateList: () => list },
        thread: { peekStack: () => 'stack-block', blockContainer: null },
    };
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const p = runtime._primitives;

    t.equal(p.operator_letter_of({ STRING: 'abc', LETTER: 3 }, util), 'c');
    t.equal(p.operator_letter_of({ STRING: 'abc', LETTER: 0 }, util), '');
    t.equal(p.data_itemoflist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 2 }, util), 'y');
    t.equal(p.data_itemoflist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 4 }, util), '');
    p.data_replaceitemoflist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 9, ITEM: 'q' }, util);
    p.data_insertatlist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 4, ITEM: 'w' }, util);
    p.data_deleteoflist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 1 }, util);
    p.data_deleteoflist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 4 }, util);
    t.same(list.value, ['y', 'z', 'w'], 'the blocks did what they always do');

    t.same(
        events.map((e) => [e.checkId, e.opcode, e.values.operation, e.values.index, e.values.length]),
        [
            ['C1', 'operator_letter_of', 'read', 0, 3],
            ['C1', 'data_itemoflist', 'read', 4, 3],
            ['C1', 'data_replaceitemoflist', 'replace', 9, 3],
            ['C1', 'data_deleteoflist', 'delete', 4, 3],
        ],
    );
    t.equal(events[0].message, 'indexOutOfRange');
    t.equal(events[0].blockId, 'stack-block', 'falls back to the stack block id');
    t.equal(events[0].targetId, 'sprite');
    t.equal(events[1].values.name, 'A');
    t.end();
});

test('enabled: C2 and C8 are reported and the blocks keep their results', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const full = { id: 'list-b', name: 'B', value: new Array(LIST_ITEM_LIMIT).fill(0) };
    const list = { id: 'list-a', name: 'A', value: ['x', 'y', 'z'] };
    const util = {
        target: { id: 'sprite', lookupOrCreateList: (id) => (id === 'list-b' ? full : list) },
        thread: { peekStack: () => 'stack-block', blockContainer: null },
    };
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const p = runtime._primitives;

    t.equal(p.data_itemoflist({ LIST: { id: 'list-a', name: 'A' }, INDEX: 2.5 }, util), 'y');
    t.equal(p.operator_letter_of({ STRING: 'abc', LETTER: 1.5 }, util), 'a');
    p.data_addtolist({ LIST: { id: 'list-b', name: 'B' }, ITEM: 1 }, util);
    p.data_insertatlist({ LIST: { id: 'list-b', name: 'B' }, INDEX: 1, ITEM: 1 }, util);
    t.equal(full.value.length, LIST_ITEM_LIMIT, 'the array did not grow');
    t.equal(full.value[0], 1, 'insert put the item and removed the last one');
    p.data_addtolist({ LIST: { id: 'list-a', name: 'A' }, ITEM: 'w' }, util);
    t.same(list.value, ['x', 'y', 'z', 'w']);

    t.same(
        events.map((e) => [e.checkId, e.message, e.opcode, e.values.operation]),
        [
            ['C2', 'indexNotInteger', 'data_itemoflist', 'read'],
            ['C2', 'indexNotInteger', 'operator_letter_of', 'read'],
            ['C8', 'listLimit', 'data_addtolist', 'add'],
            ['C8', 'listLimit', 'data_insertatlist', 'insert'],
        ],
    );
    t.equal(events[2].values.name, 'B');
    checks.disable();
    t.end();
});

test('a check that throws does not stop the block', (t) => {
    const runtime = new Runtime();
    const broken = [
        {
            id: 'X',
            message: 'broken',
            opcodes: {
                operator_letter_of: () => {
                    throw new Error('facts');
                },
                operator_length: () => ({}),
            },
            judge: () => {
                throw new Error('judge');
            },
        },
    ];
    const checks = new RuntimeChecks(runtime, broken);
    checks.enable();
    t.equal(runtime._primitives.operator_letter_of({ STRING: 'abc', LETTER: 1 }, {}), 'a');
    t.equal(runtime._primitives.operator_length({ STRING: 'abc' }, {}), 3);
    checks.disable();
    t.end();
});

test('a violation listener that throws does not stop the block', (t) => {
    const runtime = new Runtime();
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, () => {
        throw new Error('listener');
    });
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    t.equal(runtime._primitives.operator_letter_of({ STRING: 'abc', LETTER: 9 }, {}), '');
    checks.disable();
    t.end();
});

const makeProject = () => ({
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: { varId: ['v', 0] },
            lists: { listId: ['A', ['a', 'b']] },
            broadcasts: {},
            blocks: {
                hat: {
                    opcode: 'event_whenflagclicked',
                    next: 'insert',
                    parent: null,
                    inputs: {},
                    fields: {},
                    shadow: false,
                    topLevel: true,
                    x: 0,
                    y: 0,
                },
                insert: {
                    opcode: 'data_insertatlist',
                    next: 'set',
                    parent: 'hat',
                    inputs: { ITEM: [1, [10, 'q']], INDEX: [1, [7, '9']] },
                    fields: { LIST: ['A', 'listId'] },
                    shadow: false,
                    topLevel: false,
                },
                set: {
                    opcode: 'data_setvariableto',
                    next: null,
                    parent: 'insert',
                    inputs: { VALUE: [3, 'item', [10, '']] },
                    fields: { VARIABLE: ['v', 'varId'] },
                    shadow: false,
                    topLevel: false,
                },
                item: {
                    opcode: 'data_itemoflist',
                    next: null,
                    parent: 'set',
                    inputs: { INDEX: [1, [7, '0']] },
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

const runProject = async (enable) => {
    const vm = new VirtualMachine();
    // Skip the project validator (it wants costumes) and install the targets directly.
    const { targets, extensions } = await sb3.deserialize(makeProject(), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    // _step() runs nothing until the step time is set (vm.start() sets it).
    vm.runtime.currentStepTime = 1000 / 30;
    const events = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    // Run once before enabling so that the execute caches are already filled.
    vm.greenFlag();
    for (let i = 0; i < 3; i++) vm.runtime._step();
    RuntimeChecks.of(vm.runtime).setEnabled(enable);
    vm.greenFlag();
    for (let i = 0; i < 3; i++) vm.runtime._step();
    return { vm, events };
};

test('in a project: violations carry the block ids, also of reporters', async (t) => {
    const { vm, events } = await runProject(true);
    t.same(
        events.map((e) => [e.checkId, e.opcode, e.blockId]),
        [
            ['C1', 'data_insertatlist', 'insert'],
            ['C1', 'data_itemoflist', 'item'],
        ],
    );
    t.equal(events[0].targetId, vm.runtime.getTargetForStage().id);
    t.same(vm.runtime.getTargetForStage().lookupVariableByNameAndType('A', 'list').value, ['a', 'b']);
    t.equal(vm.runtime.getTargetForStage().lookupVariableById('varId').value, '');
    vm.quit();
    t.end();
});

test('in a project: nothing is reported while the checks are off', async (t) => {
    const { vm, events } = await runProject(false);
    t.same(events, []);
    vm.quit();
    t.end();
});
