// SPDX-License-Identifier: MIT
// ja-notation: build the Ruby syntax tree (RubyAST) from a JaAST. See ../LICENSE.
//
// The RubyAST is a small tree of plain objects whose `type` names are the node
// names of prism (`CallNode`, `IfNode`, ...), with only the fields the Japanese
// needs. What the names and functions become is not decided here: the caller
// gives a table (`options`), so the library has no rule of one Ruby system.
//
// The settings of the program (./settings.js) are kept by changing the tree:
// with indexes from 1, the index of `A[i]` is built as `i - 1`.
//
// The keyword arguments of a call (`f(a, result: x)`) are a `KeywordHashNode`
// last in its `arguments` (made by the table with `ruby.keywords`).
//
// A function of the table may write its result into a variable given to it
// (`assignsArray`): the Japanese writes it as a value (`x = f(a)`), and the
// table builds the Ruby with the variable (`f(a, result: x)`).
//
// `1 == 1 の間繰り返す` is the endless loop of Ruby (`loop do ... end`): a `CallNode` with a
// `block`. A loop with something after it in the same body stays `while 1 == 1` (see
// `isEndlessLoop`), as a system may have no place for what comes after `loop`.
//
// Every Ruby statement has `jaLine` (the Japanese line it comes from) and may
// have `comment`; a block has `closeLine` / `closeAfter` (see ./ja-ast.js).
import { rubyParameterName } from './parameter-name.js';
import { each, run } from './run.js';
import { indexToRuby, settingsOf } from './settings.js';
import { tableNamesOf } from './tables.js';
import { walkStatements } from './walk-statements.js';

/**
 * A call: `receiver.name(args)`, an operator (`name` is `+`, `-@`, `!`, `[]`,
 * ...) or a call without a receiver (`receiver` null). `args` null is a name
 * alone (`answer`), with no parentheses.
 * @param {?object} receiver - The receiver.
 * @param {string} name - The method.
 * @param {?Array<object>} args - The arguments.
 * @returns {object} The CallNode.
 */
const call = (receiver, name, args = []) => ({ type: 'CallNode', receiver, name, arguments: args });

/** The operators that are calls in Ruby. */
const OPERATOR_NAMES = new Set(['+', '-', '*', '/', '%', '**', '==', '!=', '<', '<=', '>', '>=', '-@', '+@', '!']);

/**
 * Whether a node is an operator (needs parentheses to have a method called on it).
 * @param {object} node - The node.
 * @returns {boolean} True if it is.
 */
const isOperator = (node) => {
    if (node.type === 'AndNode' || node.type === 'OrNode' || node.type === 'RangeNode') return true;
    return node.type === 'CallNode' && OPERATOR_NAMES.has(node.name) && node.receiver !== null;
};

/** A keyword of a keyword argument: a plain Ruby label (`result`, `sq_size`). */
const KEYWORD_RE = /^[a-z_][A-Za-z0-9_]*$/;

/** What `build` of a table returns to say why the arguments are wrong (`ruby.fail`). */
const FAILURE = 'JaNotationFailure';

