/**
 * The「✕ ＋ 見出し」row on top of a teacher screen that edits one thing (#2089).
 *
 * Google Classroom puts a thin row with ✕ and the title above every edit
 * screen (an assignment, the class settings, …), and ✕ goes back to the list.
 * The class management keeps its purple header (「← エディタに戻る」 and the
 * path) and adds this row under it, so the way back to the list looks the same
 * as in Google Classroom while「← エディタに戻る」stays where it always is.
 *
 * When the screen holds changes that are not saved, every way out of it asks
 * first (#5831), and the question is drawn in this row (no `confirm()`):
 * ［キャンセル］keeps the screen, ［破棄］leaves. Leaving loses the changes and
 * cannot be undone, so［破棄］is red (R4). Whether to ask, and where to go
 * after［破棄］, is decided in one place (`guardLeave` of the container): the row
 * only draws `discardQuestion`, and ✕ is one of the ways out.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useRef, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { describeFocus, findFocusTarget } from '../../lib/classroom-teacher-escape.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import useEscapeLayer from './use-escape-layer.js';

export const closeRowMessages = defineMessages({
    backToAssignments: {
        defaultMessage: 'Back to the assignments',
        description: 'Accessible name of the ✕ on top of an assignment screen: back to the assignment list (授業)',
        id: 'gui.classroom.closeRow.backToAssignments',
    },
    backToClass: {
        defaultMessage: 'Back to the class',
        description: 'Accessible name of the ✕ on top of the class settings: back to the class screen',
        id: 'gui.classroom.closeRow.backToClass',
    },
    backToClassList: {
        defaultMessage: 'Back to the class list',
        description: 'Accessible name of the ✕ on top of the class settings opened from the class list',
        id: 'gui.classroom.closeRow.backToClassList',
    },
    backToAssignment: {
        defaultMessage: 'Back to the assignment',
        description: 'Accessible name of the ✕ on top of the Google Classroom share screen: back to the assignment',
        id: 'gui.classroom.closeRow.backToAssignment',
    },
    discardQuestion: {
        defaultMessage: 'Discard the changes? The changes you have not saved will be lost.',
        description: 'Asked in the ✕ row when the screen has changes that are not saved',
        id: 'gui.classroom.closeRow.discardQuestion',
    },
    discard: {
        defaultMessage: 'Discard',
        description: 'Button in the ✕ row: leave the screen and lose the changes that are not saved',
        id: 'gui.classroom.closeRow.discard',
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Button in the ✕ row: stay on the screen (keep the changes that are not saved)',
        id: 'gui.classroom.closeRow.cancel',
    },
});

const CloseIcon = () => (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
        <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" />
    </svg>
);

/**
 * What was pressed when the question appears, to give the focus back on［キャンセル］.
 * It may be gone by then: the notifications panel closes when it asks (its bell
 * is used instead), and the buttons at the end of the row are drawn again.
 * @returns {Function} finds the element to focus (null when it is gone)
 */
const rememberPressed = () => {
    const pressed = document.activeElement;
    const place = describeFocus(document.body, pressed);
    return () =>
        pressed && pressed !== document.body && pressed.isConnected ? pressed : findFocusTarget(document.body, place);
};

// 「変更を破棄しますか？」. Mounted again (a new key) when another way out is pressed
// while it is shown, so it takes the focus and is read out again.
const DiscardQuestion = ({ fallbackRef, testId, onCancel, onDiscard }) => {
    const intl = useIntl();
    // Taken in the first render, before［キャンセル］takes the focus (autoFocus).
    const [findPressed] = useState(rememberPressed);
    // Esc is［キャンセル］, like the other confirmations of class management.
    const handleCancel = useEscapeLayer(true, onCancel, { opener: findPressed, fallback: fallbackRef });
    return (
        <div className={classNames(styles.closeRowEnd, styles.closeRowQuestion)}>
            <p
                className={classNames(styles.confirmNote, styles.closeRowConfirm)}
                data-testid={`${testId}-discard-message`}
                role="alert"
            >
                {intl.formatMessage(closeRowMessages.discardQuestion)}
            </p>
            <ClassroomButton autoFocus dataTestId={`${testId}-discard-cancel`} onClick={handleCancel}>
                {intl.formatMessage(closeRowMessages.cancel)}
            </ClassroomButton>
            <ClassroomButton dataTestId={`${testId}-discard`} variant="danger" onClick={onDiscard}>
                {intl.formatMessage(closeRowMessages.discard)}
            </ClassroomButton>
        </div>
    );
};

