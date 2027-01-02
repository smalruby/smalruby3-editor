import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import {
    classAssignmentsClassNameOf,
    classAssignmentsYearOf,
    formatStudentClassName,
    studentClassYearOf,
} from '../../lib/classroom-class-label.js';
import { hasReadAssignment, markAssignmentRead } from '../../lib/classroom-read-wait.js';
import {
    CLASSROOM_STUDENT_EVENTS,
    STREAM_WELCOME_MAIN,
    isStreamWelcome,
    noteClassroomStudentView,
    streamCurrentContinueButton,
    streamWelcomeActionParams,
    streamWelcomeViewReady,
    welcomeVia,
    withWelcomeAction,
} from '../../lib/classroom-student-analytics.js';
import { canSubmitAssignment } from '../../lib/lessons/assignment-progress.js';
import { activeNow } from '../../lib/lessons/lesson-analytics.js';
import Box from '../box/box.jsx';
import { LoadingWhole } from '../loading/loading.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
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
import StudentReturnedNote from './student-returned-note.jsx';
import partStyles from './student-screen-parts.css';
import StudentSeatSelector from './student-seat-selector.jsx';
import StudentStatusView from './student-status-view.jsx';
import StudentStepBand from './student-step-band.jsx';
import StudentSubmitDone from './student-submit-done.jsx';
import StudentSubmitScreen from './student-submit-screen.jsx';
import StudentTextLink from './student-text-link.jsx';

const messages = defineMessages({
    title: {
        defaultMessage: 'Classroom',
        description: 'Title for the classroom modal',
        id: 'gui.classroom.title',
    },
    restoringSeatSelection: {
        defaultMessage: 'Loading...',
        description: 'Loading indicator',
        id: 'gui.classroom.loading',
    },
});

