// === Smalruby: This file is Smalruby-specific (prediction of the trace table of the Japanese tab) ===
//
// ① 予想する ② 実行する ③ 照らし合わせる ④ 直す over the trace table (docs/dncl/design.md,
// "予想 → 実行 → 照らし合わせ → 直す"). The learner fills a table made from the words of the program
// before it runs (`predictionShape`); after the run it is compared with the trace table
// (`comparePrediction`): a matched cell is green with ✓, a different one orange with the actual value,
// and pressing it lights up the line that decided the value.
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import {
    addPredictionRow,
    comparePrediction,
    givenValue,
    removePredictionRow,
    rowLoopLine,
    rowOrderInRound,
    traceTableInPredictionOrder,
} from '../../lib/dncl/dncl-trace-prediction';
import { columnHead, lineLabel } from '../../lib/dncl/dncl-trace-table';
import styles from './dncl-trace-table.css';
import DnclTraceTable from './dncl-trace-table.jsx';

const STEPS = ['predict', 'run', 'compare', 'fix'];

const messages = defineMessages({
    steps: {
        id: 'gui.dnclTracePrediction.steps',
        defaultMessage: 'Steps',
        description: 'Accessible name of the four steps over the trace table of the Japanese tab',
    },
    predict: {
        id: 'gui.dnclTracePrediction.predict',
        defaultMessage: 'Predict',
        description: 'The first step over the trace table: write what you think the run makes',
    },
    run: {
        id: 'gui.dnclTracePrediction.run',
        defaultMessage: 'Run',
        description: 'The second step over the trace table: run the program',
    },
    compare: {
        id: 'gui.dnclTracePrediction.compare',
        defaultMessage: 'Compare',
        description: 'The third step over the trace table: compare the prediction with the run',
    },
    fix: {
        id: 'gui.dnclTracePrediction.fix',
        defaultMessage: 'Fix',
        description: 'The fourth step over the trace table: fix the prediction or the program',
    },
    fillLabel: {
        id: 'gui.dnclTracePrediction.fillLabel',
        defaultMessage: 'What to predict',
        description: 'Head of the choice of what the learner fills in the table to predict',
    },
    fillAll: {
        id: 'gui.dnclTracePrediction.fillAll',
        defaultMessage: 'The whole table',
        description: 'Choice: the learner predicts the whole trace table (high school)',
    },
    fillOutput: {
        id: 'gui.dnclTracePrediction.fillOutput',
        defaultMessage: 'Only what is shown',
        description: 'Choice: the learner predicts only what the program shows (junior high school)',
    },
    make: {
        id: 'gui.dnclTracePrediction.make',
        defaultMessage: 'Make the table to predict',
        description: 'Button that makes the table to predict from the program in the editor',
    },
    remake: {
        id: 'gui.dnclTracePrediction.remake',
        defaultMessage: 'Make it again from the program',
        description: 'Button that makes the table to predict again (the written values are lost)',
    },
    predictNoteAll: {
        id: 'gui.dnclTracePrediction.predictNoteAll',
        defaultMessage:
            'Before you run, fill the table as you would by hand: the values of the variables (the gray ones are written already).',
        description: 'Text over the table to predict, when the whole table is predicted',
    },
    predictNoteOutput: {
        id: 'gui.dnclTracePrediction.predictNoteOutput',
        defaultMessage: 'Before you run, write what you think is shown.',
        description: 'Text over the table to predict, when only what is shown is predicted',
    },
    addRow: {
        id: 'gui.dnclTracePrediction.addRow',
        defaultMessage: '+ Row',
        description: 'Button that adds a row to the table to predict',
    },
    removeRow: {
        id: 'gui.dnclTracePrediction.removeRow',
        defaultMessage: '− Row',
        description: 'Button that takes the last row away from the table to predict',
    },
    toRun: {
        id: 'gui.dnclTracePrediction.toRun',
        defaultMessage: 'Next: run it',
        description: 'Button that goes from predicting to running',
    },
    runNote: {
        id: 'gui.dnclTracePrediction.runNote',
        defaultMessage: 'Press ▶ Run on the toolbar. When the program has run, compare.',
        description: 'Text of the step to run before the run, when there is a table to predict',
    },
    runNoteNoPrediction: {
        id: 'gui.dnclTracePrediction.runNoteNoPrediction',
        defaultMessage: 'Press ▶ Run on the toolbar. To predict first, make the table to predict in ①.',
        description: 'Text of the step to run before the run, when there is no table to predict',
    },
    runNoteRunning: {
        id: 'gui.dnclTracePrediction.runNoteRunning',
        defaultMessage: 'The program is running. When it ends, compare.',
        description: 'Text of the step to run while the program runs, when there is a table to predict',
    },
    runNoteRunningNoPrediction: {
        id: 'gui.dnclTracePrediction.runNoteRunningNoPrediction',
        defaultMessage: 'The program is running.',
        description: 'Text of the step to run while the program runs, when there is no table to predict',
    },
    runNoteAsking: {
        id: 'gui.dnclTracePrediction.runNoteAsking',
        defaultMessage: 'The program waits for an input. Type a value in the console.',
        description: 'Text of the step to run while the program waits for an input',
    },
    runNoteStepping: {
        id: 'gui.dnclTracePrediction.runNoteStepping',
        defaultMessage:
            'Press “Step one line” to run one line at a time, or “To the end” to run the rest. When it ends, compare.',
        description:
            'Text of the step to run while the program, run one line at a time, waits after a line, when there is a table to predict',
    },
    runNoteSteppingNoPrediction: {
        id: 'gui.dnclTracePrediction.runNoteSteppingNoPrediction',
        defaultMessage: 'Press “Step one line” to run one line at a time, or “To the end” to run the rest.',
        description:
            'Text of the step to run while the program, run one line at a time, waits after a line, when there is no table to predict',
    },
    runNoteRan: {
        id: 'gui.dnclTracePrediction.runNoteRan',
        defaultMessage:
            'This is the result of the run. Press “Compare with my prediction” to compare. To run it again, press ▶ Run.',
        description: 'Text of the step to run after the run, when there is a table to predict',
    },
    runNoteRanNoPrediction: {
        id: 'gui.dnclTracePrediction.runNoteRanNoPrediction',
        defaultMessage:
            'This is the result of the run. To compare it with a prediction, make the table to predict in ①.',
        description: 'Text of the step to run after the run, when there is no table to predict',
    },
    runNoteRanNothing: {
        id: 'gui.dnclTracePrediction.runNoteRanNothing',
        defaultMessage:
            'The program ran, but there is no value to compare. Look at the program again, and press ▶ Run.',
        description:
            'Text of the step to run after a run that changed and showed nothing, when there is a table to predict',
    },
    runNoteRanWithoutLines: {
        id: 'gui.dnclTracePrediction.runNoteRanWithoutLines',
        defaultMessage:
            'This is the result of the run. The run counts of the lines could not be shown for this program.',
        description:
            'Text of the step to run after the run of a program whose blocks are not matched with the lines of the Japanese: no line has its run count',
    },
    runNoteInterrupted: {
        id: 'gui.dnclTracePrediction.runNoteInterrupted',
        defaultMessage: 'The run stopped partway. Press ▶ Run again.',
        description:
            'Text of the step to run after a run that did not go on to the end, because the Japanese tab was left meanwhile',
    },
    toCompare: {
        id: 'gui.dnclTracePrediction.toCompare',
        defaultMessage: 'Compare with my prediction',
        description: 'Button that goes from running to comparing',
    },
    noPrediction: {
        id: 'gui.dnclTracePrediction.noPrediction',
        defaultMessage: 'There is no prediction yet. Make the table to predict first.',
        description: 'Text of the step to compare when the learner has not made a table to predict',
    },
    notRunYet: {
        id: 'gui.dnclTracePrediction.notRunYet',
        defaultMessage: 'Run the program first, then compare.',
        description: 'Text of the step to compare before the program ran (or after it was changed)',
    },
    summary: {
        id: 'gui.dnclTracePrediction.summary',
        defaultMessage: 'Matched: {ok}  Different: {ng}',
        description: 'Count of the cells that matched and that were different',
    },
    allMatched: {
        id: 'gui.dnclTracePrediction.allMatched',
        defaultMessage: 'All matched. You read the program right.',
        description: 'Text when every predicted cell matched the run',
    },
    compareLegend: {
        id: 'gui.dnclTracePrediction.compareLegend',
        defaultMessage: 'Press an orange cell to light up the line that decided its value.',
        description: 'Legend under the compared table',
    },
    actual: {
        id: 'gui.dnclTracePrediction.actual',
        defaultMessage: 'Actual: {value}',
        description: 'The value of the run, written small in a cell that was different',
    },
    blank: {
        id: 'gui.dnclTracePrediction.blank',
        defaultMessage: '(blank)',
        description: 'Written for a blank value in a cell that was different',
    },
    decided: {
        id: 'gui.dnclTracePrediction.decided',
        defaultMessage:
            '{row} {name} was decided on the line {line} ({from} → {value}). Read the line lit up in the editor again.',
        description: 'Text after pressing a different cell: the line that decided the value',
    },
    decidedNoFrom: {
        id: 'gui.dnclTracePrediction.decidedNoFrom',
        defaultMessage:
            '{row} {name} was decided on the line {line} ({value}). Read the line lit up in the editor again.',
        description: 'Text after pressing a different cell whose value did not change in that row',
    },
    rowStart: {
        id: 'gui.dnclTracePrediction.rowStart',
        defaultMessage: 'At the start,',
        description: 'Name of the start row in the text of the line that decided a value',
    },
    rowEnd: {
        id: 'gui.dnclTracePrediction.rowEnd',
        defaultMessage: 'At the end,',
        description: 'Name of the end row in the text of the line that decided a value',
    },
    rowIteration: {
        id: 'gui.dnclTracePrediction.rowIteration',
        defaultMessage: 'In time {n},',
        description: 'Name of a time round of the loop in the text of the line that decided a value',
    },
    rowEndOfLoop: {
        id: 'gui.dnclTracePrediction.rowEndOfLoop',
        defaultMessage: 'At the end of the loop on line {loop},',
        description:
            'Name of the row of the lines between two loops one after another (loop: the line of the loop before them, as (06))',
    },
    rowIterationOfLoop: {
        id: 'gui.dnclTracePrediction.rowIterationOfLoop',
        defaultMessage: 'In time {n} of the loop on line {loop},',
        description:
            'Name of a time round of a loop, when another loop of the program has the same time (loop: the line of the loop, as (06))',
    },
    rowIterationRow: {
        id: 'gui.dnclTracePrediction.rowIterationRow',
        defaultMessage: 'In row {order} of time {n},',
        description:
            'Name of a row of a time round that has more than one row, as the lines before and after an inner loop (order: which of them, from 1)',
    },
    rowIterationRowOfLoop: {
        id: 'gui.dnclTracePrediction.rowIterationRowOfLoop',
        defaultMessage: 'In row {order} of time {n} of the loop on line {loop},',
        description:
            'Name of a row of a time round that has more than one row, when another loop of the program has the same time (order: which of the rows, from 1; loop: the line of the loop, as (06))',
    },
    rowLine: {
        id: 'gui.dnclTracePrediction.rowLine',
        defaultMessage: 'In row {n},',
        description: 'Name of a row without a loop in the text of the line that decided a value',
    },
    fixNote: {
        id: 'gui.dnclTracePrediction.fixNote',
        defaultMessage:
            'If you read the program wrong, fix the prediction. If the program is wrong, fix it and run it again.',
        description: 'Text of the step to fix',
    },
    fixPrediction: {
        id: 'gui.dnclTracePrediction.fixPrediction',
        defaultMessage: 'Fix the prediction',
        description: 'Button of the step to fix: go back to predicting',
    },
    fixRun: {
        id: 'gui.dnclTracePrediction.fixRun',
        defaultMessage: 'Run it again',
        description: 'Button of the step to fix: fix the program and run it again',
    },
    toFix: {
        id: 'gui.dnclTracePrediction.toFix',
        defaultMessage: 'Next: fix',
        description: 'Button that goes from comparing to fixing',
    },
    cellLabel: {
        id: 'gui.dnclTracePrediction.cellLabel',
        defaultMessage: '{row} {name}',
        description: 'Accessible name of an input of the table to predict',
    },
});

