// モーダルの中の「確かめる知らせ」（#3119）。ほかのモーダルが開いているときに、もう 1 つモーダルを重ねずに確かめる
// （docs/design-system/components/confirm.md の「モーダルの中の確かめる知らせ」）。
// 注意の色の地に、文と［やめる］（副ボタン）・決める方（主ボタン）。最初のフォーカスは［やめる］・Esc は［やめる］と同じ。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useRef } from 'react';
import { FormattedMessage } from 'react-intl';
import styles from './confirm-notice.css';

const ConfirmNotice = ({ children, confirmLabel, onCancel, onConfirm, testId }) => {
    const textId = useId();
    const noticeRef = useRef(null);
    const cancelRef = useRef(null);

    useEffect(() => {
        const opener = document.activeElement;
        const dialog = noticeRef.current.closest('[role="dialog"]');
        // On a short screen the body of the modal scrolls, so bring the buttons into sight.
        if (noticeRef.current.scrollIntoView) noticeRef.current.scrollIntoView({ block: 'nearest' });
        cancelRef.current.focus();
        return () => {
            // The focused button is gone with the notice. Without the focus inside, Esc no longer closes the modal
            // (react-modal listens in its content). Leave the focus alone when something else has taken it.
            if (document.activeElement && document.activeElement !== document.body) return;
            const next = [opener, dialog].find((el) => el && el !== document.body && el.isConnected);
            if (next) next.focus();
        };
    }, []);

    const handleKeyDown = useCallback(
        (event) => {
            if (event.key !== 'Escape') return;
            // react-modal closes the whole modal on Esc from its content's onKeyDown.
            event.stopPropagation();
            onCancel();
        },
        [onCancel],
    );

    return (
        <div
            aria-labelledby={textId}
            className={styles.notice}
            data-testid={testId}
            ref={noticeRef}
            role="alertdialog"
            onKeyDown={handleKeyDown}
        >
            <p className={styles.text} id={textId}>
                {children}
            </p>
            <div className={styles.buttons}>
                <button
                    className={styles.secondaryButton}
                    data-testid={`${testId}-cancel`}
                    ref={cancelRef}
                    type="button"
                    onClick={onCancel}
                >
                    <FormattedMessage
                        defaultMessage="Cancel"
                        description="Button of a notice inside a modal that closes the notice and does nothing"
                        id="gui.confirmNotice.cancel"
                    />
                </button>
                <button
                    className={styles.primaryButton}
                    data-testid={`${testId}-confirm`}
                    type="button"
                    onClick={onConfirm}
                >
                    {confirmLabel}
                </button>
            </div>
        </div>
    );
};

ConfirmNotice.propTypes = {
    children: PropTypes.node.isRequired,
    confirmLabel: PropTypes.node.isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
    testId: PropTypes.string.isRequired,
};

export default ConfirmNotice;
