import {
    addPredictionRow,
    comparePrediction,
    givenValue,
    initialPredictionRows,
    normalizePredicted,
    phaseAfterRun,
    predictionShape,
    removePredictionRow,
    rowLoopLine,
    rowOrderInRound,
    traceTableInPredictionOrder,
} from '../../../../src/lib/dncl/dncl-trace-prediction';
import { columnHead, dnclTraceTable } from '../../../../src/lib/dncl/dncl-trace-table';

// A program written for the test (not a problem of the common test):
// (01) Data = [3, 7, 2]
// (02) kosu = 0
// (03) i を 0 から 2 まで 1 ずつ増やしながら繰り返す:
// (04) ｜ もし Data[i] > 3 ならば:
// (05) ⎿ ⎿ kosu = kosu + 1
// (06) 表示する(kosu)
const LINES = [
    'Data = [3, 7, 2]',
    'kosu = 0',
    'i を 0 から 2 まで 1 ずつ増やしながら繰り返す:',
    '｜ もし Data[i] > 3 ならば:',
    '⎿ ⎿ kosu = kosu + 1',
    '表示する(kosu)',
];

const change = (name, value) => ({ targetId: 't', id: name, name, type: '', value, previous: null });
const rec = (jaLine, extra = {}) => ({
    blockId: `b${jaLine}`,
    opcode: 'data_setvariableto',
    targetId: 't',
    inputs: {},
    branch: null,
    loop: false,
    changes: [],
    jaLine,
    ...extra,
});
const set = (jaLine, name, value) => rec(jaLine, { changes: [change(name, value)] });
const records = () => {
    const out = [set(1, 'Data', [3, 7, 2]), set(2, 'kosu', 0), set(3, 'i', 0)];
    const data = [3, 7, 2];
    let kosu = 0;
    for (let i = 0; i <= 2; i++) {
        out.push(rec(3, { blockId: 'loop', opcode: 'control_while', branch: 1, loop: true }));
        out.push(rec(4, { opcode: 'control_if', inputs: { CONDITION: data[i] > 3 } }));
        if (data[i] > 3) out.push(set(5, 'kosu', ++kosu));
        out.push(set(3, 'i', i + 1));
    }
    out.push(rec(3, { blockId: 'loop', opcode: 'control_while', loop: true }));
    out.push(rec(6, { opcode: 'smalrubyConsole_print', inputs: { TEXT: String(kosu) } }));
    return out;
};
const actual = () => dnclTraceTable(records(), { lineText: (line) => LINES[line - 1] || '' });

describe('predictionShape', () => {
    test('reads the columns of the table from the program, before it runs', () => {
        const shape = predictionShape(LINES);
        expect(shape.mode).toBe('iteration');
        expect(shape.columns.map((c) => [c.kind, c.name])).toEqual([
            ['label', null],
            ['variable', 'i'],
            ['variable', 'Data'],
            ['variable', 'kosu'],
            ['condition', 'Data[i] > 3'],
            ['output', null],
        ]);
        expect(shape.loop).toEqual({ name: 'i', start: 0, end: 2, step: 1 });
    });

    test('a program without a loop has one row for each line', () => {
        const shape = predictionShape(['x = 1', 'x = x * 2', '表示する(x)']);
        expect(shape.mode).toBe('line');
        expect(shape.columns.map((c) => c.kind)).toEqual(['label', 'variable', 'output']);
        expect(shape.loop).toBeNull();
    });

    test('a loop on a condition is read in every form it is written in', () => {
        // The standard form, the one without 繰り返す, and the DNCL-like form closed by を繰り返す.
        const forms = [
            ['x = 0', 'x < 3 の間繰り返す:', '｜ もし x > 1 ならば:', '⎿ ⎿ 表示する(x)', '⎿ x = x + 1'],
            ['x = 0', 'x < 3 の間:', '｜ もし x > 1 ならば:', '⎿ ⎿ 表示する(x)', '⎿ x = x + 1'],
            [
                'x = 0',
                'x < 3 の間',
                '  もし x > 1 ならば',
                '    表示する(x)',
                '  を実行する',
                '  x = x + 1',
                'を繰り返す',
            ],
        ];
        for (const lines of forms) {
            const shape = predictionShape(lines);
            expect(shape.mode).toBe('iteration');
            expect(shape.columns.map((c) => c.key)).toEqual(['label', 'var:x', 'cond:x > 1', 'output']);
        }
    });

    test('to fill only what is shown, the table has the label and the shown column', () => {
        const shape = predictionShape(LINES, { fill: 'output' });
        expect(shape.columns.map((c) => c.kind)).toEqual(['label', 'output']);
    });
});

describe('initialPredictionRows', () => {
    test('a loop with numbers has a start row, a row for each time round and an end row', () => {
        const rows = initialPredictionRows(predictionShape(LINES));
        expect(rows.map((r) => [r.label.kind, r.label.text])).toEqual([
            ['start', null],
            ['iteration', '1'],
            ['iteration', '2'],
            ['iteration', '3'],
            ['end', null],
        ]);
    });

    test('the loop variable of a time round is written already', () => {
        const shape = predictionShape(LINES);
        const rows = initialPredictionRows(shape);
        const i = shape.columns.find((c) => c.name === 'i');
        expect(givenValue(shape, rows[2], i)).toBe('1');
        expect(givenValue(shape, rows[0], i)).toBeNull();
        expect(
            givenValue(
                shape,
                rows[2],
                shape.columns.find((c) => c.name === 'kosu'),
            ),
        ).toBeNull();
    });
});

