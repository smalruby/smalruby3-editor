// === Smalruby: This file is Smalruby-specific (answer problems: run a program and note what it does) ===
// 問題の答え・判定・「1 行ずつ見る」のもとになる記録。日本語タブと同じ道（日本語 → Ruby → ブロック）で、本物の VM で動かし、
// 行の順・変数の値・表示・回数を記録する。式や文の意味は、ここには書かない（VM が正）。
//
// 画面の VM は使わず、動かすたびに別の VM（isolated-vm.js）を作って捨てる。裏で数を変えて何回も動かすので、画面の VM で動かすと、
// 生徒の作品・ステージ・コンソールが途中で変わり、動いているプログラムも止まるため。
//
// 配列の番号の外れと 0 での割り算は、VM はそのまま続けるが、日本語タブの見張り（scratch-vm の runtime-checks）で見つけて、
// その行で止める（まちがいに気づけるように）。何も入っていない変数は、ふだんのエディタと同じく 0 として続く。
import { parse, settingsOfSource } from '@smalruby/ja-notation';
import RuntimeChecks from '@smalruby/scratch-vm/src/smalruby/runtime-checks';
import { japaneseScriptsToRun } from '../../../containers/ruby-tab/dncl-green-flag';
import { japaneseName, shownIndex } from '../../dncl/dncl-runtime-warnings';
import { dnclToRuby } from '../../dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../ruby-to-blocks-converter';
import { SMALRUBY_CONSOLE_EXTENSION_ID } from '../../smalruby-console-loaded';
import { createIsolatedVm } from '../isolated-vm';
import { hookOpcodeExecution } from '../vm-execution-hook';
import { toEditorLine, toProgramLine } from './program-lines';
import { statementsOf } from './statement-lines';

/** 記録する行の数の上限。超えたら、終わらないとみなす。 */
export const STEP_LIMIT = 3000;

// 行が進まないまま終わらないときに、待つのをやめるまでの時間（ms）
const TIME_LIMIT = 5000;

/** 止まった理由の種類。 */
export const RUN_ERRORS = Object.freeze({
    // プログラムとして読めない（打ちまちがい）
    SYNTAX: 'syntax',
    // 動かすと計算できない（配列の番号の外れ・0 での割り算）
    RUNTIME: 'runtime',
    // 終わらない
    ENDLESS: 'endless',
    // 読めるが、この問題では動かせない（ブロックにできない・入力を待つ）
    UNSUPPORTED: 'unsupported',
});

const COSTUME = {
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
    costumes: [COSTUME],
    sounds: [],
    currentCostume: 0,
    volume: 100,
    layerOrder: isStage ? 0 : 1,
});

const EMPTY_PROJECT = {
    targets: [targetJson(true, 'Stage'), { ...targetJson(false, 'Sprite1'), visible: false }],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0' },
};

const NUMBER_TEXT = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]\d+)?$/;

/**
 * VM の値を、JavaScript の値にする（プログラムに書いた数は、VM では "10" のような文字のまま入っている）。
 * @param {*} value - VM の変数の値。
 * @returns {number|string|boolean|Array} 値。
 */
const valueOf = (value) => {
    if (Array.isArray(value)) return value.map(valueOf);
    if (typeof value === 'string' && NUMBER_TEXT.test(value)) return Number(value);
    // -0 は 0 にそろえる
    return value === 0 ? 0 : value;
};

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

const CHECK_MESSAGES = {
    C1: ({ kind, index, length, name }, indexBase) => {
        const what = kind === 'string' ? '文字列' : `配列「${japaneseName(name)}」`;
        if (length === 0) return `${what}は空なので、値を取り出せません。`;
        const last = length - 1 + indexBase;
        const shown = shownIndex(index, indexBase);
        return `${what}の番号が ${shown} になりました。使える番号は ${indexBase} から ${last} までです。`;
    },
    C3: () => '0 で割ることはできません。',
};

// 表の値を取るために足す行の変数。記録には出さない
const PROBE_NAME = 'lesson_probe_';
const PROBE_RE = new RegExp(`^${PROBE_NAME}(\\d+)$`);

