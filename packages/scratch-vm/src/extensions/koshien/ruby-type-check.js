const translations = require('./translations.json');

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
 * - in a slot of "<" ">", text that looks like a number is a number (the
 *   generator writes it with nosToCode, a field and a variable alike).
 * When a value can be either in Ruby, it is "unknown" and never stopped: the
 * practice game must not stop what the real game runs fine.
 *
 * An item past the end of a list is "" in Scratch but nil in Ruby. The value
 * alone cannot tell it from an empty item, so the caller passes the names of
 * the inputs that got such an item ("nils", see isNilListItem).
 *
 * null is nil in Ruby: the real game gives nil for a position not seen yet
 * (koshien.other_player / koshien.enemy and their x / y), and the practice
 * game gives null. nil has no + - * /, and no String or number takes nil, so
 * any join, arithmetic, "<" ">" or "change by" with nil stops (but nil.to_s
 * is "").
 *
 * A cell of the map holding an item is its letter ("a"), a String: it stops
 * in a calculation or a comparison with a number. The caller passes the names
 * of the inputs that got such a value straight from the map ("mapItems"), so
 * the message can say that it is an item of the map. An item letter whose
 * source is not known (through a variable) is told as a map value only maybe.
 *
 * Each message ends with how to fix it in the mode the run was started from
 * (EditorMode: the blocks, the Ruby tab or the Japanese tab). The blocks are
 * the main way to make the AI, so a message without a mode is for the blocks.
 */

/**
 * The modes a run can be started from.
 * @type {{BLOCKS: string, RUBY: string, JAPANESE: string}}
 */
const EditorMode = {
    BLOCKS: 'blocks',
    RUBY: 'ruby',
    JAPANESE: 'japanese',
};

/**
 * Make any value one of EditorMode (the blocks when it is not known).
 * @param {*} mode - the mode.
 * @returns {string} - one of EditorMode.
 */
const editorModeOf = (mode) => (mode === EditorMode.RUBY || mode === EditorMode.JAPANESE ? mode : EditorMode.BLOCKS);

/**
 * How to fix each kind of stop, in each mode.
 *
 * In the blocks, "(x:) と ((x) と ())" is still `"x:" + (x + "")` in Ruby and
 * stops: a number cannot be made text with the blocks alone, so the advice
 * for the blocks is to use the number without joining it.
 * @type {object<string, object<string, string>>}
 */
const ADVICE = {
    join: {
        blocks: '「（ ）と（ ）」のブロックでは数を文字にできないので、数は文字とつながずに、そのまま使ってください',
        ruby: '数は .to_s で文字にしてからつないでください（例: "x:" + koshien.player_x.to_s）',
        japanese: '数は 文字列( ) で文字にしてからつないでください（例: "x:" + 文字列(x)）',
    },
    arithmetic: {
        blocks: '「＋」「−」「×」「÷」のブロックには、数だけを入れてください（文字の入った変数は使えません）',
        ruby: '計算には数を使ってください（数に見える文字を数にするには .to_i）',
        japanese: '計算には数を使ってください（数に見える文字を数にするには 整数( )）',
    },
    compare: {
        blocks: '「＜」「＞」のブロックでは、数は数と、文字は文字と比べてください（文字と同じかは「＝」のブロックで確かめます）',
        ruby: '数は数と、文字は文字と比べてください（数に見える文字を数にするには .to_i。文字と同じかは == で確かめます）',
        japanese:
            '数は数と、文字は文字と比べてください（数に見える文字を数にするには 整数( )。文字と同じかは == で確かめます）',
    },
    nilItem: {
        blocks: '「（リスト）の長さ」のブロックで項目の数を確かめてから、項目を取り出してください',
        ruby: '.length で項目の数を確かめてから、項目を取り出してください（例: @list[i] は i < @list.length のときだけ使う）',
        japanese:
            '要素数( ) で項目の数を確かめてから、項目を取り出してください（例: リスト[i] は i < 要素数(リスト) のときだけ使う）',
    },
    mapItem: {
        blocks: 'アイテムかどうかを「（ ）＝（ ）」のブロックで先に確かめ（例: （座標 (2:5) のマップ情報）＝（a））、アイテムでないときだけ数として使ってください',
        ruby: 'アイテムかどうかを == で先に確かめ、アイテムでないときだけ数として使ってください（例: if koshien.map("2:5") == "a"）',
        japanese:
            'アイテムかどうかを == で先に確かめ、アイテムでないときだけ数として使ってください（例: もし マップ情報("2:5") == "a" ならば）',
    },
    nil: {
        blocks: 'まだ見ていない座標には値がありません。相手や妨害キャラクターを見つけたあとで使ってください',
        ruby: 'nil かを確かめてから使ってください（例: if koshien.other_player != nil）',
        japanese: '不定 かを確かめてから使ってください（例: もし 相手の座標() != 不定 ならば）',
    },
};

