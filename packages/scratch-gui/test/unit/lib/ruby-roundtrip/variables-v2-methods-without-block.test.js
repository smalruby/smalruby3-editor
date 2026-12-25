// === Smalruby: This file is Smalruby-specific (v2 hash and array methods that have no block) ===
/**
 * A method that a hash or an array has no block for is a wrong instruction on its line: it became a
 * block of a string or of an empty list, which ran and did nothing without saying so (issue #4782).
 */
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
    rubyToBlocksToRuby,
} from '../../helpers/ruby-roundtrip-helper';

const inFlag = (lines) => `when_flag_clicked do\n${lines.map((line) => `  ${line}`).join('\n')}\nend`;

describe('Ruby Roundtrip: V2 methods that a hash or an array has no block for (#4782)', () => {
    let target, stage, runtime, converter;

    beforeEach(() => {
        ({ target, stage, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    const expectWrongInstruction = async (lines, row = lines.length) => {
        const error = await rubyToBlocksToRuby(converter, target, inFlag(lines)).catch((e) => e);
        expect(error).toBeInstanceOf(Error);
        expect(error.message).toMatch(new RegExp(`"row":${row},`));
        expect(error.message).toMatch(/is the wrong instruction/);
    };

    const NAMES = ['@x', '$x', 'x'];
    const HASH_LINES = [
        'X.clear',
        'X.push(1)',
        'X.push(:a)',
        'X << 1',
        'X.insert(0, 1)',
        'X.delete_at(0)',
        'X.delete_at(-1)',
        'say(X.index(1))',
        'say(X.include?("a"))',
        'X.upcase',
        'X.downcase',
        'X.lines',
        'X.gsub("a", "b")',
        'X.gsub!("a", "b")',
        'X.reverse',
        'X.reverse!',
        'X.join',
        'X.join(",")',
        'say(X.first)',
        'X.last',
        'X.max',
        'X.min',
        'X.sort',
        'X.sort!',
        '(X).clear',
    ];
    // A key that is not a symbol or a string literal read or set an empty list named after the hash (#4800).
    const HASH_KEY_LINES = [
        'say(X[@k])',
        'say(X[0])',
        'say(X[-1])',
        'say(X[@k + 1])',
        'say(X["a" + @k])',
        'say((X)[@k])',
        'say(X[@k].to_i)',
        'X[@k] = 2',
        'X[0] = 1',
        'X[@k] = :a',
        'X[@k] = X[:a]',
        'X[@k + 1] = "b"',
    ];
    // The methods of a number became a block of an empty variable (0) or of the items in one text.
    const NUMBER_LINES = ['say(X.to_i)', 'say(X.round)', 'say(X.abs)', 'say(X.floor)', 'say(X.ceil)'];
    const ARRAY_LINES = [
        'X.delete(1)',
        'X.delete(:a)',
        'X.delete!(1)',
        'say(X.delete(1))',
        'X.upcase',
        'X.downcase',
        'X.lines',
        'X.gsub("a", "b")',
        'X.gsub!("a", "b")',
        'say(X.keys)',
        'say(X.values)',
    ];
    const casesOf = (lines) => NAMES.flatMap((name) => lines.map((line) => [name, line.replace(/X/g, name)]));

    test.each(casesOf([...HASH_LINES, ...HASH_KEY_LINES, ...NUMBER_LINES]))(
        'a hash %s: %s is a wrong instruction',
        async (name, line) => {
            await expectWrongInstruction([`${name} = {a: 1}`, line]);
        },
    );

    test.each(casesOf([...ARRAY_LINES, ...NUMBER_LINES]))(
        'an array %s: %s is a wrong instruction',
        async (name, line) => {
            await expectWrongInstruction([`${name} = [1, 2]`, line]);
        },
    );

    test('an empty hash with only a method of a list is still a hash', async () => {
        await expectWrongInstruction(['@h = {}', '@h.push(1)']);
        await expectWrongInstruction(['@h = {}', '@h[@k] = 1']);
    });

    test('the key of `each` cannot read the hash', async () => {
        await expectWrongInstruction(['@h = {a: 1}', '@h.each do |k, v|', '  say(@h[k])', 'end'], 3);
    });

    // The wrong line made the name a list, and a right line before it was told to write `@x[:b.to_s]`.
    test.each(casesOf(['X[@k] = 1', 'X[0] = 1', 'X.push(1)']))(
        'the wrong line of a hash %s is %s, not the lines with a symbol before it',
        async (name, line) => {
            await expectWrongInstruction([`${name} = {a: 1}`, `${name}[:b] = 2`, `say(${name}[:a])`, line]);
        },
    );

    test('the parameter of a method that gets an array is an array', async () => {
        const code = ['def foo(a)', '  a.delete(1)', 'end', '', inFlag(['@a = [1, 2]', 'foo(@a)'])].join('\n');
        await expect(rubyToBlocksToRuby(converter, target, code)).rejects.toThrow(/is the wrong instruction/);
    });

    describe('what is in the project', () => {
        const convertStage = (lines) =>
            expectRoundTrip(makeConverter(stage, runtime, { version: '2' }), stage, inFlag(lines));

        test.each(['$x.clear', '$x.push(1)', '$x.first', '$x.upcase', 'say($x[@k])', '$x[0] = 1'])(
            '%s of a hash that the stage sets is a wrong instruction',
            async (line) => {
                await convertStage(['$x = {a: 1}']);
                await expectWrongInstruction([line]);
            },
        );

        test.each(['$x.delete(1)', '$x.upcase', 'say($x.keys)'])(
            '%s of an array that the stage sets is a wrong instruction',
            async (line) => {
                await convertStage(['$x = [1, 2]']);
                await expectWrongInstruction([line]);
            },
        );

        test('a method of a string is kept for a string that the stage sets', async () => {
            await convertStage(['$x = "abc"']);
            await expectRoundTrip(converter, target, inFlag(['$x.delete("a")', '$x.upcase']));
        });

        // `length` makes a list of a name that nothing sets. The stage may set it to a string later.
        test('a list that only a guess made does not make a method of a string an error', async () => {
            const code = inFlag(['say($x.length)', '$x.upcase']);
            await expectRoundTrip(converter, target, code);
            await expectRoundTrip(converter, target, code);
        });

        // The lists of a hash stay in the project after its name is set to an array.
        test('methods of an array are kept for a name that was once a hash', async () => {
            await expectRoundTrip(converter, target, inFlag(['@x = {a: 1}']));
            await expectRoundTrip(converter, target, inFlag(['@x = [1, 2]', '@x.push(3)', '@x.first']));
            await expectRoundTrip(converter, target, inFlag(['@x.push(3)', '@x.clear', '@x.first']));
        });

        test('an index is kept for a name that was once a hash', async () => {
            await expectRoundTrip(converter, target, inFlag(['@x = {a: 1}']));
            await expectRoundTrip(converter, target, inFlag(['@x = [1, 2]', '@x[@k] = 3', 'say(@x[0])']));
            await expectRoundTrip(converter, target, inFlag(['say(@x[@k])']));
            await expectRoundTrip(converter, target, inFlag(['@x[0] = 3']));
        });

        test('an index is kept for a global that the stage changed from a hash to an array', async () => {
            await convertStage(['$x = {a: 1}']);
            await convertStage(['$x = [1, 2]']);
            await expectRoundTrip(converter, target, inFlag(['say($x[@k])']));
            await expectRoundTrip(converter, target, inFlag(['$x[0] = 3']));
        });

        test('an index is kept for a global that the stage changed from a hash to a string', async () => {
            await convertStage(['$x = {a: 1}']);
            await convertStage(['$x = "abc"']);
            await expectRoundTrip(converter, target, inFlag(['say($x[0])']));
        });
    });

    test.each([
        ['a hash in one place and an array in another', ['@x = {a: 1}', '@x = [1, 2]', '@x.clear']],
        ['methods of an array', ['@x = [1, 2]', '@x.push(3)', '@x.sort', '@x.reverse', '@x.join(",")', '@x.clear']],
        ['methods of a string', ['@x = "abc"', '@x.upcase', '@x.gsub!("a", "b")', '@x.delete("a")']],
        ['an index of an array', ['@x = [1, 2]', 'say(@x[@k])', 'say(@x[0])', '@x[@k] = 3', '@x[0] = 4']],
        ['an index of a string', ['@x = "abc"', 'say(@x[@k])', 'say(@x[0])']],
        ['an index of a name that nothing sets', ['say(@x[@k])', '@x[0] = 1']],
        ['a hash in one place and an index of an array', ['@x = {a: 1}', '@x = [1, 2]', 'say(@x[0])']],
        ['a variable as the key of `key?`', ['@x = {a: 1}', 'say(@x.key?(@k))']],
        [
            'the keys of a hash',
            ['@x = {a: 1, "b" => 2}', 'say(@x[:a])', 'say(@x["b"])', '@x[:c] = @k', '@x["d"] = 1'],
        ],
        ['an item of an array', ['@x = [1, 2]', '@x[0].upcase', '@x[0].delete("1")']],
        ['an item of an array as a number', ['@x = [1, 2]', 'say(@x[0].to_i)', 'say(@x.first.abs)']],
        ['the value of a hash as a number', ['@x = {a: 1}', 'say(@x[:a].to_i)', 'say(@x.length.abs)']],
        ['methods of a number', ['@x = 1.5', 'say(@x.to_i)', 'say(@x.round)', 'say(@x.abs)']],
        ['emptying a hash with `{}`', ['@x = {a: 1}', '@x = {}']],
        ['the values of a hash', ['@x = {a: 1}', 'say(@x.values.first)', 'say(@x.keys.join(","))']],
        ['a block parameter named like an array', ['x = ["a"]', '@y = ["b"]', '@y.each do |x|', '  x.upcase', 'end']],
    ])('%s: stays as written', async (_name, lines) => {
        await expectRoundTrip(converter, target, inFlag(lines));
    });

    // `@_x_list_` is the list `x` in the blocks (issue #1622), and not the hash `@x`.
    test('the list beside a hash is not the hash', async () => {
        const code = inFlag(['@x = {a: 1}', '@_x_list_ = [1]', '@_x_list_.clear']);
        await expect(rubyToBlocksToRuby(converter, target, code)).resolves.toEqual(expect.any(String));
    });

    test('the local that a block parameter has the name of is not told as a hash', async () => {
        const lines = ['x = {a: 1}', '@y = ["b"]', '@y.each do |x|', '  x.upcase', 'end'];
        await expectRoundTrip(converter, target, inFlag(lines));
    });

    test('a hash of the project in version 1 tells to change the version', async () => {
        await expectRoundTrip(converter, target, inFlag(['$x = {a: 1}']));
        const version1 = makeConverter(target, runtime, { version: '1' });
        await expect(rubyToBlocksToRuby(version1, target, inFlag(['$x.push(1)']))).rejects.toThrow(/version 2/);
    });
});