/** Helpers the function table builds its Ruby with. */
const RUBY = {
    send: call,
    /**
     * What `build` returns when the arguments are wrong, with the words that
     * say why (rather than the default 「引数の数が違います」).
     * @param {string} message - The message.
     * @returns {object} The failure (not a RubyAST node).
     */
    fail: (message) => ({ type: FAILURE, message }),
    /**
     * The keyword arguments of a call (`result: x, size: 2`), put last in the
     * arguments of `send`. The Japanese has no keyword arguments: a function
     * of the table takes its arguments by position and gives them their
     * keywords here, so the Ruby of a system that takes keywords can be built.
     * @param {object} values - `{keyword: node}`, in the order they are written.
     * @returns {object} The KeywordHashNode (`elements`: `{type: 'AssocNode', key, value}`).
     */
    keywords: (values) => {
        const entries = Object.entries(values);
        // `f(a, )` is not what a table means: it gives no keyword by mistake.
        if (entries.length === 0) throw new Error('ja-notation: cannot write keyword arguments without a keyword');
        return {
            type: 'KeywordHashNode',
            elements: entries.map(([key, value]) => {
                if (!KEYWORD_RE.test(key))
                    throw new Error(`ja-notation: cannot write the keyword ${JSON.stringify(key)}`);
                return { type: 'AssocNode', key, value };
            }),
        };
    },
    /**
     * A string literal.
     * @param {string} text - The text.
     * @returns {object} The StringNode.
     */
    string: (text) => ({ type: 'StringNode', raw: JSON.stringify(text) }),
    /**
     * A constant (`Math`).
     * @param {string} name - The name.
     * @returns {object} The ConstantReadNode.
     */
    constant: (name) => ({ type: 'ConstantReadNode', name }),
    /**
     * Whether a node is a string literal.
     * @param {object} node - The node.
     * @returns {boolean} True if it is.
     */
    isString: (node) => node.type === 'StringNode',
    /**
     * Whether a node is one value that a method can be called on as it is
     * (a variable, number, string, call or index), not an operator.
     * @param {object} node - The node.
     * @returns {boolean} True if it is.
     */
    isOperand: (node) => !isOperator(node),
};

/** The binary operators of the Japanese that are the same in Ruby. */
const SAME_OPERATORS = new Set(['+', '-', '*', '/', '%', '==', '!=', '<', '<=', '>', '>=']);

/**
 * Walk the expressions under a node (a statement or an expression), with a
 * stack of its own: an expression of thousands of terms is as deep.
 * @param {object} root - The node.
 * @param {function(object): void} visit - Called with each expression.
 */
const walkExpressions = (root, visit) => {
    const nodes = [root];
    while (nodes.length > 0) {
        const node = nodes.pop();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node)) {
            node.forEach((child) => nodes.push(child));
            continue;
        }
        if (node.type && !node.body && !node.branches) visit(node);
        Object.entries(node).forEach(([key, value]) => {
            if (key === 'body' || key === 'elseBody') return;
            if (key === 'branches') {
                value.forEach((branch) => nodes.push(branch.condition));
                return;
            }
            if (value && typeof value === 'object') nodes.push(value);
        });
    }
};

/**
 * The argument of a function of the table that is an array (`arrayArgument`:
 * `true` is the first one, a number is its index), or null.
 * @param {object} entry - The table entry.
 * @returns {?number} The index.
 */
const arrayArgumentIndex = (entry) => {
    if (entry.arrayArgument === true) return 0;
    return typeof entry.arrayArgument === 'number' ? entry.arrayArgument : null;
};

/**
 * The table entry of `x = f(a)` when `f` writes its result into `x`
 * (`assignsArray`), or null.
 * @param {object} s - The JaAST statement.
 * @param {object} functions - The function table.
 * @returns {?object} The table entry.
 */
const assignedFunction = (s, functions) => {
    if (s.type !== 'Assign' || s.target.type !== 'Name' || s.value.type !== 'Call') return null;
    const entry = Object.prototype.hasOwnProperty.call(functions, s.value.name) ? functions[s.value.name] : null;
    return entry && entry.assignsArray ? entry : null;
};

/**
 * The function table without the names the program defines as functions of
 * its own: a call of one is the person's function (as a name alone is, see
 * `name`), not silently a function of the table with the same name.
 * @param {object} program - The JaAST.
 * @param {object} functions - The function table.
 * @returns {object} The function table the program uses.
 */
const ownFunctionsFirst = (program, functions) => {
    const own = new Set();
    walkStatements(program.body, (s) => {
        if (s.type === 'FunctionDef') own.add(s.name);
    });
    if (own.size === 0) return functions;
    // Not `Object.fromEntries`: it is not in the browsers the editor supports (.browserslistrc).
    const table = {};
    Object.keys(functions).forEach((name) => {
        if (!own.has(name)) table[name] = functions[name];
    });
    return table;
};

