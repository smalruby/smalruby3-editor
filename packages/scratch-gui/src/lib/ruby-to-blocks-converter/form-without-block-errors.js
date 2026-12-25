// === Smalruby: This file is Smalruby-specific (the errors of right Ruby that has no block) ===
/**
 * `@h[@k]`, `@h.delete(:a)`, `@a.delete(1)` and `@s == nil` are right in Ruby, so "the wrong instruction, check
 * the spelling" does not help. These errors tell that Smalruby cannot use the line and what to write instead,
 * or that there is nothing to write instead (issue #4909). Which lines are errors is decided by the callers.
 */
import { defineMessages } from 'react-intl';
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
 * The variable that a node reads (`@h`, `(@h)`). It is taken from the code, not from the block: `@h` and
 * `@_h_list_` may be the same list in the blocks, and are two names in Ruby (issue #1622).
 * @param {object} converter - The converter instance.
 * @param {?object} node - The prism node.
 * @returns {?{name: string, originalName: string, scope: string}} The variable, or null for another node.
 */
export const variableReadBy = function (converter, node) {
    while (nodeTypeName(node) === 'ParenthesesNode') {
        const statements = converter._parenthesesStatements(node);
        if (statements.length !== 1) return null;
        node = statements[0];
    }
    const scope = SCOPE_OF_READ_NODE_TYPE[nodeTypeName(node)];
    if (!scope) return null;
    const rubyName = String(node.name);
    return { name: scope === 'local' ? rubyName : rubyName.slice(1), originalName: rubyName, scope };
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
 * The name to show in `@s = ""` and `@s == ""`: the variable that is compared, when the code may set it to a
 * string. A hash or an array would become two things of one name, and an argument cannot be changed.
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode of the comparison.
 * @returns {string} The Ruby name.
 */
const nameToSetToString = (converter, node) => {
    const sides = [node.receiver, ...node.arguments_.arguments_];
    const variable = sides.map((side) => variableReadBy(converter, side)).find(Boolean);
    if (!variable || variable.scope === 'local') return '@x';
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
    if (converter.isNil(value) && (node.name === '==' || node.name === '!=')) {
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
