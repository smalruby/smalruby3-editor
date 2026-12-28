const test = require('tap').test;

const Runtime = require('../../src/engine/runtime');
const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');
const {
    CHECKS,
    LIST_ITEM_LIMIT,
    QUIET,
    isTextNotNumber,
    judgeDivisionByZero,
    judgeIndexNotInteger,
    judgeIndexOutOfRange,
    judgeListLimit,
    judgeRandomBelowOne,
    judgeSqrtOfNegative,
    judgeTextInCalculation,
    judgeTextToInteger,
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
            const spec = check.opcodes[opcode];
            // A facts function, or {before, after} when the judge needs the result too.
            t.type(typeof spec === 'function' ? spec : spec.before, 'function', `${check.id} ${opcode}`);
        }
    }
    const c1 = CHECKS.find((c) => c.id === 'C1');
    t.same(Object.keys(c1.opcodes).sort(), WATCHED.slice().sort(), 'C1 watches the 5 blocks');
    const c2 = CHECKS.find((c) => c.id === 'C2');
    t.same(Object.keys(c2.opcodes).sort(), WATCHED.slice().sort(), 'C2 watches the same blocks as C1');
    const c8 = CHECKS.find((c) => c.id === 'C8');
    t.same(Object.keys(c8.opcodes).sort(), ['data_addtolist', 'data_insertatlist'], 'C8 watches add and insert');
    const opcodesOf = (id) => Object.keys(CHECKS.find((c) => c.id === id).opcodes).sort();
    t.same(opcodesOf('C3'), ['operator_divide', 'operator_mod'], 'C3 watches / and the remainder');
    t.same(
        opcodesOf('C4'),
        ['operator_add', 'operator_divide', 'operator_mod', 'operator_multiply', 'operator_subtract'],
        'C4 watches the calculations',
    );
    t.same(opcodesOf('C5'), ['operator_mathop', 'smalrubyConsole_inputInteger'], 'C5 watches .to_i and the input');
    t.same(opcodesOf('C6'), ['operator_mathop'], 'C6 watches the math functions');
    t.same(opcodesOf('C7'), ['operator_random'], 'C7 watches the random block');
    t.same(opcodesOf('C9'), ['control_create_clone_of'], 'C9 watches create clone');
    t.same(
        opcodesOf('C10'),
        [
            'control_create_clone_of',
            'event_broadcast',
            'event_broadcastandwait',
            'looks_switchbackdropto',
            'looks_switchbackdroptoandwait',
            'looks_switchcostumeto',
            'motion_glideto',
            'motion_goto',
            'motion_pointtowards',
            'sensing_distanceto',
            'sensing_of',
            'sensing_touchingobject',
            'sound_play',
            'sound_playuntildone',
        ],
        'C10 watches the blocks that name something',
    );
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

test('setMute: a violation is not reported while its owner mutes it', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push([e.checkId, e.values.name]));
    const lists = { a: { name: 'A', value: ['x'] }, b: { name: 'B', value: ['x'] } };
    const util = { target: { id: 'sprite', lookupOrCreateList: (id) => lists[id] }, thread: null };
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const readBoth = () => {
        events.length = 0;
        for (const id of ['a', 'b']) {
            const result = runtime._primitives.data_itemoflist({ LIST: { id, name: id }, INDEX: 2 }, util);
            t.equal(result, '', 'the block keeps its result');
        }
        return events.slice();
    };
    const both = [
        ['C1', 'A'],
        ['C1', 'B'],
    ];

    t.same(readBoth(), both);
    checks.setMute('game', (checkId, items) => checkId === 'C1' && items === lists.a.value);
    t.same(readBoth(), [['C1', 'B']], 'only the list of the owner is muted');
    checks.setMute('game', () => {
        throw new Error('mute');
    });
    t.same(readBoth(), both, 'a mute that throws mutes nothing');
    checks.setMute('game', null);
    t.same(readBoth(), both, 'the mute is taken away');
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

