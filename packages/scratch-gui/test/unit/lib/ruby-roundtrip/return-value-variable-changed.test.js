// === Smalruby: This file is Smalruby-specific (a variable changed before the return value is read, issue #5344) ===
/**
 * The value of a method block (`@x.upcase`) read away from it is written as the call again. When a block between
 * them changes `@x`, the call gave another value. The blocks are run on the VM as they are, then their Ruby is
 * converted and run, two times: the values and the Ruby must be the same.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

// uuid is an ES module, which jest does not transform; the VM needs it for the ids of a game or a device only
jest.mock('uuid', () => ({ v4: () => 'uuid' }), { virtual: true });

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
const targetJson = (isStage, name, more = {}) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
    ...more,
});

// A block is `{opcode, fields, inputs, body}`. An input is a text, a number or a block.
const block = (opcode, inputs = {}, fields = {}, more = {}) => ({ opcode, inputs, fields, ...more });
const VARIABLES = { x: 'vx', n: 'vn', got: 'vgot', got2: 'vgot2', g: 'vg' };
const LISTS = { a: 'la', b: 'lb' };
const variable = (name) => block('data_variable', {}, { VARIABLE: [name, VARIABLES[name]] });
const list = (name) => block('data_listcontents', {}, { LIST: [name, LISTS[name]] });
const set = (name, value) => block('data_setvariableto', { VALUE: value }, { VARIABLE: [name, VARIABLES[name]] });
const change = (name, value) =>
    block('data_changevariableby', { VALUE: value }, { VARIABLE: [name, VARIABLES[name]] });
const push = (name, item) => block('data_addtolist', { ITEM: item }, { LIST: [name, LISTS[name]] });
const method = (kind, name, receiver, ...args) =>
    block(
        `smalrubyRuby_${kind}Method`,
        { RECEIVER: receiver, ...Object.fromEntries(args.map((arg, i) => [`ARG${i + 1}`, arg])) },
        { METHOD: [name, null] },
    );
const string = (name, receiver, ...args) => method('string', name, receiver, ...args);
const array = (name, receiver, ...args) => method('array', name, receiver, ...args);
const RETURN = block('smalrubyRuby_returnValue');
const TRUTHY = block('smalrubyRuby_returnValueTruthy');
const setListA = block('smalrubyRuby_setListToReturnValue', {}, { LIST_NAME: ['a', null] });
const move = (steps) => block('motion_movesteps', { STEPS: steps });
const wait = block('control_wait', { DURATION: 0 });
const repeat = (times, body) => block('control_repeat', { TIMES: times }, {}, { body });
const ifTrue = (condition, body) => block('control_if', { CONDITION: condition }, {}, { body });
const equals = (left, right) => block('operator_equals', { OPERAND1: left, OPERAND2: right });
const until = (condition, body) => block('control_repeat_until', { CONDITION: condition }, {}, { body });
const mutation = (more) => ({
    tagName: 'mutation',
    children: [],
    proccode: 'foo',
    argumentids: '[]',
    warp: 'false',
    ...more,
});
const callFoo = block('procedures_call', {}, {}, { mutation: mutation() });
const flag = block('event_whenflagclicked');
const defineFoo = block(
    'procedures_definition',
    {
        custom_block: block(
            'procedures_prototype',
            {},
            {},
            { shadow: true, mutation: mutation({ argumentnames: '[]', argumentdefaults: '[]' }) },
        ),
    },
    {},
);

const blocksOf = (scripts) => {
    const blocks = {};
    let count = 0;
    const put = (spec, parent) => {
        const id = `b${++count}`;
        const made = {
            opcode: spec.opcode,
            fields: spec.fields,
            inputs: {},
            next: null,
            parent,
            shadow: Boolean(spec.shadow),
            topLevel: parent === null,
            ...(spec.mutation ? { mutation: spec.mutation } : {}),
            ...(parent === null ? { x: 0, y: 0 } : {}),
        };
        blocks[id] = made;
        Object.entries(spec.inputs).forEach(([name, input]) => {
            if (typeof input === 'string') made.inputs[name] = [1, [10, input]];
            else if (typeof input === 'number') made.inputs[name] = [1, [4, String(input)]];
            else if (name === 'CONDITION') made.inputs[name] = [2, put(input, id)];
            else if (input.shadow) made.inputs[name] = [1, put(input, id)];
            else made.inputs[name] = [3, put(input, id), [10, '']];
        });
        if (spec.body) made.inputs.SUBSTACK = [2, putAll(spec.body, id)];
        return id;
    };
    const putAll = (specs, parent) => {
        let previous = null;
        let first = null;
        specs.forEach((spec) => {
            const id = put(spec, previous || parent);
            if (previous) blocks[previous].next = id;
            first = first || id;
            previous = id;
        });
        return first;
    };
    scripts.forEach((script) => putAll(script, null));
    return blocks;
};

let vm;
const load = async (blocks) => {
    vm = new VM();
    await vm.loadProject({
        targets: [
            targetJson(true, 'Stage', { variables: { vg: ['g', 'gg'] } }),
            targetJson(false, 'Sprite1', {
                variables: { vx: ['x', 'ab'], vn: ['n', '2'], vgot: ['got', 'none'], vgot2: ['got2', 'none'] },
                lists: { la: ['a', ['x']], lb: ['b', ['3', '1 2']] },
                blocks,
            }),
        ],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const target = vm.runtime.targets.find((t) => t.getName() === 'Sprite1');
    vm.setEditingTarget(target.id);
    setupRubyGenerator();
    return target;
};

/** The values after the green flag, but not of the `@_ret1` that the Ruby adds. */
const runValues = (target) => {
    vm.runtime.currentStepTime = 1000 / 30;
    vm.greenFlag();
    for (let i = 0; i < 20; i++) vm.runtime._step();
    const values = Object.fromEntries(
        [target, vm.runtime.getTargetForStage()].flatMap((one) =>
            Object.values(one.variables)
                .filter((v) => !v.name.startsWith('_ret'))
                .map((v) => [
                    `${v.name}${v.type === 'list' ? ' (list)' : ''}`,
                    Array.isArray(v.value) ? v.value.map(String) : String(v.value),
                ]),
        ),
    );
    vm.stopAll();
    vm.runtime.quit();
    return { ...values, position: target.x };
};
const toRuby = (target, version) => {
    RubyGenerator.currentTarget = target;
    return RubyGenerator.targetToCode(target, { version }).trim();
};

