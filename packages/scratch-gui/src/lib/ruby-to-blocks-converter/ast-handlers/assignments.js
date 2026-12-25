import _ from 'lodash';
import { defineMessages } from 'react-intl';
import { multiWritePairs } from '../analysis';
import { messages as converterMessages } from '../converter-errors';
import { RubyToBlocksConverterError } from '../errors';
import { elementAssignError } from '../form-without-block-errors';
import { nodeTypeName } from '../node-walk';

const messages = defineMessages({
    cannotChangeArgument: {
        defaultMessage:
            '"{NAME}" is an argument, so it cannot be changed.' +
            '\nCopy it to another variable and change that one (e.g. x = {NAME}).',
        description: 'Error message when an argument of a method (a function in DNCL) is assigned to',
        id: 'gui.smalruby3.rubyToBlocksConverter.cannotChangeArgument',
    },
    listPlusAssign: {
        defaultMessage:
            '"{SOURCE}" cannot add a list to a list.' +
            '\nTo add an item to a list, add the items one by one with push (e.g. {SUGGESTION}).',
        description:
            'Error message for `@lst += [1]`: there is no block that adds a list to a list, so it tells to add the items with push',
        id: 'gui.smalruby3.rubyToBlocksConverter.listPlusAssign',
    },
});

/**
 * Assignment AST handlers for RubyToBlocksConverter.
 * @mixes RubyToBlocksConverter
 */
