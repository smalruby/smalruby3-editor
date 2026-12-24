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
// the end row; without a loop, a row for each line the learner thinks changes a value. Nested loops
// with numbers have the rows of the trace table (`1-1`, `1-2`, ...); the others start with 3 rows
// that stand for the times round of the run in their order.
import { parse } from '@smalruby/ja-notation';

const NUMBER = /^-?\d+(\.\d+)?$/;
const MAX_INITIAL_ROUNDS = 20;
const INITIAL_ROWS = 3;
// Nested loops: the most rows worked out before the run (the trace table has as many at most), and
// the most times round looked at for them (an inner loop that never goes round makes no row).
const MAX_NESTED_ROWS = 500;
const MAX_NESTED_ROUNDS = 10000;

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
 * How many times a loop goes round.
 * @param {{start: number, end: number, step: number}} loop - The loop, with numbers.
 * @returns {number} The times (0 when the start has passed the end already).
 */
const timesRound = ({ start, end, step }) => Math.max(0, Math.floor((end - start) / step) + 1);

const LOOP_TYPES = new Set(['For', 'While']);

// The bodies in a statement of the JaAST.
const bodiesOf = (s) => [s.body, ...(s.branches || []).map((branch) => branch.body), s.elseBody].filter(Boolean);

const findStatement = (body, matches) => {
    for (const s of body) {
        if (matches(s)) return s;
        for (const inner of bodiesOf(s)) {
            const found = findStatement(inner, matches);
            if (found) return found;
        }
    }
    return null;
};

const isLoop = (s) => LOOP_TYPES.has(s.type);
const hasLoop = (body) => findStatement(body, isLoop) !== null;

const numberOfNode = (node) => {
    if (node.type === 'Number') return numberOf(String(node.value));
    if (node.type === 'Unary' && node.operator === '-') {
        const value = numberOfNode(node.operand);
        return value === null ? null : -value;
    }
    return null;
};

/**
 * A nested loop whose times round are known before the run.
 * @param {object} s - The loop of the JaAST.
 * @param {Array<string>} names - The loop variables around it.
 * @returns {?object} `{name, start, end, step, body}` (`body`: the loops in it, and `null` for the
 *     lines before, between and after them), or null when the times are not known: a loop on a
 *     condition, not written with numbers, in a `もし`, or left by `返す`.
 */
const knownLoop = (s, names = []) => {
    if (s.type !== 'For' || names.includes(s.variable.name)) return null;
    const step = numberOfNode(s.step);
    const loop = {
        name: s.variable.name,
        start: numberOfNode(s.from),
        end: numberOfNode(s.to),
        step: step === null || s.direction === 'up' ? step : -step,
        body: [],
    };
    if (loop.start === null || loop.end === null || !loop.step) return null;
    for (const inner of s.body) {
        if (inner.type === 'Comment') continue;
        if (isLoop(inner)) {
            const known = knownLoop(inner, [...names, loop.name]);
            if (!known) return null;
            loop.body.push(known);
            continue;
        }
        if (inner.type === 'Return' || bodiesOf(inner).some(hasLoop)) return null;
        if (bodiesOf(inner).some((body) => findStatement(body, (one) => one.type === 'Return'))) return null;
        if (loop.body[loop.body.length - 1] !== null) loop.body.push(null);
    }
    return loop;
};

// The names a statement sets (`i = …`, `i, j = …`, `i += 1`, `i = 【外部からの入力】`).
const namesSetBy = (s) => [...(s.targets || []), s.target].filter((t) => t && t.type === 'Name').map((t) => t.name);

const loopNamesOf = (loop) => [loop.name, ...loop.body.filter(Boolean).flatMap(loopNamesOf)];

/**
 * Whether lines the loops do not show change how the run goes round: a line that sets a loop
 * variable (the times round are not the ones of the header), or a function with a loop of its own
 * (its times round are rows too when it is called).
 * @param {object} program - The JaAST.
 * @param {object} first - The nested loops in it.
 * @param {object} loop - The same loops (`knownLoop`).
 * @returns {boolean} True when the rows cannot be told before the run.
 */
const isChangedInside = (program, first, loop) => {
    const names = loopNamesOf(loop);
    if (findStatement(first.body, (s) => namesSetBy(s).some((name) => names.includes(name)))) return true;
    return program.body.some(
        (s) => s.type === 'FunctionDef' && hasLoop(s.body) && !findStatement(s.body, (one) => one === first),
    );
};

/**
 * The times round of nested loops, as the trace table of the run numbers its rows
 * (`dnclTraceTable`): a row each time an inner loop goes round (`1-2`), and a row of the outer loop
 * (`1`) for its own lines before, between and after its inner loops.
 * @param {object} loop - The outer loop (`knownLoop`).
 * @returns {?Array<{text: string, given: object}>} The rows (`given`: the loop variables by name),
 *     or null when there is too much to look at.
 */
const nestedRowsOf = (loop) => {
    const rows = [];
    let rounds = 0;
    const isFull = () => rows.length >= MAX_NESTED_ROWS || rounds >= MAX_NESTED_ROUNDS;
    const goRound = (one, label, given) => {
        const times = timesRound(one);
        for (let i = 0; i < times && !isFull(); i++) {
            rounds++;
            const row = {
                text: [...label, i + 1].join('-'),
                given: { ...given, [one.name]: String(one.start + i * one.step) },
            };
            for (const inner of one.body) {
                if (inner === null) rows.push(row);
                else goRound(inner, [...label, i + 1], row.given);
            }
        }
    };
    goRound(loop, [], {});
    return rounds >= MAX_NESTED_ROUNDS && rows.length < MAX_NESTED_ROWS ? null : rows;
};

