import NodeTypeChecks from './node-type-checks';
import { nodeTypeName, parentIndexOf } from './node-walk';

// The mark of `not (x = "false")` made for a variable alone as a condition (issue #1611).
const VARIABLE_CONDITION_MARKER = '@ruby:variable_condition';

/**
 * The char offset of each UTF-8 byte offset of a source. Prism WASM returns UTF-8 byte offsets, but
 * JavaScript strings use UTF-16 char indices.
 * @param {string} source - The source.
 * @returns {Int32Array} The char offsets, with that of the end of the source last.
 */
const byteToCharMapOf = (source) => {
    if (!source) return new Int32Array(1);
    const sourceBytes = new TextEncoder().encode(source);
    const byteToChar = new Int32Array(sourceBytes.length + 1);
    let ci = 0;
    let bi = 0;
    while (ci < source.length) {
        const cp = source.codePointAt(ci);
        const charLen = cp > 0xffff ? 2 : 1; // surrogate pair in UTF-16
        const byteLen = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
        for (let b = 0; b < byteLen; b++) {
            byteToChar[bi + b] = ci;
        }
        bi += byteLen;
        ci += charLen;
    }
    byteToChar[bi] = ci; // end sentinel
    return byteToChar;
};

const charOffsetIn = (byteToChar, source, byteOffset) => {
    if (byteOffset < 0) return 0;
    if (byteOffset >= byteToChar.length) return source ? source.length : 0;
    return byteToChar[byteOffset];
};

/**
 * Node and block judgment utilities for RubyToBlocksConverter.
 * @mixes RubyToBlocksConverter
 */
