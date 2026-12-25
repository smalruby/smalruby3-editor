// === Smalruby: This file is Smalruby-specific (check that the Japanese can become blocks) ===
//
// Japanese that ja-notation reads makes Ruby, but the Ruby may still have no
// blocks (`a, b = b, a`, `"a" + 1`, a change of an argument of a function).
// The Code tab finds it when it makes the blocks; the Japanese tab checks the
// same while the student writes and before it gives the program to the Ruby
// tab, so the error is told on the Japanese line and in Japanese words
// (Issue #2547).
import { argumentCopyName } from '../argument-copy-name';
import { jaCodeOfLine } from './dncl-source-map';
import { dnclToRuby } from './dncl-to-ruby';
import { codeOfLine, stringEndAt } from './dncl-trailing-comment';
import { rubyVariable } from './ja-notation-table';
import { isNameChar, isWholeWordAt, NAME_PATTERN } from './paren-utils';

/**
 * The id of the error for a string literal and a number literal joined with
 * `+` (`"残り" + 3`). The Ruby of it is an error (Ruby does not join a String
 * and an Integer), so it has no blocks; a variable (`"残り" + a`) becomes the
 * join block. The editor shows the error in the language of the UI by this id.
 */
const STRING_PLUS_NUMBER_ERROR_ID = 'stringPlusNumber';

const PLUS = new Set(['+', '＋']);
const NUMBER_RE = /^[0-9０-９]+(?:[.．][0-9０-９]+)?/;

/**
 * The index after the spaces from `i`.
 * @param {string} code - The code.
 * @param {number} i - The index.
 * @returns {number} The index of the next character that is not a space.
 */
const skipSpaces = (code, i) => {
    let j = i;
    while (j < code.length && /\s/.test(code[j])) j++;
    return j;
};

/**
 * The first string literal and number literal a Japanese line joins with `+`
 * (`"a" + 1`, `1 + "a"`, `「残り」 ＋ 3`). A number in a name (`a1`) is not taken.
 * @param {string} line - A line of the Japanese.
 * @returns {?{string: string, number: string, numberFirst: boolean}} The string (with its
 *   quotes) and the number as written, and whether the number comes first; null when the line
 *   has no such `+`.
 */
const findStringPlusNumber = (line) => {
    const code = codeOfLine(line);
    let i = 0;
    // The number just before (only spaces and a `+` after it), or null.
    let lastNumber = null;
    while (i < code.length) {
        const end = stringEndAt(code, i);
        if (end !== -1) {
            const string = code.substring(i, end);
            // A number, then `+`, then this string.
            if (lastNumber) {
                const plus = skipSpaces(code, lastNumber.end);
                if (PLUS.has(code[plus]) && skipSpaces(code, plus + 1) === i) {
                    return { string, number: lastNumber.text, numberFirst: true };
                }
            }
            // This string, then `+`, then a number.
            const plus = skipSpaces(code, end);
            if (PLUS.has(code[plus])) {
                const start = skipSpaces(code, plus + 1);
                const number = code.substring(start).match(NUMBER_RE);
                if (number && !isNameChar(code[start + number[0].length] || '')) {
                    return { string, number: number[0], numberFirst: false };
                }
            }
            lastNumber = null;
            i = end;
            continue;
        }
        const number = !isNameChar(code[i - 1] || '') && code.substring(i).match(NUMBER_RE);
        if (number && !isNameChar(code[i + number[0].length] || '')) {
            lastNumber = { text: number[0], end: i + number[0].length };
            i = lastNumber.end;
            continue;
        }
        if (!/\s/.test(code[i]) && !PLUS.has(code[i])) lastNumber = null;
        i++;
    }
    return null;
};

/**
 * Whether a Japanese line joins a string literal and a number literal with `+`.
 * @param {string} line - A line of the Japanese.
 * @returns {boolean} True when the line has such a `+`.
 */
const joinsStringAndNumber = (line) => findStringPlusNumber(line) !== null;

/**
 * How to write the `+` of a string and a number of a line, in the words of the line
 * (`"a" + 1` → `"a" + 文字列(1)` and `"a1"`), so the example of the error is the
 * expression the student wrote (B21 of #1731).
 * @param {string} line - A line of the Japanese.
 * @returns {?{number: string, fixed: string, inline: string}} The number, the expression with
 *   the number made a string, and the string with the number in it; null when there is no such `+`.
 */