/**
 * The advice for a kind of stop in a mode.
 * @param {string} key - a key of ADVICE.
 * @param {*} mode - the mode the run was started from.
 * @returns {string} - the advice.
 */
const adviceFor = (key, mode) => ADVICE[key][editorModeOf(mode)];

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
 * No input holds nil.
 * @type {Set<string>}
 */
const NO_NILS = new Set();

/**
 * The marker the conversion puts on each "join" made from a string interpolation
 * (`"#{x}:#{y}"`). The generated Ruby is the interpolation again, and `#{ }` makes text
 * of any value, so Ruby never stops there.
 * @type {string}
 */
const INTERPOLATION_MARKER = '@ruby:interpolation';

/**
 * The marker the conversion puts on "join (x) ()" made from `x.to_s`.
 * @type {string}
 */
const TO_S_MARKER = '@ruby:method:to_s';

/**
 * Make each nil input "", as `"#{nil}"` and `nil.to_s` do in Ruby (Scratch makes
 * the text "null").
 * @param {object} args - the block's arguments.
 * @returns {object} - a copy: the runtime reuses args in the next run of the block.
 */
const nilsToText = (args) =>
    Object.fromEntries(Object.entries(args).map(([key, value]) => [key, value === null ? '' : value]));

/**
 * Tell the kind a value has in the generated Ruby.
 * @param {*} value - the value Scratch passes to the block.
 * @param {string} slot - 'text' (an input of "join"), 'number' (an input of
 *   "+ - * /") or 'compare' (an input of "<" ">").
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
    if (slot === 'compare') {
        // A blank value is left alone (an empty item, a variable not set).
        if (value.trim() === '') {
            return RubyKind.UNKNOWN;
        }
        return looksLikeNumber ? RubyKind.NUMBER : RubyKind.STRING;
    }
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
 * @param {string} [kind] - its RubyKind: text that is a number in Ruby ("1" in
 *   a number slot) is shown as a number, without quotes.
 * @returns {string} - "x:" for text, 3 for a number.
 */
const show = (value, kind) => {
    if (typeof value !== 'string') {
        return String(value);
    }
    return kind === RubyKind.NUMBER ? value.trim() : JSON.stringify(value);
};

/**
 * Describe a value with its kind, e.g. 文字（"x:"）/ 数（3）.
 * @param {*} value - the value.
 * @param {string} kind - its RubyKind.
 * @returns {string} - the description.
 */
const describe = (value, kind) => `${kind === RubyKind.STRING ? '文字' : '数'}（${show(value, kind)}）`;

/**
 * How an item past the end of a list is called in the messages. The Japanese
 * mode calls nil 不定 (docs/dncl/koshien.md), so the students of the Japanese
 * tab never see the word nil (#4069).
 * @param {*} mode - the mode the run was started from (EditorMode).
 * @returns {string} - the words.
 */
