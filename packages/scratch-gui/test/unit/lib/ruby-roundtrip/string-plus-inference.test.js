// === Smalruby: This file is Smalruby-specific (the types of both sides of `+`, issue #4459) ===
/**
 * `x + y` is the string `+` (`operator_join`) when one side is known to be a String and the other
 * side is not known to be a number. In Ruby `x + y` with a String on one side runs only when the
 * other side is a String too (a number raises a TypeError), so the join is the only block it can be.
 * A side known to be a String: a string literal, a variable that holds a String where it is
 * converted, `to_s`, a join, a letter of a string, a costume name, a backdrop name, the user name.
 * A side known to be a number: a number literal, a variable that holds a number, `to_i`, a math
 * block, a number reporter. `answer` and `gets` are not known to be Strings here: children write
 * `@a = answer` and then `@a + answer` to add two numbers they ask for, and the program must stay an
 * addition (see `_isStringOperand`).
 */
import dedent from 'dedent';
import {
    makeSpriteTarget,
    makeConverter,
    setupRubyGenerator,
    expectRoundTrip,
} from '../../helpers/ruby-roundtrip-helper';

describe('Ruby to blocks: the types of both sides of + (issue #4459)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = makeSpriteTarget());
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    // The `+` blocks of the code: the join of `to_s` and the `+ 1` of the index of `@l[0]` are not `+`.
    const plusOpcodes = () => {
        const blocks = converter._context.blocks;
        const comments = converter._context.comments;
        return Object.values(blocks)
            .filter((b) => ['operator_add', 'operator_join'].includes(b.opcode))
            .filter((b) => !(b.parent && blocks[b.parent] && blocks[b.parent].opcode === 'data_itemoflist'))
            .filter(
                (b) => !(b.comment && comments[b.comment] && /^@ruby:method:to_s$/.test(comments[b.comment].text)),
            )
            .map((b) => b.opcode);
    };

    describe('a side known to be a String and a side of unknown type are joined', () => {
        test.each([
            ['unknown + to_s', 'say(@a + @n.to_s)'],
            ['unknown + a letter of a string', '@s = "abc"\nsay(@a + @s[0])'],
            ['unknown + the costume name', 'say(@a + costume_name)'],
            ['unknown + the backdrop name', 'say(@a + backdrop_name)'],
            ['unknown + the user name', 'say(@a + user_name)'],
            ['answer + a variable holding a string', '@s = "x"\nask("?")\nsay(answer + @s)'],
            ['answer + to_s', 'ask("?")\nsay(answer + @n.to_s)'],
            ['an item of a list + a variable holding a string', '@l = ["a"]\n@s = "x"\nsay(@l[0] + @s)'],
            ['the costume name + unknown', 'say(costume_name + @a)'],
            ['to_s on the left + unknown', 'say(@n.to_s + @a)'],
            [
                'an argument of a method + a variable holding a string',
                dedent`
                    def f(name)
                      @s = "さん"
                      say(name + @s)
                    end

                    f("a")
                `,
            ],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(plusOpcodes()).toEqual(['operator_join']);
        });

        test('unknown + a join', async () => {
            await expectRoundTrip(converter, target, 'say(@a + ("x" + @b))');
            expect(plusOpcodes()).toEqual(['operator_join', 'operator_join']);
        });

        test('@a += to_s sets @a to the join', async () => {
            await expectRoundTrip(converter, target, '@a += @n.to_s');
            const opcodes = Object.values(converter._context.blocks).map((b) => b.opcode);
            expect(opcodes).toContain('data_setvariableto');
            expect(opcodes).not.toContain('data_changevariableby');
            expect(plusOpcodes()).toEqual(['operator_join']);
        });
    });

    describe('a side known to be a number stays the number +', () => {
        test.each([
            ['a number literal + a variable holding a string', '@s = "x"\nsay(1 + @s)'],
            ['a variable holding a number + to_s', '@a = 0\nsay(@a + @n.to_s)'],
            ['unknown + to_i', 'say(@a + @n.to_i)'],
            ['a math block + a variable holding a string', '@s = "x"\nsay(@a * 2 + @s)'],
            ['the costume number + to_s', 'say(costume_number + @n.to_s)'],
            ['unknown + the costume number', 'say(@a + costume_number)'],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(plusOpcodes()).toEqual(['operator_add']);
        });

        // The `+` of two names of unknown type is a math block, so the `+` on it stays the number `+`.
        test('a + of two unknown names + a variable holding a string', async () => {
            await expectRoundTrip(converter, target, '@s = "x"\nsay(@a + @b + @s)');
            expect(plusOpcodes()).toEqual(['operator_add', 'operator_add']);
        });

        test('@a += 1 stays the change', async () => {
            await expectRoundTrip(converter, target, '@a += 1');
            const opcodes = Object.values(converter._context.blocks).map((b) => b.opcode);
            expect(opcodes).toContain('data_changevariableby');
        });
    });

    describe('a side known to be true / false, a list or a hash is not joined', () => {
        test.each([
            ['a variable holding true + a variable holding a string', '@f = true\n@s = "x"\nsay(@f + @s)'],
            ['a list + to_s', '@a = [1]\nsay(@a + @n.to_s)'],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(plusOpcodes()).toEqual(['operator_add']);
        });
    });

    describe('both sides of unknown type stay the number +', () => {
        test.each([
            ['two unknown names', 'say(@a + @b)'],
            ['answer + unknown', 'ask("?")\nsay(answer + @a)'],
            ['unknown + answer', 'ask("?")\nsay(@a + answer)'],
            ['answer + answer', 'ask("?")\nsay(answer + answer)'],
            ['@a = answer then @a + answer', 'ask("?")\n@a = answer\nask("?")\nsay(@a + answer)'],
            ['an item of a list + unknown', '@l = [1]\nsay(@l[0] + @a)'],
        ])('%s', async (_name, code) => {
            await expectRoundTrip(converter, target, code);
            expect(plusOpcodes()).toEqual(['operator_add']);
        });
    });
});
