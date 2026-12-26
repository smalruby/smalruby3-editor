// === Smalruby: This file is Smalruby-specific (trace table of the Japanese mode) ===
//
// The trace table of the Japanese tab (docs/dncl/design.md, "8. トレースと実行回数"): the changes
// of the variables in the form of the table a learner fills by hand in the common test.
//
// - With a loop, one row each time a loop goes round (the inner loop when they are nested,
//   numbered `outer-inner`), a start row before the first loop and an end row after it. The
//   values of a row are the ones at the end of that time round, except what the line of the loop
//   itself changes: the first value of the loop variable (set before the loop) and the step added
//   at the end of each time belong to the next row, so the loop variable shows its value of that
//   time round, as in a hand-filled table.
// - Without a loop, one row for each line that changed a value or showed something.
//
// Columns: the label (回 / 行), the variables (the loop variables first, then in the order they
// first changed), the conditions of the `もし` in a loop (真 / 偽), and what was shown (表示). With a
// table to predict, they are shown in its order, with an empty column for a variable or a condition
// the run never came to (`traceTableInPredictionOrder`).
// A variable column has the name the Japanese program writes (`Data`, `A`): the VM records the
// Scratch names (`_array_Data_`, `_var_A_`), and the table to predict is compared by that name.
import { japaneseName } from './ja-notation-table';

/** The most rows of a table: a long run is cut, and the table says so. */
const DEFAULT_MAX_ROWS = 500;

const PRINT_OPCODES = new Set(['smalrubyConsole_print']);
const IF_OPCODES = new Set(['control_if', 'control_if_else']);
/** The head of the column of a condition whose line is not known (the values are written 真 / 偽). */
const CONDITION_NAME = '条件';

/**
 * A value of a variable or a list, as the table writes it.
 * @param {*} value - The value.
 * @returns {string} The text (a list in brackets).
 */
const formatTraceValue = (value) => {
    if (Array.isArray(value)) return `[${value.map((item) => String(item)).join(', ')}]`;
    if (value === null || typeof value === 'undefined') return '';
    return String(value);
};

/**
 * The line number as the problem form writes it: `(05)`.
 * @param {number} line - The 1-based line.
 * @returns {string} The label.
 */
const lineLabel = (line) => `(${String(line).padStart(2, '0')})`;

const toBoolean = (value) => value === true || value === 'true' || value === 1 || value === '1';

