/**
 * The parameters of the blocks of the loops (`3.times do |i|`, `@h.each do |k, v|`).
 *
 * The blocks have only the numbers of the parameters (`_1`, `_2`), so in a loop in a loop both have a
 * `_1`. Each loop keeps its values in its own stack frame, and the value block is matched with its loop by
 * the names that the converter left in the comments: `@ruby:lvar:<name>:<scope>` on the value block, and
 * `@ruby:block_param:<number>:<name>` on the loop.
 */

/**
 * The text of the comment of a block. A clone shares the blocks of its sprite but has no comments, so
 * they are read from the original one.
 * @param {object} target - VM target.
 * @param {string} blockId - Block id.
 * @returns {string} Comment text, or '' if absent.
 */
const commentTextOf = (target, blockId) => {
    if (!blockId || !target || !target.blocks || typeof target.blocks.getBlock !== 'function') return '';
    const block = target.blocks.getBlock(blockId);
    if (!block || !block.comment) return '';
    const original = target.sprite && target.sprite.clones && target.sprite.clones[0];
    const comment = [target, original]
        .map((owner) => owner && owner.comments && owner.comments[block.comment])
        .find(Boolean);
    return (comment && comment.text) || '';
};

/**
 * The `@ruby:*` markers of a comment text. A line can have some, joined with `,` or a space: a loop in the
 * body of `begin ... end while` has `@ruby:block_param:1:i,@ruby:begin_loop_body`.
 * @param {string} text - Comment text.
 * @returns {Array<string>} The markers.
 */
const markersOf = (text) =>
    text
        .split('\n')
        .filter((line) => line.startsWith('@ruby:'))
        .flatMap((line) => line.split(/[, ](?=@ruby:)/));

/**
 * Keep the value of a parameter of the loop that is running (the one on the top of the stack).
 * @param {object} util - Block utility.
 * @param {string} key - Parameter key (e.g., '_1').
 * @param {*} value - The value to set.
 */
const setBlockParam = (util, key, value) => {
    if (!util.stackFrame.blockParams) util.stackFrame.blockParams = {};
    util.stackFrame.blockParams[key] = value;

    // The last value of all the loops: what a value block outside of the loops reads
    if (!util.thread._smalrubyBlockParams) util.thread._smalrubyBlockParams = {};
    util.thread._smalrubyBlockParams[key] = value;
};

/**
 * The name of the parameter that the running value block is of.
 *
 * A block function is not told which block it runs for. The arguments object is one for each block, so
 * the block is the one that has it among those of the statement on the top of the stack.
 * @param {object} args - The arguments of the value block, as they were passed.
 * @param {object} util - Block utility.
 * @returns {?string} The name, or null when it is not known.
 */
const nameOfRunningBlockParam = (args, util) => {
    const { target, thread } = util;
    const cache = target && target.blocks && target.blocks._cache && target.blocks._cache._executeCached;
    const statement = cache && cache[thread.peekStack()];
    const running = statement && statement._ops && statement._ops.find((op) => op._argValues === args);
    const match = running && commentTextOf(target, running.id).match(/@ruby:lvar:([^:,\s]+)/);
    return match ? match[1] : null;
};

/**
 * Read the value of a parameter: of the nearest loop that has the parameter with the name of the value
 * block, or else of the nearest loop that has one with the number.
 * @param {object} args - Block arguments (PARAM).
 * @param {object} util - Block utility.
 * @returns {*} The value, or '' if there is none.
 */
const getBlockParam = (args, util) => {
    const key = args.PARAM || '_1';
    const { thread, target } = util;
    const loops = [];
    // The top of the stack is the statement that holds the value block. When it is a loop, the value block
    // is its receiver (`i.times do |j|`), which is outside of it.
    const stackFrames = thread.stackFrames || [];
    for (let i = stackFrames.length - 2; i >= 0; i--) {
        const context = stackFrames[i].executionContext;
        const params = context && context.blockParams;
        if (params && typeof params[key] !== 'undefined') loops.push({ id: thread.stack[i], value: params[key] });
    }
    if (loops.length > 1) {
        const name = nameOfRunningBlockParam(args, util);
        const marker = `@ruby:block_param:${key.replace('_', '')}:${name}`;
        const named = name && loops.find(({ id }) => markersOf(commentTextOf(target, id)).includes(marker));
        if (named) return named.value;
    }
    if (loops.length > 0) return loops[0].value;

    const last = thread._smalrubyBlockParams;
    return last && typeof last[key] !== 'undefined' ? last[key] : '';
};

module.exports = {
    commentTextOf,
    getBlockParam,
    setBlockParam,
};
