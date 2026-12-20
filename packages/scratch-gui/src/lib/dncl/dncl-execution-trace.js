// === Smalruby: This file is Smalruby-specific (lines of the execution trace of the Japanese mode) ===
//
// The VM records the blocks that ran and the values they changed
// (scratch-vm/src/smalruby/execution-trace/). The trace and the run counts of the Japanese tab
// (docs/dncl/design.md, "8. トレースと実行回数") are told by the lines of the program: these
// find the Ruby line and the Japanese line of each block, by the conversion the program was
// run with and the `DnclSourceMap` of its Ruby.

/**
 * The lines of the blocks of a run.
 * @param {object} options - The options.
 * @param {function(string): ?number} options.rubyLineOfBlock - The Ruby line of a block, from
 *     the conversion the program was run with (`converter.getLineForBlockId`).
 * @param {?object} options.sourceMap - The `DnclSourceMap` of that Ruby (null when unknown).
 * @param {?object} options.blocks - The blocks of the target.
 * @returns {{rubyLineOf: function(?string): ?number, jaLineOf: function(?string): ?number}}
 *     The 1-based Ruby line and Japanese line of a block (or of the nearest block around it
 *     that has one), or null.
 */
const executionTraceLines = ({ rubyLineOfBlock, sourceMap, blocks }) => {
    const cache = new Map();
    const rubyLineOf = (blockId) => {
        if (cache.has(blockId)) return cache.get(blockId);
        const seen = new Set();
        let id = blockId;
        let line = null;
        while (id && !seen.has(id)) {
            seen.add(id);
            line = rubyLineOfBlock(id) || null;
            if (line) break;
            const block = blocks ? blocks.getBlock(id) : null;
            id = block ? block.parent : null;
        }
        cache.set(blockId, line);
        return line;
    };
    const jaLineOf = (blockId) => {
        if (!sourceMap) return null;
        const rubyLine = rubyLineOf(blockId);
        return rubyLine ? sourceMap.rubyLineToDnclLine(rubyLine) : null;
    };
    return { rubyLineOf, jaLineOf };
};

/**
 * The records of the trace with the lines of their blocks.
 * @param {Array<object>} records - The records of the VM (`ExecutionTrace#records`).
 * @param {object} lines - The lines of the blocks (`executionTraceLines`).
 * @returns {Array<object>} Copies of the records with `rubyLine` and `jaLine` (null when unknown).
 */
const traceRowsWithLines = (records, lines) =>
    records.map((record) => ({
        ...record,
        rubyLine: lines.rubyLineOf(record.blockId),
        jaLine: lines.jaLineOf(record.blockId),
    }));

/**
 * How many times each Japanese line ran. A line can be several blocks (`a ← 1, b ← 2`, or
 * `もし … ならば … を実行する` on one line): the line ran as many times as its block that ran
 * the most. The VM counts a loop by the times it repeated its branch. A line with a loop counts
 * the times its loop repeated, not its other blocks: the header of a counting loop
 * (`i を 3 から 1 まで 1 ずつ増やしながら繰り返す:`) also sets the first value once, and is 0
 * when the loop does not repeat (docs/dncl/README.md, 「実行回数」). The VM has no count for a
 * loop that did not repeat, so the loops are given.
 * @param {Map<string, number>|object} counts - The run counts of the blocks (`ExecutionTrace#counts`).
 * @param {function(string): ?number} lineOf - The line of a block.
 * @param {Iterable<string>} [loopBlockIds] - The ids of the loops of the program.
 * @returns {Map<number, number>} The counts by 1-based line.
 */
const runCountsByLine = (counts, lineOf, loopBlockIds = []) => {
    const byLine = new Map();
    const entries = counts instanceof Map ? [...counts.entries()] : Object.entries(counts || {});
    const countOf = new Map(entries);
    const loopLines = new Map();
    for (const blockId of loopBlockIds) {
        const line = lineOf(blockId);
        if (!line) continue;
        loopLines.set(line, Math.max(loopLines.get(line) || 0, countOf.get(blockId) || 0));
    }
    for (const [blockId, count] of entries) {
        const line = lineOf(blockId);
        if (!line || loopLines.has(line)) continue;
        byLine.set(line, Math.max(byLine.get(line) || 0, count));
    }
    for (const [line, count] of loopLines) byLine.set(line, count);
    return new Map([...byLine.entries()].sort((a, b) => a[0] - b[0]));
};

/**
 * The badges of the run counts, right of the line numbers (docs/dncl/design.md, "実行回数"):
 * each line of the program gets the count of its run, and a line that did not run gets 0.
 * @param {Map<number, number>} countsByLine - The counts by 1-based line (`runCountsByLine`).
 * @param {Iterable<number>} programLines - The lines that have a statement of the program.
 * @returns {Array<{line: number, count: number}>} The badges, in the order of the lines.
 */
const runCountBadges = (countsByLine, programLines) => {
    const byLine = new Map();
    for (const line of programLines) byLine.set(line, 0);
    for (const [line, count] of countsByLine) byLine.set(line, count);
    return [...byLine.entries()].sort((a, b) => a[0] - b[0]).map(([line, count]) => ({ line, count }));
};

export { executionTraceLines, runCountBadges, runCountsByLine, traceRowsWithLines };
