import { dnclTraceTable, formatTraceValue } from '../../../../src/lib/dncl/dncl-trace-table';

// The records of the VM with their Japanese lines (traceRowsWithLines). `set(line, name, value)` is a
// statement that changed one variable.
const change = (name, value, previous = null) => ({ targetId: 't', id: name, name, type: '', value, previous });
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
const enter = (jaLine) => rec(jaLine, { blockId: `loop${jaLine}`, opcode: 'control_while', branch: 1, loop: true });
const exit = (jaLine) => rec(jaLine, { blockId: `loop${jaLine}`, opcode: 'control_while', loop: true });
const ifRec = (jaLine, condition) =>
    rec(jaLine, { opcode: 'control_if', inputs: { CONDITION: condition }, branch: condition ? 1 : null });
const print = (jaLine, text) => rec(jaLine, { opcode: 'smalrubyConsole_print', inputs: { TEXT: text } });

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
const lineText = (line) => LINES[line - 1] || '';

const countRecords = () => {
    const records = [set(1, 'Data', [3, 7, 2]), set(2, 'kosu', 0), set(3, 'i', 0)];
    const data = [3, 7, 2];
    let kosu = 0;
    for (let i = 0; i <= 2; i++) {
        records.push(enter(3));
        records.push(ifRec(4, data[i] > 3));
        if (data[i] > 3) {
            kosu++;
            records.push(set(5, 'kosu', kosu));
        }
        records.push(set(3, 'i', i + 1));
    }
    records.push(exit(3));
    records.push(print(6, String(kosu)));
    return records;
};

const texts = (table) => table.rows.map((row) => table.columns.map((column) => row.cells[column.key].text));
const changed = (table) =>
    table.rows.map((row) => table.columns.filter((c) => row.cells[c.key].changed).map((c) => c.key));

