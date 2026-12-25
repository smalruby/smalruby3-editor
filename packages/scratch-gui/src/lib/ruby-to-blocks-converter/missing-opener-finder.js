// === Smalruby: This file is Smalruby-specific (find the line whose do or if is forgotten, for a hint to children) ===
import { blankStringsAndComment } from './missing-end-finder';

// A line that is a call taking a block, with nothing after it: `5.times`, `loop`,
// `koshien.when_connect_game(name: "a")`, `[1, 2].each |i|`.
const BLOCK_CALL =
    /^(?:loop|(?:.*\.)?when_\w+|.*\.(?:times|each|each_with_index|upto|downto|step|when))\s*(?:\(.*\))?\s*(\|[^|]*\|)?$/;
// The words that open, divide or close a part. A line with one of them has not forgotten its own.
const PART_WORD =
    /(?:^|[^\w.:@$])(?:if|unless|while|until|for|case|def|class|module|begin|do|end|else|elsif|when|in|rescue|ensure)(?![\w?!:])/;
const IF_CLAUSE = /^(?:else|elsif)\b/;
const COMPARISON = /[<>]|==|!=|&&|\|\||\?\s*(?:\(.*\))?$/;
const NOT_COMPARISON = /<<|>>|=>|->/g;
// The innermost arguments of a call, or an index: what is compared in them is not the condition.
const ARGUMENTS = /([\w?!])(?:\([^()]*\)|\[[^[\]]*\])/g;
const ASSIGNMENT = /^[\w@$.[\]]+\s*(?:[-+*/%|&]|\*\*|\|\||&&)?=(?![=~])/;
// A misspelled keyword before the condition (`untill x > 3`): `if` before it would not be right.
const WORD_BEFORE_VALUE = /^[A-Za-z]\w*\s+[\w@$"'(]/;

const indentOf = (text) => text.length - text.trimStart().length;

/**
 * Take the arguments of the calls away (`say(x > 3)` → `say`, `touching?("a")` → `touching?`).
 * @param {string} text - A line.
 * @returns {string} The line without them.
 */
const withoutArguments = (text) => {
    const shorter = text.replace(ARGUMENTS, '$1');
    return shorter === text ? text : withoutArguments(shorter);
};

const isCondition = (trimmed) =>
    COMPARISON.test(withoutArguments(trimmed).replace(NOT_COMPARISON, '')) &&
    !PART_WORD.test(trimmed) &&
    !ASSIGNMENT.test(trimmed) &&
    !WORD_BEFORE_VALUE.test(trimmed);

/**
 * The condition that the `end` at a line closes by the indent, or -1: the nearest line above at the
 * same indent, over the `else` and the `elsif` of the part, with deeper lines right under it.
 * @param {Array<string>} texts - The lines, with their strings and comments blanked.
 * @param {number} endIndex - The index of the line of the `end`.
 * @returns {number} The index of the line of the condition.
 */
const conditionIndexOf = (texts, endIndex) => {
    const indent = indentOf(texts[endIndex]);
    let hasBody = false;
    for (let i = endIndex - 1; i >= 0; i--) {
        const trimmed = texts[i].trim();
        if (trimmed === '') continue;
        const lineIndent = indentOf(texts[i]);
        if (lineIndent > indent) {
            hasBody = true;
        } else if (lineIndent === indent && IF_CLAUSE.test(trimmed)) {
            hasBody = false;
        } else {
            return lineIndent === indent && hasBody && isCondition(trimmed) ? i : -1;
        }
    }
    return -1;
};

/**
 * Find the line whose `do` or `if` is forgotten, when prism says that an `end` (or an `else`) is
 * extra. prism puts the error on the outermost `end`, which is right, and a child who deletes it
 * breaks the program more. Only what can be told from the line itself is found: a call that takes a
 * block, and a condition with a part under it.
 * @param {string} code - The Ruby code (that prism said has an extra `end` or `else`).
 * @param {number} lastLine - The line of the last extra `end` or `else` (from 1). What is forgotten
 *   below it is not why it is extra.
 * @returns {{line: number, column: number, keyword: string, example: string}|null} The line (from 1),
 *   the column where the keyword goes (from 0), the keyword and the line as it should be, or null.
 */
const findMissingOpener = (code, lastLine) => {
    const lines = code.split('\n');
    const texts = lines.map((line) => blankStringsAndComment(line).trimEnd());
    for (let i = 0; i < Math.min(lastLine, texts.length); i++) {
        const trimmed = texts[i].trim();
        const call = trimmed.match(BLOCK_CALL);
        if (!call || PART_WORD.test(trimmed)) continue;
        const written = lines[i].slice(indentOf(texts[i]), texts[i].length);
        const params = call[1] || '';
        const before = written.slice(0, written.length - params.length).trimEnd();
        return {
            line: i + 1,
            column: indentOf(texts[i]) + before.length,
            keyword: 'do',
            example: [before, 'do', params].join(' ').trimEnd(),
        };
    }
    for (let i = 0; i < texts.length; i++) {
        if (!/^end\b/.test(texts[i].trim())) continue;
        const index = conditionIndexOf(texts, i);
        if (index < 0 || index >= lastLine) continue;
        const column = indentOf(texts[index]);
        const written = lines[index].slice(column, texts[index].length);
        return { line: index + 1, column, keyword: 'if', example: `if ${written}` };
    }
    return null;
};

export { findMissingOpener };
