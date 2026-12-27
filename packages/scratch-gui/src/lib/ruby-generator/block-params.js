// === Smalruby: This file is Smalruby-specific (the names of the block parameters, issue #5345) ===
import { rubyMethodNameOfProccode } from '../ruby-method-name';

/**
 * The parameters of the loops (`3.times do |i|`) have only numbers in the blocks (`_1`, `_2`). The converter leaves
 * their names in the marker of the loop. A loop put from the palette has no marker, so its parameters get names
 * here when they are read. All the names are decided before the code of a target is made, as the line of a loop is
 * about the blocks in it and after it.
 */

// Not `x` and `y`, which are the position of the sprite in Ruby
const NAMES = {
    smalrubyRuby_numberMethodWithBlock: { 1: ['i', 'j', 'k'] },
    smalrubyRuby_arrayMethodWithBlock: { 1: ['item'] },
    smalrubyRuby_hashMethodWithBlock: { 1: ['key'], 2: ['value'] },
};
const PARAM_OPCODE = 'smalrubyRuby_blockParam';
const LAST_VALUE_NAME = 'last_value';
const LOCAL_MARKER_PATTERN = /^@ruby:lvar:([^:,]+)/;
// `_t_1_`, and the two lists of a local hash `h`: `__hash_h_keys__1_` and `__hash_h_values__1_`
const LOCAL_NAME_PATTERN = /^_(?:_hash_)?(.+?)(?:_(?:keys|values)_)?_\d+_$/;
// The blocks that can be left out of the code (scrub.js), so no line can be put before them
const LEFT_OUT_MARKER_PATTERN = /@ruby:(?:begin_loop_body|loop_condition_call|case_subject_call)/;

const firstUnused = (candidates, isUsed) => {
    const found = candidates.find((name) => !isUsed(name));
    if (found) return found;
    let number = 2;
    while (isUsed(`${candidates[0]}${number}`)) number++;
    return `${candidates[0]}${number}`;
};

/**
 * Register the methods about the names of the block parameters on the RubyGenerator.
 * @param {object} Generator - The RubyGenerator.
 * @returns {object} same as param.
 */
