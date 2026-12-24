// === Smalruby: This file is Smalruby-specific (prediction of the trace table of the Japanese mode) ===
//
// 予想する → 実行する → 照らし合わせる → 直す (docs/dncl/design.md, "予想 → 実行 → 照らし合わせ → 直す"):
// the learner fills a table before the program runs, and it is compared with the trace table of
// the run (`dnclTraceTable`).
//
// The program has not run when the learner predicts, so the columns are read from the words of the
// program: the loop variables, then the variables in the order they are first set, the conditions
// of the `もし` in a loop, and what is shown. The rows are the start row, one row each time the
// loop goes round (as many as a loop with numbers goes round, else 3 the learner can add to) and
// the end row; without a loop, a row for each line the learner thinks changes a value.

const NUMBER = /^-?\d+(\.\d+)?$/;
const MAX_INITIAL_ROUNDS = 20;
const INITIAL_ROWS = 3;

/**
 * A line of the program without its rules (`｜`, `⎿`) and the spaces before it.
 * @param {string} text - The line.
 * @returns {string} The words of the line.
 */
const wordsOf = (text) => String(text || '').replace(/^[\s\u3000｜|│⎿└]*/, '');

const LOOP_FOR = /^(\S+?)\s*を\s*(\S+?)\s*から\s*(\S+?)\s*まで\s*(\S+?)\s*ずつ\s*(増やし|減らし)/;
// Any loop: `… 繰り返す:`, a loop on a condition without 繰り返す (`x < 3 の間:`) and the DNCL-like
// `x < 3 の間` (its closing `を繰り返す` is read too, after the loop has been found by its first line).
const LOOP_ANY = /(?:繰り返す|の間)\s*[:：、，,]?\s*$/;
const ASSIGN = /^([A-Za-z_぀-ヿ一-鿿][\w぀-ヿ一-鿿]*)\s*(\[[^\]]*\])?\s*(?:=(?!=)|←|＝)/;
const CONDITION = /もし\s*(.+?)\s*ならば/;

const numberOf = (text) => (NUMBER.test(text) ? Number(text) : null);

/**
 * The shape of the table to predict, read from the program before it runs.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @param {object} [options] - The options.
 * @param {string} [options.fill] - What the learner fills: `all` (the whole table, the default) or
 *     `output` (only what is shown, as the "predict before you run" questions of the junior high school).
 * @returns {{mode: string, fill: string, columns: Array<object>, loop: ?object}} `mode` is `iteration`
 *     or `line` as in `dnclTraceTable`. A column is `{key, kind, name}`. `loop` is the first counting
 *     loop `{name, start, end, step}` (the numbers are null when they are not written as numbers).
 */
const predictionShape = (lines, { fill = 'all' } = {}) => {
    const words = (lines || []).map(wordsOf);
    let loop = null;
    let firstLoop = -1;
    const loopVariables = [];
    const variables = [];
    const conditions = [];
    const addTo = (list, name) => {
        if (name && !list.includes(name)) list.push(name);
    };
    words.forEach((text, index) => {
        const counting = LOOP_FOR.exec(text);
        if (counting || LOOP_ANY.test(text)) {
            if (firstLoop < 0) firstLoop = index;
            if (counting) {
                addTo(loopVariables, counting[1]);
                if (!loop) {
                    const step = numberOf(counting[4]);
                    loop = {
                        name: counting[1],
                        start: numberOf(counting[2]),
                        end: numberOf(counting[3]),
                        step: step === null ? null : counting[5] === '減らし' ? -step : step,
                    };
                }
            }
            return;
        }
        const condition = CONDITION.exec(text);
        if (condition) {
            if (firstLoop >= 0 && index > firstLoop) addTo(conditions, condition[1]);
            return;
        }
        const assign = ASSIGN.exec(text);
        if (assign) addTo(variables, assign[1]);
    });
    const mode = firstLoop >= 0 ? 'iteration' : 'line';
    const label = { key: 'label', kind: 'label', name: null };
    const output = { key: 'output', kind: 'output', name: null };
    if (fill === 'output') return { mode, fill, columns: [label, output], loop };
    const names = [...loopVariables, ...variables.filter((name) => !loopVariables.includes(name))];
    return {
        mode,
        fill,
        loop,
        columns: [
            label,
            ...names.map((name) => ({ key: `var:${name}`, kind: 'variable', name })),
            ...(mode === 'iteration' ? conditions : []).map((name) => ({
                key: `cond:${name}`,
                kind: 'condition',
                name,
            })),
            output,
        ],
    };
};

