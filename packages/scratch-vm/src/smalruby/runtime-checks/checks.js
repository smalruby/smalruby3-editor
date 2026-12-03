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
// To add a check, add a row here, its messages in the GUI and unit tests. When an opcode
// it watches has a short cut (QUIET below), make the short cut say false for what it reports.

const Cast = require('../../util/cast');
const Scratch3DataBlocks = require('../../blocks/scratch3_data');
const SmalrubyConsoleBlocks = require('../../extensions/smalruby_console');
const { blockHasMarker } = require('./block-id');

// The most items a Scratch list can have.
const LIST_ITEM_LIMIT = Scratch3DataBlocks.LIST_ITEM_LIMIT;

// The words a list block takes as an index besides numbers (Cast.toListIndex).
const SPECIAL_LIST_INDEXES = ['all', 'last', 'random', 'any'];

// The marker the conversion puts on the block of `乱数(n)` (ruby-to-blocks-converter/operators-math.js).
const RAND_N_MARKER = '@ruby:rand:n';

// The marker the conversion puts on the floor block of `.to_i` (`整数(x)`; `切り捨て(x)` has none).
const TO_I_MARKER = '@ruby:method:to_i';

/**
 * Whether a value is a text that the blocks cannot read as a number (`Cast.toNumber`
 * then reads it as 0): `"abc"`, `"12abc"`, `""`, and full-width digits (`"１２"`).
 * A number, a true / false and a text of a number (`"12"`, `" 1.5 "`) are fine.
 * @param {*} value - The value a block got.
 * @returns {boolean} True when it is a text that is not a number.
 */
const isTextNotNumber = (value) => typeof value === 'string' && (value.trim() === '' || Number.isNaN(Number(value)));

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

/**
 * C3: whether a division or a remainder divides by 0 (`/`, `÷`, `％`). The blocks go on
 * with Infinity or NaN. A divisor that is a text read as 0 is told by C4 as well.
 * @param {object} facts - Facts read before the block runs.
 * @param {number} result - What the block gave.
 * @returns {?object} The violation details, or null when the divisor is not 0.
 */
const judgeDivisionByZero = (facts, result) => {
    const { operation, left, right } = facts;
    if (Cast.toNumber(right) !== 0) return null;
    return { operation, left, right, result: String(result) };
};

/**
 * C4: whether a calculation (`+`, `-`, `*`, `/`, `％`) got a text that is not a number
 * (`"abc" - 1`, an answer typed in). The blocks read it as 0.
 * @param {object} facts - Facts read before the block runs.
 * @param {number} result - What the block gave.
 * @returns {?object} The violation details (`notNumber`: which sides are not numbers), or null.
 */
const judgeTextInCalculation = (facts, result) => {
    const { operation, left, right } = facts;
    const notNumber = [];
    if (isTextNotNumber(left)) notNumber.push('left');
    if (isTextNotNumber(right)) notNumber.push('right');
    if (notNumber.length === 0) return null;
    return { operation, left, right, notNumber, result: String(result) };
};

/**
 * C5: whether a text that is not a number is made an integer (`整数("abc")`, and an
 * answer of `【整数を入力】` without digits at its start). The blocks give 0.
 * `.to_i` of Ruby reads the digits at the start (`"12abc".to_i` is 12), the block 0;
 * `【整数を入力】` reads them as Ruby does, so it is told only when there are none.
 * @param {object} facts - Facts read before (and for the input, after) the block runs.
 * @param {number} result - What the block gave.
 * @returns {?object} The violation details, or null.
 */
const judgeTextToInteger = (facts, result) => {
    const { source, value } = facts;
    if (source === 'input') {
        if (facts.hasDigits) return null;
        return { source, value: Cast.toString(value), result: String(result) };
    }
    if (!isTextNotNumber(value)) return null;
    return { source, value, result: String(result) };
};

/**
 * C6: whether the number of a square root is negative (`平方根(-4)`). The block gives NaN.
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details, or null.
 */
const judgeSqrtOfNegative = (facts) => {
    if (facts.operator !== 'sqrt') return null;
    const n = Cast.toNumber(facts.value);
    if (!(n < 0)) return null;
    return { value: n, result: 'NaN' };
};

/**
 * C7: whether the n of `乱数(n)` is less than 1. The block "pick random (0) to (n - 1)" then
 * picks from 0 down to n - 1 (`乱数(0)` gives -1 or 0), where Ruby's `rand(0)` is a decimal
 * from 0 to 1 and `rand(-5)` is 0 to 4. Only the blocks made from `乱数(n)` are told.
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details (`n`, and `to`: the end the block used), or null.
 */
const judgeRandomBelowOne = (facts) => {
    if (!facts.fromRandN) return null;
    const to = Cast.toNumber(facts.to);
    if (to + 1 >= 1) return null;
    // `乱数(0.3)` reaches the block as 0.3 - 1: tidy the error of the decimals (not 0.30000000000000004).
    const n = Number((to + 1).toPrecision(12));
    return { n, to };
};

const calculationFacts = (operation) => (args) => ({ operation, left: args.NUM1, right: args.NUM2 });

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

