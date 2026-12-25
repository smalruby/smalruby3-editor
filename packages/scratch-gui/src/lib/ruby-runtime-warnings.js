// === Smalruby: This file is Smalruby-specific (runtime warnings of the Ruby mode) ===
//
// The words of the runtime warnings when the Ruby tab runs its program (EPIC #2859): the
// same checks (C1 to C8) as the Japanese mode (dncl/dncl-runtime-warnings.js), told with
// Ruby expressions (`@list[5]`, `7 / 0`, `"12abc".to_i`). The indexes start at 0, but an array of
// Ruby v1 is written `list("$list")[6]` with its indexes from 1, as the generator writes it
// (ruby-generator/data-list.js).
// Each warning also says how Ruby itself would do it ("In Ruby, ..."), the same as the
// table "Ruby との違い（注意）" of docs/smalruby-language-spec.ja.md.
import { defineMessages } from 'react-intl';
import encoding from './ruby-generator/encoding';
import { toSnakeCaseLowercase } from './ruby-generator/procedure';
import variableNames from './ruby-generator/variables';
import { NUMBER_MARKER_PREFIX, rubyMarkersOf } from './ruby-markers';
import { originalTargetOf } from './ruby-runtime-warning-lines';
import {
    indexEventOf,
    indexedByAddBlock,
    randomRangeOf,
    shownIndex,
    shownRandomEnd,
    shownValue,
} from './runtime-warnings';

