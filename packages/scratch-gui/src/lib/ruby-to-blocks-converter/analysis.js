// === Smalruby: This file is Smalruby-specific (the analysis stage, docs/ruby-editor/converter-stages.md) ===
import { classStructureOf, moduleStructureOf } from './class-analysis';
import { childNodesOf, forEachNode, nodeTypeName } from './node-walk';

// The analysis stage: walk the prism tree once (`forEachNode`) before converting, and keep what the
// conversion needs to know in one frozen table (`Analysis`). It is a pure function of the tree and
// the source; it does not read the converter or the VM.
//
// The converter analyzes the code in `targetCodeToBlocks` before it converts (`_context.analysis`)
// and reads `variables` / `locals` (`variable-utils.js`), `procedures` (`my-blocks.js`), `classes`
// (`class-visitor.js` / `module-visitor.js` / `initialize-handler.js`)
// and `errors` (`_rejectRubyNameOfVariableAndList`) from here.

// Methods that the converter turns into list blocks only (a String has no such block), so calling
// one is evidence that the name is a list (issue #1613).
const LIST_ONLY_METHODS = new Set(['push', '<<', 'delete_at', 'clear', 'insert', '[]=']);
// Nodes that set a variable, whose `name` is the Ruby name (`@a`, `$a`, `a`) and `value` the value.
const VARIABLE_WRITE_NODE_TYPES = new Set(
    ['InstanceVariable', 'GlobalVariable', 'LocalVariable'].flatMap((kind) =>
        ['WriteNode', 'OperatorWriteNode', 'OrWriteNode', 'AndWriteNode'].map((suffix) => `${kind}${suffix}`),
    ),
);
const VARIABLE_READ_NODE_TYPES = new Set([
    'InstanceVariableReadNode',
    'GlobalVariableReadNode',
    'LocalVariableReadNode',
]);
// Nodes that read or set an instance or a global variable (`name` is `@a` / `$a`).
const INSTANCE_OR_GLOBAL_NODE_TYPES = new Set(
    ['InstanceVariable', 'GlobalVariable'].flatMap((kind) =>
        ['ReadNode', 'WriteNode', 'OperatorWriteNode', 'OrWriteNode', 'AndWriteNode', 'TargetNode'].map(
            (suffix) => `${kind}${suffix}`,
        ),
    ),
);
// An instance or a global variable that has the name of a local in the blocks (`@_t_1_`) or of a list of a local
// hash (`@__hash_h_keys__1_`)
const NAME_OF_LOCAL_PATTERN = /^[@$]_(.+)_(\d+)_$/;
const HASH_LIST_OF_LOCAL_PATTERN = /^[@$]__hash_(.+)_(?:keys|values)__(\d+)_$/;
// Nodes that name a local (or a parameter): converting one makes or finds the local of that name
// (`_lookupOrCreateVariableOrList`), which is where a local of a block gets its scope index.
const LOCAL_NAME_NODE_TYPES = new Set([
    ...['ReadNode', 'WriteNode', 'OperatorWriteNode', 'OrWriteNode', 'AndWriteNode', 'TargetNode'].map(
        (suffix) => `LocalVariable${suffix}`,
    ),
    'RequiredParameterNode',
    'OptionalParameterNode',
    'BlockLocalVariableNode',
]);
const NUMBER_NODE_TYPES = new Set(['IntegerNode', 'FloatNode']);
const STRING_VALUE_NODE_TYPES = new Set(['StringNode', 'InterpolatedStringNode']);
// Calls without a receiver whose value is always a String (issue #1659).
// `console.gets` is also one (`isConsoleReceiver`, issue #2610).
const STRING_CALLS_WITHOUT_RECEIVER = new Set(['gets', 'answer']);
// Methods whose value is always a String, and how many arguments they take (issue #5134). `reverse`, `delete`,
// `*`, `+` and `[]` depend on the receiver (`isStringValueNode`).
const STRING_RESULT_METHODS = { to_s: [0], upcase: [0], downcase: [0], gsub: [2], join: [0, 1] };
// Methods of a String that an array (and a hash, `delete`) has too, and how many arguments they take: the
// value is a String when the receiver is one (`receiverVariableOf`).
const STRING_OR_ARRAY_METHODS = { reverse: 0, delete: 1 };
// Methods that return an array of Strings, whose items (`"1:2".split(":")[0]`) are Strings.
const STRING_ARRAY_METHODS = new Set(['split', 'lines']);
// The variables a multiple assignment can set, and the kind of each (issue #1814).
const MULTI_WRITE_TARGET_SCOPES = {
    LocalVariableTargetNode: 'local',
    InstanceVariableTargetNode: 'instance',
    GlobalVariableTargetNode: 'global',
};
// The values of a multiple assignment that becomes one assignment for each variable: literals only,
// so that setting the variables one by one is the same as setting them together.
const MULTI_WRITE_LITERAL_TYPES = new Set(['IntegerNode', 'FloatNode', 'StringNode', 'TrueNode', 'FalseNode']);
// How the code uses a name. `string` / `notString`: set to a String / to another value. `unknown`: set to a
// copy of a variable that nothing tells about, or to the value of a method of the program. `input`: set to a
// value made from `gets` or `answer`.
const EMPTY_USE = Object.freeze({
    list: false,
    scalar: false,
    hash: false,
    string: false,
    notString: false,
    unknown: false,
    input: false,
});

/**
 * One use of a name from its uses in more than one place.
 * @param {Array<?object>} uses - The uses (`EMPTY_USE`). Those that are not there are left out.
 * @returns {?object} The use, or null when there is none.
 */
const mergeUses = (uses) => {
    const found = uses.filter(Boolean);
    if (found.length < 2) return found[0] || null;
    return Object.fromEntries(Object.keys(EMPTY_USE).map((kind) => [kind, found.some((use) => use[kind])]));
};

// Methods that return an array, and how many arguments they take: a variable set to one is a list, as in
// Ruby (issue #5039). `reverse` is of a String too, so it depends on its receiver.
const ARRAY_RESULT_METHODS = { split: 1, lines: 0, sort: 0, keys: 0, values: 0 };
// Commands that take the name of a variable (not of a list) as a string.
const VARIABLE_NAME_COMMANDS = new Set(['show_variable', 'hide_variable']);

// Where a call is counted as a call whose value is used (see `procedures`): the places that the
// conversion visits as values.
const VALUE_WRITE_NODE_TYPES = new Set([
    'LocalVariableWriteNode',
    'InstanceVariableWriteNode',
    'GlobalVariableWriteNode',
]);
// `@a += foo(1)`, `self.size += foo(1)`
const OPERATOR_WRITE_NODE_TYPES = new Set([
    'LocalVariableOperatorWriteNode',
    'InstanceVariableOperatorWriteNode',
    'GlobalVariableOperatorWriteNode',
    'CallOperatorWriteNode',
]);
const CONDITION_NODE_TYPES = new Set(['IfNode', 'UnlessNode', 'WhileNode', 'UntilNode']);
const STATEMENT = 'statement';
const VALUE = 'value';

/**
 * The UTF-8 byte offsets of the new lines of a source, to find the line of a byte offset of prism.
 * @param {string} source - The Ruby source.
 * @returns {function(number): number} The line (1-based) of a byte offset.
 */
const lineFinderOf = (source) => {
    const newlines = [];
    let bytes = 0;
    for (let i = 0; i < source.length; i++) {
        const cp = source.codePointAt(i);
        if (cp === 0x0a) newlines.push(bytes);
        if (cp < 0x80) {
            bytes += 1;
        } else if (cp < 0x800) {
            bytes += 2;
        } else if (cp < 0x10000) {
            bytes += 3;
        } else {
            bytes += 4;
            i++;
        }
    }
    return (byteOffset) => {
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
    };
};

