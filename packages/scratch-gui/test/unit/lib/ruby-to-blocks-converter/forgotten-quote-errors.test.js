/**
 * The forgotten closing quote (#5043): prism reads the string up to the next quote, so the errors were
 * on the lines below. Read through the real parser and the real locale files.
 */
import { createIntl } from 'react-intl';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';

const LOCALES = { en, ja, 'ja-Hira': jaHira };
const NOT_CLOSED = /^(\d+) 行目の文字列が閉じられていません/;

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

/** The rows of the errors which are the hint of a forgotten quote, in the order they are shown. */
const quoteRowsOf = (errors) => errors.filter(({ text }) => NOT_CLOSED.test(text)).map(({ row }) => row);

const FIRST_LESSON = [
    'koshien.when_connect_game(name: "player1") do',
    '  koshien.get_map_area("5:2")',
    '  koshien.move_to("5:2")',
    '  koshien.turn_over',
    'end',
];

const DECIDED_PATH = [
    'koshien.when_connect_game(name: "player1") do',
    '  # 決まった道を進む',
    '  koshien.turn_over',
    ...['5:2', '6:2', '7:2', '8:2', '8:3', '8:4', '8:5', '8:6', '8:7', '8:8', '8:9'].flatMap((position) => [
        `  koshien.move_to("${position}")`,
        '  koshien.turn_over',
    ]),
    'end',
];

/** The program with the text of a line changed (the line from 1). */
const withTypo = (lines, line, from, to) => {
    expect(lines[line - 1]).toContain(from);
    return lines.map((text, i) => (i === line - 1 ? text.replace(from, to) : text)).join('\n');
};

