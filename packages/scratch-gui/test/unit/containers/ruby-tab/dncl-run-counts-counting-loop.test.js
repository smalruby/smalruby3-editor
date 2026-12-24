/* eslint-env jest */
// The step of a counting loop (`i を 0 から 2 まで 1 ずつ増やしながら繰り返す:`) runs as its
// header line (docs/dncl/README.md, 「トレース表」: what the line of a loop changes goes into the
// next row, so the loop variable shows its value of that time round). The programs go through the
// conversions the Japanese tab runs them with (Japanese → Ruby → blocks) and run in the VM.
import VM from '@smalruby/scratch-vm';
import ExecutionTrace from '@smalruby/scratch-vm/src/smalruby/execution-trace';
import { japaneseScriptsToRun } from '../../../../src/containers/ruby-tab/dncl-green-flag';
import { DnclRunCounts } from '../../../../src/containers/ruby-tab/dncl-run-counts';
import { runScriptsInOrder } from '../../../../src/containers/ruby-tab/dncl-run-in-order';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import {
    comparePrediction,
    givenValue,
    initialPredictionRows,
    predictionShape,
} from '../../../../src/lib/dncl/dncl-trace-prediction';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

beforeAll(() => loadPrism());

const SAMPLE_A = [
    'Data = [3, 7, 2]',
    'kosu = 0',
    'i を 0 から 2 まで 1 ずつ増やしながら繰り返す:',
    '    もし Data[i] > 3 ならば:',
    '        kosu = kosu + 1',
    '表示する(kosu)',
].join('\n');
const SAMPLE_C = [
    's = 0',
    'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
    '    j を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
    '        s = s + i * j',
    '表示する(s)',
].join('\n');
const SAMPLE_D = [
    'x = 0',
    'x < 3 の間繰り返す:',
    '    x = x + 1',
    '    もし x > 1 ならば:',
    '        表示する(x)',
].join('\n');
const SAMPLE_G = [
    'x = 5',
    'もし x > 3 ならば:',
    '    x = 0',
    'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
    '    x = x + i',
    '表示する(x)',
].join('\n');

