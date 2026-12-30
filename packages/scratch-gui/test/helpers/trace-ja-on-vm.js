// 日本語のプログラムを、日本語モードと同じ道（日本語 → Ruby → ブロック）で本物の VM で動かし、
// 動いた行の順・そのときの変数・表示・条件を調べた回数を記録する。
// 実行器（src/lib/lessons/answer-problems/trace-program.js）の答え合わせに使う。
import VM from '@smalruby/scratch-vm';
import { japaneseName } from '../../src/lib/dncl/dncl-runtime-warnings';
import { dnclToRuby } from '../../src/lib/dncl/dncl-to-ruby';
import { toProgramLine } from '../../src/lib/lessons/answer-problems/program-lines';
import { hookOpcodeExecution } from '../../src/lib/lessons/vm-execution-hook';
import { targetCodeToBlocks } from '../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const costume = {
    name: 'costume1',
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};
const targetJson = (isStage, name) => ({
    isStage,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: [costume],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const COUNTING_LOOP_RE = /ずつ(?:増や|減ら)しながら/;
const LOOP_OPCODE = 'control_repeat_until';
const CHECK_OPCODES = new Set([LOOP_OPCODE, 'control_if', 'control_if_else']);
// 終わらないくり返しで、テストが止まらないように
const MAX_FRAMES = 2000;

/** スプライトの変数を、日本語の名前で写す。 */
const snapshot = (sprite) => {
    const vars = {};
    Object.values(sprite.variables).forEach(({ name, value }) => {
        vars[japaneseName(name)] = Array.isArray(value) ? value.map(String) : String(value);
    });
    return vars;
};

/** スクリプトのブロックを、上から順に並べる（中のブロックは、くり返し・もしのすぐあと）。 */
const blocksInOrder = (sprite, id) => {
    const block = id && sprite.blocks.getBlock(id);
    if (!block) return [];
    const inside = ['SUBSTACK', 'SUBSTACK2'].flatMap((name) =>
        block.inputs[name] ? blocksInOrder(sprite, block.inputs[name].block) : [],
    );
    return [block, ...inside, ...blocksInOrder(sprite, block.next)];
};

/**
 * 文のブロックの、Ruby の行（1 から）。変換器は行を持たないブロックがある（2 つめの配列・`+=`）ので、
 * Ruby の文とブロックを、上から順に 1 つずつ対にする。
 * @param {object} sprite - スプライト（スクリプトは旗のブロックの 1 つだけ）。
 * @param {string} ruby - 旗のブロックの中の Ruby。
 * @returns {Map<string, number>} ブロックの id から行。
 */
const rubyLinesOfBlocks = (sprite, ruby) => {
    const [hat] = Object.values(sprite.blocks._blocks).filter((block) => block.topLevel);
    // 配列に入れる行は、空にするブロックと、1 つずつ足すブロックになる
    const blocks = blocksInOrder(sprite, hat.next).filter((block) => block.opcode !== 'data_addtolist');
    const rows = ruby
        .split('\n')
        .map((text, i) => ({ text: text.trim(), line: i + 1 }))
        .filter(({ text }) => !/^(?:end|else|#.*)?$/.test(text));
    if (rows.length !== blocks.length)
        throw new Error(`文 ${rows.length} 行とブロック ${blocks.length} 個が合わない`);
    return new Map(blocks.map((block, i) => [block.id, rows[i].line]));
};

/**
 * Run a program of the Japanese mode on a VM and note what it does.
 * @param {string} source - The program in Japanese (with the promises at its top, if any).
 * @returns {Promise<?object>} `{out, steps: [{line, vars, out}], checks, vars}` (`line` is the number in
 *   the problem, `vars` the values just before the line runs), or null when it makes no blocks.
 */
export const traceJaOnVm = async (source) => {
    const { ruby, errors, sourceMap } = dnclToRuby(source);
    if (errors.length > 0) return null;
    const vm = new VM();
    let unhook = () => {};
    try {
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        const code = ['when_flag_clicked do', ...ruby.split('\n').map((line) => `  ${line}`), 'end'].join('\n');
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        if (converter.errors.length > 0) return null;
        await converter.apply();

        const jaLines = source.split('\n');
        const lines = rubyLinesOfBlocks(sprite, ruby);
        const lineOf = (id) => {
            const line = lines.has(id) ? sourceMap.rubyLineToDnclLine(lines.get(id)) : null;
            return line
                ? { line: toProgramLine(source, line), counting: COUNTING_LOOP_RE.test(jaLines[line - 1]) }
                : null;
        };
        // `i を 1 から …` は「i に入れる」「くり返す（調べる）」「i を増やす」の 3 つのブロックになる。
        // 増やすブロックは、くり返しの中のいちばん下にある。
        const increments = new Map();
        Object.values(sprite.blocks._blocks).forEach((block) => {
            const at = block.opcode === LOOP_OPCODE && lineOf(block.id);
            if (!at || !at.counting) return;
            let id = block.inputs.SUBSTACK.block;
            while (sprite.blocks.getBlock(id).next) id = sprite.blocks.getBlock(id).next;
            increments.set(id, at);
        });

        const out = [];
        const steps = [];
        const checks = {};
        vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (text) => out.push(text));
        unhook = hookOpcodeExecution(vm.runtime, (opcode, _args, util) => {
            const id = util.thread.peekStack();
            const block = sprite.blocks.getBlock(id);
            if (!block || block.opcode !== opcode) return;
            const at = increments.get(id) || lineOf(id);
            if (!at) return;
            if (CHECK_OPCODES.has(opcode)) checks[at.line] = (checks[at.line] || 0) + 1;
            if (opcode === LOOP_OPCODE && at.counting) return;
            steps.push({ line: at.line, vars: snapshot(sprite), out: out.length });
        });
        vm.runtime.currentStepTime = 1000 / 30;
        vm.greenFlag();
        for (let i = 0; i < MAX_FRAMES && vm.runtime.threads.length > 0; i++) vm.runtime._step();
        return { out, steps, checks, vars: snapshot(sprite) };
    } finally {
        unhook();
        vm.stopAll();
        vm.runtime.quit();
    }
};
