/**
 * Japanese that makes Ruby with no blocks is told on its Japanese line, in
 * Japanese words, while the student writes in the Japanese tab and before the
 * program goes to the Ruby tab (Issue #2547).
 */
import { createIntl } from 'react-intl';
import {
    japaneseBlockErrors,
    joinsStringAndNumber,
    LIST_PLUS_ASSIGN_ERROR_ID,
    listPlusAssignExample,
    MULTIPLE_ASSIGNMENT_ERROR_ID,
    multipleAssignmentExample,
    RANDOM_LITERAL_ERROR_ID,
    randomLiteralOf,
    stringPlusNumberExample,
    STRING_PLUS_NUMBER_ERROR_ID,
    withStringPlusNumberIds,
} from '../../../../src/lib/dncl/dncl-block-check';
import { loadPrism } from '../../../../src/lib/prism-parser';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import { makeConverter, makeSpriteTarget } from '../../helpers/ruby-roundtrip-helper';

beforeAll(() => loadPrism());

const intl = createIntl({ locale: 'ja', messages: ja });

// The dry run of the editor: convert the Ruby, never apply the blocks.
const convert = async (ruby) => {
    const { target, runtime } = makeSpriteTarget();
    const converter = makeConverter(target, runtime, { version: '2' });
    converter.setTranslatorFunction(intl.formatMessage);
    const result = await converter.targetCodeToBlocks(target, ruby);
    return { result, errors: converter.errors };
};

const errorsOf = (dncl) => japaneseBlockErrors(dncl, convert);

describe('japaneseBlockErrors', () => {
    test('Japanese that becomes blocks has no errors', async () => {
        expect(await errorsOf('a = 3\n表示する("残り" + a)')).toEqual([]);
    });

    test('the way the error of + of a string and a number says becomes blocks', async () => {
        expect(await errorsOf('表示する("残り" + 文字列(3))')).toEqual([]);
        expect(await errorsOf('表示する("残り3")')).toEqual([]);
    });

    test('Japanese that makes no Ruby is left to the errors of dnclToRuby', async () => {
        expect(await errorsOf('もし a > 1 ならば:\n    表示する(a)\nを繰り返す')).toBeNull();
    });

    test.each([
        ['表示する("a" + 1 + 2)', 0],
        ['表示する("残り" + 3)', 0],
        ['s = "a" + 1', 0],
        ['x = 1\n表示する(x)\n表示する(3 + "日")', 2],
    ])('a string and a number literal joined with + (%s)', async (dncl, row) => {
        const errors = await errorsOf(dncl);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row, column: 0, id: STRING_PLUS_NUMBER_ERROR_ID });
    });

    test('a multiple assignment that has no blocks, on its Japanese line', async () => {
        const errors = await errorsOf('a = 1\nb = 2\na, b = b, a');
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(2);
        // The editor tells it by the id in the words of the Japanese tab, not of the blocks (B21 of #1731).
        expect(errors[0].id).toBe(MULTIPLE_ASSIGNMENT_ERROR_ID);
        expect(errors[0].example).toBe('t = a、a = b、b = t');
        expect(
            intl.formatMessage({ id: 'gui.rubyTab.dnclMultipleAssignmentError' }, { example: errors[0].example }),
        ).toBe(
            '「,」で区切って、いくつかの変数にまとめて代入することはできません。1 つずつ代入してください（例: t = a、a = b、b = t）。',
        );
    });

    test('a change of an argument says the words of the spec (7 章)', async () => {
        const errors = await errorsOf('関数 f(a):\n    a = a + 1\n    表示する(a)\nf(1)');
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(1);
        expect(errors[0].text).toMatch(/^「a」は引数なので、値を変えられません。/);
    });

    test('the line number and the ruled lines of the problem form stay on their line', async () => {
        const errors = await errorsOf('(01) a = 1\n(02) b = 2\n(03) a, b = b, a');
        expect(errors.map((err) => err.row)).toEqual([2]);
        expect(errors[0].text).toMatch(/^「a, b = b, a」は命令がまちがっています。/);
        // The Japanese tab tells it in its own words by the id (B21 of #1731).
        expect(errors[0].id).toBe(MULTIPLE_ASSIGNMENT_ERROR_ID);
        expect(errors[0].example).toBe('t = a、a = b、b = t');
    });
});

