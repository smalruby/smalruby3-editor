/**
 * The［⛶ 映す］screen of an assignment (#1956 Q9・Q13): what the teacher puts on the
 * projector at the start of a lesson. Only the join code, the seats and the numbers
 * of joined (who entered today) / submitted (cleared for a lesson), large enough to read from the back of
 * the classroom (`$font-size-projection-*`). Students' names are never shown — a seat
 * is its number only.
 *
 * ［メッシュの様子］shows who is not on the mesh yet (#5765), only when the teacher presses it: the class sees
 * it. The button is there only when the class uses the mesh.
 *
 * It is drawn over the whole page (portal) while the assignment detail stays mounted
 * underneath, so the detail's 30-second refresh keeps changing the seats here too.
 * ［閉じる］goes back; Escape does the same (#3484). The stream's
 * ［⛶ 全画面で映す］opens the same screen.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import ReactDOM from 'react-dom';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import useClassroomMeshStatus from '../../containers/use-classroom-mesh-status.js';
import { summarizeAssignmentRow } from '../../lib/classroom-assignment-utils.js';
import { formatClassLabel } from '../../lib/classroom-class-label.js';
import { SEAT_STATES, clearedSummary, seatMemberId } from '../../lib/classroom-lesson-progress.js';
import { isEnteredToday } from '../../lib/classroom-presence.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import { ProjectionMeshBox, ProjectionMeshButton } from './projection-mesh.jsx';
import SeatColorLegend, {
    LESSON_SEAT_COLOR_ITEMS,
    MEMBER_SEAT_COLOR_ITEMS,
    SEAT_COLOR_MARKS,
    memberSeatColorKind,
} from './seat-color-legend.jsx';
import useEscapeLayer from './use-escape-layer.js';

export const projectionMessages = defineMessages({
    open: {
        defaultMessage: 'Project',
        description:
            'Button right of the assignment detail tabs: shows the join code and the seats large for the projector',
        id: 'gui.classroom.projection.open',
    },
    title: {
        defaultMessage: 'Screen for the projector',
        description: 'Accessible name of the projector screen (join code, seats and counts)',
        id: 'gui.classroom.projection.title',
    },
    close: {
        defaultMessage: 'Close',
        description: 'Button that closes the projector screen and goes back to the assignment',
        id: 'gui.classroom.projection.close',
    },
    hint: {
        defaultMessage: 'Choose "Class" in the menu and type this code',
        description: 'Projector screen: how students join, under the join code',
        id: 'gui.classroom.projection.hint',
    },
    joined: {
        defaultMessage: 'Joined {joined} / {capacity}',
        description: 'Projector screen: students who joined, of the seats',
        id: 'gui.classroom.projection.joined',
    },
    submitted: {
        defaultMessage: 'Submitted {count}',
        description: 'Projector screen: students who submitted',
        id: 'gui.classroom.projection.submitted',
    },
    lessonLoading: {
        defaultMessage: 'Loading…',
        description: 'Projector screen of a lesson assignment until its progress has been read',
        id: 'gui.classroom.projection.lessonLoading',
    },
    lessonError: {
        defaultMessage: "Couldn't load the lesson progress",
        description:
            'Projector screen of a lesson assignment when its progress could not be read (shown instead of the seats)',
        id: 'gui.classroom.projection.lessonError',
    },
    cleared: {
        defaultMessage: 'Cleared {count}',
        description: 'Projector screen of a lesson assignment: students who cleared the lesson',
        id: 'gui.classroom.projection.cleared',
    },
});

// The colour of a lesson seat: the lesson state, with「未参加」as the empty seat.
const lessonSeatKind = (tile) => (tile.state === SEAT_STATES.NOT_JOINED ? 'empty' : tile.state);

const SEAT_CLASSES = {
    empty: 'projectionSeatEmpty',
    joined: 'projectionSeatJoined',
    submitted: 'projectionSeatSubmitted',
    returned: 'projectionSeatReturned',
    notStarted: 'projectionSeatNotStarted',
    inProgress: 'projectionSeatJoined',
    cleared: 'projectionSeatSubmitted',
    loading: 'projectionSeatLoading',
};

/**
 * The colour of each seat (1 … studentCount) of the screen.
 * @param {object} params - inputs
 * @param {number} params.studentCount - the number of seats
 * @param {object} params.memberMap - memberId → member record, of those who entered today
 * @param {?Array<object>} params.lessonTiles - lesson seat tiles (lesson assignments), else null
 * @param {?string} params.lessonStatus - a lesson assignment: 'loading' | 'ready' | 'error'; null otherwise
 * @returns {Array<{number: number, kind: string}>} the seats in order
 */
