import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import DnclTracePrediction from '../../../src/components/dncl-trace-table/dncl-trace-prediction.jsx';
import {
    addPredictionRow,
    initialPredictionRows,
    predictionShape,
} from '../../../src/lib/dncl/dncl-trace-prediction';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const LINES = ['x = 1', 'i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '｜ x = x * 2', '⎿ 表示する(x)'];

// The trace table of the run of LINES: x is 2 and 4, and it shows 2 and 4.
const TABLE = {
    mode: 'iteration',
    columns: [
        { key: 'label', kind: 'label', name: null },
        { key: 'var:t:i', kind: 'variable', name: 'i' },
        { key: 'var:t:x', kind: 'variable', name: 'x' },
        { key: 'output', kind: 'output', name: null },
    ],
    rows: [
        {
            label: { kind: 'start', text: null },
            line: 1,
            cells: {
                label: { text: '' },
                'var:t:i': { text: '', changed: false },
                'var:t:x': { text: '1', changed: true, line: 1, from: '' },
                output: { text: '', changed: false },
            },
        },
        {
            label: { kind: 'iteration', text: '1' },
            line: 4,
            cells: {
                label: { text: '1' },
                'var:t:i': { text: '1', changed: true, line: 2, from: '' },
                'var:t:x': { text: '2', changed: true, line: 3, from: '1' },
                output: { text: '2', changed: true, line: 4 },
            },
        },
        {
            label: { kind: 'iteration', text: '2' },
            line: 4,
            cells: {
                label: { text: '2' },
                'var:t:i': { text: '2', changed: true, line: 2, from: '1' },
                'var:t:x': { text: '4', changed: true, line: 3, from: '2' },
                output: { text: '4', changed: true, line: 4 },
            },
        },
    ],
};

const prediction = (fill = 'all') => {
    const shape = predictionShape(LINES, { fill });
    return { shape, rows: initialPredictionRows(shape) };
};

const renderIt = (props, intl = { locale: 'en' }) =>
    render(
        <IntlProvider {...intl}>
            <DnclTracePrediction
                phase="predict"
                prediction={null}
                trace={null}
                onChange={jest.fn()}
                onMake={jest.fn()}
                onPhase={jest.fn()}
                onPickLine={jest.fn()}
                {...props}
            />
        </IntlProvider>,
    );

describe('DnclTracePrediction', () => {
    test('shows the four steps, the one now marked', () => {
        renderIt({});
        const steps = screen.getAllByTestId('dncl-trace-step');
        expect(steps.map((s) => s.getAttribute('data-step'))).toEqual(['predict', 'run', 'compare', 'fix']);
        expect(steps[0].getAttribute('aria-selected')).toBe('true');
    });

    test('the same condition on two lines of a loop is told apart by its line, in the heads and in the names', () => {
        const shape = predictionShape([
            'i を 1 から 1 まで 1 ずつ増やしながら繰り返す:',
            '    もし i > 5 ならば:',
            '        表示する(i)',
            '    もし i > 5 ならば:',
            '        表示する(i)',
        ]);
        renderIt({ prediction: { shape, rows: initialPredictionRows(shape) } });
        const heads = screen.getAllByRole('columnheader').map((th) => th.textContent);
        expect(heads.slice(2, 4)).toEqual(['i > 5 (02)', 'i > 5 (04)']);
        expect(screen.getAllByLabelText(/i > 5 \(02\)/)).toHaveLength(3);
        expect(screen.getAllByLabelText(/i > 5 \(04\)/)).toHaveLength(3);
    });

    test('before a table to predict is made, makes one for what to fill', () => {
        const onMake = jest.fn();
        renderIt({ onMake });
        fireEvent.click(screen.getByTestId('dncl-trace-fill-output'));
        fireEvent.click(screen.getByTestId('dncl-trace-make'));
        expect(onMake).toHaveBeenCalledWith('output');
    });

    test('what to fill shows the one of the table made, also after the panel is shown again', () => {
        const shape = predictionShape(LINES, { fill: 'output' });
        renderIt({ prediction: { shape, rows: initialPredictionRows(shape) } });
        expect(screen.getByTestId('dncl-trace-fill-output').checked).toBe(true);
        expect(screen.getByTestId('dncl-trace-fill-all').checked).toBe(false);
    });

    test('the learner writes in the table, and the loop variable is written already', () => {
        const onChange = jest.fn();
        renderIt({ prediction: prediction(), onChange });
        const inputs = screen.getAllByTestId('dncl-trace-predict-input');
        // start: i, x, output; 1 and 2: x, output (i is given); end: i, x, output.
        expect(inputs).toHaveLength(10);
        expect(screen.getAllByTestId('dncl-trace-given').map((c) => c.textContent)).toEqual(['1', '2']);
        fireEvent.change(inputs[0], { target: { value: '5' } });
        const next = onChange.mock.calls[0][0];
        expect(next.rows[0].cells['var:i']).toBe('5');
    });

    test('compares with the run: a different cell is orange with the actual value, and lights its line', () => {
        const p = prediction();
        p.rows[0].cells['var:x'] = '1';
        p.rows[1].cells['var:x'] = '2';
        p.rows[2].cells['var:x'] = '6';
        const onPickLine = jest.fn();
        renderIt({ phase: 'compare', prediction: p, trace: { table: TABLE, stale: false }, onPickLine });
        const ng = screen
            .getAllByTestId('dncl-trace-compare-cell')
            .filter((c) => c.getAttribute('data-status') === 'ng');
        const wrong = ng.find((c) => c.textContent.includes('6'));
        expect(wrong.textContent).toContain('4');
        fireEvent.click(wrong);
        expect(onPickLine).toHaveBeenCalledWith(3, 2);
        expect(screen.getByTestId('dncl-trace-decided').textContent).toContain('(03)');
    });

    test('the trace table of the run has its columns in the order of the table to predict', () => {
        const [label, i, x, output] = TABLE.columns;
        const trace = { table: { ...TABLE, columns: [label, x, i, output] }, stale: false };
        const headsOf = (props) => {
            const { unmount } = renderIt({ trace, ...props });
            const heads = screen.getAllByRole('columnheader').map((th) => th.textContent);
            unmount();
            return heads.slice(1, 3);
        };
        expect(headsOf({ phase: 'compare', prediction: prediction() })).toEqual(['i', 'x']);
        expect(headsOf({ phase: 'run', prediction: prediction() })).toEqual(['i', 'x']);
        // Without a prediction there is nothing to compare: the order of the run.
        expect(headsOf({ phase: 'run', prediction: null })).toEqual(['x', 'i']);
    });

    describe('the text of the step to run follows the run and the prediction', () => {
        const EMPTY = { ...TABLE, rows: [] };
        const noteOf = (props) => {
            const { unmount } = renderIt({ phase: 'run', ...props });
            const note = screen.getByTestId('dncl-trace-run-note').textContent;
            unmount();
            return note;
        };
        const both = (props) => [
            noteOf({ prediction: prediction(), ...props }),
            noteOf({ prediction: null, ...props }),
        ];

        test('before the run: press ▶ Run', () => {
            const [withPrediction, without] = both({ trace: null });
            expect(withPrediction).toContain('▶ Run');
            expect(withPrediction).toContain('compare');
            expect(without).toContain('▶ Run');
        });

        test('after the program was changed: press ▶ Run again', () => {
            for (const note of both({ trace: { table: TABLE, stale: true, running: false } })) {
                expect(note).toContain('Press ▶ Run');
            }
        });

        test.each([
            ['no row yet', EMPTY, false],
            ['some rows', TABLE, false],
            ['the program changed meanwhile', TABLE, true],
        ])('while the program runs (%s): it runs, ▶ is not to be pressed', (_name, table, stale) => {
            for (const note of both({ trace: { table, stale, running: true } })) {
                expect(note).toContain('running');
                expect(note).not.toContain('▶');
            }
        });

        test('while the program waits for an input, also stepped one line at a time: type it in the console', () => {
            for (const stepping of [false, true]) {
                for (const note of both({
                    trace: { table: EMPTY, stale: false, running: true },
                    stepping,
                    asking: true,
                })) {
                    expect(note).toContain('console');
                    expect(note).not.toContain('▶');
                    expect(note).not.toContain('Step one line');
                }
            }
        });

        test('while the run waits after a line: the buttons to step', () => {
            for (const note of both({ trace: { table: TABLE, stale: false, running: true }, stepping: true })) {
                expect(note).toContain('Step one line');
                expect(note).toContain('To the end');
                expect(note).not.toContain('▶ Run');
            }
        });

        test('after the run: compare it, or make a table to predict when there is none', () => {
            const [withPrediction, without] = both({ trace: { table: TABLE, stale: false, running: false } });
            expect(withPrediction).toContain('Compare with my prediction');
            expect(without).toContain('result of the run');
            expect(without).toContain('make the table to predict');
            expect(without).not.toContain('▶');
        });

        test('after a run that changed and showed nothing: there is nothing to compare', () => {
            const [withPrediction] = both({ trace: { table: EMPTY, stale: false, running: false } });
            expect(withPrediction).toContain('no value to compare');
            expect(withPrediction).not.toContain('Compare with my prediction');
        });

        test('after a run whose blocks have no line: the run counts could not be put, with or without a prediction', () => {
            const trace = { table: TABLE, stale: false, running: false, withoutLines: true };
            for (const note of both({ trace })) {
                expect(note).toContain('result of the run');
                expect(note).toContain('could not be shown');
            }
            // What to do next comes first.
            for (const note of both({ trace: { ...trace, stale: true } })) expect(note).toContain('Press ▶ Run');
            for (const note of both({ trace: { ...trace, interrupted: true } }))
                expect(note).toContain('stopped partway');
            for (const note of both({ trace: { ...trace, running: true } })) expect(note).toContain('running');
        });

        test('after a run whose blocks have no line that changed and showed nothing: with a prediction, nothing to compare', () => {
            const [withPrediction, without] = both({
                trace: { table: EMPTY, stale: false, running: false, withoutLines: true },
            });
            expect(withPrediction).toContain('no value to compare');
            expect(without).toContain('could not be shown');
        });

        test('after a run cut midway: run it again, not the result, and nothing to compare', () => {
            for (const table of [TABLE, EMPTY]) {
                for (const note of both({ trace: { table, stale: false, running: false, interrupted: true } })) {
                    expect(note).toContain('stopped partway');
                    expect(note).toContain('▶ Run');
                    expect(note).not.toMatch(/result|compare/i);
                }
            }
        });

        test('a run cut from its table that still goes on: the text of what it does now', () => {
            const trace = { table: TABLE, stale: false, running: true };
            for (const state of [{}, { asking: true }]) {
                expect(both({ trace: { ...trace, interrupted: true }, ...state })).toEqual(both({ trace, ...state }));
            }
        });

        test('a run cut midway keeps its table, but it is not compared', () => {
            const trace = { table: TABLE, stale: false, running: false, interrupted: true };
            const { unmount } = renderIt({ phase: 'run', prediction: prediction(), trace });
            expect(screen.getAllByTestId('dncl-trace-row')).toHaveLength(TABLE.rows.length);
            expect(screen.getByTestId('dncl-trace-to-compare').disabled).toBe(true);
            unmount();
            renderIt({ phase: 'compare', prediction: prediction(), trace });
            expect(screen.queryByTestId('dncl-trace-summary')).toBeNull();
        });

        test('an input asked for while the Japanese program does not run (another sprite) changes nothing', () => {
            const trace = { table: TABLE, stale: false, running: false };
            expect(both({ trace, asking: true })).toEqual(both({ trace }));
        });

        test('without a prediction, no text tells that the run is compared next', () => {
            const running = { table: TABLE, stale: false, running: true };
            const notes = [
                { trace: null },
                { trace: { ...running, table: EMPTY } },
                { trace: running },
                { trace: running, asking: true },
                { trace: running, stepping: true },
                { trace: { ...running, running: false } },
                { trace: { ...running, table: EMPTY, running: false } },
                { trace: { ...running, running: false, stale: true } },
            ].map((props) => noteOf({ prediction: null, ...props }));
            for (const note of notes) expect(note).not.toMatch(/, compare\.|Compare with/);
        });
    });

    test('the texts of the step to run are in the three languages', () => {
        const ids = Object.keys(en).filter((id) => id.startsWith('gui.dnclTracePrediction.runNote'));
        expect(ids).toHaveLength(12);
        for (const locale of [ja, jaHira]) {
            for (const id of ids) expect(locale[id]).toEqual(expect.any(String));
            const withoutPrediction = ids.filter((id) => id.endsWith('NoPrediction'));
            for (const id of withoutPrediction) expect(locale[id]).not.toMatch(/照らし合わせます|てらしあわせます/);
        }
    });

    describe('the names of the rows tell the line of the loop they are of', () => {
        const JA = { locale: 'ja', messages: ja };
        const forLoop = (name, end, body) => [
            `${name} を 1 から ${end} まで 1 ずつ増やしながら繰り返す:`,
            ...body.map((line, index) => `${index === body.length - 1 ? '⎿' : '｜'} ${line}`),
        ];
        // The samples of the release check of #3678: two loops one after another, without (J) and with
        // (J2) a line between them, one loop (A) and nested loops (C).
        const between = (lines) => [
            's = 0',
            ...forLoop('i', 3, ['s = s + i']),
            ...lines,
            ...forLoop('k', 2, ['s = s + k']),
            '表示する(s)',
        ];
        const J = between([]);
        const J2 = between(['s = s * 2']);
        const A = ['s = 0', ...forLoop('i', 3, ['s = s + i']), '表示する(s)'];
        const C = ['s = 0', ...forLoop('i', 2, forLoop('j', 2, ['s = s + i * j'])), '表示する(s)'];
        const made = (lines) => {
            const shape = predictionShape(lines);
            return { shape, rows: initialPredictionRows(shape) };
        };
        const inputNames = () =>
            screen.getAllByTestId('dncl-trace-predict-input').map((input) => input.getAttribute('aria-label'));
        const namesOfS = () => inputNames().filter((name) => name.endsWith(' s'));

        test('two loops one after another: every input has its own name', () => {
            renderIt({ prediction: made(J) }, JA);
            expect(namesOfS()).toEqual([
                'はじめの s',
                '(02) の繰り返しの 1 回めの s',
                '(02) の繰り返しの 2 回めの s',
                '3 回めの s',
                '(04) の繰り返しの 1 回めの s',
                '(04) の繰り返しの 2 回めの s',
                'おわりの s',
            ]);
            expect(new Set(inputNames()).size).toBe(inputNames().length);
        });

        test('with a line between them: the end of the first loop has its own name too', () => {
            renderIt({ prediction: made(J2) }, JA);
            expect(namesOfS()).toContain('(02) の繰り返しのおわりの s');
            expect(namesOfS()).toContain('おわりの s');
            expect(new Set(inputNames()).size).toBe(inputNames().length);
        });

        test('a row added is of the last loop', () => {
            const { shape, rows } = made(J);
            renderIt({ prediction: { shape, rows: addPredictionRow(shape, rows) } }, JA);
            expect(namesOfS()).toContain('(02) の繰り返しの 3 回めの s');
            expect(namesOfS()).toContain('(04) の繰り返しの 3 回めの s');
            expect(new Set(inputNames()).size).toBe(inputNames().length);
        });

        test('one loop, or nested loops: the names have only the number of the row', () => {
            const { unmount } = renderIt({ prediction: made(A) }, JA);
            expect(namesOfS()).toEqual(['はじめの s', '1 回めの s', '2 回めの s', '3 回めの s', 'おわりの s']);
            unmount();
            renderIt({ prediction: made(C) }, JA);
            expect(namesOfS()).toEqual([
                'はじめの s',
                '1-1 回めの s',
                '1-2 回めの s',
                '2-1 回めの s',
                '2-2 回めの s',
                'おわりの s',
            ]);
        });

        // Lines before and after the inner loop, and two inner loops.
        const AROUND = forLoop('i', 2, ['s = 0', ...forLoop('j', 2, ['s = s + 1']), '表示する(s)']);
        const TWO_INNER = forLoop('i', 1, [...forLoop('j', 2, ['s = s + 1']), ...forLoop('k', 2, ['s = s + 2'])]);

        test('lines before and after an inner loop: every input has its own name', () => {
            renderIt({ prediction: made(AROUND) }, JA);
            expect(namesOfS()).toEqual([
                'はじめの s',
                '1 回めの 1 番目の行の s',
                '1-1 回めの s',
                '1-2 回めの s',
                '1 回めの 2 番目の行の s',
                '2 回めの 1 番目の行の s',
                '2-1 回めの s',
                '2-2 回めの s',
                '2 回めの 2 番目の行の s',
                'おわりの s',
            ]);
            expect(new Set(inputNames()).size).toBe(inputNames().length);
        });

        test('two inner loops: every input has its own name', () => {
            renderIt({ prediction: made(TWO_INNER) }, JA);
            expect(namesOfS()).toEqual([
                'はじめの s',
                '1-1 回めの 1 番目の行の s',
                '1-2 回めの 1 番目の行の s',
                '1-1 回めの 2 番目の行の s',
                '1-2 回めの 2 番目の行の s',
                'おわりの s',
            ]);
            expect(new Set(inputNames()).size).toBe(inputNames().length);
        });

        test('followed by a loop with the same number: the names tell the line of the loop and the row', () => {
            renderIt({ prediction: made([...AROUND, ...forLoop('m', 2, ['s = s + m']), '表示する(s)']) }, JA);
            expect(namesOfS()).toContain('(01) の繰り返しの 1 回めの 2 番目の行の s');
            // The third loop from the top: a count of the outer loops only would call it the second.
            expect(namesOfS()).toContain('(06) の繰り返しの 1 回めの s');
            expect(new Set(inputNames()).size).toBe(inputNames().length);
        });

        test('the column of the times round has only the number', () => {
            renderIt({ prediction: made(AROUND) }, JA);
            const rows = [...screen.getByTestId('dncl-trace-prediction').querySelectorAll('tbody tr')];
            expect(rows.map((row) => row.children[0].textContent)).toEqual([
                'はじめ',
                '1',
                '1-1',
                '1-2',
                '1',
                '2',
                '2-1',
                '2-2',
                '2',
                'おわり',
            ]);
        });

        // The trace table of a run: the value of s in each row, with the line that decided it.
        const tableOfS = (rows) => ({
            mode: 'iteration',
            columns: [
                { key: 'label', kind: 'label', name: null },
                { key: 'var:t:s', kind: 'variable', name: 's' },
                { key: 'output', kind: 'output', name: null },
            ],
            rows: rows.map(([kind, text, line, from, value]) => ({
                label: { kind, text },
                line,
                cells: {
                    label: { text: text || '' },
                    'var:t:s': { text: value, changed: true, line, from },
                    output: { text: '', changed: false },
                },
            })),
        });
        const decidedFor = (lines, run, row) => {
            const prediction = made(lines);
            const { unmount } = renderIt(
                { phase: 'compare', prediction, trace: { table: tableOfS(run), stale: false } },
                JA,
            );
            const cells = screen.getByTestId('dncl-trace-prediction').querySelectorAll('tbody tr')[row].children;
            const at = prediction.shape.columns.findIndex((column) => column.name === 's');
            fireEvent.click(cells[at]);
            const text = screen.getByTestId('dncl-trace-decided').textContent;
            unmount();
            return text;
        };

        test('the text of a different cell tells which loop it is of, only for two loops', () => {
            const runOfJ = [
                ['start', null, 1, '', '0'],
                ['iteration', '1', 3, '0', '1'],
                ['iteration', '2', 3, '1', '3'],
                ['iteration', '3', 3, '3', '6'],
                ['iteration', '1', 5, '6', '7'],
                ['iteration', '2', 5, '7', '9'],
            ];
            expect(decidedFor(J, runOfJ, 4)).toMatch(
                /^\(04\) の繰り返しの 1 回めの s は \(05\) の行で決まりました（6 → 7）。/,
            );
            expect(decidedFor(J, runOfJ, 1)).toMatch(/^\(02\) の繰り返しの 1 回めの s は \(03\) /);
            expect(decidedFor(A, runOfJ.slice(0, 4), 1)).toMatch(/^1 回めの s は \(03\) /);
        });

        test('the text of a different cell tells which row of the time round it is', () => {
            const run = [
                ['iteration', '1', 2, '', '0'],
                ['iteration', '1-1', 4, '0', '1'],
                ['iteration', '1-2', 4, '1', '2'],
                ['iteration', '1', 5, '2', '2'],
            ];
            expect(decidedFor(AROUND, run, 1)).toMatch(/^1 回めの 1 番目の行の s は \(02\) /);
            expect(decidedFor(AROUND, run, 2)).toMatch(/^1-1 回めの s は \(04\) /);
            expect(decidedFor(AROUND, run, 4)).toMatch(/^1 回めの 2 番目の行の s は \(05\) /);
        });

        test('the texts are in the three languages', () => {
            const valuesOf = {
                rowEndOfLoop: ['{loop}'],
                rowIterationOfLoop: ['{loop}', '{n}'],
                rowIterationRow: ['{n}', '{order}'],
                rowIterationRowOfLoop: ['{loop}', '{n}', '{order}'],
            };
            for (const [id, values] of Object.entries(valuesOf)) {
                for (const locale of [en, ja, jaHira]) {
                    for (const value of values) {
                        expect(locale[`gui.dnclTracePrediction.${id}`]).toContain(value);
                    }
                }
            }
        });
    });

    test('from the step to fix, goes back to predict or to run again', () => {
        const onPhase = jest.fn();
        renderIt({ phase: 'fix', prediction: prediction(), trace: { table: TABLE, stale: false }, onPhase });
        fireEvent.click(screen.getByTestId('dncl-trace-fix-prediction'));
        expect(onPhase).toHaveBeenLastCalledWith('predict');
        fireEvent.click(screen.getByTestId('dncl-trace-fix-run'));
        expect(onPhase).toHaveBeenLastCalledWith('run');
    });
});