const messages = defineMessages({
    indexOutOfRange: {
        id: 'gui.rubyRuntimeWarning.indexOutOfRange',
        defaultMessage:
            '{expression}: the index {index} is out of range. {kind, select, string {{name} has {length} characters,} other {{name} has {length} items,}} {empty, select, yes {so no index can be used.} other {so the index goes from {first} to {last}.}} {stopped, select, yes {It stopped here.} other {{operation, select, read {It goes on with {kind, select, string {an empty character} other {an empty value}}.} other {It goes on without doing anything.}}}}',
        description:
            'A warning in the console of the Ruby mode when the index of a string or an array is out of range (check C1)',
    },
    indexNotInteger: {
        id: 'gui.rubyRuntimeWarning.indexNotInteger',
        defaultMessage:
            '{expression}: the index {index} is {stopped, select, yes {{reason, select, notNumber {not a number.} other {not an integer.}} It stopped here.} other {{reason, select, notNumber {not a number. It is read as 0, and it goes on} other {not an integer. It goes on}} with the index {used}{reason, select, notNumber {} other {, rounded down}}.}}',
        description:
            'A warning in the console of the Ruby mode when the index of a string or an array is not an integer, such as 1.5 or "x" (check C2)',
    },
    listLimit: {
        id: 'gui.rubyRuntimeWarning.listLimit',
        defaultMessage:
            '{expression}: an array can have up to {limit} items. {name} already has {length} items{stopped, select, yes {. It stopped here.} other {, so {result, select, add {it goes on without adding.} item {it goes on without inserting.} other {it inserts and removes the last item.}}}}',
        description:
            'A warning in the console of the Ruby mode when an item is added to or inserted into an array that already has the most items (check C8)',
    },
    divisionByZero: {
        id: 'gui.rubyRuntimeWarning.divisionByZero',
        defaultMessage:
            '{expression}: {decimal, select, yes {{operation, select, mod {the remainder of dividing by 0 is {result}.} other {it divided by 0, so the result is {result}.}}{stopped, select, yes { It stopped here.} other {}}} other {{operation, select, mod {the remainder of dividing by 0 cannot be found.} other {it cannot divide by 0.}} {stopped, select, yes {It stopped here.} other {It goes on with {result} as the result.}}}}',
        description:
            'A warning in the console of the Ruby mode when a program divides by 0 with / or % (check C3). decimal is yes when a decimal is divided, which Ruby divides by 0 as well (Infinity, NaN)',
    },
    textInCalculation: {
        id: 'gui.rubyRuntimeWarning.textInCalculation',
        defaultMessage:
            '{expression}: {count, select, two {{first} and {second} are not numbers} other {{first} is not a number}}. {stopped, select, yes {It stopped here.} other {It goes on, calculating with 0.}}',
        description:
            'A warning in the console of the Ruby mode when a calculation (+, -, *, /, %) gets a string that is not a number, such as "abc" - 1 (check C4)',
    },
    textToInteger: {
        id: 'gui.rubyRuntimeWarning.textToInteger',
        defaultMessage:
            '{expression}: {source, select, input {the answer {value} cannot be read as an integer.} other {{value} is not a number.}} {stopped, select, yes {It stopped here.} other {It goes on with 0.}}',
        description:
            'A warning in the console of the Ruby mode when a string that is not a number is made an integer, with .to_i or console.gets.to_i (check C5)',
    },
    sqrtOfNegative: {
        id: 'gui.rubyRuntimeWarning.sqrtOfNegative',
        defaultMessage:
            '{expression}: the square root of the negative number {value} cannot be found. {stopped, select, yes {It stopped here.} other {It goes on with {result}.}}',
        description:
            'A warning in the console of the Ruby mode when a program takes the square root of a negative number (check C6)',
    },
    randomBelowOne: {
        id: 'gui.rubyRuntimeWarning.randomBelowOne',
        defaultMessage:
            '{expression}: in Smalruby, the n of rand(n) must be an integer of 1 or more. {stopped, select, yes {n is {n}. It stopped here.} other {As n is {n}, it goes on with {range, select, pair {-1 or 0} integer {an integer from {to} to 0} upper {a decimal from 0 to {to}} other {a decimal from {to} to 0}}.}}',
        description:
            'A warning in the console of the Ruby mode when the n of rand(n) is not an integer of 1 or more (check C7)',
    },
    cloneLimit: {
        id: 'gui.rubyRuntimeWarning.cloneLimit',
        defaultMessage:
            '{expression}: there can be up to {limit} clones, and there are already {limit}. {stopped, select, yes {It stopped here.} other {It goes on without making a clone.}}',
        description:
            'A warning in the console of the Ruby mode when create_clone is called with the most clones already (check C9)',
    },
    nameNotFound: {
        id: 'gui.rubyRuntimeWarning.nameNotFound',
        defaultMessage:
            '{expression}: {kind, select, message {no script receives the message {name}.} costume {there is no costume {name}.} backdrop {there is no backdrop {name}.} sound {there is no sound {name}.} other {there is no sprite {name}.}} {stopped, select, yes {It stopped here.} other {{result, select, none {It goes on without doing anything.} other {It goes on with {value}.}}}}',
        description:
            'A warning in the console of the Ruby mode when a costume, a backdrop, a sound or a sprite of a name is not there, or no script receives a message (check C10)',
    },
    hashKeyNotFound: {
        id: 'gui.rubyRuntimeWarning.hashKeyNotFound',
        defaultMessage:
            '{expression}: {name} has no key {key}. {stopped, select, yes {It stopped here.} other {It goes on with an empty value.}}',
        description:
            'A warning in the console of the Ruby mode when a key that is not in a hash is read, such as @h[:x] (check C1)',
    },
    notAHash: {
        id: 'gui.rubyRuntimeWarning.notAHash',
        defaultMessage:
            '{expression}: no hash is put in {name} (put one in such as {name} = {example}). {stopped, select, yes {It stopped here.} other {It goes on with an empty value.}}',
        description:
            'A warning in the console of the Ruby mode when a key is read from a variable that the program never makes a hash, such as @a[:x] after @a = [1, 2] (check C1). example is {}',
    },
    hashLimit: {
        id: 'gui.rubyRuntimeWarning.hashLimit',
        defaultMessage:
            '{expression}: a hash can have up to {limit} keys. {name} already has {length} keys{stopped, select, yes {. It stopped here.} other {, so it goes on without adding {key}.}}',
        description:
            'A warning in the console of the Ruby mode when a new key is put in a hash that already has the most keys, such as @h[:y] = 1 (check C8)',
    },
    withNote: {
        id: 'gui.rubyRuntimeWarning.withNote',
        defaultMessage: '{warning} {note}',
        description:
            'A runtime warning of the Ruby mode followed by how Ruby does it (Japanese puts no space between the sentences)',
    },
    aString: {
        id: 'gui.rubyRuntimeWarning.aString',
        defaultMessage: 'the string',
        description: 'The name of a string in a runtime warning of the Ruby mode when it has no name',
    },
    rubyNegativeIndex: {
        id: 'gui.rubyRuntimeWarning.rubyNegativeIndex',
        defaultMessage:
            'In Ruby, a negative index counts from the end ({example} is the last {kind, select, string {character} other {item}}), but Smalruby does not count from the end.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby counts a negative index from the end, Smalruby does not (check C1)',
    },
    rubyNil: {
        id: 'gui.rubyRuntimeWarning.rubyNil',
        defaultMessage: 'In Ruby, it is nil.',
        description: 'Added to a runtime warning of the Ruby mode: Ruby reads nil out of range (check C1)',
    },
    rubyGrow: {
        id: 'gui.rubyRuntimeWarning.rubyGrow',
        defaultMessage: 'In Ruby, the array grows, filling the gap with nil.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby makes an array longer when it replaces or inserts out of range (check C1)',
    },
    rubyIndexTypeError: {
        id: 'gui.rubyRuntimeWarning.rubyIndexTypeError',
        defaultMessage: 'In Ruby, it stops with a TypeError.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby stops when the index of an array is a string (check C2)',
    },
    rubyIndexError: {
        id: 'gui.rubyRuntimeWarning.rubyIndexError',
        defaultMessage: 'In Ruby, it stops with an IndexError.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby stops when it replaces or inserts below the start of an array, such as @a[-4] = x of 3 items (check C1)',
    },
    rubyIndexTruncate: {
        id: 'gui.rubyRuntimeWarning.rubyIndexTruncate',
        defaultMessage: 'In Ruby, a decimal index is rounded toward 0, so it is {name}[{index}].',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby rounds a decimal index toward 0, Smalruby rounds it down, such as @a[-0.5] is @a[0] in Ruby (check C2)',
    },
    rubyNoLimit: {
        id: 'gui.rubyRuntimeWarning.rubyNoLimit',
        defaultMessage: 'In Ruby, an array has no such limit.',
        description: 'Added to a runtime warning of the Ruby mode: an array of Ruby has no limit of items (check C8)',
    },
    rubyNotAHash: {
        id: 'gui.rubyRuntimeWarning.rubyNotAHash',
        defaultMessage:
            'In Ruby, a key used on a value that is not a hash (an array, a number, nil, ...) stops with TypeError or NoMethodError.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby stops when [] with a key is used on an array, a number or nil (check C1)',
    },
    rubyStringKey: {
        id: 'gui.rubyRuntimeWarning.rubyStringKey',
        defaultMessage:
            'In Ruby, a string key used on a string gives that text when the string has it, and nil when it does not.',
        description:
            'Added to a runtime warning of the Ruby mode: @a["x"] of Ruby does not stop when @a is a string such as "abc", it gives "x" or nil (check C1)',
    },
    rubyHashNoLimit: {
        id: 'gui.rubyRuntimeWarning.rubyHashNoLimit',
        defaultMessage: 'In Ruby, a hash has no such limit.',
        description: 'Added to a runtime warning of the Ruby mode: a hash of Ruby has no limit of keys (check C8)',
    },
    rubyZeroDivisionError: {
        id: 'gui.rubyRuntimeWarning.rubyZeroDivisionError',
        defaultMessage:
            'In Ruby, {operation, select, mod {%} other {/}} of an integer by 0 stops with ZeroDivisionError.',
        description: 'Added to a runtime warning of the Ruby mode: Ruby stops when it divides by 0 (check C3)',
    },
    rubyDecimalDivision: {
        id: 'gui.rubyRuntimeWarning.rubyDecimalDivision',
        defaultMessage:
            'In Ruby as well, {operation, select, mod {%} other {/}} by 0 gives {result} when a decimal is in it.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby divides a decimal by 0 the same, such as 7.5 / 0 and 7 / 0.0 are Infinity: either number can be the decimal (check C3)',
    },
    rubyTextNotNumber: {
        id: 'gui.rubyRuntimeWarning.rubyTextNotNumber',
        defaultMessage:
            'In Ruby, a string is not read as a number: make it a number with .to_i or .to_f before calculating.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby does not read a string as a number in a calculation (check C3, C4)',
    },
    rubyTextNoMethodError: {
        id: 'gui.rubyRuntimeWarning.rubyTextNoMethodError',
        defaultMessage:
            'In Ruby, a string has no {method}, and it stops with NoMethodError. To calculate, make it a number with .to_i or .to_f.',
        description:
            'Added to a runtime warning of the Ruby mode: a string of Ruby has no - and /, such as "abc" - 1 (check C4)',
    },
    rubyTextResult: {
        id: 'gui.rubyRuntimeWarning.rubyTextResult',
        defaultMessage:
            'In Ruby, {operation, select, multiply {* repeats a string} mod {% puts a value into a string} other {+ joins strings}}{known, select, yes {, so it is {ruby}} other {}}. To calculate, make it a number with .to_i or .to_f.',
        description:
            'Added to a runtime warning of the Ruby mode: what Ruby gives for "abc" * 2, "abc" % 2 (format) and "abc" + "x", where it does not stop. known is no when the string has a % in it, so the result is not told (check C4)',
    },
    rubyTextRepeatError: {
        id: 'gui.rubyRuntimeWarning.rubyTextRepeatError',
        defaultMessage:
            'In Ruby, a string cannot be repeated {count} times, and it stops with {exception}. To calculate, make it a number with .to_i or .to_f.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby stops when a string is repeated a negative or endless number of times, such as "abc" * -1 (check C4). exception is the name of the exception',
    },
    rubyToI: {
        id: 'gui.rubyRuntimeWarning.rubyToI',
        defaultMessage: 'In Ruby, it reads the digits at the start and gives {ruby}.',
        description:
            'Added to a runtime warning of the Ruby mode: .to_i of Ruby reads the digits at the start, such as "12abc".to_i is 12 (check C5)',
    },
    rubyNoMethodError: {
        id: 'gui.rubyRuntimeWarning.rubyNoMethodError',
        defaultMessage: 'In Ruby, a string has no {method}, and it stops with NoMethodError.',
        description:
            'Added to a runtime warning of the Ruby mode: a string of Ruby has no method such as floor or / (check C3, C5)',
    },
    rubyBooleanNoMethodError: {
        id: 'gui.rubyRuntimeWarning.rubyBooleanNoMethodError',
        defaultMessage: 'In Ruby, {value} has no {method}, and it stops with NoMethodError.',
        description:
            'Added to a runtime warning of the Ruby mode: true and false of Ruby have no / and %, such as true / 0 (check C3)',
    },
    rubyBooleanTypeError: {
        id: 'gui.rubyRuntimeWarning.rubyBooleanTypeError',
        defaultMessage: 'In Ruby, a number is not divided by {value}, and it stops with TypeError.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby does not divide a number by true or false, such as 7 / false (check C3)',
    },
    rubyDomainError: {
        id: 'gui.rubyRuntimeWarning.rubyDomainError',
        defaultMessage: 'In Ruby, it stops with Math::DomainError.',
        description:
            'Added to a runtime warning of the Ruby mode: Ruby stops when it takes the square root of a negative number (check C6)',
    },
    rubyRandom: {
        id: 'gui.rubyRuntimeWarning.rubyRandom',
        defaultMessage:
            'In Ruby, rand({n}) {kind, select, decimal {gives a decimal from 0 up to 1.} zero {gives 0.} pair {picks 0 or 1.} other {picks an integer from 0 to {to}.}}',
        description:
            'Added to a runtime warning of the Ruby mode: what rand(n) of Ruby gives when n is not an integer of 1 or more (check C7)',
    },
    stoppedRubyGoesOn: {
        id: 'gui.rubyRuntimeWarning.stoppedRubyGoesOn',
        defaultMessage: 'It stopped because it was run on the Ruby tab: Ruby does not stop here.',
        description:
            'Added to a runtime warning of the Ruby mode when a run of the Ruby tab stopped the program at a violation where Ruby itself goes on',
    },
    stoppedIndexError: {
        id: 'gui.rubyRuntimeWarning.stoppedIndexError',
        defaultMessage: 'IndexError is what fetch of Ruby raises for an index out of range.',
        description:
            'Added to a runtime warning of the Ruby mode when the stop mode stopped at an index out of range of an array: the exception IndexError it tells is the one of Array#fetch',
    },
    stoppedKeyError: {
        id: 'gui.rubyRuntimeWarning.stoppedKeyError',
        defaultMessage: 'KeyError is what fetch of Ruby raises for a key that is not in the hash.',
        description:
            'Added to a runtime warning of the Ruby mode when the stop mode stopped at a key that is not in a hash: the exception KeyError it tells is the one of Hash#fetch',
    },
});

