import _ from 'lodash';
import { defineMessages } from 'react-intl';
import * as Blockly from 'scratch-blocks';
import { rubyMethodNameOfProccode } from '../ruby-method-name';
import { RubyToBlocksConverterError } from './errors';
import Primitive from './primitive';
import { convertToListBlock } from './variable-hash-ops';

const messages = defineMessages({
    listArgumentNotArray: {
        defaultMessage:
            'Argument #{INDEX} of "{NAME}" gets an array in another call.\nPass a variable that holds an array here too.',
        description:
            'Error message when a parameter that gets an array in a call gets something else in another call',
        id: 'gui.smalruby3.rubyToBlocksConverter.listArgumentNotArray',
    },
    recursiveCallAfterSavedValue: {
        defaultMessage:
            '"{ SOURCE }" calls "{ NAME }" in "{ NAME }" after another method call in the same line.' +
            '\nWith blocks, the saved return value of the other call would be overwritten by this call.' +
            '\nCall "{ NAME }" only once in a line, before other method calls.',
        description:
            'Error message when a method calls itself in a value after another call ' +
            '(e.g. return fib(n - 1) + fib(n - 2)), whose saved return value the recursion would overwrite',
        id: 'gui.smalruby3.rubyToBlocksConverter.recursiveCallAfterSavedValue',
    },
});

/** The marker of the blocks that copy an array into the list of a parameter (issue #2665). */
export const LIST_ARGUMENT_MARKER = '@ruby:list_arg';

/**
 * The fields of a list block.
 * @param {object} list - The list in the converter's stores.
 * @returns {object} The fields.
 */
const listFields = (list) => ({
    LIST: { name: 'LIST', id: list.id, value: list.name, variableType: list.type },
});

/**
 * The blocks that copy an array into the list of a parameter before a call (issue #2665): "delete all of
 * (the list)" and "repeat (length of the array): add (item ((length of the list) + 1) of the array) to
 * (the list)". The blocks need no counter, and the generator writes none of them (`@ruby:list_arg`).
 * @param {object} converter - The converter.
 * @param {string} name - The name of the method.
 * @param {object} list - The list of the parameter.
 * @param {object} source - The list that the call passes.
 * @returns {Array<object>} The blocks to place before the call.
 */
const copyIntoParameterList = (converter, name, list, source) => {
    const marker = `${LIST_ARGUMENT_MARKER}:${name}:${list.originalName}`;
    const deleteAll = converter._createBlock('data_deletealloflist', 'statement', { fields: listFields(list) });
    deleteAll.comment = converter._createComment(marker, deleteAll.id);

    const index = converter._createBlock('operator_add', 'value');
    const lengthOfList = converter._createBlock('data_lengthoflist', 'value', { fields: listFields(list) });
    converter._addNumberInput(index, 'NUM1', 'math_number', lengthOfList, '');
    converter._addNumberInput(index, 'NUM2', 'math_number', 1, '');
    const item = converter._createBlock('data_itemoflist', 'value', { fields: listFields(source) });
    converter._addNumberInput(item, 'INDEX', 'math_integer', index, 1);
    const addToList = converter._createBlock('data_addtolist', 'statement', { fields: listFields(list) });
    converter._addTextInput(addToList, 'ITEM', item, 'thing');

    const repeat = converter._createBlock('control_repeat', 'statement');
    const lengthOfSource = converter._createBlock('data_lengthoflist', 'value', { fields: listFields(source) });
    converter._addNumberInput(repeat, 'TIMES', 'math_whole_number', lengthOfSource, 10);
    converter._addSubstack(repeat, addToList);
    repeat.comment = converter._createComment(marker, repeat.id);
    return [deleteAll, repeat];
};

/**
 * The mutation of the prototype of a procedure.
 * @param {object} procedure - The procedure.
 * @returns {object} The mutation.
 */