/** The Ruby of the script under the flag, and the values of the blocks: the same after converting two times. */
const expectSameAfterConverting = async (statements, version, otherScripts = []) => {
    const blocksTarget = await load(blocksOf([[flag, ...statements], ...otherScripts]));
    const ruby = toRuby(blocksTarget, version);
    const values = runValues(blocksTarget);
    let code = ruby;
    for (let i = 0; i < 2; i++) {
        const target = await load({});
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        code = toRuby(target, version);
        expect(code).toBe(ruby);
        expect(runValues(target)).toEqual(values);
    }
    const lines = ruby.split('\n');
    const first = lines.findIndex((line) => /when.*flag_clicked/.test(line));
    const last = lines.indexOf('end', first);
    const body = lines.slice(first + 1, last).map((line) => line.replace(/^ {2}/, ''));
    return { ruby: body.join('\n'), values };
};

/** Put "set got2 to return value" at the end of the script under the flag, as on the blocks screen. */
const readReturnValueAtEnd = (target) => {
    const blocks = target.blocks._blocks;
    let last = Object.values(blocks).find((b) => b.opcode === 'event_whenflagclicked');
    while (last.next) last = blocks[last.next];
    blocks.read = {
        id: 'read',
        opcode: 'data_setvariableto',
        fields: { VARIABLE: { name: 'VARIABLE', id: 'vgot2', value: 'got2' } },
        inputs: { VALUE: { name: 'VALUE', block: 'value', shadow: null } },
        next: null,
        parent: last.id,
        shadow: false,
        topLevel: false,
    };
    blocks.value = {
        id: 'value',
        opcode: 'smalrubyRuby_returnValue',
        fields: {},
        inputs: {},
        next: null,
        parent: 'read',
        shadow: false,
        topLevel: false,
    };
    last.next = 'read';
};

