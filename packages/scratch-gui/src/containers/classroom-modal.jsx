import PropTypes from 'prop-types';
import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useIntl } from 'react-intl';
import { useDispatch, useSelector, useStore } from 'react-redux';
import ClassroomModalComponent from '../components/classroom-modal/classroom-modal.jsx';
import analytics from '../lib/analytics';
import classroomAPI from '../lib/classroom-api.js';
import {
    classAssignmentsBackPhaseOf,
    classStreamOf,
    isClassStreamPhase,
    isJoinedOn,
    laterTodayOf,
    switchConfirmNeeded,
    switchFromSubmitted,
} from '../lib/classroom-class-assignments.js';
import { studentClassYearOf } from '../lib/classroom-class-label.js';
import { clearClassSeatId, loadClassSeatId, saveClassSeatId } from '../lib/classroom-class-seat-ids-storage.js';
import {
    loadPendingKickRequest,
    savePendingKickRequest,
    clearPendingKickRequest,
} from '../lib/classroom-kick-request-storage.js';
import { clearLastSeat, loadLastSeat, saveLastSeat } from '../lib/classroom-last-seats-storage.js';
import { announceClassLeft } from '../lib/classroom-leave-signal.js';
import { isResubmit, menuSubmitKind, submissionFromVerify } from '../lib/classroom-menu-submit.js';
import {
    isPendingSubmission,
    madeForOf,
    openWorkOf,
    reflectionActionOf,
    submitViewOf,
    workMarkOf,
} from '../lib/classroom-open-work.js';
import {
    KICK_REQUEST_POLL_INTERVAL_MS,
    evaluateKickRequestPoll,
    lastSeatKeyFor,
} from '../lib/classroom-seat-selection.js';
import { standardTimeNumbers } from '../lib/classroom-standard-assignments.js';
import {
    CLASSROOM_STUDENT_EVENTS as GA,
    joinCodeResult,
    modalCloseStep,
    noteClassroomStudentView,
    seatViewParams,
    secondsSince,
    sendClassroomStudentEvent,
    submitOpenState,
} from '../lib/classroom-student-analytics.js';
import { isUnchangedSinceSubmit } from '../lib/classroom-unsent-changes.js';
import {
    projectHasBlocks,
    shouldOfferCurrentSubmission,
    shouldOfferStarter,
    verifiedJoinCodeFrom,
} from '../lib/classroom-welcome-back.js';
import { captureWorkImages } from '../lib/classroom-work-images.js';
import { rejoinedWorkName } from '../lib/classroom-work-name.js';
import { loadHistory, addToHistory } from '../lib/join-code-history.js';
import { assignmentProgress } from '../lib/lessons/assignment-progress.js';
import { activeNow, installVisibilityTracking } from '../lib/lessons/lesson-analytics.js';
import { openAssignmentLessonsLibrary } from '../lib/lessons/open-lessons-library.js';
import log from '../lib/log.js';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { getUrlParams, clearClasscode } from '../lib/url-params.js';
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts.js';
import {
    clearWelcomeBackPrecheck,
    closeClassroomModal,
    openTeacherModal,
    setClassroomSession,
    setReflectionReturn,
    setStudentGenai,
    setStudentWork,
    setSubmittedWorkMark,
    clearClassroomSession,
    setSubmissionStatus,
    setPlayShareEnabled,
    setRubyteeEnabled,
    clearStudentSubmitRequest,
    setStudentJoinCodeDraft,
    setStudentSeatDraft,
} from '../reducers/classroom.js';
import { reloadProgress, requestProgressSend } from '../reducers/lesson-mode.js';
import {
    decideClasscodeAction,
    decideUrlLookupAction,
    initialStudentPhase,
    resolveAutoJoinCode,
} from './classroom-classcode-utils.js';
import {
    extractKickReason,
    isSessionDeadError,
    isJoinCodeRejectedError,
    joinErrorTitle as formatJoinErrorTitle,
    logSessionCleared,
    switchSeatErrorTitle,
    studentLookupError,
    translateStudentError,
    urlJoinKeptError,
    switchSeatNoJoinCodeError,
} from './classroom-error-utils.js';
import useKickRequestPolling from './use-kick-request-polling.js';
import { useStandardIndex } from './use-standard-source.js';
import useStudentAssignment from './use-student-assignment.js';
import useStudentReflection from './use-student-reflection.js';
import useStudentSubmit from './use-student-submit.js';
import useStudentWorkName from './use-student-work-name.js';
import useSwitchKickRequestPolling from './use-switch-kick-request-polling.js';

/**
 * The seat picked before a remount (#4144), if it can still be picked in the class looked up again.
 * @param {?number} seat - the seat picked before, if any
 * @param {{studentCount: number, takenSeats: Array<number>}} data - the lookup of the class
 * @returns {?number} the seat to pick again, or null
 */
const restorableSeat = (seat, data) => {
    if (!Number.isInteger(seat) || seat < 1 || seat > data.studentCount) return null;
    return (data.takenSeats || []).includes(seat) ? null : seat;
};