const runProject = async (enable, stopWhen = null) => {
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
    RuntimeChecks.of(vm.runtime).setStopOnViolation(stopWhen);
    // A mark to see whether the block that sets the variable runs.
    vm.runtime.getTargetForStage().lookupVariableById('varId').value = 'kept';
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

test('stop on violation: the first violation stops every script, and the run can start again', async (t) => {
    const { vm, events } = await runProject(true, (event) => event.checkId === 'C1');
    t.same(
        events.map((e) => [e.checkId, e.opcode, e.blockId, e.stopped]),
        [['C1', 'data_insertatlist', 'insert', true]],
        'only the violation that stopped is told',
    );
    t.equal(vm.runtime.threads.length, 0, 'no script is left running');
    t.equal(vm.runtime.getTargetForStage().lookupVariableById('varId').value, 'kept', 'the next block did not run');

    // Running again stops at the same place again.
    vm.greenFlag();
    for (let i = 0; i < 3; i++) vm.runtime._step();
    t.same(
        events.map((e) => e.stopped),
        [true, true],
    );
    vm.quit();
    t.end();
});

test('stop on violation: a violation the predicate does not take goes on as a warning', async (t) => {
    const { vm, events } = await runProject(true, (event) => event.opcode === 'data_itemoflist');
    t.same(
        events.map((e) => [e.opcode, e.stopped]),
        [
            ['data_insertatlist', false],
            ['data_itemoflist', true],
        ],
    );
    t.equal(
        vm.runtime.getTargetForStage().lookupVariableById('varId').value,
        'kept',
        'the block it is in did not run',
    );
    vm.quit();
    t.end();
});

test('stop on violation: off, and turned off by disable', (t) => {
    const runtime = new Runtime();
    const checks = new RuntimeChecks(runtime);
    t.equal(checks.stopOnViolation, null, 'off at first');
    const predicate = () => true;
    checks.setStopOnViolation(predicate);
    t.equal(checks.stopOnViolation, predicate);
    checks.enable();
    checks.disable();
    t.equal(checks.stopOnViolation, null, 'disable turns it off');
    t.end();
});

test('stop on violation: a predicate that throws does not stop', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    let stopped = 0;
    runtime.stopAll = () => {
        stopped += 1;
    };
    const util = { target: { id: 'sprite' }, thread: { peekStack: () => 'b', blockContainer: null } };
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    checks.setStopOnViolation(() => {
        throw new Error('broken');
    });
    t.equal(runtime._primitives.operator_divide({ NUM1: 7, NUM2: 0 }, util), Infinity);
    t.equal(events[0].stopped, false);
    t.equal(stopped, 0);

    checks.setStopOnViolation(() => true);
    const result = runtime._primitives.operator_divide({ NUM1: 7, NUM2: 0 }, util);
    t.ok(result && typeof result.then === 'function', 'the block waits for ever: the script goes no further');
    t.equal(events[1].stopped, true);
    t.equal(stopped, 1, 'every script is stopped');
    t.end();
});

test('isTextNotNumber: the texts the blocks read as 0', (t) => {
    for (const value of ['abc', '12abc', '', '  ', '１２', '3,000']) t.ok(isTextNotNumber(value), `"${value}"`);
    for (const value of [0, 1.5, -3, '12', ' 1.5 ', '-7', true, false]) t.notOk(isTextNotNumber(value), `${value}`);
    t.end();
});

test('C3 judge: dividing by 0', (t) => {
    const facts = (operation, left, right) => ({ operation, left, right });
    t.equal(judgeDivisionByZero(facts('divide', 7, 2), 3.5), null);
    t.equal(judgeDivisionByZero(facts('mod', 7, '2'), 1), null);
    t.same(judgeDivisionByZero(facts('divide', 7, 0), Infinity), {
        operation: 'divide',
        left: 7,
        right: 0,
        result: 'Infinity',
    });
    t.same(judgeDivisionByZero(facts('divide', -7, '0'), -Infinity).result, '-Infinity');
    t.same(judgeDivisionByZero(facts('divide', 0, 0), NaN).result, 'NaN');
    t.same(judgeDivisionByZero(facts('mod', 7, 0), NaN), { operation: 'mod', left: 7, right: 0, result: 'NaN' });
    t.ok(judgeDivisionByZero(facts('divide', 1, 'abc'), Infinity), 'a text read as 0 divides by 0 too');
    t.end();
});

// The block reads NaN as 0, but NaN is not 0, and `7.5 / Float::NAN` of Ruby does not stop (#4708).
test('C3 judge: dividing by NaN is not dividing by 0', (t) => {
    for (const operation of ['divide', 'mod']) {
        for (const left of [7, 7.5, '7', 'abc', Infinity, NaN]) {
            t.equal(judgeDivisionByZero({ operation, left, right: NaN }, NaN), null, `${left} ${operation} NaN`);
        }
        for (const right of [0, -0, '0', '0.0', '', 'abc', false]) {
            t.ok(judgeDivisionByZero({ operation, left: 7, right }, NaN), `7 ${operation} ${JSON.stringify(right)}`);
        }
        t.ok(judgeDivisionByZero({ operation, left: NaN, right: 0 }, NaN), 'NaN divided by 0 is');
    }
    t.end();
});

test('C4 judge: a text that is not a number in a calculation', (t) => {
    const facts = (left, right, operation = 'subtract') => ({ operation, left, right });
    t.equal(judgeTextInCalculation(facts(5, 1), 4), null);
    t.equal(judgeTextInCalculation(facts('5', ' 1 '), 4), null, 'texts of numbers');
    t.same(judgeTextInCalculation(facts('abc', 1), -1), {
        operation: 'subtract',
        left: 'abc',
        right: 1,
        notNumber: ['left'],
        result: '-1',
    });
    t.same(judgeTextInCalculation(facts(1, '', 'add'), 1).notNumber, ['right'], 'an empty text');
    t.same(judgeTextInCalculation(facts('x', 'y', 'multiply'), 0).notNumber, ['left', 'right']);
    t.end();
});