/**
 * Whether a prism node is the receiver `console` (no receiver, no arguments), as in
 * `console.gets` (issue #2610).
 * @param {?object} node - The prism node of the receiver.
 * @returns {boolean} true if the node is `console`.
 */
const isConsoleReceiver = (node) =>
    nodeTypeName(node) === 'CallNode' &&
    String(node.name) === 'console' &&
    !node.receiver &&
    !node.arguments_ &&
    !node.block;

/**
 * The only statement in parentheses (`"ab" * 3` of `("ab" * 3)`).
 * @param {?object} node - A prism node.
 * @returns {?object} The statement, null when there is none or more than one, or the node itself when it is
 *   not in parentheses.
 */
const withoutParentheses = (node) => {
    if (nodeTypeName(node) !== 'ParenthesesNode') return node;
    const statements = node.body && node.body.body;
    return statements && statements.length === 1 ? withoutParentheses(statements[0]) : null;
};

/**
 * The variable that a value reads: `@a`, or `a` / `self.a` of `attr_reader :a` / `attr_accessor :a`, which the
 * conversion makes the variable `@a` (issue #5380). A parameter or a local named `a` is not a call in the tree,
 * so it stays the local.
 * @param {?object} valueNode - The prism node of the value.
 * @param {Set<string>} attrReaders - The names of the attributes that can be read.
 * @returns {?object} The node of the variable, `{name}` for an attribute, or null when it reads no variable.
 */
const variableReadOf = (valueNode, attrReaders) => {
    const node = withoutParentheses(valueNode);
    const type = nodeTypeName(node);
    if (VARIABLE_READ_NODE_TYPES.has(type)) return node;
    if (type !== 'CallNode' || node.arguments_ || node.block || !attrReaders.has(String(node.name))) return null;
    return !node.receiver || nodeTypeName(node.receiver) === 'SelfNode' ? { name: `@${node.name}` } : null;
};

/**
 * Whether a prism node is a value that is always a String: a string literal, `gets`, `answer`,
 * `console.gets` (`【外部からの入力】` of the Japanese mode), `x + "literal"` (so `a = a + "x"` keeps
 * `a` a String, issue #1659), or the value of a method that returns a String (`x.to_s`, `x.upcase`,
 * `"ab".reverse`, `"ab" * 3`, `"1:2".split(":")[0]`, issue #5134).
 * A value that depends on the variables in it (`@a.reverse`) is not one: see `stringKindOf`.
 * @param {?object} valueNode - The prism node of the value.
 * @param {Set<string>} attrReaders - The names of the attributes that can be read.
 * @returns {boolean} true if the value is a String.
 */
const isStringValueNode = (valueNode, attrReaders) => {
    const node = withoutParentheses(valueNode);
    const type = nodeTypeName(node);
    if (STRING_VALUE_NODE_TYPES.has(type)) return true;
    if (type !== 'CallNode' || node.block || variableReadOf(node, attrReaders)) return false;
    const name = String(node.name);
    const args = node.arguments_ ? node.arguments_.arguments_ : [];
    if (!node.receiver) return args.length === 0 && STRING_CALLS_WITHOUT_RECEIVER.has(name);
    if (Object.prototype.hasOwnProperty.call(STRING_RESULT_METHODS, name)) {
        return STRING_RESULT_METHODS[name].includes(args.length);
    }
    if (name === 'gets') return args.length === 0 && isConsoleReceiver(node.receiver);
    if (name === 'reverse') return args.length === 0 && isStringValueNode(node.receiver, attrReaders);
    if (args.length !== 1) return false;
    if (name === '+') return STRING_VALUE_NODE_TYPES.has(nodeTypeName(args[0]));
    // Only a variable holds an array or a hash that has `delete`
    if (name === 'delete') return !variableReadOf(node.receiver, attrReaders);
    if (name === '*') return isStringValueNode(node.receiver, attrReaders);
    if (name !== '[]') return false;
    const receiver = withoutParentheses(node.receiver);
    return (
        isStringValueNode(receiver, attrReaders) ||
        (nodeTypeName(receiver) === 'CallNode' &&
            Boolean(receiver.receiver) &&
            STRING_ARRAY_METHODS.has(String(receiver.name)))
    );
};

/**
 * The variable that decides whether a value is a String (issue #5134): `@a` of `@a.reverse`,
 * `@a.delete("x")` and `@a.delete("x").reverse`.
 * @param {?object} valueNode - The prism node of the value.
 * @param {Set<string>} attrReaders - The names of the attributes that can be read.
 * @returns {?object} `{receiver, method}`, the variable (`variableReadOf`) and the method called on it, or null
 *   when the value is not such a call.
 */
const receiverVariableOf = (valueNode, attrReaders) => {
    const node = withoutParentheses(valueNode);
    if (nodeTypeName(node) !== 'CallNode' || !node.receiver || node.block) return null;
    const method = String(node.name);
    const count = node.arguments_ ? node.arguments_.arguments_.length : 0;
    if (!Object.prototype.hasOwnProperty.call(STRING_OR_ARRAY_METHODS, method)) return null;
    if (STRING_OR_ARRAY_METHODS[method] !== count) return null;
    const receiver = variableReadOf(node.receiver, attrReaders);
    return receiver ? { receiver, method } : receiverVariableOf(node.receiver, attrReaders);
};

/**
 * The two sides of `a + b`.
 * @param {?object} node - A prism node.
 * @returns {?Array<object>} The nodes of the left and the right side, or null when it is not a `+`.
 */
const sidesOfPlus = (node) => {
    if (nodeTypeName(node) !== 'CallNode' || String(node.name) !== '+' || !node.receiver) return null;
    const args = node.arguments_ ? node.arguments_.arguments_ : [];
    return args.length === 1 ? [node.receiver, args[0]] : null;
};

/**
 * Whether a value is the value of a method of the program (`foo("q")`, `self.foo("q")`, `super("q")`), which
 * nothing tells about (issue #5357).
 * @param {?object} valueNode - The prism node of the value.
 * @param {object} facts - See `stringKindOf`.
 * @returns {boolean} true if it is.
 */
const isProgramMethodValue = (valueNode, facts) => {
    const node = withoutParentheses(valueNode);
    if (variableReadOf(node, facts.attrReaders)) return false;
    const type = nodeTypeName(node);
    if (type === 'SuperNode' || type === 'ForwardingSuperNode') return true;
    if (type !== 'CallNode' || (node.receiver && nodeTypeName(node.receiver) !== 'SelfNode')) return false;
    return facts.methodNames.has(String(node.name));
};
const isStringLiteral = (node) => STRING_VALUE_NODE_TYPES.has(nodeTypeName(withoutParentheses(node)));

/**
 * Whether a value is made from what the user types (`gets`, `answer`, `console.gets`): `gets.split(" ")[0]`,
 * `@a.reverse` after `@a = gets`. Two such values are added as numbers (issue #5153).
 * @param {?object} valueNode - The prism node of the value.
 * @param {object} facts - See `stringKindOf`.
 * @returns {boolean} true if it is.
 */
const isMadeFromInput = (valueNode, facts) => {
    const node = withoutParentheses(valueNode);
    const variable = variableReadOf(node, facts.attrReaders);
    if (variable) {
        const use = facts.useOf(variable);
        return Boolean(use) && use.input;
    }
    if (nodeTypeName(node) !== 'CallNode') return false;
    if (!node.receiver) return !node.arguments_ && STRING_CALLS_WITHOUT_RECEIVER.has(String(node.name));
    if (String(node.name) === 'gets' && isConsoleReceiver(node.receiver)) return true;
    const sides = sidesOfPlus(node);
    if (sides) return !sides.some(isStringLiteral) && sides.every((side) => isMadeFromInput(side, facts));
    return isMadeFromInput(node.receiver, facts);
};

