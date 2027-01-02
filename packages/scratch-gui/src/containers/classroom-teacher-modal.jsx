import PropTypes from 'prop-types';
import React, { useCallback, useRef, useState, useEffect } from 'react';
import { useIntl } from 'react-intl';
import { useDispatch, useSelector } from 'react-redux';
import modalStyles from '../components/classroom-teacher-modal/classroom-teacher-modal.css';
import ClassroomTeacherModalComponent from '../components/classroom-teacher-modal/classroom-teacher-modal.jsx';
import TeacherImportantBand from '../components/classroom-teacher-modal/teacher-important-band.jsx';
import classroomAPI from '../lib/classroom-api.js';
import { teacherEmailFromToken } from '../lib/classroom-class-label.js';
import {
    clearTeacherSession,
    resolveTeacherNavigation,
    saveTeacherLastSelection,
    saveTeacherLogin,
} from '../lib/classroom-teacher-session.js';
import {
    decideSessionResume,
    memberCommentDraftKey,
    memberDraftsForClassroom,
    memberReturnDraftsForClassroom,
    nextMemberDraft,
    unsavedMemberCommentDrafts,
} from '../lib/classroom-teacher-work.js';
import { useForgetIfMovedWhileHidden } from '../lib/kept-state.js';
import { lacksVerifiedMicrosoftEmail } from '../lib/microsoft-verified-email.js';
import { getUrlParams } from '../lib/url-params.js';
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts.js';
import {
    closeTeacherModal,
    clearClassroomSession,
    setTeacherSelection,
    clearTeacherPlaySource,
    clearTeacherSelection,
    setPlayShare,
    setTeacherLoggedIn,
    setTeacherPlayShareEnabled,
    setTeacherLastSelection,
    clearTeacherNavigation,
    setTeacherHasUnsavedWork,
    setTeacherClassWorkRunning,
    teacherLoggedOut,
} from '../reducers/classroom.js';
import Alerts from './alerts.jsx';
import { decideTeacherSelectionSync } from './classroom-classcode-utils.js';
import useBeforeUnloadWhile from './use-before-unload-while.js';
import useClassWork from './use-class-work.js';
import { getCachedTeacherAuthProvider } from './use-teacher-auth.js';
import useTeacherClassroom, { getCachedTeacherIdToken, setCachedTeacherIdToken } from './use-teacher-classroom.js';

const TEACHER_MODE = 'teacher';

/**
 * The teacher's class management (full-screen modal).
 *
 * Mounted by ClassroomTeacherModalHost. When the teacher opens a work in the
 * editor, the modal closes but this container stays mounted with `visible`
 * false (#1990), so the class, assignment, tab, seat and the grading drafts are
 * all there when the teacher comes back (the bar above the editor, the menu).
 * @param {object} props - component props
 * @param {boolean} [props.visible] - the modal is shown
 * @returns {React.ReactElement|null} the modal, or null while hidden
 */
