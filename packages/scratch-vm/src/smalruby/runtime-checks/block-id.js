// Finding the block a primitive runs for, and the Ruby markers on it. A primitive does
// not receive its block id, so the runtime checks look it up from the thread.

/**
 * Find the id of the block that is running with `args`. The primitive does not
 * receive its block id, so look for the cached operation that owns this argument
 * object in the current stack block (a reporter is one of its `_ops`).
 * @param {object} args - The argument object passed to the primitive.
 * @param {object} util - The block utility.
 * @returns {?string} The block id, or the stack block id when it is not found.
 */
const findBlockId = (args, util) => {
    const thread = util && util.thread;
    if (!thread || typeof thread.peekStack !== 'function') return null;
    const stackBlockId = thread.peekStack() || null;
    const container = thread.blockContainer;
    const cache = container && container._cache && container._cache._executeCached;
    const cached = cache && stackBlockId && cache[stackBlockId];
    if (cached && Array.isArray(cached._ops)) {
        const op = cached._ops.find((o) => o._argValues === args);
        if (op) return op.id;
    }
    return stackBlockId;
};

/**
 * Whether the block running with `args` has a Ruby marker in its comment (such as
 * `@ruby:rand:n`, which the conversion puts on the block of `乱数(n)`). The marker is
 * one line of the comment: a comment of the student can be on the same block.
 * @param {object} args - The argument object passed to the primitive.
 * @param {object} util - The block utility.
 * @param {string} marker - The marker.
 * @returns {boolean} True when the block has the marker.
 */
const blockHasMarker = (args, util, marker) => {
    const target = util && util.target;
    const blockId = findBlockId(args, util);
    if (!target || !blockId || !target.blocks || !target.comments) return false;
    const block = target.blocks.getBlock(blockId);
    const comment = block && block.comment ? target.comments[block.comment] : null;
    return Boolean(comment && typeof comment.text === 'string' && comment.text.split('\n').includes(marker));
};

/**
 * The opcode of the block put in an input of the block running with `args` (not the number
 * typed in the input), such as `operator_subtract` for the "(n) - (1)" of `rand(n)`.
 * @param {object} args - The argument object passed to the primitive.
 * @param {object} util - The block utility.
 * @param {string} name - The name of the input.
 * @returns {?string} The opcode, or null when a number or a text is typed in the input.
 */
const inputBlockOpcode = (args, util, name) => {
    const target = util && util.target;
    const blockId = findBlockId(args, util);
    if (!target || !blockId || !target.blocks) return null;
    const block = target.blocks.getBlock(blockId);
    const input = block && block.inputs && block.inputs[name];
    if (!input || !input.block || input.block === input.shadow) return null;
    const inner = target.blocks.getBlock(input.block);
    return inner ? inner.opcode : null;
};

module.exports = { blockHasMarker, findBlockId, inputBlockOpcode };
