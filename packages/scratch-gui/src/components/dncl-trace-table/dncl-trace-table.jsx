// === Smalruby: This file is Smalruby-specific (trace table of the Japanese tab) ===
//
// The changes of the variables of the last run of the Japanese program, in the form of the table a
// learner fills by hand in the common test (docs/dncl/design.md, "8. トレースと実行回数"). The rows
// are made by `dnclTraceTable` (src/lib/dncl/dncl-trace-table.js); pressing a row lights up the row
// and its line in the editor. Rows of a loop often share a line (the last line that ran in that time
// round), so the row pressed is told by its place, not by its line.
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { columnHead } from '../../lib/dncl/dncl-trace-table';
import styles from './dncl-trace-table.css';

const messages = defineMessages({
    label: {
        id: 'gui.dnclTraceTable.label',
        defaultMessage: 'Trace table',
        description: 'Accessible name of the trace table of the Japanese tab',
    },
    iteration: {
        id: 'gui.dnclTraceTable.iteration',
        defaultMessage: 'Time',
        description: 'Head of the column of the trace table that tells the time round of the loop',
    },
    line: {
        id: 'gui.dnclTraceTable.line',
        defaultMessage: 'Line',
        description: 'Head of the column of the trace table that tells the line, when there is no loop',
    },
    output: {
        id: 'gui.dnclTraceTable.output',
        defaultMessage: 'Shown',
        description: 'Head of the column of the trace table that tells what the program showed',
    },
    start: {
        id: 'gui.dnclTraceTable.start',
        defaultMessage: 'Start',
        description: 'Label of the row of the trace table with the values before the loop',
    },
    end: {
        id: 'gui.dnclTraceTable.end',
        defaultMessage: 'End',
        description: 'Label of the row of the trace table with the values after the loop',
    },
    notRun: {
        id: 'gui.dnclTraceTable.notRun',
        defaultMessage: 'Not run yet. Press ▶ Run, and the changes of the variables come here.',
        description: 'Text of the trace table of the Japanese tab before the program ran',
    },
    noChanges: {
        id: 'gui.dnclTraceTable.noChanges',
        defaultMessage: 'No line changed a value or showed something.',
        description: 'Text of the trace table of the Japanese tab when the run changed nothing',
    },
    noChangesYet: {
        id: 'gui.dnclTraceTable.noChangesYet',
        defaultMessage: 'No line has changed a value or shown something yet.',
        description:
            'Text of the trace table of the Japanese tab while the program runs (or waits after a line) and no line has changed anything yet',
    },
    stale: {
        id: 'gui.dnclTraceTable.stale',
        defaultMessage: 'The program has changed. Run it again to make the table new.',
        description: 'Text over the trace table after the program was changed, until the next run',
    },
    truncated: {
        id: 'gui.dnclTraceTable.truncated',
        defaultMessage: 'The run was long: the table has only its first part.',
        description: 'Text under the trace table when the run had too many steps for the table',
    },
    legend: {
        id: 'gui.dnclTraceTable.legend',
        defaultMessage: 'Bold: the values that changed in that row. Press a row to light up its line in the editor.',
        description: 'Legend under the trace table of the Japanese tab',
    },
});

const DnclTraceTable = ({ trace, pickedRow, onPickLine, embedded }) => {
    const intl = useIntl();
    const handleRowClick = useCallback(
        (e) => {
            const line = Number(e.currentTarget.getAttribute('data-line'));
            const row = Number(e.currentTarget.getAttribute('data-row'));
            if (line && onPickLine) onPickLine(line, row);
        },
        [onPickLine],
    );
    const handleRowKeyDown = useCallback(
        (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            handleRowClick(e);
        },
        [handleRowClick],
    );

    const table = trace ? trace.table : null;
    const headOf = (column) => {
        if (column.kind === 'label') {
            return intl.formatMessage(table.mode === 'line' ? messages.line : messages.iteration);
        }
        if (column.kind === 'output') return intl.formatMessage(messages.output);
        return columnHead(column);
    };
    const labelOf = (row) => {
        if (row.label.kind === 'start') return intl.formatMessage(messages.start);
        if (row.label.kind === 'end') return intl.formatMessage(messages.end);
        return row.label.text || '';
    };

    let body;
    if (!table) {
        body = (
            <p className={styles.note} data-testid="dncl-trace-empty">
                {intl.formatMessage(messages.notRun)}
            </p>
        );
    } else if (table.rows.length === 0) {
        let note = messages.noChanges;
        if (trace.stale) note = messages.notRun;
        else if (trace.running || trace.interrupted) note = messages.noChangesYet;
        body = (
            <p className={styles.note} data-testid="dncl-trace-empty">
                {intl.formatMessage(note)}
            </p>
        );
    } else {
        body = (
            <>
                <div className={styles.scroller}>
                    <table className={styles.table} aria-label={intl.formatMessage(messages.label)}>
                        <thead>
                            <tr>
                                {table.columns.map((column) => (
                                    <th key={column.key} scope="col">
                                        {headOf(column)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {table.rows.map((row, index) => (
                                <tr
                                    // The rows of a run do not move: their order is their key.
                                    key={index}
                                    className={classNames(styles.row, {
                                        [styles.picked]: index === pickedRow,
                                    })}
                                    data-line={row.line || ''}
                                    data-row={index}
                                    data-picked={String(index === pickedRow)}
                                    data-testid="dncl-trace-row"
                                    tabIndex={row.line ? 0 : -1}
                                    onClick={handleRowClick}
                                    onKeyDown={handleRowKeyDown}
                                >
                                    {table.columns.map((column) => {
                                        const value = row.cells[column.key];
                                        if (column.kind === 'label') {
                                            return (
                                                <td key={column.key} className={styles.labelCell}>
                                                    {labelOf(row)}
                                                </td>
                                            );
                                        }
                                        return (
                                            <td
                                                key={column.key}
                                                className={classNames({
                                                    [styles.changed]: value.changed,
                                                    [styles.same]: !value.changed && value.text !== '',
                                                })}
                                                data-changed={String(!!value.changed)}
                                            >
                                                {value.text}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {trace.truncated && (
                    <p className={styles.note} data-testid="dncl-trace-truncated">
                        {intl.formatMessage(messages.truncated)}
                    </p>
                )}
                <p className={styles.legend}>{intl.formatMessage(messages.legend)}</p>
            </>
        );
    }

    return (
        <div
            className={embedded ? styles.embedded : styles.trace}
            data-testid="dncl-trace"
            data-stale={String(!!(trace && trace.stale))}
        >
            {trace && trace.stale && table && table.rows.length > 0 && (
                <p className={styles.staleNote} data-testid="dncl-trace-stale">
                    {intl.formatMessage(messages.stale)}
                </p>
            )}
            {embedded ? body : <div className={styles.body}>{body}</div>}
        </div>
    );
};

DnclTraceTable.propTypes = {
    trace: PropTypes.shape({
        table: PropTypes.shape({
            mode: PropTypes.string,
            columns: PropTypes.arrayOf(PropTypes.object),
            rows: PropTypes.arrayOf(PropTypes.object),
        }),
        stale: PropTypes.bool,
        truncated: PropTypes.bool,
        // The program goes on (it runs, or waits after a line): the table is of the run so far.
        running: PropTypes.bool,
        // The table was cut before the program ended.
        interrupted: PropTypes.bool,
    }),
    pickedRow: PropTypes.number,
    onPickLine: PropTypes.func,
    // Inside the steps of the prediction (dncl-trace-prediction.jsx): no frame of its own.
    embedded: PropTypes.bool,
};

export default DnclTraceTable;