/**
 * Whether two values joined with `+` make a String: both are Strings, and not both of them are made from what
 * the user types, as children write `gets.split(" ")[0] + gets.split(" ")[1]` to add two numbers (issue #5153).
 * @param {?string} left - The kind of the left side (`stringKindOf`).
 * @param {?string} right - The kind of the right side.
 * @returns {boolean} true if they do.
 */
const isJoinOfKinds = (left, right) =>
    [left, right].every((kind) => kind === 'string' || kind === 'input') && [left, right].includes('string');

/**
 * What is known about a variable as a String (see `stringKindOf`).
 * @param {?object} use - How the code uses the variable (`EMPTY_USE`), or null when the code does not set it.
 * @returns {?string} 'string', 'input', 'unknown', or null.
 */
const stringKindOfUse = (use) => {
    if (!use) return 'unknown';
    if (use.list || use.hash || use.notString) return null;
    if (!use.string || use.unknown) return 'unknown';
    return use.input ? 'input' : 'string';
};

/**
 * What is known about a value as a String, from its code and how the code uses the variables in it (issue
 * #5153). The analysis (for a variable set to the value) and the conversion of `+` both use this.
 * @param {?object} valueNode - The prism node of the value.
 * @param {object} facts - What is known about the names of the program.
 * @param {function(object): ?object} facts.useOf - How the code uses the variable of a node that reads it
 *   (`EMPTY_USE`), or null when the code does not set it.
 * @param {Set<string>} facts.methodNames - The names of the methods made with `def`.
 * @param {Set<string>} facts.attrReaders - The names of the attributes that can be read.
 * @returns {?string} 'string', 'input' (a String made from what the user types), 'unknown' (a variable that
 *   nothing tells about), 'unknownSum' (a `+` with such a variable), or null when it is not known to be a String.
 */
const stringKindOf = (valueNode, facts) => {
    const { useOf, attrReaders } = facts;
    const node = withoutParentheses(valueNode);
    const stringOrInput = () => (isMadeFromInput(node, facts) ? 'input' : 'string');
    const variable = variableReadOf(node, attrReaders);
    if (variable) return stringKindOfUse(useOf(variable));
    const receiverVariable = receiverVariableOf(node, attrReaders);
    if (receiverVariable) {
        // `delete` of a list or a hash gives the item. `reverse` of a variable set to anything but a String
        // may be of an array.
        const use = useOf(receiverVariable.receiver);
        if (use && (use.list || use.hash || (use.notString && receiverVariable.method === 'reverse'))) return null;
        return stringOrInput();
    }
    if (isStringValueNode(node, attrReaders)) return stringOrInput();
    const sides = sidesOfPlus(node);
    if (sides) {
        if (isStringLiteral(sides[0])) return 'string';
        const kinds = sides.map((side) => stringKindOf(side, facts));
        if (kinds.includes(null)) return null;
        if (kinds.some((kind) => kind === 'unknown' || kind === 'unknownSum')) return 'unknownSum';
        return isJoinOfKinds(...kinds) ? 'string' : null;
    }
    // A letter of a string variable (`@a[0]`)
    if (nodeTypeName(node) === 'CallNode' && String(node.name) === '[]' && node.arguments_) {
        // A letter of the value of a method (`foo("qa")[0]`, issue #5367)
        if (node.arguments_.arguments_.length === 1 && isProgramMethodValue(node.receiver, facts)) return 'string';
        if (node.arguments_.arguments_.length === 1 && variableReadOf(node.receiver, attrReaders)) {
            const kind = stringKindOf(node.receiver, facts);
            return kind === 'string' || kind === 'input' ? kind : null;
        }
    }
    return null;
};

/**
 * The variables and the values of a multiple assignment that the blocks can do as one assignment
 * for each variable (issue #1814): `a, b = 1, "x"` (literals after `=`, as many as the variables).
 * Ruby works out every value before it sets the variables, so a value that reads a variable or
 * calls a method could differ when the variables are set one by one: the swap `a, b = b, a` is not
 * `a = b` then `b = a`. Such a form, and a splat, an array, an element of a list or nested
 * variables, is not taken. The analysis and the conversion (`visitMultiWriteNode`) both use this.
 * @param {object} node - A MultiWriteNode.
 * @returns {?Array<{target: object, scope: string, value: object}>} The pairs, or null when the
 *   form is not taken.
 */
const multiWritePairs = (node) => {
    const value = node.value;
    if (node.rest || node.rights.length > 0) return null;
    if (nodeTypeName(value) !== 'ArrayNode' || value.openingLoc) return null;
    if (value.elements.length !== node.lefts.length) return null;
    const pairs = [];
    for (let i = 0; i < node.lefts.length; i++) {
        const target = node.lefts[i];
        const scope = MULTI_WRITE_TARGET_SCOPES[nodeTypeName(target)];
        if (!scope || !MULTI_WRITE_LITERAL_TYPES.has(nodeTypeName(value.elements[i]))) return null;
        pairs.push({ target, scope, value: value.elements[i] });
    }
    return pairs;
};

/**
 * What a prism node of a value says about an array that a method returns (issue #5039).
 * @param {?object} valueNode - The prism node of the value.
 * @param {Set<string>} attrReaders - The names of the attributes that can be read.
 * @returns {?object} `{}` for a call that returns an array (`"1:2".split(":")`, `@a.sort`),
 *   `{reverseOf}` for `reverse` of the variable `reverseOf` (`variableReadOf`), which returns an array when the
 *   variable is a list, or null for any other value.
 */
const arrayResultOf = (valueNode, attrReaders) => {
    // `@a = ("1:2".split(":"))`
    const node = withoutParentheses(valueNode);
    if (nodeTypeName(node) !== 'CallNode' || !node.receiver || node.block) return null;
    const name = String(node.name);
    const count = node.arguments_ ? node.arguments_.arguments_.length : 0;
    if (Object.prototype.hasOwnProperty.call(ARRAY_RESULT_METHODS, name)) {
        return ARRAY_RESULT_METHODS[name] === count ? {} : null;
    }
    if (name !== 'reverse' || count > 0) return null;
    const reverseOf = variableReadOf(node.receiver, attrReaders);
    return reverseOf ? { reverseOf } : arrayResultOf(node.receiver, attrReaders);
};

/**
 * The value of a prism string (`unescaped` of a symbol or a string).
 * @param {*} unescaped - The `unescaped` of the node.
 * @returns {string} The string.
 */
const unescapedValue = (unescaped) =>
    String(unescaped && typeof unescaped === 'object' ? unescaped.value : unescaped);

/**
 * The full name of a constant (`Foo`, `Foo::Bar`, `::Foo`), or null.
 * @param {?object} node - A ConstantReadNode or a ConstantPathNode.
 * @returns {?string} The name.
 */
const constantPath = (node) => {
    const type = nodeTypeName(node);
    if (type === 'ConstantReadNode') return String(node.name);
    if (type === 'ConstantPathNode') {
        return node.parent ? `${constantPath(node.parent)}::${node.name}` : `::${node.name}`;
    }
    return null;
};

/**
 * The statements directly in the body of a class or a module.
 * @param {object} node - A ClassNode or a ModuleNode.
 * @returns {Array<object>} The statements.
 */
const bodyStatements = (node) => (node.body && Array.isArray(node.body.body) ? node.body.body : []);

/**
 * Freeze plain objects and arrays deeply. Prism nodes in the tables are left as they are.
 * @param {*} value - A value.
 * @returns {*} The value.
 */
const deepFreeze = (value) => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    const proto = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return value;
    Object.values(value).forEach(deepFreeze);
    return Object.freeze(value);
};

/**
 * A read-only view of a Map (a frozen object cannot stop `Map#set`).
 * @param {Map} map - The map.
 * @returns {object} `{get, has, size}`.
 */
const readOnlyMap = (map) =>
    Object.freeze({
        get: (key) => map.get(key),
        has: (key) => map.has(key),
        get size() {
            return map.size;
        },
    });

