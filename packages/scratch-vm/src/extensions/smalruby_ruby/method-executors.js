const Variable = require('../../engine/variable');

/**
 * Keep the items of the array that a method returned on the thread, next to the return value.
 *
 * The return value of such a method is one string, the items joined with a space, so an item that has a
 * space in it cannot be found again from the string. The blocks that need the items (`[n]`, `first`,
 * "set list to return value") take them from here. A method that does not return an array forgets the
 * items of the method before it.
 * @param {object} util - Block utility (has util.thread).
 * @param {*} value - The return value.
 * @param {?Array} items - The items, or null when the method does not return an array.
 */
const keepReturnItems = (util, value, items) => {
    if (util.thread) util.thread._smalrubyReturnItems = items ? { value, items } : null;
};

/**
 * Execute a string method block.
 * @param {object} args - Block arguments.
 * @param {object} util - Block utility (has util.target, util.thread).
 * @param {Function} setReturnValue - Callback to store the return value.
 */
const executeStringMethod = (args, util, setReturnValue) => {
    const method = args.METHOD;
    const arg1 = args.ARG1;
    const arg2 = args.ARG2;
    let result;
    let returnItems = null;

    if (method.endsWith('!')) {
        // Bang method: receiver is variable name
        const variableName = args.RECEIVER;
        const target = util.target;
        const variable = target.lookupVariableByNameAndType(variableName, Variable.SCALAR_TYPE);
        if (!variable) {
            keepReturnItems(util, '', null);
            setReturnValue(util, '');
            return;
        }
        const string = String(variable.value || '');
        switch (method) {
            case 'reverse!':
                result = string.split('').reverse().join('');
                break;
            case 'delete!':
                result = string
                    .split('')
                    .filter((c) => !String(arg1 || '').includes(c))
                    .join('');
                break;
            case 'gsub!':
                result = arg2 === undefined ? string : string.replaceAll(String(arg1 || ''), String(arg2));
                break;
            default:
                result = string;
        }
        variable.value = result;
    } else {
        // Non-bang method: receiver is value
        const string = String(args.RECEIVER || '');
        switch (method) {
            case 'reverse':
                result = string.split('').reverse().join('');
                break;
            case 'upcase':
                result = string.toUpperCase();
                break;
            case 'downcase':
                result = string.toLowerCase();
                break;
            case 'empty?':
                result = string === '';
                break;
            case 'lines':
                result = string
                    .split('\n')
                    .filter((_, i, a) => i < a.length - 1 || _ !== '')
                    .map((l) => `${l}\n`)
                    .join(' ');
                // As Ruby: the last line has no new line when the string does not end with one.
                returnItems = string.match(/[^\n]*\n|[^\n]+$/g) || [];
                break;
            case 'delete':
                result = string
                    .split('')
                    .filter((c) => !String(arg1 || '').includes(c))
                    .join('');
                break;
            case 'gsub':
                result = arg2 === undefined ? string : string.replaceAll(String(arg1 || ''), String(arg2));
                break;
            case '*':
                result = string.repeat(Math.max(0, Math.floor(Number(arg1) || 0)));
                break;
            case 'split': {
                // The items are joined with a space, the form the array methods read. They are also kept
                // on the thread, so `[n]` of the return value takes the n-th item even when an item has a
                // space in it (issue #4461).
                // As Ruby: " " splits at the runs of white space and skips them at both ends, and the
                // empty items at the end are dropped ("a:b::".split(":") is ["a", "b"]).
                const separator = String(arg1 === undefined ? ' ' : arg1);
                const items =
                    separator === ' ' ? string.trim().split(/\s+/) : string === '' ? [] : string.split(separator);
                while (items.length > 0 && items[items.length - 1] === '') items.pop();
                result = items.join(' ');
                returnItems = items;
                break;
            }
            default:
                result = string;
        }
    }
    keepReturnItems(util, result, returnItems);
    setReturnValue(util, result);
};

/**
 * Resolve the receiver of a non-bang array method block to an items array.
 *
 * `data_listcontents` joins items with NO separator when every item is a
 * single character, so reconstructing the items from `args.RECEIVER`
 * (e.g. `"31415926"`) is lossy. Walk the block tree instead: when the
 * RECEIVER input is wired to a `data_listcontents` block, look up the
 * list directly and return a copy of `list.value`. Falls back to the
 * space-split heuristic for non-list receivers (e.g. literal strings).
 * @param {object} args - Block arguments.
 * @param {object} util - Block utility (provides target / thread).
 * @returns {Array<string>} The items array.
 */
const resolveListReceiverItems = (args, util) => {
    const target = util.target;
    const blocks = target && target.blocks;
    const currentBlockId = util.thread && util.thread.peekStack();
    if (blocks && currentBlockId) {
        const block = blocks.getBlock(currentBlockId);
        if (block && block.inputs && block.inputs.RECEIVER) {
            const inputBlockId = block.inputs.RECEIVER.block;
            if (inputBlockId) {
                const inputBlock = blocks.getBlock(inputBlockId);
                // The return value of `split` (issue #4461): the items it kept on the thread.
                const kept = util.thread._smalrubyReturnItems;
                if (
                    inputBlock &&
                    inputBlock.opcode === 'smalrubyRuby_returnValue' &&
                    kept &&
                    kept.value === String((args && args.RECEIVER) || '')
                ) {
                    return kept.items.slice();
                }
                if (
                    inputBlock &&
                    inputBlock.opcode === 'data_listcontents' &&
                    inputBlock.fields &&
                    inputBlock.fields.LIST
                ) {
                    const listField = inputBlock.fields.LIST;
                    const listVar = target.lookupVariableById
                        ? target.lookupVariableById(listField.id) ||
                          target.lookupVariableByNameAndType(listField.value, Variable.LIST_TYPE)
                        : target.lookupVariableByNameAndType(listField.value, Variable.LIST_TYPE);
                    if (listVar && Array.isArray(listVar.value)) {
                        return listVar.value.slice();
                    }
                }
            }
        }
    }
    const string = String((args && args.RECEIVER) || '');
    return string === '' ? [] : string.split(' ');
};