test('C5 judge: a text that is not a number made an integer', (t) => {
    t.equal(judgeTextToInteger({ source: 'to_i', value: '12' }, 12), null);
    t.equal(judgeTextToInteger({ source: 'to_i', value: 3.7 }, 3), null);
    t.same(judgeTextToInteger({ source: 'to_i', value: 'abc' }, 0), { source: 'to_i', value: 'abc', result: '0' });
    t.same(judgeTextToInteger({ source: 'to_i', value: '12abc' }, 0).value, '12abc', 'Ruby reads 12, the block 0');
    t.same(judgeTextToInteger({ source: 'floor', value: 'x' }, 0).source, 'floor');
    t.equal(judgeTextToInteger({ source: 'input', value: '12abc', hasDigits: true }, 12), null);
    t.same(judgeTextToInteger({ source: 'input', value: 'abc', hasDigits: false }, 0), {
        source: 'input',
        value: 'abc',
        result: '0',
    });
    t.end();
});

test('C6 judge: the square root of a negative number', (t) => {
    t.equal(judgeSqrtOfNegative({ operator: 'sqrt', value: 9 }), null);
    t.equal(judgeSqrtOfNegative({ operator: 'sqrt', value: 0 }), null);
    t.equal(judgeSqrtOfNegative({ operator: 'abs', value: -4 }), null, 'only the square root');
    t.same(judgeSqrtOfNegative({ operator: 'sqrt', value: '-4' }), { value: -4, result: 'NaN' });
    t.end();
});

test('C7 judge: the n of 乱数(n) below 1', (t) => {
    t.equal(judgeRandomBelowOne({ fromRandN: true, to: 9 }), null, '乱数(10)');
    t.equal(judgeRandomBelowOne({ fromRandN: true, to: 0 }), null, '乱数(1)');
    t.same(judgeRandomBelowOne({ fromRandN: true, to: -1 }), { n: 0, to: -1 }, '乱数(0)');
    t.same(judgeRandomBelowOne({ fromRandN: true, to: '-6' }), { n: -5, to: -6 }, '乱数(-5)');
    t.same(judgeRandomBelowOne({ fromRandN: true, to: 0.3 - 1 }), { n: 0.3, to: 0.3 - 1 }, '乱数(0.3): n is tidied');
    t.equal(judgeRandomBelowOne({ fromRandN: false, to: -1 }), null, 'a block not made from 乱数(n)');
    // n of 1 or more that is not an integer: the block picks a decimal from 0 to n - 1, Ruby an integer (#4131).
    t.same(judgeRandomBelowOne({ fromRandN: true, to: 0.5 }), { n: 1.5, to: 0.5 }, '乱数(1.5)');
    t.same(judgeRandomBelowOne({ fromRandN: true, to: '1.5' }), { n: 2.5, to: 1.5 }, '乱数(2.5)');
    t.same(judgeRandomBelowOne({ fromRandN: true, to: 1.2 - 1 }), { n: 1.2, to: 1.2 - 1 }, '乱数(1.2): n is tidied');
    t.equal(judgeRandomBelowOne({ fromRandN: true, to: 10.0 - 1 }), null, '乱数(10.0) picks 0 to 9 as Ruby does');
    t.equal(judgeRandomBelowOne({ fromRandN: true, to: Infinity }), null, 'Infinity is not a decimal n');
    t.same(judgeRandomBelowOne({ fromRandN: true, to: -Infinity }), { n: -Infinity, to: -Infinity }, '-Infinity');
    t.end();
});

// A util whose current block is `blockId` (a reporter found by its argument object). `inputs`
// puts a block of the opcode in an input, such as the "(n) - (1)" of `rand(n)` in TO.
const utilWithBlock = (args, blockId, commentText, inputs = {}) => {
    const blocks = { [blockId]: { id: blockId, comment: commentText ? 'c1' : null, inputs: {} } };
    for (const [name, opcode] of Object.entries(inputs)) {
        blocks[`${blockId}-${name}`] = { id: `${blockId}-${name}`, opcode };
        blocks[blockId].inputs[name] = { name, block: `${blockId}-${name}`, shadow: `${blockId}-${name}-shadow` };
    }
    return {
        target: {
            id: 'sprite',
            blocks: { getBlock: (id) => blocks[id] },
            comments: commentText ? { c1: { text: commentText } } : {},
        },
        thread: {
            peekStack: () => 'stack-block',
            blockContainer: {
                _cache: { _executeCached: { 'stack-block': { _ops: [{ id: blockId, _argValues: args }] } } },
            },
        },
    };
};

