// === Smalruby: This file is Smalruby-specific (v2 hash syntax roundtrip tests) ===
/**
 * V2 hash syntax roundtrip tests.
 * Verifies that Ruby → Blocks → Ruby produces correct output
 * for hash operations using dual-list (keys + values) storage.
 */
import dedent from 'dedent';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby Roundtrip: V2 hash syntax', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    test('global hash literal with symbol keys', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {name: "Alice", age: 30}
        `,
        );
    });

    test('instance hash literal with symbol key', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            @a = {x: 1}
        `,
        );
    });

    test('empty hash literal', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {}
        `,
        );
    });

    test('hash literal with string keys', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {"foo" => "bar"}
        `,
        );
    });

    test('hash literal with hash rocket symbol key normalizes to shorthand', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {:name => "Alice"}
        `,
            dedent`
            $a = {name: "Alice"}
        `,
        );
    });

    test('mixed symbol and string keys', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {name: "Alice", "age" => 30}
        `,
        );
    });

    test('hash read with symbol key', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {name: "Alice"}
            say($a[:name])
        `,
        );
    });

    test('hash read with string key', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {"foo" => "bar"}
            say($a["foo"])
        `,
        );
    });

    test('hash write with symbol key (update existing)', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {name: "Alice"}
            $a[:name] = "Bob"
        `,
        );
    });

    test('hash write with string key', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {"foo" => "bar"}
            $a["foo"] = "baz"
        `,
        );
    });

    test('hash write new key', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {name: "Alice"}
            $a[:age] = 30
        `,
        );
    });

    test('local variable hash literal', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            a = {x: 1}
        `,
        );
    });

    test('local variable hash read', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            a = {x: 1}
            say(a[:x])
        `,
        );
    });

    test('local variable hash write', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            a = {x: 1}
            a[:y] = 2
        `,
        );
    });

    test('instance variable hash full workflow', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            @h = {name: "Alice", age: 30}
            say(@h[:name])
            @h[:age] = 31
        `,
        );
    });

    test('hash with multiple operations', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            $a = {x: 1, y: 2}
            say($a[:x])
            $a[:z] = 3
            say($a[:z])
        `,
        );
    });

    // A key that Ruby does not write without quotes came back as `@h[:a b]` / `{a-b: 1}`, which is not
    // Ruby, so the second run of a right program did not start (issue #4707).
    test.each([
        ['a literal', '@h = {"a-b": 1, "a b": 2, c: 3}'],
        ['reading', 'say(@h[:"a b"])'],
        ['putting', '@h[:"a b"] = 1'],
        ['key?', '@h = {}\nsay(@h.key?(:"a b"))'],
        ['a local hash', 'h = {"a b": 1}\nsay(h[:"a b"])\nh[:"a b"] = 2\nsay(h.key?(:"a b"))'],
        ['a hash of the stage', '$h = {"a b": 1}\nsay($h[:"a b"])'],
        ['a digit first, an empty symbol, a full-width space', '@h = {"1a": 1, "": 2, "あ　い": 3}\nsay(@h[:""])'],
        ['a line break and quotes', '@h = {"a\\nb": 1, "a\\"b": 2}\nsay(@h[:"a\\nb"])\nsay(@h[:"a\\"b"])'],
        ['a symbol value', '@h = {a: :"b c"}\n@h[:a] = :"b c"'],
        ['string keys with quotes', '@h = {"a\\"b" => 1, "c\\\\d" => 2}\nsay(@h["a\\"b"])\n@h["c\\\\d"] = 3'],
    ])('keeps the quotes of a key: %s', async (_name, code) => {
        await expectRoundTrip(converter, target, code);
    });

    test.each([
        [
            '?, !, Japanese, an emoji and reserved words',
            '@h = {ok?: 1, no!: 2, 名前: 3, 😀: 4, Ab: 5, if: 6}\nsay(@h[:if])',
        ],
        [
            'a setter, an operator and a variable are symbols without quotes',
            'say(@h[:a=])\nsay(@h[:+])\nsay(@h[:@a])',
        ],
        ['but not as `key:` of a literal', '@h = {"a=": 1, "+": 2, "@a": 3}'],
    ])('adds no quotes that are not needed: %s', async (_name, code) => {
        await expectRoundTrip(converter, target, code);
    });

    test.each(['say(:"a b")', 'think(:"a b")', '@s = :"a b"\nsay(@s)', 'say(:"a b".to_s)', 'say(:hello)', 'say(:+)'])(
        'a symbol outside of a hash is written the same way: %s',
        async (code) => {
            await expectRoundTrip(converter, target, code);
        },
    );
});
