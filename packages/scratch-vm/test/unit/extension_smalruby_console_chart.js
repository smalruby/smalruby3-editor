const test = require('tap').test;

const Runtime = require('../../src/engine/runtime');
const Variable = require('../../src/engine/variable');
const SmalrubyConsoleBlocks = require('../../src/extensions/smalruby_console/index.js');
const {
    MAX_BINS,
    MAX_POINTS,
    histogramData,
    seriesData,
    toNumbers,
} = require('../../src/extensions/smalruby_console/chart-data.js');

const makeRuntime = () => {
    const runtime = new Runtime();
    const blocks = new SmalrubyConsoleBlocks(runtime);
    return { runtime, blocks };
};

// A target with one list, as `lookupVariableByNameAndType` of a sprite finds it.
const makeTarget = (name, value) => ({
    lookupVariableByNameAndType: (n, type) => (n === name && type === Variable.LIST_TYPE ? { name, value } : null),
});

test('toNumbers takes the numbers and counts the other values', (t) => {
    t.same(toNumbers([1, '2', ' 3.5 ', '', 'a', null, '４', Infinity]), { numbers: [1, 2, 3.5, 4], skipped: 4 });
    t.same(toNumbers([]), { numbers: [], skipped: 0 });
    t.end();
});

test('histogramData counts each value with the class width 1 (the dice)', (t) => {
    const data = histogramData([2, 3, 3, 7, 7, 7], 1);
    t.equal(data.binWidth, 1);
    t.equal(data.count, 6);
    t.equal(data.skipped, 0);
    t.same(
        data.bins.map((b) => [b.from, b.to, b.count]),
        [
            [2, 3, 1],
            [3, 4, 2],
            [4, 5, 0],
            [5, 6, 0],
            [6, 7, 0],
            [7, 8, 3],
        ],
    );
    t.end();
});

test('histogramData starts the classes at a multiple of the width', (t) => {
    const data = histogramData([3, 4, 9, 10, 'x'], 5);
    t.same(
        data.bins.map((b) => [b.from, b.to, b.count]),
        [
            [0, 5, 2],
            [5, 10, 1],
            [10, 15, 1],
        ],
    );
    t.equal(data.skipped, 1);
    t.end();
});

test('histogramData uses the width 1 for a width that is not a positive number', (t) => {
    t.equal(histogramData([1, 2], 0).binWidth, 1);
    t.equal(histogramData([1, 2], -3).binWidth, 1);
    t.equal(histogramData([1, 2], 'abc').binWidth, 1);
    t.equal(histogramData([1, 2], '2').binWidth, 2);
    t.end();
});

test('histogramData widens the classes when there would be too many', (t) => {
    const data = histogramData([0, 100000], 1);
    t.ok(data.bins.length <= MAX_BINS);
    t.ok(data.binWidth > 1);
    t.equal(
        data.bins.reduce((sum, b) => sum + b.count, 0),
        2,
    );
    t.end();
});

test('histogramData puts a value of a decimal width in its own class', (t) => {
    // 0.7 / 0.1 is 6.999999999999999 in floating point: 0.7 is still in [0.7, 0.8).
    const data = histogramData([0.1, 0.3, 0.7, 0.7], 0.1);
    t.same(
        data.bins.map((b) => [b.from, b.to, b.count]),
        [
            [0.1, 0.2, 1],
            [0.2, 0.3, 0],
            [0.3, 0.4, 1],
            [0.4, 0.5, 0],
            [0.5, 0.6, 0],
            [0.6, 0.7, 0],
            [0.7, 0.8, 2],
        ],
    );
    t.end();
});

test('histogramData counts a list of the most items a list can have', (t) => {
    // 200000 is the most items of a list (LIST_ITEM_LIMIT): too many arguments for Math.min(...).
    const values = Array.from({ length: 200000 }, (_, i) => (i % 6) + 1);
    const data = histogramData(values, 1);
    t.equal(data.count, 200000);
    t.same(
        data.bins.map((b) => b.count),
        [33334, 33334, 33333, 33333, 33333, 33333],
    );
    t.end();
});

test('histogramData does not throw for a width far smaller than the values', (t) => {
    const data = histogramData([1e300, 2e300], 1e-10);
    t.ok(data.bins.length <= MAX_BINS);
    t.equal(
        data.bins.reduce((sum, b) => sum + b.count, 0),
        2,
    );
    t.end();
});

test('seriesData takes a list of the most items a list can have', (t) => {
    const data = seriesData(Array.from({ length: 200000 }, (_, i) => i));
    t.equal(data.count, 200000);
    t.ok(data.values.length <= MAX_POINTS);
    t.end();
});