// A project needs a costume for each target.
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
    currentCostume: 0,
    costumes: [costume],
    sounds: [],
    volume: 100,
    layerOrder: isStage ? 0 : 1,
    ...(isStage
        ? {}
        : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let vm;

afterEach(() => {
    if (!vm) return;
    vm.stopAll();
    vm.runtime.quit();
    vm = null;
});

/**
 * Run a Japanese program as the Japanese tab does, with the switch 「実行回数とトレース」 on.
 * @param {string} ja - The Japanese program.
 * @param {object} [options] - The options.
 * @param {boolean} [options.stepping] - Whether to step one line at a time (to the end).
 * @returns {Promise<{badges: Array<object>, table: object, stops: Array<number>}>} The badges
 *     (`{line, count}`), the trace table and the lines the steps stopped at.
 */
const runJapanese = async (ja, { stepping = false } = {}) => {
    vm = new VM();
    await vm.loadProject({
        targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
        monitors: [],
        extensions: [],
        meta: { semver: '3.0.0' },
    });
    const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
    vm.setEditingTarget(sprite.id);
    const { ruby, sourceMap, errors } = dnclToRuby(ja);
    expect(errors).toEqual([]);
    const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
    expect(converter.errors).toEqual([]);
    await converter.apply();

    const jaLines = ja.split('\n');
    const editor = {
        getModel: () => ({
            getLineCount: () => jaLines.length,
            getLineContent: (line) => jaLines[line - 1] || '',
        }),
        createDecorationsCollection: () => ({ set: () => {}, clear: () => {}, getRanges: () => [] }),
        revealLineInCenterIfOutsideViewport: () => {},
    };
    const traces = [];
    const stops = [];
    const view = new DnclRunCounts({
        vm,
        getEditor: () => editor,
        isActive: () => true,
        onTraceChange: (value) => traces.push(value),
        onStepChange: (value) => {
            if (value) stops.push(value.line);
        },
    });
    view.setShown(true);
    view.setReadMode(true);
    view.startRun({ converter, code: ruby, sourceMap, stepping });

    vm.start();
    const scripts = japaneseScriptsToRun(sprite.blocks);
    runScriptsInOrder(vm.runtime, scripts, (topBlockId) =>
        vm.runtime.toggleScript(topBlockId, { target: sprite, stackClick: true }),
    );
    for (let i = 0; i < 400; i++) {
        await sleep(5);
        if (stepping && view.stepping && ExecutionTrace.of(vm.runtime).paused) view.step();
        if (vm.runtime.threads.length === 0 && !(stepping && view.stepping)) break;
    }
    vm.runtime.emit('PROJECT_RUN_STOP');
    const badges = view._badges.map(({ line, count }) => ({ line, count }));
    const table = traces.filter(Boolean).pop().table;
    view.dispose();
    return { badges, table, stops };
};

const badgesOf = (counts) => counts.map((count, index) => ({ line: index + 1, count }));
const LABEL_TEXTS = { start: 'はじめ', end: 'おわり' };
const labels = (table) => table.rows.map((row) => LABEL_TEXTS[row.label.kind] || row.label.text);
const column = (table, name) => {
    const col = table.columns.find((c) => c.name === name);
    return table.rows.map((row) => (row.cells[col.key] ? row.cells[col.key].text : ''));
};

/**
 * How a right prediction compares with the run: the table to predict made from the program, with the
 * values of the run written in the cells the learner fills.
 * @param {string} ja - The Japanese program.
 * @param {object} table - The trace table of its run.
 * @param {object} values - What the learner writes, by the name of the column (`output` for 表示).
 * @returns {{rows: Array<string>, given: Array<Array<string>>, ng: number}} The labels of the rows,
 *     the values written already in gray and the number of cells that differ.
 */
const predictRight = (ja, table, values) => {
    const shape = predictionShape(ja.split('\n'));
    const rows = initialPredictionRows(shape);
    for (const c of shape.columns) {
        rows.forEach((row, index) => {
            const written = values[c.kind === 'output' ? 'output' : c.name];
            if (written) row.cells[c.key] = written[index];
        });
    }
    return {
        rows: labels({ rows }),
        given: rows.map((row) => shape.columns.map((c) => givenValue(shape, row, c)).filter((v) => v !== null)),
        ng: comparePrediction(shape, rows, table).ng,
    };
};

describe('the step of a counting loop runs as the header line of the loop', () => {
    test('sample A: the line in the もし counts the times it ran, and i is the value of each time', async () => {
        const { badges, table } = await runJapanese(SAMPLE_A);
        expect(badges).toEqual(badgesOf([1, 1, 3, 3, 1, 1]));
        expect(labels(table)).toEqual(['はじめ', '1', '2', '3', 'おわり']);
        // The first value goes into the first time round (the header line set it).
        expect(column(table, 'i')).toEqual(['', '0', '1', '2', '3']);
        // The condition is true the time round i is 1.
        const cond = table.columns.find((c) => c.kind === 'condition');
        expect(table.rows.map((row) => (row.cells[cond.key] ? row.cells[cond.key].text : ''))).toEqual([
            '',
            '偽',
            '真',
            '偽',
            '',
        ]);
    }, 20000);

    test('sample A with `> 10`: the line in the もし did not run', async () => {
        const { badges } = await runJapanese(SAMPLE_A.replace('> 3', '> 10'));
        expect(badges).toEqual(badgesOf([1, 1, 3, 3, 0, 1]));
    }, 20000);

    test('sample C: nested loops have a row for each time round of the inner loop', async () => {
        const { badges, table } = await runJapanese(SAMPLE_C);
        expect(badges).toEqual(badgesOf([1, 2, 4, 4, 1]));
        expect(labels(table)).toEqual(['はじめ', '1-1', '1-2', '2-1', '2-2', 'おわり']);
        expect(column(table, 'i').slice(1, 5)).toEqual(['1', '1', '2', '2']);
        expect(column(table, 'j').slice(1, 5)).toEqual(['1', '2', '1', '2']);
        // The table to predict has the same rows, so a right prediction matches in every cell.
        const predicted = predictRight(SAMPLE_C, table, {
            i: ['', '', '', '', '', '3'],
            j: ['', '', '', '', '', '3'],
            s: ['0', '1', '3', '5', '9', '9'],
            output: ['', '', '', '', '', '9'],
        });
        expect(predicted).toEqual({
            rows: ['はじめ', '1-1', '1-2', '2-1', '2-2', 'おわり'],
            given: [[], ['1', '1'], ['1', '2'], ['2', '1'], ['2', '2'], []],
            ng: 0,
        });
    }, 20000);

    test('sample D (a の間 loop) keeps its counts and rows', async () => {
        const { badges, table } = await runJapanese(SAMPLE_D);
        expect(badges).toEqual(badgesOf([1, 3, 3, 3, 2]));
        expect(labels(table)).toEqual(['はじめ', '1', '2', '3']);
        expect(column(table, 'x')).toEqual(['0', '1', '2', '3']);
    }, 20000);

    test('sample G: i is 1 and 2', async () => {
        const { badges, table } = await runJapanese(SAMPLE_G);
        expect(badges).toEqual(badgesOf([1, 1, 1, 2, 2, 1]));
        expect(column(table, 'i').slice(1, 3)).toEqual(['1', '2']);
    }, 20000);

    test('a counting loop that does not run once: its header line is 0', async () => {
        const ja = ['k = 0', 'i を 3 から 1 まで 1 ずつ増やしながら繰り返す:', '    k = k + 1', '表示する(k)'].join(
            '\n',
        );
        const { badges, table } = await runJapanese(ja);
        expect(badges).toEqual(badgesOf([1, 0, 0, 1]));
        // The table of the run and the one to predict both have the start and the end row.
        expect(labels(table)).toEqual(['はじめ', 'おわり']);
        const predicted = predictRight(ja, table, { i: ['', '3'], k: ['0', '0'], output: ['', '0'] });
        expect(predicted).toEqual({ rows: ['はじめ', 'おわり'], given: [[], []], ng: 0 });
    }, 20000);

    test('stepping sample A: a time round the もし is false goes from (04) to (03), not to (05)', async () => {
        const { stops } = await runJapanese(SAMPLE_A, { stepping: true });
        // The header stops each time it checks its condition (4 times), once after each time round.
        expect(stops).toEqual([1, 2, 3, 4, 3, 4, 5, 3, 4, 3]);
    }, 20000);
});