/**
 * The names of the attributes of a class (`attr_accessor` / `attr_reader` / `attr_writer`).
 * @param {Array<Array<string>>} attrs - The name and the kind (`accessor`, `reader`, `writer`) of each.
 * @returns {object} The Sets `accessors` (`self.a += 1` changes `@a`), `readers` (`a` reads `@a`) and `setters`
 *   (`self.a = 1` sets `@a`).
 */
const attrNamesOfKinds = (attrs) => {
    const namesOf = (...kinds) => new Set(attrs.filter(([, kind]) => kinds.includes(kind)).map(([name]) => name));
    return {
        accessors: namesOf('accessor'),
        readers: namesOf('accessor', 'reader'),
        setters: namesOf('accessor', 'writer'),
    };
};

/**
 * The names of the attributes of the classes of a program. A module comes before the class that includes it, so
 * they are found before the walk.
 * @param {object} root - The root prism node.
 * @param {?object} includerAttrs - The attributes (name -> kind) of the class that includes the module of the
 *   program, when the module is read from another sprite.
 * @returns {object} The names (`attrNamesOfKinds`).
 */
const attrNamesOf = (root, includerAttrs) => {
    const statements = (root && root.statements && root.statements.body) || [];
    const attrs = statements
        .filter((stmt) => nodeTypeName(stmt) === 'ClassNode')
        .flatMap((stmt) => Object.entries(classStructureOf(stmt).attrs));
    return attrNamesOfKinds([...attrs, ...Object.entries(includerAttrs || {})]);
};

/**
 * Collect the uses of the variables (`variables`, `locals`).
 * @param {function(object): number} lineOf - The line of a node.
 * @param {?function(string): boolean} isProjectList - Whether the project has the list of a Ruby name
 *   (`@a` / `$a`) and no variable of that name, or null when an array that a method returns is kept as a
 *   string (Ruby version 1).
 * @param {object} attrNames - The names of the attributes (`attrNamesOf`).
 * @returns {object} `{enter, finish, unitStartedBy, unitOf}`.
 */
