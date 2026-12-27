// === Smalruby: This file is Smalruby-specific (a value that is not an array, put in a list, issue #5339) ===
/**
 * "set list [a] to return value" put after a method that returns no array (`upcase`) makes a list of one item.
 * The Ruby was `@a = "ab".upcase`, a variable, so the other uses of the list were an error. The blocks are run
 * on the VM as they are, then their Ruby is converted and run: the lists must be the same.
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
const number = (value) => [1, [4, value]];
const variable = [3, [12, 'x', 'vx'], [10, '']];
const listB = [3, [13, 'b', 'lb'], [10, '']];
const listA = [3, [13, 'a', 'la'], [10, '']];

const method = (kind, name, receiver, ...args) => ({
    opcode: `smalrubyRuby_${kind}Method`,
    fields: { METHOD: [name, null], ...(typeof receiver === 'string' ? { RECEIVER: [receiver, null] } : {}) },
    inputs: {
        ...(typeof receiver === 'string' ? {} : { RECEIVER: receiver }),
        ...Object.fromEntries(args.map((arg, i) => [`ARG${i + 1}`, arg])),
    },
});
const string = (name, receiver, ...args) => method('string', name, receiver, ...args);
const array = (name, receiver, ...args) => method('array', name, receiver, ...args);
const after = (name, kind = string, ...args) => ({ ...kind(name, [], ...args), readsReturnValue: true });
const moveOne = { opcode: 'motion_movesteps', fields: {}, inputs: { STEPS: [1, [4, '1']] } };
const setList = { opcode: 'smalrubyRuby_setListToReturnValue', fields: { LIST_NAME: ['a', null] }, inputs: {} };

/** The blocks of a script under a green flag: the statements, "set list [a] to return value", then the others. */
const scriptOf = (statements, blocksAfter = []) => {
    const blocks = {};
    const all = [{ opcode: 'event_whenflagclicked', fields: {}, inputs: {} }, ...statements, setList, ...blocksAfter];
    all.forEach(({ readsReturnValue, ...spec }, i) => {
        const inputs = { ...spec.inputs };
        if (readsReturnValue) {
            inputs.RECEIVER = [3, `r${i}`, [10, '']];
            blocks[`r${i}`] = {
                opcode: 'smalrubyRuby_returnValue',
                fields: {},
                inputs: {},
                next: null,
                parent: `b${i}`,
                shadow: false,
                topLevel: false,
            };
        }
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

const DATA = {
    variables: { vx: ['x', 'cd'] },
    lists: { la: ['a', ['50', '60']], lb: ['b', ['3', '10', '3 1']], le: ['e', []] },
};

let vm;
const load = async (blocks) => {
    vm = new VM();
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1', { ...DATA, blocks })],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const target = vm.runtime.targets.find((t) => t.getName() === 'Sprite1');
    vm.setEditingTarget(target.id);
    setupRubyGenerator();
    return target;
};
const runList = (target) => {
    vm.runtime.currentStepTime = 1000 / 30;
    vm.greenFlag();
    // The scripts have no wait: a few steps are enough, without the timer of the VM
    for (let i = 0; i < 5; i++) vm.runtime._step();
    const items = target.lookupVariableByNameAndType('a', 'list').value.map(String);
    vm.stopAll();
    vm.runtime.quit();
    return items;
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

// [name, statements before the block, items of the list, Ruby (version 2), Ruby (version 1)]
const v1 = (value) => `list("@a").clear\nlist("@a").push(${value})`;
const same = (value) => [`@a = [${value}]`, v1(value)];
const CASES = [
    ['upcase', [string('upcase', text('ab'))], ['AB'], ...same('"ab".upcase')],
    ['upcase of an empty text', [string('upcase', text(''))], [''], ...same('"".upcase')],
    ['downcase', [string('downcase', variable)], ['cd'], ...same('@x.downcase')],
    ['reverse of a text', [string('reverse', text('ab'))], ['ba'], ...same('"ab".reverse')],
    ['delete', [string('delete', text('ab'), text('a'))], ['b'], ...same('"ab".delete("a")')],
    ['gsub', [string('gsub', text('ab'), text('a'), text('c'))], ['cb'], ...same('"ab".gsub("a", "c")')],
    ['*', [string('*', text('ab'), text('3'))], ['ababab'], ...same('"ab" * "3"')],
    ['empty? of a text', [string('empty?', text('ab'))], ['false'], ...same('"ab".empty?')],
    [
        'reverse! of a variable',
        [string('reverse!', 'x')],
        ['dc'],
        '@x.reverse!\n@a = [@x]',
        `@x.reverse!\n${v1('@x')}`,
    ],
    ['first', [array('first', listB)], ['3'], '@a = [@b.first]', v1('list("@b").first')],
    ['last', [array('last', listB)], ['3 1'], '@a = [@b.last]', v1('list("@b").last')],
    ['max', [array('max', text('3 10'))], ['10'], ...same('"3 10".max')],
    ['min', [array('min', text('3 10'))], ['3'], ...same('"3 10".min')],
    ['join', [array('join', listB, text('-'))], ['3-10-3 1'], '@a = [@b.join("-")]', v1('list("@b").join("-")')],
    ['empty? of a list', [array('empty?', listB)], ['false'], '@a = [@b.empty?]', v1('list("@b").empty?')],
    [
        'a chain',
        [string('split', text('a:b'), text(':')), after('first', array), after('upcase')],
        ['A'],
        ...same('"a:b".split(":").first.upcase'),
    ],
    [
        'a block between',
        [string('upcase', text('ab')), moveOne],
        ['AB'],
        `"ab".upcase\nmove(1)\n@a = ["ab".upcase]`,
        `"ab".upcase\nmove(1)\n${v1('"ab".upcase')}`,
    ],
    // The list is emptied before the item is put in it
    ['first of the same list', [array('first', listA)], ['50'], '@a = [@a.first]', temp('list("@a").first')],
    [
        'empty? of the same list',
        [array('empty?', listA)],
        ['false'],
        '@_ret1 = @a.empty?\n@a = [@_ret1]',
        temp('list("@a").empty?'),
    ],
    [
        'a chain from the same list',
        [array('first', listA), after('upcase')],
        ['50'],
        '@a = [@a.first.upcase]',
        temp('list("@a").first.upcase'),
    ],
    [
        'an item of the same list',
        [array('reverse', listA), after('[]', array, number('0'))],
        ['60'],
        '@_ret1 = @a.reverse.join(" ").split(" ")[0]\n@a = [@_ret1]',
        temp('list("@a").reverse.join(" ").split(" ")[0]'),
    ],
    [
        'an item of a text that a method returns',
        [string('upcase', text('ab cd')), after('[]', array, number('1'))],
        ['CD'],
        ...same('"ab cd".upcase.split(" ")[1]'),
    ],
    [
        'sort! of a list',
        [array('sort!', 'b')],
        ['10 3 3 1'],
        '@b.sort!\n@a = [@b.join(" ")]',
        `@b.sort!\n${v1('list("@b").join(" ")')}`,
    ],
    // An array
    [
        'split',
        [string('split', text('1:2'), text(':'))],
        ['1', '2'],
        '@a = "1:2".split(":")',
        replace('"1:2".split(":")'),
    ],
    ['sort', [array('sort', text('b a'))], ['a', 'b'], '@a = "b a".sort', replace('"b a".sort')],
    [
        'reverse of a list',
        [array('reverse', listB)],
        ['3 1', '10', '3'],
        '@a = @b.reverse',
        replace('list("@b").reverse'),
    ],
    [
        'reverse of split',
        [string('split', text('1:2'), text(':')), after('reverse', array)],
        ['2', '1'],
        '@a = "1:2".split(":").reverse',
        replace('"1:2".split(":").reverse'),
    ],
    // `reverse` and `[]` of an array, whose receiver is a text: in Ruby they would be the ones of a String
    [
        'reverse of the items in a text',
        [array('reverse', text('ab cd'))],
        ['cd', 'ab'],
        '@a = "ab cd".split(" ").reverse',
        replace('"ab cd".split(" ").reverse'),
    ],
    [
        '[] of the items in a text',
        [array('[]', text('ab cd'), number('1'))],
        ['cd'],
        ...same('"ab cd".split(" ")[1]'),
    ],
];

function replace(value) {
    return `list("@a").replace(${value})`;
}
function temp(value) {
    return `@_ret1 = ${value}\n${v1('@_ret1')}`;
}

describe.each(['1', '2'])('set list to return value, on the VM (Ruby v%s)', (version) => {
    test.each(CASES)('%s', async (_name, statements, items, ruby2, ruby1) => {
        const blocksTarget = await load(scriptOf(statements));
        const ruby = toRuby(blocksTarget, version);
        expect(runList(blocksTarget)).toEqual(items);
        expect(body(ruby)).toBe(version === '1' ? ruby1 : ruby2);

        const target = await load({});
        // The list is read as a list too, as in the issue
        const read = version === '1' ? '@r = list("@a")[1]' : '@r = @a[0]';
        const code = ruby.replace(/\nend$/, `\n  ${read}\nend`);
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        expect(toRuby(target, version)).toBe(code);
        expect(runList(target)).toEqual(items);
        expect(String(target.lookupVariableByNameAndType('r', '').value)).toBe(items[0]);
    });
});

// The value is read again after it is put in the list. `*` in the parentheses of a line (`push("ab" * "3")`) is
// not a method block, so the line must stay as it is.
describe.each(['1', '2'])('the return value read after the list is set (Ruby v%s)', (version) => {
    test.each([
        ['set list', setList, ['ababab'], same('"ab" * "3"')],
        ['a method', [after('upcase'), setList], ['ABABAB'], same('("ab" * "3").upcase')],
    ])('* and then %s', async (_name, blocksAfter, items, ruby) => {
        const [ruby2, ruby1] = same('"ab" * "3"');
        const target = await load(scriptOf([string('*', text('ab'), text('3'))], [blocksAfter].flat()));
        const code = toRuby(target, version);
        expect(runList(target)).toEqual(items);
        expect(body(code)).toBe(version === '1' ? `${ruby1}\n${ruby[1]}` : `${ruby2}\n${ruby[0]}`);

        const converted = await load({});
        const converter = await targetCodeToBlocks(vm, converted, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        expect(toRuby(converted, version)).toBe(code);
        expect(runList(converted)).toEqual(items);
    });
});