test('enabled: C3 to C7 are reported and the blocks keep their results', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const p = runtime._primitives;
    const call = (opcode, args, comment, inputs) =>
        p[opcode](args, utilWithBlock(args, `${opcode}-block`, comment, inputs));

    t.equal(call('operator_divide', { NUM1: 7, NUM2: 0 }), Infinity);
    t.ok(Number.isNaN(call('operator_mod', { NUM1: 7, NUM2: 0 })));
    t.equal(call('operator_subtract', { NUM1: 'abc', NUM2: 1 }), -1);
    t.equal(call('operator_add', { NUM1: 2, NUM2: 3 }), 5, 'no warning');
    t.equal(call('operator_mathop', { OPERATOR: 'floor', NUM: 'abc' }, 'note\n@ruby:method:to_i'), 0);
    t.equal(call('operator_mathop', { OPERATOR: 'floor', NUM: 'abc' }), 0);
    t.ok(Number.isNaN(call('operator_mathop', { OPERATOR: 'sqrt', NUM: -4 })));
    const picked = call('operator_random', { FROM: 0, TO: -1 }, '@ruby:rand:n', { TO: 'operator_subtract' });
    t.ok(picked === 0 || picked === -1, 'the block picks as it always does');
    call('operator_random', { FROM: 0, TO: -1 });
    // The student typed 2.5 or -1 in "0 to 9" of `rand(10)`: the Ruby is `rand(0..2.5)`, not rand(n) (#4131).
    call('operator_random', { FROM: 0, TO: 2.5 }, '@ruby:rand:n');
    call('operator_random', { FROM: 0, TO: -1 }, '@ruby:rand:n');
    // The "(n) - (1)" was changed to another block: the Ruby is a range as well.
    call('operator_random', { FROM: 0, TO: 2.5 }, '@ruby:rand:n', { TO: 'operator_add' });

    t.same(
        events.map((e) => [e.checkId, e.message, e.opcode, e.blockId]),
        [
            ['C3', 'divisionByZero', 'operator_divide', 'operator_divide-block'],
            ['C3', 'divisionByZero', 'operator_mod', 'operator_mod-block'],
            ['C4', 'textInCalculation', 'operator_subtract', 'operator_subtract-block'],
            ['C5', 'textToInteger', 'operator_mathop', 'operator_mathop-block'],
            ['C5', 'textToInteger', 'operator_mathop', 'operator_mathop-block'],
            ['C6', 'sqrtOfNegative', 'operator_mathop', 'operator_mathop-block'],
            ['C7', 'randomBelowOne', 'operator_random', 'operator_random-block'],
        ],
    );
    t.same(
        events.slice(3, 5).map((e) => e.values.source),
        ['to_i', 'floor'],
        'the marker tells 整数(x) from 切り捨て(x)',
    );
    t.same(events[6].values, { n: 0, to: -1 });
    checks.disable();
    t.end();
});

test('enabled: the marker is found for a clone and next to another marker (#4724)', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const args = { OPERATOR: 'floor', NUM: 'abc' };
    const util = utilWithBlock(args, 'floor-block', '@ruby:method:to_i,@ruby:return:foo');
    runtime._primitives.operator_mathop(args, util);
    // A clone shares the blocks of its sprite, but has no comments of its own.
    const original = Object.assign({ isOriginal: true }, util.target);
    util.target = { id: 'clone', blocks: original.blocks, comments: {}, isOriginal: false };
    util.target.sprite = { clones: [original, util.target] };
    runtime._primitives.operator_mathop(args, util);

    t.same(
        events.map((e) => [e.checkId, e.targetId, e.values.source]),
        [
            ['C5', 'sprite', 'to_i'],
            ['C5', 'clone', 'to_i'],
        ],
    );
    checks.disable();
    t.end();
});

test('enabled: C5 reads the answer of 【整数を入力】 after it is typed in', async (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    let answer = '';
    let typeIn = null;
    runtime._primitives.sensing_answer = () => answer;
    // Like the console extension: wait for the answer, then read it as an integer.
    runtime._primitives.smalrubyConsole_inputInteger = () =>
        new Promise((resolve) => {
            typeIn = (text) => {
                answer = text;
                resolve(text === 'abc' ? 0 : 12);
            };
        });
    const checks = new RuntimeChecks(runtime);
    checks.enable();

    const args = {};
    const util = utilWithBlock(args, 'input-block');
    const pending = runtime._primitives.smalrubyConsole_inputInteger(args, util);
    // While it waits, the shared block utility moves on to other blocks.
    util.target = { id: 'other-sprite' };
    util.thread = { peekStack: () => 'other-block', blockContainer: null };
    typeIn('abc');
    t.equal(await pending, 0, 'the block gives what it always does');

    const typed12 = runtime._primitives.smalrubyConsole_inputInteger(args, utilWithBlock(args, 'input-block'));
    typeIn('12abc');
    t.equal(await typed12, 12);

    t.same(
        events.map((e) => [e.checkId, e.blockId, e.targetId, e.values]),
        [['C5', 'input-block', 'sprite', { source: 'input', value: 'abc', result: '0' }]],
        'the warning is on the input block, not the block running when the answer came',
    );
    checks.disable();
    t.end();
});

// The values a block can get: numbers, texts of numbers, other texts, the special list indexes.
const SAMPLE_VALUES = [
    0,
    1,
    2,
    3,
    4,
    -1,
    1.5,
    -4,
    200000,
    200001,
    NaN,
    Infinity,
    true,
    false,
    '0',
    '1',
    '3',
    '4',
    ' 2 ',
    '1.5',
    '-1',
    '1e0',
    '0x2',
    '',
    ' ',
    'abc',
    '12abc',
    '１２',
    'all',
    'last',
    'random',
    'any',
    'floor',
    'sqrt',
    'abs',
];

const RAND_N_MARKER = '@ruby:rand:n';
const TO_I_MARKER = '@ruby:method:to_i';

const listUtil = (length) => {
    const list = { name: 'A', value: new Array(length).fill('x') };
    return { target: { lookupOrCreateList: () => list }, thread: null };
};

