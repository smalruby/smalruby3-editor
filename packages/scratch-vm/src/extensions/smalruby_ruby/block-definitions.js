const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const formatMessage = require('format-message');

/**
 * argumentsByMethod, menuItems, and menus definitions for
 * stringMethod, arrayMethod, and hashMethod blocks.
 */

const stringMethodArgumentsByMethod = {
    reverse: {
        text: 'String [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'reverse',
            },
        },
    },
    upcase: {
        text: 'String [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'upcase',
            },
        },
    },
    downcase: {
        text: 'String [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'Hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'downcase',
            },
        },
    },
    'empty?': {
        text: 'String [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: { type: ArgumentType.STRING, defaultValue: '' },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'empty?',
            },
        },
    },
    lines: {
        text: 'String [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'lines',
            },
        },
    },
    delete: {
        text: 'String [RECEIVER] . [METHOD] ( [ARG1] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'delete',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: 'l' },
        },
    },
    gsub: {
        text: 'String [RECEIVER] . [METHOD] ( [ARG1] , [ARG2] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'gsub',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: 'l' },
            ARG2: { type: ArgumentType.STRING, defaultValue: 'r' },
        },
    },
    split: {
        text: 'String [RECEIVER] . [METHOD] ( [ARG1] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: '8:9',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'split',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: ':' },
        },
    },
    'reverse!': {
        text: 'String [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                menu: 'variableNames',
                defaultValue: ' ',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'reverse!',
            },
        },
    },
    'delete!': {
        text: 'String [RECEIVER] . [METHOD] ( [ARG1] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                menu: 'variableNames',
                defaultValue: ' ',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'delete!',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: 'l' },
        },
    },
    'gsub!': {
        text: 'String [RECEIVER] . [METHOD] ( [ARG1] , [ARG2] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                menu: 'variableNames',
                defaultValue: ' ',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: 'gsub!',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: 'l' },
            ARG2: { type: ArgumentType.STRING, defaultValue: 'r' },
        },
    },
    '*': {
        text: 'String [RECEIVER] . [METHOD] ( [ARG1] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hello',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'stringMethodMenu',
                defaultValue: '*',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: '3' },
        },
    },
};

const stringMethodMenuItems = [
    ['reverse', 'reverse'],
    ['upcase', 'upcase'],
    ['downcase', 'downcase'],
    ['empty?', 'empty?'],
    ['lines', 'lines'],
    ['delete', 'delete'],
    ['gsub', 'gsub'],
    ['split', 'split'],
    ['reverse!', 'reverse!'],
    ['delete!', 'delete!'],
    ['gsub!', 'gsub!'],
    ['*', '*'],
];

const arrayMethodArgumentsByMethod = {
    max: {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'max',
            },
        },
    },
    min: {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'min',
            },
        },
    },
    sort: {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'sort',
            },
        },
    },
    reverse: {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'reverse',
            },
        },
    },
    first: {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'first',
            },
        },
    },
    last: {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'last',
            },
        },
    },
    'empty?': {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'empty?',
            },
        },
    },
    join: {
        text: 'Array [RECEIVER] . [METHOD] ( [ARG1] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'join',
            },
            ARG1: { type: ArgumentType.STRING, defaultValue: '' },
        },
    },
    '[]': {
        text: 'Array [RECEIVER] . [METHOD] ( [ARG1] )',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'list',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: '[]',
            },
            ARG1: { type: ArgumentType.NUMBER, defaultValue: 0 },
        },
    },
    'sort!': {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                menu: 'variableNames',
                defaultValue: ' ',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'sort!',
            },
        },
    },
    'reverse!': {
        text: 'Array [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                menu: 'variableNames',
                defaultValue: ' ',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'arrayMethodMenu',
                defaultValue: 'reverse!',
            },
        },
    },
};

const arrayMethodMenuItems = [
    ['max', 'max'],
    ['min', 'min'],
    ['sort', 'sort'],
    ['reverse', 'reverse'],
    ['first', 'first'],
    ['last', 'last'],
    ['empty?', 'empty?'],
    ['join', 'join'],
    ['[]', '[]'],
    ['sort!', 'sort!'],
    ['reverse!', 'reverse!'],
];

const hashMethodArgumentsByMethod = {
    keys: {
        text: 'Hash [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hash',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'hashMethodMenu',
                defaultValue: 'keys',
            },
        },
    },
    values: {
        text: 'Hash [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hash',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'hashMethodMenu',
                defaultValue: 'values',
            },
        },
    },
    'empty?': {
        text: 'Hash [RECEIVER] . [METHOD]',
        arguments: {
            RECEIVER: {
                type: ArgumentType.STRING,
                defaultValue: 'hash',
            },
            METHOD: {
                type: ArgumentType.STRING,
                menu: 'hashMethodMenu',
                defaultValue: 'empty?',
            },
        },
    },
};

