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
const { blockHasMarker, inputBlockOpcode } = require('./block-id');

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
        // Which list it is, for RuntimeChecks.setMute (not in the violation).
        items: list.value,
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
 * A divisor that is the number NaN is not 0, though the blocks read it as 0: Ruby gives NaN
 * and does not stop. As in `NaN + 1`, that the blocks read NaN as 0 is not told.
 * @param {object} facts - Facts read before the block runs.
 * @param {number} result - What the block gave.
 * @returns {?object} The violation details, or null when the divisor is not 0.
 */
const judgeDivisionByZero = (facts, result) => {
    const { operation, left, right } = facts;
    if (Number.isNaN(right) || Cast.toNumber(right) !== 0) return null;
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
 * Whether "pick random (0) to (TO)" may be a `rand(n)` / `乱数(n)` that C7 reports: TO is below 0
 * (n below 1) or not an integer (n is a decimal, #4131).
 * @param {object} args - The arguments of the block.
 * @returns {boolean} true if C7 must look at the block.
 */
const randomFromZeroIsOdd = (args) => {
    if (Cast.toNumber(args.FROM) !== 0) return false;
    const to = Cast.toNumber(args.TO);
    // Infinity is not a decimal: it was not told before #4131 and Ruby has no integer part for it.
    return to < 0 || (Number.isFinite(to) && !Number.isInteger(to));
};

/**
 * C7: whether the n of `乱数(n)` is not an integer of 1 or more. The block "pick random (0) to
 * (n - 1)" then picks from 0 down to n - 1 (`乱数(0)` gives -1 or 0) or a decimal from 0 to n - 1
 * (`乱数(1.5)` gives 0 to 0.5), where Ruby's `rand(0)` is a decimal from 0 to 1, `rand(-5)` is 0
 * to 4 and `rand(1.5)` is 0. Only the blocks made from `乱数(n)` are told.
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details (`n`, and `to`: the end the block used), or null.
 */
const judgeRandomBelowOne = (facts) => {
    if (!facts.fromRandN) return null;
    const to = Cast.toNumber(facts.to);
    // `乱数(0.3)` reaches the block as 0.3 - 1: tidy the error of the decimals (not 0.30000000000000004).
    const n = Number((to + 1).toPrecision(12));
    // An integer n of 1 or more is right. A decimal n of 1 or more (`rand(1.5)`) is wrong too: the
    // block picks a decimal from 0 to n - 1, but Ruby takes the integer part (`rand(1.5)` is 0, #4131).
    if (n >= 1 && (Number.isInteger(n) || !Number.isFinite(n))) return null;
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

// C9 and C10: the blocks that point to something by its name (a costume, a sound, a sprite,
// a message). When nothing has that name, the block does nothing (a reporter gives false,
// 10000 or 0). Each "found" function below mirrors how its block looks the name up.

/**
 * Whether "switch costume" or "switch backdrop" finds what it is asked for (mirrors
 * `_setCostume` and `_setBackdrop` of scratch3_looks.js): a number, a name, a text of a
 * number, or one of the words of the menu.
 * @param {object} target - The sprite, or the stage for a backdrop.
 * @param {*} requested - What the block got.
 * @param {Array<string>} words - The words of the menu (`next costume`, ...).
 * @returns {boolean} True when the block switches to something.
 */
const costumeFound = (target, requested, words) => {
    if (typeof requested === 'number') return true;
    if (target.getCostumeIndexByName(String(requested)) !== -1) return true;
    if (words.includes(requested)) return true;
    return !(isNaN(requested) || Cast.isWhiteSpace(requested));
};

const COSTUME_WORDS = ['next costume', 'previous costume'];
const BACKDROP_WORDS = ['next backdrop', 'previous backdrop', 'random backdrop'];

const switchesCostume = (args, util) => costumeFound(util.target, args.COSTUME, COSTUME_WORDS);
const switchesBackdrop = (args, util) =>
    costumeFound(util.runtime.getTargetForStage(), args.BACKDROP, BACKDROP_WORDS);

/**
 * Whether "play sound" finds the sound (mirrors `_getSoundIndex` of scratch3_sound.js):
 * a name, or a number when the sprite has a sound.
 * @param {object} args - The arguments of the block.
 * @param {object} util - The block utility.
 * @returns {boolean} True when it plays a sound.
 */
const playsSound = (args, util) => {
    const sounds = util.target.sprite.sounds;
    if (sounds.length === 0) return false;
    if (sounds.some((sound) => sound.name === args.SOUND_MENU)) return true;
    return !Number.isNaN(parseInt(args.SOUND_MENU, 10));
};

/**
 * The input that names a sprite, the words of its menu that are not a sprite (`_mouse_`, ...),
 * and what the block gives when the sprite is not there (null for a command).
 */
const SPRITE_INPUTS = {
    motion_goto: { input: 'TO', words: ['_mouse_', '_random_'], result: null },
    motion_glideto: { input: 'TO', words: ['_mouse_', '_random_'], result: null },
    motion_pointtowards: { input: 'TOWARDS', words: ['_mouse_', '_random_'], result: null },
    control_create_clone_of: { input: 'CLONE_OPTION', words: ['_myself_'], result: null },
    sensing_touchingobject: { input: 'TOUCHINGOBJECTMENU', words: ['_mouse_', '_edge_'], result: false },
    sensing_distanceto: { input: 'DISTANCETOMENU', words: ['_mouse_'], result: 10000 },
    sensing_of: { input: 'OBJECT', words: ['_stage_'], result: 0 },
};

/**
 * Whether a block finds the sprite it names (`runtime.getSpriteTargetByName`).
 * @param {string} opcode - The block.
 * @param {object} args - The arguments of the block.
 * @param {object} util - The block utility.
 * @returns {boolean} True when the input is a word of the menu or a sprite that is there.
 */
const findsSprite = (opcode, args, util) => {
    const { input, words } = SPRITE_INPUTS[opcode];
    // "distance to" on the stage is always 10000, whatever it names.
    if (opcode === 'sensing_distanceto' && util.target.isStage) return true;
    const value = args[input];
    if (words.includes(value)) return true;
    return Boolean(util.runtime.getSpriteTargetByName(Cast.toString(value)));
};

/**
 * Whether the mesh extension is loaded. It sends a message to the other computers of the
 * group too (scratch3_mesh_v2/index.js), where a script may receive it.
 * @param {object} runtime - The VM runtime.
 * @returns {boolean} True when the mesh extension is loaded.
 */
const sendsToOtherComputers = (runtime) =>
    Array.isArray(runtime._blockInfo) && runtime._blockInfo.some((info) => info.id === 'meshV2');

/**
 * The message of a broadcast block, and whether a script receives it (mirrors `broadcast`
 * of scratch3_event.js and `startHats`, which reads the names in capitals). With the mesh,
 * a script of another computer may receive it, so it counts as received.
 * @param {object} args - The arguments of the block.
 * @param {object} util - The block utility.
 * @returns {{name: string, received: boolean}} The name of the message and whether it is received.
 */
const messageOf = (args, util) => {
    const option = args.BROADCAST_OPTION;
    if (sendsToOtherComputers(util.runtime)) return { name: option.name, received: true };
    const message = util.runtime.getTargetForStage().lookupBroadcastMsg(option.id, option.name);
    if (!message) return { name: option.name, received: false };
    const wanted = message.name.toUpperCase();
    let received = false;
    util.runtime.allScriptsByOpcodeDo('event_whenbroadcastreceived', (script) => {
        if (script.fieldsOfInputs.BROADCAST_OPTION.value === wanted) received = true;
    });
    return { name: message.name, received };
};

// "and wait" blocks run again while they wait: only their first run can find nothing.
const waiting = (util) => Boolean(util.stackFrame && util.stackFrame.startedThreads);

// "create clone of myself" on the stage: the stage never makes a clone of itself
// (`makeClone` of rendered-target.js looks at the target to clone, not at the one that runs).
const clonesStage = (args, util) => Boolean(util.target.isStage) && Cast.toString(args.CLONE_OPTION) === '_myself_';

/**
 * C9: whether "create clone" is past the limit of clones (Runtime.MAX_CLONES). The block then
 * makes nothing. A sprite that is not there is C10; the stage never makes a clone of itself.
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details (`name`: what to clone, `limit`), or null.
 */
const judgeCloneLimit = (facts) => {
    const { name, found, available, isStage, limit } = facts;
    if (!found || available || isStage) return null;
    return { name, limit };
};

/**
 * C10: whether a block named a costume, a backdrop, a sound or a sprite that is not there,
 * or a message that no script receives. The block then does nothing (a reporter gives
 * `result`: false, 10000 or 0).
 * @param {object} facts - Facts read before the block runs.
 * @returns {?object} The violation details (`kind`, `name` and `result` of a reporter), or null.
 */
const judgeNameNotFound = (facts) => {
    const { kind, name, found, result } = facts;
    if (found) return null;
    const violation = { kind, name };
    if (result !== null && typeof result !== 'undefined') violation.result = result;
    return violation;
};

const nameFacts = (kind, finds, input) => (args, util) => ({ kind, name: args[input], found: finds(args, util) });

const spriteFacts = (opcode) => (args, util) => ({
    kind: 'sprite',
    name: Cast.toString(args[SPRITE_INPUTS[opcode].input]),
    found: findsSprite(opcode, args, util),
    result: SPRITE_INPUTS[opcode].result,
});

const messageFacts = (args, util) => {
    const { name, received } = messageOf(args, util);
    return { kind: 'message', name, found: received };
};

const NAME_FACTS = {
    looks_switchcostumeto: nameFacts('costume', switchesCostume, 'COSTUME'),
    looks_switchbackdropto: nameFacts('backdrop', switchesBackdrop, 'BACKDROP'),
    looks_switchbackdroptoandwait: nameFacts('backdrop', switchesBackdrop, 'BACKDROP'),
    sound_play: nameFacts('sound', playsSound, 'SOUND_MENU'),
    sound_playuntildone: nameFacts('sound', playsSound, 'SOUND_MENU'),
    event_broadcast: messageFacts,
    event_broadcastandwait: messageFacts,
};
for (const opcode of Object.keys(SPRITE_INPUTS)) NAME_FACTS[opcode] = spriteFacts(opcode);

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
            // Look for the marker only when the block picks from 0 to below 0 or to a decimal, which is rare.
            // The "to" must still be the block "(n) - (1)": when the student typed a number there
            // (`rand(10)` made "0 to 9", then 9 became 2.5), the Ruby is written as `rand(0..2.5)`,
            // not `rand(n)` (#4131).
            operator_random: (args, util) => {
                const suspicious =
                    randomFromZeroIsOdd(args) &&
                    blockHasMarker(args, util, RAND_N_MARKER) &&
                    inputBlockOpcode(args, util, 'TO') === 'operator_subtract';
                return { to: args.TO, fromRandN: suspicious };
            },
        },
        judge: judgeRandomBelowOne,
    },
    {
        id: 'C9',
        message: 'cloneLimit',
        opcodes: {
            control_create_clone_of: (args, util) => ({
                name: Cast.toString(args.CLONE_OPTION),
                found: findsSprite('control_create_clone_of', args, util),
                available: util.runtime.clonesAvailable(),
                isStage: clonesStage(args, util),
                limit: util.runtime.constructor.MAX_CLONES,
            }),
        },
        judge: judgeCloneLimit,
    },
    { id: 'C10', message: 'nameNotFound', opcodes: NAME_FACTS, judge: judgeNameNotFound },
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
    operator_random: (args) => !randomFromZeroIsOdd(args),
    operator_letter_of: (args) => {
        const n = integerIndex(args.LETTER);
        return n >= 1 && n <= Cast.toString(args.STRING).length;
    },
    data_itemoflist: quietListIndex(0),
    data_replaceitemoflist: quietListIndex(0),
    data_deleteoflist: quietListIndex(0),
    data_insertatlist: quietListIndex(1, LIST_ITEM_LIMIT),
    data_addtolist: (args, util) => lookupList(args, util).value.length < LIST_ITEM_LIMIT,
    looks_switchcostumeto: switchesCostume,
    looks_switchbackdropto: switchesBackdrop,
    looks_switchbackdroptoandwait: (args, util) => waiting(util) || switchesBackdrop(args, util),
    sound_play: playsSound,
    sound_playuntildone: playsSound,
    event_broadcast: (args, util) => messageOf(args, util).received,
    event_broadcastandwait: (args, util) => waiting(util) || messageOf(args, util).received,
    control_create_clone_of: (args, util) =>
        findsSprite('control_create_clone_of', args, util) &&
        (util.runtime.clonesAvailable() || clonesStage(args, util)),
};
for (const opcode of Object.keys(SPRITE_INPUTS)) {
    if (!QUIET[opcode]) QUIET[opcode] = (args, util) => findsSprite(opcode, args, util);
}

module.exports = {
    CHECKS,
    LIST_ITEM_LIMIT,
    QUIET,
    isTextNotNumber,
    judgeCloneLimit,
    judgeDivisionByZero,
    judgeIndexNotInteger,
    judgeIndexOutOfRange,
    judgeListLimit,
    judgeNameNotFound,
    judgeRandomBelowOne,
    judgeSqrtOfNegative,
    judgeTextInCalculation,
    judgeTextToInteger,
};