/**
 * Execute an array method block.
 * @param {object} args - Block arguments.
 * @param {object} util - Block utility.
 * @param {Function} setReturnValue - Callback to store the return value.
 */
const executeArrayMethod = (args, util, setReturnValue) => {
    const method = args.METHOD;
    const arg1 = args.ARG1;

    if (method.endsWith('!')) {
        // Bang method: receiver is variable name, modify list in place
        const variableName = args.RECEIVER;
        const target = util.target;
        const listVar = target.lookupVariableByNameAndType(variableName, Variable.LIST_TYPE);
        if (!listVar) {
            keepReturnItems(util, '', null);
            setReturnValue(util, '');
            return;
        }
        const items = listVar.value;
        let result;
        switch (method) {
            case 'sort!': {
                const nums = items.map(Number);
                if (nums.every((n) => !isNaN(n))) {
                    items.sort((a, b) => Number(a) - Number(b));
                } else {
                    items.sort();
                }
                result = items.join(' ');
                break;
            }
            case 'reverse!':
                items.reverse();
                result = items.join(' ');
                break;
            default:
                result = items.join(' ');
        }
        keepReturnItems(util, result, null);
        setReturnValue(util, result);
    } else {
        // Non-bang method: prefer list-aware resolution, fall back to
        // space-split for non-list receivers (e.g. literal strings).
        const items = resolveListReceiverItems(args, util);
        let result;
        let returnItems = null;
        switch (method) {
            case 'max': {
                if (items.length === 0) {
                    result = '';
                    break;
                }
                const nums = items.map(Number);
                result = nums.every((n) => !isNaN(n))
                    ? String(Math.max(...nums))
                    : items.reduce((a, b) => (a > b ? a : b));
                break;
            }
            case 'min': {
                if (items.length === 0) {
                    result = '';
                    break;
                }
                const nums = items.map(Number);
                result = nums.every((n) => !isNaN(n))
                    ? String(Math.min(...nums))
                    : items.reduce((a, b) => (a < b ? a : b));
                break;
            }
            case 'sort': {
                const nums = items.map(Number);
                const isNumbers = nums.every((n) => !isNaN(n));
                // The items are kept as they are written ("03"), as `sort!` does.
                returnItems = isNumbers ? items.slice().sort((a, b) => Number(a) - Number(b)) : items.slice().sort();
                result = isNumbers ? nums.sort((a, b) => a - b).join(' ') : returnItems.join(' ');
                break;
            }
            case 'reverse':
                returnItems = items.slice().reverse();
                result = returnItems.join(' ');
                break;
            case 'first':
                result = items.length > 0 ? items[0] : '';
                break;
            case 'last':
                result = items.length > 0 ? items[items.length - 1] : '';
                break;
            case 'empty?':
                result = items.length === 0;
                break;
            case 'join':
                result = items.join(arg1 === undefined ? '' : String(arg1));
                break;
            case '[]': {
                // Ruby counts from 0; a negative index counts from the end.
                const index = Math.floor(Number(arg1) || 0);
                const item = items[index < 0 ? items.length + index : index];
                result = item === undefined ? '' : item;
                break;
            }
            default:
                result = items.join(' ');
        }
        keepReturnItems(util, result, returnItems);
        setReturnValue(util, result);
    }
};

/**
 * Execute a hash method block.
 * @param {object} args - Block arguments.
 * @param {object} util - Block utility.
 * @param {Function} setReturnValue - Callback to store the return value.
 */
const executeHashMethod = (args, util, setReturnValue) => {
    const method = args.METHOD;
    const string = String(args.RECEIVER || '');
    let result;
    let returnItems = null;
    switch (method) {
        case 'keys':
        case 'values':
            // Receiver is list contents from the keys/values sub-list
            result = string;
            returnItems = resolveListReceiverItems(args, util);
            break;
        case 'empty?':
            result = string === '';
            break;
        default:
            result = string;
    }
    keepReturnItems(util, result, returnItems);
    setReturnValue(util, result);
};

/**
 * The items to put in a list for the return value of the thread: the items of the array that the last
 * method returned, or the value itself as one item. No value (nil, or `first` of an empty array) is an
 * empty list.
 * @param {object} util - Block utility (has util.thread).
 * @param {*} value - The return value.
 * @returns {Array} The items (a new array).
 */
const returnValueItems = (util, value) => {
    const kept = util.thread._smalrubyReturnItems;
    if (kept && kept.value === value) return kept.items.slice();
    return value === '' ? [] : [value];
};

module.exports = {
    executeStringMethod,
    executeArrayMethod,
    executeHashMethod,
    returnValueItems,
};