const stringPlusNumberExample = (line) => {
    const found = findStringPlusNumber(line);
    if (!found) return null;
    const { string, number, numberFirst } = found;
    const open = string[0];
    const close = string[string.length - 1];
    const inner = string.substring(1, string.length - 1);
    return numberFirst
        ? { number, fixed: `文字列(${number}) + ${string}`, inline: `${open}${number}${inner}${close}` }
        : { number, fixed: `${string} + 文字列(${number})`, inline: `${open}${inner}${number}${close}` };
};

/**
 * The id of the error for several variables assigned at once (`a, b = b, a`). ja-notation
 * reads it, but the converter has no block for it and would tell it in the words of the
 * blocks; the Japanese tab tells to assign one by one instead (B21 of #1731).
 */
const MULTIPLE_ASSIGNMENT_ERROR_ID = 'multipleAssignment';

// A variable or an element of an array (`a`, `A[i + 1]`).
const TARGET_PATTERN = `${NAME_PATTERN}(?:\\[[^\\]]*\\])?`;
const MULTIPLE_ASSIGNMENT_RE = new RegExp(
    `^(${TARGET_PATTERN}(?:\\s*,\\s*${TARGET_PATTERN})+)\\s*(←|=(?!=))\\s*(.+)$`,
    'u',
);

/**
 * The parts of an expression between the separators that are not in brackets or strings.
 * @param {string} code - The expression.
 * @param {string} separators - The characters that separate the parts.
 * @returns {Array<string>} The trimmed parts.
 */
const splitTopLevel = (code, separators) => {
    const parts = [];
    let depth = 0;
    let start = 0;
    let i = 0;
    while (i < code.length) {
        const end = stringEndAt(code, i);
        if (end !== -1) {
            i = end;
            continue;
        }
        const ch = code[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth--;
        else if (separators.includes(ch) && depth === 0) {
            parts.push(code.substring(start, i).trim());
            start = i + 1;
        }
        i++;
    }
    parts.push(code.substring(start).trim());
    return parts;
};

const splitTopLevelCommas = (code) => splitTopLevel(code, ',，');

const NAME_AT_START_RE = new RegExp(`^${NAME_PATTERN}`, 'u');

/**
 * Whether an expression uses a name (as a whole word, not in a string).
 * @param {string} code - The expression.
 * @param {string} name - The name.
 * @returns {boolean} True when the expression uses the name.
 */
const usesName = (code, name) => {
    let i = 0;
    while (i < code.length) {
        const end = stringEndAt(code, i);
        if (end !== -1) {
            i = end;
            continue;
        }
        if (isWholeWordAt(code, i, name)) return true;
        i++;
    }
    return false;
};

/**
 * Whether assigning the values one by one does the same as assigning them at once: no value
 * (and no index of a variable) uses a variable assigned before it (`a, b = b, a + b` does not).
 * @param {Array<string>} names - The variables or elements of arrays.
 * @param {Array<string>} values - The values, one for each.
 * @returns {boolean} True when they can be assigned one by one in the same order.
 */
const assignsSameOneByOne = (names, values) => {
    const bases = names.map((name) => name.match(NAME_AT_START_RE)[0]);
    return names.every((name, i) => {
        const before = bases.slice(0, i);
        const index = name.substring(bases[i].length);
        return before.every((base) => !usesName(values[i], base) && !usesName(index, base));
    });
};

/**
 * How to write the assignment of several variables at once of a line one by one
 * (`a, b = 1, 2` → `a = 1、b = 2`; the swap `a, b = b, a` → `t = a、a = b、b = t`, also of the
 * elements of an array). The variable of the swap is one the program does not use, so
 * following the example does not change another variable.
 * @param {string} line - A line of the Japanese.
 * @param {string} [program] - The whole Japanese, where the variable of the swap is looked for.
 * @returns {?{example: ?string}} The example (null when the values do not match the
 *   variables one to one, or when assigning them one by one in the same order would use a
 *   variable already changed, like `a, b = b, a + b`, or when the program uses every variable
 *   the swap could take), or null when the line does not assign several variables at once.
 */
const multipleAssignmentExample = (line, program = line) => {
    const match = jaCodeOfLine(line).match(MULTIPLE_ASSIGNMENT_RE);
    if (!match) return null;
    const names = splitTopLevelCommas(match[1]);
    const op = match[2];
    const values = splitTopLevelCommas(match[3]);
    if (names.length === 2 && values.length === 2 && values[0] === names[1] && values[1] === names[0]) {
        const [a, b] = names;
        const temp = ['t', 'tmp', '一時'].find((name) => !names.includes(name) && !usesName(program, name));
        if (!temp) return { example: null };
        return { example: `${temp} ${op} ${a}、${a} ${op} ${b}、${b} ${op} ${temp}` };
    }
    if (values.length !== names.length || !assignsSameOneByOne(names, values)) return { example: null };
    return { example: names.map((name, i) => `${name} ${op} ${values[i]}`).join('、') };
};

/**
 * The id of the error for `乱数(n)` with a number n that is not an integer of 1 or more
 * (`乱数(0)`, `乱数(-5)`, `乱数(0.5)`). The converter tells it in the words of Ruby (`rand(0)`, "write
 * rand") for the Ruby tab (issue #4105); the Japanese tab tells it with `乱数` instead.
 */
const RANDOM_LITERAL_ERROR_ID = 'randomLiteral';

/**
 * The first `乱数(n)` on a line whose n is a number literal that is not an integer of 1 or more,
 * as the converter does not make a block of it (`operators-math.js`). Strings are skipped.
 * @param {string} line - A line of the Japanese.
 * @returns {?{n: string, decimal: boolean}} The n as written, and whether Ruby would give a decimal
 *     for it (its integer part is 0, so `乱数()` is what picks a decimal), or null.
 */
const randomLiteralOf = (line) => {
    const code = line.replace(/"(?:[^"\\]|\\.)*"/g, '""');
    for (const [, n] of code.matchAll(/乱数\(\s*([+-]?\d+(?:\.\d+)?)\s*\)/g)) {
        const value = Number(n);
        if (!n.includes('.') && value >= 1) continue;
        return { n, decimal: Math.trunc(Math.abs(value)) === 0 };
    }
    return null;
};