const isFilled = (prediction) =>
    !!prediction &&
    prediction.rows.some((row) => Object.values(row.cells).some((value) => String(value).trim() !== ''));

/**
 * The text of ② 実行する: what the program does now, and what to do next. Without a table to
 * predict it does not tell of comparing.
 * @param {object} state - The state of the panel.
 * @param {boolean} state.hasPrediction - Whether a table to predict was made.
 * @param {?object} state.trace - The trace table of the run (`{table, stale, running, interrupted,
 *     withoutLines}`).
 * @param {boolean} state.stepping - Whether the program waits after a line.
 * @param {boolean} state.asking - Whether a program waits for an input.
 * @returns {object} The message.
 */
const runNoteOf = ({ hasPrediction, trace, stepping, asking }) => {
    if (trace && trace.running) {
        // Also a line run by 「1 行進める」 waits for its input: the buttons to step do nothing then.
        if (asking) return messages.runNoteAsking;
        if (stepping) return hasPrediction ? messages.runNoteStepping : messages.runNoteSteppingNoPrediction;
        return hasPrediction ? messages.runNoteRunning : messages.runNoteRunningNoPrediction;
    }
    if (!trace || trace.stale) return hasPrediction ? messages.runNote : messages.runNoteNoPrediction;
    // The table has only the values up to there: it is not told as the result.
    if (trace.interrupted) return messages.runNoteInterrupted;
    if (hasPrediction && trace.table.rows.length === 0) return messages.runNoteRanNothing;
    // Why no line has its run count.
    if (trace.withoutLines) return messages.runNoteRanWithoutLines;
    return hasPrediction ? messages.runNoteRan : messages.runNoteRanNoPrediction;
};

