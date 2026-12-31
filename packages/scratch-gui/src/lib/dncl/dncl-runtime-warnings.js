// === Smalruby: This file is Smalruby-specific (runtime warnings of the Japanese mode) ===
//
// The VM reports a block that silently gives a wrong result (the runtime checks of
// scratch-vm/src/smalruby/runtime-checks/). These are the parts the GUI needs to tell
// it in the Japanese mode (Issue #2782, docs/dncl/README.md): the words of each check,
// the Japanese line of the block, and the key that puts the same warning on one row.
import { defineMessages } from 'react-intl';
import { rubyMarkersOf } from '../ruby-markers';
import { jaCodeOfLine } from './dncl-source-map';
import { rubyVariable } from './ja-notation-table';

const messages = defineMessages({
    indexOutOfRange: {
        id: 'gui.dnclRuntimeWarning.indexOutOfRange',
        defaultMessage:
            '{expression}: the index {index} is out of range. {kind, select, string {{name} has {length, plural, one {{length} character} other {{length} characters}},} other {{name} has {length, plural, one {{length} item} other {{length} items}},}} {empty, select, yes {so no index can be used.} other {so the index goes from {first} to {last}.}} {operation, select, read {It goes on with {kind, select, string {an empty character} other {an empty value}}.} other {It goes on without doing anything.}}',
        description: 'A warning in the console when the index of a string or an array is out of range (check C1)',
    },
    indexNotInteger: {
        id: 'gui.dnclRuntimeWarning.indexNotInteger',
        defaultMessage:
            '{expression}: the index {index} is {reason, select, notNumber {not a number. It is read as 0, and it goes on} other {not an integer. It goes on}} with the index {used}{reason, select, notNumber {} other {, rounded down}}.',
        description:
            'A warning in the console when the index of a string or an array is not an integer, such as 1.5 or "x" (check C2)',
    },
    listLimit: {
        id: 'gui.dnclRuntimeWarning.listLimit',
        defaultMessage:
            '{expression}: an array can have up to {limit} items. {name} already has {length, plural, one {{length} item} other {{length} items}}, so {result, select, add {it goes on without adding.} item {it goes on without inserting.} other {it inserts and removes the last item.}}',
        description:
            'A warning in the console when an item is added to or inserted into an array that already has the most items (check C8)',
    },
    divisionByZero: {
        id: 'gui.dnclRuntimeWarning.divisionByZero',
        defaultMessage:
            '{expression}: {operation, select, mod {the remainder of dividing by 0 cannot be found.} other {it cannot divide by 0.}} It goes on with {result} as the result.',
        description: 'A warning in the console when a program divides by 0 with /, ÷ or ％ (check C3)',
    },
    textInCalculation: {
        id: 'gui.dnclRuntimeWarning.textInCalculation',
        defaultMessage:
            '{expression}: {count, select, two {{first} and {second} are not numbers} other {{first} is not a number}}. It goes on, calculating with 0.',
        description:
            'A warning in the console when a calculation (+, -, *, /, ％) gets a text that is not a number, such as "abc" - 1 (check C4)',
    },
    textToInteger: {
        id: 'gui.dnclRuntimeWarning.textToInteger',
        defaultMessage:
            '{expression}: {source, select, input {the answer {value} cannot be read as an integer.} other {{value} is not a number.}} It goes on with 0.',
        description:
            'A warning in the console when a text that is not a number is made an integer, with 整数(x) or 【整数を入力】 (check C5)',
    },
    sqrtOfNegative: {
        id: 'gui.dnclRuntimeWarning.sqrtOfNegative',
        defaultMessage:
            '{expression}: the square root of the negative number {value} cannot be found. It goes on with {result}.',
        description: 'A warning in the console when a program takes the square root of a negative number (check C6)',
    },
    randomBelowOne: {
        id: 'gui.dnclRuntimeWarning.randomBelowOne',
        defaultMessage:
            '{expression}: the n of 乱数(n) must be 1 or more. As n is {n}, it goes on picking a random number from 0 to {to}.',
        description: 'A warning in the console when the n of 乱数(n) (a random number) is less than 1 (check C7)',
    },
    tableOutOfRange: {
        id: 'gui.dnclRuntimeWarning.tableOutOfRange',
        defaultMessage:
            '{expression}: it is out of the table. {state, select, notTable {{name} is not a table yet.} empty {{name} has no rows.} other {The rows of {name} go from {first} to {lastRow}, and the columns from {first} to {lastColumn}.}} {operation, select, read {It goes on with an empty value.} other {It goes on without doing anything.}}',
        description:
            'A warning in the console when the row or the column of a table (a 2-dimensional array) is out of range (check C9)',
    },
    aString: {
        id: 'gui.dnclRuntimeWarning.aString',
        defaultMessage: 'the string',
        description: 'The name of a string in a runtime warning when it has no name',
    },
});