test('histogramData has no classes when there are no numbers', (t) => {
    const data = histogramData(['a', ''], 1);
    t.same(data.bins, []);
    t.equal(data.count, 0);
    t.equal(data.skipped, 2);
    t.end();
});

test('seriesData keeps the numbers in the order of the list', (t) => {
    t.same(seriesData([3, '1', 'x', 2]), { values: [3, 1, 2], count: 3, skipped: 1, step: 1 });
    t.end();
});

test('seriesData thins out a long list', (t) => {
    const values = Array.from({ length: MAX_POINTS * 3 }, (_, i) => i);
    const data = seriesData(values);
    t.ok(data.values.length <= MAX_POINTS);
    t.equal(data.step, 3);
    t.equal(data.count, MAX_POINTS * 3);
    t.end();
});

test('getInfo has the chart blocks with the list menu and the chart menu', (t) => {
    const { blocks, runtime } = makeRuntime();
    runtime.getEditingTarget = () => ({
        getAllVariableNamesInScopeByType: (type) => (type === Variable.LIST_TYPE ? ['kekka'] : []),
    });
    const info = blocks.getInfo();
    const histogram = info.blocks.find((b) => b.opcode === 'histogram');
    const chart = info.blocks.find((b) => b.opcode === 'chart');
    t.equal(histogram.blockType, 'command');
    t.equal(histogram.arguments.LIST_NAME.menu, 'listNames');
    t.equal(histogram.arguments.WIDTH.type, 'number');
    t.equal(histogram.arguments.WIDTH.defaultValue, 1);
    t.equal(chart.blockType, 'command');
    t.equal(chart.arguments.LIST_NAME.menu, 'listNames');
    t.equal(chart.arguments.CHART.menu, 'chartTypes');
    t.equal(chart.arguments.CHART.defaultValue, 'line');
    t.same(
        info.menus.chartTypes.items.map((item) => item.value),
        ['line', 'bar'],
    );
    t.equal(info.menus.listNames.acceptReporters, false);
    t.same(blocks.getListNamesMenuItems(), ['kekka']);
    t.end();
});

test('the list menu has a blank item when there is no list', (t) => {
    const { blocks, runtime } = makeRuntime();
    runtime.getEditingTarget = () => ({ getAllVariableNamesInScopeByType: () => [] });
    t.same(blocks.getListNamesMenuItems(), [' ']);
    runtime.getEditingTarget = () => null;
    t.same(blocks.getListNamesMenuItems(), [' ']);
    t.end();
});

test('histogram emits the chart of the list', (t) => {
    const { runtime, blocks } = makeRuntime();
    const charts = [];
    runtime.on(SmalrubyConsoleBlocks.CHART_EVENT, (chart) => charts.push(chart));
    blocks.histogram({ LIST_NAME: 'kekka', WIDTH: 1 }, { target: makeTarget('kekka', [2, 2, 3]) });
    t.equal(charts.length, 1);
    t.equal(charts[0].type, 'histogram');
    t.equal(charts[0].name, 'kekka');
    t.same(
        charts[0].bins.map((b) => b.count),
        [2, 1],
    );
    t.end();
});

test('chart emits the line and the bar chart of the list', (t) => {
    const { runtime, blocks } = makeRuntime();
    const charts = [];
    runtime.on(SmalrubyConsoleBlocks.CHART_EVENT, (chart) => charts.push(chart));
    const util = { target: makeTarget('kekka', [5, 1, 4]) };
    blocks.chart({ LIST_NAME: 'kekka', CHART: 'line' }, util);
    blocks.chart({ LIST_NAME: 'kekka', CHART: 'bar' }, util);
    blocks.chart({ LIST_NAME: 'kekka', CHART: 'pie' }, util);
    t.same(
        charts.map((c) => [c.type, c.values]),
        [
            ['line', [5, 1, 4]],
            ['bar', [5, 1, 4]],
            ['line', [5, 1, 4]],
        ],
    );
    t.end();
});

test('a list that is not there draws an empty chart', (t) => {
    const { runtime, blocks } = makeRuntime();
    const charts = [];
    runtime.on(SmalrubyConsoleBlocks.CHART_EVENT, (chart) => charts.push(chart));
    blocks.histogram({ LIST_NAME: 'nai', WIDTH: 1 }, { target: makeTarget('kekka', [1]) });
    blocks.chart({ LIST_NAME: ' ', CHART: 'line' }, {});
    t.same(charts[0].bins, []);
    t.same(charts[1].values, []);
    t.end();
});
