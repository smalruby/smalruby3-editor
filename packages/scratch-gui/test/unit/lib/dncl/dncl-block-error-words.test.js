/**
 * The words of the errors on the Japanese lines, which the Japanese tab and the check of an
 * answer of 生成AI に相談 share (issue #4719).
 */
import { createIntl } from 'react-intl';
import { japaneseBlockErrors } from '../../../../src/lib/dncl/dncl-block-check';
import { withJapaneseErrorWords } from '../../../../src/lib/dncl/dncl-block-error-words';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';

const intl = createIntl({ locale: 'ja', messages: ja });

const wordsOf = (line, error = {}, useIntl = intl) =>
    withJapaneseErrorWords([{ row: 0, column: 0, text: 'converter', ...error }], [line], useIntl)[0].text;

// The errors as the Japanese tab makes them: Japanese → Ruby → blocks → the words.
const wordsOfProgram = async (lines) => {
    const errors = await japaneseBlockErrors(lines.join('\n'), async (ruby) => {
        const converter = new RubyToBlocksConverter(null, { version: '2' });
        converter.setTranslatorFunction(intl.formatMessage);
        const result = await converter.targetCodeToBlocks(null, ruby);
        return { result, errors: converter.errors };
    });
    return withJapaneseErrorWords(errors, lines, intl).map(({ row, text }) => [row, text]);
};

describe('withJapaneseErrorWords', () => {
    // The converter tells it with an example in Ruby (`@_array_A_[0].to_i`, issue #4909).
    test.each(['b = 整数(A)', 'b = 絶対値(A)', '表示する(A == [1])'])(
        'a whole array in %s is told without the Ruby of it',
        async (line) => {
            expect(await wordsOfProgram(['A = [1, 2]', line])).toEqual([
                [1, '配列は、まるごと計算したり比べたりできません。A[i] のように、要素を 1 つずつ使ってください。'],
            ]);
        },
    );

    // The Ruby of it is `@_array_A_[@i - 1] = @_array_A_[@i - 1] + 5` (issue #4922).
    test.each([
        ['A[i] += 5', 'A[i] = A[i] + 5'],
        ['A[i + 1] -= i - 1', 'A[i + 1] = A[i + 1] - (i - 1)'],
        ['A[1] *= 2', 'A[1] = A[1] * 2'],
        // `A[1] / 6 × 2` would not be the same
        ['A[1] /= 6 × 2', 'A[1] = A[1] / (6 × 2)'],
        ['A[1] *= 1 ÷ 2', 'A[1] = A[1] * (1 ÷ 2)'],
        // More than one statement on a line
        ['i = 2, A[i] += 3', 'A[i] = A[i] + 3'],
        ['A[1] += 3, i = 2', 'A[1] = A[1] + 3'],
    ])('%s is told as the Japanese %s', async (line, example) => {
        expect(await wordsOfProgram(['A = [1, 2]', 'i = 1', line])).toEqual([
            [2, `要素の値を変えるときは、${example} と書いてください。`],
        ]);
    });

    test('an array added to an array is told without the Ruby of it', async () => {
        const [[row, text]] = await wordsOfProgram(['A = [1, 2]', 'B = A + [3]']);
        expect(row).toBe(1);
        expect(text).toContain('配列は、まるごと計算したり比べたりできません。');
    });

    test('an error with no words of the Japanese tab keeps those of the converter', () => {
        expect(wordsOf('a = 1')).toBe('converter');
    });

    test('a multiple assignment with no example', () => {
        expect(wordsOf('a, b = b, a + b')).toBe(
            '「,」で区切って、いくつかの変数にまとめて代入することはできません。1 つずつ代入してください。',
        );
    });

    test('乱数(n) tells of the decimal only when n is 0', () => {
        expect(wordsOf('a = 乱数(-5)')).toBe('乱数(-5) は使えません。乱数(n) の n は 1 以上の整数にします。');
        expect(wordsOf('a = 乱数(0)')).toContain('小数がほしいときは 乱数() と書きます。');
    });

    test('a line with `//` has the hint to use # before the words', () => {
        expect(wordsOf('a = 7 // 2')).toBe(
            'スモウルビーでは // はコメントではありません（整数の割り算です）。コメントには # をつかってください。\nconverter',
        );
    });

    test('the words are in the language of the editor', () => {
        expect(wordsOf('A += [3]', {}, createIntl({ locale: 'en', messages: en }))).toBe(
            'An array cannot be added to an array with "+=". To add an element, add the elements one by one with "を追加する" (e.g. A に 3 を追加する).',
        );
    });
});
