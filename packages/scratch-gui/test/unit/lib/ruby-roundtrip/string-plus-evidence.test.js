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

    // `x + s` with `s` holding a String where it is converted runs only when `x` is a String too (a number
    // or a list raises a TypeError), so it is joined although the code also sets `x` to a value of
    // unknown type (an item of a list, `x + s` itself). The AI of the lessons that predicts words
    // makes a sentence from what was entered: `@文 = answer` then `@文 = @文 + @文字` (issue #3614).
    describe('a name of unknown type + a name holding a string is joined (issue #3614)', () => {
        // The `+` blocks of the code, without the `+ 1` of the index of `@l[0]` (`data_itemoflist`)
        const plusOpcodes = () => {
            const blocks = converter._context.blocks;
            return Object.values(blocks)
                .filter((b) => ['operator_add', 'operator_join'].includes(b.opcode))
                .filter((b) => !(b.parent && blocks[b.parent] && blocks[b.parent].opcode === 'data_itemoflist'))
                .map((b) => b.opcode);
        };

        test.each([
            ['an item of a list', '@l = ["a"]\n@a = @l[0]\n@b = "x"\nsay(@a + @b)'],
            [
                'the sentence of the lessons made from what was entered',
                dedent`
                    @l = ["a"]
                    @s = @l[0]
                    ask("start?")
                    @s = answer
                    @c = ""
                    @s = @s + @c
                    say(@s)
                `,
            ],
            [
                'in a method that calls the method that picks the letter',
                dedent`
                    def pick
                      @c = @l[0]
                    end

                    def make
                      @s = answer
                      @c = ""
                      3.times do
                        pick
                        @s = @s + @c
                      end
                    end

                    @l = ["a"]
                    make
                `,
            ],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(plusOpcodes()).toEqual(['operator_join']);
        });

        test.each([
            ['set to a number', '@a = 0\n@b = "x"\nsay(@a + @b)'],
            ['the right side not known to be a string', '@l = ["a"]\n@a = @l[0]\n@b = @l[0]\nsay(@a + @b)'],
        ])('%s: stays the number +', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(plusOpcodes()).toEqual(['operator_add']);
        });
    });

    test('@a += @b, both set by gets, stays the number change as before', async () => {
        await expectRoundTrip(converter, target, '@a = gets\n@b = gets\n@a += @b');
        expect(opcodesOf()).toContain('data_changevariableby');
        expect(opcodesOf()).not.toContain('operator_join');
    });
});
