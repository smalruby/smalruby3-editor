// SPDX-License-Identifier: MIT
// ja-notation: read the Ruby syntax tree of prism into a JaAST (d of
// docs/ruby-editor/converter-roadmap.md, 2 章). See ../LICENSE.
//
// The JaAST it makes is the one `parse` makes from the Japanese of the same
// program, so the Ruby the library builds from it (`buildRuby`) is the Ruby
// read here: the counting loop of `buildRuby` (`i = 1`, `while i <= 10`, ...,
// `i += 1`) is read back as `For`, the quotient `(a / b).to_i` as `÷`.
//
// What the names and calls of a Ruby system are in the Japanese is given by
// the caller (`options`, see `readRuby`). Ruby that has no Japanese form is
// kept as `RubyCode` (the Ruby as written), and the calls the Japanese does
// not have are told as errors (`unknown-command`), with the numbers written
// in a Ruby notation (`bad-number`) and the post-test loop (`post-test-loop`).
// The lines of the JaAST are the lines of the Ruby. The settings are read from
// the comments at the top (./settings.js), and what they change is changed
// back on the tree: with indexes from 1, `@A[i - 1]` is read as `A[i]`.
import { jaParameterName } from './parameter-name.js';
import { callOf, childrenOf, field, hasFlag, SourceIndex, statementsOf, typeOf, unwrap } from './prism-reader.js';
import { each, run } from './run.js';
import { indexToJa, readSettings } from './settings.js';

/** The binary operators of Ruby that are the same in the Japanese. */
const BINARY_OPERATORS = new Set(['+', '-', '*', '/', '%', '==', '!=', '<', '<=', '>', '>=']);

/** The operators of an assignment that changes the value (`i += 1`). */
const OP_ASSIGN_OPERATORS = new Set(['+', '-', '*', '/', '%']);

/** The kinds of node that give a value to a variable. */
const VARIABLE_WRITES = {
    InstanceVariableWriteNode: 'instance',
    LocalVariableWriteNode: 'local',
    ConstantWriteNode: 'constant',
};

/** The kinds of node that change a variable (to tell a counting loop). */
const WRITE_TYPES = new Set([
    'InstanceVariableWriteNode',
    'InstanceVariableOperatorWriteNode',
    'InstanceVariableOrWriteNode',
    'InstanceVariableAndWriteNode',
    'InstanceVariableTargetNode',
]);

/** The statements that hold a body (they take the comments of their own lines). */
const BLOCK_TYPES = new Set(['If', 'While', 'For', 'FunctionDef']);

/**
 * The nodes of a variable of the stage (`$a`, a variable or a list of the
 * stage in Smalruby). The Japanese mode is written for a program that runs
 * alone, as on a terminal, and has no stage: it does not write them (Issue #1706).
 */
const STAGE_VARIABLE_TYPES = new Set([
    'GlobalVariableReadNode',
    'GlobalVariableWriteNode',
    'GlobalVariableOperatorWriteNode',
    'GlobalVariableOrWriteNode',
    'GlobalVariableAndWriteNode',
    'GlobalVariableTargetNode',
]);

/** The keywords that jump in a loop: the Japanese has no such statement. */
const JUMPS = { BreakNode: 'break', NextNode: 'next', RedoNode: 'redo', RetryNode: 'retry' };

/** The most zeros `zeroRowOf` writes: a line of more is too long to read. */
const ZERO_ROW_MAX = 1000;

/**
 * The number of columns of a table made with `A = [Array.new(n, 0)]`: one row of `n` zeros.
 * @param {object} node - The ArrayNode.
 * @returns {?object} The node of the number of columns, or null when it is not such an array.
 */
const tableColumnsOf = (node) => {
    const elements = field(node, 'elements');
    const call = elements.length === 1 ? callOf(elements[0]) : null;
    if (!call || call.name !== 'new' || call.block || !call.args || call.args.length !== 2) return null;
    if (typeOf(call.receiver) !== 'ConstantReadNode' || field(call.receiver, 'name') !== 'Array') return null;
    const [columns, value] = call.args;
    return typeOf(value) === 'IntegerNode' && Number(field(value, 'value')) === 0 ? columns : null;
};

/**
 * The number of zeros of the row of a table made with `A = [Array.new(12, 0)]`, the Ruby the
 * blocks write for a table of many columns. The Japanese writes the zeros (`A = [[0, 0, ...]]`),
 * so a wide table comes back as it was written.
 * @param {object} columns - The node of the number of columns (`tableColumnsOf`).
 * @returns {number} The number of zeros, or 0 when the Japanese cannot write them.
 */
const zeroRowOf = (columns) => {
    const count = typeOf(columns) === 'IntegerNode' ? Number(field(columns, 'value')) : 0;
    return count >= 1 && count <= ZERO_ROW_MAX ? count : 0;
};

/** Reads one program. */
class RubyReader {
    /**
     * @param {object} result - The result of the prism parse (`value`, `comments`, `errors`).
     * @param {string} source - The Ruby source.
     * @param {object} options - See `readRuby`.
     */
    constructor(result, source, options) {
        this.index = new SourceIndex(source);
        this.options = options;
        // The Ruby names of the parameters of the function being read (null outside one).
        this.params = null;
        this.calls = options.calls || {};
        this.keywordCalls = options.keywordCalls || {};
        this.blockCalls = options.blockCalls || {};
        // The statement being read: a table may read a call as an assignment only when the
        // call is the statement itself.
        this.statementNode = null;
        // The loop a method is called on (`loop.redraw do`): the method is told, not the loop.
        this.loopReceiver = null;
        this.passthrough = options.passthrough || new Set();
        this.errors = [];
        // Where each error is (character index), to tell whether a RubyCode has one in it.
        this.errorStarts = [];
        // The errors told already (code and place), so a node read twice is told once.
        this.told = new Set();
        // Ruby prism could not read has nodes of its recovery: only its first error is told.
        this.hasSyntaxErrors = (result.errors || []).length > 0;
        this.rawDepth = 0;
        this.functions = new Set();
        // The loops of `n.times`, which have no counter in Ruby: they are given one
        // when the whole program is read (`nameCounters`).
        this.counterLoops = new Set();
        this.collectFunctions(result.value);
        this.readComments(result.comments || []);
        this.settings = this.readSettings(result);
    }

    /**
     * The settings the comments at the top of the Ruby say (before its first
     * statement), so the Japanese is written by them (./settings.js).
     * @param {object} result - The result of the prism parse.
     * @returns {object} The settings.
     */
    readSettings(result) {
        const first = statementsOf(field(result.value, 'statements'))[0];
        const before = first ? this.lineOf(first) : Infinity;
        return readSettings(this.ownComments.filter((entry) => entry.line < before).map((entry) => entry.text));
    }

    /**
     * Note the names of the methods the program defines (anywhere).
     * @param {object} root - The root node.
     */
    collectFunctions(root) {
        const stack = [root];
        while (stack.length > 0) {
            const node = stack.pop();
            if (typeOf(node) === 'DefNode' && field(node, 'receiver') === null)
                this.functions.add(field(node, 'name'));
            stack.push(...childrenOf(node));
        }
    }

    /**
     * Sort the comments into the comments alone on their line and the ones at
     * the end of a line of code.
     * @param {Array<object>} comments - The comments of prism.
     */
    readComments(comments) {
        this.ownComments = [];
        this.lineComments = new Map();
        comments.forEach((comment) => {
            const { start, end } = this.index.span(comment.location);
            const { line, column } = this.index.place(start);
            const text = this.index.source.substring(start, end).replace(/\s+$/, '');
            const entry = { line, start, text, used: false };
            if (this.index.lineText(line).substring(0, column).trim() === '') this.ownComments.push(entry);
            else this.lineComments.set(line, entry);
        });
    }

    /**
     * Take the comments at the end of the lines (joined), or undefined.
     * @param {number} from - The first line.
     * @param {number} [to] - The last line.
     * @returns {?string} The comments (null when there are none).
     */
    takeComments(from, to = from) {
        const texts = [];
        for (let line = from; line <= to; line++) {
            const entry = this.lineComments.get(line);
            if (entry && !entry.used) {
                entry.used = true;
                texts.push(entry.text);
            }
        }
        return texts.length > 0 ? texts.join(' ') : null;
    }