/**
 * Whether any check of the table would report the block with these arguments.
 * @param {string} opcode - The block.
 * @param {object} args - Its arguments.
 * @param {object} util - The block utility.
 * @returns {boolean} True when a check reports it.
 */
const anyViolation = (opcode, args, util) => {
    for (const check of CHECKS) {
        const spec = check.opcodes[opcode];
        if (!spec) continue;
        const facts = typeof spec === 'function' ? spec(args, util) : spec.before(args, util);
        if (check.judge(facts, 0)) return true;
    }
    return false;
};

test('QUIET: the short cut never skips a violation', (t) => {
    const utils = [listUtil(0), listUtil(3), listUtil(LIST_ITEM_LIMIT - 1), listUtil(LIST_ITEM_LIMIT)];
    const argsOf = {
        operator_add: (a, b) => ({ NUM1: a, NUM2: b }),
        operator_subtract: (a, b) => ({ NUM1: a, NUM2: b }),
        operator_multiply: (a, b) => ({ NUM1: a, NUM2: b }),
        operator_divide: (a, b) => ({ NUM1: a, NUM2: b }),
        operator_mod: (a, b) => ({ NUM1: a, NUM2: b }),
        operator_mathop: (a, b) => ({ OPERATOR: a, NUM: b }),
        operator_random: (a, b) => ({ FROM: a, TO: b }),
        operator_letter_of: (a, b) => ({ LETTER: a, STRING: b }),
        data_itemoflist: (a) => ({ INDEX: a, LIST: { id: 'l', name: 'A' } }),
        data_replaceitemoflist: (a, b) => ({ INDEX: a, ITEM: b, LIST: { id: 'l', name: 'A' } }),
        data_deleteoflist: (a) => ({ INDEX: a, LIST: { id: 'l', name: 'A' } }),
        data_insertatlist: (a, b) => ({ INDEX: a, ITEM: b, LIST: { id: 'l', name: 'A' } }),
        data_addtolist: (a) => ({ ITEM: a, LIST: { id: 'l', name: 'A' } }),
    };
    // The short cuts of C9 and C10 are tried in their own test (below).
    const nameOpcodes = CHECKS.filter((c) => c.id === 'C9' || c.id === 'C10').flatMap((c) => Object.keys(c.opcodes));
    t.same(
        Object.keys(QUIET)
            .filter((opcode) => !nameOpcodes.includes(opcode))
            .sort(),
        Object.keys(argsOf).sort(),
        'every short cut is tried',
    );
    let quiet = 0;
    const skipped = [];
    for (const opcode of Object.keys(argsOf)) {
        for (const a of SAMPLE_VALUES) {
            for (const b of SAMPLE_VALUES) {
                // The blocks of a calculation carry the markers of 乱数(n) and 整数(x), so C7 and C5 can report them.
                const utilsOf = opcode.startsWith('data_')
                    ? () => utils
                    : (args) => [
                          utilWithBlock(args, 'b', `${RAND_N_MARKER}\n${TO_I_MARKER}`, { TO: 'operator_subtract' }),
                      ];
                const args = argsOf[opcode](a, b);
                for (const util of utilsOf(args)) {
                    if (!QUIET[opcode](args, util)) continue;
                    quiet += 1;
                    if (anyViolation(opcode, args, util)) skipped.push([opcode, a, b]);
                }
            }
        }
    }
    t.same(skipped.slice(0, 5), [], 'no violation is skipped');
    t.ok(quiet > 0, 'the short cut is taken');
    t.end();
});

test('QUIET: the checks on the blocks with a short cut are the ones it was written for', (t) => {
    // A new check on one of these blocks must make its short cut say false for what it reports:
    // update QUIET (and the values above) first, then this list.
    const watching = {};
    for (const opcode of Object.keys(QUIET)) {
        watching[opcode] = CHECKS.filter((check) => check.opcodes[opcode]).map((check) => check.id);
    }
    t.same(watching, {
        looks_switchcostumeto: ['C10'],
        looks_switchbackdropto: ['C10'],
        looks_switchbackdroptoandwait: ['C10'],
        sound_play: ['C10'],
        sound_playuntildone: ['C10'],
        event_broadcast: ['C10'],
        event_broadcastandwait: ['C10'],
        control_create_clone_of: ['C9', 'C10'],
        motion_goto: ['C10'],
        motion_glideto: ['C10'],
        motion_pointtowards: ['C10'],
        sensing_touchingobject: ['C10'],
        sensing_distanceto: ['C10'],
        sensing_of: ['C10'],
        operator_add: ['C4'],
        operator_subtract: ['C4'],
        operator_multiply: ['C4'],
        operator_divide: ['C3', 'C4'],
        operator_mod: ['C3', 'C4'],
        operator_mathop: ['C5', 'C6'],
        operator_random: ['C7'],
        operator_letter_of: ['C1', 'C2'],
        data_itemoflist: ['C1', 'C2'],
        data_replaceitemoflist: ['C1', 'C2'],
        data_deleteoflist: ['C1', 'C2'],
        data_insertatlist: ['C1', 'C2', 'C8'],
        data_addtolist: ['C8'],
    });
    t.end();
});