/**
 * How many times a loop with numbers goes round.
 * @param {?object} loop - The loop of the shape.
 * @returns {?number} The times, or null when it is not known.
 */
const roundsOf = (loop) => {
    if (!loop || loop.start === null || loop.end === null || !loop.step) return null;
    const rounds = Math.floor((loop.end - loop.start) / loop.step) + 1;
    return rounds >= 0 && rounds <= MAX_INITIAL_ROUNDS ? rounds : null;
};

/**
 * The empty rows of the table to predict.
 * @param {object} shape - The shape (`predictionShape`).
 * @returns {Array<object>} The rows `{label: {kind, text}, cells}` (`cells[key]` is what the learner wrote).
 */
const initialPredictionRows = (shape) => {
    if (shape.mode !== 'iteration') {
        return Array.from({ length: INITIAL_ROWS }, () => ({ label: { kind: 'line', text: '' }, cells: {} }));
    }
    const rounds = roundsOf(shape.loop);
    return [
        { label: { kind: 'start', text: null }, cells: {} },
        ...Array.from({ length: rounds === null ? INITIAL_ROWS : rounds }, (_, i) => ({
            label: { kind: 'iteration', text: String(i + 1) },
            cells: {},
        })),
        { label: { kind: 'end', text: null }, cells: {} },
    ];
};

/**
 * One more row: a time round before the end row, or a line at the bottom.
 * @param {object} shape - The shape.
 * @param {Array<object>} rows - The rows.
 * @returns {Array<object>} The new rows.
 */
const addPredictionRow = (shape, rows) => {
    if (shape.mode !== 'iteration') return [...rows, { label: { kind: 'line', text: '' }, cells: {} }];
    const rounds = rows.filter((row) => row.label.kind === 'iteration').length;
    const at = rows.findIndex((row) => row.label.kind === 'end');
    const next = { label: { kind: 'iteration', text: String(rounds + 1) }, cells: {} };
    return at < 0 ? [...rows, next] : [...rows.slice(0, at), next, ...rows.slice(at)];
};

/**
 * One row less: the last time round, or the last line.
 * @param {object} shape - The shape.
 * @param {Array<object>} rows - The rows.
 * @returns {Array<object>} The new rows.
 */
const removePredictionRow = (shape, rows) => {
    const kind = shape.mode === 'iteration' ? 'iteration' : 'line';
    const indexes = rows.map((row, index) => (row.label.kind === kind ? index : -1)).filter((index) => index >= 0);
    if (indexes.length <= 1) return rows;
    const last = indexes[indexes.length - 1];
    return rows.filter((_, index) => index !== last);
};

/**
 * A value written already in the table to predict (in gray): the loop variable of a time round,
 * when the loop is written with numbers.
 * @param {object} shape - The shape.
 * @param {object} row - The row.
 * @param {object} column - The column.
 * @returns {?string} The value, or null when the learner fills it.
 */
const givenValue = (shape, row, column) => {
    const loop = shape.loop;
    if (!loop || column.kind !== 'variable' || column.name !== loop.name) return null;
    if (row.label.kind !== 'iteration' || !NUMBER.test(row.label.text)) return null;
    if (loop.start === null || loop.step === null) return null;
    return String(loop.start + (Number(row.label.text) - 1) * loop.step);
};

/**
 * What the learner wrote, read so that full-width letters, spaces and the kinds of commas are the same.
 * @param {string} text - The text.
 * @returns {string} The text to compare.
 */