const HALF_WIDTH_SIGNS = { '＋': '+', '＝': '=', '（': '(', '）': ')', '［': '[', '］': ']', '，': ',' };

/**
 * The code with the full-width signs, letters and digits outside the strings made half-width, as
 * ja-notation reads them.
 * @param {string} code - The code.
 * @returns {string} The code.
 */
const withHalfWidth = (code) => {
    let result = '';
    let i = 0;
    while (i < code.length) {
        const end = stringEndAt(code, i);
        if (end === -1) {
            result += /[０-９Ａ-Ｚａ-ｚ]/.test(code[i])
                ? String.fromCharCode(code.charCodeAt(i) - 0xfee0)
                : HALF_WIDTH_SIGNS[code[i]] || code[i];
            i++;
        } else {
            result += code.substring(i, end);
            i = end;
        }
    }
    return result;
};

/**
 * The id of the error for an array added to an array with `+=` (`Data += [3]`). The converter
 * tells it in the words of Ruby (the `@_array_Data_.push(3)` of the Ruby tab, issue #4107); the
 * Japanese tab tells to add the elements with `を追加する` instead.
 */
const LIST_PLUS_ASSIGN_ERROR_ID = 'listPlusAssign';

const LIST_PLUS_ASSIGN_RE = new RegExp(`^(${NAME_PATTERN})\\s*\\+=\\s*(\\[.*\\])$`, 'u');

/**
 * The elements of an array literal, or null when the code is not one array literal
 * (`[1] + [2]` is two).
 * @param {string} code - The code, `[` first and `]` last.
 * @returns {?Array<string>} The trimmed elements (none for `[]`).
 */
const arrayLiteralElements = (code) => {
    let depth = 0;
    let i = 0;
    while (i < code.length) {
        const end = stringEndAt(code, i);
        if (end !== -1) {
            i = end;
            continue;
        }
        const ch = code[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') {
            depth--;
            if (depth === 0 && i !== code.length - 1) return null;
        }
        i++;
    }
    return splitTopLevelCommas(code.substring(1, code.length - 1)).filter(Boolean);
};

/**
 * The first element in some elements that can be added to an array. An array is not one (an array has
 * no array in it), so the element is looked for in it: `[3]` → `3` (issue #4907).
 * @param {?Array<string>} elements - The elements.
 * @returns {?string} The element, or null when there is none (`[]`, `[1] + [2]`).
 */