const ClassroomModal = ({ targetCodeToBlocks }) => {
    const dispatch = useDispatch();
    const intl = useIntl();
    const classroomState = useSelector((state) => state.scratchGui.classroom);
    const vm = useSelector((state) => state.scratchGui.vm);
    const scratchBlocks = useSelector((state) => state.scratchGui.blockDisplay?.scratchBlocks);
    // The lesson assignment's progress (#1599), built from the device's lesson records.
    const lessonRecords = useSelector((state) => state.scratchGui.lessonMode.progress);
    const projectChanged = useSelector((state) => state.scratchGui.projectChanged);
    const rubyModified = useSelector((state) => !!state.scratchGui.rubyCode?.modified);
    const studentLesson = classroomState.studentLesson || null;
    const lessonStatus = useMemo(
        () => assignmentProgress(studentLesson, lessonRecords),
        [studentLesson, lessonRecords],
    );

    // Determine initial phase from persisted session (a `?classcode=` URL for
    // another class skips verifying the old session; see initialStudentPhase)
    const getInitialPhase = () => initialStudentPhase(classroomState, getUrlParams().classcode);

    // GA of the student's flow (#1831, docs/classroom/ui-ux.md 「GA の計測」). Nothing is sent
    // while a teacher is logged in; failures are swallowed. Seconds leave out hidden-tab time.
    const teacherLoggedIn = !!classroomState.teacherLoggedIn;
    const track = useCallback(
        (action, params) => sendClassroomStudentEvent(action, params, { teacherLoggedIn }),
        [teacherLoggedIn],
    );
    const trackRef = useRef(track);
    trackRef.current = track;
    useEffect(() => {
        installVisibilityTracking();
    }, []);
    // When the seat selection was shown and when the kick request was sent (activeNow clock).
    const seatViewAtRef = useRef(null);
    const kickSentAtRef = useRef(null);

    // UI state
    const [phase, setPhase] = useState(getInitialPhase);
    const [error, setError] = useState(null);
    const [errorTitle, setErrorTitle] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [errorActionLabel, setErrorActionLabel] = useState(null);
    const [errorActionHandler, setErrorActionHandler] = useState(null);
    // The assignment panel opened from 「課題を見る」 rather than right after
    // joining: the step band shows ④ instead of ③ (#1792).
    const [assignmentReopened, setAssignmentReopened] = useState(false);

    // Set while the error of a check that could not tell is shown (#3907): the next check that gets
    // through takes it away (↻), not an error another action showed meanwhile, so showing or
    // clearing any other error drops it.
    const checkErrorShownRef = useRef(false);

    const showError = useCallback((message, title = null) => {
        checkErrorShownRef.current = false;
        setError(message);
        setErrorTitle(title);
        setErrorActionLabel(null);
        setErrorActionHandler(null);
    }, []);

    const clearError = useCallback(() => {
        checkErrorShownRef.current = false;
        setError(null);
        setErrorTitle(null);
        setErrorActionLabel(null);
        setErrorActionHandler(null);
    }, []);

    // Ref-based wrapper for showSessionExpiredError to break circular dependency
    const showSessionExpiredErrorRef = useRef(null);
    const stableShowSessionExpiredError = useCallback((...args) => showSessionExpiredErrorRef.current?.(...args), []);

    // The same for returning to the seat numbers after the session was lost.
    const returnToSeatsRef = useRef(null);
    const stableReturnToSeats = useCallback((joinCode) => returnToSeatsRef.current(joinCode), []);

    // The look back screen (EPIC #5514) is set up further down; the submit and the move go back to it.
    const reflectionRef = useRef(null);
    // Moving to today's assignment to submit there (#6019): the confirmation stays as it is meanwhile.
    const [movingToSubmit, setMovingToSubmit] = useState(false);
    // The assignment to move to once the submission of 「提出してから移る」 is done.
    const switchAfterSubmitRef = useRef(null);
    // Moved here from the look back screen (EPIC #5514): show the way to start at once, not today's card.
    const [directStart, setDirectStart] = useState(false);
    const [movingFromReflection, setMovingFromReflection] = useState(false);

    // Show a round of the look back screen: come back from another screen, or stay when it is on.
    const showReflectionAt = useCallback((classroomId) => {
        if (reflectionRef.current.isOpen) return;
        setClassAssignmentsBackPhase('student-status');
        setPhase('student-class-assignments');
        reflectionRef.current.open(classroomId);
    }, []);

    // Submitted from the menu bar in an assignment moved to from the look back screen: back to that round.
    const handleSubmitted = useCallback(() => {
        const { classroomId, reflectionReturnId } = classroomState;
        if (switchAfterSubmitRef.current || !reflectionReturnId || reflectionReturnId !== classroomId) return false;
        dispatch(setReflectionReturn(null));
        showReflectionAt(classroomId);
        return true;
    }, [classroomState, dispatch, showReflectionAt]);

    // The name of the work to submit (EPIC #5545)
    const {
        workName,
        fieldValue: workNameFieldValue,
        handleChange: handleChangeWorkName,
        handleLeave: handleLeaveWorkName,
        showTitle: showWorkTitle,
        startWork,
    } = useStudentWorkName(classroomState);

    // Student submit hook
    const submit = useStudentSubmit({
        classroomState,
        vm,
        scratchBlocks,
        workName,
        dispatch,
        clearError,
        showError,
        showSessionExpiredError: stableShowSessionExpiredError,
        returnToSeats: stableReturnToSeats,
        intl,
        setIsLoading,
        setPhase,
        targetCodeToBlocks,
        onSubmitted: handleSubmitted,
        track,
    });

    // Set while 「出席番号がちがう」 moves the student to another seat (#1794).
    // Closing mid-way would unmount this container between leaving the seat
    // and showing the seat selection, and the student would silently end up
    // out of the class; so the modal stays open until it is done.
    const switchingSeatRef = useRef(false);
    // The same as state, so the screen stays busy even when another request
    // (the status check on opening) finishes in the meantime.
    const [switchingSeat, setSwitchingSeat] = useState(false);

    // While the submission is being sent the modal stays open (#1795): closing it
    // would hide 「提出できました ✓」 (or the error) and invite a second submit.
    // Covers the × button, the overlay and Escape (all go through onRequestClose).
    const submittingRef = useRef(false);
    submittingRef.current = submit.isSubmitting;
    const handleClose = useCallback(() => {
        if (submittingRef.current || switchingSeatRef.current) return;
        dispatch(closeClassroomModal());
    }, [dispatch]);

    // Student assignment hook (assignment pages + start choices)
    const studentAssignment = useStudentAssignment({
        classroomState,
        vm,
        intl,
        clearError,
        showError,
        setIsLoading,
        setPhase,
        phase,
        // a chosen project starts the work right away (#1201)
        onStarted: handleClose,
        onProjectLoaded: startWork,
    });

    // 「はじめる」 / 「レッスンを続ける」 of a lesson assignment (#1599): open the
    // lessons library with only the assignment's challenges, the next one to
    // do marked 「次はこれ！」.
    const handleStartLesson = useCallback(() => {
        dispatch(closeClassroomModal());
        openAssignmentLessonsLibrary(dispatch);
    }, [dispatch]);

    // Go back to join screen (used as error action for session expiry)
    const handleGoToLogin = useCallback(() => {
        dispatch(clearClassroomSession());
        clearError();
        setPhase('student-join');
    }, [clearError, dispatch]);

    // Handle relogin request from Alert "参加しなおす" button
    useEffect(() => {
        if (classroomState.reloginRequested) {
            dispatch(clearClassroomSession());
            handleGoToLogin();
        }
    }, [classroomState.reloginRequested, dispatch, handleGoToLogin]);

    const showSessionExpiredError = useCallback(() => {
        showAlertWithTimeout(dispatch, 'classroomSessionExpired');
    }, [dispatch]);
    showSessionExpiredErrorRef.current = showSessionExpiredError;

    // --- Open teacher management modal ---

    const handleSelectTeacher = useCallback(() => {
        dispatch(closeClassroomModal());
        dispatch(openTeacherModal());
    }, [dispatch]);

    // --- Join state ---

    const [joinCodeHistory, setJoinCodeHistory] = useState(() => loadHistory());
    const [pendingJoinCode, setPendingJoinCode] = useState(null);
    const [seatCount, setSeatCount] = useState(0);
    const [selectedSeat, setSelectedSeat] = useState(null);
    const [pendingClassroomInfo, setPendingClassroomInfo] = useState(null);
    // Seat this PC joined the same class with last time (#1796). Only
    // highlighted; never picked for the student.
    const [previousSeat, setPreviousSeat] = useState(null);
    const [joinedInfo, setJoinedInfo] = useState(null);
    // Set to {joinCode, className, seatNumber} when the student arrives at the
    // seat-selection screen because the teacher kicked them. The seat-selector
    // shows a dismissible banner so the student knows the reason rather than
    // seeing the generic "session expired" alert.
    const [kickedNotice, setKickedNotice] = useState(null);
    const handleDismissKickedNotice = useCallback(() => setKickedNotice(null), []);

    // The session ended without the teacher removing the student (another device took the seat over
    // after 8 hours, #5374): one line above the seats, without a reason.
    const [seatLostNotice, setSeatLostNotice] = useState(false);

    // --- Kick-request state ---
    // When the seat the student picked is in use, the teacher is asked to free
    // it automatically and the student waits on a screen of its own (#5374).
    // `kickRequestPending` is that request, kept in localStorage so that the
    // student goes on waiting after a reload. Polling watches for the answer.
    const [kickRequestPending, setKickRequestPending] = useState(() => {
        const pending = loadPendingKickRequest();
        return pending && pending.joinCode ? pending : null;
    });
    // Set when polling detects that a previously-pending request has
    // disappeared from the server's activeKickRequestIds *and* the target
    // seat is still occupied — meaning the teacher rejected the request (or
    // the TTL of 1h ran out). The seat selection then says to talk to the
    // teacher, so that the student does not keep waiting for nothing.
    const [kickRequestRejectedNotice, setKickRequestRejectedNotice] = useState(null);
    const handleDismissKickRequestRejectedNotice = useCallback(() => setKickRequestRejectedNotice(null), []);
    // Seat freed by the teacher's approval: join it without making the
    // student pick it again (#1198). Consumed by an effect below.
    const [autoJoinSeat, setAutoJoinSeat] = useState(null);

    // Apply the teacher's answer to a pending kick request (from polling or
    // from the lookup done when the modal is reopened).
    const applyKickRequestOutcome = useCallback((outcome, data, pending) => {
        if (!outcome || outcome === 'waiting') return;
        if (outcome === 'approved' || outcome === 'rejected') {
            trackRef.current(GA.KICK_REQUEST, {
                result: outcome,
                seconds: secondsSince(kickSentAtRef.current, activeNow()),
            });
            kickSentAtRef.current = null;
        }
        clearPendingKickRequest();
        setKickRequestPending(null);
        if (outcome === 'approved') {
            // The seat may have been freed without the teacher answering this request (the other
            // device left, or was idle for 8 hours): take it back, so that the teacher is not asked
            // about a seat this student is already in.
            classroomAPI.cancelKickRequest(pending.joinCode, pending.requestId).catch(() => {});
            setKickRequestRejectedNotice(null);
            setSelectedSeat(pending.seatNumber);
            setAutoJoinSeat(pending.seatNumber);
        } else if (outcome === 'rejected') {
            // The teacher rejected, or the 1h TTL ran out. Either way the
            // student should pick another seat (or send a new request)
            // rather than stare at the pending banner.
            setKickRequestRejectedNotice({ seatNumber: pending.seatNumber });
        }
    }, []);

    // --- Join with code ---

    // What the student was entering, kept in redux outside <GUI> (#4144): a switch PC <-> mobile
    // makes this container again, so its own state would start over. The join code typed so far
    // goes to the join form; the seat selection on the way is looked up again on mount (below).
    const joinCodeDraft = classroomState.studentJoinCodeDraft || '';
    const handleJoinCodeDraftChange = useCallback((code) => dispatch(setStudentJoinCodeDraft(code)), [dispatch]);
    // Read once: the seat selection this container was on before it was made again.
    const remountSeatDraftRef = useRef(phase === 'student-join' ? classroomState.studentSeatDraft || null : null);
    // Made again on the seat selection (#4365): until it is looked up again, the join screen (with
    // the code) is not shown, so it does not flash before the seat grid comes back. The same test
    // as the auto-join effect below, which takes the seat selection up only without an auto-join.
    const [restoringSeatSelection, setRestoringSeatSelection] = useState(
        () =>
            !!(remountSeatDraftRef.current && remountSeatDraftRef.current.joinCode) &&
            !classroomState.sessionToken &&
            !resolveAutoJoinCode({
                urlClasscode: getUrlParams().classcode,
                teacherJoinCode: classroomState.teacherSelection && classroomState.teacherSelection.joinCode,
                session: classroomState,
            }),
    );
    // The picked seat of the seat selection, if the lookup is the one kept for the remount.
    const restoreOptionsFor = (joinCode) => {
        const draft = remountSeatDraftRef.current;
        remountSeatDraftRef.current = null;
        return draft && draft.joinCode === joinCode ? { restoreSeat: draft.selectedSeat } : null;
    };

    const joinErrorTitle = useCallback(() => formatJoinErrorTitle(intl), [intl]);
    // 「出席番号がちがう」failed: the student is still joined (#1924 Q1).
    const switchSeatTitle = useCallback(() => switchSeatErrorTitle(intl), [intl]);

    // Show the seat selection for a looked-up class. `options.forgetSeat`: the
    // seat the student just freed with "wrong number", so it is not offered
    // as the previous seat again (#1796).
    const showSeatSelection = useCallback(
        (joinCode, data, options) => {
            setPendingJoinCode(joinCode);
            setSeatLostNotice(!!(options && options.seatLost));
            // The class (group) from the lookup lets the seat screen recall
            // the number this PC joined the same class with (#1796).
            const seatKey = lastSeatKeyFor(data);
            if (options && options.forgetSeat) {
                clearLastSeat(seatKey, options.forgetSeat);
                // The freed seat was not this student's: do not hand its class seat mark on (EPIC #2704).
                clearClassSeatId(data.groupId, options.forgetSeat);
            }
            setPendingClassroomInfo({
                groupId: data.groupId || null,
                className: data.className || '',
                assignmentName: data.assignmentName || '',
                expiresAt: data.expiresAt || null,
                lastSeatKey: seatKey,
            });
            setPreviousSeat(loadLastSeat(seatKey, data.studentCount));
            setSeatCount(data.studentCount);
            setSelectedSeat(restorableSeat(options && options.restoreSeat, data));
            setPhase('student-seat');
            // A remount (PC <-> mobile layout) looks the class up again: one view, timed from the first.
            const seatView = noteClassroomStudentView('seat', activeNow());
            seatViewAtRef.current = seatView.at;
            if (seatView.send) {
                track(GA.SEAT_VIEW, seatViewParams(loadLastSeat(seatKey, data.studentCount), data.takenSeats));
            }
            // Reopened while a request for this class is pending: the
            // answer may already be in this lookup.
            const pending = loadPendingKickRequest();
            if (pending && pending.joinCode && pending.joinCode === joinCode) {
                applyKickRequestOutcome(evaluateKickRequestPoll(pending, data), data, pending);
            }
        },
        [applyKickRequestOutcome, track],
    );

    // Answers whether the seat selection came up (false: the error is shown where the student is).
    const handleJoinWithCode = useCallback(
        async (joinCode, options) => {
            clearError();
            setIsLoading(true);
            try {
                const data = await classroomAPI.lookupClassroom(joinCode);
                if (options && options.fromForm) track(GA.JOIN_CODE, { result: joinCodeResult(null) });
                showSeatSelection(joinCode, data, options);
                return true;
            } catch (err) {
                if (options && options.fromForm) track(GA.JOIN_CODE, { result: joinCodeResult(err) });
                if (options && options.onLookupError) options.onLookupError(err);
                showError(studentLookupError(intl, err), joinErrorTitle());
                return false;
            } finally {
                setIsLoading(false);
            }
        },
        [clearError, showError, intl, joinErrorTitle, showSeatSelection, track],
    );

    // Students open the assignment from its address and never see a join code, so a lost session
    // goes back to the seat numbers, not to the join screen. False when the assignment cannot be
    // looked up any more (archived, expired) or the session held no join code.
    const returnToSeats = useCallback(
        async (joinCode) => {
            if (!joinCode) return false;
            try {
                showSeatSelection(joinCode, await classroomAPI.lookupClassroom(joinCode), { seatLost: true });
                return true;
            } catch {
                return false;
            }
        },
        [showSeatSelection],
    );
    returnToSeatsRef.current = returnToSeats;

    // Back to the waiting screen after a reload (#5374). The seat is watched only from there, so one
    // failed lookup must not end the wait: ask again until it answers or the wait is over.
    const resumeTimerRef = useRef(null);
    useEffect(() => () => clearTimeout(resumeTimerRef.current), []);
    const resumeWaiting = useCallback(
        async (joinCode, options) => {
            let over = false;
            const shown = await handleJoinWithCode(joinCode, {
                ...options,
                onLookupError: (err) => {
                    // The assignment is over: nothing to ask again for.
                    over = err.status === 404 || err.status === 410;
                },
            });
            if (shown || over) return shown;
            resumeTimerRef.current = setTimeout(() => {
                const pending = loadPendingKickRequest();
                if (pending && pending.joinCode === joinCode) resumeWaiting(joinCode);
            }, KICK_REQUEST_POLL_INTERVAL_MS);
            return false;
        },
        [handleJoinWithCode],
    );

    // A join code the student sent from the join screen (#1831 counts only these, not the
    // automatic lookups after a kick or a `?classcode=` URL).
    const handleJoinFromForm = useCallback(
        (joinCode) => handleJoinWithCode(joinCode, { fromForm: true }),
        [handleJoinWithCode],
    );

    // The only error on the seat screen is the last failed join. Once the
    // student picks (or re-picks) a seat it no longer applies, and left as is
    // it would sit right under the new confirmation (#1305).
    const handleSelectSeat = useCallback(
        (seatNumber) => {
            clearError();
            setSelectedSeat(seatNumber);
        },
        [clearError],
    );

    // Keep the seat selection in redux while it is shown, and forget it once left (#4144).
    const seatDraftPhaseRef = useRef(phase);
    useEffect(() => {
        // Made again somewhere else than the join screen (joined meanwhile, a seat change of a
        // joined student): the seat selection kept before is not taken up, so it is not kept either.
        if (!remountSeatDraftRef.current && classroomState.studentSeatDraft && phase !== 'student-seat') {
            dispatch(setStudentSeatDraft(null));
        }
    }, []); // Run once on mount
    useEffect(() => {
        if (phase === 'student-seat' && pendingJoinCode) {
            dispatch(setStudentSeatDraft({ joinCode: pendingJoinCode, selectedSeat }));
        } else if (seatDraftPhaseRef.current === 'student-seat') {
            dispatch(setStudentSeatDraft(null));
        }
        seatDraftPhaseRef.current = phase;
    }, [dispatch, phase, pendingJoinCode, selectedSeat]);

    // --- Kick-request handlers ---

    // Forget the outstanding request, and take it back on the server so that
    // the teacher is not asked to free a seat nobody waits for. Best effort:
    // the student must be able to go on even when the server cannot be reached.
    const dropKickRequest = useCallback(() => {
        const pending = loadPendingKickRequest();
        clearPendingKickRequest();
        setKickRequestPending(null);
        kickSentAtRef.current = null;
        if (pending && pending.joinCode) {
            classroomAPI.cancelKickRequest(pending.joinCode, pending.requestId).catch(() => {});
        }
    }, []);

    // The picked seat is in use: tell the teacher and show the waiting screen.
    const waitForSeat = useCallback(
        async (seatNumber) => {
            dropKickRequest(); // one outstanding request at a time
            setKickRequestRejectedNotice(null);
            try {
                const result = await classroomAPI.createKickRequest(pendingJoinCode, seatNumber, null);
                const record = {
                    requestId: result.requestId,
                    joinCode: pendingJoinCode,
                    seatNumber,
                    reason: null,
                    createdAt: new Date().toISOString(),
                };
                savePendingKickRequest(record);
                setKickRequestPending(record);
                kickSentAtRef.current = activeNow();
                track(GA.KICK_REQUEST, {
                    result: 'sent',
                    seconds: secondsSince(seatViewAtRef.current, kickSentAtRef.current),
                });
            } catch (err) {
                track(GA.KICK_REQUEST, { result: 'error' });
                throw err;
            } finally {
                // Only now: the seats would flash between the confirmation and the waiting screen.
                setSelectedSeat(null);
            }
        },
        [pendingJoinCode, dropKickRequest, track],
    );

    const handleStopWaiting = useCallback(() => {
        dropKickRequest();
        clearError();
        track(GA.KICK_REQUEST, { result: 'canceled' });
    }, [dropKickRequest, clearError, track]);

    // Polling: while in student-seat with a pending kick request for this
    // class, watch for the teacher's answer (only while the tab is visible).
    const handlePollResult = useCallback(
        (outcome, data) => applyKickRequestOutcome(outcome, data, kickRequestPending),
        [applyKickRequestOutcome, kickRequestPending],
    );
    useKickRequestPolling({
        pending: kickRequestPending,
        enabled: phase === 'student-seat' && !!kickRequestPending && kickRequestPending.joinCode === pendingJoinCode,
        hasSession: !!classroomState.sessionToken,
        onResult: handlePollResult,
    });

    // --- Class assignments (EPIC #2704, docs/classroom/ui-ux.md 「クラスの課題を選ぶ」) ---

    // GET /classrooms/{id}/class-assignments (read when the list opens, never periodically).
    const [classAssignments, setClassAssignments] = useState(null);
    // Where 「もどる」 of the list goes.
    const [classAssignmentsBackPhase, setClassAssignmentsBackPhase] = useState('student-status');
    const [classAssignmentsNotice, setClassAssignmentsNotice] = useState(null);
    const [switchConfirm, setSwitchConfirm] = useState(null);
    const [switchKickPending, setSwitchKickPending] = useState(() => {
        const pending = loadPendingKickRequest();
        return pending && pending.toClassroomId ? pending : null;
    });
    // The screen the move was asked from (the list or the class stream): 「やめる」 of the
    // submission started by 「提出してから移る」 goes back there (#3848).
    const switchFromPhaseRef = useRef('student-class-assignments');
    // The phase now, for a move started from the class stream (#3810): its outcome is shown in the list.
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const assignmentReopenedRef = useRef(assignmentReopened);
    assignmentReopenedRef.current = assignmentReopened;
    // A move from the class stream that did not happen (seat taken, no seat, an error): the stream
    // replaces the joined / welcome back screen, which shows nothing of it. Open the list, which
    // shows the request to free the seat, the notice and the error (as the confirmation before moving).
    // The submit confirmation (#6019) shows nothing of it either.
    const showSwitchOutcomeInList = useCallback(() => {
        const from = phaseRef.current;
        if (from !== 'student-submit-confirm' && !isClassStreamPhase(from, assignmentReopenedRef.current)) return;
        setClassAssignmentsBackPhase(classAssignmentsBackPhaseOf(from, assignmentReopenedRef.current));
        setPhase('student-class-assignments');
    }, []);

    // Read the class's assignments for the class stream (#3810) on the joined / welcome back screens.
    // Best-effort: the stream is extra, so a failure keeps the screen as before (no stream).
    // `known`: the answer already read (#4531), not asked again.
    const refreshClassStream = useCallback(async (token, classroomId, known = null) => {
        try {
            const data = known || (await classroomAPI.listClassAssignments(token, classroomId));
            if (token !== sessionTokenRef.current) return;
            setClassAssignments(data);
        } catch {
            if (token !== sessionTokenRef.current) return;
            setClassAssignments(null);
        }
    }, []);

    const loadClassAssignments = useCallback(async () => {
        const token = classroomState.sessionToken;
        if (!token || !classroomState.classroomId) return;
        setIsLoading(true);
        try {
            const data = await classroomAPI.listClassAssignments(token, classroomState.classroomId);
            if (token !== sessionTokenRef.current) return;
            setClassAssignments(data);
        } catch (err) {
            if (token !== sessionTokenRef.current) return;
            showError(translateStudentError(intl, err));
        } finally {
            setIsLoading(false);
        }
    }, [classroomState.sessionToken, classroomState.classroomId, intl, showError]);

    const handleOpenClassAssignments = useCallback(() => {
        clearError();
        setClassAssignmentsNotice(null);
        setSwitchConfirm(null);
        setClassAssignmentsBackPhase(classAssignmentsBackPhaseOf(phase, assignmentReopened));
        setPhase('student-class-assignments');
        loadClassAssignments();
    }, [clearError, loadClassAssignments, phase, assignmentReopened]);

    const handleBackFromClassAssignments = useCallback(() => {
        clearError();
        setPhase(classAssignmentsBackPhase);
    }, [clearError, classAssignmentsBackPhase]);

    // A `?classcode=` URL of another assignment of the class moves with the same seat (#3607).
    // When the held session is no longer alive (kicked or expired: 401 / 410), it cannot move:
    // go on to the seat selection of the URL's assignment, as before the move existed. Holds
    // `{toClassroomId, code, data}` of the URL's lookup until the move to that assignment is tried.
    const urlSwitchFallbackRef = useRef(null);

    // Stop waiting to move, and take the request back on the server (best effort).
    const dropSwitchKickRequest = useCallback(
        (pending) => {
            clearPendingKickRequest();
            setSwitchKickPending(null);
            const { sessionToken, classroomId } = classroomState;
            if (!pending || !sessionToken || !classroomId) return;
            classroomAPI
                .cancelSwitchKickRequest(sessionToken, classroomId, pending.requestId, pending.toClassroomId)
                .catch(() => {});
        },
        [classroomState],
    );
    const handleStopSwitchWaiting = useCallback(
        () => dropSwitchKickRequest(switchKickPending),
        [dropSwitchKickRequest, switchKickPending],
    );

    // The seat on the assignment to move to is in use: ask the teacher to free it.
    const requestSwitchSeat = useCallback(
        async (to, seatNumber) => {
            const { sessionToken, classroomId } = classroomState;
            if (switchKickPending) {
                // Pressed again while waiting: the teacher has been told already. What to do once the seat is
                // free is what was pressed last (#6019).
                if (switchKickPending.toClassroomId === to.classroomId) {
                    const pending = { ...switchKickPending, submit: !!to.submit };
                    savePendingKickRequest(pending);
                    setSwitchKickPending(pending);
                    return;
                }
                dropSwitchKickRequest(switchKickPending);
            }
            const result = await classroomAPI.createSwitchKickRequest(
                sessionToken,
                classroomId,
                to.classroomId,
                null,
            );
            const record = {
                requestId: result.requestId,
                toClassroomId: to.classroomId,
                toName: to.name || '',
                seatNumber,
                reason: null,
                createdAt: new Date().toISOString(),
                ...(to.reflection ? { reflection: to.reflection } : {}),
                ...(to.submit ? { submit: true } : {}),
            };
            savePendingKickRequest(record);
            setSwitchKickPending(record);
        },
        [classroomState, switchKickPending, dropSwitchKickRequest],
    );

    // The teacher's comment, with the session it was read for: after a move (or for the next student)
    // the comment of the assignment before is never shown.
    const [studentTeacherComment, setStudentTeacherComment] = useState(null);

    // Read the submission of the assignment just moved to (#5302) or joined with the seat number (#5593): both
    // start without the status, and the teacher may have returned the work. Not waited for: a slow or failed answer
    // never stops the student. `joined` (the start of that assignment, which writes 'submitted' for any submission there,
    // also a returned one) is let through first, so that it does not hide the return. An answer older than what
    // is known by now (moved again, submitted meanwhile, read as returned) is dropped.
    const store = useStore();
    const refreshEnteredStatus = useCallback(
        async (token, joined) => {
            try {
                const submission = submissionFromVerify(await classroomAPI.verifySession(token));
                await joined.catch(() => {});
                const { sessionToken, submissionStatus, lastSubmittedAt } = store.getState().scratchGui.classroom;
                if (!submission || sessionToken !== token) return;
                const newer = Date.parse(submission.submittedAt) - Date.parse(lastSubmittedAt);
                if (lastSubmittedAt && !(newer >= 0)) return;
                // The same submission, already read as returned (the reflection asks by itself).
                if (newer === 0 && submissionStatus === 'returned' && submission.status !== 'returned') return;
                dispatch(setSubmissionStatus(submission.status, submission.submittedAt));
                setStudentTeacherComment({ token, text: submission.teacherComment });
            } catch (err) {
                log.warn('[classroom] the state of the assignment entered could not be read', err);
            }
        },
        [dispatch, store],
    );

    // Move to another assignment of the class with the same seat (POST /classrooms/{id}/switch).
    // `confirmed`: the student already agreed that the open work is closed (the confirmation
    // before moving), so the start screen does not ask about replacing it again.
    // `to.reflection`: moved from the look back screen (EPIC #5514); 'start' shows the way to start at once,
    // 'fix' opens the work submitted there. `to.submit`: the open work is submitted there next (#6019), so the
    // caller shows the screen. Answers whether the student moved.
    const switchTo = useCallback(
        async (to, { confirmed = false } = {}) => {
            const { sessionToken, classroomId, groupId, seatNumber, studentWorkBase } = classroomState;
            if (!sessionToken || !classroomId || !to) return false;
            clearError();
            setClassAssignmentsNotice(null);
            setIsLoading(true);
            setMovingFromReflection(!!to.reflection);
            let switched = false;
            const urlFallback =
                urlSwitchFallbackRef.current && urlSwitchFallbackRef.current.toClassroomId === to.classroomId
                    ? urlSwitchFallbackRef.current
                    : null;
            if (urlFallback) urlSwitchFallbackRef.current = null;
            try {
                const data = await classroomAPI.switchClassroom(sessionToken, classroomId, to.classroomId);
                switched = true;
                saveClassSeatId(groupId, data.seatNumber, data.classSeatId);
                // A kick request for this very assignment is answered by the move itself.
                const storedKick = loadPendingKickRequest();
                if (storedKick && storedKick.toClassroomId === data.classroomId) clearPendingKickRequest();
                setSwitchKickPending((pending) =>
                    pending && pending.toClassroomId === data.classroomId ? null : pending,
                );
                dispatch(
                    setClassroomSession({
                        role: 'student',
                        classroomId: data.classroomId,
                        className: data.className,
                        classYear: studentClassYearOf(data),
                        groupId,
                        assignmentName: data.assignmentName || null,
                        // The student never learns the join code of the assignment moved to.
                        joinCode: null,
                        seatNumber: data.seatNumber,
                        memberId: data.memberId,
                        sessionToken: data.sessionToken,
                        joinedAt: new Date().toISOString(),
                        // Worked on before this move (the list's status of it, or the server's answer):
                        // the class stream (#3810) keeps 「前回のつづき」 although the move sets joinedAt to now.
                        startedBefore: data.startedBefore === true || (!!to.status && to.status !== 'todo'),
                        rubyteeEnabled: !!(data.rubytee && data.rubytee.enabled === true),
                        playShareEnabled: data.playShare?.enabled === true,
                        moved: true,
                    }),
                );
                dispatch(setStudentGenai(data.genai));
                // The open project comes along, with the name the student wrote for it (EPIC #5545).
                showWorkTitle(store.getState().scratchGui.classroom.studentWorkName?.name, data.assignmentName);
                setJoinedInfo({
                    className: data.className,
                    classYear: studentClassYearOf(data),
                    assignmentName: data.assignmentName || null,
                    seatNumber: data.seatNumber,
                    // The switch answers like a join, so from the list or the class stream its
                    // previousComment is often the comment on the assignment just left (the same
                    // lesson). Shown as 「前回の課題」 it is taken for this assignment's comment, so only
                    // a join code shows it: a join, or a `?classcode=` URL that moves (the next
                    // lesson's URL opened with last week's session) (#3847).
                    previousComment: urlFallback ? data.previousComment || null : null,
                });
                // The open project came along: it is not something made for this assignment.
                dispatch(
                    setStudentWork({
                        mark: workMarkOf(vm),
                        madeFor: madeForOf({ vm, base: studentWorkBase, classroomId }),
                    }),
                );
                dispatch(setReflectionReturn(to.reflection ? data.classroomId : null));
                setDirectStart(!!to.reflection);
                setSwitchConfirm(null);
                setAssignmentReopened(false);
                const joined = studentAssignment.handleJoined(
                    data.sessionToken,
                    data.classroomId,
                    !!data.hasAssignment,
                    { overwriteConfirmed: confirmed },
                );
                const entered = refreshEnteredStatus(data.sessionToken, joined);
                const nextPhase = await joined;
                // The stream of the assignment moved to (its status and today's card change).
                if (groupId) await refreshClassStream(data.sessionToken, data.classroomId);
                // When it cannot be opened, the way to start says why, and offers it again.
                if (to.reflection === 'fix') await studentAssignment.openCurrentSubmission(data);
                // The confirmation must know what was submitted there.
                if (to.submit) await entered;
                else setPhase(nextPhase || 'student-joined');
            } catch (err) {
                // The list shows the notice of a seat in use or missing; other failures stay at the round.
                const showOutcome = () => {
                    if (!to.reflection) {
                        showSwitchOutcomeInList();
                        return;
                    }
                    reflectionRef.current.close();
                    setPhase('student-class-assignments');
                    loadClassAssignments();
                };
                if (switched) {
                    showError(translateStudentError(intl, err));
                } else if (urlFallback && isSessionDeadError(err)) {
                    // The URL's assignment, but the held session is dead: nothing to leave.
                    logSessionCleared("the switch to the URL's assignment answered", err);
                    setSwitchConfirm(null);
                    dispatch(clearClassroomSession());
                    showSeatSelection(urlFallback.code, urlFallback.data);
                } else if (err.status === 409) {
                    setSwitchConfirm(null);
                    // In use there: ask the teacher automatically, the same as when joining (#5374).
                    // The student goes on with the current assignment meanwhile.
                    try {
                        await requestSwitchSeat(to, (err.body && err.body.seatNumber) || seatNumber);
                    } catch (requestErr) {
                        showError(translateStudentError(intl, requestErr));
                    }
                    showOutcome();
                } else if (err.status === 400) {
                    setSwitchConfirm(null);
                    setClassAssignmentsNotice(
                        intl.formatMessage(
                            {
                                defaultMessage: 'This assignment has no seat No.{seat}. Please tell your teacher.',
                                description:
                                    'Notice when the assignment to move to has fewer seats than the student’s seat number',
                                id: 'gui.classroom.classAssignments.noSeat',
                            },
                            { seat: String(seatNumber).padStart(2, '0') },
                        ),
                    );
                    showOutcome();
                } else {
                    setSwitchConfirm(null);
                    showError(translateStudentError(intl, err));
                    if (to.reflection) showReflectionAt(to.classroomId);
                    // The confirmation says why, and offers it again. Other screens do not (the seat became free there).
                    else if (!to.submit || phaseRef.current !== 'student-submit-confirm') showSwitchOutcomeInList();
                }
            } finally {
                setMovingFromReflection(false);
                setIsLoading(false);
            }
            return switched;
        },
        [
            classroomState,
            clearError,
            dispatch,
            intl,
            showError,
            showSeatSelection,
            studentAssignment,
            refreshClassStream,
            refreshEnteredStatus,
            showSwitchOutcomeInList,
            requestSwitchSeat,
            loadClassAssignments,
            showReflectionAt,
            showWorkTitle,
            store,
            vm,
        ],
    );

    // Read when asked: the VM counts the changes, so a change since the last render is not missed (#5301).
    const { submittedWorkMark } = classroomState;
    const needsSwitchConfirm = useCallback(
        () =>
            switchConfirmNeeded({
                projectChanged,
                unchangedSinceSubmit: isUnchangedSinceSubmit(vm, submittedWorkMark),
            }),
        [projectChanged, vm, submittedWorkMark],
    );

    // A row, today's main button or the notice's 「開く」: ask first when the work has unsent changes.
    const handleSelectClassAssignment = useCallback(
        (to) => {
            if (!to || to.classroomId === classroomState.classroomId) return;
            if (needsSwitchConfirm()) {
                setSwitchConfirm({
                    to,
                    fromName: classroomState.assignmentName || '',
                    // A submitted (or returned) work only has the changes since submitting unsent (#3869).
                    fromSubmitted: switchFromSubmitted({
                        submissionStatus: classroomState.submissionStatus,
                        classAssignments,
                        classroomId: classroomState.classroomId,
                    }),
                    // The current assignment is past its storage period (#3877): it cannot be submitted,
                    // so the confirmation does not offer 「提出してから移る」.
                    fromExpired: !!(classAssignments && classAssignments.currentExpired),
                    // From the look back screen (EPIC #5514): a lesson whose condition is not met, or an
                    // archived assignment, cannot be submitted either.
                    ...(to.reflection
                        ? {
                              cannotSubmit:
                                  reflectionRef.current.openIsClosed ||
                                  !menuSubmitKind({
                                      joined: true,
                                      submissionStatus: classroomState.submissionStatus,
                                      lesson: studentLesson,
                                      lessonStatus,
                                  }),
                          }
                        : {}),
                });
                if (phase === 'student-class-assignments') {
                    switchFromPhaseRef.current = phase;
                } else {
                    const from = classAssignmentsBackPhaseOf(phase, assignmentReopened);
                    switchFromPhaseRef.current = from;
                    setClassAssignmentsBackPhase(from);
                    setPhase('student-class-assignments');
                }
                return;
            }
            switchTo(to);
        },
        [
            classroomState.classroomId,
            classroomState.assignmentName,
            classroomState.submissionStatus,
            classAssignments,
            studentLesson,
            lessonStatus,
            needsSwitchConfirm,
            phase,
            assignmentReopened,
            switchTo,
        ],
    );

    const handleCancelSwitch = useCallback(() => setSwitchConfirm(null), []);
    const handleSwitchWithoutSubmit = useCallback(() => {
        if (switchConfirm) switchTo(switchConfirm.to, { confirmed: true });
    }, [switchConfirm, switchTo]);

    // Defined after `submit` is available (see below): 「提出してから移る」.
    const startSubmitRef = useRef(null);
    // ［今日の課題に出す］ (#6019): move with the open work, then the usual confirmation there. The work is not
    // closed, so the move is not asked about; opening another work afterwards still is.
    const switchToSubmit = useCallback(
        async (to) => {
            setMovingToSubmit(true);
            try {
                if (await switchTo({ ...to, submit: true })) {
                    // What was to follow the submission to the assignment before.
                    switchAfterSubmitRef.current = null;
                    setBackToToday(null);
                    startSubmitRef.current();
                }
            } finally {
                setMovingToSubmit(false);
            }
        },
        [switchTo],
    );
    const handleSubmitThenSwitch = useCallback(() => {
        // An expired assignment cannot be submitted to (#3877): the confirmation offers only the move.
        // The list may have said so only after the confirmation was made (a move from a URL).
        if (!switchConfirm || switchConfirm.fromExpired || (classAssignments && classAssignments.currentExpired)) {
            return;
        }
        if (switchConfirm.cannotSubmit) return;
        const { to } = switchConfirm;
        switchAfterSubmitRef.current = to;
        setSwitchConfirm(null);
        if (startSubmitRef.current) {
            startSubmitRef.current({
                cancelTo: to.reflection ? () => showReflectionAt(to.classroomId) : switchFromPhaseRef.current,
            });
        }
    }, [switchConfirm, classAssignments, showReflectionAt]);

    // Without a session (left the class, kicked, expired) the request to move cannot be followed:
    // drop it, so that a later session does not keep watching it.
    useEffect(() => {
        if (classroomState.sessionToken) return;
        const stored = loadPendingKickRequest();
        if (stored && stored.toClassroomId) clearPendingKickRequest();
        setSwitchKickPending(null);
    }, [classroomState.sessionToken]);

    // The teacher's answer to the request to move (EPIC #2704, #3580). Approved: move, but ask
    // first when the work has unsaved changes (the same confirmation as before moving, so the open
    // work is never closed without asking; asked again even if it was asked before the request,
    // since the student may have gone on working while waiting). Rejected: stay, and show the 1-line notice on the
    // list (the notice lives there).
    const applySwitchKickAnswerRef = useRef(null);
    applySwitchKickAnswerRef.current = (pending, outcome) => {
        // Taken back as well when approved: the seat may have been freed without an answer.
        dropSwitchKickRequest(outcome === 'approved' ? pending : null);
        if (outcome === 'approved' && pending.submit) {
            switchToSubmit({ classroomId: pending.toClassroomId, name: pending.toName || '' });
            return;
        }
        if (outcome === 'approved') {
            handleSelectClassAssignment({
                classroomId: pending.toClassroomId,
                name: pending.toName || '',
                ...(pending.reflection ? { reflection: pending.reflection } : {}),
            });
            if (needsSwitchConfirm()) loadClassAssignments();
            return;
        }
        setClassAssignmentsNotice(
            intl.formatMessage(
                {
                    defaultMessage: 'Your teacher did not free seat {seat}. Please talk to your teacher.',
                    description: 'Notice when the kick request for the assignment to move to was rejected or expired',
                    id: 'gui.classroom.classAssignments.kickRejected',
                },
                { seat: String(pending.seatNumber).padStart(2, '0') },
            ),
        );
        if (isClassStreamPhase(phase, assignmentReopened)) {
            setSwitchConfirm(null);
            setClassAssignmentsBackPhase(phase);
            setPhase('student-class-assignments');
            loadClassAssignments();
        }
    };

    // Watch the request every 5 seconds while it is alive and the tab is visible. The student
    // stays joined to the current assignment meanwhile (no "only before joining" condition).
    const handleSwitchKickResult = useCallback(
        (outcome) => {
            if (!switchKickPending) return;
            // The work is being sent to the assignment open now: move after that (the effect below), or its
            // answer would be taken for the assignment moved to (#6019).
            if (submittingRef.current) setSwitchKickPending({ ...switchKickPending, answer: outcome });
            else applySwitchKickAnswerRef.current(switchKickPending, outcome);
        },
        [switchKickPending],
    );
    useSwitchKickRequestPolling({
        pending: switchKickPending,
        sessionToken: classroomState.sessionToken,
        classroomId: classroomState.classroomId,
        onResult: handleSwitchKickResult,
    });

    // --- Confirm join ---

    // `via`: 'grid' when the student pressed 「参加する」, 'kick_approved' when the seat freed by
    // the teacher's approval is joined without picking it again (#1831).
    const joinSeat = useCallback(
        async (seatNumber, via = 'grid') => {
            if (!pendingJoinCode || !seatNumber) return;
            clearError();
            setIsLoading(true);
            const seatSelect = (result) =>
                track(GA.SEAT_SELECT, {
                    result,
                    via,
                    seconds: secondsSince(seatViewAtRef.current, activeNow()),
                    is_previous: previousSeat === seatNumber,
                });
            let joined = false;
            try {
                const groupId = (pendingClassroomInfo && pendingClassroomInfo.groupId) || null;
                const data = await classroomAPI.joinClassroom(
                    pendingJoinCode,
                    seatNumber,
                    null,
                    loadClassSeatId(groupId, seatNumber),
                );
                joined = true;
                saveClassSeatId(groupId, data.seatNumber, data.classSeatId);
                seatSelect('ok');
                dispatch(
                    setClassroomSession({
                        role: 'student',
                        classroomId: data.classroomId,
                        className: data.className,
                        classYear: studentClassYearOf(data),
                        groupId,
                        assignmentName: data.assignmentName || null,
                        joinCode: pendingJoinCode,
                        seatNumber: data.seatNumber,
                        memberId: data.memberId,
                        sessionToken: data.sessionToken,
                        joinedAt: new Date().toISOString(),
                        // The seat had joined or submitted here before this join (#3838): a student
                        // back with the join code after losing the session sees 「前回のつづき」.
                        startedBefore: data.startedBefore === true,
                        rubyteeEnabled: !!(data.rubytee && data.rubytee.enabled === true),
                        playShareEnabled: data.playShare?.enabled === true,
                    }),
                );
                // Joined again (#3863): the 「session expired」 notice is answered, so it goes away
                // instead of staying over the class row.
                dispatch(closeAlertsWithId('classroomSessionExpired'));
                dispatch(setStudentGenai(data.genai));
                try {
                    analytics.event({
                        category: 'classroom',
                        action: 'join',
                        label: data.assignmentName ? 'with_assignment' : 'no_assignment',
                    });
                } catch (_e) {
                    // Swallow analytics failures so the editor never breaks.
                }
                // Start from the assignment's name: the one before may be another student's (EPIC #5545).
                startWork(
                    rejoinedWorkName(store.getState().scratchGui.classroom.studentWorkName, data),
                    data.assignmentName,
                );
                addToHistory({
                    joinCode: pendingJoinCode,
                    className: data.className,
                    assignmentName: data.assignmentName || '',
                    expiresAt: pendingClassroomInfo?.expiresAt || null,
                });
                setJoinCodeHistory(loadHistory());
                if (pendingClassroomInfo) saveLastSeat(pendingClassroomInfo.lastSeatKey, data.seatNumber);
                setJoinedInfo({
                    className: data.className,
                    classYear: studentClassYearOf(data),
                    assignmentName: data.assignmentName || null,
                    seatNumber: data.seatNumber,
                    previousComment: data.previousComment || null,
                });
                setKickedNotice(null);
                dropKickRequest();
                setKickRequestRejectedNotice(null);
                // Assignment delivery: fetch the assignment and the submissions
                // to continue from (#1201) and decide the start choices. Nothing
                // is loaded until the student presses a choice; we jump straight
                // to the assignment pages when there are any.
                setAssignmentReopened(false);
                setDirectStart(false);
                const started = studentAssignment.handleJoined(
                    data.sessionToken,
                    data.classroomId,
                    !!data.hasAssignment,
                );
                refreshEnteredStatus(data.sessionToken, started);
                const nextPhase = await started;
                // Read the stream before showing the joined screen, so that its main button is
                // today's assignment from the start (#3810).
                if (groupId) await refreshClassStream(data.sessionToken, data.classroomId);
                setPhase(nextPhase || 'student-joined');
            } catch (joinErr) {
                let err = joinErr;
                // Only the join itself: once joined, later failures are not the seat's.
                if (!joined) seatSelect(err.status === 409 ? 'taken' : 'error');
                if (!joined && err.status === 409) {
                    try {
                        await waitForSeat(seatNumber);
                        return;
                    } catch (requestErr) {
                        err = requestErr;
                    }
                }
                showError(translateStudentError(intl, err, 'seat'), joinErrorTitle());
            } finally {
                setIsLoading(false);
            }
        },
        [
            dispatch,
            pendingJoinCode,
            pendingClassroomInfo,
            previousSeat,
            clearError,
            showError,
            intl,
            joinErrorTitle,
            studentAssignment,
            track,
            refreshClassStream,
            refreshEnteredStatus,
            waitForSeat,
            dropKickRequest,
            startWork,
            store,
        ],
    );

    const { handleOpenAssignment } = studentAssignment;
    const handleReopenAssignment = useCallback(() => {
        setAssignmentReopened(true);
        return handleOpenAssignment();
    }, [handleOpenAssignment]);

    const handleConfirmJoin = useCallback(() => joinSeat(selectedSeat), [joinSeat, selectedSeat]);

    useEffect(() => {
        if (!autoJoinSeat) return;
        setAutoJoinSeat(null);
        joinSeat(autoJoinSeat, 'kick_approved');
    }, [autoJoinSeat, joinSeat]);

    // --- Verify session + fetch submission status ---

    // Whether the submission status is still being checked (#1795). A joined
    // student's modal starts at student-status, whose effect below verifies the
    // session right away; the confirmation opened from the menu bar waits for
    // the answer so its title does not flip to 「もう一度提出します」 later.
    const [statusChecking, setStatusChecking] = useState(
        () => phase === 'student-status' && !!classroomState.sessionToken,
    );
    // The session was confirmed by the last check of the welcome back screen (#1825).
    const [sessionVerified, setSessionVerified] = useState(false);
    // Grows each time the status check succeeds (GA, #1831): the welcome back screen sends
    // welcome_view after one made since it came up, never for a session that turned out dead.
    const [statusCheckedSeq, setStatusCheckedSeq] = useState(0);

    // The session token as of now. A verify answer for a token that is no
    // longer current (the student left, switched class or re-joined meanwhile)
    // must neither clear the new session nor alert about the old one.
    const sessionTokenRef = useRef(classroomState.sessionToken);
    sessionTokenRef.current = classroomState.sessionToken;
    // The session as of now, for keeping the join code the check answers (#3871) without
    // putting back fields changed while the check was on.
    const classroomStateRef = useRef(classroomState);
    classroomStateRef.current = classroomState;
    // Set when a `?classcode=` URL brought the student back to the class they
    // hold a session for: if that session turns out dead, join the URL's
    // class again quietly instead of alerting (the URL says where to go).
    const urlRejoinCodeRef = useRef(null);
    // The session the server no longer takes (the welcome back check, or the check
    // 「出席番号がちがう」 asks for the join code, #3919): clear it and go on to where the
    // student can join again by themselves, without calling the teacher.
    // `options.wrongSeat`: asked by 「出席番号がちがう」. The student said the seat is not theirs,
    // so a removal goes on to the seat selection without the "you were removed" banner, the same
    // screen as when the leave there answers 410 kicked (#4146).
    const endDeadSession = useCallback(
        async (err, options) => {
            const kick = extractKickReason(err);
            dispatch(clearClassroomSession());
            if (kick) {
                // Teacher removed the student: jump straight to seat selection for the same
                // classroom, and let the seat-selector show a "you were removed" banner so the
                // student knows what happened instead of seeing the generic "session expired" alert.
                track(GA.SESSION_END, { reason: 'kicked' });
                // Freed for the student waiting on another Chromebook: this one did nothing wrong, so
                // only say what to do (#5374).
                const wrongSeat = !!(options && options.wrongSeat);
                if (!wrongSeat) setKickedNotice(kick.seatRequest ? null : kick);
                // The freed seat was not this student's (a kick request was approved
                // for it), so do not offer it as the previous seat (#1796).
                const shown = await handleJoinWithCode(kick.joinCode, {
                    forgetSeat: kick.seatNumber,
                    seatLost: kick.seatRequest && !wrongSeat,
                });
                if (!shown) {
                    // The lookup failed: with the session gone, the screen the student is on has
                    // nothing to show (#1797). The join screen shows the error and takes a code.
                    setKickedNotice(null);
                    setPhase('student-join');
                }
                return;
            }
            track(GA.SESSION_END, { reason: 'expired' });
            // Another device may have taken the seat over (#5374): back to the seat numbers.
            if (err.status === 401 && (await returnToSeats(classroomState.joinCode))) return;
            showSessionExpiredError(translateStudentError(intl, { status: 401 }, 'session'));
            // Without a session the welcome back screen has nothing to show
            // (it read 「出席番号null」, #1797): go to the join screen, as the
            // alert's 「参加しなおす」 does.
            setPhase('student-join');
        },
        [dispatch, track, handleJoinWithCode, returnToSeats, classroomState.joinCode, showSessionExpiredError, intl],
    );

    // --- Reflection (EPIC #5514): opened from the list, closed when the list is left ---

    const handleReflectionSessionDead = useCallback(
        async (err) => {
            logSessionCleared('the reflection answered', err);
            setClassAssignments(null);
            setIsLoading(true);
            try {
                await endDeadSession(err);
            } finally {
                setIsLoading(false);
            }
        },
        [endDeadSession],
    );
    const {
        reflection,
        open: openReflection,
        close: closeReflection,
        retry: handleRetryReflection,
        select: selectReflection,
        refresh: refreshReflection,
        noteSubmitted,
    } = useStudentReflection({
        sessionToken: classroomState.sessionToken,
        classroomId: classroomState.classroomId,
        active: phase === 'student-class-assignments',
        onSessionDead: handleReflectionSessionDead,
    });
    const handleOpenReflection = useCallback(() => {
        clearError();
        // The student came back alone: nothing to go back to later.
        dispatch(setReflectionReturn(null));
        openReflection();
    }, [clearError, dispatch, openReflection]);
    // The list is read again, as when it opens: a work may have been returned meanwhile.
    const handleCloseReflection = useCallback(() => {
        clearError();
        closeReflection();
        loadClassAssignments();
    }, [clearError, closeReflection, loadClassAssignments]);

    // What the student can do at each round. The open work cannot change while this screen covers the editor.
    const { studentWorkBase, studentWorkOrigin, studentPendingSubmission } = classroomState;
    const openRound = reflection?.slides.find((s) => s.classroomId === classroomState.classroomId) || null;
    const openSubmission = openRound?.submission || null;
    const openWork = openRound
        ? openWorkOf({
              vm,
              rubyModified,
              base: studentWorkBase,
              origin: studentWorkOrigin,
              pending: studentPendingSubmission,
              classroomId: classroomState.classroomId,
              submission: openSubmission,
          })
        : 'none';
    const roundActionOf = (slide) =>
        reflectionActionOf(slide, {
            isOpen: slide === openRound,
            work: openWork,
            lesson: studentLesson,
            lessonStatus,
        });
    reflectionRef.current = {
        isOpen: !!reflection,
        openIsClosed: !!openRound?.closed,
        open: openReflection,
        close: closeReflection,
    };

    // The images of the work not submitted yet, taken once when its round can be submitted.
    const [openWorkImages, setOpenWorkImages] = useState(null);
    const showsOpenWork = !!openRound && roundActionOf(openRound)?.kind === 'submit';
    useEffect(() => {
        if (!showsOpenWork) return () => {};
        let active = true;
        captureWorkImages({
            vm,
            scratchBlocks,
            rubyModified,
            thumbnail: classroomState.submissionThumbnail,
        }).then((images) => {
            if (active) setOpenWorkImages(images);
        });
        return () => {
            active = false;
            setOpenWorkImages(null);
        };
    }, [showsOpenWork, classroomState.sessionToken]); // The work does not change while this screen is on

    // What the server says about the open assignment (EPIC #5514). A submission whose answer did not arrive is
    // known here: from now on it is a submission like the others, and its error no longer applies.
    useEffect(() => {
        if (!openSubmission) return;
        const { submittedAt } = openSubmission;
        const { classroomId } = classroomState;
        if (openRound.status !== classroomState.submissionStatus || submittedAt !== classroomState.lastSubmittedAt) {
            dispatch(setSubmissionStatus(openRound.status, submittedAt));
        }
        if (!isPendingSubmission(studentPendingSubmission, classroomId, openSubmission)) return;
        const { mark, touched } = studentPendingSubmission;
        // Changed since in a way only Redux knows: keep it as it is.
        if (touched) return;
        dispatch(setSubmittedWorkMark(mark));
        dispatch(setStudentWork({ mark, classroomId, submittedAt }));
        clearError();
    }, [openSubmission?.submittedAt, openRound?.status]);

    const handleReflectionSubmit = useCallback(
        () =>
            submit.submitHere({
                onDone: (submission) =>
                    noteSubmitted(classroomState.classroomId, {
                        screenshotUrls: [],
                        screenshotLabels: [],
                        ...openWorkImages,
                        ...submission,
                    }),
                // It may have arrived although the answer did not.
                onFailed: refreshReflection,
            }),
        [submit, noteSubmitted, classroomState.classroomId, openWorkImages, refreshReflection],
    );

    // ［この課題に取り組む］ and ［作品を開いて直す］
    const { handleLoadSubmission } = studentAssignment;
    const handleReflectionWork = useCallback(
        (slide) => {
            const { classroomId, name, status } = slide;
            const isFix = slide.action.kind === 'fix';
            clearError();
            if (classroomId === classroomState.classroomId) {
                dispatch(setReflectionReturn(classroomId));
                handleLoadSubmission('current');
                return;
            }
            handleSelectClassAssignment({ classroomId, name, status, reflection: isFix ? 'fix' : 'start' });
        },
        [clearError, classroomState.classroomId, dispatch, handleLoadSubmission, handleSelectClassAssignment],
    );
    const { handleCancelReplace } = studentAssignment;
    const handleCancelReplaceHere = useCallback(() => {
        if (reflectionRef.current.isOpen) dispatch(setReflectionReturn(null));
        handleCancelReplace();
    }, [dispatch, handleCancelReplace]);
    const handleSelectReflection = useCallback(
        (classroomId) => {
            clearError();
            if (studentAssignment.replaceQuestion) handleCancelReplaceHere();
            selectReflection(classroomId);
        },
        [clearError, studentAssignment.replaceQuestion, handleCancelReplaceHere, selectReflection],
    );

    // What was read before this screen was opened by itself (#4531): the first check uses it instead
    // of asking again, so the main button can be pressed at once. Used once (↻ asks the server).
    const precheckRef = useRef(classroomState.welcomeBackPrecheck || null);
    useEffect(() => {
        if (precheckRef.current) dispatch(clearWelcomeBackPrecheck());
    }, []); // Run once on mount

    const refreshStudentStatus = useCallback(async () => {
        const token = classroomState.sessionToken;
        if (!token) return;
        const precheck = precheckRef.current?.sessionToken === token ? precheckRef.current : null;
        precheckRef.current = null;
        setIsLoading(true);
        setStatusChecking(true);
        setSessionVerified(false);
        let verified = false;
        try {
            const result = precheck ? precheck.session : await classroomAPI.verifySession(token);
            if (token !== sessionTokenRef.current) return;
            verified = true;
            urlRejoinCodeRef.current = null;
            if (checkErrorShownRef.current) clearError();
            setSessionVerified(true);
            // A session moved by the list, the stream or a URL holds no join code; the check
            // answers the assignment's current one, which 「出席番号がちがう」 needs (#3871).
            // Put in before the settings below: the session is set whole from the state as of the
            // last render, so after them it would set their old values back (Rubytee).
            const verifiedJoinCode = verifiedJoinCodeFrom(result);
            const current = classroomStateRef.current;
            if (verifiedJoinCode && verifiedJoinCode !== current.joinCode) {
                dispatch(setClassroomSession({ ...current, joinCode: verifiedJoinCode }));
            }
            // The teacher may turn the class's generative AI on or off after the student joined.
            dispatch(setStudentGenai(result.genai));
            // The teacher may turn Rubytee on or off after the student joined (#1278).
            dispatch(setRubyteeEnabled(!!(result.rubytee && result.rubytee.enabled === true)));
            dispatch(setPlayShareEnabled(result.playShare?.enabled));
            // Also clears a stale status when the server has none (#1795).
            const submission = submissionFromVerify(result);
            if (submission) {
                dispatch(setSubmissionStatus(submission.status, submission.submittedAt));
                setStudentTeacherComment({ token, text: submission.teacherComment });
            }
            studentAssignment.setHasAssignment(!!result.hasAssignment);
            // Stay busy until the submissions and the assignment (its starter) answer too
            // (#1825 review M1): the main button may turn into 「この課題で出した作品から続ける」
            // or 「スターターから始める」, so 「つづける」 must not be pressable before we know.
            // Both are best-effort: a failure goes on as before (no submission, no starter).
            // The class stream (#3810) is read meanwhile too: its card may replace 「つづける」.
            await Promise.all([
                studentAssignment.refreshContinueOptions(precheck?.continuable),
                studentAssignment.refreshLesson(precheck?.assignment),
                classroomState.groupId
                    ? refreshClassStream(token, classroomState.classroomId, precheck?.classAssignments)
                    : Promise.resolve(),
            ]);
        } catch (err) {
            if (token !== sessionTokenRef.current) return;
            if (verified || !isSessionDeadError(err)) {
                // The check could not tell that the session is gone (#3907): the request did not
                // reach the server or was aborted by a reload, the server failed, or a later step
                // of this screen threw after the session was confirmed. Keep the session (the seat
                // stays taken on the server, so clearing it would make the student wait for the own seat).
                log.warn('[classroom] session check failed; the session is kept', err);
                urlRejoinCodeRef.current = null;
                if (!verified) {
                    showError(translateStudentError(intl, err));
                    // A flag, not state built on the read before the await: no race (false positive).
                    // eslint-disable-next-line require-atomic-updates
                    checkErrorShownRef.current = true;
                }
                return;
            }
            logSessionCleared('the session check answered', err);
            const kick = extractKickReason(err);
            const rejoinCode = urlRejoinCodeRef.current;
            urlRejoinCodeRef.current = null;
            if (!kick && rejoinCode) {
                dispatch(clearClassroomSession());
                track(GA.SESSION_END, { reason: 'expired' });
                // A failed lookup would leave the welcome back screen without a session (#1797).
                if (!(await handleJoinWithCode(rejoinCode))) setPhase('student-join');
            } else {
                // Awaited so that the `finally` below does not end the loading while the
                // lookup is still running (the welcome back screen would flash as ready).
                await endDeadSession(err);
            }
        } finally {
            if (verified && token === sessionTokenRef.current) {
                // The session was confirmed: count the check (welcome_view, GA #1831) and send the
                // progress even when a later step threw (#4145), as only the session decides them.
                setStatusCheckedSeq((n) => n + 1);
                // The lesson progress row is built from the device's lesson records
                // (#1599); take in what another tab wrote. Opening this screen is also
                // a moment to send the progress to the class (#1600): catches up what
                // failed to send earlier. Asked after the lesson is re-read so a changed
                // lesson is sent as it is now.
                dispatch(reloadProgress());
                dispatch(requestProgressSend());
            }
            setIsLoading(false);
            setStatusChecking(false);
        }
    }, [
        classroomState.sessionToken,
        dispatch,
        endDeadSession,
        intl,
        showError,
        clearError,
        handleJoinWithCode,
        studentAssignment,
        track,
        classroomState.classroomId,
        classroomState.groupId,
        refreshClassStream,
    ]);

    useEffect(() => {
        if (phase === 'student-status' && classroomState.sessionToken) {
            refreshStudentStatus();
        }
    }, [phase]); // Only on phase change

    // The answer seen by the watcher while the modal was closed (#3580): act on it once the modal
    // opens, after the status check of the welcome back screen. That check reads the submissions to
    // continue from with the current session; moving in the middle of it could let the old
    // assignment's answer land on the start screen of the assignment moved to.
    useEffect(() => {
        if (!switchKickPending || !switchKickPending.answer || !classroomState.sessionToken || statusChecking) return;
        if (submit.isSubmitting) return;
        applySwitchKickAnswerRef.current(switchKickPending, switchKickPending.answer);
    }, [switchKickPending, classroomState.sessionToken, statusChecking, submit.isSubmitting]);

    // 「課題を提出する」 on the lesson screens (#1599): go straight to the submit
    // confirmation once the status view (the joined student's start) is up.
    useEffect(() => {
        if (!classroomState.studentSubmitRequested) return;
        dispatch(clearStudentSubmitRequest());
        if (phase === 'student-status' && classroomState.sessionToken) {
            track(GA.SUBMIT_OPEN, {
                from: classroomState.studentSubmitFrom || undefined, // eslint-disable-line no-undefined
                state: submitOpenState(classroomState.submissionStatus),
            });
            submit.handleStartSubmit();
        }
    }, [
        classroomState.studentSubmitRequested,
        classroomState.studentSubmitFrom,
        classroomState.submissionStatus,
        classroomState.sessionToken,
        phase,
        dispatch,
        submit,
        track,
    ]);

    // 「提出してから移る」(EPIC #2704): open the submit confirmation, and move once it is done.
    // Cancelling the submission goes back to where the move was asked (#3848), which drops the move.
    startSubmitRef.current = submit.handleStartSubmit;

    // クラスのストリーム（#3810）: どの課題の参加コードで入っても、いちばん上に今日の課題。
    // 同じ日の課題が 2 つ以上あるときは、先生の「今日の課題」と同じく標準課題の第何時で決める（#3920）。
    // 第何時は目録（index.json）で引く。標準課題の課題が無ければ読まない。読めないあいだは名前順。
    const classAssignmentItems =
        (classAssignments && Array.isArray(classAssignments.assignments) && classAssignments.assignments) || [];
    const standardIndex = useStandardIndex(classAssignmentItems.some((a) => a && a.standardSource));
    const classStream = useMemo(() => {
        if (!classAssignments || !classroomState.groupId) return null;
        const now = Date.now();
        return classStreamOf(classAssignments, {
            currentClassroomId: classroomState.classroomId,
            // A move sets joinedAt to now: an assignment worked on before the move is not new.
            joinedToday: isJoinedOn(classroomState.joinedAt, now) && !classroomState.startedBefore,
            now,
            numberOf: standardTimeNumbers(classAssignmentItems, standardIndex),
        });
    }, [
        classAssignments,
        standardIndex,
        classroomState.groupId,
        classroomState.classroomId,
        classroomState.joinedAt,
        classroomState.startedBefore,
    ]);
    // 「前回の作品を出す」「この作品を出す」（#3864）: 前回の課題を開く。いま開いているのが前回の課題（か、いまの課題）なら、
    // その場で提出を始める。出したら、提出できましたの主ボタンを「今日の課題にもどる」にする（今日の課題が別の課題のとき）。
    // 提出の確認で［やめる］を押したら、モーダルを閉じずに、開く前のストリームの画面へ戻す（#3870。#3848 にそろえる）。
    const [backToToday, setBackToToday] = useState(null);
    const handleSubmitPrevious = useCallback(
        (previous) => {
            if (!previous) return;
            if (previous.isCurrent) {
                setBackToToday(classStream && !classStream.today.isCurrent ? classStream.today.assignment : null);
                if (startSubmitRef.current) startSubmitRef.current({ cancelTo: phase });
                return;
            }
            handleSelectClassAssignment(previous.assignment);
        },
        [classStream, handleSelectClassAssignment, phase],
    );

    // --- What the submit confirmation shows (#6019) ---

    const { submissionStatus, lastSubmittedAt } = classroomState;
    const submitState = {
        vm,
        rubyModified,
        base: studentWorkBase,
        origin: studentWorkOrigin,
        pending: studentPendingSubmission,
        classroomId: classroomState.classroomId,
        submission: isResubmit(submissionStatus) ? { submittedAt: lastSubmittedAt } : null,
    };
    const submitScreenRef = useRef({ view: 'submit', today: null });
    // Kept as it is while the work is sent, comes along to today's assignment, or is replaced by the one
    // submitted before: the state changes on the way.
    const submitScreenFixed =
        submit.isSubmitting || movingToSubmit || (isLoading && submitScreenRef.current.view === 'empty');
    const confirmingSubmit = phase === 'student-submit-confirm' && !statusChecking;
    const submitToday =
        confirmingSubmit && !submitScreenFixed && classroomState.groupId
            ? laterTodayOf(classAssignments, {
                  currentClassroomId: classroomState.classroomId,
                  now: Date.now(),
                  numberOf: standardTimeNumbers(classAssignmentItems, standardIndex),
              })
            : null;
    const submitTodayId =
        submitToday && submitViewOf({ ...submitState, hasOtherToday: true }) === 'today'
            ? submitToday.classroomId
            : null;
    // The student's submissions in the class ({classroomId, items}; items is null when they could not be read).
    // Only these say whether today's assignment takes a work and have the image of the work that will be replaced.
    const [classSubmissions, setClassSubmissions] = useState(null);
    const readsClassSubmissions =
        confirmingSubmit &&
        !submitScreenFixed &&
        submitViewOf({ ...submitState, hasOtherToday: false }) === 'replace';
    useEffect(() => {
        if (!readsClassSubmissions) return () => {};
        let active = true;
        const { classroomId, sessionToken } = classroomState;
        classroomAPI
            .listMyClassSubmissions(sessionToken, classroomId)
            .then((data) => data.assignments)
            .catch((err) => {
                log.warn('[classroom] the submissions of the class could not be read', err);
                return null;
            })
            .then((items) => {
                if (active) setClassSubmissions({ classroomId, items });
            });
        return () => {
            active = false;
        };
    }, [readsClassSubmissions, classroomState.sessionToken, classroomState.classroomId]);
    useEffect(() => {
        if (phase !== 'student-submit-confirm') setClassSubmissions(null);
    }, [phase]);
    const classSubmissionsRead = !!classSubmissions && classSubmissions.classroomId === classroomState.classroomId;
    const roundOf = (id) =>
        (classSubmissionsRead && classSubmissions.items?.find((a) => a.classroomId === id)) || null;
    if (confirmingSubmit && !submitScreenFixed) {
        const round = submitTodayId && roundOf(submitTodayId);
        // A lesson may have to be cleared first; once submitted, it can be submitted again.
        const takes = !!round && round.submitWork !== false && (!round.hasLesson || !!round.submission);
        submitScreenRef.current = {
            view:
                submitTodayId && !classSubmissionsRead
                    ? 'checking'
                    : submitViewOf({ ...submitState, hasOtherToday: takes }),
            today: submitToday,
        };
    }
    // undefined while it is read, null when there is none.
    const submitPreviousThumbnailUrl = classSubmissionsRead
        ? roundOf(classroomState.classroomId)?.submission?.thumbnailUrl || null
        : undefined; // eslint-disable-line no-undefined
    const handleSubmitToToday = useCallback(() => switchToSubmit(submitScreenRef.current.today), [switchToSubmit]);
    // The work to go on from, in the same order as the way to start: submitted here, then the time before.
    const submitted = studentAssignment.continueOptions;
    const submittedKind = submitted?.previous ? 'previous' : null;
    const submitOpenKind = submitted?.current || submitState.submission ? 'current' : submittedKind;

    // 提出の確認・提出できましたを離れたら（やめた・ほかの画面へ）、もどる先を忘れる。
    useEffect(() => {
        if (phase !== 'student-submit-confirm' && phase !== 'student-submit-done') setBackToToday(null);
    }, [phase]);
    const handleBackToToday = useCallback(
        (assignment) => {
            setBackToToday(null);
            handleSelectClassAssignment(assignment);
        },
        [handleSelectClassAssignment],
    );
    useEffect(() => {
        if (!switchAfterSubmitRef.current) return;
        if (phase === 'student-submit-done') {
            const to = switchAfterSubmitRef.current;
            switchAfterSubmitRef.current = null;
            switchTo(to, { confirmed: true });
        } else if (phase !== 'student-submit-confirm') {
            switchAfterSubmitRef.current = null;
        }
    }, [phase, switchTo]);

    // --- Leave classroom ---

    // The seat was given up here: 「クラスから出る」, 「出席番号がちがう」 or another class's URL. The next student
    // on a shared PC must not find this one's work in another tab (EPIC #5514).
    const endLeftSession = useCallback(() => {
        // Nor be offered the work left in the editor as their own on the look back screen.
        dispatch(setStudentWork({ mark: workMarkOf(vm) }));
        dispatch(clearClassroomSession());
        announceClassLeft();
    }, [dispatch, vm]);

    const handleLeaveClassroom = useCallback(async () => {
        if (classroomState.sessionToken && classroomState.classroomId) {
            try {
                await classroomAPI.leaveClassroom(classroomState.sessionToken, classroomState.classroomId);
            } catch {
                // Proceed even if server call fails
            }
        }
        endLeftSession();
        setPhase('student-join');
    }, [classroomState.sessionToken, classroomState.classroomId, endLeftSession]);

    // 「出席番号がちがう」 on the welcome back screen (#1794): a shared PC may
    // still hold the previous student's join. Go to the same assignment's
    // seat selection (no join code to type again) and free this seat. The
    // freed seat was not this student's, so it is not offered as the
    // previous seat (#1796).
    // Order matters: look the class up first and only then leave. If the
    // lookup or the leave fails, the session stays and the student sees an
    // error on the welcome back screen and can try again (never a screen
    // with the session gone). Busy for the whole flow: the other links, the
    // main button and closing the modal wait.
    const handleWrongSeat = useCallback(() => {
        const { seatNumber, sessionToken, classroomId } = classroomState;
        if (switchingSeatRef.current) return Promise.resolve();
        if (!classroomState.joinCode && !sessionToken) return Promise.resolve();
        const switchSeat = async () => {
            // A session moved to another assignment (the list, the stream or a URL) holds no join
            // code: ask the server for the current assignment's (#3871). Without one, say why
            // and what to do instead of doing nothing.
            let joinCode = classroomState.joinCode;
            if (!joinCode) {
                try {
                    joinCode = verifiedJoinCodeFrom(await classroomAPI.verifySession(sessionToken));
                } catch (err) {
                    // A dead session (401 / 410) cannot switch seats: go on to join again, as the
                    // welcome back check does, instead of leaving the student stuck (#3919).
                    if (isSessionDeadError(err)) {
                        if (sessionToken === sessionTokenRef.current) {
                            logSessionCleared('the check of 「出席番号がちがう」 answered', err);
                            await endDeadSession(err, { wrongSeat: true });
                        }
                        return;
                    }
                    // Any other failure keeps the session: not「the session is no longer valid」, but
                    // the sentence of the failure itself, as leaving says it (#4367).
                    showError(translateStudentError(intl, err), switchSeatTitle());
                    return;
                }
                if (!joinCode) {
                    showError(switchSeatNoJoinCodeError(intl), switchSeatTitle());
                    return;
                }
            }
            let data;
            try {
                data = await classroomAPI.lookupClassroom(joinCode);
            } catch (err) {
                showError(studentLookupError(intl, err), switchSeatTitle());
                return;
            }
            if (sessionToken && classroomId) {
                try {
                    await classroomAPI.leaveClassroom(sessionToken, classroomId);
                } catch (err) {
                    // A dead session (401 / 410) holds no seat to free any more: go on to the seat
                    // selection as it is looked up, instead of leaving the student stuck (#3919).
                    if (!isSessionDeadError(err)) {
                        showError(translateStudentError(intl, err), switchSeatTitle());
                        return;
                    }
                    // The same session_end as when the check for the join code answers 401 / 410 (#4146).
                    track(GA.SESSION_END, { reason: extractKickReason(err) ? 'kicked' : 'expired' });
                }
            }
            endLeftSession();
            showSeatSelection(joinCode, data, { forgetSeat: seatNumber });
        };
        switchingSeatRef.current = true;
        setSwitchingSeat(true);
        clearError();
        return switchSeat().finally(() => {
            switchingSeatRef.current = false;
            setSwitchingSeat(false);
        });
    }, [
        classroomState,
        clearError,
        showError,
        intl,
        switchSeatTitle,
        endLeftSession,
        showSeatSelection,
        endDeadSession,
        track,
    ]);

    // The latest callbacks for the URL flow below: it is started once on mount and goes on after
    // the lookup answers, when the mount render's callbacks (and the state they read) are old.
    const urlFlowRef = useRef(null);
    urlFlowRef.current = { handleSelectClassAssignment, loadClassAssignments };

    // A `?classcode=` URL of another assignment than the joined code, opened while holding a
    // session (#3603, #3607). Look the URL's assignment up first:
    // - the assignment the student is in now (a session that moved has no join code): go back to
    //   the welcome back screen;
    // - another assignment of the same class: move with the same seat, as the list does (the
    //   confirmation for the open work, 409 and 400 are shown on the list); when the held session
    //   is dead (401 / 410), pick a seat on the URL's assignment instead (urlSwitchFallbackRef);
    // - the lookup did not reach the server or the server could not answer (#3936): stay, back to
    //   the welcome back screen with the error;
    // - otherwise: leave the seat and pick one on the URL's assignment.
    const joinFromUrlWithSession = async (action) => {
        const { code, leaveSessionToken, leaveClassroomId } = action;
        clearError();
        setIsLoading(true);
        let data = null;
        let lookupError = null;
        try {
            data = await classroomAPI.lookupClassroom(code);
        } catch (err) {
            // The server said the code leads to no assignment: go on as a switch to another class
            // did (leave, then the error). Other failures keep the session (below).
            lookupError = err;
        } finally {
            setIsLoading(false);
        }
        if (leaveSessionToken !== sessionTokenRef.current) return;
        if (lookupError && !isJoinCodeRejectedError(lookupError)) {
            // The server was not reached, or could not answer (5xx, 429 out of retries, and a 401 /
            // 410, as the lookup needs no session, #4631): that says nothing about the URL's code,
            // and the leave would not reach the server either, so the seat would stay taken (#3936).
            // Stay in the class the student is in: back to its welcome back screen with the error.
            // The URL's code is dropped, not kept as the session's join code (it is not the
            // assignment the student is in).
            // Says that the student stays in the assignment they are in (#4145).
            setPhase('student-status');
            showError(
                urlJoinKeptError(intl, studentLookupError(intl, lookupError), classroomState.assignmentName || null),
                joinErrorTitle(),
            );
            return;
        }
        const next = decideUrlLookupAction(classroomState, data);
        if (next.type === 'return') {
            // Keep the code so the next open of the same URL needs no lookup.
            dispatch(setClassroomSession({ ...classroomState, joinCode: code }));
            urlRejoinCodeRef.current = code;
            setPhase('student-status');
            return;
        }
        if (next.type === 'switch') {
            // The list is where the move asks and reports (confirmation, 409, 400);
            // 「もどる」 goes to the welcome back screen of the assignment the student is in.
            // The list is read first: read together, its end would end the loading while the
            // move is still on, and the rows could be pressed meanwhile.
            setClassAssignmentsBackPhase('student-status');
            setPhase('student-class-assignments');
            await urlFlowRef.current.loadClassAssignments();
            if (leaveSessionToken !== sessionTokenRef.current) return;
            urlSwitchFallbackRef.current = { toClassroomId: next.to.classroomId, code, data };
            urlFlowRef.current.handleSelectClassAssignment(next.to);
            return;
        }
        classroomAPI.leaveClassroom(leaveSessionToken, leaveClassroomId).catch(() => {
            // Ignore — the new join takes precedence either way.
        });
        endLeftSession();
        if (lookupError) {
            showError(studentLookupError(intl, lookupError), joinErrorTitle());
        } else {
            showSeatSelection(code, data);
        }
    };

    // A lookup on mount, picking again the seat kept for the remount (#4144). A failed one leaves
    // the join screen, so the seat selection kept before is forgotten: otherwise a later remount
    // would bring back the seat selection of a class the student has not been on since.
    const lookUpOnMount = (joinCode, lookUp = handleJoinWithCode) =>
        lookUp(joinCode, restoreOptionsFor(joinCode))
            .then((shown) => {
                if (!shown) dispatch(setStudentSeatDraft(null));
            })
            // Whatever the lookup ends with, the loading shape never stays in place of the join screen.
            .finally(() => setRestoringSeatSelection(false));

    // --- Auto-join: classcode URL parameter / teacher's selected assignment ---
    useEffect(() => {
        const classcodeParams = getUrlParams();
        const autoJoin = resolveAutoJoinCode({
            urlClasscode: classcodeParams.classcode,
            teacherJoinCode: classroomState.teacherSelection && classroomState.teacherSelection.joinCode,
            session: classroomState,
        });
        if (!autoJoin) {
            // A kick request is still pending (the student closed the modal
            // while waiting): go straight back to that class's seat screen.
            const pending = loadPendingKickRequest();
            if (pending && pending.joinCode && !classroomState.sessionToken) {
                // Waiting for the seat: a lookup that fails is asked again (#5374).
                lookUpOnMount(pending.joinCode, resumeWaiting);
                return;
            }
            // Made again (PC <-> mobile) while on the seat selection (#4144): look the class up
            // again and pick the seat picked before. A failed lookup leaves the join screen.
            const seatDraft = remountSeatDraftRef.current;
            if (seatDraft && seatDraft.joinCode && !classroomState.sessionToken) {
                lookUpOnMount(seatDraft.joinCode);
            }
            return;
        }

        const code = autoJoin.code;
        if (autoJoin.source === 'teacher') {
            // The teacher selected this assignment in class management: open
            // on its seat selection (#1199). Leaving another class already
            // happened when the teacher selected it.
            lookUpOnMount(code);
            return;
        }

        const url = new URL(window.location.href);
        url.searchParams.delete('classcode');
        window.history.replaceState({}, '', url.toString());
        clearClasscode();

        const action = decideClasscodeAction(classroomState, code);
        if (action.type === 'same_class') {
            urlRejoinCodeRef.current = code;
            setPhase('student-status');
            return;
        }
        if (action.type === 'maybe_same_class' || action.type === 'switch_class') {
            // Another assignment than the joined code, or a session that moved and holds no join
            // code (#3603): look the URL's code up first. The one the student is in now goes back
            // to the welcome back screen; another assignment of the same class is moved to with
            // the same seat (#3607); only another class leaves the seat. Leaving is best effort
            // and not awaited, so a slow or 401 answer for the old session never blocks the join.
            joinFromUrlWithSession(action);
            return;
        }
        // 'fresh_join' falls through to a join lookup.
        handleJoinWithCode(code);
    }, []); // Run once on mount

    // ×, the overlay or Escape (#1831): where the student left the modal. Choosing a start or
    // 「つづける」 also closes it but goes on to make the work, so those are not counted here.
    const handleDismiss = useCallback(() => {
        if (submittingRef.current || switchingSeatRef.current) return;
        const step = modalCloseStep({
            phase,
            submissionStatus: classroomState.submissionStatus ?? null,
            assignmentReopened,
            lesson:
                studentLesson && lessonStatus
                    ? { submitWork: !!studentLesson.submitWork, cleared: !!lessonStatus.cleared }
                    : null,
        });
        if (step) track(GA.MODAL_CLOSE, { step });
        handleClose();
    }, [phase, classroomState.submissionStatus, assignmentReopened, studentLesson, lessonStatus, track, handleClose]);

    // After a reload the project is the new one again: offer this assignment's
    // submission as the main button of the welcome back screen (#1825). Blocks
    // are read at render time; adding one also marks the project changed.
    const welcomeBackInput = {
        sessionVerified: sessionVerified && !!classroomState.sessionToken,
        lesson: !!studentLesson,
        projectChanged,
        projectFromOutside: classroomState.projectFromOutside,
        hasBlocks: projectHasBlocks(vm?.runtime?.targets),
        current: studentAssignment.continueOptions?.current,
    };
    const offerCurrentSubmission =
        phase === 'student-status' &&
        shouldOfferCurrentSubmission({
            ...welcomeBackInput,
            loadedSubmission: classroomState.studentLoadedSubmission,
        });
    // Not submitted yet: the starter is the main button instead (shouldOfferStarter).
    const offerStarter =
        phase === 'student-status' &&
        !offerCurrentSubmission &&
        shouldOfferStarter({
            ...welcomeBackInput,
            submissionStatus: classroomState.submissionStatus,
            hasStarter: studentAssignment.hasStarter,
        });

    return (
        <ClassroomModalComponent
            assignment={studentAssignment.assignment}
            assignmentReopened={assignmentReopened}
            assignmentPageIndex={studentAssignment.assignmentPageIndex}
            classAssignments={classAssignments}
            classAssignmentsNotice={classAssignmentsNotice}
            classroomState={classroomState}
            switchConfirm={switchConfirm}
            switchKickPending={switchKickPending}
            onStopSwitchWaiting={handleStopSwitchWaiting}
            classStream={directStart ? null : classStream}
            onBackFromClassAssignments={handleBackFromClassAssignments}
            onCancelSwitch={handleCancelSwitch}
            onOpenClassAssignments={handleOpenClassAssignments}
            reflection={
                reflection && {
                    ...reflection,
                    slides: reflection.slides.map((slide) => ({ ...slide, action: roundActionOf(slide) })),
                    openWorkImages: showsOpenWork ? openWorkImages : null,
                }
            }
            movingFromReflection={movingFromReflection}
            onReflectionSubmit={handleReflectionSubmit}
            onReflectionWork={handleReflectionWork}
            onCloseReflection={handleCloseReflection}
            onOpenReflection={handleOpenReflection}
            onRetryReflection={handleRetryReflection}
            onSelectReflection={handleSelectReflection}
            onSelectClassAssignment={handleSelectClassAssignment}
            onSubmitPrevious={handleSubmitPrevious}
            backToToday={backToToday}
            onBackToToday={handleBackToToday}
            onSubmitThenSwitch={handleSubmitThenSwitch}
            onSwitchWithoutSubmit={handleSwitchWithoutSubmit}
            continueOptions={studentAssignment.continueOptions}
            error={error}
            hasAssignment={studentAssignment.hasAssignment}
            hasStarter={studentAssignment.hasStarter}
            lessonStatus={lessonStatus}
            offerCurrentSubmission={offerCurrentSubmission}
            offerStarter={offerStarter}
            studentLesson={studentLesson}
            onStartLesson={handleStartLesson}
            startMethod={studentAssignment.startMethod}
            onLoadSubmission={studentAssignment.handleLoadSubmission}
            onAssignmentNextPage={studentAssignment.handleAssignmentNextPage}
            onAssignmentPrevPage={studentAssignment.handleAssignmentPrevPage}
            onOpenAssignment={handleReopenAssignment}
            onChooseStarter={studentAssignment.handleChooseStarter}
            replaceQuestion={studentAssignment.replaceQuestion}
            onCancelReplace={handleCancelReplaceHere}
            onConfirmReplace={studentAssignment.handleConfirmReplace}
            errorActionHandler={errorActionHandler}
            errorActionLabel={errorActionLabel}
            errorTitle={errorTitle}
            isLoading={isLoading || switchingSeat}
            joinCodeDraft={joinCodeDraft}
            joinCodeHistory={joinCodeHistory}
            joinedInfo={joinedInfo}
            kickedNotice={kickedNotice}
            kickRequestPending={
                kickRequestPending && kickRequestPending.joinCode === pendingJoinCode ? kickRequestPending : null
            }
            kickRequestRejectedNotice={kickRequestRejectedNotice}
            phase={phase}
            restoringSeatSelection={restoringSeatSelection}
            previousSeat={previousSeat}
            seatCount={seatCount}
            seatLostNotice={seatLostNotice}
            selectedSeat={selectedSeat}
            submitProgress={submit.submitProgress}
            submitView={submitScreenRef.current.view}
            submitToday={submitScreenRef.current.today}
            submitBusy={movingToSubmit || isLoading}
            submitOpenKind={submitOpenKind}
            submitPreviousThumbnailUrl={submitPreviousThumbnailUrl}
            onSubmitToToday={handleSubmitToToday}
            onOpenSubmitted={studentAssignment.handleLoadSubmission}
            onMakeWork={submit.handleMakeWork}
            isSubmitting={submit.isSubmitting}
            submitStatusChecking={statusChecking}
            statusCheckedSeq={statusCheckedSeq}
            teacherComment={
                studentTeacherComment?.token === classroomState.sessionToken ? studentTeacherComment.text : null
            }
            thumbnailDataUrl={submit.thumbnailDataUrl}
            workName={workNameFieldValue}
            onChangeWorkName={handleChangeWorkName}
            onLeaveWorkName={handleLeaveWorkName}
            onStopWaiting={handleStopWaiting}
            onCancelSubmit={submit.handleCancelSubmit}
            onClose={handleClose}
            onDismiss={handleDismiss}
            onTrack={track}
            onConfirmJoin={handleConfirmJoin}
            onConfirmSubmit={submit.handleConfirmSubmit}
            onDismissKickRequestRejectedNotice={handleDismissKickRequestRejectedNotice}
            onDismissKickedNotice={handleDismissKickedNotice}
            onJoinCodeDraftChange={handleJoinCodeDraftChange}
            onJoinWithCode={handleJoinFromForm}
            onLeaveClassroom={handleLeaveClassroom}
            onRefreshStudentStatus={refreshStudentStatus}
            onSelectSeat={handleSelectSeat}
            onSelectTeacher={handleSelectTeacher}
            onWrongSeat={handleWrongSeat}
        />
    );
};

ClassroomModal.propTypes = {
    targetCodeToBlocks: PropTypes.func,
};

// Gives the submit flow the same Ruby -> blocks conversion as saving (#1449).
export default RubyToBlocksConverterHOC(ClassroomModal);
