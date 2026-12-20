// Compile CSS for the tests with the same postcss plugins as the webpack build: postcss-import and
// postcss-simple-vars (which throws on an unknown variable). The tests read the compiled rules, so a
// typo in a token or an import is found by the test, not only when a screen is built.
import fs from 'fs';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

/**
 * Compile CSS text as if it were the file at `from` (the imports are resolved from there).
 * @param {string} css The CSS text.
 * @param {string} from The path the text is compiled as.
 * @param {object} [varsOptions] Options for postcss-simple-vars (e.g. `onVariables`).
 * @returns {Promise<object>} The postcss result (`css`, `root`).
 */
const compileCss = (css, from, varsOptions = {}) =>
    postcss([postcssImport, postcssSimpleVars(varsOptions)]).process(css, { from });

/**
 * Read a CSS file and compile it.
 * @param {string} file The path of the file.
 * @param {object} [varsOptions] Options for postcss-simple-vars (e.g. `onVariables`).
 * @returns {Promise<object>} The postcss result (`css`, `root`).
 */
const compileCssFile = (file, varsOptions = {}) => compileCss(fs.readFileSync(file, 'utf8'), file, varsOptions);

export { compileCss, compileCssFile };