const DnclTracePrediction = ({
    phase,
    prediction,
    trace,
    pickedRow,
    stepping,
    asking,
    onChange,
    onMake,
    onPhase,
    onPickLine,
}) => {
    const intl = useIntl();
    // The panel is made again when it is shown again: what to fill starts from the table made.
    const [fill, setFill] = useState(prediction ? prediction.shape.fill : 'all');
    const [decided, setDecided] = useState(null);
    const table = trace && !trace.stale ? trace.table : null;
    // The table of a run cut midway is shown, but not compared.
    const ran = !!(table && table.rows.length > 0) && !(trace.interrupted && !trace.running);

    const headOf = (column, shape) => {
        if (column.kind === 'label') {
            return intl.formatMessage(
                shape.mode === 'line' ? { id: 'gui.dnclTraceTable.line' } : { id: 'gui.dnclTraceTable.iteration' },
            );
        }
        if (column.kind === 'output') return intl.formatMessage({ id: 'gui.dnclTraceTable.output' });
        return columnHead(column);
    };
    const labelOf = (row, index) => {
        if (row.label.kind === 'start') return intl.formatMessage({ id: 'gui.dnclTraceTable.start' });
        if (row.label.kind === 'end') return intl.formatMessage({ id: 'gui.dnclTraceTable.end' });
        if (row.label.kind === 'line') return String(index + 1);
        return row.label.text || '';
    };
    const rowName = (row, index) => {
        if (row.label.kind === 'start') return intl.formatMessage(messages.rowStart);
        if (row.label.kind === 'line') return intl.formatMessage(messages.rowLine, { n: index + 1 });
        const loopLine = rowLoopLine(prediction.rows, index);
        const loop = loopLine === null ? null : lineLabel(loopLine);
        if (row.label.kind === 'end') {
            return intl.formatMessage(loop === null ? messages.rowEnd : messages.rowEndOfLoop, { loop });
        }
        const order = rowOrderInRound(prediction.rows, index);
        const values = { loop, order, n: row.label.text };
        if (order !== null) {
            return intl.formatMessage(
                loop === null ? messages.rowIterationRow : messages.rowIterationRowOfLoop,
                values,
            );
        }
        return intl.formatMessage(loop === null ? messages.rowIteration : messages.rowIterationOfLoop, values);
    };
    const nameOf = (column) =>
        column.kind === 'output' ? intl.formatMessage({ id: 'gui.dnclTraceTable.output' }) : columnHead(column);

    const handleStep = useCallback((e) => onPhase(e.currentTarget.getAttribute('data-step')), [onPhase]);
    const handleFill = useCallback((e) => setFill(e.currentTarget.value), []);
    const handleMake = useCallback(() => {
        setDecided(null);
        onMake(fill);
    }, [fill, onMake]);
    const handleInput = useCallback(
        (e) => {
            const row = Number(e.currentTarget.getAttribute('data-row'));
            const key = e.currentTarget.getAttribute('data-key');
            const value = e.currentTarget.value;
            onChange({
                ...prediction,
                rows: prediction.rows.map((r, index) =>
                    index === row ? { ...r, cells: { ...r.cells, [key]: value } } : r,
                ),
            });
        },
        [onChange, prediction],
    );
    const handleAddRow = useCallback(
        () => onChange({ ...prediction, rows: addPredictionRow(prediction.shape, prediction.rows) }),
        [onChange, prediction],
    );
    const handleRemoveRow = useCallback(
        () => onChange({ ...prediction, rows: removePredictionRow(prediction.shape, prediction.rows) }),
        [onChange, prediction],
    );
    const handleToRun = useCallback(() => onPhase('run'), [onPhase]);
    const handleToCompare = useCallback(() => {
        setDecided(null);
        onPhase('compare');
    }, [onPhase]);
    const handleToFix = useCallback(() => onPhase('fix'), [onPhase]);
    const handleFixPrediction = useCallback(() => {
        setDecided(null);
        onPhase('predict');
    }, [onPhase]);
    const handleFixRun = useCallback(() => {
        setDecided(null);
        onPhase('run');
    }, [onPhase]);

    const done = {
        predict: isFilled(prediction),
        run: ran,
        compare: phase === 'fix',
        fix: false,
    };

    const stepBar = (
        <div className={styles.steps} role="tablist" aria-label={intl.formatMessage(messages.steps)}>
            {STEPS.map((step, index) => (
                <button
                    key={step}
                    type="button"
                    role="tab"
                    className={classNames(styles.step, {
                        [styles.stepNow]: phase === step,
                        [styles.stepDone]: done[step] && phase !== step,
                    })}
                    aria-selected={String(phase === step)}
                    data-step={step}
                    data-done={String(!!done[step])}
                    data-testid="dncl-trace-step"
                    onClick={handleStep}
                >
                    <span className={styles.stepNumber} aria-hidden="true">
                        {done[step] && phase !== step ? '✓' : index + 1}
                    </span>
                    {intl.formatMessage(messages[step])}
                </button>
            ))}
        </div>
    );

    const makeForm = (
        <div className={styles.actions}>
            <fieldset className={styles.fill}>
                <legend>{intl.formatMessage(messages.fillLabel)}</legend>
                {['all', 'output'].map((value) => (
                    <label key={value} className={styles.fillOption}>
                        <input
                            type="radio"
                            name="dncl-trace-fill"
                            value={value}
                            checked={fill === value}
                            data-testid={`dncl-trace-fill-${value}`}
                            onChange={handleFill}
                        />
                        {intl.formatMessage(value === 'all' ? messages.fillAll : messages.fillOutput)}
                    </label>
                ))}
            </fieldset>
            <button
                type="button"
                className={classNames(styles.button, { [styles.buttonSecondary]: !!prediction })}
                data-testid="dncl-trace-make"
                onClick={handleMake}
            >
                {intl.formatMessage(prediction ? messages.remake : messages.make)}
            </button>
        </div>
    );

    const predictTable = (compared) => {
        const { shape, rows } = prediction;
        return (
            <div className={styles.scroller}>
                <table className={styles.table}>
                    <thead>
                        <tr>
                            {shape.columns.map((column) => (
                                <th key={column.key} scope="col">
                                    {headOf(column, shape)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, index) => (
                            // The rows of the table to predict are only added and taken at the end.
                            <tr
                                key={index}
                                className={classNames({ [styles.picked]: compared && index === pickedRow })}
                            >
                                {shape.columns.map((column) => {
                                    if (column.kind === 'label') {
                                        return (
                                            <td key={column.key} className={styles.labelCell}>
                                                {labelOf(row, index)}
                                            </td>
                                        );
                                    }
                                    const given = givenValue(shape, row, column);
                                    if (given !== null) {
                                        return (
                                            <td
                                                key={column.key}
                                                className={styles.given}
                                                data-testid="dncl-trace-given"
                                            >
                                                {given}
                                            </td>
                                        );
                                    }
                                    const mine = row.cells[column.key] || '';
                                    if (!compared) {
                                        return (
                                            <td key={column.key}>
                                                <input
                                                    className={styles.predictInput}
                                                    value={mine}
                                                    data-row={index}
                                                    data-key={column.key}
                                                    data-testid="dncl-trace-predict-input"
                                                    aria-label={intl.formatMessage(messages.cellLabel, {
                                                        row: rowName(row, index),
                                                        name: nameOf(column),
                                                    })}
                                                    onChange={handleInput}
                                                />
                                            </td>
                                        );
                                    }
                                    const result = compared.cells[index][column.key];
                                    const blank = intl.formatMessage(messages.blank);
                                    if (result.status === 'ok') {
                                        return (
                                            <td
                                                key={column.key}
                                                className={styles.ok}
                                                data-status="ok"
                                                data-testid="dncl-trace-compare-cell"
                                            >
                                                {mine} ✓
                                            </td>
                                        );
                                    }
                                    const pick = () => {
                                        if (!result.line) return;
                                        onPickLine(result.line, index);
                                        setDecided(
                                            intl.formatMessage(
                                                result.from === null ? messages.decidedNoFrom : messages.decided,
                                                {
                                                    row: rowName(row, index),
                                                    name: nameOf(column),
                                                    line: lineLabel(result.line),
                                                    from: result.from || blank,
                                                    value: result.actual || blank,
                                                },
                                            ),
                                        );
                                    };
                                    return (
                                        <td
                                            key={column.key}
                                            className={styles.ng}
                                            data-status="ng"
                                            data-testid="dncl-trace-compare-cell"
                                            tabIndex={0}
                                            // eslint-disable-next-line react/jsx-no-bind
                                            onClick={pick}
                                            // eslint-disable-next-line react/jsx-no-bind
                                            onKeyDown={(e) => {
                                                if (e.key !== 'Enter' && e.key !== ' ') return;
                                                e.preventDefault();
                                                pick();
                                            }}
                                        >
                                            {mine || blank}
                                            <small className={styles.actual}>
                                                {intl.formatMessage(messages.actual, {
                                                    value: result.actual || blank,
                                                })}
                                            </small>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    };

    let pane;
    if (phase === 'predict') {
        pane = (
            <>
                {prediction && (
                    <>
                        <p className={styles.note}>
                            {intl.formatMessage(
                                prediction.shape.fill === 'output'
                                    ? messages.predictNoteOutput
                                    : messages.predictNoteAll,
                            )}
                        </p>
                        {predictTable(null)}
                        <div className={styles.actions}>
                            <button
                                type="button"
                                className={classNames(styles.button, styles.buttonSecondary)}
                                data-testid="dncl-trace-add-row"
                                onClick={handleAddRow}
                            >
                                {intl.formatMessage(messages.addRow)}
                            </button>
                            <button
                                type="button"
                                className={classNames(styles.button, styles.buttonSecondary)}
                                data-testid="dncl-trace-remove-row"
                                onClick={handleRemoveRow}
                            >
                                {intl.formatMessage(messages.removeRow)}
                            </button>
                            <button
                                type="button"
                                className={styles.button}
                                data-testid="dncl-trace-to-run"
                                onClick={handleToRun}
                            >
                                {intl.formatMessage(messages.toRun)}
                            </button>
                        </div>
                    </>
                )}
                {makeForm}
            </>
        );
    } else if (phase === 'run') {
        // The columns are the ones of the table to predict, in its order, to read the two side by side.
        const shownTrace =
            trace && prediction
                ? { ...trace, table: traceTableInPredictionOrder(trace.table, prediction.shape) }
                : trace;
        pane = (
            <>
                <p className={styles.note} data-testid="dncl-trace-run-note">
                    {intl.formatMessage(runNoteOf({ hasPrediction: !!prediction, trace, stepping, asking }))}
                </p>
                <DnclTraceTable trace={shownTrace} pickedRow={pickedRow} onPickLine={onPickLine} embedded />
                {prediction && (
                    <div className={styles.actions}>
                        <button
                            type="button"
                            className={styles.button}
                            disabled={!ran}
                            data-testid="dncl-trace-to-compare"
                            onClick={handleToCompare}
                        >
                            {intl.formatMessage(messages.toCompare)}
                        </button>
                    </div>
                )}
            </>
        );
    } else if (phase === 'compare') {
        if (!prediction) {
            pane = <p className={styles.note}>{intl.formatMessage(messages.noPrediction)}</p>;
        } else if (ran) {
            const compared = comparePrediction(prediction.shape, prediction.rows, table);
            pane = (
                <>
                    <p className={styles.note} data-testid="dncl-trace-summary">
                        {compared.ng === 0
                            ? intl.formatMessage(messages.allMatched)
                            : intl.formatMessage(messages.summary, { ok: compared.ok, ng: compared.ng })}
                    </p>
                    {predictTable(compared)}
                    {decided && (
                        <p className={styles.decided} data-testid="dncl-trace-decided">
                            {decided}
                        </p>
                    )}
                    {compared.ng > 0 && <p className={styles.legend}>{intl.formatMessage(messages.compareLegend)}</p>}
                    <div className={styles.actions}>
                        <button
                            type="button"
                            className={styles.button}
                            data-testid="dncl-trace-to-fix"
                            onClick={handleToFix}
                        >
                            {intl.formatMessage(messages.toFix)}
                        </button>
                    </div>
                </>
            );
        } else {
            pane = <p className={styles.note}>{intl.formatMessage(messages.notRunYet)}</p>;
        }
    } else {
        pane = (
            <>
                <p className={styles.note}>{intl.formatMessage(messages.fixNote)}</p>
                <div className={styles.actions}>
                    <button
                        type="button"
                        className={styles.button}
                        data-testid="dncl-trace-fix-prediction"
                        onClick={handleFixPrediction}
                    >
                        {intl.formatMessage(messages.fixPrediction)}
                    </button>
                    <button
                        type="button"
                        className={classNames(styles.button, styles.buttonSecondary)}
                        data-testid="dncl-trace-fix-run"
                        onClick={handleFixRun}
                    >
                        {intl.formatMessage(messages.fixRun)}
                    </button>
                </div>
            </>
        );
    }

    return (
        <div className={styles.trace} data-testid="dncl-trace-prediction" data-phase={phase}>
            {stepBar}
            <div className={styles.body}>{pane}</div>
        </div>
    );
};

DnclTracePrediction.propTypes = {
    phase: PropTypes.oneOf(STEPS).isRequired,
    prediction: PropTypes.shape({
        shape: PropTypes.object,
        rows: PropTypes.arrayOf(PropTypes.object),
    }),
    trace: PropTypes.shape({
        table: PropTypes.object,
        stale: PropTypes.bool,
        // The program goes on (it runs, or waits after a line or for an input).
        running: PropTypes.bool,
        // The table was cut before the program ended (the Japanese tab was left meanwhile).
        interrupted: PropTypes.bool,
        // No block of the program has a Japanese line: no line has its run count.
        withoutLines: PropTypes.bool,
    }),
    pickedRow: PropTypes.number,
    // The program run one line at a time waits after a line (「1 行進める」「最後まで」).
    stepping: PropTypes.bool,
    // A program waits for an input (`useRuntimeAsking`).
    asking: PropTypes.bool,
    onChange: PropTypes.func.isRequired,
    onMake: PropTypes.func.isRequired,
    onPhase: PropTypes.func.isRequired,
    onPickLine: PropTypes.func.isRequired,
};

export { STEPS };
export default DnclTracePrediction;
