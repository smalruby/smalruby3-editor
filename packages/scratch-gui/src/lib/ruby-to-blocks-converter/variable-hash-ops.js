// === Smalruby: This file is Smalruby-specific (Hash/list helper functions for variable converter) ===
import { Variable } from './constants';
import { RubyToBlocksConverterError } from './errors';
import { arrayCallError, hashCallError, variableReadBy } from './form-without-block-errors';

/**
 * Convert a data_variable block to data_listcontents for list operations.
 * When $a (global) or `@a` (instance) is used with array methods like .push(),
 * the variable read creates a data_variable block, but list operations need
 * a data_listcontents block with LIST field.
 * @param {object} converter - The converter instance.
 * @param {object} messages - The messages object for error messages.
 * @param {object} block - The receiver block to convert.
 * @returns {{block: object|null, converted: boolean}} The list block, and whether it is the array syntax of
 *     Ruby version 2 (a converted variable read, or a read of `@a` that is a list).
 */
export const convertToListBlock = function (converter, messages, block) {
    if (!converter._isBlock(block)) return { block: null, converted: false };

    // Already a list block. A read of `@a` that is a list (issue #1622) is the array syntax of
    // Ruby version 2 like a converted one: its index is from 0. `list("$a")` of version 1 is not.
    if (converter.isListBlock(block)) {
        const listReadBlockIds = converter._context.listReadBlockIds;
        return { block, converted: Boolean(listReadBlockIds && listReadBlockIds.has(block.id)) };
    }

    if (block.opcode !== 'data_variable') return { block: null, converted: false };

    // Only convert data_variable blocks in version 2
    if (converter.version < 2) {
        throw new RubyToBlocksConverterError(
            converter._context.currentNode,
            converter._translator(messages.arraySyntaxNotAvailableInV1),
        );
    }

    const varName = block.fields.VARIABLE.value;
    const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
    if (!variable) return { block: null, converted: false };

    let prefixedName;
    if (variable.scope === 'global') {
        prefixedName = `$${varName}`;
    } else if (variable.scope === 'instance') {
        prefixedName = `@${varName}`;
    } else if (variable.scope === 'local') {
        prefixedName = variable.originalName;
    } else {
        return { block: null, converted: false };
    }

    const listVar = converter._lookupOrCreateList(prefixedName);

    // Convert the block in-place
    block.opcode = 'data_listcontents';
    delete block.fields.VARIABLE;
    block.fields.LIST = {
        name: 'LIST',
        id: listVar.id,
        value: listVar.name,
        variableType: listVar.type,
    };

    return { block, converted: true };
};

/**
 * Determine whether a receiver block refers to a *known* list variable,
 * WITHOUT creating one.
 *
 * A variable read is always a data_variable block regardless of whether it
 * holds a scalar/String or an Array, so methods registered for both String and
 * Array receivers (reverse / reverse!) cannot be disambiguated by block type
 * alone. This inspects the tracked variable/list stores to decide which class
 * the receiver belongs to.
 *
 * Unlike convertToListBlock / _lookupOrCreateList, this never creates a list, so
 * it safely returns false for genuine scalar/String variables (avoiding the
 * side effect of accidentally registering a list for them).
 * @param {object} converter - The converter instance.
 * @param {object} block - The receiver block to inspect.
 * @returns {boolean} true if the receiver is (or references) a known list.
 */
export const isKnownListReceiver = function (converter, block) {
    if (!converter._isBlock(block)) return false;

    // Already a list block (data_listcontents).
    if (converter.isListBlock(block)) return true;

    if (block.opcode !== 'data_variable' || !block.fields || !block.fields.VARIABLE) {
        return false;
    }

    // A data_variable's VARIABLE.value is the key under which a corresponding
    // list would live in _context.lists: the bare name for global/instance and
    // the transformed name (e.g. `_ticket_1_`) for locals. Local scalars and
    // lists deliberately share this transformed name so that convertToListBlock
    // can recover the list from a scalar read; here we only *peek* (never
    // create). A genuine scalar/String variable has no matching list entry, so
    // this correctly returns false for them.
    const varName = block.fields.VARIABLE.value;
    const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
    const list = converter._context.lists[varName];
    if (variable && (variable.scope === 'global' || variable.scope === 'instance')) {
        // Whether `@a` is a variable or a list is decided from what is known (issue #1622). When
        // nothing tells, a list that this code has made of the name (`@a.length` before) is `@a`.
        const kind = converter._kindOfVariable(variable);
        if (kind !== null) return kind === 'list';
        return Boolean(list) && list.scope === variable.scope;
    }
    if (!list) return false;
    // The code sets the local to a string or a number and never uses it as a list, so a list of
    // that name is not this local, even before the assignment is converted (issue #1613).
    return !converter._isUsedOnlyAsScalar(list);
};

