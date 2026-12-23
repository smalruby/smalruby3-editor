/* eslint-env jest */
// The charts the console draws as its rows (issue #3694).
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { ConsoleChart, chartListName } from '../../../src/components/smalruby-console/smalruby-console-chart.jsx';
import { CHART_EVENT, SmalrubyConsole } from '../../../src/components/smalruby-console/smalruby-console.jsx';
import en from '../../../src/locales/en';
import reducer, {
    addSmalrubyConsoleChart,
    CONSOLE_LINE_KINDS,
    smalrubyConsoleInitialState,
} from '../../../src/reducers/smalruby-console';

const HISTOGRAM = {
    type: 'histogram',
    name: 'kekka',
    bins: [
        { from: 2, to: 3, count: 1 },
        { from: 3, to: 4, count: 3 },
        { from: 4, to: 5, count: 0 },
    ],
    binWidth: 1,
    count: 4,
    skipped: 0,
};

const renderChart = (chart) =>
    render(
        <IntlProvider locale="en" messages={en}>
            <ConsoleChart chart={chart} />
        </IntlProvider>,
    );

describe('addSmalrubyConsoleChart', () => {
    test('adds a chart row, counted as unread while hidden', () => {
        const state = reducer(smalrubyConsoleInitialState, addSmalrubyConsoleChart(HISTOGRAM));
        expect(state.lines).toEqual([{ text: '', kind: CONSOLE_LINE_KINDS.chart, chart: HISTOGRAM }]);
        expect(state.unread).toBe(1);
    });
});

describe('chartListName', () => {
    test('shows the name of an array of the Japanese mode as it is written', () => {
        expect(chartListName('_array_Kekka_')).toBe('Kekka');
        expect(chartListName('kekka')).toBe('kekka');
    });
});

describe('ConsoleChart', () => {
    test('draws a bar for each class of the frequency distribution, with the caption', () => {
        renderChart(HISTOGRAM);
        const chart = screen.getByTestId('smalruby-console-chart');
        expect(chart).toHaveAttribute('data-chart', 'histogram');
        expect(chart.querySelectorAll('rect[data-count]')).toHaveLength(3);
        expect(
            Array.from(chart.querySelectorAll('rect[data-count]')).map((r) => r.getAttribute('data-count')),
        ).toEqual(['1', '3', '0']);
        expect(chart).toHaveTextContent('Frequency distribution of kekka (4 values, class width 1)');
    });

    test('draws a line through the values in their order', () => {
        renderChart({ type: 'line', name: 'kion', values: [12, 15, 14], count: 3, skipped: 0, step: 1 });
        const chart = screen.getByTestId('smalruby-console-chart');
        const points = chart.querySelector('polyline').getAttribute('points').split(' ');
        expect(points).toHaveLength(3);
        expect(chart).toHaveTextContent('Line chart of kion (3 values)');
    });

    test('draws a bar for each value of a bar chart', () => {
        renderChart({ type: 'bar', name: 'kion', values: [12, 15, 14], count: 3, skipped: 0, step: 1 });
        const chart = screen.getByTestId('smalruby-console-chart');
        expect(chart.querySelectorAll('rect[data-count]')).toHaveLength(3);
        expect(chart).toHaveTextContent('Bar chart of kion (3 values)');
    });

    describe('a bar chart with negative values', () => {
        // Where each bar is drawn, and the horizontal axis (the line of 0) and the numbers on the left.
        const drawBars = (values) => {
            renderChart({ type: 'bar', name: 'kion', values, count: values.length, skipped: 0, step: 1 });
            const chart = screen.getByTestId('smalruby-console-chart');
            const axis = Array.from(chart.querySelectorAll('line')).find(
                (line) => line.getAttribute('y1') === line.getAttribute('y2'),
            );
            return {
                axisY: Number(axis.getAttribute('y1')),
                bars: Array.from(chart.querySelectorAll('rect[data-count]')).map((rect) => {
                    const top = Number(rect.getAttribute('y'));
                    const height = Number(rect.getAttribute('height'));
                    return { top, height, bottom: top + height };
                }),
                numbers: Array.from(chart.querySelectorAll('text[text-anchor="end"]')).map((t) => t.textContent),
            };
        };

        test('draws the negative bars down from 0, and the others up from it', () => {
            const { axisY, bars, numbers } = drawBars([-3, 2, 5]);
            expect(bars[0].top).toBeCloseTo(axisY);
            expect(bars[1].bottom).toBeCloseTo(axisY);
            expect(bars[2].bottom).toBeCloseTo(axisY);
            // The heights are in the same scale on both sides of 0.
            expect(bars[0].height / 3).toBeCloseTo(bars[1].height / 2);
            expect(bars[0].height / 3).toBeCloseTo(bars[2].height / 5);
            expect(numbers).toEqual(['5', '-3', '0']);
        });

        test('hangs all the bars from 0 at the top when every value is negative', () => {
            const { axisY, bars, numbers } = drawBars([-3, -6]);
            bars.forEach((bar) => expect(bar.top).toBeCloseTo(axisY));
            expect(bars[1].height).toBeCloseTo(bars[0].height * 2);
            expect(numbers).toEqual(['0', '-6']);
        });

        test('does not write the 0 over the least or greatest number', () => {
            expect(drawBars([-1, 100]).numbers).toEqual(['100', '-1']);
        });

        test('keeps 0 at the bottom when no value is negative', () => {
            const { axisY, bars, numbers } = drawBars([0, 5]);
            expect(bars[0].height).toBe(0);
            expect(bars[1].bottom).toBeCloseTo(axisY);
            expect(numbers).toEqual(['5', '0']);
        });
    });

    test('tells how many values are not numbers, and when there is nothing to draw', () => {
        renderChart({ ...HISTOGRAM, bins: [], count: 0, skipped: 2 });
        const chart = screen.getByTestId('smalruby-console-chart');
        expect(chart).toHaveTextContent('2 values that are not numbers are not counted.');
        expect(chart).toHaveTextContent('There are no numbers to draw.');
        expect(chart.querySelector('svg')).toBeNull();
    });
});

describe('SmalrubyConsole with charts', () => {
    test('adds a chart for each chart the program draws, and shows the chart rows', () => {
        const vm = new EventEmitter();
        vm.runtime = new EventEmitter();
        const onAddChart = jest.fn();
        render(
            <IntlProvider locale="en" messages={en}>
                <SmalrubyConsole
                    lines={[{ text: '', kind: 'chart', chart: HISTOGRAM }]}
                    onAddChart={onAddChart}
                    onAddLine={jest.fn()}
                    onClear={jest.fn()}
                    onClose={jest.fn()}
                    visible
                    vm={vm}
                />
            </IntlProvider>,
        );
        act(() => vm.runtime.emit(CHART_EVENT, HISTOGRAM));
        expect(onAddChart).toHaveBeenCalledWith(HISTOGRAM);
        expect(screen.getByTestId('smalruby-console-chart')).toBeInTheDocument();
    });
});
