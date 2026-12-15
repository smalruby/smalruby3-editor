import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import StudentMainButton from './student-main-button.jsx';
import styles from './student-screen-parts.css';

const messages = defineMessages({
    backToTodayNote: {
        defaultMessage: '"{name}"',
        description: "Small text under 「今日の課題にもどる」 after submitting: the name of today's assignment",
        id: 'gui.classroom.submitDone.backToTodayNote',
    },
});

/**
 * 提出できました (#1795)。提出が終わったら大きく「提出できました ✓」を出し、主ボタンは
 * 「つづける」（モーダルを閉じる）。メニューバーのボタンは緑の「提出済み ✓」に変わる。
 * クラスのストリームの「前回の作品を出す」「この作品を出す」から出したとき（#3864）は、主ボタンを
 * 「今日の課題にもどる」にする（出し忘れた生徒が、前の課題に残ったまま授業を過ごさないように）。
 * @param {object} props - component props
 * @param {?object} props.backToToday - もどる先の今日の課題（null なら「つづける」）
 * @param {Function} props.onBackToToday - 「今日の課題にもどる」を押したとき (assignment)
 * @param {Function} props.onContinue - 「つづける」を押したとき
 * @returns {React.ReactElement} the screen
 */
const StudentSubmitDone = ({ backToToday = null, onBackToToday, onContinue }) => {
    const intl = useIntl();
    const handleBack = useCallback(() => onBackToToday(backToToday), [onBackToToday, backToToday]);
    return (
        <div className={styles.submitDone} data-testid="classroom-phase-submit-done">
            <div className={styles.submitDoneTitle} data-testid="classroom-submit-done-title" role="status">
                <FormattedMessage
                    defaultMessage="Your project is submitted ✓"
                    description="Big message shown right after the student submitted the project"
                    id="gui.classroom.submitDone.title"
                />
            </div>
            {backToToday && onBackToToday ? (
                <StudentMainButton
                    dataTestId="classroom-submit-done-back-to-today"
                    note={
                        backToToday.name
                            ? intl.formatMessage(messages.backToTodayNote, { name: backToToday.name })
                            : null
                    }
                    onClick={handleBack}
                >
                    <FormattedMessage
                        defaultMessage="Back to today's assignment"
                        description="Main button after submitting the previous assignment from the class stream: moves to today's assignment"
                        id="gui.classroom.submitDone.backToToday"
                    />
                </StudentMainButton>
            ) : (
                <StudentMainButton dataTestId="classroom-submit-done-continue" onClick={onContinue}>
                    <FormattedMessage
                        defaultMessage="Continue"
                        description="Main button after submitting: closes the classroom screen to keep working"
                        id="gui.classroom.submitDone.continue"
                    />
                </StudentMainButton>
            )}
        </div>
    );
};

StudentSubmitDone.propTypes = {
    backToToday: PropTypes.shape({ name: PropTypes.string }),
    onBackToToday: PropTypes.func,
    onContinue: PropTypes.func.isRequired,
};

export default StudentSubmitDone;
