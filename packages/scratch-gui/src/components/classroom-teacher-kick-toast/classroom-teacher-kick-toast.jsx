import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { inClassroomToastRegion } from '../classroom-toast/classroom-toast.jsx';
import styles from './classroom-teacher-kick-toast.css';

/**
 * One kick request with its approve / reject / open-assignment buttons.
 * @param {object} props - component props
 * @param {object} props.request - pending kick request (GET /kick-requests/pending)
 * @param {boolean} props.busy - an action on this request is in flight
 * @param {boolean} props.openDisabled - the assignment cannot be opened now
 * @param {Function} props.onApprove - called with the request
 * @param {Function} props.onReject - called with the request
 * @param {Function} props.onOpenAssignment - called with the request
 * @returns {React.ReactElement} the row
 */
const KickRequestRow = ({ request, busy, openDisabled, onApprove, onReject, onOpenAssignment }) => {
    const handleApprove = useCallback(() => onApprove(request), [onApprove, request]);
    const handleReject = useCallback(() => onReject(request), [onReject, request]);
    const handleOpen = useCallback(() => onOpenAssignment(request), [onOpenAssignment, request]);
    return (
        <div
            className={styles.row}
            data-request-id={request.requestId}
            data-testid="classroom-teacher-kick-toast-request"
        >
            <div className={styles.title}>
                <FormattedMessage
                    defaultMessage="Seat {seatNumber}: a student is waiting on another Chromebook"
                    description="Teacher kick-request toast: what is requested (#1200)"
                    id="gui.classroomTeacherKick.title"
                    values={{ seatNumber: String(request.seatNumber).padStart(2, '0') }}
                />
            </div>
            <div className={styles.meta}>
                {[request.className, request.assignmentName].filter(Boolean).join(' / ')}
            </div>
            {request.reason ? (
                <div className={styles.reason} data-testid="classroom-teacher-kick-toast-reason">
                    {`「${request.reason}」`}
                </div>
            ) : null}
            <div className={styles.actions}>
                <button
                    className={styles.approve}
                    data-testid="classroom-teacher-kick-toast-approve"
                    disabled={busy}
                    onClick={handleApprove}
                >
                    <FormattedMessage
                        defaultMessage="Get the seat ready"
                        description="Teacher kick-request toast: approve (removes the student in the seat) (#1200)"
                        id="gui.classroomTeacherKick.approve"
                    />
                </button>
                <button
                    className={styles.button}
                    data-testid="classroom-teacher-kick-toast-reject"
                    disabled={busy}
                    onClick={handleReject}
                >
                    <FormattedMessage
                        defaultMessage="Decline"
                        description="Teacher kick-request toast: reject (#1200)"
                        id="gui.classroomTeacherKick.reject"
                    />
                </button>
                <button
                    className={styles.link}
                    data-testid="classroom-teacher-kick-toast-open"
                    disabled={openDisabled}
                    onClick={handleOpen}
                >
                    <FormattedMessage
                        defaultMessage="Open assignment"
                        description="Teacher kick-request toast: open the assignment in class management (#1200)"
                        id="gui.classroomTeacherKick.openAssignment"
                    />
                </button>
            </div>
        </div>
    );
};

KickRequestRow.propTypes = {
    openDisabled: PropTypes.bool,
    busy: PropTypes.bool,
    onApprove: PropTypes.func.isRequired,
    onOpenAssignment: PropTypes.func.isRequired,
    onReject: PropTypes.func.isRequired,
    request: PropTypes.shape({
        requestId: PropTypes.string.isRequired,
        seatNumber: PropTypes.number,
        className: PropTypes.string,
        assignmentName: PropTypes.string,
        reason: PropTypes.string,
    }).isRequired,
};

/**
 * Bottom-of-screen notice of pending kick requests for a logged-in teacher
 * (#1200). As a toast it shows the oldest request and how many more are
 * waiting (requests are summarized, never stacked); as a list (opened from
 * the teacher menu or "show all") it shows every pending request.
 * @param {object} props - component props
 * @param {Array<object>} props.requests - pending requests, oldest first
 * @param {boolean} props.expanded - show every request instead of the first
 * @param {Array<string>} props.busyIds - request ids with an action in flight
 * @param {?string} props.error - last action error, if any
 * @param {boolean} [props.openDisabled] - class management cannot move to another screen now (#5912)
 * @param {Function} props.onApprove - approve a request
 * @param {Function} props.onReject - reject a request
 * @param {Function} props.onOpenAssignment - open the request's assignment
 * @param {Function} props.onShowAll - switch to the list
 * @param {Function} props.onLater - hide until the next new request
 * @returns {React.ReactElement} the toast
 */
const ClassroomTeacherKickToast = ({
    openDisabled = false,
    requests,
    expanded,
    busyIds,
    error,
    onApprove,
    onReject,
    onOpenAssignment,
    onShowAll,
    onLater,
}) => {
    const shown = expanded ? requests : requests.slice(0, 1);
    const others = requests.length - shown.length;
    // The bottom-left place shared with the result toasts (#3011): they line up, not overlap.
    return inClassroomToastRegion(
        <div aria-live="polite" className={styles.toast} data-testid="classroom-teacher-kick-toast" role="status">
            <div className={styles.header}>
                <FormattedMessage
                    defaultMessage="{count, plural, one {A student is waiting for a seat} other {# students are waiting for seats}}"
                    description="Teacher kick-request toast header with the number of pending requests (#1200)"
                    id="gui.classroomTeacherKick.header"
                    values={{ count: requests.length }}
                />
            </div>
            <div className={styles.body}>
                {shown.map((request) => (
                    <KickRequestRow
                        busy={busyIds.includes(request.requestId)}
                        key={request.requestId}
                        request={request}
                        onApprove={onApprove}
                        openDisabled={openDisabled}
                        onOpenAssignment={onOpenAssignment}
                        onReject={onReject}
                    />
                ))}
            </div>
            {error ? (
                <div className={styles.error} data-testid="classroom-teacher-kick-toast-error">
                    {error}
                </div>
            ) : null}
            <div className={styles.footer}>
                {others > 0 ? (
                    <button
                        className={styles.link}
                        data-testid="classroom-teacher-kick-toast-show-all"
                        onClick={onShowAll}
                    >
                        <FormattedMessage
                            defaultMessage="{count} more"
                            description="Teacher kick-request toast: show the other pending requests (#1200)"
                            id="gui.classroomTeacherKick.others"
                            values={{ count: others }}
                        />
                    </button>
                ) : null}
                <button className={styles.button} data-testid="classroom-teacher-kick-toast-later" onClick={onLater}>
                    <FormattedMessage
                        defaultMessage="Later"
                        description="Teacher kick-request toast: hide for now (the menu keeps the count) (#1200)"
                        id="gui.classroomTeacherKick.later"
                    />
                </button>
            </div>
        </div>,
    );
};

ClassroomTeacherKickToast.propTypes = {
    busyIds: PropTypes.arrayOf(PropTypes.string).isRequired,
    error: PropTypes.string,
    expanded: PropTypes.bool,
    onApprove: PropTypes.func.isRequired,
    onLater: PropTypes.func.isRequired,
    onOpenAssignment: PropTypes.func.isRequired,
    onReject: PropTypes.func.isRequired,
    onShowAll: PropTypes.func.isRequired,
    openDisabled: PropTypes.bool,
    requests: PropTypes.arrayOf(PropTypes.object).isRequired,
};

export default ClassroomTeacherKickToast;
