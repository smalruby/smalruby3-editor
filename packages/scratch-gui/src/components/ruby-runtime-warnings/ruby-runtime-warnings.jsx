// === Smalruby: This file is Smalruby-specific (the panel of the runtime warnings of the Ruby tab) ===
//
// The panel under the editor of the Ruby tab (docs/design-system/components/runtime-warnings.md):
// one row for the same check on the same line of the same sprite, with a count. Pressing the tag
// of the sprite or the line goes to that line, selecting the sprite when the editor shows another.
// "▸ そのときの値" opens the values the block read and the methods it was called from under the row.
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import styles from './ruby-runtime-warnings.css';

/**
 * Whether the panel grows to its most height (`$size-runtime-panel-max`): it has 4 rows or more, or
 * the values at that time of a row are open.
 * @param {?Array<object>} rows - The rows.
 * @param {Array<string>} [openKeys] - The keys of the rows whose values are open.
 * @returns {boolean} true for the tall panel.
 */
const isTallPanel = (rows, openKeys = []) =>
    Boolean(rows) && (rows.length > 3 || rows.some((row) => row.details && openKeys.includes(row.key)));

const messages = defineMessages({
    title: {
        id: 'gui.rubyRuntimeWarnings.title',
        defaultMessage: 'Runtime warnings',
        description: 'The title of the panel of the runtime warnings under the editor of the Ruby tab',
    },
    none: {
        id: 'gui.rubyRuntimeWarnings.none',
        defaultMessage: 'No warnings.',
        description: 'Shown in the panel of the runtime warnings of the Ruby tab when the run has no warnings',
    },
    line: {
        id: 'gui.rubyRuntimeWarnings.line',
        defaultMessage: 'line {line}',
        description: 'The line of a runtime warning in the panel of the Ruby tab, such as "line 5"',
    },
    stage: {
        id: 'gui.rubyRuntimeWarnings.stage',
        defaultMessage: 'Stage',
        description: 'The tag of a runtime warning of the stage in the panel of the Ruby tab',
    },
    goTo: {
        id: 'gui.rubyRuntimeWarnings.goTo',
        defaultMessage: 'Go to line {line} of {sprite}',
        description: 'The tooltip of a runtime warning in the panel of the Ruby tab',
    },
    showValues: {
        id: 'gui.rubyRuntimeWarnings.showValues',
        defaultMessage: 'Values at that time',
        description:
            'The button of a runtime warning of the Ruby tab that opens the values of the variables when the warning was told, and the title of what it opens',
    },
    hideValues: {
        id: 'gui.rubyRuntimeWarnings.hideValues',
        defaultMessage: 'Hide the values',
        description: 'The button of a runtime warning of the Ruby tab that closes the values it opened',
    },
    callers: {
        id: 'gui.rubyRuntimeWarnings.callers',
        defaultMessage: 'Called from (innermost first)',
        description:
            'The title of the methods a runtime warning of the Ruby tab was called from, the innermost method first',
    },
    listLength: {
        id: 'gui.rubyRuntimeWarnings.listLength',
        defaultMessage: '{value} ({count} items)',
        description:
            'The value of a list in the values of a runtime warning of the Ruby tab, such as "[1, 2] (2 items)"',
    },
    callersOmitted: {
        id: 'gui.rubyRuntimeWarnings.callersOmitted',
        defaultMessage: '… {count} more calls',
        description:
            'In the methods a runtime warning of the Ruby tab was called from, the outer calls left out when a method called itself many times',
    },
    callerAt: {
        id: 'gui.rubyRuntimeWarnings.callerAt',
        defaultMessage: '{code}  line {line}',
        description:
            'A method a runtime warning of the Ruby tab was called from: its line of Ruby and the number of the line, such as "def accuracy(hits, shots)  line 4"',
    },
});

/**
 * The words of a warning, with the expression it starts with in the font of the code.
 * @param {object} props - The props.
 * @param {string} props.text - The words.
 * @param {?string} props.expression - The expression the words start with.
 * @returns {React.ReactElement} The words.
 */
