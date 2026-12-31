import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { japaneseName } from '../../lib/dncl/dncl-runtime-warnings';
import styles from './smalruby-console.css';

// A chart row of the console (issue #3694, docs/extension-smalruby-console/README.md): the
// frequency distribution, the line chart or the bar chart of a list, drawn as one picture
// (an SVG) in a white box, as the mockup the issue agreed on. The data comes from the chart
// blocks of scratch-vm (`smalruby_console/chart-data.js`).

const WIDTH = 360;
const HEIGHT = 200;
// The least room on the left for the numbers of the axis (see leftFor), and the room below for the labels.
const LEFT = 32;
// The room between the numbers of the axis and the axis.
const NUMBER_GAP = 4;
// The width of a digit of the numbers (11px), a little wide as the font differs by the computer.
const DIGIT_WIDTH = 6.5;
const BOTTOM = 24;
const TOP = 10;
const RIGHT = 6;
const PLOT_HEIGHT = HEIGHT - BOTTOM - TOP;
// Up to this many labels under the bars (more would overlap): every n-th is written.
const MAX_LABELS = 16;
// The dots of a line chart are drawn only for this many values or fewer.
const MAX_DOTS = 60;
// The least height between two numbers of the axis: a nearer one would be written over the other.
const NUMBER_HEIGHT = 12;

const messages = defineMessages({
    histogram: {
        id: 'gui.smalrubyConsole.chart.histogram',
        defaultMessage:
            'Frequency distribution of {name} ({count, plural, one {{count} value} other {{count} values}}, class width {width})',
        description: 'Caption of a frequency distribution drawn in the console',
    },
    line: {
        id: 'gui.smalrubyConsole.chart.line',
        defaultMessage: 'Line chart of {name} ({count, plural, one {{count} value} other {{count} values}})',
        description: 'Caption of a line chart drawn in the console',
    },
    bar: {
        id: 'gui.smalrubyConsole.chart.bar',
        defaultMessage: 'Bar chart of {name} ({count, plural, one {{count} value} other {{count} values}})',
        description: 'Caption of a bar chart drawn in the console',
    },
    skipped: {
        id: 'gui.smalrubyConsole.chart.skipped',
        defaultMessage:
            '{count, plural, one {{count} value that is not a number is not counted.} other {{count} values that are not numbers are not counted.}}',
        description: 'Told under a chart of the console when some values of the list are not numbers',
    },
    thinned: {
        id: 'gui.smalrubyConsole.chart.thinned',
        defaultMessage: 'One in every {step} values is drawn (the list is long).',
        description: 'Told under a line or bar chart of the console when a long list is thinned out',
    },
    empty: {
        id: 'gui.smalrubyConsole.chart.empty',
        defaultMessage: 'There are no numbers to draw.',
        description: 'Shown in place of a chart of the console when the list has no numbers',
    },
});

/**
 * The name of a list as the program writes it: an array of the Japanese mode is the list
 * `_array_Kekka_` (`@_array_Kekka_` in the Ruby), written `Kekka` (as the runtime warnings write it).
 * @param {string} name - The name of the list.
 * @returns {string} The name to show.
 */
const chartListName = (name) => japaneseName(String(name));

/**
 * A number as a label: integers as they are, the others to at most 2 decimals.
 * @param {number} n - The number.
 * @returns {string} The label.
 */
const label = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/**
 * The room on the left that the numbers of the axis need: a long one would lose its first letters,
 * and `-12.34` without its sign reads as another number.
 * @param {...string} numbers - The numbers on the left.
 * @returns {number} The x of the vertical axis.
 */
const leftFor = (...numbers) =>
    Math.max(LEFT, Math.max(...numbers.map((number) => number.length)) * DIGIT_WIDTH + NUMBER_GAP);

/**
 * Where a value is drawn, from the top of the picture.
 * @param {number} value - The value.
 * @param {number} min - The value at the bottom.
 * @param {number} max - The value at the top.
 * @returns {number} The y of the value.
 */
const valueY = (value, min, max) => TOP + PLOT_HEIGHT - (PLOT_HEIGHT * (value - min)) / (max - min || 1);