describe('dnclTraceTable', () => {
    test('a program with a loop has one row each time the loop goes round, with a start and an end row', () => {
        const table = dnclTraceTable(countRecords(), { lineText });
        expect(table.mode).toBe('iteration');
        expect(table.columns.map((c) => [c.kind, c.name])).toEqual([
            ['label', null],
            ['variable', 'i'],
            ['variable', 'Data'],
            ['variable', 'kosu'],
            ['condition', 'Data[i] > 3'],
            ['output', null],
        ]);
        expect(table.rows.map((r) => [r.label.kind, r.label.text])).toEqual([
            ['start', null],
            ['iteration', '1'],
            ['iteration', '2'],
            ['iteration', '3'],
            ['end', null],
        ]);
        // The value of the loop variable in a row is the one of that time round: the step added at the
        // end of the time (and the first value set before the loop) belong to the next row.
        expect(texts(table)).toEqual([
            ['', '', '[3, 7, 2]', '0', '', ''],
            ['1', '0', '[3, 7, 2]', '0', '偽', ''],
            ['2', '1', '[3, 7, 2]', '1', '真', ''],
            ['3', '2', '[3, 7, 2]', '1', '偽', ''],
            ['', '3', '[3, 7, 2]', '1', '', '1'],
        ]);
    });

    test('marks the values that changed in each row', () => {
        const table = dnclTraceTable(countRecords(), { lineText });
        expect(changed(table)).toEqual([
            ['var:t:Data', 'var:t:kosu'],
            ['var:t:i', 'cond:4'],
            ['var:t:i', 'var:t:kosu', 'cond:4'],
            ['var:t:i', 'cond:4'],
            ['var:t:i', 'output'],
        ]);
    });

    test('a changed value tells the line that decided it and its value before the row', () => {
        const table = dnclTraceTable(countRecords(), { lineText });
        const kosu = table.columns.find((c) => c.name === 'kosu').key;
        const i = table.columns.find((c) => c.name === 'i').key;
        // The 2nd time round: Data[1] = 7 > 3, so (05) made kosu 0 → 1.
        expect(table.rows[2].cells[kosu]).toMatchObject({ text: '1', changed: true, line: 5, from: '0' });
        // The loop variable of a time round was set on the line of the loop.
        expect(table.rows[2].cells[i]).toMatchObject({ text: '1', changed: true, line: 3, from: '0' });
        expect(table.rows[4].cells.output).toMatchObject({ text: '1', line: 6 });
    });

    test('a row points at the last line that ran in it', () => {
        const table = dnclTraceTable(countRecords(), { lineText });
        expect(table.rows.map((r) => r.line)).toEqual([2, 4, 5, 4, 6]);
    });

    test('a program without a loop has a row for each line that changed a value or showed something', () => {
        const records = [set(1, 'a', 1), rec(2), set(3, 'b', 2), set(4, 'a', 3), print(5, '3')];
        const table = dnclTraceTable(records, { lineText: () => '' });
        expect(table.mode).toBe('line');
        expect(table.columns.map((c) => c.kind)).toEqual(['label', 'variable', 'variable', 'output']);
        expect(table.rows.map((r) => r.label)).toEqual([
            { kind: 'line', text: '(01)' },
            { kind: 'line', text: '(03)' },
            { kind: 'line', text: '(04)' },
            { kind: 'line', text: '(05)' },
        ]);
        expect(texts(table)).toEqual([
            ['(01)', '1', '', ''],
            ['(03)', '1', '2', ''],
            ['(04)', '3', '2', ''],
            ['(05)', '3', '2', '3'],
        ]);
    });

    // `a = 1, b = 2` is one line of several statements (#4551): one row, as the line is one step.
    test('a program without a loop has one row for the statements of one line', () => {
        const records = [
            set(1, 'a', 1),
            { ...set(1, 'b', 2), blockId: 'b1-2' },
            set(2, 'x', 10),
            print(3, '13'),
            { ...set(3, 'a', 5), blockId: 'b3-2' },
        ];
        const table = dnclTraceTable(records, { lineText: () => '' });
        expect(table.rows.map((r) => r.label.text)).toEqual(['(01)', '(02)', '(03)']);
        expect(texts(table)).toEqual([
            ['(01)', '1', '2', '', ''],
            ['(02)', '1', '2', '10', ''],
            ['(03)', '5', '2', '10', '13'],
        ]);
        const a = table.columns.find((c) => c.name === 'a').key;
        expect(table.rows[0].cells[a]).toMatchObject({ changed: true, line: 1, from: '' });
        expect(table.rows[2].cells[a]).toMatchObject({ changed: true, line: 3, from: '1' });
        expect(table.rows[2].cells.output).toMatchObject({ text: '13', line: 3 });
    });

    test('a line that runs again later has a row of its own each time', () => {
        // A function of one line, called twice: (02) runs, then (05) calls it again.
        const records = [set(2, 'a', 1), set(5, 'b', 1), set(2, 'a', 2)];
        const table = dnclTraceTable(records, { lineText: () => '' });
        expect(table.rows.map((r) => r.label.text)).toEqual(['(02)', '(05)', '(02)']);
    });

    test('nested loops have a row each time the inner loop goes round, numbered outer-inner', () => {
        // (01) i を 1 から 2 まで … 繰り返す:
        // (02) ｜ j を 1 から 2 まで … 繰り返す:
        // (03) ⎿ ⎿ s = i * j
        const records = [set(1, 'i', 1)];
        for (let i = 1; i <= 2; i++) {
            records.push(enter(1), set(2, 'j', 1));
            for (let j = 1; j <= 2; j++) {
                records.push(enter(2), set(3, 's', i * j), set(2, 'j', j + 1));
            }
            records.push(exit(2), set(1, 'i', i + 1));
        }
        records.push(exit(1));
        const table = dnclTraceTable(records, { lineText: () => '' });
        expect(table.rows.map((r) => r.label.text)).toEqual(['1-1', '1-2', '2-1', '2-2', null]);
        expect(table.columns.map((c) => c.name)).toEqual([null, 'i', 'j', 's', null]);
        expect(texts(table).slice(0, 4)).toEqual([
            ['1-1', '1', '1', '1', ''],
            ['1-2', '1', '2', '2', ''],
            ['2-1', '2', '1', '2', ''],
            ['2-2', '2', '2', '4', ''],
        ]);
    });

    test('a loop that never goes round still has the start and the end row', () => {
        // (01) k = 0 / (02) i を 3 から 1 まで 1 ずつ増やしながら繰り返す: / (03) ⎿ k = k + 1 / (04) 表示する(k)
        const records = [set(1, 'k', 0), set(2, 'i', 3), exit(2), print(4, '0')];
        const table = dnclTraceTable(records, { lineText: () => '' });
        expect(table.mode).toBe('iteration');
        expect(table.rows.map((r) => [r.label.kind, r.label.text])).toEqual([
            ['start', null],
            ['end', null],
        ]);
        expect(texts(table)).toEqual([
            ['', '', '0', ''],
            ['', '3', '0', '0'],
        ]);
    });

    test('a condition without the words of the Japanese line is headed by its line number', () => {
        const records = [enter(1), ifRec(2, true), set(3, 'a', 1), exit(1)];
        const table = dnclTraceTable(records, { lineText: () => 'something else' });
        expect(table.columns.find((c) => c.kind === 'condition').name).toBe('(02)');
    });

    test('keeps only the records of the target of the program', () => {
        const records = [set(1, 'a', 1), { ...set(2, 'b', 2), targetId: 'other' }];
        const table = dnclTraceTable(records, { lineText, targetId: 't' });
        expect(table.columns.map((c) => c.name)).toEqual([null, 'a', null]);
        expect(table.rows).toHaveLength(1);
    });

    test('stops at the most rows and says so', () => {
        const records = [];
        for (let i = 0; i < 10; i++) records.push(set(1, 'a', i));
        const table = dnclTraceTable(records, { lineText, maxRows: 3 });
        expect(table.rows).toHaveLength(3);
        expect(table.truncated).toBe(true);
        expect(dnclTraceTable(records, { lineText }).truncated).toBe(false);
    });

    test('no records make an empty table', () => {
        expect(dnclTraceTable([], { lineText })).toEqual({ mode: 'line', columns: [], rows: [], truncated: false });
    });
});

