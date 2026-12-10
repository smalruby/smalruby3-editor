import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import DnclCodeTabProblem from '../../containers/dncl-code-tab-problem.jsx';
import intlShape from '../../lib/intlShape.js';
import styles from './dncl-mode-notice.css';

const messages = defineMessages({
    message: {
        id: 'gui.dnclModeNotice.message',
        description: 'Notice shown in blocks tab when DNCL mode is active',
        defaultMessage: 'Writing in the Japanese tab: blocks are restricted.',
    },
    exitButton: {
        id: 'gui.dnclModeNotice.exitButton',
        description: 'Button label to exit DNCL mode from the blocks tab notice',
        defaultMessage: 'Use all blocks',
    },
    exitConfirm: {
        id: 'gui.extensionButton.dnclExtensionConfirm',
        description: 'Confirm dialog when switching out of DNCL mode',
        defaultMessage:
            'While you write in the Japanese tab, the extensions other than the console and Smalruby Koshien, and some blocks, are not available.\nUse all blocks and extensions?\n(They are restricted again when you go back to the Japanese tab.)',
    },
});

const DnclModeNotice = ({ dnclMode, onExitDnclMode, intl }) => {
    const handleExitClick = useCallback(() => {
        // eslint-disable-next-line no-alert
        const confirmed = window.confirm(intl.formatMessage(messages.exitConfirm));
        if (confirmed) onExitDnclMode?.();
    }, [onExitDnclMode, intl]);

    // The row of the blocks that cannot be written in Japanese is under the notice (Issue #2654).
    // It is there also when the program is not written in Japanese yet (the first trip to the
    // Japanese tab), with no notice above it.
    return (
        <div className={styles.stack}>
            {dnclMode && (
                <div className={styles.notice} data-testid="dncl-mode-notice">
                    <span className={styles.message}>{intl.formatMessage(messages.message)}</span>
                    <button
                        className={styles.exitButton}
                        data-testid="dncl-mode-notice-exit-button"
                        onClick={handleExitClick}
                    >
                        {intl.formatMessage(messages.exitButton)}
                    </button>
                </div>
            )}
            <DnclCodeTabProblem />
        </div>
    );
};

DnclModeNotice.propTypes = {
    dnclMode: PropTypes.bool,
    intl: intlShape.isRequired,
    onExitDnclMode: PropTypes.func,
};

export default injectIntl(DnclModeNotice);