describe('joinsStringAndNumber', () => {
    test.each([
        '表示する("a" + 1)',
        "表示する('a' + 1.5)",
        '表示する(「残り」 ＋ ３)',
        '表示する(1 + "a")',
        's = "a" + 1 # comment',
    ])('takes %s', (line) => {
        expect(joinsStringAndNumber(line)).toBe(true);
    });

    test.each([
        '表示する("残り" + a)',
        '表示する("a" + a1)',
        '表示する(a1 + "a")',
        '表示する("a" + "1")',
        '表示する(1 + 2)',
        '表示する("a", 1 + 2)',
        '表示する("a" + 文字列(1))',
        '# "a" + 1',
        '表示する("1 + "a"")',
    ])('does not take %s', (line) => {
        expect(joinsStringAndNumber(line)).toBe(false);
    });
});

// The conversion of the Code tab gives its errors the same id, so it says the same words.
describe('withStringPlusNumberIds', () => {
    test('gives the id only to the errors on a line with such a +', () => {
        const lines = ['a = 1', '表示する("残り" + 3)'];
        const errors = [
            { row: 0, column: 0, text: 'x' },
            { row: 1, column: 0, text: 'y' },
        ];
        expect(withStringPlusNumberIds(errors, lines)).toEqual([
            { row: 0, column: 0, text: 'x' },
            {
                row: 1,
                column: 0,
                text: 'y',
                id: STRING_PLUS_NUMBER_ERROR_ID,
                example: { number: '3', fixed: '"残り" + 文字列(3)', inline: '"残り3"' },
            },
        ]);
    });
});

// The example of the error is the expression the student wrote (B21 of #1731).
describe('stringPlusNumberExample', () => {
    test.each([
        ['s = "a" + 1', { number: '1', fixed: '"a" + 文字列(1)', inline: '"a1"' }],
        ["表示する('a' + 1.5)", { number: '1.5', fixed: "'a' + 文字列(1.5)", inline: "'a1.5'" }],
        ['表示する(「残り」 ＋ ３)', { number: '３', fixed: '「残り」 + 文字列(３)', inline: '「残り３」' }],
        ['表示する(1 + "個")', { number: '1', fixed: '文字列(1) + "個"', inline: '"1個"' }],
    ])('%s', (line, example) => {
        expect(stringPlusNumberExample(line)).toEqual(example);
    });

    test('a line without such a + has none', () => {
        expect(stringPlusNumberExample('表示する("残り" + a)')).toBeNull();
    });
});

// Several variables assigned at once are told to be assigned one by one (B21 of #1731).
describe('multipleAssignmentExample', () => {
    test.each([
        ['a, b = b, a', 't = a、a = b、b = t'],
        ['a, b ← b, a', 't ← a、a ← b、b ← t'],
        ['t, u = u, t', 'tmp = t、t = u、u = tmp'],
        ['(03) a, b = 1, 2', 'a = 1、b = 2'],
        ['A[0], A[1] = A[1], A[0]', 't = A[0]、A[0] = A[1]、A[1] = t'],
        ['a, b, c = 1, f(2, 3), "x,y"', 'a = 1、b = f(2, 3)、c = "x,y"'],
    ])('%s', (line, example) => {
        expect(multipleAssignmentExample(line)).toEqual({ example });
    });

    test('the swap takes a variable the program does not use', () => {
        expect(multipleAssignmentExample('a, b = b, a', 't = 1\na, b = b, a')).toEqual({
            example: 'tmp = a、a = b、b = tmp',
        });
        expect(multipleAssignmentExample('a, b = b, a', '表示する("t")\na, b = b, a')).toEqual({
            example: 't = a、a = b、b = t',
        });
        expect(multipleAssignmentExample('a, b = b, a', 't = 1\ntmp = 2\n一時 = 3\na, b = b, a')).toEqual({
            example: null,
        });
    });

    test('values that do not match the variables have no example', () => {
        expect(multipleAssignmentExample('a, b = c')).toEqual({ example: null });
    });

    // One by one in the same order would use a variable already changed, so no example misleads.
    test.each(['a, b = b, a + b', 'a, b = 1, a', 'i, A[i] = 1, 2', 'A[0], A[1] = 1, A[0]'])(
        '%s has no example',
        (line) => {
            expect(multipleAssignmentExample(line)).toEqual({ example: null });
        },
    );

    test('a value that uses a later variable or a name in a string still has the example', () => {
        expect(multipleAssignmentExample('a, b = b + 1, "a"')).toEqual({ example: 'a = b + 1、b = "a"' });
    });

    test.each(['a = 1', '表示する(a, b)', 'もし a == b ならば:', 'a, b == c'])('%s is not one', (line) => {
        expect(multipleAssignmentExample(line)).toBeNull();
    });
});

