// === Smalruby: This file is Smalruby-specific (the popup of 「問題の約束」 of the Japanese tab) ===
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, FormattedMessage, injectIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { dnclSettingsSentences } from '../../lib/dncl/dncl-settings';
import { FEEDBACK_KIND_REQUEST, feedbackFormUrl } from '../../lib/feedback-form';
import intlShape from '../../lib/intlShape.js';
import Box from '../box/box.jsx';
import ConfirmNotice from '../confirm-notice/confirm-notice.jsx';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import styles from './problem-settings-modal.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Rules of the problem',
        description: 'Title of the popup of the Japanese tab to pick the rules of the problem',
        id: 'gui.problemSettingsModal.title',
    },
    explanation: {
        defaultMessage:
            'A problem of the common test first tells its rules (whether the indices of the arrays start at 0 or at 1, and so on). Pick the rules of the problem you solve.',
        description: 'Explanation at the top of the popup of the rules of the problem',
        id: 'gui.problemSettingsModal.explanation',
    },
    patternExample: {
        defaultMessage: 'The form of the examples (indices from 0)',
        description: 'A pattern of the rules of the problem: the settings of the examples',
        id: 'gui.problemSettingsModal.patternExample',
    },
    patternIndexFromOne: {
        defaultMessage: 'A problem whose indices start at 1',
        description: 'A pattern of the rules of the problem: the indices of the arrays start at 1',
        id: 'gui.problemSettingsModal.patternIndexFromOne',
    },
    example: {
        defaultMessage: 'When {array}, {item} is {value}',
        description: 'The small example of what a pattern of the rules of the problem changes',
        id: 'gui.problemSettingsModal.example',
    },
    sentencesLabel: {
        defaultMessage: 'The sentences written at the top of the program:',
        description: 'Label over the sentences a pattern writes at the top of the program',
        id: 'gui.problemSettingsModal.sentencesLabel',
    },
    noSentences: {
        defaultMessage: '(Nothing is written. The sentences of the rules now are removed.)',
        description: 'Shown when the pattern writes no sentence at the top of the program',
        id: 'gui.problemSettingsModal.noSentences',
    },
    othersKept: {
        defaultMessage: 'The other comments stay as they are.',
        description: 'Note that the other comments of the program are kept',
        id: 'gui.problemSettingsModal.othersKept',
    },
    request: {
        defaultMessage: 'Ask for another rule',
        description: 'Link to ask the developers of Smalruby to add a rule of the problem',
        id: 'gui.problemSettingsModal.request',
    },
    requestConfirm: {
        defaultMessage:
            'You cannot add a rule yourself. With the feedback form, you can ask the developers of Smalruby for the rule you want.',
        description: 'Notice in the popup before the feedback form opens to ask for a rule of the problem',
        id: 'gui.problemSettingsModal.requestConfirm',
    },
    requestOpen: {
        defaultMessage: 'Open the form',
        description: 'Button of the notice to open the feedback form to ask for a rule of the problem',
        id: 'gui.problemSettingsModal.requestOpen',
    },
    requestContent: {
        defaultMessage: 'Please add a rule of the problem to the Japanese mode.\nThe sentence of the rule to add:\n',
        description:
            'The text filled in the feedback form to ask for a rule of the problem; the user writes the sentence after it',
        id: 'gui.problemSettingsModal.requestContent',
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Button to close the popup of the rules of the problem without changing them',
        id: 'gui.problemSettingsModal.cancel',
    },
    ok: {
        defaultMessage: 'OK',
        description: 'Button to write the program by the rules picked in the popup',
        id: 'gui.problemSettingsModal.ok',
    },
});

// The patterns in the order shown, with the value of `Data[1]` for `Data = [10, 20, 30]`.
const PATTERNS = [
    { id: 'example', testId: 'example', message: messages.patternExample, value: '20' },
    { id: 'indexFromOne', testId: 'index-from-one', message: messages.patternIndexFromOne, value: '10' },
];

