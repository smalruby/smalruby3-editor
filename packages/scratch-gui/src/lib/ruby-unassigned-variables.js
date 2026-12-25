// === Smalruby: This file is Smalruby-specific (reads of a variable that is never assigned, issue #2917) ===
//
// Reading `@sccore` when `@score` is meant does not stop the program: the converter makes a new
// variable `sccore` and the VM reads it as 0 (a list as empty). The Ruby tab tells such a read on
// its place in the editor while the student writes (docs/ruby-editor/README.md). It is checked in
// the code, not while the program runs, since the VM cannot tell a new variable from one that is
// read before another script sets it, and the values stay from the last run.
import { forEachNode, nodeTypeName } from './ruby-to-blocks-converter/node-walk';

const READ_TYPES = new Set(['InstanceVariableReadNode', 'GlobalVariableReadNode']);
const WRITE_TYPES = new Set(
    ['Write', 'OrWrite', 'AndWrite', 'Target'].flatMap((kind) => [
        `InstanceVariable${kind}Node`,
        `GlobalVariable${kind}Node`,
    ]),
);
// `@a += 1` reads `@a` before it gives a value: alone, it does not count as an assignment (issue #4051).
const OPERATOR_WRITE_TYPES = new Set(['InstanceVariableOperatorWriteNode', 'GlobalVariableOperatorWriteNode']);
// The methods that change a list (or a hash) in place: `@list.push(1)` gives the list its items.
const CHANGING_METHODS = new Set([
    '<<',
    '[]=',
    'push',
    'append',
    'unshift',
    'prepend',
    'insert',
    'concat',
    'replace',
    'store',
    'delete',
    'delete_at',
    'clear',
    'pop',
    'shift',
]);
const ATTRIBUTE_METHODS = new Set(['attr_accessor', 'attr_writer', 'attr_reader']);
// The extensions whose methods put their result in the list of a keyword: `koshien.calc_route(result: $route)`.
const RESULT_KEYWORDS = { koshien: new Set(['result']) };
// The Scratch blocks that set a variable or change a list. "score を 1 ずつ変える"
// (data_changevariableby) reads the variable before it gives a value, as `$score += 1` does: alone,
// it does not count as an assignment, as an operator assignment of the code does not (issue #4106).
const VARIABLE_WRITERS = new Set(['data_setvariableto']);
const LIST_WRITERS = new Set([
    'data_addtolist',
    'data_deleteoflist',
    'data_deletealloflist',
    'data_insertatlist',
    'data_replaceitemoflist',
]);

/**
 * The name of a symbol (`:a` → `a`).
 * @param {object} node - A SymbolNode.
 * @returns {string} The name.
 */
const symbolName = (node) => (typeof node.unescaped === 'string' ? node.unescaped : node.unescaped.value);

/**
 * The names of the attributes of `attr_accessor :a, :b` (`@a`, `@b`), which the class declares.
 * @param {object} node - A CallNode.
 * @returns {Array<string>} The names, with `@`.
 */
const attributeNamesOf = (node) => {
    if (node.receiver || !ATTRIBUTE_METHODS.has(node.name) || !node.arguments_) return [];
    return node.arguments_.arguments_
        .filter((arg) => nodeTypeName(arg) === 'SymbolNode' && arg.unescaped)
        .map((arg) => `@${symbolName(arg)}`);
};

/**
 * The reads an extension writes its result into: `$route` of `koshien.calc_route(result: $route)`.
 * @param {object} node - A CallNode.
 * @returns {Array<object>} The read nodes.
 */
const resultReadsOf = (node) => {
    const receiver = node.receiver;
    if (!receiver || nodeTypeName(receiver) !== 'CallNode' || receiver.receiver || !node.arguments_) return [];
    const keywords = RESULT_KEYWORDS[receiver.name];
    if (!keywords) return [];
    return node.arguments_.arguments_
        .filter((arg) => nodeTypeName(arg) === 'KeywordHashNode')
        .flatMap((hash) => hash.elements)
        .filter(
            (pair) =>
                nodeTypeName(pair) === 'AssocNode' &&
                nodeTypeName(pair.key) === 'SymbolNode' &&
                pair.key.unescaped &&
                keywords.has(symbolName(pair.key)) &&
                READ_TYPES.has(nodeTypeName(pair.value)),
        )
        .map((pair) => pair.value);
};