// `乱数(0)` is right in Ruby (`rand(0)`), but has no block: the Japanese tab tells it with `乱数`,
// not with the `rand(0)` and "write rand" of the converter (issue #4105).
describe('randomLiteralOf', () => {
    test.each([
        ['表示する(乱数(0))', { n: '0', decimal: true }],
        ['表示する(乱数(0.5))', { n: '0.5', decimal: true }],
        ['表示する(乱数(-0.5))', { n: '-0.5', decimal: true }],
        ['a = 乱数(-5)', { n: '-5', decimal: false }],
        ['a = 乱数(1.5)', { n: '1.5', decimal: false }],
        ['a = 乱数(10.0)', { n: '10.0', decimal: false }],
        ['a = 乱数(10) + 乱数( 0 )', { n: '0', decimal: true }],
    ])('%s', (line, found) => {
        expect(randomLiteralOf(line)).toEqual(found);
    });

    test.each([['a = 乱数(10)'], ['a = 乱数(n)'], ['a = 乱数()'], ['表示する("乱数(0)")'], ['a = 乱数(1..10)']])(
        'not %s',
        (line) => {
            expect(randomLiteralOf(line)).toBeNull();
        },
    );

    test.each([
        [
            ja,
            '0',
            'yes',
            '乱数(0) は使えません。乱数(n) の n は 1 以上の整数にします。小数がほしいときは 乱数() と書きます。',
        ],
        [ja, '-5', 'no', '乱数(-5) は使えません。乱数(n) の n は 1 以上の整数にします。'],
        [
            jaHira,
            '0',
            'yes',
            '乱数(0) は つかえません。乱数(n) の n は 1 いじょうの せいすうに します。しょうすうが ほしい ときは 乱数() と かきます。',
        ],
        [
            en,
            '0',
            'yes',
            '乱数(0) cannot be used. The n of 乱数(n) must be an integer of 1 or more. To get a decimal, write 乱数().',
        ],
    ])('the words of the Japanese tab (%#)', (messages, n, decimal, words) => {
        const id = 'gui.rubyTab.dnclRandomLiteralError';
        expect(createIntl({ locale: 'ja', messages }).formatMessage({ id }, { n, decimal })).toBe(words);
    });

    test('the error of the converter gets the id on its Japanese line', async () => {
        const errors = await errorsOf('a = 1\n表示する(乱数(0))');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({
            row: 1,
            id: RANDOM_LITERAL_ERROR_ID,
            random: { n: '0', decimal: true },
        });
    });
});

// `Data += [3]` is told with `を追加する`, not with the `@_array_Data_.push(3)` of the converter (issue #4107).
describe('listPlusAssignExample', () => {
    test.each([
        ['Data += [3]', 'Data に 3 を追加する'],
        ['Data += [a + 1, 2]', 'Data に a + 1 を追加する'],
        ['(02) ｜ Data += ["a", "b"]  # 足す', 'Data に "a" を追加する'],
        ['Data += [配列[0]]', 'Data に 配列[0] を追加する'],
    ])('%j', (line, example) => {
        expect(listPlusAssignExample(line)).toEqual({ example });
    });

    test.each([['Data += []'], ['Data -= [3]'], ['Data += [1] + [2]'], ['a += 1'], ['Data = [3]']])(
        '%j is not one',
        (line) => {
            expect(listPlusAssignExample(line)).toBeNull();
        },
    );

    test('the error of the converter gets the id on its Japanese line, without the Ruby names', async () => {
        const errors = await errorsOf('Data = [1, 2]\nData += [3]');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row: 1, id: LIST_PLUS_ASSIGN_ERROR_ID, example: 'Data に 3 を追加する' });
    });

    test.each([
        [
            ja,
            '「+=」では、配列に配列を足せません。要素を足すときは、「を追加する」で 1 つずつ足してください（例: Data に 3 を追加する）。',
        ],
        [
            jaHira,
            '「+=」では、はいれつにはいれつをたせません。ようそをたすときは、「を追加する」で 1 つずつたしてください（れい: Data に 3 を追加する）。',
        ],
        [
            en,
            'An array cannot be added to an array with "+=". To add an element, add the elements one by one with "を追加する" (e.g. Data に 3 を追加する).',
        ],
    ])('the words of the Japanese tab (%#)', (messages, words) => {
        const id = 'gui.rubyTab.dnclListPlusAssignError';
        expect(
            createIntl({ locale: 'ja', messages }).formatMessage({ id }, { example: 'Data に 3 を追加する' }),
        ).toBe(words);
    });
});