const nilItemOf = (mode) =>
    editorModeOf(mode) === EditorMode.JAPANESE
        ? 'リストの範囲の外の項目（不定）'
        : 'リストの範囲の外の項目（Ruby では nil）';

/**
 * Tell whether "item (index) of [list]" is nil in the generated Ruby, where it
 * is `list[index - 1]`.
 *
 * Only an index past the end, or any index of an empty list, is sure to be nil.
 * An index of 0 or less is an item in Ruby (`list[0]`, or `list[-1]` for an
 * expression), and "last" / "random" are left alone.
 * @param {*} index - the INDEX of the block.
 * @param {number} length - the length of the list.
 * @returns {boolean} - true when Ruby gives nil.
 */
const isNilListItem = (index, length) => {
    if (typeof index !== 'number' && typeof index !== 'string') {
        return false;
    }
    if (typeof index === 'string' && index.trim() === '') {
        return false;
    }
    const n = Number(index);
    if (isNaN(n)) {
        return false;
    }
    if (length === 0) {
        return true;
    }
    return Math.floor(n) > length;
};

/**
 * The letters of the items in a cell of the map: a-e (points) and A-D (minus
 * points, D also a bomb).
 * @type {RegExp}
 */
const ITEM_LETTER = /^[a-eA-D]$/;

/**
 * Tell whether a value is the letter of an item, as a cell of the map gives it.
 * @param {*} value - the value.
 * @returns {boolean} - true for "a" to "e" and "A" to "D".
 */
const isItemLetter = (value) => typeof value === 'string' && ITEM_LETTER.test(value);

/**
 * What a message says about a map value that is an item, by whether it is
 * sure to come from the map.
 * @type {{sure: string, maybe: string}}
 */
const MAP_ITEM_NOTE = {
    sure: 'マップの値がアイテムのときは、数として使えません',
    maybe: 'マップの値なら、アイテムのときは数として使えません',
};

/**
 * Describe the two sides of a calculation or a comparison that stops, and
 * tell how sure it is that the text in it is an item of the map.
 * @param {Array<{key: string, value: *, kind: string}>} sides - the left and
 *   the right side, with the names of their inputs and their RubyKind.
 * @param {Set<string>} mapItems - the inputs holding an item straight from the map.
 * @returns {{pair: string, mapItem: ?string}} - e.g. pair: 文字（"x:"）と数（3）;
 *   mapItem: 'sure' / 'maybe', or null when no side is an item letter.
 */
const describePair = (sides, mapItems) => {
    let mapItem = null;
    const words = sides.map(({ key, value, kind }) => {
        if (kind !== RubyKind.STRING || !isItemLetter(value)) {
            return describe(value, kind);
        }
        if (mapItems.has(key)) {
            mapItem = 'sure';
            return `マップの値のアイテム（${show(value, kind)}）`;
        }
        mapItem = mapItem || 'maybe';
        return describe(value, kind);
    });
    return { pair: `${words[0]}と${words[1]}`, mapItem };
};

/**
 * The advice for a calculation or a comparison that stops: for an item of the
 * map, how to tell an item first; otherwise the advice of its kind.
 * @param {?string} mapItem - 'sure' / 'maybe' / null (see describePair).
 * @param {string} key - the key of ADVICE otherwise.
 * @param {string} mode - the mode the run was started from.
 * @returns {string} - the advice.
 */
const adviceForPair = (mapItem, key, mode) =>
    mapItem ? `${MAP_ITEM_NOTE[mapItem]}。${adviceFor('mapItem', mode)}` : adviceFor(key, mode);

/**
 * The word for nil in a mode: 不定 in the Japanese mode, nil otherwise.
 * @param {*} mode - the mode the run was started from (EditorMode).
 * @returns {string} - the word.
 */
const nilWordOf = (mode) => (editorModeOf(mode) === EditorMode.JAPANESE ? '不定' : 'nil');

/**
 * Describe nil for a message.
 * @param {*} mode - the mode the run was started from (EditorMode).
 * @returns {string} - e.g. nil（まだ見ていない座標など、値の無いもの）.
 */
