// === Smalruby: This file is Smalruby-specific (the errors of right Ruby that has no block) ===
/**
 * `@h[@k]`, `@h.delete(:a)`, `@a.delete(1)` and `@s == nil` are right in Ruby, so "the wrong instruction, check
 * the spelling" does not help. These errors tell that Smalruby cannot use the line and what to write instead,
 * or that there is nothing to write instead (issue #4909). Which lines are errors is decided by the callers.
 */
import { defineMessages } from 'react-intl';
import { Variable } from './constants';
import { RubyToBlocksConverterError } from './errors';
import { nodeTypeName } from './node-walk';

const messages = defineMessages({
    hashDelete: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nThere is no way to delete only one key of a hash. To delete all of them, write { EMPTY }.',
        description: 'Error message when a key is deleted from a hash, such as @h.delete(:a). EMPTY is @h = {}',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashDelete',
    },
    hashClear: {
        defaultMessage: '"{ SOURCE }" cannot be used in Smalruby.\nTo delete everything in a hash, write { EMPTY }.',
        description: 'Error message for clear of a hash. EMPTY is @h = {}',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashClear',
    },
    hashAdd: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTo add a key and a value to a hash, write it like { NAME }[:b] = 2.',
        description: 'Error message when something is added to a hash as to an array, such as @h.push(1)',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashAdd',
    },
    hashFind: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTo check whether a hash has a key, write it like { NAME }.key?(:a).',
        description: 'Error message for a method that looks for a key of a hash, such as @h.include?(:a)',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashFind',
    },
    hashItems: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nUse it on only the keys or only the values of a hash' +
            ' (e.g. { NAME }.keys.{ CALL } or { NAME }.values.{ CALL }).',
        description: 'Error message for a method of an array used on a hash, such as @h.sort. CALL is sort',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashItems',
    },
    hashValue: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTake one value out of the hash and use it on that (e.g. { NAME }[:a].{ CALL }).',
        description:
            'Error message for a method of a string or a number used on a hash, such as @h.upcase. CALL is upcase',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashValue',
    },
    hashKeyRead: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nThe key in [ ] can only be one written directly, like :a or "a" (e.g. { NAME }[:a]).' +
            '\nTo look at all of them in order, use { NAME }.each do |k, v| (k is the key and v is the value).',
        description: 'Error message when a hash is read with a variable or a number as the key, such as @h[@k]',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashKeyRead',
    },
    hashKeyWrite: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nThe key in [ ] can only be one written directly, like :a or "a" (e.g. { NAME }[:a] = 1).',
        description: 'Error message when a hash is set with a variable or a number as the key, such as @h[@k] = 2',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashKeyWrite',
    },
    hashOther: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nWhat a hash can use is { NAME }[:a], { NAME }[:a] = 1, { NAME }.keys, { NAME }.values, ' +
            '{ NAME }.length, { NAME }.empty?, { NAME }.key?(:a) and { NAME }.each do |k, v|.',
        description: 'Error message for another method of a hash that has no block, such as @h.fetch(:a)',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashOther',
    },
    instead: {
        defaultMessage: '"{ SOURCE }" cannot be used in Smalruby.\nWrite { EXAMPLE } instead.',
        description:
            'Error message for right Ruby that has another way to write it, such as @a.sort.length. EXAMPLE is @a.length',
        id: 'gui.smalruby3.rubyToBlocksConverter.instead',
    },
    arrayResultItem: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nWhat can be taken out is { ARRAY }.first and { ARRAY }.last.' +
            ' To look at the other items too, use { ARRAY }.each do |x|.',
        description:
            'Error message when an item is read by its number from the array that a method gives, ' +
            'such as @a.sort[1]. ARRAY is @a.sort',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayResultItem',
    },
    arrayResultEach: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.\nTo look at the items in order, use { ARRAY }.each do |x|.',
        description:
            'Error message for a method used on the array that another method gives, ' +
            'such as @h.values.include?(1). ARRAY is @h.values',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayResultEach',
    },
    arrayResultValue: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTake one item out of the array and use it on that (e.g. { ARRAY }.first.{ CALL }).',
        description:
            'Error message for a method of a string or a number used on the array that a method gives, ' +
            'such as @a.sort.upcase. ARRAY is @a.sort and CALL is upcase',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayResultValue',
    },
    arrayDelete: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nThere is no way to delete an item of an array by its value.' +
            ' To delete one by its number, write it like { NAME }.delete_at(0).',
        description: 'Error message when an item is deleted from an array by its value, such as @a.delete(1)',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayDelete',
    },
    arrayValue: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTake one item out of the array and use it on that (e.g. { NAME }[0].{ CALL }).',
        description:
            'Error message for a method of a string or a number used on an array, such as @a.upcase. CALL is upcase',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayValue',
    },
    arrayKeys: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nkeys and values are for a hash. To look at the items of an array in order, use { NAME }.each do |x|.',
        description: 'Error message for a method of a hash used on an array, such as @a.keys',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayKeys',
    },
    compareNil: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nNothing can be compared with nil. To check whether it is empty, first write { NAME } = "",' +
            ' and compare it with "", like { NAME } { OPERATOR } "".',
        description: 'Error message for a comparison with nil, such as @s == nil. OPERATOR is == or !=',
        id: 'gui.smalruby3.rubyToBlocksConverter.compareNil',
    },
    compareWhole: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nA whole array or hash cannot be compared.' +
            ' Compare what is in it one by one (e.g. @a[0] == 1 or @h[:a] == 1),' +
            ' or check whether it is empty (e.g. @a.empty? or @h.empty?).',
        description: 'Error message for a comparison with an array or a hash, such as @a == [1, 2]',
        id: 'gui.smalruby3.rubyToBlocksConverter.compareWhole',
    },
    compareOther: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nOnly numbers, strings, variables and expressions can be compared (e.g. @x == 1).',
        description: 'Error message for a comparison with a value that no block can hold, such as @s == self',
        id: 'gui.smalruby3.rubyToBlocksConverter.compareOther',
    },
});