/**
 * The axes and the least and greatest numbers on the left.
 * @param {object} props - The props.
 * @param {number} props.left - The x of the vertical axis.
 * @param {string} props.max - The label at the top.
 * @param {string} props.min - The label at the bottom.
 * @param {number} [props.zeroY] - Where 0 is, when the horizontal axis is drawn there and not at the bottom.
 * @returns {React.ReactElement} The axes.
 */
const Axes = ({ left, max, min, zeroY = TOP + PLOT_HEIGHT }) => {
    const maxY = TOP + 8;
    const minY = TOP + PLOT_HEIGHT;
    const zeroTextY = zeroY + 4;
    return (
        <g className={styles.chartAxis}>
            <line x1={left} x2={WIDTH} y1={zeroY} y2={zeroY} />
            <line x1={left} x2={left} y1={TOP} y2={TOP + PLOT_HEIGHT} />
            <text textAnchor="end" x={left - NUMBER_GAP} y={maxY}>
                {max}
            </text>
            <text textAnchor="end" x={left - NUMBER_GAP} y={minY}>
                {min}
            </text>
            {zeroTextY - maxY >= NUMBER_HEIGHT && minY - zeroTextY >= NUMBER_HEIGHT ? (
                <text textAnchor="end" x={left - NUMBER_GAP} y={zeroTextY}>
                    {'0'}
                </text>
            ) : null}
        </g>
    );
};

Axes.propTypes = {
    left: PropTypes.number.isRequired,
    max: PropTypes.string.isRequired,
    min: PropTypes.string.isRequired,
    zeroY: PropTypes.number,
};

/**
 * Bars from 0 (up, or down for a negative value), one for each value, with a label under some.
 * @param {object} props - The props.
 * @param {Array<{value: number, label: string}>} props.bars - The bars.
 * @param {number} props.left - The x of the vertical axis.
 * @param {number} props.max - The value at the top (0 or more).
 * @param {number} [props.min] - The value at the bottom (0 or less).
 * @returns {React.ReactElement} The bars.
 */
const Bars = ({ bars, left, max, min = 0 }) => {
    const width = (WIDTH - left - RIGHT) / Math.max(1, bars.length);
    const every = Math.ceil(bars.length / MAX_LABELS);
    return (
        <g>
            {bars.map((bar, i) => {
                const top = valueY(Math.max(0, bar.value), min, max);
                const bottom = valueY(Math.min(0, bar.value), min, max);
                const x = left + i * width;
                return (
                    // The bars are in the order of the data, which does not change.
                    <g key={i}>
                        <rect
                            className={styles.chartBar}
                            data-count={bar.value}
                            height={bottom - top}
                            width={Math.max(1, width - 2)}
                            x={x + 1}
                            y={top}
                        >
                            <title>{`${bar.label}: ${label(bar.value)}`}</title>
                        </rect>
                        {i % every === 0 ? (
                            <text
                                className={styles.chartLabel}
                                textAnchor="middle"
                                x={x + width / 2}
                                y={TOP + PLOT_HEIGHT + 14}
                            >
                                {bar.label}
                            </text>
                        ) : null}
                    </g>
                );
            })}
        </g>
    );
};

Bars.propTypes = {
    bars: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.number, label: PropTypes.string })).isRequired,
    left: PropTypes.number.isRequired,
    max: PropTypes.number.isRequired,
    min: PropTypes.number,
};

/**
 * The picture of a chart: the axes and the bars or the line.
 * @param {object} props - The props.
 * @param {object} props.chart - The chart.
 * @param {string} props.title - The words read out for the picture.
 * @returns {React.ReactElement} The SVG.
 */