/**
 * Determine whether a receiver block reads a variable that was set to a string and is not a list.
 * `length` / `include?` / `empty?` / `[i]` are methods of both String and Array, and a variable
 * read is a data_variable block either way, so the list handlers would make a list of the same
 * name as the string variable (`@a = "x"` then `@a.length`), and the string variable would be
 * dropped with the script that sets it (issue #1593). For such a receiver the list handlers leave
 * it to the string handlers. Never creates a list.
 * @param {object} converter - The converter instance.
 * @param {object} block - The receiver block to inspect.
 * @returns {boolean} true if the receiver reads a variable known to hold a string.
 */
export const isKnownStringReceiver = function (converter, block) {
    if (!converter._isBlock(block) || block.opcode !== 'data_variable' || !block.fields || !block.fields.VARIABLE) {
        return false;
    }
    if (isKnownListReceiver(converter, block)) return false;
    const varName = block.fields.VARIABLE.value;
    const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
    if (!variable) return false;
    // Set to a string here, or set only to scalars anywhere in the code (`@a = gets`, a number set
    // last, or an assignment after this read, issue #1613): Scratch reads the variable as text.
    if (variable.dataType === 'string') return true;
    if (variable.scope === 'global' || variable.scope === 'instance') {
        return converter._kindOfVariable(variable) === 'scalar';
    }
    return converter._isUsedOnlyAsScalar(variable);
};

/**
 * The block of `x` when a Ruby index is `x - 1` (issue #2115).
 * A block made in the block editor with the index `k` ("item (k) of", "letter (k) of") is written
 * `[k - 1]`, so `[k - 1]` is the index `k` of the block: the same blocks and the same Ruby come
 * back. Without this, it became "((k - 1) + 1)". Only a subtraction of the integer 1 from a block
 * is taken, with no comment (a `@ruby:` mark keeps another Ruby form, such as `@a.index(x)`).
 * `3 - 1` stays as it is: the generator would write the index 3 as `2`.
 * The subtraction and its `1` are dropped from the context.
 * @param {object} converter - The converter instance.
 * @param {object} index - The index block or value.
 * @param {?Function} keepsMinuend - Returns true for a block of `x` that must stay `x - 1` + 1.
 * @returns {?object} The block of `x`, or null when the index is not `x - 1`.
 */
const indexCountedFromOne = function (converter, index, keepsMinuend) {
    if (!converter._isBlock(index) || index.opcode !== 'operator_subtract' || index.comment) return null;
    const blocks = converter._context.blocks;
    const minuendInput = index.inputs.NUM1;
    const oneInput = index.inputs.NUM2;
    if (!minuendInput || !oneInput || !minuendInput.block || minuendInput.block === minuendInput.shadow) return null;
    const one = blocks[oneInput.block];
    if (!one || !one.shadow || oneInput.block !== oneInput.shadow || !one.fields.NUM) return null;
    if (String(one.fields.NUM.value) !== '1') return null;
    const minuend = blocks[minuendInput.block];
    if (!minuend || (keepsMinuend && keepsMinuend(minuend))) return null;
    index.inputs.NUM1 = { ...minuendInput, block: minuendInput.shadow };
    converter._discardBlock(index);
    minuend.parent = null;
    return minuend;
};

/**
 * Adjust a 0-indexed Ruby array index to 1-indexed Scratch list index.
 * Always wraps in operator_add(index, 1) with `@ruby`:array:index comment
 * to enable round-trip conversion.
 * @param {object} converter - The converter instance.
 * @param {object} index - The index block or value.
 * @param {boolean} converted - Whether the receiver was converted to a list block.
 * @param {?Function} keepsMinuend - Returns true for a block of `x` that `x - 1` must not become.
 * @returns {object} The adjusted index.
 */