const ProblemSettingsModal = ({ intl, currentPatternId, onDecide, onRequestClose }) => {
    // Settings that are no pattern (written by hand) have nothing chosen at first.
    const [choice, setChoice] = useState(currentPatternId);

    const handleChange = useCallback((event) => setChoice(event.target.value), []);
    const handleDecide = useCallback(() => {
        if (choice) onDecide(choice);
    }, [choice, onDecide]);

    // A rule changes how Smalruby reads the program, so the user cannot add one but can ask for one (#2635).
    const [isRequesting, setIsRequesting] = useState(false);
    const handleRequest = useCallback((event) => {
        event.preventDefault();
        setIsRequesting(true);
    }, []);
    const handleRequestCancel = useCallback(() => setIsRequesting(false), []);
    const handleRequestOpen = useCallback(() => {
        const url = feedbackFormUrl({
            kind: FEEDBACK_KIND_REQUEST,
            content: intl.formatMessage(messages.requestContent),
        });
        window.open(url, '_blank', 'noopener,noreferrer');
        setIsRequesting(false);
    }, [intl]);

    const sentences = choice ? dnclSettingsSentences(choice) : [];

    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            headerClassName={styles.header}
            id="problemSettingsModal"
            onRequestClose={onRequestClose}
        >
            <Box className={styles.body}>
                <p className={styles.explanation}>{intl.formatMessage(messages.explanation)}</p>
                <div className={styles.cards} role="radiogroup" aria-label={intl.formatMessage(messages.title)}>
                    {PATTERNS.map((pattern) => (
                        <label
                            key={pattern.id}
                            className={choice === pattern.id ? `${styles.card} ${styles.cardChecked}` : styles.card}
                            data-testid={`problem-settings-modal-pattern-${pattern.testId}`}
                        >
                            <input
                                type="radio"
                                className={styles.radio}
                                name="problem-settings-pattern"
                                value={pattern.id}
                                checked={choice === pattern.id}
                                onChange={handleChange}
                            />
                            <span className={styles.cardName}>{intl.formatMessage(pattern.message)}</span>
                            <span className={styles.cardExample}>
                                <FormattedMessage
                                    {...messages.example}
                                    values={{
                                        array: <code>{'Data = [10, 20, 30]'}</code>,
                                        item: <code>{'Data[1]'}</code>,
                                        value: <b>{pattern.value}</b>,
                                    }}
                                />
                            </span>
                        </label>
                    ))}
                </div>
                {choice && (
                    <>
                        <div className={styles.note}>{intl.formatMessage(messages.sentencesLabel)}</div>
                        <div className={styles.sentences} data-testid="problem-settings-modal-sentences">
                            {sentences.length > 0 ? sentences.join('\n') : intl.formatMessage(messages.noSentences)}
                        </div>
                        <div className={styles.note}>{intl.formatMessage(messages.othersKept)}</div>
                    </>
                )}
                <a
                    className={styles.requestLink}
                    data-testid="problem-settings-modal-request"
                    href="#"
                    onClick={handleRequest}
                >
                    {intl.formatMessage(messages.request)}
                </a>
                {isRequesting ? (
                    // In the place of the buttons: one pair of buttons at a time.
                    <ConfirmNotice
                        confirmLabel={
                            <>
                                {intl.formatMessage(messages.requestOpen)}
                                <ExternalLinkIcon />
                            </>
                        }
                        testId="problem-settings-modal-request-notice"
                        onCancel={handleRequestCancel}
                        onConfirm={handleRequestOpen}
                    >
                        {intl.formatMessage(messages.requestConfirm)}
                    </ConfirmNotice>
                ) : (
                    <div className={styles.buttonRow}>
                        <button
                            className={styles.cancelButton}
                            data-testid="problem-settings-modal-cancel"
                            onClick={onRequestClose}
                        >
                            {intl.formatMessage(messages.cancel)}
                        </button>
                        <button
                            className={styles.okButton}
                            data-testid="problem-settings-modal-ok"
                            disabled={!choice}
                            onClick={handleDecide}
                        >
                            {intl.formatMessage(messages.ok)}
                        </button>
                    </div>
                )}
            </Box>
        </Modal>
    );
};

ProblemSettingsModal.propTypes = {
    intl: intlShape.isRequired,
    currentPatternId: PropTypes.string,
    onDecide: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
};

export default injectIntl(ProblemSettingsModal);
