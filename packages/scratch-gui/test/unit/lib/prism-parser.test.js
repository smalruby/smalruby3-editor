import { loadPrism } from '../../../src/lib/prism-parser';
import { forEachNode } from '../../../src/lib/ruby-to-blocks-converter/node-walk';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../helpers/ruby-roundtrip-helper';

const integerValues = async (code) => {
    const prism = await loadPrism();
    const values = [];
    forEachNode(prism.parse(code).value, {
        enter(node, type) {
            if (type === 'IntegerNode') values.push(node.value);
        },
    });
    return values;
};

describe('PrismParser', () => {
    test('it should parse ruby code', async () => {
        const prism = await loadPrism();
        const parseResult = prism.parse('move(10)');
        expect(parseResult).toBeDefined();
        expect(parseResult.errors).toHaveLength(0);
        expect(parseResult.value).toBeDefined();
        expect(parseResult.value.constructor.name).toBe('ProgramNode');
        expect(parseResult.value.statements.body).toHaveLength(1);
    });

    test('it should return errors for invalid ruby code', async () => {
        const prism = await loadPrism();
        const parseResult = prism.parse('move(');
        expect(parseResult.errors).not.toHaveLength(0);
    });

    test('it should give the offsets in the UTF-8 bytes of a source with Japanese', async () => {
        const prism = await loadPrism();
        const source = 'say("こんにちは")\nmove(10)';
        const parseResult = prism.parse(source);
        expect(parseResult.errors).toHaveLength(0);
        const [say, move] = parseResult.value.statements.body;
        const bytes = new TextEncoder().encode(source);
        const textOf = (location) =>
            new TextDecoder().decode(bytes.subarray(location.startOffset, location.startOffset + location.length));
        expect(textOf(say.location)).toBe('say("こんにちは")');
        expect(move.location.startOffset).toBe(new TextEncoder().encode('say("こんにちは")\n').length);
        expect(textOf(move.location)).toBe('move(10)');
        expect(say.arguments_.arguments_[0].unescaped.value).toBe('こんにちは');
    });

    test('it should give the comments of a source with Japanese', async () => {
        const prism = await loadPrism();
        const parseResult = prism.parse('# あいう\nmove(10)');
        expect(parseResult.comments).toHaveLength(1);
        expect(parseResult.comments[0].location.startOffset).toBe(0);
        expect(parseResult.comments[0].location.length).toBe(new TextEncoder().encode('# あいう').length);
    });
});

// `@ruby/prism` before 2.2.0 read 2^31 and more as a signed 32-bit number, so `move(3000000000)`
// came back as `move(-1294967296)` (issue #2048). prism 2.2.0 reads them right.
// prism gives a BigInt for 2^32 and more, and for -2^31 and less. A BigInt cannot be in the JSON of a
// project, so the parse gives a number (the numbers of Scratch are floating point numbers).
describe('prism parse integers', () => {
    test('reads 2^31 and more right', async () => {
        expect(
            await integerValues('move(2147483647)\nmove(2147483648)\nmove(-2147483648)\nmove(3000000000)'),
        ).toEqual([2147483647, 2147483648, -2147483648, 3000000000]);
    });

    test('reads the integers after multibyte characters right', async () => {
        expect(await integerValues('say("こんにちは")\nmove(4294967297)')).toEqual([4294967297]);
    });

    test('reads the integers with a base prefix and _ right', async () => {
        expect(
            await integerValues('move(3_000_000_000)\nmove(0x80000000)\nmove(0b10000000000000000000000000000000)'),
        ).toEqual([3000000000, 2147483648, 2147483648]);
    });

    test('keeps the small integers', async () => {
        expect(await integerValues('move(10)\nmove(-5)\nmove(0x10)')).toEqual([10, -5, 16]);
    });

    test('gives numbers, not BigInt, for the large integers', async () => {
        const values = await integerValues(
            'move(4294967297)\nmove(-2147483649)\nmove(-3_000_000_000)\nmove(0xFFFFFFFFFF)\nmove(9007199254740993)',
        );
        expect(values).toEqual([4294967297, -2147483649, -3000000000, 0xffffffffff, 9007199254740992]);
        values.forEach((value) => expect(typeof value).toBe('number'));
    });
});

describe('Ruby -> blocks -> Ruby with large integers', () => {
    const roundTrip = async (code) => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: '2' });
        return rubyToBlocksToRuby(converter, target, code);
    };

    test.each([
        'move(2147483647)',
        'move(2147483648)',
        'move(3000000000)',
        'move(-2147483648)',
        'move(4294967297)',
        'move(-3000000000)',
    ])('%s comes back as it is', async (code) => {
        expect((await roundTrip(code)).trim()).toBe(code);
    });

    test('the blocks of a large integer can be in the JSON of a project', async () => {
        const { target, runtime } = makeSpriteTarget();
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: '2' });
        await rubyToBlocksToRuby(converter, target, 'move(4294967297)\nmove(-3000000000)');
        expect(() => JSON.stringify(target.blocks._blocks)).not.toThrow();
    });

    test('rand(1..2147483648) keeps the upper end', async () => {
        expect((await roundTrip('say(rand(1..2147483648))')).trim()).toBe('say(rand(1..2147483648))');
    });
});
