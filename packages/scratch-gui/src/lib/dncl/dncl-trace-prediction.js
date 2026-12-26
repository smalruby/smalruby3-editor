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
// and loops one after another with numbers have the rows of the trace table (`1-1`, `1-2`, ...; `1`,
// `2`, `1`, `2`); the others start with 3 rows that stand for the times round of the run in their order.
import { parse, writeJa } from '@smalruby/ja-notation';
import { conditionOf } from './dncl-trace-table';

const NUMBER = /^-?\d+(\.\d+)?$/;
const MAX_INITIAL_ROUNDS = 20;
const INITIAL_ROWS = 3;
// Nested loops and loops one after another: the most rows worked out before the run (the trace
// table has as many at most), and the most times round looked at for them (an inner loop that never
// goes round makes no row).
const MAX_KNOWN_ROWS = 500;
const MAX_KNOWN_ROUNDS = 10000;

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
 * A loop whose times round are known before the run, with the loops in it.
 * @param {object} s - The loop of the JaAST.
 * @param {Array<string>} names - The loop variables around it.
 * @returns {?object} `{name, line, start, end, step, body}` (`line`: the line of its header; `body`:
 *     the loops in it, and `null` for the lines before, between and after them), or null when the times
 *     are not known: a loop on a condition, not written with numbers, in a `もし`, or left by `返す`.
 */
