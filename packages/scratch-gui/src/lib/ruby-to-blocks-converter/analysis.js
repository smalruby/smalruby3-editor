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
// The methods that say the name of a symbol (`looks.js`).
const SAY_METHODS = new Set(['say', 'think', 'print', 'puts', 'p']);
const HASH_LIST_METHODS = new Set(['keys', 'values']);
// Nodes that give a name a value that is not written beside it: `a` of `a, b = 1, 2`, `for a in`, `def foo(a)` and `|a|`.
const NAME_WITHOUT_VALUE_NODE_TYPES = new Set([
    ...['LocalVariableTargetNode', 'InstanceVariableTargetNode', 'GlobalVariableTargetNode'],
    ...['RequiredParameterNode', 'OptionalParameterNode', 'BlockLocalVariableNode'],
]);
const STRING_VALUE_NODE_TYPES = new Set(['StringNode', 'InterpolatedStringNode']);
// Calls whose value is always a String (issue #1659): `gets` / `answer` (no receiver), and `x.to_s`.
// `console.gets` is also one (`isConsoleReceiver`, issue #2610).
const STRING_CALLS_WITHOUT_RECEIVER = new Set(['gets', 'answer']);
// The variables a multiple assignment can set, and the kind of each (issue #1814).
const MULTI_WRITE_TARGET_SCOPES = {
    LocalVariableTargetNode: 'local',
    InstanceVariableTargetNode: 'instance',
    GlobalVariableTargetNode: 'global',
};
// The values of a multiple assignment that becomes one assignment for each variable: literals only,
// so that setting the variables one by one is the same as setting them together.
const MULTI_WRITE_LITERAL_TYPES = new Set(['IntegerNode', 'FloatNode', 'StringNode', 'TrueNode', 'FalseNode']);
// How the code uses a name. `string` / `notString`: set to a String / to another value, and
// `symbol` / `notSymbol`: set to a symbol of the code (`:a`) / to another value. `arrayLiteral`: set to
// `[...]`, and not only used with a method of a list, which `list` also tells (issue #4782).
const EMPTY_USE = Object.freeze({
    list: false,
    arrayLiteral: false,
    scalar: false,
    hash: false,
    string: false,
    notString: false,
    symbol: false,
    notSymbol: false,
});