// 構文木の中の、いちばん下の行。
const lastLineOf = (node) =>
    Object.values(node).reduce(
        (last, value) => (value && typeof value === 'object' ? Math.max(last, lastLineOf(value)) : last),
        Number.isInteger(node.line) ? node.line : 0,
    );

const findStatement = (node, line) => {
    if (!node || typeof node !== 'object') return null;
    // 1 行に 2 つの文があるときは、あとの文が終わってから
    if (Array.isArray(node)) {
        const found = node.filter((child) => child && child.line === line);
        if (found.length > 0) return found[found.length - 1];
    }
    return Object.values(node).reduce((found, child) => found || findStatement(child, line), null);
};

/**
 * 表の行が終わる所に、列の式を変数に入れる行を足す（式の値も、VM に計算させるため）。行の番号は、足す前のものに戻せる。
 * @param {string} source - 本文（標準の形）。
 * @param {?{line: number, cols: Array<string>}} probe - 表。
 * @returns {{text: string, lineOf: function(number): ?number}} 動かす本文と、その行 → 問題文の行番号。
 */
const withProbe = (source, probe) => {
    const statement = probe && findStatement(parse(source).program, toEditorLine(source, probe.line));
    if (!statement) return { text: source, lineOf: (line) => toProgramLine(source, line) };
    const rows = source.split('\n');
    const end = lastLineOf(statement);
    const indent = rows[statement.line - 1].match(/^\s*/)[0];
    const added = probe.cols.map((col, i) => `${indent}${PROBE_NAME}${i} = ${col}`);
    return {
        text: [...rows.slice(0, end), ...added, ...rows.slice(end)].join('\n'),
        lineOf: (line) => {
            if (line <= end) return toProgramLine(source, line);
            return line <= end + added.length ? probe.line : toProgramLine(source, line - added.length);
        },
    };
};

/** 動いているあいだの記録。 */
class Recorder {
    constructor({ target, statements, indexBase, limit }) {
        this.target = target;
        this.statements = statements;
        this.indexBase = indexBase;
        this.limit = limit;
        // 値を入れた変数（入れた順）。何も入れていない変数は、VM では 0 だが、記録には出さない
        this.variables = new Map();
        // くり返しのブロックの id → 中に入ってから回った回数
        this.times = new Map();
        // くり返しのブロックの id → これまでに終わったときの、いちばん多い回数
        this.longest = new Map();
        this.probed = [];
        this.record = { out: [], steps: [], count: {}, checks: {}, rows: [], rowSteps: [], error: null };
    }

    get isStopped() {
        return this.record.error !== null;
    }

    stop(kind, line, message) {
        if (!this.isStopped) this.record.error = { kind, line, message };
    }

    print(text) {
        if (!this.isStopped) this.record.out.push(text);
    }

    push(line) {
        const vars = {};
        this.variables.forEach((variable, name) => {
            vars[name] = valueOf(variable.value);
        });
        this.record.steps.push({ line, vars, out: this.record.out.length });
    }

    tally(table, line) {
        this.record[table][line] = (this.record[table][line] || 0) + 1;
    }

    // 文が動きはじめる直前。
    begin(statement) {
        const { line, kind, startsLine } = statement;
        // 行の分からない文は記録に出さない（`line: null` は、終わったあとの印）
        if (line === null) return;
        if (kind === 'simple' && startsLine) this.tally('count', line);
        if (kind !== 'simple' && kind !== 'step') this.tally('checks', line);
        // `i を 1 から …` は、i に入れる・i を増やすときに 1 つと数える。終わりをこえたかを調べるのは、その続き
        if (kind !== 'counting') this.push(line);
    }

    // くり返しが、中に入ってから何回めかを数える。
    turn(id, thread) {
        const times = this.times.get(id) || 0;
        if (thread.peekStackFrame().isLoop) {
            this.times.set(id, times + 1);
        } else {
            this.longest.set(id, Math.max(this.longest.get(id) || 0, times));
            this.times.set(id, 0);
        }
    }