const SCOPE_OF_READ_NODE_TYPE = {
    GlobalVariableReadNode: 'global',
    InstanceVariableReadNode: 'instance',
    LocalVariableReadNode: 'local',
};

/**
 * The value in parentheses (`@a.sort` of `(@a.sort)`).
 * @param {object} converter - The converter instance.
 * @param {?object} node - The prism node.
 * @returns {?object} The node without parentheses, or null when they do not hold one value.
 */
const withoutParentheses = (converter, node) => {
    while (nodeTypeName(node) === 'ParenthesesNode') {
        const statements = converter._parenthesesStatements(node);
        if (statements.length !== 1) return null;
        node = statements[0];
    }
    return node;
};

/**
 * The variable that a node reads (`@h`, `(@h)`). It is taken from the code, not from the block: `@h` and
 * `@_h_list_` may be the same list in the blocks, and are two names in Ruby (issue #1622).
 * @param {object} converter - The converter instance.
 * @param {?object} node - The prism node.
 * @returns {?{name: string, originalName: string, scope: string}} The variable, or null for another node.
 */
export const variableReadBy = function (converter, node) {
    node = withoutParentheses(converter, node);
    const scope = SCOPE_OF_READ_NODE_TYPE[nodeTypeName(node)];
    if (!scope) return null;
    const rubyName = String(node.name);
    return { name: scope === 'local' ? rubyName : rubyName.slice(1), originalName: rubyName, scope };
};

// A name that is also set to another value, or that is a block parameter too (`do |h|`): the line may be right.
export const isSetToAnotherValue = (use) => use.scalar || use.symbol || use.notSymbol;

/**
 * Whether the project has the lists of a hash with the name of a variable.
 * @param {object} converter - The converter instance.
 * @param {object} variable - The global or instance variable (`variableReadBy`).
 * @returns {boolean} true if it does.
 */
