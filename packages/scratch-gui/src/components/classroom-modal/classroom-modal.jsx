import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { formatStudentClassName } from '../../lib/classroom-class-label.js';
import { isResubmit } from '../../lib/classroom-menu-submit.js';
import { CLASSROOM_STUDENT_EVENTS } from '../../lib/classroom-student-analytics.js';
import { canSubmitAssignment } from '../../lib/lessons/assignment-progress.js';
import Box from '../box/box.jsx';
import styles from './classroom-modal.css';
import StudentAssignmentPanel from './student-assignment-panel.jsx';
import StudentClassAssignments from './student-class-assignments.jsx';
import {
    StudentClassListLink,
    StudentLinkRow,
    StudentStreamCurrent,
    StudentStreamPrevious,
    StudentStreamToday,
    StudentStreamTodayBadge,
} from './student-class-stream.jsx';
import StudentJoinForm from './student-join-form.jsx';
import StudentJoinedConfirmation from './student-joined-confirmation.jsx';
import { StudentLeaveConfirm, StudentLeaveLink, useLeaveConfirm } from './student-leave-confirm.jsx';
import StudentReflection from './student-reflection.jsx';
import StudentReplaceConfirm from './student-replace-confirm.jsx';
import partStyles from './student-screen-parts.css';
import StudentSeatSelector from './student-seat-selector.jsx';
import StudentStatusView from './student-status-view.jsx';
import StudentStepBand from './student-step-band.jsx';
import StudentSubmitConfirm from './student-submit-confirm.jsx';
import StudentSubmitDone from './student-submit-done.jsx';
import StudentTextLink from './student-text-link.jsx';
import useKeepFocusInside from './use-keep-focus-inside.js';

const messages = defineMessages({
    title: {
        defaultMessage: 'Classroom',
        description: 'Title for the classroom modal',
        id: 'gui.classroom.title',
    },
});

