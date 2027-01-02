import { Visitor } from '@ruby/prism/src/visitor.js';
import _ from 'lodash';
import { defineMessages } from 'react-intl';
import { messages as converterMessages } from '../converter-errors';
import { RubyToBlocksConverterError } from '../errors';
import { nodeTypeName } from '../node-walk';
import { isKnownListReceiver } from '../variable-hash-ops';

const messages = defineMessages({
    conditionIsNotBoolean: {
        defaultMessage: 'condition is not boolean: {SOURCE}.\nUse a comparison operator (==, <, >, etc.).',
        description: 'Error message when if/until condition is not a boolean expression',
        id: 'gui.smalruby3.rubyToBlocksConverter.conditionIsNotBoolean',
    },
    includeNotStatementBlocks: {
        defaultMessage:
            '"{ SOURCE }" is not a command, so it cannot be written here.' +
            '\nWrite a command (e.g. move(10)) instead, or delete this line.',
        description:
            'Error message when a line that is not a command (e.g. a symbol such as :a) is written ' +
            'in a block body (do ... end, if, a method definition)',
        id: 'gui.smalruby3.rubyToBlocksConverter.includeNotStatementBlocks',
    },
    eventInsideBlock: {
        defaultMessage:
            '"{ SOURCE }" is an event, so it cannot be placed inside another block.' +
            '\nMove it out of the block so that it starts a script of its own.',
        description: 'Error message when an event (hat) block is written inside a block body (do ... end)',
        id: 'gui.smalruby3.rubyToBlocksConverter.eventInsideBlock',
    },
    defInsideBlock: {
        defaultMessage:
            '"{ SOURCE }" defines a method, so it cannot be written inside a block or a method.' +
            '\nMove the whole method, from "{ SOURCE }" to its "end", out of the block or the method.',
        description:
            'Error message when a method definition (def) is written inside a block body ' +
            '(do ... end, if, ...) or a method body',
        id: 'gui.smalruby3.rubyToBlocksConverter.defInsideBlock',
    },
    valueAsStatement: {
        defaultMessage:
            '"{ SOURCE }" is a value, so it cannot be written as a command by itself.' +
            '\nUse it in a command (e.g. say({ SOURCE })) or set it to a variable.',
        description:
            'Error message when a value (reporter) is written as a line by itself inside a block body ' +
            'or before the last line of a method body',
        id: 'gui.smalruby3.rubyToBlocksConverter.valueAsStatement',
    },
    cannotReturnValue: {
        defaultMessage:
            '"{ SOURCE }" cannot be returned from a method, because there is no block for this value.' +
            '\nReturn a number, a string, true / false, or a variable instead.',
        description:
            'Error message when a method returns a value that no block can hold (e.g. self or an array), ' +
            'with return or on the last line of the method',
        id: 'gui.smalruby3.rubyToBlocksConverter.cannotReturnValue',
    },
    cannotReturnList: {
        defaultMessage:
            '"{ SOURCE }" is a list, so it cannot be returned from a method.' +
            '\nReturn an item of the list (e.g. return { SOURCE }[0]) or a variable instead.',
        description:
            'Error message when a method returns a list (e.g. return @a), ' +
            'with return or on the last line of the method',
        id: 'gui.smalruby3.rubyToBlocksConverter.cannotReturnList',
    },
    returnMultipleValues: {
        defaultMessage:
            '"{ SOURCE }" returns more than one value, but a method can return only one value.' +
            '\nReturn one value (e.g. return { FIRST }).',
        description: 'Error message when return has more than one value (e.g. return "a", "b")',
        id: 'gui.smalruby3.rubyToBlocksConverter.returnMultipleValues',
    },
    breakNotSupported: {
        defaultMessage:
            '"{ SOURCE }" cannot be made into blocks, because there is no block for break ' +
            '(leaving a loop in the middle).' +
            '\nStop the loop with its condition instead (e.g. until x > 3 ... end, the "repeat until" block).',
        description: 'Error message when break is written in a loop (e.g. loop do ... break if x > 3 end)',
        id: 'gui.smalruby3.rubyToBlocksConverter.breakNotSupported',
    },
    nextNotSupported: {
        defaultMessage:
            '"{ SOURCE }" cannot be made into blocks, because there is no block for next ' +
            '(skipping the rest of a loop).' +
            '\nPut the rest of the loop in if instead, so that it runs only when it should (e.g. if x <= 3 ... end).',
        description: 'Error message when next is written in a loop (e.g. 10.times do ... next if x > 3 end)',
        id: 'gui.smalruby3.rubyToBlocksConverter.nextNotSupported',
    },
    redoNotSupported: {
        defaultMessage:
            '"{ SOURCE }" cannot be made into blocks, because there is no block for redo ' +
            '(doing the same turn of a loop again).' +
            '\nDelete redo, and repeat the commands with a loop that stops with its condition ' +
            '(e.g. until x > 3 ... end).',
        description: 'Error message when redo is written in a loop',
        id: 'gui.smalruby3.rubyToBlocksConverter.redoNotSupported',
    },
    retryNotSupported: {
        defaultMessage:
            '"{ SOURCE }" cannot be made into blocks, because there is no block for retry ' +
            '(running begin again after rescue).' +
            '\nDelete retry, and repeat the commands with a loop that stops with its condition ' +
            '(e.g. until x > 3 ... end).',
        description: 'Error message when retry is written in rescue',
        id: 'gui.smalruby3.rubyToBlocksConverter.retryNotSupported',
    },
    exceptionHandlingNotSupported: {
        defaultMessage:
            '"{ SOURCE }" cannot be made into blocks, because there is no block for exception handling ' +
            '(rescue / else / ensure).' +
            '\nDelete rescue / else / ensure and the commands after them, and write only the commands ' +
            'that run when nothing goes wrong.',
        description:
            'Error message when exception handling (rescue / else / ensure, or a modifier such as ' +
            'x rescue y) is written',
        id: 'gui.smalruby3.rubyToBlocksConverter.exceptionHandlingNotSupported',
    },
});

