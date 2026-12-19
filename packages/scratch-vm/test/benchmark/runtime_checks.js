// Benchmark of the runtime boundary checks (src/smalruby/runtime-checks/).
//
// It runs projects shaped like the games of the Ruby mode (forever loops, many clones,
// lists) with the checks off and on, and compares how many loop iterations they finish
// per millisecond of `runtime._step()`. It also times each watched block alone.
//
//   cd packages/scratch-vm && node test/benchmark/runtime_checks.js [--rounds 5] [--steps 60] [--no-quiet]
//
// --no-quiet turns off the short cuts (QUIET of checks.js) to see what they save.
//
// Not part of `tap`: the numbers depend on the machine. The results are in
// docs/dncl/README.md ("実行時のチェックの速さ").

const VirtualMachine = require('../../src/virtual-machine');
const sb3 = require('../../src/serialization/sb3');
const RuntimeChecks = require('../../src/smalruby/runtime-checks');
const { CHECKS } = require('../../src/smalruby/runtime-checks/checks');

const argValue = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};
const ROUNDS = argValue('rounds', 5);
const WARMUP_STEPS = argValue('warmup', 30);
const STEPS = argValue('steps', 60);
const CALLS = argValue('calls', 300000);
const NO_QUIET = process.argv.includes('--no-quiet');

const checksOf = (runtime) => {
    if (NO_QUIET && !runtime._smalrubyRuntimeChecks) {
        runtime._smalrubyRuntimeChecks = new RuntimeChecks(runtime, CHECKS, {});
    }
    return RuntimeChecks.of(runtime);
};

// --- building the blocks of a project ---

const num = (value) => ({ num: value });
const text = (value) => ({ text: value });

class Script {
    constructor(variables, lists) {
        this.blocks = {};
        this.count = 0;
        this.variables = variables;
        this.lists = lists;
    }

    _id() {
        this.count += 1;
        return `b${this.count}`;
    }

    _input(parent, value) {
        if (value && typeof value.num !== 'undefined') return [1, [4, String(value.num)]];
        if (value && typeof value.text !== 'undefined') return [1, [10, String(value.text)]];
        if (value && value.variable) return [3, [12, value.variable, this.variables[value.variable]], [10, '']];
        if (value && value.stack) {
            this._link(value.stack, parent);
            return [2, value.stack[0]];
        }
        // A reporter block.
        this.blocks[value].parent = parent;
        return [3, value, [10, '']];
    }

    block(opcode, inputs = {}, fields = {}) {
        const id = this._id();
        const block = { opcode, next: null, parent: null, inputs: {}, fields, shadow: false, topLevel: false };
        this.blocks[id] = block;
        for (const name of Object.keys(inputs)) block.inputs[name] = this._input(id, inputs[name]);
        return id;
    }

    shadow(opcode, fields) {
        const id = this.block(opcode, {}, fields);
        this.blocks[id].shadow = true;
        return id;
    }

    variable(name) {
        return { variable: name };
    }

    variableField(name) {
        return { VARIABLE: [name, this.variables[name]] };
    }

    listField(name) {
        return { LIST: [name, this.lists[name]] };
    }

    _link(ids, parent) {
        ids.forEach((id, i) => {
            this.blocks[id].parent = i === 0 ? parent : ids[i - 1];
            this.blocks[id].next = i + 1 < ids.length ? ids[i + 1] : null;
        });
    }

    script(ids) {
        this._link(ids, null);
        Object.assign(this.blocks[ids[0]], { topLevel: true, x: 0, y: 0 });
    }

    // The loop of a game: the body, and one more to the counter `n` that the benchmark reads.
    forever(body) {
        const count = this.block('data_changevariableby', { VALUE: num(1) }, this.variableField('n'));
        return this.block('control_forever', { SUBSTACK: { stack: [...body, count] } });
    }
}

const VARIABLES = { n: 'varN', v: 'varV', w: 'varW', s: 'varS', i: 'varI' };
const LISTS = { A: 'listA' };

const costume = {
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    name: 'c',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
};

const makeProject = (build) => {
    const stage = new Script(VARIABLES, LISTS);
    const sprite = new Script(VARIABLES, LISTS);
    build(stage, sprite);
    const variables = {};
    for (const name of Object.keys(VARIABLES)) variables[VARIABLES[name]] = [name, 0];
    const target = (isStage, name, script) => ({
        isStage,
        name,
        variables: isStage ? variables : {},
        lists: isStage ? { [LISTS.A]: ['A', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]] } : {},
        broadcasts: {},
        blocks: script.blocks,
        comments: {},
        currentCostume: 0,
        costumes: isStage ? [] : [costume],
        sounds: [],
        volume: 100,
        ...(isStage ? {} : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false }),
    });
    return {
        targets: [target(true, 'Stage', stage), target(false, 'Sprite1', sprite)],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
    };
};

// --- the projects ---