const ClassroomModal = ({
    phase,
    previousSeat,
    seatCount,
    takenSeats,
    selectedSeat,
    joinedInfo,
    kickedNotice,
    kickRequestDialogSeat,
    kickRequestPending,
    kickRequestRejectedNotice,
    kickRequestError,
    error,
    errorActionHandler,
    errorActionLabel,
    errorTitle,
    isLoading,
    joinCodeHistory,
    onSelectTeacher,
    onJoinWithCode,
    onSelectSeat,
    onConfirmJoin,
    onClose,
    onDismiss,
    onSeatIdleGuide,
    onTrack,
    onDismissKickRequestRejectedNotice,
    onDismissKickedNotice,
    onRequestKick,
    onConfirmKickRequest,
    onCancelKickRequest,
    onLeaveClassroom,
    onConfirmSubmit,
    onCancelSubmit,
    submitProgress,
    teacherComment,
    onRefreshStudentStatus,
    thumbnailDataUrl,
    classroomState,
    assignment,
    assignmentPageIndex,
    continueOptions,
    hasAssignment,
    hasStarter = false,
    onWrongSeat,
    startMethod,
    onLoadSubmission,
    onOpenAssignment,
    onAssignmentPrevPage,
    onAssignmentNextPage,
    onChooseStarter,
    replaceQuestion = null,
    onCancelReplace,
    onConfirmReplace,
    lessonStatus = null,
    offerCurrentSubmission = false,
    offerStarter = false,
    studentLesson = null,
    onStartLesson,
    assignmentReopened = false,
    isSubmitting = false,
    submitStatusChecking = false,
    statusCheckedSeq = 0,
    classAssignments = null,
    classAssignmentsNotice = null,
    switchConfirm = null,
    switchKickDialog = null,
    switchKickError = null,
    switchKickPending = null,
    classStream = null,
    onBackFromClassAssignments,
    onCancelSwitch,
    onCancelSwitchKick,
    onConfirmSwitchKick,
    onOpenClassAssignments,
    reflection = null,
    reflectionInitialIndex = 0,
    onCloseReflection,
    onReflectionIndexChange,
    onOpenReflection,
    onRetryReflection,
    onSelectClassAssignment,
    onSubmitPrevious,
    onSubmitThenSwitch,
    onSwitchWithoutSubmit,
    backToToday = null,
    onBackToToday,
}) => {
    const intl = useIntl();
    // クラスの課題を選ぶ (EPIC #2704): only for an assignment in a class.
    const inClass = !!(classroomState && classroomState.groupId && onOpenClassAssignments);
    // 課題のページがある課題（標準課題）では、参加した直後・移った直後の画面が課題パネルになる（#3846）。
    // 参加完了の画面と同じく、ストリームと「課題の一覧」を出す。「課題を見る」から開き直したパネルは作業の途中なので出さない。
    const assignmentJustJoined = phase === 'student-assignment' && !assignmentReopened && !!joinedInfo;
    const showClassLinks =
        inClass && (phase === 'student-status' || phase === 'student-joined' || assignmentJustJoined);
    // クラスのストリーム（#3810）。今日の課題がいま開いている課題でなければ、参加の完了・おかえりなさい・課題パネルの
    // 代わりにストリームを出す（大きな［はじめる］が今日の課題になる）。今日の課題が決まらなければいまの画面のまま。
    const stream = showClassLinks && classStream && onSubmitPrevious ? classStream : null;
    const streamFull = !!(stream && !stream.today.isCurrent);
    // 課題パネルでは、札と「前回」の行を足さない。パネルは 1300×600 にぎりぎり収めているので、
    // 主ボタン［はじめる］を押し下げないため（「課題の一覧」だけを導線の行に足す）。
    const streamCards = stream && (streamFull || !assignmentJustJoined) ? stream : null;
    const panelClassLinks = showClassLinks && assignmentJustJoined && !streamFull;
    // 「課題の一覧」（EPIC #2704）: 導線の行の左（画面を移るものの先頭・#3864 の「置き場をそろえる」）。
    const classListLink = showClassLinks ? (
        <StudentClassListLink isLoading={isLoading} onClick={onOpenClassAssignments} />
    ) : null;
    // 「前回」の 1 行（#3864 の案 C）。主ボタンの下・導線の行の上に置く。1 回目の授業・その席で前回に
    // 取り組んだ記録が無いとき（classStreamOf が null にする）は出さない。
    const previousLine =
        streamCards && streamCards.previous ? (
            <StudentStreamPrevious
                isLoading={isLoading}
                previous={streamCards.previous}
                onSubmit={onSubmitPrevious}
            />
        ) : null;
    // 今日の課題がいま開いている課題のとき: その画面（参加の完了・おかえりなさい）の見出しに札だけを添える。
    const todayBadge = streamCards && !streamFull ? <StudentStreamTodayBadge kind={streamCards.today.kind} /> : null;
    // いまの課題が今日の課題でも前回でもないとき（#3854）、ストリームに「いまの課題」の行を足す。おかえりなさいだけでなく、
    // 一覧から移った直後・参加コードで入った直後（参加の完了・課題パネル）もストリームが画面に置きかわるので、出さないと
    // 入った課題を続けられない（#3898。移ったのか参加コードで入ったのかで出し分けない）。
    // 提出の状態・レッスンはセッションのもの（一覧は開いたときに読んだもので、提出のあとに古くなる）。
    const streamCurrent = streamFull && stream.current ? stream.current : null;
    const currentStatus = classroomState?.submissionStatus || 'todo';
    const currentLesson = lessonStatus && studentLesson ? studentLesson : null;
    const currentLessonMain = !!currentLesson && !canSubmitAssignment(currentLesson, lessonStatus);
    const currentCanSubmit =
        currentStatus !== 'submitted' &&
        currentStatus !== 'returned' &&
        (!currentLesson || (!!currentLesson.submitWork && !currentLessonMain));
    // 保存していない作品を置きかえる前の確認（#4659）。始め方のボタンの並びの代わりに出す。
    const replaceConfirm = replaceQuestion ? (
        <StudentReplaceConfirm kind={replaceQuestion} onCancel={onCancelReplace} onConfirm={onConfirmReplace} />
    ) : null;
    // 「クラスから出る」（#3866）: ストリームの画面でも、導線の行の右端に置く（まちがえて別のクラスに参加したとき、
    // どの画面からでも出られるように）。押したら、おかえりなさいと同じく、主ボタン（今日の課題のカード）・課題の行・
    // 導線の行をその場の確認に置きかえる。［やめる］のあとはフォーカスを「クラスから出る」へ戻す。
    const { confirmingLeave, leaveRef, askLeave, cancelLeave, closeLeave } = useLeaveConfirm();
    const streamLeave = streamFull && confirmingLeave;
    // 画面が移ったら確認を閉じる（次にストリームを出したとき、確認から始めない）。
    useEffect(() => {
        closeLeave();
    }, [streamFull, phase, closeLeave]);
    const handleCancelLeave = useCallback(() => {
        onTrack?.(CLASSROOM_STUDENT_EVENTS.LEAVE_CLASS, { result: 'cancel' });
        cancelLeave();
    }, [onTrack, cancelLeave]);
    const handleConfirmLeave = useCallback(() => {
        onTrack?.(CLASSROOM_STUDENT_EVENTS.LEAVE_CLASS, { result: 'confirm' });
        return onLeaveClassroom();
    }, [onTrack, onLeaveClassroom]);
    // 押したボタンが中身と一緒に消えたら、フォーカスを画面の土台へ戻す（Esc が効くように・#4847）。
    // 土台は共通の modal.jsx（upstream）の要素なので、本文からたどる。
    const bodyRef = useRef(null);
    useKeepFocusInside(() => bodyRef.current && bodyRef.current.closest('.ReactModal__Content'));

    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            id="classroomModal"
            onRequestClose={onDismiss || onClose}
        >
            <Box
                className={`${styles.body} ${styles.studentBody}`}
                componentRef={bodyRef}
                data-testid="classroom-modal"
            >
                {/* Where the student is (#1792): replaces the "what to do next" text. */}
                <StudentStepBand
                    assignmentReopened={assignmentReopened}
                    lesson={
                        studentLesson && lessonStatus
                            ? { submitWork: !!studentLesson.submitWork, cleared: !!lessonStatus.cleared }
                            : null
                    }
                    phase={phase}
                    submissionStatus={classroomState?.submissionStatus ?? null}
                />
                {/* クラスのストリーム（#3810）: いちばん上に今日の課題 */}
                {streamFull && (
                    <div className={partStyles.streamMeta} data-testid="classroom-stream-meta">
                        {formatStudentClassName(classroomState.className, classroomState.classYear, intl)}
                        {' / '}
                        <FormattedMessage
                            defaultMessage="Seat {seatNumber}"
                            description="Seat number display"
                            id="gui.classroom.studentJoined.seat"
                            values={{ seatNumber: String(classroomState.seatNumber || '').padStart(2, '0') }}
                        />
                    </div>
                )}
                {streamLeave && (
                    <StudentLeaveConfirm
                        isLoading={isLoading}
                        onCancel={handleCancelLeave}
                        onConfirm={handleConfirmLeave}
                    />
                )}
                {streamFull && !streamLeave && (
                    <StudentStreamToday
                        isLoading={isLoading}
                        today={stream.today}
                        onStart={onSelectClassAssignment}
                    />
                )}

                {/* ふりかえり（#3816）: 課題の一覧の［▶ ふりかえり］で、一覧の代わりに出す */}
                {phase === 'student-class-assignments' && reflection && (
                    <StudentReflection
                        error={reflection.error}
                        initialIndex={reflectionInitialIndex}
                        isLoading={reflection.isLoading}
                        slides={reflection.slides}
                        onBack={onCloseReflection}
                        onIndexChange={onReflectionIndexChange || null}
                        onRetry={onRetryReflection}
                    />
                )}

                {/* Phase: student-class-assignments (EPIC #2704) */}
                {phase === 'student-class-assignments' && !reflection && (
                    <StudentClassAssignments
                        classAssignments={classAssignments}
                        classYear={typeof classroomState?.classYear === 'number' ? classroomState.classYear : null}
                        currentClassroomId={classroomState?.classroomId || null}
                        currentName={classroomState?.assignmentName || null}
                        error={error}
                        isLoading={isLoading}
                        notice={classAssignmentsNotice}
                        now={Date.now()}
                        seatNumber={classroomState?.seatNumber || null}
                        switchConfirm={switchConfirm}
                        switchKickDialog={switchKickDialog}
                        switchKickError={switchKickError}
                        switchKickPending={switchKickPending}
                        onBack={onBackFromClassAssignments}
                        onCancelSwitch={onCancelSwitch}
                        onCancelSwitchKick={onCancelSwitchKick}
                        onConfirmSwitchKick={onConfirmSwitchKick}
                        onOpenReflection={onOpenReflection || null}
                        onSelect={onSelectClassAssignment}
                        onSubmitThenSwitch={onSubmitThenSwitch}
                        onSwitchWithoutSubmit={onSwitchWithoutSubmit}
                    />
                )}

                {/* Phase: student-join */}
                {phase === 'student-join' && (
                    <StudentJoinForm
                        error={error}
                        errorActionHandler={errorActionHandler}
                        errorActionLabel={errorActionLabel}
                        errorTitle={errorTitle}
                        isLoading={isLoading}
                        joinCodeHistory={joinCodeHistory}
                        noBackButton
                        onJoin={onJoinWithCode}
                        onTeacherLink={onSelectTeacher}
                    />
                )}

                {/* Phase: student-seat */}
                {phase === 'student-seat' && (
                    <StudentSeatSelector
                        error={error}
                        errorTitle={errorTitle}
                        isLoading={isLoading}
                        kickedNotice={kickedNotice}
                        kickRequestDialogSeat={kickRequestDialogSeat}
                        kickRequestError={kickRequestError}
                        kickRequestPending={kickRequestPending}
                        kickRequestRejectedNotice={kickRequestRejectedNotice}
                        previousSeat={previousSeat}
                        seatCount={seatCount}
                        selectedSeat={selectedSeat}
                        takenSeats={takenSeats}
                        onCancelKickRequest={onCancelKickRequest}
                        onConfirmJoin={onConfirmJoin}
                        onConfirmKickRequest={onConfirmKickRequest}
                        onDismissKickRequestRejectedNotice={onDismissKickRequestRejectedNotice}
                        onDismissKickedNotice={onDismissKickedNotice}
                        onRequestKick={onRequestKick}
                        onIdleGuide={onSeatIdleGuide}
                        onSelectSeat={onSelectSeat}
                    />
                )}

                {/* Phase: student-joined */}
                {phase === 'student-joined' && joinedInfo && !streamFull && (
                    <StudentJoinedConfirmation
                        continueOptions={continueOptions}
                        error={error}
                        errorTitle={errorTitle}
                        isLoading={isLoading}
                        joinedInfo={joinedInfo}
                        replaceConfirm={replaceConfirm}
                        startMethod={startMethod}
                        studentLesson={studentLesson}
                        onClose={onClose}
                        onLoadStarter={onChooseStarter}
                        onLoadSubmission={onLoadSubmission}
                        onStartLesson={onStartLesson}
                        onTrack={onTrack}
                        todayBadge={todayBadge}
                        otherAssignments={previousLine}
                        classLinks={classListLink}
                    />
                )}

                {/* Phase: student-assignment (assignment pages + starter) */}
                {phase === 'student-assignment' && !streamFull && (
                    <StudentAssignmentPanel
                        assignment={assignment}
                        assignmentReopened={assignmentReopened}
                        continueOptions={continueOptions}
                        error={error}
                        errorTitle={errorTitle}
                        isLoading={isLoading}
                        joinedInfo={joinedInfo}
                        pageIndex={assignmentPageIndex}
                        replaceConfirm={replaceConfirm}
                        startMethod={startMethod}
                        onChooseStarter={onChooseStarter}
                        onClose={onClose}
                        onLoadSubmission={onLoadSubmission}
                        studentLesson={studentLesson}
                        onNextPage={onAssignmentNextPage}
                        onOpenClassAssignments={panelClassLinks ? onOpenClassAssignments : null}
                        onPrevPage={onAssignmentPrevPage}
                        onStartLesson={onStartLesson}
                        onTrack={onTrack}
                    />
                )}

                {/* Phase: student-status (already joined) */}
                {phase === 'student-status' && classroomState && !streamFull && (
                    <StudentStatusView
                        classroomState={classroomState}
                        continueOptions={continueOptions}
                        error={error}
                        errorActionHandler={errorActionHandler}
                        errorActionLabel={errorActionLabel}
                        errorTitle={errorTitle}
                        hasAssignment={hasAssignment}
                        hasStarter={hasStarter}
                        isLoading={isLoading}
                        lessonStatus={lessonStatus}
                        offerCurrentSubmission={offerCurrentSubmission}
                        offerStarter={offerStarter}
                        replaceConfirm={replaceConfirm}
                        studentLesson={studentLesson}
                        teacherComment={teacherComment}
                        onContinue={onClose}
                        onLeaveClassroom={onLeaveClassroom}
                        onLoadStarter={onChooseStarter}
                        onLoadSubmission={onLoadSubmission}
                        onOpenAssignment={onOpenAssignment}
                        onRefreshStudentStatus={onRefreshStudentStatus}
                        onStartLesson={onStartLesson}
                        statusCheckedSeq={statusCheckedSeq}
                        onTrack={onTrack}
                        onWrongSeat={onWrongSeat}
                        todayBadge={todayBadge}
                        otherAssignments={previousLine}
                        classLinks={classListLink}
                    />
                )}

                {/* クラスのストリームの下（#3864）: 今日以外の課題の行（いまの課題・前回）→ 導線の行 */}
                {streamFull && !streamLeave && (streamCurrent || previousLine) && (
                    <div className={partStyles.otherAssignments}>
                        {streamCurrent && (
                            <StudentStreamCurrent
                                canSubmit={currentCanSubmit}
                                current={streamCurrent}
                                fallbackName={classroomState?.assignmentName || null}
                                isLoading={isLoading}
                                lessonMain={currentLessonMain}
                                showStatus={!currentLesson || !!currentLesson.submitWork}
                                status={currentStatus}
                                onContinue={onClose}
                                onStartLesson={onStartLesson || onClose}
                                onSubmit={onSubmitPrevious}
                            />
                        )}
                        {previousLine}
                    </div>
                )}
                {streamFull && !streamLeave && (
                    <StudentLinkRow
                        end={
                            <span ref={leaveRef}>
                                <StudentLeaveLink isLoading={isLoading} onClick={askLeave} />
                            </span>
                        }
                    >
                        {classListLink}
                        {phase === 'student-status' && onWrongSeat && (
                            <StudentTextLink
                                dataTestId="classroom-stream-wrong-seat"
                                disabled={isLoading}
                                onClick={onWrongSeat}
                            >
                                <FormattedMessage
                                    defaultMessage="Wrong seat number"
                                    description="Welcome back screen: small link that frees the seat and goes back to choosing a seat"
                                    id="gui.classroom.studentStatus.wrongSeat"
                                />
                            </StudentTextLink>
                        )}
                    </StudentLinkRow>
                )}

                {/* Phase: student-submit-confirm */}
                {phase === 'student-submit-confirm' && (
                    <StudentSubmitConfirm
                        checking={submitStatusChecking}
                        error={error}
                        errorTitle={errorTitle}
                        isSubmitting={isSubmitting}
                        resubmit={isResubmit(classroomState?.submissionStatus ?? null)}
                        submitProgress={submitProgress}
                        teacherComment={
                            classroomState?.submissionStatus === 'returned' ? teacherComment || null : null
                        }
                        thumbnailDataUrl={thumbnailDataUrl}
                        onCancelSubmit={onCancelSubmit}
                        onConfirmSubmit={onConfirmSubmit}
                    />
                )}

                {/* Phase: student-submit-done (#1795) */}
                {phase === 'student-submit-done' && (
                    <StudentSubmitDone backToToday={backToToday} onBackToToday={onBackToToday} onContinue={onClose} />
                )}
            </Box>
        </Modal>
    );
};

