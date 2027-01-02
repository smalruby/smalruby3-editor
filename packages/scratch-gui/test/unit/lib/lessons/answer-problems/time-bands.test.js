// 時間の帯の図の計算（どの行に帯を描くか・場所・目盛り）。
import { bandsOf } from '../../../../../src/lib/lessons/answer-problems/time-bands';

// 列の順は、名前・来た・始まり・終わり。0 は生徒が書く欄
const PANEL = {
    kind: 'timeBands',
    name: 0,
    nameSuffix: ' 人め',
    mark: 1,
    markWord: '来た',
    from: 2,
    to: 3,
    unit: ' 分',
};
const ROWS = [
    [1, 0, 0, 10],
    [2, 3, 10, 15],
    [3, 4, 15, 23],
    [4, 25, 25, 31],
];
/** 初めの行のほかは、始まりと終わりを生徒が書く表。 */
const modelOf = (rows = ROWS, asked = [2, 3]) => ({
    table: { rows },
    fields: rows.flatMap((cells, row) =>
        row === 0 ? [] : asked.map((col) => ({ key: `${row}-${col}`, row, col, expected: cells[col] })),
    ),
});
const draw = (values, model = modelOf(), panel = PANEL) => bandsOf(panel, model, values);
const bandAt = (row, values, ...more) => draw(values, ...more).rows[row].band;

test('nothing written: only the row which is filled in from the start has a band', () => {
    const { rows } = draw({});
    expect(rows.map(({ name }) => name)).toEqual(['1 人め', '2 人め', '3 人め', '4 人め']);
    expect(rows.map(({ band }) => band && band.label)).toEqual(['0〜10', null, null, null]);
});

test('what is written has its band at its place, and the wait before it', () => {
    const band = bandAt(1, { '1-2': '10', '1-3': '15' });
    // 目盛りの右端は 40
    expect(band).toMatchObject({ mark: '3', from: '10', to: '15', left: 25, width: 12.5 });
    expect(band.wait).toEqual({ left: 7.5, width: 17.5 });
});

test('no wait when it starts at once, and when the start is written before the one who comes', () => {
    expect(bandAt(3, { '3-2': '25', '3-3': '31' }).wait).toBeNull();
    expect(bandAt(3, { '3-2': '20', '3-3': '31' })).toMatchObject({ label: '20〜31', wait: null });
});

test('the numbers are read like the answers are', () => {
    expect(bandAt(1, { '1-2': '１０', '1-3': '15分' }).label).toBe('10〜15');
});

test.each([
    ['only the start is written', { '1-2': '10' }],
    ['only the end is written', { '1-3': '15' }],
    ['a space is written', { '1-2': '10', '1-3': ' ' }],
    ['it is not a number', { '1-2': '10', '1-3': 'あ' }],
    ['the end is before the start', { '1-2': '15', '1-3': '10' }],
])('no band when %s', (_, values) => {
    expect(bandAt(1, values)).toBeNull();
});

test.each([
    ['the end is over the scale', '30', '500'],
    ['both are over the scale', '100', '115'],
    ['the start is below 0', '-5', '4'],
    ['both are below 0', '-9', '-5'],
    ['it is a very big number', '1', '99999999999999999999999'],
    ['it takes no time at the right end', '40', '40'],
])('stays in the figure when %s', (_, from, to) => {
    const { left, width, wait, label } = bandAt(1, { '1-2': from, '1-3': to });
    [{ left, width }, ...(wait ? [wait] : [])].forEach((part) => {
        expect(part.left).toBeGreaterThanOrEqual(0);
        expect(part.width).toBeGreaterThan(0);
        expect(part.left + part.width).toBeLessThanOrEqual(100);
    });
    expect(label).toContain('〜');
});

test('the times are beside a band which is too narrow for them, on the side with room', () => {
    expect(bandAt(1, { '1-2': '10', '1-3': '18' }).beside).toBeNull();
    expect(bandAt(1, { '1-2': '10', '1-3': '11' }).beside).toEqual({ left: expect.closeTo(27.5) });
    expect(bandAt(1, { '1-2': '100', '1-3': '115' }).beside).toEqual({ right: expect.any(Number) });
});

describe('the scale', () => {
    const endOf = (last) => draw({}, modelOf([[1, 0, 0, last]])).ticks.map(({ value }) => value);

    test('does not change with what is written', () => {
        expect(draw({ '1-2': '10', '1-3': '500' }).ticks).toEqual(draw({}).ticks);
        expect(draw({}).ticks.map(({ value }) => value)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40]);
    });

    // 右端が正しい値そのものだと、答えが図から分かる
    test.each([
        [3, 10],
        [10, 20],
        [31, 40],
        [40, 60],
        [95, 120],
        [1234, 1600],
    ])('for the last end %i it goes to %i, a round number over it', (last, end) => {
        const ticks = endOf(last);
        expect(ticks[ticks.length - 1]).toBe(end);
        expect(ticks.length).toBeLessThanOrEqual(9);
    });
});

test('the right values are not in what is drawn before they are written', () => {
    const drawn = JSON.stringify(draw({ '1-2': '7' }).rows.slice(1));
    ['10', '15', '23', '31'].forEach((value) => expect(drawn).not.toContain(value));
});

test('other data: the columns in another order, names in words, and many rows', () => {
    const rows = Array.from({ length: 12 }, (_, i) => [i * 5 + 5, `客${i}`, i * 5, i * 4]);
    const panel = { ...PANEL, to: 0, name: 1, nameSuffix: '', from: 2, mark: 3 };
    const { rows: drawn, ticks } = draw({ '3-2': '15', '3-0': '20' }, modelOf(rows, [0, 2]), panel);
    expect(drawn).toHaveLength(12);
    expect(drawn[3]).toMatchObject({ name: '客3', band: { label: '15〜20', mark: '12' } });
    expect(ticks[ticks.length - 1].value).toBe(80);
});

test('a table which is shown filled in has all its bands, also with the values of other fields', () => {
    const model = { filledTable: { rows: ROWS }, fields: [{ key: 'ア', expected: 'Kita[i]' }] };
    const { rows } = draw({ ア: 'hajime' }, model);
    expect(rows.map(({ band }) => band.label)).toEqual(['0〜10', '10〜15', '15〜23', '25〜31']);
});