const knownLoop = (s, names = []) => {
    if (s.type !== 'For' || names.includes(s.variable.name)) return null;
    const step = numberOfNode(s.step);
    const loop = {
        name: s.variable.name,
        line: s.line,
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

// The functions of the program by name.
const functionsOf = (program) =>
    new Map(program.body.filter((s) => s.type === 'FunctionDef').map((s) => [s.name, s]));

/**
 * The names of the functions a part of the JaAST calls, once for each place they are called.
 * @param {*} node - The part: a node, a list of nodes or a value in a node.
 * @returns {Array<string>} The names (a statement that is only a name can be a call too).
 */
const callsIn = (node) => {
    if (!node || typeof node !== 'object') return [];
    const inside = Object.values(node).flatMap(callsIn);
    if (node.type === 'Call') return [node.name, ...inside];
    if (node.type === 'ExpressionStatement' && node.expression.type === 'Name') return [node.expression.name];
    return inside;
};

/**
 * The functions a part of the program calls, with the ones they call in turn.
 * @param {*} part - The part of the JaAST (`callsIn`).
 * @param {Map<string, object>} functions - The functions of the program by name.
 * @returns {{calls: Array<string>, called: Set<string>}} `calls` has a name once for each place that
 *     calls it, where the lines of a function called are looked at once; `called` the functions.
 */
const functionsCalledIn = (part, functions) => {
    const calls = callsIn(part);
    const called = new Set();
    for (let i = 0; i < calls.length; i++) {
        if (!functions.has(calls[i]) || called.has(calls[i])) continue;
        called.add(calls[i]);
        calls.push(...callsIn(functions.get(calls[i]).body));
    }
    return { calls, called };
};

// Whether a line in a loop, or in a function called there, sets a loop variable (the variables are
// shared): the times round are not the ones of the header.
const setsLoopVariable = (first, loop, functions) => {
    const names = loopNamesOf(loop);
    const { called } = functionsCalledIn(first.body, functions);
    return [first.body, ...[...called].map((name) => functions.get(name).body)].some(
        (body) => findStatement(body, (s) => namesSetBy(s).some((name) => names.includes(name))) !== null,
    );
};

// The loops of the statements that are in no other loop.
const outerLoopsOf = (body) => body.flatMap((s) => (isLoop(s) ? [s] : bodiesOf(s).flatMap(outerLoopsOf)));

/**
 * The statements whose loops make the rows of the run: the ones of the program or, when only a
 * function it calls once has a loop, the ones of that function.
 * @param {object} program - The JaAST.
 * @param {Map<string, object>} functions - The functions of the program by name.
 * @returns {?Array<object>} The statements, or null when the times round of a function come among
 *     the others and the rows cannot be told before the run.
 */
const statementsWithLoops = (program, functions) => {
    const main = program.body.filter((s) => s.type !== 'FunctionDef');
    const { calls, called } = functionsCalledIn(main, functions);
    const looping = [...called].filter((name) => hasLoop(functions.get(name).body));
    if (looping.length === 0) {
        if (hasLoop(main)) return main;
        // Only functions that are never called have a loop.
        const unused = [...functions.values()].find((s) => hasLoop(s.body));
        return unused ? unused.body : main;
    }
    if (hasLoop(main) || looping.length > 1) return null;
    // The function runs once when it, and each function that leads to it, is called in one place.
    const [name] = looping;
    const leading = [...called].filter(
        (one) => one === name || functionsCalledIn(functions.get(one).body, functions).called.has(name),
    );
    const runsOnce = leading.every((one) => calls.filter((call) => call === one).length === 1);
    return runsOnce ? functions.get(name).body : null;
};

/**
 * The loops of the statements, one after another, when their times round are known before the run.
 * @param {Array<object>} body - The statements (more than one of them has a loop).
 * @param {Map<string, object>} functions - The functions of the program by name.
 * @returns {?Array<?object>} The loops (`knownLoop`), with `null` for the lines between two of them,
 *     or null when the times of one are not known.
 */
const knownSequence = (body, functions) => {
    const sequence = [];
    const statements = body.filter((s) => s.type !== 'Comment');
    const last = statements.map(isLoop).lastIndexOf(true);
    for (const [index, s] of statements.entries()) {
        if (isLoop(s)) {
            const loop = knownLoop(s);
            if (!loop || setsLoopVariable(s, loop, functions)) return null;
            sequence.push(loop);
            continue;
        }
        if (bodiesOf(s).some(hasLoop)) return null;
        // The lines before the first loop are the start row, the ones after the last the end row.
        if (index > last) continue;
        if (findStatement([s], (one) => one.type === 'Return')) return null;
        if (sequence.length > 0 && sequence[sequence.length - 1] !== null) sequence.push(null);
    }
    return sequence;
};

/**
 * The times round of loops, as the trace table of the run numbers its rows (`dnclTraceTable`): a
 * row each time an inner loop goes round (`1-2`), a row of the outer loop (`1`) for its own lines
 * before, between and after its inner loops, and an end row for the lines between two loops that
 * are one after another.
 * @param {Array<?object>} sequence - The loops (`knownSequence`).
 * @returns {?Array<{kind: string, text: ?string, given: object, loop: number, nextLoop: ?number}>} The rows
 *     between the start row and the last end row (`given`: the loop variables by name; `loop`: the line of
 *     the header of the one of the loops one after another it is of, for an end row the one before it, and
 *     `nextLoop` the one after it), or null when there is too much to look at.
 */
const loopRowsOf = (sequence) => {
    const rows = [];
    let rounds = 0;
    const isFull = () => rows.length >= MAX_KNOWN_ROWS || rounds >= MAX_KNOWN_ROUNDS;
    const goRound = (one, label, given, line) => {
        const times = timesRound(one);
        for (let i = 0; i < times && !isFull(); i++) {
            rounds++;
            const row = {
                kind: 'iteration',
                text: [...label, i + 1].join('-'),
                given: { ...given, [one.name]: String(one.start + i * one.step) },
                loop: line,
            };
            for (const inner of one.body) {
                if (inner === null) rows.push(row);
                else goRound(inner, [...label, i + 1], row.given, line);
            }
        }
    };
    for (const [index, loop] of sequence.entries()) {
        if (isFull()) break;
        if (loop === null) {
            // The lines between two loops: there is always one before and one after (`knownSequence`).
            const [before, after] = [sequence[index - 1], sequence[index + 1]];
            rows.push({ kind: 'end', text: null, given: {}, loop: before.line, nextLoop: after.line });
            continue;
        }
        goRound(loop, [], {}, loop.line);
    }
    return rounds >= MAX_KNOWN_ROUNDS && rows.length < MAX_KNOWN_ROWS ? null : rows;
};

/**
 * The loops of the program, read from its JaAST.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @returns {?{loop: ?object, planned: ?{rows: ?Array<object>}}} `loop` is the only loop of the
 *     program, when it is a counting loop whose rows are its times round. `planned` is set for the
 *     others: nested loops, loops one after another, a loop that sets its loop variable and
 *     functions with a loop; its `rows` are the ones of `loopRowsOf`, null when they are not known
 *     before the run. Null when the program cannot be read or has no loop.
 */
const loopsOf = (lines) => {
    const { program } = parse(lines.join('\n'));
    if (!program || !hasLoop(program.body)) return null;
    const unknown = { loop: null, planned: { rows: null } };
    const functions = functionsOf(program);
    const body = statementsWithLoops(program, functions);
    if (!body) return unknown;
    const outer = outerLoopsOf(body);
    if (outer.length > 1) {
        const sequence = knownSequence(body, functions);
        return sequence ? { loop: null, planned: { rows: loopRowsOf(sequence) } } : unknown;
    }
    const [first] = outer;
    if (hasLoop(first.body)) {
        const loop = knownLoop(first);
        if (!loop || setsLoopVariable(first, loop, functions)) return unknown;
        return { loop: null, planned: { rows: loopRowsOf([loop]) } };
    }
    if (first.type !== 'For') return { loop: null, planned: null };
    const step = numberOfNode(first.step);
    const loop = {
        name: first.variable.name,
        start: numberOfNode(first.from),
        end: numberOfNode(first.to),
        step: step === null || first.direction === 'up' ? step : -step,
    };
    return setsLoopVariable(first, { ...loop, body: [] }, functions) ? unknown : { loop, planned: null };
};

/**
 * A condition as the editor writes it. The table to predict is made from the words of the learner, and
 * the run writes the program again (`x>5`, `x＞5` and `(x > 5)` become `x > 5`).
 * @param {string} name - The condition.
 * @returns {string} The condition written again, or as it is when it cannot be read.
 */
const writtenCondition = (name) => {
    const { program } = parse(`もし ${name} ならば:\n    x = 1`);
    return (program && conditionOf(writeJa(program))) || name;
};

const conditionLinesIn = (body) =>
    body.flatMap((s) => [
        ...(s.type === 'If' ? s.branches.map((branch) => branch.line) : []),
        ...bodiesOf(s).flatMap(conditionLinesIn),
    ]);

/**
 * The lines of the conditions the run can check in a loop: the ones in the loops of the program and
 * in the functions called there.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @returns {?Set<number>} The 1-based lines, or null when the program cannot be read.
 */
const conditionLinesInLoops = (lines) => {
    const { program } = parse(lines.join('\n'));
    if (!program) return null;
    const functions = functionsOf(program);
    const bodies = outerLoopsOf(program.body).map((loop) => loop.body);
    const { called } = functionsCalledIn(bodies, functions);
    return new Set([...bodies, ...[...called].map((name) => functions.get(name).body)].flatMap(conditionLinesIn));
};

/**
 * The columns of the conditions. The same condition on two lines of a loop is a column for each
 * line, as in the trace table of the run; a line out of the loops adds none to it.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @param {Array<{name: string, line: number}>} found - The lines with a condition, from the first one.
 * @param {number} firstLoop - The line of the first loop: only the conditions after it have a column.
 * @returns {Array<object>} The columns (`line`, `order` and `numbered` as in `dnclTraceTable`).
 */
const conditionColumns = (lines, found, firstLoop) => {
    const groups = new Map();
    for (const { name, line } of found) {
        const written = writtenCondition(name);
        const group = groups.get(written) || [];
        group.push({ name, line, order: group.length + 1 });
        groups.set(written, group);
    }
    const inLoops = [...groups.values()].some((group) => group.length > 1) ? conditionLinesInLoops(lines) : null;
    return [...groups.values()]
        .flatMap((group) => {
            const after = group.filter(({ line }) => line > firstLoop);
            const inLoop = inLoops ? after.filter(({ line }) => inLoops.has(line)) : after;
            const shown = inLoop.length > 0 ? inLoop : after.slice(0, 1);
            return shown.map((one) => ({ ...one, numbered: shown.length > 1 }));
        })
        .sort((a, b) => a.line - b.line)
        .map(({ name, line, order, numbered }) => ({
            key: order > 1 ? `cond:${name}#${order}` : `cond:${name}`,
            kind: 'condition',
            name,
            line,
            order,
            numbered,
        }));
};

/**
 * The shape of the table to predict, read from the program before it runs.
 * @param {Array<string>} lines - The Japanese lines of the program.
 * @param {object} [options] - The options.
 * @param {string} [options.fill] - What the learner fills: `all` (the whole table, the default) or
 *     `output` (only what is shown, as the "predict before you run" questions of the junior high school).
 * @returns {{mode: string, fill: string, columns: Array<object>, loop: ?object, planned: ?object}} `mode` is `iteration`
 *     or `line` as in `dnclTraceTable`. A column is `{key, kind, name}` (a condition: `conditionColumns`). `loop` is the counting
 *     loop `{name, start, end, step}` (the numbers are null when they are not written as numbers).
 *     `planned` is set when the rows are not only the times round of one loop (`loopsOf`).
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
        const condition = conditionOf(text);
        if (condition) {
            conditions.push({ name: condition, line: index + 1 });
            return;
        }
        const assign = ASSIGN.exec(text);
        if (assign) addTo(variables, assign[1]);
    });
    const mode = firstLoop >= 0 ? 'iteration' : 'line';
    // A program that cannot be read (it is being written) has the rows of its first counting loop.
    const loops = mode === 'iteration' ? loopsOf(lines) : null;
    const rowsFrom = loops || { loop, planned: null };
    const label = { key: 'label', kind: 'label', name: null };
    const output = { key: 'output', kind: 'output', name: null };
    if (fill === 'output') return { mode, fill, columns: [label, output], ...rowsFrom };
    const names = [...loopVariables, ...variables.filter((name) => !loopVariables.includes(name))];
    return {
        mode,
        fill,
        ...rowsFrom,
        columns: [
            label,
            ...names.map((name) => ({ key: `var:${name}`, kind: 'variable', name })),
            ...(mode === 'iteration' ? conditionColumns(lines, conditions, firstLoop + 1) : []),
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
    const { loop, planned } = shape;
    if (!planned) return roundsOf(loop) ?? INITIAL_ROWS;
    return planned.rows && planned.rows.length <= MAX_INITIAL_ROUNDS ? planned.rows.length : INITIAL_ROWS;
};

/**
 * The row of a time round.
 * @param {object} shape - The shape.
 * @param {number} index - Which one, from 0.
 * @returns {object} The row. The rows known before the run (`planned`) also give the values of their
 *     loop variables (`given`) and the line of the loop they are of (`loop`), and can be the end row of the lines
 *     between two loops; a row after their last one goes on with its number (`2-2`, then `2-3`).
 */
const iterationRow = (shape, index) => {
    const { planned } = shape;
    const row = (text, kind = 'iteration') => ({ label: { kind, text }, cells: {} });
    if (!planned || !planned.rows) return row(String(index + 1));
    const known = planned.rows[index];
    if (known) return { ...row(known.text, known.kind), given: known.given, loop: known.loop };
    const lastRow = planned.rows[planned.rows.length - 1];
    const last = lastRow && lastRow.text ? lastRow.text.split('-') : ['0'];
    const over = index - planned.rows.length + 1;
    const added = row([...last.slice(0, -1), Number(last[last.length - 1]) + over].join('-'));
    if (!lastRow) return added;
    // After an end row come the times round of the next loop.
    return { ...added, loop: lastRow.kind === 'end' ? lastRow.nextLoop : lastRow.loop };
};

/**
 * The line of the header of the loop a row is of, when its label alone does not tell which of the
 * loops one after another it is: another loop has a time round with the same number, or it is the end
 * row of the lines between two loops (the end of the run has an end row too). The line is the one shown
 * in the editor when the table was made; the learner has no need to count the loops, where the inner
 * ones could be counted too.
 * @param {Array<object>} rows - The rows of the table to predict.
 * @param {number} index - Which row.
 * @returns {?number} The line from 1 (for a row of an inner loop, the one of its outer loop), or null when
 *     the label is enough.
 */
const rowLoopLine = (rows, index) => {
    const { label, loop } = rows[index];
    if (!loop) return null;
    if (label.kind === 'end') return loop;
    const isInOtherLoop = (row) =>
        row.label.kind === label.kind && row.label.text === label.text && row.loop !== loop;
    return rows.some(isInOtherLoop) ? loop : null;
};

/**
 * Which of the rows of one time round a row is, when the time round has more than one: the lines of
 * an outer loop before and after its inner loop (`1`, `1-1`, `1`), or two inner loops in one outer
 * loop (`1-1`, `1-1`). The rows of another of the loops one after another do not count (`rowLoopLine`).
 * @param {Array<object>} rows - The rows of the table to predict.
 * @param {number} index - Which row.
 * @returns {?number} The order of the row from 1, or null when it is the only one.
 */
const rowOrderInRound = (rows, index) => {
    const { label, loop } = rows[index];
    if (label.kind !== 'iteration') return null;
    const isSameRound = (row) => row.label.kind === label.kind && row.label.text === label.text && row.loop === loop;
    if (rows.filter(isSameRound).length < 2) return null;
    return rows.slice(0, index + 1).filter(isSameRound).length;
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
    // Between the start row and the last end row (the lines between two loops have an end row too).
    const at = rows.length - 1;
    return [...rows.slice(0, at), iterationRow(shape, at - 1), ...rows.slice(at)];
};

/**
 * One row less: the last one before the end row, or the last line. One is left, except for a loop that never
 * goes round, whose table has none.
 * @param {object} shape - The shape.
 * @param {Array<object>} rows - The rows.
 * @returns {Array<object>} The new rows.
 */
const removePredictionRow = (shape, rows) => {
    if (shape.mode !== 'iteration') return rows.length > 1 ? rows.slice(0, -1) : rows;
    const least = initialRoundsOf(shape) === 0 ? 0 : 1;
    // Without the start and the end row.
    if (rows.length - 2 <= least) return rows;
    return [...rows.slice(0, -2), rows[rows.length - 1]];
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
    if (shape.planned) {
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

// The row of the run a row of the prediction is compared with. The last end row is the end of the
// run. The others with one label (`1` before and after an inner loop, the times round and the end
// rows of loops one after another) are found in their order. When the rows are not known before the
// run, the times round are compared in the order of the run, whatever their numbers are.
const actualRowOf = (shape, table, rows, index) => {
    if (!table) return null;
    if (shape.mode !== 'iteration' || table.mode !== 'iteration') return table.rows[index] || null;
    const { kind, text } = rows[index].label;
    if (kind === 'end' && index === rows.length - 1) {
        const last = table.rows[table.rows.length - 1];
        return last && last.label.kind === 'end' ? last : endRowOf(table);
    }
    const inOrder = kind === 'iteration' && shape.planned && !shape.planned.rows;
    const isSame = ({ label }) => label.kind === kind && (inOrder || (label.text || null) === (text || null));
    return table.rows.filter(isSame)[rows.slice(0, index).filter(isSame).length] || null;
};

/**
 * What tells that a column of the table to predict and one of the trace table are the same.
 * @param {object} column - The column.
 * @param {string} column.kind - Its kind.
 * @param {?string} column.name - Its name.
 * @param {number} [column.order] - Which of the lines with the same condition it is of.
 * @returns {string} The same text for the same column.
 */
const columnId = ({ kind, name, order = 1 }) =>
    kind === 'condition' ? `${kind}:${writtenCondition(name)}#${order}` : `${kind}:${name}`;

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
    const conditionLines = new Map();
    for (const column of (table && table.columns) || []) {
        actualKeys.set(columnId(column), column.key);
        if (column.kind === 'condition') conditionLines.set(column.key, column.line);
    }
    const keyOf = new Map(shape.columns.map((column) => [column.key, actualKeys.get(columnId(column))]));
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
            const key = column.kind === 'output' ? 'output' : keyOf.get(column.key);
            const cell = actualRow && key ? actualRow.cells[key] : null;
            const actual = cell ? cell.text : '';
            // The value of a condition is decided on its own line, not on the last line of the row.
            const line = cell && (cell.line || (actual && conditionLines.get(key)));
            const same = normalizePredicted(row.cells[column.key]) === normalizePredicted(actual);
            if (same) ok++;
            else ng++;
            result[column.key] = {
                status: same ? 'ok' : 'ng',
                actual,
                line: line || (actualRow && actualRow.line) || null,
                from: cell && cell.changed && typeof cell.from === 'string' ? cell.from : null,
            };
        }
        return result;
    });
    return { cells, ok, ng };
};

