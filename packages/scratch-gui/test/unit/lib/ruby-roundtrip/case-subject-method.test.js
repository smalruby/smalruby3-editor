// === Smalruby: This file is Smalruby-specific (a method that returns a value in the subject of case, issue #5115) ===
/**
 * `case "ab".reverse`: the blocks call the method once before the if blocks of the `case`, and the call
 * comes back only in the line of the `case` (issue #5115: it also came back as lines of its own, and that
 * Ruby could not be converted).
 */
import VM from '@smalruby/scratch-vm/src/virtual-machine';
import dedent from 'dedent';
import { generateTargetCode } from '../../../../src/lib/module-sync';
import RubyGenerator from '../../../../src/lib/ruby-generator';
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

const FOO = dedent`
    def self.foo(a)
      return a * 2
    end
`;

describe('Ruby Roundtrip: a method that returns a value in the subject of case (issue #5115)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime);
    });

    const methodBlocks = () =>
        Object.values(target.blocks._blocks).filter((b) =>
            /^(?:smalrubyRuby_\w+Method|procedures_call)$/.test(b.opcode),
        );

    // The code, and how many times its blocks call a method
    test.each([
        ['one when', 1, 'case "ab".reverse\nwhen "ba"\n  say("x")\nend'],
        ['two whens', 1, 'case "ab".reverse\nwhen "ba"\n  say("x")\nwhen "ab"\n  say("y")\nend'],
        [
            'two whens and else',
            1,
            'case "ab".reverse\nwhen "ba"\n  say("x")\nwhen "ab"\n  say("y")\nelse\n  say("z")\nend',
        ],
        ['a chain of methods', 2, 'case "ab".reverse.upcase\nwhen "BA"\n  say("x")\nwhen "AB"\n  say("y")\nend'],
        [
            'a method in an expression',
            1,
            'case "n" + "ab".reverse\nwhen "nba"\n  say("x")\nwhen "b"\n  say("y")\nend',
        ],
        [
            'two methods in an expression',
            2,
            'case "ab".reverse + "cd".upcase\nwhen "baCD"\n  say("x")\nwhen "b"\n  say("y")\nend',
        ],
        ['an item of split', 2, 'case "a:b".split(":")[0]\nwhen "a"\n  say("x")\nwhen "b"\n  say("y")\nend'],
        ['a comment before it', 1, '# memo\ncase "ab".reverse\nwhen "ba"\n  say("x")\nend'],
        ['a trailing comment', 1, 'case "ab".reverse # memo\nwhen "ba"\n  say("x")\nend'],
        ['the same method in the line before', 2, '@a = "ab".reverse\ncase "ab".reverse\nwhen "ba"\n  say("x")\nend'],
        ['a method in the body of when', 2, 'case "ab".reverse\nwhen "ba"\n  say("cd".reverse)\nend'],
        [
            'a case in else',
            2,
            dedent`
                case "ab".reverse
                when "ba"
                  say("x")
                else
                  case "cd".upcase
                  when "CD"
                    say("y")
                  end
                  move(10)
                end
            `,
        ],
        [
            'in begin ... end while',
            2,
            'begin\n  case "ab".reverse\n  when "ba"\n    say("x")\n  when "c"\n    say("y")\n  end\nend while @a < 3',
        ],
        [
            'a script',
            1,
            dedent`
                self.when(:flag_clicked) do
                  loop do
                    case @a.reverse
                    when "ba"
                      say("x")
                    end
                    move(10)
                  end
                end
            `,
        ],
    ])('%s', async (_name, calls, code) => {
        await expectRoundTrip(converter, target, code);
        expect(methodBlocks()).toHaveLength(calls);
    });

    test.each([
        ['a method of the program', 1, 'case foo(1)\nwhen 2\n  say("x")\nwhen 4\n  say("y")\nend'],
        ['a method in its argument', 2, 'case foo("ab".reverse)\nwhen 2\n  say("x")\nwhen 4\n  say("y")\nend'],
        ['a method of the program in when', 2, 'case "ab".reverse\nwhen foo(2)\n  say("x")\nend'],
        [
            'the same method in the body before a later when',
            2,
            'case @x\nwhen 1\n  say(foo(5))\nwhen foo(2)\n  say("y")\nend',
        ],
        ['the same method in each when', 3, 'case foo(1)\nwhen foo(2)\n  say("x")\nwhen foo(3)\n  say("y")\nend'],
    ])('%s', async (_name, calls, code) => {
        await expectRoundTrip(converter, target, `${FOO}\n\n${code}`);
        expect(methodBlocks()).toHaveLength(calls);
    });

    test('the values of the methods in when are saved before the case, and that Ruby comes back the same', async () => {
        const saved = dedent`
            @_ret2 = "x".upcase
            @_ret3 = "y".upcase
            case "ab".reverse
            when @_ret2
              say("1")
            when @_ret3
              say("2")
            end
        `;
        const code = dedent`
            case "ab".reverse
            when "x".upcase
              say("1")
            when "y".upcase
              say("2")
            end
        `;
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(saved);

        ({ target, runtime } = makeSpriteTarget());
        await expectRoundTrip(makeConverter(target, runtime), target, saved);
    });

    test('the value of the method in the only when is saved before the case', async () => {
        const code = 'case @x\nwhen "x".upcase\n  say("1")\nend';
        const saved = '@_ret1 = "x".upcase\ncase @x\nwhen @_ret1\n  say("1")\nend';
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(saved);
    });

    // `@_ret1 + "b"` is the string + (issue #5134)
    test.each([
        ['a string after the method', '"x".upcase + "b"', '@_ret1 + "b"'],
        ['strings on both sides', '"a" + "x".upcase + "b"', '"a" + @_ret1 + "b"'],
    ])('%s in when is saved before the case, and that Ruby comes back the same', async (_name, value, joined) => {
        const saved = `@_ret1 = "x".upcase\ncase @x\nwhen ${joined}\n  say("1")\nend`;
        expect(await rubyToBlocksToRuby(converter, target, `case @x\nwhen ${value}\n  say("1")\nend`)).toBe(saved);

        ({ target, runtime } = makeSpriteTarget());
        await expectRoundTrip(makeConverter(target, runtime), target, saved);
    });

    test('the value of a method in an argument in when is saved before the case, and that Ruby comes back the same', async () => {
        const code = `${FOO}\n\ncase @x\nwhen foo("x".upcase)\n  say("1")\nwhen foo("a".upcase.reverse)\n  say("2")\nend`;
        const saved =
            `${FOO}\n\n@_ret1 = "x".upcase\n@_ret3 = foo(@_ret1)\n@_ret2 = "a".upcase.reverse\n` +
            'case @x\nwhen @_ret3\n  say("1")\nwhen foo(@_ret2)\n  say("2")\nend';
        expect(await rubyToBlocksToRuby(converter, target, code)).toBe(saved);

        ({ target, runtime } = makeSpriteTarget());
        await expectRoundTrip(makeConverter(target, runtime), target, saved);
    });

    // A method that calls itself: the value of the first call would be overwritten by the second one, as in
    // `f(n - 1) + f(n - 2)`. One call before the `case` and one in each body are not in the same line.
    const recursive = (body) => `def f(n)\n  if n < 2\n    return n\n  end\n  ${body}\nend`;

    test('a method that calls itself once in the subject and in each body', async () => {
        const code = recursive(
            'case f(n - 1)\n  when 1\n    return f(n - 2)\n  when 3\n    return f(n - 3)\n  end\n  return 2',
        );
        await expectRoundTrip(makeConverter(target, runtime, { version: '2' }), target, code);
    });

    test('a method that calls itself in the subject and in when is an error', async () => {
        const v2 = makeConverter(target, runtime, { version: '2' });
        const code = recursive('case f(n - 1)\n  when f(n - 2)\n    return 1\n  end\n  return 2');
        expect(await v2.targetCodeToBlocks(target, code)).toBeFalsy();
        expect(v2.errors).toHaveLength(1);
        expect(v2.errors[0]).toMatchObject({ row: 5, source: 'f(n - 2)' });
    });

    test('the call is written when the case after it is no longer a case', async () => {
        await rubyToBlocksToRuby(converter, target, 'case "ab".reverse\nwhen "ba"\n  say("x")\nend');
        const ifBlock = Object.values(target.blocks._blocks).find((b) => b.opcode === 'control_if');
        delete target.comments[ifBlock.comment];
        expect(RubyGenerator.targetToCode(target).trim()).toBe('if "ab".reverse == "ba"\n  say("x")\nend');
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

describe('the blocks of case with methods run as the Ruby (issue #5115)', () => {
    let vm;

    afterEach(() => {
        vm.stopAll();
        vm.runtime.quit();
    });

    const loadSprite = async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        return sprite;
    };

    const convertAndApply = async (sprite, code) => {
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();
    };

    test('a case in a module comes back the same', async () => {
        const sprite = await loadSprite();
        const code = dedent`
            module Utils
              def foo
                case "ab".reverse
                when "ba"
                  say("x")
                when "ab"
                  say("y")
                end
              end
            end

            class Sprite1 < ::Smalruby3::Sprite
              include Utils

              when_flag_clicked do
                foo
              end
            end
        `;
        await convertAndApply(sprite, code);
        expect(generateTargetCode(sprite, '2').trim()).toBe(code);
    });

    test('a method is called once, and each when is compared with its value', async () => {
        const sprite = await loadSprite();
        const code = dedent`
            def foo(n)
              @count += 1
              return n * 2
            end

            when_flag_clicked do
              @count = 0
              @a = ""
              @b = ""
              @c = ""
              @d = ""
              case "ab".reverse
              when "ab"
                @a = 1
              when "ba"
                @a = 2
              end
              case "ab".reverse
              when "x".upcase
                @b = 1
              when "y".upcase
                @b = 2
              when "AB".downcase.reverse
                @b = 3
              end
              case foo(3)
              when foo(1)
                @c = 1
              when foo(2)
                @c = 2
              when 6
                @c = 3
              end
              case 6
              when foo("2".reverse)
                @d = 1
              when foo("3".reverse)
                @d = 2
              end
            end
        `;
        await convertAndApply(sprite, code);
        vm.start();
        vm.greenFlag();
        await new Promise((resolve) => setTimeout(resolve, 300));

        const value = (name) => String(sprite.lookupVariableByNameAndType(name, '').value);
        expect(['a', 'b', 'c', 'd', 'count'].map(value)).toEqual(['2', '3', '3', '2', '5']);
    }, 20000);

    // The `case` whose first `when` has another subject is an `if`: that Ruby calls the methods once too (issue #5219)
    test.each(['1', '2'])(
        'a method is called once after a case became an if, in version %s',
        async (version) => {
            const sprite = await loadSprite();
            const define = version === '1' ? 'def self.foo(n)' : 'def foo(n)';
            const hat = version === '1' ? 'self.when(:flag_clicked) do' : 'when_flag_clicked do';
            const code = [
                `${define}\n  @count += 1\n  return n * 2\nend\n\n${hat}`,
                '  @count = 0\n  @a = 0\n  @b = 0',
                '  case foo(1)\n  when 5\n    @a = 1\n  when 6\n    @a = 2\n  when 2\n    @a = 3\n  end',
                '  case "ab".reverse.upcase\n  when "5"\n    @b = 1\n  when "x"\n    @b = 2\n  when "BA"\n    @b = 3\n  end\nend',
            ].join('\n');
            const convert = async (ruby) => {
                const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version });
                expect(converter.errors).toEqual([]);
                await converter.apply();
            };
            const run = async () => {
                vm.start();
                vm.greenFlag();
                await new Promise((resolve) => setTimeout(resolve, 200));
                return ['count', 'a', 'b'].map((name) => String(sprite.lookupVariableByNameAndType(name, '').value));
            };

            await convert(code);
            const blocks = sprite.blocks._blocks;
            const count = sprite.lookupVariableByNameAndType('count', '');
            Object.values(blocks)
                .filter((b) => b.opcode === 'operator_equals')
                .filter((b) => String(blocks[b.inputs.OPERAND2.block].fields.TEXT?.value) === '5')
                .forEach((b) => {
                    delete sprite.comments[blocks[b.inputs.OPERAND1.block].comment];
                    Object.assign(blocks[b.inputs.OPERAND1.block], {
                        opcode: 'data_variable',
                        fields: { VARIABLE: { name: 'VARIABLE', id: count.id, value: 'count', variableType: '' } },
                        inputs: {},
                        comment: null,
                    });
                });
            sprite.blocks.resetCache();
            expect(await run()).toEqual(['1', '3', '3']);

            const changed = generateTargetCode(sprite, version);
            expect(changed).toContain('  @_ret1 = foo(1)\n  if @count == 5\n');
            expect(changed).toContain('  @_ret2 = "ab".reverse.upcase\n  if @count == 5\n');
            expect(changed.match(/foo\(1\)/g)).toHaveLength(1);
            await convert(changed);
            expect(generateTargetCode(sprite, version)).toBe(changed);
            expect(await run()).toEqual(['1', '3', '3']);
        },
        20000,
    );
});
