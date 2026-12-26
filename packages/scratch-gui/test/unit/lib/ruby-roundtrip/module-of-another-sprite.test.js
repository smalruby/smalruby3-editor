// === Smalruby: This file is Smalruby-specific (include of a module of another sprite) ===
/**
 * `include Utils` of a module that another sprite has (issue #5107): the module is read from the blocks of
 * that sprite, and its methods become the same blocks as when the module is written in this sprite.
 * The targets are those of the VM of this repository (`src`), not of a built one.
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import { generateTargetCode, syncModules } from '../../../../src/lib/module-sync';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';
import { blockTrees, setupRubyGenerator } from '../../helpers/ruby-roundtrip-helper';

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
const targetJson = (name, layerOrder) => ({
    isStage: layerOrder === 0,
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
    layerOrder,
    ...(layerOrder === 0
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const moduleOf = (...lines) => ['module Utils', ...lines.map((l) => (l ? `  ${l}` : l)), 'end', ''].join('\n');
const classOf = (name, ...lines) =>
    [`class ${name} < ::Smalruby3::Sprite`, '  include Utils', ...lines.map((l) => (l ? `  ${l}` : l)), 'end'].join(
        '\n',
    );
const CALL_FOO = ['', 'when_flag_clicked do', '  foo', 'end'];

describe('include of a module of another sprite', () => {
    let vm;
    let sprite1;
    let sprite2;

    const convert = (target, code) => targetCodeToBlocks(vm, target, code, null, { version: '2' });
    const apply = async (target, code) => {
        const converter = await convert(target, code);
        expect(converter.errors).toEqual([]);
        await converter.apply();
        return converter;
    };
    const load = async () => {
        if (vm) vm.runtime.quit();
        vm = new VM();
        await vm.loadProject({
            targets: ['Stage', 'Sprite1', 'Sprite2'].map(targetJson),
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        [sprite1, sprite2] = ['Sprite1', 'Sprite2'].map((name) =>
            vm.runtime.targets.find((t) => t.getName() === name),
        );
        setupRubyGenerator();
    };
    const variablesOf = (target) =>
        Object.values(target.variables)
            .map((v) => `${v.type}:${v.name}`)
            .sort();
    // The inputs of a method and of its calls are named by the ids of the arguments, which are random
    const withoutIds = (tree) => {
        if (!tree) return tree;
        const inputs = Object.entries(tree.inputs).map(([name, input]) => [
            tree.opcode.startsWith('procedures_') ? 'argument' : name,
            withoutIds(input),
        ]);
        return { ...tree, inputs, next: withoutIds(tree.next) };
    };
    const treesOf = (target) => blockTrees(target).map(withoutIds);

    beforeEach(load);
    afterEach(() => {
        vm.runtime.quit();
        vm = null;
    });

    test.each([
        ['a return value', ['def foo', '  say("ab".reverse)', 'end']],
        ['a list of split', ['def foo', '  $a = "10:3".split(":")', '  say($a[0])', 'end']],
        ['a chain', ['def foo', '  say("ab".reverse.upcase)', 'end']],
        ['a condition', ['def foo', '  if "ab".reverse == "ba"', '    say("x")', '  end', 'end']],
        ['two return values in a line', ['def foo', '  say("ab".reverse + "cd".reverse)', 'end']],
        ['a method that returns a value', ['def bar', '  "ab".reverse', 'end', '', 'def foo', '  say(bar)', 'end']],
        [
            'a method called twice as a value',
            ['def bar(n)', '  n + 1', 'end', '', 'def foo', '  say(bar(1) + bar(2))', 'end'],
        ],
        [
            'an array given to a parameter',
            ['def bar(data)', '  say(data.length)', 'end', '', 'def foo', '  @a = [1, 2]', '  bar(@a)', 'end'],
        ],
        [
            'a local array given to a parameter',
            ['def bar(data)', '  say(data.length)', 'end', '', 'def foo', '  a = [1, 2]', '  bar(a)', 'end'],
        ],
        [
            'an array of the sprite given to a parameter',
            ['def bar(data)', '  say(data.length)', 'end'],
            ['', 'when_flag_clicked do', '  @a = [1, 2]', '  bar(@a)', 'end'],
        ],
        [
            'a string read before the method that sets it',
            ['def bar', '  say(@a.length)', 'end', '', 'def foo', '  @a = "ab"', '  bar', 'end'],
        ],
        [
            'a local with the name of a list of the script',
            ['def foo', '  a = @x', '  say(a.length)', 'end'],
            ['', 'when_flag_clicked do', '  a = [5]', '  say(a.length)', '  foo', 'end'],
        ],
    ])('%s: the same blocks as the module written in the sprite', async (_name, lines, mainLines = CALL_FOO) => {
        const main = classOf('Sprite1', ...mainLines);
        await apply(sprite1, `${moduleOf(...lines)}\n${main}`);
        const expected = { trees: treesOf(sprite1), variables: variablesOf(sprite1) };
        await load();
        await apply(sprite2, `${moduleOf(...lines)}\n${classOf('Sprite2')}`);
        await apply(sprite1, main);
        expect({ trees: treesOf(sprite1), variables: variablesOf(sprite1) }).toEqual(expected);
    });

    test('a changed module with a return value goes to the other sprite', async () => {
        await apply(sprite2, `${moduleOf('def foo', '  say("x")', 'end')}\n${classOf('Sprite2')}`);
        await apply(sprite1, `${moduleOf('def foo', '  say("ab".reverse)', 'end')}\n${classOf('Sprite1')}`);
        await syncModules(vm, sprite1, null, '2');
        expect(generateTargetCode(sprite2, '2')).toContain('say("ab".reverse)');
    });

    test('a sprite with a return value of its own gets the changed module', async () => {
        const own = ['', 'when_flag_clicked do', '  say("cd".upcase)', 'end'];
        await apply(sprite2, `${moduleOf('def foo', '  say("x")', 'end')}\n${classOf('Sprite2', ...own)}`);
        await apply(sprite1, `${moduleOf('def foo', '  say("y")', 'end')}\n${classOf('Sprite1')}`);
        await syncModules(vm, sprite1, null, '2');
        const code = generateTargetCode(sprite2, '2');
        expect(code).toContain('say("y")');
        expect(code).toContain('say("cd".upcase)');
    });

    test('a changed module with `$$` in a string goes to the other sprite as it is', async () => {
        await apply(sprite2, `${moduleOf('def foo', '  say("x")', 'end')}\n${classOf('Sprite2')}`);
        await apply(sprite1, `${moduleOf('def foo', '  say("$$ $& x")', 'end')}\n${classOf('Sprite1')}`);
        await syncModules(vm, sprite1, null, '2');
        expect(generateTargetCode(sprite2, '2')).toContain('say("$$ $& x")');
    });

    test('a return value after a comment can be read by include', async () => {
        const lines = ['def foo', '  # not "cd".reverse', '  say("ab".reverse)', 'end'];
        await apply(sprite2, `${moduleOf(...lines)}\n${classOf('Sprite2')}`);
        expect(generateTargetCode(sprite2, '2')).toContain(moduleOf(...lines));
        await apply(sprite1, classOf('Sprite1', ...CALL_FOO));
        expect(generateTargetCode(sprite1, '2')).toContain('say("ab".reverse)');
    });

    test('an error in the module quotes the module, at the line of include', async () => {
        // The module calls `bar` of Sprite2, which Sprite1 does not have
        await apply(
            sprite2,
            `${moduleOf('def foo', '  say("あ")', '  say(bar)', 'end')}\n${classOf('Sprite2', '', 'def bar', '  1', 'end')}`,
        );
        const converter = await convert(sprite1, classOf('Sprite1', ...CALL_FOO));
        expect(converter.errors).toHaveLength(1);
        const [error] = converter.errors;
        expect(error.text).toContain('say(bar)');
        expect(error.source).toBe('say(bar)');
        expect([error.row, error.column]).toEqual([1, 2]);
    });

    test('the lines of the module are not the lines of this code', async () => {
        await apply(
            sprite2,
            `${moduleOf('def foo', '  move(1)', '  move(2)', '  move(3)', '  move(4)', 'end')}\n${classOf('Sprite2')}`,
        );
        const code = classOf('Sprite1', '', '# memo', 'when_flag_clicked do', '  turn_right(15) # turn', 'end');
        const converter = await apply(sprite1, code);
        // The comments stay where they are written, not on the blocks of the module
        expect(generateTargetCode(sprite1, '2')).toContain(code);
        const opcodeAt = (line) => sprite1.blocks.getBlock(converter.getBlockIdForLine(line)).opcode;
        expect([5, 6].map(opcodeAt)).toEqual(['event_whenflagclicked', 'event_whenflagclicked']);
    });

    describe('the comments in the module (issue #5114)', () => {
        const commentsOf = (target) =>
            Object.values(target.comments)
                .map(({ text, blockId }) => {
                    const block = blockId ? target.blocks.getBlock(blockId) : null;
                    return `${block ? block.opcode : null}: ${text}`;
                })
                .sort();

        test.each([
            ['in a method and at the end of a line', ['def foo', '  # inside', '  say("ab") # tail', 'end']],
            ['before a method', ['# about foo', '# more', 'def foo', '  move(1)', 'end']],
            [
                'before the second method',
                ['def bar', '  move(1)', 'end', '', '# about foo', 'def foo', '  bar # call', 'end'],
            ],
            [
                'in the lines of a loop, an if and a case',
                [
                    'def foo',
                    '  3.times do # first',
                    '    # in loop',
                    '    move(1)',
                    '  end',
                    '  if @a > 1 # cond',
                    '    move(2)',
                    '  end # last',
                    '  case @a',
                    '  when 1 # one',
                    '    move(3)',
                    '  end',
                    'end',
                ],
            ],
            ['of Japanese', ['def foo', '  # あいう😀', '  say("え") # お', '  # か', '  move(1)', 'end']],
            ['with a return value', ['def foo', '  # rev', '  say("ab".reverse) # tail', 'end']],
        ])('%s: the same blocks have them in both sprites', async (_name, lines) => {
            // The lines of this code have comments too, at the numbers of the lines of the module
            const main = classOf(
                'Sprite1',
                '',
                '# script',
                'when_flag_clicked do # hat',
                '  # call',
                '  foo # tail of call',
                'end',
            );
            await apply(sprite1, `${moduleOf(...lines)}\n${main}`);
            const expected = { comments: commentsOf(sprite1), code: generateTargetCode(sprite1, '2') };
            await load();
            await apply(sprite2, `${moduleOf(...lines)}\n${classOf('Sprite2')}`);
            const written = generateTargetCode(sprite2, '2');
            await apply(sprite1, main);
            expect({ comments: commentsOf(sprite1), code: generateTargetCode(sprite1, '2') }).toEqual(expected);
            await syncModules(vm, sprite1, null, '2');
            expect(generateTargetCode(sprite2, '2')).toBe(written);
            expect(written).toContain(lines.find((l) => l.includes('#')).trim());
        });

        test.each([
            ['before the method', ['# c', '# d', 'def foo', '  move(10)', 'end']],
            ['at the end of the line of the method', ['def foo # c', '  move(10)', 'end']],
            ['both', ['# c', 'def foo # d', '  move(10)', 'end']],
            ['before the second method', ['def bar', '  move(1)', 'end', '', '# c', 'def foo', '  bar', 'end']],
            [
                'before a method without screen refresh',
                ['# c', 'without_screen_refresh def foo', '  move(10)', 'end'],
            ],
            [
                'before a method that `super` calls',
                ['# c', 'def foo # d', '  move(10)', 'end'],
                // The generator writes an empty line at the end of the class
                ['', '# e', 'def foo', '  super', 'end', ''],
            ],
        ])('%s: written in the module, not in the class', async (_name, lines, mainLines = CALL_FOO) => {
            const main = classOf('Sprite1', ...mainLines);
            const code = `${moduleOf(...lines)}\n${main}`;
            await apply(sprite1, code);
            expect(generateTargetCode(sprite1, '2').trim()).toBe(code);
            // The same when the module is read from another sprite
            await load();
            await apply(sprite2, `${moduleOf(...lines)}\n${classOf('Sprite2')}`);
            await apply(sprite1, main);
            expect(generateTargetCode(sprite1, '2').trim()).toBe(code);
        });

        test('before the module stays in the sprite that has it', async () => {
            const module = `# about Utils\n${moduleOf('def foo', '  move(1) # c', 'end')}`;
            await apply(sprite2, `${module}\n${classOf('Sprite2')}`);
            await apply(sprite1, classOf('Sprite1', ...CALL_FOO));
            await syncModules(vm, sprite1, null, '2');
            expect(generateTargetCode(sprite2, '2')).toContain(module);
        });

        test('of two modules go to the blocks of each module', async () => {
            const modules = ['A', 'B'].map((name) =>
                [
                    `module ${name}`,
                    `  # about ${name}`,
                    `  def do_${name.toLowerCase()}`,
                    `    move(1) # in ${name}`,
                    '  end',
                    'end',
                    '',
                ].join('\n'),
            );
            const main = (name) => `class ${name} < ::Smalruby3::Sprite\n  include A\n  include B\nend`;
            await apply(sprite2, `${modules.join('\n')}\n${main('Sprite2')}`);
            await apply(sprite1, main('Sprite1'));
            const code = generateTargetCode(sprite1, '2');
            modules.forEach((module) => expect(code).toContain(module));
        });
    });
});
