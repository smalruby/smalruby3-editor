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