const firstValueOf = (elements) => {
    for (const element of elements || []) {
        const inner = /^[([]/.test(element) ? arrayLiteralElements(element) : null;
        const isArray = element.startsWith('[') || Boolean(inner && inner[0] && inner[0].startsWith('['));
        const value = isArray ? firstValueOf(inner) : element;
        if (value) return value;
    }
    return null;
};

/**
 * How to add the first element of an array added to an array with `+=` on a line
 * (`Data += [3, 4]` → `Data に 3 を追加する`), as the converter does not make a block of it.
 * `Data += []` and `Data += [[]]` are left to the words of the converter, as the converter does.
 * @param {string} line - A line of the Japanese.
 * @returns {?{example: string}} The example, or null when the line does not add an array with
 *     elements to an array with `+=`.
 */
const listPlusAssignExample = (line) => {
    const match = withHalfWidth(jaCodeOfLine(line)).match(LIST_PLUS_ASSIGN_RE);
    if (!match) return null;
    const value = firstValueOf(arrayLiteralElements(match[2]));
    return value && { example: `${match[1]} に ${value} を追加する` };
};

/**
 * The ids of the errors of one name used as an array and as a variable (issue #4705). The converter
 * tells it in the words of Ruby, with the name of the Ruby (`@_array_A_`); the Japanese tab tells how to
 * add an element (`A = A + [3]` → `A に 3 を追加する`) when the line adds to the array, and that one name
 * cannot be both (`A = 3`) otherwise.
 */
const ARRAY_ADD_ERROR_ID = 'arrayAdd';
const VARIABLE_AND_ARRAY_ERROR_ID = 'variableAndArray';

/**
 * The id of the error for a change of a parameter of a function. The words are those of the converter,
 * with the name as the student wrote it (`A`, not the `_A` of the Ruby), and a variable to `copy` it to.
 */
const ARGUMENT_CHANGE_ERROR_ID = 'argumentChange';

/**
 * The id of the error for a whole array in a calculation or a comparison (`整数(A)`, `A == [1]`). The
 * converter tells it with an example in Ruby (`@_array_A_[0].to_i`, issue #4909).
 */
const WHOLE_ARRAY_ERROR_ID = 'wholeArray';

/**
 * The id of the error for a change of an element with `+=` (`A[i] += 5`). The converter tells it with an
 * example in Ruby (`@_array_A_[@i - 1] = ...`, issue #4922).
 */
const ELEMENT_CALCULATE_ERROR_ID = 'elementCalculate';

const ELEMENT_CALCULATE_RE = new RegExp(`^(${NAME_PATTERN}\\[.+\\])\\s*([-+*/%])=\\s*(.+)$`, 'u');

/**
 * How to write a change of an element of an array with `+=` without it (`A[i] += 5` → `A[i] = A[i] + 5`).
 * @param {string} line - A line of the Japanese.
 * @returns {string} The example. It is a common one when the line is written another way.
 */
const elementCalculateExample = (line) => {
    // A line may have more statements (`i = 2, A[i] += 3`)
    const match = splitTopLevelCommas(withHalfWidth(jaCodeOfLine(line)))
        .map((statement) => statement.match(ELEMENT_CALCULATE_RE))
        .find(Boolean);
    if (!match) return 'A[i] = A[i] + 1';
    const [, element, operator, value] = match;
    const isCalculation = splitTopLevel(value, '+-*/%×÷').length > 1;
    return `${element} = ${element} ${operator} ${isCalculation ? `(${value})` : value}`;
};

/**
 * The Japanese name of a variable, an array or a parameter of the Ruby: `@_array_A_` and `_A` are `A`
 * (a parameter in capitals gets a `_` in the Ruby: parameter-name.js of ja-notation).
 * @param {string} name - The Ruby name.
 * @returns {string} The Japanese name.
 */
const japaneseNameOf = (name) => rubyVariable(name) || name.replace(/^_(?=[A-Z])/, '');

const ASSIGNMENT_RE = new RegExp(`^(${NAME_PATTERN})\\s*(←|\\+=|=(?!=))\\s*(.+)$`, 'u');

/**
 * How to add to an array what a line adds to it with `+` or `+=`, as the converter does not make a
 * block of it: `A = A + 3` and `A = A + [3, 4]` → `A に 3 を追加する`, `A = A + B` with an array B →
 * `A に B[i] を追加する` (the elements are added one by one; `i` does not depend on whether the index
 * starts with 0 or 1). A chain with an array in it (`A = A + 3 + [4]`) is told with its first term.
 * @param {string} line - A line of the Japanese.
 * @param {string} name - The Japanese name of the array.
 * @param {Array<string>} arrayNames - The Japanese names of the arrays of the program.
 * @returns {?{example: string, addsArray: boolean}} The example, and whether the line adds an array;
 *     null when the line does not add to the array, or adds an array with no element to show (`[]`).
 */
const arrayAddExample = (line, name, arrayNames) => {
    const match = withHalfWidth(jaCodeOfLine(line)).match(ASSIGNMENT_RE);
    if (!match || match[1] !== name) return null;
    const terms = splitTopLevel(match[3], '+');
    if (match[2] !== '+=' && terms.shift() !== name) return null;
    if (terms.length === 0 || terms.includes('')) return null;
    const example = (value) => `${name} に ${value} を追加する`;
    if (!terms.some((term) => term.startsWith('[') || arrayNames.includes(term))) {
        return { example: example(terms.join(' + ')), addsArray: false };
    }
    const [first] = terms;
    if (arrayNames.includes(first)) return { example: example(`${first}[i]`), addsArray: true };
    if (first.startsWith('[')) {
        const value = firstValueOf(arrayLiteralElements(first));
        return value && { example: example(value), addsArray: true };
    }
    return { example: example(first), addsArray: true };
};

/**
 * Give an error of the converter with a `detail` the id and the values of the words the Japanese tab
 * tells it in (`ARRAY_ADD_ERROR_ID`, `VARIABLE_AND_ARRAY_ERROR_ID`, `ARGUMENT_CHANGE_ERROR_ID`,
 * `WHOLE_ARRAY_ERROR_ID`, `ELEMENT_CALCULATE_ERROR_ID`).
 * @param {object} err - The error, with the `detail` on the Japanese lines.
 * @param {string} line - The Japanese line of the error.
 * @param {string} program - The whole Japanese, where the variable to copy a parameter to is looked for.
 * @returns {object} The error.
 */
const withDetailId = (err, line, program) => {
    if (err.detail.kind === 'wholeArray') return { ...err, id: WHOLE_ARRAY_ERROR_ID };
    if (err.detail.kind === 'elementCalculate') {
        return { ...err, id: ELEMENT_CALCULATE_ERROR_ID, example: elementCalculateExample(line) };
    }
    const { kind, listNames, parameters, list, listLine, variableLine } = err.detail;
    const name = japaneseNameOf(err.detail.name);
    // A parameter `x` hides the `x` outside of the function (the Ruby has two names: `x` and `@x`).
    const hidden = parameters.map(japaneseNameOf);
    const arrayNames = listNames
        .filter((rubyName) => parameters.includes(rubyName) || !hidden.includes(japaneseNameOf(rubyName)))
        .map(japaneseNameOf);
    const add = arrayAddExample(line, name, arrayNames);
    if (kind === 'argumentChange') {
        if (list && add) return { ...err, id: ARRAY_ADD_ERROR_ID, name, example: add.example };
        // Looked for in the whole program: a variable is the same one in and out of the functions.
        const code = withHalfWidth(program);
        const copy = argumentCopyName((candidate) => usesName(code, candidate));
        return { ...err, id: ARGUMENT_CHANGE_ERROR_ID, name, copy };
    }
    // `a = a + 1` before the first use of the name as an array may be a counter: do not tell to add to it.
    if (add && (add.addsArray || listLine < variableLine)) {
        return { ...err, id: ARRAY_ADD_ERROR_ID, name, example: add.example };
    }
    return { ...err, id: VARIABLE_AND_ARRAY_ERROR_ID, name, arrayLine: listLine, variableLine };
};

/**
 * Give the id `stringPlusNumber` to the errors on a line that joins a string
 * literal and a number literal with `+`, and the `example` of how to write it
 * (`stringPlusNumberExample`), so the editor says how to write it.
 * Both the check while writing and the conversion of the Code tab use it, so
 * they say the same words.
 * @param {Array<object>} errors - Errors with `row` from 0 on the Japanese lines.
 * @param {Array<string>} lines - The lines of the Japanese.
 * @returns {Array<object>} The errors, with the id on such lines.
 */
const withStringPlusNumberIds = (errors, lines) =>
    errors.map((err) => {
        const example = stringPlusNumberExample(lines[err.row] || '');
        return example ? { ...err, id: STRING_PLUS_NUMBER_ERROR_ID, example } : err;
    });

/**
 * Give the errors of a line the id of the words the Japanese tab tells them in: a `+` of a
 * string and a number literal (`stringPlusNumber`) and several variables assigned at once
 * (`multipleAssignment`), with the `example` of how to write it, `乱数(n)` with a number n that
 * is not an integer of 1 or more (`randomLiteral`, with `random` of `randomLiteralOf`) and an array
 * added to an array with `+=` (`listPlusAssign`, with the `example` of `を追加する`). An error with a
 * `detail` of the converter gets the id of `withDetailId`. The other errors keep the words of the
 * converter.
 * @param {Array<object>} errors - Errors with `row` from 0 on the Japanese lines.
 * @param {Array<string>} lines - The lines of the Japanese.
 * @returns {Array<object>} The errors, with the ids on such lines.
 */
const withJapaneseErrorIds = (errors, lines) =>
    withStringPlusNumberIds(errors, lines).map((err) => {
        if (err.id) return err;
        const line = lines[err.row] || '';
        const found = multipleAssignmentExample(line, lines.join('\n'));
        if (found) return { ...err, id: MULTIPLE_ASSIGNMENT_ERROR_ID, example: found.example };
        const random = randomLiteralOf(line);
        if (random) return { ...err, id: RANDOM_LITERAL_ERROR_ID, random };
        // `を追加する` has no block for a parameter that does not get an array: tell to copy it (withDetailId).
        const isValueParameter = err.detail && err.detail.kind === 'argumentChange' && !err.detail.list;
        const listPlus = !isValueParameter && listPlusAssignExample(line);
        if (listPlus) return { ...err, id: LIST_PLUS_ASSIGN_ERROR_ID, example: listPlus.example };
        return err.detail ? withDetailId(err, line, lines.join('\n')) : err;
    });

/**
 * The errors of the blocks of the Japanese, on its lines.
 *
 * The Japanese is made into Ruby and the Ruby is converted by `convert` (a dry
 * run: the blocks are not applied). The errors of the converter are moved to
 * the Japanese lines and quote the Japanese (`DnclSourceMap#rubyErrorsToDncl`).
 * The errors the Japanese tab tells in its own words get their ids
 * (`withJapaneseErrorIds`), so the editor says how to write them.
 * @param {string} dncl - The Japanese.
 * @param {function(string): Promise<{result: boolean, errors: Array<object>}>} convert -
 *   Convert the Ruby to blocks without applying them.
 * @returns {Promise<?Array<object>>} The errors (`row` / `column` from 0 on the Japanese
 *   lines, `text`, and `id` for the ones the editor translates), `[]` when the Japanese
 *   becomes blocks, or null when it makes no Ruby (its errors are told by `dnclToRuby`).
 */
const japaneseBlockErrors = async (dncl, convert) => {
    const { ruby, sourceMap } = dnclToRuby(dncl);
    if (ruby === null) return null;
    const { result, errors } = await convert(ruby);
    if (result) return [];
    return withJapaneseErrorIds(sourceMap.rubyErrorsToDncl(errors), dncl.split('\n'));
};

export {
    ARGUMENT_CHANGE_ERROR_ID,
    ARRAY_ADD_ERROR_ID,
    japaneseBlockErrors,
    joinsStringAndNumber,
    LIST_PLUS_ASSIGN_ERROR_ID,
    listPlusAssignExample,
    MULTIPLE_ASSIGNMENT_ERROR_ID,
    multipleAssignmentExample,
    RANDOM_LITERAL_ERROR_ID,
    randomLiteralOf,
    STRING_PLUS_NUMBER_ERROR_ID,
    stringPlusNumberExample,
    VARIABLE_AND_ARRAY_ERROR_ID,
    ELEMENT_CALCULATE_ERROR_ID,
    WHOLE_ARRAY_ERROR_ID,
    withJapaneseErrorIds,
    withStringPlusNumberIds,
};
