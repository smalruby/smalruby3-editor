// === Smalruby: This file is Smalruby-specific (`reverse!` and others put from the palette, issue #5343) ===
/**
 * A method block put from the palette has a text in its receiver. The VM takes the text as the name of the
 * variable (or the list) to change, but the Ruby was `nil.reverse!`, which cannot be converted. The blocks are
 * run on the VM as they are, then their Ruby is converted and run, two times: the values must be the same.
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

// The inputs of a saved project
const text = (value) => [1, [10, value]];
const variableR = [3, [12, 'r', 'vr'], [10, 'hello']];
const listA = [3, [13, 'a', 'la'], [10, 'list']];
const RETURN = 'RETURN';
const OPCODES = { RETURN: 'smalrubyRuby_returnValue', TRUTHY: 'smalrubyRuby_returnValueTruthy' };

const statement = (opcode, fields, inputs = {}) => ({
    opcode,
    fields: Object.fromEntries(
        Object.entries(fields).map(([name, value]) => [name, [value, null].flat().slice(0, 2)]),
    ),
    inputs,
});
const method = (kind, name, receiver, ...args) =>
    statement(
        `smalrubyRuby_${kind}Method`,
        { METHOD: name },
        { RECEIVER: receiver, ...Object.fromEntries(args.map((arg, i) => [`ARG${i + 1}`, text(arg)])) },
    );
const string = (name, receiver, ...args) => method('string', name, receiver, ...args);
const array = (name, receiver) => method('array', name, receiver);
const saveReturn = {
    opcode: 'data_setvariableto',
    fields: { VARIABLE: ['got', 'vgot'] },
    inputs: { VALUE: RETURN },
};
const moveReturn = { opcode: 'motion_movesteps', fields: {}, inputs: { STEPS: RETURN } };
const moveOne = { opcode: 'motion_movesteps', fields: {}, inputs: { STEPS: [1, [4, '1']] } };
const ifTruthy = {
    opcode: 'control_if',
    fields: {},
    inputs: { CONDITION: 'TRUTHY', SUBSTACK: moveOne },
};
const setListB = statement('smalrubyRuby_setListToReturnValue', { LIST_NAME: 'b' });

/** The blocks of a script under a green flag. `RETURN` in an input is a "return value" block, `TRUTHY` "return value truthy?". */
const scriptOf = (statements) => {
    const blocks = {};
    const all = [{ opcode: 'event_whenflagclicked', fields: {}, inputs: {} }, ...statements];
    all.forEach((spec, i) => {
        const inputs = Object.fromEntries(
            Object.entries(spec.inputs).map(([name, input]) => {
                if (Array.isArray(input)) return [name, input];
                const id = `r${i}${name}`;
                blocks[id] = {
                    ...(input.opcode ? input : { opcode: OPCODES[input], fields: {}, inputs: {} }),
                    next: null,
                    parent: `b${i}`,
                    shadow: false,
                    topLevel: false,
                };
                if (['CONDITION', 'SUBSTACK'].includes(name)) return [name, [2, id]];
                return [name, [3, id, name === 'STEPS' ? [4, '10'] : [10, '']]];
            }),
        );
        blocks[`b${i}`] = {
            ...spec,
            inputs,
            next: i + 1 < all.length ? `b${i + 1}` : null,
            parent: i > 0 ? `b${i - 1}` : null,
            shadow: false,
            topLevel: i === 0,
            ...(i === 0 ? { x: 0, y: 0 } : {}),
        };
    });
    return blocks;
};

const SPRITE = {
    variables: { vr: ['r', 'AB'], vgot: ['got', 'none'], vsame: ['same', 'cd'] },
    lists: { la: ['a', ['3', '1', '2']], lb: ['b', ['x']], lsame: ['same', ['5', '4']] },
};
const STAGE = {
    variables: { vg: ['g', 'xyz'], vboth: ['both', 'stage'] },
    lists: { lg: ['h', ['b', 'a']] },
};