    /**
     * Mark the comments inside a span as written (they are in a `RubyCode`).
     * @param {number} start - The start (character index).
     * @param {number} end - The end.
     */
    useCommentsIn(start, end) {
        const inside = (entry) => entry.start >= start && entry.start < end;
        this.ownComments.forEach((entry) => {
            if (inside(entry)) entry.used = true;
        });
        this.lineComments.forEach((entry) => {
            if (inside(entry)) entry.used = true;
        });
    }

    /**
     * The span of a node (character indexes).
     * @param {object} node - The node.
     * @returns {{start: number, end: number}} The span.
     */
    span(node) {
        return this.index.span(field(node, 'location'));
    }

    /**
     * The first line of a node (or of a location).
     * @param {object} node - The node or location.
     * @returns {number} The line.
     */
    lineOf(node) {
        const loc = typeof node.startOffset === 'number' ? node : field(node, 'location');
        return this.index.place(this.index.charAt(loc.startOffset)).line;
    }

    /**
     * The last line of a node.
     * @param {object} node - The node.
     * @returns {number} The line.
     */
    endLineOf(node) {
        const { start, end } = this.span(node);
        return this.index.place(Math.max(start, end - 1)).line;
    }

    /**
     * The text of a node.
     * @param {object} node - The node.
     * @returns {string} The Ruby.
     */
    text(node) {
        return this.index.text(field(node, 'location'));
    }

    /**
     * Note an error at a node or a location.
     * @param {string} code - `unknown-command`, `bad-number`, `post-test-loop`, `no-ja-form`,
     *   `stage-variable`, `table-columns`, `bad-arguments` or `ruby-syntax`.
     * @param {string} message - The message.
     * @param {object} at - The node or location.
     * @param {object} [detail] - More (`name`).
     */
    fail(code, message, at, detail = {}) {
        const loc = typeof at.startOffset === 'number' ? at : field(at, 'location');
        const start = this.index.charAt(loc.startOffset);
        const key = `${code}:${start}`;
        if (this.told.has(key)) return;
        this.told.add(key);
        const { line, column } = this.index.place(start);
        this.errors.push({ code, message, line, column, ...detail });
        this.errorStarts.push(start);
    }

    /**
     * Note a variable of the stage (`$a`; Issue #1706), at its name.
     * @param {object} node - A node of `STAGE_VARIABLE_TYPES`.
     */
    failStageVariable(node) {
        const name = field(node, 'name');
        const at = field(node, 'nameLoc') || node;
        this.fail('stage-variable', `ステージの変数（${name}）は日本語では書けません`, at, { name });
    }

    /**
     * Note Ruby with no Japanese form that no other error tells (`case`, a
     * hash, a symbol, a modifier `unless`; Issue #1740): kept as it is
     * written, it would be read back as Japanese that makes no sense (`@`,
     * `{`), so it is told where it is. A node led by a keyword is told at the
     * keyword (`unless` of `puts(1) unless x`) and named by it; any other by
     * its text (its first line, cut at 20 characters).
     * @param {object} node - The node.
     */
    failNoForm(node) {
        const fields = node.toJSON();
        const keyword = Object.keys(fields)
            .filter((key) => /(?:^k|K)eywordLoc$/.test(key) && !/^(?:end|then)/.test(key) && fields[key])
            .map((key) => fields[key])
            .sort((a, b) => a.startOffset - b.startOffset)[0];
        const text = keyword ? this.index.text(keyword) : this.text(node).split('\n')[0].trimEnd();
        const name = [...text].length > 20 ? `${[...text].slice(0, 20).join('')}…` : text;
        this.fail('no-ja-form', `「${name}」は日本語では書けません`, keyword || node, { name });
    }

    /**
     * Note a call the Japanese does not have. When it is a method on a loop
     * the Japanese has (`loop.redraw do`, `3.times.redraw do`), only the method is
     * told: the loop is not the reason (Issue #5019).
     * @param {object} call - The call (`callOf`).
     */
    failCall(call) {
        if (call.node === this.loopReceiver) return;
        if (call.block && this.isLoopCall(callOf(call.receiver))) this.loopReceiver = call.receiver;
        const at = field(call.node, 'messageLoc') || call.node;
        this.fail('unknown-command', `「${call.name}」は日本語では書けない命令です`, at, { name: call.name });
    }

    /**
     * A table whose number of columns the Japanese cannot write (a variable, a calculation, too
     * many columns), kept as it is written. It is told once, at the number of columns: its parts
     * are not read, as a number in their place puts all of them right (Issue #4774).
     * @param {object} node - The ArrayNode.
     * @param {object} columns - The node of the number of columns.
     * @returns {object} The RubyCode.
     */
    unwrittenTable(node, columns) {
        const message = `表の列の数は、変数や計算ではなく、1 から ${ZERO_ROW_MAX} までの数で書いてください`;
        this.fail('table-columns', message, columns);
        return this.rubyCode(node);
    }

    /**
     * Ruby with no Japanese form, kept as it is written. Its parts are still
     * read, so the calls and numbers in it are told, and when none of them
     * is, the Ruby itself is (`no-ja-form`).
     * @param {object} node - The node.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The RubyCode.
     */
    *raw(node) {
        const { start, end } = this.span(node);
        // An error already told at this Ruby (a call the Japanese does not
        // have, `break`, the post-test loop) says why it is kept.
        const told = this.errorStarts.some((at) => at >= start && at < end);
        // The Ruby inside it is a part of it: only the outermost is told.
        this.rawDepth += 1;
        yield this.scan(node);
        this.rawDepth -= 1;
        if (!told && this.rawDepth === 0 && !this.hasSyntaxErrors) this.failNoForm(node);
        return this.rubyCode(node);
    }

    /**
     * The Ruby of a node as it is written (with the comments in it), without looking for errors
     * in it.
     * @param {object} node - The node.
     * @returns {object} The RubyCode.
     */
    rubyCode(node) {
        const { start, end } = this.span(node);
        this.useCommentsIn(start, end);
        const { line, column } = this.index.place(start);
        return { type: 'RubyCode', text: this.index.source.substring(start, end), line, column, indent: column };
    }

    /**
     * Read the parts of a node only for their errors.
     * @param {object} node - The node.
     * @yields {object} The readings of its parts (./run.js).
     */
    *scan(node) {
        for (const child of childrenOf(node)) {
            const type = typeOf(child);
            if (type === 'StatementsNode') yield this.statements(statementsOf(child), null);
            else if (type === 'BlockNode') yield this.scan(child);
            else if (type) yield this.expression(child);
        }
    }

    /**
     * A JaAST statement with its place.
     * @param {object} node - The prism node it comes from.
     * @param {object} fields - The fields.
     * @param {object} [where] - `line` / `endLine` (the node's own by default).
     * @returns {object} The statement.
     */
    at(node, fields, where = {}) {
        const line = where.line || this.lineOf(node);
        return { ...fields, line, column: 0, endLine: where.endLine || this.endLineOf(node) };
    }

    /**
     * Statements, with the comments alone on their lines between them.
     * @param {Array<object>} nodes - The prism statements.
     * @param {?{from: number, to: number}} range - The lines the body has (null
     *   when the statements are only read for their errors).
     * @param {boolean} [top] - Whether they are the statements of the program (not inside
     *   another statement), where a call with a block may be read open (`openBlockCall`).
     * @yields {object} The readings of its parts (./run.js).
     * @returns {Array<object>} The JaAST statements.
     */
    *statements(nodes, range, top = false) {
        const out = [];
        for (let i = 0; i < nodes.length; i++) {
            const open = top ? yield this.openBlockCall(nodes[i]) : null;
            if (open) {
                out.push(...open);
                continue;
            }
            const pair =
                (yield this.countingLoop(nodes[i], nodes[i + 1])) || (yield this.input(nodes[i], nodes[i + 1]));
            if (pair) {
                out.push(pair);
                i++;
                continue;
            }
            const alone = yield this.inputAlone(nodes[i]);
            if (alone) {
                out.push(alone);
                continue;
            }
            const statement = yield this.statement(nodes[i]);
            if (!BLOCK_TYPES.has(statement.type)) {
                const comment = this.takeComments(statement.line, statement.endLine);
                if (comment) statement.comment = comment;
            }
            out.push(statement);
        }
        if (!range) return out;
        this.ownComments.forEach((entry) => {
            if (entry.used || entry.line < range.from || entry.line > range.to) return;
            entry.used = true;
            out.push({ type: 'Comment', text: entry.text, line: entry.line, column: 0, endLine: entry.line });
        });
        return out.sort((a, b) => a.line - b.line);
    }

