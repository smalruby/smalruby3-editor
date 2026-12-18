// === Smalruby: This file is Smalruby-specific (lines of the runtime warnings of the Ruby mode) ===
//
// When the Ruby tab runs its program, a block that silently gives a wrong result is told on the
// line of the Ruby it comes from (EPIC #2859). The Ruby tab shows the Ruby made from the blocks of
// one sprite at a time, so the line of a block of any sprite is found in that Ruby: the Ruby is
// converted again (without applying it), and the blocks it gives are paired with the blocks of
// the sprite by their shape. These are the pure parts of it.

/**
 * The value of a field as the shape keeps it: a number is kept as the number, since the Ruby written
 * again from the blocks may write it in another way (`7 / 0` is written again as `7 / 0.0`).
 * @param {*} value - The value of the field.
 * @returns {string} The value in the shape.
 */
const fieldValueOf = (value) => {
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
        return `#${Number(value)}`;
    }
    return JSON.stringify(value);
};

/**
 * The inputs of a block by the names the shape knows them by. The inputs of the definition of a
 * method (its prototype) and of a call are named by the ids of the arguments, which are made again
 * each time the Ruby is converted: they are known by the place of the argument instead (Issue #4053).
 * @param {object} block - The block.
 * @returns {Map<string, string>} The name in the shape -> the name of the input of the block.
 */
const inputNamesOf = (block) => {
    const names = new Map();
    let argumentIds = [];
    const mutation = block.mutation;
    if (mutation && typeof mutation.argumentids === 'string') {
        try {
            const parsed = JSON.parse(mutation.argumentids);
            if (Array.isArray(parsed)) argumentIds = parsed;
        } catch (e) {
            argumentIds = [];
        }
    }
    for (const name of Object.keys(block.inputs || {})) {
        const index = argumentIds.indexOf(name);
        names.set(index >= 0 ? `argument${index}` : name, name);
    }
    return names;
};

/**
 * The text a block and the blocks under it and after it are the same by: the opcode, the
 * values of the fields and the inputs, without the ids.
 * @param {function(string): ?object} getBlock - Gives a block by its id.
 * @param {?string} id - The first block.
 * @param {Map<string, string>} memo - The shapes already found (by id).
 * @returns {string} The shape.
 */
const shapeOf = (getBlock, id, memo) => {
    if (!id) return '';
    if (memo.has(id)) return memo.get(id);
    const block = getBlock(id);
    if (!block) return '?';
    // Keep a loop of broken blocks from going on for ever.
    memo.set(id, '?');
    const fields = Object.keys(block.fields || {})
        .sort()
        .map((name) => `${name}=${fieldValueOf(block.fields[name].value)}`);
    const names = inputNamesOf(block);
    const inputs = [...names.keys()]
        .sort()
        .map((name) => `${name}:(${shapeOf(getBlock, block.inputs[names.get(name)].block, memo)})`);
    const shape = `${block.opcode}[${fields.join(',')}]{${inputs.join(',')}}>${shapeOf(getBlock, block.next, memo)}`;
    memo.set(id, shape);
    return shape;
};

/**
 * Pair the blocks of a sprite with the blocks the conversion of its Ruby gave. A script is paired
 * with a script of the same shape (in order, when two scripts have the same shape), then the
 * blocks are paired along the two scripts.
 * @param {object} sprite - The blocks of the sprite.
 * @param {Array<string>} sprite.topIds - The ids of its top blocks.
 * @param {function(string): ?object} sprite.getBlock - Gives its block by the id.
 * @param {object} converted - The blocks the conversion gave, in the same form.
 * @returns {Map<string, string>} The id of a block of the sprite -> the id of the converted block.
 */
const pairBlocks = (sprite, converted) => {
    const pairs = new Map();
    const spriteMemo = new Map();
    const convertedMemo = new Map();
    const waiting = new Map();
    for (const id of converted.topIds) {
        const shape = shapeOf(converted.getBlock, id, convertedMemo);
        if (!waiting.has(shape)) waiting.set(shape, []);
        waiting.get(shape).push(id);
    }
    const walk = (a, b) => {
        if (!a || !b || pairs.has(a)) return;
        const blockA = sprite.getBlock(a);
        const blockB = converted.getBlock(b);
        if (!blockA || !blockB) return;
        pairs.set(a, b);
        const namesB = inputNamesOf(blockB);
        for (const [name, nameA] of inputNamesOf(blockA)) {
            const inputB = namesB.has(name) ? blockB.inputs[namesB.get(name)] : null;
            if (inputB) walk(blockA.inputs[nameA].block, inputB.block);
        }
        walk(blockA.next, blockB.next);
    };
    for (const id of sprite.topIds) {
        const same = waiting.get(shapeOf(sprite.getBlock, id, spriteMemo));
        if (same && same.length > 0) walk(id, same.shift());
    }
    return pairs;
};

/**
 * Find the line of a block: the line of the block, or of the nearest block around it that has one
 * (a value inside an expression may have no node of its own).
 * @param {object} options - The options.
 * @param {function(string): ?number} options.lineOf - The 1-based line of a block, or null.
 * @param {function(string): ?object} options.getBlock - Gives a block by its id.
 * @returns {function(?string): ?number} Gives the 1-based line of a block, or null.
 */
const blockLineFinder =
    ({ lineOf, getBlock }) =>
    (blockId) => {
        const seen = new Set();
        let id = blockId;
        while (id && !seen.has(id)) {
            seen.add(id);
            const line = lineOf(id);
            if (line) return line;
            const block = getBlock(id);
            id = block ? block.parent : null;
        }
        return null;
    };

/**
 * The line in the editor now of a line of the Ruby as it was run. Running writes the Ruby again
 * from the blocks, and editing moves the lines: the line is found again by its code (without the
 * indent), the nearest one with the same code.
 * @param {?number} line - The 1-based line in the Ruby as it was run.
 * @param {Array<string>} runLines - The lines of the Ruby as it was run.
 * @param {Array<string>} currentLines - The lines of the editor now.
 * @returns {?number} The 1-based line in the editor, or null when it is gone.
 */
const relocateRubyLine = (line, runLines, currentLines) => {
    if (!line || line > runLines.length) return null;
    const code = runLines[line - 1].trim();
    if (code === '') return null;
    const same = (n) => n >= 1 && n <= currentLines.length && currentLines[n - 1].trim() === code;
    for (let distance = 0; distance < Math.max(currentLines.length, line); distance++) {
        if (same(line + distance)) return line + distance;
        if (same(line - distance)) return line - distance;
    }
    return null;
};

/**
 * The sprite a violation is told on: a clone runs the code of its sprite, so it is told on the
 * sprite (the original).
 * @param {?object} target - The target the block ran on.
 * @returns {?object} The original target.
 */
const originalTargetOf = (target) => {
    if (!target || target.isOriginal !== false || !target.sprite) return target;
    return (target.sprite.clones || []).find((clone) => clone.isOriginal) || target;
};

export { blockLineFinder, originalTargetOf, pairBlocks, relocateRubyLine, shapeOf };
