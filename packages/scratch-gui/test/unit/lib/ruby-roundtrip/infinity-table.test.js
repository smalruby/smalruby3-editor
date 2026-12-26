/**
 * A number too big for a Float (`1e400`) and `Float::INFINITY` ⇔ blocks (issue #4718). The block keeps the
 * text "Infinity" for both, and the Ruby used to come back as `Infinity`, which cannot be converted again.
 * The mark `@ruby:number:<input>` on the block tells the number from the string "Infinity".
 */
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { defineBlockRubyTable } from '../../helpers/block-ruby-table';
import {
    blockTrees,
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

defineBlockRubyTable('Infinity ⇔ Ruby', [
    {
        blocks: 'data_setvariableto(VARIABLE = @q, VALUE: "Infinity") #"@ruby:number:VALUE"',
        ruby: '@q = Float::INFINITY',
    },
    {
        blocks: 'data_setvariableto(VARIABLE = @q, VALUE: "-Infinity") #"@ruby:number:VALUE"',
        ruby: '@q = -Float::INFINITY',
    },
    { blocks: 'data_setvariableto(VARIABLE = @q, VALUE: "Infinity")', ruby: '@q = "Infinity"' },
    { blocks: 'data_setvariableto(VARIABLE = @q, VALUE: "-Infinity")', ruby: '@q = "-Infinity"' },
    { blocks: 'motion_movesteps(STEPS: math_number("Infinity"))', ruby: 'move(Float::INFINITY)' },
    { blocks: 'motion_movesteps(STEPS: math_number("-Infinity"))', ruby: 'move(-Float::INFINITY)' },
    // A value changed on the Code tab: the mark is not used.
    {
        blocks: 'data_setvariableto(VARIABLE = @q, VALUE: "5") #"@ruby:number:VALUE"',
        ruby: '@q = 5',
        only: 'toRuby',
    },
]);

describe('Infinity in a Ruby program that is run again and again (issue #4718)', () => {
    let target, runtime;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
    });

    // Each run writes to a new sprite: the target of the tests cannot delete the local variables.
    const roundTrip = (code) => {
        ({ target, runtime } = makeSpriteTarget());
        return rubyToBlocksToRuby(makeConverter(target, runtime, { version: '2' }), target, code);
    };

    // The inputs of a call of a My Block are named with the ids of its arguments, made on each conversion.
    const treesWithoutArgumentIds = () => {
        let text = JSON.stringify(blockTrees(target));
        Object.values(target.blocks._blocks)
            .filter((block) => block.opcode === 'procedures_call')
            .flatMap((block) => Object.keys(block.inputs))
            .forEach((id, i) => {
                text = text.split(JSON.stringify(id).slice(1, -1)).join(`argument${i}`);
            });
        return JSON.parse(text);
    };

    // The code after the first run, which each later run keeps.
    test.each([
        ['@q = 1e400', '@q = Float::INFINITY'],
        ['@q = -1e400', '@q = -Float::INFINITY'],
        ['@q = -(1e400)', '@q = -Float::INFINITY'],
        ['@q = "Infinity"', '@q = "Infinity"'],
        ['@q = "1e400"', '@q = "1e400"'],
        ['$q = 1e400', '$q = Float::INFINITY'],
        ['q = 1e400', 'q = Float::INFINITY'],
        ['@q = 1e400 # big', '@q = Float::INFINITY # big'],
        ['# big\n@q = 1e400', '# big\n@q = Float::INFINITY'],
        ['@q = 1\n@q += 1e400', '@q = 1\n@q += Float::INFINITY'],
        ['@q = 1\n@q -= 1e400', '@q = 1\n@q -= Float::INFINITY'],
        ['move(1e400)', 'move(Float::INFINITY)'],
        ['move(-1e400)', 'move(-Float::INFINITY)'],
        ['self.x -= 1e400', 'self.x += -Float::INFINITY'],
        ['puts(1e400)', 'puts(Float::INFINITY)'],
        ['p(-1e400)', 'p(-Float::INFINITY)'],
        ['puts("Infinity")', 'puts("Infinity")'],
        ['console.puts(1e400)', 'console.puts(Float::INFINITY)'],
        ['say(1e400)', 'say("Infinity")'],
        ['@a = 1\nsay(@a) if @a == 1e400', null],
        ['if 1e400 > @a\n  move(1)\nend', 'if Float::INFINITY > @a\n  move(1)\nend'],
        ['if @a <= -1e400\n  move(1)\nend', 'if @a <= -Float::INFINITY\n  move(1)\nend'],
        ['if @a != 1e400\n  move(1)\nend', 'if @a != Float::INFINITY\n  move(1)\nend'],
        ['if @a == "Infinity"\n  move(1)\nend', 'if @a == "Infinity"\n  move(1)\nend'],
        [
            'case @a\nwhen 1e400\n  move(1)\nwhen "Infinity"\n  move(2)\nend',
            'case @a\nwhen Float::INFINITY\n  move(1)\nwhen "Infinity"\n  move(2)\nend',
        ],
        ['@a = [1e400, "Infinity", 1]', '@a = [Float::INFINITY, "Infinity", 1]'],
        ['@a = []\n@a.push(1e400)', '@a = []\n@a.push(Float::INFINITY)'],
        ['@a = [1]\n@a[0] = 1e400', '@a = [1]\n@a[0] = Float::INFINITY'],
        ['@a = [1]\nsay(@a[1e400])', '@a = [1]\nsay(@a[Float::INFINITY])'],
        ['@h = { "a" => 1e400 }', null],
        ['@h = {}\n@h["a"] = 1e400', '@h = {}\n@h["a"] = Float::INFINITY'],
        [
            'def self.foo(a)\n  return 1e400\nend\n\nfoo(1e400)',
            'def foo(a)\n  return Float::INFINITY\nend\n\nfoo(Float::INFINITY)',
        ],
        ['def self.foo\n  1e400\nend', 'def foo\n  Float::INFINITY\nend'],
        ['1e400', 'Float::INFINITY'],
        ['move((-1e400).abs)', 'move((-Float::INFINITY).abs)'],
        [`@q = 1${'0'.repeat(400)}`, '@q = Float::INFINITY'],
        [`move(-1${'0'.repeat(400)})`, 'move(-Float::INFINITY)'],
        [`@q = "1${'0'.repeat(400)}"`, `@q = "1${'0'.repeat(400)}"`],
    ])('%s keeps running', async (code, expected) => {
        const first = await roundTrip(code);
        if (expected !== null) expect(first).toBe(expected);
        expect(first).not.toMatch(/(^|[^:"-])-?Infinity/);
        const trees = treesWithoutArgumentIds();
        expect(await roundTrip(first)).toBe(first);
        expect(treesWithoutArgumentIds()).toEqual(trees);
    });

    test('Float::INFINITY is the same block as 1e400', async () => {
        await roundTrip('move(1e400)\n@q = 1e400');
        const trees = blockTrees(target);
        await roundTrip('move(Float::INFINITY)\n@q = ::Float::INFINITY');
        expect(blockTrees(target)).toEqual(trees);
    });

    test('another constant of Float is still an error', async () => {
        const converter = makeConverter(target, runtime, { version: '2' });
        expect(await converter.targetCodeToBlocks(target, '@q = Float::NAN')).toBeFalsy();
        expect(await converter.targetCodeToBlocks(target, '@q = Foo::INFINITY')).toBeFalsy();
    });

    test('v1 writes it the same', async () => {
        const converter = makeConverter(target, runtime, { version: '1' });
        await expectRoundTrip(converter, target, '$q = 1e400', '$q = Float::INFINITY');
    });

    test('a value of a variable or a list that is the number Infinity is written as Float::INFINITY', () => {
        expect(RubyGenerator.scalarToCode(Infinity)).toBe('Float::INFINITY');
        expect(RubyGenerator.scalarToCode(-Infinity)).toBe('-Float::INFINITY');
        expect(RubyGenerator.scalarToCode('Infinity')).toBe('"Infinity"');
        expect(RubyGenerator.scalarToCode(5)).toBe(5);
        expect(RubyGenerator.listToCode([1, Infinity, 'a'])).toBe('[1, Float::INFINITY, "a"]');
    });
});