// Where a call is counted as a call whose value is used (see `procedures`): the places that the
// conversion visits as values.
const VALUE_WRITE_NODE_TYPES = new Set([
    'LocalVariableWriteNode',
    'InstanceVariableWriteNode',
    'GlobalVariableWriteNode',
]);
// The lines of `def initialize` of a class (`initializeStructureOf` of `class-analysis.js`).
const INITIALIZE_WRITE_NODE_TYPES = new Set(['InstanceVariableWriteNode', 'GlobalVariableWriteNode']);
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
 * Whether a prism node is a value that is always a String: a string literal, `gets`, `answer`,
 * `console.gets` (`【外部からの入力】` of the Japanese mode),
 * `x.to_s`, or `x + "literal"` (so `a = a + "x"` keeps `a` a String, issue #1659).
 * @param {object} node - The prism node of the value.
 * @returns {boolean} true if the value is a String.
 */
const isStringValueNode = (node) => {
    const type = nodeTypeName(node);
    if (STRING_VALUE_NODE_TYPES.has(type)) return true;
    if (type !== 'CallNode') return false;
    const name = String(node.name);
    const args = node.arguments_ ? node.arguments_.arguments_ : [];
    if (node.block) return false;
    if (name === '+' && node.receiver && args.length === 1) {
        return STRING_VALUE_NODE_TYPES.has(nodeTypeName(args[0]));
    }
    if (args.length > 0) return false;
    if (name === 'to_s') return true;
    if (name === 'gets' && isConsoleReceiver(node.receiver)) return true;
    return !node.receiver && STRING_CALLS_WITHOUT_RECEIVER.has(name);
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
 * The hash and the method of a value that is the keys or the values of a hash (`@h.keys`, issue #4935).
 * @param {object} node - The prism node of the value.
 * @returns {?{hash: string, method: string}} The Ruby name of the hash and `keys` or `values`, or null.
 */
const hashListOf = (node) =>
    nodeTypeName(node) === 'CallNode' &&
    HASH_LIST_METHODS.has(String(node.name)) &&
    !node.arguments_ &&
    !node.block &&
    VARIABLE_READ_NODE_TYPES.has(nodeTypeName(node.receiver))
        ? { hash: String(node.receiver.name), method: String(node.name) }
        : null;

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
 * The symbols directly in a node that are values: set to a variable or a hash, a side of `==`, the
 * subject of `case`, a value of `when`, said, or the receiver of `:a.to_s`. The conversion puts only
 * these in `$_symbols_`: a key of a hash, the name of an event and the name of `attr_accessor` are
 * symbols with no place there.
 * @param {object} node - A prism node.
 * @param {string} type - The type of the node.
 * @returns {Array<object>} The SymbolNodes.
 */
const symbolValuesOf = (node, type) => {
    let values = [];
    if (VARIABLE_WRITE_NODE_TYPES.has(type) || type === 'AssocNode') {
        values = [node.value];
    } else if (type === 'CallNode') {
        const name = String(node.name);
        const args = node.arguments_ ? node.arguments_.arguments_ : [];
        values = [node.receiver];
        if (SAY_METHODS.has(name)) {
            values.push(...args);
        } else if (name.endsWith('=')) {
            // A comparison, `self.s = :a`, and `@h[:k] = :a`, whose last argument is the value
            values.push(args[args.length - 1]);
        }
    } else if (type === 'CaseNode') {
        values = [node.predicate];
    } else if (type === 'WhenNode') {
        values = [...node.conditions];
    }
    return values.filter((value) => nodeTypeName(value) === 'SymbolNode');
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
 * Collect the uses of the variables (`variables`, `locals`).
 * @param {function(object): number} lineOf - The line of a node.
 * @returns {object} `{enter, finish, unitStartedBy, unitOf}`.
 */
const variableCollector = (lineOf) => {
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
    // The lines that set a variable in `def initialize` of a class to a number that can be the place of
    // a symbol, and the largest number of each variable (issue #4740)
    const initialNumberNodes = new Set();
    const initialNumbers = Object.create(null);
    // What `self.s = ...` sets. It sets `@s` only with `attr_accessor :s`: `self.x = 1` is a motion block.
    const selfSetters = Object.create(null);
    // The names that are set only to the keys or the values of one hash (`hashListOf`), or null for the others.
    // Only for the words of an error (issue #4935).
    const hashLists = Object.create(null);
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

    // What kind of value a name is set to. `+=` and the like (`isWrite` false) make another value.
    const markValue = (name, value, unit, isWrite = true) => {
        mark(name, isStringValueNode(value) ? 'string' : 'notString', unit);
        mark(name, isWrite && nodeTypeName(value) === 'SymbolNode' ? 'symbol' : 'notSymbol', unit);
    };

    const markHashList = (name, hashList) => {
        const key = String(name);
        const known = hashLists[key];
        const isSame =
            hashList &&
            (typeof known === 'undefined' ||
                (known && known.hash === hashList.hash && known.method === hashList.method));
        hashLists[key] = isSame ? hashList : null;
    };

    const collectInitialNumbers = (classNode) => {
        bodyStatements(classNode)
            .filter((stmt) => nodeTypeName(stmt) === 'DefNode' && String(stmt.name) === 'initialize')
            .flatMap(bodyStatements)
            .filter((stmt) => INITIALIZE_WRITE_NODE_TYPES.has(nodeTypeName(stmt)))
            .filter(({ value }) => nodeTypeName(value) === 'IntegerNode' && value.value >= 0)
            .forEach((stmt) => initialNumberNodes.add(stmt));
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
        unitOfEntered.set(node, unit);
        if (LOCAL_NAME_NODE_TYPES.has(type)) namesOfUnit[unit].add(String(node.name));

        if (INSTANCE_OR_GLOBAL_NODE_TYPES.has(type)) rubyNames.add(String(node.name));
        if (type === 'ClassNode') collectInitialNumbers(node);
        if (VARIABLE_WRITE_NODE_TYPES.has(type)) {
            markHashList(node.name, type.endsWith('VariableWriteNode') ? hashListOf(node.value) : null);
        } else if (NAME_WITHOUT_VALUE_NODE_TYPES.has(type)) {
            markHashList(node.name, null);
        }
        if (initialNumberNodes.has(node)) {
            // The generator writes the value that the variable has now, and a symbol is a number there.
            // Whether it is one is decided with the number of the symbols (`_readsSymbolOnlyVariable`).
            const name = String(node.name);
            mark(name, 'scalar', unit, node);
            mark(name, 'notString', unit);
            initialNumbers[name] = Math.max(initialNumbers[name] || 0, Number(node.value.value));
        } else if (VARIABLE_WRITE_NODE_TYPES.has(type)) {
            const valueType = nodeTypeName(node.value);
            if (valueType === 'ArrayNode') {
                mark(node.name, 'list', unit, node);
                mark(node.name, 'arrayLiteral', unit);
            } else if (valueType === 'HashNode') {
                mark(node.name, 'hash', unit);
            } else {
                mark(node.name, 'scalar', unit, node);
                markValue(node.name, node.value, unit, type.endsWith('VariableWriteNode'));
            }
        } else if (type === 'MultiWriteNode') {
            (multiWritePairs(node) || []).forEach(({ target, value }) => {
                mark(target.name, 'scalar', unit, target);
                markValue(target.name, value, unit);
            });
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
        } else if (type === 'BlockParametersNode' && node.parameters) {
            // `3.times do |s|`: the conversion reads the parameter by the same name as a local `s`, and it
            // is a number or an item of a list, so `s` is not a name that has only symbols.
            node.parameters.requireds.forEach((param) => mark(param.name, 'notSymbol', unit));
        } else if (type === 'CallNode' && nodeTypeName(node.receiver) === 'SelfNode') {
            const setter = /^([^=!<>[]+)=$/.exec(String(node.name));
            const args = node.arguments_ ? node.arguments_.arguments_ : [];
            if (setter && args.length === 1) {
                const name = setter[1];
                if (!selfSetters[name]) selfSetters[name] = { symbol: false, notSymbol: false };
                selfSetters[name][nodeTypeName(args[0]) === 'SymbolNode' ? 'symbol' : 'notSymbol'] = true;
            }
        }
    };

    const finish = () => {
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
                const use = localUses[unit][name];
                // Only a parameter of a block (`|s|`): the unit does not set a local of the name
                if (!use.list && !use.hash && !use.scalar) return;
                if (!kindsOfName[name]) kindsOfName[name] = new Set();
                kindsOfName[name].add(kindOf(use));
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
            variables: { uses, firstUses, rubyNames: [...rubyNames].sort(), initialNumbers, selfSetters, hashLists },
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

    const finish = ({ groups, splitNames }, namesOfUnit) => {
        const scopeIndexOfDef = new Map();
        const scopeIndexOfUnit = Object.create(null);
        let last = 1;
        const numberDef = (def) => {
            if (!scopeIndexOfDef.has(def)) scopeIndexOfDef.set(def, ++last);
        };
        sequence.forEach((entry) => {
            if (entry.def) {
                numberDef(entry.def);
            } else if (entry.include) {
                // A module of another sprite is not in this code: the conversion numbers its methods
                // after the last index of this code (`_scopeIndexOfDef`).
                (moduleDefs[entry.include] || []).filter(isMadeIntoDefinition).forEach(numberDef);
            } else if (groups[entry.unit] === 0 && splitNames.some((name) => namesOfUnit[entry.unit].has(name))) {
                scopeIndexOfUnit[entry.unit] = ++last;
            }
        });
        return { scopeIndexOfDef: readOnlyMap(scopeIndexOfDef), scopeIndexOfUnit, lastScopeIndex: last };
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
        if (type === 'CallNode') {
            setRoleOfEach(argumentsOf(node), VALUE);
            if (node.block && node.block.body) setRole(node.block.body, STATEMENT);
            setRole(node.receiver, VALUE);
        } else if (CONDITION_NODE_TYPES.has(type)) {
            setRole(node.predicate, VALUE);
            [node.statements, node.subsequent, node.elseClause].forEach((c) => setRole(c, STATEMENT));
        } else if (VALUE_WRITE_NODE_TYPES.has(type)) {
            setRole(node.value, VALUE);
        } else if (type === 'ReturnNode') {
            setRoleOfEach(argumentsOf(node), VALUE);
        } else {
            // Every child, so that no kind of node hides a call (the `when` of a `case`, issue #2014).
            setRoleOfEach(childNodesOf(node), STATEMENT);
        }
    };

    return { enter, finish: () => counts };
};

/**
 * Collect the methods made with `def` (`procedures.definitions`). `ofNode` finds the entry of a
 * DefNode, which `my-blocks.js` reads when it converts the def.
 * @param {function(object): number} lineOf - The line of a node.
 * @param {function(object): number} unitOf - The unit of locals that a node is in.
 * @returns {object} `{enter, leave, finish}`.
 */
const definitionCollector = (lineOf, unitOf) => {
    const definitions = [];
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
                usesSuper: false,
                node,
            };
            definitions.push(definition);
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
        if (type === 'ReturnNode') {
            // Any `return` (a bare one too) sets `_return_<name>_`, so the method returns a value and
            // its definition starts by resetting that variable (`@ruby:return:<name>:initialize`).
            current.hasReturn = true;
            if (node.arguments_ && node.arguments_.arguments_.length > 0) current.returnsValue = true;
        } else if (type === 'SuperNode' || type === 'ForwardingSuperNode') {
            current.usesSuper = true;
        }
    };
    const leave = (node, type) => {
        if (type === 'DefNode') open.pop();
        if (type === 'DefNode' || type === 'BlockNode') openBlockParameters.pop();
    };
    return { enter, leave, finish: () => ({ definitions, ofNode: readOnlyMap(ofNode), callArguments }) };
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
            const attrs = Object.create(null);
            const includes = [];
            bodyStatements(node).forEach((stmt) => {
                if (nodeTypeName(stmt) !== 'CallNode' || stmt.receiver) return;
                const name = String(stmt.name);
                const args = (stmt.arguments_ && stmt.arguments_.arguments_) || [];
                if (name === 'attr_accessor' || name === 'attr_reader' || name === 'attr_writer') {
                    args.forEach((arg) => {
                        if (nodeTypeName(arg) === 'SymbolNode') {
                            attrs[unescapedValue(arg.unescaped)] = name.replace('attr_', '');
                        }
                    });
                } else if (name === 'include' && args.length === 1 && nodeTypeName(args[0]) === 'ConstantReadNode') {
                    includes.push(String(args[0].name));
                }
            });
            const methods = methodsOf(node);
            classes.push({
                name: constantPath(node.constantPath),
                superclass: constantPath(node.superclass),
                line: lineOf(node),
                attrs,
                includes,
                methods,
                hasInitialize: methods.includes('initialize'),
                node,
                structure: classStructureOf(node),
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
 *   `{list, arrayLiteral, scalar, hash, string, notString, symbol, notSymbol}`; `firstUses[name]` is the earliest
 *   line (and node) where an instance or a global variable is used as a list / a scalar; `rubyNames` the names of
 *   the instance and global variables that the code reads or sets; `initialNumbers[name]` the largest
 *   whole number (0 or more) that `def initialize` of a class sets. It can be the place of a symbol, so it
 *   is not counted as `notSymbol`. `selfSetters[name]` is `{symbol, notSymbol}` of `self.name = ...`.
 * - `locals`: the units of local variables: `unitOfNode` (the node that starts a unit -> its id),
 *   `uses[unit][name]`, `groups[unit]` (whose locals the unit sees: itself for a method, 0 for a
 *   block of the script) and `splitNames` (locals that are separate in each block of the script).
 * - `procedures`: `valueCallCounts[name]` (calls whose value is used),
 *   `definitions` (the methods made with `def`: the parameters, whether a `return` is in the body
 *   (`hasReturn`) and whether one returns a value (`returnsValue`)), `ofNode` (a DefNode -> its
 *   entry) and `callArguments[name]` (the calls of a method and what each argument is: an instance or
 *   a global variable, a parameter of the method that the call is in, another local (its name and
 *   its unit), or something else).
 * - `classes`: `classes` and `modules`, with what is directly in their bodies and their
 *   `structure` (`class-analysis.js`), and `ofNode` (a ClassNode / ModuleNode -> its entry).
 * - `symbols`: the symbols that the code uses as values (`:name`), which the conversion puts in
 *   `$_symbols_` (`symbolValuesOf`).
 * - `errors`: what is wrong before converting: one `@a` used as both a variable and a list,
 *   earliest line first (the converter reports the first one).
 * @param {object} root - The root prism node (`parse(...).value`).
 * @param {object} options - Options.
 * @param {string} options.source - The Ruby source of the tree (to find the lines).
 * @returns {object} The frozen `Analysis`.
 */
const analyze = (root, { source }) => {
    const findLine = lineFinderOf(source || '');
    const lineOf = (node) =>
        node && node.location && typeof node.location.startOffset === 'number'
            ? findLine(node.location.startOffset)
            : 1;
    const variables = variableCollector(lineOf);
    const calls = valueCallCounter();
    const definitions = definitionCollector(lineOf, variables.unitOf);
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
            symbolValuesOf(node, type).forEach((symbol) => symbols.add(`:${unescapedValue(symbol.unescaped)}`));
        },
        leave(node, type) {
            definitions.leave(node, type);
        },
    });

    const { variables: variableTable, locals, errors, namesOfUnit } = variables.finish();
    return deepFreeze({
        variables: variableTable,
        locals: { ...locals, ...scopeIndexes.finish(locals, namesOfUnit) },
        procedures: { valueCallCounts: calls.finish(), ...definitions.finish() },
        classes: classes.finish(),
        symbols: [...symbols].sort(),
        errors,
    });
};

export { analyze, isStringValueNode, multiWritePairs };