test('QUIET: the usual values take the short cut', (t) => {
    const util = listUtil(3);
    const list = { id: 'l', name: 'A' };
    t.ok(QUIET.operator_add({ NUM1: 1, NUM2: '2' }, util));
    t.ok(QUIET.operator_divide({ NUM1: 1, NUM2: 2 }, util));
    t.notOk(QUIET.operator_divide({ NUM1: 1, NUM2: '0' }, util));
    t.notOk(QUIET.operator_subtract({ NUM1: 'abc', NUM2: 1 }, util));
    t.ok(QUIET.operator_mathop({ OPERATOR: 'abs', NUM: 'abc' }, util));
    t.ok(QUIET.operator_mathop({ OPERATOR: 'floor', NUM: '4.5' }, util));
    t.notOk(QUIET.operator_mathop({ OPERATOR: 'sqrt', NUM: -4 }, util));
    t.ok(QUIET.operator_random({ FROM: 1, TO: 10 }, util));
    t.notOk(QUIET.operator_random({ FROM: 0, TO: -1 }, util));
    t.notOk(QUIET.operator_random({ FROM: 0, TO: 0.5 }, util), 'rand(1.5) takes the long way');
    t.ok(QUIET.operator_random({ FROM: 1, TO: 1.5 }, util), 'not from 0: not rand(n)');
    t.ok(QUIET.operator_random({ FROM: 0, TO: Infinity }, util), 'Infinity is not a decimal n');
    t.ok(QUIET.operator_letter_of({ LETTER: '3', STRING: 'abc' }, util));
    t.notOk(QUIET.operator_letter_of({ LETTER: 4, STRING: 'abc' }, util));
    t.ok(QUIET.data_itemoflist({ INDEX: 3, LIST: list }, util));
    t.notOk(QUIET.data_itemoflist({ INDEX: 'last', LIST: list }, util), 'a special index takes the long way');
    t.ok(QUIET.data_insertatlist({ INDEX: 4, LIST: list }, util));
    t.ok(QUIET.data_addtolist({ ITEM: 1, LIST: list }, util));
    t.notOk(QUIET.data_addtolist({ ITEM: 1, LIST: list }, listUtil(LIST_ITEM_LIMIT)));
    t.end();
});

test('QUIET: a block that takes the short cut keeps its result, the others are still reported', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e.checkId));
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    t.equal(runtime._primitives.operator_add({ NUM1: 1, NUM2: '2' }, {}), 3);
    t.equal(runtime._primitives.operator_divide({ NUM1: 1, NUM2: 0 }, {}), Infinity);
    t.same(events, ['C3']);
    checks.disable();
    t.end();
});

test('QUIET: a custom table does not use the short cuts of the default table', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e.checkId));
    const always = [{ id: 'X', message: 'x', opcodes: { operator_add: () => ({}) }, judge: () => ({}) }];
    const checks = new RuntimeChecks(runtime, always);
    checks.enable();
    runtime._primitives.operator_add({ NUM1: 1, NUM2: 2 }, {});
    t.same(events, ['X']);
    checks.disable();
    t.end();
});

// C9 and C10: the clone limit, and a name that nothing has.

const MAX_CLONES = Runtime.MAX_CLONES;

/**
 * A block utility for the checks of C9 and C10: a sprite `Cat` with the costume `c1` and the
 * sound `meow`, the stage with the backdrop `b1`, the message `go` received by `Cat`, and
 * the message `nobody` that no script receives.
 * @param {object} [options] - The options.
 * @param {number} [options.clones] - How many clones there are.
 * @param {Array<string>} [options.sounds] - The names of the sounds of the sprite.
 * @param {boolean} [options.isStage] - Whether the block runs on the stage.
 * @returns {object} The block utility.
 */
const nameUtil = ({ clones = 0, sounds = ['meow'], isStage = false } = {}) => {
    const costumes = (names) => (name) => names.indexOf(name);
    const messages = { go: { id: 'm-go', name: 'go' }, nobody: { id: 'm-nobody', name: 'nobody' } };
    const stage = {
        isStage: true,
        sprite: { name: 'Stage', sounds: [] },
        getCostumeIndexByName: costumes(['b1']),
        lookupBroadcastMsg: (id, name) =>
            Object.values(messages).find((m) => m.id === id || (!id && m.name.toLowerCase() === name.toLowerCase())),
    };
    const cat = { id: 'cat', isStage, sprite: { name: 'Cat', sounds: sounds.map((name) => ({ name })) } };
    cat.getCostumeIndexByName = costumes(['c1']);
    const runtime = {
        constructor: Runtime,
        clonesAvailable: () => clones < MAX_CLONES,
        getSpriteTargetByName: (name) => (name === 'Cat' ? cat : undefined),
        getTargetForStage: () => stage,
        allScriptsByOpcodeDo: (opcode, f) => {
            if (opcode === 'event_whenbroadcastreceived') {
                f({ blockId: 'hat', fieldsOfInputs: { BROADCAST_OPTION: { value: 'GO' } } }, cat);
            }
        },
    };
    return { target: isStage ? stage : cat, runtime, thread: null, stackFrame: {} };
};