// A forever loop of calculations (`v = (v + 1) * 3 % 7 / 2 - 1`): +, *, %, / and - are all watched.
const calculation = (stage) => {
    const add = stage.block('operator_add', { NUM1: stage.variable('v'), NUM2: num(1) });
    const mul = stage.block('operator_multiply', { NUM1: add, NUM2: num(3) });
    const mod = stage.block('operator_mod', { NUM1: mul, NUM2: num(7) });
    const div = stage.block('operator_divide', { NUM1: mod, NUM2: num(2) });
    const sub = stage.block('operator_subtract', { NUM1: div, NUM2: num(1) });
    const set = stage.block('data_setvariableto', { VALUE: sub }, stage.variableField('v'));
    stage.script([stage.block('event_whenflagclicked'), stage.forever([set])]);
};

// A forever loop over a list: read, replace, add, insert and delete (all watched).
const list = (stage) => {
    const index = () =>
        stage.block('operator_add', {
            NUM1: stage.block('operator_mod', { NUM1: stage.variable('i'), NUM2: num(10) }),
            NUM2: num(1),
        });
    const changeI = stage.block('data_changevariableby', { VALUE: num(1) }, stage.variableField('i'));
    const read = stage.block(
        'data_setvariableto',
        { VALUE: stage.block('data_itemoflist', { INDEX: index() }, stage.listField('A')) },
        stage.variableField('w'),
    );
    const replace = stage.block(
        'data_replaceitemoflist',
        { INDEX: index(), ITEM: stage.variable('w') },
        stage.listField('A'),
    );
    const addItem = stage.block('data_addtolist', { ITEM: stage.variable('i') }, stage.listField('A'));
    const insert = stage.block('data_insertatlist', { INDEX: num(1), ITEM: num(0) }, stage.listField('A'));
    const del1 = stage.block('data_deleteoflist', { INDEX: text('last') }, stage.listField('A'));
    const del2 = stage.block('data_deleteoflist', { INDEX: num(1) }, stage.listField('A'));
    stage.script([
        stage.block('event_whenflagclicked'),
        stage.forever([changeI, read, replace, addItem, insert, del1, del2]),
    ]);
};

// A forever loop over a text: a letter of it and its length.
const string = (stage) => {
    const changeI = stage.block('data_changevariableby', { VALUE: num(1) }, stage.variableField('i'));
    const position = stage.block('operator_add', {
        NUM1: stage.block('operator_mod', { NUM1: stage.variable('i'), NUM2: num(11) }),
        NUM2: num(1),
    });
    const letter = stage.block('operator_letter_of', { LETTER: position, STRING: text('hello world') });
    const set = stage.block('data_setvariableto', { VALUE: letter }, stage.variableField('s'));
    stage.script([stage.block('event_whenflagclicked'), stage.forever([changeI, set])]);
};

// A game with many clones: 100 clones move and bounce in their own forever loops
// (round robin: without a renderer the motion blocks do not redraw, so a frame does not end early).
const clones = (stage, sprite) => {
    const create = sprite.block('control_create_clone_of', {
        CLONE_OPTION: sprite.shadow('control_create_clone_of_menu', { CLONE_OPTION: ['_myself_', null] }),
    });
    const repeat = sprite.block('control_repeat', { TIMES: num(100), SUBSTACK: { stack: [create] } });
    sprite.script([sprite.block('event_whenflagclicked'), sprite.block('looks_hide'), repeat]);

    const step = sprite.block('operator_add', {
        NUM1: sprite.block('operator_random', { FROM: num(1), TO: num(3) }),
        NUM2: num(1),
    });
    const move = sprite.block('motion_movesteps', { STEPS: step });
    const bounce = sprite.block('motion_ifonedgebounce');
    const turn = sprite.block('motion_turnright', {
        DEGREES: sprite.block('operator_divide', {
            NUM1: sprite.block('operator_subtract', { NUM1: num(15), NUM2: num(5) }),
            NUM2: num(2),
        }),
    });
    sprite.script([
        sprite.block('control_start_as_clone'),
        sprite.block('looks_show'),
        sprite.forever([move, bounce, turn]),
    ]);
};

const PROJECTS = [
    { name: 'calculation', title: '計算のずっと繰り返す', build: calculation },
    { name: 'list', title: '配列のずっと繰り返す', build: list },
    { name: 'string', title: '文字の位置のずっと繰り返す', build: string },
    { name: 'clones', title: 'クローン 100 個が動く', build: clones, threads: 100 },
];

// --- measuring ---

const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const runOnce = async (project, enabled) => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeProject(project.build), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    vm.runtime.currentStepTime = 1000 / 30;
    checksOf(vm.runtime).setEnabled(enabled);
    let violations = 0;
    vm.runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, () => {
        violations += 1;
    });
    vm.greenFlag();
    for (let i = 0; i < WARMUP_STEPS; i++) vm.runtime._step();
    const counter = vm.runtime.getTargetForStage().lookupVariableById(VARIABLES.n);
    counter.value = 0;
    let elapsed = 0;
    for (let i = 0; i < STEPS; i++) {
        const start = process.hrtime.bigint();
        vm.runtime._step();
        elapsed += Number(process.hrtime.bigint() - start) / 1e6;
    }
    const iterations = Number(counter.value);
    const threads = vm.runtime.threads.length;
    vm.quit();
    return { perMs: iterations / elapsed, threads, violations };
};