const prototypeMutation = (procedure) => ({
    argumentdefaults: JSON.stringify(procedure.argumentDefaults),
    argumentids: JSON.stringify(procedure.argumentIds),
    argumentnames: JSON.stringify(procedure.argumentNames),
    children: [],
    proccode: procedure.procCode.join(' '),
    tagName: 'mutation',
    warp: procedure.warp ? 'true' : 'false',
});

/**
 * Find the argument of a method that a block reads.
 * @param {object} converter - The converter.
 * @param {object} block - The block.
 * @returns {?object} The procedure of the method and the variable of the argument, or null.
 */
const argumentReadBy = (converter, block) => {
    const { procedures, argumentBlocks } = converter._context;
    for (const procedure of Object.values(procedures)) {
        const variable = procedure.argumentVariables.find((v) => (argumentBlocks[v.id] || []).includes(block.id));
        if (variable) return { procedure, variable };
    }
    return null;
};

/**
 * Write the Boolean arguments of a procedure into its prototype and the calls made before they were known
 * to be Boolean ones (in the method itself, or before the `def`).
 * @param {object} converter - The converter.
 * @param {object} procedure - The procedure, whose `def` the converter has come to.
 */
const updateBooleanArguments = (converter, procedure) => {
    const { blocks, procedureCallBlocks, procedureCallNodes, store } = converter._context;
    const booleanIndexes = [];
    procedure.argumentVariables.forEach((v, i) => {
        if (v.isBoolean) {
            booleanIndexes.push(i);
            procedure.procCode[i + 1] = '%b';
            procedure.argumentDefaults[i] = 'false';
            procedure.argumentBlocks[i].opcode = 'argument_reporter_boolean';
            converter._setBlockType(procedure.argumentBlocks[i], 'value_boolean');
        }
    });
    if (booleanIndexes.length === 0) return;

    (procedureCallBlocks[procedure.id] || []).forEach((id) => {
        const call = blocks[id];
        call.mutation.proccode = procedure.procCode.join(' ');
        booleanIndexes.forEach((booleanIndex) => {
            const input = call.inputs[procedure.argumentIds[booleanIndex]];
            // `foo(false)` in the method itself after `if n` left the input empty (issue #5282)
            if (!input) return;
            const inputBlock = blocks[input.block];
            if (!inputBlock) return;
            if (converter._getBlockType(inputBlock) !== 'value_boolean') {
                // `foo(x)` in a method before the `def` of `foo`: `x` becomes a Boolean argument, as it does
                // after the `def`. Otherwise (`foo(5)`) it is the same error as after the `def`, as a text
                // block in a Boolean input breaks the code tab (issue #5282).
                const argument = argumentReadBy(converter, inputBlock);
                if (!argument) {
                    throw converter._invalidMyBlockArgumentError(
                        procedureCallNodes[id],
                        procedure.name,
                        procedure,
                        booleanIndex,
                    );
                }
                converter._makeArgumentBoolean(argument.variable);
                updateBooleanArguments(converter, argument.procedure);
                const prototype = blocks[argument.procedure.argumentBlocks[0].parent];
                // The method being converted gets its mutation at the end of its `def`
                if (prototype.mutation) prototype.mutation = prototypeMutation(argument.procedure);
            }
            if (input.shadow) {
                store.deleteBlock(input.shadow);
                input.shadow = null;
            }
        });
    });
};

/**
 * My Blocks converter
 */
