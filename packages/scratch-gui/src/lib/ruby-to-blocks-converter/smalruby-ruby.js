// === Smalruby: This file is Smalruby-specific (Ruby method extension converter) ===
import { messages } from './converter-errors';
import { RubyToBlocksConverterError } from './errors';
import {
    buildMutation,
    stringMethodArgs,
    stringMethodMenuItems,
    arrayMethodArgs,
    arrayMethodMenuItems,
    hashMethodArgs,
    hashMethodMenuItems,
} from './smalruby-ruby-definitions';
import { convertToListBlock, hashListsOfReceiver, isKnownListReceiver } from './variable-hash-ops';

// Set of all registered method names per class
const STRING_METHODS = new Set(Object.keys(stringMethodArgs));
const ARRAY_METHODS = new Set(Object.keys(arrayMethodArgs));
const HASH_METHODS = new Set(Object.keys(hashMethodArgs));

/**
 * Converter for Smalruby Ruby extension blocks.
 */
const SmalrubyRubyConverter = {
    register: function (converter) {
        // --- Helper: create a class method COMMAND block ---
        const createMethodBlock = (opcode, method, receiver, args, methodArgs, menuItems) => {
            const mutation = buildMutation(
                method,
                `${opcode.replace('smalrubyRuby_', '').replace('Method', '')}MethodMenu`,
                methodArgs,
                menuItems,
            );
            if (!mutation) return null;
            const block = converter._createBlock(opcode, 'statement', {
                mutation,
            });
            converter._addTextInput(block, 'RECEIVER', receiver, 'string');
            converter._addField(block, 'METHOD', method);
            const addArg = (name, value, defaultVal) => {
                if (converter._isNumber(value)) {
                    converter._addNumberInput(block, name, 'math_number', value, 0);
                } else {
                    converter._addTextInput(block, name, value, defaultVal);
                }
            };
            if (args.length > 0) {
                addArg('ARG1', args[0], '');
            }
            if (args.length > 1) {
                addArg('ARG2', args[1], '');
            }
            return block;
        };

        const throwBangMethodReceiverError = (method) => {
            throw new RubyToBlocksConverterError(
                converter._context.currentNode,
                converter._translator(messages.bangMethodReceiver, { METHOD: method }),
            );
        };

        // --- Helper: create a bang method COMMAND block ---
        const createBangMethodBlock = (opcode, method, receiver, args, methodArgs, menuItems) => {
            // `foo("qa").reverse!`: the variable that keeps the value is not in the program (issue #5367)
            if (converter._isMethodCallValue(receiver)) throwBangMethodReceiverError(method);
            // `@b.sort!` where `@b` is read as a list. A list has no other method that changes it here.
            const isListMethod = converter.version >= 2 && opcode === 'smalrubyRuby_arrayMethod';
            const varInfo =
                converter.lookupVariableFromVariableBlock(receiver) ||
                (isListMethod && converter.lookupListFromListBlock(receiver));
            if (!varInfo) return null;
            // Version 1 reads `@_a_list_`, the list `a` beside the variable `a`, as a variable of that name
            const rubyName = converter._rubyNameOfVariable(varInfo);
            const isListAlias =
                opcode === 'smalrubyRuby_arrayMethod' &&
                converter.isVariableBlock(receiver) &&
                converter._listNameOfAlias(rubyName) !== null;
            const changed = isListAlias ? converter._lookupOrCreateList(rubyName) : varInfo;
            const mutation = buildMutation(
                method,
                `${opcode.replace('smalrubyRuby_', '').replace('Method', '')}MethodMenu`,
                methodArgs,
                menuItems,
            );
            if (!mutation) return null;
            const block = converter._createBlock(opcode, 'statement', {
                mutation,
            });
            converter._addField(block, 'RECEIVER', changed.name);
            // The receiver is kept as the variable's name: drop its block.
            converter._discardValue(receiver);
            converter._addField(block, 'METHOD', method);
            if (args.length > 0) {
                converter._addTextInput(block, 'ARG1', args[0], '');
            }
            if (args.length > 1) {
                converter._addTextInput(block, 'ARG2', args[1], '');
            }
            return block;
        };

        // --- Helper: reject `reverse!` and others of a value ("ab".reverse!, @x.to_s.reverse!) ---
        // They change a variable or a list by its name. The Ruby of a block with another block in its
        // receiver is written so (issue #5343).
        const rejectValueReceiverOfBang = (method, numArgs) => {
            converter.registerOnSend(['string', 'block'], method, numArgs, () =>
                throwBangMethodReceiverError(method),
            );
        };

        // --- Register string methods ---
        // `reverse` / `reverse!` are registered for both String and Array
        // receivers. A variable read is always a data_variable block, so when
        // the receiver is a *known list variable* the String handler must
        // decline (return null) to let dispatch fall through to the Array
        // handler (which rewrites the receiver to data_listcontents). Genuine
        // scalar/String variables and string literals are not known lists, so
        // they keep using String#<method> (no regression). The array that a method
        // returns (`"a:b".split(":").reverse`) is not a String either (#5039).
        const declineForListReceiver = (method, receiver) =>
            ARRAY_METHODS.has(method) &&
            (isKnownListReceiver(converter, receiver) || converter._isArrayReturnValue(receiver));

        const registerStringMethod = (method, numArgs) => {
            if (method.endsWith('!')) {
                converter.registerOnSend(['variable'], method, numArgs, (params) => {
                    const { receiver, args } = params;
                    if (declineForListReceiver(method, receiver)) return null;
                    return createBangMethodBlock(
                        'smalrubyRuby_stringMethod',
                        method,
                        receiver,
                        args,
                        stringMethodArgs,
                        stringMethodMenuItems,
                    );
                });
            } else {
                converter.registerOnSend(['string', 'block', 'variable'], method, numArgs, (params) => {
                    const { receiver, args } = params;
                    if (declineForListReceiver(method, receiver)) return null;
                    return createMethodBlock(
                        'smalrubyRuby_stringMethod',
                        method,
                        receiver,
                        args,
                        stringMethodArgs,
                        stringMethodMenuItems,
                    );
                });
            }
        };

        // 0-arg string methods (empty? handled by operators.js)
        ['reverse', 'upcase', 'downcase', 'lines'].forEach((m) => registerStringMethod(m, 0));
        // 1-arg string methods
        registerStringMethod('delete', 1);
        registerStringMethod('split', 1);
        // `[n]` of what `split` gives (`"10:3".split(":")[0]`) is the n-th item, not the n-th letter
        // (issue #4461): the method block `[]` of an array, whose receiver is the return value of `split`.
        converter.registerOnSend(['block'], '[]', 1, (params) => {
            const { receiver, args } = params;
            if (!converter._isBlock(receiver) || receiver.opcode !== 'smalrubyRuby_returnValue') return null;
            const sources = converter._context.returnValueSources || {};
            const source = converter._context.blocks[sources[receiver.id]];
            if (!source || source.opcode !== 'smalrubyRuby_stringMethod') return null;
            if (!source.fields.METHOD || source.fields.METHOD.value !== 'split') return null;
            if (!converter._isNumberOrBlock(args[0])) return null;
            return createMethodBlock(
                'smalrubyRuby_arrayMethod',
                '[]',
                receiver,
                args,
                arrayMethodArgs,
                arrayMethodMenuItems,
            );
        });
        // String#* — only for string literal receivers to avoid conflict with numeric *
        converter.registerOnSend(['string'], '*', 1, (params) => {
            const { receiver, args } = params;
            return createMethodBlock(
                'smalrubyRuby_stringMethod',
                '*',
                receiver,
                args,
                stringMethodArgs,
                stringMethodMenuItems,
            );
        });
        // 2-arg string methods
        registerStringMethod('gsub', 2);
        // bang methods
        registerStringMethod('reverse!', 0);
        registerStringMethod('delete!', 1);
        registerStringMethod('gsub!', 2);
        rejectValueReceiverOfBang('reverse!', 0);
        rejectValueReceiverOfBang('delete!', 1);
        rejectValueReceiverOfBang('gsub!', 2);
        rejectValueReceiverOfBang('sort!', 0);

        // --- Helper: reject an array literal receiver ([1, 2].each, [1, 2].first, ...) ---
        // Scratch has no reporter for a list literal, so the array would be lost and the
        // receiver would come back as `""` (#1621). Report the line instead.
        const rejectArrayLiteralReceiver = (method, receiver) => {
            if (!converter._isArray(receiver)) return;
            throw new RubyToBlocksConverterError(
                converter._context.currentNode,
                converter._translator(messages.arrayLiteralReceiver, { METHOD: method }),
            );
        };

        // --- Register array methods ---
        const registerArrayMethod = (method, numArgs) => {
            if (method.endsWith('!')) {
                converter.registerOnSend(['variable'], method, numArgs, (params) => {
                    const { receiver, args } = params;
                    return createBangMethodBlock(
                        'smalrubyRuby_arrayMethod',
                        method,
                        receiver,
                        args,
                        arrayMethodArgs,
                        arrayMethodMenuItems,
                    );
                });
            } else {
                converter.registerOnSend(['string', 'block', 'variable', 'array'], method, numArgs, (params) => {
                    let { receiver } = params;
                    const { args } = params;
                    rejectArrayLiteralReceiver(method, receiver);
                    // Convert data_variable to data_listcontents for list variables
                    const result = convertToListBlock(converter, messages, receiver);
                    if (result.converted) {
                        receiver = result.block;
                    }
                    return createMethodBlock(
                        'smalrubyRuby_arrayMethod',
                        method,
                        receiver,
                        args,
                        arrayMethodArgs,
                        arrayMethodMenuItems,
                    );
                });
            }
        };

        // 0-arg array methods (empty? handled by variable-list-ops.js)
        ['max', 'min', 'sort', 'reverse', 'first', 'last'].forEach((m) => registerArrayMethod(m, 0));
        // join: 0-1 args
        registerArrayMethod('join', 0);
        registerArrayMethod('join', 1);
        // bang methods
        registerArrayMethod('sort!', 0);
        registerArrayMethod('reverse!', 0);

        // `list("$a").replace("10:3".split(":"))`: how the block of `$a = "10:3".split(":")` is written in
        // version 1, which has no array (issue #5039).
        converter.registerOnSend(['variable'], 'replace', 1, (params) => {
            const { receiver, args } = params;
            if (converter.version >= 2 || !converter._isBlock(receiver)) return null;
            if (receiver.opcode !== 'data_listcontents' || !converter._isArrayReturnValue(args[0])) return null;
            const block = converter._createBlock('smalrubyRuby_setListToReturnValue', 'statement');
            converter._addField(block, 'LIST_NAME', receiver.fields.LIST.value);
            converter._discardValue(receiver);
            converter._discardValue(args[0]);
            return block;
        });

        // --- Helper: reject a hash literal receiver ({a: 1}.keys, {a: 1}.each, ...) ---
        // Scratch has no reporter for a hash literal, so the hash would be lost and the
        // receiver would come back as `""` (#1625). Report the line instead.
        const rejectHashLiteralReceiver = (method, receiver) => {
            if (!converter._isHash(receiver)) return;
            throw new RubyToBlocksConverterError(
                converter._context.currentNode,
                converter._translator(messages.hashLiteralReceiver, { METHOD: method }),
            );
        };

        // --- Register hash methods ---
        const registerHashMethod = (method) => {
            converter.registerOnSend(['string', 'block', 'variable', 'hash'], method, 0, (params) => {
                const { receiver } = params;
                rejectHashLiteralReceiver(method, receiver);
                converter._rejectMethodCallAsList(receiver);

                // For keys/values, reference the correct hash sub-list
                if (
                    (method === 'keys' || method === 'values') &&
                    converter._isBlock(receiver) &&
                    receiver.opcode === 'data_variable'
                ) {
                    const varName = receiver.fields.VARIABLE.value;
                    const variable =
                        converter._context.variables[varName] || converter._context.localVariables[varName];
                    if (variable) {
                        let prefixedName;
                        if (variable.scope === 'global') prefixedName = `$${varName}`;
                        else if (variable.scope === 'instance') prefixedName = `@${varName}`;
                        else if (variable.scope === 'local') prefixedName = variable.originalName;

                        if (prefixedName) {
                            const listName =
                                method === 'keys'
                                    ? converter._hashKeysListName(prefixedName)
                                    : converter._hashValuesListName(prefixedName);
                            const listVar = converter._lookupOrCreateList(listName);
                            receiver.opcode = 'data_listcontents';
                            delete receiver.fields.VARIABLE;
                            receiver.fields.LIST = {
                                name: 'LIST',
                                id: listVar.id,
                                value: listVar.name,
                                variableType: listVar.type,
                            };
                        }
                    }
                }

                return createMethodBlock(
                    'smalrubyRuby_hashMethod',
                    method,
                    receiver,
                    [],
                    hashMethodArgs,
                    hashMethodMenuItems,
                );
            });
        };

        registerHashMethod('keys');
        registerHashMethod('values');

        // --- Helper: create arrayMethodWithBlock ---
        const createArrayMethodWithBlock = (method, receiver, rubyBlock, rubyBlockArgs, node) => {
            if (typeof rubyBlock === 'undefined') return null;
            rejectArrayLiteralReceiver(method, receiver);
            // `each` of a hash takes the key and the value (`do |k, v|`, below) or nothing. With one block
            // parameter or a block argument (`&:x`), it became `each` of an empty list named after the hash,
            // and in Ruby `|k|` is given the pair `[key, value]`: the line is the wrong instruction instead
            // (P17, issue #1911). With nothing (`do`), it repeats as many times as the hash has pairs, as the
            // block of a hash does, and the generator writes that block without its comment this way.
            if (hashListsOfReceiver(converter, receiver)) {
                const noParameters = !(rubyBlockArgs && rubyBlockArgs.length > 0);
                if (noParameters && converter._prismNodeType(node.block) === 'BlockNode') {
                    return createHashMethodWithBlock(method, receiver, rubyBlock, null);
                }
                throw converter._wrongInstructionError(node);
            }
            // Convert data_variable to data_listcontents for list variables
            const result = convertToListBlock(converter, messages, receiver);
            if (result.converted) {
                receiver = result.block;
            }
            const block = converter._createBlock('smalrubyRuby_arrayMethodWithBlock', 'statement');
            converter._addTextInput(block, 'RECEIVER', receiver, '');
            converter._addField(block, 'METHOD', method);

            // When the receiver is a list (data_listcontents), propagate the
            // LIST id/name as hidden fields so the VM can iterate the list
            // directly instead of split-by-space-ing the joined string. The
            // joined string is lossy: single-character items collapse to
            // "abc" with no separator, and items containing spaces split
            // incorrectly.
            if (
                converter._isBlock(receiver) &&
                receiver.opcode === 'data_listcontents' &&
                receiver.fields &&
                receiver.fields.LIST
            ) {
                const listField = receiver.fields.LIST;
                block.fields.LIST_ID = {
                    name: 'LIST_ID',
                    value: listField.id,
                };
                block.fields.LIST_NAME = {
                    name: 'LIST_NAME',
                    value: listField.value,
                };
            }

            // Handle block parameters: store mapping in comment
            if (rubyBlockArgs && rubyBlockArgs.length > 0) {
                const commentParts = [];
                rubyBlockArgs.forEach((paramName, idx) => {
                    commentParts.push(`@ruby:block_param:${idx + 1}:${paramName}`);
                });
                block.comment = converter._createComment(commentParts.join('\n'), block.id);

                // Replace variable references in body with blockParam blocks
                if (rubyBlock) {
                    // Build mapping: Scratch variable name → param index
                    const varNameToParamIdx = {};
                    rubyBlockArgs.forEach((paramName, idx) => {
                        const variable = converter._lookupOrCreateVariable(paramName);
                        varNameToParamIdx[variable.name] = idx;
                    });

                    const replaceParamVars = (blockId) => {
                        if (!blockId) return;
                        const b = converter._context.blocks[blockId];
                        if (!b) return;
                        // Check inputs for variable references
                        if (b.inputs) {
                            for (const inputName of Object.keys(b.inputs)) {
                                const input = b.inputs[inputName];
                                const childBlock = converter._context.blocks[input.block];
                                if (
                                    childBlock &&
                                    childBlock.opcode === 'data_variable' &&
                                    childBlock.fields &&
                                    childBlock.fields.VARIABLE
                                ) {
                                    const varName = childBlock.fields.VARIABLE.value;
                                    const paramIdx = varNameToParamIdx[varName];
                                    if (paramIdx >= 0) {
                                        // Replace with blockParam block
                                        childBlock.opcode = 'smalrubyRuby_blockParam';
                                        delete childBlock.fields.VARIABLE;
                                        childBlock.fields.PARAM = {
                                            name: 'PARAM',
                                            value: `_${paramIdx + 1}`,
                                        };
                                        converter._setBlockType(childBlock, 'value');
                                    }
                                }
                                // Recurse into child inputs
                                if (input.block) {
                                    replaceParamVars(input.block);
                                }
                            }
                        }
                        // Recurse into next blocks
                        if (b.next) {
                            replaceParamVars(b.next);
                        }
                        // Recurse into SUBSTACK
                        if (b.inputs && b.inputs.SUBSTACK && b.inputs.SUBSTACK.block) {
                            replaceParamVars(b.inputs.SUBSTACK.block);
                        }
                    };
                    replaceParamVars(rubyBlock.id);
                }
            }

            converter._addSubstack(block, rubyBlock);
            return block;
        };

        // --- Register array method with block (each, etc.) ---
        // Without block params: ticket.each do ... end
        converter.registerOnSendWithBlock(['string', 'block', 'variable', 'array'], 'each', 0, 0, (params) => {
            const { receiver, rubyBlock, node } = params;
            return createArrayMethodWithBlock('each', receiver, rubyBlock, null, node);
        });

        // With block params: ticket.each do |item| ... end
        converter.registerOnSendWithBlock(['string', 'block', 'variable', 'array'], 'each', 0, 1, (params) => {
            const { receiver, rubyBlockArgs, rubyBlock, node } = params;
            return createArrayMethodWithBlock('each', receiver, rubyBlock, rubyBlockArgs, node);
        });

        // --- Helper: resolve prefixed name from a variable receiver ---
        // For hash variables stored as 2 parallel lists. Returns null if the
        // receiver isn't a recognised variable.
        const prefixedNameForReceiver = (receiver) => {
            if (
                !converter._isBlock(receiver) ||
                receiver.opcode !== 'data_variable' ||
                !receiver.fields ||
                !receiver.fields.VARIABLE
            ) {
                return null;
            }
            const varName = receiver.fields.VARIABLE.value;
            const variable = converter._context.variables[varName] || converter._context.localVariables[varName];
            if (!variable) return null;
            if (variable.scope === 'global') return `$${varName}`;
            if (variable.scope === 'instance') return `@${varName}`;
            if (variable.scope === 'local') return variable.originalName;
            return null;
        };

        // --- Helper: create hashMethodWithBlock ---
        // Hashes are stored as two parallel lists (<name>_keys / <name>_values).
        // Resolve those lists from the receiver variable and propagate their
        // ID/name as hidden fields so the VM can iterate without going through
        // the lossy joined string of either list.
        const createHashMethodWithBlock = (method, receiver, rubyBlock, rubyBlockArgs) => {
            if (typeof rubyBlock === 'undefined') return null;
            rejectHashLiteralReceiver(method, receiver);
            converter._rejectMethodCallAsList(receiver);
            const prefixedName = prefixedNameForReceiver(receiver);
            if (!prefixedName) return null;

            const keysListName = converter._hashKeysListName(prefixedName);
            const valuesListName = converter._hashValuesListName(prefixedName);
            const keysList = converter._lookupOrCreateList(keysListName);
            const valuesList = converter._lookupOrCreateList(valuesListName);
            if (!keysList || !valuesList) return null;

            const block = converter._createBlock('smalrubyRuby_hashMethodWithBlock', 'statement');
            converter._addTextInput(block, 'RECEIVER', receiver, '');
            converter._addField(block, 'METHOD', method);
            block.fields.KEYS_LIST_ID = {
                name: 'KEYS_LIST_ID',
                value: keysList.id,
            };
            block.fields.KEYS_LIST_NAME = {
                name: 'KEYS_LIST_NAME',
                value: keysList.name,
            };
            block.fields.VALUES_LIST_ID = {
                name: 'VALUES_LIST_ID',
                value: valuesList.id,
            };
            block.fields.VALUES_LIST_NAME = {
                name: 'VALUES_LIST_NAME',
                value: valuesList.name,
            };

            // Encode list refs into the block's comment text so the VM can
            // recover them at execution time. Hidden block fields like
            // KEYS_LIST_ID don't survive Blockly's XML round-trip (only
            // arguments referenced in the block's `text` template are
            // registered as known fields), but comment text does.
            const listRefLines = [
                `@ruby:list_ref:KEYS:${keysList.id}:${keysList.name}`,
                `@ruby:list_ref:VALUES:${valuesList.id}:${valuesList.name}`,
            ];

            // Handle block parameters (|k, v|): same comment-based mapping as
            // arrayMethodWithBlock, then walk the body replacing variable
            // references with smalrubyRuby_blockParam reporters.
            const commentParts = listRefLines.slice();
            if (rubyBlockArgs && rubyBlockArgs.length > 0) {
                rubyBlockArgs.forEach((paramName, idx) => {
                    commentParts.push(`@ruby:block_param:${idx + 1}:${paramName}`);
                });
            }
            block.comment = converter._createComment(commentParts.join('\n'), block.id);

            if (rubyBlockArgs && rubyBlockArgs.length > 0) {
                if (rubyBlock) {
                    const varNameToParamIdx = {};
                    rubyBlockArgs.forEach((paramName, idx) => {
                        const variable = converter._lookupOrCreateVariable(paramName);
                        varNameToParamIdx[variable.name] = idx;
                    });

                    const replaceParamVars = (blockId) => {
                        if (!blockId) return;
                        const b = converter._context.blocks[blockId];
                        if (!b) return;
                        if (b.inputs) {
                            for (const inputName of Object.keys(b.inputs)) {
                                const input = b.inputs[inputName];
                                const childBlock = converter._context.blocks[input.block];
                                if (
                                    childBlock &&
                                    childBlock.opcode === 'data_variable' &&
                                    childBlock.fields &&
                                    childBlock.fields.VARIABLE
                                ) {
                                    const varName = childBlock.fields.VARIABLE.value;
                                    const paramIdx = varNameToParamIdx[varName];
                                    if (paramIdx >= 0) {
                                        childBlock.opcode = 'smalrubyRuby_blockParam';
                                        delete childBlock.fields.VARIABLE;
                                        childBlock.fields.PARAM = {
                                            name: 'PARAM',
                                            value: `_${paramIdx + 1}`,
                                        };
                                        converter._setBlockType(childBlock, 'value');
                                    }
                                }
                                if (input.block) {
                                    replaceParamVars(input.block);
                                }
                            }
                        }
                        if (b.next) replaceParamVars(b.next);
                        if (b.inputs && b.inputs.SUBSTACK && b.inputs.SUBSTACK.block) {
                            replaceParamVars(b.inputs.SUBSTACK.block);
                        }
                    };
                    replaceParamVars(rubyBlock.id);
                }
            }

            converter._addSubstack(block, rubyBlock);
            return block;
        };

        // --- Register hash.each with two block params: h.each do |k, v| ---
        converter.registerOnSendWithBlock(['hash', 'variable'], 'each', 0, 2, (params) => {
            const { receiver, rubyBlockArgs, rubyBlock } = params;
            return createHashMethodWithBlock('each', receiver, rubyBlock, rubyBlockArgs);
        });
    },
};

export { STRING_METHODS, ARRAY_METHODS, HASH_METHODS };
export default SmalrubyRubyConverter;