const variableCollector = (lineOf, isProjectList, attrNames) => {
    // The tables keyed by Ruby names have no prototype, so that `__proto__` or `constructor` is a
    // name like any other (issue #2034).
    const uses = Object.create(null);
    const localUses = { 0: Object.create(null) };
    const unitGroups = { 0: 0 };
    const unitOfNode = new Map();
    const unitOfEntered = new Map();
    // The names of the locals and parameters that each unit names (see LOCAL_NAME_NODE_TYPES)
    const namesOfUnit = { 0: new Set() };
    const firstUses = Object.create(null);
    const rubyNames = new Set();
    // The assignments of an array that a method returns (`arrayResultOf`), decided in `finish`
    const arrayResults = [];
    const arrayWrites = new Map();
    // The assignments of a value whose kind may depend on other variables (`@b = @a`, `@b = @a.reverse`),
    // decided in `decideStrings`
    const stringWrites = [];
    // Every `=`, to find the variables set to a value made from what the user types
    const valueWrites = [];
    // The names that are a variable for a command (`show_variable("@a")`) or a setter (`self.a = 1`)
    const variableNames = new Set();
    // Those that a setter that is not of an attribute sets to something else than a number
    const setterNames = new Set();
    // The names of the methods made with `def`
    const methodNames = new Set();
    // The names set to a number in `def initialize`, decided in `decideInitialNumbers`
    const initialNumbers = new Set();
    const unitsOfInitialize = new Set();
    let nextUnit = 1;

    const mark = (name, use, unit, node) => {
        if (!name) return;
        const key = String(name);
        if (!uses[key]) uses[key] = { ...EMPTY_USE };
        uses[key][use] = true;
        const isInstanceOrGlobal = key[0] === '$' || key[0] === '@';
        if (node && (use === 'list' || use === 'scalar') && isInstanceOrGlobal) {
            if (!firstUses[key]) firstUses[key] = Object.create(null);
            const line = lineOf(node);
            // The first in the order of the source on the earliest line.
            if (!firstUses[key][use] || line < firstUses[key][use].line) {
                firstUses[key][use] = { line, node };
            }
        }
        if (!isInstanceOrGlobal) {
            if (!localUses[unit][key]) localUses[unit][key] = { ...EMPTY_USE };
            localUses[unit][key][use] = true;
        }
    };

    /**
     * Take an assignment to a variable.
     * @param {object} node - The prism node of the assignment.
     * @param {string} name - The Ruby name of the variable.
     * @param {boolean} isValueWrite - Whether it is `=` (not `+=`).
     * @param {number} unit - The unit of locals.
     * @param {object} [value] - The prism node of the value.
     */
    const enterWrite = (node, name, isValueWrite, unit, value = node.value) => {
        const valueType = nodeTypeName(value);
        const result = isProjectList && isValueWrite ? arrayResultOf(value, attrNames.readers) : null;
        if (isValueWrite) valueWrites.push({ name, unit, value });
        if (result) {
            arrayResults.push({ name, unit, node, value, reverseOf: result.reverseOf || null });
        } else if (valueType === 'ArrayNode') {
            mark(name, 'list', unit, node);
        } else if (valueType === 'HashNode') {
            mark(name, 'hash', unit);
        } else {
            mark(name, 'scalar', unit, node);
            if (isValueWrite && unitsOfInitialize.has(unit) && NUMBER_NODE_TYPES.has(valueType)) {
                initialNumbers.add(name);
            } else if (isStringValueNode(value, attrNames.readers)) {
                mark(name, 'string', unit);
            } else if (isValueWrite || receiverVariableOf(value, attrNames.readers) || node.binaryOperator === '+') {
                stringWrites.push({ name, unit, value, isValueWrite });
            } else {
                mark(name, 'notString', unit);
            }
        }
    };

    const enter = (node, type, parent) => {
        const outerUnit = parent ? unitOfEntered.get(parent) : 0;
        let unit = outerUnit;
        // A method is a unit of its own. A block of the script (a call with `do ... end` outside any
        // method or other block) is a unit too, but it sees the locals of the script (unit 0).
        const startsUnit =
            type === 'DefNode' ||
            (type === 'CallNode' && outerUnit === 0 && nodeTypeName(node.block) === 'BlockNode');
        if (startsUnit) {
            unit = nextUnit++;
            unitGroups[unit] = type === 'DefNode' ? unit : 0;
            localUses[unit] = Object.create(null);
            namesOfUnit[unit] = new Set();
            unitOfNode.set(node, unit);
        }
        if (type === 'DefNode') {
            methodNames.add(String(node.name));
            if (String(node.name) === 'initialize') unitsOfInitialize.add(unit);
        }
        unitOfEntered.set(node, unit);
        if (LOCAL_NAME_NODE_TYPES.has(type)) namesOfUnit[unit].add(String(node.name));

        if (INSTANCE_OR_GLOBAL_NODE_TYPES.has(type)) rubyNames.add(String(node.name));
        if (VARIABLE_WRITE_NODE_TYPES.has(type)) {
            enterWrite(node, String(node.name), VALUE_WRITE_NODE_TYPES.has(type), unit);
        } else if (type === 'CallOperatorWriteNode') {
            // `self.a += x` of `attr_accessor :a` is `@a += x`. Without it, `self.x += 10` is a command.
            if (nodeTypeName(node.receiver) === 'SelfNode' && attrNames.accessors.has(String(node.readName))) {
                const name = `@${node.readName}`;
                rubyNames.add(name);
                enterWrite(node, name, false, unit);
            }
        } else if (type === 'MultiWriteNode') {
            (multiWritePairs(node) || []).forEach(({ target, value }) => {
                mark(target.name, 'scalar', unit, target);
                mark(target.name, isStringValueNode(value, attrNames.readers) ? 'string' : 'notString', unit);
            });
        } else if (type === 'CallNode' && !node.receiver && VARIABLE_NAME_COMMANDS.has(String(node.name))) {
            const args = node.arguments_ ? node.arguments_.arguments_ : [];
            args.filter((arg) => nodeTypeName(arg) === 'StringNode').forEach((arg) =>
                variableNames.add(unescapedValue(arg.unescaped)),
            );
        } else if (
            type === 'CallNode' &&
            nodeTypeName(node.receiver) === 'SelfNode' &&
            /^[A-Za-z_]\w*=$/.test(String(node.name))
        ) {
            const attrName = String(node.name).slice(0, -1);
            const setName = `@${attrName}`;
            const args = node.arguments_ ? node.arguments_.arguments_ : [];
            variableNames.add(setName);
            if (attrNames.setters.has(attrName)) {
                // `self.a = x` of `attr_accessor :a` is `@a = x`. Without it, `self.x = 10` is a command.
                rubyNames.add(setName);
                enterWrite(node, setName, true, unit, args[0]);
            } else if (!NUMBER_NODE_TYPES.has(nodeTypeName(withoutParentheses(args[0])))) {
                setterNames.add(setName);
            }
        } else if (
            type === 'CallNode' &&
            LIST_ONLY_METHODS.has(String(node.name)) &&
            VARIABLE_READ_NODE_TYPES.has(nodeTypeName(node.receiver))
        ) {
            const args = node.arguments_ ? node.arguments_.arguments_ : [];
            const keyType = args.length > 0 ? nodeTypeName(args[0]) : null;
            // `@a[:key] = 1` and `@a["key"] = 1` are a hash.
            if (!(String(node.name) === '[]=' && (keyType === 'SymbolNode' || keyType === 'StringNode'))) {
                mark(node.receiver.name, 'list', unit, node);
            }
        }
    };

    /**
     * A number that `def initialize` sets a variable to tells the kind of the variable only when nothing else
     * sets it: the generator writes `@w = 0` there for every variable of the sprite (issue #5357).
     */
    const decideInitialNumbers = () => {
        const isSetElsewhere = (name) => {
            const use = uses[name];
            if (use.string || use.notString || use.unknown || setterNames.has(name)) return true;
            return stringWrites.some((write) => write.name === name);
        };
        [...initialNumbers].filter((name) => !isSetElsewhere(name)).forEach((name) => mark(name, 'notString', 0));
    };

    /**
     * Decide whether each name set to a value that depends on other variables is set to a String (issues #5134
     * and #5153). The variables may depend on one another, so go on until nothing changes: a use is only added.
     * @param {function(string, number): Array<object>} usesOf - The uses of a name in a unit.
     */
    const decideStrings = (usesOf) => {
        const useIn = (unit) => (readNode) => {
            const name = String(readNode.name);
            const use = mergeUses(usesOf(name, unit));
            if (use) return use;
            return isProjectList && /^[@$]/.test(name) && isProjectList(name) ? { ...EMPTY_USE, list: true } : null;
        };
        const factsIn = (unit) => ({ useOf: useIn(unit), methodNames, attrReaders: attrNames.readers });
        /**
         * Mark the names set by some assignments until nothing changes.
         * @param {Array<object>} writes - The assignments.
         * @param {function(object): ?string} markOf - The use to mark for an assignment, or null for none now.
         */
        const markUntilStable = (writes, markOf) => {
            const done = writes.map(() => new Set());
            let changed = true;
            while (changed) {
                changed = false;
                for (let i = 0; i < writes.length; i++) {
                    const use = markOf(writes[i]);
                    if (use && !done[i].has(use)) {
                        done[i].add(use);
                        mark(writes[i].name, use, writes[i].unit);
                        changed = true;
                    }
                }
            }
        };
        markUntilStable(valueWrites, ({ unit, value }) => (isMadeFromInput(value, factsIn(unit)) ? 'input' : null));

        const markOfKind = ({ unit, value, isValueWrite }) => {
            if (isValueWrite && isProgramMethodValue(value, factsIn(unit))) return 'unknown';
            const kind = stringKindOf(value, factsIn(unit));
            // `@a += @b` joins only a String that is not made from what the user types
            if (kind === null || (kind === 'input' && !isValueWrite && !receiverVariableOf(value, attrNames.readers)))
                return 'notString';
            return kind === 'string' || kind === 'input' ? 'string' : null;
        };
        markUntilStable(stringWrites, markOfKind);
        // What is left depends on a variable that nothing tells about: a copy of it is not known either, and `+`
        // with it is the number `+`.
        markUntilStable(stringWrites, (write) => {
            const use = markOfKind(write);
            if (use) return use;
            return write.isValueWrite && stringKindOf(write.value, factsIn(write.unit)) === 'unknown'
                ? 'unknown'
                : 'notString';
        });
    };

    /**
     * Decide whether each name set to an array that a method returns is a list (issue #5039). It is a list
     * when every assignment of the name gives an array, and it is a variable as before when the code also
     * sets it to a string or a number (`@a = ""`), or `reverse` is of a string.
     */
    const decideArrayResults = () => {
        const isRubyName = (name) => name[0] === '$' || name[0] === '@';
        const usedInScript = new Set(arrayResults.filter(({ unit }) => unit === 0).map(({ name }) => name));
        // The units where a local of a name in a unit is the same local (see `locals`).
        const unitsOf = (name, unit) => {
            if (unitGroups[unit] !== 0) return [unit];
            if (unit !== 0 && !usedInScript.has(name) && !localUses[0][name]) return [unit];
            return Object.keys(unitGroups).filter((u) => unitGroups[u] === 0);
        };
        const keyOf = (name, unit) => (isRubyName(name) ? name : `${unitsOf(name, unit)[0]}:${name}`);
        const usesOf = (name, unit) =>
            isRubyName(name)
                ? [uses[name]].filter(Boolean)
                : unitsOf(name, unit)
                      .map((u) => localUses[u][name])
                      .filter(Boolean);
        const isUsedAs = (kind, name, unit) => usesOf(name, unit).some((use) => use[kind]);

        const results = arrayResults.map((result) => ({ ...result, key: keyOf(result.name, result.unit) }));
        const resultKeys = new Set(results.map(({ key }) => key));
        const candidates = new Set(
            results
                .filter(
                    ({ name, unit }) =>
                        !isUsedAs('scalar', name, unit) && !isUsedAs('hash', name, unit) && !variableNames.has(name),
                )
                .map(({ key }) => key),
        );
        const lists = new Set();
        const givesArray = ({ reverseOf, unit }) => {
            if (!reverseOf) return true;
            const name = String(reverseOf.name);
            const key = keyOf(name, unit);
            if (lists.has(key) || isUsedAs('list', name, unit)) return true;
            if (resultKeys.has(key) ? !candidates.has(key) : usesOf(name, unit).length > 0) return false;
            return isRubyName(name) && isProjectList(name);
        };
        // `reverse` of a name depends on the other names: take the names that have an array for sure, then
        // the ones that follow from them, and leave out a name with an assignment that gives no array, until
        // nothing changes.
        let size = -1;
        while (size !== candidates.size) {
            size = candidates.size;
            lists.clear();
            let found = -1;
            while (found !== lists.size) {
                found = lists.size;
                results
                    .filter((result) => candidates.has(result.key) && givesArray(result))
                    .forEach(({ key }) => lists.add(key));
            }
            results
                .filter((result) => !lists.has(result.key) || !givesArray(result))
                .forEach(({ key }) => {
                    candidates.delete(key);
                });
        }
        results.forEach((result) => {
            const { name, unit, node, value, key, reverseOf } = result;
            if (candidates.has(key)) {
                mark(name, 'list', unit, node);
                arrayWrites.set(node, true);
            } else {
                const isArray = !reverseOf || givesArray(result);
                if (isArray && nodeTypeName(node) === 'CallNode') {
                    // The array of `self.a = "1:2".split(":")` is kept as a text. The name is not marked as a
                    // variable, so that `a[0]` after it is the error, not the first letter of the text, and
                    // `a + "-"` joins.
                    mark(name, 'unknown', unit);
                    return;
                }
                mark(name, 'scalar', unit, node);
                if (isArray) {
                    mark(name, 'notString', unit);
                } else {
                    stringWrites.push({ name, unit, value, isValueWrite: true });
                }
            }
        });
        decideInitialNumbers();
        decideStrings(usesOf);
    };

    const finish = () => {
        decideArrayResults();
        // A local that the script outside the blocks does not use, and that its blocks use as
        // different things (a string in one event, a list in another), is a separate local in each
        // block: it gets a scope index for each block (`_localScopeIndex`).
        const kindOf = (use) => {
            if (use.list) return 'list';
            if (use.hash) return 'hash';
            return 'scalar';
        };
        const kindsOfName = Object.create(null);
        Object.keys(localUses).forEach((unit) => {
            if (Number(unit) === 0 || unitGroups[unit] !== 0) return;
            Object.keys(localUses[unit]).forEach((name) => {
                if (!kindsOfName[name]) kindsOfName[name] = new Set();
                kindsOfName[name].add(kindOf(localUses[unit][name]));
            });
        });
        const splitNames = Object.keys(kindsOfName)
            .filter((name) => kindsOfName[name].size > 1 && !localUses[0][name])
            .sort();

        const conflicts = Object.keys(firstUses)
            .filter((name) => firstUses[name].list && firstUses[name].scalar)
            .map((name) => ({
                kind: 'variableAndList',
                name,
                listLine: firstUses[name].list.line,
                variableLine: firstUses[name].scalar.line,
                node: firstUses[name].scalar.node,
            }))
            .sort((a, b) => a.variableLine - b.variableLine);

        return {
            variables: {
                uses,
                firstUses,
                rubyNames: [...rubyNames].sort(),
                arrayWrites: readOnlyMap(arrayWrites),
            },
            locals: { unitOfNode: readOnlyMap(unitOfNode), uses: localUses, groups: unitGroups, splitNames },
            errors: conflicts,
            namesOfUnit,
        };
    };

    // The unit of locals that a node starts (a method or a block of the script), or null.
    const unitStartedBy = (node) => (unitOfNode.has(node) ? unitOfNode.get(node) : null);
    // The unit of locals that a node (already entered) is in.
    const unitOf = (node) => unitOfEntered.get(node) || 0;

    return { enter, finish, unitStartedBy, unitOf };
};