// Values with no block of their own: they cannot be a method's return value (issue #1553).
const UNRETURNABLE_PRIMITIVE_TYPES = ['self', 'array', 'hash', 'const', 'regexp'];

/**
 * Core AST handlers for RubyToBlocksConverter.
 * @mixes RubyToBlocksConverter
 */
const CoreHandlers = {
    visitProgramNode(node) {
        // The top-level lines are checked too (see `_checkStatementInBody`).
        const savedBodyKind = this._context.statementBodyKind;
        this._context.statementBodyKind = 'top';
        try {
            return this.visit(node.statements);
        } finally {
            this._context.statementBodyKind = savedBodyKind;
        }
    },

    /**
     * Throw the error of a wrong instruction for a statement that has no block (`alias`, `undef`,
     * `for`, ...): the converter has no handler for it, so it gave nothing, and was then an internal
     * error ("invalid block: undefined") or was dropped in a block body (issue #1814).
     * It comes after the other checks of a statement, which tell more about some of them
     * (e.g. `"#{x}"` on a line by itself).
     * @param {object} node - The prism node of the statement.
     * @param {*} result - What visiting the statement gave.
     * @param {object} [message] - The message of the error.
     */
    _checkStatementHasHandler(node, result, message = converterMessages.wrongInstruction) {
        if (typeof result !== 'undefined' || this._hasOwnHandler(node)) return;
        throw new RubyToBlocksConverterError(
            node,
            this._translator(message, { SOURCE: this._truncateSource(this._getSource(node)) }),
            { isGeneric: message === converterMessages.wrongInstruction },
        );
    },

    /**
     * Whether the converter has a handler of its own for a node: the handlers that `Visitor` of
     * `@ruby/prism` has only visit the children and give nothing.
     * @param {object} node - A prism node.
     * @returns {boolean} true if the converter handles the node.
     */
    _hasOwnHandler(node) {
        const handlerName = `visit${nodeTypeName(node)}`;
        return typeof this[handlerName] === 'function' && this[handlerName] !== Visitor.prototype[handlerName];
    },

    visitStatementsNode(node) {
        const savedInMyBlockDefinition = this._context.inMyBlockDefinition;
        this._context.inMyBlockDefinition = false;
        // Only the statements directly in a block body are checked: a nested body sets it again.
        const bodyKind = this._context.statementBodyKind;
        this._context.statementBodyKind = null;
        // The value of `(...)` in an expression: the statement outside saves the return values (#5228).
        const isOperand = this._context.operandStatements === node;
        this._context.operandStatements = null;
        let leavesReturnValues = false;
        const blocks = [];
        node.body.forEach((childNode, index) => {
            const isLast = index === node.body.length - 1;
            this._context.currentStatement = { node: childNode, isOperand: isOperand && isLast };
            // Reset per-statement operator indices so each statement's operators are independently indexed.
            // This ensures `1 != 50\n2 != 60` produces two blocks both with index :1, while
            // `1 != 50 && 2 != 60` (a single expression) produces indices :1 and :2.
            // Note: literalCallIndices are NOT reset per-statement - they accumulate across statements.
            // The lines in `(...)` of an expression are a part of the statement outside, which still has
            // to read the values saved before them (`foo(1) + (foo(2) + foo(3))`, issue #5228).
            if (!isOperand) this._context.methodCallIndices = Object.create(null);
            if (bodyKind && bodyKind !== 'top' && nodeTypeName(childNode) === 'DefNode') {
                // On any line, not only on the first one (#1554). The body of a class is not a block
                // body (`bodyKind` is null), so a method written directly in a class is still converted;
                // neither is the top level (`bodyKind` is 'top').
                throw new RubyToBlocksConverterError(
                    childNode,
                    this._translator(messages.defInsideBlock, { SOURCE: this._firstLineSource(childNode) }),
                );
            }
            // A statement that uses two return values saves them in variables first (issue #1725).
            const indicesBefore = this._context.methodCallIndices;
            let block = this.visit(childNode);
            if (isOperand) this._keepMethodCallIndices(indicesBefore);
            leavesReturnValues = isOperand && isLast && this._isValueBlock(_.isArray(block) ? _.last(block) : block);
            if (!leavesReturnValues) block = this._saveReturnValuesUsedTwice(block, childNode);
            if (bodyKind) {
                this._checkStatementInBody(childNode, block, bodyKind, isLast);
            }
            this._checkStatementHasHandler(childNode, block);
            if (_.isArray(block)) {
                block.forEach((b) => {
                    blocks.push(b);
                });
            } else {
                blocks.push(block);
            }
        });
        this._context.inMyBlockDefinition = savedInMyBlockDefinition;
        this._context.statementBodyKind = bodyKind;
        // Not linked: the statement outside has to see each block (#5228), and links them.
        if (leavesReturnValues) return blocks;

        let prevBlock = null;
        const result = [];
        blocks.forEach((block) => {
            switch (this._getBlockType(block)) {
                case 'statement':
                    if (prevBlock) {
                        prevBlock.next = block.id;
                        block.parent = prevBlock.id;
                    } else {
                        result.push(block);
                    }

                    if (block.next) {
                        const b = this._lastBlock(block);
                        if (this._getBlockType(b) === 'statement') {
                            prevBlock = b;
                        } else {
                            prevBlock = null;
                        }
                    } else {
                        prevBlock = block;
                    }
                    break;
                case 'terminate':
                    if (prevBlock) {
                        prevBlock.next = block.id;
                        block.parent = prevBlock.id;
                    } else {
                        result.push(block);
                    }
                    prevBlock = null;
                    break;
                case 'value':
                case 'value_boolean':
                case 'value_variable':
                case 'value_boolean_variable':
                case 'hat':
                case 'primitive':
                    result.push(block);
                    prevBlock = null;
            }
        });
        return result;
    },

    /**
     * Go on counting the calls of the statement outside after a line in its `(...)`. The lines in an `if` or a
     * loop there count theirs from 1, so the calls before and after the `(...)` got the same number, and the
     * later one overwrote the value of the earlier one: `g(1) + (if x > 1 ... end; g(3))` (issue #5278).
     * @param {object} before - The numbers given before the line (`methodCallIndices`).
     */
    _keepMethodCallIndices(before) {
        const after = this._context.methodCallIndices;
        Object.keys(before).forEach((name) => {
            after[name] = Math.max(after[name] || 0, before[name]);
        });
    },

    /**
     * Visit the statements of `(...)` or `begin ... end`. When it is a part of an expression, the
     * return values of its last line are read by the statement outside together with those of the other
     * parts, so that statement saves them (`_saveReturnValuesUsedTwice`): saved here, they were given
     * the same variables as the others (issue #5228). When it is a statement by itself, its lines are
     * saved one by one as any other line.
     * @param {object} node - The ParenthesesNode or the BeginNode.
     * @param {object} statements - The StatementsNode in it.
     * @returns {*} What visiting the statements returned.
     */
    _visitStatementsInExpression(node, statements) {
        const current = this._context.currentStatement;
        const isStatement = !!current && current.node === node && !current.isOperand;
        this._context.operandStatements = isStatement ? null : statements;
        return this.visit(statements);
    },

    /**
     * Throw an error for a statement in a block body (`do ... end`, `if`, ...) or a method body (`def`)
     * that cannot be placed there, instead of leaving it as a block attached to nothing (#1544):
     * - an event (hat), e.g. `when_clicked do ... end` inside `when_flag_clicked do ... end`;
     *   it is neither linked in the body nor a script of its own, so it and its body would be lost.
     * - a value written as a line by itself, e.g. `x` or `1 + 2`; it cannot be linked either.
     *   In a method body, the last line is the return value, so only the lines before it are checked (#1549).
     * - a symbol written as a line by itself, e.g. `:a`; it is not a command. On the second or a later
     *   line of a block body it was dropped silently (#1550).
     * - a value no block can hold, e.g. `self`, `{a: 1}`, `Foo`, `/a/` or `"#{x}"`, written as a line by itself;
     *   it became a string such as "self", or was dropped (#1553, #1558). This is also checked at the top level.
     * A method definition (`def`) does not come here: `visitStatementsNode` has already thrown an error
     * for it (#1554).
     * A value made by splitting one statement (e.g. the return value of `"a".reverse`, which
     * comes as an array after its command) is not checked, but a value made from it (`foo(1) + 1`) is.
     * @param {object} node - The statement node.
     * @param {object|Array} visited - What visiting the statement returned.
     * @param {string} bodyKind - 'top', 'block' or 'method' (see `statementBodyKind` of the context).
     * @param {boolean} isLast - Whether the statement is the last one in the body.
     */
    _checkStatementInBody(node, visited, bodyKind, isLast) {
        // The calls in a literal come before it (`[foo(1)]`, issue #5275): the literal is what is checked.
        const { value: lastValue } = this._splitPreBlocksAndValue(visited);
        const isArrayOrHash = this._isPrimitive(lastValue) && ['array', 'hash'].includes(lastValue.type);
        const result = isArrayOrHash ? lastValue : visited;
        const blocks = _.isArray(result) ? result : [result];
        const isInterpolated = !result && /^Interpolated/.test(nodeTypeName(node) || '');
        if (bodyKind === 'top') {
            // At the top level, events and values may stand alone; only a value no block can hold
            // (e.g. `self`, which became the string "self") is an error (#1558).
            if (
                isInterpolated ||
                (!_.isArray(result) && this._isUnreturnableValue(result) && result.type !== 'array')
            ) {
                throw this._notCommandError(node);
            }
            return;
        }
        if (
            blocks.some(
                (b) => this._isBlock(b) && this._getBlockType(b) === 'hat' && b.opcode !== 'procedures_definition',
            )
        ) {
            throw new RubyToBlocksConverterError(
                node,
                this._translator(messages.eventInsideBlock, { SOURCE: this._firstLineSource(node) }),
            );
        }
        if (bodyKind === 'method' && isLast) {
            // The last line is the return value: a value no block can hold would be dropped (#1553).
            if (isInterpolated || (!_.isArray(result) && this._isUnreturnableValue(result))) {
                throw this._cannotReturnError(node);
            }
            // A list would become 0 (#1557).
            if (!_.isArray(result) && this._isListValue(result)) {
                throw this._cannotReturnListError(node);
            }
            return;
        }
        if (blocks.length !== 1) {
            // `foo("qa").length`: the call stayed, and the value was attached to nothing (issue #5367)
            if (this._isValueLeftByLine(_.last(blocks))) throw this._valueAsStatementError(node);
            return;
        }
        const Primitive = require('../primitive').default;
        const value = blocks[0];
        if (value instanceof Primitive && value.type === 'sym') {
            throw this._notCommandError(node);
        }
        // A value no block can hold (e.g. `self`, `[1]`, `Foo`, `"#{x}"`) before the last line of a method
        // dropped the rest of the method silently (#1553). In a block body it became a string such as
        // "self" or "[object Map]", or was dropped (#1558); an array there comes back as written, so it stays.
        const isUnreturnable = this._isUnreturnableValue(value) && (bodyKind === 'method' || value.type !== 'array');
        if (isUnreturnable || (!value && isInterpolated)) {
            throw this._notCommandError(node);
        }
        // In a block body, other literals (e.g. `"abc"`) become an assignment to a temporary
        // variable (see `_processStatement`); in a method body they are values.
        const isValue = this._isValueBlock(value) && value.opcode !== 'data_setvariableto';
        const isLiteral =
            value instanceof Primitive &&
            (this._isNumber(value) ||
                this._isString(value) ||
                this._isTrue(value) ||
                this._isFalse(value) ||
                this.isNil(value));
        if (isValue || (bodyKind === 'method' && isLiteral)) {
            throw this._valueAsStatementError(node);
        }
    },

    /**
     * Whether the last block of a line of several blocks is a value that no line of the Ruby would have. The
     * return value of `"a".reverse` and the value of `foo(1)` are not: the line of the call is written back.
     * @param {*} value - The last block of the line.
     * @returns {boolean} true if it is.
     */
    _isValueLeftByLine(value) {
        if (!this._isValueBlock(value) || value.opcode === 'data_setvariableto') return false;
        return value.opcode !== 'smalrubyRuby_returnValue' && !this._isMethodCallValue(value);
    },

    /**
     * The first line of the source of a node, to show in an error message.
     * @param {object} node - The node.
     * @returns {string} The first line of the source.
     */
    _firstLineSource(node) {
        return this._getSource(node).split('\n')[0].trim();
    },

    /**
     * The error for a value written as a line by itself (e.g. `x` or `1 + 2`).
     * @param {object} node - The node of the line.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _valueAsStatementError(node) {
        // The source is also shown as `say(...)`, so a value written over several lines is put on one line.
        const source = this._getSource(node)
            .replace(/\s*\n\s*/g, ' ')
            .trim();
        return new RubyToBlocksConverterError(node, this._translator(messages.valueAsStatement, { SOURCE: source }));
    },

    /**
     * Whether a value has no block of its own, so it cannot be a method's return value
     * (e.g. `self`, `[1, 2]`, `Foo`) (issue #1553).
     * @param {*} value - What visiting the value returned.
     * @returns {boolean} Whether the value cannot be returned.
     */
    _isUnreturnableValue(value) {
        const Primitive = require('../primitive').default;
        return value instanceof Primitive && UNRETURNABLE_PRIMITIVE_TYPES.includes(value.type);
    },

    /**
     * Whether a value is a list (e.g. `@a` after `@a = []`): no value block keeps it a list (issue #1557).
     * @param {*} value - What visiting the value returned.
     * @returns {boolean} Whether the value is a list.
     */
    _isListValue(value) {
        // A read of a list variable comes as a data_variable block: look the name up in the lists.
        return isKnownListReceiver(this, value);
    },

    /**
     * The statements in parentheses (e.g. `(x + 1)` has one, `(a; b)` has two, `()` has none).
     * @param {object} node - The ParenthesesNode.
     * @returns {Array} The statement nodes.
     */
    _parenthesesStatements(node) {
        if (!node.body) {
            return [];
        }
        if (nodeTypeName(node.body) === 'StatementsNode') {
            return node.body.body;
        }
        return [node.body];
    },

    /**
     * Whether what visiting a receiver or an argument returned cannot be put in an input (issue #1691).
     * A command (e.g. `a = 2`, or the if-else block of `a > 1 ? 1 : 2`) in parentheses comes as a
     * statement block: put in an input, it was lost without an error (`(a = 2).to_s` became `a.to_s`).
     * A `ruby_*` block is left out: it is reported as an error by itself.
     * @param {*} value - The value of the receiver or the argument.
     * @returns {boolean} Whether the value is not a value.
     */
    _isCommandValue(value) {
        return this._isBlock(value) && !this._isValueBlock(value) && !this._isRubyBlock(value);
    },

    /**
     * Whether a receiver or an argument is a `ruby_*` block left by a call that could not be converted,
     * such as `foo.bar` of `say(:a, foo.bar)` (issue #1884). The receiver of an extension or of another sprite
     * (`koshien`, `mesh`, `sprite("Cat")`, `stage`) is made as a `ruby_expression` on purpose for the
     * converters registered on its name, so it is not one.
     * @param {*} value - The value of the receiver or the argument.
     * @returns {boolean} Whether the value is a `ruby_*` block no converter takes as a receiver.
     */
    _isUnconvertedValue(value) {
        if (!this._isRubyBlock(value)) {
            return false;
        }
        const receiverName = value.opcode === 'ruby_expression' ? this._getReceiverName(value) : null;
        return !(receiverName && this._receiverToMethods[receiverName]);
    },

    /**
     * Whether an operand came to nothing: it is not written (the end of `1..`), or visiting its node
     * returned `undefined` (a node with no visitor, such as a string, a symbol or a regular expression
     * with `#{...}`). Put in an input, it stopped the conversion with a JavaScript error
     * (`@b == "a#{@x}"`, issue #1885).
     * @param {object} node - The node of the operand, or null when it is not written.
     * @param {*} value - What visiting the node returned.
     * @returns {boolean} Whether the node is null or the value is `undefined`.
     */
    _isMissingOperand(node, value) {
        return !node || typeof value === 'undefined';
    },

    /**
     * The error of a wrong instruction on the statement that holds the node (P17).
     * @param {object} node - The node of the expression that cannot be converted.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _wrongInstructionError(node) {
        const source = this._truncateSource(this._getSource(this._sourceNodeForError(node)));
        return new RubyToBlocksConverterError(
            node,
            this._translator(converterMessages.wrongInstruction, { SOURCE: source }),
            { isGeneric: true },
        );
    },

    /**
     * The error of an argument that cannot be put in the input of a My Block. A Boolean argument (`if n`)
     * has its own message: the other one tells to use a number, which is what was wrong (issue #5286).
     * @param {object} node - The node of the call.
     * @param {string} name - The name of the method in the code.
     * @param {object} procedure - The procedure that is called.
     * @param {number} index - The index of the argument, from 0.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _invalidMyBlockArgumentError(node, name, procedure, index) {
        const message = procedure.argumentVariables[index].isBoolean
            ? converterMessages.invalidMyBlockBooleanArgument
            : converterMessages.invalidMyBlockArgumentType;
        return new RubyToBlocksConverterError(node, this._translator(message, { NAME: name, INDEX: index + 1 }));
    },

    /**
     * Whether a receiver is a loop made to be chained (issue #1691): `loop` and `N.times` without a block
     * come as the loop block (`control_forever` / `control_repeat`) for `.with_screen_refresh do ... end`,
     * which puts its body into it. That is the only method that takes a command as its receiver.
     * @param {*} receiver - The value of the receiver.
     * @param {string} name - The name of the method.
     * @returns {boolean} Whether the receiver is the loop of `loop.with_screen_refresh` / `N.times.with_screen_refresh`.
     */
    _isLoopToChain(receiver, name) {
        return (
            name === 'with_screen_refresh' &&
            this._isBlock(receiver) &&
            (receiver.opcode === 'control_repeat' || receiver.opcode === 'control_forever')
        );
    },

    /**
     * Whether a statement put before a call cannot be run there (issue #1691).
     * A command written before the value in parentheses (e.g. `move(1)` of `say((move(1); a).to_s)`) is
     * run before the call, as the call of a My Block that returns a value is. A value or a symbol written
     * there (e.g. `a` of `(a; b)`) cannot be run: it would be lost without an error.
     * @param {Array} preBlocks - What is put before the call.
     * @returns {boolean} Whether one of them is not a command.
     */
    _hasLostPreBlock(preBlocks) {
        return preBlocks.some((b) => !this._isBlock(b) || this._getBlockType(b) !== 'statement');
    },

    /**
     * The error for a list returned from a method (issue #1557).
     * @param {object} node - The node of the value.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _cannotReturnListError(node) {
        return new RubyToBlocksConverterError(
            node,
            this._translator(messages.cannotReturnList, { SOURCE: this._firstLineSource(node) }),
        );
    },

    /**
     * The error for a value that cannot be returned from a method (issue #1553).
     * @param {object} node - The node of the value.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _cannotReturnError(node) {
        const source = this._getSource(node)
            .replace(/\s*\n\s*/g, ' ')
            .trim();
        return new RubyToBlocksConverterError(
            node,
            this._translator(messages.cannotReturnValue, { SOURCE: source }),
            // An array cannot be returned even when the method called in it (`[foo]`) returns a value
            { isGeneric: nodeTypeName(node) !== 'ArrayNode' },
        );
    },

    /**
     * The error for `return` with more than one value (e.g. `return "a", "b"`) (issue #1553).
     * @param {object} node - The return node.
     * @param {object} firstNode - The node of the first value.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _returnMultipleValuesError(node, firstNode) {
        return new RubyToBlocksConverterError(
            node,
            this._translator(messages.returnMultipleValues, {
                SOURCE: this._firstLineSource(node),
                FIRST: this._getSource(firstNode)
                    .replace(/\s*\n\s*/g, ' ')
                    .trim(),
            }),
        );
    },

    /**
     * The error for a line that is not a command (e.g. `:a`) in a block body or a method body.
     * @param {object} node - The node of the line.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _notCommandError(node) {
        return new RubyToBlocksConverterError(
            node,
            this._translator(messages.includeNotStatementBlocks, { SOURCE: this._firstLineSource(node) }),
        );
    },

    /**
     * The error for a jump with no block (`break` / `next` / `redo` / `retry`) (issue #1609),
     * and for exception handling (`rescue` / `else` / `ensure`) (issue #1620).
     * Without it the line was dropped, and `break if x > 3` came back as ` if x > 3`.
     * The whole line is shown, so that a modifier (e.g. `break if x > 3`) is shown with its condition.
     * @param {object} node - The node of the jump.
     * @param {object} message - The message of the jump.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _jumpNotSupportedError(node, message) {
        const lineSource = this._lineSourceOf(node);
        return new RubyToBlocksConverterError(
            node,
            this._translator(message, { SOURCE: lineSource || this._firstLineSource(node) }),
        );
    },

    visitBreakNode(node) {
        throw this._jumpNotSupportedError(node, messages.breakNotSupported);
    },

    visitNextNode(node) {
        throw this._jumpNotSupportedError(node, messages.nextNotSupported);
    },

    visitRedoNode(node) {
        throw this._jumpNotSupportedError(node, messages.redoNotSupported);
    },

    visitRetryNode(node) {
        throw this._jumpNotSupportedError(node, messages.retryNotSupported);
    },

    /**
     * The error for a body with rescue / else / ensure (issue #1620): there is no block for exception
     * handling, and the clauses (and a `retry` in them) used to be dropped without an error.
     * The body of `begin`, `def`, `do`, `class` and `module` is a BeginNode when it has a clause.
     * The error is on the line of the first clause. A body with no clause is not an error.
     * @param {object} bodyNode - The body (a BeginNode, a StatementsNode or null).
     */
    _checkNoExceptionHandling(bodyNode) {
        const clause = bodyNode && (bodyNode.rescueClause || bodyNode.elseClause || bodyNode.ensureClause);
        if (clause) {
            throw this._jumpNotSupportedError(clause, messages.exceptionHandlingNotSupported);
        }
    },

    visitBeginNode(node) {
        this._checkNoExceptionHandling(node);
        return this._visitStatementsInExpression(node, node.statements);
    },

    visitRescueModifierNode(node) {
        throw this._jumpNotSupportedError(node, messages.exceptionHandlingNotSupported);
    },

    /**
     * The error of a condition that is not true or false.
     * @param {object} node - The node of the condition.
     * @returns {RubyToBlocksConverterError} The error.
     */
    _conditionIsNotBooleanError(node) {
        return new RubyToBlocksConverterError(
            node,
            this._translator(messages.conditionIsNotBoolean, { SOURCE: this._getSource(node) }),
            { isGeneric: !this._isOnlyCallWithoutValue(node) },
        );
    },

    _processCondition(node) {
        let cond = this.visit(node);
        const split = this._splitPreBlocksAndValue(cond);
        if (split.preBlocks.length > 0) {
            // === Smalruby: Start of returnValue to returnValueTruthy conversion ===
            // When a smalrubyRuby method is used in a boolean context (if/unless
            // condition), replace the returnValue REPORTER with returnValueTruthy
            // BOOLEAN so it can be used as a condition input.
            let value = split.value;
            if (this._isBlock(value) && value.opcode === 'smalrubyRuby_returnValue') {
                this._discardBlock(value);
                value = this._createBlock('smalrubyRuby_returnValueTruthy', 'value_boolean');
            }
            // === Smalruby: End of returnValue to returnValueTruthy conversion ===
            if (!this._isFalseOrBooleanBlock(value)) {
                throw this._conditionIsNotBooleanError(node);
            }
            return [...split.preBlocks, value];
        }
        cond = split.value;
        if (!this._isFalseOrBooleanBlock(cond)) {
            if (this._isBlock(cond) && cond.opcode === 'data_variable') {
                cond = this._wrapVariableAsBooleanCondition(cond);
            } else {
                throw this._conditionIsNotBooleanError(node);
            }
        }
        return cond;
    },

    _processStatement(node, inMyBlockDefinition = null) {
        const savedInMyBlockDefinition = this._context.inMyBlockDefinition;
        if (inMyBlockDefinition !== null) {
            this._context.inMyBlockDefinition = inMyBlockDefinition;
        }
        const savedBodyKind = this._context.statementBodyKind;
        // The `if` of `elsif` is not a body: it sets the kind for its own bodies, and the statements in the
        // parentheses of its condition are a value, not lines of a body (`elsif @a < (2 + 1)`, issue #5285).
        const isElsif = !!node && nodeTypeName(node) === 'IfNode';
        this._context.statementBodyKind = isElsif ? null : 'block';
        let blocks;
        try {
            blocks = this.visit(node);
            if (isElsif) {
                // `elsif`: its condition is the statement of the `if` in `else` (issue #1725).
                blocks = this._saveReturnValuesUsedTwice(blocks, node);
            }
        } finally {
            this._context.statementBodyKind = savedBodyKind;
        }
        if (!_.isArray(blocks)) {
            blocks = [blocks];
        }
        // === Smalruby: Start of bare literal in statement context ===
        const Primitive = require('../primitive').default;
        blocks = blocks.map((b) => {
            if (b instanceof Primitive && b.type !== 'sym') {
                return this._convertBareLiteralToAssignment(b);
            }
            return b;
        });
        blocks = blocks.flat();
        // === Smalruby: End of bare literal in statement context ===
        // === Smalruby: Start of statement-only linking ===
        // Link only statement/terminate blocks, skipping value blocks (e.g.,
        // orphan returnValue REPORTERs from auto-split). Value blocks in a
        // next-chain corrupt the generator output because blockToCode returns
        // [code, order] tuples that get string-concatenated as garbage.
        if (blocks.length >= 2 && this._isBlock(blocks[0])) {
            let prevIdx = this._isStatementBlock(blocks[0]) ? 0 : -1;
            for (let i = 1; i < blocks.length; i++) {
                if (this._isBlock(blocks[i]) && this._isStatementBlock(blocks[i])) {
                    if (prevIdx >= 0) {
                        // Link to the end of the previous chain: it can already have statements
                        // after it (e.g. `move(10)` → the `"a".reverse` command), and linking to
                        // its head would cut them off.
                        const tail = this._lastBlock(blocks[prevIdx]);
                        tail.next = blocks[i].id;
                        blocks[i].parent = tail.id;
                    }
                    prevIdx = i;
                }
            }
        }
        // A value block after the first one is not linked nor used (e.g. the returnValue
        // REPORTER of `"a".reverse` written as a statement): drop it, or it is left as an orphan.
        // An event (hat) or a method definition does not come here: an error has already been thrown
        // for it (#1544, #1554).
        blocks.slice(1).forEach((b) => {
            if (this._isBlock(b) && !this._isStatementBlock(b) && this._getBlockType(b) !== 'hat' && !b.parent) {
                this._discardBlock(b);
            }
        });
        // === Smalruby: End of statement-only linking ===
        const block = blocks[0];
        if (block !== null && typeof block !== 'undefined' && !this._isStatementBlock(block)) {
            if (!(this._context.inMyBlockDefinition && block.opcode === 'data_setvariableto')) {
                this._context.inMyBlockDefinition = savedInMyBlockDefinition;
                throw this._notCommandError(this._nodeOfBlock(block) || this._firstStatementNode(node));
            }
        }
        this._context.inMyBlockDefinition = savedInMyBlockDefinition;
        return block;
    },

    /**
     * The node a block (or a primitive) was made from, if it is known.
     * @param {object} block - The block or the primitive.
     * @returns {object|null} The node.
     */
    _nodeOfBlock(block) {
        if (block && block.node) {
            return block.node;
        }
        if (this._isBlock(block)) {
            for (const [n, id] of this._context.nodeToBlockMap.entries()) {
                if (id === block.id) {
                    return n;
                }
            }
        }
        return null;
    },

    /**
     * The first statement in a body node (e.g. `StatementsNode`, `ElseNode`), or the node itself.
     * @param {object} node - The body node.
     * @returns {object} The first statement node.
     */
    _firstStatementNode(node) {
        let n = node;
        if (n && n.statements) {
            n = n.statements;
        }
        if (n && n.body && n.body.length > 0) {
            return n.body[0];
        }
        return n || node;
    },

    _getBlockIdFromResult(result) {
        if (this._isBlock(result)) {
            return result.id;
        }
        if (_.isArray(result) && result.length > 0 && this._isBlock(result[result.length - 1])) {
            return result[result.length - 1].id;
        }
        return null;
    },

    _splitPreBlocksAndValue(result) {
        if (_.isArray(result) && result.length === 1) {
            // Single element array - extract the value
            return {
                preBlocks: [],
                value: result[0],
            };
        }
        if (_.isArray(result) && result.length > 0 && this._isBlock(result[0])) {
            return {
                preBlocks: result.slice(0, result.length - 1),
                value: result[result.length - 1],
            };
        }
        return {
            preBlocks: [],
            value: result,
        };
    },
};

export default CoreHandlers;