export const adjustIndex = function (converter, index, converted, keepsMinuend = null) {
    if (!converted) return index;
    const counted = indexCountedFromOne(converter, index, keepsMinuend);
    if (counted) return counted;
    const addBlock = converter._createBlock('operator_add', 'value');
    converter._addNumberInput(addBlock, 'NUM1', 'math_number', index, 0);
    converter._addNumberInput(addBlock, 'NUM2', 'math_number', 1, 0);
    addBlock.comment = converter._createComment('@ruby:array:index', addBlock.id);
    return addBlock;
};

/**
 * Convert a hash bracket read: $a[:key] or $a["key"].
 * Generates data_itemoflist(INDEX: data_itemnumoflist(key, keys_list), values_list).
 * @param {object} converter - The converter instance.
 * @param {object} receiver - The receiver block (data_variable).
 * @param {*} keyArg - The key argument (symbol or string).
 * @returns {object|null} The generated block, or null on failure.
 */
export const convertHashGet = function (converter, receiver, keyArg) {
    if (!converter._isBlock(receiver) || receiver.opcode !== 'data_variable') return null;

    const varName = receiver.fields.VARIABLE.value;
    const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
    if (!variable) return null;

    let prefixedName;
    if (variable.scope === 'global') {
        prefixedName = `$${varName}`;
    } else if (variable.scope === 'instance') {
        prefixedName = `@${varName}`;
    } else if (variable.scope === 'local') {
        prefixedName = variable.originalName;
    } else {
        return null;
    }

    const keysListName = converter._hashKeysListName(prefixedName);
    const valuesListName = converter._hashValuesListName(prefixedName);
    const keysList = converter._lookupOrCreateList(keysListName);
    const valuesList = converter._lookupOrCreateList(valuesListName);

    let keyStr;
    let commentMarker;
    if (converter._isSymbol(keyArg)) {
        const symName = converter._getSymbolValue(keyArg);
        keyStr = `:${symName}`;
        commentMarker = '@ruby:hash:get:sym';
    } else {
        keyStr = converter._isPrimitive(keyArg) ? keyArg.value : keyArg;
        commentMarker = '@ruby:hash:get:str';
    }

    // Create data_itemnumoflist block for key lookup
    const numBlock = converter._createBlock('data_itemnumoflist', 'value', {
        fields: {
            LIST: {
                name: 'LIST',
                id: keysList.id,
                value: keysList.name,
                variableType: keysList.type,
            },
        },
    });
    converter._addTextInput(numBlock, 'ITEM', keyStr, 'thing');

    // Create data_itemoflist block for value retrieval
    const block = converter._changeBlock(receiver, 'data_itemoflist', 'value');
    delete block.fields.VARIABLE;
    block.fields.LIST = {
        name: 'LIST',
        id: valuesList.id,
        value: valuesList.name,
        variableType: valuesList.type,
    };
    converter._addNumberInput(block, 'INDEX', 'math_integer', numBlock, 1);

    // Include @ruby:lvar prefix for local variables
    if (variable.scope === 'local') {
        commentMarker = `@ruby:lvar:${variable.originalName}:${variable.scopeIndex},${commentMarker}`;
    }
    block.comment = converter._createComment(commentMarker, block.id);

    return block;
};

/**
 * Convert a hash bracket write (upsert): $a[:key] = value.
 * Generates delete+push pattern (4 blocks).
 * @param {object} converter - The converter instance.
 * @param {object} receiver - The receiver block (data_variable).
 * @param {*} keyArg - The key argument (symbol or string).
 * @param {*} valueArg - The value to set.
 * @returns {object|null} The generated block chain, or null on failure.
 */