/**
 * Decide the scope indexes of the locals (the `2` of `_a_2_`, `locals.scopeIndexOfDef` and
 * `locals.scopeIndexOfUnit`), in the order in which the conversion makes them: the script is 1;
 * each method that the conversion makes a definition of gets the next index, and so does each block
 * of the script whose locals are separate in each block (`splitNames`), when it names one of them.
 *
 * The conversion goes through the code in its order, except for a module: its methods are made
 * where a class includes it (before the body of the class), not where it is written. A method
 * with a receiver other than `self` and `def initialize` of a class are not made into definitions.
 *
 * A number of an instance or a global variable that has the name of a local of this code (`@_t_1_` and
 * `t`: the generator writes a local that is not one in Ruby any more so) is not used, or the two would
 * be one variable (issue #5338). The script gets the next number then too (`scopeIndexOfScript`).
 * @returns {object} `{enter, leave, finish}`.
 */
const scopeIndexCollector = () => {
    // In the order of the conversion: {def}, {unit} or {include} (the methods of a module)
    const sequence = [];
    const moduleDefs = Object.create(null);
    // The defs that come in a module or are `def initialize` of a class: not in `sequence` as they are
    const notInOrder = new Set();
    const isMadeIntoDefinition = (def) => !def.receiver || nodeTypeName(def.receiver) === 'SelfNode';

    const enter = (node, type, unit) => {
        if (type === 'ModuleNode') {
            const name = constantPath(node.constantPath);
            const defs = bodyStatements(node).filter((stmt) => nodeTypeName(stmt) === 'DefNode');
            defs.forEach((def) => notInOrder.add(def));
            if (!moduleDefs[name]) moduleDefs[name] = defs;
        } else if (type === 'ClassNode') {
            bodyStatements(node).forEach((stmt) => {
                const stmtType = nodeTypeName(stmt);
                if (stmtType === 'DefNode' && String(stmt.name) === 'initialize') notInOrder.add(stmt);
                const args = (stmt.arguments_ && stmt.arguments_.arguments_) || [];
                if (
                    stmtType === 'CallNode' &&
                    !stmt.receiver &&
                    String(stmt.name) === 'include' &&
                    args.length === 1 &&
                    nodeTypeName(args[0]) === 'ConstantReadNode'
                ) {
                    sequence.push({ include: String(args[0].name) });
                }
            });
        } else if (type === 'DefNode') {
            if (!notInOrder.has(node) && isMadeIntoDefinition(node)) sequence.push({ def: node });
        } else if (unit !== null) {
            sequence.push({ unit });
        }
    };

    const finish = ({ groups, splitNames }, namesOfUnit, rubyNames) => {
        const scopeIndexOfDef = new Map();
        const scopeIndexOfUnit = Object.create(null);
        const localNames = new Set(Object.values(namesOfUnit).flatMap((names) => [...names]));
        const usedIndexes = new Set(
            rubyNames
                .map((name) => name.match(HASH_LIST_OF_LOCAL_PATTERN) || name.match(NAME_OF_LOCAL_PATTERN))
                .filter((match) => match && localNames.has(match[1]))
                .map((match) => Number(match[2])),
        );
        let last = 0;
        const nextIndex = () => {
            do last++;
            while (usedIndexes.has(last));
            return last;
        };
        const scopeIndexOfScript = nextIndex();
        const numberDef = (def) => {
            if (!scopeIndexOfDef.has(def)) scopeIndexOfDef.set(def, nextIndex());
        };
        sequence.forEach((entry) => {
            if (entry.def) {
                numberDef(entry.def);
            } else if (entry.include) {
                // A module of another sprite is not in this code: the conversion numbers its methods
                // after the last index of this code (`_scopeIndexOfDef`).
                (moduleDefs[entry.include] || []).filter(isMadeIntoDefinition).forEach(numberDef);
            } else if (groups[entry.unit] === 0 && splitNames.some((name) => namesOfUnit[entry.unit].has(name))) {
                scopeIndexOfUnit[entry.unit] = nextIndex();
            }
        });
        return {
            scopeIndexOfDef: readOnlyMap(scopeIndexOfDef),
            scopeIndexOfUnit,
            scopeIndexOfScript,
            lastScopeIndex: last,
        };
    };

    return { enter, finish };
};

/**
 * Count the calls whose value is used, by name (`procedures.valueCallCounts`). The converter uses
 * the count of a method made with `def` to name the variables that keep its return values
 * (`@_return_foo_1_`).
 * @returns {object} `{enter, finish}`.
 */