const nilDescriptionOf = (mode) => `${nilWordOf(mode)}（まだ見ていない座標など、値の無いもの）`;

/**
 * Write a position for a refusal line of the practice game (moving, looking
 * around, placing an item), which goes on instead of stopping. A position
 * not seen yet (null), an item past the end of a list and an empty value
 * are named, so students can tell what was refused; any other value is shown
 * as it is (#4036, #4069).
 * @param {*} position - the "x:y" position, null when not seen yet.
 * @param {object} [how] - how the position was given.
 * @param {boolean} [how.nilItem] - true when it is an item past the end of a list.
 * @param {*} [how.mode] - the mode the run was started from (EditorMode).
 * @param {function(string): string} [t] - gives the words of a journal key in the
 *   language setting (Japanese by default).
 * @returns {string} - the text to show between the parentheses.
 */
const describePosition = (
    position,
    { nilItem = false, mode = EditorMode.BLOCKS } = {},
    t = (key) => translations.ja[`koshien.journal.${key}`],
) => {
    const futei = editorModeOf(mode) === EditorMode.JAPANESE;
    if (nilItem) {
        return t(futei ? 'positionNilItemFutei' : 'positionNilItem');
    }
    if (position === null) {
        return t(futei ? 'positionNotSeenFutei' : 'positionNotSeen');
    }
    if (typeof position === 'undefined' || String(position).trim() === '') {
        return t('positionEmpty');
    }
    return `${position}`;
};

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
 * @param {*} mode - the mode the run was started from (EditorMode).
 * @returns {string} - the description.
 */