export const convertHashSet = function (converter, receiver, keyArg, valueArg) {
    if (!converter._isBlock(receiver) || receiver.opcode !== 'data_variable') return null;

    const varName = receiver.fields.VARIABLE.value;
    const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
    if (!variable) return null;

    let prefixedName;
    if (variable.scope === 'global') {
        prefixedName = `$${varName}`;
    } else if (variable.scope === 'instance') {
        prefixedName = `@${varName}`;
    } else if (variable.scope === 'local') {
        prefixedName = variable.originalName;
    } else {
        return null;
    }

    const keysListName = converter._hashKeysListName(prefixedName);
    const valuesListName = converter._hashValuesListName(prefixedName);
    const keysList = converter._lookupOrCreateList(keysListName);
    const valuesList = converter._lookupOrCreateList(valuesListName);

    let keyStr;
    let commentMarker;
    if (converter._isSymbol(keyArg)) {
        const symName = converter._getSymbolValue(keyArg);
        keyStr = `:${symName}`;
        commentMarker = '@ruby:hash:set:sym';
    } else {
        keyStr = converter._isPrimitive(keyArg) ? keyArg.value : keyArg;
        commentMarker = '@ruby:hash:set:str';
    }

    // Handle symbol values
    let valueItem;
    if (converter._isPrimitive(valueArg) && valueArg.type === 'sym') {
        valueItem = converter._symbolToBlock(valueArg.value, valueArg.node);
    } else if (converter._isNumber(valueArg)) {
        valueItem = converter._numberToText(valueArg);
    } else if (converter._isString(valueArg)) {
        valueItem = converter._isPrimitive(valueArg) ? valueArg.value : valueArg;
    } else {
        valueItem = valueArg;
    }

    // Block 1: delete from values list
    const deleteValuesBlock = converter._changeBlock(receiver, 'data_deleteoflist', 'statement');
    delete deleteValuesBlock.fields.VARIABLE;
    deleteValuesBlock.fields.LIST = {
        name: 'LIST',
        id: valuesList.id,
        value: valuesList.name,
        variableType: valuesList.type,
    };
    const numBlock1 = converter._createBlock('data_itemnumoflist', 'value', {
        fields: {
            LIST: {
                name: 'LIST',
                id: keysList.id,
                value: keysList.name,
                variableType: keysList.type,
            },
        },
    });
    converter._addTextInput(numBlock1, 'ITEM', keyStr, 'thing');
    converter._addNumberInput(deleteValuesBlock, 'INDEX', 'math_integer', numBlock1, 1);

    // Include @ruby:lvar prefix for local variables
    if (variable.scope === 'local') {
        commentMarker = `@ruby:lvar:${variable.originalName}:${variable.scopeIndex},${commentMarker}`;
    }
    deleteValuesBlock.comment = converter._createComment(commentMarker, deleteValuesBlock.id);

    // Block 2: delete from keys list
    const deleteKeysBlock = converter._createBlock('data_deleteoflist', 'statement', {
        fields: {
            LIST: {
                name: 'LIST',
                id: keysList.id,
                value: keysList.name,
                variableType: keysList.type,
            },
        },
    });
    const numBlock2 = converter._createBlock('data_itemnumoflist', 'value', {
        fields: {
            LIST: {
                name: 'LIST',
                id: keysList.id,
                value: keysList.name,
                variableType: keysList.type,
            },
        },
    });
    converter._addTextInput(numBlock2, 'ITEM', keyStr, 'thing');
    converter._addNumberInput(deleteKeysBlock, 'INDEX', 'math_integer', numBlock2, 1);
    deleteKeysBlock.comment = converter._createComment('@ruby:hash:set:delete:key', deleteKeysBlock.id);

    // Block 3: push key
    const pushKeyBlock = converter._createBlock('data_addtolist', 'statement', {
        fields: {
            LIST: {
                name: 'LIST',
                id: keysList.id,
                value: keysList.name,
                variableType: keysList.type,
            },
        },
    });
    converter._addTextInput(pushKeyBlock, 'ITEM', keyStr, 'thing');
    pushKeyBlock.comment = converter._createComment('@ruby:hash:set:push:key', pushKeyBlock.id);

    // Block 4: push value
    const pushValueBlock = converter._createBlock('data_addtolist', 'statement', {
        fields: {
            LIST: {
                name: 'LIST',
                id: valuesList.id,
                value: valuesList.name,
                variableType: valuesList.type,
            },
        },
    });
    converter._addTextInput(pushValueBlock, 'ITEM', converter._numberToText(valueItem), 'thing');
    pushValueBlock.comment = converter._createComment('@ruby:hash:set:push:value', pushValueBlock.id);

    return converter._linkBlocks([deleteValuesBlock, deleteKeysBlock, pushKeyBlock, pushValueBlock]);
};

