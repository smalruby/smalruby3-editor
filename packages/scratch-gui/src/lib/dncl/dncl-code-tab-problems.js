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
 * The name a block shows: the variable of a variable block, the argument of an argument block, the
 * function of a call.
 * @param {object} block - The block.
 * @returns {?string} The name, or null.
 */
const shownName = (block) => {
    const fields = block.fields || {};
    const field = fields.VARIABLE || fields.LIST || fields.VALUE;
    if (field && typeof field.value === 'string') return field.value;
    if (block.mutation && typeof block.mutation.proccode === 'string') {
        return block.mutation.proccode.replace(/\s*%[snb]/g, '').trim();
    }
    return null;
};

/**
 * The block of a script that the Japanese cannot write.
 *
 * - `alone`: the script is a value block alone (`入力する` put by itself). Not for an error of a
 *   variable of the stage: the variable is the reason then.
 * - `inputNotKept`: an input that is not kept in a variable (`入力する` in `表示する`).
 * - `notJapanese`: a block that is not in the palette of the Japanese mode (a block made in
 *   another tab before).
 * - `other`: none of them is found: the first block of the script.
 * @param {function(string): ?object} getBlock - The block of an id.
 * @param {string} topId - The id of the first block of the script.
 * @param {?object} [error] - The error of the Japanese for the script.
 * @returns {{blockId: string, kind: string, opcode: ?string, name: ?string}} The block, the kind of
 *     the reason and the name the block shows (a variable, an argument), if any.
 */
const findCulprit = (getBlock, topId, error = null) => {
    const top = getBlock(topId);
    const topOpcode = top ? top.opcode : null;
    if (top && !top.next && isValueOpcode(topOpcode) && !(error && error.id === 'stageVariable')) {
        return { blockId: topId, kind: 'alone', opcode: topOpcode, name: shownName(top) };
    }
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
            const culprit = findCulprit(getBlock, scripts[index], byScript.get(index));
            if (seen.has(culprit.blockId)) return;
            seen.add(culprit.blockId);
            problems.push({ ...culprit, error: byScript.get(index) });
        });
    return problems;
};

/**
 * The words that tell a block that cannot be written (the keys of the messages of the code tab).
 * `what` and `how` are null when the error of the Japanese tells it (`detail`). The name in the
 * words is a message (`nameKey`: the name of a console block) or the name the block shows
 * (`nameText`: a variable, an argument, a function).
 * @param {{kind: string, opcode: ?string, name: ?string}} problem - The block.
 * @returns {{what: ?string, how: ?string, nameKey: ?string, nameText: ?string}} The keys of what is
 *     wrong and how to fix it, and the name.
 */
const problemWords = (problem) => {
    const none = { what: null, how: null, nameKey: null, nameText: null };
    if (!problem) return none;
    const nameKey =
        {
            smalrubyConsole_input: 'input',
            smalrubyConsole_inputInteger: 'inputInteger',
        }[problem.opcode] || null;
    const nameText = problem.name || null;
    const words = (what, how) => ({ what, how, nameKey, nameText: nameKey ? null : nameText });
    if (problem.kind === 'alone') {
        if (nameKey) return words('alone', 'keepInput');
        if (problem.opcode === 'data_variable' && nameText) return words('aloneVariable', 'useVariable');
        if (String(problem.opcode).startsWith('argument_reporter_') && nameText) {
            return words('argumentOutside', 'useArgument');
        }
        return { ...words('aloneValue', 'useValue'), nameText: null };
    }
    if (problem.kind === 'inputNotKept' && nameKey) return words('inputNotKept', 'keepInput');
    if (problem.kind === 'callWithoutDefinition' && nameText) return words('callWithoutDefinition', 'defineFunction');
    return none;
};

/**
 * The calls of functions that are not defined in the target (a definition deleted). The Ruby of
 * the blocks has nothing for them, so the Japanese would drop them without a word: the code tab
 * tells them instead (Issue #2654).
 * @param {object} target - The target.
 * @returns {Array<{blockId: string, kind: string, opcode: string, name: ?string}>} The calls.
 */
const callsWithoutDefinition = (target) => {
    if (!target || !target.blocks || !target.blocks._blocks) return [];
    const all = Object.values(target.blocks._blocks);
    const defined = new Set(
        all
            .filter((block) => block.opcode === 'procedures_prototype' && block.mutation)
            .map((block) => block.mutation.proccode),
    );
    return all
        .filter(
            (block) =>
                block.opcode === 'procedures_call' &&
                !block.shadow &&
                block.mutation &&
                !defined.has(block.mutation.proccode),
        )
        .map((block) => ({
            blockId: block.id,
            kind: 'callWithoutDefinition',
            opcode: block.opcode,
            name: shownName(block),
        }));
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

/**
 * The scripts the Japanese cannot write, when the errors are not on the lines of the Ruby (the
 * Japanese makes no Ruby, or the Ruby makes no blocks). Each script is checked with the function
 * definitions (a call needs its definition) that can be written together.
 * @param {object} params - The target and the check.
 * @param {object} params.target - The target.
 * @param {string|number} params.version - The Ruby version.
 * @param {function(string): Promise<?object>} params.check - The error of a Ruby (null when the
 *     Japanese can write it and the Ruby makes blocks again).
 * @returns {Promise<Array<{blockId: string, kind: string, opcode: ?string, name: ?string, error: object}>>}
 *     The blocks of the scripts that cannot be written.
 */
const failingScriptProblems = async ({ target, version, check }) => {
    if (!target || !target.blocks) return [];
    const scripts = scriptsOf(target);
    const getBlock = (id) => target.blocks.getBlock(id);
    const rubyOf = (ids) =>
        RubyGenerator.targetToCode(targetWithScripts(target, ids), { version, keepScriptOrder: true });
    const isDefinition = (id) => getBlock(id).opcode === 'procedures_definition';
    const definitions = scripts.filter(isDefinition);
    const failing = new Map();
    let goodDefinitions = definitions;
    if (definitions.length > 0 && (await check(rubyOf(definitions)))) {
        goodDefinitions = [];
        // Checked with the definitions found good: each of two definitions of the same function is good
        // alone, and without this the scripts checked with both of them would be told instead (#5078).
        // A definition that calls one written after it is good in the next round.
        let rest = definitions;
        let found = true;
        while (rest.length > 0 && found) {
            const stillFailing = [];
            for (const id of rest) {
                const error = await check(rubyOf(scripts.filter((s) => s === id || goodDefinitions.includes(s))));
                if (error) {
                    failing.set(id, error);
                    stillFailing.push(id);
                } else {
                    failing.delete(id);
                    goodDefinitions.push(id);
                }
            }
            found = stillFailing.length < rest.length;
            rest = stillFailing;
        }
    }
    for (const id of scripts) {
        if (isDefinition(id)) continue;
        const error = await check(rubyOf(scripts.filter((s) => s === id || goodDefinitions.includes(s))));
        if (error) failing.set(id, error);
    }
    const problems = [];
    const seen = new Set();
    scripts
        .filter((id) => failing.has(id))
        .forEach((id) => {
            const culprit = findCulprit(getBlock, id, failing.get(id));
            if (seen.has(culprit.blockId)) return;
            seen.add(culprit.blockId);
            problems.push({ ...culprit, error: failing.get(id) });
        });
    return problems;
};

export {
    INPUT_OPCODES,
    VALUE_OPCODES,
    isValueOpcode,
    findCulprit,
    scriptIndexOfLine,
    codeTabProblems,
    problemWords,
    callsWithoutDefinition,
    failingScriptProblems,
    remainingProblems,
    scriptLines,
};