ClassroomModal.propTypes = {
    // クラスの課題を選ぶ (EPIC #2704)
    classAssignments: PropTypes.object,
    classAssignmentsNotice: PropTypes.node,
    switchConfirm: PropTypes.object,
    switchKickDialog: PropTypes.object,
    switchKickError: PropTypes.string,
    switchKickPending: PropTypes.object,
    // classStreamOf の結果（#3810）
    classStream: PropTypes.object,
    onBackFromClassAssignments: PropTypes.func,
    onCancelSwitch: PropTypes.func,
    onCancelSwitchKick: PropTypes.func,
    onConfirmSwitchKick: PropTypes.func,
    onOpenClassAssignments: PropTypes.func,
    // ふりかえり（#3816）: 開いていれば {slides, isLoading, error}
    reflection: PropTypes.shape({
        slides: PropTypes.arrayOf(PropTypes.object),
        isLoading: PropTypes.bool,
        error: PropTypes.string,
    }),
    onCloseReflection: PropTypes.func,
    onOpenReflection: PropTypes.func,
    onReflectionIndexChange: PropTypes.func,
    reflectionInitialIndex: PropTypes.number,
    onRetryReflection: PropTypes.func,
    onSelectClassAssignment: PropTypes.func,
    // 「前回の作品を出す」「この作品を出す」 (previous / current)
    onSubmitPrevious: PropTypes.func,
    // 前回の作品を出したあと（#3864）: 提出できましたの主ボタンを「今日の課題にもどる」にする（今日の課題）
    backToToday: PropTypes.object,
    onBackToToday: PropTypes.func,
    onSubmitThenSwitch: PropTypes.func,
    onSwitchWithoutSubmit: PropTypes.func,
    // the submission is being sent (#1795): only then does the confirmation read 「提出中...」
    isSubmitting: PropTypes.bool,
    // the submission status is being checked (verify-session) while the confirmation is open (#1795)
    submitStatusChecking: PropTypes.bool,
    // the assignment panel was reopened from 「課題を見る」 (step band shows ④, #1792)
    assignmentReopened: PropTypes.bool,
    // assignmentProgress() of the joined lesson assignment (null when not a lesson assignment)
    lessonStatus: PropTypes.object,
    // おかえりなさいの主ボタンを「この課題で出した作品から続ける」にする (#1825)
    offerCurrentSubmission: PropTypes.bool,
    offerStarter: PropTypes.bool,
    // normalized lesson setting of the joined assignment (lib/lessons/assignment-progress.js)
    studentLesson: PropTypes.object,
    onStartLesson: PropTypes.func,
    assignment: PropTypes.object,
    assignmentPageIndex: PropTypes.number,
    continueOptions: PropTypes.object,
    // decideStartMethod の結果 (#1793): 参加したあとの主ボタンとほかの始め方
    startMethod: PropTypes.shape({
        main: PropTypes.string.isRequired,
        others: PropTypes.arrayOf(PropTypes.string),
    }),
    onLoadSubmission: PropTypes.func,
    classroomState: PropTypes.object,
    hasAssignment: PropTypes.bool,
    // 課題にスターターがある（おかえりなさいの「作品を読み込み直す」, #1794）
    hasStarter: PropTypes.bool,
    // おかえりなさいの「出席番号がちがう」(#1794)
    onWrongSeat: PropTypes.func,
    onAssignmentNextPage: PropTypes.func,
    onAssignmentPrevPage: PropTypes.func,
    onOpenAssignment: PropTypes.func,
    // choice row: open the starter and start (closes the modal)
    onChooseStarter: PropTypes.func,
    // 作品を置きかえる前の確認で、開こうとしているもの（#4659）
    replaceQuestion: PropTypes.oneOf(['starter', 'previous', 'current']),
    onCancelReplace: PropTypes.func,
    onConfirmReplace: PropTypes.func,
    error: PropTypes.string,
    errorActionHandler: PropTypes.func,
    errorActionLabel: PropTypes.string,
    errorTitle: PropTypes.string,
    isLoading: PropTypes.bool,
    joinCodeHistory: PropTypes.arrayOf(
        PropTypes.shape({
            joinCode: PropTypes.string.isRequired,
            className: PropTypes.string,
            assignmentName: PropTypes.string,
        }),
    ),
    joinedInfo: PropTypes.shape({
        assignmentName: PropTypes.string,
        className: PropTypes.string,
        seatNumber: PropTypes.number,
    }),
    kickedNotice: PropTypes.shape({
        joinCode: PropTypes.string,
        className: PropTypes.string,
        seatNumber: PropTypes.number,
    }),
    kickRequestDialogSeat: PropTypes.number,
    kickRequestError: PropTypes.string,
    kickRequestPending: PropTypes.shape({
        requestId: PropTypes.string,
        joinCode: PropTypes.string,
        seatNumber: PropTypes.number,
    }),
    kickRequestRejectedNotice: PropTypes.shape({
        seatNumber: PropTypes.number,
    }),
    onCancelKickRequest: PropTypes.func,
    onCancelSubmit: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    // ×, the overlay or Escape (sends the GA modal_close before closing, #1831); onClose when absent
    onDismiss: PropTypes.func,
    // the 30-second guide next to the seat grid came up (GA, #1831)
    onSeatIdleGuide: PropTypes.func,
    // sends a classroom_student GA event: (action, params) (#1831)
    onTrack: PropTypes.func,
    // grows each time the welcome back screen's status check succeeds (GA welcome_view, #1831)
    statusCheckedSeq: PropTypes.number,
    onConfirmJoin: PropTypes.func.isRequired,
    onConfirmKickRequest: PropTypes.func,
    onConfirmSubmit: PropTypes.func.isRequired,
    onDismissKickRequestRejectedNotice: PropTypes.func,
    onDismissKickedNotice: PropTypes.func,
    onJoinWithCode: PropTypes.func.isRequired,
    onRequestKick: PropTypes.func,
    onLeaveClassroom: PropTypes.func.isRequired,
    onRefreshStudentStatus: PropTypes.func.isRequired,
    onSelectSeat: PropTypes.func.isRequired,
    onSelectTeacher: PropTypes.func,
    phase: PropTypes.string.isRequired,
    previousSeat: PropTypes.number,
    seatCount: PropTypes.number,
    selectedSeat: PropTypes.number,
    submitProgress: PropTypes.shape({
        current: PropTypes.number,
        total: PropTypes.number,
        label: PropTypes.string,
    }),
    takenSeats: PropTypes.arrayOf(PropTypes.number),
    teacherComment: PropTypes.string,
    thumbnailDataUrl: PropTypes.string,
};

ClassroomModal.defaultProps = {
    error: null,
    errorTitle: null,
    isLoading: false,
    joinedInfo: null,
    seatCount: 0,
    selectedSeat: null,
    takenSeats: [],
};

export default ClassroomModal;
