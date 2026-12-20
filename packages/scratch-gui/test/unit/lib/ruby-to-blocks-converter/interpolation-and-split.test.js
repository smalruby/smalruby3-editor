// The interpolation of a string (`"#{x}:#{y}"`) and `split` (`"8:9".split(":")`) become blocks (issue #4461).
// - An interpolation is "join" blocks nested to the right, each marked `@ruby:interpolation`, so the
//   generator writes the interpolation back instead of `x + (":" + y)`.
// - `split` is the "method" block of a string of the Ruby extension (as `reverse` and `gsub` are), and
//   `[n]` of what `split` gives is the "method" block `[]` of an array: it takes the n-th item, not the
//   n-th letter (`"10:3".split(":")[0]` is "10").
import {
    blockTrees,
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const setup = () => {
    const { target, runtime } = makeSpriteTarget();
    setupRubyGenerator();
    const converter = makeConverter(target, runtime, { version: 2 });
    return { target, converter };
};

const convert = async (code) => {
    const { target, converter } = setup();
    const ok = await converter.targetCodeToBlocks(target, code);
    if (ok) await converter.applyTargetBlocks(target);
    return { ok, errors: converter.errors, trees: ok ? blockTrees(target) : [] };
};

const text = (value) => ({ opcode: 'text', fields: { TEXT: value }, inputs: {}, comment: undefined, next: null });
const variable = (name) => ({
    opcode: 'data_variable',
    fields: { VARIABLE: name },
    inputs: {},
    comment: undefined,
    next: null,
});
const join = (a, b) => ({
    opcode: 'operator_join',
    fields: {},
    inputs: { STRING1: a, STRING2: b },
    comment: '@ruby:interpolation',
    next: null,
});

describe('RubyToBlocksConverter/the interpolation of a string', () => {
    test('"#{@x}:#{@y}" is join blocks nested to the right', async () => {
        const { ok, errors, trees } = await convert('say("#{@x}:#{@y}")');
        expect(errors).toEqual([]);
        expect(ok).toBe(true);
        expect(trees[0].opcode).toBe('looks_say');
        expect(trees[0].inputs.MESSAGE).toEqual(join(variable('x'), join(text(':'), variable('y'))));
    });

    test('one value alone is a join with an empty string', async () => {
        const { ok, trees } = await convert('say("#{@x}")');
        expect(ok).toBe(true);
        expect(trees[0].inputs.MESSAGE).toEqual(join(variable('x'), text('')));
    });

    test.each([
        ['say("#{@x}:#{@y}")'],
        ['say("a#{@x}")'],
        ['say("#{@x}")'],
        ['say("#{@x}b")'],
        ['say("a#{@x}b#{@y}c")'],
        ['say("#{@x + 1}:#{@y}")'],
        ['say("#{@x.to_s + "a"}b")'],
        ['say("a\\"b\\\\c\\#{d}#{@x}")'],
        ['say("#{@x}".length)'],
        ['@b = "#{@x}:#{@y}"'],
        ['if @b == "#{@x}:#{@y}"\n  say("a")\nend'],
    ])('%s comes back as written', async (code) => {
        const { target, converter } = setup();
        await expectRoundTrip(converter, target, code);
    });

    test('the interpolation in the argument of koshien.move_to comes back as written', async () => {
        const { target, converter } = setup();
        await expectRoundTrip(
            converter,
            target,
            'koshien.when_connect_game(name: "player1") do\n  koshien.move_to("#{koshien.player_x + 1}:#{koshien.player_y}")\nend',
        );
    });

    test('an interpolation of a symbol, a regular expression and a command stays the wrong instruction', async () => {
        for (const code of ['say(@b == :"a#{@x}")', 'say(@b =~ /a#{@x}/)', 'say(`a#{@x}`)']) {
            const { ok, errors } = await convert(code);
            expect(ok).toBe(false);
            expect(errors[0].text).toContain(`"${code}" is the wrong instruction.`);
        }
    });

    // A text block with `#{` in it is not an interpolation: it comes back escaped, and stays a text.
    test.each([['say("\\#{@x}")'], ['say("a\\#@x\\#$y")'], ['@b = "\\#{1}:\\#{2}"']])(
        'the text %s with #{ in it comes back escaped',
        async (code) => {
            const { target, converter } = setup();
            await expectRoundTrip(converter, target, code);
        },
    );

    test('a text block with #{ in it is a text, not a join', async () => {
        const { ok, trees } = await convert('say("\\#{@x}")');
        expect(ok).toBe(true);
        expect(trees[0].inputs.MESSAGE).toEqual({ ...text('#{@x}') });
    });

    test('a float in #{} is the text Ruby makes of it', async () => {
        const { ok, trees } = await convert('say("#{1.0}:#{2.5}:#{3}")');
        expect(ok).toBe(true);
        expect(trees[0].inputs.MESSAGE).toEqual(text('1.0:2.5:3'));
    });

    test('two statements in #{} are the wrong instruction', async () => {
        const code = 'say("#{@x; @y}")';
        const { ok, errors } = await convert(code);
        expect(ok).toBe(false);
        expect(errors[0].text).toContain(`"${code}" is the wrong instruction.`);
    });
});

describe('RubyToBlocksConverter/split', () => {
    test('"8:9".split(":") is the method block of a string', async () => {
        const { ok, errors, trees } = await convert('say("8:9".split(":"))');
        expect(errors).toEqual([]);
        expect(ok).toBe(true);
        expect(trees[0].opcode).toBe('smalrubyRuby_stringMethod');
        expect(trees[0].fields.METHOD).toBe('split');
        expect(trees[0].inputs.RECEIVER.fields.TEXT).toBe('8:9');
        expect(trees[0].inputs.ARG1.fields.TEXT).toBe(':');
        expect(trees[0].next.opcode).toBe('looks_say');
        expect(trees[0].next.inputs.MESSAGE.opcode).toBe('smalrubyRuby_returnValue');
    });

    test('[0] of what split gives is the method block [] of an array, not a letter', async () => {
        const { ok, errors, trees } = await convert('say("10:3".split(":")[0])');
        expect(errors).toEqual([]);
        expect(ok).toBe(true);
        const split = trees[0];
        expect(split.fields.METHOD).toBe('split');
        const item = split.next;
        expect(item.opcode).toBe('smalrubyRuby_arrayMethod');
        expect(item.fields.METHOD).toBe('[]');
        expect(item.inputs.RECEIVER.opcode).toBe('smalrubyRuby_returnValue');
        expect(item.inputs.ARG1.fields.NUM).toBe('0');
        expect(item.next.inputs.MESSAGE.opcode).toBe('smalrubyRuby_returnValue');
    });

    test.each([
        ['say("8:9".split(":"))'],
        ['say("8:9".split(":")[0])'],
        ['say("8:9".split(":")[1].to_i)'],
        ['@b = @a.split(",")'],
        ['say(@a.split(@b).first)'],
        ['@i = 1\nsay("8:9".split(":")[@i])'],
        ['koshien.when_connect_game(name: "player1") do\n  say(koshien.goal.split(":")[0].to_i)\nend'],
        [
            'koshien.when_connect_game(name: "player1") do\n  until koshien.player_x == koshien.goal.split(":")[0].to_i\n    koshien.turn_over\n  end\nend',
        ],
    ])('%s comes back as written', async (code) => {
        const { target, converter } = setup();
        await expectRoundTrip(converter, target, code);
    });

    test('a list keeps [n] as the item of the list', async () => {
        const { ok, trees } = await convert('@a = [1, 2]\nsay(@a[0])');
        expect(ok).toBe(true);
        const say = trees[0].next.next.next;
        expect(say.inputs.MESSAGE.opcode).toBe('data_itemoflist');
    });

    test('split with no separator is the wrong instruction', async () => {
        const code = 'say("a b".split)';
        const { ok, errors } = await convert(code);
        expect(ok).toBe(false);
        expect(errors[0].text).toContain(`"${code}" is the wrong instruction.`);
    });
});
