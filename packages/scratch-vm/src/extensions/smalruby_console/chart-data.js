// The data of the charts the console draws (docs/extension-smalruby-console/README.md):
// what the chart blocks emit with CHART_EVENT. The GUI draws them as rows of the console,
// so the data is plain numbers only.

/** The most classes of a frequency distribution: a wider class is used for more. */
const MAX_BINS = 100;

/** The most points of a line or bar chart: a longer list is thinned out. */
const MAX_POINTS = 1000;

// The full-width digits, signs and point the IME types (as the input of the console reads them).
const FULL_WIDTH_NUMBER_CHARS = /[０-９＋－．]/g;

/**
 * A value of a list as a number, or null when it is not one. A list keeps what was added as
 * it was (numbers and strings), so `"3"` is 3. An empty or blank string is not a number (Scratch
 * would read it as 0, but it is a value nobody entered).
 * @param {*} value - The value.
 * @returns {?number} The number.
 */
const toNumber = (value) => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const text = value.replace(FULL_WIDTH_NUMBER_CHARS, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
    if (text === '') return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
};

/**
 * The numbers of a list, and how many values are not numbers (they are not counted).
 * @param {Array} values - The values of the list.
 * @returns {{numbers: Array<number>, skipped: number}} The numbers.
 */
const toNumbers = (values) => {
    const numbers = [];
    let skipped = 0;
    (values || []).forEach((value) => {
        const n = toNumber(value);
        if (n === null) skipped++;
        else numbers.push(n);
    });
    return { numbers, skipped };
};

/**
 * The width of a class: a positive number, 1 otherwise.
 * @param {*} width - The width the block was given.
 * @returns {number} The width.
 */
const toBinWidth = (width) => {
    const n = toNumber(typeof width === 'number' ? width : String(width));
    return n !== null && n > 0 ? n : 1;
};

/**
 * A number with the error of floating point taken away (`0.7 / 0.1` is 6.999999999999999):
 * rounded to 12 significant digits, which is far more than a class or its label needs.
 * @param {number} n - The number.
 * @returns {number} The number.
 */
const round = (n) => Number(n.toPrecision(12));

/**
 * The class a number is in, as the index of its class from 0 (the multiple of the width).
 * @param {number} n - The number.
 * @param {number} width - The width of a class.
 * @returns {number} The class.
 */
const classOf = (n, width) => Math.floor(round(n / width));

/**
 * The least and the greatest of numbers. A loop, as a list can have 200000 items, which are too
 * many arguments for `Math.min(...numbers)`.
 * @param {Array<number>} numbers - The numbers (one or more).
 * @returns {{min: number, max: number}} The least and the greatest.
 */
const minMax = (numbers) => {
    let min = numbers[0];
    let max = numbers[0];
    numbers.forEach((n) => {
        if (n < min) min = n;
        if (n > max) max = n;
    });
    return { min, max };
};

/**
 * The frequency distribution of a list: the classes `[from, to)` from a multiple of the width
 * below the least number to the greatest, and how many numbers are in each. With the width 1
 * and integers (the dice), each class is one value. When there would be more than MAX_BINS
 * classes, the width is made a whole multiple wide enough.
 * @param {Array} values - The values of the list.
 * @param {*} width - The width of a class.
 * @returns {{bins: Array<{from: number, to: number, count: number}>, binWidth: number,
 *     count: number, skipped: number}} The distribution.
 */
const histogramData = (values, width) => {
    const { numbers, skipped } = toNumbers(values);
    let binWidth = toBinWidth(width);
    if (numbers.length === 0) return { bins: [], binWidth, count: 0, skipped };
    const { min, max } = minMax(numbers);
    const span = (w) => classOf(max, w) - classOf(min, w) + 1;
    // A width far smaller than the numbers has classes past what a number can count.
    if (!Number.isFinite(span(binWidth))) binWidth = 1;
    if (span(binWidth) > MAX_BINS) binWidth *= Math.ceil(span(binWidth) / MAX_BINS);
    while (span(binWidth) > MAX_BINS) binWidth *= 2;
    if (!Number.isFinite(binWidth) || !Number.isFinite(span(binWidth))) {
        return { bins: [], binWidth: toBinWidth(width), count: numbers.length, skipped };
    }
    const first = classOf(min, binWidth);
    const bins = Array.from({ length: span(binWidth) }, (_, i) => ({
        from: round((first + i) * binWidth),
        to: round((first + i + 1) * binWidth),
        count: 0,
    }));
    numbers.forEach((n) => {
        bins[classOf(n, binWidth) - first].count++;
    });
    return { bins, binWidth, count: numbers.length, skipped };
};

/**
 * The numbers of a list in its order, for a line or bar chart. A list longer than MAX_POINTS
 * is thinned out: every `step`-th number is kept.
 * @param {Array} values - The values of the list.
 * @returns {{values: Array<number>, count: number, skipped: number, step: number}} The series.
 */
const seriesData = (values) => {
    const { numbers, skipped } = toNumbers(values);
    const step = Math.max(1, Math.ceil(numbers.length / MAX_POINTS));
    const kept = step === 1 ? numbers : numbers.filter((_, i) => i % step === 0);
    return { values: kept, count: numbers.length, skipped, step };
};

module.exports = { MAX_BINS, MAX_POINTS, histogramData, seriesData, toNumbers };