/**
 * The nested loops of the program: its first loop, when it has another loop in it.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @returns {?{rows: ?Array<object>}} The rows (`nestedRowsOf`; null when they are not known before
 *     the run), or null when the first loop has no loop in it or the program cannot be read.
 */
const nestedOf = (lines) => {
    const { program } = parse(lines.join('\n'));
    const first = program ? findStatement(program.body, isLoop) : null;
    if (!first || !hasLoop(first.body)) return null;
    const loop = knownLoop(first);
    return { rows: loop && !isChangedInside(program, first, loop) ? nestedRowsOf(loop) : null };
};

/**
 * The shape of the table to predict, read from the program before it runs.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @param {object} [options] - The options.
 * @param {string} [options.fill] - What the learner fills: `all` (the whole table, the default) or
 *     `output` (only what is shown, as the "predict before you run" questions of the junior high school).
 * @returns {{mode: string, fill: string, columns: Array<object>, loop: ?object, nested: ?object}} `mode` is `iteration`
 *     or `line` as in `dnclTraceTable`. A column is `{key, kind, name}`. `loop` is the first counting
 *     loop `{name, start, end, step}` (the numbers are null when they are not written as numbers).
 *     `nested` is set for nested loops (`nestedOf`).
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
    const nested = mode === 'iteration' ? nestedOf(lines) : null;
    const label = { key: 'label', kind: 'label', name: null };
    const output = { key: 'output', kind: 'output', name: null };
    if (fill === 'output') return { mode, fill, columns: [label, output], loop, nested };
    const names = [...loopVariables, ...variables.filter((name) => !loopVariables.includes(name))];
    return {
        mode,
        fill,
        loop,
        nested,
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
    const rounds = timesRound(loop);
    return rounds <= MAX_INITIAL_ROUNDS ? rounds : null;
};

/**
 * How many rows of times round the table starts with.
 * @param {object} shape - The shape (`predictionShape`).
 * @returns {number} The rows: the ones of the run when they are known and not too many, else 3.
 */
const initialRoundsOf = (shape) => {
    const { loop, nested } = shape;
    if (!nested) return roundsOf(loop) ?? INITIAL_ROWS;
    return nested.rows && nested.rows.length <= MAX_INITIAL_ROUNDS ? nested.rows.length : INITIAL_ROWS;
};

/**
 * The row of a time round.
 * @param {object} shape - The shape.
 * @param {number} index - Which one, from 0.
 * @returns {object} The row. Nested loops with numbers also give the values of their loop variables
 *     (`given`); a row after their last one goes on with its number (`2-2`, then `2-3`).
 */
const iterationRow = (shape, index) => {
    const { nested } = shape;
    const row = (text) => ({ label: { kind: 'iteration', text }, cells: {} });
    if (!nested || !nested.rows) return row(String(index + 1));
    const known = nested.rows[index];
    if (known) return { ...row(known.text), given: known.given };
    const last = nested.rows.length > 0 ? nested.rows[nested.rows.length - 1].text.split('-') : ['1', '0'];
    const over = index - nested.rows.length + 1;
    return row([...last.slice(0, -1), Number(last[last.length - 1]) + over].join('-'));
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
    return [
        { label: { kind: 'start', text: null }, cells: {} },
        ...Array.from({ length: initialRoundsOf(shape) }, (_, i) => iterationRow(shape, i)),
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
    const next = iterationRow(shape, rounds);
    return at < 0 ? [...rows, next] : [...rows.slice(0, at), next, ...rows.slice(at)];
};

/**
 * One row less: the last time round, or the last line. One is left, except for a loop that never
 * goes round, whose table has none.
 * @param {object} shape - The shape.
 * @param {Array<object>} rows - The rows.
 * @returns {Array<object>} The new rows.
 */
const removePredictionRow = (shape, rows) => {
    const kind = shape.mode === 'iteration' ? 'iteration' : 'line';
    const indexes = rows.map((row, index) => (row.label.kind === kind ? index : -1)).filter((index) => index >= 0);
    const least = shape.mode === 'iteration' && initialRoundsOf(shape) === 0 ? 0 : 1;
    if (indexes.length <= least) return rows;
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
    if (shape.nested) {
        return (column.kind === 'variable' && row.given && row.given[column.name]) || null;
    }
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

// The row of the run a row of the prediction is compared with. The rows of a loop have the same
// label; nested loops can have two rows of the outer loop with one label (`1`, before and after the
// inner loop), found in their order. Nested loops whose rows are not known before the run have
// their times round compared in the order of the run, whatever their numbers are.
const actualRowOf = (shape, table, rows, index) => {
    if (!table) return null;
    if (shape.mode !== 'iteration' || table.mode !== 'iteration') return table.rows[index] || null;
    const { kind, text } = rows[index].label;
    const inOrder = kind === 'iteration' && shape.nested && !shape.nested.rows;
    const isSame = ({ label }) => label.kind === kind && (inOrder || (label.text || null) === (text || null));
    const found = table.rows.filter(isSame)[rows.slice(0, index).filter(isSame).length];
    if (found) return found;
    return kind === 'end' ? endRowOf(table) : null;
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
        const actualRow = actualRowOf(shape, table, rows, index);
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
