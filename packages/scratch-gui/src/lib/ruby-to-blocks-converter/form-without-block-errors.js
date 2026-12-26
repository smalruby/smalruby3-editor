// === Smalruby: This file is Smalruby-specific (the errors of right Ruby that has no block) ===
/**
 * `@h[@k]`, `@h.delete(:a)`, `@a.delete(1)` and `@s == nil` are right in Ruby, so "the wrong instruction, check
 * the spelling" does not help. These errors tell that Smalruby cannot use the line and what to write instead,
 * or that there is nothing to write instead (issues #4909 / #4922). Which lines are errors is decided by the callers.
 */
import { defineMessages } from 'react-intl';
import { argumentCopyName } from '../argument-copy-name';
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
    arrayResultCalculate: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nA whole array cannot be added or multiplied.' +
            '\nTo join it as a string, use { ARRAY }.join(","). To put the items in an array, first write ' +
            '{ NEW } = [], and write { NEW }.push(x) in { ARRAY }.each do |x|.',
        description:
            'Error message for a calculation with the array that a method gives, such as @a.sort + @a.reverse. ' +
            'ARRAY is @a.sort and NEW is a variable that is not used',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayResultCalculate',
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
    instead: {
        defaultMessage: '"{ SOURCE }" cannot be used in Smalruby.\nWrite { EXAMPLE } instead.',
        description:
            'Error message for right Ruby that has another way to write it, such as @a.size or @a.sort.length. EXAMPLE is @a.length',
        id: 'gui.smalruby3.rubyToBlocksConverter.instead',
    },
    hashEach: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTo look at all of a hash in order, write { NAME }.each do |k, v| (k is the key and v ' +
            'is the value).',
        description: 'Error message for another way to look at a hash in order, such as @h.each do |k|',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashEach',
    },
    arrayTakeOut: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTo delete one item, write { DELETE }. To use the item, first put { READ } in a ' +
            'variable.',
        description: 'Error message for @a.pop and @a.shift. DELETE is @a.delete_at(-1) and READ is @a.last',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayTakeOut',
    },
    arrayAddOneByOne: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.\nAdd the items to an array one by one (e.g. { EXAMPLE }).',
        description: 'Error message when two or more items are added to an array at once, such as @a.push(1, 2)',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayAddOneByOne',
    },
    arrayEachIndex: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTo look at the items in order with their numbers, write { NAME }.length.times do |i|. ' +
            'The item is { NAME }[i], and the numbers start from 0.',
        description: 'Error message for @a.each_with_index and @a.each_index',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayEachIndex',
    },
    arrayOther: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nWhat an array can use is { NAME }[0], { NAME }[0] = 1, { NAME }.length, { NAME ' +
            '}.push(1), { NAME }.insert(0, 1), { NAME }.delete_at(0), { NAME }.clear, { NAME ' +
            '}.empty?, { NAME }.include?(1), { NAME }.index(1), { NAME }.first, { NAME }.last, { ' +
            'NAME }.max, { NAME }.min, { NAME }.sort, { NAME }.reverse, { NAME }.join(",") and { ' +
            'NAME }.each do |x|.',
        description: 'Error message for another method of an array that has no block, such as @a.sum',
        id: 'gui.smalruby3.rubyToBlocksConverter.arrayOther',
    },
    hashList: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nTo look at the keys and the values in order, write { NAME }.each do |k, v| (k is the key and v is ' +
            'the value).' +
            '\nTo make an array of them, first write { ARRAY } = [], and write { ARRAY }.push({ ITEM }) in ' +
            '{ NAME }.each do |k, v|.',
        description:
            'Error message for a method of the keys or the values of a hash that has no block, such as ' +
            '@h.keys.sum. ARRAY is a variable that is not used, and ITEM is k or v',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashList',
    },
    hashListInVariable: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\n{ ASSIGN } does not make an array.' +
            '\nInstead, write { ARRAY } = [], and write { ARRAY }.push({ ITEM }) in { NAME }.each do |k, v| to put ' +
            'them in the array (k is the key and v is the value).',
        description:
            'Error message for a method of an array of a variable that is set to the keys or the values of a ' +
            'hash, such as @a.pop. ASSIGN is @a = @h.keys, ARRAY is @a, and ITEM is k or v',
        id: 'gui.smalruby3.rubyToBlocksConverter.hashListInVariable',
    },
    returnValue: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nWhat { NAME } returns is a number or a string, not an array or a hash.' +
            '\nWhat it can use is { NAME }[0], { NAME }.length, { NAME }.include?("a"), { NAME }.empty? and so on.',
        description:
            'Error message for a method that the return value of a method has no block for, such as bar.push(1). ' +
            'NAME is the call of the method (bar)',
        id: 'gui.smalruby3.rubyToBlocksConverter.returnValue',
    },
    whenValue: {
        defaultMessage:
            '"{ SOURCE }" cannot be used in Smalruby.' +
            '\nOnly one number, string, variable or expression can be written in when. For other ' +
            'cases, use if and elsif (e.g. if { NAME } == 1 || { NAME } == 2).',
        description: 'Error message for a value of when that has no block, such as when 1, 2 and when 1..5',
        id: 'gui.smalruby3.rubyToBlocksConverter.whenValue',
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
 * @param {object} [values] - The values of the message. `SOURCE` is for a line that is not the statement of the node.
 * @param {?object} [detail] - The data for the words of the Japanese tab.
 * @returns {RubyToBlocksConverterError} The error.
 */
const errorOf = (converter, node, message, values = {}, detail = null) => {
    const source =
        values.SOURCE || converter._truncateSource(converter._getSource(converter._sourceNodeForError(node)));
    return new RubyToBlocksConverterError(
        node,
        converter._translator(message, { ...values, SOURCE: source }),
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
    unshift: messages.hashAdd,
    prepend: messages.hashAdd,
    append: messages.hashAdd,
    pop: messages.hashDelete,
    shift: messages.hashDelete,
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
 * @param {Array<object>} sides - The nodes that are compared.
 * @returns {?object} The variable of the hash, or null.
 */
const hashWithKeyRead = (converter, sides) =>
    sides
        .filter((side) => nodeTypeName(side) === 'CallNode' && side.name === '[]')
        .map((side) => variableReadBy(converter, side.receiver))
        .find((variable) => mayBeHash(converter, variable)) || null;

/**
 * The name to show in `@s = ""` and `@s == ""`: the variable that is compared, when the code may set it to a
 * string. A hash or an array would become two things of one name, and an argument cannot be changed.
 * @param {object} converter - The converter instance.
 * @param {Array<object>} sides - The nodes that are compared.
 * @returns {string} The Ruby name.
 */
const nameToSetToString = (converter, sides) => {
    const variable = sides.map((side) => variableReadBy(converter, side)).find(Boolean);
    if (!variable || variable.scope === 'local' || mayBeHash(converter, variable)) return '@x';
    const use = converter._settingUsesOf(variable);
    const isHashOrArray = Boolean(use) && (use.hash || use.list || use.arrayLiteral);
    return isHashOrArray || converter._kindOfVariable(variable) === 'list' ? '@x' : variable.originalName;
};

/**
 * The error of a comparison with nil.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the error.
 * @param {Array<object>} sides - The nodes that are compared.
 * @param {string} operator - `==` or `!=`.
 * @param {object} [values] - The `SOURCE`, for `when nil`.
 * @returns {RubyToBlocksConverterError} The error.
 */
const nilError = (converter, node, sides, operator, values = {}) => {
    const hash = hashWithKeyRead(converter, sides);
    if (hash) return errorOf(converter, node, messages.hashFind, { ...values, NAME: hash.originalName });
    return errorOf(converter, node, messages.compareNil, {
        ...values,
        NAME: nameToSetToString(converter, sides),
        OPERATOR: operator,
    });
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
        return nilError(converter, node, sidesOf(node), node.name);
    }
    // `@a[0]`, `@h[:a]` and `empty?` are Ruby of version 2
    if (converter.version >= 2 && (converter._isArray(value) || converter._isHash(value))) {
        return errorOf(converter, node, messages.compareWhole, {}, { kind: 'wholeArray' });
    }
    return errorOf(converter, node, messages.compareOther);
};

/**
 * The error of a value of `when` that no block can hold (`when nil`, `when 1, 2`, `when 1..5`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The WhenNode.
 * @param {string} source - The line of the `when` to quote.
 * @param {object} subjectNode - The node of the value of `case`.
 * @param {*} [value] - The value of the `when`. Left out for a range and for two or more values.
 * @returns {RubyToBlocksConverterError} The error.
 */
export const whenError = function (converter, node, source, subjectNode, value = null) {
    const values = { SOURCE: source };
    if (value && converter.isNil(value)) return nilError(converter, node, [subjectNode], '==', values);
    if (value) {
        const isWhole = converter.version >= 2 && (converter._isArray(value) || converter._isHash(value));
        return errorOf(converter, node, isWhole ? messages.compareWhole : messages.compareOther, values);
    }
    const subject = variableReadBy(converter, subjectNode);
    return errorOf(converter, node, messages.whenValue, { ...values, NAME: subject ? subject.originalName : '@x' });
};

/**
 * What a variable is, for the words of a line that is an error anyway. A name that is set to an array and to
 * other things (what a method returns) may be an array.
 * @param {object} converter - The converter instance.
 * @param {object} variable - The variable (`variableReadBy`).
 * @returns {?string} 'hash', 'array', 'scalar', or null when nothing tells.
 */
const kindOf = (converter, variable) => {
    if (mayBeHash(converter, variable)) return 'hash';
    const use = converter._settingUsesOf(variable);
    if (use && use.arrayLiteral) return 'array';
    if (use && isSetToAnotherValue(use)) return use.list ? null : 'scalar';
    if (variable.scope === 'local') {
        const isList = converter._listOfParameterRead(converter._toSnakeCaseLowercase(variable.name)) !== null;
        return isList ? 'array' : null;
    }
    return { list: 'array', scalar: 'scalar' }[converter._kindOfVariable(variable)] || null;
};

/**
 * The Ruby of a node to put in an example, or null when it is too long to be quoted.
 * @param {object} converter - The converter instance.
 * @param {object} node - The prism node.
 * @returns {?string} The Ruby.
 */
const shortSource = (converter, node) => {
    const source = converter._getSource(node);
    return converter._truncateSource(source) === source ? source : null;
};

/**
 * Whether a block can hold a value. The type of a block is not looked at: the blocks may have been dropped.
 * @param {object} converter - The converter instance.
 * @param {*} value - What visiting a node returned. Not a command.
 * @returns {boolean} true if it can.
 */
const isHeld = (converter, value) =>
    converter._isNumber(value) ||
    converter._isString(value) ||
    (converter._isBlock(value) && !converter._isRubyBlock(value));

/**
 * The Ruby of an item to put in an example, or null for one that no block can hold. A symbol needs `.to_s`.
 * @param {object} converter - The converter instance.
 * @param {object} node - The prism node of the item.
 * @param {*} value - What visiting the node returned.
 * @returns {?string} The Ruby.
 */
const itemSource = (converter, node, value) => {
    const isSymbol = nodeTypeName(node) === 'SymbolNode' && converter._isSymbol(value);
    if (!isSymbol && !isHeld(converter, value)) return null;
    const source = shortSource(converter, node);
    return source && isSymbol ? `${source}.to_s` : source;
};

/**
 * An item of an array with its number as the blocks take it. They do not count from the end: `@a[-1]` is empty,
 * and nothing is set there, so `@a[@a.length - 1]` is told.
 * @param {string} name - The Ruby name of the array.
 * @param {string} index - The Ruby of the number.
 * @returns {string} The Ruby.
 */
const itemAt = (name, index) => {
    const fromEnd = index.match(/^-\s*(\d+)$/);
    return `${name}[${fromEnd ? `${name}.length - ${fromEnd[1]}` : index}]`;
};

const methodSet = (names) => new Set(names.split(' '));
const LENGTH_METHODS = methodSet('size count');
// These give an array, whose `length` in the blocks is the number of its letters: the length of what they
// are called on is told. `keys` and `values` of a hash are as many as the hash.
const SAME_LENGTH_METHODS = methodSet('keys values sort reverse');
const SAME_LENGTH_METHODS_OF_STRING = methodSet('reverse');
const ADD_METHODS = methodSet('push append unshift prepend insert concat');
const ADD_FIRST_METHODS = methodSet('unshift prepend');
const EACH_INDEX_METHODS = methodSet('each_with_index each_index');
const EACH_OF_HASH_METHODS = methodSet('each each_pair each_with_index');
// The methods of Ruby with no block and no other way to write them in a line. A name that is not here may be
// a typing error (`@a.sise`). The methods with a block are here for a body that is a command.
const ENUMERABLE_METHODS =
    'all? any? collect compact count cycle detect dig drop drop_while each_cons each_entry each_slice ' +
    'each_with_object entries fetch filter filter_map find find_all first flat_map flatten freeze group_by inject ' +
    'inspect last lazy map max max_by min min_by minmax none? one? partition reduce reject reject! select select! ' +
    'sort sort_by sum take take_while tally to_a to_h to_set uniq values_at zip';
const HASH_METHODS = methodSet(
    `${ENUMERABLE_METHODS} compact! delete_if except has_value? invert keep_if key merge merge! rehash replace slice ` +
        'transform_keys transform_values update value?',
);
const ARRAY_METHODS = methodSet(
    `${ENUMERABLE_METHODS} + - & | <=> [] assoc bsearch collect! combination compact! delete_if difference dup fill ` +
        'find_index flatten! intersect? intersection keep_if map! permutation product replace rindex rotate rotate! ' +
        'sample shuffle shuffle! slice slice! sort_by! transpose union uniq!',
);

// The keys and the values of a hash are not an array in the blocks: these have no block for them either.
const HASH_LIST_METHODS = new Set([
    ...ARRAY_METHODS,
    ...ADD_METHODS,
    ...EACH_INDEX_METHODS,
    ...methodSet('<< at clear delete_at index member? pop reverse! reverse_each shift sort!'),
]);

// The methods of an array or a hash that became blocks of a list named after the return value.
const LIST_OR_HASH_METHODS = new Set([
    ...HASH_LIST_METHODS,
    ...HASH_METHODS,
    ...EACH_OF_HASH_METHODS,
    ...methodSet('[]= each_key each_value has_key? join key? keys store values'),
]);
// `bar + bar` is a calculation, and `bar[0]` is a letter
['+', '-', '&', '|', '<=>', '[]'].forEach((name) => LIST_OR_HASH_METHODS.delete(name));

/**
 * Whether a value is the return value of a method that the student wrote (`bar`). It is told by the marker of
 * the block, not by the name of the variable: the student can use such a name. A method cannot return an array
 * or a hash, so it is a number or a string (issue #4974).
 * @param {object} converter - The converter instance.
 * @param {*} value - A receiver.
 * @returns {boolean} true if it is.
 */
export const isReturnValueRead = function (converter, value) {
    if (!converter._isBlock(value) || value.opcode !== 'data_variable' || !value.comment) return false;
    const comment = converter._context.comments[value.comment];
    return Boolean(comment) && comment.text.startsWith('@ruby:return:');
};

/**
 * The error of a call that a return value has no block for.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the call, or of the change of an item (`bar[1] += 1`).
 * @returns {RubyToBlocksConverterError} The error.
 */
const returnValueError = (converter, node) =>
    errorOf(converter, node, messages.returnValue, {
        NAME: shortSource(converter, node.receiver) || converter._truncateSource(converter._getSource(node.receiver)),
    });

/**
 * Whether `[ ]` has something other than the number of one letter in it (`bar[:a]`, `bar[0..1]`, `bar[0, 2]`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode of `[]`.
 * @param {Array} args - The values of the arguments.
 * @returns {boolean} true if it has.
 */
const isNotLetterIndex = (converter, node, args) =>
    args.length !== 1 ||
    converter._isSymbol(args[0]) ||
    converter._isString(args[0]) ||
    nodeTypeName(node.arguments_.arguments_[0]) === 'RangeNode';

/**
 * Reject a call on a return value that only an array or a hash has a block for (`bar.push(1)`, `bar[:a]`). It
 * became a block of a list named after the variable of the return value, and that name, which the student did
 * not write, was in the error or in the Ruby that came back (issue #4974).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {*} receiver - The value of the receiver.
 * @param {Array} args - The values of the arguments.
 * @throws {RubyToBlocksConverterError} for such a call.
 */
export const rejectCallOnReturnValue = function (converter, node, receiver, args) {
    if (!isReturnValueRead(converter, receiver)) return;
    const { name } = node;
    // `bar.gsub!("a", "b")` changes a variable, and there is none. `!bar` and `bar != 1` are not such a method.
    const isBang = /\w!$/.test(name);
    if (isBang || LIST_OR_HASH_METHODS.has(name) || (name === '[]' && isNotLetterIndex(converter, node, args))) {
        throw returnValueError(converter, node);
    }
};

/**
 * The hash whose keys or values a node reads, directly (`h.keys`) or by a variable that is set only to them.
 * @param {object} converter - The converter instance.
 * @param {?object} node - The prism node.
 * @returns {?{name: string, method: string, variable: ?string}} The Ruby name of the hash, `keys` or `values`,
 *     and the Ruby name of the variable, if any. null for another node.
 */
const hashListReadBy = (converter, node) => {
    node = withoutParentheses(converter, node);
    const analysis = converter._variableAnalysis();
    const variable = variableReadBy(converter, node);
    let found = null;
    if (variable) {
        const hashList = analysis && analysis.variables.hashLists[variable.originalName];
        if (!hashList) return null;
        const scope = { $: 'global', '@': 'instance' }[hashList.hash[0]] || 'local';
        const hash = { name: hashList.hash.replace(/^[$@]/, ''), originalName: hashList.hash, scope };
        found = { hash, method: hashList.method, variable: variable.originalName };
    } else if (
        nodeTypeName(node) === 'CallNode' &&
        (node.name === 'keys' || node.name === 'values') &&
        !node.arguments_ &&
        !node.block
    ) {
        found = { hash: variableReadBy(converter, node.receiver), method: node.name, variable: null };
    }
    if (!found || !found.hash || kindOf(converter, found.hash) !== 'hash') return null;
    return { name: found.hash.originalName, method: found.method, variable: found.variable };
};

/**
 * A variable that the code does not use, for an example. Not a local: `x = 1` moves the sprite.
 * @param {object} converter - The converter instance.
 * @returns {string} The Ruby name.
 */
const unusedVariable = (converter) => {
    const words = new Set(converter._context.sourceCode.match(/\w+/g));
    return `@${argumentCopyName((word) => words.has(word))}`;
};

/**
 * What `size` / `count` of a receiver is told as: `@a.length`, and `@h.length` for `@h.keys.size`.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {*} receiver - The value of the receiver.
 * @returns {?string} The Ruby, or null when the call is not right in Ruby or nothing works instead.
 */
const lengthExample = (converter, node, receiver) => {
    let receiverNode = node.receiver;
    const names = [];
    while (nodeTypeName(receiverNode) === 'CallNode' && SAME_LENGTH_METHODS.has(receiverNode.name)) {
        names.push(receiverNode.name);
        receiverNode = receiverNode.receiver;
    }
    const isList = receiverNode !== node.receiver;
    const variable = variableReadBy(converter, receiverNode);
    // The `length` of `@a = @h.keys` is the number of the letters
    const hashList = variable && hashListReadBy(converter, receiverNode);
    if (hashList) return `${hashList.name}.length`;
    // `lines` of a string is an array too
    if (!variable && nodeTypeName(receiverNode) === 'CallNode' && receiverNode.name === 'lines') return null;
    if (!variable && (isList || converter._isRubyBlock(receiver))) return null;
    // `count` of a string needs what to count
    const isString = variable ? kindOf(converter, variable) === 'scalar' : true;
    if (isString && (node.name === 'count' || names.some((name) => !SAME_LENGTH_METHODS_OF_STRING.has(name)))) {
        return null;
    }
    if (['TrueNode', 'FalseNode'].includes(nodeTypeName(receiverNode))) return null;
    if (!variable && !converter._isString(receiver) && !converter._isBlock(receiver)) return null;
    const source = variable ? variable.originalName : shortSource(converter, receiverNode);
    return source && `${source}.length`;
};

/**
 * The error of a method of an array or a hash that adds items (`@a.push(1, 2)`, `@a.unshift(1)`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {string} name - The Ruby name of the array.
 * @param {Array} args - The values of the arguments.
 * @returns {?RubyToBlocksConverterError} The error, or null when nothing is added.
 */
const addError = (converter, node, name, args) => {
    const nodes = node.arguments_ ? node.arguments_.arguments_ : [];
    const item = (index) => itemSource(converter, nodes[index], args[index]);
    const oneByOne = (example) => errorOf(converter, node, messages.arrayAddOneByOne, { EXAMPLE: example });
    if (args.length === 0) return null;
    const last = args.length - 1;
    if (node.name === 'concat') {
        const [first] = nodeTypeName(nodes[0]) === 'ArrayNode' ? nodes[0].elements : [];
        return oneByOne(`${name}.push(${(first && itemSource(converter, first, args[0].value[0])) || '1'})`);
    }
    if (node.name === 'insert') {
        if (args.length <= 2) return null;
        // The blocks do not insert at a number from the end
        const index = item(0) || '0';
        const isFromEnd = index.startsWith('-');
        return oneByOne(
            isFromEnd ? `${name}.push(${item(1) || '1'})` : `${name}.insert(${index}, ${item(last) || '1'})`,
        );
    }
    // The last one first, as each goes before the others
    const isFirst = ADD_FIRST_METHODS.has(node.name);
    const added = item(isFirst ? last : 0);
    const example = isFirst ? `${name}.insert(0, ${added || '1'})` : `${name}.push(${added || '1'})`;
    // `1` is not what is written, so it is only an example
    if (args.length > 1 || (!added && node.name !== 'push')) return oneByOne(example);
    return node.name === 'push' ? null : errorOf(converter, node, messages.instead, { EXAMPLE: example });
};

/**
 * What to write instead of a call of a variable, for the ones that are told with one example.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {string} name - The Ruby name of the variable.
 * @param {string} kind - What the variable is (`kindOf`).
 * @param {Array} args - The values of the arguments.
 * @returns {?string} The Ruby, or null when there is none.
 */
const exampleOfCall = (converter, node, name, kind, args) => {
    if (node.block) {
        const { parameters } = node.block;
        const source = parameters ? converter._getSource(parameters) : '';
        // `each` takes one plain name: not `|(a, b)|`, and `_1` and `it` have no place in the blocks
        const parameterOr = (parameter) =>
            /^\|\s*[\p{L}_][\p{L}\p{N}_]*\s*\|$/u.test(source) ? source : `|${parameter}|`;
        if (kind === 'hash' && node.name === 'each_key') return `${name}.keys.each do ${parameterOr('k')}`;
        if (kind === 'hash' && node.name === 'each_value') return `${name}.values.each do ${parameterOr('v')}`;
        if (kind === 'array' && node.name === 'reverse_each') return `${name}.reverse.each do ${parameterOr('x')}`;
        return null;
    }
    if (args.length === 0) {
        if (node.name === 'any?' && kind) return `!${name}.empty?`;
        if (node.name === 'none?' && kind) return `${name}.empty?`;
        if (node.name === 'sample' && kind === 'array') return `${name}[rand(${name}.length)]`;
        return null;
    }
    if (kind !== 'array' || args.length !== 1) return null;
    // Only an argument that a block can hold: `@a[0..1]` has no block either
    if (!isHeld(converter, args[0])) return null;
    const argument = shortSource(converter, node.arguments_.arguments_[0]);
    if (!argument) return null;
    if (['at', 'fetch', 'slice'].includes(node.name)) {
        return argument === '-1' ? `${name}.last` : itemAt(name, argument);
    }
    if (node.name === 'find_index') return `${name}.index(${argument})`;
    if (node.name === 'member?') return `${name}.include?(${argument})`;
    return null;
};

/**
 * The error of a method that looks at a hash in order in a way that has no block (`@h.each do |k|`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @returns {RubyToBlocksConverterError} The error.
 */
export const hashEachError = function (converter, node) {
    const variable = variableReadBy(converter, node.receiver);
    if (!variable) return converter._wrongInstructionError(node);
    return errorOf(converter, node, messages.hashEach, { NAME: variable.originalName });
};

/**
 * The error of a method of an array that is called on the keys or the values of a hash (`@h.keys.sum`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {Array} args - The values of the arguments.
 * @returns {?RubyToBlocksConverterError} The error, or null for another call.
 */
const hashListError = (converter, node, args) => {
    // `[ ]` with one argument is told later: `@h.keys[0..1]` as a value by itself or as the wrong instruction
    if (!HASH_LIST_METHODS.has(node.name) || (node.name === '[]' && args.length === 1)) return null;
    const hashList = hashListReadBy(converter, node.receiver);
    if (!hashList) return null;
    const { name, method, variable } = hashList;
    if (args.length === 0 && !node.block && (node.name === 'any?' || node.name === 'none?')) {
        const EXAMPLE = node.name === 'any?' ? `!${name}.empty?` : `${name}.empty?`;
        return errorOf(converter, node, messages.instead, { EXAMPLE });
    }
    const values = { NAME: name, ITEM: method === 'keys' ? 'k' : 'v' };
    return variable
        ? errorOf(converter, node, messages.hashListInVariable, {
              ...values,
              ASSIGN: `${variable} = ${name}.${method}`,
              ARRAY: variable,
          })
        : errorOf(converter, node, messages.hashList, { ...values, ARRAY: unusedVariable(converter) });
};

const CALCULATE_OPERATORS = methodSet('+ - * / %');
const COMPARE_OPERATORS = methodSet('== != < > <= >=');

/**
 * The error of a calculation with the array that a method gives.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the calculation.
 * @param {object} arrayNode - The node of the array.
 * @returns {RubyToBlocksConverterError} The error.
 */
const calculateArrayResultError = (converter, node, arrayNode) => {
    const ARRAY = converter._truncateSource(
        converter._getSource(withoutParentheses(converter, arrayNode) || arrayNode),
    );
    const detail = { kind: 'wholeArray' };
    // `@x.push(x)` is Ruby of version 2
    if (converter.version < 2) return errorOf(converter, node, messages.arrayResultEach, { ARRAY }, detail);
    return errorOf(converter, node, messages.arrayResultCalculate, { ARRAY, NEW: unusedVariable(converter) }, detail);
};

/**
 * The error of a comparison with the array that a method gives.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the comparison.
 * @param {object} [values] - The `SOURCE`, for `case` and `when`.
 * @returns {RubyToBlocksConverterError} The error.
 */
const compareArrayResultError = (converter, node, values = {}) =>
    // `@a[0]`, `@h[:a]` and `empty?` are Ruby of version 2
    errorOf(converter, node, converter.version < 2 ? messages.compareOther : messages.compareWhole, values, {
        kind: 'wholeArray',
    });

/**
 * Reject a comparison or a calculation with the array that a method gives (`@a.sort == x`, `@a.sort + x`). It
 * is one text when the blocks run: `"1 2 3"` is not the `"123"` that reading `@a` gives, and is 0 in a
 * calculation (issue #4937).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 * @param {*} receiver - The receiver.
 * @param {Array} args - The arguments.
 * @throws {RubyToBlocksConverterError} for such a call.
 */
export const rejectArrayResultInOperator = function (converter, node, receiver, args) {
    const isComparison = COMPARE_OPERATORS.has(node.name);
    if ((!isComparison && !CALCULATE_OPERATORS.has(node.name)) || args.length !== 1) return;
    const [arrayNode] = [
        [node.receiver, receiver],
        [node.arguments_.arguments_[0], args[0]],
    ].find(([, value]) => converter._isArrayReturnValue(value)) || [null];
    if (!arrayNode) return;
    // What is wrong is the other side
    if ([receiver, args[0]].some((value) => converter._isUnconvertedValue(value))) return;
    if (isComparison) {
        if (converter.isNil(receiver) || converter.isNil(args[0])) return;
        throw compareArrayResultError(converter, node);
    }
    throw hashListError(converter, node, args) || calculateArrayResultError(converter, node, arrayNode);
};

/**
 * Reject `+=` (and the like) with the array that a method gives, as `+`.
 * @param {object} converter - The converter instance.
 * @param {object} node - The node of the assignment.
 * @param {*} value - The value on the right.
 * @throws {RubyToBlocksConverterError} for the array that a method gives.
 */
export const rejectArrayResultInOpAssign = function (converter, node, value) {
    if (!CALCULATE_OPERATORS.has(node.binaryOperator) || !converter._isArrayReturnValue(value)) return;
    throw calculateArrayResultError(converter, node, node.value);
};

/**
 * Reject the array that a method gives as the value of `case` or `when`, which are compared with `==`.
 * @param {object} converter - The converter instance.
 * @param {*} value - The value.
 * @param {object} lineNode - The CaseNode or the WhenNode.
 * @param {string} source - The line to quote.
 * @throws {RubyToBlocksConverterError} for such a value.
 */
export const rejectArrayResultInCase = function (converter, value, lineNode, source) {
    if (!converter._isArrayReturnValue(value)) return;
    throw compareArrayResultError(converter, lineNode, { SOURCE: source });
};

/**
 * Reject a call that could not be converted when it is right in Ruby: a method of an array or a hash with no
 * block, and `nil?` (issue #4922). Nothing is thrown for the others: they are told as the wrong instruction.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode. Its receiver and arguments are converted, and its block may not be yet.
 * @param {*} receiver - The value of the receiver.
 * @param {Array} args - The values of the arguments.
 */
export const rejectCallWithoutBlock = function (converter, node, receiver, args) {
    if (!node.receiver || converter._isRubyBlock(receiver)) return;
    const { name } = node;
    if (name === 'nil?' && args.length === 0 && !node.block) {
        throw nilError(converter, node, [node.receiver], '==');
    }
    if (converter.version < 2) return;
    if (LENGTH_METHODS.has(name) && args.length === 0 && !node.block) {
        const example = lengthExample(converter, node, receiver);
        if (example) throw errorOf(converter, node, messages.instead, { EXAMPLE: example });
        return;
    }
    const listError = hashListError(converter, node, args);
    if (listError) throw listError;
    const variable = variableReadBy(converter, node.receiver);
    const kind = variable && kindOf(converter, variable);
    if (!variable || kind === 'scalar') return;
    const NAME = variable.originalName;
    const example = exampleOfCall(converter, node, NAME, kind, args);
    if (example) throw errorOf(converter, node, messages.instead, { EXAMPLE: example });
    if (kind === 'hash') {
        if (EACH_OF_HASH_METHODS.has(name)) throw hashEachError(converter, node);
        if (HASH_METHODS.has(name)) throw errorOf(converter, node, messages.hashOther, { NAME });
        if (Object.hasOwn(HASH_MESSAGES, name)) throw hashCallError(converter, node, NAME);
        return;
    }
    if (name === 'pop' || name === 'shift') {
        const isLast = name === 'pop';
        throw errorOf(converter, node, messages.arrayTakeOut, {
            DELETE: `${NAME}.delete_at(${isLast ? -1 : 0})`,
            READ: `${NAME}.${isLast ? 'last' : 'first'}`,
        });
    }
    if (EACH_INDEX_METHODS.has(name)) throw errorOf(converter, node, messages.arrayEachIndex, { NAME });
    // A string has `concat`, `prepend` and `insert` too
    const isOfArray = kind === 'array' || ['push', 'append', 'unshift'].includes(name);
    const added = isOfArray && ADD_METHODS.has(name) && addError(converter, node, NAME, args);
    if (added) throw added;
    // `@a.index(1)` has a block: `@a.index(:a)` is told to write `.to_s`
    const hasNoBlock = ARRAY_METHODS.has(name) || (name === 'index' && node.block);
    if (kind === 'array' && hasNoBlock) {
        throw errorOf(converter, node, messages.arrayOther, { NAME }, { kind: 'wholeArray' });
    }
};

/**
 * The error of a change of an item with an operator (`@a[0] += 1`, `@h[:a] += 1`).
 * @param {object} converter - The converter instance.
 * @param {object} node - The IndexOperatorWriteNode or the IndexOrWriteNode.
 * @param {*} receiver - The value of the receiver.
 * @param {Array} keys - The values in `[ ]`.
 * @param {*} value - The value on the right.
 * @returns {RubyToBlocksConverterError} The error.
 */
export const elementAssignError = function (converter, node, receiver, keys, value) {
    if (isReturnValueRead(converter, receiver)) return returnValueError(converter, node);
    const wrong = converter._wrongInstructionError(node);
    const variable = converter.version >= 2 && variableReadBy(converter, node.receiver);
    if (!variable || keys.length !== 1 || !isHeld(converter, value)) return wrong;
    if ([...keys, value].some((operand) => converter._isCommandValue(operand))) return wrong;
    const kind = kindOf(converter, variable);
    if (kind === 'scalar') return wrong;
    const name = variable.originalName;
    const [key] = keys;
    const isKey = converter._isSymbol(key) || (converter._isPrimitive(key) && converter._isString(key));
    if (kind === 'hash' && !isKey) return errorOf(converter, node, messages.hashKeyWrite, { NAME: name });
    if (kind === 'array' ? isKey : !isKey && !isHeld(converter, key)) return wrong;

    const keySource = shortSource(converter, node.arguments_.arguments_[0]);
    const valueSource = shortSource(converter, node.value);
    if (!keySource || !valueSource) return wrong;
    const item = isKey ? `${name}[${keySource}]` : itemAt(name, keySource);
    if (nodeTypeName(node) === 'IndexOrWriteNode') {
        if (!isKey) return wrong;
        return errorOf(converter, node, messages.instead, {
            EXAMPLE: `${item} = ${valueSource} unless ${name}.key?(${keySource})`,
        });
    }
    const operator = node.binaryOperator;
    if (!CALCULATE_OPERATORS.has(operator)) return wrong;
    // `@a[0] = @a[0] + @a.sort` is an error too
    if (converter._isArrayReturnValue(value)) return calculateArrayResultError(converter, node, node.value);
    // `@a[0] -= @x - 1` is `@a[0] - (@x - 1)`
    const isCalculation =
        nodeTypeName(node.value) === 'CallNode' && /^\W/.test(node.value.name) && node.value.name !== '[]';
    const calculation = `${item} ${operator} ${isCalculation ? `(${valueSource})` : valueSource}`;
    // The Japanese tab, which has no hash, tells the one of an array in its own words
    const detail = isKey ? null : { kind: 'elementCalculate' };
    return errorOf(converter, node, messages.instead, { EXAMPLE: `${item} = ${calculation}` }, detail);
};