/**
 * The words of each check of the table of the VM (`message` of a row of checks.js).
 * To add a check, add its words here and in the locales (`describe` builds the values).
 */
const DESCRIBERS = {};

/**
 * The Japanese name of a Scratch variable or list of the Japanese mode:
 * `_array_A_` and `_var_A_` are `A`.
 * @param {string} name - The Scratch name.
 * @returns {string} The Japanese name.
 */
const japaneseName = (name) => rubyVariable(`@${name}`) || name;

/**
 * The index as the program counts it. The VM index starts at 1; the program counts
 * from 0, or from 1 with the setting `# すべての配列の添字は 1 から始まる。` (D8, for
 * strings and arrays alike).
 * @param {*} vmIndex - The index the block got.
 * @param {number} indexBase - Where the indexes of the program start (0 or 1).
 * @returns {string} The index to show.
 */
const shownIndex = (vmIndex, indexBase) => {
    const text = String(vmIndex).trim();
    const number = Number(text);
    if (text === '' || !Number.isFinite(number)) {
        // A text that is not a number is shown in quotes as it is written (`A["x"]`, `A[""]`).
        return typeof vmIndex === 'string' ? `"${vmIndex}"` : String(vmIndex);
    }
    return String(number - 1 + indexBase);
};

/**
 * How the student wrote the string of a "letter of" block: the name of its variable, or the
 * text itself in quotes. Null when it is made by a calculation.
 * @param {?object} blocks - The blocks of the target.
 * @param {?string} blockId - The id of the "letter of" block.
 * @returns {?string} The string as written.
 */
const stringOfLetterBlock = (blocks, blockId) => {
    const block = blocks && blockId ? blocks.getBlock(blockId) : null;
    if (!block || block.opcode !== 'operator_letter_of') return null;
    const input = block.inputs && block.inputs.STRING;
    const source = input && input.block ? blocks.getBlock(input.block) : null;
    if (!source || !source.fields) return null;
    if (source.opcode === 'data_variable' && source.fields.VARIABLE) {
        return japaneseName(source.fields.VARIABLE.value);
    }
    if (source.opcode === 'text' && source.fields.TEXT) return `"${source.fields.TEXT.value}"`;
    return null;
};

DESCRIBERS.indexOutOfRange = (event, { indexBase, blocks }) => {
    const { kind, operation, index, length } = event.values;
    const isString = kind === 'string';
    const name = nameOfIndexed(event, blocks);
    // Insert can add one past the end.
    const count = operation === 'insert' ? length + 1 : length;
    const shown = shownIndex(index, indexBase);
    return {
        message: messages.indexOutOfRange,
        values: {
            kind: isString ? 'string' : 'list',
            operation: operation === 'read' ? 'read' : 'other',
            index: shown,
            length: String(length),
            empty: count > 0 ? 'no' : 'yes',
            first: String(indexBase),
            last: String(indexBase + count - 1),
        },
        name,
        index: shown,
    };
};

/**
 * The name of the string or the array of a warning about an index (C1, C2).
 * @param {object} event - The violation event.
 * @param {?object} blocks - The blocks of the target.
 * @returns {?string} The name, or null when it is not known.
 */
const nameOfIndexed = (event, blocks) => {
    if (event.values.kind === 'string') return stringOfLetterBlock(blocks, event.blockId);
    if (typeof event.values.name === 'string') return japaneseName(event.values.name);
    return null;
};

DESCRIBERS.indexNotInteger = (event, { indexBase, blocks }) => {
    const { index, used } = event.values;
    const text = String(index).trim();
    const isNumber = text !== '' && !Number.isNaN(Number(text));
    const shown = shownIndex(index, indexBase);
    return {
        message: messages.indexNotInteger,
        values: {
            reason: isNumber ? 'notInteger' : 'notNumber',
            index: shown,
            used: shownIndex(used, indexBase),
        },
        name: nameOfIndexed(event, blocks),
        index: shown,
    };
};

DESCRIBERS.listLimit = (event) => {
    const { operation, dropped, length, limit, name } = event.values;
    let result = 'add';
    if (operation === 'insert') result = dropped === 'item' ? 'item' : 'last';
    return {
        message: messages.listLimit,
        values: { result, length: String(length), limit: String(limit) },
        name: typeof name === 'string' ? japaneseName(name) : null,
        // The warning is about the whole array, so the expression has no index.
        index: null,
    };
};

/**
 * A value as it is written in a program: a text in quotes (`"abc"`), a number as it is.
 * A number written in a block or kept in a variable reaches the block as a text (`"7"`),
 * so a text the blocks read as a number is shown as the number (`7 / 0`, not `"7" / "0"`).
 * @param {*} value - The value a block got.
 * @returns {string} The value to show.
 */
