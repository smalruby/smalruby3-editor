// === Smalruby: This file is Smalruby-specific (literal-handling AST visitors for expressions) ===
import { nodeTypeName } from '../node-walk';
import Primitive from '../primitive';

/**
 * Literal expression AST handlers for RubyToBlocksConverter.
 * @mixes RubyToBlocksConverter
 */
const ExpressionsLiterals = {
    visitSelfNode(node) {
        return new Primitive('self', 'self', node);
    },

    visitSymbolNode(node) {
        return new Primitive('sym', node.unescaped.value, node);
    },

    visitStringNode(node) {
        return new Primitive('str', node.unescaped.value, node);
    },

    /**
     * A string with `#{...}` (`"#{x}:#{y}"`) is "join" blocks nested to the right: join(x, join(":", y)).
     * Each join of the chain is marked `@ruby:interpolation`, so the generator writes the interpolation
     * back instead of `x + (":" + y)` (which is not the same Ruby when x is a number). One value alone
     * (`"#{x}"`) is join(x, ""). A part of `#{...}` must be one value: two statements (`#{a; b}`) or a
     * command are the wrong instruction of the statement (P17).
     * @param {object} node - The InterpolatedStringNode.
     * @returns {object|Primitive} The outer join block, or a string when no part is `#{...}`.
     */
    visitInterpolatedStringNode(node) {
        const parts = [];
        const pushText = (value) => {
            const last = parts[parts.length - 1];
            if (last && typeof last.text === 'string') {
                last.text += value;
            } else {
                parts.push({ text: value });
            }
        };
        node.parts.forEach((part) => {
            const type = nodeTypeName(part);
            if (type === 'StringNode') {
                pushText(part.unescaped.value);
                return;
            }
            let value;
            if (type === 'EmbeddedStatementsNode') {
                const statements = part.statements ? part.statements.body : [];
                if (statements.length === 0) return;
                if (statements.length !== 1) throw this._wrongInstructionError(node);
                value = this.visit(statements[0]);
            } else if (type === 'EmbeddedVariableNode') {
                value = this.visit(part.variable);
            } else {
                throw this._wrongInstructionError(node);
            }
            if (Array.isArray(value) || !this._isNumberOrStringOrBlock(value)) {
                throw this._wrongInstructionError(node);
            }
            // A number is a part of the text: `"#{1}"` is the string "1", and `"#{1.0}"` is "1.0" as Ruby makes it.
            if (this._isNumber(value)) {
                const number = this._isPrimitive(value) ? value.value : value;
                const isWholeFloat = this._isPrimitive(value) && value.type === 'float' && Number.isInteger(number);
                pushText(isWholeFloat ? `${number}.0` : String(number));
                return;
            }
            parts.push({ value });
        });
        if (parts.every((part) => typeof part.text === 'string')) {
            return new Primitive('str', parts.length > 0 ? parts[0].text : '', node);
        }
        const valueOf = (part) =>
            typeof part.text === 'string' ? new Primitive('str', part.text, node) : part.value;
        // The last part goes alone into STRING2 of the last join: "a#{x}" is join("a", x), not join("a", join(x, "")).
        // One value alone is join(x, "").
        if (parts.length === 1) parts.push({ text: '' });
        const makeChain = (index) => {
            if (index === parts.length - 1) return valueOf(parts[index]);
            const block = this._createBlock('operator_join', 'value');
            block.node = node;
            this._addTextInput(block, 'STRING1', valueOf(parts[index]), '');
            this._addTextInput(block, 'STRING2', makeChain(index + 1), '');
            block.comment = this._createComment('@ruby:interpolation', block.id);
            return block;
        };
        return makeChain(0);
    },

    visitIntegerNode(node) {
        return new Primitive('int', node.value, node);
    },

    visitFloatNode(node) {
        return new Primitive('float', node.value, node);
    },

    // === Smalruby: Start of regex literal support ===
    visitRegularExpressionNode(node) {
        const pattern = node.unescaped.value;
        const closingSource = this._getSource({ location: node.closingLoc });
        const flags = closingSource.length > 1 ? closingSource.slice(1) : '';
        return new Primitive('regexp', `/${pattern}/${flags}`, node);
    },
    // === Smalruby: End of regex literal support ===

    visitTrueNode(node) {
        const index = (this._context.literalCallIndices.true || 0) + 1;
        this._context.store.setLiteralCallIndex('true', index);

        const block = this._createBlock('operator_equals', 'value_boolean');
        block.node = node;
        this._addTextInput(block, 'OPERAND1', '1', '1');
        this._addTextInput(block, 'OPERAND2', '1', '1');
        block.comment = this._createComment(`@ruby:literal:true:${index}`, block.id);
        return block;
    },

    visitFalseNode(node) {
        const index = (this._context.literalCallIndices.false || 0) + 1;
        this._context.store.setLiteralCallIndex('false', index);

        const block = this._createBlock('operator_lt', 'value_boolean');
        block.node = node;
        this._addTextInput(block, 'OPERAND1', '0', '0');
        this._addTextInput(block, 'OPERAND2', '0', '0');
        block.comment = this._createComment(`@ruby:literal:false:${index}`, block.id);
        return block;
    },

    visitArrayNode(node) {
        const preBlocks = [];
        const elements = node.elements.map((childNode) => this._visitElement(childNode, preBlocks));
        return this._literalAfter(preBlocks, new Primitive('array', elements, node));
    },

    visitHashNode(node) {
        return this._visitHashElements(node);
    },

    visitKeywordHashNode(node) {
        // Prism KeywordHashNode is used for keyword arguments without braces, e.g. foo(secs: 5)
        // Elements are AssocNode with SymbolNode keys
        return this._visitHashElements(node);
    },

    /**
     * The hash of a HashNode or a KeywordHashNode. The pairs of another hash (`{**a}`, an AssocSplatNode)
     * have no blocks: they are the error of a wrong instruction, not dropped.
     * @param {object} node - The node.
     * @returns {Primitive|Array} The hash, after the blocks put before it (see `_literalAfter`).
     */
    _visitHashElements(node) {
        const preBlocks = [];
        const elements = new Map();
        node.elements.forEach((element) => {
            // Not constructor.name, which the production build changes
            if (nodeTypeName(element) !== 'AssocNode') throw this._wrongInstructionError(element);
            elements.set(this.visit(element.key), this._visitElement(element.value, preBlocks));
        });
        return this._literalAfter(preBlocks, new Primitive('hash', elements, node));
    },

    /**
     * Visit an element of an array or a value of a hash as a value. The blocks that call the methods in it
     * (`[foo(1)]`) go before the literal (issue #5275).
     * @param {object} node - The node of the element.
     * @param {Array} preBlocks - The blocks put before the literal; those of the element are added.
     * @returns {*} The value of the element. When a value is written before it (`[(a; b)]`), or it is an array
     *     that a method returns (`["1:2".split(":")]`), what the visit returned as it is: an array is no
     *     element of a list, so it is an error, as `[[1]]` is.
     */
    _visitElement(node, preBlocks) {
        const result = this._visitAsValue(node);
        const split = this._splitPreBlocksAndValue(result);
        if (this._hasLostPreBlock(split.preBlocks) || this._isArrayReturnValue(split.value)) return result;
        preBlocks.push(...split.preBlocks);
        return split.value;
    },

    /**
     * An array or a hash after the blocks that must run before it, as the visit of a call returns them.
     * @param {Array} preBlocks - The blocks.
     * @param {Primitive} literal - The array or the hash.
     * @returns {Primitive|Array} The literal alone when there is no block.
     */
    _literalAfter(preBlocks, literal) {
        return preBlocks.length > 0 ? [...preBlocks, literal] : literal;
    },

    visitNilNode(node) {
        return new Primitive('nil', null, node);
    },

    visitParenthesesNode(node) {
        // Parenthesized expression e.g. (1), (x + 1), (a; b; c)
        // Delegate to the inner StatementsNode so chaining/sequencing is handled correctly
        if (node.body) {
            return this._visitStatementsInExpression(node, node.body);
        }
        return new Primitive('nil', null, node);
    },

    visitAssocNode(node) {
        return [this.visit(node.key), this.visit(node.value)];
    },

    visitRangeNode(node) {
        const visitedLeft = this.visit(node.left);
        const visitedRight = this.visit(node.right);
        // A range without an end (`1..`) or with a string with `#{...}` stopped the conversion with
        // a JavaScript error (issue #1885).
        if (this._isMissingOperand(node.left, visitedLeft) || this._isMissingOperand(node.right, visitedRight)) {
            throw this._wrongInstructionError(node);
        }
        const left = this._rangeEndValue(node.left, visitedLeft);
        const right = this._rangeEndValue(node.right, visitedRight);
        const opcode = node.isExcludeEnd() ? 'ruby_exclude_range' : 'ruby_range';
        const block = this._createBlock(opcode, 'value_boolean');
        block.node = node;
        // The ends go in the number inputs of "pick random": an end that is not a number or a value
        // (`self..2`, `1..:a`, `(@a = 1)..2`) was put there as something else (issue #1906). `rand`
        // does not take such a range; the range is left and told as a wrong instruction at the end,
        // after a `when` has told its own line (`when 1..` with the next line as the end).
        if (!this._isRangeEnd(left) || !this._isRangeEnd(right)) {
            this._context.rangesWithWrongEnd.add(block.id);
        }
        this._addNumberInput(block, 'FROM', 'math_number', left, 1);
        this._addNumberInput(block, 'TO', 'math_number', right, 10);
        return block;
    },

    /**
     * The value of an end of a range. An end in parentheses (`1..(@a + 1)`, `1..((2))`) comes as the
     * statements in them; the one statement is the value. Put in the input as the statements, the end
     * came back as the default value of the input (issue #1906).
     * @param {object} node - The node of the end.
     * @param {*} value - What visiting the node returned.
     * @returns {*} The value of the end.
     */
    _rangeEndValue(node, value) {
        const statements = nodeTypeName(node) === 'ParenthesesNode' && node.body ? node.body.body : null;
        if (statements && statements.length === 1 && Array.isArray(value) && value.length === 1) {
            return this._rangeEndValue(statements[0], value[0]);
        }
        return value;
    },

    /**
     * Whether the value of an end of a range can go in a number input: a number or a value block.
     * `true` / `false` are left out: they come as the block `1 == 1` / `0 == 1` marked as a literal,
     * which is a value block.
     * @param {*} value - The value of the end.
     * @returns {boolean} Whether the end is a number or a value block.
     */
    _isRangeEnd(value) {
        return !this._isTrue(value) && !this._isFalse(value) && this._isNumberOrBlock(value);
    },

    visitConstantReadNode(node) {
        const value = {
            scope: null,
            name: node.name,
        };
        return new Primitive('const', value, node);
    },

    visitConstantPathNode(node) {
        const value = {
            scope: this.visit(node.parent),
            name: node.name,
        };
        return new Primitive('const', value, node);
    },
};

export default ExpressionsLiterals;
