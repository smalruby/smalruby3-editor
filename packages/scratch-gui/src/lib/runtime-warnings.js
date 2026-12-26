// === Smalruby: This file is Smalruby-specific (runtime warnings shared by the Japanese and Ruby modes) ===
//
// The VM reports a block that silently gives a wrong result (the runtime checks of
// scratch-vm/src/smalruby/runtime-checks/). The Japanese mode (dncl/dncl-runtime-warnings.js)
// and the Ruby mode (ruby-runtime-warnings.js) put it in their own words; these are the parts
// they share: how an index and a value are shown, the index the student wrote, and the key
// that puts the same warning on one row.
import { rubyMarkersOf } from './ruby-markers';

/**
 * A text in quotes, as it is (the Japanese mode). The Ruby mode passes the quote of the Ruby
 * generator instead, which escapes a quote and a backslash as Ruby does (`"say \"hi\""`).
 * @param {string} text - The text.
 * @returns {string} The text in quotes.
 */
const plainQuote = (text) => `"${text}"`;

/**
 * The index as the program counts it. The VM index starts at 1; the program counts
 * from 0, or (only in the Japanese mode) from 1.
 * @param {*} vmIndex - The index the block got.
 * @param {number} indexBase - Where the indexes of the program start (0 or 1).
 * @param {function(string): string} [quote] - How to put a text in quotes.
 * @returns {string} The index to show.
 */
const shownIndex = (vmIndex, indexBase, quote = plainQuote) => {
    const text = String(vmIndex).trim();
    const number = Number(text);
    if (text === '' || !Number.isFinite(number)) {
        // A text that is not a number is shown in quotes as it is written (`A["x"]`, `A[""]`).
        return typeof vmIndex === 'string' ? quote(vmIndex) : String(vmIndex);
    }
    return String(number - 1 + indexBase);
};

/**
 * A value as it is written in a program: a text in quotes (`"abc"`), a number as it is.
 * A number written in a block or kept in a variable reaches the block as a text (`"7"`),
 * so a text the blocks read as a number is shown as the number (`7 / 0`, not `"7" / "0"`).
 * @param {*} value - The value a block got.
 * @param {function(string): string} [quote] - How to put a text in quotes.
 * @returns {string} The value to show.
 */
const shownValue = (value, quote = plainQuote) => {
    if (typeof value !== 'string') return String(value);
    const text = value.trim();
    return text === '' || Number.isNaN(Number(text)) ? quote(value) : text;
};

/**
 * The end "pick random (0) to (n - 1)" used for `rand(n)` / `乱数(n)` (check C7), as it is shown:
 * the block reaches it by n - 1, so the error of the decimals is tidied (`乱数(0.7)` shows -0.3,
 * not -0.30000000000000004), as the check tidies n.
 * @param {*} to - The end the block used.
 * @returns {string} The end to show.
 */
const shownRandomEnd = (to) => {
    const number = Number(to);
    return Number.isFinite(number) ? String(Number(number.toPrecision(12))) : String(to);
};

/**
 * What "pick random (0) to (to)" gives when the n of `rand(n)` / `乱数(n)` is not an integer of 1
 * or more (check C7), to tell the result instead of "a random number from 0 to -1", which is hard
 * to read (Issue #4048): `pair` for -1 or 0, `integer` for an integer from `to` to 0, `decimal` when
 * `to` is a decimal below 0 (the block then picks a decimal), `upper` for a decimal from 0 to `to`
 * (n is a decimal of 1 or more, `rand(1.5)`, Issue #4131).
 * @param {*} to - The end the block used.
 * @returns {string} `pair`, `integer`, `decimal` or `upper`.
 */
const randomRangeOf = (to) => {
    const number = Number(to);
    if (number === -1) return 'pair';
    if (Number.isInteger(number)) return 'integer';
    return number > 0 ? 'upper' : 'decimal';
};

/** The marker the conversion puts on the "+ 1" of an index counted from 0 (`variable-hash-ops.js`). */
const ARRAY_INDEX_MARKER = '@ruby:array:index';

/**
 * The array or string whose index a block adds 1 to. With indexes from 0, the conversion
 * puts `index + 1` (a "+" block with the marker `@ruby:array:index` in a comment) into the
 * index of the block: a text index (`A["x"]`) reaches that "+" block, not the index.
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

/**
 * The event of C2 (an index that is not a number) for the index a "+ 1" block got: the student
 * wrote the index, so a text in it is told as an index, not as a calculation (C4).
 * @param {object} indexed - The block that takes the index (`indexedByAddBlock`).
 * @param {*} index - The index the student wrote.
 * @returns {object} The event to describe as C2.
 */
const indexEventOf = (indexed, index) => ({
    blockId: indexed.id,
    values: {
        kind: indexed.opcode === 'operator_letter_of' ? 'string' : 'list',
        index,
        used: 1,
        name: indexed.fields && indexed.fields.LIST ? indexed.fields.LIST.value : null,
        listId: indexed.fields && indexed.fields.LIST ? indexed.fields.LIST.id : null,
    },
});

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

export {
    ARRAY_INDEX_MARKER,
    indexEventOf,
    indexedByAddBlock,
    randomRangeOf,
    runtimeWarningKey,
    shownIndex,
    shownRandomEnd,
    shownValue,
};