export default function (Generator) {
    const markedNamesOf = (loop) =>
        new Map(
            Generator.getRubyMarkers(loop)
                .map((marker) => marker.match(/^@ruby:block_param:(\d+):(\S+)$/))
                .filter(Boolean)
                .map(([, idx, name]) => [idx, name]),
        );

    /**
     * The numbers of the parameters that a loop gives when it runs. The converter makes the `each` of a hash only
     * from one with a hash; put on something else it does not run, and `"".each do |key, value|` is an error.
     * @param {object} loop - The block of the loop.
     * @returns {Array<string>} The numbers.
     */
    const numbersOf = (loop) => {
        if (loop.opcode === 'smalrubyRuby_hashMethodWithBlock' && markedNamesOf(loop).size === 0) {
            const input = loop.inputs && loop.inputs.RECEIVER;
            const receiver = input && Generator.getBlock(input.block);
            const isHash =
                Generator.findRubyMarker(loop, '@ruby:list_ref:') !== null ||
                (receiver &&
                    receiver.opcode === 'data_listcontents' &&
                    Generator.hashVariableOfListBlock(receiver) !== null);
            if (!isHash) return [];
        }
        return Object.keys(NAMES[loop.opcode]);
    };

    /**
     * Read the blocks of a script.
     * @param {object} top - Its first block.
     * @returns {object} `loops` and `reads` (the value blocks) in the order of the lines, and `used`, the names
     * that are something else in it.
     */
    const readScript = (top) => {
        const loops = [];
        const reads = [];
        // An instance variable of `attr_accessor :i` is written as `i`
        const used = new Set(Generator._attrAccessorNames);
        const visit = (firstId, around) => {
            for (let block = Generator.getBlock(firstId); block; block = Generator.getBlock(block.next)) {
                const inputs = Object.values(block.inputs || {});
                const isBody = (input) => /^SUBSTACK/.test(input.name);
                const inBody = [...around.bodies, block];
                inputs.filter((input) => !isBody(input)).forEach((input) => visit(input.block, around));

                if (block.opcode === PARAM_OPCODE) {
                    const idx = String(Generator.getFieldValue(block, 'PARAM') || '_1').replace('_', '');
                    reads.push({ block, idx, ...around, loopsBefore: loops.length });
                } else {
                    Object.values(block.fields || {}).forEach((field) => {
                        const local = String(field.value).match(LOCAL_NAME_PATTERN);
                        if (local) used.add(local[1]);
                    });
                    const local = Generator.getRubyMarkers(block)
                        .map((marker) => marker.match(LOCAL_MARKER_PATTERN))
                        .find(Boolean);
                    if (local) used.add(local[1]);
                }
                if (block.opcode.startsWith('argument_reporter_')) {
                    used.add(String(Generator.getFieldValue(block, 'VALUE')).toLowerCase());
                }
                if (block.opcode === 'procedures_call' && block.mutation) {
                    used.add(rubyMethodNameOfProccode(block.mutation.proccode));
                }

                let loopsAround = around.loops;
                if (NAMES[block.opcode]) {
                    const loop = { block, around: around.loops, bodies: around.bodies, numbers: numbersOf(block) };
                    loop.marked = markedNamesOf(block);
                    loop.names = new Map(loop.marked);
                    loops.push(loop);
                    loopsAround = [loop, ...loopsAround];
                }
                inputs.filter(isBody).forEach((input) => {
                    visit(input.block, { loops: loopsAround, bodies: inBody });
                });
            }
        };
        visit(top.id, { loops: [], bodies: [] });
        return { loops, reads, used };
    };

    /**
     * The loop that a value block is of. The parameters of a loop in a loop have the same number, so it is of the
     * nearest loop whose parameter has the name in the marker of the block (issue #5164), or else of the nearest
     * loop that has the number. The VM reads its value in the same way (block-params.js).
     * @param {object} read - The value block, from `readScript`.
     * @returns {?object} The loop, or null when it is in no such loop.
     */
    const loopOfRead = (read) => {
        const { block, idx, loops } = read;
        const candidates = loops.filter((loop) => loop.numbers.includes(idx));
        const local = Generator.getRubyMarkers(block)
            .map((marker) => marker.match(LOCAL_MARKER_PATTERN))
            .find(Boolean);
        return (local && candidates.find((loop) => loop.marked.get(idx) === local[1])) || candidates[0] || null;
    };

    // Whether a loop can run before a value block that is in none of the loops: it is before it, or both are in the
    // body of a block that repeats
    const canRunBefore = (loop, index, read) =>
        index < read.loopsBefore ||
        loop.bodies.some((body) => !/^control_if(?:_else)?$/.test(body.opcode) && read.bodies.includes(body));

    const unusedVariableName = (taken) => {
        const target = Generator.currentTarget;
        const runtime = target.runtime;
        // A variable of the stage is for all sprites, so the names of the other sprites are not used either
        const targets = [target, runtime?.getTargetForStage?.(), ...(runtime?.targets || [])];
        const names = new Set(
            targets.filter(Boolean).flatMap((one) => Object.values(one.variables || {}).map((v) => v.name)),
        );
        const name = firstUnused([LAST_VALUE_NAME], (one) => names.has(one) || taken.has(one));
        taken.add(name);
        return Generator.makeVariableName(target.isStage, name);
    };

    // The first statement of a script that a line can be put before
    const firstStatementOf = (top) => {
        const isFirst = (block) =>
            !(
                Generator.currentTarget.runtime?.getIsHat?.(block.opcode) || block.opcode === 'procedures_definition'
            ) && !LEFT_OUT_MARKER_PATTERN.test(Generator.cache_.comments[block.id]?.text);
        let block = top;
        while (block && !isFirst(block)) block = Generator.getBlock(block.next);
        return block;
    };

    /**
     * Decide the names of the block parameters of the current target, before its code is made.
     */
    Generator.nameBlockParams = function () {
        // By the ids of the blocks: the names of a loop, the code of a value block, and the first lines of the
        // body of a loop
        this.blockParamNames_ = new Map();
        this.blockParamCodes_ = new Map();
        this.blockParamLines_ = new Map();
        const blocks = this.currentTarget?.blocks?._blocks || {};
        if (!Object.values(blocks).some((block) => block.opcode === PARAM_OPCODE)) return;

        const taken = new Set();
        this.currentTarget.blocks.getScripts().forEach((topId) => {
            const top = this.getBlock(topId);
            const { loops, reads, used } = readScript(top);
            const loopOf = new Map(reads.map((read) => [read, loopOfRead(read)]));

            // A value block in no loop has the last value of the loops that ran before it. A variable keeps it.
            const kept = new Map();
            reads.forEach((read) => {
                if (loopOf.get(read)) return;
                const { idx } = read;
                const hasValue = loops.some(
                    (loop, index) => loop.numbers.includes(idx) && canRunBefore(loop, index, read),
                );
                if (!hasValue) return;
                if (!kept.has(idx)) kept.set(idx, unusedVariableName(taken));
                this.blockParamCodes_.set(read.block.id, kept.get(idx));
            });

            // The names of the loops, from the outer ones
            const namedLoops = new Set([...loopOf.values()].filter(Boolean));
            loops.filter((loop) => loop.numbers.some((idx) => kept.has(idx))).forEach((loop) => namedLoops.add(loop));
            loops
                .filter((loop) => namedLoops.has(loop))
                .forEach((loop) => {
                    const near = loops.filter((other) => loop.around.includes(other) || other.around.includes(loop));
                    const isUsed = (name) =>
                        used.has(name) || [loop, ...near].some((other) => [...other.names.values()].includes(name));
                    loop.numbers
                        .filter((idx) => !loop.names.has(idx))
                        .forEach((idx) => {
                            loop.names.set(idx, firstUnused(NAMES[loop.block.opcode][idx], isUsed));
                        });
                    this.blockParamNames_.set(loop.block.id, [...loop.names.values()]);
                    const lines = loop.numbers
                        .filter((idx) => kept.has(idx))
                        .map((idx) => `${kept.get(idx)} = ${loop.names.get(idx)}\n`);
                    this.blockParamLines_.set(loop.block.id, lines.join(''));
                });
            loopOf.forEach((loop, read) => {
                if (loop) this.blockParamCodes_.set(read.block.id, loop.names.get(read.idx));
            });

            const first = kept.size > 0 ? firstStatementOf(top) : null;
            if (first) {
                // The VM gives an empty text until a loop runs
                this.codeBeforeBlock_.set(first.id, [...kept.values()].map((name) => `${name} = ""\n`).join(''));
            }
        });
    };

    /**
     * The names of the parameters to write in the line of a loop.
     * @param {object} loop - The block of the loop.
     * @returns {Array<string>} The names in order, or none.
     */
    Generator.namesOfBlockParams = function (loop) {
        return this.blockParamNames_?.get(loop.id) || [...markedNamesOf(loop).values()];
    };

    /**
     * The lines that keep the parameters of a loop for a value block after it.
     * @param {object} loop - The block of the loop.
     * @returns {string} The lines at the top of its body, or an empty text.
     */
    Generator.linesOfBlockParams = function (loop) {
        return this.blockParamLines_?.get(loop.id) || '';
    };

    /**
     * The code of a value block of a parameter.
     * @param {object} block - A smalrubyRuby_blockParam block.
     * @returns {?string} The name of the parameter or of the variable that keeps it, or null when it has no value.
     */
    Generator.codeOfBlockParam = function (block) {
        return this.blockParamCodes_?.get(block.id) || null;
    };

    return Generator;
}