/**
 * Get the Ruby name of a variable in the converter's stores (`@h`, `$h`, or the local's own name).
 * @param {object} variable - The variable.
 * @returns {?string} The Ruby name, or null for an unknown scope.
 */
const rubyNameOfVariable = function (variable) {
    if (variable.scope === 'global') return `$${variable.name}`;
    if (variable.scope === 'instance') return `@${variable.name}`;
    if (variable.scope === 'local') return variable.originalName;
    return null;
};

/**
 * Find the two lists (keys and values) that hold the hash a receiver reads, for the methods of Hash
 * that are also methods of Array or String (`length` / `empty?`). A receiver is a hash when the code
 * sets it to a hash literal (the analysis, `variables.uses`) or the lists of the hash already exist (a hash
 * of the project, or set earlier in this code). Otherwise these methods would use a list named
 * after the hash, which is always empty (issue #1652).
 * @param {object} converter - The converter instance.
 * @param {object} receiver - The receiver block.
 * @param {boolean} [assumeHash] - Treat any variable as a hash (`key?` is a method of Hash only).
 * @returns {?{variable: object, keysList: object, valuesList: object, lvarComment: ?string}}
 *     The lists of the hash, or null when the receiver is not a hash variable.
 */
export const hashListsOfReceiver = function (converter, receiver, assumeHash = false) {
    if (!converter._isBlock(receiver) || receiver.opcode !== 'data_variable' || !receiver.fields.VARIABLE) {
        return null;
    }
    const varName = receiver.fields.VARIABLE.value;
    const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
    if (!variable || variable.isArgument) return null;
    const rubyName = rubyNameOfVariable(variable);
    if (!rubyName) return null;

    const keysListName = converter._hashKeysListName(rubyName);
    if (!assumeHash) {
        const uses = converter._variableUsesOf(variable);
        const setToHash = Boolean(uses) && uses.hash && !uses.list && !uses.scalar;
        // The lists are kept under the bare name (`_hash_h_keys_`) with their scope. A hash of the
        // project (`$h = {...}` in the stage, read in a sprite) is one only when this code does not
        // set the name to something else.
        const existing = converter._context.lists[keysListName.replace(/^[$@]/, '')];
        const listsExist =
            variable.scope !== 'local' &&
            Boolean(existing) &&
            existing.scope === variable.scope &&
            !(uses && (uses.list || uses.scalar));
        if (!setToHash && !listsExist) return null;
    }
    return {
        variable,
        keysList: converter._lookupOrCreateList(keysListName),
        valuesList: converter._lookupOrCreateList(converter._hashValuesListName(rubyName)),
        lvarComment: variable.scope === 'local' ? `@ruby:lvar:${variable.originalName}:${variable.scopeIndex}` : null,
    };
};

/**
 * The variable that the receiver of the call being converted reads (see `variableReadBy`).
 * @param {object} converter - The converter instance.
 * @returns {?{name: string, originalName: string, scope: string}} The variable, or null for another receiver.
 */
const variableReadByReceiver = function (converter) {
    const node = converter._context.currentNode;
    return variableReadBy(converter, node && node.receiver);
};

// A name that is also set to another value, or that is a block parameter too (`do |h|`): the line may be right.
const isSetToAnotherValue = (use) => use.scalar || use.symbol || use.notSymbol;

/**
 * Whether the project has the lists of a hash with the name of a variable.
 * @param {object} converter - The converter instance.
 * @param {object} variable - The global or instance variable (`variableReadBy`).
 * @returns {boolean} true if it does.
 */
const isHashOfProject = (converter, variable) =>
    converter._ownerHasVariable(
        variable.scope,
        converter._hashKeysListName(variable.originalName).replace(/^[$@]/, ''),
        Variable.LIST_TYPE,
    );