/**
 * The line and the columns (1-based, in characters) of a node of the source.
 * @param {Uint8Array} bytes - The source in UTF-8 (prism counts in bytes).
 * @param {object} location - The location of the node.
 * @param {number} location.startOffset - Where the node starts, in bytes.
 * @param {number} location.length - How long the node is, in bytes.
 * @returns {{line: number, startColumn: number, endColumn: number}} Where the node is.
 */
const placeOf = (bytes, { startOffset, length }) => {
    const decoder = new TextDecoder();
    const before = decoder.decode(bytes.subarray(0, startOffset));
    const text = decoder.decode(bytes.subarray(startOffset, startOffset + length));
    const lineStart = before.lastIndexOf('\n') + 1;
    const line = before.split('\n').length;
    const startColumn = before.length - lineStart + 1;
    return { line, startColumn, endColumn: startColumn + text.length };
};

/**
 * The operator of an operator assignment (`+=` of `@a += 1`).
 * @param {object} node - An InstanceVariableOperatorWriteNode or a GlobalVariableOperatorWriteNode.
 * @returns {string} The operator, e.g. '+='.
 */
const operatorOf = (node) => `${node.binaryOperator}=`;

/**
 * The reads of an instance variable (`@a`) or a global variable (`$a`) that the code never assigns
 * (`@a = 1`, a multiple assignment, `@a ||= 1`, `@list.push(1)`, `attr_accessor :a`, `self.a = 1`).
 * An operator assignment (`@a += 1`) of a name that is never assigned otherwise is told too, with
 * its operator: it reads the name first, and `@sccore += 1` is a misspelled `@score` (issue #4051).
 * An operator assignment of an array (`@lst += [1]`) is not told: it cannot be a block, and the error
 * of the conversion is told on the line (issue #4107).
 * @param {object} prism - The prism parser (`loadPrism`).
 * @param {string} code - The Ruby code.
 * @param {object} [options] - The options.
 * @param {function(string): boolean} [options.assignedElsewhere] - Whether a name (`@a`, `$a`) is
 *     given a value outside the code: another sprite sets it, or it already has a value.
 * @returns {Array<object>} `{name, line, startColumn, endColumn}` of each read, in the order of the
 *     code, and `operator` (`+=`) for an operator assignment, whose place is the name. Empty when
 *     the code cannot be read.
 */
const findUnassignedReads = (prism, code, { assignedElsewhere = () => false } = {}) => {
    if (!prism || !code) return [];
    let result;
    try {
        result = prism.parse(code);
    } catch (e) {
        return [];
    }
    if (!result || !result.value || (result.errors && result.errors.length > 0)) return [];
    const assigned = new Set();
    const reads = [];
    // Reads that change a list in place (`@list.push(1)`, `koshien.calc_route(result: $route)`): they
    // assign, they are not told.
    const changing = new Set();
    // The names an operator assignment gives a value (`@a += 1`): a read of them is not told, since
    // the operator assignment is.
    const selfAssigned = new Set();
    // The operator assignments among the reads: they are told on the name, with the operator.
    const operatorWrites = new Set();
    forEachNode(result.value, {
        enter(node, type) {
            if (WRITE_TYPES.has(type)) {
                assigned.add(node.name);
            } else if (OPERATOR_WRITE_TYPES.has(type)) {
                selfAssigned.add(node.name);
                // `@lst += [1]` cannot be a block: the error of the conversion tells how to add to a list,
                // and the words of a number (`calculates from 0`) do not fit a list (issue #4107).
                if (nodeTypeName(node.value) !== 'ArrayNode') {
                    reads.push(node);
                    operatorWrites.add(node);
                }
            } else if (READ_TYPES.has(type)) {
                reads.push(node);
            } else if (type === 'CallNode') {
                const receiver = node.receiver;
                if (receiver && READ_TYPES.has(nodeTypeName(receiver)) && CHANGING_METHODS.has(node.name)) {
                    assigned.add(receiver.name);
                    changing.add(receiver);
                } else if (
                    receiver &&
                    nodeTypeName(receiver) === 'SelfNode' &&
                    node.name.endsWith('=') &&
                    node.name !== '==' &&
                    node.name !== '[]='
                ) {
                    assigned.add(`@${node.name.slice(0, -1)}`);
                }
                attributeNamesOf(node).forEach((name) => assigned.add(name));
                resultReadsOf(node).forEach((read) => {
                    assigned.add(read.name);
                    changing.add(read);
                });
            }
        },
    });
    const bytes = new TextEncoder().encode(code);
    return reads
        .filter((node) => !changing.has(node) && !assigned.has(node.name) && !assignedElsewhere(node.name))
        .filter((node) => operatorWrites.has(node) || !selfAssigned.has(node.name))
        .map((node) =>
            operatorWrites.has(node)
                ? { name: node.name, operator: operatorOf(node), ...placeOf(bytes, node.nameLoc) }
                : { name: node.name, ...placeOf(bytes, node.location) },
        );
};