const shownValue = (value) => {
    if (typeof value !== 'string') return String(value);
    const text = value.trim();
    return text === '' || Number.isNaN(Number(text)) ? `"${value}"` : text;
};

/** The operators of the calculation blocks, as the Japanese mode writes them. */
const OPERATORS = { add: '+', subtract: '-', multiply: '*', divide: '/', mod: '％' };

/**
 * The calculation of a warning, written with its values (`7 / 0`, `"abc" - 1`): the line
 * number tells where it is, and the values tell what went in.
 * @param {object} values - The values of the violation.
 * @param {string} values.operation - The calculation (`add`, `subtract`, `multiply`, `divide`, `mod`).
 * @param {*} values.left - The value on the left.
 * @param {*} values.right - The value on the right.
 * @returns {string} The calculation.
 */
const calculationText = ({ operation, left, right }) =>
    `${shownValue(left)} ${OPERATORS[operation] || operation} ${shownValue(right)}`;

DESCRIBERS.divisionByZero = (event) => ({
    message: messages.divisionByZero,
    values: { operation: event.values.operation === 'mod' ? 'mod' : 'divide', result: String(event.values.result) },
    expression: calculationText(event.values),
});

/** The marker the conversion puts on the "+ 1" of an index counted from 0 (`variable-hash-ops.js`). */
const ARRAY_INDEX_MARKER = '@ruby:array:index';

/**
 * The array or string whose index a block adds 1 to. With indexes from 0 (the default), the
 * conversion puts `index + 1` (a "+" block with the marker `@ruby:array:index` in a comment)
 * into the index of the block: a text index (`A["x"]`) reaches that "+" block, not the index.
 * A "+" of the student can have a comment of its own, so only the marker counts.
 * @param {?object} blocks - The blocks of the target.
 * @param {?object} comments - The comments of the target (by id).
 * @param {?string} blockId - The id of the "+" block.
 * @returns {?object} The block that takes the index, or null when it is not such a "+" block.
 */
const indexedByAddBlock = (blocks, comments, blockId) => {
    const block = blocks && blockId ? blocks.getBlock(blockId) : null;
    if (!block || block.opcode !== 'operator_add' || !block.comment || !block.parent) return null;
    const comment = comments ? comments[block.comment] : null;
    if (!comment || !rubyMarkersOf(comment.text).includes(ARRAY_INDEX_MARKER)) return null;
    const parent = blocks.getBlock(block.parent);
    const input = parent && parent.inputs && (parent.inputs.INDEX || parent.inputs.LETTER);
    if (!input || input.block !== blockId) return null;
    return parent;
};

DESCRIBERS.textInCalculation = (event, { indexBase, blocks, comments }) => {
    const { left, right, notNumber } = event.values;
    const indexed =
        indexBase === 0 && notNumber.includes('left') ? indexedByAddBlock(blocks, comments, event.blockId) : null;
    if (indexed) {
        // It is the index the student wrote, so tell it as an index that is not a number (C2).
        const indexEvent = {
            blockId: indexed.id,
            values: {
                kind: indexed.opcode === 'operator_letter_of' ? 'string' : 'list',
                index: left,
                used: 1,
                name: indexed.fields && indexed.fields.LIST ? indexed.fields.LIST.value : null,
            },
        };
        return { ...DESCRIBERS.indexNotInteger(indexEvent, { indexBase, blocks }), checkId: 'C2' };
    }
    const shown = notNumber.map((side) => shownValue(side === 'left' ? left : right));
    return {
        message: messages.textInCalculation,
        values: { count: shown.length === 2 ? 'two' : 'one', first: shown[0], second: shown[1] || '' },
        expression: calculationText(event.values),
    };
};

/** How the Japanese mode writes what makes an integer (C5). */
const TO_INTEGER_CALLS = { to_i: '整数', floor: '切り捨て' };

DESCRIBERS.textToInteger = (event) => {
    const { source, value, result } = event.values;
    const shown = shownValue(String(value));
    return {
        message: messages.textToInteger,
        values: { source: source === 'input' ? 'input' : 'call', value: shown, result: String(result) },
        expression: source === 'input' ? '【整数を入力】' : `${TO_INTEGER_CALLS[source] || '整数'}(${shown})`,
    };
};

DESCRIBERS.sqrtOfNegative = (event) => {
    const { value, result } = event.values;
    return {
        message: messages.sqrtOfNegative,
        values: { value: String(value), result: String(result) },
        expression: `平方根(${value})`,
    };
};

DESCRIBERS.randomBelowOne = (event) => {
    const { n, to } = event.values;
    return {
        message: messages.randomBelowOne,
        values: { n: String(n), to: String(to) },
        expression: `乱数(${n})`,
    };
};

