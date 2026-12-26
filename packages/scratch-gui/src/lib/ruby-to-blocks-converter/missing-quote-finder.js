// === Smalruby: This file is Smalruby-specific (find the line whose closing quote is forgotten, for a hint to children) ===
import { isMissingEndError } from './prism-error-translator';

/**
 * A syntax error of prism at its place.
 * @typedef {{message: string, line: number, column: number}} SyntaxError
 */

/**
 * What is written in the code to mend it: a quote, and the `)` if it is forgotten with the quote.
 * @typedef {{index: number, quote: string, paren: string}} Edit
 */

const HEREDOC = /^<<[~-]?(["'`]?)([A-Za-z_]\w*)\1/;
// A forgotten quote goes at the end of the line or before one of these.
const AFTER_STRING = /[\s)\]},.;+*=]/;
// A `#{` out of the quotes is read as a comment.
const INTERPOLATION_AS_COMMENT = /^[^"'\n]*#\{/;
const BLOCK_COMMENT = /^=begin\b[^]*?\n=end[^\n]*/my;
// Parsing again is quick, but the user waits for it (to go to the blocks, to run): give up on a strange code.
const MAX_PARSES = 300;

const lineOf = (code, index) => code.slice(0, index).split('\n').length;
const lineStartOf = (code, index) => code.lastIndexOf('\n', index - 1) + 1;
const lineEndOf = (code, index) => {
    const end = code.indexOf('\n', index);
    return end < 0 ? code.length : end;
};

/**
 * The index after the bodies of the heredocs that begin on the line before.
 * @param {string} code - The Ruby code.
 * @param {number} index - The start of the first line of the bodies.
 * @param {Array<string>} terminators - The words that end the heredocs.
 * @returns {number} The index.
 */
const skipHeredocs = (code, index, terminators) => {
    let next = index;
    for (const terminator of terminators) {
        let isEnd = false;
        while (!isEnd && next < code.length) {
            const end = lineEndOf(code, next);
            isEnd = code.slice(next, end).trim() === terminator;
            next = Math.min(end + 1, code.length);
        }
    }
    return next;
};

/**
 * The strings that are not closed on their line, as Ruby reads them: the first string whose closing quote
 * is forgotten is always one of them.
 * @param {string} code - The Ruby code.
 * @returns {Array<{index: number, quote: string, end: ?number}>} Where they open, their
 *   quotes, and where they are closed (null if they are not).
 */
const multilineStringsOf = (code) => {
    const found = [];
    // The strings and the `#{` that are open. The braces in a `#{` are counted.
    const stack = [];
    const addOpenStrings = () => found.push(...stack.filter((open) => open.quote && !found.includes(open)));
    let heredocs = [];
    let i = 0;
    while (i < code.length) {
        const ch = code[i];
        const top = stack[stack.length - 1];
        if (stack.length === 0 && ch === '=') {
            BLOCK_COMMENT.lastIndex = i;
            if (BLOCK_COMMENT.test(code)) {
                i = BLOCK_COMMENT.lastIndex;
                continue;
            }
        }
        if (ch === '\n') {
            addOpenStrings();
            i++;
            if (heredocs.length > 0) {
                i = skipHeredocs(code, i, heredocs);
                heredocs = [];
            }
            continue;
        }
        if (top && top.quote) {
            if (ch === '\\') {
                // The newline after a `\` is read as a newline.
                i += code[i + 1] === '\n' ? 1 : 2;
                continue;
            }
            if (ch === top.quote) {
                top.end = i;
                stack.pop();
            } else if (top.quote === '"' && code.startsWith('#{', i)) {
                stack.push({ braces: 0 });
                i++;
            }
        } else if (ch === '"' || ch === "'") {
            stack.push({ index: i, quote: ch, end: null });
        } else if (ch === '#') {
            i = lineEndOf(code, i);
            continue;
        } else if (ch === '<' && HEREDOC.test(code.slice(i, lineEndOf(code, i)))) {
            const [text, , terminator] = code.slice(i, lineEndOf(code, i)).match(HEREDOC);
            heredocs.push(terminator);
            i += text.length;
            continue;
        } else if (top && ch === '{') {
            top.braces++;
        } else if (top && ch === '}') {
            if (top.braces === 0) stack.pop();
            else top.braces--;
        }
        i++;
    }
    addOpenStrings();
    return found.sort((a, b) => a.index - b.index);
};

/**
 * Whether a quote can only be the closing one of a string of two lines (`b")`): it is the first
 * of its line, and is not where a string begins (`say("b")`, `split(" ")`).
 * @param {string} code - The Ruby code.
 * @param {number} index - The index of the quote.
 * @returns {boolean} True if it is a closing quote.
 */
const isClosingQuote = (code, index) => {
    const before = code.slice(lineStartOf(code, index), index);
    if (/["']/.test(before)) return false;
    if (/[^\s([{,=+:<>|&]$/.test(before)) return true;
    return !/[^\s]$/.test(before) && /^(?:[\s)\],]|$)/.test(code.slice(index + 1, index + 2));
};

/**
 * Whether a string is of two lines or more on purpose: it ends where only a closing quote can be.
 * @param {string} code - The Ruby code.
 * @param {{end: ?number}} string - The string.
 * @returns {boolean} True if its quotes are right.
 */
const isMultilineOnPurpose = (code, { end }) => end !== null && isClosingQuote(code, end);

/**
 * Write the edits in the code.
 * @param {string} code - The Ruby code.
 * @param {Array<Edit>} edits - The edits, from the top.
 * @param {boolean} [hasParens] - Whether to write the `)` too.
 * @returns {string} The code with them.
 */
const applyEdits = (code, edits, hasParens = true) => {
    let result = '';
    let from = 0;
    for (const { index, quote, paren } of edits) {
        result += code.slice(from, index) + quote + (hasParens ? paren : '');
        from = index;
    }
    return result + code.slice(from);
};

/**
 * The line of the first error. The error of a forgotten `end` is on its opener, far above, so it does
 * not tell how far the code can be read.
 * @param {Array<SyntaxError>} errors - The errors.
 * @returns {number} The line, or Infinity.
 */
const firstErrorLineOf = (errors) =>
    Math.min(...errors.filter(({ message }) => !isMissingEndError(message)).map(({ line }) => line));

/**
 * Close a string on its line, where the code can then be read the farthest.
 * @param {string} code - The Ruby code.
 * @param {Array<Edit>} edits - The edits above the line.
 * @param {{index: number, quote: string}} string - The string (its index in the code).
 * @param {function(Array<Edit>): Array<SyntaxError>} errorsWith - The errors with edits.
 * @returns {{edits: Array<Edit>, errors: Array<SyntaxError>, reach: number}|null} The edits with the
 *   new one, or null if the line has an error wherever it is closed.
 */
const closeString = (code, edits, { index: opening, quote }, errorsWith) => {
    const line = lineOf(code, opening);
    const lineEnd = lineEndOf(code, opening);
    const first = code.indexOf(quote, lineStartOf(code, opening)) + 1;
    let best = null;
    for (const paren of ['', ')']) {
        for (let index = first; index <= lineEnd; index++) {
            if (index < lineEnd && !AFTER_STRING.test(code[index])) continue;
            // `say("a" #{@x")` is right only because its end is a comment: the `}` is what is forgotten.
            if (INTERPOLATION_AS_COMMENT.test(code.slice(index, lineEnd))) continue;
            const tried = [...edits, { index, quote, paren }];
            const errors = errorsWith(tried);
            const reach = firstErrorLineOf(errors);
            if (reach <= line) continue;
            if (!best || reach > best.reach || (reach === best.reach && errors.length < best.errors.length)) {
                best = { edits: tried, errors, reach };
            }
            if (errors.length === 0) return best;
        }
    }
    return best;
};

/**
 * Close a string, and the strings below it that are the cause of the errors left.
 * @param {string} code - The Ruby code.
 * @param {{index: number, quote: string}} string - The first string.
 * @param {{errors: Array<SyntaxError>, reach: number}} original - The errors of the code as it is.
 * @param {function(Array<Edit>): Array<SyntaxError>} errorsWith - The errors with edits.
 * @returns {Array<Edit>|null} The edits, or null if the code cannot be read farther with them.
 */
const closeStringsFrom = (code, string, original, errorsWith) => {
    let sure = null;
    let edits = [];
    let next = string;
    while (next) {
        const closed = closeString(code, edits, next, errorsWith);
        if (!closed) return sure;
        ({ edits } = closed);
        const { errors, reach } = closed;
        if (reach > original.reach) sure = edits;
        if (reach === Infinity) return sure;

        const mended = applyEdits(code, edits);
        const added = edits.reduce((sum, { quote, paren }) => sum + quote.length + paren.length, 0);
        const lineEnd = lineEndOf(code, edits[edits.length - 1].index);
        next = multilineStringsOf(mended)
            .filter((open) => !isMultilineOnPurpose(mended, open))
            .map(({ index, quote }) => ({ index: index - added, quote }))
            .find(({ index }) => index > lineEnd);
        if (!next || lineOf(code, next.index) > reach) {
            return reach === original.reach && errors.length < original.errors.length ? edits : sure;
        }
        if (isClosingQuote(code, next.index)) return sure;
    }
    return sure;
};

/**
 * Find the lines whose closing quote is forgotten. prism reads the string up to the next quote, so
 * its errors are on the lines below. A string of two lines is right in Ruby, so the quote is written
 * and the code is parsed again: it is forgotten only if the code can then be read farther.
 * @param {string} code - The Ruby code (that has syntax errors).
 * @param {Array<SyntaxError>} errors - Its errors.
 * @param {function(string): Array<SyntaxError>} errorsOf - Parse a code and give its errors.
 * @returns {{strings: Array<{line: number, column: number, quote: string}>, code: string,
 *   errors: Array<SyntaxError>, columnOf: function(SyntaxError): number}|null} Where the strings open
 *   (line from 1, column from 0), the code with the quotes, its errors, and the column of an error in
 *   the code without them. Null if no line is surely the one.
 */
const findMissingQuotes = (code, errors, errorsOf) => {
    const original = { errors, reach: firstErrorLineOf(errors) };
    if (original.reach === Infinity) return null;
    let parses = 0;
    const errorsWith = (edits) => {
        parses++;
        // A code that is parsed too many times is as one with an error on its first line.
        return parses > MAX_PARSES ? [{ message: '', line: 1, column: 0 }] : errorsOf(applyEdits(code, edits));
    };
    for (const string of multilineStringsOf(code)) {
        if (lineOf(code, string.index) > original.reach) break;
        // `split(:")` has its own message: the `:` is what is wrong.
        if (code[string.index - 1] === ':') continue;
        if (isMultilineOnPurpose(code, string)) continue;
        const edits = closeStringsFrom(code, string, original, errorsWith);
        if (!edits) continue;
        const mended = applyEdits(code, edits, false);
        return {
            strings: edits.map(({ index, quote }) => {
                const opening = code.lastIndexOf(quote, index - 1);
                return { line: lineOf(code, opening), column: opening - lineStartOf(code, opening), quote };
            }),
            code: mended,
            errors: errorsOf(mended),
            columnOf: ({ line, column }) => {
                const edit = edits.find(({ index }) => lineOf(code, index) === line);
                return edit && column > edit.index - lineStartOf(code, edit.index) ? column - 1 : column;
            },
        };
    }
    return null;
};

export { findMissingQuotes };