/**
 * What the whole program says about its names, before any is built: which
 * are arrays, which are given a value, which are functions.
 * @param {object} program - The JaAST.
 * @param {object} functions - The function table.
 * @returns {{arrays: Set<string>, declared: Set<string>, functions: Set<string>}} The names.
 */
const analyze = (program, functions) => {
    const arrays = new Set();
    const declared = new Set();
    const defined = new Set();
    const assigned = (target) => {
        if (target.type === 'Name') declared.add(target.name);
    };
    walkStatements(program.body, (s) => {
        if (s.type === 'Assign' || s.type === 'OpAssign' || s.type === 'Input') assigned(s.target);
        if (s.type === 'Assign' && s.target.type === 'Name' && s.value.type === 'ArrayLiteral') {
            arrays.add(s.target.name);
        }
        if (s.type === 'Append') arrays.add(s.target.name);
        if (assignedFunction(s, functions)) arrays.add(s.target.name);
        if (s.type === 'MultiAssign') s.targets.forEach(assigned);
        if (s.type === 'For') declared.add(s.variable.name);
        if (s.type === 'FunctionDef') {
            defined.add(s.name);
            s.params.forEach((p) => declared.add(p));
        }
        walkExpressions(s, (e) => {
            if (e.type === 'Index' && e.target.type === 'Name') arrays.add(e.target.name);
            const entry = e.type === 'Call' && functions[e.name];
            const at = entry ? arrayArgumentIndex(entry) : null;
            if (at !== null && e.args[at] && e.args[at].type === 'Name') arrays.add(e.args[at].name);
        });
    });
    return { arrays, declared, functions: defined };
};

/**
 * Where a block ends, from its JaAST statement: `closeLine` / `closeAfter`,
 * and `closeOwnLine` / `closeComment` when a line of its own closes it (the
 * DNCL-like form), so its `end` is on that line with the comment of the line.
 * @param {object} s - The block statement.
 * @returns {object} The fields.
 */
const closing = (s) => {
    const out = { closeLine: s.closeLine, closeAfter: s.closeAfter };
    if (s.closeOwnLine) out.closeOwnLine = true;
    if (typeof s.closeComment !== 'undefined') out.closeComment = s.closeComment;
    return out;
};

/**
 * Whether a condition always holds as the endless loop is written: `1 == 1`, and no other.
 * @param {object} e - The JaAST condition.
 * @returns {boolean} True if it is.
 */
const isAlwaysTrue = (e) =>
    e.type === 'Binary' &&
    e.operator === '==' &&
    [e.left, e.right].every((side) => side.type === 'Number' && side.value === '1');

/**
 * Whether a statement runs in its place: not a comment, nor the definition of a function.
 * @param {object} s - The JaAST statement.
 * @returns {boolean} True if it does.
 */
const runsInPlace = (s) => s.type !== 'Comment' && s.type !== 'FunctionDef';

/** Builds the RubyAST of one program. */
class RubyBuilder {
    /**
     * @param {object} program - The JaAST.
     * @param {object} options - See `buildRuby`.
     */
    constructor(program, options) {
        this.options = options;
        this.functions = ownFunctionsFirst(program, options.functions || {});
        this.passthrough = options.passthrough || new Set();
        this.names = analyze(program, this.functions);
        this.tables = tableNamesOf(program);
        this.settings = settingsOf(program);
        this.params = null;
        this.errors = [];
    }

    /**
     * Note an error.
     * @param {string} code - The code.
     * @param {string} message - The message.
     * @param {object} node - The JaAST node it is at.
     * @param {object} [detail] - More about it (`name`: the name of an unknown command).
     */
    fail(code, message, node, detail = {}) {
        this.errors.push({ code, message, line: node.line, column: node.column, ...detail });
    }

