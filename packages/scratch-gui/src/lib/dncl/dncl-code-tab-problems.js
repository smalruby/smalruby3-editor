// === Smalruby: This file is Smalruby-specific (the blocks the code tab cannot write in Japanese) ===
import RubyGenerator from '../ruby-generator';
import { isDnclAllowedBlock } from './dncl-block-filter';

/**
 * The blocks that keep the code tab from opening the Japanese tab (issue #2654).
 *
 * Going from the code tab to the Japanese tab, the blocks that the Japanese cannot write keep the
 * student in the code tab: the blocks were made there, and a tab the student does not know (the
 * Ruby tab) does not tell what to fix. The code tab tells which block it is, in the words of the
 * blocks, and how to fix it (docs/dncl/README.md, "コードタブから日本語タブへ").
 *
 * The Ruby of the blocks is turned into Japanese (`rubyToDncl`), whose errors are on the lines of
 * the Ruby. The Ruby of the scripts written one after another (`keepScriptOrder`) gives the lines
 * of each script, and the block that cannot be written is looked for in the script of the line.
 */

/** The console blocks that give an input: the Japanese writes them only as a value to keep. */
const INPUT_OPCODES = ['smalrubyConsole_input', 'smalrubyConsole_inputInteger'];

/**
 * The places that keep an input (`x = 【外部からの入力】`, `Data[0] = 【外部からの入力】`): the
 * block and the name of its input.
 */
const INPUT_PLACES = {
    data_setvariableto: 'VALUE',
    data_replaceitemoflist: 'ITEM',
};

/**
 * The value blocks of the palette of the Japanese mode other than the operators (all of them are
 * value blocks): the blocks that can be put alone in the script area.
 */
const VALUE_OPCODES = [
    ...INPUT_OPCODES,
    'data_variable',
    'data_listcontents',
    'data_itemoflist',
    'data_lengthoflist',
    'data_listcontainsitem',
    'argument_reporter_string_number',
    'argument_reporter_boolean',
];

/**
 * Whether a block of the palette of the Japanese mode is a value block (a reporter).
 * @param {string} opcode - The opcode of the block.
 * @returns {boolean} True for a value block.
 */
const isValueOpcode = (opcode) =>
    typeof opcode === 'string' && (opcode.startsWith('operator_') || VALUE_OPCODES.includes(opcode));

/**
 * The blocks of a script, in the order they are read: a block, the blocks in its inputs, then the
 * next block. Shadow blocks (the numbers and the menus of the inputs) are left out.
 * @param {function(string): ?object} getBlock - The block of an id (`target.blocks.getBlock`).
 * @param {string} topId - The id of the first block of the script.
 * @returns {Array<object>} The blocks.
 */
const scriptBlocks = (getBlock, topId) => {
    const found = [];
    const seen = new Set();
    const visit = (id) => {
        let blockId = id;
        while (blockId && !seen.has(blockId)) {
            seen.add(blockId);
            const block = getBlock(blockId);
            if (!block) return;
            if (!block.shadow) found.push(block);
            Object.values(block.inputs || {}).forEach((input) => {
                if (input && input.block) visit(input.block);
            });
            blockId = block.next;
        }
    };
    visit(topId);
    return found;
};

/**
 * Whether an input block keeps its value (`x = 【外部からの入力】`).
 * @param {function(string): ?object} getBlock - The block of an id.
 * @param {object} block - The input block.
 * @returns {boolean} True when the input is the value of a variable or of an element of a list.
 */
const isKeptInput = (getBlock, block) => {
    const parent = block.parent ? getBlock(block.parent) : null;
    if (!parent) return false;
    const inputName = INPUT_PLACES[parent.opcode];
    const input = inputName && parent.inputs && parent.inputs[inputName];
    return Boolean(input && input.block === block.id);
};

/**
 * The block of a script that the Japanese cannot write.
 *
 * - `alone`: the script is a value block alone (`入力する` put by itself).
 * - `inputNotKept`: an input that is not kept in a variable (`入力する` in `表示する`).
 * - `notJapanese`: a block that is not in the palette of the Japanese mode (a block made in
 *   another tab before).
 * - `other`: none of them is found: the first block of the script.
 * @param {function(string): ?object} getBlock - The block of an id.
 * @param {string} topId - The id of the first block of the script.
 * @returns {{blockId: string, kind: string, opcode: ?string}} The block and the kind of the reason.
 */
const findCulprit = (getBlock, topId) => {
    const top = getBlock(topId);
    const topOpcode = top ? top.opcode : null;
    if (top && !top.next && isValueOpcode(topOpcode)) return { blockId: topId, kind: 'alone', opcode: topOpcode };
    const blocks = scriptBlocks(getBlock, topId);
    const input = blocks.find((block) => INPUT_OPCODES.includes(block.opcode) && !isKeptInput(getBlock, block));
    if (input) return { blockId: input.id, kind: 'inputNotKept', opcode: input.opcode };
    const other = blocks.find((block) => !isDnclAllowedBlock(block.opcode));
    if (other) return { blockId: other.id, kind: 'notJapanese', opcode: other.opcode };
    return { blockId: topId, kind: 'other', opcode: topOpcode };
};

/**
 * The script a line of the Ruby belongs to.
 * @param {Array<number>} lineEnds - The last line (1-based) of each script.
 * @param {number} line - The line (1-based).
 * @returns {number} The index of the script, or -1.
 */