describe('RubyToBlocksConverter/forgotten quotes', () => {
    test.each([
        ['the name of the player', withTypo(FIRST_LESSON, 1, 'player1"', 'player1'), 0],
        ['the first move of the decided path', withTypo(DECIDED_PATH, 4, '5:2"', '5:2'), 3],
        ['the last move of the decided path', withTypo(DECIDED_PATH, 24, '8:9"', '8:9'), 23],
        ['a string in single quotes', "when_flag_clicked do\n  say('a)\n  say('b')\n  move(1)\nend", 1],
        ['an apostrophe in the next string', 'say("a)\nsay("don\'t")', 0],
        ['a string between other values', 'koshien.set_message("a)\nkoshien.set_message("b")', 0],
        ['the first of the strings of a line', 'say("a + "b")\nsay("c")', 0],
        ['the first value of the arguments', 'glide_to("a, 1)\nsay("c")', 0],
        ['a string of an array', '@a = ["a, "b"]\nsay("c")', 0],
        ['a string before a space in quotes', 'say("a)\nsay(" ")', 0],
        ['a string before a right one of two lines', 'say("a)\nmove(1)\nsay("b\nc")', 0],
        ['a string on the last line', 'say("a")\nsay("b)', 1],
        ['a string without parentheses', '@a = "a\nsay("c")', 0],
        ['a string with an interpolation', 'say("#{@x} 点)\nsay("c")', 0],
        ['full-width characters', 'say("こんにちは)\nsay("さようなら")', 0],
        ['a comment on the line', 'say("a) # "b" を言う\nsay("c")', 0],
        ['the only string', 'when_flag_clicked do\n  say("a)\n  move(1)\nend', 1],
        ['a string after one of two lines', '@a = "a\nb"\nsay("c)\nsay("d")', 2],
        ['a string after a heredoc', '@a = <<~TEXT\n  "a\nTEXT\nsay("c)\nsay("d")', 3],
        ['a string after a quote in a comment', "# don't \"\nsay(\"c)\nsay('d')", 1],
        ['a string after a quote in a `=begin` comment', '=begin\n"\n=end\nsay("a)\nsay("b")', 3],
        ['a string after one of two lines that ends with a `?`', '@a = "a\nb?"\nsay("c)\nmove(1)', 2],
        ['a string after escaped and nested quotes', 'say("\\"")\nsay(\'"\')\nsay("#{"a"}")\nsay("c)\nsay("d")', 3],
    ])('%s: only the line of the forgotten quote is said', async (_name, code, row) => {
        const errors = await errorsOf(code);
        expect(quoteRowsOf(errors)).toEqual([row]);
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toContain(`${row + 1} 行目`);
    });

    test('points at the opening quote', async () => {
        const [{ row, column }] = await errorsOf('when_flag_clicked do\n  say("あ" + "い)\nend');
        expect([row, column]).toEqual([1, 12]);
    });

    test('names the quote that was used', async () => {
        expect((await errorsOf("say('a)\nsay('b')"))[0].text).toContain("`'abc'`");
        expect((await errorsOf('say("a)\nsay("b")'))[0].text).toContain('`"abc"`');
    });

    test.each([
        ['on lines next to each other', 'say("a)\nsay("b)\nmove(1)', [0, 1]],
        ['apart', 'say("a)\nmove(1)\nsay("b)\nsay("c")', [0, 2]],
        ['three', 'say("a)\nsay("b)\nsay("c)\nsay("d")', [0, 1, 2]],
        ['of the decided path', withTypo(DECIDED_PATH, 4, '5:2"', '5:2').replace('"7:2"', '"7:2'), [3, 7]],
    ])('says each line when two or more are forgotten: %s', async (_name, code, rows) => {
        const errors = await errorsOf(code);
        expect(quoteRowsOf(errors)).toEqual(rows);
        expect(errors).toHaveLength(rows.length);
    });

    describe('keeps the errors of the other mistakes, as they are with the quote', () => {
        test.each([
            ['a comma', 'say("a)\nsay("b")\n@a = [1 2]', 'say("a")', '`2` の前に `,` がありません'],
            [
                'an `end`',
                'when_flag_clicked do\n  if @x > 1\n    say("a)\n  say("b")\nend',
                'say("a")',
                '`if` に合う `end`',
            ],
            [
                'a comma below a right string of two lines',
                'say("a)\nsay("b\nc")\n@a = [1 2]',
                'say("a")',
                '`2` の前に `,` がありません',
            ],
            ['a `)` of the same line', 'say("a\nsay("b")', 'say("a"', '`)` が足りません'],
        ])('%s', async (_name, code, lineWithQuote, hint) => {
            const errors = await errorsOf(code);
            expect(errors[0].text).toMatch(NOT_CLOSED);
            expect(errors[1].text).toContain(hint);
            const typo = lineWithQuote.replace('"a"', '"a');
            expect(errors.slice(1)).toEqual(await errorsOf(code.replace(typo, lineWithQuote)));
        });
    });

    describe('does not say it when the strings are right', () => {
        test.each([
            ['a string of two lines', '@a = "a\nb"\nmove(1'],
            ['a string of two lines in parentheses', 'say("a\nb")\nmove(1'],
            ['a string of two lines with an extra word after it', '@a = "a\nb" c\nsay("d")'],
            ['a string closed on its own line', 'say("a\n")\nmove(1'],
            ['a heredoc', '@a = <<~TEXT\n  "a\nTEXT\nmove(1'],
            ['a quote in a comment', '# "a\nmove(1'],
            ['an escaped quote', 'say("\\"")\nmove(1'],
            ['a quote in the other quotes', "say('\"')\nmove(1"],
            ['a string in an interpolation', 'say("#{"a"}")\nmove(1'],
            ['an interpolation that is not closed', 'say("#{@x")\nmove(1)'],
            ['an interpolation that is not closed, above a string', 'say("点は #{@x")\nsay("b")'],
            ['an interpolation that is not closed, after a `+`', 'say("a + b #{@x")\nsay("b")\nsay("c")'],
            ['a string of two lines that ends with a `?`', 'say("Hello,\nhow are you?" 2)\nsay("d")'],
            ['a string of two lines that ends with a `!`', 'say("Hello,\nworld!", 2\nsay("d")'],
            ['a forgotten `end`', 'when_flag_clicked do\n  @a = "a\nb"\n  if @x > 1\n    move(1)\nend'],
        ])('%s', async (_name, code) => {
            const errors = await errorsOf(code);
            expect(errors.length).toBeGreaterThan(0);
            expect(quoteRowsOf(errors)).toEqual([]);
        });

        test('a right program with a string of two lines has no error', async () => {
            expect(await errorsOf('say("a\nb")\nsay("c") # "d')).toEqual([]);
        });
    });

    test('has the message in the three locale files, with no empty placeholder', async () => {
        for (const [locale, messages] of Object.entries(LOCALES)) {
            expect(messages['gui.smalruby3.prismError.missingQuoteAt']).toBeTruthy();
            const [{ row, text }] = await errorsOf('say("a)\nsay("b")', locale);
            expect(row).toBe(0);
            expect(text).toContain('`"abc"`');
            expect(text).not.toMatch(/\{ \w+ \}/);
        }
    });
});