export const isHashOfProject = (converter, variable) =>
    converter._ownerHasVariable(
        variable.scope,
        converter._hashKeysListName(variable.originalName).replace(/^[$@]/, ''),
        Variable.LIST_TYPE,
    );

/**
 * Whether a variable may be a hash, for the words of a line that is an error anyway: a name that is a variable
 * in the project beside the hash, which this code does not set, is a hash here (issue #4909). To make a line
 * an error, `isHashReceiver` is needed.
 * @param {object} converter - The converter instance.
 * @param {?object} variable - The variable (`variableReadBy`).
 * @returns {boolean} true if it may be.
 */
export const mayBeHash = function (converter, variable) {
    if (converter.version < 2 || !variable) return false;
    const use = converter._settingUsesOf(variable);
    if (use && (use.arrayLiteral || isSetToAnotherValue(use))) return false;
    if (use && use.hash) return true;
    return (
        variable.scope !== 'local' &&
        converter._kindOfVariable(variable) !== 'list' &&
        isHashOfProject(converter, variable)
    );
};

/**
 * An error on a line, which quotes it as the error of a wrong instruction does.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node that has no block.
 * @param {object} message - One of the messages.
 * @param {object} [values] - The values of the message.
 * @param {?object} [detail] - The data for the words of the Japanese tab.
 * @returns {RubyToBlocksConverterError} The error.
 */
const errorOf = (converter, node, message, values = {}, detail = null) => {
    const source = converter._truncateSource(converter._getSource(converter._sourceNodeForError(node)));
    return new RubyToBlocksConverterError(
        node,
        converter._translator(message, { SOURCE: source, ...values }),
        detail,
    );
};

/**
 * A call without its receiver, to be written after another one (`join(",")`). A method that ends with `!`
 * changes a variable, so on an item or a value it is written without the `!`.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @returns {string} The Ruby of the call.
 */
const callWithoutReceiver = (converter, node) => {
    const name = node.name.replace(/!$/, '');
    return node.arguments_ ? `${name}(${converter._truncateSource(converter._getSource(node.arguments_))})` : name;
};

const HASH_MESSAGES = {
    '[]': messages.hashKeyRead,
    '[]=': messages.hashKeyWrite,
    delete: messages.hashDelete,
    'delete!': messages.hashDelete,
    delete_at: messages.hashDelete,
    clear: messages.hashClear,
    push: messages.hashAdd,
    '<<': messages.hashAdd,
    insert: messages.hashAdd,
    store: messages.hashAdd,
    index: messages.hashFind,
    'include?': messages.hashFind,
    'has_key?': messages.hashFind,
    'member?': messages.hashFind,
};
const ITEMS_METHODS = ['first', 'last', 'max', 'min', 'sort', 'sort!', 'join', 'reverse', 'reverse!'];
const VALUE_METHODS = [
    ...['upcase', 'downcase', 'lines', 'gsub', 'gsub!'],
    ...['to_i', 'round', 'abs', 'floor', 'ceil'],
];
ITEMS_METHODS.forEach((method) => {
    HASH_MESSAGES[method] = messages.hashItems;
});
VALUE_METHODS.forEach((method) => {
    HASH_MESSAGES[method] = messages.hashValue;
});

/**
 * The error of a call that a hash has no block for.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {string} name - The Ruby name of the hash (`@h`).
 * @returns {RubyToBlocksConverterError} The error.
 */
export const hashCallError = function (converter, node, name) {
    // `@h.first += 1` is not right in Ruby either
    if (nodeTypeName(node) !== 'CallNode') return converter._wrongInstructionError(node);
    // `@h[:a, :b]` has literal keys: what is wrong is not how they are written
    const hasTwoKeys = node.name === '[]' && node.arguments_ && node.arguments_.arguments_.length > 1;
    const known = Object.hasOwn(HASH_MESSAGES, node.name) && !hasTwoKeys;
    return errorOf(converter, node, known ? HASH_MESSAGES[node.name] : messages.hashOther, {
        NAME: name,
        EMPTY: `${name} = {}`,
        CALL: callWithoutReceiver(converter, node),
    });
};