    /**
     * The Ruby name of a variable of the Japanese.
     * @param {string} name - The Japanese name.
     * @returns {string} The Ruby name (`@x`, `x`, ...).
     */
    variableName(name) {
        if (this.params && this.params.has(name)) return rubyParameterName(name);
        const naming = this.options.variable || ((n) => n);
        return naming(name, { array: this.names.arrays.has(name) });
    }

    /**
     * A variable read.
     * @param {string} name - The Japanese name.
     * @returns {object} The node.
     */
    read(name) {
        const ruby = this.variableName(name);
        if (ruby.startsWith('@')) return { type: 'InstanceVariableReadNode', name: ruby };
        return { type: 'LocalVariableReadNode', name: ruby };
    }

    /**
     * The Ruby index of an element of an array (the arrays of Ruby start at 0).
     * @param {object} index - The JaAST index.
     * @yields {object} The walks of its parts (./run.js).
     * @returns {object} The RubyAST index.
     */
    *index(index) {
        return yield this.expression(indexToRuby(index, this.settings));
    }

    /**
     * `A[i,j]` is an element of a table: an error for an array the program does not make a
     * table. (`A[i][j]` is not: it is also a letter of a string in an array.)
     * @param {object} e - The Index.
     */
    checkTable(e) {
        if (!e.comma) return;
        const array = e.target.target;
        if (array.type !== 'Name') {
            this.fail('not-a-table', '「[行,列]」は、表の名前のすぐ後に書いてください', e);
            return;
        }
        const { name } = array;
        if (this.params && this.params.has(name)) {
            const message = `関数の引数「${name}」は表として使えないので、添字は 1 つです`;
            this.fail('not-a-table', message, e, { name });
        } else if (!this.tables.has(name)) {
            const message =
                `「${name}」は表にしていない配列なので、添字は 1 つです。` +
                `表にするには、先に「${name} = [[0, 0, 0]]」のように書いてください`;
            this.fail('not-a-table', message, e, { name });
        }
    }

    /**
     * An expression.
     * @param {object} e - The JaAST expression.
     * @yields {object} The walks of its parts (./run.js).
     * @returns {object} The RubyAST expression.
     */
    *expression(e) {
        switch (e.type) {
            case 'Number':
                return { type: e.value.includes('.') ? 'FloatNode' : 'IntegerNode', text: e.value };
            case 'String':
                return { type: 'StringNode', raw: e.raw };
            case 'Boolean':
                return { type: e.value ? 'TrueNode' : 'FalseNode' };
            case 'Nil':
                return { type: 'NilNode' };
            case 'Name':
                return this.name(e);
            case 'Index':
                this.checkTable(e);
                return call(yield this.expression(e.target), '[]', [yield this.index(e.index)]);
            case 'ArrayLiteral':
                return { type: 'ArrayNode', elements: yield each(e.elements, (x) => this.expression(x)) };
            case 'Call':
                return yield this.call(e);
            case 'Unary':
                return yield this.unary(e);
            default:
                return yield this.binary(e);
        }
    }

    /**
     * A name as a value: a parameter, a function called with no arguments, a
     * name of the Ruby system, or a variable. A function of the table with no
     * arguments written without `()` is an error: it would be read as a variable and silently
     * not do what is written (`自分の座標` for `自分の座標()`), unless the
     * program gives the name a value, which makes it a variable.
     * @param {object} e - The Name.
     * @returns {object} The node.
     */
    name(e) {
        if (this.params && this.params.has(e.name)) return this.read(e.name);
        if (this.names.functions.has(e.name)) return call(null, e.name, null);
        if (this.passthrough.has(e.name)) return call(null, e.name, null);
        if (this.isTableFunctionAlone(e.name)) {
            this.fail('missing-parentheses', `「${e.name}()」のように「()」を付けてください`, e, { name: e.name });
        }
        return this.read(e.name);
    }