/**
 * The violation one check of the table finds in a block.
 * @param {string} id - The check.
 * @param {string} opcode - The block.
 * @param {object} args - Its arguments.
 * @param {object} util - The block utility.
 * @param {*} [result] - What the block gave.
 * @returns {?object} The violation, or null.
 */
const violationOf = (id, opcode, args, util, result) => {
    const check = CHECKS.find((c) => c.id === id);
    const facts = check.opcodes[opcode](args, util);
    return check.judge(facts, result);
};

test('C9: making a clone when there are already the most clones', (t) => {
    const args = (option) => ({ CLONE_OPTION: option });
    t.equal(violationOf('C9', 'control_create_clone_of', args('_myself_'), nameUtil()), null, 'one more fits');
    t.same(violationOf('C9', 'control_create_clone_of', args('_myself_'), nameUtil({ clones: MAX_CLONES })), {
        name: '_myself_',
        limit: MAX_CLONES,
    });
    t.same(violationOf('C9', 'control_create_clone_of', args('Cat'), nameUtil({ clones: MAX_CLONES })), {
        name: 'Cat',
        limit: MAX_CLONES,
    });
    t.equal(
        violationOf('C9', 'control_create_clone_of', args('Dog'), nameUtil({ clones: MAX_CLONES })),
        null,
        'a sprite that is not there is C10',
    );
    t.equal(
        violationOf(
            'C9',
            'control_create_clone_of',
            args('_myself_'),
            nameUtil({ clones: MAX_CLONES, isStage: true }),
        ),
        null,
        'the stage makes no clone of itself in any case',
    );
    t.same(
        violationOf('C9', 'control_create_clone_of', args('Cat'), nameUtil({ clones: MAX_CLONES, isStage: true })),
        { name: 'Cat', limit: MAX_CLONES },
        'but the stage makes a clone of a sprite, up to the limit',
    );
    t.end();
});

test('C10: a costume or a backdrop that is not there', (t) => {
    const util = nameUtil();
    const costume = (value) => violationOf('C10', 'looks_switchcostumeto', { COSTUME: value }, util);
    t.equal(costume('c1'), null);
    t.equal(costume(2), null, 'a number is the number of a costume');
    t.equal(costume('2'), null, 'so is a text of a number');
    t.equal(costume('next costume'), null);
    t.equal(costume('previous costume'), null);
    t.same(costume('ない名前'), { kind: 'costume', name: 'ない名前' });
    t.same(costume(' '), { kind: 'costume', name: ' ' }, 'a blank text is not a number');
    for (const opcode of ['looks_switchbackdropto', 'looks_switchbackdroptoandwait']) {
        const backdrop = (value) => violationOf('C10', opcode, { BACKDROP: value }, util);
        t.equal(backdrop('b1'), null, opcode);
        t.equal(backdrop('random backdrop'), null, opcode);
        t.equal(backdrop('3'), null, opcode);
        t.same(
            backdrop('c1'),
            { kind: 'backdrop', name: 'c1' },
            `${opcode}: a costume of the sprite is not a backdrop`,
        );
    }
    t.end();
});

test('C10: a sound that is not there', (t) => {
    for (const opcode of ['sound_play', 'sound_playuntildone']) {
        const sound = (value, util = nameUtil()) => violationOf('C10', opcode, { SOUND_MENU: value }, util);
        t.equal(sound('meow'), null, opcode);
        t.equal(sound('1'), null, `${opcode}: a number is the number of a sound`);
        t.same(sound('bark'), { kind: 'sound', name: 'bark' }, opcode);
        t.same(sound('1', nameUtil({ sounds: [] })), { kind: 'sound', name: '1' }, `${opcode}: no sound at all`);
    }
    t.end();
});

test('C10: a sprite that is not there', (t) => {
    const util = nameUtil();
    const cases = [
        ['motion_goto', 'TO', ['_mouse_', '_random_'], null],
        ['motion_glideto', 'TO', ['_mouse_', '_random_'], null],
        ['motion_pointtowards', 'TOWARDS', ['_mouse_', '_random_'], null],
        ['control_create_clone_of', 'CLONE_OPTION', ['_myself_'], null],
        ['sensing_touchingobject', 'TOUCHINGOBJECTMENU', ['_mouse_', '_edge_'], false],
        ['sensing_distanceto', 'DISTANCETOMENU', ['_mouse_'], 10000],
        ['sensing_of', 'OBJECT', ['_stage_'], 0],
    ];
    for (const [opcode, input, specials, result] of cases) {
        const sprite = (value) =>
            violationOf('C10', opcode, { [input]: value, PROPERTY: 'x position' }, util, result);
        t.equal(sprite('Cat'), null, `${opcode} Cat`);
        for (const special of specials) t.equal(sprite(special), null, `${opcode} ${special}`);
        const expected = { kind: 'sprite', name: 'Dog' };
        if (result !== null) expected.result = result;
        t.same(sprite('Dog'), expected, `${opcode} Dog`);
    }
    t.equal(
        violationOf('C10', 'sensing_distanceto', { DISTANCETOMENU: 'Dog' }, nameUtil({ isStage: true }), 10000),
        null,
        'the stage is always far from everything',
    );
    t.end();
});

