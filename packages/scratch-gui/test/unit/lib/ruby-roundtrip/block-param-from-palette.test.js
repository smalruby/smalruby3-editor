// === Smalruby: This file is Smalruby-specific (block parameters put from the palette, issue #5345) ===
/**
 * A loop put from the palette has no `@ruby:block_param`, so the Ruby had `_bp_1_`, a name of the generator, and
 * could not be converted back. The blocks here are made by hand, as the converter always puts the marker. They are
 * run before and after the conversions on the VM of this repository (`src`), as the values must stay the same.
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

const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [
        {
            name: 'costume1',
            assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
            md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
            dataFormat: 'svg',
            rotationCenterX: 0,
            rotationCenterY: 0,
        },
    ],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

// Put a script on the target: each block is `{opcode, fields, inputs, comment}`. An input is a block, `[block,
// shadow]` with the block under it, or for a C block `{body: [...]}`.
let blockCount = 0;
const putScript = (target, statements) => {
    const put = (spec, parent, more = {}) => {
        blockCount += 1;
        const id = `block${blockCount}`;
        const block = {
            id,
            opcode: spec.opcode,
            fields: {},
            inputs: {},
            next: null,
            parent,
            topLevel: parent === null,
            shadow: false,
            x: 0,
            y: 0,
            ...(spec.mutation ? { mutation: spec.mutation } : {}),
            ...more,
        };
        Object.entries(spec.fields || {}).forEach(([name, value]) => {
            block.fields[name] = typeof value === 'object' ? { name, ...value } : { name, value };
            if (!value.id) return;
            const found = target.lookupVariableByNameAndType(value.value, name === 'LIST' ? 'list' : '');
            if (found) block.fields[name].id = found.id;
        });
        target.blocks._blocks[id] = block;
        if (spec.comment) {
            target.createComment(`comment-${id}`, id, spec.comment, 0, 0, 100, 100, true);
            block.comment = `comment-${id}`;
        }
        Object.entries(spec.inputs || {}).forEach(([name, input]) => {
            if (input.body) {
                block.inputs[name] = { name, block: putAll(input.body, id), shadow: null };
                return;
            }
            const [value, shadow] = Array.isArray(input) ? input : [input, null];
            const shadowId = shadow ? put(shadow, id, { shadow: true }) : null;
            block.inputs[name] = { name, block: value ? put(value, id) : shadowId, shadow: shadowId };
        });
        return id;
    };
    const putAll = (specs, parent) => {
        const ids = [];
        specs.forEach((spec) => {
            const previous = ids[ids.length - 1];
            const id = put(spec, previous || parent);
            if (previous) target.blocks._blocks[previous].next = id;
            ids.push(id);
        });
        return ids[0];
    };
    target.blocks._scripts.push(putAll(statements, null));
    target.blocks.resetCache();
};

const text = (value) => ({ opcode: 'text', fields: { TEXT: value } });
const number = (value) => ({ opcode: 'math_number', fields: { NUM: value } });
const param = (index = 1, name = null) => ({
    opcode: 'smalrubyRuby_blockParam',
    fields: { PARAM: `_${index}` },
    comment: name && `@ruby:lvar:${name}:1`,
});
const list = (name) => ({ opcode: 'data_listcontents', fields: { LIST: { value: name, id: name } } });
const variable = (name, comment) => ({
    opcode: 'data_variable',
    fields: { VARIABLE: { value: name, id: name } },
    comment,
});
const loop = (kind, receiver, body, comment) => ({
    opcode: `smalrubyRuby_${kind}MethodWithBlock`,
    fields: { METHOD: kind === 'number' ? 'times' : 'each' },
    inputs: { RECEIVER: [receiver, kind === 'number' ? number('5') : text('')], SUBSTACK: { body } },
    comment,
});
const times = (count, body, comment) =>
    loop('number', typeof count === 'number' ? number(String(count)) : count, body, comment);
const each = (receiver, body, comment) => loop('array', receiver, body, comment);
const eachPair = (receiver, body, comment) => loop('hash', receiver, body, comment);
// `@r` has all the values that were read
const push = (value) => ({
    opcode: 'data_addtolist',
    fields: { LIST: { value: 'r', id: 'r' } },
    inputs: { ITEM: [value, text('thing')] },
});
const plus = (a, b) => ({ opcode: 'operator_add', inputs: { NUM1: [a, number('')], NUM2: [b, number('')] } });
const move = (value) => ({ opcode: 'motion_movesteps', inputs: { STEPS: [value, number('10')] } });
const setVariable = (name, value, comment) => ({
    opcode: 'data_setvariableto',
    fields: { VARIABLE: { value: name, id: name } },
    inputs: { VALUE: [value, text('0')] },
    comment,
});
const repeat = (count, body) => ({
    opcode: 'control_repeat',
    inputs: {
        TIMES: [null, { opcode: 'math_whole_number', fields: { NUM: String(count) } }],
        SUBSTACK: { body },
    },
});
const ifSame = (body) => ({
    opcode: 'control_if',
    inputs: {
        CONDITION: {
            opcode: 'operator_equals',
            inputs: { OPERAND1: [null, text('1')], OPERAND2: [null, text('1')] },
        },
        SUBSTACK: { body },
    },
});
const FLAG = { opcode: 'event_whenflagclicked' };

describe.each(['1', '2'])('block parameters put from the palette (issue #5345), version %s', (version) => {
    const vms = [];

    beforeEach(() => {
        setupRubyGenerator();
    });

    afterEach(() => {
        vms.splice(0).forEach((vm) => {
            vm.stopAll();
            vm.runtime.quit();
        });
    });

    // The expected Ruby is written in version 2
    const inVersion = (code) =>
        version === '1'
            ? code
                  .replace(/^when_flag_clicked/gm, 'self.when(:flag_clicked)')
                  .replace(/@(r|a|_hash_h_keys_)\.(push|each)/g, 'list("@$1").$2')
            : code;

    const load = async () => {
        const vm = new VM();
        vms.push(vm);
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        await vm.extensionManager.loadExtensionURL('smalrubyRuby');
        return { vm, sprite };
    };

    const setLists = (sprite) => {
        const values = { r: [], a: ['p q', 7], _hash_h_keys_: [':b', 'c'], _hash_h_values_: [2, 3] };
        Object.entries(values).forEach(([name, value]) => {
            if (!sprite.lookupVariableByNameAndType(name, 'list')) sprite.createVariable(name, name, 'list');
            sprite.lookupVariableByNameAndType(name, 'list').value = value;
        });
    };

    const put = async (statements) => {
        const { vm, sprite } = await load();
        setLists(sprite);
        putScript(sprite, statements);
        return { vm, sprite };
    };

    const generate = (sprite) => {
        RubyGenerator.currentTarget = sprite;
        return RubyGenerator.targetToCode(sprite, { version }).trim();
    };

    const run = async ({ vm, sprite }) => {
        vm.start();
        vm.greenFlag();
        const finished = () => vm.runtime.threads.length === 0;
        for (let i = 0; i < 200 && !finished(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
        expect(finished()).toBe(true);
        return sprite.lookupVariableByNameAndType('r', 'list').value.map(String);
    };

    const open = async (code) => {
        const { vm, sprite } = await load();
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        setLists(sprite);
        return { vm, sprite };
    };

    // The blocks, and the blocks of the Ruby two times: the same Ruby and the same values
    const expectSameProgram = async (statements, lines, values) => {
        const expected = inVersion(`when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`);
        const placed = await put([FLAG, ...statements]);
        const ruby = generate(placed.sprite);
        expect(ruby).toBe(expected);
        expect(await run(placed)).toEqual(values);
        const first = await open(ruby);
        expect(generate(first.sprite)).toBe(expected);
        expect(await run(first)).toEqual(values);
        const second = await open(generate(first.sprite));
        expect(generate(second.sprite)).toBe(expected);
        expect(await run(second)).toEqual(values);
    };

    const PUSH_ITEM = push(param());

    test.each([
        ['times', [times(3, [PUSH_ITEM])], ['3.times do |i|', '  @r.push(i)', 'end'], ['0', '1', '2']],
        [
            'each of an array',
            [each(list('a'), [PUSH_ITEM])],
            ['@a.each do |item|', '  @r.push(item)', 'end'],
            ['p q', '7'],
        ],
        [
            'each of a text',
            [each(text('m n'), [PUSH_ITEM])],
            ['"m n".each do |item|', '  @r.push(item)', 'end'],
            ['m', 'n'],
        ],
        [
            // `x` would be taken for the x position
            'each of an array with the x position in it',
            [each(list('a'), [push(plus(param(), { opcode: 'motion_xposition' }))])],
            ['@a.each do |item|', '  @r.push(item + x)', 'end'],
            ['0', '7'],
        ],
        [
            'times in times, only the inner parameter',
            [times(2, [times(2, [PUSH_ITEM])])],
            ['2.times do', '  2.times do |i|', '    @r.push(i)', '  end', 'end'],
            ['0', '1', '0', '1'],
        ],
        [
            'times in times, both parameters',
            [times(2, [times(2, [PUSH_ITEM]), PUSH_ITEM])],
            ['2.times do |i|', '  2.times do |j|', '    @r.push(j)', '  end', '  @r.push(i)', 'end'],
            ['0', '1', '0', '0', '1', '1'],
        ],
        [
            // The VM reads the inner loop, which has no marker (the "one difference" of P13)
            'a loop from the palette in a loop of Ruby',
            [times(2, [times(3, [PUSH_ITEM]), push(param(1, 'i'))], '@ruby:block_param:1:i')],
            ['2.times do |i|', '  3.times do |j|', '    @r.push(j)', '  end', '  @r.push(i)', 'end'],
            ['0', '1', '2', '0', '0', '1', '2', '1'],
        ],
        [
            'a loop of Ruby in a loop from the palette',
            [times(2, [times(1, [push(param(1, 'i'))], '@ruby:block_param:1:i'), PUSH_ITEM])],
            ['2.times do |j|', '  1.times do |i|', '    @r.push(i)', '  end', '  @r.push(j)', 'end'],
            ['0', '0', '0', '1'],
        ],
        [
            'the parameter as the receiver of the inner loop',
            [times(3, [times(param(), [PUSH_ITEM])])],
            ['3.times do |i|', '  i.times do |j|', '    @r.push(j)', '  end', 'end'],
            ['0', '0', '1'],
        ],
        [
            'a local variable of the same name',
            [setVariable('_i_1_', number('9'), '@ruby:lvar:i:1'), times(1, [push(plus(param(), variable('_i_1_')))])],
            ['i = 9', '1.times do |j|', '  @r.push(j + i)', 'end'],
            ['9'],
        ],
        [
            'two loops one after the other',
            [times(1, [PUSH_ITEM]), times(2, [PUSH_ITEM])],
            ['1.times do |i|', '  @r.push(i)', 'end', '2.times do |i|', '  @r.push(i)', 'end'],
            ['0', '0', '1'],
        ],
        [
            'each of an array with a list of a hash',
            [each(list('_hash_h_keys_'), [PUSH_ITEM])],
            ['@_hash_h_keys_.each do |item|', '  @r.push(item)', 'end'],
            [':b', 'c'],
        ],
        ['a number that no loop has', [times(1, [push(param(2))])], ['1.times do', '  @r.push("")', 'end'], ['']],
        ['no loop', [push(param()), push(plus(param(), number('1')))], ['@r.push("")', '@r.push(0 + 1)'], ['', '1']],
        [
            'before the loop',
            [push(param()), times(1, [PUSH_ITEM])],
            ['@r.push("")', '1.times do |i|', '  @r.push(i)', 'end'],
            ['', '0'],
        ],
        [
            // An `if` runs its body once, so the loop does not run before the parameter is read
            'before the loop in an if',
            [ifSame([PUSH_ITEM, times(1, [PUSH_ITEM])])],
            ['if 1 == 1', '  @r.push("")', '  1.times do |i|', '    @r.push(i)', '  end', 'end'],
            ['', '0'],
        ],
        [
            'after the loop in an if',
            [ifSame([times(2, [])]), PUSH_ITEM],
            [
                '@last_value = ""',
                'if 1 == 1',
                '  2.times do |i|',
                '    @last_value = i',
                '  end',
                'end',
                '@r.push(@last_value)',
            ],
            ['1'],
        ],
        [
            // The VM gives the last value of the loops
            'after the loop',
            [times(3, [move(number('1'))]), PUSH_ITEM],
            ['@last_value = ""', '3.times do |i|', '  @last_value = i', '  move(1)', 'end', '@r.push(@last_value)'],
            ['2'],
        ],
        [
            'after a loop that does not run',
            [times(0, [move(number('1'))]), PUSH_ITEM],
            ['@last_value = ""', '0.times do |i|', '  @last_value = i', '  move(1)', 'end', '@r.push(@last_value)'],
            [''],
        ],
        [
            'after a loop in a loop',
            [times(2, [PUSH_ITEM, each(list('a'), [])]), PUSH_ITEM],
            [
                '@last_value = ""',
                '2.times do |i|',
                '  @last_value = i',
                '  @r.push(i)',
                '  @a.each do |item|',
                '    @last_value = item',
                '  end',
                'end',
                '@r.push(@last_value)',
            ],
            ['0', '1', '7'],
        ],
        [
            'before the loop in a block that repeats',
            [repeat(2, [PUSH_ITEM, times(2, [])])],
            [
                '@last_value = ""',
                '2.times do',
                '  @r.push(@last_value)',
                '  2.times do |i|',
                '    @last_value = i',
                '  end',
                'end',
            ],
            ['', '1'],
        ],
        [
            'as the times of a loop after a loop',
            [times(3, []), times(param(), [PUSH_ITEM])],
            [
                '@last_value = ""',
                '3.times do |i|',
                '  @last_value = i',
                'end',
                '@last_value.times do |i|',
                '  @last_value = i',
                '  @r.push(i)',
                'end',
            ],
            ['0'],
        ],
        // As before
        ['no parameter is read', [times(2, [push(number('5'))])], ['2.times do', '  @r.push(5)', 'end'], ['5', '5']],
    ])('%s', async (_name, statements, lines, values) => {
        await expectSameProgram(statements, lines, values);
    });

    test('the variable of the last value has a name that no variable has', async () => {
        const placed = await put([FLAG, times(1, []), PUSH_ITEM]);
        placed.sprite.createVariable('v', 'last_value', '');
        expect(generate(placed.sprite)).toContain('@last_value2 = ""');
    });

    test('the variable of the last value on the stage is written as the ones of the stage', async () => {
        const { vm } = await load();
        const stage = vm.runtime.getTargetForStage();
        vm.setEditingTarget(stage.id);
        setLists(stage);
        putScript(stage, [FLAG, times(3, []), PUSH_ITEM]);
        const ruby = generate(stage);
        expect(ruby).toContain('$last_value = ""\n  3.times do |i|\n    $last_value = i\n  end');
        expect(await run({ vm, sprite: stage })).toEqual(['2']);
        // A variable for all sprites must not have the name of one of a sprite
        vm.runtime.targets.find((t) => !t.isStage).createVariable('v', 'last_value', '');
        expect(generate(stage)).toContain('$last_value2 = ""');
    });

    test('by itself it writes nothing', async () => {
        const placed = await put([param()]);
        putScript(placed.sprite, [FLAG, move(number('10'))]);
        expect(generate(placed.sprite)).toBe(inVersion('when_flag_clicked do\n  move(10)\nend'));
    });

    test('the last value in a method', async () => {
        const target = await open(
            version === '1'
                ? 'def self.foo\n  list("@r").push(1)\nend\n\nself.when(:flag_clicked) do\n  foo\nend'
                : 'def foo\n  @r.push(1)\nend\n\nwhen_flag_clicked do\n  foo\nend',
        );
        const { sprite } = target;
        // The blocks of the palette take the place of `@r.push(1)`
        const blocks = sprite.blocks._blocks;
        const definition = Object.values(blocks).find((b) => b.opcode === 'procedures_definition');
        putScript(sprite, [times(3, []), PUSH_ITEM]);
        const first = blocks[sprite.blocks._scripts.pop()];
        first.parent = definition.id;
        first.topLevel = false;
        definition.next = first.id;
        const ruby = generate(sprite);
        expect(ruby).toBe(
            inVersion(
                `${version === '1' ? 'def self.foo' : 'def foo'}\n  @last_value = ""\n  3.times do |i|\n` +
                    '    @last_value = i\n  end\n  @r.push(@last_value)\nend\n\nwhen_flag_clicked do\n  foo\nend',
            ),
        );
        expect(await run(target)).toEqual(['2']);
        const again = await open(ruby);
        expect(generate(again.sprite)).toBe(ruby);
        expect(await run(again)).toEqual(['2']);
    });

    test.each([
        [
            'each of a hash, the key and the value',
            [eachPair(list('_hash_h_keys_'), [PUSH_ITEM, push(param(2))])],
            ['@h.each do |key, value|', '  @r.push(key)', '  @r.push(value)', 'end'],
            [':b', '2', 'c', '3'],
        ],
        [
            'each of a hash, only the value in a loop',
            [eachPair(list('_hash_h_keys_'), [times(1, [push(param(2))])])],
            ['@h.each do |key, value|', '  1.times do', '    @r.push(value)', '  end', 'end'],
            ['2', '3'],
        ],
        [
            'after each of a hash',
            [eachPair(list('_hash_h_keys_'), []), push(param(2))],
            ['@last_value = ""', '@h.each do |key, value|', '  @last_value = value', 'end', '@r.push(@last_value)'],
            ['3'],
        ],
    ])('%s', async (_name, statements, lines, values) => {
        await expectSameProgram(statements, lines, values);
    });

    if (version === '2') {
        // `@i` is written as `i` in the class
        test('an instance variable of attr_accessor of the same name', async () => {
            const statements = [
                setVariable('i', number('5')),
                times(2, [push(plus(param(), variable('i')))]),
                PUSH_ITEM,
            ];
            const placed = await put([FLAG]);
            const { sprite } = placed;
            sprite.createVariable('i', 'i', '');
            sprite.createComment('class', null, '@ruby:class:Sprite1,attr_accessor=i', 0, 0, 100, 100, false);
            sprite.blocks._scripts.pop();
            putScript(sprite, [FLAG, ...statements]);
            const ruby = generate(sprite);
            expect(ruby).toContain('    2.times do |j|\n      @last_value = j\n      @r.push(j + i)\n    end');
            expect(await run(placed)).toEqual(['5', '6', '1']);
            expect(await run(await open(ruby))).toEqual(['5', '6', '1']);
        });

        test('a parameter put in each of a hash that was written without them', async () => {
            const target = await open('@h = {b: 2}\nwhen_flag_clicked do\n  @h.each do\n    @r.push(1)\n  end\nend');
            const blocks = target.sprite.blocks._blocks;
            const add = Object.values(blocks).find(
                (b) => b.opcode === 'data_addtolist' && b.fields.LIST.value === 'r',
            );
            putScript(target.sprite, [param(2)]);
            const read = blocks[target.sprite.blocks._scripts.pop()];
            Object.assign(read, { parent: add.id, topLevel: false });
            add.inputs.ITEM.block = read.id;
            const ruby = generate(target.sprite);
            expect(ruby).toContain('  @h.each do |key, value|\n    @r.push(value)\n  end');
            expect(await run(target)).toEqual(['2', '3']);
            expect(await run(await open(ruby))).toEqual(['2', '3']);
        });
    }

    test('each of a hash put on something else has no parameter: it does not run', async () => {
        const placed = await put([FLAG, eachPair(null, [PUSH_ITEM])]);
        const ruby = generate(placed.sprite);
        expect(ruby).toBe(inVersion('when_flag_clicked do\n  "".each do\n    @r.push("")\n  end\nend'));
        expect(await run(placed)).toEqual([]);
        expect(await run(await open(ruby))).toEqual([]);
    });
});