const scriptIndexOfLine = (lineEnds, line) => {
    if (!Array.isArray(lineEnds) || typeof line !== 'number' || line < 1) return -1;
    return lineEnds.findIndex((end) => line <= end);
};

/**
 * The blocks that keep the code tab from writing the Japanese, one for each script with an error,
 * in the order of the scripts.
 * @param {object} params - The scripts and the errors.
 * @param {Array<string>} params.scripts - The ids of the first blocks of the scripts.
 * @param {Array<number>} params.lineEnds - The last line of each script in the Ruby.
 * @param {Array<object>} params.errors - The errors of `rubyToDncl` (`line` is 1-based).
 * @param {function(string): ?object} params.getBlock - The block of an id.
 * @returns {Array<{blockId: string, kind: string, opcode: ?string, error: object}>} The blocks
 *     (empty when no error is on a line of a script).
 */
const codeTabProblems = ({ scripts, lineEnds, errors, getBlock }) => {
    const byScript = new Map();
    (errors || []).forEach((error) => {
        const index = scriptIndexOfLine(lineEnds, error.line);
        if (index < 0 || index >= scripts.length || byScript.has(index)) return;
        byScript.set(index, error);
    });
    const problems = [];
    const seen = new Set();
    [...byScript.keys()]
        .sort((a, b) => a - b)
        .forEach((index) => {
            const culprit = findCulprit(getBlock, scripts[index]);
            if (seen.has(culprit.blockId)) return;
            seen.add(culprit.blockId);
            problems.push({ ...culprit, error: byScript.get(index) });
        });
    return problems;
};

/**
 * The words that tell a block that cannot be written (the keys of the messages of the code tab).
 * `what` and `how` are null when the error of the Japanese tells it (`detail`).
 * @param {{kind: string, opcode: ?string}} problem - The block.
 * @returns {{what: ?string, how: ?string, name: ?string}} The keys of what is wrong, how to fix it
 *     and the name of the block.
 */
const problemWords = (problem) => {
    const name = {
        smalrubyConsole_input: 'input',
        smalrubyConsole_inputInteger: 'inputInteger',
    }[problem && problem.opcode];
    if (problem && problem.kind === 'alone') {
        return name ? { what: 'alone', how: 'keepInput', name } : { what: 'aloneValue', how: 'useValue', name: null };
    }
    if (problem && problem.kind === 'inputNotKept' && name) return { what: 'inputNotKept', how: 'keepInput', name };
    return { what: null, how: null, name: null };
};

/**
 * The problems that are still there after the blocks are changed: a deleted block, or another
 * sprite edited, takes them away.
 * @param {Array<object>} problems - The problems (`blockId`, `targetId`).
 * @param {?string} targetId - The id of the target being edited.
 * @param {function(string): boolean} hasBlock - Whether the target being edited has a block.
 * @returns {Array<object>} The problems that are still there (the same array when none is gone).
 */
const remainingProblems = (problems, targetId, hasBlock) => {
    if (!problems || problems.length === 0) return problems;
    const remaining = problems.filter(
        (problem) => problem.targetId === targetId && (!problem.blockId || hasBlock(problem.blockId)),
    );
    return remaining.length === problems.length ? problems : remaining;
};

/**
 * The scripts of a target in the order the generator writes them (`Generator#getScripts`).
 * @param {object} target - The target.
 * @returns {Array<string>} The ids of the first blocks of the scripts.
 */
const scriptsOf = (target) =>
    target.blocks.getScripts().filter((id) => {
        const block = target.blocks.getBlock(id);
        return block && !block.shadow;
    });

/**
 * The target with only some of its scripts, for the generator.
 * @param {object} target - The target.
 * @param {Array<string>} scripts - The ids of the scripts to keep.
 * @returns {object} The target that has only those scripts.
 */
const targetWithScripts = (target, scripts) => {
    const blocks = Object.create(target.blocks, { getScripts: { value: () => scripts.slice() } });
    return Object.create(target, { blocks: { value: blocks } });
};

/**
 * The number of the lines of a code.
 * @param {string} code - The code.
 * @returns {number} The number of the lines (a last newline does not make a line).
 */
const lineCountOf = (code) => {
    if (!code) return 0;
    return code.replace(/\n$/, '').split('\n').length;
};

/**
 * The last line of each script in the Ruby that the Japanese tab writes from the blocks (the
 * scripts in the order they were written). Null when the Ruby is not that Ruby.
 * @param {object} target - The target.
 * @param {string|number} version - The Ruby version.
 * @param {string} ruby - The Ruby the errors are on.
 * @returns {?{scripts: Array<string>, lineEnds: Array<number>}} The scripts and their last lines.
 */
const scriptLines = (target, version, ruby) => {
    if (!target || !target.blocks) return null;
    const scripts = scriptsOf(target);
    let code = '';
    const lineEnds = scripts.map((_id, index) => {
        code = RubyGenerator.targetToCode(targetWithScripts(target, scripts.slice(0, index + 1)), {
            version,
            keepScriptOrder: true,
        });
        return lineCountOf(code);
    });
    if (code !== ruby) return null;
    return { scripts, lineEnds };
};

export {
    INPUT_OPCODES,
    VALUE_OPCODES,
    isValueOpcode,
    findCulprit,
    scriptIndexOfLine,
    codeTabProblems,
    problemWords,
    remainingProblems,
    scriptLines,
};