const NodeUtils = {
    ...NodeTypeChecks,

    _checkNumChildren(node, length) {
        // Prism node children are named properties, not an array.
    },

    /**
     * A variable alone as a condition (e.g. `while` x, `if a < 3 && x`): `not (x = "false")`.
     * The blocks have no block that tells whether a value is true, and putting the variable in the
     * condition as it is makes 0 and "" false, while only nil and false are false in Ruby. Compared
     * with the text "false", only false (and the text "false") is equal to it, and 0 is not.
     * The `not` block is marked `@ruby`:variable_condition so that the generator writes the variable
     * alone. The mark is on the block itself, not on the `if` / loop (issue #1611): it was on the
     * loop and made the whole condition the variable (`while a < 3 && x` came back as `while x`).
     * @param {object} varBlock - The data_variable block.
     * @returns {object} The `not` block.
     */
    _wrapVariableAsBooleanCondition(varBlock) {
        const previousNode = this._context.currentNode;
        this._context.currentNode = null;

        const eqBlock = this._createBlock('operator_equals', 'value_boolean');
        this._addInput(eqBlock, 'OPERAND1', varBlock, this._createTextBlock(''));
        this._addTextInput(eqBlock, 'OPERAND2', 'false', '50');

        const notBlock = this._createBlock('operator_not', 'value_boolean');
        this._addInput(notBlock, 'OPERAND', eqBlock);
        notBlock.comment = this._createComment(VARIABLE_CONDITION_MARKER, notBlock.id);

        this._context.currentNode = previousNode;
        return notBlock;
    },

    /**
     * Infer the data type of a value (literal or block).
     * Returns null if the type cannot be determined statically.
     * @param {*} value - A literal value or block object
     * @returns {'string'|'number'|'boolean'|null} The inferred data type, or null if unknown
     */
    _inferDataType(value) {
        if (this._isString(value)) return 'string';
        if (this._isNumber(value)) return 'number';
        if (this._isTrue(value) || this._isFalse(value)) return 'boolean';
        if (this._isSymbol(value)) return 'symbol';
        // === Smalruby: Start of regex type inference ===
        if (this._isRegexp(value)) return 'regexp';
        // === Smalruby: End of regex type inference ===
        if (this._isBlock(value)) return this._getBlockDataType(value);
        return null;
    },

    /**
     * Determine the data type ('string', 'number', 'boolean') of a block's return value.
     * Returns null if the type cannot be determined statically.
     * @param {object} block - The block object
     * @returns {'string'|'number'|'boolean'|null} The data type of the block's return value, or null if unknown
     */
    _getBlockDataType(block) {
        if (!this._isBlock(block)) return null;

        const comment = block.comment ? this._context.comments[block.comment] : null;
        const commentText = comment ? comment.text : '';

        if (commentText === '@ruby:method:to_s') return 'string';
        if (commentText === '@ruby:method:to_i') return 'number';

        const STRING_OPCODES = ['operator_join', 'operator_letter_of'];
        const NUMBER_OPCODES = [
            'operator_add',
            'operator_subtract',
            'operator_multiply',
            'operator_divide',
            'operator_mod',
            'operator_round',
            'operator_mathop',
            'operator_random',
            'operator_length',
        ];
        const BOOLEAN_OPCODES = [
            'operator_and',
            'operator_or',
            'operator_not',
            'operator_equals',
            'operator_gt',
            'operator_lt',
            'operator_contains',
        ];

        if (STRING_OPCODES.includes(block.opcode)) return 'string';
        if (NUMBER_OPCODES.includes(block.opcode)) return 'number';
        if (BOOLEAN_OPCODES.includes(block.opcode)) return 'boolean';

        return null;
    },

    getRubyExpression(block) {
        return this._getRubyExpression(block);
    },

    _getRubyExpression(block) {
        if (this._isRubyExpression(block)) {
            const textBlock = this._context.blocks[block.inputs.EXPRESSION.block];
            return textBlock.fields.TEXT.value;
        }
        return null;
    },

    _getRubyStatement(block) {
        if (this._isRubyStatement(block)) {
            const textBlock = this._context.blocks[block.inputs.STATEMENT.block];
            return textBlock.fields.TEXT.value;
        }
        return null;
    },

    _matchRubyExpression(block, regexp) {
        if (!this._isBlock(block) || block.opcode !== 'ruby_expression') {
            return false;
        }
        const textBlock = this._context.blocks[block.inputs.EXPRESSION.block];
        return regexp.test(textBlock.fields.TEXT.value);
    },

    _equalRubyExpression(block, expression) {
        if (!this._isBlock(block) || block.opcode !== 'ruby_expression') {
            return false;
        }
        const textBlock = this._context.blocks[block.inputs.EXPRESSION.block];
        return expression.toString() === textBlock.fields.TEXT.value;
    },

    /**
     * Build a byte-offset → char-offset mapping for the current source code (`byteToCharMapOf`).
     * This mapping must be built once after setting sourceCode.
     */
    _buildByteToCharMap() {
        this._context.byteToChar = byteToCharMapOf(this._context.sourceCode);
    },

    /**
     * Convert a byte offset from Prism to a char offset for JavaScript strings.
     * Lazily builds the mapping if not yet constructed.
     * @param {number} byteOffset - UTF-8 byte offset from Prism
     * @returns {number} UTF-16 char offset for JavaScript
     */
    _byteOffsetToCharOffset(byteOffset) {
        if (!this._context.byteToChar) {
            this._buildByteToCharMap();
        }
        return charOffsetIn(this._context.byteToChar, this._context.sourceCode, byteOffset);
    },

    /**
     * The module read from another sprite (`_importModuleFromOtherSprites`) whose code a node is in.
     * The location of the node is a place of that code, not of the code being converted (issue #5107).
     * @param {?object} node - The node.
     * @returns {?object} The entry of `importedModules`, or null for a node of this code.
     */
    _importedModuleOf(node) {
        const modules = this._context.importedModules;
        if (!node || !modules || modules.length === 0) return null;
        return modules.find(({ root, parentOfNode }) => node === root || parentOfNode.has(node)) || null;
    },

    /**
     * The code that a node is in, and the places in it of the first character of the node and of the
     * end of another node.
     * @param {object} node - The node.
     * @param {object} [lastNode] - The node of the end, in the same code. The node itself by default.
     * @returns {{code: string, start: number, end: number}} The code and the char offsets.
     */
    _sourceRangeOf(node, lastNode = node) {
        const imported = this._importedModuleOf(node);
        const code = imported ? imported.code : this._context.sourceCode;
        const offsetOf = (byteOffset) =>
            imported ? charOffsetIn(imported.byteToChar, code, byteOffset) : this._byteOffsetToCharOffset(byteOffset);
        return {
            code,
            start: offsetOf(node.location.startOffset),
            end: offsetOf(lastNode.location.startOffset + lastNode.location.length),
        };
    },

    /**
     * The source from the start of a node to the end of another node.
     * @param {object} node - The first node.
     * @param {object} [lastNode] - The last node. The node itself by default.
     * @returns {string} The source.
     */
    _sourceBetween(node, lastNode = node) {
        const { code, start, end } = this._sourceRangeOf(node, lastNode);
        return code.slice(start, end);
    },

    _getSource(node) {
        if (!node || !node.location) {
            return '';
        }
        return this._sourceBetween(node);
    },

    /**
     * The parent of each node of the tree being converted (`parentIndexOf`). The parse stage makes it
     * once; it is made here when a caller set the root without the parse stage.
     * @returns {?Map<object, object>} The parent of each node, or null when there is no tree.
     */
    _parentIndex() {
        const root = this._context.rootNode;
        if (!root) return null;
        if (!this._context.parentOfNode) this._context.parentOfNode = parentIndexOf(root);
        return this._context.parentOfNode;
    },

    /**
     * The statement that holds the node, to name in an error about the node.
     * An expression that is not converted becomes a `ruby_*` block, and a call that takes it as its
     * receiver (`wait(1).to_s`) stays a block: the error then named only the inner expression, while a
     * call that does not take it (`say(foo.bar)`) became a `ruby_*` block itself and was named as the
     * whole statement. Naming the statement gives the same error either way (issue #1704).
     * A statement is a child of a `StatementsNode`, an `elsif` (an `IfNode` after an `if`) or a `when`
     * / `in` of a `case`, so an error in the condition of `elsif` / `when` stays on its line.
     * The statements inside parentheses (`(move(10); a)`) are parts of an expression, not statements.
     * It goes up from the node by the index of the parents (`_parentIndex`), not down again from the
     * root, so an error costs the depth of the node and not a walk of the tree (issue #2094). The
     * index is made by `childNodes()`, so the children in arrays (the `when`s of a `case`, the
     * exceptions of a `rescue`, ...) have their parents too.
     * @param {object} node - The node of the expression.
     * @returns {object} The statement node that holds it, or the node itself when there is none.
     */
    _statementNodeOf(node) {
        const imported = this._importedModuleOf(node);
        const root = imported ? imported.root : this._context.rootNode;
        const parents = imported ? imported.parentOfNode : this._parentIndex();
        if (!root || !parents || !node || !node.location) {
            return node;
        }
        // The nodes from the root down to the node, by going up the parents
        const path = [node];
        for (let parent = parents.get(node); parent; parent = parents.get(parent)) {
            path.push(parent);
        }
        if (path[path.length - 1] !== root) {
            return node;
        }
        path.reverse();
        let statement = null;
        let parentType = null;
        for (let i = 0; i + 1 < path.length; i++) {
            const current = path[i];
            const next = path[i + 1];
            const type = nodeTypeName(current);
            const nextType = nodeTypeName(next);
            if (
                (type === 'StatementsNode' && parentType !== 'ParenthesesNode') ||
                (type === 'IfNode' && nextType === 'IfNode' && next === current.subsequent) ||
                nextType === 'WhenNode' ||
                nextType === 'InNode'
            ) {
                statement = next;
            }
            parentType = type;
        }
        return statement || node;
    },

    /**
     * The node whose source an error about the node quotes: the statement that holds it when the
     * statement is on one line, or the node itself. Quoting the first line of a statement that goes on
     * over more lines (`say(`, `if a == 1`) would lose the expression that failed (issue #1704).
     * @param {object} node - The node of the expression.
     * @returns {object} The node to quote.
     */
    _sourceNodeForError(node) {
        const statement = this._statementNodeOf(node);
        if (statement !== node && this._getSource(statement).includes('\n')) {
            return node;
        }
        return statement;
    },

    /**
     * The line of the source that holds the start of the node, without the spaces around it.
     * @param {object} node - The node.
     * @returns {string} The line.
     */
    _lineSourceOf(node) {
        if (!this._context.sourceCode || !node || !node.location) {
            return '';
        }
        const { code: source, start } = this._sourceRangeOf(node);
        const lineStart = source.lastIndexOf('\n', start - 1) + 1;
        const newline = source.indexOf('\n', start);
        return source.slice(lineStart, newline < 0 ? source.length : newline).trim();
    },

    _truncateSource(src, maxLength = 40) {
        if (!src) return src;
        const newlineIndex = src.indexOf('\n');
        if (newlineIndex >= 0) {
            src = `${src.slice(0, newlineIndex)}...`;
        }
        if (src.length > maxLength) {
            src = `${src.slice(0, maxLength)}...`;
        }
        return src;
    },

    /**
     * The UTF-8 byte offsets of the new lines of the source, made once per source.
     * Prism gives UTF-8 byte offsets; walking the source for each offset made the line lookup
     * grow with the square of the length of the code (it is called for every visited node).
     * @returns {Int32Array} The byte offsets of the `\n`s, in order.
     */
    _newlineByteOffsets() {
        const source = this._context.sourceCode;
        if (this._context.newlineBytesSource === source && this._context.newlineBytes) {
            return this._context.newlineBytes;
        }
        const offsets = [];
        let bytes = 0;
        for (let i = 0; i < source.length; i++) {
            const cp = source.codePointAt(i);
            if (cp === 0x0a) {
                offsets.push(bytes);
            }
            if (cp < 0x80) {
                bytes += 1;
            } else if (cp < 0x800) {
                bytes += 2;
            } else if (cp < 0x10000) {
                bytes += 3;
            } else {
                bytes += 4;
                i++; // surrogate pair: skip extra char in JS
            }
        }
        this._context.newlineBytes = Int32Array.from(offsets);
        this._context.newlineBytesSource = source;
        return this._context.newlineBytes;
    },

    /**
     * The line (1-based) of a UTF-8 byte offset of the source: 1 + the new lines before it.
     * @param {number} byteOffset - The byte offset from prism.
     * @returns {number} The line.
     */
    _getLineForOffset(byteOffset) {
        if (typeof byteOffset !== 'number' || !this._context.sourceCode) {
            return 1;
        }
        const newlines = this._newlineByteOffsets();
        // The number of new lines at a byte offset below `byteOffset` (binary search).
        let low = 0;
        let high = newlines.length;
        while (low < high) {
            const mid = (low + high) >>> 1;
            if (newlines[mid] < byteOffset) {
                low = mid + 1;
            } else {
                high = mid;
            }
        }
        return low + 1;
    },

    // The lines are those of the code being converted: a node of a module read from another sprite has
    // none (null), so its lines are not taken for the lines of this code (the comments, the line maps).
    _getNodeStartLine(node) {
        // The location of prism has the byte offsets (`startOffset` / `length`). The `startLine()` of
        // the location of prism 2.x is a method, so the line is computed from the offset here.
        if (!node || !node.location || this._importedModuleOf(node)) return null;
        if (typeof node.location.startOffset === 'number') {
            return this._getLineForOffset(node.location.startOffset);
        }
        return null;
    },

    _getNodeEndLine(node) {
        if (!node || !node.location || this._importedModuleOf(node)) return null;
        if (typeof node.location.startOffset === 'number' && typeof node.location.length === 'number') {
            return this._getLineForOffset(node.location.startOffset + node.location.length);
        }
        return null;
    },

    /**
     * The first and the last line of a node in the code that it is in: this code, or the code of the
     * module read from another sprite.
     * @param {object} node - The node.
     * @returns {{startLine: ?number, endLine: ?number}} The lines, or null for a node without a place.
     */
    _linesInOwnCode(node) {
        const linesOf = () => {
            const startLine = this._getNodeStartLine(node);
            return { startLine, endLine: this._getNodeEndLine(node) || startLine };
        };
        const imported = this._importedModuleOf(node);
        return imported ? this._withImportedCode(imported, linesOf) : linesOf();
    },

    /**
     * Run a function with a module read from another sprite as the code being converted: the lines and
     * the parents are those of the module, and the nodes of the other codes have no line. The blocks and
     * the comments are the same ones.
     * @param {object} imported - The entry of `importedModules`.
     * @param {Function} callback - The function.
     * @returns {*} What the function returns.
     */
    _withImportedCode(imported, callback) {
        const context = this._context;
        const { sourceCode, byteToChar, rootNode, lineToNodeMap, containerNodeRanges, importedModules } = context;
        const { newlineBytes, newlineBytesSource } = context;
        const parentOfNode = this._parentIndex();
        const thisCode = { code: sourceCode, byteToChar, root: rootNode, parentOfNode: parentOfNode || new Map() };
        Object.assign(context, {
            sourceCode: imported.code,
            byteToChar: imported.byteToChar,
            newlineBytes: imported.newlineBytes,
            newlineBytesSource: imported.code,
            rootNode: imported.root,
            parentOfNode: imported.parentOfNode,
            lineToNodeMap: imported.lineToNodeMap,
            containerNodeRanges: imported.containerNodeRanges,
            importedModules: [thisCode, ...importedModules.filter((entry) => entry !== imported)],
        });
        try {
            return callback();
        } finally {
            imported.newlineBytes = context.newlineBytes;
            Object.assign(context, {
                sourceCode,
                byteToChar,
                newlineBytes,
                newlineBytesSource,
                rootNode,
                parentOfNode,
                lineToNodeMap,
                containerNodeRanges,
                importedModules,
            });
        }
    },

    _getLoc(node) {
        // A module read from another sprite is not in this code: its place is the `include`
        const imported = this._importedModuleOf(node);
        if (imported) return this._getLoc(imported.includeNode);
        if (!node || !node.location) {
            return { line: 1, column: 0 };
        }
        // Prism's JS binding location has startOffset/length (byte offsets). Compute line/column from
        // startOffset and the stored source code (column in characters, not the bytes of `startColumn()`).
        const byteOffset = node.location.startOffset;
        if (typeof byteOffset !== 'number' || !this._context.sourceCode) {
            return { line: 1, column: 0 };
        }
        // Convert byte offset to char offset before walking the string
        const charOffset = this._byteOffsetToCharOffset(byteOffset);
        const source = this._context.sourceCode;
        let line = 1;
        let column = 0;
        for (let i = 0; i < charOffset && i < source.length; i++) {
            if (source[i] === '\n') {
                line++;
                column = 0;
            } else {
                column++;
            }
        }
        return { line, column };
    },

    _toErrorAnnotation(row, column, message, source) {
        if (typeof row === 'undefined' || row === null) {
            row = 0;
        } else {
            row -= 1;
        }
        if (typeof column === 'undefined' || column === null) {
            column = 0;
        }
        return {
            row: row,
            column: column,
            type: 'error',
            text: message,
            source: this._truncateSource(source),
        };
    },
};

export { byteToCharMapOf, NodeUtils as default };