/**
 * Whether the receiver of the call being converted is a hash, for the errors of the methods that a hash has
 * no block for (issues #4722 / #4782). The lists of a hash stay in the project after its name is set to a
 * string or an array. When nothing tells which one it is, the line may be right, so it is not a hash here.
 * Unlike `hashListsOfReceiver`, a method of a list on the name (`@h = {}` then `@h.push(1)`) does not make
 * it a list: that call is what is wrong.
 * @param {object} converter - The converter instance.
 * @param {object} receiver - The receiver block.
 * @returns {boolean} true if it is a hash.
 */
const isHashReceiver = function (converter, receiver) {
    // Version 1 has no hash: `$h.push(1)` keeps the error that tells to change the version
    if (converter.version < 2) return false;
    const variable = variableReadByReceiver(converter);
    const use = variable && converter._settingUsesOf(variable);
    if (use) {
        if (use.arrayLiteral || isSetToAnotherValue(use)) return false;
        if (use.hash) return true;
        // Only methods of a list are used on the name (`$h.clear`): what the project has tells what it is.
        if (use.list && variable.scope !== 'local') {
            const { name, scope } = variable;
            return !converter._ownerHasVariable(scope, name, null) && isHashOfProject(converter, variable);
        }
    }
    return !isKnownStringReceiver(converter, receiver) && Boolean(hashListsOfReceiver(converter, receiver));
};

const LIST_FILLING_OPCODES = new Set(['data_addtolist', 'data_insertatlist', 'data_replaceitemoflist']);

/**
 * Whether a list of the project has items, or a block that puts one in it. The converter makes a list of a
 * name that nothing sets when it guesses (`$s.length`), so a list alone does not tell that `$s` is an array.
 * @param {object} converter - The converter instance.
 * @param {string} scope - 'global' or 'instance'.
 * @param {string} name - The name of the list in Scratch.
 * @returns {boolean} true if the list is used as a list.
 */
const isListOfProjectFilled = function (converter, scope, name) {
    const owner = converter._ownerOfScope(scope);
    const list = Object.values((owner && owner.variables) || {}).find(
        (variable) => variable.name === name && variable.type === Variable.LIST_TYPE,
    );
    if (!list) return false;
    if (Array.isArray(list.value) && list.value.length > 0) return true;
    const targets = (scope === 'global' && converter.vm && converter.vm.runtime.targets) || [owner];
    return targets.some((target) =>
        Object.values(target.blocks._blocks).some(
            ({ opcode, fields }) =>
                LIST_FILLING_OPCODES.has(opcode) && Boolean(fields.LIST) && fields.LIST.id === list.id,
        ),
    );
};

/**
 * Whether the receiver of the call being converted is an array, for the errors of the methods that an array
 * has no block for (`@a.delete(1)`, issue #4782). As for a hash, only when it is clear.
 * @param {object} converter - The converter instance.
 * @returns {boolean} true if it is an array.
 */
const isArrayReceiver = function (converter) {
    // `$a` of version 1 is always a variable: a list is `list("$a")`
    if (converter.version < 2) return false;
    const variable = variableReadByReceiver(converter);
    if (!variable) return false;
    const use = converter._settingUsesOf(variable);
    if (use) {
        if (use.hash || isSetToAnotherValue(use)) return false;
        if (use.arrayLiteral) return true;
    }
    if (variable.scope === 'local') {
        // A parameter that a call gives an array to. `push` alone does not tell: a String has `<<` too.
        return converter._listOfParameterRead(converter._toSnakeCaseLowercase(variable.name)) !== null;
    }
    if (converter._kindOfVariable(variable) !== 'list') return false;
    const { name, scope } = variable;
    if (use && use.list) return !converter._ownerHasVariable(scope, name, Variable.SCALAR_TYPE);
    return isListOfProjectFilled(converter, scope, converter._listNameOfAlias(variable.originalName) || name);
};

/**
 * Reject a method that a hash has no block for: it became a block of a string or of an empty list named
 * after the hash, which ran and did nothing without saying so (issues #4722 / #4782).
 * @param {object} converter - The converter instance.
 * @param {object} receiver - The receiver block.
 */
