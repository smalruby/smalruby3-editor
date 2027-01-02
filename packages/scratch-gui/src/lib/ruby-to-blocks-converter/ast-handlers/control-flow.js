import _ from 'lodash';
import { defineMessages } from 'react-intl';
import { messages as converterMessages } from '../converter-errors';
import { RubyToBlocksConverterError } from '../errors';
import { nodeTypeName } from '../node-walk';
import { CASE_SUBJECT_CALL_MARKER, isMethodBlock } from '../return-value-temps';
import ControlFlowDef from './control-flow-def';

// The marker of the blocks that call the methods of the condition of a loop again at the end of
// its body (issue #1606). The generator does not write them (see `scrub.js` of the generator), as the
// calls are in the line of the condition. The blocks written as lines before the loop have no marker:
// they are written in the body too (issue #5351).
const LOOP_CONDITION_CALL_MARKER = '@ruby:loop_condition_call';

// `begin ... end while cond` / `begin ... end until cond` run the body once before the condition is
// checked (issue #1610). The blocks put the body once before the loop (each block of it marked with
// BEGIN_LOOP_BODY_MARKER) and the loop is marked with BEGIN_LOOP_MARKER. The generator writes
// `begin ... end while cond` and not the body before the loop, while both are the same.
const BEGIN_LOOP_BODY_MARKER = '@ruby:begin_loop_body';
const BEGIN_LOOP_MARKER = '@ruby:syntax:begin_end';

const messages = defineMessages({
    beginLoopBodyNeverEnds: {
        defaultMessage:
            '"{ SOURCE }" cannot be made into blocks, because the commands between begin and end end with ' +
            'a command that nothing can follow (loop do ... end, return, stop and so on), so the condition ' +
            'is never checked.' +
            '\nWrite the commands without begin ... end and the condition after end.',
        description:
            'Error message when the body of begin ... end while / until ends with a command that nothing ' +
            'can follow (e.g. begin loop do ... end end while x < 3, or return in the body)',
        id: 'gui.smalruby3.rubyToBlocksConverter.beginLoopBodyNeverEnds',
    },
});

/**
 * Control flow AST handlers for RubyToBlocksConverter.
 * @mixes RubyToBlocksConverter
 */
