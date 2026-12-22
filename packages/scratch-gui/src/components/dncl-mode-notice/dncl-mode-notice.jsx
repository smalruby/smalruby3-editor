import PropTypes from 'prop-types';
import React, { useCallback, useRef, useState } from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import DnclCodeTabProblem from '../../containers/dncl-code-tab-problem.jsx';
import { PopupAlign, PopupSide } from '../../lib/calculatePopupPosition.js';
import intlShape from '../../lib/intlShape.js';
import ConfirmationPrompt from '../confirmation-prompt/confirmation-prompt.jsx';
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
        id: 'gui.dnclModeNotice.exitConfirm',
        description: 'Question of the prompt shown before leaving the Japanese mode from the blocks tab notice',
        defaultMessage:
            'Use the blocks and extensions that cannot be written in Japanese too?\n(They are restricted again when you go back to the Japanese tab.)',
    },
    exitCancel: {
        id: 'gui.dnclModeNotice.exitCancel',
        description: 'Button of the prompt that keeps the Japanese mode',
        defaultMessage: 'Cancel',
    },
});

const promptLayout = { modalWidth: 300 };

// The prompt of upstream has no way to choose its first focus, so the label of the cancel button
// moves it: react-modal leaves the focus alone when it is already in the prompt.
const focusButtonOfLabel = (label) => label?.closest('button').focus({ preventScroll: true });

// Its own component, so that a prompt left open does not come back when the notice does.
const ExitButton = ({ intl, onExitDnclMode }) => {
    const [isPromptOpen, setIsPromptOpen] = useState(false);
    const buttonRef = useRef(null);
    const handleOpen = useCallback(() => setIsPromptOpen(true), []);
    const handleCancel = useCallback(() => setIsPromptOpen(false), []);
    const handleConfirm = useCallback(() => {
        setIsPromptOpen(false);
        onExitDnclMode?.();
    }, [onExitDnclMode]);

    return (
        <>
            <button
                ref={buttonRef}
                className={styles.exitButton}
                data-testid="dncl-mode-notice-exit-button"
                onClick={handleOpen}
            >
                {intl.formatMessage(messages.exitButton)}
            </button>
            <ConfirmationPrompt
                isOpen={isPromptOpen}
                title={intl.formatMessage(messages.exitButton)}
                // The page has no lang: without it the browser cannot break the Japanese between phrases
                message={<span lang={intl.locale}>{intl.formatMessage(messages.exitConfirm)}</span>}
                relativeElementRef={buttonRef}
                side={PopupSide.DOWN}
                align={PopupAlign.LEFT}
                layoutConfig={promptLayout}
                containerClassName={styles.prompt}
                messageClassName={styles.promptMessage}
                confirmButtonConfig={{
                    label: (
                        <span data-testid="dncl-mode-notice-exit-confirm">
                            {intl.formatMessage(messages.exitButton)}
                        </span>
                    ),
                    className: styles.promptButton,
                    onClick: handleConfirm,
                }}
                cancelButtonConfig={{
                    label: (
                        <span ref={focusButtonOfLabel} data-testid="dncl-mode-notice-exit-cancel">
                            {intl.formatMessage(messages.exitCancel)}
                        </span>
                    ),
                    className: styles.promptButton,
                    onClick: handleCancel,
                }}
            />
        </>
    );
};

ExitButton.propTypes = {
    intl: intlShape.isRequired,
    onExitDnclMode: PropTypes.func,
};

// The row of the blocks that cannot be written in Japanese is under the notice (Issue #2654).
// It is there also when the program is not written in Japanese yet (the first trip to the
// Japanese tab), with no notice above it.
const DnclModeNotice = ({ dnclMode, onExitDnclMode, intl }) => (
    <div className={styles.stack}>
        {dnclMode && (
            <div className={styles.notice} data-testid="dncl-mode-notice">
                <span className={styles.message}>{intl.formatMessage(messages.message)}</span>
                <ExitButton intl={intl} onExitDnclMode={onExitDnclMode} />
            </div>
        )}
        <DnclCodeTabProblem />
    </div>
);

DnclModeNotice.propTypes = {
    dnclMode: PropTypes.bool,
    intl: intlShape.isRequired,
    onExitDnclMode: PropTypes.func,
};

export default injectIntl(DnclModeNotice);