const valueCallCounter = () => {
    // Keyed by method names: no prototype, so that a method named `constructor` counts (issue #2034).
    const counts = Object.create(null);
    // node -> STATEMENT or VALUE; a node without one is not looked at (its children neither).
    const roleOf = new Map();
    const setRole = (child, role) => {
        if (nodeTypeName(child)) roleOf.set(child, role);
    };
    const setRoleOfEach = (children, role) => {
        if (children && typeof children.forEach === 'function') children.forEach((c) => setRole(c, role));
    };
    const argumentsOf = (node) => (node.arguments_ && node.arguments_.arguments_) || null;

    const enter = (node, type, parent) => {
        const role = parent ? roleOf.get(node) : STATEMENT;
        if (!role) return;
        if (role === VALUE) {
            if (type === 'CallNode') {
                const name = node.name && String(node.name);
                if (name) counts[name] = (counts[name] || 0) + 1;
                setRole(node.receiver, VALUE);
                setRoleOfEach(argumentsOf(node), VALUE);
            } else if (type === 'StatementsNode') {
                setRoleOfEach(node.body, VALUE);
            } else {
                setRoleOfEach(childNodesOf(node), VALUE);
            }
            return;
        }
        // `super(foo(1), foo(2))` too: its arguments are values, as those of any other call (issue #5267).
        if (type === 'CallNode' || type === 'SuperNode') {
            setRoleOfEach(argumentsOf(node), VALUE);
            if (node.block && node.block.body) setRole(node.block.body, STATEMENT);
            setRole(node.receiver, VALUE);
        } else if (CONDITION_NODE_TYPES.has(type)) {
            setRole(node.predicate, VALUE);
            [node.statements, node.subsequent, node.elseClause].forEach((c) => setRole(c, STATEMENT));
        } else if (type === 'CaseNode') {
            // The subject and the values of `when` are compared as values (issue #5115).
            setRole(node.predicate, VALUE);
            [...node.conditions, node.elseClause].forEach((c) => setRole(c, STATEMENT));
        } else if (type === 'WhenNode') {
            setRoleOfEach(node.conditions, VALUE);
            setRole(node.statements, STATEMENT);
        } else if (VALUE_WRITE_NODE_TYPES.has(type) || OPERATOR_WRITE_NODE_TYPES.has(type)) {
            setRole(node.value, VALUE);
        } else if (type === 'ReturnNode') {
            setRoleOfEach(argumentsOf(node), VALUE);
        } else if (type === 'ArrayNode' || type === 'HashNode') {
            // The elements of a literal on a line alone (`[foo(1)]`) are values too (issue #5275).
            setRoleOfEach(childNodesOf(node), VALUE);
        } else {
            // Every child, so that no kind of node hides a call (the `when` of a `case`, issue #2014).
            setRoleOfEach(childNodesOf(node), STATEMENT);
        }
    };

    return { enter, finish: () => counts };
};

// The nodes that are a value by themselves, as the last line of a method (issue #5230)
const LAST_VALUE_NODE_TYPES = new Set([
    ...VARIABLE_READ_NODE_TYPES,
    ...STRING_VALUE_NODE_TYPES,
    'IntegerNode',
    'FloatNode',
    'SymbolNode',
    'TrueNode',
    'FalseNode',
    'NilNode',
    'AndNode',
    'OrNode',
]);

// The calls on a receiver that give a value and do nothing else. A call that is not here (a command, or a
// value that is missing) only leaves the method as it was: one that is not known to return a value yet.
const VALUE_METHODS = new Set([
    ...['+', '-', '*', '/', '%', '**', '-@', '!', '==', '!=', '<', '>', '<=', '>=', '=~', '[]'],
    ...['to_s', 'to_i', 'to_f', 'upcase', 'downcase', 'gsub', 'join', 'reverse', 'length', 'size', 'include?'],
    ...['round', 'abs', 'floor', 'ceil', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'log10', 'exp'],
    ...['empty?', 'first', 'last', 'index', 'max', 'min', 'sort', 'key?', 'keys', 'values'],
]);

/**
 * Whether the last line of a method is a value, which the method returns (`x + 1`), as far as the code tells.
 * A call of another method (`g(2)`) is not told: after other lines, its value is not returned (`my-blocks.js`).
 * @param {object} defNode - The DefNode.
 * @returns {boolean} true if it is.
 */
const endsWithValue = (defNode) => {
    const node = withoutParentheses(bodyStatements(defNode).slice(-1)[0]);
    const type = nodeTypeName(node);
    if (LAST_VALUE_NODE_TYPES.has(type)) return true;
    return type === 'CallNode' && Boolean(node.receiver) && !node.block && VALUE_METHODS.has(String(node.name));
};

/**
 * Collect the methods made with `def` (`procedures.definitions`). `ofNode` finds the entry of a
 * DefNode, which `my-blocks.js` reads when it converts the def.
 * @param {function(object): number} lineOf - The line of a node.
 * @param {function(object): number} unitOf - The unit of locals that a node is in.
 * @param {function(object): ?number} unitStartedBy - The unit of locals that a DefNode starts.
 * @param {Set<string>} attrReaders - The names of the attributes that can be read.
 * @returns {object} `{enter, leave, finish}`. `finish` takes a function that tells whether a name in a unit
 *   of locals is a list.
 */
const definitionCollector = (lineOf, unitOf, unitStartedBy, attrReaders) => {
    const definitions = [];
    // The values that the methods return and that may be the array of a method (`returnsArray`)
    const returnedArrays = [];
    const collectReturnedArray = (definition, valueNode, unit) => {
        const result = valueNode ? arrayResultOf(valueNode, attrReaders) : null;
        if (result) returnedArrays.push({ definition, reverseOf: result.reverseOf || null, unit });
    };
    const ofNode = new Map();
    const open = [];
    // The arguments of the calls of methods, by the name of the method (`callArguments`): which
    // parameter may get an array (issue #2665, `_listParameterIndexes`).
    const callArguments = Object.create(null);
    // The names of the parameters of the open blocks (`|a|`), and null for an open method: a method
    // does not see the parameters of the blocks around it.
    const openBlockParameters = [];
    const isBlockParameter = (name) => {
        for (let i = openBlockParameters.length - 1; i >= 0 && openBlockParameters[i]; i--) {
            if (openBlockParameters[i].includes(name)) return true;
        }
        return false;
    };
    const collectCallArguments = (node, current) => {
        const receiverType = nodeTypeName(node.receiver);
        if (node.receiver && receiverType !== 'SelfNode') return;
        const args = node.arguments_ ? node.arguments_.arguments_ : [];
        if (args.length === 0 || node.block) return;
        const name = String(node.name);
        if (!callArguments[name]) callArguments[name] = [];
        callArguments[name].push({
            node,
            args: args.map((arg) => {
                const argType = nodeTypeName(arg);
                if (argType === 'InstanceVariableReadNode' || argType === 'GlobalVariableReadNode') {
                    return { rubyName: String(arg.name) };
                }
                if (argType !== 'LocalVariableReadNode') return { other: true };
                const localName = String(arg.name);
                // An item given to a block (`|a|`) is not the array `a` outside the block
                if (isBlockParameter(localName)) return { other: true };
                // A parameter of the method that the call is in (`goukei(data)` in `def heikin(data)`)
                if (current && current.requireds.includes(localName)) {
                    return { parameter: { method: current.name, index: current.requireds.indexOf(localName) } };
                }
                // Whether the local is an array is in `locals.uses` of the unit (issue #3542)
                return { local: { name: localName, unit: unitOf(node) } };
            }),
        });
    };
    const enter = (node, type) => {
        if (type === 'DefNode') {
            const params = node.parameters;
            const names = (list) => (list || []).map((p) => String(p.name));
            const definition = {
                name: String(node.name),
                line: lineOf(node),
                onSelf: nodeTypeName(node.receiver) === 'SelfNode',
                requireds: names(params && params.requireds),
                optionals: names(params && params.optionals),
                returnsValue: false,
                hasReturn: false,
                returnsArray: false,
                endsWithValue: endsWithValue(node),
                usesSuper: false,
                calls: [],
                node,
            };
            definitions.push(definition);
            collectReturnedArray(definition, bodyStatements(node).slice(-1)[0], unitStartedBy(node));
            ofNode.set(node, definition);
            open.push(definition);
            openBlockParameters.push(null);
            return;
        }
        if (type === 'BlockNode') {
            const params = node.parameters && node.parameters.parameters;
            openBlockParameters.push(((params && params.requireds) || []).map((p) => String(p.name)));
        }
        const current = open[open.length - 1];
        if (type === 'CallNode') collectCallArguments(node, current);
        if (!current) return;
        if (type === 'CallNode') {
            const name = String(node.name);
            const isOwn = !node.receiver || nodeTypeName(node.receiver) === 'SelfNode';
            if (isOwn && !current.calls.includes(name)) current.calls.push(name);
        } else if (type === 'ReturnNode') {
            // Any `return` (a bare one too) sets `_return_<name>_`, so the method returns a value and
            // its definition starts by resetting that variable (`@ruby:return:<name>:initialize`).
            current.hasReturn = true;
            const values = node.arguments_ ? node.arguments_.arguments_ : [];
            if (values.length > 0) current.returnsValue = true;
            if (values.length === 1) collectReturnedArray(current, values[0], unitOf(node));
        } else if (type === 'SuperNode' || type === 'ForwardingSuperNode') {
            current.usesSuper = true;
        }
    };
    const leave = (node, type) => {
        if (type === 'DefNode') open.pop();
        if (type === 'DefNode' || type === 'BlockNode') openBlockParameters.pop();
    };
    const finish = (isList) => {
        returnedArrays.forEach(({ definition, reverseOf, unit }) => {
            // `reverse` of a variable gives an array only when the variable is a list
            if (!reverseOf || isList(String(reverseOf.name), unit)) definition.returnsArray = true;
        });
        return { definitions, ofNode: readOnlyMap(ofNode), callArguments };
    };
    return { enter, leave, finish };
};

