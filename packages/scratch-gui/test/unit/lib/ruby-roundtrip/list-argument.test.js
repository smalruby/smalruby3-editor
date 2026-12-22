// === Smalruby: This file is Smalruby-specific (an array passed to a method's parameter, issue #2665) ===
/**
 * An array passed to a parameter of a method (`goukei(@a)`) is a list in the method (`data[i]`,
 * `data.length`), not the contents of the list joined into a string (issue #2665). The blocks copy
 * the array into the list of the parameter (`_data_<scope>_`) before the call, and the Ruby comes back
 * as written.
 */
import VM from '@smalruby/scratch-vm';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import {
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const GOUKEI = [
    'def goukei(data)',
    '  @s = 0',
    '  @i = 0',
    '  while @i <= data.length - 1',
    '    @s = @s + data[@i]',
    '    @i += 1',
    '  end',
    '  return @s',
    'end',
];

describe('Ruby Roundtrip: an array to a parameter (#2665)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    test.each([
        ['a value call', [...GOUKEI, '', '@_array_Data_ = [10, 20, 30]', '@r = goukei(@_array_Data_)']],
        ['a statement call', ['def f(a)', '  say(a[0])', 'end', '', '@b = [1, 2]', 'f(@b)']],
        ['a global list', ['def f(a)', '  say(a.length)', 'end', '', '$b = [1, 2]', 'f($b)']],
        ['a list and a number', ['def f(a, n)', '  say(a[n])', 'end', '', '@b = [1, 2]', 'f(@b, 1)']],
        [
            'the parameter passed on to another method',
            [
                ...GOUKEI,
                '',
                'def heikin(data)',
                '  return goukei(data) / data.length',
                'end',
                '',
                '@b = [1, 2]',
                '@r = heikin(@b)',
            ],
        ],
        ['the whole list in the method', ['def f(a)', '  say(a)', '  a.push(3)', 'end', '', '@b = [1, 2]', 'f(@b)']],
        ['a call before the def', ['@b = [1, 2]', 'f(@b)', '', 'def f(a)', '  say(a[0])', 'end']],
        [
            'a call in the condition of elsif',
            [
                'def f(a)',
                '  return a.length',
                'end',
                '',
                '@b = [1, 2]',
                'if f(@b) > 2',
                '  @r = 1',
                'elsif f(@b) > 1',
                '  @r = 2',
                'end',
            ],
        ],
        ['a local array (#3542)', [...GOUKEI, '', 'a = [10, 20, 30]', '@r = goukei(a)']],
        ['a local array in an event', [...GOUKEI, '', 'when_flag_clicked do', '  a = [1, 2]', '  goukei(a)', 'end']],
        [
            'a local array and an instance one',
            ['def f(a)', '  say(a[0])', 'end', '', '@b = [1, 2]', 'b = [3, 4]', 'f(@b)', 'f(b)'],
        ],
        [
            'a local array of another method',
            ['def f(a)', '  say(a[0])', 'end', '', 'def g', '  a = [1, 2]', '  f(a)', 'end', '', 'g'],
        ],
        [
            'a block parameter with the name of a local array is not the array',
            ['def f(x)', '  say(x)', 'end', '', 'a = [1, 2]', '@b = [3, 4]', '@b.each do |a|', '  f(a)', 'end'],
        ],
        ['a local string', ['def f(x)', '  say(x[0])', 'end', '', 'a = "abc"', 'f(a)']],
    ])('%s', async (_name, lines) => {
        const code = lines.join('\n');
        const expected = code.startsWith('@b = [1, 2]\nf(@b)\n')
            ? ['def f(a)', '  say(a[0])', 'end', '', '@b = [1, 2]', 'f(@b)'].join('\n')
            : code;
        await expectRoundTrip(converter, target, code, expected);
    });

    test('the method reads the list of the parameter', async () => {
        await expectRoundTrip(
            converter,
            target,
            ['def f(a)', '  say(a[0])', 'end', '', '@b = [1, 2]', 'f(@b)'].join('\n'),
        );
        const blocks = Object.values(target.blocks._blocks);
        const lists = Object.values(target.variables)
            .filter((v) => v.type === 'list')
            .map((v) => v.name);
        expect(lists.sort()).toEqual(['_a_2_', 'b']);
        expect(blocks.filter((b) => b.opcode === 'operator_letter_of')).toEqual([]);
        const item = blocks.find((b) => b.opcode === 'data_itemoflist' && b.fields.LIST.value === '_a_2_');
        expect(item).toBeTruthy();
        // The copy before the call: delete all of the list, then add the items of `@b` one by one
        const call = blocks.find((b) => b.opcode === 'procedures_call');
        const deleteAll = blocks.find((b) => b.opcode === 'data_deletealloflist' && b.fields.LIST.value === '_a_2_');
        const repeat = blocks.find((b) => b.opcode === 'control_repeat');
        expect(deleteAll.next).toBe(repeat.id);
        expect(repeat.next).toBe(call.id);
    });

    test.each([
        ['a local array (#3542)', 'def f(x)', 'a = [1, 2]', 'f(a)', '_a_1_'],
        ['a local array to def self.f', 'def self.f(x)', 'a = [1, 2]', 'f(a)', '_a_1_'],
        ['an instance array to def self.f', 'def self.f(x)', '@a = [1, 2]', 'self.f(@a)', 'a'],
        ['a local array of a name in camelCase', 'def f(x)', 'myList = [1, 2]', 'f(myList)', '_my_list_1_'],
    ])('the method reads the copy of %s', async (_name, def, assignment, call, source) => {
        const code = [def, '  say(x[0])', 'end', '', assignment, call].join('\n');
        expect(await converter.targetCodeToBlocks(target, code)).toBeTruthy();
        await converter.applyTargetBlocks(target);
        const blocks = Object.values(target.blocks._blocks);
        expect(blocks.filter((b) => b.opcode === 'operator_letter_of')).toEqual([]);
        const itemLists = blocks.filter((b) => b.opcode === 'data_itemoflist').map((b) => b.fields.LIST.value);
        expect(itemLists.sort()).toEqual([source, '_x_2_'].sort());
        const read = blocks.find((b) => b.opcode === 'data_listcontents');
        expect(read.fields.LIST.value).toBe(source);
    });

    test('a block parameter with the name of a local array passes the item (#3542)', async () => {
        const code = ['def f(x)', '  say(x)', 'end', '', 'a = [1, 2]', '@b = [3]', '@b.each do |a|', '  f(a)', 'end'];
        await expectRoundTrip(converter, target, code.join('\n'));
        const lists = Object.values(target.variables).filter((v) => v.type === 'list');
        expect(lists.map((v) => v.name).sort()).toEqual(['_a_1_', 'b']);
    });

    test('a number to an array parameter is an error', async () => {
        const code = ['def f(a)', '  say(a[0])', 'end', '', '@b = [1, 2]', 'f(@b)', 'f(3)'].join('\n');
        const result = await converter.targetCodeToBlocks(target, code);
        expect(result).toBe(false);
        expect(converter.errors[0].row).toBe(6);
    });

    test.each([
        ['a local array', 'def f(x)', 'a = [1, 2]', 'f(a)'],
        ['an instance array to def self.f', 'def self.f(x)', '@a = [1, 2]', 'self.f(@a)'],
    ])('a number to a parameter that gets %s is an error (#3542)', async (_name, def, assignment, call) => {
        const code = [def, '  say(x)', 'end', '', assignment, call, 'f(3)'].join('\n');
        expect(await converter.targetCodeToBlocks(target, code)).toBeFalsy();
        expect(converter.errors.map((e) => e.row)).toEqual([6]);
        expect(converter.errors[0].text).toContain('gets an array in another call');
    });

    test('an array literal to an array parameter asks for a variable that holds an array', async () => {
        const code = ['def f(a)', '  say(a[0])', 'end', '', '@b = [1, 2]', 'f(@b)', 'f([1, 2])'].join('\n');
        const result = await converter.targetCodeToBlocks(target, code);
        expect(result).toBe(false);
        expect(converter.errors[0].row).toBe(6);
        expect(converter.errors[0].text).toMatch(/variable that holds an array/);
    });
});

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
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
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('an array to a parameter when the blocks run (#2665)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const run = async (code) => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        vm.start();
        vm.greenFlag();
        await sleep(500);
        return sprite;
    };

    const valueOf = (sprite, name) => sprite.lookupVariableByNameAndType(name, '').value;

    test('the sum of the items with two digits', async () => {
        const sprite = await run(
            [
                ...GOUKEI,
                '',
                'def heikin(data)',
                '  return goukei(data) / data.length',
                'end',
                '',
                'when_flag_clicked do',
                '  @a = [10, 20, 30]',
                '  @r = goukei(@a)',
                '  @h = heikin(@a)',
                'end',
            ].join('\n'),
        );
        expect(Number(valueOf(sprite, 'r'))).toBe(60);
        expect(Number(valueOf(sprite, 'h'))).toBe(20);
        // The array of the caller is not changed
        expect(sprite.lookupVariableByNameAndType('a', 'list').value.map(String)).toEqual(['10', '20', '30']);
    }, 20000);

    test('a local array, with def and def self (#3542)', async () => {
        const sprite = await run(
            [
                ...GOUKEI,
                '',
                'def self.nagasa(data)',
                '  return data.length',
                'end',
                '',
                'def naka',
                '  a = [100, 200]',
                '  return goukei(a)',
                'end',
                '',
                'when_flag_clicked do',
                '  a = [10, 20, 30]',
                '  @b = [1, 2]',
                '  @r = goukei(a)',
                '  @n = self.nagasa(a)',
                '  @m = self.nagasa(@b)',
                '  @i2 = goukei(@b)',
                '  @k = naka',
                'end',
            ].join('\n'),
        );
        const values = ['r', 'n', 'm', 'i2', 'k'].map((name) => Number(valueOf(sprite, name)));
        expect(values).toEqual([60, 3, 2, 3, 300]);
    }, 20000);

    test('the program of the Japanese tab', async () => {
        const ja = [
            '関数 goukei(data):',
            '    s = 0',
            '    i を 0 から 要素数(data) - 1 まで 1 ずつ増やしながら繰り返す:',
            '        s = s + data[i]',
            '    s を返す',
            'Data = [10, 20, 30]',
            'kekka = goukei(Data)',
        ].join('\n');
        const ruby = dnclToRuby(ja).ruby.replace(/^(@_array_Data_ =.*\n@kekka =.*)$/m, (body) =>
            ['when_flag_clicked do', ...body.split('\n').map((l) => `  ${l}`), 'end'].join('\n'),
        );
        const sprite = await run(ruby);
        expect(Number(valueOf(sprite, 'kekka'))).toBe(60);
    }, 20000);
});
