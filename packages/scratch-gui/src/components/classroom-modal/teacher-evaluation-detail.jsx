/**
 * The right column of the grading screen (#1962・#1956 Q10): the seat chosen in the
 * gradebook table, with its grade, reason and comment under visible labels (R1).
 * The table shows only the grades so 40 seats × several assignments fit; the
 * longer fields live here, one seat at a time. ‹ › at the top right move to the
 * previous / next seat that submitted the same assignment (at the top so they stay
 * visible when the column is low and scrolls). [Open the work] next to the
 * assignment's name opens the seat's work in the editor (#1980).
 */
import PropTypes from 'prop-types';
import React, { useCallback, useId } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { GRADE_ORDER } from '../../lib/classroom-evaluation/evaluation-utils.js';
import Spinner from '../spinner/spinner.jsx';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';

const GRADES = [...GRADE_ORDER].reverse(); // S, A, B, C

export const detailMessages = defineMessages({
    fieldGrade: {
        defaultMessage: 'Grade',
        description: 'Grading screen: label of the grade (S/A/B/C) field of the chosen seat',
        id: 'gui.classroom.evaluation.fieldGrade',
    },
    fieldReason: {
        defaultMessage: 'Reason (teacher only)',
        description: 'Grading screen: label of the reason field of the chosen seat (the student does not see it)',
        id: 'gui.classroom.evaluation.fieldReason',
    },
    previousComment: {
        defaultMessage: 'Previous comment (before submitting again)',
        description: "Teacher screens: label of the comment returned on the student's earlier submission (#5554)",
        id: 'gui.classroom.teacherDetail.previousComment',
    },
    fieldComment: {
        defaultMessage: 'Comment to the student',
        description: 'Grading screen: label of the comment field of the chosen seat (returned to the student)',
        id: 'gui.classroom.evaluation.fieldComment',
    },
    title: {
        defaultMessage: 'Seat {seat}',
        description: 'Grading screen: heading of the right column, the seat chosen in the table (#1962)',
        id: 'gui.classroom.evaluation.detailTitle',
    },
    prev: {
        defaultMessage: 'Previous seat {seat}',
        description:
            'Grading screen: accessible name of ‹ (the previous seat that submitted, #1962). {seat} is the number ' +
            'shown on the button, empty at the first seat',
        id: 'gui.classroom.evaluation.detailPrev',
    },
    next: {
        defaultMessage: 'Next seat {seat}',
        description:
            'Grading screen: accessible name of › (the next seat that submitted, #1962). {seat} is the number ' +
            'shown on the button, empty at the last seat',
        id: 'gui.classroom.evaluation.detailNext',
    },
    empty: {
        defaultMessage: 'No work has been submitted.',
        description: 'Grading screen: right column when no seat submitted the chosen assignments (#1962)',
        id: 'gui.classroom.evaluation.detailEmpty',
    },
    aiDraft: {
        defaultMessage: 'AI draft',
        description: 'Grading screen: tag next to a grade the AI proposed and the teacher has not changed (#1962)',
        id: 'gui.classroom.evaluation.aiDraft',
    },
    needsReview: {
        defaultMessage: 'Needs check',
        description: 'Grading screen: tag of a cell the AI was unsure about',
        id: 'gui.classroom.evaluation.needsReview',
    },
    needsReviewTitle: {
        defaultMessage: 'The AI was unsure about this one.',
        description: 'Grading screen: tooltip of the "Check" tag',
        id: 'gui.classroom.evaluation.needsReviewTitle',
    },
    needsReviewAi: {
        defaultMessage: 'Needs check: the AI was unsure',
        description: 'Grading screen: the "Needs check" tag when the AI said it was unsure about the grade',
        id: 'gui.classroom.evaluation.needsReviewAi',
    },
    needsReviewShape: {
        defaultMessage: 'Needs check: same shape, different grade',
        description:
            'Grading screen: the "Needs check" tag when works with the same shape tags got different grades ' +
            '(the last check after grading everyone)',
        id: 'gui.classroom.evaluation.needsReviewShape',
    },
    needsReviewAnalysis: {
        defaultMessage: 'Needs check: the work could not be read',
        description: 'Grading screen: the "Needs check" tag when the submitted work could not be analyzed',
        id: 'gui.classroom.evaluation.needsReviewAnalysis',
    },
    openWork: {
        defaultMessage: 'Open the work',
        description:
            "Grading screen: button in the right column that opens the chosen seat's work in the editor " +
            '(closes the classroom screen, #1980)',
        id: 'gui.classroom.evaluation.openWork',
    },
    openingWork: {
        defaultMessage: 'Opening…',
        description:
            'Grading screen: [Open the work] while the work is being opened (it cannot be pressed again, #1980)',
        id: 'gui.classroom.evaluation.openingWork',
    },
    returned: {
        defaultMessage: 'Returned',
        description: 'Grading screen: tag of a cell whose comment was returned to the student',
        id: 'gui.classroom.evaluation.returned',
    },
});