const ChartPicture = ({ chart, title }) => {
    if (chart.type === 'histogram') {
        const max = Math.max(1, ...chart.bins.map((b) => b.count));
        const bars = chart.bins.map((b) => ({
            value: b.count,
            label: chart.binWidth === 1 && Number.isInteger(b.from) ? label(b.from) : `${label(b.from)}〜`,
        }));
        const left = leftFor(String(max));
        return (
            <svg aria-label={title} className={styles.chartPicture} role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
                <Axes left={left} max={String(max)} min="0" />
                <Bars bars={bars} left={left} max={max} />
            </svg>
        );
    }
    const values = chart.values;
    const step = chart.step || 1;
    if (chart.type === 'bar') {
        const max = Math.max(0, ...values);
        const min = Math.min(0, ...values);
        const bars = values.map((value, i) => ({ value, label: String(i * step + 1) }));
        const left = leftFor(label(max), label(min));
        return (
            <svg aria-label={title} className={styles.chartPicture} role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
                <Axes left={left} max={label(max)} min={label(min)} zeroY={valueY(0, min, max)} />
                <Bars bars={bars} left={left} max={max} min={min} />
            </svg>
        );
    }
    const max = Math.max(...values);
    const min = Math.min(0, ...values);
    const left = leftFor(label(max), label(min));
    const sx = (WIDTH - left - RIGHT) / Math.max(1, values.length - 1);
    const xOf = (i) => left + i * sx;
    const yOf = (v) => valueY(v, min, max);
    const points = values.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    return (
        <svg aria-label={title} className={styles.chartPicture} role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
            <Axes left={left} max={label(max)} min={label(min)} />
            <text className={styles.chartLabel} x={left} y={TOP + PLOT_HEIGHT + 14}>
                {'1'}
            </text>
            <text className={styles.chartLabel} textAnchor="end" x={WIDTH - RIGHT} y={TOP + PLOT_HEIGHT + 14}>
                {String(chart.count)}
            </text>
            <polyline className={styles.chartLine} points={points} />
            {values.length <= MAX_DOTS
                ? values.map((v, i) => (
                      // The dots are in the order of the data, which does not change.
                      <circle className={styles.chartDot} cx={xOf(i)} cy={yOf(v)} key={i} r={2.5} />
                  ))
                : null}
        </svg>
    );
};

ChartPicture.propTypes = {
    chart: PropTypes.object.isRequired,
    title: PropTypes.string.isRequired,
};

/**
 * A chart row of the console: the caption, the picture and what was not counted.
 * @param {object} props - The props.
 * @param {object} props.chart - The chart (`type`, `name` and the data of chart-data.js).
 * @returns {React.ReactElement} The row.
 */
const ConsoleChart = ({ chart }) => {
    const intl = useIntl();
    const name = chartListName(chart.name);
    const type = messages[chart.type] ? chart.type : 'line';
    const caption = intl.formatMessage(messages[type], {
        name,
        count: String(chart.count),
        width: label(chart.binWidth || 1),
    });
    const empty = type === 'histogram' ? chart.bins.length === 0 : (chart.values || []).length === 0;
    return (
        <div className={styles.chartRow} data-chart={type} data-kind="chart" data-testid="smalruby-console-chart">
            <div className={styles.chartCaption}>{caption}</div>
            {empty ? (
                <div className={styles.chartNote}>{intl.formatMessage(messages.empty)}</div>
            ) : (
                <ChartPicture chart={{ ...chart, type }} title={caption} />
            )}
            {chart.skipped > 0 ? (
                <div className={styles.chartNote}>
                    {intl.formatMessage(messages.skipped, { count: String(chart.skipped) })}
                </div>
            ) : null}
            {chart.step > 1 ? (
                <div className={styles.chartNote}>
                    {intl.formatMessage(messages.thinned, { step: String(chart.step) })}
                </div>
            ) : null}
        </div>
    );
};

ConsoleChart.propTypes = {
    chart: PropTypes.shape({
        binWidth: PropTypes.number,
        bins: PropTypes.arrayOf(PropTypes.shape({ count: PropTypes.number, from: PropTypes.number })),
        count: PropTypes.number,
        name: PropTypes.string,
        skipped: PropTypes.number,
        step: PropTypes.number,
        type: PropTypes.string,
        values: PropTypes.arrayOf(PropTypes.number),
    }).isRequired,
};

// A chart row never changes once drawn, so it is not drawn again for each line the console adds.
const MemoConsoleChart = React.memo(ConsoleChart);

export { MemoConsoleChart as ConsoleChart, chartListName };