describe('normalizePredicted', () => {
    test('reads full-width letters, spaces and commas as the same', () => {
        expect(normalizePredicted(' ［３， ７］ ')).toBe(normalizePredicted('[3, 7]'));
        expect(normalizePredicted('真')).toBe('真');
    });
});

describe('comparePrediction', () => {
    test('marks the cells that match and the ones that do not, with the actual value and its line', () => {
        const shape = predictionShape(LINES);
        const rows = initialPredictionRows(shape);
        const kosu = shape.columns.find((c) => c.name === 'kosu').key;
        rows[0].cells[kosu] = '0';
        rows[1].cells[kosu] = '0';
        rows[2].cells[kosu] = '2'; // wrong: it is 1
        const result = comparePrediction(shape, rows, actual());
        expect(result.cells[0][kosu].status).toBe('ok');
        expect(result.cells[1][kosu].status).toBe('ok');
        expect(result.cells[2][kosu]).toMatchObject({ status: 'ng', actual: '1', line: 5, from: '0' });
        expect(result.cells[2][shape.columns.find((c) => c.name === 'i').key].status).toBe('given');
        expect(result.ng).toBeGreaterThan(0);
    });

    test('a blank cell matches a blank actual value', () => {
        const shape = predictionShape(LINES, { fill: 'output' });
        const rows = initialPredictionRows(shape);
        rows[4].cells.output = '1';
        const result = comparePrediction(shape, rows, actual());
        expect(result.cells[1].output.status).toBe('ok');
        expect(result.cells[4].output.status).toBe('ok');
        expect(result.ng).toBe(0);
    });

    test('rows the run did not make are compared with blanks', () => {
        const shape = predictionShape(LINES);
        const rows = initialPredictionRows(shape);
        rows.splice(4, 0, { label: { kind: 'iteration', text: '4' }, cells: { output: '9' } });
        const result = comparePrediction(shape, rows, actual());
        expect(result.cells[4].output).toMatchObject({ status: 'ng', actual: '' });
    });

    test('when nothing changes after the loop, the end row is compared with the values at the end', () => {
        // (01) x = 1 / (02) i を 1 から 2 まで 1 ずつ増やしながら繰り返す: / (03) ｜ x = x * 2 / (04) ⎿ 表示する(x)
        // The loop sets i when a time round starts, so the run changes nothing after the loop and
        // its table has no end row.
        const lines = ['x = 1', 'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '｜ x = x * 2', '⎿ 表示する(x)'];
        const out = [set(1, 'x', 1)];
        let x = 1;
        for (let i = 1; i <= 2; i++) {
            out.push(
                rec(2, { blockId: 'loop', opcode: 'control_for', branch: 1, loop: true, changes: [change('i', i)] }),
            );
            x *= 2;
            out.push(set(3, 'x', x));
            out.push(rec(4, { opcode: 'smalrubyConsole_print', inputs: { TEXT: String(x) } }));
        }
        out.push(rec(2, { blockId: 'loop', opcode: 'control_for', loop: true }));
        const table = dnclTraceTable(out, { lineText: (line) => lines[line - 1] || '' });
        expect(table.rows.map((row) => row.label.kind)).not.toContain('end');

        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        const end = rows.length - 1;
        const key = (name) => shape.columns.find((c) => c.name === name).key;
        rows[end].cells[key('x')] = '4';
        rows[end].cells[key('i')] = '2';
        const result = comparePrediction(shape, rows, table);
        expect(rows[end].label.kind).toBe('end');
        expect(result.cells[end][key('x')]).toMatchObject({ status: 'ok', actual: '4', from: null });
        expect(result.cells[end][key('i')]).toMatchObject({ status: 'ok', actual: '2' });
        // Nothing is shown after the loop.
        expect(result.cells[end].output).toMatchObject({ status: 'ok', actual: '' });
    });
});

describe('phaseAfterRun', () => {
    test('without a prediction, a run made in the step to predict shows its trace table in the step to run', () => {
        expect(phaseAfterRun('predict', false)).toBe('run');
        expect(phaseAfterRun('run', false)).toBe('run');
        expect(phaseAfterRun('fix', false)).toBe('fix');
    });

    test('with a prediction, a run made in the step to run goes on to comparing', () => {
        expect(phaseAfterRun('run', true)).toBe('compare');
        expect(phaseAfterRun('predict', true)).toBe('predict');
        expect(phaseAfterRun('fix', true)).toBe('fix');
    });

    test('while the run goes on (it waits for an input or after a line), it is not compared yet', () => {
        expect(phaseAfterRun('run', true, true)).toBe('run');
        expect(phaseAfterRun('predict', false, true)).toBe('run');
    });
});

describe('comparePrediction: a list recorded with its Scratch name', () => {
    test('the column Data written in the table to predict is compared with the list _array_Data_ of the run', () => {
        const scratchNames = records().map((r) => ({
            ...r,
            changes: r.changes.map((c) => (c.name === 'Data' ? { ...c, id: 'list1', name: '_array_Data_' } : c)),
        }));
        const table = dnclTraceTable(scratchNames, { lineText: (line) => LINES[line - 1] || '' });
        const shape = predictionShape(LINES);
        const rows = initialPredictionRows(shape);
        const data = shape.columns.find((c) => c.name === 'Data').key;
        rows.forEach((row) => {
            row.cells[data] = '[3, 7, 2]';
        });
        const result = comparePrediction(shape, rows, table);
        expect(result.cells.map((cells) => cells[data].status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    });
});

const enter = (jaLine) => rec(jaLine, { blockId: `loop${jaLine}`, opcode: 'control_while', branch: 1, loop: true });
const exit = (jaLine) => rec(jaLine, { blockId: `loop${jaLine}`, opcode: 'control_while', loop: true });
const print = (jaLine, text) => rec(jaLine, { opcode: 'smalrubyConsole_print', inputs: { TEXT: String(text) } });
const tableOf = (out, lines) => dnclTraceTable(out, { lineText: (line) => lines[line - 1] || '' });
const labelsOf = (rows) => rows.map((r) => r.label.text || r.label.kind);
const givensOf = (shape, rows, name) => {
    const column = shape.columns.find((c) => c.name === name);
    return rows.map((row) => givenValue(shape, row, column));
};
// A learner who writes everything right: each cell gets the value of the table of the run in the
// same place (the two tables have the same rows).
const fillRight = (shape, rows, table) => {
    expect(labelsOf(rows)).toEqual(labelsOf(table.rows));
    return rows.map((row, index) => ({
        ...row,
        cells: Object.fromEntries(
            shape.columns
                .filter((c) => c.kind !== 'label')
                .map((c) => {
                    const actualColumn = table.columns.find((a) => a.kind === c.kind && a.name === c.name);
                    return [c.key, table.rows[index].cells[actualColumn.key].text];
                }),
        ),
    }));
};

describe('a loop that never goes round', () => {
    const lines = ['k = 0', 'i を 3 から 1 まで 1 ずつ増やしながら繰り返す:', '    k = k + 1', '表示する(k)'];

    test('has the start and the end row only, and a right prediction matches the run', () => {
        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', 'end']);
        const table = tableOf([set(1, 'k', 0), set(2, 'i', 3), exit(2), print(4, 0)], lines);
        const result = comparePrediction(shape, fillRight(shape, rows, table), table);
        expect(result.ng).toBe(0);
        expect(result.cells[1].output).toMatchObject({ status: 'ok', actual: '0' });
    });

    test('a row added by the learner can be taken again', () => {
        const shape = predictionShape(lines);
        const added = addPredictionRow(shape, initialPredictionRows(shape));
        expect(labelsOf(added)).toEqual(['start', '1', 'end']);
        expect(labelsOf(removePredictionRow(shape, added))).toEqual(['start', 'end']);
    });
});

describe('nested loops', () => {
    const nested = (inner, { outer = 'i を 1 から 2 まで', before = [], after = [] } = {}) => [
        's = 0',
        `${outer} 1 ずつ増やしながら繰り返す:`,
        ...before.map((line) => `    ${line}`),
        `    ${inner} 1 ずつ増やしながら繰り返す:`,
        '        s = s + i * j',
        ...after.map((line) => `    ${line}`),
        '表示する(s)',
    ];

    test('with numbers, have the rows outer-inner of the run, with both loop variables written', () => {
        const lines = nested('j を 1 から 2 まで');
        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1-1', '1-2', '2-1', '2-2', 'end']);
        expect(givensOf(shape, rows, 'i')).toEqual([null, '1', '1', '2', '2', null]);
        expect(givensOf(shape, rows, 'j')).toEqual([null, '1', '2', '1', '2', null]);

        const out = [set(1, 's', 0), set(2, 'i', 1)];
        let s = 0;
        for (let i = 1; i <= 2; i++) {
            out.push(enter(2), set(3, 'j', 1));
            for (let j = 1; j <= 2; j++) out.push(enter(3), set(4, 's', (s += i * j)), set(3, 'j', j + 1));
            out.push(exit(3), set(2, 'i', i + 1));
        }
        out.push(exit(2), print(5, s));
        const table = tableOf(out, lines);
        expect(comparePrediction(shape, fillRight(shape, rows, table), table).ng).toBe(0);
    });

    test('are read in the problem form with rules too', () => {
        const shape = predictionShape([
            'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            '｜ j を 2 から 1 まで 1 ずつ減らしながら繰り返す:',
            '⎿ ⎿ 表示する(i * j)',
        ]);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1-1', '1-2', '2-1', '2-2', 'end']);
        expect(givensOf(shape, rows, 'j')).toEqual([null, '2', '1', '2', '1', null]);
    });

    test('have no row for a time round whose inner loop never goes round, as the run', () => {
        const lines = nested('j を 2 から 1 まで');
        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', 'end']);
        const out = [set(1, 's', 0), set(2, 'i', 1)];
        for (let i = 1; i <= 2; i++) out.push(enter(2), set(3, 'j', 2), exit(3), set(2, 'i', i + 1));
        out.push(exit(2), print(5, 0));
        const table = tableOf(out, lines);
        expect(comparePrediction(shape, fillRight(shape, rows, table), table).ng).toBe(0);
    });

    test('have a row before and after the inner loop when the outer loop has lines there, as the run', () => {
        const lines = nested('j を 1 から 2 まで', { before: ['s = 0'], after: ['表示する(s)'] });
        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1', '1-1', '1-2', '1', '2', '2-1', '2-2', '2', 'end']);
        expect(givensOf(shape, rows, 'j')).toEqual([null, null, '1', '2', null, null, '1', '2', null, null]);

        const out = [set(1, 's', 0), set(2, 'i', 1)];
        let s = 0;
        for (let i = 1; i <= 2; i++) {
            out.push(enter(2), set(3, 's', (s = 0)), set(4, 'j', 1));
            for (let j = 1; j <= 2; j++) out.push(enter(4), set(5, 's', (s += i * j)), set(4, 'j', j + 1));
            out.push(exit(4), print(6, s), set(2, 'i', i + 1));
        }
        out.push(exit(2), print(7, s));
        const table = tableOf(out, lines);
        expect(comparePrediction(shape, fillRight(shape, rows, table), table).ng).toBe(0);
    });

    test('with too many rows start with 3, and the rows added go on in the order of the run', () => {
        const shape = predictionShape(nested('j を 1 から 4 まで', { outer: 'i を 1 から 9 まで' }));
        let rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1-1', '1-2', '1-3', 'end']);
        rows = addPredictionRow(shape, addPredictionRow(shape, rows));
        expect(labelsOf(rows)).toEqual(['start', '1-1', '1-2', '1-3', '1-4', '2-1', 'end']);
        expect(givensOf(shape, rows, 'i')).toEqual([null, '1', '1', '1', '1', '2', null]);
        expect(labelsOf(removePredictionRow(shape, rows))).toEqual(['start', '1-1', '1-2', '1-3', '1-4', 'end']);
    });

    test('a row added after the last one goes on with its number, compared with blanks', () => {
        const shape = predictionShape(nested('j を 1 から 2 まで'));
        const rows = addPredictionRow(shape, initialPredictionRows(shape));
        expect(labelsOf(rows)).toEqual(['start', '1-1', '1-2', '2-1', '2-2', '2-3', 'end']);
    });

    test('that set a loop variable in their lines start with 3 rows, with nothing written', () => {
        // The run does not go round as the header says: `i = i + 1` leaves out times round.
        const outer = predictionShape(nested('j を 1 から 2 まで', { after: ['i = i + 1'] }));
        const inner = predictionShape([
            'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            '    j を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
            '        もし j > 1 ならば:',
            '            j = j + 1',
        ]);
        for (const shape of [outer, inner]) {
            const rows = initialPredictionRows(shape);
            expect(labelsOf(rows)).toEqual(['start', '1', '2', '3', 'end']);
            expect(givensOf(shape, rows, 'i')).toEqual([null, null, null, null, null]);
            expect(givensOf(shape, rows, 'j')).toEqual([null, null, null, null, null]);
        }
    });

    test('with a function that has a loop start with 3 rows, and with another function keep the rows of the run', () => {
        const withFunction = (body) => [...nested('j を 1 から 2 まで', { after: ['f(i)'] }), '関数 f(n):', ...body];
        const looping = predictionShape(
            withFunction(['    k を 1 から n まで 1 ずつ増やしながら繰り返す:', '        表示する(k)']),
        );
        expect(labelsOf(initialPredictionRows(looping))).toEqual(['start', '1', '2', '3', 'end']);
        const plain = predictionShape(withFunction(['    表示する(n)']));
        expect(labelsOf(initialPredictionRows(plain))).toEqual([
            'start',
            '1-1',
            '1-2',
            '1',
            '2-1',
            '2-2',
            '2',
            'end',
        ]);
    });

    test('not written with numbers start with 3 rows, compared with the times round of the run in order', () => {
        const lines = nested('j を 1 から i まで');
        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1', '2', '3', 'end']);
        // The loop variables are not known before the run: the learner writes them.
        expect(givensOf(shape, rows, 'i')).toEqual([null, null, null, null, null]);

        const out = [set(1, 's', 0), set(2, 'i', 1)];
        let s = 0;
        for (let i = 1; i <= 2; i++) {
            out.push(enter(2), set(3, 'j', 1));
            for (let j = 1; j <= i; j++) out.push(enter(3), set(4, 's', (s += i * j)), set(3, 'j', j + 1));
            out.push(exit(3), set(2, 'i', i + 1));
        }
        out.push(exit(2), print(5, s));
        const table = tableOf(out, lines);
        expect(labelsOf(table.rows)).toEqual(['start', '1-1', '2-1', '2-2', 'end']);
        const cell = (name) => shape.columns.find((c) => c.name === name).key;
        [1, 3, 7].forEach((value, index) => {
            rows[index + 1].cells[cell('s')] = String(value);
        });
        const result = comparePrediction(shape, rows, table);
        expect(result.cells.slice(1, 4).map((c) => c[cell('s')].status)).toEqual(['ok', 'ok', 'ok']);
        expect(result.cells[3][cell('i')]).toMatchObject({ status: 'ng', actual: '2' });
    });
});

describe('loops one after another', () => {
    const loopOf = (name, end, body = `表示する(${name})`) => [
        `${name} を 1 から ${end} まで 1 ずつ増やしながら繰り返す:`,
        `    ${body}`,
    ];
    const rowsOf = (lines) => labelsOf(initialPredictionRows(predictionShape(lines)));
    const UNKNOWN = ['start', '1', '2', '3', 'end'];

    test('have the times round of each one, nested loops too', () => {
        const lines = [
            ...loopOf('i', 2),
            'a を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
            ...loopOf('b', 2).map((line) => `    ${line}`),
        ];
        const shape = predictionShape(lines);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1', '2', '1-1', '1-2', '2-1', '2-2', 'end']);
        expect(givensOf(shape, rows, 'i')).toEqual([null, '1', '2', null, null, null, null, null]);
        expect(givensOf(shape, rows, 'b')).toEqual([null, null, null, '1', '2', '1', '2', null]);
    });

    test('a comment between them makes no row', () => {
        expect(rowsOf([...loopOf('i', 1), '# つぎ', ...loopOf('k', 1)])).toEqual(['start', '1', '1', 'end']);
    });

    test('start with 3 rows when one is on a condition, in a もし, or sets its loop variable', () => {
        expect(rowsOf([...loopOf('i', 2), 'x < 3 の間繰り返す:', '    x = x + 1'])).toEqual(UNKNOWN);
        expect(
            rowsOf([...loopOf('i', 2), 'もし x > 3 ならば:', ...loopOf('k', 2).map((line) => `    ${line}`)]),
        ).toEqual(UNKNOWN);
        expect(rowsOf([...loopOf('i', 2), ...loopOf('k', 4, 'k = k + 1')])).toEqual(UNKNOWN);
    });

    test('rows are added before the last おわり and taken from there', () => {
        const shape = predictionShape([...loopOf('i', 1), '表示する(0)', ...loopOf('k', 2)]);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1', 'end', '1', '2', 'end']);
        const added = addPredictionRow(shape, rows);
        expect(labelsOf(added)).toEqual(['start', '1', 'end', '1', '2', '3', 'end']);
        let taken = added;
        for (let i = 0; i < 3; i++) taken = removePredictionRow(shape, taken);
        expect(labelsOf(taken)).toEqual(['start', '1', 'end', 'end']);
        // Added again, they are the rows of the run.
        expect(labelsOf(addPredictionRow(shape, taken))).toEqual(['start', '1', 'end', '1', 'end']);
        for (let i = 0; i < 5; i++) taken = removePredictionRow(shape, taken);
        expect(labelsOf(taken)).toEqual(['start', '1', 'end']);
    });

    test('with too many rows start with 3, and the rows added go on into the next loop', () => {
        const shape = predictionShape([...loopOf('i', 4), ...loopOf('k', 18)]);
        let rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(UNKNOWN);
        rows = addPredictionRow(shape, addPredictionRow(shape, rows));
        expect(labelsOf(rows)).toEqual(['start', '1', '2', '3', '4', '1', 'end']);
        expect(givensOf(shape, rows, 'k')).toEqual([null, null, null, null, null, '1', null]);
    });

    describe('which of the rows of one time round a row is', () => {
        const ordersIn = (rows) => rows.map((row, index) => rowOrderInRound(rows, index));
        const indent = (lines) => lines.map((line) => `    ${line}`);
        const outer = (body) => ['i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', ...indent(body)];

        test('is told for the lines before and after an inner loop, not for the inner loop', () => {
            const rows = initialPredictionRows(predictionShape(outer(['s = 0', ...loopOf('j', 2), '表示する(s)'])));
            expect(labelsOf(rows)).toEqual(['start', '1', '1-1', '1-2', '1', '2', '2-1', '2-2', '2', 'end']);
            expect(ordersIn(rows)).toEqual([null, 1, null, null, 2, 1, null, null, 2, null]);
        });

        test('is told for the same times round of two inner loops', () => {
            const rows = initialPredictionRows(predictionShape(outer([...loopOf('j', 2), ...loopOf('k', 1)])));
            expect(labelsOf(rows)).toEqual(['start', '1-1', '1-2', '1-1', '2-1', '2-2', '2-1', 'end']);
            expect(ordersIn(rows)).toEqual([null, 1, null, 2, 1, null, 2, null]);
        });

        test('is not told for a number that only a row of another loop has', () => {
            const lines = [...loopOf('i', 2), '表示する(0)', ...loopOf('k', 2), '表示する(0)', ...loopOf('m', 1)];
            const rows = initialPredictionRows(predictionShape(lines));
            expect(labelsOf(rows)).toEqual(['start', '1', '2', 'end', '1', '2', 'end', '1', 'end']);
            expect(ordersIn(rows)).toEqual(rows.map(() => null));
        });

        test('is told once the second row is added, when the table starts with only 3 rows', () => {
            const shape = predictionShape(outer([...loopOf('j', 10), ...loopOf('k', 1)]));
            let rows = initialPredictionRows(shape);
            expect(ordersIn(rows)).toEqual([null, null, null, null, null]);
            for (let i = 0; i < 8; i++) rows = addPredictionRow(shape, rows);
            expect(labelsOf(rows).slice(-3)).toEqual(['1-10', '1-1', 'end']);
            expect(ordersIn(rows).slice(0, 3)).toEqual([null, 1, null]);
            expect(ordersIn(rows).slice(-3)).toEqual([null, 2, null]);
        });
    });

    describe('the line of the loop a row is of', () => {
        const loopsIn = (rows) => rows.map((row, index) => rowLoopLine(rows, index));
        const rowsFor = (lines) => initialPredictionRows(predictionShape(lines));

        test('is told only for a number that a row of another loop has too', () => {
            expect(loopsIn(rowsFor([...loopOf('i', 3), ...loopOf('k', 2)]))).toEqual([null, 1, 1, null, 3, 3, null]);
            expect(loopsIn(rowsFor(loopOf('i', 3)))).toEqual([null, null, null, null, null]);
        });

        test('is told for the end row of the lines between two loops, not for the end of the run', () => {
            const rows = rowsFor([...loopOf('i', 1), '表示する(0)', ...loopOf('k', 1)]);
            expect(labelsOf(rows)).toEqual(['start', '1', 'end', '1', 'end']);
            expect(loopsIn(rows)).toEqual([null, 1, 1, 4, null]);
        });

        test('is not told for the rows of nested loops, also with lines around the inner loop', () => {
            const lines = [
                'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
                '    s = 0',
                ...loopOf('j', 2).map((line) => `    ${line}`),
                '    表示する(s)',
            ];
            const rows = rowsFor(lines);
            expect(loopsIn(rows)).toEqual(rows.map(() => null));
        });

        test('is told for the lines of an outer loop, when the next loop has the same number', () => {
            const lines = [
                'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
                '    s = 0',
                ...loopOf('j', 1).map((line) => `    ${line}`),
                ...loopOf('k', 1),
            ];
            const rows = rowsFor(lines);
            expect(labelsOf(rows)).toEqual(['start', '1', '1-1', '2', '2-1', '1', 'end']);
            expect(loopsIn(rows)).toEqual([null, 1, null, null, null, 5, null]);
        });

        test('is the one of the outer loop for a row of an inner loop, as its number starts with the outer one', () => {
            const nested = (name, inner) => [
                `${name} を 1 から 1 まで 1 ずつ増やしながら繰り返す:`,
                ...loopOf(inner, 1).map((line) => `    ${line}`),
            ];
            const rows = rowsFor([...nested('i', 'j'), ...nested('k', 'm')]);
            expect(labelsOf(rows)).toEqual(['start', '1-1', '1-1', 'end']);
            expect(loopsIn(rows)).toEqual([null, 1, 4, null]);
        });

        test('is told once the rows of the next loop are added, when the table starts with only 3 rows', () => {
            const shape = predictionShape([...loopOf('i', 15), ...loopOf('k', 15)]);
            let rows = initialPredictionRows(shape);
            expect(loopsIn(rows)).toEqual([null, null, null, null, null]);
            for (let i = 0; i < 13; i++) rows = addPredictionRow(shape, rows);
            expect(labelsOf(rows).slice(-3)).toEqual(['15', '1', 'end']);
            expect(loopsIn(rows).slice(0, 3)).toEqual([null, 1, null]);
            expect(loopsIn(rows).slice(-3)).toEqual([null, 3, null]);
        });

        test('is the line in the editor, with comments and empty lines before the loop', () => {
            const rows = rowsFor(['# はじめ', '', ...loopOf('i', 1), '', '# つぎ', ...loopOf('k', 1)]);
            expect(labelsOf(rows)).toEqual(['start', '1', '1', 'end']);
            expect(loopsIn(rows)).toEqual([null, 3, 7, null]);
        });

        test('a row added is of the last loop, also when that loop never goes round', () => {
            const never = 'k を 3 から 1 まで 1 ずつ増やしながら繰り返す:';
            const shape = predictionShape([...loopOf('i', 1), '表示する(0)', never, '    表示する(k)']);
            const rows = addPredictionRow(shape, initialPredictionRows(shape));
            expect(labelsOf(rows)).toEqual(['start', '1', 'end', '1', 'end']);
            expect(loopsIn(rows)).toEqual([null, 1, 1, 4, null]);
        });
    });
});

describe('a function with a loop written before the loop of the program', () => {
    const FUNCTION = ['関数 f(n):', '    k を 1 から 5 まで 1 ずつ増やしながら繰り返す:', '        表示する(k)'];
    const MAIN = ['i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '    表示する(i)'];

    test('not called, the rows are the ones of the loop of the program', () => {
        const shape = predictionShape([...FUNCTION, ...MAIN]);
        const rows = initialPredictionRows(shape);
        expect(labelsOf(rows)).toEqual(['start', '1', '2', 'end']);
        expect(givensOf(shape, rows, 'i')).toEqual([null, '1', '2', null]);
        expect(givensOf(shape, rows, 'k')).toEqual([null, null, null, null]);
    });

    test('called, its times round are rows too: 3 rows to start, with nothing written', () => {
        for (const lines of [
            [...FUNCTION, ...MAIN, 'f(1)'],
            [...FUNCTION, '関数 g(n):', '    f(n)', ...MAIN, 'g(1)'],
            [...FUNCTION, 'f(1)', 'f(2)'],
            [...FUNCTION, '関数 g(n):', '    f(n)', 'g(1)', 'g(2)'],
        ]) {
            const shape = predictionShape(lines);
            const rows = initialPredictionRows(shape);
            expect(labelsOf(rows)).toEqual(['start', '1', '2', '3', 'end']);
            expect(givensOf(shape, rows, 'k')).toEqual([null, null, null, null, null]);
        }
    });

    test('with no other loop and called once, the rows are the ones of the function', () => {
        for (const lines of [
            [...FUNCTION, 'f(1)'],
            [...FUNCTION, '関数 g(n):', '    f(n)', 'g(1)'],
        ]) {
            const rows = initialPredictionRows(predictionShape(lines));
            expect(labelsOf(rows)).toEqual(['start', '1', '2', '3', '4', '5', 'end']);
        }
    });

    test('a function called in a loop that sets the loop variable: 3 rows to start, with nothing written', () => {
        const SETS_I = ['関数 h(n):', '    i = i + n', '関数 g(n):', '    h(n)'];
        for (const call of ['h(1)', 'g(1)']) {
            const shape = predictionShape([...SETS_I, ...MAIN, `    ${call}`]);
            const rows = initialPredictionRows(shape);
            expect(labelsOf(rows)).toEqual(['start', '1', '2', '3', 'end']);
            expect(givensOf(shape, rows, 'i')).toEqual([null, null, null, null, null]);
        }
        // Not called in the loop, it changes nothing.
        const shape = predictionShape([...SETS_I, ...MAIN, 'h(1)']);
        expect(givensOf(shape, initialPredictionRows(shape), 'i')).toEqual([null, '1', '2', null]);
    });
});

describe('traceTableInPredictionOrder', () => {
    const column = (kind, name, key = `${kind}:${name}`) => ({ key, kind, name });
    const LABEL = column('label', null, 'label');
    const OUTPUT = column('output', null, 'output');
    const tableOf = (...columns) => ({
        mode: 'iteration',
        columns: [LABEL, ...columns, OUTPUT],
        rows: [{ label: { kind: 'start', text: null }, line: 1, cells: {} }],
        truncated: false,
    });
    const shape = {
        columns: [
            LABEL,
            column('variable', 'i'),
            column('variable', 's'),
            column('condition', 's > 3'),
            column('condition', 'i > 1'),
            OUTPUT,
        ],
    };
    const namesOf = (table) => table.columns.map((c) => c.name || c.kind);

    test('puts the variables and the conditions in the order of the prediction, and keeps the rest of the table', () => {
        const table = tableOf(
            column('variable', 's', 'var:t:s'),
            column('variable', 'i', 'var:t:i'),
            column('condition', 'i > 1', 'cond:4'),
            column('condition', 's > 3', 'cond:3'),
        );
        const ordered = traceTableInPredictionOrder(table, shape);
        expect(namesOf(ordered)).toEqual(['label', 'i', 's', 's > 3', 'i > 1', 'output']);
        expect(ordered.columns[1].key).toBe('var:t:i');
        expect(ordered.rows).toBe(table.rows);
        expect(namesOf(table)).toEqual(['label', 's', 'i', 'i > 1', 's > 3', 'output']);
    });

    test('a column the prediction does not have comes after the ones of its kind, in the order of the run', () => {
        const table = tableOf(
            column('variable', 'b'),
            column('variable', 's'),
            column('variable', 'a'),
            column('variable', 'i'),
            column('condition', 'b > 1'),
        );
        expect(namesOf(traceTableInPredictionOrder(table, shape))).toEqual([
            'label',
            'i',
            's',
            'b',
            'a',
            's > 3',
            'i > 1',
            'b > 1',
            'output',
        ]);
    });

    test('a variable or a condition the run never came to has an empty column', () => {
        const table = tableOf(column('variable', 's', 'var:t:s'));
        table.rows[0].cells = { 'var:t:s': { text: '1', changed: true } };
        const ordered = traceTableInPredictionOrder(table, shape);
        expect(namesOf(ordered)).toEqual(['label', 'i', 's', 's > 3', 'i > 1', 'output']);
        expect(ordered.columns.map((c) => ordered.rows[0].cells[c.key])).toEqual([
            undefined,
            { text: '', changed: false },
            { text: '1', changed: true },
            { text: '', changed: false },
            { text: '', changed: false },
            undefined,
        ]);
        // The table of the run is not touched.
        expect(namesOf(table)).toEqual(['label', 's', 'output']);
        expect(Object.keys(table.rows[0].cells)).toEqual(['var:t:s']);
    });

    // The editor writes the program again when it runs (`x>5` becomes `x > 5`).
    test.each([['s>3'], ['s＞3'], ['(s > 3)']])('the condition %s is the one the run writes `s > 3`', (written) => {
        const ran = tableOf(column('variable', 's'), column('condition', 's > 3', 'cond:3'));
        ran.rows[0].cells = { 'cond:3': { text: '真', changed: true } };
        const predicted = { columns: [LABEL, column('variable', 's'), column('condition', written), OUTPUT] };
        expect(namesOf(traceTableInPredictionOrder(ran, predicted))).toEqual(['label', 's', 's > 3', 'output']);
    });

    test('conditions that differ, or cannot be read, stay columns of their own', () => {
        const ran = tableOf(column('condition', 's > 3', 'cond:3'));
        const predicted = { columns: [LABEL, column('condition', 's >= 3'), column('condition', 's >'), OUTPUT] };
        expect(namesOf(traceTableInPredictionOrder(ran, predicted))).toEqual([
            'label',
            's >= 3',
            's >',
            's > 3',
            'output',
        ]);
    });

    test('without a table, or with only what is shown to predict, nothing changes', () => {
        expect(traceTableInPredictionOrder(null, shape)).toBe(null);
        const empty = { mode: 'line', columns: [], rows: [], truncated: false };
        expect(traceTableInPredictionOrder(empty, shape).columns).toEqual([]);
        const table = tableOf(column('variable', 's'), column('variable', 'i'));
        expect(namesOf(traceTableInPredictionOrder(table, { columns: [LABEL, OUTPUT] }))).toEqual(namesOf(table));
    });
});

describe('the same condition on two lines of a loop', () => {
    const PROGRAM = [
        'x = 5',
        'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
        '    もし x > 5 ならば:',
        '        表示する(x)',
        '    x = x + 1',
        '    もし x > 5 ならば:',
        '        表示する(i)',
    ];
    const check = (jaLine, value) => rec(jaLine, { opcode: 'control_if', inputs: { CONDITION: value } });
    const show = (jaLine, value) => rec(jaLine, { opcode: 'smalrubyConsole_print', inputs: { TEXT: String(value) } });
    const round = () => rec(2, { blockId: 'loop', opcode: 'control_while', branch: 1, loop: true });
    const left = () => rec(2, { blockId: 'loop', opcode: 'control_while', loop: true });
    const RUN = [
        set(1, 'x', 5),
        set(2, 'i', 1),
        round(),
        check(3, false),
        set(5, 'x', 6),
        check(6, true),
        show(7, 1),
        set(2, 'i', 2),
        round(),
        check(3, true),
        show(4, 6),
        set(5, 'x', 7),
        check(6, true),
        show(7, 2),
        set(2, 'i', 3),
        left(),
    ];
    const tableOf = (records, lines = PROGRAM) => dnclTraceTable(records, { lineText: (n) => lines[n - 1] || '' });
    const headsOf = ({ columns }) => columns.map((c) => (c.name ? columnHead(c) : c.kind));
    const conditionsOf = (lines) => headsOf({ columns: predictionShape(lines).columns.filter(isCondition) });
    const isCondition = ({ kind }) => kind === 'condition';
    const HEADS = ['label', 'i', 'x', 'x > 5 (03)', 'x > 5 (06)', 'output'];

    test('has a column for each line in both tables, with the line in its head', () => {
        const shape = predictionShape(PROGRAM);
        expect(headsOf(shape)).toEqual(HEADS);
        expect(new Set(shape.columns.map((c) => c.key)).size).toBe(HEADS.length);
        expect(headsOf(traceTableInPredictionOrder(tableOf(RUN), shape))).toEqual(HEADS);
    });

    test('without a table to predict, the trace table has the lines in the heads too', () => {
        expect(headsOf(tableOf(RUN)).slice(3, 5)).toEqual(['x > 5 (03)', 'x > 5 (06)']);
    });

    test('each column is compared with the value of its own line, which is the line that decided it', () => {
        const shape = predictionShape(PROGRAM);
        const [first, second] = shape.columns.filter(isCondition).map((c) => c.key);
        const rows = initialPredictionRows(shape);
        rows[1].cells = { [first]: '偽', [second]: '偽' };
        rows[2].cells = { [first]: '偽', [second]: '真' };
        const { cells } = comparePrediction(shape, rows, tableOf(RUN));
        expect(cells[1][first]).toMatchObject({ status: 'ok', actual: '偽' });
        expect(cells[1][second]).toMatchObject({ status: 'ng', actual: '真', line: 6 });
        expect(cells[2][first]).toMatchObject({ status: 'ng', actual: '真', line: 3 });
        expect(cells[2][second]).toMatchObject({ status: 'ok', actual: '真' });
    });

    test('they are matched by their order, however they are written and when the lines have moved', () => {
        const written = ['', ...PROGRAM.map((line) => line.replace('x > 5', 'x>5'))];
        written[6] = written[6].replace('x>5', '(x > 5)');
        const shape = predictionShape(written);
        expect(headsOf(shape).slice(3, 5)).toEqual(['x>5 (04)', '(x > 5) (07)']);
        const ordered = traceTableInPredictionOrder(tableOf(RUN), shape);
        expect(headsOf(ordered)).toEqual(HEADS);
        const [first, second] = shape.columns.filter(isCondition).map((c) => c.key);
        const [row] = comparePrediction(shape, initialPredictionRows(shape), tableOf(RUN)).cells.slice(1);
        expect([row[first].actual, row[second].actual]).toEqual(['偽', '真']);
    });

    test('when the run comes only to the second line, the first one is the empty column', () => {
        const lines = [
            'i を 1 から 1 まで 1 ずつ増やしながら繰り返す:',
            '    もし i > 3 ならば:',
            '        もし x > 5 ならば:',
            '            y = 1',
            '    もし x > 5 ならば:',
            '        y = 2',
        ];
        const loop = (branch) => rec(1, { blockId: 'loop', opcode: 'control_while', branch, loop: true });
        const table = tableOf([set(1, 'i', 1), loop(1), check(2, false), check(5, false), loop(null)], lines);
        const shape = predictionShape(lines);
        const ordered = traceTableInPredictionOrder(table, shape);
        const conditions = ordered.columns.filter(isCondition);
        expect(headsOf({ columns: conditions })).toEqual(['i > 3', 'x > 5 (03)', 'x > 5 (05)']);
        expect(conditions.map((c) => ordered.rows[0].cells[c.key].text)).toEqual(['偽', '', '偽']);
    });

    test('a line that is not in a loop, or is a comment, has no column more', () => {
        const LOOP = ['i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '    もし x > 5 ならば:', '        y = 1'];
        const IF = ['もし x > 5 ならば:', '    y = 2'];
        expect(conditionsOf([...LOOP, ...IF])).toEqual(['x > 5']);
        expect(conditionsOf([...LOOP, '# もし x > 5 ならば'])).toEqual(['x > 5']);
        expect(conditionsOf([...LOOP, '    # もし y > 1 ならば', '    表示する("もし y > 2 ならば")'])).toEqual([
            'x > 5',
        ]);
        expect(conditionsOf([...LOOP.slice(0, 1), '    y = 1', ...IF, ...IF])).toEqual(['x > 5']);
        // The one in the loop is the one compared, also when it comes after the other.
        const lines = [...IF, ...LOOP];
        const loop = (branch) => rec(3, { blockId: 'loop', opcode: 'control_while', branch, loop: true });
        const shape = predictionShape(lines);
        const { key } = shape.columns.find(isCondition);
        const table = tableOf([check(1, false), set(3, 'i', 1), loop(1), check(4, true), loop(null)], lines);
        const { cells } = comparePrediction(shape, initialPredictionRows(shape), table);
        expect(cells[1][key].actual).toBe('真');
    });

    test('a function called in the loop, and そうでなくもし, have their own columns', () => {
        expect(
            conditionsOf([
                'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:',
                '    もし x > 5 ならば:',
                '        y = 1',
                '    そうでなくもし x > 5 ならば:',
                '        y = 2',
                '    f()',
                '関数 f():',
                '    もし x > 5 ならば:',
                '        y = 3',
            ]),
        ).toEqual(['x > 5 (02)', 'x > 5 (04)', 'x > 5 (08)']);
    });
});
