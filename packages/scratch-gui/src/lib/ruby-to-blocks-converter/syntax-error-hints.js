// === Smalruby: This file is Smalruby-specific (the hints made from the syntax errors of prism) ===
import { blankStringsAndComment, findMissingEnd } from './missing-end-finder';
import { findMissingOpener } from './missing-opener-finder';
import { findMissingQuotes } from './missing-quote-finder';
import { isMissingEndError } from './prism-error-translator';

/**
 * A syntax error of prism, or a hint, at its place.
 * @typedef {{message: string, line: number, column: number}} SyntaxError
 *   The message, the line (from 1) and the column (from 0).
 */

const ORPHAN = /^unexpected '(end|else|elsif|when)', (?:expecting end-of-input|ignoring it)$/;
const ARRAY_COMMA = /; expected a `,` separator for the array elements$/;
const ARRAY_CLOSE = /expected a `\]` to close the array$/;
const ARGS_CLOSE =
    /^unexpected (?:integer|float|string literal|constant|label|local variable or method|instance variable|global variable|'(?:true|false|nil|:)'); expected a `\)` to close the arguments$/;
const EXTRA_CLOSE_PAREN = /^unexpected '\)', ignoring it$/;
// The first value of a text: a string, or a word with its sign (`-1`, `:b`, `@x`, `koshien.player_x`).
const FIRST_VALUE = /^(?:"[^"]*"|'[^']*'|[-:]?[\w@$.]*\w[?!]?|\S)/;

/**
 * The value written at a place, to name it in a hint.
 * @param {Array<string>} lines - The lines of the code.
 * @param {SyntaxError} error - The place.
 * @returns {string} The value.
 */
const valueAt = (lines, { line, column }) => {
    const match = (lines[line - 1] || '').slice(column).trimStart().match(FIRST_VALUE);
    return match ? match[0] : '';
};

const isFirstOfLine = (lines, { line, column }) => (lines[line - 1] || '').slice(0, column).trim() === '';

/**
 * The end of the last line with something written, above a line.
 * @param {Array<string>} lines - The lines of the code.
 * @param {number} line - The line (from 1).
 * @returns {{line: number, column: number}} The place.
 */
const endOfLineAbove = (lines, line) => {
    let above = line - 1;
    while (above > 1 && lines[above - 1].trim() === '') above--;
    return { line: above, column: lines[above - 1].trimEnd().length };
};

/**
 * Whether the array that is open at the start of a line is closed on it or on a line below.
 * @param {Array<string>} lines - The lines of the code.
 * @param {number} line - The line (from 1).
 * @returns {boolean} True if its `]` is written.
 */
const isArrayClosedFrom = (lines, line) => {
    let depth = 1;
    for (const text of lines.slice(line - 1)) {
        for (const ch of blankStringsAndComment(text)) {
            if (ch === '[') depth++;
            else if (ch === ']') depth--;
            if (depth === 0) return true;
        }
    }
    return false;
};

/**
 * The forgotten `end`: prism puts it on the outermost `do`. It is said once, on the line of the
 * opener found from the indent.
 * @param {Array<SyntaxError>} errors - The errors.
 * @param {string} code - The Ruby code.
 * @param {object} translator - The PrismErrorTranslator.
 * @returns {{hints: Array<SyntaxError>, rest: Array<SyntaxError>}} The hints, and the errors left.
 */
const hintMissingEnd = (errors, code, translator) => {
    const missing = errors.some(({ message }) => isMissingEndError(message)) ? findMissingEnd(code) : null;
    if (!missing) return { hints: [], rest: errors };
    const { line, column, keyword } = missing;
    return {
        hints: [{ line, column, message: translator.missingEndAt(line, keyword) }],
        rest: errors.filter(({ message }) => !isMissingEndError(message)),
    };
};

/**
 * The forgotten `do` or `if`, which prism says as an extra `end` or `else`. It is said once, on the
 * line where it is forgotten. If the line is not found, the errors after the first `else` (or `when`)
 * are left out: its `end` is right, and is extra only because the `else` has no `if`.
 * @param {Array<SyntaxError>} errors - The errors.
 * @param {string} code - The Ruby code.
 * @param {object} translator - The PrismErrorTranslator.
 * @returns {{hints: Array<SyntaxError>, rest: Array<SyntaxError>}} The hints, and the errors left.
 */
const hintMissingOpener = (errors, code, translator) => {
    const orphans = errors.filter(({ message }) => ORPHAN.test(message));
    if (orphans.length === 0) return { hints: [], rest: errors };
    const opener = findMissingOpener(code, Math.max(...orphans.map(({ line }) => line)));
    if (opener) {
        const { line, column, keyword, example } = opener;
        return {
            hints: [{ line, column, message: translator.missingOpenerAt(line, keyword, example) }],
            rest: errors.filter((error) => !orphans.includes(error)),
        };
    }
    const firstClause = orphans.findIndex(({ message }) => message.match(ORPHAN)[1] !== 'end');
    const consequences = firstClause < 0 ? [] : orphans.slice(firstClause + 1);
    return { hints: [], rest: errors.filter((error) => !consequences.includes(error)) };
};

