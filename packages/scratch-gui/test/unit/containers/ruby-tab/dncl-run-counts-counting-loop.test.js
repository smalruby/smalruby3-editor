/* eslint-env jest */
// The step of a counting loop (`i を 0 から 2 まで 1 ずつ増やしながら繰り返す:`) runs as its
// header line (docs/dncl/README.md, 「トレース表」: what the line of a loop changes goes into the
// next row, so the loop variable shows its value of that time round). The programs go through the
// conversions the Japanese tab runs them with (Japanese → Ruby → blocks) and run in the VM.
import {
    comparePrediction,
    givenValue,
    initialPredictionRows,
    predictionShape,
    traceTableInPredictionOrder,
} from '../../../../src/lib/dncl/dncl-trace-prediction';
import { columnHead } from '../../../../src/lib/dncl/dncl-trace-table';
import { loadPrism } from '../../../../src/lib/prism-parser';
import { runJapanese, stopJapanese } from '../../helpers/run-japanese';

beforeAll(() => loadPrism());
afterEach(stopJapanese);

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
// Sample J: loops one after another.
const TWO_LOOPS = [
    's = 0',
    'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
    '    s = s + i',
    'k を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
    '    s = s + k',
    '表示する(s)',
];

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

// A right prediction has no cell that differs, so the learner reads 「全部合いました」.
describe('loops one after another have the rows of the run in the table to predict', () => {
    test('two loops with numbers: the times round of the second one follow the first', async () => {
        const { table } = await runJapanese(TWO_LOOPS.join('\n'));
        const rows = ['はじめ', '1', '2', '3', '1', '2', 'おわり'];
        expect(labels(table)).toEqual(rows);
        const predicted = predictRight(TWO_LOOPS.join('\n'), table, {
            i: ['', '', '', '', '4', '4', '4'],
            k: ['', '', '', '', '', '', '3'],
            s: ['0', '1', '3', '6', '7', '9', '9'],
            output: ['', '', '', '', '', '', '9'],
        });
        expect(predicted).toEqual({ rows, given: [[], ['1'], ['2'], ['3'], ['1'], ['2'], []], ng: 0 });
    }, 20000);

    test('lines between the loops have the row おわり of the run', async () => {
        const ja = [...TWO_LOOPS.slice(0, 3), '表示する(s)', 's = 10', ...TWO_LOOPS.slice(3)].join('\n');
        const { table } = await runJapanese(ja);
        const rows = ['はじめ', '1', '2', '3', 'おわり', '1', '2', 'おわり'];
        expect(labels(table)).toEqual(rows);
        const predicted = predictRight(ja, table, {
            i: ['', '', '', '', '4', '4', '4', '4'],
            k: ['', '', '', '', '', '', '', '3'],
            s: ['0', '1', '3', '6', '10', '11', '13', '13'],
            output: ['', '', '', '', '6', '', '', '13'],
        });
        expect(predicted).toEqual({ rows, given: [[], ['1'], ['2'], ['3'], [], ['1'], ['2'], []], ng: 0 });
    }, 20000);

    test('when the times round of one are not known, 3 rows are compared in order and おわり with the last row', async () => {
        const ja = [
            's = 0',
            'n = 1',
            'i を 1 から n まで 1 ずつ増やしながら繰り返す:',
            '    s = s + i',
            '表示する(s)',
            'k を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            '    s = s + k',
            '表示する(s)',
        ].join('\n');
        const { table } = await runJapanese(ja);
        expect(labels(table)).toEqual(['はじめ', '1', 'おわり', '1', '2', 'おわり']);
        const predicted = predictRight(ja, table, {
            i: ['', '1', '2', '2', '2'],
            k: ['', '', '1', '2', '3'],
            s: ['0', '1', '2', '4', '4'],
            n: ['1', '1', '1', '1', '1'],
            output: ['', '', '', '', '4'],
        });
        expect(predicted).toEqual({
            rows: ['はじめ', '1', '2', '3', 'おわり'],
            given: [[], [], [], [], []],
            ng: 0,
        });
    }, 20000);

    test('one loop that sets its loop variable: the learner writes it, compared in order', async () => {
        const ja = [
            's = 0',
            'i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '    s = s + i',
            '    i = i + 1',
            '表示する(s)',
        ].join('\n');
        const { table, japanese } = await runJapanese(ja);
        // The run writes it again as a loop on a condition: the first value of i and its step are
        // lines of their own, so the start row has the first value and a row the value after the step.
        expect(japanese).toContain('の間');
        expect(labels(table)).toEqual(['はじめ', '1', '2', 'おわり']);
        const predicted = predictRight(ja, table, {
            i: ['1', '3', '5', '', '5'],
            s: ['0', '1', '4', '', '4'],
            output: ['', '', '', '', '4'],
        });
        expect(predicted).toEqual({
            rows: ['はじめ', '1', '2', '3', 'おわり'],
            given: [[], [], [], [], []],
            ng: 0,
        });
    }, 20000);
});

