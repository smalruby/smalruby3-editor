import PropTypes from 'prop-types';
import React, { useCallback, useId, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { parseSeatNumberInput } from '../../lib/classroom-seat-selection.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import StudentMainButton from './student-main-button.jsx';
import partStyles from './student-screen-parts.css';
import StudentSeatWaiting from './student-seat-waiting.jsx';
import StudentTextLink from './student-text-link.jsx';

const messages = defineMessages({
    numberInputLabel: {
        defaultMessage: 'Seat number',
        description: 'Accessible label of the seat number input on the seat selection screen',
        id: 'gui.classroom.studentSeat.numberInputLabel',
    },
    numberInputPlaceholder: {
        defaultMessage: '1-{seatCount}',
        description: 'Placeholder of the seat number input showing the range of seat numbers',
        id: 'gui.classroom.studentSeat.numberInputPlaceholder',
    },
    numberError: {
        defaultMessage: 'Type a number from 1 to {seatCount}.',
        description: 'Error shown when the typed seat number is empty, not a number or out of range',
        id: 'gui.classroom.studentSeat.numberError',
    },
});

const padSeat = (n) => String(n).padStart(2, '0');

const StudentSeatSelector = ({
    seatCount,
    selectedSeat,
    isLoading,
    error,
    errorTitle,
    kickedNotice,
    kickRequestPending,
    seatLostNotice = false,
    kickRequestRejectedNotice,
    previousSeat,
    onSelectSeat,
    onConfirmJoin,
    onDismissKickedNotice,
    onDismissKickRequestRejectedNotice,
    onStopWaiting,
}) => {
    const intl = useIntl();
    const [seatInput, setSeatInput] = useState('');
    const [seatInputError, setSeatInputError] = useState(null);
    const [numberFormOpen, setNumberFormOpen] = useState(false);
    // Screen readers learn which seat was used last time from the heading line.
    const previousNoteId = useId();
    // 読み上げ向けに、誤りのある番号の欄からエラーの文を指す（aria-describedby・#3015）。
    const seatInputErrorId = useId();

    const handleOpenNumberForm = useCallback(() => setNumberFormOpen(true), []);

    const handleReselect = useCallback(() => onSelectSeat(null), [onSelectSeat]);

    const handleSeatInputChange = useCallback((e) => {
        setSeatInput(e.target.value);
        setSeatInputError(null);
    }, []);

    const handleSeatInputSubmit = useCallback(
        (e) => {
            e.preventDefault();
            const { seat } = parseSeatNumberInput(seatInput, seatCount);
            if (!seat) {
                setSeatInputError(intl.formatMessage(messages.numberError, { seatCount }));
                return;
            }
            onSelectSeat(seat);
        },
        [intl, seatInput, seatCount, onSelectSeat],
    );

    const handleSeatClick = useCallback(
        (e) => onSelectSeat(parseInt(e.currentTarget.dataset.seat, 10)),
        [onSelectSeat],
    );

    if (kickRequestPending) {
        return (
            <div data-testid="classroom-phase-student-seat">
                <StudentSeatWaiting pending={kickRequestPending} onStop={onStopWaiting} />
                <ErrorDisplay error={error} errorTitle={errorTitle} />
            </div>
        );
    }

    return (
        <div className={styles.studentSeatLayout} data-testid="classroom-phase-student-seat">
            <div className={styles.studentMain} data-testid="classroom-seat-main">
                {selectedSeat ? (
                    // Tapping a seat goes straight to this confirmation, with Join
                    // right under the number instead of far up in the right
                    // column (#1305 S1). One main action per step (R2).
                    <div className={styles.seatConfirmStep} data-testid="classroom-seat-confirm">
                        <div data-testid="classroom-selected-seat" style={{ display: 'none' }}>
                            {selectedSeat}
                        </div>
                        <div className={styles.seatConfirm} data-testid="classroom-seat-confirm-message">
                            <div className={styles.seatConfirmTitle}>
                                <FormattedMessage
                                    defaultMessage="Is {seatNumber} your seat number?"
                                    description="Large question shown before joining with the selected seat"
                                    id="gui.classroom.studentSeat.confirmTitle"
                                    values={{ seatNumber: padSeat(selectedSeat) }}
                                />
                            </div>
                        </div>
                        {/* 主ボタンは横幅いっぱい、「選び直す」は下の導線の行の左（#3864）。
                            「選び直す」は小さなリンク: 主ボタンと同じ重さに見せない */}
                        <div className={styles.seatConfirmButtons}>
                            <StudentMainButton
                                dataTestId="classroom-confirm-seat"
                                disabled={isLoading}
                                onClick={onConfirmJoin}
                            >
                                <FormattedMessage
                                    defaultMessage="Yes, I am number {seatNumber}"
                                    description="Main button answering the question before joining with the selected seat"
                                    id="gui.classroom.studentSeat.join"
                                    values={{ seatNumber: padSeat(selectedSeat) }}
                                />
                            </StudentMainButton>
                            <div className={partStyles.welcomeLinks}>
                                <StudentTextLink
                                    dataTestId="classroom-seat-reselect"
                                    disabled={isLoading}
                                    onClick={handleReselect}
                                >
                                    <FormattedMessage
                                        defaultMessage="Choose again"
                                        description="Button on the seat confirmation that goes back to the seat buttons"
                                        id="gui.classroom.studentSeat.reselect"
                                    />
                                </StudentTextLink>
                            </div>
                        </div>
                    </div>
                ) : (
                    <React.Fragment>
                        {/* The previous seat shares the heading line so 40 seats still
                            fit in 1300x600 (#1796). */}
                        <div className={styles.seatHeading} data-testid="classroom-seat-heading">
                            <h2 className={partStyles.studentTitle}>
                                <FormattedMessage
                                    defaultMessage="Select your seat number"
                                    description="Seat selection prompt"
                                    id="gui.classroom.studentSeat.prompt"
                                />
                            </h2>
                            {previousSeat && (
                                <div
                                    className={styles.seatPreviousNote}
                                    data-testid="classroom-seat-previous"
                                    id={previousNoteId}
                                >
                                    <FormattedMessage
                                        defaultMessage="Last time you were number {seatNumber}"
                                        description="Shown next to the seat selection heading: the seat this PC joined the same class with last time. The seat is highlighted but never picked automatically"
                                        id="gui.classroom.studentSeat.previousSeat"
                                        values={{ seatNumber: padSeat(previousSeat) }}
                                    />
                                </div>
                            )}
                        </div>
                        <div className={styles.seatGrid} data-testid="classroom-seat-grid">
                            {Array.from({ length: seatCount }, (_, i) => i + 1).map((n) => {
                                const isPrevious = previousSeat === n;
                                return (
                                    <button
                                        className={`${styles.seatButton} ${isPrevious ? styles.seatPrevious : ''}`}
                                        aria-describedby={isPrevious ? previousNoteId : null}
                                        data-previous={isPrevious ? '1' : '0'}
                                        data-seat={n}
                                        data-testid={`classroom-seat-${n}`}
                                        key={n}
                                        onClick={handleSeatClick}
                                    >
                                        <span className={styles.seatButtonTop}>
                                            <span className={styles.seatButtonNumber}>{n}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        {/* Typing the number is only the fallback for a student who
                            cannot find it among the buttons (#1305 S1). */}
                        {numberFormOpen ? (
                            <form
                                className={styles.seatNumberForm}
                                data-testid="classroom-seat-number-form"
                                onSubmit={handleSeatInputSubmit}
                            >
                                <input
                                    aria-describedby={seatInputError ? seatInputErrorId : null}
                                    aria-invalid={seatInputError ? true : null}
                                    aria-label={intl.formatMessage(messages.numberInputLabel)}
                                    autoFocus
                                    className={styles.seatNumberInput}
                                    data-testid="classroom-seat-number-input"
                                    inputMode="numeric"
                                    onChange={handleSeatInputChange}
                                    placeholder={intl.formatMessage(messages.numberInputPlaceholder, { seatCount })}
                                    type="text"
                                    value={seatInput}
                                />
                                <ClassroomButton dataTestId="classroom-seat-number-submit" type="submit">
                                    <FormattedMessage
                                        defaultMessage="Use this number"
                                        description="Button next to the seat number input"
                                        id="gui.classroom.studentSeat.numberSubmit"
                                    />
                                </ClassroomButton>
                            </form>
                        ) : (
                            <button
                                className={`${styles.linkButton} ${styles.seatNumberToggle}`}
                                data-testid="classroom-seat-number-toggle"
                                onClick={handleOpenNumberForm}
                                type="button"
                            >
                                <FormattedMessage
                                    defaultMessage="Can't find your number?"
                                    description="Link under the seat buttons that opens the seat number input"
                                    id="gui.classroom.studentSeat.numberToggle"
                                />
                            </button>
                        )}
                        {seatInputError && (
                            <div
                                className={styles.errorText}
                                data-testid="classroom-seat-number-error"
                                id={seatInputErrorId}
                            >
                                {seatInputError}
                            </div>
                        )}
                    </React.Fragment>
                )}
                {/* The right column is already full with banners, and a long error
                    (e.g. network unreachable with the API host) would overflow
                    600px there (#1221). */}
                <ErrorDisplay error={error} errorTitle={errorTitle} />
            </div>
            <div className={styles.studentNotices} data-testid="classroom-seat-notices">
                {seatLostNotice && !kickedNotice && (
                    <div className={styles.kickedBanner} data-testid="classroom-seat-lost-banner" role="status">
                        <div className={styles.kickedBannerText}>
                            <strong>
                                <FormattedMessage
                                    defaultMessage="Please choose your seat number again."
                                    description="Banner on the seat selection when the session ended (for example, another device took the seat over)"
                                    id="gui.classroom.studentSeat.seatLost"
                                />
                            </strong>
                        </div>
                    </div>
                )}
                {kickedNotice && (
                    <div className={styles.kickedBanner} data-testid="classroom-kicked-banner">
                        <div className={styles.kickedBannerText}>
                            <strong>
                                <FormattedMessage
                                    defaultMessage="You were removed from this assignment by your teacher."
                                    description="Banner shown when the teacher kicked the student"
                                    id="gui.classroom.kicked.banner.title"
                                />
                            </strong>
                            <div>
                                <FormattedMessage
                                    defaultMessage="Pick your seat again to rejoin {className}."
                                    description="Banner subtitle prompting the student to re-pick a seat after a kick"
                                    id="gui.classroom.kicked.banner.subtitle"
                                    values={{ className: kickedNotice.className || '' }}
                                />
                            </div>
                        </div>
                        {onDismissKickedNotice && (
                            <button
                                aria-label="dismiss"
                                className={styles.kickedBannerDismiss}
                                data-testid="classroom-kicked-banner-dismiss"
                                onClick={onDismissKickedNotice}
                                type="button"
                            >
                                ×
                            </button>
                        )}
                    </div>
                )}
                {kickRequestRejectedNotice && (
                    <div className={styles.kickRequestRejectedBanner} data-testid="kick-request-rejected-banner">
                        <div className={styles.kickRequestRejectedText}>
                            <FormattedMessage
                                defaultMessage="Your teacher did not free seat {seatNumber}. Please talk to your teacher."
                                description="Banner shown after the teacher rejected (or the TTL expired) the request to free the seat"
                                id="gui.classroom.kickRequest.rejectedBanner"
                                values={{
                                    seatNumber: String(kickRequestRejectedNotice.seatNumber).padStart(2, '0'),
                                }}
                            />
                        </div>
                        {onDismissKickRequestRejectedNotice && (
                            <button
                                aria-label="dismiss"
                                className={styles.kickedBannerDismiss}
                                data-testid="kick-request-rejected-banner-dismiss"
                                onClick={onDismissKickRequestRejectedNotice}
                                type="button"
                            >
                                ×
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

StudentSeatSelector.propTypes = {
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    isLoading: PropTypes.bool,
    kickedNotice: PropTypes.shape({
        joinCode: PropTypes.string,
        className: PropTypes.string,
        seatNumber: PropTypes.number,
    }),
    kickRequestPending: PropTypes.shape({
        requestId: PropTypes.string,
        joinCode: PropTypes.string,
        seatNumber: PropTypes.number,
        createdAt: PropTypes.string,
    }),
    kickRequestRejectedNotice: PropTypes.shape({
        seatNumber: PropTypes.number,
    }),
    onConfirmJoin: PropTypes.func.isRequired,
    onDismissKickRequestRejectedNotice: PropTypes.func,
    onDismissKickedNotice: PropTypes.func,
    onSelectSeat: PropTypes.func.isRequired,
    onStopWaiting: PropTypes.func,
    previousSeat: PropTypes.number,
    seatCount: PropTypes.number.isRequired,
    seatLostNotice: PropTypes.bool,
    selectedSeat: PropTypes.number,
};

export default StudentSeatSelector;