const ClassroomModal = ({
    phase,
    restoringSeatSelection,
    previousSeat,
    seatCount,
    selectedSeat,
    joinedInfo,
    kickedNotice,
    kickRequestPending,
    seatLostNotice = false,
    kickRequestRejectedNotice,
    error,
    errorActionHandler,
    errorActionLabel,
    errorTitle,
    isLoading,
    joinCodeDraft,
    joinCodeHistory,
    onSelectTeacher,
    onJoinCodeDraftChange,
    onJoinWithCode,
    onSelectSeat,
    onConfirmJoin,
    onClose,
    onDismiss,
    onTrack,
    onDismissKickRequestRejectedNotice,
    onStopWaiting,
    onDismissKickedNotice,
    onLeaveClassroom,
    onConfirmSubmit,
    onCancelSubmit,
    submitProgress,
    teacherComment,
    onRefreshStudentStatus,
    thumbnailDataUrl,
    workName,
    onChangeWorkName,
    onLeaveWorkName,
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
    submitView = 'submit',
    submitToday = null,
    submitBusy = false,
    submitOpenKind = null,
    submitPreviousThumbnailUrl = null,
    onMakeWork,
    onOpenSubmitted,
    onSubmitToToday,
    statusCheckedSeq = 0,
    classAssignments = null,
    classAssignmentsNotice = null,
    switchConfirm = null,
    switchKickPending = null,
    onStopSwitchWaiting,
    classStream = null,
    onBackFromClassAssignments,
    onCancelSwitch,
    onOpenClassAssignments,
    reflection = null,
    onCloseReflection,
    onOpenReflection,
    onRetryReflection,
    onSelectReflection,
    onReflectionSubmit,
    onReflectionWork,
    movingFromReflection = false,
    onSelectClassAssignment,
    onSubmitPrevious,
    onSubmitThenSwitch,
    onSwitchWithoutSubmit,
    backToToday = null,
    onBackToToday,
    now = activeNow,
}) => {
    const intl = useIntl();
    // クラスの年度: クラスの課題の一覧を読んだら、その応答の年度を使う（先生が参加のあとで年度を変えても新しい年度が出る・#3915）。
    // ストリーム・おかえりなさい・課題の一覧の見出しで同じ値にそろえる。クラスを出て別のクラスに入り直すと、新しい一覧を
    // 読むまで前のクラスの一覧が残るので、いまのクラス（groupId）の一覧のときだけ使う。
    // クラスの名前も同じ（先生が参加のあとで名前を変えても、一覧の見出しと食い違わない・#4142）。
    const currentClassAssignments =
        classAssignments && classroomState && classAssignments.groupId === classroomState.groupId
            ? classAssignments
            : null;
    const studentClassYear = classAssignmentsYearOf(currentClassAssignments, studentClassYearOf(classroomState));
    const studentClassName = classAssignmentsClassNameOf(currentClassAssignments, classroomState?.className);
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
    // GA (#3917): ストリームのおかえりなさいでも、いまのおかえりなさいと同じく welcome_view と welcome_action を送る。
    // welcome_view は、おかえりなさいになってからの状態の確かめが成功してから 1 回（セッションが切れていた生徒は
    // この画面を見ていない）。おかえりなさいになった時の statusCheckedSeq を覚えておき、それより増えたら送る。
    // ストリームが画面に出るのは、状態の確かめでクラスの課題を読んだのと同じ描画のことがあるため、ストリームが
    // 出た時ではなく、おかえりなさいになった時（phase）の数と比べる。PC とスマホの切りかえでマウントし直しても、
    // いまのおかえりなさいと同じ覚え（noteClassroomStudentView の welcome）で送りなおさない。
    const streamWelcome = isStreamWelcome({ phase, streamFull });
    const welcomeSeqRef = useRef(statusCheckedSeq);
    const streamViewSentRef = useRef(false);
    const welcomeShownAtRef = useRef(null);
    useEffect(() => {
        welcomeSeqRef.current = statusCheckedSeq;
        streamViewSentRef.current = false;
        welcomeShownAtRef.current = null;
    }, [phase]);
    useEffect(() => {
        if (
            !streamWelcomeViewReady({
                streamWelcome,
                sent: streamViewSentRef.current,
                isLoading,
                statusCheckedSeq,
                welcomeSeq: welcomeSeqRef.current,
            })
        ) {
            return;
        }
        streamViewSentRef.current = true;
        const { send, at } = noteClassroomStudentView('welcome', now());
        welcomeShownAtRef.current = at;
        if (send) {
            onTrack?.(CLASSROOM_STUDENT_EVENTS.WELCOME_VIEW, {
                main: STREAM_WELCOME_MAIN,
                via: welcomeVia(classroomState),
            });
        }
    }, [streamWelcome, isLoading, statusCheckedSeq]);
    const trackStreamWelcome = useCallback(
        (button) => {
            if (!streamWelcome) return;
            onTrack?.(
                CLASSROOM_STUDENT_EVENTS.WELCOME_ACTION,
                streamWelcomeActionParams(button, welcomeShownAtRef.current, now()),
            );
        },
        [streamWelcome, onTrack, now],
    );
    const handleOpenClassAssignments = useCallback(() => {
        trackStreamWelcome('class_list');
        return onOpenClassAssignments();
    }, [trackStreamWelcome, onOpenClassAssignments]);
    const handleStreamStart = useCallback(
        (todayAssignment) => {
            trackStreamWelcome('today');
            return onSelectClassAssignment(todayAssignment);
        },
        [trackStreamWelcome, onSelectClassAssignment],
    );
    const handleStreamSubmitPrevious = useCallback(
        (previous) => {
            trackStreamWelcome('submit_previous');
            return onSubmitPrevious(previous);
        },
        [trackStreamWelcome, onSubmitPrevious],
    );
    // 「課題の一覧」（EPIC #2704）: 導線の行の左（画面を移るものの先頭・#3864 の「置き場をそろえる」）。
    const classListLink = showClassLinks ? (
        <StudentClassListLink isLoading={isLoading} onClick={handleOpenClassAssignments} />
    ) : null;
    // 「前回」の 1 行（#3864 の案 C）。主ボタンの下・導線の行の上に置く。1 回目の授業・その席で前回に
    // 取り組んだ記録が無いとき（classStreamOf が null にする）は出さない。
    const previousLine =
        streamCards && streamCards.previous ? (
            <StudentStreamPrevious
                isLoading={isLoading}
                previous={streamCards.previous}
                onSubmit={handleStreamSubmitPrevious}
            />
        ) : null;
    // ストリームに置きかわらないおかえりなさい（今日の課題がいまの課題）（#3933）: 前回の行と「課題の一覧」は、
    // おかえりなさいの welcome_action で数える。出した時刻と主ボタンはおかえりなさい（StudentStatusView）が持つので、
    // その計測の関数を受け取って要素を作る関数で渡す（ストリームの計測はストリームのときだけ送るので、二重にならない）。
    const statusPrevious = streamCards ? streamCards.previous : null;
    const statusPreviousLine = useCallback(
        (track) =>
            statusPrevious ? (
                <StudentStreamPrevious
                    isLoading={isLoading}
                    previous={statusPrevious}
                    onSubmit={withWelcomeAction(track, 'submit_previous', onSubmitPrevious)}
                />
            ) : null,
        [statusPrevious, isLoading, onSubmitPrevious],
    );
    const statusClassListLink = useCallback(
        (track) =>
            showClassLinks ? (
                <StudentClassListLink
                    isLoading={isLoading}
                    onClick={withWelcomeAction(track, 'class_list', onOpenClassAssignments)}
                />
            ) : null,
        [showClassLinks, isLoading, onOpenClassAssignments],
    );
    // 今日の課題がいま開いている課題のとき: その画面（参加の完了・おかえりなさい）の見出しに札だけを添える。
    const todayBadge = streamCards && !streamFull ? <StudentStreamTodayBadge kind={streamCards.today.kind} /> : null;
    // いまの課題が今日の課題でも前回でもないとき（#3854）、ストリームに「いまの課題」の行を足す。おかえりなさいだけでなく、
    // 一覧から移った直後・参加コードで入った直後（参加の完了・課題パネル）もストリームが画面に置きかわるので、出さないと
    // 入った課題を続けられない（#3898。移ったのか参加コードで入ったのかで出し分けない）。
    // 提出の状態・レッスンはセッションのもの（一覧は開いたときに読んだもので、提出のあとに古くなる）。
    const streamCurrent = streamFull && stream.current ? stream.current : null;
    // 開いている課題には参加しているので、出していなければ課題の一覧と同じ「取り組み中」（#4195）。
    const currentStatus = classroomState?.submissionStatus || 'inProgress';
    const currentLesson = lessonStatus && studentLesson ? studentLesson : null;
    const currentLessonMain = !!currentLesson && !canSubmitAssignment(currentLesson, lessonStatus);
    const currentCanSubmit =
        currentStatus !== 'submitted' &&
        currentStatus !== 'returned' &&
        (!currentLesson || (!!currentLesson.submitWork && !currentLessonMain));
    // 移った先・番号を選んで入った課題が返却済みなら、返却と先生のコメントを、直後の画面でも読めるようにする（#5302・#5593）
    const returnedNote =
        classroomState?.submissionStatus === 'returned' ? (
            <StudentReturnedNote badge={!streamFull} teacherComment={teacherComment} />
        ) : null;
    // 提出済み・クリア済み・さっき読んだ課題を開き直したときは、「よく読もう… 3」で待たせない
    const { classroomId, seatNumber } = classroomState || {};
    const readBefore = hasReadAssignment({
        classroomId,
        seatNumber,
        continueOptions,
        submissionStatus: classroomState?.submissionStatus,
        lessonStatus,
    });
    const handleRead = useCallback(() => markAssignmentRead({ classroomId, seatNumber }), [classroomId, seatNumber]);
    // ふりかえり（EPIC #5514）。移る前の確認が要るとき（待っていた席が空いた）は、確認を先に出す
    const showReflection = phase === 'student-class-assignments' && !!reflection && !switchConfirm;
    const showsMoving =
        phase === 'student-class-assignments' && movingFromReflection && !showReflection && !switchConfirm;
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
    const handleStreamAskLeave = useCallback(() => {
        trackStreamWelcome('leave');
        askLeave();
    }, [trackStreamWelcome, askLeave]);
    const handleStreamWrongSeat = useCallback(() => {
        trackStreamWelcome('wrong_seat');
        return onWrongSeat();
    }, [trackStreamWelcome, onWrongSeat]);
    const handleStreamContinue = useCallback(() => {
        trackStreamWelcome(streamCurrentContinueButton(false));
        return onClose();
    }, [trackStreamWelcome, onClose]);
    const handleStreamStartLesson = useCallback(() => {
        trackStreamWelcome(streamCurrentContinueButton(true));
        return (onStartLesson || onClose)();
    }, [trackStreamWelcome, onStartLesson, onClose]);
    const handleStreamSubmitCurrent = useCallback(
        (current) => {
            trackStreamWelcome('submit_current');
            return onSubmitPrevious(current);
        },
        [trackStreamWelcome, onSubmitPrevious],
    );

    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(messages.title)}
            id="classroomModal"
            onRequestClose={onDismiss || onClose}
        >
            <Box
                className={classNames(styles.body, styles.studentBody, {
                    // 課題の一覧は、本文の高さに合わせて一覧の枠だけが縮む（#3863・844x390）
                    [styles.studentBodyFill]: phase === 'student-class-assignments',
                    [styles.studentBodyReflection]: showReflection,
                })}
                data-testid="classroom-modal"
            >
                {/* Where the student is (#1792): replaces the "what to do next" text. */}
                {!showReflection && (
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
                )}
                {/* クラスのストリーム（#3810）: いちばん上に今日の課題 */}
                {streamFull && (
                    <div className={partStyles.streamMeta} data-testid="classroom-stream-meta">
                        {formatStudentClassName(studentClassName, studentClassYear, intl)}
                        {' / '}
                        <FormattedMessage
                            defaultMessage="Seat {seatNumber}"
                            description="Seat number display"
                            id="gui.classroom.studentJoined.seat"
                            values={{ seatNumber: String(classroomState.seatNumber || '').padStart(2, '0') }}
                        />
                    </div>
                )}
                {/* ストリームは、エラーを出す画面（おかえりなさい・参加の完了・参加した直後の課題パネル）に置きかわるので、
                    エラーを出す（#4145）。スマホの横長（844×390）でも最初の画面で見えるよう、今日の課題の上に出す（#4197） */}
                {streamFull && error && (
                    <div className={partStyles.streamError}>
                        <ErrorDisplay
                            actionLabel={errorActionLabel}
                            error={error}
                            errorTitle={errorTitle}
                            onAction={errorActionHandler}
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
                    <StudentStreamToday isLoading={isLoading} today={stream.today} onStart={handleStreamStart} />
                )}

                {/* Phase: student-class-assignments (EPIC #2704) */}
                {showReflection && (
                    <StudentReflection
                        {...reflection}
                        busy={isLoading || isSubmitting}
                        error={error}
                        replaceConfirm={replaceConfirm}
                        submitting={isSubmitting}
                        onSubmit={onReflectionSubmit}
                        onWork={onReflectionWork}
                        seatNumber={classroomState?.seatNumber || null}
                        onBack={onCloseReflection}
                        onRetry={onRetryReflection}
                        onSelect={onSelectReflection}
                    />
                )}
                {/* 移っているあいだに、課題の一覧（今日の課題のカード）をちらつかせない */}
                {showsMoving && (
                    <LoadingWhole
                        label={<FormattedMessage {...messages.restoringSeatSelection} />}
                        testId="reflection-moving"
                    />
                )}
                {phase === 'student-class-assignments' && !showReflection && !showsMoving && (
                    <StudentClassAssignments
                        classAssignments={classAssignments}
                        classDisplayName={studentClassName || null}
                        classYear={studentClassYear}
                        currentClassroomId={classroomState?.classroomId || null}
                        currentName={classroomState?.assignmentName || null}
                        error={error}
                        isLoading={isLoading}
                        notice={classAssignmentsNotice}
                        now={Date.now()}
                        seatNumber={classroomState?.seatNumber || null}
                        switchConfirm={switchConfirm}
                        switchKickPending={switchKickPending}
                        onStopSwitchWaiting={onStopSwitchWaiting}
                        onBack={onBackFromClassAssignments}
                        onCancelSwitch={onCancelSwitch}
                        onOpenReflection={onOpenReflection}
                        onSelect={onSelectClassAssignment}
                        onSubmitThenSwitch={onSubmitThenSwitch}
                        onSwitchWithoutSubmit={onSwitchWithoutSubmit}
                    />
                )}

                {/* Phase: student-join */}
                {/* Made again on the seat selection (#4365): looked up again before the seat grid comes back. */}
                {phase === 'student-join' && restoringSeatSelection && (
                    <LoadingWhole
                        label={<FormattedMessage {...messages.restoringSeatSelection} />}
                        testId="classroom-seat-restoring"
                    />
                )}
                {phase === 'student-join' && !restoringSeatSelection && (
                    <StudentJoinForm
                        error={error}
                        errorActionHandler={errorActionHandler}
                        errorActionLabel={errorActionLabel}
                        errorTitle={errorTitle}
                        initialCode={joinCodeDraft}
                        isLoading={isLoading}
                        joinCodeHistory={joinCodeHistory}
                        noBackButton
                        onCodeChange={onJoinCodeDraftChange}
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
                        kickRequestPending={kickRequestPending}
                        kickRequestRejectedNotice={kickRequestRejectedNotice}
                        previousSeat={previousSeat}
                        seatCount={seatCount}
                        seatLostNotice={seatLostNotice}
                        selectedSeat={selectedSeat}
                        onConfirmJoin={onConfirmJoin}
                        onDismissKickRequestRejectedNotice={onDismissKickRequestRejectedNotice}
                        onDismissKickedNotice={onDismissKickedNotice}
                        onSelectSeat={onSelectSeat}
                        onStopWaiting={onStopWaiting}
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
                        readBefore={readBefore}
                        replaceConfirm={replaceConfirm}
                        returnedNote={returnedNote}
                        startMethod={startMethod}
                        studentLesson={studentLesson}
                        onClose={onClose}
                        onLoadStarter={onChooseStarter}
                        onLoadSubmission={onLoadSubmission}
                        onRead={handleRead}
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
                        readBefore={readBefore}
                        replaceConfirm={replaceConfirm}
                        returnedNote={returnedNote}
                        hasReturnedComment={!!teacherComment}
                        startMethod={startMethod}
                        onChooseStarter={onChooseStarter}
                        onClose={onClose}
                        onLoadSubmission={onLoadSubmission}
                        studentLesson={studentLesson}
                        onNextPage={onAssignmentNextPage}
                        onOpenClassAssignments={panelClassLinks ? onOpenClassAssignments : null}
                        onPrevPage={onAssignmentPrevPage}
                        onRead={handleRead}
                        onStartLesson={onStartLesson}
                        onTrack={onTrack}
                    />
                )}

                {/* Phase: student-status (already joined) */}
                {phase === 'student-status' && classroomState && !streamFull && (
                    <StudentStatusView
                        classDisplayName={studentClassName}
                        classYear={studentClassYear}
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
                        otherAssignments={statusPreviousLine}
                        classLinks={statusClassListLink}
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
                                onContinue={handleStreamContinue}
                                onStartLesson={handleStreamStartLesson}
                                onSubmit={handleStreamSubmitCurrent}
                            />
                        )}
                        {streamCurrent && returnedNote}
                        {previousLine}
                        {stream.previous?.isCurrent && returnedNote}
                    </div>
                )}
                {streamFull && !streamLeave && (
                    <StudentLinkRow
                        end={
                            <span ref={leaveRef}>
                                <StudentLeaveLink isLoading={isLoading} onClick={handleStreamAskLeave} />
                            </span>
                        }
                    >
                        {classListLink}
                        {phase === 'student-status' && onWrongSeat && (
                            <StudentTextLink
                                dataTestId="classroom-stream-wrong-seat"
                                disabled={isLoading}
                                onClick={handleStreamWrongSeat}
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
                    <StudentSubmitScreen
                        busy={submitBusy}
                        currentName={classroomState?.assignmentName || null}
                        openKind={submitOpenKind}
                        previousThumbnailUrl={submitPreviousThumbnailUrl}
                        replaceConfirm={replaceConfirm}
                        todayName={submitToday?.name || null}
                        view={submitStatusChecking ? 'checking' : submitView}
                        onMake={onMakeWork}
                        onOpenSubmitted={onOpenSubmitted}
                        onSubmitToToday={onSubmitToToday}
                        error={error}
                        errorTitle={errorTitle}
                        isSubmitting={isSubmitting}
                        submitProgress={submitProgress}
                        teacherComment={
                            classroomState?.submissionStatus === 'returned' ? teacherComment || null : null
                        }
                        thumbnailDataUrl={thumbnailDataUrl}
                        workName={workName}
                        onChangeWorkName={onChangeWorkName}
                        onLeaveWorkName={onLeaveWorkName}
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
    switchKickPending: PropTypes.object,
    onStopSwitchWaiting: PropTypes.func,
    // classStreamOf の結果（#3810）
    classStream: PropTypes.object,
    onBackFromClassAssignments: PropTypes.func,
    onCancelSwitch: PropTypes.func,
    onOpenClassAssignments: PropTypes.func,
    // ふりかえり（EPIC #5514）: 開いていれば StudentReflection に渡すもの
    reflection: PropTypes.object,
    onCloseReflection: PropTypes.func,
    onOpenReflection: PropTypes.func,
    onRetryReflection: PropTypes.func,
    onSelectReflection: PropTypes.func,
    onSelectClassAssignment: PropTypes.func,
    // 「前回の作品を出す」「この作品を出す」 (previous / current)
    onSubmitPrevious: PropTypes.func,
    // 前回の作品を出したあと（#3864）: 提出できましたの主ボタンを「今日の課題にもどる」にする（今日の課題）
    backToToday: PropTypes.object,
    onBackToToday: PropTypes.func,
    now: PropTypes.func,
    onSubmitThenSwitch: PropTypes.func,
    onSwitchWithoutSubmit: PropTypes.func,
    // the submission is being sent (#1795): only then does the confirmation read 「提出中...」
    isSubmitting: PropTypes.bool,
    // the submission status is being checked (verify-session) while the confirmation is open (#1795)
    submitStatusChecking: PropTypes.bool,
    // 提出の確認に出すもの（#6019）: submitViewOf の結果（読んでいるあいだは checking）と、その中身
    submitView: PropTypes.string,
    submitToday: PropTypes.object,
    submitBusy: PropTypes.bool,
    submitOpenKind: PropTypes.string,
    submitPreviousThumbnailUrl: PropTypes.string,
    onMakeWork: PropTypes.func,
    onOpenSubmitted: PropTypes.func,
    onSubmitToToday: PropTypes.func,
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
    joinCodeDraft: PropTypes.string,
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
    kickRequestPending: PropTypes.shape({
        requestId: PropTypes.string,
        joinCode: PropTypes.string,
        seatNumber: PropTypes.number,
    }),
    kickRequestRejectedNotice: PropTypes.shape({
        seatNumber: PropTypes.number,
    }),
    onCancelSubmit: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    // ×, the overlay or Escape (sends the GA modal_close before closing, #1831); onClose when absent
    onDismiss: PropTypes.func,
    onStopWaiting: PropTypes.func,
    seatLostNotice: PropTypes.bool,
    // sends a classroom_student GA event: (action, params) (#1831)
    onTrack: PropTypes.func,
    // grows each time the welcome back screen's status check succeeds (GA welcome_view, #1831)
    statusCheckedSeq: PropTypes.number,
    onConfirmJoin: PropTypes.func.isRequired,
    onConfirmSubmit: PropTypes.func.isRequired,
    onDismissKickRequestRejectedNotice: PropTypes.func,
    onDismissKickedNotice: PropTypes.func,
    onJoinCodeDraftChange: PropTypes.func,
    onJoinWithCode: PropTypes.func.isRequired,
    onLeaveClassroom: PropTypes.func.isRequired,
    onRefreshStudentStatus: PropTypes.func.isRequired,
    movingFromReflection: PropTypes.bool,
    onReflectionSubmit: PropTypes.func,
    onReflectionWork: PropTypes.func,
    onSelectSeat: PropTypes.func.isRequired,
    onSelectTeacher: PropTypes.func,
    phase: PropTypes.string.isRequired,
    previousSeat: PropTypes.number,
    restoringSeatSelection: PropTypes.bool,
    seatCount: PropTypes.number,
    selectedSeat: PropTypes.number,
    submitProgress: PropTypes.shape({
        current: PropTypes.number,
        total: PropTypes.number,
        label: PropTypes.string,
    }),
    teacherComment: PropTypes.string,
    thumbnailDataUrl: PropTypes.string,
    workName: PropTypes.string,
    onChangeWorkName: PropTypes.func,
    onLeaveWorkName: PropTypes.func,
};

ClassroomModal.defaultProps = {
    error: null,
    errorTitle: null,
    isLoading: false,
    joinedInfo: null,
    seatCount: 0,
    selectedSeat: null,
};

export default ClassroomModal;