    // 終わらないのは、いま回っている中で、いちばん多く回っているくり返し。前に終わったことのあるくり返しは、そのときの回数を
    // こえた分だけを数える（終わらないくり返しの中の、100 回で終わるくり返しを指さないように）。
    stopEndless(line, thread) {
        const extra = (id) => (this.times.get(id) || 0) - (this.longest.get(id) || 0);
        const [endless] = thread.stack.filter((id) => extra(id) > 0).sort((a, b) => extra(b) - extra(a));
        if (endless) {
            const at = this.statements.get(endless);
            this.stop(RUN_ERRORS.ENDLESS, at.line, 'くり返しが終わりません。止まる条件を見直しましょう。');
        } else {
            this.stop(RUN_ERRORS.ENDLESS, line, 'プログラムが終わりません。止まる条件を見直しましょう。');
        }
    }

    // ブロックが動く直前（見張りの listener）。
    execute(opcode, args, util) {
        const { thread } = util;
        const id = thread.peekStack();
        const statement = this.statements.get(id);
        const block = statement && this.target.blocks.getBlock(id);
        // 値のブロックは、文のブロックの前に動く。関数を呼ぶブロックは、関数から戻ったときにもう一度動く
        if (this.isStopped || !block || block.opcode !== opcode) return;
        if (opcode === 'procedures_call' && util.stackFrame.executed) return;
        const variable = args.VARIABLE || args.LIST;
        const name = variable ? japaneseName(variable.name) : null;
        if (statement.isProbe) {
            this.probed.push(valueOf(args.VALUE));
            if (statement.isLastProbe) {
                this.record.rows.push(this.probed);
                this.record.rowSteps.push(this.record.steps.length);
                this.probed = [];
            }
            return;
        }
        if (statement.kind === 'loop' || statement.kind === 'counting') this.turn(id, thread);
        if (statement.first === id) this.begin(statement);
        // 関数の値を受けとる変数などは、生徒の書いた変数ではない
        if (name && !statement.helpers.has(id) && !this.variables.has(name)) {
            const held = this.target.lookupVariableById(variable.id);
            if (held) this.variables.set(name, held);
        }
        if (this.record.steps.length > this.limit) this.stopEndless(statement.line, thread);
    }

    // 見張りが、まちがいを知らせた（知らせは、文のブロックが動く前に出る）。
    violate({ checkId, blockId, values }) {
        const message = CHECK_MESSAGES[checkId];
        if (this.isStopped || !message) return;
        let id = blockId;
        while (id && !this.statements.has(id)) id = this.target.blocks.getBlock(id).parent;
        const statement = this.statements.get(id);
        // 値のブロックで止まったときは、文がまだ動きはじめていないので、止まった行として記録する
        const isInValue = id !== blockId;
        if (statement && isInValue && !statement.isProbe && statement.first === id) this.begin(statement);
        this.stop(RUN_ERRORS.RUNTIME, statement ? statement.line : null, message(values, this.indexBase));
    }
}

// 記録を始めずに終わる結果。
const notRun = (kind, line, message) => ({
    out: [],
    steps: [],
    count: {},
    checks: {},
    rows: [],
    rowSteps: [],
    error: { kind, line, message },
});

/**
 * 日本語のプログラムを動かして、記録する。行の番号は、どれも問題文の番号（冒頭の約束の次の行が 1）。
 * @param {string} source - 日本語のプログラム（冒頭に「問題の約束」があれば、それに従う）。
 * @param {object} [options] - 動かし方。
 * @param {{line: number, cols: Array<string>}} [options.probe] - 表: `line` の行が終わるたびに、`cols` の式の値を取る
 *   （「もし」の行を指すと、「そうでなければ」までの全部が終わったとき）。
 * @param {number} [options.limit] - 記録する行の数の上限。
 * @param {number} [options.timeLimit] - 終わらないとみなすまでの時間（ms）。
 * @returns {Promise<object>} 記録。
 *   `steps`: `{line, vars, out}` の配列。次に動く行と、その行が動く直前の変数・表示の行数。最後は `line: null`（終わったあと）。
 *   `out`: 表示の行。`count`: 行ごとの、実行した回数（条件とくり返しの行は入れない）。`checks`: 行ごとの、条件を調べた回数。
 *   `rows`: 表の値。`rowSteps`: 表の各行の値になった時点（`steps` の番号）。
 *   `error`: 止まったときの `{kind, message, line}`（`RUN_ERRORS`。行が分からなければ `line` は null）。最後まで動けば null。
 *   止まるまでの記録は残る。
 */
