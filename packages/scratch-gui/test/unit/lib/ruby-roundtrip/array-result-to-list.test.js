// === Smalruby: This file is Smalruby-specific (an array that a method returns becomes a list) ===
/**
 * A variable set to what `split` (`sort`, `reverse`, `lines`, `keys`, `values`) returns is a list, as in
 * Ruby (issue #5039). It was one string (the items joined with a space), so `$a[0]` was the first letter.
 * The blocks run on the VM of this repository (`src`), not on a built one.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import {
    blockTrees,
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

// uuid is an ES module, which jest does not transform; the VM needs it for the ids of a game or a device only
jest.mock('uuid', () => ({ v4: () => 'uuid' }), { virtual: true });

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const setup = (version = '2') => {
    const { target, stage, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    return { target, stage, converter: makeConverter(target, runtime, { version }) };
};

const SET_LIST = 'smalrubyRuby_setListToReturnValue';

describe('the blocks of an array that a method returns', () => {
    test('$a = "10:3".split(":") is the method block and the block that sets the list', async () => {
        const { target, stage, converter } = setup();
        expect(await converter.targetCodeToBlocks(target, '$a = "10:3".split(":")')).toBe(true);
        await converter.applyTargetBlocks(target);
        const trees = blockTrees(target);
        expect(trees).toHaveLength(1);
        expect(trees[0].fields.METHOD).toBe('split');
        expect(trees[0].next).toEqual({
            opcode: SET_LIST,
            fields: { LIST_NAME: 'a' },
            inputs: {},
            comment: undefined,
            next: null,
        });
        // No block is left alone, and there is only the list
        expect(Object.values(target.blocks._blocks).filter((b) => !b.parent)).toHaveLength(1);
        expect(Object.values(stage.variables).map((v) => [v.name, v.type])).toEqual([['a', 'list']]);
    });

    test.each([
        ['$a', '$a = "10:3".split(":")\nsay($a[0])'],
        ['@a', '@a = "10:3".split(":")\nsay(@a[1].to_i)\nsay(@a.length)'],
        ['a local', 'a = "10:3".split(":")\nsay(a[0])\nsay(a)'],
        ['a local of a method', 'def foo(s)\n  a = s.split(":")\n  say(a[1])\nend\n\nfoo("10:3")'],
        ['a chain in the receiver', '@a = "a:b".upcase.split(":")'],
        ['a call in the separator', '@a = @x.split(":".reverse)'],
        ['koshien.goal', '$a = koshien.goal.split(":")'],
        ['push, each and first', '@a = "1:2".split(":")\n@a.push(3)\n@a.each do |x|\n  say(x)\nend\nsay(@a.first)'],
        ['a list of literals too', '@a = []\n@a = "1:2".split(":")'],
        ['sort', '@b = [3, 1]\n@a = @b.sort\nsay(@a[0])'],
        ['sort of itself', '@a = [3, 1]\n@a = @a.sort'],
        ['reverse of a list', '@b = [3, 1]\n@a = @b.reverse\nsay(@a[0])'],
        ['reverse of a list made of split', 'b = "1:2".split(":")\na = b.reverse\nsay(a[0])'],
        ['reverse of split', '@a = "10:3".split(":").reverse\nsay(@a[0])'],
        ['lines', '@a = "x\\ny".lines\nsay(@a[0])'],
        ['keys and values', '@h = {a: 1}\n@k = @h.keys\n@v = @h.values\nsay(@k[0])\nsay(@v[0])'],
        ['in a block', '3.times do\n  @a = "1:2".split(":")\n  say(@a[0])\nend'],
        ['one line of an if', 'if @x == 1\n  @a = "1:2".split(":")\nend'],
    ])('%s comes back as written', async (_name, code) => {
        const { target, converter } = setup();
        await expectRoundTrip(converter, target, code);
        expect(Object.values(target.blocks._blocks).some((b) => b.opcode === SET_LIST)).toBe(true);
    });

    test.each(['@b = [3, 1]\n@b.sort!\nsay(@b[0])', '@b = [3, 1]\n@b.reverse!', 'b = [3, 1]\nb.sort!\nsay(b[0])'])(
        'a method that changes a list comes back as written: %j',
        async (code) => {
            const { target, converter } = setup();
            await expectRoundTrip(converter, target, code);
        },
    );

    // What does not become a list
    test.each([
        ['a string set too (q4)', '@a = ""\n@a = "10:3".split(":")\nsay(@a[0])'],
        ['a number set too, later', '@a = "10:3".split(":")\n@a = 0'],
        ['+=', '@a = "10:3".split(":")\n@a += 1'],
        ['a local set to a string too', 'a = ""\na = "10:3".split(":")\nsay(a[0])'],
        ['a hash too', '@a = "10:3".split(":")\n@a = {b: 1}'],
        ['show_variable', '@a = "10:3".split(":")\nshow_variable("@a")'],
        ['reverse of a string', '@b = "abc"\n@a = @b.reverse\nsay(@a[0])'],
        ['reverse of itself', '@a = @a.reverse'],
        ['reverse of a name that stays a string', '@b = ""\n@b = "1:2".split(":")\n@a = @b.reverse'],
        ['the value of a list (out of scope)', '@b = [1, 2]\n@a = @b'],
        ['an item', '@a = "10:3".split(":")[0]'],
        ['a text of an array', '@a = @b.split(":").first'],
    ])('%s stays a variable', async (_name, code) => {
        const { target, converter } = setup();
        await rubyToBlocksToRuby(converter, target, code);
        expect(converter.errors).toEqual([]);
        expect(Object.values(target.blocks._blocks).some((b) => b.opcode === SET_LIST)).toBe(false);
    });

    test('locals of the same name in two events are a list and a string of their own', async () => {
        const code =
            'when_flag_clicked do\n  a = "10:3".split(":")\n  say(a[0])\nend\n\n' +
            'when_key_pressed("space") do\n  a = "xy"\n  say(a[0])\nend';
        const { target, converter } = setup();
        await rubyToBlocksToRuby(converter, target, code);
        const names = Object.values(target.variables).map((v) => v.type);
        expect(names.sort()).toEqual(['', 'list']);
    });

    test('the list that a method returns is given to a method of the program as an array', async () => {
        const { target, converter } = setup();
        await expectRoundTrip(converter, target, 'def foo(d)\n  say(d[0])\nend\n\n@a = "10:3".split(":")\nfoo(@a)');
    });

    test('Ruby v1 keeps the string, as it has no array', async () => {
        const { target, converter } = setup('1');
        await expectRoundTrip(converter, target, '$a = "10:3".split(":")');
        expect(blockTrees(target)[0].next.opcode).toBe('data_setvariableto');
    });

    test('Ruby v1 writes the block as replace of the list, and reads it back', async () => {
        const { target, converter } = setup('1');
        await expectRoundTrip(converter, target, 'list("$a").replace("10:3".split(":"))');
        expect(blockTrees(target)[0].next.opcode).toBe(SET_LIST);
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('on the VM', () => {
    let vm;

    const load = async ({ stage = {}, sprite = {}, others = [] } = {}) => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage', stage), targetJson(false, 'Sprite1', sprite), ...others],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const target = vm.runtime.targets.find((t) => t.getName() === 'Sprite1');
        vm.setEditingTarget(target.id);
        setupRubyGenerator();
        return target;
    };
    const apply = async (target, code, version = '2') => {
        const converter = await targetCodeToBlocks(vm, target, code, null, { version });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };
    const run = async () => {
        vm.start();
        vm.greenFlag();
        await sleep(300);
    };
    const toRuby = (target, version = '2') => {
        RubyGenerator.currentTarget = target;
        return RubyGenerator.targetToCode(target, { version }).trim();
    };
    const valueOf = (target, name, type = '') => {
        const variable = target.lookupVariableByNameAndType(name, type);
        return variable ? variable.value : null;
    };
    const flag = (...lines) => ['when_flag_clicked do', ...lines.map((l) => `  ${l}`), 'end'].join('\n');

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('$a[0] is "10", $a[1].to_i is 3 and $a.length is 2', async () => {
        const target = await load();
        await apply(
            target,
            flag(
                '$a = "10:3".split(":")',
                '@x = $a[0]',
                '@y = $a[1].to_i',
                '@n = $a.length',
                'b = "7:12".split(":")',
                '@z = b[1]',
                '@l = [10, 9, 1]',
                '@m = @l.sort',
                '@r = @m.reverse',
                '@h = {a: 5, b: 6}',
                '@v = @h.values',
                '@w = @v[1]',
                '@d = "10:3".split(":")[0].to_i',
            ),
        );
        await run();
        expect(['x', 'y', 'n', 'z', 'w', 'd'].map((name) => valueOf(target, name))).toEqual([
            '10',
            3,
            2,
            '12',
            '6',
            10,
        ]);
        expect(valueOf(target, 'm', 'list').map(String)).toEqual(['1', '9', '10']);
        expect(valueOf(target, 'r', 'list').map(String)).toEqual(['10', '9', '1']);
    }, 20000);

    test('a saved project runs the same, and comes back as written', async () => {
        const code = flag('$a = "10:3".split(":")', '@x = $a[0]', 'b = "7:12".split(":")', '@z = b[1]');
        const target = await load();
        await apply(target, code);
        const json = vm.toJSON();
        vm.runtime.quit();
        vm = new VM();
        await vm.loadProject(JSON.parse(json));
        const loaded = vm.runtime.targets.find((t) => t.getName() === 'Sprite1');
        vm.setEditingTarget(loaded.id);
        setupRubyGenerator();
        expect(toRuby(loaded)).toContain(code);
        await run();
        expect([valueOf(loaded, 'x'), valueOf(loaded, 'z')]).toEqual(['10', '12']);
    }, 20000);

    test('a clone sets its own list', async () => {
        const target = await load();
        await apply(
            target,
            [
                'when_flag_clicked do\n  @a = "1:2".split(":")\n  create_clone("_myself_")\nend',
                'when_start_as_a_clone do\n  @a = "8:9".split(":")\n  $c = @a[0]\nend',
            ].join('\n\n'),
        );
        await run();
        expect(valueOf(target, 'a', 'list')).toEqual(['1', '2']);
        expect(valueOf(vm.runtime.getTargetForStage(), 'c')).toBe('8');
    }, 20000);

    test('a setter of attr_accessor keeps the string, as `self.a =` sets the variable', async () => {
        const target = await load();
        await apply(
            target,
            [
                'class Sprite1 < ::Smalruby3::Sprite',
                '  attr_accessor :a',
                '',
                '  when_flag_clicked do',
                '    @a = "10:3".split(":")',
                '    self.a = "5:6".split(":")',
                '    @x = @a',
                '  end',
                'end',
            ].join('\n'),
        );
        await run();
        expect(valueOf(target, 'x')).toBe('5 6');
    }, 20000);

    test('a list that is not chosen leaves only the method in Ruby', async () => {
        const target = await load();
        await apply(target, '@a = "10:3".split(":")');
        const setList = Object.values(target.blocks._blocks).find((b) => b.opcode === SET_LIST);
        setList.fields.LIST_NAME.value = ' ';
        expect(toRuby(target)).toBe('"10:3".split(":")');
    });

    // The variable that the project already has (q3)
    describe('a project that has the variable a', () => {
        const CODE = '$a = "10:3".split(":")\nsay($a[0])';
        const stageWithA = { variables: { va: ['a', '10 3'] } };
        const block = (opcode, fields, inputs = {}) => ({
            opcode,
            fields,
            inputs,
            next: null,
            parent: null,
            shadow: false,
            topLevel: true,
            x: 0,
            y: 0,
        });
        const kinds = (target, name) =>
            Object.values(target.variables)
                .filter((v) => v.name === name)
                .map((v) => v.type)
                .sort();

        test('the variable that no block uses is deleted, and Ruby keeps $a', async () => {
            const target = await load({ stage: stageWithA });
            await apply(target, CODE);
            expect(kinds(vm.runtime.getTargetForStage(), 'a')).toEqual(['list']);
            expect(toRuby(target)).toBe(CODE);
        });

        test('the same for @a, with the old blocks of this sprite', async () => {
            const target = await load({
                sprite: {
                    variables: { va: ['a', '10 3'] },
                    blocks: { b1: block('data_setvariableto', { VARIABLE: ['a', 'va'] }, { VALUE: [1, [10, '0']] }) },
                },
            });
            await apply(target, '@a = "10:3".split(":")\nsay(@a)');
            expect(kinds(target, 'a')).toEqual(['list']);
            expect(toRuby(target)).toBe('@a = "10:3".split(":")\nsay(@a)');
        });

        const usedBy = {
            'another sprite': {
                b1: block('data_setvariableto', { VARIABLE: ['a', 'va'] }, { VALUE: [1, [10, '0']] }),
            },
            'the "of" block of another sprite': {
                b1: {
                    ...block('sensing_of', { PROPERTY: ['a', null] }, { OBJECT: [1, 'b2'] }),
                },
                b2: {
                    ...block('sensing_of_object_menu', { OBJECT: ['_stage_', null] }),
                    parent: 'b1',
                    shadow: true,
                    topLevel: false,
                },
            },
            'a method put from the palette that changes a variable by its name': {
                b1: block('smalrubyRuby_stringMethod', { METHOD: ['reverse!', null] }, { RECEIVER: [1, [10, 'a']] }),
            },
            'a method that changes a variable by its name': {
                b1: block('smalrubyRuby_stringMethod', { METHOD: ['reverse!', null], RECEIVER: ['a', null] }),
            },
        };
        test.each(Object.keys(usedBy))('the variable used by %s is kept beside the list', async (name) => {
            const target = await load({
                stage: stageWithA,
                others: [targetJson(false, 'Sprite2', { blocks: usedBy[name] })],
            });
            await apply(target, CODE);
            const stage = vm.runtime.getTargetForStage();
            expect(kinds(stage, 'a')).toEqual(['', 'list']);
            expect(valueOf(stage, 'a')).toBe('10 3');
            expect(toRuby(target)).toBe('$_a_list_ = "10:3".split(":")\nsay($_a_list_[0])');
            // It comes back the same once more
            await apply(target, toRuby(target));
            expect(toRuby(target)).toBe('$_a_list_ = "10:3".split(":")\nsay($_a_list_[0])');
        });

        // Only `$a = ...` replaces the variable `a`: code that names the list beside it keeps both.
        test.each([
            ['2', '$_a_list_ = "10:3".split(":")'],
            ['1', 'list("$_a_list_").replace("10:3".split(":"))'],
        ])('the variable is kept when the code of version %s names the list itself', async (version, code) => {
            const target = await load({ stage: { ...stageWithA, lists: { la: ['a', []] } } });
            await apply(target, code, version);
            const stage = vm.runtime.getTargetForStage();
            expect(kinds(stage, 'a')).toEqual(['', 'list']);
            expect(valueOf(stage, 'a')).toBe('10 3');
            expect(toRuby(target, version)).toBe(code);
        });

        test('a list of literals does not delete the variable, as before', async () => {
            const target = await load({ stage: stageWithA });
            await apply(target, '$a = [1]');
            expect(kinds(vm.runtime.getTargetForStage(), 'a')).toEqual(['', 'list']);
        });

        test('reverse of a list that only the project has gives a list', async () => {
            const target = await load({ sprite: { lists: { lb: ['b', ['1', '2']] } } });
            await apply(target, '@a = @b.reverse\nsay(@a[0])');
            expect(kinds(target, 'a')).toEqual(['list']);
        });
    });
});