const ClassroomTeacherModal = ({ visible = true }) => {
    const dispatch = useDispatch();
    const intl = useIntl();
    const classroomState = useSelector((state) => state.scratchGui.classroom);
    const vm = useSelector((state) => state.scratchGui.vm);
    const projectChanged = useSelector((state) => state.scratchGui.projectChanged);
    // The editor's own locale. With ja-Hira this screen is shown in ja (ClassroomTeacherIntl, #3750),
    // but what students read (the lesson description) stays in hiragana.
    const editorLocale = useSelector((state) => state.locales && state.locales.locale);
    // Every language: the default title of an old submission is in the student's language (#5722).
    const messagesByLocale = useSelector((state) => state.locales && state.locales.messagesByLocale);

    // Auto-login with dev bypass token from URL (e.g. ?devlogin=<secret>)
    const urlParams = getUrlParams();
    if (urlParams.devlogin && !getCachedTeacherIdToken()) {
        setCachedTeacherIdToken(urlParams.devlogin);
    }

    // Determine initial phase from cached idToken. v2: land on the class
    // list (GC-style) instead of the assignment dashboard.
    const getInitialPhase = () => (getCachedTeacherIdToken() ? 'teacher-class-list' : 'teacher-login');

    // UI state
    const [phase, setPhase] = useState(getInitialPhase);
    const [error, setError] = useState(null);
    const [errorTitle, setErrorTitle] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [errorActionLabel, setErrorActionLabel] = useState(null);
    const [errorActionHandler, setErrorActionHandler] = useState(null);

    const showError = useCallback((message, title = null) => {
        setError(message);
        setErrorTitle(title);
        setErrorActionLabel(null);
        setErrorActionHandler(null);
    }, []);

    const clearError = useCallback(() => {
        setError(null);
        setErrorTitle(null);
        setErrorActionLabel(null);
        setErrorActionHandler(null);
    }, []);

    // Ref-based wrapper for showSessionExpiredError to break circular dependency
    const showSessionExpiredErrorRef = useRef(null);
    const stableShowSessionExpiredError = useCallback((...args) => showSessionExpiredErrorRef.current?.(...args), []);

    const teacher = useTeacherClassroom({
        mode: TEACHER_MODE,
        dispatch,
        intl,
        phase,
        setPhase,
        showError,
        clearError,
        showSessionExpiredError: stableShowSessionExpiredError,
        isLoading,
        setIsLoading,
        vm,
        visible,
        projectChanged,
        editorLocale,
    });

    // Making the standard assignments of the class, or archiving it (#5912): the one place that
    // knows it goes on, because the screens unmount when class management is hidden.
    const classWork = useClassWork(teacher.selectedGroup ? teacher.selectedGroup.groupId : null);
    const { isRunning: isClassWorkRunning, forget: forgetClassWork, stop: stopClassWork } = classWork;
    const classWorkRunning = !!classWork.running;
    // The request to leave a seat, shown over every screen, has a way out too.
    useEffect(() => {
        dispatch(setTeacherClassWorkRunning(classWorkRunning));
    }, [dispatch, classWorkRunning]);
    useEffect(() => () => dispatch(setTeacherClassWorkRunning(false)), [dispatch]);

    // A logout on purpose (not an expired login) is marked here first, so the
    // token → none below does not keep the screen to come back to (#1990).
    const explicitLogoutRef = useRef(false);
    // Where the login expired: {phase, email}. The same teacher logging in again
    // comes back there with everything kept (#1990).
    const sessionResumeRef = useRef(null);
    const phaseRef = useRef(phase);
    phaseRef.current = phase;

    // Forget the screen of the teacher whose login expired (another teacher logged in).
    // Read through a ref: `teacher` is a fresh object every render, and the login effect
    // below must not re-run (and dispatch again) on every render.
    const resetForAnotherTeacherRef = useRef(null);
    resetForAnotherTeacherRef.current = () => {
        teacher.forgetTeacher();
        forgetClassWork();
        setMemberDrafts({});
        dispatch(clearTeacherSelection());
        dispatch(clearTeacherPlaySource());
        dispatch(setPlayShare('teacher', null));
    };

    // Go back to login screen (used as error action for session expiry). It keeps the
    // screen and the drafts: the same teacher logging in comes back to them (#1990).
    const handleGoToLogin = useCallback(() => {
        setCachedTeacherIdToken(null);
        teacher.setIdToken(null);
        setPhase('teacher-login');
    }, [teacher]);

    // 「作品をスマホで見せる」 of the opened work follows its class's setting (EPIC #5707). This stays mounted
    // while hidden, so the setting saved after opening the work counts too.
    const playSource = useSelector((state) => state.scratchGui.classroom.teacherPlaySource);
    const playGroupId = playSource && playSource.groupId;
    const playGroup = playGroupId && (teacher.groups || []).find((g) => g.groupId === playGroupId);
    const playShareEnabled = Boolean(playGroup && playGroup.playShare?.enabled === true);
    useEffect(() => {
        // Every opened work starts as not offered, also the next one of the same class
        if (playSource) dispatch(setTeacherPlayShareEnabled(playShareEnabled));
    }, [playSource, playShareEnabled, dispatch]);

    // Sync teacher's selectedClassroom into Redux so the Mesh v2 binding
    // (mesh-v2-classroom-binding.jsx) and the connection modal can react to it.
    useEffect(() => {
        if (teacher.selectedClassroom && teacher.selectedClassroom.joinCode) {
            dispatch(
                setTeacherSelection({
                    classroomId: teacher.selectedClassroom.classroomId,
                    joinCode: teacher.selectedClassroom.joinCode,
                    className: teacher.selectedClassroom.className || teacher.selectedClassroom.name || null,
                    assignmentName: teacher.selectedClassroom.assignmentName || null,
                }),
            );
        }
    }, [dispatch, teacher.selectedClassroom]);

    // The student "クラス" menu follows the selected assignment (#1199): when
    // the teacher joined another class as a student, leave it so the next
    // open of the student modal starts this assignment's seat selection.
    // Keyed on the join code only — refreshing the same assignment must not
    // re-run this. The session is read from a ref for the same reason.
    const studentSessionRef = useRef(classroomState);
    studentSessionRef.current = classroomState;
    const selectedJoinCode = (teacher.selectedClassroom && teacher.selectedClassroom.joinCode) || null;
    useEffect(() => {
        const sync = decideTeacherSelectionSync(studentSessionRef.current, selectedJoinCode);
        if (sync.type === 'none') return;
        if (sync.type === 'leave') {
            // Best effort, like the ?classcode= switch: a failed leave only
            // keeps the old seat until its TTL.
            classroomAPI.leaveClassroom(sync.leaveSessionToken, sync.leaveClassroomId).catch(() => {});
        }
        dispatch(clearClassroomSession());
    }, [dispatch, selectedJoinCode]);

    // --- Teacher menu in the menu bar (#1199) ---

    // Mirror the login into Redux (menu visibility) and remember the provider
    // so the next page load can restore it silently. Only a token → none
    // transition counts as a logout: the modal may mount logged out while the
    // menu is still restoring the login in the background.
    const { idToken: teacherIdToken, authProvider: teacherAuthProvider, setIdToken: setTeacherIdToken } = teacher;
    const prevTeacherIdTokenRef = useRef(teacherIdToken);
    useEffect(() => {
        const prevToken = prevTeacherIdTokenRef.current;
        prevTeacherIdTokenRef.current = teacherIdToken;
        if (teacherIdToken) {
            dispatch(setTeacherLoggedIn(true));
            saveTeacherLogin(teacherAuthProvider);
            // Logged in from the login screen without pressing the notice's 「ログインしなおす」 (#3863):
            // the 「login expired」 notice is answered, so it goes away instead of staying over the screen.
            if (!prevToken) dispatch(closeAlertsWithId('classroomTeacherSessionExpired'));
            // Logged in again after the login expired (#1990).
            const resume = sessionResumeRef.current;
            sessionResumeRef.current = null;
            const decision = decideSessionResume(resume, teacherEmailFromToken(teacherIdToken));
            if (decision === 'resume') setPhase(resume.phase);
            else if (decision === 'reset') resetForAnotherTeacherRef.current();
        } else if (prevToken) {
            dispatch(setTeacherLoggedIn(false));
            clearTeacherSession();
            if (explicitLogoutRef.current) {
                explicitLogoutRef.current = false;
                sessionResumeRef.current = null;
                forgetClassWork();
            } else {
                stopClassWork();
                // The login expired (a 401 the silent re-login could not fix), maybe while
                // hidden behind an opened work. Keep everything; ask to log in again here.
                const was = phaseRef.current;
                if (!sessionResumeRef.current && was !== 'teacher-login') {
                    sessionResumeRef.current = { phase: was, email: teacherEmailFromToken(prevToken) };
                }
                setPhase('teacher-login');
            }
        }
    }, [dispatch, teacherIdToken, teacherAuthProvider, forgetClassWork, stopClassWork]);

    // The background restore finished after this modal mounted on the login
    // screen: adopt the restored login instead of asking to log in again.
    const teacherLoggedIn = classroomState.teacherLoggedIn;
    useEffect(() => {
        const cached = getCachedTeacherIdToken();
        if (teacherLoggedIn && !teacherIdToken && cached) {
            teacher.setAuthProvider(getCachedTeacherAuthProvider());
            setTeacherIdToken(cached);
            setPhase('teacher-class-list');
        }
        // teacher is a fresh object every render; the setters are stable.
    }, [teacherLoggedIn, teacherIdToken, setTeacherIdToken]);

    // Remember the assignment being worked on for "前に開いた課題を開く".
    const selectedClassroomId = teacher.selectedClassroom && teacher.selectedClassroom.classroomId;
    const selectedClassroomGroupId =
        (teacher.selectedClassroom && teacher.selectedClassroom.groupId) ||
        (teacher.selectedGroup && teacher.selectedGroup.groupId) ||
        null;
    useEffect(() => {
        if (!selectedClassroomId) return;
        const selection = { classroomId: selectedClassroomId, groupId: selectedClassroomGroupId };
        dispatch(setTeacherLastSelection(selection));
        saveTeacherLastSelection(selection);
    }, [dispatch, selectedClassroomId, selectedClassroomGroupId]);

    // `guardLeave` is the one place that asks before leaving a screen: every way out
    // (✕, the header path, the tabs, the notifications, the menu bar) calls it with
    // where to go, and it asks or goes at once.
    // The grading screen asks when grades not exported or comments not returned would
    // be lost (#1923 C4). The question is shown on the grading screen itself.
    // The assignment screen asks when its description, image, starter, settings or
    // lesson has changes not saved (#5831). The question is shown in its ✕ row.
    // While the standard assignments are made or the class is archived, there is no way out
    // (#5912): the buttons are off, and a jump from the menu bar only shows the screen.
    // Hiding class management (「← エディタに戻る」) does not ask: the
    // screen stays as it was (#3220). Escape does not hide it (#3484).
    const evaluation = teacher.evaluation;
    const onEvaluation = phase === 'teacher-evaluation' && !!evaluation;
    // The grading screen waiting behind the login screen after the login expired (#1990):
    // its work is still there, so the reload question and the bar still count it.
    const resumePhase = phase === 'teacher-login' && sessionResumeRef.current ? sessionResumeRef.current.phase : null;
    const evaluationWork =
        (onEvaluation || (resumePhase === 'teacher-evaluation' && !!evaluation)) && !!evaluation.hasUnsavedWork;
    const detailWork = phase === 'teacher-class-detail' && !!teacher.assignmentHasUnsavedChanges;
    // {id, action}: where to go after［破棄］. Pressing another way out while asked replaces
    // it: the last one pressed wins, and the new id draws the question again.
    const [leaveRequest, setLeaveRequest] = useState(null);
    const leaveRequestIdRef = useRef(0);
    const closeNotifications = teacher.notificationsCenter && teacher.notificationsCenter.handleCloseNotifications;
    const guardLeave = useCallback(
        (action) => {
            if (isClassWorkRunning()) return;
            if (onEvaluation) {
                evaluation.handleRequestLeave(action, 'leave');
            } else if (detailWork) {
                leaveRequestIdRef.current += 1;
                setLeaveRequest({ id: leaveRequestIdRef.current, action });
                // The open panel would cover the question. After［キャンセル］, the bell opens the same notification.
                if (closeNotifications) closeNotifications({ resume: true });
            } else {
                action();
            }
        },
        [isClassWorkRunning, onEvaluation, evaluation, detailWork, closeNotifications],
    );
    const handleCancelLeave = useCallback(() => setLeaveRequest(null), []);
    const handleConfirmLeave = useCallback(() => {
        setLeaveRequest(null);
        if (leaveRequest) leaveRequest.action();
    }, [leaveRequest]);
    // Nothing to lose any more (saved while asked, or the screen moved another way): the
    // question is dropped, so it does not come back with the next change. Hiding class
    // management (also with［作品を開く］) cancels it, like the other confirmations.
    useEffect(() => {
        if (!detailWork || !visible) setLeaveRequest(null);
    }, [detailWork, visible]);

    // Comments typed on the members tab and not returned yet (#1990). They live here,
    // not in the screen, so opening a work (which hides this modal) keeps them.
    // key (memberCommentDraftKey) → {text, base, submissionId, resubmit} (nextMemberDraft); base is
    // the returned comment when the typing started, used while another assignment is shown.
    const [memberDrafts, setMemberDrafts] = useState({});
    const selectedDetailId = teacher.selectedClassroom && teacher.selectedClassroom.classroomId;
    const changeMemberDraft = useCallback(
        (memberId, change) => {
            if (!selectedDetailId || !memberId) return;
            const key = memberCommentDraftKey(selectedDetailId, memberId);
            const member = (teacher.members || []).find((m) => m.memberId === memberId);
            setMemberDrafts((prev) => ({ ...prev, [key]: nextMemberDraft(prev[key], member, change) }));
        },
        [selectedDetailId, teacher.members],
    );
    const handleChangeMemberCommentDraft = useCallback(
        (memberId, text) => changeMemberDraft(memberId, { text }),
        [changeMemberDraft],
    );
    const handleChangeMemberResubmit = useCallback(
        (memberId, resubmit) => changeMemberDraft(memberId, { resubmit }),
        [changeMemberDraft],
    );
    // Returned: the comment is saved, so its draft goes (#1990).
    const { handleReturnSubmission: returnSubmission } = teacher;
    const handleReturnSubmission = useCallback(
        async (submissionId, comment, resubmit) => {
            const ok = await returnSubmission(submissionId, comment, resubmit);
            const member = ok && (teacher.members || []).find((m) => m.submissionId === submissionId);
            if (member && selectedDetailId) {
                const key = memberCommentDraftKey(selectedDetailId, member.memberId);
                setMemberDrafts((prev) => {
                    if (!(key in prev)) return prev;
                    const next = { ...prev };
                    delete next[key];
                    return next;
                });
            }
            return ok;
        },
        [returnSubmission, teacher.members, selectedDetailId],
    );
    const unsavedMemberDrafts = unsavedMemberCommentDrafts(memberDrafts, selectedDetailId, teacher.members);
    // Reloading or closing the tab: the browser's own question, only while
    // something would be lost (and not with ?no_beforeunload=1). The members tab's
    // comments count too (#1990).
    useBeforeUnloadWhile(evaluationWork || unsavedMemberDrafts);
    const unsavedMemberDraftsRef = useRef(unsavedMemberDrafts);
    unsavedMemberDraftsRef.current = unsavedMemberDrafts;

    // Logging out drops everything here, so it asks first: the grading screen's own
    // question, then this one for the members tab's comments (#1990).
    const [logoutConfirm, setLogoutConfirm] = useState(null);
    const guardLogout = useCallback(
        (action) => {
            const askDrafts = () => (unsavedMemberDraftsRef.current ? setLogoutConfirm({ action }) : action());
            if (onEvaluation) evaluation.handleRequestLeave(askDrafts, 'leave');
            else askDrafts();
        },
        [onEvaluation, evaluation],
    );
    const guardLogoutRef = useRef(guardLogout);
    guardLogoutRef.current = guardLogout;
    const handleConfirmLogout = useCallback(() => {
        const request = logoutConfirm;
        setLogoutConfirm(null);
        if (request) request.action();
    }, [logoutConfirm]);
    const handleCancelLogout = useCallback(() => setLogoutConfirm(null), []);

    // The menu bar's logout asks too when this modal is hidden (#1990).
    const hasUnsavedWork = evaluationWork || (onEvaluation && !!evaluation.evalProgress) || unsavedMemberDrafts;
    useEffect(() => {
        dispatch(setTeacherHasUnsavedWork(hasUnsavedWork));
    }, [dispatch, hasUnsavedWork]);
    useEffect(() => () => dispatch(setTeacherHasUnsavedWork(false)), [dispatch]);
    // The navigation effect below runs only when its inputs change: it reads the latest guard.
    const guardLeaveRef = useRef(guardLeave);
    guardLeaveRef.current = guardLeave;
    // A jump confirmed later uses the handlers of that time, not of the effect's run.
    const teacherRef = useRef(teacher);
    teacherRef.current = teacher;

    // Jump requested from the menu bar. Uses the same handlers as the
    // breadcrumbs / notification links, so the phase always follows the
    // selection (handleSelectGroup resets it to the board first).
    const navTarget = classroomState.teacherNavTarget;
    const navMemberId = classroomState.teacherNavMemberId;
    const lastSelection = classroomState.teacherLastSelection;
    useEffect(() => {
        if (!navTarget) return;
        if (!teacherIdToken) {
            // Not logged in after all: the modal shows the login screen.
            if (!teacherLoggedIn) dispatch(clearTeacherNavigation());
            return;
        }
        const nav = resolveTeacherNavigation({
            target: navTarget,
            lastSelection,
            groups: teacher.groups,
            groupsLoaded: teacher.groupsLoaded,
        });
        if (nav.action === 'wait' || nav.action === 'none') return;
        // The request is consumed now; the jump itself may wait for the
        // teacher's answer when it would leave the grading screen with work
        // not saved (#1923: the menu bar and the kick toast's 「課題を開く」).
        dispatch(clearTeacherNavigation());
        const memberId = navMemberId;
        if (nav.action === 'logout') {
            // The menu bar's logout over work not saved (#1990): ask here, like the
            // avatar menu's logout, then close as the menu bar's logout does.
            guardLogoutRef.current(() => {
                setMemberDrafts({});
                explicitLogoutRef.current = true;
                dispatch(clearTeacherSelection());
                teacherRef.current.handleTeacherLogout();
                dispatch(closeTeacherModal());
                dispatch(teacherLoggedOut());
            });
            return;
        }
        guardLeaveRef.current(() => {
            const current = teacherRef.current;
            if (nav.action === 'notifications') {
                current.notificationsCenter.handleShowAll();
            } else if (nav.action === 'assignment') {
                if (nav.group) current.handleSelectGroup(nav.group);
                // Back to the lesson in progress: always the members tab, and the
                // seat picked in the floating status panel when there is one (#1203).
                Promise.resolve(current.handleSelectClassroom(nav.classroomId, { tab: 'members' })).then(() => {
                    if (memberId) teacherRef.current.handleSelectMember(memberId);
                });
            } else {
                current.handleShowClassList();
            }
        });
        // teacher is a fresh object every render; re-run only when the inputs change.
    }, [
        dispatch,
        navTarget,
        navMemberId,
        lastSelection,
        teacherIdToken,
        teacherLoggedIn,
        teacher.groups,
        teacher.groupsLoaded,
    ]);

    // Handle relogin request from the teacher Alert "ログインしなおす" button
    useEffect(() => {
        if (classroomState.reloginRequested) {
            dispatch(clearClassroomSession());
            handleGoToLogin();
        }
    }, [classroomState.reloginRequested, dispatch, handleGoToLogin]);

    const showSessionExpiredError = useCallback(() => {
        showAlertWithTimeout(dispatch, 'classroomTeacherSessionExpired');
    }, [dispatch]);
    showSessionExpiredErrorRef.current = showSessionExpiredError;

    // Closing keeps this container mounted (#1990): nothing on the grading screen
    // is lost, so it does not ask. Reloading the tab still asks (above).
    // 「← エディタに戻る」hides it the same way (#3220; Escape no longer hides it, #3484).
    // The screen and its fields stay; what is open over it is closed (cancelled): the
    // menus and dialogs of the screen go with its unmount, the ones kept here are closed here.
    const focusMemoryRef = useRef(null);
    // The class's tab, kept while the screen is hidden (#3232).
    const boardTabMemoryRef = useRef(null);
    // The open row of［授業］and the counts read, kept while the screen is hidden (#3254).
    // `hidden` is set below before the screen unmounts, so the board keeps them only for a hide.
    const boardRowMemory = useRef({ hidden: false, rows: null }).current;
    // Which screen of a class was open (its settings, the create screen) and what was typed in
    // it, kept while the screen is hidden (#3243, `useHideStore`). `hidden` is set below too.
    const screenMemory = useRef({ hidden: false, stores: new Map() }).current;
    const teacherForCloseRef = useRef(teacher);
    teacherForCloseRef.current = teacher;
    const handleClose = useCallback(() => {
        const current = teacherForCloseRef.current;
        setLogoutConfirm(null);
        setLeaveRequest(null);
        if (current.notificationsCenter && current.notificationsCenter.handleCloseNotifications) {
            current.notificationsCenter.handleCloseNotifications();
        }
        if (current.handleCancelOpenWork) current.handleCancelOpenWork();
        if (current.evaluation && current.evaluation.handleCancelLeave) current.evaluation.handleCancelLeave();
        dispatch(closeTeacherModal());
    }, [dispatch]);

    // Wrap the teacher logout so we also clear teacherSelection from Redux —
    // the underlying handleTeacherLogout only resets local hook state.
    const handleTeacherLogoutWithReduxClear = useCallback(() => {
        guardLogout(() => {
            setMemberDrafts({});
            explicitLogoutRef.current = true;
            dispatch(clearTeacherSelection());
            teacher.handleTeacherLogout();
            dispatch(teacherLoggedOut());
        });
    }, [dispatch, teacher, guardLogout]);

    const notificationsCenter = teacher.notificationsCenter;
    const guardedNotificationsCenter = notificationsCenter && {
        ...notificationsCenter,
        handleShowAll: (...args) => guardLeave(() => notificationsCenter.handleShowAll(...args)),
        // Where it goes is checked first; it asks only when it is about to move.
        handleGo: (notification, where) =>
            notificationsCenter.handleGo(notification, where, (move) => guardLeaveRef.current(move)),
    };

    const teacherContainerProps = {
        phase,
        classrooms: teacher.classrooms,
        classroomsLoaded: teacher.classroomsLoaded,
        archivedClassrooms: teacher.archivedClassrooms,
        onRestoreClassroom: teacher.handleRestoreClassroom,
        selectedClassroom: teacher.selectedClassroom,
        members: teacher.members,
        error,
        errorTitle,
        errorActionLabel,
        errorActionHandler,
        isLoading,
        selectedMember: teacher.selectedMember,
        downloadProgress: teacher.downloadProgress,
        googleCourses: teacher.googleCourses,
        googleCourseAccess: teacher.googleCourseAccess,
        isVerifyingGoogleCourseAccess: teacher.isVerifyingGoogleCourseAccess,
        onVerifyGoogleCourseAccess: teacher.handleVerifyGoogleCourseAccess,
        today: teacher.today,
        googleCoursesStatus: teacher.googleCoursesStatus,
        googleImport: teacher.googleImport,
        googleSignInRef: teacher.googleSignInRef,
        googleButtonShown: teacher.googleButtonShown,
        onGoogleLogin: teacher.handleGoogleLogin,
        onMicrosoftLogin: teacher.handleMicrosoftLogin,
        isMicrosoftAuthAvailable: teacher.isMicrosoftAuthAvailable,
        authProvider: teacher.authProvider,
        lacksEmail: lacksVerifiedMicrosoftEmail(teacher.authProvider, teacher.idToken),
        onTeacherLogout: handleTeacherLogoutWithReduxClear,
        onSelectClassroom: teacher.handleSelectClassroom,
        onBackToDashboard: teacher.handleBackToDashboard,
        onDeleteClassroom: teacher.handleDeleteClassroom,
        onDeleteMember: teacher.handleDeleteMember,
        onRefreshDetail: teacher.handleRefreshDetail,
        onSelectMember: teacher.handleSelectMember,
        messagesByLocale,
        onOpenSubmission: teacher.handleOpenSubmission,
        onReturnSubmission: handleReturnSubmission,
        onSetHiddenFromPeers: teacher.handleSetHiddenFromPeers,
        onDownloadAll: teacher.handleDownloadAll,
        onDownloadClassAll: teacher.handleDownloadClassAll,
        onCopyInviteLink: teacher.handleCopyInviteLink,
        onShowPostAssignment: teacher.handleShowPostAssignment,
        onBackToDetail: teacher.handleBackToDetail,
        onPostAssignment: teacher.handlePostAssignment,
        onShowGoogleCourses: teacher.handleShowGoogleCourses,
        onLoadGoogleCourses: teacher.handleLoadGoogleCourses,
        onChooseGoogleAccount: teacher.handleChooseGoogleAccount,
        onGoOnImport: teacher.handleGoOnImport,
        onImportCourses: teacher.handleImportCourses,
        onLeaveImport: teacher.handleLeaveImport,
        onRetryImport: teacher.handleRetryImport,
        standardAssign: teacher.standardAssign,
        standardIndex: teacher.standardIndex,
        standardLeft: teacher.standardLeft,
        unassignedGroups: teacher.unassignedGroups,
        onAssignUnassigned: teacher.handleAssignUnassigned,
        onContinueStandard: teacher.handleContinueStandard,
        onAddStandardUnit: teacher.handleAddUnit,
        onAssignStandard: teacher.handleAssign,
        onChooseStandardUnit: teacher.handleChooseUnit,
        onLeaveStandardAssign: teacher.handleLeaveStandardAssign,
        onLoadStandardIndex: teacher.handleLoadStandardIndex,
        onUpdateAssignmentName: teacher.handleUpdateAssignmentName,
        kickRequestsBySeat: teacher.kickRequestsBySeat,
        lessonProgress: teacher.lessonProgress,
        onApproveKickRequest: teacher.handleApproveKickRequest,
        onRejectKickRequest: teacher.handleRejectKickRequest,
        assignmentEditorPages: teacher.assignmentEditorPages,
        assignmentStarterMode: teacher.assignmentStarterMode,
        assignmentStarterSource: teacher.assignmentStarterSource,
        assignmentHasExistingStarter: teacher.assignmentHasExistingStarter,
        assignmentIsSaving: teacher.assignmentIsSaving,
        assignmentPeerView: teacher.assignmentPeerView,
        assignmentMeshGroupLimit: teacher.assignmentMeshGroupLimit,
        assignmentSavedSettings: teacher.assignmentSavedSettings,
        assignmentLessonDraft: teacher.assignmentLessonDraft,
        assignmentSavedLesson: teacher.assignmentSavedLesson,
        assignmentStandard: teacher.assignmentStandard,
        onAssignmentAddPage: teacher.handleAssignmentAddPage,
        onAssignmentRemovePage: teacher.handleAssignmentRemovePage,
        onAssignmentMovePage: teacher.handleAssignmentMovePage,
        onAssignmentChangePageText: teacher.handleAssignmentChangePageText,
        onAssignmentAttachPageImage: teacher.handleAssignmentAttachPageImage,
        onAssignmentRemovePageImage: teacher.handleAssignmentRemovePageImage,
        onAssignmentUseCurrentProject: teacher.handleAssignmentUseCurrentProject,
        onAssignmentUseFile: teacher.handleAssignmentUseFile,
        onAssignmentRemoveStarter: teacher.handleAssignmentRemoveStarter,
        onAssignmentChangePeerView: teacher.handleAssignmentChangePeerView,
        onAssignmentChangeMeshGroupLimit: teacher.handleAssignmentChangeMeshGroupLimit,
        onAssignmentChangeLesson: teacher.handleAssignmentChangeLesson,
        assignmentLessonPanelAutoOpen: teacher.assignmentLessonPanelAutoOpen,
        assignmentDescriptionQuestion: teacher.assignmentDescriptionQuestion,
        onAssignmentLessonPanelClose: teacher.handleAssignmentLessonPanelClose,
        onAssignmentLessonPanelAutoOpened: teacher.handleAssignmentLessonPanelAutoOpened,
        onAssignmentAnswerDescriptionQuestion: teacher.handleAssignmentAnswerDescriptionQuestion,
        assignmentStarterDescribe: teacher.assignmentStarterDescribe,
        onAssignmentDescribeFromStarter: teacher.handleAssignmentDescribeFromStarter,
        onAssignmentCancelDescribeFromStarter: teacher.handleAssignmentCancelDescribeFromStarter,
        onAssignmentSave: teacher.handleAssignmentSave,
        groups: teacher.groups,
        groupsKnown: teacher.groupsKnown,
        groupsLoaded: teacher.groupsLoaded,
        idToken: teacher.idToken,
        teacherEmail: teacherEmailFromToken(teacher.idToken),
        selectedGroup: teacher.selectedGroup,
        onSelectGroup: teacher.handleSelectGroup,
        onShowClassList: teacher.handleShowClassList,
        onCreateClassWithAssignment: teacher.handleCreateClassWithAssignment,
        onUpdateGroupTopics: teacher.handleUpdateGroupTopics,
        onUpdateAssignmentMeta: teacher.handleUpdateAssignmentMeta,
        onLoadAssignmentSummary: teacher.loadAssignmentSummary,
        onLoadGroupPresence: teacher.loadGroupPresence,
        onCreateAssignmentInClass: teacher.handleCreateAssignmentInClass,
        onDetailTabChange: teacher.setDetailTab,
        detailTab: teacher.detailTab,
        detailEntry: teacher.detailEntry,
        onProjectEntryUsed: teacher.consumeDetailProject,
        onReuseAssignment: teacher.handleReuseAssignment,
        onCreateFromStandard: teacher.handleCreateFromStandard,
        onReloadGroups: teacher.handleReloadGroups,
        onUpdateGroup: teacher.handleUpdateGroup,
        classWork,
        evaluation: teacher.evaluation,
        memberCommentDrafts: memberDraftsForClassroom(memberDrafts, selectedDetailId),
        onChangeMemberCommentDraft: handleChangeMemberCommentDraft,
        memberReturnDrafts: memberReturnDraftsForClassroom(memberDrafts, selectedDetailId),
        onChangeMemberResubmit: handleChangeMemberResubmit,
        replacedSubmissionIds: teacher.replacedSubmissionIds,
        logoutConfirm: !!logoutConfirm,
        onConfirmLogout: handleConfirmLogout,
        onCancelLogout: handleCancelLogout,
        openWorkConfirm: teacher.openWorkConfirm,
        onConfirmOpenWork: teacher.handleConfirmOpenWork,
        onCancelOpenWork: teacher.handleCancelOpenWork,
        leaveQuestionId: detailWork && leaveRequest ? leaveRequest.id : null,
        onRequestLeave: guardLeave,
        onCancelLeave: handleCancelLeave,
        onConfirmLeave: handleConfirmLeave,
        shared: teacher.shared,
        notificationsCenter: guardedNotificationsCenter,
    };
    boardRowMemory.hidden = !visible;
    screenMemory.hidden = !visible;
    // The screen hidden is left while hidden (logged out, another class): forget what it
    // kept, so it does not come back the next time that screen opens (#3258). While the
    // login expired, nothing is decided: the same teacher logging in again comes back to
    // the screen with everything kept, another teacher starts elsewhere (#1990).
    const keptWhere = sessionResumeRef.current
        ? null
        : [
              phase,
              (teacher.selectedGroup && teacher.selectedGroup.groupId) || '',
              (teacher.selectedClassroom && teacher.selectedClassroom.classroomId) || '',
          ].join('|');
    useForgetIfMovedWhileHidden(visible, keptWhere, () => {
        screenMemory.stores.clear();
        boardRowMemory.rows = null;
    });
    if (!visible) return null;
    return (
        <ClassroomTeacherModalComponent
            band={
                <React.Fragment>
                    <Alerts className={modalStyles.bandAlerts} inClassManagement />
                    {phase !== 'teacher-login' && notificationsCenter && notificationsCenter.band && (
                        <TeacherImportantBand
                            notifications={notificationsCenter.notifications}
                            onDismiss={notificationsCenter.band.handleDismiss}
                            onOpenDetail={notificationsCenter.band.handleOpenDetail}
                            onOpenList={notificationsCenter.band.handleOpenList}
                        />
                    )}
                </React.Fragment>
            }
            containerProps={teacherContainerProps}
            boardRowMemory={boardRowMemory}
            boardTabMemoryRef={boardTabMemoryRef}
            screenMemory={screenMemory}
            focusMemoryRef={focusMemoryRef}
            navPending={!!classroomState.teacherNavTarget}
            onClose={handleClose}
        />
    );
};

ClassroomTeacherModal.propTypes = {
    visible: PropTypes.bool,
};

export default ClassroomTeacherModal;