const pad = (seat) => String(seat).padStart(2, '0');

const REVIEW_REASON_MESSAGES = {
    ai: detailMessages.needsReviewAi,
    shape: detailMessages.needsReviewShape,
    analysis: detailMessages.needsReviewAnalysis,
};

/**
 * The 「要確認」 tag of a cell with why it needs a check (「要確認: AI が迷った」).
 * A grade saved before has no reason (it is not saved): then only 「要確認」.
 * @param {object} intl - react-intl
 * @param {?object} cell - the cell
 * @returns {string} the text of the tag
 */
export const needsReviewText = (intl, cell) =>
    intl.formatMessage(REVIEW_REASON_MESSAGES[cell && cell.reviewReason] || detailMessages.needsReview);

const TeacherEvaluationDetail = ({
    cell,
    classroomId,
    comment,
    lessonName,
    nextSeat,
    openingWork = false,
    prevSeat,
    seatNumber,
    onOpenWork,
    onSelectSeat,
    onSetCellGrade,
    onSetCellReason,
    onSetComment,
}) => {
    const intl = useIntl();
    const gradeId = useId();
    const reasonId = useId();
    const commentId = useId();
    const handleGradeChange = useCallback(
        (e) => onSetCellGrade(seatNumber, classroomId, e.target.value),
        [onSetCellGrade, seatNumber, classroomId],
    );
    const handleReasonChange = useCallback(
        (e) => onSetCellReason(seatNumber, classroomId, e.target.value),
        [onSetCellReason, seatNumber, classroomId],
    );
    const handleCommentChange = useCallback(
        (e) => onSetComment(seatNumber, classroomId, e.target.value),
        [onSetComment, seatNumber, classroomId],
    );
    const handlePrev = useCallback(() => onSelectSeat(prevSeat, classroomId), [onSelectSeat, prevSeat, classroomId]);
    const handleNext = useCallback(() => onSelectSeat(nextSeat, classroomId), [onSelectSeat, nextSeat, classroomId]);
    const handleOpenWork = useCallback(
        () => onOpenWork(seatNumber, classroomId),
        [onOpenWork, seatNumber, classroomId],
    );

    if (!cell) {
        return (
            <aside className={styles.evalDetail} data-testid="classroom-eval-detail">
                <p className={styles.evalDetailEmpty} data-testid="classroom-eval-detail-empty">
                    {intl.formatMessage(detailMessages.empty)}
                </p>
            </aside>
        );
    }
    return (
        <aside className={styles.evalDetail} data-testid="classroom-eval-detail">
            <div className={styles.evalDetailHeader}>
                <h3 className={styles.evalDetailTitle} data-testid="classroom-eval-detail-title">
                    {intl.formatMessage(detailMessages.title, { seat: pad(seatNumber) })}
                </h3>
                <div className={styles.evalDetailNav}>
                    <ClassroomButton
                        ariaLabel={intl
                            .formatMessage(detailMessages.prev, { seat: prevSeat === null ? '' : pad(prevSeat) })
                            .trim()}
                        dataTestId="classroom-eval-detail-prev"
                        disabled={prevSeat === null}
                        variant="text"
                        onClick={handlePrev}
                    >
                        {prevSeat === null ? '‹' : `‹ ${pad(prevSeat)}`}
                    </ClassroomButton>
                    <ClassroomButton
                        ariaLabel={intl
                            .formatMessage(detailMessages.next, { seat: nextSeat === null ? '' : pad(nextSeat) })
                            .trim()}
                        dataTestId="classroom-eval-detail-next"
                        disabled={nextSeat === null}
                        variant="text"
                        onClick={handleNext}
                    >
                        {nextSeat === null ? '›' : `${pad(nextSeat)} ›`}
                    </ClassroomButton>
                </div>
            </div>
            <div className={styles.evalDetailLessonRow}>
                <span className={styles.evalDetailLesson} data-testid="classroom-eval-detail-lesson">
                    {lessonName}
                </span>
                {onOpenWork && (
                    <ClassroomButton
                        ariaBusy={openingWork || null}
                        className={styles.evalDetailOpenWork}
                        dataTestId="classroom-eval-detail-open-work"
                        disabled={!cell.submissionId || openingWork}
                        onClick={handleOpenWork}
                    >
                        {openingWork && <Spinner small className={styles.evalSpinner} level="info-blue" />}
                        {intl.formatMessage(openingWork ? detailMessages.openingWork : detailMessages.openWork)}
                    </ClassroomButton>
                )}
            </div>
            <div className={styles.evalDetailGradeRow}>
                <label className={styles.evalDetailLabel} htmlFor={gradeId}>
                    {intl.formatMessage(detailMessages.fieldGrade)}
                </label>
                <select
                    className={styles.evalGradeSelect}
                    data-testid={`classroom-eval-grade-${seatNumber}-${classroomId}`}
                    id={gradeId}
                    value={cell.grade || ''}
                    onChange={handleGradeChange}
                >
                    <option value="">{'—'}</option>
                    {GRADES.map((grade) => (
                        <option key={grade} value={grade}>
                            {grade}
                        </option>
                    ))}
                </select>
                {cell.grade && !cell.gradeEdited && (
                    <span className={styles.evalTag} data-testid="classroom-eval-detail-ai-draft">
                        {intl.formatMessage(detailMessages.aiDraft)}
                    </span>
                )}
                {cell.needsReview && (
                    <span
                        className={styles.evalNeedsReviewBadge}
                        data-reason={cell.reviewReason || ''}
                        data-testid="classroom-eval-detail-needs-review"
                        title={cell.reviewReason ? null : intl.formatMessage(detailMessages.needsReviewTitle)}
                    >
                        {needsReviewText(intl, cell)}
                    </span>
                )}
                {cell.returned && (
                    <span className={styles.evalReturnedBadge}>{intl.formatMessage(detailMessages.returned)}</span>
                )}
            </div>
            <label className={styles.evalDetailLabel} htmlFor={reasonId}>
                {intl.formatMessage(detailMessages.fieldReason)}
            </label>
            <textarea
                className={styles.evalReasonInput}
                data-testid={`classroom-eval-reason-${seatNumber}-${classroomId}`}
                id={reasonId}
                rows={2}
                value={cell.reason || ''}
                onChange={handleReasonChange}
            />
            {cell.previousTeacherComment && (
                <div className={styles.previousTeacherComment} data-testid="classroom-eval-detail-previous-comment">
                    <b className={styles.previousTeacherCommentLabel}>
                        {intl.formatMessage(detailMessages.previousComment)}
                    </b>
                    {cell.previousTeacherComment}
                </div>
            )}
            <label className={styles.evalDetailLabel} htmlFor={commentId}>
                {intl.formatMessage(detailMessages.fieldComment)}
            </label>
            <textarea
                className={styles.evalCommentInput}
                data-testid={`classroom-eval-comment-${seatNumber}-${classroomId}`}
                id={commentId}
                rows={3}
                value={comment || ''}
                onChange={handleCommentChange}
            />
        </aside>
    );
};

TeacherEvaluationDetail.propTypes = {
    /** The chosen cell (`getCell`), or null when nothing was submitted. */
    cell: PropTypes.object,
    classroomId: PropTypes.string,
    comment: PropTypes.string,
    lessonName: PropTypes.string,
    nextSeat: PropTypes.number,
    /** A work is being opened: [Open the work] waits (#1980). */
    openingWork: PropTypes.bool,
    prevSeat: PropTypes.number,
    seatNumber: PropTypes.number,
    /** (seat, classroomId) → opens the work in the editor (#1980). Without it there is no button. */
    onOpenWork: PropTypes.func,
    onSelectSeat: PropTypes.func.isRequired,
    onSetCellGrade: PropTypes.func.isRequired,
    onSetCellReason: PropTypes.func.isRequired,
    onSetComment: PropTypes.func.isRequired,
};

export default TeacherEvaluationDetail;
