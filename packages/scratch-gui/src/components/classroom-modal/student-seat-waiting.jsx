import PropTypes from 'prop-types';
import React, { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { SEAT_CALL_TEACHER_MS, seatWaitRemaining } from '../../lib/classroom-seat-selection.js';
import styles from './classroom-modal.css';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';

/**
 * 席を待つ画面。前の端末が 8 時間以内に使われていて、先生が席を用意するのを待つあいだ、番号の画面の代わりに出す。
 * 何をすればよいか分からずに止まる生徒がいるので、待てばよいのか動くのかを言い切る: はじめは「先生が用意しています」、
 * 1 分たったら「手をあげて、先生を呼んでください」に変わる（docs/classroom/ui-ux.md の「席を待つ画面」）。
 * @param {object} props - component props
 * @param {object} props.pending - 送った依頼 {seatNumber, createdAt}
 * @param {Function} props.onStop - 待つのをやめて、番号を選び直す
 * @returns {React.ReactElement} the screen
 */
const StudentSeatWaiting = ({ pending, onStop }) => {
    const [callTeacher, setCallTeacher] = useState(() => seatWaitRemaining(pending.createdAt, Date.now()) <= 0);
    useEffect(() => {
        // 開き直しても数え直さない（依頼を送った時刻から数える）。
        const remaining = seatWaitRemaining(pending.createdAt, Date.now());
        setCallTeacher(remaining <= 0);
        if (remaining <= 0) return () => {};
        const timer = setTimeout(() => setCallTeacher(true), Math.min(remaining, SEAT_CALL_TEACHER_MS));
        return () => clearTimeout(timer);
    }, [pending.createdAt]);
    const values = { seatNumber: String(pending.seatNumber).padStart(2, '0') };
    return (
        <div className={styles.seatWaitingStep} data-testid="classroom-seat-waiting">
            <div
                className={callTeacher ? styles.seatWaitingCall : styles.seatWaiting}
                data-call={callTeacher ? '1' : '0'}
                data-testid="classroom-seat-waiting-message"
                role="status"
            >
                <h2 className={styles.seatWaitingTitle}>
                    {callTeacher ? (
                        <FormattedMessage
                            defaultMessage="Raise your hand and call your teacher"
                            description="Title of the seat waiting screen after one minute without an answer from the teacher"
                            id="gui.classroom.seatWaiting.callTitle"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Your teacher is getting seat {seatNumber} ready"
                            description="Title of the screen shown while the student waits for the teacher to free their seat"
                            id="gui.classroom.seatWaiting.title"
                            values={values}
                        />
                    )}
                </h2>
                <p className={styles.seatWaitingNote}>
                    {callTeacher ? (
                        <FormattedMessage
                            defaultMessage="You are waiting for seat {seatNumber}. Your teacher has already been told."
                            description="Note of the seat waiting screen after one minute without an answer from the teacher"
                            id="gui.classroom.seatWaiting.callNote"
                            values={values}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Please wait a little. You will start automatically when it is ready. If nothing happens in 1 minute, tell your teacher."
                            description="Note of the screen shown while the student waits for the teacher to free their seat"
                            id="gui.classroom.seatWaiting.note"
                        />
                    )}
                </p>
            </div>
            <div className={partStyles.welcomeLinks}>
                <StudentTextLink dataTestId="classroom-seat-waiting-stop" disabled={false} onClick={onStop}>
                    <FormattedMessage
                        defaultMessage="Choose again"
                        description="Button on the seat confirmation that goes back to the seat buttons"
                        id="gui.classroom.studentSeat.reselect"
                    />
                </StudentTextLink>
            </div>
        </div>
    );
};

StudentSeatWaiting.propTypes = {
    onStop: PropTypes.func.isRequired,
    pending: PropTypes.shape({
        createdAt: PropTypes.string,
        seatNumber: PropTypes.number.isRequired,
    }).isRequired,
};

export default StudentSeatWaiting;
