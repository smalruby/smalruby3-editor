// === Smalruby: This file is Smalruby-specific (why Ruby with no blocks keeps the Japanese tab from opening) ===

/**
 * The words of the first error that has some, or the fixed words when none has.
 * @param {Array<object>} errors - The errors of the converter (`text`).
 * @param {string} fallback - The fixed words ("not supported in the Japanese tab").
 * @returns {string} The words.
 */
const firstErrorText = (errors, fallback) => (errors.find((err) => err.text) || { text: fallback }).text;

/**
 * The errors to show on the Ruby tab when the Japanese tab cannot open because the Ruby made back
 * from the Japanese has no blocks (issue #5078).
 *
 * The reason of the converter is told, as the Code tab does (`@点` when the stage has `点`): the fixed
 * words alone name nothing to fix. The Ruby in the editor is converted for it, since the lines and
 * the names of the Ruby made back from the Japanese can differ from the ones the student sees. When
 * only the Ruby made back has no blocks, its errors are told.
 * @param {object} params - The Ruby and the errors.
 * @param {string} params.ruby - The Ruby in the editor.
 * @param {Array<object>} params.backErrors - The errors of the Ruby made back from the Japanese.
 * @param {function(string): Promise<{result: boolean, errors: Array<object>}>} params.convert -
 *     Convert Ruby to blocks without applying them.
 * @param {string} params.fallback - The words of an error that has none.
 * @returns {Promise<Array<object>>} The errors (at least one).
 */
const rubyTabBlockErrors = async ({ ruby, backErrors, convert, fallback }) => {
    const { result, errors: ownErrors } = await convert(ruby);
    const errors = !result && ownErrors.length > 0 ? ownErrors : backErrors;
    if (errors.length === 0) return [{ row: 0, column: 0, type: 'error', text: fallback }];
    return errors.map((err) => ({ ...err, text: err.text || fallback }));
};

export { firstErrorText, rubyTabBlockErrors };