// The kinds of the columns of a trace table, in their order.
const COLUMN_KINDS = ['label', 'variable', 'condition', 'output'];

/**
 * The trace table of the run with the columns of the table to predict, in its order, so that the
 * learner who reads the two side by side finds a variable in the same place. The columns differ when
 * the run never came to a variable or a condition (a line in a `もし` that was never true), and the
 * orders when it does not set the variables in the order they are written, as a loop whose lines set
 * its loop variable: the run writes it again as a loop on a condition, which has no loop variable.
 * @param {?object} table - The trace table of the run (`dnclTraceTable`).
 * @param {object} shape - The shape (`predictionShape`).
 * @returns {?object} The table. A variable or a condition only the prediction has is an empty column;
 *     one the prediction does not have comes after the others of its kind, in the order of the run. A
 *     table with no rows stays as it is. The head of a condition has its line in both tables or in none
 *     (`numbered`), also when the run came to only one of the lines with that condition.
 */
const traceTableInPredictionOrder = (table, shape) => {
    if (!table || table.rows.length === 0) return table;
    const predictedIds = shape.columns.map(columnId);
    const numberedIds = new Set(predictedIds.filter((_, index) => shape.columns[index].numbered));
    const ranIds = new Set(table.columns.map(columnId));
    const missing = shape.columns.filter(
        ({ kind }, index) => (kind === 'variable' || kind === 'condition') && !ranIds.has(predictedIds[index]),
    );
    const places = new Map(
        [...table.columns, ...missing].map((column) => {
            const at = predictedIds.indexOf(columnId(column));
            return [column, at < 0 ? shape.columns.length : at];
        }),
    );
    const columns = [...table.columns, ...missing]
        .sort((a, b) => COLUMN_KINDS.indexOf(a.kind) - COLUMN_KINDS.indexOf(b.kind) || places.get(a) - places.get(b))
        .map((column) =>
            !column.numbered && numberedIds.has(columnId(column)) ? { ...column, numbered: true } : column,
        );
    if (missing.length === 0) return { ...table, columns };
    const emptyCells = Object.fromEntries(missing.map(({ key }) => [key, { text: '', changed: false }]));
    return { ...table, columns, rows: table.rows.map((row) => ({ ...row, cells: { ...row.cells, ...emptyCells } })) };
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
    rowLoopLine,
    rowOrderInRound,
    traceTableInPredictionOrder,
};
