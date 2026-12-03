// === Smalruby: This file is Smalruby-specific (the panel of the runtime warnings of the Ruby tab) ===
//
// The panel under the editor of the Ruby tab (docs/design-system/components/runtime-warnings.md):
// one row for the same check on the same line of the same sprite, with a count. Pressing the tag
// of the sprite or the line goes to that line, selecting the sprite when the editor shows another.
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import styles from './ruby-runtime-warnings.css';

/**
 * Whether the panel grows to its most height (`$size-runtime-panel-max`): it has 4 rows or more.
 * @param {?Array<object>} rows - The rows.
 * @returns {boolean} true for the tall panel.
 */
const isTallPanel = (rows) => Boolean(rows) && rows.length > 3;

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
 * A row of the panel.
 * @param {object} props - The props.
 * @param {object} props.row - The row.
 * @param {string} props.sprite - The name on the tag of the sprite.
 * @param {boolean} props.other - Whether the editor shows another sprite.
 * @param {function(string): void} props.onGoToRow - Goes to the line of a row.
 * @returns {React.ReactElement} The row.
 */
const WarningRow = ({ row, sprite, other, onGoToRow }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onGoToRow(row.key), [onGoToRow, row.key]);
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
            {row.count > 1 && <span className={styles.times}>{`×${row.count}`}</span>}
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
});

WarningRow.propTypes = {
    row: ROW_SHAPE.isRequired,
    sprite: PropTypes.string,
    other: PropTypes.bool,
    onGoToRow: PropTypes.func.isRequired,
};

const RubyRuntimeWarnings = ({ rows, editingTargetId, onGoToRow }) => {
    const intl = useIntl();
    return (
        <section
            className={classNames(styles.panel, { [styles.panelTall]: isTallPanel(rows) })}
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
};

export { RubyRuntimeWarnings as default, isTallPanel };