export const rejectHashReceiver = function (converter, receiver) {
    if (!isHashReceiver(converter, receiver)) return;
    // A receiver that is not a variable in the code is the getter of `attr_accessor` (`foo` is `@foo`)
    const read = variableReadByReceiver(converter);
    const name = read ? read.originalName : rubyNameOfVariable(hashListsOfReceiver(converter, receiver).variable);
    throw hashCallError(converter, converter._context.currentNode, name);
};

/**
 * Reject a method that an array has no block for (see `rejectHashReceiver`).
 * @param {object} converter - The converter instance.
 */
export const rejectArrayReceiver = function (converter) {
    if (isArrayReceiver(converter)) {
        const { originalName } = variableReadByReceiver(converter);
        throw arrayCallError(converter, converter._context.currentNode, originalName);
    }
};

/**
 * Reject a call that has a symbol as an argument and could not be converted, when its receiver may be a hash:
 * the error of a symbol tells to write `.to_s`, which does not make a method of a hash work
 * (`@h.fetch(:a.to_s)`). Less sure than `isHashReceiver` is enough, as the call is an error anyway and Ruby
 * takes no symbol for a method of a string: a name that is a variable in the project beside the hash, which
 * this code does not set, is a hash here (issue #4909).
 * @param {object} converter - The converter instance.
 * @param {object} node - The CallNode.
 */
export const rejectSymbolGivenToHash = function (converter, node) {
    if (converter.version < 2) return;
    const variable = variableReadBy(converter, node.receiver);
    if (!variable) return;
    const use = converter._settingUsesOf(variable);
    if (use && (use.arrayLiteral || isSetToAnotherValue(use))) return;
    const setToHash = Boolean(use) && use.hash;
    const mayBeHash =
        variable.scope !== 'local' &&
        converter._kindOfVariable(variable) !== 'list' &&
        isHashOfProject(converter, variable);
    if (setToHash || mayBeHash) throw hashCallError(converter, node, variable.originalName);
};

/**
 * Point a block at a list (sets its LIST field).
 * @param {object} block - The block.
 * @param {object} list - The list in the converter's stores.
 */
export const setListField = function (block, list) {
    if (block.fields) delete block.fields.VARIABLE;
    block.fields = block.fields || {};
    block.fields.LIST = {
        name: 'LIST',
        id: list.id,
        value: list.name,
        variableType: list.type,
    };
};

const HASH_VALUE_PRIMITIVE_TYPES = new Set(['sym', 'str', 'int', 'float']);

/**
 * Reject a value that a hash cannot hold as a block. A hash is two lists of text (keys and values),
 * so a hash, an array, or nil in it would be lost: the converter used to put `0` there without
 * saying so (issue #1654). Numbers, strings, symbols, and expressions (blocks) are kept.
 * @param {object} converter - The converter instance.
 * @param {object} messages - The messages object for error messages.
 * @param {*} value - The value of a hash entry.
 */
export const rejectHashValueThatIsNotABlock = function (converter, messages, value) {
    if (!converter._isPrimitive(value) || HASH_VALUE_PRIMITIVE_TYPES.has(value.type)) return;
    const node = value.node || converter._context.currentNode;
    throw new RubyToBlocksConverterError(
        node,
        converter._translator(messages.hashValueNotSupported, {
            SOURCE: converter._truncateSource(converter._getSource(node)),
        }),
    );
};

/**
 * Reject a key of a hash literal that is not a symbol or a string. Such an entry used to be skipped,
 * and the whole assignment came back empty (issue #1654).
 * @param {object} converter - The converter instance.
 * @param {object} messages - The messages object for error messages.
 * @param {*} key - The key of a hash entry.
 */
export const rejectHashKeyThatIsNotSymbolOrString = function (converter, messages, key) {
    if (converter._isSymbol(key) || converter._isString(key)) return;
    const node = (converter._isPrimitive(key) || converter._isBlock(key)) && key.node;
    const errorNode = node || converter._context.currentNode;
    throw new RubyToBlocksConverterError(
        errorNode,
        converter._translator(messages.hashKeyNotSupported, {
            SOURCE: converter._truncateSource(converter._getSource(errorNode)),
        }),
    );
};
