// === Smalruby: This file is Smalruby-specific (answer problems: run a program the student wrote) ===
// 書きかえの［動かす］。日本語タブと同じ道（日本語 → Ruby → ブロック）で、本物の VM で動かす。
// 画面の VM は使わず、動かすたびに別の VM（isolated-vm.js）を作って捨てる。裏で数を変えて何回も動かすので、画面の VM で動かすと、
// 生徒の作品・ステージ・コンソールが途中で変わり、動いているプログラムも止まるため。
import { dnclToRuby } from '../../dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../ruby-to-blocks-converter';
import { SMALRUBY_CONSOLE_EXTENSION_ID } from '../../smalruby-console-loaded';
import { createIsolatedVm } from '../isolated-vm';
import { compareOutput } from './edit-judge';
import { toProgramLine } from './program-lines';
import { TRACE_ERRORS, traceProgram } from './trace-program';

// 実行器で追えないプログラムが終わらないときに、待つのをやめるまでの時間（ms）
const TIME_LIMIT = 5000;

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

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * 日本語のプログラムを、別に作った VM で動かす。
 * @param {string} source - 日本語のプログラム（冒頭の約束も）。
 * @param {object} [options] - 任意。
 * @param {number} [options.timeLimit] - 終わらないとみなすまでの時間（ms）。
 * @returns {Promise<{out: Array<string>, error: ?{kind: string, line: ?number, message: string}}>} 表示の行と、
 *   ブロックにできない・終わらないときの誤り（trace-program.js の `error` と同じ形。行が分からなければ `line` は null）。
 */
export const runOnVm = async (source, { timeLimit = TIME_LIMIT } = {}) => {
    const unreadable = (line, message) => ({ out: [], error: { kind: TRACE_ERRORS.UNSUPPORTED, line, message } });
    const { ruby, errors } = dnclToRuby(source);
    if (errors.length > 0) {
        const [{ line, message }] = errors;
        return unreadable(toProgramLine(source, line), message);
    }
    const vm = createIsolatedVm([SMALRUBY_CONSOLE_EXTENSION_ID]);
    try {
        await vm.loadProject(JSON.parse(JSON.stringify(EMPTY_PROJECT)));
        const sprite = vm.runtime.targets.find((target) => !target.isStage);
        vm.setEditingTarget(sprite.id);
        const code = ['when_flag_clicked do', ...ruby.split('\n').map((line) => `  ${line}`), 'end'].join('\n');
        const converter = await targetCodeToBlocks(vm, sprite, code, null, { version: '2' });
        // ほかの拡張機能が要る命令も、ここでは使えない
        const isReady =
            converter.errors.length === 0 &&
            (await converter.apply().then(
                () => true,
                () => false,
            ));
        if (!isReady) return unreadable(null, 'この問題では使えない書き方です。');

        const out = [];
        vm.runtime.on('SMALRUBY_CONSOLE_PRINT', (text) => out.push(text));
        // 入力を待つ命令。この画面には答えを打つ所が無いので、待たずに知らせる（質問が無くなったときは null が届く）
        let isAsking = false;
        vm.runtime.on('QUESTION', (question) => {
            if (question !== null) isAsking = true;
        });
        // 1 コマずつ自分で進める（vm.start() の時計を待たずに、終わったことがすぐ分かる）
        vm.runtime.currentStepTime = 1000 / 30;
        vm.greenFlag();
        const startedAt = Date.now();
        while (vm.runtime.threads.length > 0) {
            if (Date.now() - startedAt > timeLimit) {
                const message = 'プログラムが終わりません。止まる条件を見直しましょう。';
                return { out, error: { kind: TRACE_ERRORS.ENDLESS, line: null, message } };
            }
            vm.runtime._step();
            if (isAsking) return unreadable(null, 'この問題では、入力を待つ命令は使えません。');
            await nextTurn();
        }
        return { out, error: null };
    } finally {
        vm.stopAll();
        vm.quit();
    }
};

/**
 * 書いたプログラムを動かす。表示は VM の結果。VM が黙って続けるまちがい（配列の番号の外れなど）と、終わらないくり返しは、
 * 先に実行器で見つけて、止まった行と理由を返す。
 * @param {string} source - 日本語のプログラム（冒頭の約束も）。
 * @returns {Promise<{out: Array<string>, error: ?object, trace: object}>} 表示の行・止まったときの誤り・実行器の記録。
 */
export const runProgram = async (source) => {
    const trace = traceProgram(source);
    if (trace.error && trace.error.kind !== TRACE_ERRORS.UNSUPPORTED) {
        return { out: trace.out, error: trace.error, trace };
    }
    return { ...(await runOnVm(source)), trace };
};

/**
 * 判定のために動かすプログラム（edit-judge.js の `planEdit`）を、順に動かす。正解でないと分かったら、続きは動かさない。
 * @param {{runs: Array<{source: string, goal: Array<string>}>, missingLine: ?string}} plan - `planEdit` の結果。
 * @param {function(string): Promise<object>} [run] - 1 つを動かす関数。
 * @returns {Promise<Array<object>>} 動かした結果（`judgeEdit` に渡す）。
 */
export const runEditPlan = async ({ runs, missingLine }, run = runProgram) => {
    const results = [];
    for (const { source, goal } of runs) {
        const result = await run(source);
        results.push(result);
        const isGoal = !result.error && compareOutput(result.out, goal).every(({ same }) => same);
        if (!isGoal || missingLine !== null) break;
    }
    return results;
};