    /**
     * One statement.
     * @param {object} node - The prism statement.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The JaAST statement.
     */
    *statement(node) {
        const type = typeOf(node);
        switch (type) {
            case 'IfNode':
                return yield this.ifStatement(node);
            case 'WhileNode':
            case 'UntilNode':
                return yield this.loopStatement(node, type === 'UntilNode');
            case 'DefNode':
                return yield this.functionDef(node);
            case 'ReturnNode': {
                const args = field(node, 'arguments');
                const values = args ? field(args, 'arguments') : [];
                if (values.length > 1) return yield this.rawStatement(node);
                return this.at(node, { type: 'Return', value: values[0] ? yield this.expression(values[0]) : null });
            }
            case 'MultiWriteNode':
                return yield this.multiAssign(node);
            case 'GlobalVariableWriteNode':
            case 'GlobalVariableOperatorWriteNode':
            case 'GlobalVariableOrWriteNode':
            case 'GlobalVariableAndWriteNode':
                this.failStageVariable(node);
                return yield this.rawStatement(node);
            case 'InstanceVariableOperatorWriteNode':
            case 'LocalVariableOperatorWriteNode':
            case 'ConstantOperatorWriteNode':
            case 'IndexOperatorWriteNode':
                return yield this.opAssign(node);
            default:
                break;
        }
        if (VARIABLE_WRITES[type]) {
            const target = this.target(node);
            if (!target) return yield this.rawStatement(node);
            return this.at(node, { type: 'Assign', target, value: yield this.expression(field(node, 'value')) });
        }
        if (JUMPS[type]) {
            this.fail('unknown-command', `「${JUMPS[type]}」は日本語では書けない命令です`, node, {
                name: JUMPS[type],
            });
            return yield this.rawStatement(node);
        }
        const call = callOf(node);
        if (call && call.name === '[]=' && call.receiver && call.args && call.args.length === 2 && !call.block) {
            const target = yield this.indexOf(call.receiver, call.args[0]);
            return this.at(node, { type: 'Assign', target, value: yield this.expression(call.args[1]) });
        }
        if (call && call.block) return yield this.blockCall(call);
        const append = yield this.append(node, call);
        if (append) return append;
        const outer = this.statementNode;
        this.statementNode = node;
        const expression = yield this.expression(node);
        this.statementNode = outer;
        if (expression.type === 'Assign') {
            return this.at(node, { type: 'Assign', target: expression.target, value: expression.value });
        }
        if (expression.type === 'RubyCode') return this.at(node, { ...expression, type: 'RubyCode' });
        return this.at(node, { type: 'ExpressionStatement', expression });
    }

    /**
     * `A.push(値)` / `A << 値` of an array variable: `A に 値 を追加する` (Issue #1759).
     * @param {object} node - The statement.
     * @param {?object} call - The call of the statement.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The Append statement, or null when it is not one.
     */
    *append(node, call) {
        if (!call || (call.name !== 'push' && call.name !== '<<') || !call.receiver || call.block) return null;
        if (!call.args || call.args.length !== 1) return null;
        // `$a.push(1)`: the list of the stage is told, not the call (Issue #1706).
        if (STAGE_VARIABLE_TYPES.has(typeOf(call.receiver))) {
            this.failStageVariable(call.receiver);
            return yield this.rawStatement(node);
        }
        const target = yield this.expression(call.receiver);
        if (target.type !== 'Name') return null;
        return this.at(node, { type: 'Append', target, value: yield this.expression(call.args[0]) });
    }

    /**
     * A call with a block of the program (not inside another statement) that the caller's
     * table reads (`options.blockCalls`): the call alone, and the statements of its block
     * below it at the same level. Its `end` has no line in the Japanese (a comment on it goes to
     * the line of the call). The call keeps the line of its `end` (`closeLine`), so the caller
     * can tell the statements of the block from the ones after it.
     * @param {object} node - The statement.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?Array<object>} The statements, or null when it is not one.
     */
    *openBlockCall(node) {
        const call = callOf(node);
        if (!call || !call.block || typeOf(call.block) !== 'BlockNode') return null;
        if (field(call.block, 'parameters') !== null) return null;
        const table = this.blockCalls[call.name];
        const body = field(call.block, 'body');
        if (!table || (body !== null && typeOf(body) !== 'StatementsNode')) return null;
        const positional = call.keywordArgs ? call.keywordArgs.args : call.args;
        if (!positional) return null;
        const keywords = call.keywordArgs ? call.keywordArgs.keywords : {};
        const read = table({ ...call, args: positional, keywords }, this.helpers());
        if (!read) return null;
        const line = this.lineOf(node);
        const closeLine = this.endLineOf(node);
        const where = { line, column: this.index.place(this.span(node).start).column };
        const statement = this.at(
            node,
            { type: 'ExpressionStatement', expression: { ...read, ...where } },
            { endLine: line },
        );
        statement.closeLine = closeLine;
        // The comment on its `end` (`end # c`) goes to the line of the call too, as the `end` has
        // no line in the Japanese: otherwise it would be a line of its own in the block.
        const comment = [this.takeComments(line, line), this.takeComments(closeLine)].filter(Boolean).join(' ');
        if (comment) statement.comment = comment;
        const inside = yield this.statements(statementsOf(body), { from: line + 1, to: closeLine - 1 });
        return [statement, ...inside];
    }

    /**
     * A statement with no Japanese form.
     * @param {object} node - The node.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The RubyCode statement.
     */
    *rawStatement(node) {
        return this.at(node, yield this.raw(node));
    }

    /**
     * The Japanese name of a local variable: a parameter of the function being
     * read in capitals is written in Ruby with `_` before it (./parameter-name.js).
     * @param {string} name - The Ruby name.
     * @returns {string} The Japanese name.
     */
    localName(name) {
        return this.params && this.params.has(name) ? jaParameterName(name) : name;
    }

    /**
     * The target of a variable write, or null when the variable has no Japanese name.
     * @param {object} node - The write (or target) node.
     * @returns {?object} The Name.
     */
    target(node) {
        const type = typeOf(node);
        const name = field(node, 'name');
        if (type.startsWith('Local'))
            return { type: 'Name', name: this.localName(name), line: this.lineOf(node), column: 0 };
        // With no table, a name in capitals is a constant (`A = 3`, as `buildRuby` writes it).
        if (type.startsWith('Constant') && !this.options.variable) {
            return { type: 'Name', name, line: this.lineOf(node), column: 0 };
        }
        if (!type.startsWith('InstanceVariable')) return null;
        const ja = this.options.variable ? this.options.variable(name) : name;
        return ja ? { type: 'Name', name: ja, line: this.lineOf(node), column: 0 } : null;
    }

    /**
     * An element of an array.
     * @param {object} receiver - The array.
     * @param {object} index - The index.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The Index.
     */
    *indexOf(receiver, index) {
        const target = yield this.expression(receiver);
        const ja = indexToJa(yield this.expression(index), this.settings);
        return { type: 'Index', target, index: ja, line: target.line, column: target.column };
    }

    /**
     * A target of a multiple assignment: a variable or an element of an array,
     * or null when it has no Japanese form.
     * @param {object} left - The prism target.
     * @yields {object} The reading of an index (./run.js).
     * @returns {?object} The Name or the Index.
     */
    *multiTarget(left) {
        const type = typeOf(left);
        if (/^(?:InstanceVariable|LocalVariable|Constant)TargetNode$/.test(type)) return this.target(left);
        if (STAGE_VARIABLE_TYPES.has(type)) {
            this.failStageVariable(left);
            return null;
        }
        // `@a[0], @a[1] = @a[1], @a[0]`: an element of an array (Issue #2237).
        if (type === 'IndexTargetNode') {
            const args = field(left, 'arguments');
            const indexes = args ? field(args, 'arguments') : [];
            if (indexes.length !== 1 || field(left, 'block')) return null;
            return yield this.indexOf(field(left, 'receiver'), indexes[0]);
        }
        return null;
    }

