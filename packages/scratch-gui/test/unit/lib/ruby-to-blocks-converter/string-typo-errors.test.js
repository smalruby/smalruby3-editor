/**
 * The typos of `split(":")` and `"#{x}"` (lesson 3 of the Ruby course, #4725): the errors of prism
 * were left in English. They are read here through the real parser and the real locale files.
 */
import { createIntl } from 'react-intl';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const TYPOS = [
    // The quotes of split(":")
    '@a = @x.split(:)',
    '@a = @x.split(:)[0].to_i',
    '@a = @x.split(:',
    '@a = @x.split(")',
    '@a = @x.split(:")',
    '@a = @x.split(":)',
    "@a = @x.split(':)",
    '@a = @x.split(":"',
    '@a = @x.split":")',
    '@a = @x.split("":)',
    '@a = @x.split(::)',
    '@a = @x.split(":")0].to_i',
    '@a = @x.split(":")[0.to_i',
    '@a = @x.split(":"))[0]',
    '@a = @x.split(":"]',
    // Another separator without its quotes
    ...[',', ';', '/', '-', '.', '|', '=', '+', '*', '&', '<', '!', '~', '^', '@', '$', '\\', '`'].map(
        (separator) => `@a = @x.split(${separator})`,
    ),
    ...['**', '=>', '[', ']', '{', '}'].map((separator) => `@a = @x.split(${separator})`),
    // The `}` and the quotes of "#{x}"
    'say("#{@x)',
    'say("#{@x")',
    'say("#{@x}',
    'say("#{@x})',
    'say("#{@x',
    'say("#{x")',
    'say("#{x)',
    'say("#{@x]")',
    'say("#{@x)")',
    'say("#{@x b")',
    'say("#{@x 1")',
    'say("#{@x @y")',
    'say("#{@x $y")',
    'say("#{@a[0}")',
    'say("#{@x:@y}")',
    'say("#{@x":"@y}")',
    'say("#{@x + }")',
    'say("#{@x.}")',
    'say("#{@x, @y}")',
    'say("#{@x}:#{@y")',
    'say("#{@x}:#{@y)',
    'say("#{@x}"さん)',
    'say("#{@x}" 1)',
    'say(#{@x})',
    'say(#{@x}")',
    '@s = #{@x}"',
    '@s = "#{@x',
];

const MESSAGE_NAMES = [
    'invalidSymbol',
    'unterminatedSymbol',
    'unterminatedInterpolatedString',
    'unclosedInterpolation',
    'unexpectedToken',
    'unexpectedValue',
    'missingValue',
    'missingMethodName',
    'cannotAssign',
    'expectedCloseBracket',
    'unterminatedRegexp',
    'unfinishedBefore',
];

const inBlock = (code) => `when_flag_clicked do\n  ${code}\n  move(10)\nend\n`;

describe('RubyToBlocksConverter/typos of split and of the interpolation', () => {
    const errorsOf = async (code, messages) => {
        const problems = [];
        const intl = createIntl({ locale: 'ja', messages, onError: (error) => problems.push(error.message) });
        const converter = new RubyToBlocksConverter(null, { version: '2' });
        converter.setTranslatorFunction(intl.formatMessage);
        await converter.targetCodeToBlocks(null, code);
        expect(problems).toEqual([]);
        expect(converter.errors.length).toBeGreaterThan(0);
        return converter.errors;
    };

    describe.each([
        ['ja', ja],
        ['ja-Hira', jaHira],
    ])('%s', (_locale, messages) => {
        test.each(TYPOS)('%s has no English and no empty placeholder', async (typo) => {
            for (const code of [typo, inBlock(typo)]) {
                const texts = (await errorsOf(code, messages)).map(({ text }) => text);
                for (const text of texts) {
                    // What is written in Ruby (in backquotes) may be in Latin letters.
                    const prose = text.replace(/`[^`]*`|`{3}/g, '').replace(/（(例|れい): [^）]*）/g, '');
                    expect(prose).not.toMatch(/[A-Za-z]{2,}/);
                    expect(prose).not.toMatch(/\{ \w+ \}/);
                }
            }
        });
    });

    test('tells to put the quotes around `:`', async () => {
        const errors = await errorsOf(inBlock('@a = @x.split(:)'), ja);
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(1);
        expect(errors[0].text).toContain('`":"`');
        expect(errors[0].text).toContain('`"` で囲んで');
    });

    test('tells to close `#{` with `}`, on the line of the string too', async () => {
        const errors = await errorsOf(inBlock('say("#{@x)'), ja);
        const onTheLine = errors.filter(({ row }) => row === 1).map(({ text }) => text);
        expect(onTheLine.some((text) => text.includes('`#{` は `}` で閉じて') && text.includes('"#{x}"'))).toBe(true);
    });

    test('says the same thing once at the same place', async () => {
        const errors = await errorsOf('say("#{@x)', ja);
        const keys = errors.map(({ row, column, text }) => `${row}:${column}:${text}`);
        expect(new Set(keys).size).toBe(keys.length);
    });

    test('has the same messages in the three locale files', () => {
        for (const name of MESSAGE_NAMES) {
            const id = `gui.smalruby3.prismError.${name}`;
            expect(ja[id]).toBeTruthy();
            expect(jaHira[id]).toBeTruthy();
            expect(en[id]).toBeTruthy();
        }
    });

    // A `{` or a `<` that ICU cannot read leaves the raw message, with an error of react-intl.
    test.each([
        ['en', en],
        ['ja', ja],
        ['ja-Hira', jaHira],
    ])('ICU can format the messages of %s', (_locale, messages) => {
        const problems = [];
        const intl = createIntl({ locale: 'en', messages, onError: (error) => problems.push(error.message) });
        const values = { OPEN: '#{', CLOSE: ')', EXAMPLE: '"#{x}"', TOKEN: ')' };
        for (const name of MESSAGE_NAMES) {
            expect(intl.formatMessage({ id: `gui.smalruby3.prismError.${name}` }, values)).not.toMatch(/\{ \w+ \}/);
        }
        expect(problems).toEqual([]);
    });
});