    /**
     * Whether a name alone is a function of the table that is called with no
     * arguments (its `build` makes Ruby from none), and not a variable the
     * program gives a value. A function that needs arguments is not told: a
     * variable of the sprite may have its name (`文字列`) without the program
     * giving it a value.
     * @param {string} name - The Japanese name.
     * @returns {boolean} True if it is.
     */
    isTableFunctionAlone(name) {
        // Not `Object.hasOwn`: it is not in the browsers the editor supports (.browserslistrc).
        if (!Object.prototype.hasOwnProperty.call(this.functions, name) || this.names.declared.has(name)) {
            return false;
        }
        return Boolean(this.functions[name].build([], RUBY));
    }

    /**
     * A call of a function.
     * @param {object} e - The Call.
     * @yields {object} The walks of its arguments (./run.js).
     * @returns {object} The node.
     */
    *call(e) {
        const args = yield each(e.args, (a) => this.expression(a));
        const entry = this.functions[e.name];
        if (entry && entry.assignsArray) {
            this.fail(
                'needs-assign',
                `「${e.name}」は「変数 = ${e.name}(…)」のように、変数に代入して書いてください`,
                e,
            );
            return call(null, e.name, args);
        }
        if (entry) return this.built(e, args, entry.build(args, RUBY));
        if (!this.names.functions.has(e.name) && !this.passthrough.has(e.name)) {
            const message = /^[A-Za-z_]/.test(e.name)
                ? `「${e.name}」は日本語モードでは書けない命令です`
                : `「${e.name}」は定義されていない関数です`;
            this.fail('unknown-command', message, e, { name: e.name });
        }
        return call(null, e.name, args);
    }

    /**
     * The Ruby a table built for a call, or an error when the arguments are
     * wrong (null, or `ruby.fail` with the words that say why).
     * @param {object} e - The Call.
     * @param {Array<object>} args - The Ruby of its arguments.
     * @param {?object} built - What `build` returned.
     * @returns {object} The node.
     */
    built(e, args, built) {
        if (built && built.type !== FAILURE) return built;
        this.fail('bad-arguments', built ? built.message : `「${e.name}」の引数の数が違います`, e);
        return call(null, e.name, args);
    }

    /**
     * `x = f(a)` where `f` writes its result into `x` (`f(a, result: x)`).
     * @param {object} s - The Assign.
     * @param {object} entry - The table entry of `f`.
     * @yields {object} The walks of the arguments (./run.js).
     * @returns {object} The node.
     */
    *assignedCall(s, entry) {
        const e = s.value;
        const args = yield each(e.args, (a) => this.expression(a));
        return this.built(e, args, entry.build(args, RUBY, this.read(s.target.name)));
    }

    /**
     * A sign or `not`. A minus before a number is a negative number.
     * @param {object} e - The Unary.
     * @yields {object} The walk of its operand (./run.js).
     * @returns {object} The node.
     */
    *unary(e) {
        if (e.operator === '-' && e.operand.type === 'Number') {
            const number = yield this.expression(e.operand);
            return { ...number, text: `-${number.text}` };
        }
        const operand = yield this.expression(e.operand);
        if (e.operator === 'not') return call(operand, '!');
        return call(operand, e.operator === '-' ? '-@' : '+@');
    }

    /**
     * A binary operator.
     * @param {object} e - The Binary.
     * @yields {object} The walks of its sides (./run.js).
     * @returns {object} The node.
     */
    *binary(e) {
        const left = yield this.expression(e.left);
        const right = yield this.expression(e.right);
        if (e.operator === 'and') return { type: 'AndNode', left, right };
        if (e.operator === 'or') return { type: 'OrNode', left, right };
        if (e.operator === '..' || e.operator === '...') {
            return { type: 'RangeNode', left, right, exclusive: e.operator === '...' };
        }
        // The integer quotient `÷` (and `//`): the quotient, as an integer.
        if (e.operator === '÷') return call(call(left, '/', [right]), 'to_i');
        if (SAME_OPERATORS.has(e.operator)) return call(left, e.operator, [right]);
        this.fail('syntax', `「${e.operator}」は使えません`, e);
        return call(left, e.operator, [right]);
    }

