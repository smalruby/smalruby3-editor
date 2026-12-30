// The separators between words that the code joins on the screen (#5194). Each language has its own
// in the translations: Japanese reads 「A・B」, the others "A, B" (a list) or "A · B" (a line of
// facts). Do not write 「・」 in the code; join with these.
// The messages have a word on both sides: the build trims a default message, so ", " alone would
// lose its space in the languages without a translation.
import { defineMessages } from 'react-intl';

const separatorMessages = defineMessages({
    list: {
        defaultMessage: '{left}, {right}',
        description: 'Between the items of a list joined into one text (seat numbers, names)',
        id: 'gui.textSeparator.list',
    },
    meta: {
        defaultMessage: '{left} · {right}',
        description: 'Between the facts on one line (class · seat number · assignment)',
        id: 'gui.textSeparator.meta',
    },
    names: {
        defaultMessage: '{left}, {right}',
        description: 'Between names that a person typed (assignment names); in Japanese they may have 「・」 in them',
        id: 'gui.textSeparator.names',
    },
});

const NO_WORDS = { left: '', right: '' };

/**
 * The separator of a list: ", " / 「・」.
 * @param {object} intl - react-intl object
 * @returns {string} the separator
 */
const listSeparator = (intl) => intl.formatMessage(separatorMessages.list, NO_WORDS);

/**
 * The separator of the facts on one line, for a line whose parts are elements: " · " / 「・」.
 * @param {object} intl - react-intl object
 * @returns {string} the separator
 */
const metaSeparator = (intl) => intl.formatMessage(separatorMessages.meta, NO_WORDS);

/**
 * Join the items of a list: "01, 02" / 「01・02」.
 * @param {object} intl - react-intl object
 * @param {Array<string|number>} items - the items
 * @returns {string} the joined text
 */
const joinList = (intl, items) => items.join(listSeparator(intl));

/**
 * Join different facts on one line: "Junior high school · Grade 1" / 「中学校・1年」.
 * @param {object} intl - react-intl object
 * @param {Array<string|number>} items - the facts
 * @returns {string} the joined text
 */
const joinMeta = (intl, items) => items.join(metaSeparator(intl));

/**
 * Join names that a person typed: "Cat, Dog" / 「ねこ、いぬ」. In Japanese such a name may have
 * 「・」 in it, so 「、」 keeps the names apart.
 * @param {object} intl - react-intl object
 * @param {Array<string>} names - the names
 * @returns {string} the joined text
 */
const joinNames = (intl, names) => names.join(intl.formatMessage(separatorMessages.names, NO_WORDS));

/**
 * Show a text that was already joined with 「・」 with the separator of the language. For the names
 * the grading saves and compares (the shape tags, the groups of works): the saved value stays as it
 * is, only the shown text changes. Text in 「」 comes from the work and is kept.
 * @param {object} intl - react-intl object
 * @param {?string} text - the text
 * @returns {string} the text to show
 */
const localizeSeparators = (intl, text) =>
    String(text || '').replace(/「[^」]*」|・/g, (found) => (found === '・' ? listSeparator(intl) : found));

export { joinList, joinMeta, joinNames, localizeSeparators, metaSeparator };
