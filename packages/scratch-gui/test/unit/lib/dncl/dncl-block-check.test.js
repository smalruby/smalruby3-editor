/**
 * Japanese that makes Ruby with no blocks is told on its Japanese line, in
 * Japanese words, while the student writes in the Japanese tab and before the
 * program goes to the Ruby tab (Issue #2547).
 */
import { createIntl } from 'react-intl';
import {
    ARGUMENT_CHANGE_ERROR_ID,
    ARRAY_ADD_ERROR_ID,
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
    VARIABLE_AND_ARRAY_ERROR_ID,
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
        expect(errors[0]).toMatchObject({ id: ARGUMENT_CHANGE_ERROR_ID, name: 'a' });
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
        // An array cannot be an element of an array: the example is an element in it (issue #4907).
        ['Data += [[3]]', 'Data に 3 を追加する'],
        ['Data += [[[3, 4]], 5]', 'Data に 3 を追加する'],
        ['Data += [([3])]', 'Data に 3 を追加する'],
        ['Data += [[], 5]', 'Data に 5 を追加する'],
        ['Data += [[1] + [2], 5]', 'Data に 5 を追加する'],
        ['Data += [(1 + 2) * 3]', 'Data に (1 + 2) * 3 を追加する'],
        // Full-width signs, as ja-notation reads them.
        ['Data += ［［３，４］］', 'Data に 3 を追加する'],
    ])('%j', (line, example) => {
        expect(listPlusAssignExample(line)).toEqual({ example });
    });

    test.each([['Data += []'], ['Data += [[]]'], ['Data -= [3]'], ['Data += [1] + [2]'], ['a += 1'], ['Data = [3]']])(
        '%j is not one',
        (line) => {
            expect(listPlusAssignExample(line)).toBeNull();
        },
    );

    test.each([['Data += [[3]]'], ['Data += [[[3, 4]], 5]'], ['Data += ［［３］］'], ['Data += [([3])]']])(
        '%j: what the words say to write becomes blocks',
        async (line) => {
            const [error] = await errorsOf(`Data = [1, 2]\n${line}`);
            expect(error).toMatchObject({ row: 1, id: LIST_PLUS_ASSIGN_ERROR_ID, example: 'Data に 3 を追加する' });
            expect(await errorsOf(`Data = [1, 2]\n${error.example}`)).toEqual([]);
        },
    );

    test.each([['Data += [[]]'], ['Data += [[1] + [2]]'], ['Data += [[3][0]]']])(
        '%j has no element to show, and does not say the Ruby names',
        async (line) => {
            const errors = await errorsOf(`Data = [1, 2]\n${line}`);
            expect(errors).toHaveLength(1);
            expect(errors[0].text).toMatch(/は命令がまちがっています。/);
            expect(errors[0].text).not.toMatch(/_array_|push/);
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

// One name used as an array and as a variable is told with the Japanese name and `を追加する`, not with
// the `@_array_A_` and "In Ruby" of the converter (issue #4705).
describe('an array that gets a value as a variable does', () => {
    test.each([
        ['A = [1, 2]\nA = A + [3]', 1, 'A に 3 を追加する'],
        ['A = [1, 2]\nA = A + [3, 4]', 1, 'A に 3 を追加する'],
        ['A = [1, 2]\nA = A + 3', 1, 'A に 3 を追加する'],
        ['A = [1, 2]\nA ← A ＋ 3', 1, 'A に 3 を追加する'],
        ['A = [1, 2]\nA ＝ A ＋ ［3］', 1, 'A に 3 を追加する'],
        ['A = [1, 2]\nA += 3', 1, 'A に 3 を追加する'],
        // An array in an array: an element in it, as `A += [[3]]` (issue #4907).
        ['A = [1, 2]\nA = A + [[3, 4]]', 1, 'A に 3 を追加する'],
        ['関数 f(A):\n    A = A + [[3]]\n    表示する(A)\nB = [1]\nf(B)', 1, 'A に 3 を追加する'],
        ['A = [1, 2]\nA = A + 1 + 2', 1, 'A に 1 + 2 を追加する'],
        ['A = [1, 2]\nA = A + [1] + [2]', 1, 'A に 1 を追加する'],
        ['A = [1, 2]\nA = A + "a+b"', 1, 'A に "a+b" を追加する'],
        ['i = 0\nA = [1]\nB = [3]\nA = A + B', 3, 'A に B[i] を追加する'],
        ['i = 0\nA = [1]\nB = [3]\nA += B', 3, 'A に B[i] を追加する'],
        ['i = 0\na = [1]\nb = [3]\na = a + b', 3, 'a に b[i] を追加する'],
        ['配列 = [1]\n\n# 足す\n配列 = 配列 + [3, 4]', 3, '配列 に 3 を追加する'],
        ['(01) A = [1, 2]\n(02) A = A + [3]  # 足す', 1, 'A に 3 を追加する'],
        ['関数 f(x):\n    A = [1]\n    A = A + [x]\n    表示する(A)\nf(1)', 2, 'A に x を追加する'],
        // The added value is an array, so the line order does not matter.
        ['関数 f():\n    A = A + [3]\nA = [1]\nf()', 1, 'A に 3 を追加する'],
        // The array is a parameter.
        ['関数 f(A):\n    A = A + [3]\n    表示する(A)\nB = [1]\nf(B)', 1, 'A に 3 を追加する'],
        ['関数 f(A):\n    A += 3\n    表示する(A)\nB = [1]\nf(B)', 1, 'A に 3 を追加する'],
        [
            'i = 0\n関数 f(B):\n    A = [1]\n    表示する(B[0])\n    A = A + B\nC = [1]\nf(C)',
            4,
            'A に B[i] を追加する',
        ],
        // Full-width letters and digits, as ja-notation reads them.
        ['Ａ ＝ [1, 2]\nＡ ＝ Ａ ＋ ［３］', 1, 'A に 3 を追加する'],
        // An array after the first `+`: the elements are added one by one, not `3 + [4]`.
        ['A = [1, 2]\nA = A + 3 + [4]', 1, 'A に 3 を追加する'],
        ['B = [1]\nA = [1, 2]\nA = A + 3 + B', 2, 'A に 3 を追加する'],
        // `x` is not an array in this function: another function has an array parameter `x`,
        [
            '関数 f(x):\n    表示する(x[0])\n関数 g(x):\n    A = [2]\n    A = A + x\nC = [1]\nf(C)\ng(1)',
            4,
            'A に x を追加する',
        ],
        // or the array `x` is outside of the function.
        ['関数 f(x):\n    A = [1]\n    A = A + x\nx = [1]\nf(2)', 2, 'A に x を追加する'],
    ])('%j says how to add to the array', async (dncl, row, example) => {
        const errors = await errorsOf(dncl);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row, id: ARRAY_ADD_ERROR_ID, example });
        expect(errors[0].name).toBe(example.split(' ')[0]);
        // What the words say to write becomes blocks.
        const lines = dncl.split('\n');
        lines[row] = lines[row].replace(/[^\s()\d].*$/u, example);
        expect(await errorsOf(lines.join('\n'))).toEqual([]);
    });

    test.each([
        ['A = [1, 2]\nA = 3', 1, { name: 'A', arrayLine: 1, variableLine: 2 }],
        ['A = [1, 2]\nA = "x"', 1, { name: 'A', arrayLine: 1, variableLine: 2 }],
        ['A = [1, 2]\nA = [3] + A', 1, { name: 'A', arrayLine: 1, variableLine: 2 }],
        ['A = [1, 2]\nA = A + []', 1, { name: 'A', arrayLine: 1, variableLine: 2 }],
        ['A = [1, 2]\nA = A + [[]]', 1, { name: 'A', arrayLine: 1, variableLine: 2 }],
        ['A = [1, 2]\nA = A * 2 + 1', 1, { name: 'A', arrayLine: 1, variableLine: 2 }],
        ['A = [1, 2]\nB = [3]\nA = B', 2, { name: 'A', arrayLine: 1, variableLine: 3 }],
        ['A = 3\nA に 3 を追加する', 0, { name: 'A', arrayLine: 2, variableLine: 1 }],
        // A counter whose name is an array only later is not told to add to the array.
        ['kazu = kazu + 1\nkazu = [1]', 0, { name: 'kazu', arrayLine: 2, variableLine: 1 }],
        [
            '関数 f(x):\n    a = [1]\n    a = 3\n    表示する(a)\nf(1)',
            2,
            { name: 'a', arrayLine: 2, variableLine: 3 },
        ],
        // The lines are the Japanese ones: a counting loop is 2 lines of Ruby.
        [
            'A = [1]\ni を 0 から 2 まで 1 ずつ増やしながら繰り返す:\n｜ もし i > 1 ならば:\n⎿ ⎿ A = i',
            3,
            { name: 'A', arrayLine: 1, variableLine: 4 },
        ],
    ])('%j says that one name cannot be both', async (dncl, row, words) => {
        const errors = await errorsOf(dncl);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row, id: VARIABLE_AND_ARRAY_ERROR_ID, ...words });
    });

    test.each([
        ['関数 f(A):\n    A = 3\nf(1)', 'A'],
        ['関数 f(A):\n    A = A + [3]\nf(1)', 'A'],
        ['関数 f(kouKa):\n    kouKa = 1\nf(1)', 'kouKa'],
    ])('%j says the name of the parameter as written', async (dncl, name) => {
        const errors = await errorsOf(dncl);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row: 1, id: ARGUMENT_CHANGE_ERROR_ID, name });
    });

    // The variable of the example is one the program does not use: `x = x` is the same error again, and
    // a variable of the Japanese is the same one in and out of the functions (issue #4907).
    test.each([
        ['関数 f(x):\n    x = x + [1]\nf(1)', 1, 'y = x'],
        ['関数 f(x):\n    x = x\nf(1)', 1, 'y = x'],
        // `x に 1 を追加する` has no block when the parameter does not get an array.
        ['関数 f(x):\n    x += [1]\nf(1)', 1, 'y = x'],
        ['関数 f(x):\n    x += [[1]]\nf(1)', 1, 'y = x'],
        ['関数 f(X):\n    X += [1]', 1, 'x = X'],
        ['関数 f(y):\n    y = 1\nf(1)', 1, 'x = y'],
        ['関数 f(kouKa):\n    kouKa = 1\nf(1)', 1, 'x = kouKa'],
        ['関数 f(X):\n    X = 1\nf(1)', 1, 'x = X'],
        ['関数 f(x, y, z):\n    y = 1\nf(1, 2, 3)', 1, 'x2 = y'],
        ['x = [1]\n関数 f(a):\n    a = 1\nf(1)', 2, 'y = a'],
        ['ｘ = [1]\n関数 f(a):\n    a = 1\nf(1)', 2, 'y = a'],
        ['関数 f(a):\n    a = 1\nf(1)\nx = 5\n表示する(x)', 1, 'y = a'],
        ['関数 x(a):\n    a = 1\nx(1)', 1, 'y = a'],
    ])('%j: a change of a parameter tells to copy it to a new variable', async (dncl, row, example) => {
        const errors = await errorsOf(dncl);
        const [copy, name] = example.split(' = ');
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row, id: ARGUMENT_CHANGE_ERROR_ID, name, copy });
        const lines = dncl.split('\n');
        lines[row] = `    ${example}`;
        expect(await errorsOf(lines.join('\n'))).toEqual([]);
    });

    test('+= of an array to a parameter that gets an array tells to add the element', async () => {
        const program = (line) => `関数 f(A):\n    ${line}\n    表示する(A[0])\nB = [1]\nf(B)`;
        const errors = await errorsOf(program('A += [[3]]'));
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ row: 1, id: LIST_PLUS_ASSIGN_ERROR_ID, example: 'A に 3 を追加する' });
        expect(await errorsOf(program(errors[0].example))).toEqual([]);
    });

    test('the words of the converter (the Ruby tab) stay', async () => {
        const { errors } = await convert('@_array_A_ = [1, 2]\n@_array_A_ = @_array_A_ + [3]');
        expect(errors[0].text).toBe(
            '「@_array_A_」は 1 行目ではリスト、2 行目では変数として使われています。\nRuby では同じ名前を変数とリストの両方には使えません。どちらかの名前を変えてください。',
        );
    });

    test.each([
        [
            ja,
            '「x」は引数なので、値を変えられません。\n別の変数に写してから、その変数を変えてください（例: y = x）。',
        ],
        [
            jaHira,
            '「x」はひきすうなので、あたいをかえられません。\nべつのへんすうにうつしてから、そのへんすうをかえてください（れい: y = x）。',
        ],
        [
            en,
            '"x" is an argument, so it cannot be changed.\nCopy it to another variable and change that one (e.g. y = x).',
        ],
    ])('the words of a change of a parameter (%#)', (messages, words) => {
        const id = 'gui.smalruby3.rubyToBlocksConverter.cannotChangeArgument';
        expect(createIntl({ locale: 'ja', messages }).formatMessage({ id }, { NAME: 'x', COPY: 'y' })).toBe(words);
    });

    test.each([
        [
            ja,
            '「A」は配列なので、「+」や「+=」では要素を足せません。「を追加する」で 1 つずつ足してください（例: A に 3 を追加する）。',
            '「A」は 1 行目では配列、2 行目では変数として使われています。\n同じ名前を配列と変数の両方には使えません。どちらかの名前を変えてください。',
        ],
        [
            jaHira,
            '「A」ははいれつなので、「+」や「+=」ではようそをたせません。「を追加する」で 1 つずつたしてください（れい: A に 3 を追加する）。',
            '「A」は 1 ぎょうめでははいれつ、2 ぎょうめではへんすうとしてつかわれています。\nおなじなまえをはいれつとへんすうのりょうほうにはつかえません。どちらかのなまえをかえてください。',
        ],
        [
            en,
            '"A" is an array, so "+" and "+=" cannot add an element to it. Add the elements one by one with "を追加する" (e.g. A に 3 を追加する).',
            '"A" is used as an array on line 1 and as a variable on line 2.\nOne name cannot be both an array and a variable. Rename one of them.',
        ],
    ])('the words of the Japanese tab (%#)', (messages, add, both) => {
        const { formatMessage } = createIntl({ locale: 'ja', messages });
        expect(
            formatMessage({ id: 'gui.rubyTab.dnclArrayAddError' }, { name: 'A', example: 'A に 3 を追加する' }),
        ).toBe(add);
        expect(
            formatMessage(
                { id: 'gui.rubyTab.dnclVariableAndArrayError' },
                { name: 'A', arrayLine: 1, variableLine: 2 },
            ),
        ).toBe(both);
    });
});
