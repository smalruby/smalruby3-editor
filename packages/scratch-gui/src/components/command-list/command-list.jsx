// === Smalruby: This file is Smalruby-specific (the command list beside the editor) ===
//
// The list of the commands of a language beside the editor (#2730, #2777): a
// box that narrows it as one types, the commands by category in the colors of
// the block palette, and a click that puts a command into the editor. It knows
// no language: the language (lib/command-list) gives the commands, so the Ruby
// tab can use it too.
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useMemo, useState } from 'react';
import { useIntl } from 'react-intl';
import { filterCommands } from '../../lib/command-list/command-list';
import { commandShownLines } from '../../lib/command-list/command-list-view';
import styles from './command-list.css';
import messages, { CATEGORY_MESSAGES } from './messages';

/**
 * Keep the focus in the editor when a command is pressed, so the selection
 * where it goes stays (and the read mode of the Japanese tab does not come back).
 * @param {Event} event - The mousedown.
 */
const keepEditorFocus = (event) => event.preventDefault();

const CommandRow = ({ command, kindLabel, onInsert }) => {
    const handleClick = useCallback(() => onInsert(command), [command, onInsert]);
    return (
        <button
            type="button"
            className={styles.command}
            data-testid={`command-list-command-${command.id}`}
            title={command.text}
            onMouseDown={keepEditorFocus}
            onClick={handleClick}
        >
            <span className={styles.commandText}>{commandShownLines(command.text).join('\n')}</span>
            <span className={styles.kind}>{kindLabel}</span>
        </button>
    );
};

CommandRow.propTypes = {
    command: PropTypes.shape({
        id: PropTypes.string.isRequired,
        text: PropTypes.string.isRequired,
    }).isRequired,
    kindLabel: PropTypes.string.isRequired,
    onInsert: PropTypes.func.isRequired,
};

const CommandList = ({ language, overlay, onInsert, onClose }) => {
    const intl = useIntl();
    const [query, setQuery] = useState('');
    const groups = useMemo(() => filterCommands(language, query), [language, query]);
    const handleQuery = useCallback((event) => setQuery(event.target.value), []);

    return (
        <aside
            className={classNames(styles.commandList, { [styles.overlay]: overlay })}
            data-testid="command-list"
            aria-label={intl.formatMessage(messages.title)}
        >
            <div className={styles.head}>
                <span className={styles.title}>{intl.formatMessage(messages.title)}</span>
                {overlay && (
                    <button
                        type="button"
                        className={styles.close}
                        data-testid="command-list-close"
                        aria-label={intl.formatMessage(messages.close)}
                        onClick={onClose}
                    >
                        {'◀'}
                    </button>
                )}
            </div>
            <input
                className={styles.search}
                data-testid="command-list-search"
                type="search"
                autoComplete="off"
                value={query}
                placeholder={intl.formatMessage(messages.search)}
                aria-label={intl.formatMessage(messages.search)}
                onChange={handleQuery}
            />
            <div className={styles.list}>
                {groups.length === 0 && (
                    <p className={styles.empty} data-testid="command-list-empty">
                        {intl.formatMessage(messages.empty)}
                    </p>
                )}
                {groups.map(({ category, commands }) => (
                    <section
                        key={category.id}
                        className={styles.category}
                        style={{ '--command-list-category-color': category.color }}
                        data-testid={`command-list-category-${category.id}`}
                    >
                        <h3 className={styles.categoryHeading}>
                            <span className={styles.categoryDot} aria-hidden="true" />
                            {intl.formatMessage(CATEGORY_MESSAGES[category.id])}
                        </h3>
                        {commands.map((command) => (
                            <CommandRow
                                key={command.id}
                                command={command}
                                kindLabel={intl.formatMessage(
                                    command.kind === 'statement' ? messages.statement : messages.value,
                                )}
                                onInsert={onInsert}
                            />
                        ))}
                    </section>
                ))}
            </div>
        </aside>
    );
};

CommandList.propTypes = {
    language: PropTypes.shape({
        commands: PropTypes.arrayOf(PropTypes.object).isRequired,
    }).isRequired,
    overlay: PropTypes.bool,
    onInsert: PropTypes.func.isRequired,
    onClose: PropTypes.func,
};

export default CommandList;