/**
 * Whether a value is what a new variable has: 0 (or empty) for a variable, no items for a list.
 * @param {*} value - The value.
 * @returns {boolean} true when it is the value of a new variable.
 */
const isNewValue = (value) => {
    if (Array.isArray(value)) return value.length === 0;
    return value === 0 || value === '0' || value === '';
};

/**
 * Whether the mesh extension is loaded: the other computers of the group may set the variables of
 * the stage (scratch3_mesh_v2).
 * @param {object} runtime - The VM runtime.
 * @returns {boolean} true when it is loaded.
 */
const meshLoaded = (runtime) =>
    Array.isArray(runtime._blockInfo) && runtime._blockInfo.some((info) => info.id === 'meshV2');

/**
 * The names of the Scratch variable or list a Ruby name (without `@` / `$`) may be: `_a_list_`
 * is also the list `a` when a variable has the same name (ruby-to-blocks-converter/variable-utils.js).
 * @param {string} name - The Ruby name without `@` / `$`.
 * @returns {Array<string>} The names.
 */
const scratchNamesOf = (name) => {
    const alias = /^_(.+)_list\d*_$/.exec(name);
    return alias ? [name, alias[1]] : [name];
};

/**
 * The names of the two lists a hash `$h` is kept in (`_hashKeysListName` and `_hashValuesListName` of
 * ruby-to-blocks-converter/variable-utils.js).
 * @param {string} name - The Ruby name without `$`.
 * @returns {Array<string>} The names of the lists.
 */
const hashListNamesOf = (name) => [`_hash_${name}_keys_`, `_hash_${name}_values_`];

/**
 * Whether a name of the Ruby of a target is given a value outside its code: the variable already
 * has a value (a run before, the slider of the stage), or, for a variable of the stage (`$a`),
 * another sprite's blocks set it ("にする", not only "ずつ変える"; a hash by its two lists) or the
 * mesh may.
 * @param {object} vm - The VM.
 * @param {object} target - The target the editor shows.
 * @returns {function(string): boolean} Whether a name (`@a`, `$a`) is given a value elsewhere.
 */
const assignedOutsideCode = (vm, target) => {
    const runtime = vm.runtime;
    const stage = runtime.getTargetForStage ? runtime.getTargetForStage() : null;
    // A code reads the same name many times: look at the blocks of the project once a name.
    const known = new Map();
    const lookUp = (name) => {
        const global = name[0] === '$';
        const varNames = scratchNamesOf(name.slice(1));
        // `$h` may be a hash another sprite makes (issue #4905). `@h` is made only by the code of the
        // sprite, which is read: values left from a run before do not make it a hash.
        const hashNames = global ? hashListNamesOf(name.slice(1)) : [];
        const owner = global ? stage : target;
        if (owner) {
            const has = Object.values(owner.variables || {}).some(
                (variable) =>
                    (varNames.includes(variable.name) || hashNames.includes(variable.name)) &&
                    !isNewValue(variable.value),
            );
            if (has) return true;
        }
        if (!global) return false;
        if (meshLoaded(runtime)) return true;
        return runtime.targets.some((other) => {
            if (!other.isOriginal || (target && other.id === target.id)) return false;
            const blocks = other.blocks._blocks || {};
            return Object.values(blocks).some((block) => {
                const fields = block.fields || {};
                if (VARIABLE_WRITERS.has(block.opcode))
                    return !!fields.VARIABLE && varNames.includes(fields.VARIABLE.value);
                if (!LIST_WRITERS.has(block.opcode) || !fields.LIST) return false;
                if (varNames.includes(fields.LIST.value)) return true;
                // The lists of `@h` of the other sprite have the same names as the ones of `$h`.
                const own = !other.isStage && !!(other.variables || {})[fields.LIST.id];
                return !own && hashNames.includes(fields.LIST.value);
            });
        });
    };
    return (name) => {
        if (!known.has(name)) known.set(name, lookUp(name));
        return known.get(name);
    };
};

export { assignedOutsideCode, findUnassignedReads, isNewValue };
