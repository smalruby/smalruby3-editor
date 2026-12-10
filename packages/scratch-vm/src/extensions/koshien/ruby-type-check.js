/**
 * Type checks that make the practice game stop the AI where the real game
 * stops it.
 *
 * The real game runs the Ruby that "try the AI" / "save the AI" make from the
 * blocks (scratch-gui's ruby-generator). Scratch converts text and numbers on
 * the fly, Ruby does not: `"x:" + koshien.player_x` raises a TypeError. These
 * checks tell, from the values Scratch has, what Ruby would do.
 *
 * The type of a value is the one the generated Ruby gives it:
 * - text that does not look like a number is a String;
 * - a number field of "+ - * /" is written as a number (math_number), and a
 *   variable set to text that looks like a number is written as a number
 *   (nosToCode), so text that looks like a number in a number slot is a number;
 * - in a text slot of "join", text that looks like a number is a String when
 *   it is typed in the field (quoted) but a number when it comes from such a
 *   variable. The value alone cannot tell them apart, so it is "unknown".
 * When a value can be either in Ruby, it is "unknown" and never stopped: the
 * practice game must not stop what the real game runs fine.
 *
 * null is nil in Ruby: the real game gives nil for a position not seen yet
 * (koshien.other_player / koshien.enemy and their x / y), and the practice
 * game gives null. nil has no + - * /, and no String or number takes nil, so
 * any join or arithmetic with nil stops (but nil.to_s is "").
 */

/**
 * The kinds of values the checks tell apart.
 * @type {{STRING: string, NUMBER: string, UNKNOWN: string}}
 */
const RubyKind = {
    STRING: 'string',
    NUMBER: 'number',
    UNKNOWN: 'unknown',
};

/**
 * Text that is written as 0 in a number field: blank, or only signs and dots
 * (a half-typed number such as "-" or ".").
 * @type {RegExp}
 */
const NUMBER_FIELD_ZERO = /^[\s+\-.]*$/;

/**
 * Tell the kind a value has in the generated Ruby.
 * @param {*} value - the value Scratch passes to the block.
 * @param {string} slot - 'text' (an input of "join") or 'number' (an input of "+ - * /").
 * @returns {string} - one of RubyKind.
 */
const rubyKindOf = (value, slot) => {
    if (typeof value === 'number') {
        return RubyKind.NUMBER;
    }
    if (typeof value !== 'string') {
        // true / false and nil (null: a position not seen yet) are left to
        // checks of their own.
        return RubyKind.UNKNOWN;
    }
    const looksLikeNumber = value.trim() !== '' && !isNaN(Number(value));
    if (slot === 'text') {
        // "3" typed in the field is "3", but a variable set to 3 is 3 in Ruby.
        return looksLikeNumber ? RubyKind.UNKNOWN : RubyKind.STRING;
    }
    if (NUMBER_FIELD_ZERO.test(value)) {
        // A blank number field is written 0, a blank variable "": either.
        return RubyKind.UNKNOWN;
    }
    return looksLikeNumber ? RubyKind.NUMBER : RubyKind.STRING;
};

/**
 * Show a value in a message the way Ruby writes it.
 * @param {*} value - the value.
 * @returns {string} - "x:" for text, 3 for a number.
 */
const show = (value) => (typeof value === 'string' ? JSON.stringify(value) : String(value));

/**
 * Describe a value with its kind, e.g. 文字（"x:"）/ 数（3）.
 * @param {*} value - the value.
 * @param {string} kind - its RubyKind.
 * @returns {string} - the description.
 */
const describe = (value, kind) => `${kind === RubyKind.STRING ? '文字' : '数'}（${show(value)}）`;

/**
 * Describe nil for a message.
 * @type {string}
 */
const NIL_DESCRIPTION = 'nil（まだ見ていない座標など、値の無いもの）';

/**
 * The advice for a stop caused by nil.
 * @type {string}
 */
const NIL_ADVICE = 'まだ見ていないかを確かめてから使ってください';

/**
 * Tell which error Ruby raises for `left op right` when one side is nil.
 * @param {string} op - '+', '-', '*' or '/'.
 * @param {*} left - the left value (the receiver).
 * @param {string} leftKind - the RubyKind of the left value.
 * @returns {?string} - 'NoMethodError' / 'TypeError', or null when it is
 *   either (Ruby stops anyway).
 */
const nilErrorOf = (op, left, leftKind) => {
    if (left === null || typeof left === 'boolean') {
        // nil, true and false have no + - * /.
        return 'NoMethodError';
    }
    if (leftKind === RubyKind.NUMBER) {
        // nil can't be coerced into Integer.
        return 'TypeError';
    }
    if (leftKind === RubyKind.STRING) {
        // String has + and * (no implicit conversion of nil), but no - or /.
        return op === '+' || op === '*' ? 'TypeError' : 'NoMethodError';
    }
    return null;
};

/**
 * Describe a value with its kind, nil included.
 * @param {*} value - the value.
 * @param {string} kind - its RubyKind.
 * @returns {string} - the description.
 */