let vm;
const load = async (blocks, sprite = {}) => {
    vm = new VM();
    await vm.loadProject({
        targets: [
            targetJson(true, 'Stage', STAGE),
            targetJson(false, 'Sprite1', {
                variables: { ...SPRITE.variables, ...sprite.variables },
                lists: SPRITE.lists,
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

/** The values of the variables and lists after the green flag, but not of the `@_ret1` that the Ruby adds. */
const runValues = (target) => {
    vm.runtime.currentStepTime = 1000 / 30;
    vm.greenFlag();
    // The scripts have no wait: a few steps are enough, without the timer of the VM
    for (let i = 0; i < 5; i++) vm.runtime._step();
    const valuesOf = (one) =>
        Object.fromEntries(
            Object.values(one.variables)
                .filter((v) => !v.name.startsWith('_ret'))
                .map((v) => [
                    `${v.name}${v.type === 'list' ? ' (list)' : ''}`,
                    Array.isArray(v.value) ? v.value.map(String) : String(v.value),
                ]),
        );
    const values = { sprite: valuesOf(target), stage: valuesOf(vm.runtime.getTargetForStage()), x: target.x };
    vm.stopAll();
    vm.runtime.quit();
    return values;
};
const toRuby = (target, version) => {
    RubyGenerator.currentTarget = target;
    return RubyGenerator.targetToCode(target, { version }).trim();
};
const body = (ruby) =>
    ruby
        .split('\n')
        .slice(1, -1)
        .map((line) => line.replace(/^ {2}/, ''))
        .join('\n');

/** The values and the Ruby of the blocks. The Ruby is converted and run two times, with the same result. */
const expectSameAfterConverting = async (statements, version, sprite) => {
    const blocksTarget = await load(scriptOf(statements), sprite);
    const ruby = toRuby(blocksTarget, version);
    const values = runValues(blocksTarget);
    expect(ruby).not.toContain('nil');
    let code = ruby;
    for (let i = 0; i < 2; i++) {
        const target = await load({}, sprite);
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        code = toRuby(target, version);
        expect(code).toBe(ruby);
        expect(runValues(target)).toEqual(values);
    }
    return { ruby: body(ruby), values };
};

describe.each(['1', '2'])('a method that changes its receiver, put from the palette (Ruby v%s)', (version) => {
    const listOf = (name) => (version === '1' ? `list("${name}")` : name);

    // [name, block, Ruby, the variable or list that it changes, its value]
    test.each([
        ['reverse!', string('reverse!', text('r')), '@r.reverse!', 'r', 'BA'],
        ['delete!', string('delete!', text('r'), 'A'), '@r.delete!("A")', 'r', 'B'],
        ['gsub!', string('gsub!', text('r'), 'A', 'C'), '@r.gsub!("A", "C")', 'r', 'CB'],
        ['sort! of a list', array('sort!', text('a')), '@a.sort!', 'a (list)', ['1', '2', '3']],
        ['reverse! of a list', array('reverse!', text('a')), '@a.reverse!', 'a (list)', ['2', '1', '3']],
    ])('%s with a name', async (_name, block, expected, changed, value) => {
        const { ruby, values } = await expectSameAfterConverting([block], version);
        expect(ruby).toBe(expected);
        expect(values.sprite[changed]).toEqual(value);
    });

    test('a variable and a list for all sprites', async () => {
        const { ruby, values } = await expectSameAfterConverting(
            [string('reverse!', text('g')), array('sort!', text('h'))],
            version,
        );
        expect(ruby).toBe('$g.reverse!\n$h.sort!');
        expect(values.stage).toMatchObject({ g: 'zyx', 'h (list)': ['a', 'b'] });
    });

    test.each([
        ['reverse!', string('reverse!', text('hello'))],
        ['delete!', string('delete!', text('hello'), 'l')],
        ['gsub!', string('gsub!', text('hello'), 'l', 'r')],
        ['sort! of a list', array('sort!', text('list'))],
        ['reverse! of a list', array('reverse!', text('list'))],
        // The VM looks for a variable for a String, and for a list for an Array
        ['reverse! with the name of a list', string('reverse!', text('a'))],
        ['sort! with the name of a variable', array('sort!', text('r'))],
        ['an empty text', string('reverse!', text(''))],
    ])('%s with a text that is no name writes nothing', async (_name, block) => {
        const before = runValues(await load({}));
        const { ruby, values } = await expectSameAfterConverting([block, moveOne], version);
        expect(ruby).toBe('move(1)');
        expect(values).toEqual({ ...before, x: 1 });
    });

    test('nothing is written for the block by itself', async () => {
        const target = await load(scriptOf([string('reverse!', text('hello'))]));
        expect(body(toRuby(target, version))).toBe('');
    });

    // Reading the value: the variable after it is changed
    test.each([
        ['reverse!', [string('reverse!', text('r')), saveReturn], '@r.reverse!\n@got = @r', 'BA'],
        [
            'sort! of a list',
            [array('sort!', text('a')), saveReturn],
            `@a.sort!\n@got = ${listOf('@a')}.join(" ")`,
            '1 2 3',
        ],
        [
            'a chain',
            [string('reverse!', text('r')), string('downcase', RETURN), saveReturn],
            '@r.reverse!\n@got = @r.downcase',
            'ba',
        ],
        ['a text that is no name', [string('reverse!', text('hello')), saveReturn], '@got = ""', ''],
        [
            'a text that is no name, after another method',
            [string('upcase', text('ab')), string('reverse!', text('hello')), saveReturn],
            '"ab".upcase\n@got = ""',
            '',
        ],
        ['a list that is not there', [array('sort!', text('list')), saveReturn], '@got = ""', ''],
    ])('the return value of %s', async (_name, statements, expected, got) => {
        const { ruby, values } = await expectSameAfterConverting(statements, version);
        expect(ruby).toBe(expected);
        expect(values.sprite.got).toBe(got);
    });

    test('the return value where a number goes', async () => {
        const { ruby } = await expectSameAfterConverting([string('reverse!', text('hello')), moveReturn], version);
        expect(ruby).toBe('move(0)');
    });

    test.each([
        ['reverse!', string('reverse!', text('r')), '@r.reverse!\nif @r != ""\n  move(1)\nend', 1],
        // An empty text is false for the block, but `if @r` is true for it
        ['delete! of all', string('delete!', text('r'), 'AB'), '@r.delete!("AB")\nif @r != ""\n  move(1)\nend', 0],
        [
            'sort! of a list',
            array('sort!', text('a')),
            `@a.sort!\nif ${listOf('@a')}.join(" ") != ""\n  move(1)\nend`,
            1,
        ],
        ['a text that is no name', string('reverse!', text('hello')), 'if false\n  move(1)\nend', 0],
    ])('return value truthy? of %s', async (_name, block, expected, x) => {
        const target = await load(scriptOf([block, ifTruthy]));
        const ruby = toRuby(target, version);
        expect(body(ruby)).toBe(expected);
        expect(runValues(target).x).toBe(x);
        const converted = await load({});
        const converter = await targetCodeToBlocks(vm, converted, ruby, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        expect(runValues(converted).x).toBe(x);
    });

    const oneItem = (item) => (version === '1' ? `list("@b").clear\nlist("@b").push(${item})` : `@b = [${item}]`);
    test.each([
        ['reverse!', string('reverse!', text('r')), `@r.reverse!\n${oneItem('@r')}`, ['BA']],
        ['sort!', array('sort!', text('a')), `@a.sort!\n${oneItem(`${listOf('@a')}.join(" ")`)}`, ['1 2 3']],
        ['a text that is no name', string('reverse!', text('hello')), oneItem('""'), ['']],
    ])('set list to the return value of %s', async (_name, block, expected, items) => {
        const { ruby, values } = await expectSameAfterConverting([block, setListB], version);
        expect(ruby).toBe(expected);
        expect(values.sprite['b (list)']).toEqual(items);
    });

    test('set the same list to the return value of sort!', async () => {
        const setListA = statement('smalrubyRuby_setListToReturnValue', { LIST_NAME: 'a' });
        const { values } = await expectSameAfterConverting([array('sort!', text('a')), setListA], version);
        expect(values.sprite['a (list)']).toEqual(['1 2 3']);
    });

    test('no list chosen after a text that is no name', async () => {
        const noList = statement('smalrubyRuby_setListToReturnValue', { LIST_NAME: ' ' });
        const target = await load(scriptOf([string('reverse!', text('hello')), noList, moveOne]));
        expect(body(toRuby(target, version))).toBe('move(1)');
    });

    // The VM changes the one of the sprite first
    test('a variable of the sprite and one for all sprites with the same name', async () => {
        const target = await load(scriptOf([string('reverse!', text('both'))]), {
            variables: { vmine: ['both', 'mine'] },
        });
        expect(body(toRuby(target, version))).toBe('@both.reverse!');
        const values = runValues(target);
        expect(values.sprite.both).toBe('enim');
        expect(values.stage.both).toBe('stage');
    });

    test.each([
        ['reverse!', '@_same_list_.reverse!', ['4', '5']],
        ['sort!', '@_same_list_.sort!', ['4', '5']],
    ])('%s of a list with the same name as a variable', async (name, expected, items) => {
        const { ruby, values } = await expectSameAfterConverting([array(name, text('same'))], version);
        expect(ruby).toBe(expected);
        expect(values.sprite).toMatchObject({ same: 'cd', 'same (list)': items });
    });

    // The method of the subject of a `case` is changed in its menu, on the blocks screen
    test.each([
        ['a variable', 'r', 'reverse!', '@r.reverse!\n', '@r'],
        ['no name', 'hello', 'reverse!', '', '""'],
    ])('the subject of a case is changed to reverse! of %s', async (_name, name, changed, line, subject) => {
        const target = await load({});
        const event = version === '1' ? 'self.when(:flag_clicked)' : 'when_flag_clicked';
        const code = `${event} do\n  case "${name}".reverse\n  when "x"\n    move(1)\n  end\nend`;
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        await converter.apply();
        const block = Object.values(target.blocks._blocks).find((b) => b.opcode === 'smalrubyRuby_stringMethod');
        block.fields.METHOD.value = changed;
        const ruby = toRuby(target, version);
        expect(body(ruby).startsWith(line)).toBe(true);
        expect(body(ruby)).toContain(subject);
        expect(body(ruby)).not.toMatch(/(?:case|if|==) *$/m);
        const again = await targetCodeToBlocks(vm, await load({}), ruby, null, { version });
        expect(again.errors).toEqual([]);
    });

    test.each(['"ab".reverse!', '"ab".delete!("a")', '"ab".gsub!("a", "b")', '"ab".upcase.sort!'])(
        '%s in the Ruby tab is an error with what to do',
        async (code) => {
            const converter = await targetCodeToBlocks(vm, await load({}), code, null, { version });
            expect(converter.errors).toHaveLength(1);
            expect(converter.errors[0].text).toContain('changes a variable or a list');
        },
    );

    // Version 1 has no array: its error tells to use `list()`
    test('a method of an array in version 1 is an error with what to do', async () => {
        const converter = await targetCodeToBlocks(vm, await load({}), '@a.first', null, { version });
        const texts = converter.errors.map(({ text: message }) => message);
        if (version === '1') {
            expect(texts).toEqual([expect.stringContaining('Array syntax is only available in Ruby version 2')]);
        } else {
            expect(texts).toEqual([]);
        }
    });

    // The VM takes the value of the block as the name, which Ruby cannot say: an error that tells what to do
    test.each([
        ['a variable', string('reverse!', variableR), '@r.to_s.reverse!', 'reverse!'],
        ['a list', array('sort!', listA), `${listOf('@a')}.to_s.sort!`, 'sort!'],
        [
            'a return value',
            [string('upcase', text('ab')), string('delete!', RETURN, 'A')],
            '"ab".upcase.to_s.delete!("A")',
            'delete!',
        ],
        [
            'the return value of a variable that was changed',
            [string('reverse!', text('r')), string('reverse!', RETURN)],
            '@r.reverse!\n@r.to_s.reverse!',
            'reverse!',
        ],
    ])('%s in the receiver is an error with what to do', async (_name, blocks, expected, name) => {
        const target = await load(scriptOf([blocks].flat()));
        const ruby = toRuby(target, version);
        expect(body(ruby)).toBe(expected);
        const values = runValues(target);
        expect(values.sprite['a (list)']).toEqual(['3', '1', '2']);

        const converter = await targetCodeToBlocks(vm, await load({}), ruby, null, { version });
        expect(converter.errors).toHaveLength(1);
        const [error] = converter.errors;
        expect(error.row).toBe(expected.split('\n').length);
        expect(error.text).toContain(`"${name}"`);
        expect(error.text).toContain(`@a.${name}`);
    });
});