const AssignmentHandlers = {
    /**
     * `@a[0] += 1`, `@h[:a] += 1`: no block does it, so it is always an error (issue #4922). The operands are
     * visited first, as an error in them is told before.
     * @param {object} node - The IndexOperatorWriteNode.
     */
    visitIndexOperatorWriteNode(node) {
        const visitValue = (child) => this._splitPreBlocksAndValue(this._visitAsValue(child)).value;
        visitValue(node.receiver);
        const keys = (node.arguments_ ? node.arguments_.arguments_ : []).map(visitValue);
        const value = visitValue(node.value);
        throw elementAssignError(this, node, keys, value);
    },

    // `@h[:a] ||= 1`
    visitIndexOrWriteNode(node) {
        this.visitIndexOperatorWriteNode(node);
    },

    visitCallOperatorWriteNode(node) {
        // e.g. self.size += 10 (CallOperatorWriteNode in Prism)
        // node.receiver = self, node.read_name = 'size', node.binaryOperator = '+', node.value = 10
        const saved = this._saveContext();

        const preBlocks = [];

        // Visit the receiver to get the base object (e.g. self)
        let receiver = this.visit(node.receiver);
        let split = this._splitPreBlocksAndValue(receiver);
        receiver = split.value;
        preBlocks.push(...split.preBlocks);

        // Build a synthetic call to get the read value (e.g. self.size, pen.color)
        // This allows the onOpAsgn handlers to recognize the lh as a looks_size block etc.
        // Note: Prism uses camelCase property names (readName, not read_name)
        // Save receiver name BEFORE callMethod, since callMethod may modify the ruby_expression text
        const receiverNameForLh = this._getReceiverName(receiver);
        // eslint-disable-next-line no-undefined
        let lh = this.callMethod(receiver, node.readName, [], undefined, undefined, node);
        if (!lh) {
            // Fallback: use receiver directly
            lh = receiver;
        }
        // If lh is a ruby_expression block, fix the source text to be "receiver.readName"
        // The callMethod handler used _getSource(node) which gives the whole assignment expression.
        // We need just the read part (e.g. "pen.color" not "pen.color += 10").
        if (
            this._isRubyExpression(lh) &&
            receiverNameForLh &&
            receiverNameForLh !== 'sprite' &&
            receiverNameForLh !== 'stage'
        ) {
            const textBlock = this._context.blocks[lh.inputs.EXPRESSION.block];
            if (textBlock) {
                textBlock.fields.TEXT.value = `${receiverNameForLh}.${node.readName}`;
            }
        }
        split = this._splitPreBlocksAndValue(lh);
        lh = split.value;
        preBlocks.push(...split.preBlocks);

        const operator = node.binaryOperator;

        let rh = this.visit(node.value);
        split = this._splitPreBlocksAndValue(rh);
        rh = split.value;
        preBlocks.push(...split.preBlocks);

        // For now, we use a generic onOpAsgn handler
        let block = this._callConvertersHandler('onOpAsgn', lh, operator, rh);
        if (!block) {
            this._restoreContext(saved);

            block = this._createRubyStatementBlock(this._getSource(node), node);
        }

        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    visitLocalVariableOperatorWriteNode(node) {
        return this._onVarOpAsgn(node.name, 'local', node.binaryOperator, node.value, node);
    },

    visitGlobalVariableOperatorWriteNode(node) {
        return this._onVarOpAsgn(node.name, 'global', node.binaryOperator, node.value, node);
    },

    visitInstanceVariableOperatorWriteNode(node) {
        return this._onVarOpAsgn(node.name, 'instance', node.binaryOperator, node.value, node);
    },

    // The argument reporter of a definition cannot be set: assigning to an argument would
    // set another variable of the same name, and the argument would keep its value.
    _rejectArgumentChange(name, scope, node) {
        if (scope !== 'local') return;
        const varName = this._toSnakeCaseLowercase(name);
        const currentScope = this._getCurrentScope();
        const local = currentScope && currentScope.localVars[varName];
        if (local && local.variable.isArgument) {
            throw new RubyToBlocksConverterError(
                node,
                this._translator(messages.cannotChangeArgument, { NAME: varName }),
                {
                    kind: 'argumentChange',
                    name: String(name),
                    list: this._listOfParameterRead(varName) !== null,
                    ...this._rubyNamesAt(node),
                },
            );
        }
    },

    _onVarOpAsgn(name, scope, operator, valueNode, node) {
        this._rejectArgumentChange(name, scope, node);
        const saved = this._saveContext();

        const preBlocks = [];
        let lh = name;
        if (scope === 'local') {
            const varName = this._toSnakeCaseLowercase(name);
            let rubyBlockArgs;
            if (node.block && node.block.parameters) {
                rubyBlockArgs = this.visit(node.block.parameters);
            }
            let rubyBlock;
            if (node.block) {
                rubyBlock = this._processStatement(node.block.body);
                if (typeof rubyBlock === 'undefined') {
                    rubyBlock = null;
                }
            }
            const block = this.callMethod(null, varName, [], rubyBlockArgs, rubyBlock, node);
            if (block) {
                const splitLh = this._splitPreBlocksAndValue(block);
                lh = splitLh.value;
                preBlocks.push(...splitLh.preBlocks);
            } else {
                lh = varName;
            }
        }

        let rh = this.visit(valueNode);
        const split = this._splitPreBlocksAndValue(rh);
        rh = split.value;
        preBlocks.push(...split.preBlocks);

        let block = this._callConvertersHandler('onOpAsgn', lh, operator, rh);
        if (!block) {
            this._restoreContext(saved);
            this._rejectListPlusAssign(name, operator, valueNode, node);

            block = this._createRubyStatementBlock(this._getSource(node), node);
        }

        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    // `@lst += [1]` adds a list to a list, which no block does. Tell to add the items with push
    // (`@lst.push(1)`, the block "add 1 to lst") instead of only "the wrong instruction" (issue #4107).
    // Ruby version 1 has no `@lst.push(1)` (it writes `list("@lst")`), so it keeps "the wrong instruction".
    _rejectListPlusAssign(name, operator, valueNode, node) {
        if (String(this.version) === '1') return;
        if (operator !== '+' || nodeTypeName(valueNode) !== 'ArrayNode' || valueNode.elements.length === 0) return;
        // `@lst += [*@a]` has no item to push one by one.
        if (nodeTypeName(valueNode.elements[0]) === 'SplatNode') return;
        throw new RubyToBlocksConverterError(
            node,
            this._translator(messages.listPlusAssign, {
                SOURCE: this._truncateSource(this._getSource(node)),
                SUGGESTION: `${name}.push(${this._truncateSource(this._getSource(valueNode.elements[0]))})`,
            }),
        );
    },

    visitLocalVariableWriteNode(node) {
        return this._onVasgn(node.name, 'local', node.value, node);
    },

    visitGlobalVariableWriteNode(node) {
        return this._onVasgn(node.name, 'global', node.value, node);
    },

    visitInstanceVariableWriteNode(node) {
        return this._onVasgn(node.name, 'instance', node.value, node);
    },

    // `a, b = 1, 2` is `a = 1` then `b = 2`. The blocks have no multiple assignment, so any other
    // form is the error of a wrong instruction (issue #1814).
    visitMultiWriteNode(node) {
        // The same pairs as the analysis takes (`multiWritePairs`), so that both see the same assignments.
        const pairs = multiWritePairs(node);
        if (!pairs) {
            throw new RubyToBlocksConverterError(
                node,
                this._translator(converterMessages.wrongInstruction, {
                    SOURCE: this._truncateSource(this._getSource(node)),
                }),
            );
        }
        const blocks = [];
        pairs.forEach(({ target, scope, value }) => {
            blocks.push(..._.castArray(this._onVasgn(target.name, scope, value, node)));
        });
        return blocks;
    },

    _onVasgn(name, scope, valueNode, node) {
        this._rejectArgumentChange(name, scope, node);
        const saved = this._saveContext();

        const preBlocks = [];
        // Normalize variable name for local variables to match how arguments and other locals are stored
        let varName = name;
        if (scope === 'local') {
            varName = this._toSnakeCaseLowercase(varName);

            // Backward compatibility: if varName is a registered method on 'sprite' with 1 argument,
            // treat it as a method call (e.g. pen_color = "#ff0000")
            const writeName = `${varName}=`;
            let rubyBlockArgs;
            if (node.block && node.block.parameters) {
                rubyBlockArgs = this.visit(node.block.parameters);
            }
            let rubyBlock;
            if (node.block) {
                rubyBlock = this._processStatement(node.block.body);
                if (typeof rubyBlock === 'undefined') {
                    rubyBlock = null;
                }
            }
            const savedBeforeWriter = this._saveContext();
            // The value is visited again below, so the calls in it must be counted from the same index again.
            const savedMethodCallIndices = Object.assign({}, this._context.methodCallIndices);
            const savedReturnValueInStatement = this._context.savedReturnValueInStatement;
            const block = this.callMethod(null, writeName, [this.visit(valueNode)], rubyBlockArgs, rubyBlock, node);
            if (block) {
                return block;
            }
            // Not a writer method: drop what visiting the value made, as it is visited again below.
            this._restoreContext(savedBeforeWriter);
            this._context.methodCallIndices = savedMethodCallIndices;
            this._context.savedReturnValueInStatement = savedReturnValueInStatement;
        }
        const variable = this._lookupOrCreateVariable(varName);
        // Whether this assignment made the variable: one made only to be set to a hash is left out
        // at the end when nothing uses it (see `_dropUnusedHashVariables`, issue #1666).
        const storeOfVariable = this._savedStore(saved, scope === 'local' ? 'localVariables' : 'variables');
        const madeByThisAssignment = !Object.values(storeOfVariable).includes(variable);
        // Visit the value as a value, like an argument of `say(...)`: a call of a method that returns
        // a value (e.g. `x = bar(1)`, `x = super`) becomes the call followed by its return variable (#1568).
        const savedIsValue = this._context.isValue;
        this._context.isValue = true;
        let rh;
        try {
            rh = this.visit(valueNode);
        } finally {
            this._context.isValue = savedIsValue;
        }
        const split = this._splitPreBlocksAndValue(rh);
        rh = split.value;
        preBlocks.push(...split.preBlocks);

        let block = this._callConvertersHandler('onVasgn', scope, variable, rh);
        if (block && madeByThisAssignment && this._isHash(rh)) {
            variable.madeForHash = true;
        }
        if (!block) {
            this._restoreContext(saved);

            block = this._createRubyStatementBlock(this._getSource(node), node);
        }

        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },
};

export default AssignmentHandlers;
