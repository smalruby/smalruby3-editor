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
    makeStageTarget,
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

    // Both sides are the values of methods that return a String (issue #5153).
    describe.each(['1', '2'])('the values of string methods are joined (issue #5153, version %s)', (v) => {
        const self = v === '1' ? 'self.' : '';

        beforeEach(() => {
            converter = makeConverter(target, runtime, { version: v });
        });

        // The code, and the Ruby it comes back as: the values are saved in variables. That Ruby is joined too.
        const expectJoined = async (code, expected) => {
            await expectRoundTrip(converter, target, code, expected);
            expect(opcodesOf()).toContain('operator_join');
            expect(opcodesOf()).not.toContain('operator_add');
            expect(opcodesOf()).not.toContain('data_changevariableby');

            ({ target, runtime } = makeSpriteTarget());
            converter = makeConverter(target, runtime, { version: v });
            await expectRoundTrip(converter, target, expected);
            expect(opcodesOf()).toContain('operator_join');
            expect(opcodesOf()).not.toContain('operator_add');
            expect(opcodesOf()).not.toContain('data_changevariableby');
        };
        const twoValues = (left, right) => `@_ret1 = ${left}\n@_ret2 = ${right}\nsay(@_ret1 + @_ret2)`;

        test.each([
            ['reverse', '"ab".reverse', '"cd".reverse'],
            // 7 as an addition: "34" as in Ruby
            ['digits', '"3".reverse', '"4".reverse'],
            ['*', '"ab" * 2', '"cd" * 2'],
            ['an item of split', '"1 2".split(" ")[0]', '"3 4".split(" ")[1]'],
            ['gets on the left', 'gets.reverse', '"cd".reverse'],
            ['gets on the right', '"cd".reverse', 'gets.reverse'],
        ])('%s', async (_name, left, right) => {
            await expectJoined(`say(${left} + ${right})`, twoValues(left, right));
        });

        test('reverse of a string variable', async () => {
            await expectJoined(
                '@a = "ab"\nsay(@a.reverse + @a.upcase)',
                `@a = "ab"\n${twoValues('@a.reverse', '@a.upcase')}`,
            );
        });

        test('a value and gets', async () => {
            await expectJoined('say("cd".reverse + gets)', '@_ret1 = "cd".reverse\nsay(@_ret1 + gets)');
        });

        test('three values', async () => {
            await expectJoined(
                'say("a".reverse + "b".reverse + "c".reverse)',
                '@_ret1 = "a".reverse\n@_ret2 = "b".reverse\n@_ret3 = "c".reverse\nsay(@_ret1 + @_ret2 + @_ret3)',
            );
        });

        test('the arguments of a method', async () => {
            await expectJoined(
                `def ${self}f(n, m)\n  say(n.reverse + m.reverse)\nend`,
                `def ${self}f(n, m)\n  @_ret1 = n.reverse\n  @_ret2 = m.reverse\n  say(@_ret1 + @_ret2)\nend`,
            );
        });

        test('+= of two values', async () => {
            await expectJoined(
                '@a = "z".reverse\n@a += "ab".reverse + "cd".reverse',
                '@a = "z".reverse\n@_ret1 = "ab".reverse\n@_ret2 = "cd".reverse\n@a += @_ret1 + @_ret2',
            );
        });

        test.each([
            ['+= of a value', '@a = "ab".reverse\n@a += "cd".reverse'],
            ['two variables set to values', '@a = "ab".reverse\n@b = "cd".reverse\nsay(@a + @b)'],
            ['two locals set to values', 'a = "ab".reverse\nb = "cd".reverse\nsay(a + b)'],
            ['the letters of strings', 'say("ab"[0] + "cd"[1])'],
            ['the letters of a string variable', '@a = "ab"\nsay(@a[0] + @a[1])'],
        ])('%s: comes back as written', async (_name, code) => {
            await expectJoined(code, code);
        });

        // `@_ret1` is used again by the next statement: each `+` is decided by the values just before it.
        test('a statement of strings and a statement of other values', async () => {
            const numbers = twoValues('"ab".max', '"cd".max');
            const strings = twoValues('"ab".reverse', '"cd".reverse');
            const code = `${strings}\n${numbers}\n${strings}`;
            await expectRoundTrip(
                converter,
                target,
                'say("ab".reverse + "cd".reverse)\nsay("ab".max + "cd".max)\nsay("ab".reverse + "cd".reverse)',
                code,
            );
            const countOf = (opcode) => opcodesOf().filter((o) => o === opcode).length;
            expect([countOf('operator_join'), countOf('operator_add')]).toEqual([2, 1]);

            ({ target, runtime } = makeSpriteTarget());
            converter = makeConverter(target, runtime, { version: v });
            await expectRoundTrip(converter, target, code);
            expect([countOf('operator_join'), countOf('operator_add')]).toEqual([2, 1]);
        });

        // Two numbers asked and added: keep the addition the program runs as.
        test.each([
            ['the items of gets', 'gets.split(" ")[0]', 'gets.split(" ")[1]'],
            ['the items of answer', 'answer.split(" ")[0]', 'answer.split(" ")[1]'],
            ['console.gets', 'console.gets.delete(",")', 'console.gets.delete(",")'],
            ['not only strings', '"ab".max', '"cd".max'],
            ['a string and another value', '"ab".reverse', '"cd".max'],
        ])('%s: stays the number +', async (_name, left, right) => {
            await expectRoundTrip(converter, target, `say(${left} + ${right})`, twoValues(left, right));
            expect(opcodesOf()).toContain('operator_add');
            expect(opcodesOf()).not.toContain('operator_join');

            ({ target, runtime } = makeSpriteTarget());
            converter = makeConverter(target, runtime, { version: v });
            await expectRoundTrip(converter, target, twoValues(left, right));
            expect(opcodesOf()).toContain('operator_add');
            expect(opcodesOf()).not.toContain('operator_join');
        });

        test.each([
            ['the methods of a variable set by gets', '@a = gets', '@a.delete(",")', '@a.delete(".")'],
            ['the methods of a copy of it', '@a = gets\n@b = @a', '@a.delete(",")', '@b.delete(",")'],
        ])('%s: stays the number +', async (_name, before, left, right) => {
            await expectRoundTrip(
                converter,
                target,
                `${before}\nsay(${left} + ${right})`,
                `${before}\n${twoValues(left, right)}`,
            );
            expect(opcodesOf()).toContain('operator_add');
            expect(opcodesOf()).not.toContain('operator_join');
        });

        test.each([
            ['the letters of a variable set by gets', '@a = gets\nsay(@a[0] + @a[1])'],
            ['a string and a number', 'say("ab".reverse + 1)'],
            ['a string and a variable never set', 'say("ab".reverse + @x)'],
            ['a variable never set and a string', 'say(@x + "ab".reverse)'],
        ])('%s: stays the number +, as before', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(opcodesOf()).toContain('operator_add');
            expect(opcodesOf()).not.toContain('operator_join');
        });
    });

    // A copy of a variable holds what the variable holds (issue #5153).
    describe.each(['1', '2'])('a copy of a string variable is joined (issue #5153, version %s)', (v) => {
        const self = v === '1' ? 'self.' : '';

        beforeEach(() => {
            converter = makeConverter(target, runtime, { version: v });
        });

        test.each([
            ['a copy', '@a = "ab"\n@b = @a\nsay(@b + "c")'],
            ['a copy of the value of a method', '@a = "ab".reverse\n@b = @a\nsay(@b + "c")'],
            ['a copy of a copy', '@a = "ab"\n@b = @a\n@c = @b\nsay(@c + "c")'],
            ['a local', 'a = "ab"\nb = a\nsay(b + "c")'],
            ['a global', '$a = "ab"\n$b = $a\nsay($b + "c")'],
            ['a copy of gets', '@a = gets\n@b = @a\nsay(@b + "c")'],
            ['two copies', '@a = "ab"\n@b = @a\n@c = "cd"\n@d = @c\nsay(@b + @d)'],
            ['+=', '@a = "ab"\n@b = @a\n@b += "c"'],
            ['a copy of a joined string', '@x = 1\n@a = "x" + @x.to_s\n@b = @a\nsay(@b + "c")'],
            ['reverse of a copy', '@a = "ab"\n@b = @a\n@c = @b.reverse\nsay(@c + "c")'],
            ['each a copy of the other', '@a = "ab"\n@b = @a\n@a = @b\nsay(@b + "c")'],
            // Not set to anything but a String: only a String runs in Ruby (issue #2168)
            ['a copy of a variable never set', '@b = @a\nsay(@b + "c")'],
            ['a copy of an argument', `def ${self}f(n)\n  b = n\n  say(b + "c")\nend`],
            ['read in a method before it is set', `def ${self}f\n  say(@b + "c")\nend\n\n@a = "ab"\n@b = @a\nf`],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(opcodesOf()).toContain('operator_join');
            expect(opcodesOf()).not.toContain('operator_add');
        });

        test.each([
            ['a number on the right', '@a = "x"\n@b = @a\nsay(@b + 1)'],
            ['a copy of a number', '@a = 1\n@b = @a\nsay(@b + 1)'],
            ['gets and its copy', '@a = gets\n@b = @a\nsay(@b + @a)'],
            ['copies of variables never set', '@b = @a\n@d = @c\nsay(@b + @d)'],
            [
                'a string, or a copy of a variable never set',
                '@b = "x"\n@b = @a\n@c = "y".reverse\n@d = @b\nsay(@d + @c)',
            ],
        ])('%s: stays the number +, as before', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(opcodesOf()).toContain('operator_add');
            expect(opcodesOf()).not.toContain('operator_join');
        });

        test.each([
            ['a number', '@a = 1\n@b = @a\nsay(@b + "c")'],
            ['a string and a number', '@a = "ab"\n@a = 1\n@b = @a\nsay(@b + "c")'],
            ['the sum of two gets', '@a = gets\n@b = gets\n@c = @a + @b\n@d = @c\nsay(@d + "c")'],
        ])('a copy of %s stays an error', async (_name, code) => {
            expect(await converter.targetCodeToBlocks(target, code)).toBe(false);
        });
    });

    // On the stage the values are saved in `$_ret1`: the last value of each decides too (issue #5153).
    test('the stage: the values of string methods are joined, other values are added', async () => {
        const code = dedent`
            $_ret1 = "ab".reverse
            $_ret2 = "cd".reverse
            $a = $_ret1 + $_ret2
            $_ret1 = "ab".max
            $_ret2 = "cd".max
            $a = $_ret1 + $_ret2
        `;
        ({ target, runtime } = makeStageTarget());
        converter = makeConverter(target, runtime, { version: '2' });
        await expectRoundTrip(converter, target, code);
        expect(
            opcodesOf()
                .filter((o) => /^operator_/.test(o))
                .sort(),
        ).toEqual(['operator_add', 'operator_join']);
    });

    test('a copy of a list or a hash stays an error (issue #5153)', async () => {
        expect(await converter.targetCodeToBlocks(target, '@a = [1, 2]\n@b = @a\nsay(@b + "c")')).toBe(false);
        expect(await converter.targetCodeToBlocks(target, '@a = {"a" => 1}\n@b = @a\nsay(@b + "c")')).toBe(false);
        target.createVariable('l', 'l', 'list');
        expect(await converter.targetCodeToBlocks(target, '@b = @l\nsay(@b + "c")')).toBe(false);
    });

    test('join of a list set by gets stays the number + (issue #5153)', async () => {
        const values = '@_ret1 = @s.join("")\n@_ret2 = @s.join("")\nsay(@_ret1 + @_ret2)';
        await expectRoundTrip(
            converter,
            target,
            '@s = gets.split(" ")\nsay(@s.join("") + @s.join(""))',
            `@s = gets.split(" ")\n${values}`,
        );
        expect(opcodesOf()).toContain('operator_add');
    });

    test('@a += @b, both set by gets, stays the number change as before', async () => {
        await expectRoundTrip(converter, target, '@a = gets\n@b = gets\n@a += @b');
        expect(opcodesOf()).toContain('data_changevariableby');
        expect(opcodesOf()).not.toContain('operator_join');
    });
});