/**
 * The error of a call that an array has no block for.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {string} name - The Ruby name of the array (`@a`).
 * @returns {RubyToBlocksConverterError} The error.
 */
export const arrayCallError = function (converter, node, name) {
    if (nodeTypeName(node) !== 'CallNode') return converter._wrongInstructionError(node);
    if (node.name === 'delete' || node.name === 'delete!') {
        return errorOf(converter, node, messages.arrayDelete, { NAME: name });
    }
    if (node.name === 'keys' || node.name === 'values') {
        return errorOf(converter, node, messages.arrayKeys, { NAME: name });
    }
    return errorOf(
        converter,
        node,
        messages.arrayValue,
        { NAME: name, CALL: callWithoutReceiver(converter, node) },
        { kind: 'wholeArray' },
    );
};

/**
 * What an array was before it was put in another order (`@a` of `@a.sort.reverse`), which has the same items.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the array.
 * @returns {object} The node.
 */
const beforeOrdering = (converter, node) => {
    const call = withoutParentheses(converter, node);
    const isOrdering = nodeTypeName(call) === 'CallNode' && (call.name === 'sort' || call.name === 'reverse');
    return isOrdering ? beforeOrdering(converter, call.receiver) : node;
};

/**
 * Whether the Ruby of an array can be used in an example with a method of an array. A variable set to
 * `@a.sort` has a text when the blocks run, so its `length` would be the number of the letters again.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the array.
 * @returns {boolean} true for a variable that the code does not set to another value, and for the `list` of a name.
 */
const isListInBlocks = (converter, node) => {
    const variable = variableReadBy(converter, node);
    if (variable) {
        const use = converter._settingUsesOf(variable);
        return !(use && isSetToAnotherValue(use));
    }
    const call = withoutParentheses(converter, node);
    return nodeTypeName(call) === 'CallNode' && !call.receiver && call.name === 'list';
};

/**
 * What to write instead of `length` / `include?` / `[0]` on the array that a method gives.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {string} array - The Ruby of the array (`@a.sort`).
 * @param {Array} args - The arguments.
 * @returns {?string} The Ruby, or null if there is none.
 */
const exampleOnArrayResult = (converter, node, array, args) => {
    const sourceOf = (n) => converter._truncateSource(converter._getSource(n));
    const argument = args.length === 1 ? sourceOf(node.arguments_.arguments_[0]) : null;
    if (node.name === '[]') return { 0: `${array}.first`, '-1': `${array}.last` }[argument] || null;

    const items = beforeOrdering(converter, node.receiver);
    const call = withoutParentheses(converter, items);
    const method = nodeTypeName(call) === 'CallNode' ? call.name : null;
    // The lines of a string are nowhere but in this array
    if (method === 'lines') return null;
    const isOfHash = method === 'keys' || method === 'values';
    if (!isOfHash && !isListInBlocks(converter, items)) return null;
    // `include?(nil)` and `key?([1])` have no block either
    if (args.some((arg) => converter.isNil(arg) || converter._isArray(arg) || converter._isHash(arg))) return null;
    const owner = sourceOf(isOfHash ? call.receiver : items);
    if (node.name === 'length') return `${owner}.length`;
    if (!isOfHash) return `${owner}.include?(${argument})`;
    // `key?` has no block for a number
    return method === 'keys' && !converter._isNumber(args[0]) ? `${owner}.key?(${argument})` : null;
};

/**
 * Reject a call on the array that a method gives (`@a.sort.length`, `@h.keys[1]`). When the blocks run, the array
 * is one text ("3 8"), so a block of a string would work on its letters without saying so (issue #4931). The
 * methods of an array take the text apart again, and `empty?` is right for the text too: they are not rejected.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {*} receiver - The receiver.
 * @param {Array} args - The arguments.
 * @throws {RubyToBlocksConverterError} for a call that would work on the letters.
 */
