/* eslint-env jest */
// The separators between words on the screen: a language has its own (#5194).
import { createIntl } from 'react-intl';
import { joinList, joinMeta, joinNames, localizeSeparators } from '../../../src/lib/text-separator.js';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const intlOf = (locale, messages) => createIntl({ locale, messages, onError: () => {} });
const enIntl = intlOf('en', en);

describe('text-separator', () => {
    test('English has no full-width 「・」', () => {
        expect(joinList(enIntl, ['01', '02'])).toBe('01, 02');
        expect(joinMeta(enIntl, ['Junior high school', 'Grade 1'])).toBe('Junior high school · Grade 1');
        expect(joinNames(enIntl, ['Cat', 'Dog'])).toBe('Cat, Dog');
        expect(localizeSeparators(enIntl, '明るさで LED・モーターを切りかえ')).toBe('明るさで LED, モーターを切りかえ');
    });

    test('a language without its own translation reads like English', () => {
        const de = intlOf('de', {});
        expect(joinList(de, ['a', 'b'])).toBe('a, b');
        expect(joinMeta(de, ['a', 'b'])).toBe('a · b');
        expect(joinNames(de, ['a', 'b'])).toBe('a, b');
    });

    test.each([
        ['ja', ja],
        ['ja-Hira', jaHira],
    ])('%s keeps 「・」', (locale, messages) => {
        // IntlProvider does not know ja-Hira, so only the messages change
        const intl = intlOf('ja', messages);
        expect(joinList(intl, ['01', '02'])).toBe('01・02');
        expect(joinMeta(intl, ['中学校', '1年'])).toBe('中学校・1年');
        // a name typed by a person may have 「・」 in it
        expect(joinNames(intl, ['音・光', 'ねこ'])).toBe('音・光、ねこ');
        expect(localizeSeparators(intl, 'LED・モーター')).toBe('LED・モーター');
    });

    test('text in quotes is the words of the work, not a separator', () => {
        expect(localizeSeparators(enIntl, '「あ・い」と言う・LED を消す')).toBe('「あ・い」と言う, LED を消す');
    });

    test('no items and no text', () => {
        expect(joinList(enIntl, [])).toBe('');
        expect(localizeSeparators(enIntl, null)).toBe('');
    });
});
