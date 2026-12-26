/**
 * The typos of the koshien course (#4992): a forgotten `,`, `do` or `if` was said in English, or as an
 * extra `end`, so the right `end` was deleted. Read through the real parser and the real locale files.
 */
import { createIntl } from 'react-intl';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const LOCALES = { en, ja, 'ja-Hira': jaHira };

const NEW_MESSAGE_NAMES = [
    'missingCommaInArray',
    'missingCommaInArgs',
    'missingDoAt',
    'missingIfAt',
    'clauseWithoutOpener',
];

const errorsOf = async (code, locale = 'ja') => {
    const problems = [];
    const intl = createIntl({
        locale: locale === 'en' ? 'en' : 'ja',
        messages: LOCALES[locale],
        // The messages that en.js leaves to defaultMessage are not a problem.
        onError: (error) => error.code !== 'MISSING_TRANSLATION' && problems.push(error.message),
    });
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    converter.setTranslatorFunction(intl.formatMessage);
    await converter.targetCodeToBlocks(null, code);
    expect(problems).toEqual([]);
    return converter.errors;
};

/** What is said, without what is written in Ruby (in backquotes, 「」 or an example). */
const proseOf = (text) =>
    text
        .replace(/`[^`]*`/g, '')
        .replace(/「[^」]*」/g, '')
        .replace(/（(例|れい): [^）]*）/g, '');

describe('RubyToBlocksConverter/forgotten words', () => {
    describe('a forgotten `,` of an array', () => {
        test.each([
            ['@a = [1 2]', '`2`'],
            ['@a = [1, 2 3]', '`3`'],
            ['@a = [1 "b"]', '`"b"`'],
            ['@a = [$x $y]', '`$y`'],
            ['@a = [1 :b]', '`:b`'],
        ])('%s', async (code, token) => {
            const errors = await errorsOf(code);
            expect(errors).toHaveLength(1);
            expect(errors[0].row).toBe(0);
            expect(errors[0].text).toContain(`${token} の前に \`,\` がありません`);
        });

        test('says each `,` when two are forgotten', async () => {
            const texts = (await errorsOf('@a = [1 2 3]')).map(({ text }) => text);
            expect(texts).toHaveLength(2);
            expect(texts[0]).toContain('`2` の前');
            expect(texts[1]).toContain('`3` の前');
        });

        test('finds the place after full-width characters', async () => {
            const errors = await errorsOf('@a = ["あ" 1]');
            expect(errors).toHaveLength(1);
            expect(errors[0].text).toContain('`1` の前');
        });

        test('on the next line in the brackets', async () => {
            const errors = await errorsOf('@a = [1\n 2]');
            expect(errors).toHaveLength(1);
            expect(errors[0].text).toContain('`2` の前');
        });

        test('a forgotten `]` is said as `]`, on its line', async () => {
            const errors = await errorsOf('@a = [1, 2\nmove(10)\nmove(20)');
            expect(errors).toHaveLength(1);
            expect(errors[0].row).toBe(0);
            expect(errors[0].text).toContain('`]` が足りません');
        });

        test('an array that is closed is not taken for the one whose `]` is forgotten', async () => {
            const errors = await errorsOf('@a = [\n  1\n  2\n]\n@b = [1, 2');
            expect(errors.map(({ row }) => row)).toEqual([2, 4]);
            expect(errors[0].text).toContain('`2` の前に `,` がありません');
            expect(errors[1].text).toContain('`]` が足りません');
        });
    });

    test.each([
        ['when_flag_clicked do\n  @a = [1, 2\n  move(10)\nend', 1, '`]` が足りません'],
        ['when_flag_clicked do\n  @a = [1 2]\n  5.times\n    move(1)\n  end\nend', 1, '`2` の前に `,`'],
        ['when_flag_clicked do\n  5.times {\n    move(1)\n  end\nend', 1, '`}` が足りません'],
        ['when_flag_clicked do\n  5.times do |i\n    move(1)\n  end\nend', 2, '`|` が足りません'],
        ['when_flag_clicked do\n  if x > 1\n    move(1)\nend', 1, '`if` に合う `end` がありません'],
    ])('%s says what is forgotten at its place', async (code, row, hint) => {
        const errors = await errorsOf(code);
        const onTheLine = errors.filter((error) => error.row === row).map(({ text }) => text);
        expect(onTheLine.join()).toContain(hint);
    });

    describe('a forgotten `,` of the arguments', () => {
        test.each([
            ['koshien.position(1 2)', '`2`'],
            ['go_to(1, 2 3)', '`3`'],
            ['say("a" @x)', '`@x`'],
            ['say("a" true)', '`true`'],
            ['say("a" :b)', '`:b`'],
            ['koshien.calc_route(result: list("$a") src: koshien.player)', '`src`'],
            ['koshien.calc_route(src: koshien.player dst: koshien.goal)', '`dst`'],
        ])('%s', async (code, token) => {
            const errors = await errorsOf(code);
            expect(errors).toHaveLength(1);
            expect(errors[0].text).toContain(`${token} の前に \`,\` がありません`);
        });

        test.each(['move(10', 'move(10\nsay("x")', 'move(10 say(1)', 'foo(src : 1)'])(
            '%s is still a forgotten `)`',
            async (code) => {
                const errors = await errorsOf(code);
                expect(errors[0].text).toContain('`)` が足りません');
            },
        );
    });

    describe('a forgotten `do`', () => {
        test.each([
            ['5.times\n  move(1)\nend', 0, '`5.times do`'],
            ['5.times\nmove(1)\nend', 0, '`5.times do`'],
            ['5.times |i|\n  move(i)\nend', 0, '`5.times do |i|`'],
            ['when_flag_clicked do\n  loop # くり返す\n    move(1)\n  end\nend', 1, '`loop do`'],
            [
                'koshien.when_connect_game(name: "a")\n  loop do\n    move(1)\n  end\nend',
                0,
                '`koshien.when_connect_game(name: "a") do`',
            ],
            ['class Sprite1\n  when_flag_clicked\n    move(1)\n  end\nend', 1, '`when_flag_clicked do`'],
            [
                'when_flag_clicked do\n  if x > 3\n    5.times\n      move(1)\n    end\n  else\n    move(2)\n  end\nend',
                2,
                '`5.times do`',
            ],
        ])('%s', async (code, row, example) => {
            const errors = await errorsOf(code);
            expect(errors).toHaveLength(1);
            expect(errors[0].row).toBe(row);
            expect(errors[0].text).toContain(`${row + 1} 行目の最後に \`do\` がありません`);
            expect(errors[0].text).toContain(example);
        });
    });

    describe('a forgotten `if` or `case`', () => {
        test.each([
            ['x > 3\n  move(1)\nelse\n  move(2)\nend', 0, '`if x > 3`'],
            [
                'when_flag_clicked do\n  x > 3\n    move(1)\n  elsif x > 2\n    move(2)\n  else\n    move(3)\n  end\nend',
                1,
                '`if x > 3`',
            ],
            ['when_flag_clicked do\n  touching?("_edge_")\n    move(1)\n  end\nend', 1, '`if touching?("_edge_")`'],
            ['(x > 3) && (y < 2)\n  move(1)\nend', 0, '`if (x > 3) && (y < 2)`'],
            // The last `end` is forgotten too, so only the `else` is extra.
            ['when_flag_clicked do\n  x > 3\n    move(1)\n  else\n    move(2)\n  end', 1, '`if x > 3`'],
        ])('%s', async (code, row, example) => {
            const errors = await errorsOf(code);
            expect(errors).toHaveLength(1);
            expect(errors[0].row).toBe(row);
            expect(errors[0].text).toContain(`${row + 1} 行目の初めに \`if\` がありません`);
            expect(errors[0].text).toContain(example);
        });

        test.each([
            ['when_flag_clicked do\n  move(1)\n  else\n    move(2)\n  end\nend', 2, 'else', 'if'],
            ['if x > 1\n  move(1)\n  end\nelse\n  move(2)\nend', 3, 'else', 'if'],
            ['move(1)\nelsif x > 1\n  move(2)\nelse\n  move(3)\nend', 1, 'elsif', 'if'],
            ['x\nwhen 1\n  move(1)\nend', 1, 'when', 'case'],
        ])('%s has only the clause with no opener', async (code, row, clause, opener) => {
            const errors = await errorsOf(code);
            expect(errors).toHaveLength(1);
            expect(errors[0].row).toBe(row);
            expect(errors[0].text).toContain(`\`${clause}\` に合う \`${opener}\` がありません`);
            expect(errors[0].text).toContain('余分な `end`');
        });
    });

    test.each([
        ['when_flag_clicked do\n  move(1)\nend\nend', 3],
        ['when_flag_clicked do\n  5.times do\n    move(1)\n  end\n  end\nend', 5],
        // The opener is not one that can be told from its line.
        ['walk\n  move(1)\nend', 2],
        ['untill x > 3\n  move(1)\nend', 2],
        ['x = y > 3\n  move(1)\nend', 2],
        ['list("a") << 3\n  move(1)\nend', 2],
        // What is compared is an argument, not the condition of an `if`.
        ['untill(x > 3)\n  move(1)\nend', 2],
        ['say(koshien.position(1, 2) == "a")\n  move(1)\nend', 2],
        ['say(foo() == 1)\n  move(1)\nend', 2],
        // What is forgotten below the extra `end` is not why it is extra.
        ['when_flag_clicked do\n  move(1)\nend\nend\nwhen_flag_clicked', 3],
        ['when_flag_clicked do\n  move(1)\nend\nend\nwhen_flag_clicked do\n  x > 3\n    move(1)\n  end\n', 3],
    ])('%s tells to look for a forgotten word before deleting the extra `end`', async (code, row) => {
        const errors = await errorsOf(code);
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(row);
        expect(errors[0].text).toMatch(/余分な `end`[^]*消す前に[^]*`do` や `if`[^]*消してください/);
    });

    test.each([
        ['ja', '「はい」か「いいえ」'],
        ['ja-Hira', '「はい」か「いいえ」'],
    ])('a condition that is not true or false has no hard word in %s', async (locale, answer) => {
        const [{ text }] = await errorsOf('if 42\n  move(1)\nend', locale);
        expect(text).toContain('42');
        expect(text).toContain(answer);
        expect(Object.values(LOCALES[locale]).filter((message) => message.includes('ブーリアン'))).toEqual([]);
    });

    test.each([
        '@a = [1 2]',
        'koshien.position(1 2)',
        '5.times\n  move(1)\nend',
        'x > 3\n  move(1)\nelse\n  move(2)\nend',
        'else',
        'move(1)\nend',
        'if 42\n  move(1)\nend',
    ])('%s has no English in ja and ja-Hira, and no empty placeholder in any', async (code) => {
        for (const locale of Object.keys(LOCALES)) {
            const errors = await errorsOf(code, locale);
            expect(errors.length).toBeGreaterThan(0);
            for (const { text } of errors) {
                expect(text).not.toMatch(/\{ \w+ \}/);
                if (locale !== 'en') expect(proseOf(text)).not.toMatch(/[A-Za-z]{2,}/);
            }
        }
    });

    test('has the new messages in the three locale files', () => {
        for (const name of NEW_MESSAGE_NAMES) {
            for (const messages of Object.values(LOCALES)) {
                expect(messages[`gui.smalruby3.prismError.${name}`]).toBeTruthy();
            }
        }
    });

    test('does not have the typo of the extra `end` in ja-Hira', () => {
        expect(jaHira['gui.smalruby3.prismError.unexpectedEnd']).not.toContain('ふようなな');
    });
});