// The learner reads the two tables side by side, so the 2nd column is the same variable in both.
describe('the trace table of the run has its columns in the order of the table to predict', () => {
    const namesOf = ({ columns }) => columns.map((c) => c.name || c.kind);

    test('a loop that sets its loop variable, written again by the run as a loop on a condition', async () => {
        const ja = [
            's = 0',
            'i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '    s = s + i',
            '    i = i + 1',
            '表示する(s)',
        ].join('\n');
        const { table } = await runJapanese(ja);
        const shape = predictionShape(ja.split('\n'));
        expect(namesOf(shape)).toEqual(['label', 'i', 's', 'output']);
        // The run alone has the order the lines ran in.
        expect(namesOf(table)).toEqual(['label', 's', 'i', 'output']);
        const ordered = traceTableInPredictionOrder(table, shape);
        expect(namesOf(ordered)).toEqual(namesOf(shape));
        // A right prediction still matches in every cell.
        const predicted = predictRight(ja, ordered, {
            i: ['1', '3', '5', '', '5'],
            s: ['0', '1', '4', '', '4'],
            output: ['', '', '', '', '4'],
        });
        expect(predicted.ng).toBe(0);
    }, 20000);

    test('sample Q: a variable that never gets a value has an empty column', async () => {
        const ja = [
            'x = 1',
            'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    もし x > 5 ならば:',
            '        k = 1',
            '    x = x + 1',
            '表示する(x)',
        ].join('\n');
        const { table } = await runJapanese(ja);
        const shape = predictionShape(ja.split('\n'));
        expect(namesOf(shape)).toEqual(['label', 'i', 'x', 'k', 'x > 5', 'output']);
        // Without a table to predict, the run has only the variables that got a value.
        expect(namesOf(table)).toEqual(['label', 'i', 'x', 'x > 5', 'output']);
        const ordered = traceTableInPredictionOrder(table, shape);
        expect(namesOf(ordered)).toEqual(namesOf(shape));
        expect(column(ordered, 'k')).toEqual(['', '', '', '', '']);
        // `k` left empty is right, with the table of the run and with the one shown.
        const values = {
            i: ['', '1', '2', '3', '4'],
            x: ['1', '2', '3', '4', '4'],
            'x > 5': ['', '偽', '偽', '偽', ''],
            output: ['', '', '', '', '4'],
        };
        expect(predictRight(ja, table, values).ng).toBe(0);
        expect(predictRight(ja, ordered, values).ng).toBe(0);
    }, 20000);

    // The run writes the program again (`x > 5`) after the table to predict was made.
    test.each([['x>5'], ['x＞5'], ['(x > 5)'], ['x ≧ 6']])(
        'the condition written %s has one column, and a right prediction matches',
        async (condition) => {
            const ja = [
                'x = 4',
                'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
                '    x = x + 1',
                `    もし ${condition} ならば:`,
                '        表示する(x)',
            ].join('\n');
            const { table } = await runJapanese(ja);
            const shape = predictionShape(ja.split('\n'));
            const ordered = traceTableInPredictionOrder(table, shape);
            expect(ordered.columns.map((c) => c.kind)).toEqual(shape.columns.map((c) => c.kind));
            const predicted = predictRight(ja, table, {
                i: ['', '1', '2', '3'],
                x: ['4', '5', '6', '6'],
                [condition]: ['', '偽', '真', ''],
                output: ['', '', '6', ''],
            });
            expect(predicted.ng).toBe(0);
        },
        20000,
    );

    test('a condition the run never came to has an empty column', async () => {
        const ja = [
            'x = 1',
            'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            '    もし x > 5 ならば:',
            '        もし x > 8 ならば:',
            '            表示する(x)',
            '    x = x + 1',
        ].join('\n');
        const { table } = await runJapanese(ja);
        const shape = predictionShape(ja.split('\n'));
        expect(namesOf(table)).toEqual(['label', 'i', 'x', 'x > 5', 'output']);
        expect(namesOf(traceTableInPredictionOrder(table, shape))).toEqual(namesOf(shape));
    }, 20000);

    test.each([
        ['A', SAMPLE_A, ['label', 'i', 'Data', 'kosu', 'Data[i] > 3', 'output']],
        ['B', 'x = 1\nx = x * 2\n表示する(x)', ['label', 'x', 'output']],
        ['C', SAMPLE_C, ['label', 'i', 'j', 's', 'output']],
        ['D', SAMPLE_D, ['label', 'x', 'x > 1', 'output']],
        ['G', SAMPLE_G, ['label', 'i', 'x', 'output']],
        ['J', TWO_LOOPS.join('\n'), ['label', 'i', 'k', 's', 'output']],
        ['K', SAMPLE_C.replace('j を 1 から 2 まで', 'j を 1 から i まで'), ['label', 'i', 'j', 's', 'output']],
    ])(
        'sample %s',
        async (_name, ja, names) => {
            const { table } = await runJapanese(ja);
            const shape = predictionShape(ja.split('\n'));
            expect(namesOf(shape)).toEqual(names);
            expect(namesOf(traceTableInPredictionOrder(table, shape))).toEqual(names);
        },
        20000,
    );
});