/**
 * The words of each check of the table of the VM (`message` of a row of checks.js).
 * To add a check, add its words here and in the locales (`describe` builds the values).
 */
const DESCRIBERS = {};

// The helpers of the Ruby generator that name a variable and quote a string as the Ruby tab writes them.
const NAMES = encoding(variableNames({}));

/**
 * A text in quotes as Ruby writes it (`"say \"hi\""`).
 * @param {string} text - The text.
 * @returns {string} The text in quotes.
 */
const rubyQuote = (text) => NAMES.quote_(text);

/**
 * An index as the Ruby tab writes it: counted from 0 (from 1 for an array of Ruby v1), a text in
 * Ruby quotes.
 * @param {*} vmIndex - The index the block got.
 * @param {number} [indexBase] - The first index (0, or 1 for an array of Ruby v1).
 * @returns {string} The index to show.
 */
const rubyIndex = (vmIndex, indexBase = 0) => shownIndex(vmIndex, indexBase, rubyQuote);

/**
 * Whether the Ruby tab writes the program in Ruby v1, where an array is `list("$a")` and its
 * indexes start at 1 (a string still starts at 0: `"abc"[0]`).
 * @param {?string} version - The Ruby version (`'1'` or `'2'`; v2 when it is not given).
 * @returns {boolean} true for v1.
 */
const isV1 = (version) => String(version) === '1';

/**
 * The first index of the string or the array of a warning, as the Ruby tab writes it.
 * @param {string} kind - `string` or `list`.
 * @param {?string} version - The Ruby version.
 * @returns {number} 1 for an array of Ruby v1, 0 otherwise.
 */
const indexBaseOf = (kind, version) => (kind !== 'string' && isV1(version) ? 1 : 0);

/**
 * A value as the Ruby tab writes it: a number as it is, a text in Ruby quotes.
 * @param {*} value - The value a block got.
 * @returns {string} The value to show.
 */
const rubyValue = (value) => shownValue(value, rubyQuote);

/**
 * The Ruby name of an argument of a custom block, as the Ruby tab writes the parameter (`hit_count`).
 * @param {string} name - The name of the argument.
 * @returns {string} The name of the parameter.
 */
const rubyArgumentName = (name) => toSnakeCaseLowercase(NAMES.escapeVariableName(name));

/**
 * The comments with the Ruby markers of the blocks of a target. A clone shares the blocks of its sprite, but
 * the comments are on the sprite (the original) only.
 * @param {?object} target - The target the block ran on.
 * @returns {object} The comments by their id.
 */
const commentsOf = (target) => (target && originalTargetOf(target).comments) || {};

/**
 * The Ruby markers of the conversion on a block.
 * @param {?object} target - The target the block ran on.
 * @param {?object} block - The block.
 * @returns {Array<string>} The markers.
 */
const markersOfBlock = (target, block) => {
    const comment = block && block.comment ? commentsOf(target)[block.comment] : null;
    return comment ? rubyMarkersOf(comment.text) : [];
};

/**
 * Whether a block has a Ruby marker of the conversion in its comment.
 * @param {?object} target - The target the block ran on.
 * @param {?string} blockId - The id of the block.
 * @param {function(string): boolean} wanted - Whether a marker is the one looked for.
 * @returns {boolean} true if the block has such a marker.
 */
const hasMarker = (target, blockId, wanted) => {
    const block = target && target.blocks && blockId ? target.blocks.getBlock(blockId) : null;
    const comment = block && block.comment ? commentsOf(target)[block.comment] : null;
    return !!comment && rubyMarkersOf(comment.text).some(wanted);
};

/**
 * Find a variable or a list of a sprite or of the stage, by its id or (when the id is not
 * known) by its name.
 * @param {object} targets - The targets.
 * @param {?object} targets.target - The sprite (or the stage) the block runs on.
 * @param {?object} targets.stage - The stage.
 * @param {object} wanted - The variable.
 * @param {?string} [wanted.id] - Its id.
 * @param {?string} [wanted.name] - Its name.
 * @param {string} wanted.type - `''` for a variable, `'list'` for a list.
 * @returns {?object} `{owner, variable}`, or null when it is not found.
 */
const findVariable = ({ target, stage }, { id, name, type }) => {
    for (const owner of [target, stage]) {
        const variables = (owner && owner.variables) || {};
        if (id && Object.prototype.hasOwnProperty.call(variables, id) && variables[id].type === type) {
            return { owner, variable: variables[id] };
        }
    }
    if (typeof name !== 'string') return null;
    for (const owner of [target, stage]) {
        const variable = Object.values((owner && owner.variables) || {}).find(
            (v) => v.name === name && v.type === type,
        );
        if (variable) return { owner, variable };
    }
    return null;
};

/** The marker of a block that puts the value a method returns: `foo`, `foo:initialize`, `foo:1`. */
const RETURN_MARKER_PATTERN = /^@ruby:return:([^:]+)(?::(?:initialize|\d+))?$/;
/** The name the conversion gives to a method of a module that `super` calls. */
const SUPER_METHOD_PATTERN = /^_super_.+_\d+_$/;

/**
 * The method whose value a variable has. The conversion puts the value a method returns in a variable the
 * student did not write (`_return_foo_`), and keeps the one of an earlier call of the line in another
 * (`_return_foo_1_`). The method is told by the markers of the blocks that put the value, not by the name of
 * the variable: `_return_foo_1_` is also the one of a method `foo_1`, and the student can use such a name.
 * @param {object} owner - The sprite or the stage that has the variable.
 * @param {object} variable - The variable.
 * @returns {?string} The method as the student calls it (`foo`, `super`), or null when it is not such a variable.
 */
const methodOfReturnVariable = (owner, variable) => {
    if (variable.type !== '' || !variable.name.startsWith('_return_')) return null;
    for (const block of Object.values((owner.blocks && owner.blocks._blocks) || {})) {
        const field = block && block.opcode === 'data_setvariableto' && block.fields && block.fields.VARIABLE;
        if (!field || field.id !== variable.id) continue;
        for (const marker of markersOfBlock(owner, block)) {
            const match = marker.match(RETURN_MARKER_PATTERN);
            if (match) return SUPER_METHOD_PATTERN.test(match[1]) ? 'super' : match[1];
        }
    }
    return null;
};

/**
 * The Ruby name of a variable or a list, as the Ruby tab writes it: `@a` on a sprite, `$a` on
 * the stage, `a` for a local variable of Ruby (`_a_1_` with its `@ruby:lvar` marker), `foo` for the value a
 * method returned.
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {object} wanted - The variable (`id`, `name`, `type`), as `findVariable` takes it.
 * @returns {?string} The Ruby name, or null when it is not known.
 */
const rubyVariableName = (targets, wanted) => {
    const found = findVariable(targets, wanted);
    if (!found) return typeof wanted.name === 'string' ? `@${NAMES.escapeVariableName(wanted.name)}` : null;
    const { owner, variable } = found;
    const local = NAMES.localVariableNameOf.call(
        { ...NAMES, cache_: { comments: commentsOf(owner) } },
        variable.name,
    );
    if (local !== null) return local;
    const method = methodOfReturnVariable(owner, variable);
    if (method !== null) return method;
    return NAMES.rubyNameOfVariable(owner, !!owner.isStage, variable);
};

/**
 * The Ruby name of a list as the Ruby tab writes it: `@a` / `$a`, or `list("@a")` in Ruby v1
 * (`renderList` of ruby-generator/data-list.js).
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {object} wanted - The list (`id`, `name`), as `findVariable` takes it.
 * @param {?string} version - The Ruby version.
 * @returns {?string} The Ruby name, or null when it is not known.
 */
const rubyListName = (targets, wanted, version) => {
    const name = rubyVariableName(targets, { ...wanted, type: 'list' });
    if (name === null || !isV1(version) || !/^[@$]/.test(name)) return name;
    return `list(${rubyQuote(name)})`;
};

/**
 * How the student wrote the string of a "letter of" block: the Ruby name of its variable, or
 * the text itself in quotes. Null when it is made by a calculation.
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {?string} blockId - The id of the "letter of" block.
 * @returns {?string} The string as written.
 */