const ControlFlowHandlers = {
    ...ControlFlowDef,

    visitIfNode(node) {
        const saved = this._saveContext();

        const preBlocks = [];
        let cond = this._processCondition(node.predicate);
        const split = this._splitPreBlocksAndValue(cond);
        cond = split.value;
        preBlocks.push(...split.preBlocks);

        const statement = this._processStatement(node.statements);
        const elseStatement = this._processStatement(node.subsequent);

        let block = this._callConvertersHandler('onIf', cond, statement, elseStatement);
        if (!block) {
            this._restoreContext(saved);

            block = this._createRubyStatementBlock(this._getSource(node), node);
        }

        // When there's an explicit else clause (ElseNode, not IfNode/elsif), ensure control_if_else
        // even if the else body is empty — preserves round-trip fidelity for "if cond; else; end"
        if (
            node.subsequent &&
            nodeTypeName(node.subsequent) === 'ElseNode' &&
            this._isBlock(block) &&
            block.opcode !== 'control_if_else'
        ) {
            block.opcode = 'control_if_else';
            if (!block.inputs.SUBSTACK2) {
                block.inputs.SUBSTACK2 = { name: 'SUBSTACK2', block: null, shadow: null };
            }
        }

        if (node.subsequent && nodeTypeName(node.subsequent) === 'IfNode') {
            const elseBlock = this._elsifBlockOf(_.isArray(elseStatement) ? elseStatement[0] : elseStatement);
            if (this.isBlock(block) && this.isBlock(elseBlock)) {
                let n;
                if (elseBlock.comment) {
                    const comment = this._context.comments[elseBlock.comment];
                    if (comment) {
                        const match = comment.text.match(/^@ruby:syntax:elsif:(\d+)$/);
                        if (match) {
                            n = parseInt(match[1], 10);
                        }
                    }
                }
                if (!n) {
                    this._context.elsifCounter++;
                    n = this._context.elsifCounter;
                }
                const commentText = `@ruby:syntax:elsif:${n}`;
                [block, elseBlock].forEach((b) => {
                    if (b.comment) {
                        const comment = this._context.comments[b.comment];
                        if (comment) {
                            comment.text = commentText;
                            comment.minimized = true;
                        }
                    } else {
                        const commentId = this._createComment(commentText, b.id);
                        b.comment = commentId;
                    }
                });
            }
        }

        // Detect if modifier form: endKeywordLoc is null for modifier syntax
        if (node.endKeywordLoc === null && this._isBlock(block)) {
            const commentText = '@ruby:syntax:if_modifier';
            if (block.comment) {
                const comment = this._context.comments[block.comment];
                if (comment) {
                    comment.text = commentText;
                    comment.minimized = true;
                }
            } else {
                const commentId = this._createComment(commentText, block.id);
                block.comment = commentId;
            }
        }

        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    /**
     * The block of the `if` of `elsif` in `else`. It comes after the blocks that call the methods of
     * its condition (issue #1615), so it is not always the first block of `else`.
     * @param {object} elseBlock - The first block of `else`.
     * @returns {object} The block of the `if`, or the first block when there is no `if`.
     */
    _elsifBlockOf(elseBlock) {
        if (!this.isBlock(elseBlock)) return elseBlock;
        for (let b = elseBlock; b; b = this._context.blocks[b.next]) {
            if (b.opcode === 'control_if' || b.opcode === 'control_if_else') return b;
        }
        return elseBlock;
    },

    /**
     * Visit a node as a value, like an argument of `say(...)`: a call of a method that returns a value
     * (`case foo(1)`, `when foo(1)`) becomes the call followed by its return variable (#1818).
     * @param {object} node - The node.
     * @returns {*} The result of the visit.
     */
    _visitAsValue(node) {
        const savedIsValue = this._context.isValue;
        this._context.isValue = true;
        try {
            return this.visit(node);
        } finally {
            this._context.isValue = savedIsValue;
        }
    },

    /**
     * The error of a wrong instruction on the head of `case` / `when`: from `case` / `when` to the end
     * of its values (`when (@a = "abc")`, `when 1, 2`). A value over more lines is put on one line
     * before the usual truncation, so the message does not stop at `when (`.
     * @param {object} lineNode - The CaseNode or the WhenNode.
     * @param {object} lastNode - The last node of the head (the subject, the last value of `when`).
     * @returns {RubyToBlocksConverterError} The error.
     */
    _caseHeadError(lineNode, lastNode) {
        const head = this._sourceBetween(lineNode, lastNode)
            .replace(/\s*\n\s*/g, ' ')
            .replace(/\(\s+/g, '(')
            .replace(/\s+\)/g, ')');
        return new RubyToBlocksConverterError(
            lineNode,
            this._translator(converterMessages.wrongInstruction, { SOURCE: this._truncateSource(head) }),
            { isGeneric: true },
        );
    },

    /**
     * Reject a subject of `case` or a value of `when` that the `==` block cannot hold. A command
     * (`@a = "abc"`, `move(1)`) came back as `when @` (issue #1818); a symbol, `nil`, an array, a hash
     * or `self` came back as a bare `when`, and as the subject it was compared as `0` or `""` (issue
     * #1878). It is the error of a wrong instruction on the head of `case` / `when`, as a command in an
     * argument (`say(@a = 1)`). A number, a string and a block with a value are taken; a call of a method
     * that returns a value is a value: the subject and the values are visited as values (`_visitAsValue`).
     * @param {*} value - The value of the subject or of the `when`.
     * @param {object} lineNode - The CaseNode or the WhenNode.
     * @param {object} valueNode - The node of the value.
     */
    _rejectNonValueInCase(value, lineNode, valueNode) {
        // A `ruby_*` block (a range `1..6`) is a value block but no block of Scratch: told later, it quoted
        // the value alone, and a range over more lines (`when 1..` and the next line) came out as `1.....`.
        if (
            (this._isNumber(value) || this._isString(value) || this._isValueBlock(value)) &&
            !this._isRubyBlock(value)
        ) {
            return;
        }
        throw this._caseHeadError(lineNode, valueNode);
    },

    /**
     * The value of the subject of a `case` for one more `when`: the same blocks as the first time, that read
     * the values of the calls made the first time. The calls of this visit are dropped, so the methods
     * are called once (issue #5115).
     * @param {object} subjectNode - The node of the subject.
     * @param {Array} subjectCalls - The blocks put before the `case` by the first visit.
     * @param {object} callState - The state before the first visit (see `_methodCallState`).
     * @returns {*} The value.
     */
    _caseSubjectAgain(subjectNode, subjectCalls, callState) {
        const context = this._context;
        const after = this._methodCallState();
        // The calls get the same variables as the first time (e.g. `@_return_foo_1_`).
        context.methodCallIndices = Object.assign({}, callState.methodCallIndices);
        // A line of the Ruby code stays mapped to the calls that are kept.
        const nodeToBlockMap = context.nodeToBlockMap && new Map(context.nodeToBlockMap);
        let split;
        try {
            split = this._splitPreBlocksAndValue(this._visitAsValue(subjectNode));
        } finally {
            context.methodCallIndices = after.methodCallIndices;
        }
        this._moveReturnValueSources(split.value, split.preBlocks, subjectCalls);
        split.preBlocks.forEach((b) => this._discardBlock(b));
        this._forgetRemovedBlocks();
        if (nodeToBlockMap && subjectCalls.length > 0) {
            context.nodeToBlockMap.clear();
            nodeToBlockMap.forEach((blockId, n) => context.nodeToBlockMap.set(n, blockId));
        }
        return split.value;
    },

    visitCaseNode(node) {
        const subjectNode = node.predicate;
        if (!subjectNode) {
            // A `case` without a subject (`case` / `when @a > 1`) has no value to compare: the `==` block
            // got no input and the conversion stopped with "Cannot set properties of null" (issue #1878).
            throw new RubyToBlocksConverterError(
                node,
                this._translator(converterMessages.wrongInstruction, { SOURCE: 'case' }),
            );
        }
        const saved = this._saveContext();

        const callState = this._methodCallState();
        const subjectSplit = this._splitPreBlocksAndValue(this._visitAsValue(subjectNode));
        this._rejectNonValueInCase(subjectSplit.value, node, subjectNode);
        // The subject is calculated once, before the first `when`: its methods are called once, as in Ruby.
        const subjectCalls = subjectSplit.preBlocks;
        const preBlocks = [...subjectCalls];

        const subjectSource = this._getSource(subjectNode);

        this._context.caseCounter++;
        const caseIndex = this._context.caseCounter;
        const commentText = `@ruby:syntax:case:${subjectSource}:${caseIndex}`;
        subjectCalls.filter(isMethodBlock).forEach((b) => {
            b.comment = this._createComment(`${CASE_SUBJECT_CALL_MARKER}:${caseIndex}`, b.id);
        });

        const whenNodes = node.conditions;
        const elseNode = node.elseClause;

        const convertWhen = (index) => {
            if (index >= whenNodes.length) {
                if (elseNode) {
                    return this._processStatement(elseNode);
                }
                return null;
            }

            const whenNode = whenNodes[index];
            if (whenNode.conditions.length !== 1) {
                // More than one value in `when` has no block. It is the error of a wrong instruction:
                // returning null here dropped a later `when` and the code after it silently (#1818).
                throw this._caseHeadError(whenNode, whenNode.conditions[whenNode.conditions.length - 1]);
            }

            // A block can be used only once, so each `when` after the first one has its own blocks of the value
            const currentSubject =
                index === 0 ? subjectSplit.value : this._caseSubjectAgain(subjectNode, subjectCalls, callState);

            const conditionNode = whenNode.conditions[0];
            const rhResult = this._visitAsValue(conditionNode);
            const rhSplit = this._splitPreBlocksAndValue(rhResult);
            const currentRh = rhSplit.value;
            this._rejectNonValueInCase(currentRh, whenNode, conditionNode);
            preBlocks.push(...rhSplit.preBlocks);
            this._keepReturnValuesInVariables(currentRh);
            // `when foo("x".upcase)`: the call is written in the line of the `when`, not just after the method block.
            rhSplit.preBlocks
                .filter((b) => this._isBlock(b) && b.opcode === 'procedures_call')
                .forEach((b) => this._keepReturnValuesInVariables(b));

            // The statements in the body count their calls again; the calls of the next `when` go on from here,
            // or they would save their values in the variables of the calls before (issue #5115).
            const headState = this._methodCallState();
            const body = this._processStatement(whenNode.statements);
            Object.assign(this._context, headState);

            // Create subject == rh block
            const condBlock = this._createBlock('operator_equals', 'value_boolean');
            this._addTextInput(
                condBlock,
                'OPERAND1',
                this._isNumber(currentSubject) ? currentSubject.toString() : currentSubject,
                '',
            );
            this._addTextInput(
                condBlock,
                'OPERAND2',
                this._isNumber(currentRh) ? currentRh.toString() : currentRh,
                '50',
            );

            // Add comment to condition block
            const condCommentId = this._createComment(commentText, condBlock.id);
            condBlock.comment = condCommentId;

            const elseStatement = convertWhen(index + 1);

            const block = this._callConvertersHandler('onIf', condBlock, body, elseStatement);
            if (!block) {
                return null;
            }

            // Add comment to if block
            if (this.isBlock(block)) {
                if (block.comment) {
                    const comment = this._context.comments[block.comment];
                    if (comment) {
                        comment.text = commentText;
                        comment.minimized = true;
                    }
                } else {
                    const blockCommentId = this._createComment(commentText, block.id);
                    block.comment = blockCommentId;
                }
            }

            return block;
        };

        const result = convertWhen(0);
        if (!result) {
            this._restoreContext(saved);
            return this._createRubyStatementBlock(this._getSource(node), node);
        }

        if (preBlocks.length > 0) {
            if (_.isArray(result)) {
                return [...preBlocks, ...result];
            }
            return [...preBlocks, result];
        }
        return result;
    },

    visitUntilNode(node) {
        return this._withScreenRefreshScope(node, () => this._visitUntilNode(node));
    },

    _visitUntilNode(node) {
        const saved = this._saveContext();

        const preBlocks = [];
        const callState = { ...this._methodCallState(), returnValueTemps: this._copyOfReturnValueTemps() };
        let cond = this._processCondition(node.predicate);
        const split = this._splitPreBlocksAndValue(cond);
        cond = split.value;
        preBlocks.push(...split.preBlocks);

        const bodyCallState = { ...this._methodCallState(), returnValueTemps: this._copyOfReturnValueTemps() };
        const statement = this._processStatement(node.statements);
        const conditionCalls = this._conditionCallsAgain(node.predicate, split.preBlocks, callState);

        let block = this._callConvertersHandler('onUntil', cond, statement, this._loopForm(node));
        let bodyCopy = null;
        if (!block) {
            this._restoreContext(saved);

            block = this._createRubyStatementBlock(this._getSource(node), node);
        } else if (this._appendConditionCalls(block, conditionCalls) === 'control_wait_until') {
            // `wait until bar(a) == 0` became a loop that calls bar again: write it back as written, unless a
            // line is written in the loop (issue #5351).
            if (conditionCalls.every((b) => this._isLoopConditionCall(b))) {
                this._addCommentMarker(block, '@ruby:syntax:wait_until');
            }
        } else {
            bodyCopy = this._beginLoopBodyCopy(node, block, bodyCallState);
        }

        if (bodyCopy) {
            return this._withBeginLoopBody(bodyCopy, preBlocks, block, node);
        }
        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    visitUnlessNode(node) {
        const saved = this._saveContext();

        const preBlocks = [];
        let cond = this._processCondition(node.predicate);
        const split = this._splitPreBlocksAndValue(cond);
        cond = split.value;
        preBlocks.push(...split.preBlocks);

        // Negate condition: unless cond => if !(cond)
        const notBlock = this._createBlock('operator_not', 'value_boolean');
        if (this._isFalseOrBooleanBlock(cond)) {
            this._addBooleanInput(notBlock, 'OPERAND', cond);
        }

        const unlessThen = this._processStatement(node.statements);
        const unlessElse = node.elseClause ? this._processStatement(node.elseClause) : null;
        const hasElseClause = !!node.elseClause;

        // Pass branches in natural order (no swap): unless-then → statement, unless-else → elseStatement
        let block = this._callConvertersHandler('onIf', notBlock, unlessThen, unlessElse);
        if (!block) {
            this._restoreContext(saved);
            block = this._createRubyStatementBlock(this._getSource(node), node);
        } else if (hasElseClause && this._isBlock(block)) {
            // Ensure control_if_else and SUBSTACK2 exist even when unlessElse is null
            block.opcode = 'control_if_else';
            if (!block.inputs.SUBSTACK2) {
                block.inputs.SUBSTACK2 = { name: 'SUBSTACK2', block: null, shadow: null };
            }
        }

        // Attach @ruby:syntax:unless* comment to preserve round-trip fidelity
        if (this._isBlock(block)) {
            const isModifier = node.endKeywordLoc === null;
            let commentText2;
            if (isModifier) {
                commentText2 = '@ruby:syntax:unless_modifier';
            } else if (hasElseClause) {
                commentText2 = '@ruby:syntax:unless_else';
            } else {
                commentText2 = '@ruby:syntax:unless';
            }
            if (block.comment) {
                const comment = this._context.comments[block.comment];
                if (comment) {
                    comment.text = commentText2;
                    comment.minimized = true;
                }
            } else {
                const commentId = this._createComment(commentText2, block.id);
                block.comment = commentId;
            }
        }

        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    visitElseNode(node) {
        return this.visit(node.statements);
    },

    visitWhileNode(node) {
        return this._withScreenRefreshScope(node, () => this._visitWhileNode(node));
    },

    _visitWhileNode(node) {
        const saved = this._saveContext();

        const preBlocks = [];
        const callState = { ...this._methodCallState(), returnValueTemps: this._copyOfReturnValueTemps() };
        let cond = this._processCondition(node.predicate);
        const split = this._splitPreBlocksAndValue(cond);
        cond = split.value;
        preBlocks.push(...split.preBlocks);

        // Negate condition: while cond => until !(cond)
        const notBlock = this._createBlock('operator_not', 'value_boolean');
        if (this._isFalseOrBooleanBlock(cond)) {
            this._addBooleanInput(notBlock, 'OPERAND', cond);
        }

        const bodyCallState = { ...this._methodCallState(), returnValueTemps: this._copyOfReturnValueTemps() };
        const statement = this._processStatement(node.statements);
        const conditionCalls = this._conditionCallsAgain(node.predicate, split.preBlocks, callState);

        let block = this._callConvertersHandler('onUntil', notBlock, statement, this._loopForm(node));
        let bodyCopy = null;
        if (!block) {
            this._restoreContext(saved);

            block = this._createRubyStatementBlock(this._getSource(node), node);
        } else if (this._isBlock(block)) {
            this._appendConditionCalls(block, conditionCalls);
            // Attach @ruby:syntax:while comment for round-trip fidelity, keeping the markers the loop
            // has (e.g. `@ruby:method:wait` of a body that ends with `wait`).
            this._addCommentMarker(block, '@ruby:syntax:while');
            bodyCopy = this._beginLoopBodyCopy(node, block, bodyCallState);
        }

        if (bodyCopy) {
            return this._withBeginLoopBody(bodyCopy, preBlocks, block, node);
        }
        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    /**
     * The state of the return values of the calls in the current line, to visit a condition again
     * as it was visited the first time (see `_conditionCallsAgain`).
     * @returns {object} The call indices.
     */
    _methodCallState() {
        return {
            methodCallIndices: Object.assign({}, this._context.methodCallIndices),
        };
    },

    /**
     * The blocks that call the methods of the condition of a loop again (issue #1606). A method
     * called in a condition (e.g. `while bar(a) < 3`) is called by a block before the loop, and the
     * condition reads the return value; Ruby calls it before every check, so the blocks call it
     * again at the end of the body. They are marked `@ruby`:loop_condition_call so that the
     * generator does not write them: the condition is written once, as in Ruby. Those that are written as
     * lines before the loop (`@_ret1 = ...`) are not marked, so that they are lines of the body
     * too: without them, the condition of the Ruby would read the same values for ever (issue #5351).
     * @param {object} node - The condition node.
     * @param {Array} preBlocks - The blocks put before the loop by the first visit of the condition.
     * @param {object} callState - The state before the first visit (see `_methodCallState`), with
     *     `returnValueTemps` (see `_copyOfReturnValueTemps`).
     * @returns {Array} The statement blocks to put at the end of the body (none if no call).
     */
    _conditionCallsAgain(node, preBlocks, callState) {
        if (!preBlocks.some((b) => this._isBlock(b))) {
            return [];
        }
        const context = this._context;
        const after = {
            methodCallIndices: context.methodCallIndices,
        };
        // The calls get the same comments and variables as the first time (e.g. `@_return_bar_1_`).
        context.methodCallIndices = Object.assign({}, callState.methodCallIndices);
        // A line of the Ruby code stays mapped to the blocks before the loop.
        const nodeToBlockMap = context.nodeToBlockMap && new Map(context.nodeToBlockMap);
        let split;
        try {
            // Two return values in the condition are saved in variables again too (issue #1725), so
            // the condition reads the values of this check, not of the first one.
            // The lines in `(...)` save theirs in the same variables as the first time, or the condition gets
            // other variables than the statement of the loop (issue #5228).
            const again = this._withReturnValueTempsKept(
                () => this._processCondition(node),
                callState.returnValueTemps,
            );
            split = this._splitPreBlocksAndValue(
                this._withReturnValueTempsKept(() => this._saveReturnValuesUsedTwice(again, node)),
            );
        } finally {
            context.methodCallIndices = after.methodCallIndices;
            if (nodeToBlockMap) {
                context.nodeToBlockMap.clear();
                nodeToBlockMap.forEach((blockId, n) => context.nodeToBlockMap.set(n, blockId));
            }
        }
        const calls = split.preBlocks.filter((b) => this._isBlock(b));
        const inCondition = this._blocksWrittenInCondition(calls, split.value);
        // Only the calls are used: the loop reads the value with the condition of the first visit.
        this._discardBlock(split.value);
        inCondition.forEach((b) => {
            if (b.comment && context.comments[b.comment]) {
                context.comments[b.comment].text = LOOP_CONDITION_CALL_MARKER;
            } else {
                b.comment = this._createComment(LOOP_CONDITION_CALL_MARKER, b.id);
            }
        });
        return calls;
    },

    /**
     * Whether a block is marked as a call of the condition of a loop that is not written.
     * @param {object} block - The block.
     * @returns {boolean} True if it is.
     */
    _isLoopConditionCall(block) {
        const comment = this._context.comments[block.comment];
        return !!comment && comment.text === LOOP_CONDITION_CALL_MARKER;
    },

    /**
     * Put the blocks of `_conditionCallsAgain` at the end of the body of a loop. A loop without a
     * body (`control_wait_until`, e.g. `wait until bar(a) == 0`) becomes `control_repeat_until`
     * with them as its body, so that the methods are called while waiting.
     * @param {object} block - The loop block (`control_repeat_until` or `control_wait_until`).
     * @param {Array} calls - The blocks to put.
     * @returns {?string} The opcode of the loop before they were put, or null if nothing was put.
     */
    _appendConditionCalls(block, calls) {
        if (calls.length === 0) {
            return null;
        }
        if (!this._isBlock(block)) {
            calls.forEach((b) => this._discardBlock(b));
            return null;
        }
        const opcode = block.opcode;
        if (opcode !== 'control_repeat_until' && opcode !== 'control_wait_until') {
            // Not left behind as orphans.
            calls.forEach((b) => this._discardBlock(b));
            return null;
        }
        const firstId = block.inputs.SUBSTACK && block.inputs.SUBSTACK.block;
        const last = firstId ? this._lastBlock(this._context.blocks[firstId]) : null;
        if (last && this._getBlockType(last) === 'terminate') {
            // The end of the body is never reached (e.g. `loop do ... end`), and nothing can follow it.
            calls.forEach((b) => this._discardBlock(b));
            return null;
        }
        calls.forEach((b, i) => {
            if (i > 0) {
                // A line in `(...)` can be a chain of blocks (`@a = [1, 2]`)
                const previous = this._lastBlock(calls[i - 1]);
                previous.next = b.id;
                b.parent = previous.id;
            }
        });
        if (last) {
            last.next = calls[0].id;
            calls[0].parent = last.id;
        } else {
            block.opcode = 'control_repeat_until';
            this._addSubstack(block, calls[0]);
        }
        return opcode;
    },

    /**
     * How a WhileNode / UntilNode is written, to tell "wait until" from an empty "repeat until"
     * (issues #1655 / #1656).
     * @param {object} node - The WhileNode / UntilNode.
     * @returns {{modifier: boolean, doKeyword: boolean}} `modifier` for `wait until x` (not
     *     `begin ... end until x`), `doKeyword` for `until x do`.
     */
    _loopForm(node) {
        return {
            modifier: !node.endKeywordLoc && !node.isBeginModifier(),
            doKeyword: !!node.doKeywordLoc,
        };
    },

    /**
     * The `with_screen_refresh do ... end` that is the only statement of the body of a loop, or null.
     * It is the only place the blocks have it: a mark on the loop (issue #1633).
     * @param {object} node - The WhileNode / UntilNode.
     * @returns {?object} The CallNode of `with_screen_refresh`.
     */
    _soleWithScreenRefreshCall(node) {
        let statements = node.statements ? node.statements.body : [];
        if (statements.length === 1 && nodeTypeName(statements[0]) === 'BeginNode') {
            const begin = statements[0];
            if (begin.rescueClause || begin.elseClause || begin.ensureClause) return null;
            statements = begin.statements ? begin.statements.body : [];
        }
        if (statements.length !== 1) return null;
        const call = statements[0];
        if (
            nodeTypeName(call) !== 'CallNode' ||
            call.name !== 'with_screen_refresh' ||
            // `self.with_screen_refresh` is the same call as `with_screen_refresh`.
            (call.receiver && nodeTypeName(call.receiver) !== 'SelfNode') ||
            call.arguments_ ||
            !call.block
        ) {
            return null;
        }
        return call;
    },

    /**
     * Visit a loop with its own `with_screen_refresh` state, so that neither the call allowed in its
     * body nor the mark it leaves reaches another loop or another conversion (issue #1633).
     * @param {object} node - The WhileNode / UntilNode.
     * @param {Function} visit - Visits the loop.
     * @returns {*} What visit returns.
     */
    _withScreenRefreshScope(node, visit) {
        const savedBody = this._withScreenRefreshLoopBody;
        const savedHad = this._hadWithScreenRefreshWrapper;
        this._withScreenRefreshLoopBody = this._soleWithScreenRefreshCall(node);
        this._hadWithScreenRefreshWrapper = false;
        try {
            return visit();
        } finally {
            this._withScreenRefreshLoopBody = savedBody;
            this._hadWithScreenRefreshWrapper = savedHad;
        }
    },

    /**
     * The body of `begin ... end while cond` / `begin ... end until cond`, put once before the loop
     * (issue #1610): Ruby runs it before the condition is checked the first time. The body is
     * visited again as it was visited for the loop (the same call numbers, e.g. `@_return_bar_1_`),
     * and each block of it is marked so that the generator writes `begin ... end while cond` back.
     * @param {object} node - The WhileNode / UntilNode.
     * @param {object} loop - The loop block made for the node.
     * @param {object} callState - The state before the body was visited (see `_methodCallState`), with
     *     `returnValueTemps` (see `_copyOfReturnValueTemps`).
     * @returns {?object} The first block of the body before the loop, or null if it is not needed.
     */
    _beginLoopBodyCopy(node, loop, callState) {
        if (!node.isBeginModifier() || !node.statements || !this._isBlock(loop)) {
            return null;
        }
        if (loop.opcode !== 'control_repeat_until') {
            return null;
        }
        const context = this._context;
        const after = {
            methodCallIndices: context.methodCallIndices,
        };
        context.methodCallIndices = Object.assign({}, callState.methodCallIndices);
        // A line of the Ruby code stays mapped to the blocks in the loop.
        const nodeToBlockMap = context.nodeToBlockMap && new Map(context.nodeToBlockMap);
        let head;
        try {
            // The values are saved in the same variables as in the loop, or the blocks after the body get other
            // numbers than those in the loop (issue #5351).
            head = this._withReturnValueTempsKept(
                () => this._processStatement(node.statements),
                callState.returnValueTemps,
            );
        } finally {
            context.methodCallIndices = after.methodCallIndices;
            if (nodeToBlockMap) {
                context.nodeToBlockMap.clear();
                nodeToBlockMap.forEach((blockId, n) => context.nodeToBlockMap.set(n, blockId));
            }
        }
        // `wait` in a loop waits for the next frame and has no block: the loop keeps it as a marker,
        // and the body before the loop drops it, as the body of the loop does.
        head = this._isBlock(head) ? this._removeWaitBlocks(head) : null;
        if (!this._isBlock(head)) {
            return null;
        }
        head.parent = null;
        const blocks = [];
        for (let b = head; b; b = context.blocks[b.next]) {
            blocks.push(b);
        }
        if (this._getBlockType(blocks[blocks.length - 1]) === 'terminate') {
            // Nothing can follow it, and Ruby never checks the condition.
            const lineSource = this._lineSourceOf(node.predicate);
            throw new RubyToBlocksConverterError(
                node.predicate,
                this._translator(messages.beginLoopBodyNeverEnds, {
                    SOURCE: lineSource || this._getSource(node.predicate),
                }),
            );
        }
        blocks.forEach((b) => this._addCommentMarker(b, BEGIN_LOOP_BODY_MARKER));
        this._addCommentMarker(loop, BEGIN_LOOP_MARKER);
        return head;
    },

    /**
     * Put the body of `begin ... end while cond` before the blocks of the condition and the loop. The blocks of
     * the condition that are written as lines are the last lines of the body (issue #5351), so they are marked
     * as a part of it.
     * @param {object} bodyCopy - The first block of the body before the loop.
     * @param {Array} preBlocks - The blocks put before the loop by the condition.
     * @param {object} loop - The loop block.
     * @param {object} node - The WhileNode / UntilNode.
     * @returns {Array} The blocks.
     */
    _withBeginLoopBody(bodyCopy, preBlocks, loop, node) {
        // Saved here, not after the loop is returned, to know which blocks are written as lines
        const result = this._saveReturnValuesUsedTwice([bodyCopy, ...preBlocks, loop], node);
        // The blocks made just now took the line of the loop, and its comments with it
        if (this._context.nodeToBlockMap) this._context.nodeToBlockMap.set(node, loop.id);
        const conditionBlocks = result.slice(1, -1);
        const inCondition = this._blocksWrittenInCondition(conditionBlocks, loop);
        conditionBlocks
            .filter((b) => this._isBlock(b) && !inCondition.has(b))
            .forEach((head) => {
                for (let b = head; b; b = this._context.blocks[b.next]) {
                    this._addCommentMarker(b, BEGIN_LOOP_BODY_MARKER);
                }
            });
        return result;
    },

    /**
     * Add a `@ruby`: marker to the comment of a block, keeping the markers it has.
     * @param {object} block - The block.
     * @param {string} marker - The marker.
     */
    _addCommentMarker(block, marker) {
        const comment = block.comment && this._context.comments[block.comment];
        if (comment) {
            comment.text = comment.text ? `${comment.text},${marker}` : marker;
        } else {
            block.comment = this._createComment(marker, block.id);
        }
    },

    visitAndNode(node) {
        const preBlocks = [];
        const operands = [node.left, node.right].map((childNode) => {
            const result = this._processCondition(childNode);
            const s = this._splitPreBlocksAndValue(result);
            preBlocks.push(...s.preBlocks);
            return s.value;
        });

        const block = this._callConvertersHandler('onAnd', operands);
        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    visitOrNode(node) {
        const listIndexOr = this._visitListIndexOr(node);
        if (listIndexOr) return listIndexOr;

        const preBlocks = [];
        const operands = [node.left, node.right].map((childNode) => {
            const result = this._processCondition(childNode);
            const s = this._splitPreBlocksAndValue(result);
            preBlocks.push(...s.preBlocks);
            return s.value;
        });

        const block = this._callConvertersHandler('onOr', operands);
        if (preBlocks.length > 0 && block) {
            if (_.isArray(block)) {
                return [...preBlocks, ...block];
            }
            return [...preBlocks, block];
        }
        return block;
    },

    /**
     * `@a.index(x) || -1` is a value, not a condition: the `onOr` handler of `operators-math.js`
     * makes it "(item # of x in a) - 1" (issue #2125). The block made in the block editor is
     * written `(@a.index(x) || -1) + 1`.
     * @param {object} node - The OrNode.
     * @returns {?object} The block, or null when the node is another `||`.
     */
    _visitListIndexOr(node) {
        const left = node.left;
        const right = node.right;
        if (nodeTypeName(left) !== 'CallNode' || left.name !== 'index' || !left.receiver) return null;
        if (nodeTypeName(right) !== 'IntegerNode' || Number(right.value) !== -1) return null;

        const saved = this._saveContext();
        const operands = [this.visit(left), this.visit(right)];
        const block = this._callConvertersHandler('onOr', operands);
        if (!this._isBlock(block) || block.opcode === 'operator_or') {
            this._restoreContext(saved);
            return null;
        }
        return block;
    },
};

export default ControlFlowHandlers;