    /**
     * `a, b = 1, 2`.
     * @param {object} node - The MultiWriteNode.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The statement.
     */
    *multiAssign(node) {
        const lefts = field(node, 'lefts');
        const value = field(node, 'value');
        const targets = yield each(lefts, (left) => this.multiTarget(left));
        const plain =
            field(node, 'rest') === null &&
            field(node, 'rights').length === 0 &&
            targets.every(Boolean) &&
            typeOf(value) === 'ArrayNode' &&
            field(value, 'openingLoc') === null;
        if (!plain) return yield this.rawStatement(node);
        const values = yield each(field(value, 'elements'), (element) => this.expression(element));
        return this.at(node, { type: 'MultiAssign', targets, values });
    }

    /**
     * `i += 1`, `A[i] += 1`.
     * @param {object} node - The operator write.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The statement.
     */
    *opAssign(node) {
        const operator = field(node, 'binaryOperator');
        if (!OP_ASSIGN_OPERATORS.has(operator)) return yield this.rawStatement(node);
        let target;
        if (typeOf(node) === 'IndexOperatorWriteNode') {
            const args = field(node, 'arguments');
            const indexes = args ? field(args, 'arguments') : [];
            if (indexes.length !== 1 || field(node, 'block')) return yield this.rawStatement(node);
            target = yield this.indexOf(field(node, 'receiver'), indexes[0]);
        } else {
            target = this.target(node);
        }
        if (!target) return yield this.rawStatement(node);
        return this.at(node, {
            type: 'OpAssign',
            target,
            operator,
            value: yield this.expression(field(node, 'value')),
        });
    }