const projectionSeats = ({ studentCount, memberMap, lessonTiles, lessonStatus = null }) =>
    Array.from({ length: studentCount }, (_, i) => {
        let kind;
        // A lesson seat is never drawn as an ordinary one: until the progress is read
        // it is「loading」(grey, no meaning in the legend).
        const member = memberMap[seatMemberId(i + 1)] || null;
        if (!lessonStatus) kind = memberSeatColorKind(member);
        else if (!lessonTiles || !lessonTiles[i]) kind = 'loading';
        else kind = member ? lessonSeatKind(lessonTiles[i]) : 'empty';
        return { number: i + 1, kind };
    });

const TeacherProjectionView = ({ classroom, group, lessonStatus, lessonTiles, members, submitsWork, onClose }) => {
    const intl = useIntl();
    // Esc is［閉じる］(#3484): back to the assignment, the focus on the button that opened it.
    useEscapeLayer(true, onClose);

    const { status: mesh } = useClassroomMeshStatus({ active: true, classroom, members });
    // Not kept: each time the screen opens, it starts without the box.
    const [meshShown, setMeshShown] = React.useState(false);
    // Nothing to show (any more): left open until the next day, the box must not come back without a press.
    if (!mesh && meshShown) setMeshShown(false);
    const handleMeshClick = React.useCallback(() => setMeshShown((shown) => !shown), []);

    // A seat is filled when its student enters today, also in a following week of the same assignment (#5489).
    const memberMap = React.useMemo(() => {
        const map = {};
        for (const m of members) if (isEnteredToday(m)) map[m.memberId] = m;
        return map;
    }, [members]);
    const studentCount = classroom.studentCount || 0;
    // A lesson assignment is decided by `lessonStatus` (it has a lesson), not by whether
    // its progress has arrived yet.
    const isLesson = Boolean(lessonStatus);
    const tilesReady = isLesson && lessonStatus === 'ready' && Boolean(lessonTiles);
    const seats = projectionSeats({
        studentCount,
        memberMap,
        lessonTiles: tilesReady ? lessonTiles : null,
        lessonStatus,
    });
    const summary = summarizeAssignmentRow({ members, studentCount });
    const cleared = tilesReady ? clearedSummary(lessonTiles).cleared : '-';
    const showSubmitted = !isLesson || submitsWork;
    const className = group ? formatClassLabel(group, intl) : classroom.className;

    return ReactDOM.createPortal(
        <div
            aria-label={intl.formatMessage(projectionMessages.title)}
            aria-modal="true"
            className={styles.projection}
            data-testid="classroom-projection"
            role="dialog"
        >
            <div className={styles.projectionHeader}>
                <span className={styles.projectionTitle} data-testid="classroom-projection-title">
                    {classroom.assignmentName ? `${className} › ${classroom.assignmentName}` : className}
                </span>
                {mesh ? (
                    <ProjectionMeshButton failed={mesh.failed} pressed={meshShown} onClick={handleMeshClick} />
                ) : null}
                {/* The teacher is looking at the projector: the focus starts here so Enter goes back. */}
                <ClassroomButton autoFocus dataTestId="classroom-projection-close" onClick={onClose}>
                    <FormattedMessage {...projectionMessages.close} />
                </ClassroomButton>
            </div>
            <div className={styles.projectionTop}>
                <span className={styles.projectionLabel}>
                    <FormattedMessage
                        defaultMessage="Join Code"
                        description="Join code label"
                        id="gui.classroom.joinCode.label"
                    />
                </span>
                <span className={styles.projectionCode} data-testid="classroom-projection-code">
                    {String(classroom.joinCode || '').toLowerCase()}
                </span>
                <span className={styles.projectionHint}>
                    <FormattedMessage {...projectionMessages.hint} />
                </span>
                {mesh && meshShown ? <ProjectionMeshBox mesh={mesh} /> : null}
                <div className={styles.projectionCounts} data-testid="classroom-projection-counts">
                    <span
                        className={classNames(styles.projectionCount, styles.projectionCountJoined)}
                        data-testid="classroom-projection-joined"
                    >
                        <FormattedMessage
                            {...projectionMessages.joined}
                            values={{ joined: summary.joinedToday, capacity: summary.capacity }}
                        />
                    </span>
                    {isLesson ? (
                        <span
                            className={classNames(styles.projectionCount, styles.projectionCountDone)}
                            data-testid="classroom-projection-cleared"
                        >
                            <FormattedMessage {...projectionMessages.cleared} values={{ count: cleared }} />
                        </span>
                    ) : null}
                    {showSubmitted ? (
                        <span
                            className={classNames(styles.projectionCount, styles.projectionCountDone)}
                            data-testid="classroom-projection-submitted"
                        >
                            <FormattedMessage
                                {...projectionMessages.submitted}
                                values={{ count: summary.submitted }}
                            />
                        </span>
                    ) : null}
                </div>
            </div>
            <SeatColorLegend
                className={styles.projectionLegend}
                items={isLesson ? LESSON_SEAT_COLOR_ITEMS : MEMBER_SEAT_COLOR_ITEMS}
                testId="classroom-projection-legend"
            >
                {lessonStatus === 'loading' ? (
                    <span className={styles.projectionNotice} data-testid="classroom-projection-lesson-loading">
                        <FormattedMessage {...projectionMessages.lessonLoading} />
                    </span>
                ) : null}
            </SeatColorLegend>
            {lessonStatus === 'error' ? (
                <p className={styles.projectionError} data-testid="classroom-projection-lesson-error" role="alert">
                    <FormattedMessage {...projectionMessages.lessonError} />
                </p>
            ) : (
                <div
                    className={styles.projectionSeats}
                    data-testid="classroom-projection-seats"
                    style={{ gridTemplateRows: `repeat(${Math.max(1, Math.ceil(studentCount / 10))}, 1fr)` }}
                >
                    {seats.map((seat) => (
                        <span
                            className={classNames(styles.projectionSeat, styles[SEAT_CLASSES[seat.kind]])}
                            data-seat-color={seat.kind}
                            data-testid={`classroom-projection-seat-${seat.number}`}
                            key={seat.number}
                        >
                            {seat.number}
                            {SEAT_COLOR_MARKS[seat.kind] ? (
                                <span aria-hidden="true" className={styles.projectionSeatMark}>
                                    {SEAT_COLOR_MARKS[seat.kind]}
                                </span>
                            ) : null}
                        </span>
                    ))}
                </div>
            )}
        </div>,
        document.body,
    );
};

TeacherProjectionView.propTypes = {
    /** The assignment (joinCode, studentCount, assignmentName, className). */
    classroom: PropTypes.object.isRequired,
    /** The class it belongs to (for「技術 2026年度 2年1組」); null for old data. */
    group: PropTypes.object,
    /** A lesson assignment: whether its progress is 'loading' / 'ready' / 'error'; null for an ordinary one. */
    lessonStatus: PropTypes.oneOf(['loading', 'ready', 'error']),
    /** Lesson seat tiles (`seatTile`) once the progress is read; null otherwise. */
    lessonTiles: PropTypes.arrayOf(PropTypes.shape({ state: PropTypes.string.isRequired })),
    members: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** A lesson assignment that also takes the work (shows「提出」too). */
    submitsWork: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
};

export { lessonSeatKind, projectionSeats };
export default TeacherProjectionView;