DESCRIBERS.tableOutOfRange = (event, { indexBase }) => {
    const { operation, row, column, rows, columns } = event.values;
    const name = japaneseName(event.values.name);
    let state = 'table';
    if (columns === 0) state = 'notTable';
    else if (rows === 0) state = 'empty';
    return {
        message: messages.tableOutOfRange,
        values: {
            state,
            name,
            operation: operation === 'read' ? 'read' : 'other',
            first: String(indexBase),
            lastRow: String(indexBase + rows - 1),
            lastColumn: String(indexBase + columns - 1),
        },
        expression: `${name}[${shownIndex(row, indexBase)},${shownIndex(column, indexBase)}]`,
    };
};

/**
 * What a violation the VM reported means, ready to be put in words.
 * @param {object} event - The `SMALRUBY_RUNTIME_CHECK_VIOLATION` event of the VM.
 * @param {object} options - The options.
 * @param {number} options.indexBase - Where the indexes of the program start (0 or 1).
 * @param {?object} [options.blocks] - The blocks of the target (to read how a string is written).
 * @param {?object} [options.comments] - The comments of the target (to read the Ruby markers).
 * @returns {?object} The warning (`checkId`, `blockId`, the message and its values), or null
 *     when the check has no words in the GUI.
 */
const describeViolation = (event, { indexBase = 0, blocks = null, comments = null } = {}) => {
    const describe = event && DESCRIBERS[event.message];
    if (!describe || !event.values) return null;
    return {
        checkId: event.checkId,
        blockId: event.blockId || null,
        ...describe(event, { indexBase, blocks, comments }),
    };
};

/**
 * The words of a warning, without the mark and the line number the console adds.
 * @param {object} described - What `describeViolation` gives.
 * @param {object} intl - The intl object of react-intl.
 * @returns {string} The words.
 */
const runtimeWarningText = (described, intl) => {
    if (described.expression) {
        // A calculation: the warning tells it with its values, not with a name.
        return intl.formatMessage(described.message, { ...described.values, expression: described.expression });
    }
    const name = described.name || intl.formatMessage(messages.aString);
    return intl.formatMessage(described.message, {
        ...described.values,
        name,
        expression: described.index === null ? name : `${name}[${described.index}]`,
    });
};

/**
 * The key of a row of warnings: the same check on the same line is one row in a run (D3).
 * A warning whose line is not known is grouped by its block.
 * @param {object} warning - The warning.
 * @param {string} warning.checkId - The check id.
 * @param {?number} warning.line - The line of the editor.
 * @param {?string} [warning.blockId] - The block id.
 * @returns {string} The key.
 */
const runtimeWarningKey = ({ checkId, line, blockId }) =>
    line ? `${checkId}:line:${line}` : `${checkId}:block:${blockId}`;

/**
 * Find the Japanese line of a block: the Ruby line of the block (or of the nearest block
 * around it that has one), then its Japanese line by the source map.
 * @param {object} options - The options.
 * @param {function(string): ?number} options.rubyLineOfBlock - The Ruby line of a block, from
 *     the conversion the program was run with.
 * @param {?object} options.sourceMap - The `DnclSourceMap` of that Ruby (null when unknown).
 * @param {?object} options.blocks - The blocks of the target.
 * @returns {function(?string): ?number} Gives the 1-based Japanese line of a block, or null.
 */
const blockLineResolver =
    ({ rubyLineOfBlock, sourceMap, blocks }) =>
    (blockId) => {
        if (!sourceMap) return null;
        const seen = new Set();
        let id = blockId;
        while (id && !seen.has(id)) {
            seen.add(id);
            const rubyLine = rubyLineOfBlock(id);
            if (rubyLine) return sourceMap.rubyLineToDnclLine(rubyLine);
            const block = blocks ? blocks.getBlock(id) : null;
            id = block ? block.parent : null;
        }
        return null;
    };

/**
 * The line in the editor now of a line of the program as it was run. Running writes the
 * program again from the blocks, and that can move the lines: the line is found again by
 * its code, the nearest one with the same code.
 * @param {?number} line - The 1-based line in the program as it was run.
 * @param {Array<string>} runLines - The lines of the program as it was run.
 * @param {Array<string>} currentLines - The lines of the editor now.
 * @returns {?number} The 1-based line in the editor, or null when it is gone.
 */
const relocateLine = (line, runLines, currentLines) => {
    if (!line || line > runLines.length) return null;
    const code = jaCodeOfLine(runLines[line - 1]);
    const same = (n) => n >= 1 && n <= currentLines.length && jaCodeOfLine(currentLines[n - 1]) === code;
    for (let distance = 0; distance < currentLines.length; distance++) {
        if (same(line + distance)) return line + distance;
        if (same(line - distance)) return line - distance;
    }
    return null;
};

export {
    blockLineResolver,
    describeViolation,
    japaneseName,
    relocateLine,
    runtimeWarningKey,
    runtimeWarningText,
    shownIndex,
};