describe('the same condition on two lines of a loop', () => {
    const conditionsOf = ({ columns }) => columns.filter(({ kind }) => kind === 'condition');

    test('has a column for each line in both tables, compared with the value of its line', async () => {
        const ja = [
            'x = 5',
            'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            '    もし x>5 ならば:',
            '        表示する(x)',
            '    そうでなくもし x > 5 ならば:',
            '        表示する(0)',
            '    x = x + 1',
            '    もし x > 5 ならば:',
            '        表示する(i)',
        ].join('\n');
        const { table } = await runJapanese(ja);
        const shape = predictionShape(ja.split('\n'));
        expect(conditionsOf(shape).map(columnHead)).toEqual(['x>5 (03)', 'x > 5 (05)', 'x > 5 (08)']);
        const ran = conditionsOf(traceTableInPredictionOrder(table, shape));
        expect(ran.map(({ line }) => line)).toEqual([3, 5, 8]);
        const { cells } = comparePrediction(shape, initialPredictionRows(shape), table);
        const actualOf = (row) => conditionsOf(shape).map(({ key }) => row[key].actual);
        expect(cells.slice(1, 3).map(actualOf)).toEqual([
            ['偽', '偽', '真'],
            ['真', '', '真'],
        ]);
    }, 20000);

    // The run writes `x>5` again as `x > 5` in the もし, and leaves the words of a comment and a text.
    test.each([
        ['a comment', '    # もし x>5 ならば'],
        ['a comment at the end of a line', '    y = 1  # もし x>5 ならば'],
        ['a comment on a loop', '    # もし x > 5 ならば 繰り返す'],
        ['a text', '    表示する("もし x>5 ならば")'],
    ])(
        'the words of a condition in %s are not one of the lines',
        async (_, line) => {
            const ja = [
                'x = 5',
                'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
                line,
                '    もし x>5 ならば:',
                '        表示する(x)',
                '    x = x + 1',
            ].join('\n');
            const { table } = await runJapanese(ja);
            const shape = predictionShape(ja.split('\n'));
            expect(conditionsOf(shape).map(columnHead)).toEqual(['x>5']);
            expect(conditionsOf(traceTableInPredictionOrder(table, shape)).map(columnHead)).toEqual(['x > 5']);
            const [{ key }] = conditionsOf(shape);
            const { cells } = comparePrediction(shape, initialPredictionRows(shape), table);
            expect(cells.slice(1, 3).map((row) => row[key].actual)).toEqual(['偽', '真']);
        },
        20000,
    );
});