const stringOfLetterBlock = (targets, blockId) => {
    const blocks = targets.target && targets.target.blocks;
    const block = blocks && blockId ? blocks.getBlock(blockId) : null;
    if (!block || block.opcode !== 'operator_letter_of') return null;
    const input = block.inputs && block.inputs.STRING;
    const source = input && input.block ? blocks.getBlock(input.block) : null;
    if (!source || !source.fields) return null;
    if (source.opcode === 'data_variable' && source.fields.VARIABLE) {
        const field = source.fields.VARIABLE;
        return rubyVariableName(targets, { id: field.id, name: field.value, type: '' });
    }
    if (source.opcode === 'text' && source.fields.TEXT) return rubyQuote(source.fields.TEXT.value);
    return null;
};

/**
 * The Ruby name of the string or the array of a warning about an index (C1, C2, C8).
 * @param {object} event - The violation event.
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {?string} version - The Ruby version.
 * @returns {?string} The name, or null when it is not known.
 */
const nameOfIndexed = (event, targets, version) => {
    if (event.values.kind === 'string') return stringOfLetterBlock(targets, event.blockId);
    if (typeof event.values.name !== 'string') return null;
    return rubyListName(targets, { id: event.values.listId, name: event.values.name }, version);
};

/**
 * What Ruby does with the index of C1 that Smalruby does not.
 * @param {object} values - The values of the violation.
 * @param {string} values.kind - `string` or `list`.
 * @param {string} values.operation - `read`, `replace`, `delete` or `insert`.
 * @param {string} shown - The index as the program counts it.
 * @returns {?object} The note, or null when Ruby does the same.
 */
const indexOutOfRangeNote = ({ kind, operation }, shown) => {
    const number = Number(shown);
    // A decimal index is told by C2 (Ruby rounds `-0.5` to 0, it does not count it from the end).
    if (!Number.isInteger(number)) return null;
    if (number < 0) {
        return { message: messages.rubyNegativeIndex, values: { kind: kind === 'string' ? 'string' : 'list' } };
    }
    if (operation === 'read') return { message: messages.rubyNil, values: {} };
    if (operation === 'replace' || operation === 'insert') return { message: messages.rubyGrow, values: {} };
    return null;
};

DESCRIBERS.indexOutOfRange = (event, { targets, version }) => {
    const { kind, operation, index, length } = event.values;
    const isString = kind === 'string';
    const indexBase = indexBaseOf(kind, version);
    // Insert can add one past the end.
    const count = operation === 'insert' ? length + 1 : length;
    const shown = rubyIndex(index, indexBase);
    // Ruby counts a negative index from the end, and stops only when a replace or an insert goes
    // below the start (`a[-4] = x` of 3 items: IndexError). Reading out of range gives nil.
    let minimum = null;
    if (!isString && indexBase === 0 && Number.isInteger(Number(shown))) {
        const lowest = operation === 'insert' ? -(length + 1) : -length;
        // As Ruby writes it: `minimum: -0` for replacing in an empty array.
        if ((operation === 'replace' || operation === 'insert') && Number(shown) < lowest) {
            minimum = operation === 'insert' ? String(lowest) : `-${length}`;
        }
    }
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
        name: nameOfIndexed(event, targets, version),
        index: shown,
        // A note of how Ruby goes on does not fit where Ruby stops: tell that it stops, as C2 does.
        note:
            minimum === null
                ? indexOutOfRangeNote(event.values, shown)
                : { message: messages.rubyIndexError, values: {} },
        rubyStops: minimum !== null,
        minimum,
    };
};

DESCRIBERS.indexNotInteger = (event, { targets, version }) => {
    const { kind, index, used } = event.values;
    const text = String(index).trim();
    const isNumber = text !== '' && !Number.isNaN(Number(text));
    const indexBase = indexBaseOf(kind, version);
    const shown = rubyIndex(index, indexBase);
    const usedShown = rubyIndex(used, indexBase);
    const name = nameOfIndexed(event, targets, version);
    let note = null;
    if (!isNumber) {
        // A string of Ruby takes a string as its index (`"abc"["b"]` finds "b"): only an array stops.
        if (kind !== 'string') note = { message: messages.rubyIndexTypeError, values: {} };
    } else if (String(Math.trunc(Number(shown))) !== usedShown) {
        // Below 0, Ruby rounds toward 0 (`a[-0.5]` is `a[0]`) where the blocks round down.
        note = { message: messages.rubyIndexTruncate, values: { index: String(Math.trunc(Number(shown)) || 0) } };
    }
    return {
        message: messages.indexNotInteger,
        values: {
            reason: isNumber ? 'notInteger' : 'notNumber',
            index: shown,
            used: usedShown,
        },
        name,
        index: shown,
        note,
        rubyStops: Boolean(note && note.message === messages.rubyIndexTypeError),
    };
};

DESCRIBERS.listLimit = (event, { targets, version }) => {
    const { operation, dropped, length, limit } = event.values;
    let result = 'add';
    if (operation === 'insert') result = dropped === 'item' ? 'item' : 'last';
    return {
        message: messages.listLimit,
        values: { result, length: String(length), limit: String(limit) },
        name: nameOfIndexed({ ...event, values: { ...event.values, kind: 'list' } }, targets, version),
        // The warning is about the whole array, so the expression has no index.
        index: null,
        note: { message: messages.rubyNoLimit, values: {} },
    };
};

/** What Ruby says when the program stops at a check that Ruby does not stop at (`raise "..."`). */
const RUNTIME_ERROR = { name: 'RuntimeError', message: null };

/** The operators of the calculation blocks, as Ruby writes them. */
const OPERATORS = { add: '+', subtract: '-', multiply: '*', divide: '/', mod: '%' };

/**
 * The calculation of a warning, written in Ruby with its values (`7 / 0`, `"abc" - 1`).
 * @param {object} values - The values of the violation.
 * @param {string} values.operation - The calculation (`add`, `subtract`, `multiply`, `divide`, `mod`).
 * @param {*} values.left - The value on the left.
 * @param {*} values.right - The value on the right.
 * @returns {string} The calculation.
 */
const calculationText = ({ operation, left, right }) =>
    `${rubyValue(left)} ${OPERATORS[operation] || operation} ${rubyValue(right)}`;

/**
 * Whether a value is an integer as Ruby writes it (`7`, `"7"`), not a decimal (`7.5`, `"7.0"`).
 * @param {*} value - The value a block got.
 * @returns {boolean} true if it is an integer.
 */
const isRubyInteger = (value) =>
    typeof value === 'number' ? Number.isInteger(value) : /^\s*[+-]?\d+\s*$/.test(String(value));

/**
 * Whether a value is a number as Ruby writes it (`7`, `7.5`, `"-0.5"`), not a string such as `"abc"`.
 * @param {*} value - The value a block got.
 * @returns {boolean} true if it is a number.
 */