// The `もし` is a word of the program: not one in a comment or in a text (nothing of them starts before it).
const CONDITION = /^[^#＃/"'「“]*?もし\s*(.+?)\s*ならば/;

/**
 * The words of the condition of a `もし` line, for the head of its column.
 * @param {string} text - The Japanese line.
 * @returns {?string} The condition, or null when the line has no `もし … ならば`.
 */
const conditionOf = (text) => {
    const match = CONDITION.exec(text || '');
    return match ? match[1] : null;
};

/**
 * The head of the column of a variable or a condition. The same condition on two lines is a column
 * for each line, told apart by the line: `x > 5 (03)`.
 * @param {object} column - The column.
 * @param {string} column.name - The variable or the condition.
 * @param {number} [column.line] - The 1-based line of the condition.
 * @param {boolean} [column.numbered] - Whether another column has the same condition.
 * @returns {string} The words of the head.
 */
const columnHead = ({ name, line, numbered }) => (numbered && line ? `${name} ${lineLabel(line)}` : name);

/**
 * Which of the lines of the program with the same condition a line is. The lines may move between the
 * prediction and the run, so the columns of the two tables are matched by this order.
 * @param {string} name - The condition of the line.
 * @param {number} line - The 1-based line.
 * @param {function(number): string} lineText - The text of a Japanese line.
 * @returns {number} The order from 1.
 */
const conditionOrder = (name, line, lineText) => {
    let order = 1;
    for (let before = 1; before < line; before++) if (conditionOf(lineText(before)) === name) order++;
    return order;
};

const variableKey = (change) => `var:${change.targetId}:${change.id}`;

/**
 * The trace table of a run.
 * @param {Array<object>} records - The records of the run with their Japanese lines
 *     (`traceRowsWithLines`).
 * @param {object} options - The options.
 * @param {function(number): string} options.lineText - The text of a Japanese line.
 * @param {?string} [options.targetId] - Only the records of this target (the sprite of the program).
 * @param {number} [options.maxRows] - The most rows.
 * @returns {{mode: string, columns: Array<object>, rows: Array<object>, truncated: boolean}} The
 *     table. `mode` is `iteration` or `line`. A column is `{key, kind, name}` (`kind`: label,
 *     variable, condition, output; `name` is null for label and output); the one of a condition also
 *     has its `line`, its `order` among the lines with the same condition (`conditionOrder`) and
 *     `numbered`, whether another column has the same condition (`columnHead`). A row is
 *     `{label: {kind, text}, line, cells}` (`label.kind`: start, iteration, end, line), and
 *     `cells[key]` is `{text, changed}`; a changed value also has `line` (the Japanese line of its
 *     last change in that row) and `from` (its value before the row), and a shown text its `line`.
 */
const dnclTraceTable = (records, { lineText, targetId = null, maxRows = DEFAULT_MAX_ROWS } = {}) => {
    const own = (records || []).filter((r) => !targetId || r.targetId === targetId);
    const loopLines = new Set(own.filter((r) => r.loop && r.jaLine).map((r) => r.jaLine));
    // A loop that never went round is recorded too (its check that left it): the table still has the
    // start and the end row, as the table to predict.
    const mode = own.some((r) => r.loop) ? 'iteration' : 'line';

    // The variables: the loop variables (changed on the line of a loop) first.
    const variables = new Map();
    const addVariable = (change) => {
        const key = variableKey(change);
        if (!variables.has(key)) variables.set(key, { key, kind: 'variable', name: japaneseName(change.name) });
    };
    for (const r of own) {
        if (!r.loop && loopLines.has(r.jaLine)) (r.changes || []).forEach(addVariable);
    }
    for (const r of own) (r.changes || []).forEach(addVariable);
    const conditions = new Map();

    const state = new Map();
    const rows = [];
    let truncated = false;
    let pending = [];
    let current = null;
    const stack = [];

    const newRow = (label, carried = null) => ({
        label,
        line: carried ? carried.line : null,
        changed: carried ? new Set(carried.changed) : new Set(),
        lines: carried ? new Map(carried.lines) : new Map(),
        from: carried ? new Map(carried.from) : new Map(),
        outputLine: carried ? carried.outputLine : null,
        conditions: carried ? new Map(carried.conditions) : new Map(),
        outputs: carried ? carried.outputs.slice() : [],
        ownRecords: 0,
    });
    const hasContent = (row) => row.changed.size > 0 || row.outputs.length > 0 || row.conditions.size > 0;
    const emit = (row) => {
        if (rows.length >= maxRows) {
            truncated = true;
            return null;
        }
        const emitted = { ...row, values: new Map(state) };
        rows.push(emitted);
        return emitted;
    };
    // The table without a loop: the row of the line that ran last, and that line.
    let lineRow = null;
    let lastLine = null;
    let lineBlocks = new Set();
    // What decided a value in a row: the line of its last change, and the value before the row.
    const applyChange = (row, change, line = null) => {
        const key = variableKey(change);
        if (!row.from.has(key)) row.from.set(key, state.has(key) ? state.get(key) : null);
        state.set(key, change.value);
        row.changed.add(key);
        if (line) row.lines.set(key, line);
    };
    const applyPending = (row) => {
        pending.forEach(({ change, line }) => applyChange(row, change, line));
        pending = [];
    };
    // A row that only got what the line of a loop changed goes on into the next row: the outer loop
    // of nested loops, before its inner loop starts.
    const startRow = (label) => {
        let carried = null;
        if (current && current.ownRecords === 0) {
            carried = current;
        } else if (current && hasContent(current)) {
            emit(current);
        }
        current = newRow(label, carried);
        applyPending(current);
    };
    const iterationLabel = () => ({ kind: 'iteration', text: stack.map((loop) => loop.count).join('-') });

    current = newRow(mode === 'iteration' ? { kind: 'start', text: null } : null);
    for (const r of own) {
        if (mode === 'iteration' && r.loop) {
            const at = stack.findIndex((loop) => loop.blockId === r.blockId);
            if (r.branch === null) {
                if (at >= 0) stack.length = at;
                startRow(stack.length > 0 ? iterationLabel() : { kind: 'end', text: null });
            } else {
                if (at >= 0) {
                    stack.length = at + 1;
                    stack[at].count++;
                } else {
                    stack.push({ blockId: r.blockId, count: 1 });
                }
                startRow(iterationLabel());
            }
            for (const change of r.changes || []) applyChange(current, change, r.jaLine || null);
            continue;
        }
        if (mode === 'line') {
            // The statements of one line (`a ← 1, b ← 2`) are one row: the blocks of the line that
            // ran one after another. The line run again (a function called twice, a block of the line
            // that runs again) is a new row.
            const sameLine = lineRow !== null && r.jaLine && lastLine === r.jaLine && !lineBlocks.has(r.blockId);
            if (!sameLine) lineBlocks = new Set();
            lineBlocks.add(r.blockId);
            lastLine = r.jaLine || null;
            const outputs = PRINT_OPCODES.has(r.opcode) ? [formatTraceValue(r.inputs && r.inputs.TEXT)] : [];
            if ((r.changes || []).length === 0 && outputs.length === 0) {
                if (!sameLine) lineRow = null;
                continue;
            }
            if (sameLine) {
                for (const change of r.changes || []) applyChange(lineRow, change, r.jaLine);
                lineRow.values = new Map(state);
                lineRow.outputs.push(...outputs);
                if (outputs.length > 0) lineRow.outputLine = r.jaLine;
                continue;
            }
            const row = newRow({ kind: 'line', text: r.jaLine ? lineLabel(r.jaLine) : '' });
            row.line = r.jaLine || null;
            for (const change of r.changes || []) applyChange(row, change, r.jaLine || null);
            row.outputs = outputs;
            if (outputs.length > 0) row.outputLine = r.jaLine || null;
            lineRow = emit(row);
            continue;
        }
        if (loopLines.has(r.jaLine)) {
            pending.push(...(r.changes || []).map((change) => ({ change, line: r.jaLine || null })));
            continue;
        }
        current.ownRecords++;
        if (r.jaLine) current.line = r.jaLine;
        for (const change of r.changes || []) applyChange(current, change, r.jaLine || null);
        if (PRINT_OPCODES.has(r.opcode)) {
            current.outputs.push(formatTraceValue(r.inputs && r.inputs.TEXT));
            current.outputLine = r.jaLine || null;
        }
        if (IF_OPCODES.has(r.opcode) && stack.length > 0 && r.inputs && 'CONDITION' in r.inputs) {
            // Without a line, the conditions are told apart by their blocks.
            const key = r.jaLine ? `cond:${r.jaLine}` : `cond:block:${r.blockId}`;
            if (!conditions.has(key)) {
                const name = r.jaLine
                    ? conditionOf(lineText ? lineText(r.jaLine) : '') || lineLabel(r.jaLine)
                    : CONDITION_NAME;
                const column = { key, kind: 'condition', name };
                if (r.jaLine) {
                    column.line = r.jaLine;
                    column.order = lineText ? conditionOrder(name, r.jaLine, lineText) : 1;
                }
                conditions.set(key, column);
            }
            current.conditions.set(key, toBoolean(r.inputs.CONDITION));
        }
    }
    if (mode === 'iteration') {
        applyPending(current);
        if (hasContent(current)) emit(current);
    }

    if (rows.length === 0) return { mode, columns: [], rows: [], truncated };
    const columns = [
        { key: 'label', kind: 'label', name: null },
        ...variables.values(),
        ...[...conditions.values()].map((column, _, all) =>
            all.some((other) => other !== column && other.name === column.name)
                ? { ...column, numbered: true }
                : column,
        ),
        { key: 'output', kind: 'output', name: null },
    ];
    return {
        mode,
        columns,
        truncated,
        rows: rows.map((row) => {
            const cells = {};
            for (const column of columns) {
                if (column.kind === 'label') {
                    cells.label = { text: (row.label && row.label.text) || '', changed: false };
                } else if (column.kind === 'variable') {
                    const changed = row.changed.has(column.key);
                    cells[column.key] = {
                        text: row.values.has(column.key) ? formatTraceValue(row.values.get(column.key)) : '',
                        changed,
                    };
                    if (changed) {
                        cells[column.key].line = row.lines.get(column.key) || null;
                        cells[column.key].from = formatTraceValue(row.from.get(column.key));
                    }
                } else if (column.kind === 'condition') {
                    const has = row.conditions.has(column.key);
                    cells[column.key] = {
                        text: has ? (row.conditions.get(column.key) ? '真' : '偽') : '',
                        changed: has,
                    };
                } else {
                    cells.output = { text: row.outputs.join(' / '), changed: row.outputs.length > 0 };
                    if (row.outputs.length > 0) cells.output.line = row.outputLine;
                }
            }
            return { label: row.label, line: row.line, cells };
        }),
    };
};

export { columnHead, conditionOf, DEFAULT_MAX_ROWS, dnclTraceTable, formatTraceValue, lineLabel };
