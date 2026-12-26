const test = require('tap').test;

const Runtime = require('../../src/engine/runtime');
const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');
const SmalrubyConsoleBlocks = require('../../src/extensions/smalruby_console');
const {
    CHECKS,
    LIST_ITEM_LIMIT,
    isTextNotNumber,
    judgeDivisionByZero,
    judgeIndexNotInteger,
    judgeIndexOutOfRange,
    judgeListLimit,
    judgeRandomBelowOne,
    judgeSqrtOfNegative,
    judgeTableOutOfRange,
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
    t.same(
        opcodesOf('C9'),
        ['smalrubyConsole_setTableItem', 'smalrubyConsole_tableItem'],
        'C9 watches the items of a table',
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
    t.end();
});

// A util whose current block is `blockId` (a reporter found by its argument object).
const utilWithBlock = (args, blockId, commentText) => {
    const blocks = { [blockId]: { id: blockId, comment: commentText ? 'c1' : null } };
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
    const call = (opcode, args, comment) => p[opcode](args, utilWithBlock(args, `${opcode}-block`, comment));

    t.equal(call('operator_divide', { NUM1: 7, NUM2: 0 }), Infinity);
    t.ok(Number.isNaN(call('operator_mod', { NUM1: 7, NUM2: 0 })));
    t.equal(call('operator_subtract', { NUM1: 'abc', NUM2: 1 }), -1);
    t.equal(call('operator_add', { NUM1: 2, NUM2: 3 }), 5, 'no warning');
    t.equal(call('operator_mathop', { OPERATOR: 'floor', NUM: 'abc' }, 'note\n@ruby:method:to_i'), 0);
    t.equal(call('operator_mathop', { OPERATOR: 'floor', NUM: 'abc' }), 0);
    t.ok(Number.isNaN(call('operator_mathop', { OPERATOR: 'sqrt', NUM: -4 })));
    const picked = call('operator_random', { FROM: 0, TO: -1 }, '@ruby:rand:n');
    t.ok(picked === 0 || picked === -1, 'the block picks as it always does');
    call('operator_random', { FROM: 0, TO: -1 });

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

// `v = <左> and (A[9] = "x")` (or `or`): the right side reads past the end of A.
// The blocks of Scratch evaluate both sides of and / or, but in the Japanese program
// `i <= 要素数(A) and A[i] != x` the right side is not read when the left side decides
// (Issue #3677), so its warnings must not be shown then.
const gateProject = (gate, left, nested = false) => {
    const blocks = {
        hat: {
            opcode: 'event_whenflagclicked',
            next: 'set',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 0,
            y: 0,
        },
        set: {
            opcode: 'data_setvariableto',
            next: null,
            parent: 'hat',
            inputs: { VALUE: [3, nested ? 'outer' : 'gate', [10, '']] },
            fields: { VARIABLE: ['v', 'varId'] },
            shadow: false,
            topLevel: false,
        },
        gate: {
            opcode: gate,
            next: null,
            parent: nested ? 'outer' : 'set',
            inputs: { OPERAND1: [2, 'left'], OPERAND2: [2, 'equals'] },
            fields: {},
            shadow: false,
            topLevel: false,
        },
        left: {
            opcode: 'operator_lt',
            next: null,
            parent: 'gate',
            inputs: { OPERAND1: [1, [10, left ? '1' : '2']], OPERAND2: [1, [10, left ? '2' : '1']] },
            fields: {},
            shadow: false,
            topLevel: false,
        },
        equals: {
            opcode: 'operator_equals',
            next: null,
            parent: 'gate',
            inputs: { OPERAND1: [3, 'item', [10, '']], OPERAND2: [1, [10, 'x']] },
            fields: {},
            shadow: false,
            topLevel: false,
        },
        item: {
            opcode: 'data_itemoflist',
            next: null,
            parent: 'equals',
            inputs: { INDEX: [1, [7, '9']] },
            fields: { LIST: ['A', 'listId'] },
            shadow: false,
            topLevel: false,
        },
    };
    if (nested) {
        // `v = (1 < 2) and <the gate above>`: the outer and does not decide by itself.
        blocks.outer = {
            opcode: 'operator_and',
            next: null,
            parent: 'set',
            inputs: { OPERAND1: [2, 'outerLeft'], OPERAND2: [2, 'gate'] },
            fields: {},
            shadow: false,
            topLevel: false,
        };
        blocks.outerLeft = {
            opcode: 'operator_lt',
            next: null,
            parent: 'outer',
            inputs: { OPERAND1: [1, [10, '1']], OPERAND2: [1, [10, '2']] },
            fields: {},
            shadow: false,
            topLevel: false,
        };
    }
    const project = makeProject();
    project.targets[0].blocks = blocks;
    return project;
};

const runGateProject = async (project) => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(project, vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    const events = [];
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    vm.greenFlag();
    for (let i = 0; i < 3; i++) vm.runtime._step();
    RuntimeChecks.of(vm.runtime).setEnabled(true);
    vm.greenFlag();
    for (let i = 0; i < 3; i++) vm.runtime._step();
    const value = vm.runtime.getTargetForStage().lookupVariableById('varId').value;
    RuntimeChecks.of(vm.runtime).setEnabled(false);
    vm.quit();
    return { events, value };
};

test('and: the right side is not reported when the left side is false', async (t) => {
    const { events, value } = await runGateProject(gateProject('operator_and', false));
    t.same(events, []);
    t.equal(value, false, 'the block keeps its result');
    t.end();
});

test('and: the right side is reported when the left side is true', async (t) => {
    const { events } = await runGateProject(gateProject('operator_and', true));
    t.same(
        events.map((e) => [e.checkId, e.blockId]),
        [['C1', 'item']],
    );
    t.end();
});

test('or: the right side is not reported when the left side is true', async (t) => {
    const { events, value } = await runGateProject(gateProject('operator_or', true));
    t.same(events, []);
    t.equal(value, true, 'the block keeps its result');
    t.end();
});

test('or: the right side is reported when the left side is false', async (t) => {
    const { events } = await runGateProject(gateProject('operator_or', false));
    t.same(
        events.map((e) => [e.checkId, e.blockId]),
        [['C1', 'item']],
    );
    t.end();
});

test('and in and: the inner left side decides, so nothing is reported', async (t) => {
    const { events } = await runGateProject(gateProject('operator_and', false, true));
    t.same(events, []);
    t.end();
});

test('and in and: reported when no left side decides', async (t) => {
    const { events } = await runGateProject(gateProject('operator_and', true, true));
    t.same(
        events.map((e) => [e.checkId, e.blockId]),
        [['C1', 'item']],
    );
    t.end();
});

test('enable and disable put back operator_and and operator_or', (t) => {
    const runtime = new Runtime();
    const originalAnd = runtime._primitives.operator_and;
    const originalOr = runtime._primitives.operator_or;
    const checks = new RuntimeChecks(runtime);
    checks.enable();
    t.not(runtime._primitives.operator_and, originalAnd);
    t.equal(runtime._primitives.operator_and({ OPERAND1: true, OPERAND2: false }, {}), false);
    t.equal(runtime._primitives.operator_or({ OPERAND1: false, OPERAND2: true }, {}), true);
    checks.disable();
    t.equal(runtime._primitives.operator_and, originalAnd);
    t.equal(runtime._primitives.operator_or, originalOr);
    t.end();
});

test('C9 judge: the row and the column of a table', (t) => {
    // 2 rows of 3 columns
    const facts = (row, column, more = {}) => ({
        operation: 'read',
        row,
        column,
        columns: 3,
        length: 6,
        name: 'A',
        ...more,
    });
    t.equal(judgeTableOutOfRange(facts(1, 1)), null, 'the first item');
    t.equal(judgeTableOutOfRange(facts('2', '3')), null, 'the last item, as texts');
    t.same(judgeTableOutOfRange(facts(3, 1)), {
        operation: 'read',
        row: 3,
        column: 1,
        rows: 2,
        columns: 3,
        name: 'A',
    });
    t.ok(judgeTableOutOfRange(facts(0, 1)), 'row 0');
    t.ok(judgeTableOutOfRange(facts(1, 4)), 'a column after the last, though the list has the place');
    t.ok(judgeTableOutOfRange(facts(1.5, 1)), 'a row that is not an integer');
    t.ok(judgeTableOutOfRange(facts(1, 1, { columns: 0 })), 'a list that is not a table yet');
    // A row that is being added: the items it has can be read, and it is not counted as a row.
    t.equal(judgeTableOutOfRange(facts(3, 1, { length: 7 })), null);
    t.equal(judgeTableOutOfRange(facts(3, 2, { length: 7 })).rows, 2);
    t.equal(judgeTableOutOfRange(facts(1, 1, { columns: null })), null, 'no list: nothing to tell');
    t.end();
});

test('enabled: C9 is reported and the table blocks keep their results', (t) => {
    const runtime = new Runtime();
    const events = [];
    runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (e) => events.push(e));
    const blocks = new SmalrubyConsoleBlocks(runtime);
    const p = runtime._primitives;
    p.smalrubyConsole_tableItem = blocks.tableItem.bind(blocks);
    p.smalrubyConsole_setTableItem = blocks.setTableItem.bind(blocks);
    const list = { id: 'list-a', name: 'A', value: [] };
    const util = {
        runtime,
        target: { id: 'sprite', lookupVariableByNameAndType: (name) => (name === 'A' ? list : null) },
        thread: { peekStack: () => 'stack-block', blockContainer: null },
    };
    const checks = new RuntimeChecks(runtime);
    checks.enable();

    t.equal(p.smalrubyConsole_tableItem({ LIST: 'A', ROW: 1, COLUMN: 1 }, util), '');
    blocks.makeTable({ LIST: 'A', COLUMNS: 2 }, util);
    p.smalrubyConsole_setTableItem({ LIST: 'A', ROW: 1, COLUMN: 2, VALUE: 5 }, util);
    t.equal(p.smalrubyConsole_tableItem({ LIST: 'A', ROW: 1, COLUMN: 2 }, util), 5);
    t.equal(p.smalrubyConsole_tableItem({ LIST: 'A', ROW: 2, COLUMN: 1 }, util), '');
    p.smalrubyConsole_setTableItem({ LIST: 'A', ROW: 1, COLUMN: 3, VALUE: 9 }, util);
    t.same(list.value, [0, 5]);

    t.same(
        events.map((e) => [e.checkId, e.message, e.values]),
        [
            ['C9', 'tableOutOfRange', { operation: 'read', row: 1, column: 1, rows: 0, columns: 0, name: 'A' }],
            ['C9', 'tableOutOfRange', { operation: 'read', row: 2, column: 1, rows: 1, columns: 2, name: 'A' }],
            ['C9', 'tableOutOfRange', { operation: 'replace', row: 1, column: 3, rows: 1, columns: 2, name: 'A' }],
        ],
    );
    t.end();
});