const isRubyNumber = (value) =>
    typeof value === 'number'
        ? Number.isFinite(value)
        : /^\s*[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?\s*$/i.test(String(value));

/**
 * Whether a value is a text of Infinity. A number too big for a Float (`1e400`, `Float::INFINITY`) is kept in
 * the block and in the variable as the text "Infinity". The Ruby tab tells it from the string "Infinity" by a
 * marker on the block (`@ruby`:number, issue #4718), but the value a block got has no marker, so both are told
 * as the number: it is what a division has in a program.
 * @param {*} value - The value a block got.
 * @returns {boolean} true if it is a text of Infinity or -Infinity.
 */
const isInfinityText = (value) => typeof value === 'string' && /^\s*[+-]?Infinity\s*$/.test(value);

DESCRIBERS.divisionByZero = (event) => {
    const { left, right } = event.values;
    const operation = event.values.operation === 'mod' ? 'mod' : 'divide';
    const stops = isRubyInteger(left) && isRubyInteger(right);
    // Only an integer stops: `7.5 / 0` and `7 / 0.0` are Infinity (`%` NaN) in Ruby as well, so the
    // warning does not say it "cannot divide" (issue #4105). The result is what Ruby gives, also when
    // the stop mode stopped before the block gave it: `/` and `%` of JavaScript give the same.
    // A number the block got that is not finite (Infinity, -Infinity, NaN: `(7.5 / 0) / 0`, `@inf = 7.5 / 0` then
    // `@inf / 0`) is a Float of Ruby, which divides by 0 as a decimal does: `Float::INFINITY / 0` is Infinity
    // (issues #4174, #4175), and so is the text of Infinity (`@q = 1e400`). Only on the left: the check does not
    // tell a division by NaN or by Infinity.
    const isFloat = (value) => isRubyNumber(value) || typeof value === 'number' || isInfinityText(value);
    const decimal = !stops && isFloat(left) && isRubyNumber(right);
    const result = decimal
        ? String(operation === 'mod' ? Number(left) % Number(right) : Number(left) / Number(right))
        : String(event.values.result);
    let note = null;
    let rubyStops = stops;
    // The side that is a string not a number (`"abc" / 0`): Ruby does not divide it by 0 at all (issue #4129).
    // Only a string: a number the block got is a Float of Ruby, also Infinity and NaN (`(7.5 / 0) / 0`).
    const isText = (value) => typeof value === 'string' && !isRubyNumber(value) && !isInfinityText(value);
    // true and false (`(1 < 2) / 0`) are not numbers in Ruby either, and have neither / nor % (issue #4175).
    const isBoolean = (value) => typeof value === 'boolean';
    let notNumber = null;
    let notNumberKind = null;
    if (isText(left) || isBoolean(left)) notNumber = 'left';
    else if (isText(right) || isBoolean(right)) notNumber = 'right';
    const notNumberValue = notNumber ? (notNumber === 'left' ? left : right) : null;
    if (notNumber) notNumberKind = isBoolean(notNumberValue) ? 'boolean' : 'string';
    if (stops) note = { message: messages.rubyZeroDivisionError, values: { operation } };
    if (decimal) note = { message: messages.rubyDecimalDivision, values: { operation, result } };
    if (notNumberKind === 'boolean') {
        const value = String(notNumberValue);
        // `true / 0` and `true % 0` of Ruby stop with NoMethodError, `7 / false` with TypeError.
        note =
            notNumber === 'left'
                ? {
                      message: messages.rubyBooleanNoMethodError,
                      values: { value, method: OPERATORS[operation] },
                  }
                : { message: messages.rubyBooleanTypeError, values: { value } };
        rubyStops = true;
    } else if (notNumber === 'left' && operation === 'divide') {
        // A string has no `/`: `"abc" / 0` of Ruby stops with NoMethodError.
        note = { message: messages.rubyNoMethodError, values: { method: '/' } };
        rubyStops = true;
    } else if (notNumber === 'right') {
        // `7 / "abc"` of Ruby stops with TypeError: a number is not divided by a string.
        note = { message: messages.rubyTextNotNumber, values: {} };
        rubyStops = true;
    } else if (notNumber === 'left' && left.includes('%')) {
        // `"%d" % 0` of Ruby is "0" but `"50%" % 0` stops: do not say that Ruby goes on (as C4, issue #4709).
        rubyStops = true;
    }
    // `"abc" % 0` of Ruby is format, which gives "abc" and goes on: it has no word of how Ruby does it.
    return {
        message: messages.divisionByZero,
        values: { operation, result, decimal: decimal ? 'yes' : 'no' },
        expression: calculationText(event.values),
        note,
        rubyStops,
        notNumber,
        notNumberKind,
        notNumberValue,
        operator: OPERATORS[operation],
        leftInteger: isRubyInteger(left),
    };
};

/** The most characters of a string that a warning shows as what Ruby gives (`"abc" * 1000`). */
const RUBY_TEXT_LIMIT = 30;

/**
 * A string Ruby gives, in quotes and cut when it is long.
 * @param {string} text - The string (its start is enough when it is long).
 * @returns {string} The string to show.
 */
const shownRubyText = (text) => {
    if (text.length <= RUBY_TEXT_LIMIT) return rubyQuote(text);
    // Do not leave the first half of a character of two code units (an emoji) at the end.
    const start = text.slice(0, RUBY_TEXT_LIMIT).replace(/[\uD800-\uDBFF]$/, '');
    return rubyQuote(`${start}…`);
};

/**
 * What Ruby does with a calculation that has a string which is not a number (C4). It differs by the
 * operator and the side: a string has no `-` and `/`, but `*` repeats it, `%` is format and `+` joins strings.
 * @param {object} values - The values of the violation.
 * @param {string} values.operation - The calculation (`add`, `subtract`, `multiply`, `divide`, `mod`).
 * @param {*} values.left - The value on the left.
 * @param {*} values.right - The value on the right.
 * @param {Array<string>} values.notNumber - The sides that are a string not a number (`left`, `right`).
 * @returns {object} The `note`, `rubyStops` and `exception` (what the run of the Ruby tab tells).
 */
const rubyTextCalculation = ({ operation, left, right, notNumber }) => {
    const stops = (name, message, note = { message: messages.rubyTextNotNumber, values: {} }) => ({
        note,
        rubyStops: true,
        exception: { name, message },
    });
    const goesOn = (ruby) => ({
        note: { message: messages.rubyTextResult, values: { operation, known: 'yes', ruby: shownRubyText(ruby) } },
        rubyStops: false,
        exception: RUNTIME_ERROR,
    });
    // The class of a value in the words of Ruby (true and false are told by themselves).
    const kindOf = (value) => {
        if (typeof value === 'boolean') return String(value);
        return isRubyInteger(value) ? 'Integer' : 'Float';
    };
    const isRightText = notNumber.includes('right');
    if (!notNumber.includes('left')) {
        // true and false on the left are not told apart yet (issue #4187).
        if (typeof left === 'boolean') return stops('TypeError', null);
        return stops('TypeError', `String can't be coerced into ${kindOf(left)}`);
    }
    if (operation === 'add') {
        if (isRightText) return goesOn(`${left}${right}`);
        return stops('TypeError', `no implicit conversion of ${kindOf(right)} into String`);
    }
    if (operation === 'mod') {
        if (!left.includes('%')) return goesOn(left);
        // `"%d" % 2` is "2" but `"50%" % 2` stops: `rubyStops` keeps the words from saying that Ruby goes on.
        return {
            note: { message: messages.rubyTextResult, values: { operation, known: 'no', ruby: '' } },
            rubyStops: true,
            exception: RUNTIME_ERROR,
        };
    }
    if (operation === 'multiply') {
        if (isRightText || typeof right === 'boolean') {
            return stops('TypeError', `no implicit conversion of ${isRightText ? 'String' : right} into Integer`);
        }
        const count = Math.trunc(Number(right));
        if (count < 0 || !Number.isFinite(count)) {
            const isFinite = Number.isFinite(count);
            const name = isFinite ? 'ArgumentError' : 'FloatDomainError';
            return stops(name, isFinite ? 'negative argument' : String(count), {
                message: messages.rubyTextRepeatError,
                values: { count: String(right), exception: name },
            });
        }
        // Only as many as are shown: the count can be very large.
        return goesOn(left.repeat(Math.min(count, RUBY_TEXT_LIMIT + 1)));
    }
    const method = OPERATORS[operation];
    return stops('NoMethodError', `undefined method '${method}' for an instance of String`, {
        message: messages.rubyTextNoMethodError,
        values: { method },
    });
};

DESCRIBERS.textInCalculation = (event, { targets, version }) => {
    const { left, right, notNumber } = event.values;
    const target = targets.target;
    const indexed = notNumber.includes('left')
        ? indexedByAddBlock(target && target.blocks, commentsOf(target), event.blockId)
        : null;
    if (indexed) {
        // It is the index the student wrote, so tell it as an index that is not a number (C2).
        return {
            ...DESCRIBERS.indexNotInteger(indexEventOf(indexed, left), { targets, version }),
            checkId: 'C2',
        };
    }
    const shown = notNumber.map((side) => rubyValue(side === 'left' ? left : right));
    return {
        message: messages.textInCalculation,
        values: { count: shown.length === 2 ? 'two' : 'one', first: shown[0], second: shown[1] || '' },
        expression: calculationText(event.values),
        ...rubyTextCalculation(event.values),
    };
};

/**
 * What `.to_i` of Ruby gives for a string: the integer of the digits at its start (`"12abc"`
 * is 12, `" -3x"` is -3, `"1_000"` is 1000), or 0.
 * @param {string} text - The string.
 * @returns {number} The integer.
 */
const rubyToI = (text) => {
    const match = /^\s*([+-]?\d+(?:_\d+)*)/.exec(text);
    return match ? Number(match[1].replace(/_/g, '')) : 0;
};

DESCRIBERS.textToInteger = (event) => {
    const { source, value, result } = event.values;
    const shown = rubyValue(String(value));
    const described = {
        message: messages.textToInteger,
        values: { source: source === 'input' ? 'input' : 'call', value: shown, result: String(result) },
        note: null,
    };
    if (source === 'input') {
        // `console.gets.to_i` reads the digits at the start as Ruby does, so Ruby gives 0 as well.
        return { ...described, expression: 'console.gets.to_i' };
    }
    if (source === 'floor') {
        return {
            ...described,
            expression: `${shown}.floor`,
            note: { message: messages.rubyNoMethodError, values: { method: 'floor' } },
            rubyStops: true,
        };
    }
    const ruby = rubyToI(String(value));
    return {
        ...described,
        expression: `${shown}.to_i`,
        note: ruby === 0 ? null : { message: messages.rubyToI, values: { ruby: String(ruby) } },
    };
};

DESCRIBERS.sqrtOfNegative = (event) => {
    const { value, result } = event.values;
    return {
        message: messages.sqrtOfNegative,
        values: { value: String(value), result: String(result) },
        expression: `Math.sqrt(${value})`,
        note: { message: messages.rubyDomainError, values: {} },
        rubyStops: true,
    };
};

// What `rand(n)` of Ruby gives by the size of n: tell one value as the value, not "0 to 0" (#4131).
const RUBY_RANDOM_KINDS = ['decimal', 'zero', 'pair'];

DESCRIBERS.randomBelowOne = (event) => {
    const { n, to } = event.values;
    // Kernel#rand of Ruby takes the integer of the size of n: 0 gives a decimal, -5 gives 0 to 4.
    const size = Math.trunc(Math.abs(Number(n)));
    return {
        message: messages.randomBelowOne,
        values: { n: String(n), to: shownRandomEnd(to), range: randomRangeOf(to) },
        expression: `rand(${n})`,
        note: {
            message: messages.rubyRandom,
            values: { n: String(n), kind: RUBY_RANDOM_KINDS[size] || 'integer', to: String(size - 1) },
        },
    };
};

/** The marker the conversion puts on the block of `clone` (ruby-to-blocks-converter/control.js). */
const CLONE_MARKER = '@ruby:method:clone';

DESCRIBERS.cloneLimit = (event, { targets }) => {
    const { name, limit } = event.values;
    const isClone = hasMarker(targets.target, event.blockId, (marker) => marker === CLONE_MARKER);
    return {
        message: messages.cloneLimit,
        values: { limit: String(limit) },
        expression: isClone ? 'clone' : `create_clone(${rubyQuote(String(name))})`,
        note: null,
    };
};

/** How the Ruby tab writes the blocks of C10, with the name they got (`%s`). */
const NAME_CALLS = {
    looks_switchcostumeto: 'switch_costume(%s)',
    looks_switchbackdropto: 'switch_backdrop(%s)',
    looks_switchbackdroptoandwait: 'switch_backdrop_and_wait(%s)',
    sound_play: 'play(%s)',
    sound_playuntildone: 'play_until_done(%s)',
    event_broadcast: 'broadcast(%s)',
    event_broadcastandwait: 'broadcast_and_wait(%s)',
    motion_goto: 'go_to(%s)',
    motion_glideto: 'glide(%s, secs: …)',
    motion_pointtowards: 'point_towards(%s)',
    control_create_clone_of: 'create_clone(%s)',
    sensing_touchingobject: 'touching?(%s)',
    sensing_distanceto: 'distance(%s)',
    sensing_of: 'sprite(%s)',
};

DESCRIBERS.nameNotFound = (event) => {
    const { kind, name, result } = event.values;
    const shown = rubyQuote(String(name));
    const call = NAME_CALLS[event.opcode] || '%s';
    const hasResult = typeof result !== 'undefined';
    return {
        message: messages.nameNotFound,
        values: { kind, name: shown, result: hasResult ? 'value' : 'none', value: hasResult ? String(result) : '' },
        expression: call.replace('%s', shown),
        note: null,
    };
};

/** The start of the markers the conversion puts on the list blocks of a hash (`@ruby:hash:get:sym`). */
const HASH_MARKER = '@ruby:hash:';

/** The blocks that put a hash in its lists (`@h = {a: 1}`, `@h = {}`, `@h[:a] = 1`). */
const HASH_WRITES = ['data_addtolist', 'data_insertatlist', 'data_replaceitemoflist', 'data_deletealloflist'];

/**
 * The block in an input of a block (`INDEX`, `ITEM`).
 * @param {object} blocks - The blocks of the target.
 * @param {object} block - The block.
 * @param {string} name - The name of the input.
 * @returns {?object} The block in the input.
 */
const inputBlockOf = (blocks, block, name) => {
    const input = block && block.inputs && block.inputs[name];
    return input && input.block ? blocks.getBlock(input.block) : null;
};

/** A key that is taken for a symbol when the conversion did not mark it (`:x`, `:ok?`). */
const PLAIN_SYMBOL = /^:[\p{L}_][\p{L}\p{N}_]*[?!]?$/u;

/**
 * The text of a key in the lists of a hash as Ruby writes it: `:x`, `:"a b"` or `"x"`.
 * @param {string} key - The text (`:x` for a symbol).
 * @param {boolean} symbol - Whether it is a symbol.
 * @returns {string} The key.
 */
const rubyHashKeyText = (key, symbol) => {
    if (!symbol) return rubyQuote(key);
    return key.startsWith(':') ? NAMES.symbolToCode(key.slice(1)) : key;
};

/**
 * A key of a hash as Ruby writes it: `:x` for a symbol (the lists keep it as the text `:x`; `:"a b"` when it
 * needs quotes), `"x"` for a string.
 * @param {?object} block - The `text` block of the key.
 * @param {?boolean} isSymbol - Whether the conversion marked the key a symbol (null when it is not marked).
 * @returns {?string} The key, or null when it is not a text written in the code.
 */
const rubyHashKey = (block, isSymbol) => {
    const field = block && block.opcode === 'text' && block.fields && block.fields.TEXT;
    if (!field) return null;
    const key = String(field.value);
    return rubyHashKeyText(key, isSymbol === null ? PLAIN_SYMBOL.test(key) : isSymbol);
};

/**
 * Whether `@h[:k] = v` writes a symbol key: the first of its blocks is marked `@ruby:hash:set:sym` or
 * `@ruby:hash:set:str`. It is the push of the value, three blocks before the push of the key; in the projects
 * saved before issue #4930, it is the delete of the old value, two blocks before.
 * @param {object} target - The target the block ran on.
 * @param {object} pushKey - The block that pushes the key (`@ruby:hash:set:push:key`).
 * @returns {?boolean} true for a symbol, false for a string, null when it is not known.
 */
const isSymbolKeyOfSet = (target, pushKey) => {
    let block = pushKey;
    for (let i = 0; i < 3 && block && block.parent; i++) {
        block = target.blocks.getBlock(block.parent);
        const set = markersOfBlock(target, block)
            .map((marker) => /^@ruby:hash:set:(sym|str)$/.exec(marker))
            .find(Boolean);
        if (set) return set[1] === 'sym';
    }
    return null;
};

/** The blocks that give a string of Ruby, also when it looks like a number (`answer` is `"5"`). */
const STRING_REPORTERS = ['sensing_answer', 'operator_join', 'operator_letter_of'];

/**
 * Whether the Ruby tab writes a value as a string (`"abc"`, `""`), not as a number (`5`). The text Infinity is
 * told as a number, as in a division (`isInfinityText`).
 * @param {*} value - The value.
 * @returns {boolean} true for a string.
 */
const isStringOfRuby = (value) =>
    typeof value === 'string' && !isInfinityText(value) && NAMES.nosToCode(rubyQuote(value)) === rubyQuote(value);

/**
 * Whether a block puts a string in a variable (`@a = "abc"`, `@a = answer`). A symbol counts as one:
 * `:abc["x"]` of Ruby reads its text.
 * @param {object} owner - The target of the block.
 * @param {object} setter - The block that sets or changes the variable.
 * @returns {?boolean} null when only the run tells it (a variable put in another one).
 */
const putsString = (owner, setter) => {
    if (setter.opcode === 'data_changevariableby') return false;
    const block = inputBlockOf(owner.blocks, setter, 'VALUE');
    if (!block) return null;
    if (block.opcode === 'text' && block.fields && block.fields.TEXT) {
        const text = block.fields.TEXT.value;
        // The setter tells `@a = 1e400` from `@a = "Infinity"`, as the Ruby tab does (issue #4718)
        if (isInfinityText(text)) return !markersOfBlock(owner, setter).includes(`${NUMBER_MARKER_PREFIX}VALUE`);
        return isStringOfRuby(text);
    }
    if (STRING_REPORTERS.includes(block.opcode)) return true;
    return markersOfBlock(owner, block).some((marker) => marker.startsWith('@ruby:symbol:')) ? true : null;
};

/**
 * What the program puts in the variable of the name of a hash that is never made: Ruby's `@a[:x]` stops
 * with TypeError after `@a = 5`, and with NoMethodError when `@a` is never set (nil). `@a["x"]` after
 * `@a = "abc"` does not stop.
 * @param {?object} owner - The target the hash is on.
 * @param {string} name - The name of the variable, without `@`.
 * @returns {string} `'nil'` when no block sets the variable, `'string'` or `'value'` (anything else).
 */
const kindOfVariable = (owner, name) => {
    const all = owner && owner.blocks && owner.blocks._blocks;
    const variables = Object.values((owner && owner.variables) || {}).filter(
        (v) => v && v.type === '' && v.name === name,
    );
    const ids = variables.map((v) => v.id);
    if (!all || ids.length === 0) return 'nil';
    const setters = Object.values(all).filter(
        (block) =>
            block &&
            (block.opcode === 'data_setvariableto' || block.opcode === 'data_changevariableby') &&
            block.fields &&
            block.fields.VARIABLE &&
            ids.includes(block.fields.VARIABLE.id),
    );
    if (setters.length === 0) return 'nil';
    // When the blocks do not agree or do not tell, the value the variable has now does.
    const kinds = new Set(setters.map((setter) => putsString(owner, setter)));
    const [kind] = kinds;
    const isString = kinds.size === 1 && kind !== null ? kind : variables.some((v) => isStringOfRuby(v.value));
    return isString ? 'string' : 'value';
};

/**
 * The Ruby name of a hash from one of its lists: `h` for a local one (its `@ruby:lvar` marker or its list
 * `__hash_h_keys__1_`), `@h` on a sprite and `$h` on the stage (`_hash_h_keys_`).
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {object} field - The LIST field of a block of the hash.
 * @param {Array<string>} markers - The markers of the block.
 * @returns {?object} `{name, owner}`, or null when the list is not one of a hash.
 */
const hashOfList = (targets, field, markers) => {
    const found = findVariable(targets, { id: field.id, name: field.value, type: 'list' });
    const listName = found ? found.variable.name : String(field.value);
    const owner = found ? found.owner : targets.target;
    const lvar = markers.map((marker) => /^@ruby:lvar:([^:]+):/.exec(marker)).find(Boolean);
    if (lvar) return { name: lvar[1], owner, local: true };
    const local = /^__hash_(.+)_(?:keys|values)__\d+_$/.exec(listName);
    if (local) return { name: local[1], owner, local: true };
    const hash = /^_hash_(.+)_(?:keys|values)_$/.exec(listName);
    if (!hash) return null;
    return { name: `${owner && owner.isStage ? '$' : '@'}${hash[1]}`, owner, local: false };
};

/**
 * Whether the program puts a hash in the keys list of a hash: a hash literal or a write of a key. A hash of
 * the stage (`$h`) can be made by another sprite, so it is taken as made.
 * @param {?object} owner - The target the keys list is on.
 * @param {string} keysId - The id of the keys list.
 * @returns {boolean} true when the hash is made, or when it is not known.
 */
const isHashMade = (owner, keysId) => {
    const all = owner && owner.blocks && owner.blocks._blocks;
    if (!all || owner.isStage) return true;
    return Object.values(all).some(
        (block) =>
            block &&
            HASH_WRITES.includes(block.opcode) &&
            block.fields &&
            block.fields.LIST &&
            block.fields.LIST.id === keysId,
    );
};

/**
 * The hash a list of the snapshot of the VM belongs to. Both of its lists must be there: a list the student
 * named `@_hash_h_keys_` is not one of a hash.
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {object} list - The list (`id` and `name`).
 * @returns {?object} The Ruby name of the hash (`name`), `part` (`keys` or `values`), `keysId`, `valuesId`, and
 *     `made`: whether a hash is put in it (`@a = 5` then `@a[:x]` is not). Null when it is not one of a hash.
 */
const rubyHashOfList = (targets, list) => {
    const names = /^(__?hash_.+_)(keys|values)(__\d+_|_)$/.exec(list.name);
    const hash = names && hashOfList(targets, { id: list.id, value: list.name }, []);
    if (!hash) return null;
    const [, head, part, tail] = names;
    const idOf = (wanted) => {
        const variables = Object.values((hash.owner && hash.owner.variables) || {});
        const variable = variables.find((v) => v.type === 'list' && v.name === `${head}${wanted}${tail}`);
        return variable ? variable.id : null;
    };
    const keysId = idOf('keys');
    const valuesId = idOf('values');
    if (!keysId || !valuesId) return null;
    return { name: hash.name, part, keysId, valuesId, made: hash.local || isHashMade(hash.owner, keysId) };
};

/**
 * The words of a violation in a hash (`@h[:x]`, `@h[:x] = 1`). A key that is not in the hash reaches the
 * blocks as the index 0: reading it (`@h[:x]`) is nil in Ruby, putting it (`@h[:x] = 1`) adds the key, as
 * the blocks do, so that is not told. A new key of a hash that is full (C8) is told once, by its key.
 * @param {object} event - The violation event.
 * @param {object} targets - The sprite (`target`) and the stage (`stage`).
 * @param {object} block - The block of the violation.
 * @param {Array<string>} markers - The markers of the block.
 * @returns {?object} The warning, or null when it is not a mistake to tell.
 */
const describeHashViolation = (event, targets, block, markers) => {
    const blocks = targets.target.blocks;
    const marker = markers.find((m) => m.startsWith(HASH_MARKER));
    const get = /^@ruby:hash:get:(sym|str)$/.exec(marker);
    if (get && event.message === 'indexOutOfRange' && event.values.operation === 'read') {
        const lookup = inputBlockOf(blocks, block, 'INDEX');
        const keysField = lookup && lookup.opcode === 'data_itemnumoflist' && lookup.fields && lookup.fields.LIST;
        const key = keysField ? rubyHashKey(inputBlockOf(blocks, lookup, 'ITEM'), get[1] === 'sym') : null;
        const hash = keysField ? hashOfList(targets, keysField, markers) : null;
        if (key === null || !hash) return null;
        const expression = `${hash.name}[${key}]`;
        if (!hash.local && !isHashMade(hash.owner, keysField.id)) {
            const kind = kindOfVariable(hash.owner, hash.name.slice(1));
            // `"abc"["x"]` of Ruby is nil and `"abc"["b"]` is "b"; `"abc"[:x]` stops with TypeError.
            const isTextInString = kind === 'string' && get[1] === 'str';
            return {
                message: messages.notAHash,
                values: { name: hash.name, example: '{}' },
                expression,
                name: hash.name,
                note: { message: isTextInString ? messages.rubyStringKey : messages.rubyNotAHash, values: {} },
                rubyStops: !isTextInString,
                // `@a = 5` then `@a[:x]` is TypeError; `@a[:x]` with `@a` never set is `nil[:x]`, NoMethodError.
                notAHash: kind,
            };
        }
        return {
            message: messages.hashKeyNotFound,
            values: { name: hash.name, key },
            expression,
            name: hash.name,
            note: { message: messages.rubyNil, values: {} },
            hashKey: key,
        };
    }
    if (marker === '@ruby:hash:set:push:key' && event.message === 'listLimit') {
        const key = rubyHashKey(inputBlockOf(blocks, block, 'ITEM'), isSymbolKeyOfSet(targets.target, block));
        const hash = block.fields && block.fields.LIST ? hashOfList(targets, block.fields.LIST, markers) : null;
        if (key === null || !hash) return null;
        const { length, limit } = event.values;
        return {
            message: messages.hashLimit,
            values: { name: hash.name, key, length: String(length), limit: String(limit) },
            expression: `${hash.name}[${key}] = …`,
            name: hash.name,
            note: { message: messages.rubyHashNoLimit, values: {} },
        };
    }
    return null;
};

/**
 * What a violation the VM reported means in the Ruby mode, ready to be put in words.
 * @param {object} event - The `SMALRUBY_RUNTIME_CHECK_VIOLATION` event of the VM.
 * @param {object} [options] - The options.
 * @param {?object} [options.target] - The target the block ran on (its `blocks`, `comments`
 *     and `variables`, to write the names as Ruby does).
 * @param {?object} [options.stage] - The stage (its variables and lists are `$` in Ruby).
 * @param {?string} [options.version] - The Ruby version the Ruby tab writes (`'1'`: an array is
 *     `list("$a")` and its indexes start at 1; v2 when it is not given).
 * @returns {?object} The warning (`checkId`, `blockId`, the message and its values, `note`:
 *     how Ruby does it, or null, and `rubyStops`: whether Ruby itself stops there), or null when
 *     the check has no words in the GUI, or it is not a mistake: in a hash (`describeHashViolation`), or the name
 *     of a symbol that is not put yet (`@s.to_s` before `@s = :ok`).
 */
const describeRubyViolation = (event, { target = null, stage = null, version = null } = {}) => {
    const describe = event && DESCRIBERS[event.message];
    if (!describe || !event.values) return null;
    const block = target && target.blocks && event.blockId ? target.blocks.getBlock(event.blockId) : null;
    const markers = markersOfBlock(target, block);
    let described;
    if (markers.some((marker) => marker.startsWith(HASH_MARKER))) {
        described = describeHashViolation(event, { target, stage }, block, markers);
        if (!described) return null;
    } else if (event.message === 'indexOutOfRange' && markers.includes('@ruby:symbol:var')) {
        // `@s.to_s` / `say(@s)` read the name of the symbol of `@s` in the list `$_symbols_`, which the student
        // did not write. Before `@s = :ok` there is no name: "", as `nil.to_s` of Ruby, so it is not told.
        return null;
    } else {
        described = describe(event, { targets: { target, stage }, version });
    }
    return {
        checkId: event.checkId,
        blockId: event.blockId || null,
        rubyStops: false,
        ...described,
    };
};

/**
 * The words of a warning of the Ruby mode, without the mark and the line number the console
 * adds: what Smalruby did, then how Ruby does it.
 * @param {object} described - What `describeRubyViolation` gives.
 * @param {object} intl - The intl object of react-intl.
 * @param {object} [options] - The options.
 * @param {boolean} [options.stopped] - A run of the Ruby tab stopped the program at the warning:
 *     the words say it stopped there instead of how it goes on (Issue #2945), and, where Ruby
 *     itself goes on, that the stop mode stopped it (Issue #4052).
 * @returns {string} The words.
 */
const rubyRuntimeWarningText = (described, intl, { stopped = false } = {}) => {
    const stoppedValue = stopped ? 'yes' : 'no';
    let text;
    if (described.expression) {
        text = intl.formatMessage(described.message, {
            ...described.values,
            expression: described.expression,
            stopped: stoppedValue,
        });
    } else {
        const name = described.name || intl.formatMessage(messages.aString);
        text = intl.formatMessage(described.message, {
            ...described.values,
            stopped: stoppedValue,
            name,
            expression: described.index === null ? name : `${name}[${described.index}]`,
        });
    }
    const append = (warning, note) => intl.formatMessage(messages.withNote, { warning, note });
    const goesOnInRuby = stopped && !described.rubyStops;
    // "It stopped" and then "In Ruby, it is nil" would not agree without saying why it stopped.
    if (goesOnInRuby) text = append(text, intl.formatMessage(messages.stoppedRubyGoesOn));
    const { note } = described;
    if (note) {
        const name = described.name || intl.formatMessage(messages.aString);
        text = append(text, intl.formatMessage(note.message, { name, example: `${name}[-1]`, ...note.values }));
    }
    const exception = goesOnInRuby ? rubyExceptionOf(described).name : null;
    if (exception === 'IndexError') text = append(text, intl.formatMessage(messages.stoppedIndexError));
    if (exception === 'KeyError') text = append(text, intl.formatMessage(messages.stoppedKeyError));
    return text;
};

/**
 * The exception a run of the Ruby tab tells when it stops at a warning: the exception of Ruby for the same
 * kind of mistake (`ZeroDivisionError`, `IndexError`, ...) and what Ruby says with it, so that the
 * name can be looked up in a book of Ruby. A check that Ruby does not stop at is `RuntimeError`,
 * what `raise "..."` stops with.
 * @param {object} described - What `describeRubyViolation` gives.
 * @returns {{name: string, message: ?string}} The name of the exception, and what Ruby says (null
 *     when it depends on more than the warning knows).
 */
const rubyExceptionOf = (described) => {
    const { values = {} } = described;
    switch (described.checkId) {
        case 'C1': {
            // `@h[:x]` of Ruby is nil, `@h.fetch(:x)` stops: as IndexError of an array.
            if (described.hashKey) return { name: 'KeyError', message: `key not found: ${described.hashKey}` };
            // `5[:x]` and `"abc"[:x]` stop with TypeError, `nil[:x]` (a variable never set) with NoMethodError.
            if (described.notAHash === 'nil')
                return { name: 'NoMethodError', message: "undefined method '[]' for nil" };
            // `"abc"["x"]` of Ruby does not stop, and a string has no `fetch` to name.
            if (described.notAHash && !described.rubyStops) return RUNTIME_ERROR;
            if (described.notAHash) return { name: 'TypeError', message: null };
            // `"abc"[5]` of Ruby is nil: a string has no `fetch` to name.
            if (values.kind === 'string') return RUNTIME_ERROR;
            if (described.rubyStops) {
                // As `a[-4] = x` and `a.insert(-5, x)` of Ruby stop.
                return {
                    name: 'IndexError',
                    message: `index ${described.index} too small for array; minimum: ${described.minimum}`,
                };
            }
            // As `Array#fetch` says it: `a[5]` of Ruby is nil, `a.fetch(5)` stops.
            const length = Number(values.length);
            const index = Number(described.index);
            // `a.fetch(-1)` of Ruby is the last item: fetch does not stop where Ruby counts from the end.
            if (Number.isInteger(index) && index < 0 && index >= -length) return RUNTIME_ERROR;
            return {
                name: 'IndexError',
                message: `index ${described.index} outside of array bounds: ${-length}...${length}`,
            };
        }
        case 'C2':
            if (described.note && described.note.message === messages.rubyIndexTypeError) {
                return { name: 'TypeError', message: 'no implicit conversion of String into Integer' };
            }
            return RUNTIME_ERROR;
        case 'C3':
            if (described.notNumberKind === 'boolean') {
                const value = String(described.notNumberValue);
                if (described.notNumber === 'left') {
                    return {
                        name: 'NoMethodError',
                        message: `undefined method '${described.operator}' for ${value}`,
                    };
                }
                const kind = described.leftInteger ? 'Integer' : 'Float';
                return { name: 'TypeError', message: `${value} can't be coerced into ${kind}` };
            }
            if (described.notNumber === 'left') {
                // `%` of a string is format: it goes on, or it depends on the string (`"50%" % 0`).
                if (described.operator !== '/') return RUNTIME_ERROR;
                return { name: 'NoMethodError', message: "undefined method '/' for an instance of String" };
            }
            if (described.notNumber === 'right') {
                const kind = described.leftInteger ? 'Integer' : 'Float';
                return { name: 'TypeError', message: `String can't be coerced into ${kind}` };
            }
            // A decimal does not stop: `7.5 / 0` of Ruby is Infinity.
            return described.rubyStops ? { name: 'ZeroDivisionError', message: 'divided by 0' } : RUNTIME_ERROR;
        case 'C4':
            return described.exception;
        case 'C5':
            if (described.expression && described.expression.endsWith('.floor')) {
                return { name: 'NoMethodError', message: "undefined method 'floor' for an instance of String" };
            }
            // `.to_i` of Ruby does not stop: it reads the digits at the start (`"abc".to_i` is 0).
            return RUNTIME_ERROR;
        case 'C6':
            return { name: 'Math::DomainError', message: 'Numerical argument is out of domain - "sqrt"' };
        default:
            // C7 too: `rand(n)` of Ruby does not stop when n is less than 1 (`rand(0)` gives a decimal).
            return RUNTIME_ERROR;
    }
};

export {
    describeRubyViolation,
    markersOfBlock,
    rubyArgumentName,
    rubyExceptionOf,
    rubyHashKeyText,
    rubyHashOfList,
    rubyRuntimeWarningText,
    rubyToI,
    rubyValue,
    rubyVariableName,
};
