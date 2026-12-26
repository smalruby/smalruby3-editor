// === Smalruby: This file is Smalruby-specific (string `+` from the evidence of the whole code, issue #1659) ===
/**
 * `@a + "x"` is the string `+` (`operator_join`) when the code sets `@a` only to strings
 * (`gets`, `answer`, `console.gets`, a string literal, `to_s`), even where the converter has not seen the
 * string yet (in a method that reads `@a` first). A name that the code sets to a number stays
 * the number `+` (`operator_add`).
 */
import dedent from 'dedent';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby to blocks: string + from the evidence of the code (issue #1659)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    const opcodesOf = () => Object.values(converter._context.blocks).map((b) => b.opcode);

    describe('a name set only to strings is joined', () => {
        test.each([
            ['@a = gets', '@a = gets\nsay(@a + "x")'],
            ['answer + "!"', 'ask("name?")\nsay(answer + "!")'],
            ['@a = answer', 'ask("name?")\n@a = answer\nsay(@a + "!")'],
            ['@a = "abc"', '@a = "abc"\n@b = @a + "d"'],
            ['@a = 1.to_s', '@a = 1.to_s\nsay(@a + "x")'],
            ['$a = gets', '$a = gets\nsay($a + "x")'],
            ['a local', 'a = gets\nsay(a + "x")'],
            [
                'read in a method before it is set',
                dedent`
                    def f
                      say(@a + "x")
                    end

                    @a = gets
                    f
                `,
            ],
            ['@a += "x"', '@a = gets\n@a += "x"'],
            ['@a = @a + "x"', '@a = gets\n@a = @a + "x"\nsay(@a)'],
            ['@a + 1.to_s', '@a = gets\nsay(@a + 1.to_s)'],
            ['@a + @b, @b set to a string literal', '@a = gets\n@b = "x"\nsay(@a + @b)'],
            ['a local += "x"', 'a = gets\na += "x"'],
            // `console.gets` is `【外部からの入力】` of the Japanese mode (issue #2610).
            ['@x = console.gets', '@x = console.gets\nconsole.puts(@x + "さん")'],
            ['@y = @x + "さん", @x = console.gets', '@x = console.gets\n@y = @x + "さん"\nconsole.puts(@y)'],
            ['a local = console.gets', 'a = console.gets\nconsole.puts(a + "さん")'],
            ['set to the joined console.gets', 'a = console.gets\nb = a + "さん"\nconsole.puts(b)'],
            [
                'a local in a method',
                dedent`
                    def f
                      a = gets
                      say(a + "x")
                    end

                    f
                `,
            ],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(opcodesOf()).toContain('operator_join');
            expect(opcodesOf()).not.toContain('operator_add');
        });
    });

    describe('a name set to a number is added', () => {
        test.each([
            ['@a = 0', '@a = 0\nsay(@a + 1)'],
            ['@a += 1', '@a += 1\nsay(@a + 1)'],
            [
                'read in a method before it is set',
                dedent`
                    def f
                      say(@a + 1)
                    end

                    @a = 0
                    f
                `,
            ],
            ['a string and a number', '@a = gets\n@a = 0\nsay(@a + 1)'],
            // Not known to be a String on the right: the number `+`, as before.
            ['@a = gets then @a + 1', '@a = gets\nsay(@a + 1)'],
            ['@a = gets then @a + @b', '@a = gets\nsay(@a + @b)'],
            // Two numbers asked with gets and added: keep the addition the program runs as.
            ['@a + @b, both set by gets', '@a = gets\n@b = gets\nsay(@a + @b)'],
            // The same for `console.gets` (`【外部からの入力】` of the Japanese mode, issue #2610).
            ['@x = console.gets then @x + 1', '@x = console.gets\nconsole.puts(@x + 1)'],
            ['@x + @y, both set by console.gets', '@x = console.gets\n@y = console.gets\nconsole.puts(@x + @y)'],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(opcodesOf()).toContain('operator_add');
            expect(opcodesOf()).not.toContain('operator_join');
        });
    });

    // `x + "..."` runs only when `x` is a String (a number raises a TypeError), so a name the code
    // does not set to anything else is joined with a string literal (issue #2168).
    describe('a name not set to a number + a string literal is joined (issue #2168)', () => {
        test.each([
            ['@a never set', 'say(@a + "x")'],
            ['「」 in the string', 'puts(@namae + "には「く」がある")'],
            ['a string of digits', 'say(@a + "1")'],
            ['$a never set', 'say($a + "x")'],
            ['two string literals', 'say(@a + "x" + "y")'],
            [
                'an argument of a method',
                dedent`
                    def f(name)
                      say(name + "さん")
                    end

                    f("a")
                `,
            ],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(opcodesOf()).toContain('operator_join');
            expect(opcodesOf()).not.toContain('operator_add');
        });

        test.each([
            ['set to a number', '@a = 0\nsay(@a + "x")'],
            ['a list', '@a = [1]\nsay(@a + "x")'],
        ])('%s: not a String, so it stays an error', async (_name, code) => {
            expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        });
    });

    // The value of a method that returns a String is a String (issue #5134).
    describe.each(['1', '2'])(
        'a name set to the value of a string method is joined (issue #5134, version %s)',
        (v) => {
            // How a method is written in each version
            const self = v === '1' ? 'self.' : '';

            beforeEach(() => {
                converter = makeConverter(target, runtime, { version: v });
            });

            test.each([
                ['upcase', '@a = "x".upcase\nsay(@a + "b")'],
                ['downcase', '@a = "X".downcase\nsay(@a + "b")'],
                ['reverse', '@a = "xy".reverse\nsay(@a + "b")'],
                ['delete', '@a = "xy".delete("x")\nsay(@a + "b")'],
                ['gsub', '@a = "xy".gsub("x", "z")\nsay(@a + "b")'],
                ['*', '@a = "xy" * 3\nsay(@a + "b")'],
                ['a chain', '@a = "xy".reverse.upcase.reverse\nsay(@a + "b")'],
                ['a method of gets', '@a = gets.upcase\nsay(@a + "b")'],
                ['join of split', '@a = "1:2".split(":").join("-")\nsay(@a + "b")'],
                ['an item of split', '@a = "1:2".split(":")[0]\nsay(@a + "b")'],
                ['a global', '$a = "x".upcase\nsay($a + "b")'],
                ['a local', 'a = "x".upcase\nsay(a + "b")'],
                ['+=', '@a = "x".upcase\n@a += "b"'],
                ['+ a variable set to a string', '@a = "x".upcase\n@b = "y"\nsay(@a + @b)'],
                ['reverse of a string variable', '@a = "xy"\n@b = @a.reverse\nsay(@b + "b")'],
                ['reverse of itself', '@a = "xy"\n@a = @a.reverse\nsay(@a + "b")'],
                ['reverse of a reverse', '@a = "xy"\n@b = @a.reverse\n@c = @b.reverse\nsay(@c + "b")'],
                ['delete of a string variable', '@a = "xy"\n@b = @a.delete("x")\nsay(@b + "b")'],
                ['delete of a variable never set', '@b = @a.delete("x")\nsay(@b + "b")'],
                ['delete, then reverse', '@a = "xy"\n@b = @a.delete("x").reverse\nsay(@b + "b")'],
                ['reverse, then delete', '@a = "xy"\n@b = @a.reverse.delete("x")\nsay(@b + "b")'],
                ['delete of an item', '@a = "xy"\n@b = @a[0].delete("x")\nsay(@b + "b")'],
                [
                    'reverse of an argument',
                    dedent`
                    def ${self}f(name)
                      a = name.reverse
                      say(a + "b")
                    end
                `,
                ],
                [
                    'read in a method before it is set',
                    dedent`
                    def ${self}f
                      say(@a + "b")
                    end

                    @a = "x".upcase
                    f
                `,
                ],
            ])('%s', async (_name, code) => {
                await expectRoundTrip(converter, target, code);
                expect(opcodesOf()).toContain('operator_join');
                expect(opcodesOf()).not.toContain('operator_add');
            });

            test('a number on the right stays the number +, as before', async () => {
                await expectRoundTrip(converter, target, '@a = "3".reverse\nsay(@a + 1)');
                expect(opcodesOf()).toContain('operator_add');
            });

            test.each([
                ['split', '@a = "1:2".split(":")\nsay(@a + "b")'],
                ['split, a string too', '@a = ""\n@a = "1:2".split(":")\nsay(@a + "b")'],
                ['reverse of split', '@a = "1:2".split(":").reverse\nsay(@a + "b")'],
                ['reverse of a variable set to split', '@a = "1:2".split(":")\n@b = @a.reverse\nsay(@b + "b")'],
                [
                    'reverse of a variable set to a string and split',
                    '@a = ""\n@a = "1:2".split(":")\n@b = @a.reverse\n@c = @b.reverse\nsay(@c + "b")',
                ],
                ['max', '@a = "1 2".max\nsay(@a + "b")'],
                ['set to a number too', '@a = "x".upcase\n@a = 0\nsay(@a + "b")'],
            ])('%s: not known to be a String, so it stays an error', async (_name, code) => {
                expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
            });
        },
    );

    describe('arrays of version 2 (issue #5134)', () => {
        test('join of a list gives a String', async () => {
            await expectRoundTrip(converter, target, '@a = [1, 2]\n@b = @a.join(",")\nsay(@b + "b")');
            expect(opcodesOf()).toContain('operator_join');
        });

        test.each([
            ['sort', '@a = [1, 2]\n@b = @a.sort\nsay(@b + "b")'],
            ['reverse', '@a = [1, 2]\n@b = @a.reverse\nsay(@b + "b")'],
            ['reverse, a string too', '@a = [1, 2]\n@b = ""\n@b = @a.reverse\nsay(@b + "b")'],
            // `delete` of an array or a hash gives the item, which may be a number
            ['delete', '@a = [1, 2]\n@b = @a.delete(1)\nsay(@b + "b")'],
            ['delete, then reverse', '@a = [1, 2]\n@b = @a.delete(1).reverse\nsay(@b + "b")'],
        ])('%s of a list stays an error', async (_name, code) => {
            expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        });

        test('delete of a hash stays an error, and the number + as before', async () => {
            const code = '@h = {"a" => 1}\n@b = @h.delete("a")';
            expect(await converter.targetCodeToBlocks(target, `${code}\nsay(@b + "b")`)).toBe(false);

            ({ target, runtime } = makeSpriteTarget());
            converter = makeConverter(target, runtime, { version: '2' });
            await expectRoundTrip(converter, target, `${code}\n@c = "x"\nsay(@b + @c)`);
            expect(opcodesOf()).toContain('operator_add');
        });

        test('delete of a list that only the project has stays an error', async () => {
            target.createVariable('l', 'l', 'list');
            expect(await converter.targetCodeToBlocks(target, '@b = @l.delete(1)\nsay(@b + "b")')).toBe(false);
        });
    });

    test('@a += @b, both set by gets, stays the number change as before', async () => {
        await expectRoundTrip(converter, target, '@a = gets\n@b = gets\n@a += @b');
        expect(opcodesOf()).toContain('data_changevariableby');
        expect(opcodesOf()).not.toContain('operator_join');
    });
});