    /**
     * The node that gives a value to a target.
     * @param {object} target - The JaAST Name or Index.
     * @param {object} value - The RubyAST value.
     * @yields {object} The walks of the target (./run.js).
     * @returns {object} The node.
     */
    *write(target, value) {
        if (target.type === 'Index') {
            this.checkTable(target);
            return call(yield this.expression(target.target), '[]=', [yield this.index(target.index), value]);
        }
        const name = this.variableName(target.name);
        return { type: name.startsWith('@') ? 'InstanceVariableWriteNode' : 'LocalVariableWriteNode', name, value };
    }

    /**
     * Statements.
     * @param {Array<object>} body - The JaAST statements.
     * @param {object} [options] - About what comes after an endless loop in the body.
     * @param {boolean} [options.followed] - Something is put after the last statement (the
     *   increment of a counting loop).
     * @param {boolean} [options.apart] - The statements after an endless loop are a script of their own.
     * @yields {object} The walks of the statements (./run.js).
     * @returns {Array<object>} The RubyAST statements.
     */
    *statements(body, { followed = false, apart = false } = {}) {
        const out = [];
        let last = body.length - 1;
        while (last >= 0 && !runsInPlace(body[last])) last--;
        for (let i = 0; i < body.length; i++) {
            const s = body[i];
            const endless = this.isEndlessLoop(s) && (apart || (i === last && !followed));
            const built = endless ? yield this.endlessLoop(s) : yield this.statement(s);
            const list = Array.isArray(built) ? built : [built];
            list.forEach((node) => {
                if (typeof node.jaLine === 'undefined') node.jaLine = s.line;
                if (typeof s.endLine !== 'undefined' && typeof node.jaEndLine === 'undefined')
                    node.jaEndLine = s.endLine;
            });
            // The comment of the line goes after the last Ruby statement made from it.
            if (typeof s.comment !== 'undefined' && list.length > 0) list[list.length - 1].comment = s.comment;
            out.push(...list);
        }
        return out;
    }

    /**
     * One statement (some become more than one Ruby statement).
     * @param {object} s - The JaAST statement.
     * @yields {object} The walks of its parts (./run.js).
     * @returns {object|Array<object>} The RubyAST statement(s).
     */
    *statement(s) {
        switch (s.type) {
            case 'Comment':
                return { type: 'CommentLine', text: s.text };
            case 'Assign': {
                const entry = assignedFunction(s, this.functions);
                if (entry) return yield this.assignedCall(s, entry);
                return yield this.write(s.target, yield this.expression(s.value));
            }
            case 'OpAssign':
                return yield this.opWrite(s.target, s.operator, yield this.expression(s.value));
            case 'MultiAssign':
                return {
                    type: 'MultiWriteNode',
                    targets: yield each(s.targets, (t) => this.write(t, null)),
                    values: yield each(s.values, (v) => this.expression(v)),
                };
            case 'Input':
                return yield this.input(s);
            case 'ExpressionStatement':
                return yield this.expressionStatement(s);
            case 'If':
                return yield this.ifStatement(s);
            case 'While':
                return yield this.whileStatement(s);
            case 'For':
                return yield this.forStatement(s);
            case 'FunctionDef':
                return yield this.functionDef(s);
            case 'Return':
                return { type: 'ReturnNode', value: s.value ? yield this.expression(s.value) : null };
            case 'Append':
                return call(yield this.expression(s.target), 'push', [yield this.expression(s.value)]);
            default:
                this.fail('syntax', `「${s.type}」は書けません`, s);
                return [];
        }
    }