const describeAny = (value, kind, mode) => {
    if (value === null) {
        return nilDescriptionOf(mode);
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
 * @param {Set<string>} [nils] - the inputs holding an item past the end of a list.
 * @param {string} [mode] - the mode the run was started from (EditorMode).
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkJoin = (args, nils = NO_NILS, mode = EditorMode.BLOCKS) => {
    const left = args.STRING1;
    const right = args.STRING2;
    // `x.to_s` is made into "join (x) ()", which Ruby runs fine, and a student builds
    // the same blocks without a marker: never stop a join with a blank side.
    if (left === '' || right === '') {
        const leftNil = nils.has('STRING1');
        const rightNil = nils.has('STRING2');
        // nil.to_s is "": only nil joined to something else stops.
        if ((leftNil && right !== '') || (rightNil && left !== '')) {
            const error = leftNil ? 'NoMethodError' : 'TypeError';
            return `つなぐ: ${nilItemOf(mode)}はつなげません（本番の Ruby では ${error} で止まります）。${adviceFor(
                'nilItem',
                mode,
            )}`;
        }
        return null;
    }
    const lk = rubyKindOf(left, 'text');
    const rk = rubyKindOf(right, 'text');
    if (left === null || right === null) {
        // "3" and nil: "3" + nil and 3 + nil are both a TypeError.
        const error = nilErrorOf('+', left, lk === RubyKind.UNKNOWN ? RubyKind.NUMBER : lk);
        return (
            `つなぐ: ${describeAny(left, lk, mode)}に${describeAny(right, rk, mode)}はつなげません` +
            `（本番の Ruby では ${stopsWith(error)}）。${adviceFor('nil', mode)}`
        );
    }
    const mixed =
        (lk === RubyKind.STRING && rk === RubyKind.NUMBER) || (lk === RubyKind.NUMBER && rk === RubyKind.STRING);
    if (mixed) {
        return (
            `つなぐ: ${describe(left, lk)}に${describe(right, rk)}はつなげません` +
            `（本番の Ruby では TypeError で止まります）。${adviceFor('join', mode)}`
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
 * @param {Set<string>} [nils] - the inputs holding an item past the end of a list.
 * @param {string} [mode] - the mode the run was started from (EditorMode).
 * @param {Set<string>} [mapItems] - the inputs holding an item straight from the map.
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkArithmetic = (op, args, nils = NO_NILS, mode = EditorMode.BLOCKS, mapItems = NO_NILS) => {
    const left = args.NUM1;
    const right = args.NUM2;
    const lk = rubyKindOf(left, 'number');
    if (nils.has('NUM1') || nils.has('NUM2')) {
        // nil has no "+ - * /" (NoMethodError); a number or text cannot take
        // nil (TypeError), but text has no "-" "/" at all (NoMethodError).
        let error = 'TypeError';
        if (nils.has('NUM1') || (lk === RubyKind.STRING && (op === '-' || op === '/'))) {
            error = 'NoMethodError';
        } else if (lk === RubyKind.UNKNOWN && (op === '-' || op === '/')) {
            error = 'TypeError か NoMethodError';
        }
        return `${ARITHMETIC[op].mark}: ${nilItemOf(mode)}は計算に使えません（本番の Ruby では ${error} で止まります）。${adviceFor(
            'nilItem',
            mode,
        )}`;
    }
    const rk = rubyKindOf(right, 'number');
    if (left === null || right === null) {
        const { mark, verb } = ARITHMETIC[op];
        const error = nilErrorOf(op, left, lk);
        return (
            `${mark}: ${describeAny(left, lk, mode)}と${describeAny(right, rk, mode)}は${verb}` +
            `（本番の Ruby では ${stopsWith(error)}）。${adviceFor('nil', mode)}`
        );
    }
    if (lk === RubyKind.UNKNOWN || rk === RubyKind.UNKNOWN) {
        return null;
    }
    if (lk === RubyKind.NUMBER && rk === RubyKind.NUMBER) {
        return null;
    }
    const { mark, verb } = ARITHMETIC[op];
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
    const { pair, mapItem } = describePair(
        [
            { key: 'NUM1', value: left, kind: lk },
            { key: 'NUM2', value: right, kind: rk },
        ],
        mapItems,
    );
    return `${mark}: ${pair}は${verb}（本番の Ruby では ${error} で止まります）。${adviceForPair(
        mapItem,
        'arithmetic',
        mode,
    )}`;
};

/**
 * The marks of the comparison operators.
 * @type {object<string, string>}
 */
const COMPARISON = {
    '<': '＜',
    '>': '＞',
};

/**
 * Check "(OPERAND1) op (OPERAND2)" for "<" and ">", written the same in Ruby
 * (also as `<=` `>=`, which fail the same way).
 *
 * In Ruby, a String and a number cannot be compared (ArgumentError), and nil
 * has no "<" ">" (NoMethodError) nor can be compared to (ArgumentError).
 * "=" is not checked: `"a" == 5` is false in Ruby, not an error.
 * @param {string} op - '<' or '>'.
 * @param {object} args - the block's arguments.
 * @param {*} args.OPERAND1 - the left value.
 * @param {*} args.OPERAND2 - the right value.
 * @param {Set<string>} [nils] - the inputs holding an item past the end of a list.
 * @param {string} [mode] - the mode the run was started from (EditorMode).
 * @param {Set<string>} [mapItems] - the inputs holding an item straight from the map.
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkCompare = (op, args, nils = NO_NILS, mode = EditorMode.BLOCKS, mapItems = NO_NILS) => {
    const mark = COMPARISON[op];
    if (nils.has('OPERAND1') || nils.has('OPERAND2')) {
        const error = nils.has('OPERAND1') ? 'NoMethodError' : 'ArgumentError';
        return `${mark}: ${nilItemOf(mode)}は比べられません（本番の Ruby では ${error} で止まります）。${adviceFor('nilItem', mode)}`;
    }
    const left = args.OPERAND1;
    const right = args.OPERAND2;
    const lk = rubyKindOf(left, 'compare');
    const rk = rubyKindOf(right, 'compare');
    if (left === null || right === null) {
        // `nil < 3`: nil has no "<" (true / false neither); `3 < nil`: comparison
        // of Integer with nil failed (a String, too).
        const error = left === null || typeof left === 'boolean' ? 'NoMethodError' : 'ArgumentError';
        return (
            `${mark}: ${describeAny(left, lk, mode)}と${describeAny(right, rk, mode)}は比べられません` +
            `（本番の Ruby では ${error} で止まります）。${adviceFor('nil', mode)}`
        );
    }
    const mixed =
        (lk === RubyKind.STRING && rk === RubyKind.NUMBER) || (lk === RubyKind.NUMBER && rk === RubyKind.STRING);
    if (!mixed) {
        return null;
    }
    const { pair, mapItem } = describePair(
        [
            { key: 'OPERAND1', value: left, kind: lk },
            { key: 'OPERAND2', value: right, kind: rk },
        ],
        mapItems,
    );
    return (
        `${mark}: ${pair}は比べられません` +
        `（本番の Ruby では ArgumentError で止まります）。${adviceForPair(mapItem, 'compare', mode)}`
    );
};

/**
 * Check "change [variable] by (VALUE)", written `variable += VALUE` in Ruby.
 *
 * Only nil is checked here: nil has no "+" (NoMethodError), and a number or
 * text cannot take nil (TypeError). Scratch counts nil as 0 and goes on.
 * @param {*} current - the value the variable holds (null for nil).
 * @param {object} args - the block's arguments.
 * @param {*} args.VALUE - the value to add.
 * @param {{name: string}} args.VARIABLE - the variable.
 * @param {Set<string>} [nils] - the inputs holding an item past the end of a list.
 * @param {string} [mode] - the mode the run was started from (EditorMode).
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkChangeVariable = (current, args, nils = NO_NILS, mode = EditorMode.BLOCKS) => {
    const name = args.VARIABLE && args.VARIABLE.name;
    const where = `ずつ変える: 変数「${name}」`;
    if (current === null) {
        return (
            `${where}の値の${nilDescriptionOf(mode)}には足せません` +
            `（本番の Ruby では NoMethodError で止まります）。${adviceFor('nil', mode)}`
        );
    }
    const nilItem = nils.has('VALUE');
    if (args.VALUE !== null && !nilItem) {
        return null;
    }
    const error = typeof current === 'boolean' ? 'NoMethodError' : 'TypeError';
    const what = nilItem ? nilItemOf(mode) : nilDescriptionOf(mode);
    return (
        `${where}に${what}は足せません` +
        `（本番の Ruby では ${error} で止まります）。${adviceFor(nilItem ? 'nilItem' : 'nil', mode)}`
    );
};

/**
 * The value a variable of "change [variable] by" holds now.
 * @param {object} args - the block's arguments.
 * @param {object} util - the block utility.
 * @returns {*} - the value, or undefined when the variable cannot be found.
 */
const variableValueOf = (args, util) => {
    const target = util && util.target;
    if (!target || !args.VARIABLE || typeof target.lookupOrCreateVariable !== 'function') {
        return undefined;
    }
    return target.lookupOrCreateVariable(args.VARIABLE.id, args.VARIABLE.name).value;
};

/**
 * The inputs of the koshien blocks where the real game stops on nil, with
 * what the block calls the input and the error of the real game.
 *
 * `calc_route(dst: nil)` raises a NoMethodError, `map(nil)`,
 * `map_from(nil, map)` and `locate_objects(cent: nil)` raise a TypeError.
 * The start of a route, moving, looking around, the items and x / y of a
 * position do not stop on nil in the real game, so they are not here.
 * @type {object<string, {input: string, where: string, error: string}>}
 */
const NIL_COORDINATE_INPUTS = {
    calcRoute: { input: 'DST', where: '最短経路: 終点の座標', error: 'NoMethodError' },
    map: { input: 'POSITION', where: 'マップ情報: 座標', error: 'TypeError' },
    mapFrom: { input: 'POSITION', where: '保存したマップ情報: 座標', error: 'TypeError' },
    locateObjects: { input: 'POSITION', where: '範囲内の地形・アイテム: 中心の座標', error: 'TypeError' },
};

/**
 * Check a coordinate given to "shortest path" (the end), "map at", "map at ...
 * from [map]" or "objects within range" (the center): the real game stops
 * when it is nil.
 *
 * A position not seen yet is null here (nil in the real game); an item past
 * the end of a list is marked in nils. An input left as it is (empty, "")
 * is the player or the goal, as before, and is not stopped.
 * @param {string} opcode - the koshien block (a key of NIL_COORDINATE_INPUTS).
 * @param {object} args - the block's arguments.
 * @param {Set<string>} [nils] - the inputs holding an item past the end of a list.
 * @param {string} [mode] - the mode the run was started from (EditorMode).
 * @returns {?string} - the message when Ruby stops here, or null.
 */
const checkNilCoordinate = (opcode, args, nils = NO_NILS, mode = EditorMode.BLOCKS) => {
    const spec = NIL_COORDINATE_INPUTS[opcode];
    if (!spec || !args) {
        return null;
    }
    const nilItem = nils.has(spec.input);
    if (args[spec.input] !== null && !nilItem) {
        return null;
    }
    const what = nilItem ? nilItemOf(mode) : nilDescriptionOf(mode);
    return (
        `${spec.where}に${what}は使えません` +
        `（本番の Ruby では ${spec.error} で止まります）。${adviceFor(nilItem ? 'nilItem' : 'nil', mode)}`
    );
};

/**
 * The Scratch blocks checked while the practice game runs, with their checks.
 * Each check takes the block's arguments, the names of the inputs holding an
 * item past the end of a list, the mode the run was started from, the
 * names of the inputs holding an item straight from the map and the block
 * utility. A command (`command: true`) does not run when it stops, as the real
 * game stops before it. A block that has the `exemptMarker` in its comment is not
 * stopped. A block that has one of the `nilTextMarkers` gets "" for nil (see nilsToText).
 * @type {Array<{opcode: string, command: (boolean|undefined), exemptMarker: (string|undefined),
 *   nilTextMarkers: (Array<string>|undefined),
 *   check: function(object, Set<string>, string, Set<string>, object): ?string}>}
 */
const CHECKED_OPERATORS = [
    {
        opcode: 'operator_join',
        exemptMarker: INTERPOLATION_MARKER,
        nilTextMarkers: [INTERPOLATION_MARKER, TO_S_MARKER],
        check: (args, nils, mode) => checkJoin(args, nils, mode),
    },
    { opcode: 'operator_add', check: (args, nils, mode, items) => checkArithmetic('+', args, nils, mode, items) },
    {
        opcode: 'operator_subtract',
        check: (args, nils, mode, items) => checkArithmetic('-', args, nils, mode, items),
    },
    {
        opcode: 'operator_multiply',
        check: (args, nils, mode, items) => checkArithmetic('*', args, nils, mode, items),
    },
    { opcode: 'operator_divide', check: (args, nils, mode, items) => checkArithmetic('/', args, nils, mode, items) },
    { opcode: 'operator_lt', check: (args, nils, mode, items) => checkCompare('<', args, nils, mode, items) },
    { opcode: 'operator_gt', check: (args, nils, mode, items) => checkCompare('>', args, nils, mode, items) },
    {
        opcode: 'data_changevariableby',
        command: true,
        check: (args, nils, mode, items, util) => checkChangeVariable(variableValueOf(args, util), args, nils, mode),
    },
];

module.exports = {
    EditorMode,
    editorModeOf,
    RubyKind,
    rubyKindOf,
    checkJoin,
    checkArithmetic,
    checkCompare,
    checkChangeVariable,
    checkNilCoordinate,
    describePosition,
    isNilListItem,
    isItemLetter,
    nilsToText,
    CHECKED_OPERATORS,
    NO_NILS,
};