const normalizePredicted = (text) =>
    String(text || '')
        .normalize('NFKC')
        .replace(/[、]/g, ',')
        .replace(/\s+/g, '');

// When nothing changes after the loop, the run makes no end row: the values at the end are the
// ones of its last row, nothing changed in it and nothing is shown.
const endRowOf = (table) => {
    const last = table.rows[table.rows.length - 1];
    if (!last) return null;
    const cells = {};
    for (const column of table.columns) {
        const cell = last.cells[column.key];
        cells[column.key] = {
            text: column.kind === 'variable' && cell ? cell.text : '',
            changed: false,
        };
    }
    return { label: { kind: 'end', text: null }, line: null, cells };
};

const actualRowOf = (shape, table, row, index) => {
    if (!table) return null;
    if (shape.mode !== 'iteration' || table.mode !== 'iteration') return table.rows[index] || null;
    const found = table.rows.find(
        (actual) => actual.label.kind === row.label.kind && (actual.label.text || null) === (row.label.text || null),
    );
    if (found) return found;
    return row.label.kind === 'end' ? endRowOf(table) : null;
};

/**
 * The prediction compared with the trace table of the run.
 * @param {object} shape - The shape.
 * @param {Array<object>} rows - The rows the learner filled.
 * @param {?object} table - The trace table of the run (`dnclTraceTable`).
 * @returns {{cells: Array<object>, ok: number, ng: number}} `cells[row][key]` is `{status, actual,
 *     line, from}`: `status` is `ok`, `ng` or `given`; `actual` the value of the run; `line` the Japanese
 *     line that decided it and `from` its value before the row, when the run changed it in that row.
 */
const comparePrediction = (shape, rows, table) => {
    const actualKeys = new Map();
    for (const column of (table && table.columns) || []) actualKeys.set(`${column.kind}:${column.name}`, column.key);
    let ok = 0;
    let ng = 0;
    const cells = rows.map((row, index) => {
        const actualRow = actualRowOf(shape, table, row, index);
        const result = {};
        for (const column of shape.columns) {
            if (column.kind === 'label') continue;
            const given = givenValue(shape, row, column);
            if (given !== null) {
                result[column.key] = { status: 'given', actual: given, line: null, from: null };
                continue;
            }
            const key = column.kind === 'output' ? 'output' : actualKeys.get(`${column.kind}:${column.name}`);
            const cell = actualRow && key ? actualRow.cells[key] : null;
            const actual = cell ? cell.text : '';
            const same = normalizePredicted(row.cells[column.key]) === normalizePredicted(actual);
            if (same) ok++;
            else ng++;
            result[column.key] = {
                status: same ? 'ok' : 'ng',
                actual,
                line: (cell && cell.line) || (actualRow && actualRow.line) || null,
                from: cell && cell.changed && typeof cell.from === 'string' ? cell.from : null,
            };
        }
        return result;
    });
    return { cells, ok, ng };
};

/**
 * The step after a run told its trace table. With a prediction, a run made in ② 実行する goes on
 * to ③ 照らし合わせる. Without one, a run made in ① 予想する goes on to ② 実行する, where the
 * trace table of the run is shown (the learner who only runs the program sees its table, as before
 * the steps were added). A run that goes on is not compared yet: its table is not finished.
 * @param {string} phase - The step now (`predict`, `run`, `compare` or `fix`).
 * @param {boolean} hasPrediction - Whether a table to predict was made.
 * @param {boolean} [goesOn] - Whether the run goes on (it runs, or waits for an input or after a line).
 * @returns {string} The step after the run.
 */
const phaseAfterRun = (phase, hasPrediction, goesOn = false) => {
    if (hasPrediction) return phase === 'run' && !goesOn ? 'compare' : phase;
    return phase === 'predict' ? 'run' : phase;
};

export {
    addPredictionRow,
    comparePrediction,
    givenValue,
    initialPredictionRows,
    normalizePredicted,
    phaseAfterRun,
    predictionShape,
    removePredictionRow,
};