    /**
     * `if`, `elsif`, `else`. A modifier (`x if a`) has no Japanese form.
     * @param {object} node - The IfNode.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The If.
     */
    *ifStatement(node) {
        const end = field(node, 'endKeywordLoc');
        if (!end) return yield this.rawStatement(node);
        const closeLine = this.lineOf(end);
        const line = this.lineOf(node);
        const parts = [];
        let current = node;
        while (current && typeOf(current) === 'IfNode') {
            parts.push({ node: current, line: this.lineOf(field(current, 'ifKeywordLoc') || current) });
            current = field(current, 'subsequent');
        }
        const elseNode = current && typeOf(current) === 'ElseNode' ? current : null;
        const elseLine = elseNode ? this.lineOf(field(elseNode, 'elseKeywordLoc')) : null;
        const statement = { type: 'If', branches: [], elseBody: null, elseLine, line, column: 0, endLine: closeLine };
        const ends = [...parts.slice(1).map((part) => part.line), elseLine || closeLine, closeLine];
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            const predicate = field(part.node, 'predicate');
            const condition = yield this.expression(predicate);
            const comment = this.takeComments(part.line, this.endLineOf(predicate));
            const range = { from: part.line + 1, to: ends[i] - 1 };
            const branch = {
                condition,
                body: yield this.statements(statementsOf(field(part.node, 'statements')), range),
            };
            branch.line = part.line;
            if (i === 0 && comment) statement.comment = comment;
            if (i > 0 && comment) branch.comment = comment;
            statement.branches.push(branch);
        }
        if (elseNode) {
            const elseComment = this.takeComments(elseLine);
            if (elseComment) statement.elseComment = elseComment;
            const range = { from: elseLine + 1, to: closeLine - 1 };
            statement.elseBody = yield this.statements(statementsOf(field(elseNode, 'statements')), range);
        }
        statement.closeLine = closeLine;
        const closeComment = this.takeComments(closeLine);
        if (closeComment) statement.closeComment = closeComment;
        return statement;
    }

    /**
     * `while` / `until`. `until c` is `not c の間繰り返す`, and `wait until c`
     * (a loop with only `wait`) an empty loop, which waits the same way.
     * `begin ... end while c` (the post-test loop) has no Japanese form.
     * @param {object} node - The WhileNode or UntilNode.
     * @param {boolean} until - Whether it is an `until`.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The While (or the RubyCode).
     */
    *loopStatement(node, until) {
        const predicate = field(node, 'predicate');
        if (hasFlag(node, 'isBeginModifier')) {
            const message = '後判定の繰り返しは日本語では書けません';
            const body = statementsOf(field(node, 'statements'));
            this.fail('post-test-loop', message, body[0] || node);
            this.fail('post-test-loop', message, field(node, until ? 'untilKeywordLoc' : 'whileKeywordLoc'));
            return yield this.rawStatement(node);
        }
        const negate = (condition) => ({
            type: 'Unary',
            operator: 'not',
            operand: condition,
            line: condition.line,
            column: condition.column,
        });
        const closing = field(node, 'endKeywordLoc');
        if (!closing) {
            const body = statementsOf(field(node, 'statements'));
            const call = body.length === 1 ? callOf(body[0]) : null;
            const isWait = call && call.name === 'wait' && !call.receiver && call.isVariableCall;
            if (!until || !isWait) return yield this.rawStatement(node);
            const line = this.lineOf(node);
            return {
                type: 'While',
                condition: negate(yield this.expression(predicate)),
                body: [],
                line,
                column: 0,
                endLine: line,
            };
        }
        const line = this.lineOf(field(node, until ? 'untilKeywordLoc' : 'whileKeywordLoc'));
        const closeLine = this.lineOf(closing);
        const condition = yield this.expression(predicate);
        const comment = this.takeComments(line, this.endLineOf(predicate));
        const range = { from: line + 1, to: closeLine - 1 };
        const statement = {
            type: 'While',
            condition: until ? negate(condition) : condition,
            body: yield this.statements(statementsOf(field(node, 'statements')), range),
            line,
            column: 0,
            endLine: closeLine,
            closeLine,
        };
        if (comment) statement.comment = comment;
        const closeComment = this.takeComments(closeLine);
        if (closeComment) statement.closeComment = closeComment;
        return statement;
    }

    /**
     * `def name(a, b)`. Only plain parameters have a Japanese form.
     * @param {object} node - The DefNode.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The FunctionDef.
     */
    *functionDef(node) {
        const parameters = field(node, 'parameters');
        const body = field(node, 'body');
        const end = field(node, 'endKeywordLoc');
        const plain =
            field(node, 'receiver') === null &&
            end !== null &&
            (body === null || typeOf(body) === 'StatementsNode') &&
            (parameters === null ||
                ['optionals', 'posts', 'keywords'].every((key) => field(parameters, key).length === 0)) &&
            (parameters === null || ['rest', 'keywordRest', 'block'].every((key) => field(parameters, key) === null));
        if (!plain) return yield this.rawStatement(node);
        const params = parameters ? field(parameters, 'requireds').map((p) => field(p, 'name')) : [];
        if (params.some((p) => typeof p !== 'string')) return yield this.rawStatement(node);
        const line = this.lineOf(node);
        const closeLine = this.lineOf(end);
        const comment = this.takeComments(line);
        const outer = this.params;
        this.params = new Set(params);
        const statements = yield this.statements(statementsOf(body), { from: line + 1, to: closeLine - 1 });
        this.params = outer;
        const statement = {
            type: 'FunctionDef',
            name: field(node, 'name'),
            params: params.map(jaParameterName),
            body: statements,
            line,
            column: 0,
            endLine: closeLine,
            closeLine,
        };
        if (comment) statement.comment = comment;
        const closeComment = this.takeComments(closeLine);
        if (closeComment) statement.closeComment = closeComment;
        return statement;
    }

    /**
     * A call with a block. `n.times do`, `(a..b).step(s) do |i|` and
     * `a.step(b, -s) do |i|` are counting loops, `loop do` is `1 == 1 の間繰り返す`;
     * any other has no Japanese form.
     * @param {object} call - The call.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The statement.
     */
    *blockCall(call) {
        const loop = (yield this.iteratorLoop(call)) || (yield this.endlessLoop(call));
        if (loop) return loop;
        if (!this.isKnownCall(call)) this.failCall(call);
        return yield this.rawStatement(call.node);
    }

    /**
     * Whether a call is the head of a loop the Japanese has: `loop` or `n.times`.
     * @param {?object} call - The call.
     * @returns {boolean} True if it is.
     */
    isLoopCall(call) {
        if (!call || call.block || !call.args || call.args.length > 0) return false;
        if (call.name === 'loop') return !call.receiver && !this.functions.has('loop');
        return call.name === 'times' && Boolean(call.receiver);
    }

    /**
     * `loop do ... end`, the loop that never ends: `1 == 1 の間繰り返す` (`buildRuby` makes it
     * `loop do` again), or null. A function the program defines with the name is not it.
     * @param {object} call - The call.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The While.
     */
    *endlessLoop(call) {
        const { block, args } = call;
        if (call.name !== 'loop' || call.receiver || this.functions.has('loop')) return null;
        if (typeOf(block) !== 'BlockNode' || field(block, 'parameters') !== null) return null;
        if (call.keywordArgs || !args || args.length > 0) return null;
        const body = field(block, 'body');
        if (body !== null && typeOf(body) !== 'StatementsNode') return null;
        const where = { line: this.lineOf(call.node), column: 0 };
        const one = () => ({ type: 'Number', value: '1', ...where });
        const condition = { type: 'Binary', operator: '==', left: one(), right: one(), ...where };
        return yield this.loopOfBlock(call, { type: 'While', condition });
    }

    /**
     * The counting loop of a Ruby iterator, or null.
     * @param {object} call - The call.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The For.
     */
    *iteratorLoop(call) {
        const block = call.block;
        if (typeOf(block) !== 'BlockNode' || !call.receiver || !call.args) return null;
        const body = field(block, 'body');
        if (body !== null && typeOf(body) !== 'StatementsNode') return null;
        const blockParams = field(block, 'parameters');
        const params = blockParams && field(blockParams, 'parameters');
        const names = params ? field(params, 'requireds').map((p) => field(p, 'name')) : [];
        let variable = null;
        let from;
        let to;
        let step;
        let direction = 'up';
        const one = { type: 'Number', value: '1', line: 0, column: 0 };
        if (call.name === 'times' && call.args.length === 0 && !blockParams) {
            variable = null;
            from = one;
            to = yield this.expression(call.receiver);
            step = one;
        } else if (call.name === 'step' && names.length === 1 && !params.rest) {
            const range = unwrap(call.receiver);
            if (call.args.length === 1 && typeOf(range) === 'RangeNode' && !hasFlag(range, 'isExcludeEnd')) {
                if (!field(range, 'left') || !field(range, 'right')) return null;
                from = yield this.expression(field(range, 'left'));
                to = yield this.expression(field(range, 'right'));
                step = yield this.expression(call.args[0]);
            } else if (call.args.length === 2) {
                const negated = yield this.negatedOperand(call.args[1]);
                if (!negated) return null;
                from = yield this.expression(call.receiver);
                to = yield this.expression(call.args[0]);
                step = negated;
                direction = 'down';
            } else {
                return null;
            }
            variable = names[0];
        } else {
            return null;
        }
        const statement = yield this.loopOfBlock(call, {
            type: 'For',
            variable: { type: 'Name', name: variable, line: this.lineOf(call.node), column: 0 },
            from,
            to,
            step,
            direction,
        });
        if (variable === null) this.counterLoops.add(statement);
        return statement;
    }

    /**
     * The loop statement of a call with a block: its body, place and comments.
     * @param {object} call - The call, whose block has a plain body.
     * @param {object} fields - The fields that say what loop it is.
     * @yields {object} The readings of its body (./run.js).
     * @returns {object} The statement.
     */
    *loopOfBlock(call, fields) {
        const line = this.lineOf(call.node);
        const closeLine = this.endLineOf(call.node);
        const comment = this.takeComments(line);
        const range = { from: line + 1, to: closeLine - 1 };
        const statement = {
            ...fields,
            body: yield this.statements(statementsOf(field(call.block, 'body')), range),
            line,
            column: 0,
            endLine: closeLine,
            closeLine,
        };
        if (comment) statement.comment = comment;
        const closeComment = this.takeComments(closeLine);
        if (closeComment) statement.closeComment = closeComment;
        return statement;
    }

    /**
     * The JaAST of `X` when the node is `-X` (or a negative number), else null.
     * @param {object} node - The node.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The expression of `X`.
     */
    *negatedOperand(node) {
        const type = typeOf(node);
        if ((type === 'IntegerNode' || type === 'FloatNode') && this.text(node).startsWith('-')) {
            const number = yield this.expression(node);
            return number.operand;
        }
        const call = callOf(node);
        if (call && call.name === '-@' && call.receiver) return yield this.expression(call.receiver);
        return null;
    }

    /**
     * The variable or element a statement gives a value to, and the value
     * (`x = v`, `A[i] = v`), or null.
     * @param {object} node - The statement.
     * @returns {?{target: object, value: object}} The target (`{write}` for an element) and the value.
     */
    assignmentOf(node) {
        if (VARIABLE_WRITES[typeOf(node)]) return { target: this.target(node), value: field(node, 'value') };
        const write = callOf(node);
        if (write && write.name === '[]=' && write.receiver && write.args && write.args.length === 2) {
            return { target: { write }, value: write.args[1] };
        }
        return null;
    }

    /**
     * The Input of an assignment whose value is the input, of the kind the
     * caller tells.
     * @param {{target: object, value: object}} assignment - The assignment (`assignmentOf`).
     * @param {function(object, object): ?string} kindOf - The kind of input the value is.
     * @param {number} line - The first line of the Input.
     * @param {number} endLine - The last line of the Input.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The Input, or null.
     */
    *inputOf(assignment, kindOf, line, endLine) {
        let target = assignment && assignment.target;
        const kind = target && kindOf(assignment.value, this.helpers());
        if (!kind) return null;
        if (target.write) target = yield this.indexOf(target.write.receiver, target.write.args[0]);
        const statement = { type: 'Input', target, kind, line, column: 0, endLine };
        const comment = this.takeComments(line, endLine);
        if (comment) statement.comment = comment;
        return statement;
    }

    /**
     * `x = 【外部からの入力】`: the question of an input and the assignment of
     * its answer on the next line, as the caller tells them (`options.input`).
     * @param {object} node - The statement.
     * @param {object} [next] - The statement after it.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The Input, or null.
     */
    *input(node, next) {
        const input = this.options.input;
        const call = callOf(node);
        if (!input || !input.isQuestion || !next || !call || !input.isQuestion(call, this.helpers())) return null;
        if (this.lineOf(next) !== this.endLineOf(node) + 1) return null;
        return yield this.inputOf(
            this.assignmentOf(next),
            (value, helpers) => input.kindOf(value, helpers),
            this.lineOf(node),
            this.endLineOf(next),
        );
    }

    /**
     * `x = 【外部からの入力】` on one line: an assignment of a value that is the
     * input by itself, as the caller tells (`options.input.kindOfAlone`).
     * @param {object} node - The statement.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The Input, or null.
     */
    *inputAlone(node) {
        const input = this.options.input;
        if (!input || !input.kindOfAlone) return null;
        return yield this.inputOf(
            this.assignmentOf(node),
            (value, helpers) => input.kindOfAlone(value, helpers),
            this.lineOf(node),
            this.endLineOf(node),
        );
    }

    /**
     * `i = 1` and `while i <= 10 ... i += 1 end` on the lines after it: the
     * counting loop `buildRuby` writes. Only an instance variable counts, the
     * last line of the body adds a step to it the way the condition goes
     * (`<=` up, `>=` down), and nothing else in the body changes the variable
     * or the step. Any other `while` stays a `の間` loop.
     * @param {object} init - The statement.
     * @param {object} [loop] - The statement after it.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {?object} The For, or null.
     */
    *countingLoop(init, loop) {
        if (!loop || typeOf(init) !== 'InstanceVariableWriteNode' || typeOf(loop) !== 'WhileNode') return null;
        if (hasFlag(loop, 'isBeginModifier') || !field(loop, 'endKeywordLoc')) return null;
        if (this.lineOf(loop) !== this.endLineOf(init) + 1) return null;
        const name = field(init, 'name');
        const condition = callOf(field(loop, 'predicate'));
        if (!condition || (condition.name !== '<=' && condition.name !== '>=')) return null;
        if (!condition.args || condition.args.length !== 1) return null;
        if (typeOf(condition.receiver) !== 'InstanceVariableReadNode' || field(condition.receiver, 'name') !== name) {
            return null;
        }
        const body = statementsOf(field(loop, 'statements'));
        const last = body[body.length - 1];
        const closeLine = this.lineOf(field(loop, 'endKeywordLoc'));
        if (!last) return null;
        // A comment line after the increment would come before the end of the loop.
        if (this.ownComments.some((c) => c.line > this.endLineOf(last) && c.line < closeLine)) return null;
        const increment = this.increment(last, name);
        if (!increment || increment.up !== (condition.name === '<=')) return null;
        const watched = new Set([name, ...this.instanceVariablesOf(increment.step)]);
        if (this.instanceVariablesOf(increment.step).includes(name)) return null;
        if (body.slice(0, -1).some((node) => this.writesAny(node, watched))) return null;
        const target = this.target(init);
        if (!target) return null;
        const line = this.lineOf(init);
        const whileLine = this.lineOf(loop);
        const statement = {
            type: 'For',
            variable: target,
            from: yield this.expression(field(init, 'value')),
            to: yield this.expression(condition.args[0]),
            step: increment.negativeNumber
                ? (yield this.expression(increment.step)).operand
                : yield this.expression(increment.step),
            direction: increment.up ? 'up' : 'down',
            body: null,
            line,
            column: 0,
            endLine: closeLine,
            closeLine,
        };
        const comment = this.takeComments(line, this.endLineOf(field(loop, 'predicate')));
        if (comment) statement.comment = comment;
        statement.body = yield this.statements(body.slice(0, -1), { from: whileLine + 1, to: closeLine - 1 });
        const closeComment = this.takeComments(this.lineOf(last), closeLine);
        if (closeComment) statement.closeComment = closeComment;
        return statement;
    }

    /**
     * The step of an increment of the variable: `+=` / `-=` a step, or the
     * variable set to itself plus or minus one term. A negated step (`+= -1`,
     * how `buildRuby` writes `ずつ減らしながら`) counts the other way.
     * @param {object} node - The statement.
     * @param {string} name - The variable.
     * @returns {?{step: object, up: boolean}} The step (a prism node), or null.
     */
    increment(node, name) {
        let sign;
        let rhs;
        const type = typeOf(node);
        if (type === 'InstanceVariableOperatorWriteNode' && field(node, 'name') === name) {
            sign = field(node, 'binaryOperator');
            rhs = field(node, 'value');
        } else if (type === 'InstanceVariableWriteNode' && field(node, 'name') === name) {
            const call = callOf(field(node, 'value'));
            if (!call || (call.name !== '+' && call.name !== '-') || !call.args || call.args.length !== 1)
                return null;
            if (typeOf(call.receiver) !== 'InstanceVariableReadNode' || field(call.receiver, 'name') !== name) {
                return null;
            }
            if (!this.isSimpleStep(call.args[0])) return null;
            sign = call.name;
            rhs = call.args[0];
        } else {
            return null;
        }
        if (sign !== '+' && sign !== '-') return null;
        const negatedCall = callOf(rhs);
        let step = rhs;
        let up = sign === '+';
        if (negatedCall && negatedCall.name === '-@' && negatedCall.receiver) {
            step = negatedCall.receiver;
            // `- -1` is not a step of a counting loop the Japanese writes.
            if (/^(?:Integer|Float)Node$/.test(typeOf(step)) && this.text(step).startsWith('-')) return null;
            up = !up;
        } else if (/^(?:Integer|Float)Node$/.test(typeOf(rhs)) && this.text(rhs).startsWith('-')) {
            return { step: rhs, up: !up, negativeNumber: true };
        }
        if (!this.isPureStep(step)) return null;
        return { step, up };
    }

    /**
     * One term: a number, an instance variable, or one made a number (`.to_i` / `.to_f`).
     * @param {object} node - The node.
     * @returns {boolean} True if it is.
     */
    isSimpleStep(node) {
        const type = typeOf(node);
        if (type === 'IntegerNode' || type === 'FloatNode') return !this.text(node).startsWith('-');
        if (type === 'InstanceVariableReadNode') return true;
        const call = callOf(node);
        return Boolean(
            call &&
            (call.name === 'to_i' || call.name === 'to_f') &&
            call.args &&
            call.args.length === 0 &&
            typeOf(call.receiver) === 'InstanceVariableReadNode',
        );
    }

    /**
     * A step of numbers and instance variables only, with no calls that could change things.
     * @param {object} node - The node.
     * @returns {boolean} True if it is.
     */
    isPureStep(node) {
        const type = typeOf(node);
        if (type === 'IntegerNode' || type === 'FloatNode' || type === 'InstanceVariableReadNode') return true;
        if (type === 'ParenthesesNode') {
            const body = statementsOf(field(node, 'body'));
            return body.length === 1 && this.isPureStep(body[0]);
        }
        const call = callOf(node);
        if (!call || !call.receiver || !call.args || call.block) return false;
        if ((call.name === 'to_i' || call.name === 'to_f') && call.args.length === 0) {
            return this.isPureStep(call.receiver);
        }
        if (['+', '-', '*', '/', '%'].includes(call.name) && call.args.length === 1) {
            return this.isPureStep(call.receiver) && this.isPureStep(call.args[0]);
        }
        return call.name === '-@' && call.args.length === 0 && this.isPureStep(call.receiver);
    }

    /**
     * The instance variables a node reads.
     * @param {object} node - The node.
     * @returns {Array<string>} The names.
     */
    instanceVariablesOf(node) {
        const names = [];
        const stack = [node];
        while (stack.length > 0) {
            const current = stack.pop();
            if (typeOf(current) === 'InstanceVariableReadNode') names.push(field(current, 'name'));
            stack.push(...childrenOf(current));
        }
        return names;
    }

    /**
     * Whether a node (or a node in it) gives a value to one of the instance variables.
     * @param {object} node - The node.
     * @param {Set<string>} names - The names.
     * @returns {boolean} True if it does.
     */
    writesAny(node, names) {
        const stack = [node];
        while (stack.length > 0) {
            const current = stack.pop();
            if (WRITE_TYPES.has(typeOf(current)) && names.has(field(current, 'name'))) return true;
            stack.push(...childrenOf(current));
        }
        return false;
    }

    /**
     * The helpers the tables of the caller read Ruby with.
     * @returns {object} The helpers.
     */
    helpers() {
        if (!this.helperSet) {
            this.helperSet = {
                expression: (node) => run(this.expression(node)),
                call: (name, args) => ({ type: 'Call', name, args, line: 0, column: 0 }),
                assign: (target, value) => ({ type: 'Assign', target, value, line: 0, column: 0 }),
                callOf,
                typeOf,
                unwrap,
                text: (node) => this.text(node),
                keep: (node) => this.rubyCode(node),
                fail: (message, node) => this.fail('bad-arguments', message, node),
            };
        }
        return this.helperSet;
    }

    /**
     * Whether the Japanese has a call: a name of the caller's system, or a
     * function the program defines.
     * @param {object} call - The call.
     * @returns {boolean} True if it has.
     */
    isKnownCall(call) {
        if (call.receiver) return false;
        return this.functions.has(call.name) || this.passthrough.has(call.name);
    }

    /**
     * An expression.
     * @param {object} node - The prism node.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The JaAST expression.
     */
    *expression(node) {
        const where = { line: this.lineOf(node), column: this.index.place(this.span(node).start).column };
        const type = typeOf(node);
        switch (type) {
            case 'IntegerNode':
            case 'FloatNode':
                return this.number(node, where);
            case 'RationalNode':
            case 'ImaginaryNode': {
                const text = this.text(node);
                this.fail('bad-number', `「${text}」は日本語では書けない数です`, node, { name: text });
                return { type: 'Number', value: text, ...where };
            }
            case 'StringNode': {
                const text = this.text(node);
                if (!/^["']/.test(text)) return yield this.raw(node);
                return { type: 'String', raw: text, ...where };
            }
            case 'TrueNode':
            case 'FalseNode':
                return { type: 'Boolean', value: type === 'TrueNode', ...where };
            case 'NilNode':
                return { type: 'Nil', ...where };
            case 'InstanceVariableReadNode': {
                const name = this.options.variable ? this.options.variable(field(node, 'name')) : field(node, 'name');
                return name ? { type: 'Name', name, ...where } : yield this.raw(node);
            }
            case 'LocalVariableReadNode':
                return { type: 'Name', name: this.localName(field(node, 'name')), ...where };
            case 'GlobalVariableReadNode':
                this.failStageVariable(node);
                return yield this.raw(node);
            case 'ConstantReadNode':
                // With no table, a name in capitals is a constant (see `target`).
                return this.options.variable
                    ? yield this.raw(node)
                    : { type: 'Name', name: field(node, 'name'), ...where };
            case 'ArrayNode': {
                if (field(node, 'openingLoc') === null || !/^\[/.test(this.text(node))) return yield this.raw(node);
                const columns = tableColumnsOf(node);
                if (columns) {
                    const zeros = zeroRowOf(columns);
                    if (zeros === 0) return this.unwrittenTable(node, columns);
                    const zero = () => ({ type: 'Number', value: '0', ...where });
                    const row = { type: 'ArrayLiteral', elements: Array.from({ length: zeros }, zero), ...where };
                    return { type: 'ArrayLiteral', elements: [row], ...where };
                }
                return {
                    type: 'ArrayLiteral',
                    elements: yield each(field(node, 'elements'), (element) => this.expression(element)),
                    ...where,
                };
            }
            case 'ParenthesesNode': {
                const body = statementsOf(field(node, 'body'));
                if (body.length !== 1) return yield this.raw(node);
                return yield this.expression(body[0]);
            }
            case 'RangeNode':
                if (!field(node, 'left') || !field(node, 'right')) return yield this.raw(node);
                return yield this.binary(
                    hasFlag(node, 'isExcludeEnd') ? '...' : '..',
                    field(node, 'left'),
                    field(node, 'right'),
                    where,
                );
            case 'AndNode':
                return yield this.binary('and', field(node, 'left'), field(node, 'right'), where);
            case 'OrNode':
                return yield this.binary('or', field(node, 'left'), field(node, 'right'), where);
            case 'CallNode':
                return yield this.callExpression(node, where);
            default:
                return yield this.raw(node);
        }
    }

    /**
     * A number, as written. A negative one is a sign and the number, as the
     * Japanese reads `-5`. A notation the Japanese does not have (`0x5`,
     * `1_000`, `1e3`, `017`, which is octal in Ruby) is told.
     * @param {object} node - The IntegerNode or FloatNode.
     * @param {object} where - The place.
     * @returns {object} The Number (or Unary).
     */
    number(node, where) {
        const text = this.text(node);
        const negative = text.startsWith('-');
        const digits = negative ? text.substring(1) : text;
        if (!/^\d+(?:\.\d+)?$/.test(digits) || /^0\d/.test(digits)) {
            const loc = field(node, 'location');
            const at = negative ? { startOffset: loc.startOffset + 1, length: loc.length - 1 } : loc;
            this.fail('bad-number', `「${digits}」は日本語では書けない数です`, at, { name: digits });
        }
        const number = { type: 'Number', value: digits, ...where };
        return negative ? { type: 'Unary', operator: '-', operand: number, ...where } : number;
    }

    /**
     * A binary operator.
     * @param {string} operator - The operator of the Japanese.
     * @param {object} left - The prism left side.
     * @param {object} right - The prism right side.
     * @param {object} where - The place.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The Binary.
     */
    *binary(operator, left, right, where) {
        // A long chain (`a && b && ... && z`, thousands of terms) is as deep as
        // its terms on the left: the left side is followed in a loop, not by
        // recursion, so it does not run out of the stack.
        const chain = [{ operator, right, where }];
        let base = left;
        for (;;) {
            const step = this.binaryStep(base);
            if (!step) break;
            chain.push(step);
            base = step.left;
        }
        let result = yield this.expression(base);
        for (let i = chain.length - 1; i >= 0; i--) {
            const step = chain[i];
            result = {
                type: 'Binary',
                operator: step.operator,
                left: result,
                right: yield this.expression(step.right),
                ...step.where,
            };
        }
        return result;
    }

    /**
     * The operator, sides and place of a node that is a binary operator, or null.
     * @param {object} node - The node.
     * @returns {?object} `{operator, left, right, where}` (prism sides).
     */
    binaryStep(node) {
        const type = typeOf(node);
        const where = () => ({ line: this.lineOf(node), column: this.index.place(this.span(node).start).column });
        if (type === 'AndNode' || type === 'OrNode') {
            const operator = type === 'AndNode' ? 'and' : 'or';
            return { operator, left: field(node, 'left'), right: field(node, 'right'), where: where() };
        }
        const call = callOf(node);
        if (
            call &&
            !call.block &&
            call.receiver &&
            call.args &&
            call.args.length === 1 &&
            BINARY_OPERATORS.has(call.name)
        ) {
            return { operator: call.name, left: call.receiver, right: call.args[0], where: where() };
        }
        return null;
    }

    /**
     * A sign or `not`. A minus before a quotient stays outside it
     * (`-((a / 2).to_i)` is `-(a ÷ 2)`): `-a ÷ 2` is `(-a) ÷ 2`.
     * @param {string} operator - `-`, `+` or `not`.
     * @param {object} operand - The JaAST operand.
     * @param {object} where - The place.
     * @returns {object} The expression.
     */
    unary(operator, operand, where) {
        return { type: 'Unary', operator, operand, ...where };
    }

    /**
     * A call: an operator, an index, the quotient, a call of the caller's
     * table, a function of the program, or one the Japanese does not have.
     * @param {object} node - The CallNode.
     * @param {object} where - The place.
     * @yields {object} The readings of its parts (./run.js).
     * @returns {object} The expression.
     */
    *callExpression(node, where) {
        const call = callOf(node);
        const { name, receiver, args } = call;
        if (!call.block && call.keywordArgs) {
            // Only the tables made for keyword arguments see them: a table of
            // positional arguments would leave the keywords out of the Japanese.
            const table = this.keywordCalls[name];
            const read = table ? table({ ...call, ...call.keywordArgs }, this.helpers()) : null;
            // An assignment is a statement: only the call that is the statement itself is one. A
            // call kept as Ruby (`helpers.keep`) stands for such an assignment, so in an expression
            // the call itself is told too.
            const isStatement = read && (read.type === 'Assign' || read.type === 'RubyCode');
            if (read && (!isStatement || node === this.statementNode)) return { ...read, ...where };
        }
        if (call.block || !args) {
            if (!this.isKnownCall(call)) this.failCall(call);
            return yield this.raw(node);
        }
        if (receiver && args.length === 0) {
            if (name === '!') {
                const negated = this.unary('not', yield this.expression(receiver), where);
                if (typeOf(receiver) === 'ParenthesesNode') negated.parens = true;
                return negated;
            }
            if (name === '-@' || name === '+@') return this.unary(name[0], yield this.expression(receiver), where);
        }
        if (receiver && args.length === 1 && BINARY_OPERATORS.has(name)) {
            return yield this.binary(name, receiver, args[0], where);
        }
        if (receiver && args.length === 1 && name === '[]')
            return { ...(yield this.indexOf(receiver, args[0])), ...where };
        const quotient = name === 'to_i' && receiver && args.length === 0 ? callOf(unwrap(receiver)) : null;
        if (quotient && quotient.name === '/' && quotient.receiver && quotient.args && quotient.args.length === 1) {
            return {
                type: 'Binary',
                operator: '÷',
                left: yield this.expression(quotient.receiver),
                right: yield this.expression(quotient.args[0]),
                ...where,
            };
        }
        const table = this.calls[name];
        const read = table ? table(call, this.helpers()) : null;
        if (read) return { ...read, ...where };
        if (!receiver && this.functions.has(name)) {
            // A function the program defines is called with `()` in the Japanese, also when the
            // Ruby calls it without (`f`, as the blocks write a custom block with no argument),
            // so it is not read as a variable.
            return { type: 'Call', name, args: yield each(args, (arg) => this.expression(arg)), ...where };
        }
        if (!receiver && this.passthrough.has(name)) {
            if (!call.hasParens && args.length === 0) return { type: 'Name', name, ...where };
            return { type: 'Call', name, args: yield each(args, (arg) => this.expression(arg)), ...where };
        }
        this.failCall(call);
        if (receiver) return yield this.raw(node);
        if (call.isVariableCall) return { type: 'Name', name, ...where };
        return { type: 'Call', name, args: yield each(args, (arg) => this.expression(arg)), ...where };
    }

    /**
     * Read the program.
     * @param {object} result - The result of the prism parse.
     * @returns {object} The Program.
     */
    program(result) {
        (result.errors || []).slice(0, 1).forEach((error) => {
            this.fail('ruby-syntax', error.message, error.location);
        });
        const lineCount = this.index.lineCount;
        const body = run(
            this.statements(statementsOf(field(result.value, 'statements')), { from: 1, to: lineCount }, true),
        );
        // A comment no statement took (one at the end of a line of an expression
        // over lines) is kept on its own line rather than lost.
        this.lineComments.forEach((entry) => {
            if (entry.used) return;
            body.push({ type: 'Comment', text: entry.text, line: entry.line, column: 0, endLine: entry.line });
        });
        body.sort((a, b) => a.line - b.line);
        const blankLines = [];
        for (let line = 1; line <= lineCount; line++) {
            if (this.index.lineText(line).trim() === '') blankLines.push(line);
        }
        return { type: 'Program', settings: this.settings, body, lineCount, blankLines };
    }
}

// The names of the counters of `n.times`, in the order they are tried; after
// them, `i2`, `j2`, `k2`, `i3`, ...
const COUNTER_NAMES = ['i', 'j', 'k'];

/**
 * The names a program uses: of the variables, the functions and their
 * parameters, and any name in the Ruby left as it is.
 * @param {object} program - The JaAST.
 * @param {Set<object>} counterLoops - The loops of `n.times` (their counters are not names yet).
 * @returns {Set<string>} The names.
 */
const usedNames = (program, counterLoops) => {
    const names = new Set();
    const visit = (node) => {
        if (Array.isArray(node)) {
            node.forEach(visit);
            return;
        }
        if (!node || typeof node !== 'object') return;
        if (node.type === 'Name' || node.type === 'Call') names.add(node.name);
        if (node.type === 'FunctionDef') {
            names.add(node.name);
            node.params.forEach((param) => names.add(param));
        }
        if (node.type === 'RubyCode') {
            for (const name of node.text.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []) names.add(name);
        }
        Object.entries(node).forEach(([key, value]) => {
            if (key === 'variable' && counterLoops.has(node)) return;
            visit(value);
        });
    };
    visit(program);
    return names;
};

/**
 * Give the loops of `n.times` a counter the students can read (`i`), which the
 * program does not use and the loops around it do not count with: Ruby has no
 * counter there, and the Japanese has no loop without one (Issue #2557, B17-3).
 * The reserved names are not taken either: a variable the program does not use
 * but the system has (of the stage, for one) would be another variable of the
 * same name when the Japanese is turned back into Ruby (Issue #2574).
 * @param {object} program - The JaAST.
 * @param {Set<object>} counterLoops - The loops of `n.times`.
 * @param {Array<string>|Set<string>} [reservedNames] - The names the counters must not take.
 */
const nameCounters = (program, counterLoops, reservedNames = []) => {
    if (counterLoops.size === 0) return;
    const used = usedNames(program, counterLoops);
    for (const name of reservedNames) used.add(name);
    const candidate = (n) => {
        const base = COUNTER_NAMES[n % COUNTER_NAMES.length];
        const round = Math.floor(n / COUNTER_NAMES.length);
        return round === 0 ? base : `${base}${round + 1}`;
    };
    const visit = (node, around) => {
        if (Array.isArray(node)) {
            node.forEach((child) => visit(child, around));
            return;
        }
        if (!node || typeof node !== 'object') return;
        let inside = around;
        if (counterLoops.has(node)) {
            let n = 0;
            while (used.has(candidate(n)) || around.has(candidate(n))) n++;
            node.variable.name = candidate(n);
            inside = new Set(around).add(node.variable.name);
        }
        Object.values(node).forEach((value) => visit(value, inside));
    };
    visit(program, new Set());
};

/**
 * Read a Ruby program into a JaAST.
 * @param {object} result - What the prism parse function gives (`value`, `comments`, `errors`).
 * @param {string} source - The Ruby source.
 * @param {object} [options] - What the Ruby of a system is in the Japanese.
 * @param {function(string): ?string} [options.variable] - The Japanese name of
 *   an instance variable (`@x` → `x`), or null when it has none. Without it,
 *   the local variables and the constants (`A`) are the names.
 * @param {object} [options.calls] - `{method: (call, helpers) => ?JaAST}`: the
 *   Japanese of a call (`puts(x)` → `表示する(x)`), or null when it is not one.
 *   `call` is `{name, receiver, args, hasParens, node}` (prism nodes); the
 *   helpers read them (`expression`, `call`, `callOf`, `typeOf`, `unwrap`, `text`).
 * @param {object} [options.keywordCalls] - `{method: (call, helpers) => ?JaAST}`: the
 *   Japanese of a call that ends with keyword arguments (`record(result: x)` →
 *   `記録する(x)`), or null when it is not one. `call` is as for `calls`, with
 *   `args` the arguments before the keywords and `keywords` `{keyword: node}`.
 *   A call with keyword arguments is read only here (`calls` is not asked). The reading of a
 *   call that is a statement by itself may be an assignment (`helpers.assign(target, value)`:
 *   `collect(a, into: x)` → `x = 集める(a)`), or the Ruby kept as it is when only its arguments
 *   are the reason (`helpers.keep(call.node)`, which tells no error: read the arguments first
 *   with `helpers.expression`, or tell the reason in the words of the caller at the argument
 *   with `helpers.fail(message, node)`: `bad-arguments`); in an expression, such a reading is
 *   not taken.
 * @param {object} [options.blockCalls] - `{method: (call, helpers) => ?JaAST}`: a call with
 *   a block with no parameter (`start(name: x) do ... end`), a statement of the program (not
 *   inside another), that the Japanese writes as the call alone (`始める(x)`) with the
 *   statements of the block below it, at the same level. `call` is as for `keywordCalls`
 *   (`keywords` is `{}` when there is none). The statement of the call has the line of the
 *   `end` as `closeLine`.
 * @param {object} [options.input] - The inputs: `isQuestion(call, helpers)` and
 *   `kindOf(valueNode, helpers)` read a question with the assignment of its answer
 *   on the next line (`ask("")` / `x = answer`), `kindOfAlone(valueNode, helpers)`
 *   an assignment whose value is the input by itself (`x = gets`). The kinds are
 *   `external` / `integer` / `string`, or null when it is not one.
 * @param {Set<string>} [options.passthrough] - Names of the Ruby system the Japanese writes as they are.
 * @param {Array<string>|Set<string>} [options.reservedNames] - Names the program does not
 *   use but the counters of `n.times` must not take (the variables the system has).
 * @returns {{program: object, errors: Array<object>}} The JaAST (`lineCount` and
 *   `blankLines` say how the Ruby is laid out) and the errors
 *   (`{code, message, line, column, name?}`, the column 0-based).
 */
const readRuby = (result, source, options = {}) => {
    const reader = new RubyReader(result, source, options);
    const program = reader.program(result);
    nameCounters(program, reader.counterLoops, options.reservedNames);
    const errors = reader.errors.sort((a, b) => a.line - b.line || a.column - b.column);
    return { program, errors };
};

export { readRuby };