describe('formatTraceValue', () => {
    test('writes a list in brackets and the other values as they are', () => {
        expect(formatTraceValue([3, 'a', 2])).toBe('[3, a, 2]');
        expect(formatTraceValue(0)).toBe('0');
        expect(formatTraceValue('')).toBe('');
        expect(formatTraceValue(undefined)).toBe('');
    });
});

describe('dnclTraceTable: the Japanese names of the columns', () => {
    test('a list and a variable recorded with their Scratch names get the names of the Japanese program', () => {
        const records = [set(1, '_array_Data_', [3, 7, 2]), set(2, '_var_A_', 0), set(3, 'kosu', 1), print(4, '1')];
        const table = dnclTraceTable(records, { lineText });
        expect(table.columns.map((c) => c.name)).toEqual([null, 'Data', 'A', 'kosu', null]);
        expect(table.columns[1].key).toBe('var:t:_array_Data_');
    });
});

describe('dnclTraceTable: a value set again to the same value', () => {
    test('shows the value the line set, in bold, in the row of that line', () => {
        // The VM records `a ← 1` and `b ← 2` even when a and b were already 1 and 2 (a run again).
        const records = [rec(1, { changes: [change('a', 1, 1)] }), rec(2, { changes: [change('b', 2, 2)] })];
        const table = dnclTraceTable(records, { lineText: () => '' });
        expect(texts(table)).toEqual([
            ['(01)', '1', '', ''],
            ['(02)', '1', '2', ''],
        ]);
        expect(changed(table)).toEqual([['var:t:a'], ['var:t:b']]);
    });
});

// The source map does not match the Ruby the blocks were made from (a sprite whose variables were
// renamed by a copy): the records have no Japanese line at all (#5123).
describe('dnclTraceTable: records without a line', () => {
    const withoutLines = (records) => records.map((r) => ({ ...r, jaLine: null }));

    test('the head of a condition is 条件, and no text has (null)', () => {
        const table = dnclTraceTable(withoutLines(countRecords()), { lineText });
        expect(table.columns.filter((c) => c.kind === 'condition').map((c) => c.name)).toEqual(['条件']);
        expect(JSON.stringify(table)).not.toContain('(null)');
        expect(table.rows.map((r) => r.line)).toEqual([null, null, null, null, null]);
    });

    test('two conditions have a column each', () => {
        const other = (condition) => ({ ...ifRec(5, condition), blockId: 'other' });
        const records = [enter(3), ifRec(4, true), other(false), enter(3), ifRec(4, false), other(true), exit(3)];
        const table = dnclTraceTable(withoutLines(records), { lineText });
        expect(table.columns.filter((c) => c.kind === 'condition').map((c) => c.name)).toEqual(['条件', '条件']);
        expect(texts(table)).toEqual([
            ['1', '真', '偽', ''],
            ['2', '偽', '真', ''],
        ]);
    });

    test('without a loop, the rows have no line to tell', () => {
        const table = dnclTraceTable(withoutLines([set(1, 'a', 1), print(2, '1')]), { lineText });
        expect(table.rows.map((r) => r.label)).toEqual([
            { kind: 'line', text: '' },
            { kind: 'line', text: '' },
        ]);
    });
});
