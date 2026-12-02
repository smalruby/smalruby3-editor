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

const CHECKS = [
    {
        id: 'C1',
        message: 'indexOutOfRange',
        opcodes: {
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
        },
        judge: judgeIndexOutOfRange,
    },
];

module.exports = {
    CHECKS,
    judgeIndexOutOfRange,
};