    /**
     * An assignment that changes the value (`i += 1`).
     * @param {object} target - The JaAST target.
     * @param {string} operator - The operator (`+`, ...).
     * @param {object} value - The RubyAST value.
     * @yields {object} The walks of the target (./run.js).
     * @returns {object} The node.
     */
    *opWrite(target, operator, value) {
        if (target.type === 'Index') {
            this.checkTable(target);
            return {
                type: 'IndexOperatorWriteNode',
                receiver: yield this.expression(target.target),
                index: yield this.index(target.index),
                operator,
                value,
            };
        }
        const name = this.variableName(target.name);
        const type = name.startsWith('@') ? 'InstanceVariableOperatorWriteNode' : 'LocalVariableOperatorWriteNode';
        return { type, name, operator, value };
    }

    /**
     * An input (`x = 【整数を入力】`), as the table makes it.
     * @param {object} s - The Input.
     * @yields {object} The walk of the target (./run.js).
     * @returns {Array<object>} The statements.
     */
    *input(s) {
        const make = this.options.input;
        if (!make) {
            this.fail('syntax', '入力は使えません', s);
            return [];
        }
        const { before, value } = make(s.kind, RUBY);
        return [...before, yield this.write(s.target, value)];
    }

    /**
     * A statement that is an expression. A name alone is a variable when the
     * program gives it a value or it starts with an uppercase letter, a call
     * when it is a function, an error asking for `()` when it is a function of
     * the table with no arguments; else it is a command the Japanese does not have.
     * @param {object} s - The ExpressionStatement.
     * @yields {object} The walk of the expression (./run.js).
     * @returns {object} The node.
     */
    *expressionStatement(s) {
        const e = s.expression;
        if (
            e.type === 'Name' &&
            !this.names.functions.has(e.name) &&
            !this.passthrough.has(e.name) &&
            !this.names.declared.has(e.name) &&
            !this.isTableFunctionAlone(e.name) &&
            !/^[A-Z]/.test(e.name)
        ) {
            this.fail('unknown-command', `「${e.name}」は日本語モードでは書けない命令です`, e, { name: e.name });
        }
        return yield this.expression(e);
    }

    /**
     * `もし`.
     * @param {object} s - The If.
     * @yields {object} The walks of its parts (./run.js).
     * @returns {object} The IfNode.
     */
    *ifStatement(s) {
        let subsequent = null;
        if (s.elseBody) {
            subsequent = { type: 'ElseNode', statements: yield this.statements(s.elseBody), jaLine: s.elseLine };
            if (typeof s.elseComment !== 'undefined') subsequent.comment = s.elseComment;
        }
        for (let i = s.branches.length - 1; i >= 0; i--) {
            const branch = s.branches[i];
            const node = {
                type: 'IfNode',
                predicate: yield this.expression(branch.condition),
                statements: yield this.statements(branch.body),
                subsequent,
                jaLine: branch.line,
            };
            if (i > 0 && typeof branch.comment !== 'undefined') node.comment = branch.comment;
            subsequent = node;
        }
        return { ...subsequent, ...closing(s) };
    }

    /**
     * Whether a statement is the endless loop: `1 == 1 の間繰り返す`. In a program that
     * defines a function named `loop`, `loop do` would call it.
     * @param {object} s - The JaAST statement.
     * @returns {boolean} True if it is.
     */
    isEndlessLoop(s) {
        return s.type === 'While' && isAlwaysTrue(s.condition) && !this.names.functions.has('loop');
    }

    /**
     * `1 == 1 の間繰り返す`: `loop do ... end`.
     * @param {object} s - The While.
     * @yields {object} The walks of its statements (./run.js).
     * @returns {object} The CallNode, with its `block`.
     */
    *endlessLoop(s) {
        const block = { type: 'BlockNode', statements: yield this.statements(s.body) };
        return { ...call(null, 'loop', null), block, ...closing(s) };
    }

    /**
     * `の間繰り返す`. A loop whose condition is a `not` is an `until` loop.
     * @param {object} s - The While.
     * @yields {object} The walks of its parts (./run.js).
     * @returns {object} The node.
     */
    *whileStatement(s) {
        const negated = s.condition.type === 'Unary' && s.condition.operator === 'not';
        return {
            type: negated ? 'UntilNode' : 'WhileNode',
            predicate: yield this.expression(negated ? s.condition.operand : s.condition),
            statements: yield this.statements(s.body),
            ...closing(s),
        };
    }

