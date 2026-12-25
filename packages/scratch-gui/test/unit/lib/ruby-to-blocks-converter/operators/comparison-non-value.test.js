// A value that no block can hold (`nil`, an array, a hash, `self`, a regular expression, a constant) in a
// comparison was lost: `@s == nil` came back as `@s == 0` without an error. It is now an error on the line,
// on either side and for every operator (issue #4739), which tells that Smalruby cannot use it (issue #4909).
import RubyToBlocksConverter from '../../../../../src/lib/ruby-to-blocks-converter';
import {
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    setupRubyGenerator,
} from '../../../helpers/ruby-roundtrip-helper';

const convert = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    const ok = await converter.targetCodeToBlocks(null, code);
    return { ok, errors: converter.errors };
};

const expectError = async (code, text) => {
    const { ok, errors } = await convert(code);
    expect(ok).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0].row).toBe(0);
    expect(errors[0].text).toContain(text);
};

const wrongInstruction = (source) => `"${source}" is the wrong instruction.`;
const cannotBeUsed = (source) => `"${source}" cannot be used in Smalruby.`;

const OPERATORS = ['==', '!=', '>', '<', '>=', '<='];
const NON_VALUES = ['nil', '(nil)', 'self', '[]', '[1]', '[1, 2]', '{a: 1}', '/a/', 'Integer'];

describe('RubyToBlocksConverter/Operators/a comparison with a value that no block can hold', () => {
    describe.each(OPERATORS)('%s', (operator) => {
        test.each(NON_VALUES)('with %s is an error', async (value) => {
            for (const code of [`say(@s ${operator} ${value})`, `say(${value} ${operator} @s)`]) {
                await expectError(code, cannotBeUsed(code));
            }
        });
    });

    // The symbol is not what is wrong, so the error does not tell to write `:a.to_s`.
    describe.each(['==', '!='])('a symbol %s', (operator) => {
        test.each(NON_VALUES)('%s is an error', async (value) => {
            for (const code of [`say(:a ${operator} ${value})`, `say(${value} ${operator} :a)`]) {
                await expectError(code, cannotBeUsed(code));
            }
        });
    });

    test.each(['nil > :a', ':a > nil', 'nil >= :a', ':a >= nil'])(
        '%s is still the error of a symbol that cannot be compared',
        async (code) => {
            await expectError(`say(${code})`, 'symbols can only be compared with == and !=');
        },
    );

    // Not "condition is not boolean", which tells to use `==`.
    describe.each(OPERATORS)('in a condition, %s', (operator) => {
        test.each([
            ['if COND\n  say(1)\nend'],
            ['unless COND\n  say(1)\nend'],
            ['until COND\n  say(1)\nend'],
            ['while COND\n  say(1)\nend'],
            ['if @x == 1 && COND\n  say(1)\nend'],
            ['if !(COND)\n  say(1)\nend'],
        ])('%j is an error', async (code) => {
            for (const condition of [`@s ${operator} nil`, `[1] ${operator} @s`]) {
                await expectError(code.replace('COND', condition), cannotBeUsed(condition));
            }
        });

        test.each([['say(1) if COND'], ['wait until COND'], ['say(COND ? 1 : 2)'], ['say(COND && @x == 1)']])(
            '%s is an error',
            async (code) => {
                const line = code.replace('COND', `@s ${operator} nil`);
                await expectError(line, cannotBeUsed(line));
            },
        );
    });

    // The call is what is wrong, so the error names it, not the comparison.
    test.each(OPERATORS)('a call that cannot be converted %s is told by itself', async (operator) => {
        for (const condition of [`foo.bar ${operator} 1`, `1 ${operator} foo.bar`]) {
            await expectError(`if ${condition}\n  say(1)\nend`, wrongInstruction('foo.bar'));
        }
    });

    describe('the values that a block can hold come back the same', () => {
        beforeEach(() => setupRubyGenerator());

        test.each(OPERATORS)('%s', async (operator) => {
            for (const value of ['1', '1.5', '-1', '"a"', '""', 'true', 'false', '@x', '$x', '1 + 2', 'x']) {
                const { target, runtime } = makeSpriteTarget();
                const converter = makeConverter(target, runtime, { version: '2' });
                await expectRoundTrip(converter, target, `say(@s ${operator} ${value})`);
            }
        });
    });
});