// The blocks of a calculation, and what C3 and C4 read from them.
const CALCULATION_FACTS = {
    operator_add: calculationFacts('add'),
    operator_subtract: calculationFacts('subtract'),
    operator_multiply: calculationFacts('multiply'),
    operator_divide: calculationFacts('divide'),
    operator_mod: calculationFacts('mod'),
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
    {
        id: 'C3',
        message: 'divisionByZero',
        opcodes: {
            operator_divide: CALCULATION_FACTS.operator_divide,
            operator_mod: CALCULATION_FACTS.operator_mod,
        },
        judge: judgeDivisionByZero,
    },
    { id: 'C4', message: 'textInCalculation', opcodes: CALCULATION_FACTS, judge: judgeTextInCalculation },
    {
        id: 'C5',
        message: 'textToInteger',
        opcodes: {
            // `.to_i` (`整数(x)`) and `切り捨て(x)` are the floor block; the marker tells them apart.
            operator_mathop: (args, util) => {
                if (Cast.toString(args.OPERATOR).toLowerCase() !== 'floor') return { source: 'none' };
                if (!isTextNotNumber(args.NUM)) return { source: 'floor', value: args.NUM };
                return { source: blockHasMarker(args, util, TO_I_MARKER) ? 'to_i' : 'floor', value: args.NUM };
            },
            smalrubyConsole_inputInteger: {
                before: () => ({ source: 'input' }),
                // The answer is known only after it is typed in.
                after: (result, runtime) => {
                    const answer = runtime._primitives.sensing_answer;
                    const value = typeof answer === 'function' ? Cast.toString(answer()) : '';
                    return { value, hasDigits: SmalrubyConsoleBlocks.hasInteger(value) };
                },
            },
        },
        judge: (facts, result) => (facts.source === 'none' ? null : judgeTextToInteger(facts, result)),
    },
    {
        id: 'C6',
        message: 'sqrtOfNegative',
        opcodes: {
            operator_mathop: (args) => ({ operator: Cast.toString(args.OPERATOR).toLowerCase(), value: args.NUM }),
        },
        judge: judgeSqrtOfNegative,
    },
    {
        id: 'C7',
        message: 'randomBelowOne',
        opcodes: {
            // Look for the marker only when the block picks below 0 from 0, which is rare.
            operator_random: (args, util) => {
                const suspicious = Cast.toNumber(args.FROM) === 0 && Cast.toNumber(args.TO) < 0;
                return { to: args.TO, fromRandN: suspicious && blockHasMarker(args, util, RAND_N_MARKER) };
            },
        },
        judge: judgeRandomBelowOne,
    },
];

// The short cuts (違反が無いときの近道). Most blocks of a running game get values that no
// check can report (`v + 1`, `A[i]` in range), so reading the facts and judging them is
// wasted work: an opcode here maps to a function that tells, cheaply and without making
// objects, that none of the checks on it can find a violation with these arguments. When
// it says false, the block takes the long way (facts and judge). It must never say true
// for arguments a check would report (test/unit/smalruby_runtime_checks.js tries them).

/**
 * The integer an index reads as, or NaN when the index is not an integer
 * (a decimal, a text that is not a number, a blank text, a special word, true / false).
 * @param {*} index - The index a block got.
 * @returns {number} The integer, or NaN.
 */
const integerIndex = (index) => {
    let n = NaN;
    if (typeof index === 'number') n = index;
    else if (typeof index === 'string' && index.trim() !== '') n = Number(index);
    return Number.isInteger(n) ? n : NaN;
};

const quietCalculation = (args) => !isTextNotNumber(args.NUM1) && !isTextNotNumber(args.NUM2);
const quietDivision = (args) => quietCalculation(args) && Cast.toNumber(args.NUM2) !== 0;

// `lengthOffset` is 1 for insert (it accepts one past the end), which also has to fit (C8).
const quietListIndex =
    (lengthOffset, limit = Infinity) =>
    (args, util) => {
        const length = lookupList(args, util).value.length;
        const n = integerIndex(args.INDEX);
        return length < limit && n >= 1 && n <= length + lengthOffset;
    };

const QUIET = {
    operator_add: quietCalculation,
    operator_subtract: quietCalculation,
    operator_multiply: quietCalculation,
    operator_divide: quietDivision,
    operator_mod: quietDivision,
    operator_mathop: (args) => {
        const operator = Cast.toString(args.OPERATOR).toLowerCase();
        if (operator === 'floor') return !isTextNotNumber(args.NUM);
        if (operator === 'sqrt') return !(Cast.toNumber(args.NUM) < 0);
        return true;
    },
    operator_random: (args) => !(Cast.toNumber(args.FROM) === 0 && Cast.toNumber(args.TO) < 0),
    operator_letter_of: (args) => {
        const n = integerIndex(args.LETTER);
        return n >= 1 && n <= Cast.toString(args.STRING).length;
    },
    data_itemoflist: quietListIndex(0),
    data_replaceitemoflist: quietListIndex(0),
    data_deleteoflist: quietListIndex(0),
    data_insertatlist: quietListIndex(1, LIST_ITEM_LIMIT),
    data_addtolist: (args, util) => lookupList(args, util).value.length < LIST_ITEM_LIMIT,
};

module.exports = {
    CHECKS,
    LIST_ITEM_LIMIT,
    QUIET,
    isTextNotNumber,
    judgeDivisionByZero,
    judgeIndexNotInteger,
    judgeIndexOutOfRange,
    judgeListLimit,
    judgeRandomBelowOne,
    judgeSqrtOfNegative,
    judgeTextInCalculation,
    judgeTextToInteger,
};