const hashMethodMenuItems = [
    ['keys', 'keys'],
    ['values', 'values'],
    ['empty?', 'empty?'],
];

const menus = {
    stringMethodMenu: {
        acceptReporters: false,
        items: [
            { text: 'reverse', value: 'reverse' },
            { text: 'upcase', value: 'upcase' },
            { text: 'downcase', value: 'downcase' },
            { text: 'empty?', value: 'empty?' },
            { text: 'lines', value: 'lines' },
            { text: 'delete', value: 'delete' },
            { text: 'gsub', value: 'gsub' },
            { text: 'split', value: 'split' },
            { text: 'reverse!', value: 'reverse!' },
            { text: 'delete!', value: 'delete!' },
            { text: 'gsub!', value: 'gsub!' },
            { text: '*', value: '*' },
        ],
    },
    arrayMethodMenu: {
        acceptReporters: false,
        items: [
            { text: 'max', value: 'max' },
            { text: 'min', value: 'min' },
            { text: 'sort', value: 'sort' },
            { text: 'reverse', value: 'reverse' },
            { text: 'first', value: 'first' },
            { text: 'last', value: 'last' },
            { text: 'empty?', value: 'empty?' },
            { text: 'join', value: 'join' },
            { text: '[]', value: '[]' },
            { text: 'sort!', value: 'sort!' },
            { text: 'reverse!', value: 'reverse!' },
        ],
    },
    hashMethodMenu: {
        acceptReporters: false,
        items: [
            { text: 'keys', value: 'keys' },
            { text: 'values', value: 'values' },
            { text: 'empty?', value: 'empty?' },
        ],
    },
    arrayMethodWithBlockMenu: {
        acceptReporters: false,
        items: [{ text: 'each', value: 'each' }],
    },
    hashMethodWithBlockMenu: {
        acceptReporters: false,
        items: [{ text: 'each', value: 'each' }],
    },
    numberMethodWithBlockMenu: {
        acceptReporters: false,
        items: [{ text: 'times', value: 'times' }],
    },
    blockParamMenu: {
        acceptReporters: false,
        items: [
            { text: '_1', value: '_1' },
            { text: '_2', value: '_2' },
            { text: '_3', value: '_3' },
            { text: '_4', value: '_4' },
            { text: '_5', value: '_5' },
            { text: '_6', value: '_6' },
            { text: '_7', value: '_7' },
            { text: '_8', value: '_8' },
            { text: '_9', value: '_9' },
        ],
    },
    variableNames: {
        acceptReporters: false,
        items: 'getVariableNamesMenuItems',
    },
    listNames: {
        acceptReporters: false,
        items: 'getListNamesMenuItems',
    },
};

/**
 * Build the blocks array for getInfo().
 * Organized by class: String, Array, Hash, Number, block param, return value, list.
 * @returns {Array} Block definitions.
 */