DiscardQuestion.propTypes = {
    /** ✕: takes the focus when what was pressed is gone. */
    fallbackRef: PropTypes.shape({ current: PropTypes.object }).isRequired,
    testId: PropTypes.string.isRequired,
    onCancel: PropTypes.func.isRequired,
    onDiscard: PropTypes.func.isRequired,
};

const TeacherCloseRow = ({
    children,
    closeDisabled = false,
    closeLabel,
    closeTestId,
    discardQuestion,
    heading,
    testId = 'classroom-close-row',
    title,
    onClose,
}) => {
    const closeButtonRef = useRef(null);
    const { id: questionId, onCancel: handleCancel, onDiscard: handleDiscard } = discardQuestion || {};
    return (
        <div className={classNames(styles.closeRow, discardQuestion && styles.closeRowAsking)} data-testid={testId}>
            {onClose ? (
                <button
                    ref={closeButtonRef}
                    aria-label={closeLabel}
                    className={styles.closeRowButton}
                    data-testid={closeTestId || `${testId}-close`}
                    disabled={closeDisabled}
                    title={closeLabel}
                    type="button"
                    onClick={onClose}
                >
                    <CloseIcon />
                </button>
            ) : null}
            {title ? (
                <h2 className={styles.closeRowTitle} data-testid={`${testId}-title`}>
                    {title}
                </h2>
            ) : null}
            {heading ? <div className={styles.closeRowHeading}>{heading}</div> : null}
            {children || discardQuestion ? (
                <div className={classNames(styles.closeRowEnd, discardQuestion && styles.closeRowEndAsking)}>
                    {/* While the row asks, this keeps its place (not seen, not reachable), so the height of the
                        row does not change and the screen under it does not move. */}
                    {children ? (
                        <div aria-hidden={discardQuestion ? true : null} className={styles.closeRowEndContent}>
                            {children}
                        </div>
                    ) : null}
                    {discardQuestion ? (
                        <DiscardQuestion
                            key={questionId}
                            fallbackRef={closeButtonRef}
                            testId={testId}
                            onCancel={handleCancel}
                            onDiscard={handleDiscard}
                        />
                    ) : null}
                </div>
            ) : null}
        </div>
    );
};

TeacherCloseRow.propTypes = {
    /** What sits at the right end of the row (the join code,［課題を保存］…). */
    children: PropTypes.node,
    /** ✕ cannot be pressed now (the standard assignments are being made, #5912). */
    closeDisabled: PropTypes.bool,
    /** The accessible name of ✕: where it goes (「課題一覧に戻る」など). */
    closeLabel: PropTypes.string,
    /** data-testid of ✕ when it must keep an older name (default `${testId}-close`). */
    closeTestId: PropTypes.string,
    /** The question asked before leaving with changes not saved. A new `id` asks again. */
    discardQuestion: PropTypes.shape({
        id: PropTypes.number.isRequired,
        onCancel: PropTypes.func.isRequired,
        onDiscard: PropTypes.func.isRequired,
    }),
    /** A heading that is not plain text (e.g. the editable assignment name). */
    heading: PropTypes.node,
    testId: PropTypes.string,
    /** The heading text (drawn as h2). */
    title: PropTypes.node,
    /** Where ✕ goes. Without it the row has no ✕ (a screen drawn on its own, e.g. in a test). */
    onClose: PropTypes.func,
};

export default TeacherCloseRow;
