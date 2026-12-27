import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { defineMessages, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { useStripLinkFocus } from '../../lib/use-strip-link-focus.js';
import {
    addSmalrubyConsoleChart,
    addSmalrubyConsoleLine,
    addSmalrubyConsoleWarning,
    CONSOLE_LINE_KINDS,
    clearSmalrubyConsole,
    setSmalrubyConsoleVisible,
} from '../../reducers/smalruby-console.js';
import { ConsoleChart } from './smalruby-console-chart.jsx';
import { useSmalrubyConsoleSlot } from './smalruby-console-slot.jsx';
import styles from './smalruby-console.css';

// The runtime event the console extension emits for each printed line
// (SmalrubyConsoleBlocks.PRINT_EVENT in scratch-vm).
const PRINT_EVENT = 'SMALRUBY_CONSOLE_PRINT';
// The runtime event the console extension emits for each chart it draws, with the data of the
// chart (SmalrubyConsoleBlocks.CHART_EVENT in scratch-vm, issue #3694).
const CHART_EVENT = 'SMALRUBY_CONSOLE_CHART';
// The event the Japanese tab emits when its run button starts the program, so
// that the lines are cleared as by the green flag (Issue #2557, B17-4).
const CLEAR_EVENT = 'SMALRUBY_CONSOLE_CLEAR';
// The event the Japanese tab emits for a runtime warning of the program (docs/dncl/README.md):
// `{key, text, line, label}`. The console puts the same key on one row, with a count.
const WARNING_EVENT = 'SMALRUBY_CONSOLE_WARNING';
// The event the console emits when the line number of a warning is pressed: the Japanese tab
// moves the editor to that line.
const GO_TO_LINE_EVENT = 'SMALRUBY_CONSOLE_GO_TO_LINE';

const stopPropagation = (e) => e.stopPropagation();

const messages = defineMessages({
    title: {
        id: 'gui.smalrubyConsole.title',
        defaultMessage: 'Console',
        description: 'Title of the console shown in place of the stage',
    },
    clear: {
        id: 'gui.smalrubyConsole.clear',
        defaultMessage: 'Clear',
        description: 'Button that clears the lines of the console',
    },
    close: {
        id: 'gui.smalrubyConsole.close',
        defaultMessage: 'Back to the stage',
        description: 'Button that hides the console and shows the stage again',
    },
    inputLabel: {
        id: 'gui.smalrubyConsole.inputLabel',
        defaultMessage: 'Type the answer and press Enter',
        description: 'Label of the field where the answer to the console input is typed',
    },
    empty: {
        id: 'gui.smalrubyConsole.empty',
        defaultMessage: 'What the program prints appears here.',
        description: 'Shown in the console before anything is printed',
    },
    warning: {
        id: 'gui.smalrubyConsole.warning',
        defaultMessage: 'Warning',
        description: 'Read out for the mark of a runtime warning in the console',
    },
    warningCount: {
        id: 'gui.smalrubyConsole.warningCount',
        defaultMessage: ' ({count, plural, one {{count} time} other {{count} times}})',
        description: 'How many times the same runtime warning happened in a run',
    },
    goToLine: {
        id: 'gui.smalrubyConsole.goToLine',
        defaultMessage: 'Go to line {label}',
        description: 'Label of the line number of a runtime warning, which moves the editor to the line',
    },
});

/**
 * Keeps the lines of the console from the VM: the printed lines and the runtime
 * warnings, cleared when the green flag or the run button of the Japanese tab starts
 * the project. Mounted with the stage, shown or not.
 * @param {?object} vm - The VM.
 * @param {Function} onLine - Adds a printed line.
 * @param {Function} onWarning - Adds a runtime warning.
 * @param {Function} onClear - Clears the lines.
 * @param {Function} onChart - Adds a chart.
 */
const useConsoleLines = (vm, onLine, onWarning, onClear, onChart) => {
    useEffect(() => {
        const runtime = vm && vm.runtime;
        if (!runtime || typeof runtime.on !== 'function') return () => {};
        const handlePrint = (text) => onLine(text);
        runtime.on(PRINT_EVENT, handlePrint);
        runtime.on(CHART_EVENT, onChart);
        runtime.on(WARNING_EVENT, onWarning);
        runtime.on('PROJECT_START', onClear);
        runtime.on(CLEAR_EVENT, onClear);
        return () => {
            runtime.removeListener(PRINT_EVENT, handlePrint);
            runtime.removeListener(CHART_EVENT, onChart);
            runtime.removeListener(WARNING_EVENT, onWarning);
            runtime.removeListener('PROJECT_START', onClear);
            runtime.removeListener(CLEAR_EVENT, onClear);
        };
    }, [vm, onLine, onWarning, onClear, onChart]);
};

/**
 * A runtime warning of the Japanese mode: the mark, the line number (pressed, the editor
 * moves to the line), the words and how many times it happened in the run.
 * @param {object} props - The props.
 * @param {object} props.line - The warning row.
 * @param {Function} props.onGoToLine - Moves the editor to a line.
 * @returns {React.ReactElement} The row.
 */
const WarningLine = ({ line, onGoToLine }) => {
    const intl = useIntl();
    const handleGoToLine = useCallback(() => onGoToLine(line.line), [line.line, onGoToLine]);
    return (
        <div
            className={classNames(styles.line, styles.warningLine)}
            data-kind="warning"
            data-testid="smalruby-console-warning"
        >
            <span aria-label={intl.formatMessage(messages.warning)} className={styles.warningMark} role="img">
                {'⚠'}
            </span>
            {line.line ? (
                <button
                    aria-label={intl.formatMessage(messages.goToLine, { label: line.label || String(line.line) })}
                    className={styles.warningLineNumber}
                    data-testid="smalruby-console-warning-line"
                    onClick={handleGoToLine}
                    type="button"
                >
                    {line.label || line.line}
                </button>
            ) : null}
            <span className={styles.warningText}>
                {line.text}
                {line.count > 1 ? (
                    <span className={styles.warningCount} data-testid="smalruby-console-warning-count">
                        {intl.formatMessage(messages.warningCount, { count: String(line.count) })}
                    </span>
                ) : null}
            </span>
        </div>
    );
};

WarningLine.propTypes = {
    line: PropTypes.shape({
        count: PropTypes.number,
        label: PropTypes.string,
        line: PropTypes.number,
        text: PropTypes.string,
    }).isRequired,
    onGoToLine: PropTypes.func.isRequired,
};

/**
 * The console shown in place of the stage (docs/extension-smalruby-console/README.md):
 * the printed lines from the top, and a field for the answer while the program
 * waits for one (`入力する` or `聞いて待つ`). The stage's own question field is
 * hidden while the console is shown, so the answer is typed here. In the editor the
 * console fills the right column instead, in place of the stage and the sprites (a portal
 * into its place), without the button back to the stage (the `>_` button is there). In the
 * Japanese tab, whose column waits for the console even while it is hidden, it comes out
 * while the program waits for an answer, so that the program does not stop unanswered; in
 * the other tabs the stage asks as usual while the console is hidden.
 * @param {object} props - The props.
 * @param {boolean} props.inColumn - Whether to fill the right column of the editor.
 * @param {Array<{text: string, kind: string}>} props.lines - The lines.
 * @param {?string} props.question - The question the program waits on (null when none).
 * @param {boolean} props.visible - Whether the console is shown.
 * @param {?object} props.vm - The VM.
 * @param {Function} props.onAddChart - Adds a chart the program drew.
 * @param {Function} props.onAddLine - Adds a line.
 * @param {Function} props.onAddWarning - Adds a runtime warning, or counts it again.
 * @param {Function} props.onClear - Clears the lines.
 * @param {Function} props.onClose - Hides the console.
 * @param {Function} props.onQuestionAnswered - Answers the question.
 * @param {Function} props.onShow - Shows the console.
 * @returns {?React.ReactElement} The console, or null while hidden.
 */
const SmalrubyConsole = ({
    inColumn,
    lines,
    question,
    visible,
    vm,
    onAddChart,
    onAddLine,
    onAddWarning,
    onClear,
    onClose,
    onQuestionAnswered,
    onShow,
}) => {
    const intl = useIntl();
    const columnSlot = useSmalrubyConsoleSlot();
    const slot = inColumn ? columnSlot : null;
    const [answer, setAnswer] = useState('');
    const linesRef = useRef(null);
    const inputRef = useRef(null);
    const asking = question !== null && typeof question !== 'undefined';

    const handleLine = useCallback((text) => onAddLine(text, CONSOLE_LINE_KINDS.output), [onAddLine]);
    useConsoleLines(vm, handleLine, onAddWarning, onClear, onAddChart);
    const handleGoToLine = useCallback(
        (lineNumber) => {
            if (vm && vm.runtime) vm.runtime.emit(GO_TO_LINE_EVENT, lineNumber);
        },
        [vm],
    );

    useEffect(() => {
        if (visible && linesRef.current) linesRef.current.scrollTop = linesRef.current.scrollHeight;
    }, [visible, lines, asking]);

    useEffect(() => {
        if (visible && asking && inputRef.current) inputRef.current.focus();
    }, [visible, asking]);

    useEffect(() => {
        if (slot && asking && !visible) onShow();
    }, [slot, asking, visible]);

    const handleChange = useCallback((e) => setAnswer(e.target.value), []);
    const handleKeyDown = useCallback(
        (e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onAddLine(answer, CONSOLE_LINE_KINDS.input);
            setAnswer('');
            onQuestionAnswered(answer);
        },
        [answer, onAddLine, onQuestionAnswered],
    );

    // the button back to the stage goes away with the console; `>_` goes away too without the console extension
    const { linkRef: closeRef, notePress } = useStripLinkFocus(
        'smalruby-console-button',
        'stage-header-unfullscreen',
    );
    const handleClose = useCallback(
        (e) => {
            notePress(e);
            onClose();
        },
        [notePress, onClose],
    );

    if (!visible) return null;
    const content = (
        <div
            className={classNames(styles.console, { [styles.inColumn]: slot })}
            data-testid="smalruby-console"
            // The stage around it in the React tree takes a double click for itself.
            onDoubleClick={stopPropagation}
        >
            <div className={styles.header}>
                <span className={styles.title}>{intl.formatMessage(messages.title)}</span>
                <button
                    className={styles.headerButton}
                    data-testid="smalruby-console-clear"
                    onClick={onClear}
                    type="button"
                >
                    {intl.formatMessage(messages.clear)}
                </button>
                {slot ? null : (
                    <button
                        className={styles.headerButton}
                        data-testid="smalruby-console-close"
                        onClick={handleClose}
                        ref={closeRef}
                        type="button"
                    >
                        {intl.formatMessage(messages.close)}
                    </button>
                )}
            </div>
            <div className={styles.lines} data-testid="smalruby-console-lines" ref={linesRef}>
                {lines.length === 0 && !asking ? (
                    <div className={styles.empty}>{intl.formatMessage(messages.empty)}</div>
                ) : null}
                {lines.map((line, index) =>
                    // The lines are only ever added at the end or all cleared.
                    line.kind === CONSOLE_LINE_KINDS.chart ? (
                        <ConsoleChart chart={line.chart} key={index} />
                    ) : line.kind === CONSOLE_LINE_KINDS.warning ? (
                        // The lines are only ever added at the end or all cleared.
                        <WarningLine key={index} line={line} onGoToLine={handleGoToLine} />
                    ) : (
                        <div
                            className={classNames(styles.line, { [styles.inputLine]: line.kind === 'input' })}
                            data-kind={line.kind}
                            data-testid="smalruby-console-line"
                            // The lines are only ever added at the end or all cleared.
                            key={index}
                        >
                            {line.text}
                        </div>
                    ),
                )}
                {asking ? (
                    <div className={styles.inputRow}>
                        {question ? <span className={styles.prompt}>{question}</span> : null}
                        <span aria-hidden="true" className={styles.caret}>
                            {'>'}
                        </span>
                        <input
                            aria-label={intl.formatMessage(messages.inputLabel)}
                            className={styles.input}
                            data-testid="smalruby-console-input"
                            onChange={handleChange}
                            onKeyDown={handleKeyDown}
                            ref={inputRef}
                            type="text"
                            value={answer}
                        />
                    </div>
                ) : null}
            </div>
        </div>
    );
    return slot ? ReactDOM.createPortal(content, slot) : content;
};

SmalrubyConsole.propTypes = {
    inColumn: PropTypes.bool,
    lines: PropTypes.arrayOf(
        PropTypes.shape({
            count: PropTypes.number,
            kind: PropTypes.string,
            chart: PropTypes.object,
            label: PropTypes.string,
            line: PropTypes.number,
            text: PropTypes.string,
        }),
    ).isRequired,
    onAddChart: PropTypes.func,
    onAddLine: PropTypes.func.isRequired,
    onAddWarning: PropTypes.func,
    onClear: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    onQuestionAnswered: PropTypes.func,
    onShow: PropTypes.func,
    question: PropTypes.string,
    visible: PropTypes.bool.isRequired,
    vm: PropTypes.object,
};

SmalrubyConsole.defaultProps = {
    inColumn: false,
    onAddChart: () => {},
    onAddWarning: () => {},
    onQuestionAnswered: () => {},
    onShow: () => {},
    question: null,
};

const mapStateToProps = (state) => ({
    lines: state.scratchGui.smalrubyConsole.lines,
    visible: state.scratchGui.smalrubyConsole.visible,
});

const mapDispatchToProps = (dispatch) => ({
    onAddChart: (chart) => dispatch(addSmalrubyConsoleChart(chart)),
    onAddLine: (text, kind) => dispatch(addSmalrubyConsoleLine(text, kind)),
    onAddWarning: (warning) => dispatch(addSmalrubyConsoleWarning(warning)),
    onClear: () => dispatch(clearSmalrubyConsole()),
    onClose: () => dispatch(setSmalrubyConsoleVisible(false)),
    onShow: () => dispatch(setSmalrubyConsoleVisible(true)),
});

export { CHART_EVENT, CLEAR_EVENT, GO_TO_LINE_EVENT, PRINT_EVENT, SmalrubyConsole, WARNING_EVENT };
export default connect(mapStateToProps, mapDispatchToProps)(SmalrubyConsole);