/**
 * Collect the classes and the modules (`classes`): the facts that `class-visitor.js` and
 * `module-visitor.js` read before converting the body, and the structure that they convert
 * (`structure`, `class-analysis.js`). `ofNode` finds the entry of a ClassNode / ModuleNode.
 * @param {function(object): number} lineOf - The line of a node.
 * @returns {object} `{enter, finish}`.
 */
const classCollector = (lineOf) => {
    const classes = [];
    const modules = [];
    const ofNode = new Map();
    const methodsOf = (node) =>
        bodyStatements(node)
            .filter((stmt) => nodeTypeName(stmt) === 'DefNode' && !stmt.receiver)
            .map((stmt) => String(stmt.name));
    const enter = (node, type) => {
        if (type === 'ClassNode') {
            const structure = classStructureOf(node);
            const includes = [];
            bodyStatements(node).forEach((stmt) => {
                if (nodeTypeName(stmt) !== 'CallNode' || stmt.receiver) return;
                const args = (stmt.arguments_ && stmt.arguments_.arguments_) || [];
                if (
                    String(stmt.name) === 'include' &&
                    args.length === 1 &&
                    nodeTypeName(args[0]) === 'ConstantReadNode'
                ) {
                    includes.push(String(args[0].name));
                }
            });
            const methods = methodsOf(node);
            classes.push({
                name: constantPath(node.constantPath),
                superclass: constantPath(node.superclass),
                line: lineOf(node),
                attrs: structure.attrs,
                includes,
                methods,
                hasInitialize: methods.includes('initialize'),
                node,
                structure,
            });
            ofNode.set(node, classes[classes.length - 1]);
        } else if (type === 'ModuleNode') {
            modules.push({
                name: constantPath(node.constantPath),
                line: lineOf(node),
                methods: methodsOf(node),
                node,
                structure: moduleStructureOf(node),
            });
            ofNode.set(node, modules[modules.length - 1]);
        }
    };
    return { enter, finish: () => ({ classes, modules, ofNode: readOnlyMap(ofNode) }) };
};

/**
 * Analyze a prism tree before converting it: walk it once and decide the facts that the
 * conversion needs. The result is frozen (the conversion must not change it).
 *
 * - `variables`: how the code uses each Ruby name (`@a` / `$a` / `a`): `uses[name]` is
 *   `{list, scalar, hash, string, notString, unknown, input}`; `firstUses[name]` is the earliest line (and node)
 *   where an instance or a global variable is used as a list / a scalar; `rubyNames` the names of
 *   the instance and global variables that the code reads or sets; `arrayWrites` has the assignments that
 *   set a list to the array that a method returns (`@a = "1:2".split(":")`, issue #5039).
 * - `locals`: the units of local variables: `unitOfNode` (the node that starts a unit -> its id),
 *   `uses[unit][name]`, `groups[unit]` (whose locals the unit sees: itself for a method, 0 for a
 *   block of the script) and `splitNames` (locals that are separate in each block of the script).
 * - `procedures`: `valueCallCounts[name]` (calls whose value is used),
 *   `definitions` (the methods made with `def`: the parameters, whether a `return` is in the body
 *   (`hasReturn`), whether one returns a value (`returnsValue`), whether the last line is a value
 *   (`endsWithValue`), whether one returns the array of a method (`returnsArray`) and the names that the body calls without a receiver (`calls`)), `ofNode` (a DefNode -> its entry) and `callArguments[name]` (the calls of a
 *   method and what each argument is: an instance or a global variable, a parameter of the method that
 *   the call is in, another local (its name and its unit), or something else).
 * - `classes`: `classes` and `modules`, with what is directly in their bodies and their
 *   `structure` (`class-analysis.js`), and `ofNode` (a ClassNode / ModuleNode -> its entry).
 * - `symbols`: every symbol that the code writes (`:name`), the candidates of `$_symbols_`.
 * - `errors`: what is wrong before converting: one `@a` used as both a variable and a list,
 *   earliest line first (the converter reports the first one).
 * @param {object} root - The root prism node (`parse(...).value`).
 * @param {object} options - Options.
 * @param {string} options.source - The Ruby source of the tree (to find the lines).
 * @param {?function(string): boolean} options.isProjectList - See `variableCollector`.
 * @param {?object} options.includerAttrs - See `attrNamesOf`.
 * @returns {object} The frozen `Analysis`.
 */
const analyze = (root, { source, isProjectList = null, includerAttrs = null }) => {
    const findLine = lineFinderOf(source || '');
    const lineOf = (node) =>
        node && node.location && typeof node.location.startOffset === 'number'
            ? findLine(node.location.startOffset)
            : 1;
    const attrNames = attrNamesOf(root, includerAttrs);
    const variables = variableCollector(lineOf, isProjectList, attrNames);
    const calls = valueCallCounter();
    const definitions = definitionCollector(lineOf, variables.unitOf, variables.unitStartedBy, attrNames.readers);
    const classes = classCollector(lineOf);
    const scopeIndexes = scopeIndexCollector();
    const symbols = new Set();

    forEachNode(root, {
        enter(node, type, parent) {
            variables.enter(node, type, parent);
            calls.enter(node, type, parent);
            definitions.enter(node, type, parent);
            classes.enter(node, type, parent);
            scopeIndexes.enter(node, type, variables.unitStartedBy(node));
            if (type === 'SymbolNode') symbols.add(`:${unescapedValue(node.unescaped)}`);
        },
        leave(node, type) {
            definitions.leave(node, type);
        },
    });

    const { variables: variableTable, locals, errors, namesOfUnit } = variables.finish();
    const isList = (name, unit) => {
        const isRubyName = /^[@$]/.test(name);
        const use = isRubyName ? variableTable.uses[name] : (locals.uses[unit] || {})[name];
        return use ? use.list : isRubyName && Boolean(isProjectList) && isProjectList(name);
    };
    return deepFreeze({
        variables: variableTable,
        locals: { ...locals, ...scopeIndexes.finish(locals, namesOfUnit, variableTable.rubyNames) },
        procedures: { valueCallCounts: calls.finish(), ...definitions.finish(isList) },
        classes: classes.finish(),
        symbols: [...symbols].sort(),
        errors,
    });
};

export {
    analyze,
    attrNamesOfKinds,
    EMPTY_USE,
    isJoinOfKinds,
    mergeUses,
    multiWritePairs,
    stringKindOf,
    stringKindOfUse,
};
