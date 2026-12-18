// What the program had when a check was broken: the variables, the lists and the arguments of
// the custom block the block reads, and the custom blocks it was called from (the 呼び出し元 of
// the Ruby tab). It is taken only when a listener asks for it (`event.snapshot()`), so a run
// without violations, and a violation told again, cost nothing more.

/** The most values a snapshot keeps. */
const MAX_VALUES = 8;
/** The most items of a list a snapshot keeps (the first ones). */
const MAX_ITEMS = 10;
/** The most letters of a text a snapshot keeps (the first ones). */
const MAX_TEXT = 40;
/** The most calls a snapshot keeps (the innermost ones): a method that calls itself can go deep. */
const MAX_CALLS = 10;

const ARGUMENT_REPORTERS = new Set(['argument_reporter_string_number', 'argument_reporter_boolean']);

const cutText = (value) =>
    typeof value === 'string' && value.length > MAX_TEXT
        ? { value: value.slice(0, MAX_TEXT), truncated: true }
        : { value, truncated: false };

const valueOfVariable = (variable) => {
    if (variable.type === 'list') {
        const items = Array.isArray(variable.value) ? variable.value : [];
        let truncated = false;
        const kept = items.slice(0, MAX_ITEMS).map((item) => {
            const cut = cutText(item);
            truncated = truncated || cut.truncated;
            return cut.value;
        });
        return { kind: 'list', id: variable.id, name: variable.name, items: kept, length: items.length, truncated };
    }
    return { kind: 'variable', id: variable.id, name: variable.name, ...cutText(variable.value) };
};

/**
 * The variables, the lists and the arguments a block and the blocks in its inputs read.
 * @param {object} blocks - The blocks the block is in.
 * @param {string} blockId - The block.
 * @param {object} target - The target the block runs on.
 * @param {?object} thread - The thread the block runs in (for the arguments).
 * @returns {Array<object>} The values, in the order the inputs are read.
 */
const valuesOf = (blocks, blockId, target, thread) => {
    const values = [];
    const seen = new Set();
    const add = (key, make) => {
        if (seen.has(key) || values.length >= MAX_VALUES) return;
        seen.add(key);
        const value = make();
        if (value) values.push(value);
    };
    const lookUp = (field) => {
        const variable =
            field && field.id && typeof target.lookupVariableById === 'function'
                ? target.lookupVariableById(field.id)
                : null;
        return variable ? valueOfVariable(variable) : null;
    };
    const walk = (id) => {
        const block = id && blocks.getBlock(id);
        if (!block || seen.has(`block:${id}`)) return;
        seen.add(`block:${id}`);
        const fields = block.fields || {};
        for (const name of ['VARIABLE', 'LIST']) {
            if (fields[name] && fields[name].id) add(`var:${fields[name].id}`, () => lookUp(fields[name]));
        }
        if (ARGUMENT_REPORTERS.has(block.opcode) && fields.VALUE && thread) {
            const name = fields.VALUE.value;
            add(`arg:${name}`, () => {
                // Outside a call (the body of a method run by itself) the block reads 0, as
                // scratch3_procedures does: tell the value the block read.
                const param = thread.getParam(name);
                return { kind: 'argument', name, ...cutText(param === null ? 0 : param) };
            });
        }
        for (const inputName of Object.keys(block.inputs || {})) {
            // The scripts in a C block are not what the block reads.
            if (inputName.startsWith('SUBSTACK')) continue;
            walk(block.inputs[inputName].block);
        }
    };
    walk(blockId);
    return values;
};

/**
 * The custom blocks the running block was called from, the outermost first. A call block stays on
 * the stack of the thread while its custom block runs; the top of the stack is the block that runs
 * now (a call block there is still reading its arguments, so it is not called yet).
 * @param {object} blocks - The blocks of the thread.
 * @param {?object} thread - The thread.
 * @returns {Array<object>} `{blockId, proccode, definitionId}` of each call, all of them.
 */
const callsOf = (blocks, thread) => {
    const stack = (thread && thread.stack) || [];
    const calls = [];
    for (const id of stack.slice(0, -1)) {
        const block = blocks.getBlock(id);
        if (!block || block.opcode !== 'procedures_call' || !block.mutation) continue;
        const proccode = block.mutation.proccode;
        const definitionId =
            typeof blocks.getProcedureDefinition === 'function' ? blocks.getProcedureDefinition(proccode) : null;
        calls.push({ blockId: id, proccode, definitionId: definitionId || null });
    }
    return calls;
};

/**
 * Take what the program has now around a block.
 * @param {object} where - The block.
 * @param {string} where.blockId - The id of the block that broke the check.
 * @param {object} where.target - The target it runs on.
 * @param {?object} where.thread - The thread it runs in.
 * @returns {{values: Array<object>, calls: Array<object>, callsOmitted: number, topBlockId: ?string}} The
 *     snapshot: `calls` keeps the innermost `MAX_CALLS`, and `callsOmitted` tells how many outer ones
 *     were left out.
 */
const takeSnapshot = ({ blockId, target, thread }) => {
    const blocks = (thread && thread.blockContainer) || (target && target.blocks);
    if (!blocks || !target) return { values: [], calls: [], callsOmitted: 0, topBlockId: null };
    const calls = callsOf(blocks, thread);
    // Keep the innermost calls: they are where the warning was told.
    const callsOmitted = Math.max(0, calls.length - MAX_CALLS);
    return {
        values: valuesOf(blocks, blockId, target, thread),
        calls: calls.slice(callsOmitted),
        callsOmitted,
        topBlockId: (thread && thread.topBlock) || null,
    };
};

module.exports = { MAX_CALLS, MAX_ITEMS, MAX_TEXT, MAX_VALUES, takeSnapshot };