const getBlocks = () => [
    // --- String method (COMMAND, isDynamic) ---
    {
        opcode: 'stringMethod',
        text: formatMessage({
            id: 'smalrubyRuby.stringMethod',
            default: 'String [RECEIVER] . [METHOD]',
            description: 'String method call',
        }),
        blockType: BlockType.COMMAND,
        isDynamic: true,
        arguments: {
            RECEIVER: { type: ArgumentType.STRING, defaultValue: 'hello' },
            METHOD: { type: ArgumentType.STRING, menu: 'stringMethodMenu', defaultValue: 'reverse' },
        },
        argumentsByMethod: stringMethodArgumentsByMethod,
        menuItems: { stringMethodMenu: stringMethodMenuItems },
    },
    // --- Array method (COMMAND, isDynamic) ---
    {
        opcode: 'arrayMethod',
        text: formatMessage({
            id: 'smalrubyRuby.arrayMethod',
            default: 'Array [RECEIVER] . [METHOD]',
            description: 'Array method call',
        }),
        blockType: BlockType.COMMAND,
        isDynamic: true,
        arguments: {
            RECEIVER: { type: ArgumentType.STRING, defaultValue: 'list' },
            METHOD: { type: ArgumentType.STRING, menu: 'arrayMethodMenu', defaultValue: 'max' },
        },
        argumentsByMethod: arrayMethodArgumentsByMethod,
        menuItems: { arrayMethodMenu: arrayMethodMenuItems },
    },
    // --- Hash method (COMMAND, isDynamic) ---
    {
        opcode: 'hashMethod',
        text: formatMessage({
            id: 'smalrubyRuby.hashMethod',
            default: 'Hash [RECEIVER] . [METHOD]',
            description: 'Hash method call',
        }),
        blockType: BlockType.COMMAND,
        isDynamic: true,
        arguments: {
            RECEIVER: { type: ArgumentType.STRING, defaultValue: 'hash' },
            METHOD: { type: ArgumentType.STRING, menu: 'hashMethodMenu', defaultValue: 'keys' },
        },
        argumentsByMethod: hashMethodArgumentsByMethod,
        menuItems: { hashMethodMenu: hashMethodMenuItems },
    },
    // --- Array method with block (CONDITIONAL, C-shape) ---
    {
        opcode: 'arrayMethodWithBlock',
        text: formatMessage({
            id: 'smalrubyRuby.arrayMethodWithBlock',
            default: 'Array [RECEIVER] . [METHOD] do',
            description: 'Array method call with block (C-shape)',
        }),
        blockType: BlockType.CONDITIONAL,
        arguments: {
            RECEIVER: { type: ArgumentType.STRING, defaultValue: '' },
            METHOD: { type: ArgumentType.STRING, menu: 'arrayMethodWithBlockMenu', defaultValue: 'each' },
        },
    },
    // --- Hash method with block (CONDITIONAL, C-shape) ---
    // Hashes are stored as two parallel lists in Scratch (`<name>_keys` and
    // `<name>_values`). KEYS_LIST_ID/NAME and VALUES_LIST_ID/NAME are hidden
    // fields populated by the converter so the executor can iterate both
    // lists in parallel without going through lossy joined-string receivers.
    {
        opcode: 'hashMethodWithBlock',
        text: formatMessage({
            id: 'smalrubyRuby.hashMethodWithBlock',
            default: 'Hash [RECEIVER] . [METHOD] do',
            description: 'Hash method call with block (C-shape)',
        }),
        blockType: BlockType.CONDITIONAL,
        arguments: {
            RECEIVER: { type: ArgumentType.STRING, defaultValue: '' },
            METHOD: { type: ArgumentType.STRING, menu: 'hashMethodWithBlockMenu', defaultValue: 'each' },
        },
    },
    // --- Number method with block (CONDITIONAL, C-shape) ---
    {
        opcode: 'numberMethodWithBlock',
        text: formatMessage({
            id: 'smalrubyRuby.numberMethodWithBlock',
            default: 'Number [RECEIVER] . [METHOD] do',
            description: 'Number method call with block (C-shape)',
        }),
        blockType: BlockType.CONDITIONAL,
        arguments: {
            RECEIVER: { type: ArgumentType.NUMBER, defaultValue: 5 },
            METHOD: { type: ArgumentType.STRING, menu: 'numberMethodWithBlockMenu', defaultValue: 'times' },
        },
    },
    // --- Block parameter (REPORTER) ---
    {
        opcode: 'blockParam',
        text: formatMessage({
            id: 'smalrubyRuby.blockParam',
            default: 'block param [PARAM]',
            description: 'Block parameter for block-accepting methods (each, times, etc.)',
        }),
        blockType: BlockType.REPORTER,
        disableMonitor: true,
        arguments: {
            PARAM: { type: ArgumentType.STRING, menu: 'blockParamMenu', defaultValue: '_1' },
        },
    },
    // --- Return value (REPORTER) ---
    {
        opcode: 'returnValue',
        text: formatMessage({
            id: 'smalrubyRuby.returnValue',
            default: 'return value',
            description: 'Return value of the last Ruby method call',
        }),
        blockType: BlockType.REPORTER,
        disableMonitor: true,
    },
    // --- Return value truthy? (BOOLEAN) ---
    {
        opcode: 'returnValueTruthy',
        text: formatMessage({
            id: 'smalrubyRuby.returnValueTruthy',
            default: 'return value truthy?',
            description: 'Whether the return value is truthy (Ruby semantics: nil/false are falsy)',
        }),
        blockType: BlockType.BOOLEAN,
        disableMonitor: true,
    },
    // --- Set a list to the return value (COMMAND) ---
    // The field has the name of the list. It is not `LIST`, which the VM takes as the field of a
    // variable with an id, not as the menu of an extension.
    {
        opcode: 'setListToReturnValue',
        text: formatMessage({
            id: 'smalrubyRuby.setListToReturnValue',
            default: 'set list [LIST_NAME] to return value',
            description: 'Replace the content of a list with the array that the last Ruby method call returned',
        }),
        blockType: BlockType.COMMAND,
        arguments: {
            LIST_NAME: { type: ArgumentType.STRING, menu: 'listNames', defaultValue: ' ' },
        },
    },
];

module.exports = {
    getBlocks,
    menus,
};