const measureProject = async (project) => {
    const off = [];
    const on = [];
    let sample = null;
    for (let round = 0; round < ROUNDS; round++) {
        // Alternate the order so that the warming of the JIT does not favour one side.
        const order = round % 2 ? [true, false] : [false, true];
        for (const enabled of order) {
            const result = await runOnce(project, enabled);
            (enabled ? on : off).push(result.perMs);
            if (enabled) sample = result;
        }
    }
    const offPerMs = median(off);
    const onPerMs = median(on);
    return {
        offPerMs,
        onPerMs,
        ratio: onPerMs / offPerMs,
        sample,
    };
};

// Each watched block alone, called directly with the arguments a valid program gives.
const PRIMITIVE_CALLS = [
    ['operator_add', () => ({ NUM1: 3, NUM2: '4' })],
    ['operator_subtract', () => ({ NUM1: 3, NUM2: '4' })],
    ['operator_multiply', () => ({ NUM1: 3, NUM2: '4' })],
    ['operator_divide', () => ({ NUM1: 3, NUM2: '4' })],
    ['operator_mod', () => ({ NUM1: 3, NUM2: '4' })],
    ['operator_mathop', () => ({ OPERATOR: 'floor', NUM: '4.5' })],
    ['operator_random', () => ({ FROM: 1, TO: 10 })],
    ['operator_letter_of', () => ({ LETTER: 3, STRING: 'hello' })],
    ['data_itemoflist', () => ({ INDEX: 2, LIST: { id: LISTS.A, name: 'A' } })],
    ['data_replaceitemoflist', () => ({ INDEX: 2, ITEM: 'x', LIST: { id: LISTS.A, name: 'A' } })],
];

const timeCalls = (fn, makeArgs, util) => {
    const args = makeArgs();
    const start = process.hrtime.bigint();
    for (let i = 0; i < CALLS; i++) fn(args, util);
    return Number(process.hrtime.bigint() - start) / CALLS;
};

const measurePrimitives = async () => {
    const vm = new VirtualMachine();
    const { targets, extensions } = await sb3.deserialize(makeProject(calculation), vm.runtime);
    await vm.installTargets(targets, extensions, true);
    const stage = vm.runtime.getTargetForStage();
    const util = { target: stage, thread: null };
    const checks = checksOf(vm.runtime);
    const rows = [];
    for (const [opcode, makeArgs] of PRIMITIVE_CALLS) {
        const offNs = [];
        const onNs = [];
        for (let round = 0; round < ROUNDS; round++) {
            checks.setEnabled(false);
            offNs.push(timeCalls(vm.runtime._primitives[opcode], makeArgs, util));
            checks.setEnabled(true);
            onNs.push(timeCalls(vm.runtime._primitives[opcode], makeArgs, util));
        }
        checks.setEnabled(false);
        rows.push({ opcode, offNs: median(offNs), onNs: median(onNs) });
    }
    vm.quit();
    return rows;
};

const main = async () => {
    // Keep the log of the VM (no storage for the costume and so on) out of the results.
    require('minilog').disable();
    console.log(
        `node ${process.version} / ${process.platform} ${process.arch} / rounds ${ROUNDS}, steps ${STEPS}${NO_QUIET ? ', no quiet' : ''}`,
    );
    // Without a renderer nothing redraws, so every step runs the threads for the whole work time
    // of the frame (75% of 1000 / 30 ms): compare how much work is done in it.
    console.log('\n作品: 1 ms あたりのくり返しの回数と、くり返し 1 回の時間（中央値）');
    console.log('| 作品 | なし（回/ms） | あり（回/ms） | あり / なし | なし（µs/回） | あり（µs/回） |');
    console.log('|---|---:|---:|---:|---:|---:|');
    for (const project of PROJECTS) {
        const r = await measureProject(project);
        if (r.sample.violations > 0) throw new Error(`${project.name}: ${r.sample.violations} violations`);
        if (r.sample.threads < (project.threads || 1))
            throw new Error(`${project.name}: ${r.sample.threads} threads`);
        const cells = [
            project.title,
            r.offPerMs.toFixed(1),
            r.onPerMs.toFixed(1),
            `${(r.ratio * 100).toFixed(0)}%`,
            (1000 / r.offPerMs).toFixed(2),
            (1000 / r.onPerMs).toFixed(2),
        ];
        console.log(`| ${cells.join(' | ')} |`);
    }
    console.log(`\nブロック 1 回あたりの時間（ns、${CALLS} 回の中央値）`);
    console.log('| ブロック | チェックなし | チェックあり | 差 |');
    console.log('|---|---:|---:|---:|');
    for (const { opcode, offNs, onNs } of await measurePrimitives()) {
        const diff = onNs - offNs;
        console.log(
            `| \`${opcode}\` | ${offNs.toFixed(0)} | ${onNs.toFixed(0)} | ${diff >= 0 ? '+' : ''}${diff.toFixed(0)} |`,
        );
    }
};

main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