    /**
     * `i を 1 から 10 まで 1 ずつ増やしながら繰り返す`: the variable is set to
     * the start, and the loop runs while it has not passed the end, adding the
     * step at the end of each time.
     * @param {object} s - The For.
     * @yields {object} The walks of its parts (./run.js).
     * @returns {Array<object>} The assignment and the loop.
     */
    *forStatement(s) {
        const variable = s.variable;
        const up = s.direction === 'up';
        let step = yield this.expression(s.step);
        if (!up) {
            step =
                (step.type === 'IntegerNode' || step.type === 'FloatNode') && !step.text.startsWith('-')
                    ? { ...step, text: `-${step.text}` }
                    : call(step, '-@');
        }
        const init = yield this.write(variable, yield this.expression(s.from));
        const increment = yield this.opWrite(variable, '+', step);
        increment.jaLine = s.closeLine;
        const body = yield this.statements(s.body, { followed: true });
        body.push(increment);
        const loop = {
            type: 'WhileNode',
            predicate: call(this.read(variable.name), up ? '<=' : '>=', [yield this.expression(s.to)]),
            statements: body,
            ...closing(s),
            jaLine: s.line,
            increment,
        };
        if (typeof s.comment !== 'undefined') loop.comment = s.comment;
        return [init, loop];
    }

    /**
     * `関数 名前(引数):`. Inside, the parameters are local variables.
     * @param {object} s - The FunctionDef.
     * @yields {object} The walks of its statements (./run.js).
     * @returns {object} The DefNode.
     */
    *functionDef(s) {
        const outer = this.params;
        this.params = new Set(s.params);
        const statements = yield this.statements(s.body);
        this.params = outer;
        return {
            type: 'DefNode',
            name: s.name,
            parameters: s.params.map(rubyParameterName),
            statements,
            ...closing(s),
        };
    }
}

/**
 * Build the RubyAST of a JaAST.
 * @param {object} program - The JaAST (from `parse`).
 * @param {object} [options] - What the names and functions become.
 * @param {function(string, {array: boolean}): string} [options.variable] - The
 *   Ruby name of a variable (`@x` makes an instance variable). Plain by default.
 * @param {object} [options.functions] - `{name: {build(args, ruby, target), arrayArgument, assignsArray}}`:
 *   `build` makes the Ruby of a call from the Ruby of its arguments (null, or
 *   `ruby.fail(message)`, when the arguments are wrong); `arrayArgument` says
 *   an argument is an array (`true` the first one, a number its index);
 *   `assignsArray` says the Ruby writes the result into a variable: the call is
 *   written only as `x = f(a)`, `x` is an array, and `build` gets its Ruby as `target`.
 * @param {function(string, object): {before: Array<object>, value: object}} [options.input] -
 *   The Ruby of an input (`external` / `integer` / `string`).
 * @param {Set<string>} [options.passthrough] - Names of the Ruby system written as they are.
 * @param {function(object): boolean} [options.scriptEndsAtEndlessLoop] - Whether the system
 *   keeps what the program has after an endless loop at its top level as a script of its own
 *   (given the JaAST), so the loop is `loop do` there too. Without it, a loop with a
 *   statement after it is `while 1 == 1`.
 * @returns {{ruby: ?object, errors: Array<object>}} The `ProgramNode` (null on errors).
 */
const buildRuby = (program, options = {}) => {
    const builder = new RubyBuilder(program, options);
    const apart = Boolean(options.scriptEndsAtEndlessLoop && options.scriptEndsAtEndlessLoop(program));
    const statements = run(builder.statements(program.body, { apart }));
    if (builder.errors.length > 0) return { ruby: null, errors: builder.errors };
    return { ruby: { type: 'ProgramNode', statements }, errors: [] };
};

export { buildRuby, RUBY };