/**
 * The forgotten `,`. prism goes on to say what follows from it on the same line (an extra `)`…),
 * which is left out.
 * @param {Array<SyntaxError>} errors - The errors.
 * @param {string} code - The Ruby code.
 * @param {object} translator - The PrismErrorTranslator.
 * @returns {{hints: Array<SyntaxError>, rest: Array<SyntaxError>}} The hints, and the errors left.
 */
const hintMissingComma = (errors, code, translator) => {
    const lines = code.split('\n');
    const hints = [];
    let rest = errors;

    // The line after a forgotten `]` is read as a value of the array: the `]` is what is missing.
    const swallowed = errors.find(
        (error) =>
            ARRAY_COMMA.test(error.message) &&
            error.line > 1 &&
            isFirstOfLine(lines, error) &&
            !isArrayClosedFrom(lines, error.line) &&
            errors.some(({ message, line }) => ARRAY_CLOSE.test(message) && line >= error.line),
    );
    if (swallowed) {
        const { message } = errors.find((error) => ARRAY_CLOSE.test(error.message));
        hints.push({ ...endOfLineAbove(lines, swallowed.line), message: translator.translate(message) });
        rest = rest.filter(
            (error) =>
                error.line < swallowed.line || !(ARRAY_COMMA.test(error.message) || ARRAY_CLOSE.test(error.message)),
        );
    }

    const isArgsComma = (error) =>
        ARGS_CLOSE.test(error.message) &&
        /\s$/.test((lines[error.line - 1] || '').slice(0, error.column)) &&
        !isFirstOfLine(lines, error) &&
        // `src : 1` has a space before its `:`. It is not a symbol after a forgotten `,`.
        !/^:\s/.test((lines[error.line - 1] || '').slice(error.column)) &&
        rest.some(({ message, line }) => line === error.line && EXTRA_CLOSE_PAREN.test(message));
    const commas = rest.filter((error) => ARRAY_COMMA.test(error.message) || isArgsComma(error));
    for (const comma of commas) {
        const key = ARRAY_COMMA.test(comma.message) ? 'missingCommaInArray' : 'missingCommaInArgs';
        const { line, column } = comma;
        hints.push({ line, column, message: translator.missingCommaAt(key, valueAt(lines, comma)) });
    }
    return {
        hints,
        rest: rest.filter(
            (error) => !commas.some(({ line, column }) => error.line === line && error.column >= column),
        ),
    };
};

/**
 * The hints for a forgotten `end`, `do`, `if` or `,`, and then the other errors translated one by one.
 * @param {Array<SyntaxError>} errors - The errors of prism.
 * @param {string} code - The Ruby code.
 * @param {object} translator - The PrismErrorTranslator.
 * @returns {Array<SyntaxError>} The errors with their messages translated.
 */
const hintsOfWords = (errors, code, translator) => {
    const hints = [];
    let rest = errors;
    for (const hint of [hintMissingEnd, hintMissingOpener, hintMissingComma]) {
        const result = hint(rest, code, translator);
        hints.push(...result.hints);
        rest = result.rest;
    }
    return [...hints, ...rest.map((error) => ({ ...error, message: translator.translate(error.message) }))];
};

/**
 * The syntax errors to show: the hints for what is forgotten, on the line where it is forgotten, and
 * then the other errors of prism, translated one by one.
 * @param {Array<SyntaxError>} errors - The errors of prism.
 * @param {string} code - The Ruby code.
 * @param {object} translator - The PrismErrorTranslator.
 * @param {function(string): Array<SyntaxError>} errorsOf - Parse a code and give its errors.
 * @returns {Array<SyntaxError>} The errors with their messages translated.
 */
const syntaxErrorHints = (errors, code, translator, errorsOf) => {
    // A forgotten quote turns the strings and the code below it inside out, so it is found first, and
    // the other hints are made from the code with the quote.
    const quotes = findMissingQuotes(code, errors, errorsOf);
    if (quotes) {
        return [
            ...quotes.strings.map(({ line, column, quote }) => ({
                line,
                column,
                message: translator.missingQuoteAt(line, quote),
            })),
            ...hintsOfWords(quotes.errors, quotes.code, translator).map((error) => ({
                ...error,
                column: quotes.columnOf(error),
            })),
        ];
    }
    return hintsOfWords(errors, code, translator);
};

export { syntaxErrorHints };