describe.each(['1', '2'])('a variable changed before the return value is read (Ruby v%s)', (version) => {
    const v1 = version === '1';
    const listOf = (name) => (v1 ? `list("${name}")` : name);
    const oneItem = (item) => (v1 ? `list("@a").clear\nlist("@a").push(${item})` : `@a = [${item}]`);
    const setTo = (name, value) => (v1 ? `list("${name}").replace(${value})` : `${name} = ${value}`);
    const reverseX = {
        ...string('reverse!', 'x'),
        inputs: {},
        fields: { METHOD: ['reverse!', null], RECEIVER: ['x', null] },
    };
    const sortB = {
        ...array('sort!', 'b'),
        inputs: {},
        fields: { METHOD: ['sort!', null], RECEIVER: ['b', null] },
    };

    // [name, statements, Ruby, values]
    test.each([
        [
            'reverse! and the return value',
            [reverseX, set('x', 'zz'), set('got', RETURN)],
            '@x.reverse!\n@_ret1 = @x\n@x = "zz"\n@got = @_ret1',
            { got: 'ba' },
        ],
        [
            'reverse! and set list',
            [reverseX, set('x', 'zz'), setListA],
            `@x.reverse!\n@_ret1 = @x\n@x = "zz"\n${oneItem('@_ret1')}`,
            { 'a (list)': ['ba'] },
        ],
        [
            'upcase and set list',
            [string('upcase', variable('x')), set('x', 'zz'), setListA],
            `@_ret1 = @x.upcase\n@x = "zz"\n${oneItem('@_ret1')}`,
            { 'a (list)': ['AB'] },
        ],
        [
            '+= of a variable in the argument',
            [string('*', 'ab', variable('n')), change('n', 1), set('got', RETURN)],
            '@_ret1 = "ab" * @n\n@n += 1\n@got = @_ret1',
            { got: 'abab' },
        ],
        [
            'the value put in the variable itself',
            [string('reverse', variable('x')), set('x', RETURN), set('got', RETURN)],
            '@_ret1 = @x.reverse\n@x = @_ret1\n@got = @_ret1',
            { got: 'ba' },
        ],
        [
            'read two times',
            [string('upcase', variable('x')), set('got', RETURN), set('x', 'zz'), set('got2', RETURN)],
            '@_ret1 = @x.upcase\n@got = @_ret1\n@x = "zz"\n@got2 = @_ret1',
            { got: 'AB', got2: 'AB' },
        ],
        [
            'a chain',
            [string('reverse', variable('x')), string('upcase', RETURN), set('x', 'zz'), set('got', RETURN)],
            '@_ret1 = @x.reverse.upcase\n@x = "zz"\n@got = @_ret1',
            { got: 'BA' },
        ],
        [
            'changed in the middle of a chain',
            [string('reverse', variable('x')), set('x', 'zz'), string('upcase', RETURN), set('got', RETURN)],
            '@_ret1 = @x.reverse\n@x = "zz"\n@got = @_ret1.upcase',
            { got: 'BA' },
        ],
        [
            'two methods',
            [
                string('reverse', variable('x')),
                set('x', 'cd'),
                set('got', RETURN),
                string('upcase', variable('x')),
                set('x', 'zz'),
                set('got2', RETURN),
            ],
            '@_ret1 = @x.reverse\n@x = "cd"\n@got = @_ret1\n@_ret2 = @x.upcase\n@x = "zz"\n@got2 = @_ret2',
            { got: 'ba', got2: 'CD' },
        ],
        [
            'an item put in the list',
            [array('first', list('b')), block('data_deletealloflist', {}, { LIST: ['b', 'lb'] }), set('got', RETURN)],
            `@_ret1 = ${listOf('@b')}.first\n${listOf('@b')}.clear\n@got = @_ret1`,
            { got: '3' },
        ],
        [
            'an array read as a text',
            [array('sort', list('b')), push('b', '0'), set('got', RETURN)],
            `${setTo('@_ret1', `${listOf('@b')}.sort`)}\n${listOf('@b')}.push(0)\n@got = ${listOf('@_ret1')}.join(" ")`,
            { got: '1 2 3' },
        ],
        // An item has a space in it: the array is kept as a list
        [
            'an array and set list',
            [array('reverse', list('b')), push('b', '0'), setListA],
            `${setTo('@_ret1', `${listOf('@b')}.reverse`)}\n${listOf('@b')}.push(0)\n${setTo('@a', `${listOf('@_ret1')}.reverse.reverse`)}`,
            { 'a (list)': ['1 2', '3'] },
        ],
        [
            'a method of an array',
            [array('reverse', list('b')), push('b', '0'), array('last', RETURN), set('got', RETURN)],
            `${setTo('@_ret1', `${listOf('@b')}.reverse`)}\n${listOf('@b')}.push(0)\n@got = ${listOf('@_ret1')}.last`,
            { got: '3' },
        ],
        [
            'sort! of a list',
            [sortB, push('b', '0'), set('got', RETURN)],
            `@b.sort!\n@_ret1 = ${listOf('@b')}.join(" ")\n${listOf('@b')}.push(0)\n@got = @_ret1`,
            { got: '1 2 3' },
        ],
        [
            'changed in a C block',
            [string('upcase', variable('x')), ifTrue(equals('1', '1'), [set('x', 'zz')]), set('got', RETURN)],
            '@_ret1 = @x.upcase\nif 1 == 1\n  @x = "zz"\nend\n@got = @_ret1',
            { got: 'AB' },
        ],
        // The line that changes it is after the read, but the loop runs it before the next read
        [
            'changed later in the loop that reads it',
            [string('upcase', variable('x')), repeat(2, [set('got', RETURN), set('x', 'zz')])],
            '@_ret1 = @x.upcase\n2.times do\n  @got = @_ret1\n  @x = "zz"\nend',
            { got: 'AB' },
        ],
        [
            'the method in the loop too',
            [repeat(2, [string('reverse', variable('x')), set('x', 'cd'), set('got', RETURN)])],
            '2.times do\n  @_ret1 = @x.reverse\n  @x = "cd"\n  @got = @_ret1\nend',
            { got: 'dc' },
        ],
        // Ruby reads the condition again each time, but the blocks do not call the method again
        [
            'changed in the body of the loop that reads it in the condition',
            [
                string('upcase', variable('x')),
                until(equals(variable('got'), RETURN), [set('x', 'zz'), set('got', 'AB'), move(1)]),
            ],
            '@_ret1 = @x.upcase\nuntil @got == @_ret1\n  @x = "zz"\n  @got = "AB"\n  move(1)\nend',
            { got: 'AB', position: 1 },
        ],
        [
            'return value truthy?',
            [string('upcase', variable('x')), set('x', ''), ifTrue(TRUTHY, [move(1)])],
            '@_ret1 = @x.upcase\n@x = ""\nif @_ret1 != ""\n  move(1)\nend',
            { position: 1 },
        ],
        [
            'return value truthy? of empty?',
            [string('empty?', variable('x')), set('x', ''), ifTrue(TRUTHY, [move(1)])],
            '@_ret1 = @x.empty?\n@x = ""\nif @_ret1 == true\n  move(1)\nend',
            { position: 0 },
        ],
        [
            'the x position',
            [string('*', '1', block('motion_xposition')), move(3), set('got', RETURN)],
            '@_ret1 = "1" * x\nmove(3)\n@got = @_ret1',
            { got: '' },
        ],
        [
            'a random number',
            [string('*', '1', block('operator_random', { FROM: 2, TO: 2 })), move(3), set('got', RETURN)],
            '@_ret1 = "1" * rand(2..2)\nmove(3)\n@got = @_ret1',
            { got: '11' },
        ],
        // Two calls in one line would give two random numbers
        [
            'a random number read two times in one line',
            [
                string('gsub', block('operator_random', { FROM: 1, TO: 1000000 }), 'x', 'y'),
                ifTrue(equals(RETURN, RETURN), [move(1)]),
            ],
            '@_ret1 = rand(1..1000000).gsub("x", "y")\nif @_ret1 == @_ret1\n  move(1)\nend',
            { position: 1 },
        ],
    ])('%s', async (_name, statements, expected, values) => {
        const result = await expectSameAfterConverting(statements, version);
        expect(result.ruby).toBe(expected);
        expect(result.values).toMatchObject(values);
    });

    test('a method of the program that changes the variable', async () => {
        const { ruby, values } = await expectSameAfterConverting(
            [string('upcase', variable('x')), callFoo, set('got', RETURN)],
            version,
            [[defineFoo, ifTrue(equals('1', '1'), [set('x', 'zz')])]],
        );
        expect(ruby).toBe('@_ret1 = @x.upcase\nfoo\n@got = @_ret1');
        expect(values.got).toBe('AB');
    });

    test('a variable that another script changes in a wait', async () => {
        const { ruby, values } = await expectSameAfterConverting(
            [string('upcase', variable('x')), wait, set('got', RETURN)],
            version,
            [[flag, set('x', 'zz')]],
        );
        expect(ruby).toBe('@_ret1 = @x.upcase\nsleep(0)\n@got = @_ret1');
        expect(values.got).toBe('AB');
    });

    // The value of `foo` is written as its call: the call must not run again for the second read
    test('a value of a method of the program', async () => {
        const target = await load({});
        const code = `def foo\n  @n += 1\n  return @n\nend\n\n${v1 ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n  @got = "ab" * foo\nend`;
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        expect(toRuby(target, version)).not.toContain('_ret1');
        readReturnValueAtEnd(target);
        const ruby = toRuby(target, version);
        expect(ruby).toContain('@_ret1 = "ab" * foo\n  @got = @_ret1\n  @got2 = @_ret1');
        expect(runValues(target)).toMatchObject({ got: 'ababab', got2: 'ababab', n: '3' });
    });

    // The blocks call the method again at the end of the body: a value kept before the loop would never change
    test.each([
        ['until @x.reverse == "ab"\n    @x = "ba"\n  end', '@x.reverse', 'ab'],
        ['while @x.reverse == "ba"\n    @x = "zz"\n  end', '@x.reverse', 'zz'],
    ])('the value of the condition of a loop: %s', async (loop, call, got2) => {
        const target = await load({});
        const code = `${v1 ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n  ${loop}\nend`;
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        const plain = toRuby(target, version);
        readReturnValueAtEnd(target);
        const ruby = toRuby(target, version);
        expect(ruby).toBe(plain.replace(/end$/, `  @got2 = ${call}\nend`));
        expect(runValues(target)).toMatchObject({ got2 });

        const again = await load({});
        const second = await targetCodeToBlocks(vm, again, ruby, null, { version });
        expect(second.errors).toEqual([]);
        await second.apply();
        expect(runValues(again)).toMatchObject({ got2 });
    });

    test('the value of the second method of the condition of a loop', async () => {
        const target = await load({});
        const loop = 'until @x.reverse.length + @x.upcase.length > 4\n    @x = "abc"\n  end';
        const code = `${v1 ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n  ${loop}\nend`;
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        readReturnValueAtEnd(target);
        const ruby = toRuby(target, version);
        expect(ruby).toContain('  @_ret2 = @x.upcase\n  until');
        expect(ruby).toContain('  end\n  @got2 = @x.upcase\nend');
        expect(ruby).not.toContain('_ret3');
        expect(runValues(target)).toMatchObject({ got2: 'ABC' });
    });

    test('a loop after the method whose condition calls a method of the program', async () => {
        const target = await load({});
        const lines = '@x.upcase\n  until foo > 3\n    @x = "zz"\n  end';
        const code = `def ${v1 ? 'self.' : ''}foo\n  @n += 1\n  return @n\nend\n\n${v1 ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n  ${lines}\nend`;
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        readReturnValueAtEnd(target);
        expect(toRuby(target, version)).toContain(`@_ret1 = ${lines}\n  @got2 = @_ret1\nend`);
        expect(runValues(target)).toMatchObject({ got2: 'AB', x: 'zz' });
    });

    test('a variable for all sprites that a block changes', async () => {
        const { ruby, values } = await expectSameAfterConverting(
            [string('upcase', variable('g')), set('g', 'zz'), set('got', RETURN)],
            version,
        );
        expect(ruby).toBe('@_ret1 = $g.upcase\n$g = "zz"\n@got = @_ret1');
        expect(values.got).toBe('GG');
    });

    // The Ruby stays as it was when nothing that the call reads can change
    test.each([
        ['another variable is changed', [set('n', '5')], '@n = 5'],
        ['a wait', [wait], 'sleep(0)'],
        ['a method that changes nothing it reads', [callFoo], 'foo'],
        ['a loop', [repeat(2, [move(1)])], '2.times do\n  move(1)\nend'],
        ['read before', [set('got', RETURN)], null],
    ])('nothing is kept: %s', async (_name, between, line) => {
        const { ruby, values } = await expectSameAfterConverting(
            [set('x', 'ab'), string('upcase', variable('x')), ...between, set('got2', RETURN)],
            version,
            [[defineFoo, set('n', '7')]],
        );
        const first = line === null ? '@got = @x.upcase' : `@x.upcase\n${line}`;
        expect(ruby).toBe(`@x = "ab"\n${first}\n@got2 = @x.upcase`);
        expect(values.got2).toBe('AB');
    });

    // Ruby written in the Ruby tab: the blocks of one line are not between the method and its value
    test.each([
        v1 ? 'list("@b").push(list("@b").first)' : '@b = [@b.first, 3]',
        v1 ? '@x = @x.reverse' : '@h = {a: @x.reverse}\n  @h[:a] = @x.upcase',
        `@x = "#{${v1 ? 'Timer' : 'timer'}.value}".reverse`,
        'until @x.reverse == "ab"\n    @x = "ba"\n  end',
        '@x = @x.reverse.upcase',
        'if @x.reverse.length > 2\n    @x = "a"\n  end',
    ])('%s comes back as written', async (line) => {
        const code = `${v1 ? 'self.when(:flag_clicked)' : 'when_flag_clicked'} do\n  ${line}\nend`;
        const target = await load({});
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        const ruby = toRuby(target, version);
        expect(ruby).not.toContain('_ret');
        expect(ruby).toBe(code);
    });

    // The Japanese tab makes the Ruby of a target with some of its scripts, to count the lines of each
    test('the same values are kept with only some of the scripts', async () => {
        const target = await load(
            blocksOf([
                [flag, string('upcase', variable('x')), wait, set('got', RETURN)],
                [flag, string('upcase', variable('g')), wait, set('g', RETURN)],
                [flag, set('x', 'zz')],
            ]),
        );
        const scripts = target.blocks.getScripts();
        const all = toRuby(target, version);
        expect(all).toContain('@_ret1 = @x.upcase');
        expect(all).not.toContain('= $g.upcase\n  sleep');
        const some = Object.create(target, {
            blocks: { value: Object.create(target.blocks, { getScripts: { value: () => scripts.slice(0, 2) } }) },
        });
        expect(all.startsWith(toRuby(some, version))).toBe(true);
        vm.runtime.quit();
    });

    test('a number that a variable has is skipped', async () => {
        const target = await load(
            blocksOf([[flag, string('upcase', variable('x')), set('x', 'zz'), set('got', RETURN)]]),
        );
        target.createVariable('vret', '_ret1', '');
        expect(toRuby(target, version)).toContain('@_ret2 = @x.upcase');
        vm.runtime.quit();
    });
});