const WarningText = ({ text, expression }) => {
    if (!expression) return <span className={styles.text}>{text}</span>;
    return (
        <span className={styles.text}>
            <code className={styles.expression}>{expression}</code>
            {text.slice(expression.length)}
        </span>
    );
};

WarningText.propTypes = {
    text: PropTypes.string.isRequired,
    expression: PropTypes.string,
};

/**
 * The values the block read when the warning was told, and the lines it was called from.
 * @param {object} props - The props.
 * @param {object} props.details - The details of the row (`values` and `callers`).
 * @returns {React.ReactElement} The details.
 */
const WarningDetails = ({ details }) => {
    const intl = useIntl();
    return (
        <div className={styles.details} data-testid="ruby-runtime-warning-details">
            {details.values.length > 0 && (
                <React.Fragment>
                    <div className={styles.detailsTitle}>{intl.formatMessage(messages.showValues)}</div>
                    <table className={styles.values}>
                        <tbody>
                            {/* Two calls of a method in a line have the same name: key by the place. */}
                            {details.values.map(({ name, value, length }, index) => (
                                <tr key={index}>
                                    <td>{name}</td>
                                    <td>
                                        {length === null
                                            ? value
                                            : intl.formatMessage(messages.listLength, { value, count: length })}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </React.Fragment>
            )}
            {details.callers.length > 0 && (
                <React.Fragment>
                    <div className={styles.detailsTitle}>{intl.formatMessage(messages.callers)}</div>
                    <ol className={styles.callers}>
                        {/* A method that calls itself has the same line more than once: key by the place. */}
                        {details.callers.map(({ code, line, omitted }, index) => (
                            <li key={index}>
                                {omitted
                                    ? intl.formatMessage(messages.callersOmitted, { count: omitted })
                                    : intl.formatMessage(messages.callerAt, { code, line })}
                            </li>
                        ))}
                    </ol>
                </React.Fragment>
            )}
        </div>
    );
};

const DETAILS_SHAPE = PropTypes.shape({
    values: PropTypes.arrayOf(
        PropTypes.shape({
            name: PropTypes.string.isRequired,
            value: PropTypes.string.isRequired,
            length: PropTypes.number,
        }),
    ).isRequired,
    callers: PropTypes.arrayOf(
        PropTypes.oneOfType([
            PropTypes.shape({ code: PropTypes.string.isRequired, line: PropTypes.number.isRequired }),
            PropTypes.shape({ omitted: PropTypes.number.isRequired }),
        ]),
    ).isRequired,
});

WarningDetails.propTypes = {
    details: DETAILS_SHAPE.isRequired,
};

/**
 * A row of the panel.
 * @param {object} props - The props.
 * @param {object} props.row - The row.
 * @param {string} props.sprite - The name on the tag of the sprite.
 * @param {boolean} props.other - Whether the editor shows another sprite.
 * @param {function(string): void} props.onGoToRow - Goes to the line of a row.
 * @param {boolean} props.open - Whether its values at that time are open.
 * @param {function(string): void} props.onToggleValues - Opens or closes the values of a row.
 * @returns {React.ReactElement} The row.
 */
const WarningRow = ({ row, sprite, other, onGoToRow, open, onToggleValues }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onGoToRow(row.key), [onGoToRow, row.key]);
    const handleToggle = useCallback(() => onToggleValues(row.key), [onToggleValues, row.key]);
    const canGo = Boolean(row.line);
    // A warning without a line still selects its sprite when the editor shows another one.
    const canSelect = canGo || other;
    return (
        <li
            className={styles.row}
            data-testid="ruby-runtime-warning-row"
            data-sprite={sprite}
            data-line={row.line || ''}
        >
            <span className={styles.rowMark} aria-hidden="true">
                ⚠
            </span>
            <button
                type="button"
                className={classNames(styles.sprite, { [styles.spriteOther]: other })}
                data-testid="ruby-runtime-warning-sprite"
                disabled={!canSelect}
                title={canGo ? intl.formatMessage(messages.goTo, { line: row.line, sprite }) : null}
                onClick={handleClick}
            >
                {sprite}
            </button>
            {canGo && (
                <button
                    type="button"
                    className={styles.line}
                    data-testid="ruby-runtime-warning-line"
                    onClick={handleClick}
                >
                    {intl.formatMessage(messages.line, { line: row.line })}
                </button>
            )}
            {/* The row the stop mode stopped at starts with the name of the exception (Issue #2918) */}
            {row.stopped && row.exception && (
                <strong className={styles.exception} data-testid="ruby-runtime-warning-exception">
                    {row.exception.name}
                </strong>
            )}
            <WarningText text={row.text} expression={row.expression} />
            {row.details && (
                <button
                    type="button"
                    className={styles.toggle}
                    data-testid="ruby-runtime-warning-values"
                    aria-expanded={open}
                    onClick={handleToggle}
                >
                    {open
                        ? `▾ ${intl.formatMessage(messages.hideValues)}`
                        : `▸ ${intl.formatMessage(messages.showValues)}`}
                </button>
            )}
            {row.count > 1 && <span className={styles.times}>{`×${row.count}`}</span>}
            {open && <WarningDetails details={row.details} />}
        </li>
    );
};

const ROW_SHAPE = PropTypes.shape({
    key: PropTypes.string.isRequired,
    targetId: PropTypes.string.isRequired,
    spriteName: PropTypes.string,
    isStage: PropTypes.bool,
    line: PropTypes.number,
    text: PropTypes.string.isRequired,
    expression: PropTypes.string,
    exception: PropTypes.shape({ name: PropTypes.string.isRequired, message: PropTypes.string }),
    stopped: PropTypes.bool,
    count: PropTypes.number.isRequired,
    details: DETAILS_SHAPE,
});

WarningRow.propTypes = {
    row: ROW_SHAPE.isRequired,
    sprite: PropTypes.string,
    other: PropTypes.bool,
    onGoToRow: PropTypes.func.isRequired,
    open: PropTypes.bool,
    onToggleValues: PropTypes.func.isRequired,
};

const RubyRuntimeWarnings = ({ rows, editingTargetId, onGoToRow, openKeys, onToggleValues }) => {
    const intl = useIntl();
    // The Ruby tab keeps the open rows, since the editor makes room for the taller panel. Without
    // them (alone, as in a test) the panel keeps them itself.
    const [ownOpenKeys, setOwnOpenKeys] = useState([]);
    const handleOwnToggle = useCallback(
        (key) => setOwnOpenKeys((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])),
        [],
    );
    const open = openKeys || ownOpenKeys;
    const toggle = onToggleValues || handleOwnToggle;
    return (
        <section
            className={classNames(styles.panel, { [styles.panelTall]: isTallPanel(rows, open) })}
            data-testid="ruby-runtime-warnings"
            aria-label={intl.formatMessage(messages.title)}
        >
            <div className={styles.head}>
                <span className={styles.mark} aria-hidden="true">
                    ⚠
                </span>
                <span className={styles.title}>{intl.formatMessage(messages.title)}</span>
                <span className={styles.count} data-testid="ruby-runtime-warnings-count">
                    {rows.length}
                </span>
            </div>
            {rows.length === 0 ? (
                <div className={styles.none}>{intl.formatMessage(messages.none)}</div>
            ) : (
                <ul className={styles.rows}>
                    {rows.map((row) => (
                        <WarningRow
                            key={row.key}
                            row={row}
                            sprite={row.isStage ? intl.formatMessage(messages.stage) : row.spriteName}
                            other={row.targetId !== editingTargetId}
                            onGoToRow={onGoToRow}
                            open={Boolean(row.details) && open.includes(row.key)}
                            onToggleValues={toggle}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
};

RubyRuntimeWarnings.propTypes = {
    rows: PropTypes.arrayOf(ROW_SHAPE).isRequired,
    editingTargetId: PropTypes.string,
    onGoToRow: PropTypes.func.isRequired,
    openKeys: PropTypes.arrayOf(PropTypes.string),
    onToggleValues: PropTypes.func,
};

export { RubyRuntimeWarnings as default, isTallPanel };
