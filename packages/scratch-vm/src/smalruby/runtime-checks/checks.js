// The table of runtime boundary checks for the Japanese mode (日本語モード).
//
// Each row is one check:
//   - id:       the check id (C1, C2, ...). The GUI groups warnings by it.
//   - message:  the id of the message template (the GUI holds ja / ja-Hira / en).
//   - opcodes:  the blocks to watch. Each opcode maps to a `facts` function that
//               reads what the judge needs *before* the block runs
//               (e.g. the list length before "delete" changes it).
//   - judge:    a pure function (facts, result) => violation details or null.
//
// To add a check, add a row here, its messages in the GUI and unit tests.

const Cast = require('../../util/cast');
const Scratch3DataBlocks = require('../../blocks/scratch3_data');

// The most items a Scratch list can have.
const LIST_ITEM_LIMIT = Scratch3DataBlocks.LIST_ITEM_LIMIT;

// The words a list block takes as an index besides numbers (Cast.toListIndex).
const SPECIAL_LIST_INDEXES = ['all', 'last', 'random', 'any'];

const lookupList = (args, util) => util.target.lookupOrCreateList(args.LIST.id, args.LIST.name);

const listFacts = (operation, lengthOffset) => (args, util) => {
    const list = lookupList(args, util);
    return {
        kind: 'list',
        operation,
        index: args.INDEX,
        length: list.value.length,
        lengthOffset,
        name: list.name,
    };
};

/**
 * C1: whether the index is outside the string or the list. Mirrors the checks in
 * `letterOf` (scratch3_operators.js) and `Cast.toListIndex` (scratch3_data.js),
 * so a violation is reported exactly when the block falls back to the empty value
 * or does nothing.
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details, or null when the index is in range.
 */
const judgeIndexOutOfRange = (facts) => {
    const { kind, operation, index, length, name } = facts;
    if (kind === 'string') {
        const position = Cast.toNumber(index) - 1;
        if (position >= 0 && position < length) return null;
    } else {
        // insert accepts one past the end (append). toListIndex picks a random item
        // for "random", but whether it is invalid depends only on the length.
        const acceptAll = operation === 'delete';
        if (Cast.toListIndex(index, length + facts.lengthOffset, acceptAll) !== Cast.LIST_INVALID) return null;
    }
    const violation = { kind, operation, index, length };
    if (typeof name !== 'undefined') violation.name = name;
    return violation;
};

/**
 * C2: whether the index is not an integer (`A[1.5]`, `A["x"]`). The blocks round it
 * down (`Cast.toListIndex`, and `charAt` in `letterOf`), and a text that is not a
 * number is read as 0. Whether the rounded index is in range is C1.
 * @param {object} facts - Facts read before the block runs (the same as C1).
 * @returns {?object} The violation details (`used` is the index the block used), or null.
 */
const judgeIndexNotInteger = (facts) => {
    const { kind, operation, index, name } = facts;
    if (kind === 'list' && SPECIAL_LIST_INDEXES.includes(index)) return null;
    const isBlankText = typeof index === 'string' && index.trim() === '';
    if (!isBlankText && Number.isInteger(Number(index))) return null;
    const violation = { kind, operation, index, used: Math.floor(Cast.toNumber(index)) };
    if (typeof name !== 'undefined') violation.name = name;
    return violation;
};

/**
 * C8: whether the list is already full (LIST_ITEM_LIMIT items). "add" then adds
 * nothing; "insert" removes the last item to make room, or adds nothing when the
 * index is past the limit. An index out of range is C1 (the block does nothing).
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details, or null when the item fits.
 */
const judgeListLimit = (facts) => {
    const { operation, index, length, name } = facts;
    if (length < LIST_ITEM_LIMIT) return null;
    if (operation === 'add') return { operation, length, limit: LIST_ITEM_LIMIT, name };
    const position = Cast.toListIndex(index, length + 1, false);
    if (position === Cast.LIST_INVALID) return null;
    return {
        operation,
        dropped: position > LIST_ITEM_LIMIT ? 'item' : 'last',
        index,
        length,
        limit: LIST_ITEM_LIMIT,
        name,
    };
};

const listSizeFacts = (operation) => (args, util) => {
    const list = lookupList(args, util);
    return { operation, index: args.INDEX, length: list.value.length, name: list.name };
};

// The blocks that take an index, and what C1 and C2 read from them.
const INDEX_FACTS = {
    operator_letter_of: (args) => ({
        kind: 'string',
        operation: 'read',
        index: args.LETTER,
        length: Cast.toString(args.STRING).length,
    }),
    data_itemoflist: listFacts('read', 0),
    data_replaceitemoflist: listFacts('replace', 0),
    data_deleteoflist: listFacts('delete', 0),
    data_insertatlist: listFacts('insert', 1),
};

const CHECKS = [
    { id: 'C1', message: 'indexOutOfRange', opcodes: INDEX_FACTS, judge: judgeIndexOutOfRange },
    { id: 'C2', message: 'indexNotInteger', opcodes: INDEX_FACTS, judge: judgeIndexNotInteger },
    {
        id: 'C8',
        message: 'listLimit',
        opcodes: {
            data_addtolist: listSizeFacts('add'),
            data_insertatlist: listSizeFacts('insert'),
        },
        judge: judgeListLimit,
    },
];

module.exports = {
    CHECKS,
    LIST_ITEM_LIMIT,
    judgeIndexNotInteger,
    judgeIndexOutOfRange,
    judgeListLimit,
};