export const rejectCallOnArrayResult = function (converter, node, receiver, args) {
    if (node.block || !converter._isArrayReturnValue(receiver)) return;
    // What is wrong is the argument
    if (args.some((arg) => converter._isUnconvertedValue(arg))) return;

    const { name } = node;
    const array = converter._truncateSource(
        converter._getSource(withoutParentheses(converter, node.receiver) || node.receiver),
    );
    const isSymbol = args.length === 1 && converter._isPrimitive(args[0]) && args[0].type === 'sym';
    if (
        (name === 'length' && args.length === 0) ||
        (name === '[]' && args.length === 1 && !isSymbol) ||
        (name === 'include?' && args.length === 1)
    ) {
        const example = exampleOnArrayResult(converter, node, array, args);
        // An array has no symbols: the error of the symbol tells to write `.to_s`
        if (isSymbol && !(example && example.includes('.key?('))) return;
        if (example) throw errorOf(converter, node, messages.instead, { EXAMPLE: example });
        throw errorOf(converter, node, name === '[]' ? messages.arrayResultItem : messages.arrayResultEach, {
            ARRAY: array,
        });
    }
    if (isSymbol) return;
    if (name === 'delete') throw errorOf(converter, node, messages.arrayResultEach, { ARRAY: array });
    if (name === 'keys' || name === 'values') throw errorOf(converter, node, messages.arrayKeys, { NAME: array });
    if (VALUE_METHODS.includes(name)) {
        throw errorOf(converter, node, messages.arrayResultValue, {
            ARRAY: array,
            CALL: callWithoutReceiver(converter, node),
        });
    }
};

/**
 * The two sides of a comparison.
 * @param {object} node - The CallNode of the comparison.
 * @returns {Array<object>} The nodes.
 */
const sidesOf = (node) => [node.receiver, ...node.arguments_.arguments_];

/**
 * The hash whose key one side of a comparison reads (`@h[:a] == nil`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode of the comparison.
 * @returns {?object} The variable of the hash, or null.
 */
const hashWithKeyRead = (converter, node) =>
    sidesOf(node)
        .filter((side) => nodeTypeName(side) === 'CallNode' && side.name === '[]')
        .map((side) => variableReadBy(converter, side.receiver))
        .find((variable) => mayBeHash(converter, variable)) || null;

/**
 * The name to show in `@s = ""` and `@s == ""`: the variable that is compared, when the code may set it to a
 * string. A hash or an array would become two things of one name, and an argument cannot be changed.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode of the comparison.
 * @returns {string} The Ruby name.
 */
const nameToSetToString = (converter, node) => {
    const variable = sidesOf(node)
        .map((side) => variableReadBy(converter, side))
        .find(Boolean);
    if (!variable || variable.scope === 'local' || mayBeHash(converter, variable)) return '@x';
    const use = converter._settingUsesOf(variable);
    const isHashOrArray = Boolean(use) && (use.hash || use.list || use.arrayLiteral);
    return isHashOrArray || converter._kindOfVariable(variable) === 'list' ? '@x' : variable.originalName;
};

/**
 * The error of a comparison with a value that no block can hold.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode of the comparison.
 * @param {*} value - The value: the first side that `_isComparable` is false for.
 * @returns {RubyToBlocksConverterError} The error.
 */
export const comparisonError = function (converter, node, value) {
    // `nil.==` compares with nothing
    if (!node.arguments_) return converter._wrongInstructionError(node);
    if (converter.isNil(value) && (node.name === '==' || node.name === '!=')) {
        const hash = hashWithKeyRead(converter, node);
        if (hash) return errorOf(converter, node, messages.hashFind, { NAME: hash.originalName });
        return errorOf(converter, node, messages.compareNil, {
            NAME: nameToSetToString(converter, node),
            OPERATOR: node.name,
        });
    }
    // `@a[0]`, `@h[:a]` and `empty?` are Ruby of version 2
    if (converter.version >= 2 && (converter._isArray(value) || converter._isHash(value))) {
        return errorOf(converter, node, messages.compareWhole, {}, { kind: 'wholeArray' });
    }
    return errorOf(converter, node, messages.compareOther);
};
