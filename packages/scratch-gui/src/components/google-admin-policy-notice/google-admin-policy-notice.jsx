import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { buildAdminRequestText } from '../../lib/google-admin-request';
import Box from '../box/box.jsx';
import styles from './google-admin-policy-notice.css';

const COPIED_MS = 2000;

const COPY_STATUS = { IDLE: 'idle', COPIED: 'copied', FAILED: 'failed' };

const messages = defineMessages({
    title: {
        id: 'gui.googleAdminPolicyNotice.title',
        defaultMessage: 'For teachers',
        description: 'Title of the notice shown when the school administrator blocks the Google sign-in',
    },
    info: {
        id: 'gui.googleAdminPolicyNotice.info',
        defaultMessage: 'Information for the administrator',
        description: 'Label of the text a teacher sends to the Google Workspace administrator',
    },
});

/**
 * Select the text and copy it the old way, for browsers without the clipboard
 * API. The text stays selected, so it can also be copied by hand.
 * @param {HTMLElement} element - Element with the text.
 * @returns {boolean} True when it was copied.
 */
const copyBySelection = (element) => {
    try {
        window.getSelection().selectAllChildren(element);
        return document.execCommand('copy');
    } catch {
        return false;
    }
};

const GoogleAdminPolicyNotice = ({ onClose }) => {
    const intl = useIntl();
    const text = buildAdminRequestText(intl);
    const textRef = useRef(null);
    const [copyStatus, setCopyStatus] = useState(COPY_STATUS.IDLE);
    const copied = copyStatus === COPY_STATUS.COPIED;

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopyStatus(COPY_STATUS.IDLE), COPIED_MS);
        return () => clearTimeout(timer);
    }, [copied]);

    const handleCopy = useCallback(async () => {
        let done;
        try {
            await navigator.clipboard.writeText(text);
            done = true;
        } catch {
            done = Boolean(textRef.current) && copyBySelection(textRef.current);
        }
        setCopyStatus(done ? COPY_STATUS.COPIED : COPY_STATUS.FAILED);
    }, [text]);

    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            id="googleAdminPolicyNotice"
            onRequestClose={onClose}
        >
            <Box className={styles.body} data-testid="google-admin-policy-notice">
                <p className={styles.student}>
                    <FormattedMessage
                        defaultMessage="Students: please show this screen to your teacher."
                        description="Line for students in the notice for teachers"
                        id="gui.googleAdminPolicyNotice.student"
                    />
                </p>
                <p className={styles.lead}>
                    <FormattedMessage
                        defaultMessage="Your school's Google account is restricted from using Smalruby right now."
                        description="What happened, in the notice for teachers"
                        id="gui.googleAdminPolicyNotice.lead"
                    />
                </p>
                <p>
                    <FormattedMessage
                        defaultMessage="If your school's Google Workspace administrator allows Smalruby to access it, you can use more of Smalruby (saving to and loading from Google Drive, and Google Classroom)."
                        description="What becomes possible when the administrator allows Smalruby"
                        id="gui.googleAdminPolicyNotice.benefit"
                    />
                </p>
                <p>
                    <FormattedMessage
                        defaultMessage="If you use Smalruby at school, please send the following to your administrator and ask them to allow access."
                        description="What the teacher should do, above the text for the administrator"
                        id="gui.googleAdminPolicyNotice.ask"
                    />
                </p>
                <div className={styles.info}>
                    <pre
                        aria-label={intl.formatMessage(messages.info)}
                        className={styles.infoText}
                        data-testid="google-admin-policy-notice-text"
                        ref={textRef}
                        role="region"
                        tabIndex={0}
                    >
                        {text}
                    </pre>
                    <div className={styles.copyRow}>
                        <span className={styles.copyLabel} role="status">
                            {copyStatus === COPY_STATUS.FAILED ? (
                                <FormattedMessage
                                    defaultMessage="Could not copy. Please select the text and copy it."
                                    description="Shown when the browser did not let the button copy the text"
                                    id="gui.googleAdminPolicyNotice.copyFailed"
                                />
                            ) : (
                                intl.formatMessage(messages.info)
                            )}
                        </span>
                        <button
                            aria-live="polite"
                            className={classNames(styles.button, { [styles.copied]: copied })}
                            data-testid="google-admin-policy-notice-copy"
                            type="button"
                            onClick={handleCopy}
                        >
                            {copied ? (
                                <FormattedMessage
                                    defaultMessage="Copied"
                                    description="Shown on the copy button right after copying"
                                    id="gui.googleAdminPolicyNotice.copied"
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="Copy"
                                    description="Button to copy the text for the administrator"
                                    id="gui.googleAdminPolicyNotice.copy"
                                />
                            )}
                        </button>
                    </div>
                </div>
                <div className={styles.footer}>
                    <button
                        className={styles.button}
                        data-testid="google-admin-policy-notice-close"
                        type="button"
                        onClick={onClose}
                    >
                        <FormattedMessage
                            defaultMessage="Close"
                            description="Button to close the notice for teachers"
                            id="gui.googleAdminPolicyNotice.close"
                        />
                    </button>
                </div>
            </Box>
        </Modal>
    );
};

GoogleAdminPolicyNotice.propTypes = {
    onClose: PropTypes.func.isRequired,
};

export default GoogleAdminPolicyNotice;
