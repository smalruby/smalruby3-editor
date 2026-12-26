// === Smalruby: This file is Smalruby-specific (a call in an array or hash literal, issue #5275) ===
/**
 * An element of an array literal, or a value of a hash literal, that calls a method (`@a = [foo(1)]`,
 * `@h = {a: "ab".reverse}`) was the wrong instruction. The blocks that call the methods now come before
 * those of the literal, and the literal reads the values: each call has a variable of its own.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import dedent from 'dedent';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import {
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

const FOO = 'def foo(n)\n  return n + 1\nend\n\n';

describe('Ruby Roundtrip: a call in an array or hash literal (issue #5275)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    test.each([
        ['@a = [foo(1)]'],
        ['@a = [foo(1), foo(2)]'],
        ['@a = [foo(1) + foo(2), 3, foo(foo(4))]'],
        ['$a = [foo(1)]'],
        ['a = [foo(1), foo(2)]'],
        ['@h = {a: foo(1)}'],
        ['@h = {a: foo(1), "b" => foo(2) * 2}'],
        ['h = {a: foo(1)}'],
        ['@a = ["ab".reverse]'],
        ['@h = {a: "ab".reverse}'],
        ['@a = [foo("ab".reverse.length)]'],
        ['@a = ["1:2".split(":")[0]]'],
        ['[foo(1), foo(2)]'],
        ['3.times do\n  [foo(1), foo(2)]\nend'],
        ['go_to([foo(1), foo(2)])'],
        ['glide([foo(1), 2], secs: foo(3))'],
    ])('%s comes back the same', async (code) => {
        await expectRoundTrip(converter, target, FOO + code);
    });

    // Two methods of a string give their values by the same "return value" block: they are saved first (#1725).
    test.each([
        ['@a = ["ab".reverse, "cd".reverse]', '@a = [@_ret1, @_ret2]'],
        ['a = ["ab".reverse, "cd".reverse]', 'a = [@_ret1, @_ret2]'],
        ['["ab".reverse, "cd".reverse]', '[@_ret1, @_ret2]'],
        ['@h = {a: "ab".reverse, b: "cd".reverse}', '@h = {a: @_ret1, b: @_ret2}'],
        ['@h[:a] = "ab".reverse + "cd".reverse', '@h[:a] = @_ret1 + @_ret2'],
    ])('%s saves the values first', async (code, lastLine) => {
        const saved = `@_ret1 = "ab".reverse\n@_ret2 = "cd".reverse\n${lastLine}`;
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(saved);
        const again = makeSpriteTarget();
        await expectRoundTrip(makeConverter(again.target, again.runtime, { version: '2' }), again.target, saved);
    });

    test('a method uses its own value in a literal', async () => {
        await expectRoundTrip(converter, target, 'def foo(n)\n  @a = [foo(n - 1), 1]\n  return 2\nend');
    });

    // A literal with a call is still no command and no value to return.
    test.each([
        ['{a: foo(1)}', 4, '"{a: foo(1)}" is not a command'],
        ['3.times do\n  {a: foo(1)}\nend', 5, '"{a: foo(1)}" is not a command'],
        ['def bar\n  [foo(1)]\n  move(10)\nend', 5, '"[foo(1)]" is not a command'],
        ['def bar\n  [foo(1)]\nend', 5, '"[foo(1)]" cannot be returned from a method'],
        ['def bar\n  move(10)\n  {a: foo(1)}\nend', 6, '"{a: foo(1)}" cannot be returned from a method'],
        ['def bar\n  return [foo(1)]\nend', 5, '"[foo(1)]" cannot be returned from a method'],
        ['@a = [[foo(1)]]', 4, '"@a = [[foo(1)]]" is the wrong instruction.'],
        ['@a = ["1:2".split(":")]', 4, '"@a = ["1:2".split(":")]" is the wrong instruction.'],
        ['@h = {a: "1:2".split(":")}', 4, '"@h = {a: "1:2".split(":")}" is the wrong instruction.'],
        ['@a = [(@x; 2)]', 4, '"@a = [(@x; 2)]" is the wrong instruction.'],
        ['say([foo(1)])', 4, '"say([foo(1)])" is the wrong instruction.'],
        // It was dropped without an error.
        ['@h = {**foo(1)}', 4, '"@h = {**foo(1)}" is the wrong instruction.'],
        ['@h = {a: 1, **foo(1)}', 4, '"@h = {a: 1, **foo(1)}" is the wrong instruction.'],
    ])('%s is an error', async (code, row, message) => {
        expect(await converter.targetCodeToBlocks(target, FOO + code)).toBe(false);
        expect(converter.errors).toHaveLength(1);
        expect(converter.errors[0].row).toBe(row);
        expect(converter.errors[0].text).toContain(message);
    });

    // The first blocks of the scripts, each with those linked after it
    const scriptsOf = async (code) => {
        await rubyToBlocksToRuby(converter, target, code);
        const blocks = target.blocks._blocks;
        return target.blocks._scripts.map((id) => {
            const opcodes = [];
            for (let b = blocks[id]; b; b = blocks[b.next]) opcodes.push(b.opcode);
            return opcodes;
        });
    };
    const LIST = ['data_deletealloflist', 'data_addtolist'];

    test('a literal on a line alone comes after the last of the commands before it', async () => {
        expect(await scriptsOf('move(10)\nmove(20)\n[1]')).toEqual([
            ['motion_movesteps', 'motion_movesteps', ...LIST],
        ]);
    });

    // Nothing can be linked after a block that ends a script or a value, and an event or a `def` ends with `end`.
    test.each([
        ['loop do\n  move(1)\nend\n[1]', ['control_forever']],
        ['move(10)\nloop do\n  move(1)\nend\n[1]', ['motion_movesteps', 'control_forever']],
        ['move(10)\nstop("all")\n[1]', ['motion_movesteps', 'control_stop']],
        ['1 + 2\n[1]', ['operator_add']],
        ['when_flag_clicked do\nend\n[1]', ['event_whenflagclicked']],
        ['when_flag_clicked do\n  move(10)\nend\n[1]', ['event_whenflagclicked', 'motion_movesteps']],
        ['def bar\n  move(10)\nend\n[1]', ['procedures_definition', 'motion_movesteps']],
    ])('the literal of %j is a script of its own', async (code, first) => {
        expect(await scriptsOf(code)).toEqual([first, LIST]);
    });

    test('a literal after a value does not come back joined to it', async () => {
        await expectRoundTrip(converter, target, '@x\n"abc"', '@x\n\n"abc"');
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

describe('the blocks of a literal with calls run as the Ruby (issue #5275)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    test('each element has the value of its own call, and a method is called once', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        const code = dedent`
            def foo(n)
              @count += 1
              return n + 1
            end

            when_flag_clicked do
              @count = 0
              @a = [foo(1), 5, foo(foo(2)) + foo(10)]
              @b = ["ab".reverse, "cd".reverse, foo("ef".reverse.length)]
              @c = [foo(@a[0])]
              @h = {a: foo(1), b: "gh".reverse, c: foo(3)}
              @h[:d] = "ij".reverse + "kl".reverse
            end
        `;
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
        vm.start();
        vm.greenFlag();
        await new Promise((resolve) => setTimeout(resolve, 300));

        const lists = Object.values(sprite.variables).filter((v) => v.type === 'list');
        const valuesOf = (pattern) => lists.find((v) => pattern.test(v.name)).value.map(String);
        expect(valuesOf(/^a$/)).toEqual(['2', '5', '15']);
        expect(valuesOf(/^b$/)).toEqual(['ba', 'dc', '3']);
        expect(valuesOf(/^c$/)).toEqual(['3']);
        expect(valuesOf(/h.*values/i)).toEqual(['2', 'hg', '4', 'jilk']);
        expect(String(sprite.lookupVariableByNameAndType('count', '').value)).toBe('8');
    }, 20000);
});
