/**
 * The words of the errors on the Japanese lines, which the Japanese tab and the check of an
 * answer of 生成AI に相談 share (issue #4719).
 */
import { createIntl } from 'react-intl';
import { withJapaneseErrorWords } from '../../../../src/lib/dncl/dncl-block-error-words';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';

const intl = createIntl({ locale: 'ja', messages: ja });

const wordsOf = (line, error = {}, useIntl = intl) =>
    withJapaneseErrorWords([{ row: 0, column: 0, text: 'converter', ...error }], [line], useIntl)[0].text;

describe('withJapaneseErrorWords', () => {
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