test('C10: a message that no script receives', (t) => {
    for (const opcode of ['event_broadcast', 'event_broadcastandwait']) {
        const message = (option) => violationOf('C10', opcode, { BROADCAST_OPTION: option }, nameUtil());
        t.equal(message({ id: 'm-go', name: 'go' }), null, opcode);
        t.equal(message({ id: null, name: 'GO' }), null, `${opcode}: the name of a message is not case sensitive`);
        t.same(message({ id: 'm-nobody', name: 'nobody' }), { kind: 'message', name: 'nobody' }, opcode);
        t.same(message({ id: null, name: 'nothing' }), { kind: 'message', name: 'nothing' }, `${opcode}: no message`);
        const mesh = nameUtil();
        mesh.runtime._blockInfo = [{ id: 'meshV2' }];
        t.equal(
            violationOf('C10', opcode, { BROADCAST_OPTION: { id: 'm-nobody', name: 'nobody' } }, mesh),
            null,
            `${opcode}: with the mesh, a script of another computer may receive it`,
        );
        t.ok(QUIET[opcode]({ BROADCAST_OPTION: { id: null, name: 'nothing' } }, mesh), `${opcode}: mesh short cut`);
    }
    t.end();
});

test('C9 and C10: the short cut never skips a violation', (t) => {
    const inputs = {
        looks_switchcostumeto: 'COSTUME',
        looks_switchbackdropto: 'BACKDROP',
        looks_switchbackdroptoandwait: 'BACKDROP',
        sound_play: 'SOUND_MENU',
        sound_playuntildone: 'SOUND_MENU',
        motion_goto: 'TO',
        motion_glideto: 'TO',
        motion_pointtowards: 'TOWARDS',
        control_create_clone_of: 'CLONE_OPTION',
        sensing_touchingobject: 'TOUCHINGOBJECTMENU',
        sensing_distanceto: 'DISTANCETOMENU',
        sensing_of: 'OBJECT',
    };
    const values = ['c1', 'b1', 'meow', 'Cat', 'Dog', '_myself_', '_mouse_', '_random_', '_edge_', '_stage_'];
    const moreValues = ['next costume', 'random backdrop', '1', 2, ' ', ''];
    const utils = [
        nameUtil(),
        nameUtil({ clones: MAX_CLONES }),
        nameUtil({ sounds: [] }),
        nameUtil({ isStage: true }),
        nameUtil({ clones: MAX_CLONES, isStage: true }),
    ];
    const skipped = [];
    let quiet = 0;
    for (const opcode of Object.keys(inputs)) {
        for (const value of values.concat(moreValues)) {
            for (const util of utils) {
                const args = { [inputs[opcode]]: value, PROPERTY: 'x position' };
                if (!QUIET[opcode](args, util)) continue;
                quiet += 1;
                if (anyViolation(opcode, args, util)) skipped.push([opcode, value]);
            }
        }
    }
    const messages = [
        { id: 'm-go', name: 'go' },
        { id: 'm-nobody', name: 'nobody' },
        { id: null, name: 'nothing' },
    ];
    for (const opcode of ['event_broadcast', 'event_broadcastandwait']) {
        for (const option of messages) {
            const args = { BROADCAST_OPTION: option };
            if (!QUIET[opcode](args, nameUtil())) continue;
            quiet += 1;
            if (anyViolation(opcode, args, nameUtil())) skipped.push([opcode, option.name]);
        }
    }
    t.same(skipped.slice(0, 5), [], 'no violation is skipped');
    t.ok(quiet > 0, 'the short cut is taken');
    t.end();
});

test('C10: broadcast and wait is judged once, not again while it waits', (t) => {
    const util = nameUtil();
    util.stackFrame = { startedThreads: [] };
    t.ok(QUIET.event_broadcastandwait({ BROADCAST_OPTION: { id: 'm-nobody', name: 'nobody' } }, util));
    t.ok(QUIET.looks_switchbackdroptoandwait({ BACKDROP: 'nothing' }, util));
    t.end();
});

test('enabled: C9 and C10 are reported and the blocks keep doing what they did', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    const util = { target: { id: 'cat', isStage: false, x: 0, y: 0 }, runtime, thread: null };
    t.equal(runtime._primitives.sensing_distanceto({ DISTANCETOMENU: 'Dog' }, util), 10000);
    runtime._cloneCounter = MAX_CLONES;
    runtime.getSpriteTargetByName = () => Object.assign({}, util.target, { makeClone: () => null });
    runtime._primitives.control_create_clone_of({ CLONE_OPTION: 'Cat' }, util);
    t.same(
        events.map((e) => [e.checkId, e.message, e.opcode, e.targetId, e.values]),
        [
            ['C10', 'nameNotFound', 'sensing_distanceto', 'cat', { kind: 'sprite', name: 'Dog', result: 10000 }],
            ['C9', 'cloneLimit', 'control_create_clone_of', 'cat', { name: 'Cat', limit: MAX_CLONES }],
        ],
    );
    checks.disable();
    t.end();
});
