// === Smalruby: This file is Smalruby-specific (find the opener whose end is missing, for a hint to children) ===

// The keywords that open a part closed by `end` when they start a line.
const KEYWORD_OPENER = /^(if|unless|while|until|for|case|def|class|module|begin)\b/;
// A `do` (with its block parameters) at the end of a line.
const DO_OPENER = /\bdo\s*(\|[^|]*\|)?\s*$/;
// A part closed on its own line (`def foo; end`, `3.times do move(1) end`).
const ENDS_ON_ITS_LINE = /\bend\s*$/;
const CLOSER = /^end\b/;

/**
 * The line with what is in its strings and its comment made spaces, so the
 * columns stay as they are and a `do` or an `if` written in them is not read.
 * @param {string} line - A line of the code.
 * @returns {string} The line to read.
 */
const blankStringsAndComment = (line) => {
    let result = '';
    let quote = null;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
            if (ch === '\\') {
                result += '  ';
                i++;
                continue;
            }
            if (ch === quote) {
                quote = null;
                result += ch;
            } else {
                result += ' ';
            }
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            result += ch;
        } else if (ch === '#') {
            break;
        } else {
            result += ch;
        }
    }
    return result;
};

/**
 * The part a line opens, or null.
 * @param {string} text - The line, with its strings and comment blanked.
 * @param {number} indent - The number of spaces before the line.
 * @returns {{column: number, keyword: string}|null} Where the part opens and its keyword.
 */
const openerOf = (text, indent) => {
    const trimmed = text.trim();
    if (ENDS_ON_ITS_LINE.test(trimmed)) return null;
    const keyword = trimmed.match(KEYWORD_OPENER);
    if (keyword) return { column: indent, keyword: keyword[1] };
    const doMatch = text.match(DO_OPENER);
    if (doMatch) return { column: doMatch.index, keyword: 'do' };
    return null;
};

/**
 * Find the `do` (or `if`, `while`, `def`…) whose `end` is missing, for a hint
 * that children can follow. prism puts the error of a missing `end` on the
 * outermost `do` (`when_flag_clicked do`) even when the `end` of an `if` in it
 * is the one that is missing, so the indent is read instead: an `end` closes
 * the part opened at the same indent, and a part opened deeper and not closed
 * before it is the one whose `end` is missing.
 * @param {string} code - The Ruby code (that prism said misses an `end`).
 * @returns {{line: number, column: number, keyword: string}|null} The opener
 *   (line from 1, column from 0), or null if every opener has its `end`.
 */
const findMissingEnd = (code) => {
    const stack = [];
    const lines = code.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const text = blankStringsAndComment(lines[i]);
        const indent = text.length - text.trimStart().length;
        const trimmed = text.trim();
        if (CLOSER.test(trimmed)) {
            let missing = null;
            while (stack.length > 0 && stack[stack.length - 1].indent > indent) {
                const unclosed = stack.pop();
                if (!missing) missing = unclosed;
            }
            if (missing) return { line: missing.line, column: missing.column, keyword: missing.keyword };
            stack.pop();
            continue;
        }
        const opener = openerOf(text, indent);
        if (opener) stack.push({ line: i + 1, indent, ...opener });
    }
    if (stack.length === 0) return null;
    const { line, column, keyword } = stack[stack.length - 1];
    return { line, column, keyword };
};

export { blankStringsAndComment, findMissingEnd };
