import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import DnclTracePrediction from '../../../src/components/dncl-trace-table/dncl-trace-prediction.jsx';
import { initialPredictionRows, predictionShape } from '../../../src/lib/dncl/dncl-trace-prediction';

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

const renderIt = (props) =>
    render(
        <IntlProvider locale="en">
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

    test('the step to run tells to press ▶ Run, or the buttons to step while the run waits after a line', () => {
        const { rerender } = renderIt({ phase: 'run', prediction: prediction(), trace: null });
        expect(screen.getByTestId('dncl-trace-run-note').textContent).toContain('▶ Run');
        rerender(
            <IntlProvider locale="en">
                <DnclTracePrediction
                    phase="run"
                    prediction={prediction()}
                    trace={null}
                    stepping
                    onChange={jest.fn()}
                    onMake={jest.fn()}
                    onPhase={jest.fn()}
                    onPickLine={jest.fn()}
                />
            </IntlProvider>,
        );
        const note = screen.getByTestId('dncl-trace-run-note').textContent;
        expect(note).toContain('Step one line');
        expect(note).toContain('To the end');
        expect(note).not.toContain('▶ Run');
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