const describeAny = (value, kind) => {
    if (value === null) {
        return NIL_DESCRIPTION;
    }
    if (kind === RubyKind.UNKNOWN) {
        return show(value);
    }
    return describe(value, kind);
};

/**
 * Tell how Ruby stops, for a message.
 * @param {?string} error - the error, or null when it is either.
 * @returns {string} - e.g. "TypeError で止まります".
 */
const stopsWith = (error) => (error ? `${error} で止まります` : 'エラーで止まります');

/**
 * Check "join (STRING1) (STRING2)", written `STRING1 + STRING2` in Ruby.
 * @param {object} args - the block's arguments.
 * @param {*} args.STRING1 - the left value.
 * @param {*} args.STRING2 - the right value.
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkJoin = (args) => {
    const left = args.STRING1;
    const right = args.STRING2;
    // `x.to_s` is made into "join (x) ()" with a marker the runtime cannot see:
    // never stop a join with a blank side.
    if (left === '' || right === '') {
        return null;
    }
    const lk = rubyKindOf(left, 'text');
    const rk = rubyKindOf(right, 'text');
    if (left === null || right === null) {
        // "3" and nil: "3" + nil and 3 + nil are both a TypeError.
        const error = nilErrorOf('+', left, lk === RubyKind.UNKNOWN ? RubyKind.NUMBER : lk);
        return (
            `つなぐ: ${describeAny(left, lk)}に${describeAny(right, rk)}はつなげません` +
            `（本番の Ruby では ${stopsWith(error)}）。${NIL_ADVICE}`
        );
    }
    const mixed =
        (lk === RubyKind.STRING && rk === RubyKind.NUMBER) || (lk === RubyKind.NUMBER && rk === RubyKind.STRING);
    if (mixed) {
        return (
            `つなぐ: ${describe(left, lk)}に${describe(right, rk)}はつなげません` +
            '（本番の Ruby では TypeError で止まります）。数は文字にしてからつないでください（Ruby では .to_s）'
        );
    }
    return null;
};

/**
 * The words for each arithmetic operator.
 * @type {object<string, {mark: string, verb: string}>}
 */
const ARITHMETIC = {
    '+': { mark: '＋', verb: '足せません' },
    '-': { mark: '−', verb: '引けません' },
    '*': { mark: '×', verb: 'かけられません' },
    '/': { mark: '÷', verb: '割れません' },
};

/**
 * Check "(NUM1) op (NUM2)", written `NUM1 op NUM2` in Ruby.
 *
 * In Ruby, text + text joins and text * number repeats the text, so they go
 * on; text - / anything has no such method (NoMethodError); a number with
 * text on the right cannot be computed (TypeError).
 * @param {string} op - '+', '-', '*' or '/'.
 * @param {object} args - the block's arguments.
 * @param {*} args.NUM1 - the left value.
 * @param {*} args.NUM2 - the right value.
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkArithmetic = (op, args) => {
    const left = args.NUM1;
    const right = args.NUM2;
    const lk = rubyKindOf(left, 'number');
    const rk = rubyKindOf(right, 'number');
    if (left === null || right === null) {
        const { mark, verb } = ARITHMETIC[op];
        const error = nilErrorOf(op, left, lk);
        return (
            `${mark}: ${describeAny(left, lk)}と${describeAny(right, rk)}は${verb}` +
            `（本番の Ruby では ${stopsWith(error)}）。${NIL_ADVICE}`
        );
    }
    if (lk === RubyKind.UNKNOWN || rk === RubyKind.UNKNOWN) {
        return null;
    }
    if (lk === RubyKind.NUMBER && rk === RubyKind.NUMBER) {
        return null;
    }
    const { mark, verb } = ARITHMETIC[op];
    const pair = `${describe(left, lk)}と${describe(right, rk)}`;
    let error = null;
    if (lk === RubyKind.STRING) {
        if (op === '-' || op === '/') {
            error = 'NoMethodError';
        } else if (op === '+' && rk === RubyKind.NUMBER) {
            error = 'TypeError';
        } else if (op === '*' && rk === RubyKind.STRING) {
            error = 'TypeError';
        }
    } else {
        // A number with text on the right.
        error = 'TypeError';
    }
    if (!error) {
        return null;
    }
    return `${mark}: ${pair}は${verb}（本番の Ruby では ${error} で止まります）。計算には数を使ってください`;
};

/**
 * The Scratch blocks checked while the practice game runs, with their checks.
 * @type {Array<{opcode: string, check: function(object): ?string}>}
 */
const CHECKED_OPERATORS = [
    { opcode: 'operator_join', check: checkJoin },
    { opcode: 'operator_add', check: (args) => checkArithmetic('+', args) },
    { opcode: 'operator_subtract', check: (args) => checkArithmetic('-', args) },
    { opcode: 'operator_multiply', check: (args) => checkArithmetic('*', args) },
    { opcode: 'operator_divide', check: (args) => checkArithmetic('/', args) },
];

module.exports = {
    RubyKind,
    rubyKindOf,
    checkJoin,
    checkArithmetic,
    CHECKED_OPERATORS,
};