export const runProgram = async (source, { probe = null, limit = STEP_LIMIT, timeLimit = TIME_LIMIT } = {}) => {
    const { text, lineOf } = withProbe(source, probe);
    const { ruby, errors, sourceMap } = dnclToRuby(text);
    if (errors.length > 0) return notRun(RUN_ERRORS.SYNTAX, lineOf(errors[0].line), errors[0].message);
    const vm = createIsolatedVm([SMALRUBY_CONSOLE_EXTENSION_ID]);
    let unhook = () => {};
    try {
        await vm.loadProject(JSON.parse(JSON.stringify(EMPTY_PROJECT)));
        const { runtime } = vm;
        const target = runtime.targets.find(({ isStage }) => !isStage);
        vm.setEditingTarget(target.id);
        const converter = await targetCodeToBlocks(vm, target, ruby, null, { version: '2' });
        const unsupported = 'この問題では使えない書き方です。';
        if (converter.errors.length > 0) {
            const line = lineOf(sourceMap.rubyLineToDnclLine(converter.errors[0].row + 1));
            return notRun(RUN_ERRORS.UNSUPPORTED, line, unsupported);
        }
        // ほかの拡張機能が要る命令も、ここでは使えない
        const isReady = await converter.apply().then(
            () => true,
            () => false,
        );
        if (!isReady) return notRun(RUN_ERRORS.UNSUPPORTED, null, unsupported);

        const statements = statementsOf(target, {
            ruby,
            rubyLineOf: (id) => converter.getLineForBlockId(id),
            jaLineOf: (line) => sourceMap.rubyLineToDnclLine(line),
        });
        new Set(statements.values()).forEach((statement) => {
            const { fields } = target.blocks.getBlock(statement.first);
            const probed = fields.VARIABLE && PROBE_RE.exec(japaneseName(fields.VARIABLE.value));
            if (statement.line !== null) statement.line = lineOf(statement.line);
            statement.isProbe = Boolean(probed);
            statement.isLastProbe = statement.isProbe && Number(probed[1]) === probe.cols.length - 1;
        });

        const { indexBase } = settingsOfSource(source);
        const recorder = new Recorder({ target, statements, indexBase: indexBase === 1 ? 1 : 0, limit });
        runtime.on('SMALRUBY_CONSOLE_PRINT', (line) => recorder.print(line));
        // 入力を待つ命令。この画面には答えを打つ所が無いので、待たずに知らせる（質問が無くなったときは null が届く）
        runtime.on('QUESTION', (question) => {
            if (question === null) return;
            recorder.stop(RUN_ERRORS.UNSUPPORTED, null, 'この問題では、入力を待つ命令は使えません。');
        });
        runtime.on(RuntimeChecks.RUNTIME_CHECK_VIOLATION, (violation) => recorder.violate(violation));
        RuntimeChecks.of(runtime).enable();
        unhook = hookOpcodeExecution(runtime, (opcode, args, util) => recorder.execute(opcode, args, util));

        // 1 コマずつ自分で進める（vm.start() の時計を待たずに、終わったことがすぐ分かる）
        runtime.currentStepTime = 1000 / 30;
        const startedAt = Date.now();
        for (const topBlockId of japaneseScriptsToRun(target.blocks)) {
            runtime.toggleScript(topBlockId, { target, stackClick: true });
            while (!recorder.isStopped && runtime.threads.length > 0) {
                if (Date.now() - startedAt > timeLimit) {
                    const message = 'プログラムが終わりません。止まる条件を見直しましょう。';
                    recorder.stop(RUN_ERRORS.ENDLESS, null, message);
                    break;
                }
                runtime._step();
                await nextTurn();
            }
            if (recorder.isStopped) break;
        }
        if (!recorder.isStopped) recorder.push(null);
        return recorder.record;
    } finally {
        unhook();
        vm.stopAll();
        vm.quit();
    }
};