const MyBlocksConverter = {
    register: function (converter) {
        // Register my-block handler for procedure calls
        converter.registerOnSendMyBlock('self', (params) => {
            const { name, args, procedure, rubyBlock, node } = params;

            if (procedure.argumentIds.length !== args.length) return null;
            // A My Block has no place for a block (`foo(1) do ... end`): it was dropped without an error (issue #1909).
            if (typeof rubyBlock !== 'undefined') return null;

            const block = converter._createBlock('procedures_call', 'statement', {
                mutation: {
                    argumentids: JSON.stringify(procedure.argumentIds),
                    children: [],
                    proccode: procedure.procCode.join(' '),
                    tagName: 'mutation',
                    warp: procedure.warp ? 'true' : 'false',
                },
            });

            // A call before the `def` (issue #2167) used as a value: the `def` must return a value,
            // which it checks when the converter comes to it. So must a method that calls itself before the
            // value of its last line (issue #5230), which it checks at the end of the `def`.
            const returnsValue =
                converter.isValueContext() &&
                (procedure.hasReturnValue || procedure.declaredBeforeDefinition || procedure.endsWithValue);
            if (returnsValue && !procedure.hasReturnValue) {
                procedure.valueCallNodesToCheck.push(converter._context.currentNode);
            }
            if (converter.isValueContext() && !returnsValue) converter._noteCallWithoutValue(node);

            // The number of the variable that keeps the value until the line reads it, when another call may follow
            let keptNumber = null;
            // Add comment if procedure has return value and used as value
            if (returnsValue) {
                // How many times the code calls it as a value, from the analysis before converting.
                const callCount = converter._valueCallCountOf(name);
                const callIndex = (converter._context.methodCallIndices[name] || 0) + 1;
                converter._context.methodCallIndices[name] = callIndex;
                if (callIndex < callCount) keptNumber = converter._returnValueNumber(name, callIndex);

                let commentText = `@ruby:return:${name}`;
                if (keptNumber !== null) {
                    commentText += `:${keptNumber}`;
                }
                block.comment = converter._createComment(commentText, block.id);
            }

            // The node of the call, so that a call that cannot be written into Studuino (a recursive call, a
            // string to an argument) is an error at its line (#3162, studuino-mode.js)
            converter._context.procedureCallNodes[block.id] = converter._context.currentNode;

            if (Object.prototype.hasOwnProperty.call(converter._context.procedureCallBlocks, procedure.id)) {
                converter._context.procedureCallBlocks[procedure.id].push(block.id);
            } else {
                converter._context.procedureCallBlocks[procedure.id] = [block.id];
            }

            // A parameter that gets an array is a list in the method: copy the array into it (issue #2665)
            const listIndexes = converter._listParameterIndexes(name);
            const copyBlocks = [];
            args.forEach((arg, i) => {
                const argumentId = procedure.argumentIds[i];
                const list = listIndexes.includes(i) ? converter._listOfParameter(name, i) : null;
                if (list) {
                    // A local that is a list is read as the variable of the same name until here (issue #3542)
                    if (converter.version >= 2 && converter._passesLocalList(String(name), node, i)) {
                        convertToListBlock(converter, messages, arg);
                    }
                    if (!converter._isBlock(arg) || !converter.isListBlock(arg)) {
                        throw new RubyToBlocksConverterError(
                            converter._context.currentNode,
                            converter._translator(messages.listArgumentNotArray, { NAME: name, INDEX: i + 1 }),
                        );
                    }
                    // `goukei(data)` in the method itself passes the list on as it is
                    if (arg.fields.LIST.id !== list.id) {
                        const { id, value, variableType } = arg.fields.LIST;
                        const source = { id, name: value, type: variableType };
                        copyBlocks.push(...copyIntoParameterList(converter, name, list, source));
                    }
                    converter._addTextInput(block, argumentId, arg, '');
                    return;
                }
                // Checked only for a boolean argument: `_isFalseOrBooleanBlock` makes an argument of the caller
                // a boolean argument, so passing it on to a number or string argument was an error (issue #2126).
                if (procedure.argumentVariables[i].isBoolean && converter._isFalseOrBooleanBlock(arg)) {
                    converter._addBooleanInput(block, argumentId, arg);
                    return;
                }
                if (
                    !procedure.argumentVariables[i].isBoolean &&
                    (converter._isNumberOrBlock(arg) || converter._isStringOrBlock(arg))
                ) {
                    converter._addTextInput(block, argumentId, converter._isNumber(arg) ? arg.toString() : arg, '');
                    return;
                }
                throw converter._invalidMyBlockArgumentError(converter._context.currentNode, name, procedure, i);
            });

            // If procedure has return value and used in value context,
            // return [procedures_call, evacuation_block, data_variable] for the converter
            if (returnsValue) {
                const commentText = converter._context.comments[block.comment].text;
                const resultBlocks = [block];

                let varSuffix = '';
                if (keptNumber !== null) {
                    varSuffix = `_${keptNumber}`;

                    // Create evacuation block: @_return_name_N_ = @_return_name_
                    const targetVariable = converter._lookupOrCreateVariable(`@_return_${name}${varSuffix}_`);
                    const sourceVariable = converter._lookupOrCreateVariable(`@_return_${name}_`);

                    const sourceBlock = converter._createBlock('data_variable', 'value_variable', {
                        fields: {
                            VARIABLE: {
                                name: 'VARIABLE',
                                id: sourceVariable.id,
                                value: sourceVariable.name,
                                variableType: sourceVariable.type,
                            },
                        },
                    });

                    const evacuationBlock = converter._createBlock('data_setvariableto', 'statement', {
                        fields: {
                            VARIABLE: {
                                name: 'VARIABLE',
                                id: targetVariable.id,
                                value: targetVariable.name,
                                variableType: targetVariable.type,
                            },
                        },
                        inputs: {
                            VALUE: {
                                name: 'VALUE',
                                block: sourceBlock.id,
                            },
                        },
                    });
                    sourceBlock.parent = evacuationBlock.id;
                    evacuationBlock.comment = converter._createComment(commentText, evacuationBlock.id);
                    resultBlocks.push(evacuationBlock);
                }

                const variable = converter._lookupOrCreateVariable(`@_return_${name}${varSuffix}_`);
                const varBlock = converter._createBlock('data_variable', 'value_variable', {
                    fields: {
                        VARIABLE: {
                            name: 'VARIABLE',
                            id: variable.id,
                            value: variable.name,
                            variableType: variable.type,
                        },
                    },
                });
                varBlock.comment = converter._createComment(commentText, varBlock.id);
                resultBlocks.push(varBlock);

                return [...copyBlocks, ...resultBlocks];
            }

            return copyBlocks.length > 0 ? [...copyBlocks, block] : block;
        });

        // Register onXxx handlers
        converter.registerOnVar((scope, variable) => {
            let block;
            if (scope === 'local') {
                let opcode;
                let blockType;
                if (variable.isBoolean) {
                    opcode = 'argument_reporter_boolean';
                    blockType = 'value_boolean';
                } else {
                    opcode = 'argument_reporter_string_number';
                    blockType = 'value';
                }
                // Use normalized variable name (should already be in snake_case lowercase)
                const normalizedName = converter._toSnakeCaseLowercase(variable.name);
                block = converter._createBlock(opcode, blockType, {
                    fields: {
                        VALUE: {
                            name: 'VALUE',
                            value: normalizedName,
                        },
                    },
                });
                if (Object.prototype.hasOwnProperty.call(converter._context.argumentBlocks, variable.id)) {
                    converter._context.argumentBlocks[variable.id].push(block.id);
                } else {
                    converter._context.argumentBlocks[variable.id] = [block.id];
                }
            }
            return block;
        });

        converter.registerOnDefs((node, saved) => {
            const receiver = converter.visit(node.receiver);
            if (!converter._isSelf(receiver) && receiver !== null) {
                return null;
            }

            converter._enterScope('method', converter._scopeIndexOfDef(node));

            // Use renamed name if this is a module method being renamed for super
            const procedureName = converter._context.superRenameTarget || node.name;
            const block = converter._createBlock('procedures_definition', 'hat', {
                topLevel: true,
            });
            const procedure = converter._createProcedure(procedureName);
            // `without_screen_refresh def` (issue #2114, unwrapped by the parse stage)
            procedure.warp = converter._context.warpDefNodes.has(node);
            // Known before converting the body, so that a call of the method itself before the first
            // `return` or the value of the last line is a call that returns a value (issue #5230).
            const definition = converter._definitionOf(node);
            if (definition && definition.returnsValue) procedure.hasReturnValue = true;
            procedure.endsWithValue = Boolean(definition && definition.endsWithValue);
            procedure.valueCallNodesToCheck = procedure.valueCallNodesToCheck || [];

            const customBlock = converter._createBlock('procedures_prototype', 'statement', {
                shadow: true,
            });
            converter._addInput(block, 'custom_block', customBlock);

            // Clear arguments from localVariables to allow reuse of names across different methods
            Object.keys(converter._context.localVariables).forEach((key) => {
                if (converter._context.localVariables[key].isArgument) {
                    converter._context.store.deleteVariable('localVariables', key);
                }
            });

            (converter.visit(node.parameters) || []).forEach((n) => {
                const originalName = n.toString();
                // Convert argument name to snake_case lowercase
                const normalizedName = converter._toSnakeCaseLowercase(originalName);

                procedure.argumentNames.push(normalizedName);
                const variable = converter._lookupOrCreateVariable(normalizedName, true);
                procedure.argumentVariables.push(variable);
                procedure.procCode.push('%s');
                procedure.argumentDefaults.push('');
                // A procedure declared for a call before the `def` keeps the IDs the call has (issue #2167).
                const reserved = procedure.reservedArgumentIds;
                const inputId =
                    (reserved && reserved[procedure.argumentIds.length]) || Blockly.utils.idGenerator.genUid();
                procedure.argumentIds.push(inputId);
                const inputBlock = converter._createBlock('argument_reporter_string_number', 'value', {
                    fields: {
                        VALUE: {
                            name: 'VALUE',
                            value: normalizedName,
                        },
                    },
                    shadow: true,
                });
                converter._addInput(customBlock, inputId, inputBlock);
                procedure.argumentBlocks.push(inputBlock);
            });

            // The parameters that get an array are lists in the method (issue #2665, `_listOfParameterRead`)
            procedure.listArguments = Object.create(null);
            converter._listParameterIndexes(String(node.name)).forEach((index) => {
                const list = converter._listOfParameter(String(node.name), index);
                if (list && procedure.argumentNames[index] === list.originalName) {
                    procedure.listArguments[list.originalName] = list;
                }
            });

            // Process method body - use visit instead of _processStatement
            // because the last expression can be a value (which will be wrapped in return assignment)
            const savedInMyBlockDefinition = converter._context.inMyBlockDefinition;
            const savedCurrentProcedureName = converter._context.currentProcedureName;
            converter._context.inMyBlockDefinition = true;
            converter._context.currentProcedureName = procedureName;
            const savedBodyKind = converter._context.statementBodyKind;
            converter._context.statementBodyKind = 'method';
            let body;
            try {
                body = converter.visit(node.body);
            } finally {
                converter._context.statementBodyKind = savedBodyKind;
            }
            if (typeof body === 'undefined') {
                body = [];
            } else if (!_.isArray(body)) {
                body = [body];
            }
            const literalMarkers = {};
            body = body
                .filter((b) => b !== null && typeof b !== 'undefined')
                .map((b) => {
                    if (converter._isNumber(b)) {
                        const value = b instanceof Primitive ? b.value : b;
                        return converter._createNumberBlock('math_number', value);
                    }
                    // A block stays as it is: `true` / `false` as their `1 = 1` / `0 < 0` blocks (as `return true`
                    // does), so the implicit return comes back as `true`, not the string `"true"`, and
                    // `:a.to_s` (a block with a symbol marker) as its join block.
                    if (converter._isBlock(b)) return b;
                    if (converter._isTrue(b)) return converter._createTextBlock('true');
                    if (converter._isFalse(b)) return converter._createTextBlock('false');
                    // `nil` / a symbol has no block of its own, so it becomes a text block and the return
                    // block remembers the original with a comment marker (issue #1548).
                    if (b instanceof Primitive && (b.type === 'nil' || b.type === 'sym')) {
                        const isNil = b.type === 'nil';
                        const textBlock = converter._createTextBlock(isNil ? '' : b.value.toString());
                        // A comment keeps one line for the marker, so a symbol with a line break stays a string.
                        if (isNil || !/[\r\n]/.test(b.value)) {
                            literalMarkers[textBlock.id] = isNil ? '@ruby:nil' : `@ruby:symbol:${b.value}`;
                        }
                        return textBlock;
                    }
                    if (converter._isString(b) || converter.isNil(b) || converter._isSymbol(b)) {
                        const value = b instanceof Primitive ? b.value : b;
                        return converter._createTextBlock(value === null ? '' : value.toString());
                    }
                    return b;
                });
            converter._context.inMyBlockDefinition = savedInMyBlockDefinition;
            converter._context.currentProcedureName = savedCurrentProcedureName;

            converter._exitScope();

            if (body.length > 0) {
                const lastIdx = body.length - 1;
                let last = body[lastIdx];
                if (_.isArray(last)) {
                    last = last[last.length - 1];
                }
                const lastCommentText = last && last.comment ? converter._context.comments[last.comment].text : '';
                // Check if the last expression is a procedures_call to a procedure with a return
                // value (e.g., super calls to module methods that return values). In this case,
                // the procedures_call sets the callee's return variable, and we need to copy it
                // to this procedure's return variable.
                // A call followed by other blocks (e.g. `return bar`: the call, then the return block)
                // is not the last expression; linking after it would cut them off (issue #1556).
                if (
                    last &&
                    last.opcode === 'procedures_call' &&
                    !last.next &&
                    converter._isProcedureCallWithReturnValue(last) &&
                    !lastCommentText.includes('@ruby:syntax:return')
                ) {
                    const calledProccode = last.mutation.proccode;
                    const calledProcName = rubyMethodNameOfProccode(calledProccode);
                    const sourceVariable = converter._lookupOrCreateVariable(`@_return_${calledProcName}_`);
                    const targetVariable = converter._lookupOrCreateVariable(`@_return_${procedureName}_`);

                    // Create a data_variable block to read the callee's return variable
                    const sourceBlock = converter._createBlock('data_variable', 'value_variable', {
                        fields: {
                            VARIABLE: {
                                name: 'VARIABLE',
                                id: sourceVariable.id,
                                value: sourceVariable.name,
                                variableType: sourceVariable.type,
                            },
                        },
                    });

                    // The same markers as the call in `foo(n) + 1`, so the call comes back where its value is read
                    // (issue #5363). A call of super has its own marker.
                    if (!lastCommentText.includes('@ruby:super')) {
                        const callComment = `@ruby:return:${calledProcName}`;
                        last.comment = converter._createComment(callComment, last.id);
                        sourceBlock.comment = converter._createComment(callComment, sourceBlock.id);
                    }

                    // Create assignment: @_return_procedureName_ = @_return_calledProcName_
                    const returnBlock = converter._createBlock('data_setvariableto', 'statement', {
                        fields: {
                            VARIABLE: {
                                name: 'VARIABLE',
                                id: targetVariable.id,
                                value: targetVariable.name,
                                variableType: targetVariable.type,
                            },
                        },
                    });
                    returnBlock.comment = converter._createComment(`@ruby:return:${procedureName}`, returnBlock.id);
                    converter._addInput(returnBlock, 'VALUE', sourceBlock);

                    // Link: procedures_call → return assignment
                    last.next = returnBlock.id;
                    returnBlock.parent = last.id;
                    body.push(returnBlock);

                    // Mark procedure as having a return value
                    procedure.hasReturnValue = true;
                } else if (
                    converter._isValueBlock(last) &&
                    !(last instanceof Primitive && (last.type === 'self' || last.type === 'nil')) &&
                    !lastCommentText.includes('@ruby:syntax:return')
                ) {
                    const variable = converter._lookupOrCreateVariable(`@_return_${procedureName}_`);
                    const returnBlock = converter._createBlock('data_setvariableto', 'statement', {
                        fields: {
                            VARIABLE: {
                                name: 'VARIABLE',
                                id: variable.id,
                                value: variable.name,
                                variableType: variable.type,
                            },
                        },
                    });
                    const literalMarker = literalMarkers[last.id];
                    returnBlock.comment = converter._createComment(
                        `@ruby:return:${procedureName}${literalMarker ? `,${literalMarker}` : ''}`,
                        returnBlock.id,
                    );

                    if (last.shadow) {
                        // Shadow blocks (e.g. math_number, text) are used directly as both block and shadow
                        converter._addInput(returnBlock, 'VALUE', last);
                    } else {
                        converter._addTextInput(returnBlock, 'VALUE', last, '0');
                    }
                    body[lastIdx] = returnBlock;

                    // Mark procedure as having a return value
                    procedure.hasReturnValue = true;

                    // Re-link the body if it's a sequence
                    if (lastIdx > 0) {
                        const prev = converter._lastBlock(body[lastIdx - 1]);
                        if (converter._isBlock(prev)) {
                            prev.next = returnBlock.id;
                            returnBlock.parent = prev.id;
                        }
                    }
                }

                // A `return` in the body (from the analysis before converting, `procedures.definitions`)
                // sets `@_return_name_`: the method returns a value, so callers can use it as a value,
                // and its definition starts by resetting that variable to "" before each call, so
                // that no stale value is left (not needed for the implicit return of the last value).
                const hasExplicitReturn = Boolean(definition && definition.hasReturn);
                if (hasExplicitReturn) {
                    procedure.hasReturnValue = true;
                    const variable = converter._lookupOrCreateVariable(`@_return_${procedureName}_`);
                    const initBlock = converter._createBlock('data_setvariableto', 'statement', {
                        fields: {
                            VARIABLE: {
                                name: 'VARIABLE',
                                id: variable.id,
                                value: variable.name,
                                variableType: variable.type,
                            },
                        },
                    });
                    initBlock.comment = converter._createComment(
                        `@ruby:return:${procedureName}:initialize`,
                        initBlock.id,
                    );
                    initBlock.node = node; // Use the def node for initialization block
                    converter._addTextInput(initBlock, 'VALUE', '', '');

                    // Link init block → first body block
                    if (body.length > 0 && converter._isBlock(body[0])) {
                        initBlock.next = body[0].id;
                        body[0].parent = initBlock.id;
                    }
                    body.unshift(initBlock);
                }
            }

            _.flatten(body).forEach((b) => {
                if (
                    converter._isValueBlock(b) ||
                    converter._isNumber(b) ||
                    converter._isString(b) ||
                    converter._isTrue(b) ||
                    converter._isFalse(b)
                ) {
                    // A value on a line before the last one: `_checkStatementInBody` throws for it,
                    // so this is a fallback for a value that comes another way (#1549).
                    throw converter._valueAsStatementError(converter._nodeOfBlock(b) || node);
                }
            });
            if (body.length > 0 && converter._isBlock(body[0])) {
                block.next = body[0].id;
                body[0].parent = block.id;
            }

            delete procedure.reservedArgumentIds;
            // Only for the calls in the `def`: from here `hasReturnValue` tells whether it returns a value.
            delete procedure.endsWithValue;
            // A call before the `def` (or in it) used as a value, of a method that returns nothing: the same
            // error as when the `def` comes first (issue #2167, #5316).
            if (!procedure.hasReturnValue && procedure.valueCallNodesToCheck.length > 0) {
                throw converter._methodWithoutValueError(procedure.valueCallNodesToCheck[0]);
            }

            updateBooleanArguments(converter, procedure);
            customBlock.mutation = prototypeMutation(procedure);

            return block;
        });
    },
};

export { messages as myBlocksMessages };
export default MyBlocksConverter;
