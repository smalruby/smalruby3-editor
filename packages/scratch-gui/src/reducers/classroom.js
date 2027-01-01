import { studentClassYearOf } from '../lib/classroom-class-label.js';
import { loadTeacherSession } from '../lib/classroom-teacher-session.js';
import { normalizeStudentGenai } from '../lib/genai-concierge-state.js';
import { normalizeAssignmentLesson } from '../lib/lessons/assignment-progress.js';

const OPEN_MODAL = 'scratch-gui/classroom/OPEN_MODAL';
const CLOSE_MODAL = 'scratch-gui/classroom/CLOSE_MODAL';
const OPEN_TEACHER_MODAL = 'scratch-gui/classroom/OPEN_TEACHER_MODAL';
const CLOSE_TEACHER_MODAL = 'scratch-gui/classroom/CLOSE_TEACHER_MODAL';
const SET_SESSION = 'scratch-gui/classroom/SET_SESSION';
const CLEAR_SESSION = 'scratch-gui/classroom/CLEAR_SESSION';
const SET_SUBMISSION_STATUS = 'scratch-gui/classroom/SET_SUBMISSION_STATUS';
const SET_SUBMISSION_THUMBNAIL = 'scratch-gui/classroom/SET_SUBMISSION_THUMBNAIL';
const CLEAR_SUBMISSION_THUMBNAIL = 'scratch-gui/classroom/CLEAR_SUBMISSION_THUMBNAIL';
const REQUEST_RELOGIN = 'scratch-gui/classroom/REQUEST_RELOGIN';
const SET_TEACHER_SELECTION = 'scratch-gui/classroom/SET_TEACHER_SELECTION';
const CLEAR_TEACHER_SELECTION = 'scratch-gui/classroom/CLEAR_TEACHER_SELECTION';
const SET_TEACHER_LOGGED_IN = 'scratch-gui/classroom/SET_TEACHER_LOGGED_IN';
const SET_TEACHER_UNREAD_COUNT = 'scratch-gui/classroom/SET_TEACHER_UNREAD_COUNT';
const SET_TEACHER_LAST_SELECTION = 'scratch-gui/classroom/SET_TEACHER_LAST_SELECTION';
const REQUEST_TEACHER_NAVIGATION = 'scratch-gui/classroom/REQUEST_TEACHER_NAVIGATION';
const CLEAR_TEACHER_NAVIGATION = 'scratch-gui/classroom/CLEAR_TEACHER_NAVIGATION';
const SET_TEACHER_OPENED_WORK = 'scratch-gui/classroom/SET_TEACHER_OPENED_WORK';
const CLEAR_TEACHER_OPENED_WORK = 'scratch-gui/classroom/CLEAR_TEACHER_OPENED_WORK';
const SET_TEACHER_HAS_UNSAVED_WORK = 'scratch-gui/classroom/SET_TEACHER_HAS_UNSAVED_WORK';
const SET_TEACHER_CLASS_WORK_RUNNING = 'scratch-gui/classroom/SET_TEACHER_CLASS_WORK_RUNNING';
const TEACHER_LOGGED_OUT = 'scratch-gui/classroom/TEACHER_LOGGED_OUT';
const SET_TEACHER_KICK_REQUESTS = 'scratch-gui/classroom/SET_TEACHER_KICK_REQUESTS';
const REMOVE_TEACHER_KICK_REQUEST = 'scratch-gui/classroom/REMOVE_TEACHER_KICK_REQUEST';
const OPEN_TEACHER_KICK_LIST = 'scratch-gui/classroom/OPEN_TEACHER_KICK_LIST';
const CLOSE_TEACHER_KICK_LIST = 'scratch-gui/classroom/CLOSE_TEACHER_KICK_LIST';
const OPEN_TEACHER_PANEL = 'scratch-gui/classroom/OPEN_TEACHER_PANEL';
const CLOSE_TEACHER_PANEL = 'scratch-gui/classroom/CLOSE_TEACHER_PANEL';
const SET_STUDENT_PEER_VIEW = 'scratch-gui/classroom/SET_STUDENT_PEER_VIEW';
const OPEN_STUDENT_PEER_PANEL = 'scratch-gui/classroom/OPEN_STUDENT_PEER_PANEL';
const CLOSE_STUDENT_PEER_PANEL = 'scratch-gui/classroom/CLOSE_STUDENT_PEER_PANEL';
const REQUEST_MESH_CONNECT = 'scratch-gui/classroom/REQUEST_MESH_CONNECT';
const CLEAR_MESH_CONNECT_REQUEST = 'scratch-gui/classroom/CLEAR_MESH_CONNECT_REQUEST';
const SET_STUDENT_GENAI = 'scratch-gui/classroom/SET_STUDENT_GENAI';
const SET_RUBYTEE_ENABLED = 'scratch-gui/classroom/SET_RUBYTEE_ENABLED';
const SET_PLAY_SHARE_ENABLED = 'scratch-gui/classroom/SET_PLAY_SHARE_ENABLED';
const SET_TEACHER_PLAY_SHARE_ENABLED = 'scratch-gui/classroom/SET_TEACHER_PLAY_SHARE_ENABLED';
const CLEAR_TEACHER_PLAY_SOURCE = 'scratch-gui/classroom/CLEAR_TEACHER_PLAY_SOURCE';
const SET_PLAY_SHARE = 'scratch-gui/classroom/SET_PLAY_SHARE';
const OPEN_PLAY_SHARE_MODAL = 'scratch-gui/classroom/OPEN_PLAY_SHARE_MODAL';
const CLOSE_PLAY_SHARE_MODAL = 'scratch-gui/classroom/CLOSE_PLAY_SHARE_MODAL';
const SET_STUDENT_LESSON = 'scratch-gui/classroom/SET_STUDENT_LESSON';
const REQUEST_STUDENT_SUBMIT = 'scratch-gui/classroom/REQUEST_STUDENT_SUBMIT';
const CLEAR_STUDENT_SUBMIT_REQUEST = 'scratch-gui/classroom/CLEAR_STUDENT_SUBMIT_REQUEST';
const SET_STUDENT_SUBMITTING = 'scratch-gui/classroom/SET_STUDENT_SUBMITTING';
const MARK_STUDENT_PROJECT_LOADED = 'scratch-gui/classroom/MARK_STUDENT_PROJECT_LOADED';
const SET_SUBMITTED_WORK_MARK = 'scratch-gui/classroom/SET_SUBMITTED_WORK_MARK';
const SET_STUDENT_WORK = 'scratch-gui/classroom/SET_STUDENT_WORK';
const SET_PENDING_SUBMISSION = 'scratch-gui/classroom/SET_PENDING_SUBMISSION';
const SET_STUDENT_WORK_NAME = 'scratch-gui/classroom/SET_STUDENT_WORK_NAME';
const SET_REFLECTION_RETURN = 'scratch-gui/classroom/SET_REFLECTION_RETURN';
const SET_SUBMIT_REMINDER_VISIBLE = 'scratch-gui/classroom/SET_SUBMIT_REMINDER_VISIBLE';
const DISMISS_SUBMIT_REMINDER = 'scratch-gui/classroom/DISMISS_SUBMIT_REMINDER';
const SETTLE_WELCOME_BACK = 'scratch-gui/classroom/SETTLE_WELCOME_BACK';
const CLEAR_WELCOME_BACK_PRECHECK = 'scratch-gui/classroom/CLEAR_WELCOME_BACK_PRECHECK';
const SET_STUDENT_JOIN_CODE_DRAFT = 'scratch-gui/classroom/SET_STUDENT_JOIN_CODE_DRAFT';
const SET_STUDENT_SEAT_DRAFT = 'scratch-gui/classroom/SET_STUDENT_SEAT_DRAFT';

// Where the open project came from (#1825), read from actions of other reducers:
// the new default project, or one opened from outside (a file, a URL, an id,
// Google Drive). The welcome back screen offers this assignment's submission
// only on the untouched new project.
const PROJECT_FROM_DEFAULT_ACTIONS = ['scratch-gui/project-state/DONE_FETCHING_DEFAULT'];
const PROJECT_FROM_OUTSIDE_ACTIONS = [
    'scratch-gui/project-state/START_LOADING_VM_FILE_UPLOAD',
    'scratch-gui/project-state/DONE_FETCHING_WITH_ID',
    // a Scratch project opened from its URL (it does not go through DONE_FETCHING_WITH_ID · #3667)
    'scratch-gui/project-state/DONE_LOADING_URL_PROJECT',
    'googleDriveFile/SET_GOOGLE_DRIVE_FILE',
];

// The project changed (reducers/project-changed.js). Some changes are told only by this action, not by
// the VM (the blocks to show), so it also drops the mark of the submitted work (#5301).
const SET_PROJECT_CHANGED_ACTION = 'scratch-gui/project-changed/SET_PROJECT_CHANGED';

// Another project took the place of the open one (reducers/save-target.js): the name written for the work goes.
// `restored`: a load failed and the same work was read again, so its name stays.
const PROJECT_LOADED_ACTION = 'scratch-gui/saveTarget/PROJECT_LOADED';

const STORAGE_KEY = 'smalruby:classroom';

const hasLocalStorage = () => typeof window !== 'undefined' && !!window.localStorage;
const hasSessionStorage = () => typeof window !== 'undefined' && !!window.sessionStorage;

const parseStoredSession = (raw) => {
    if (!raw) return null;
    try {
        const data = JSON.parse(raw);
        if (data && data.sessionToken && data.classroomId) return data;
    } catch {
        // fall through
    }
    return null;
};

// One-shot migration from the legacy sessionStorage location to localStorage.
// Older builds persisted the student session to sessionStorage, which meant a
// fresh tab opened from a `?classcode=` link had no session and the student's
// own seat appeared occupied. We promote the legacy value to localStorage on
// load, and always clear the legacy key so it stops resurfacing.
const migrateLegacySessionStorage = () => {
    if (!hasSessionStorage()) return;
    let legacyRaw = null;
    try {
        legacyRaw = window.sessionStorage.getItem(STORAGE_KEY);
    } catch {
        return;
    }
    if (legacyRaw === null) return;
    try {
        window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
    if (!hasLocalStorage()) return;
    const existing = (() => {
        try {
            return window.localStorage.getItem(STORAGE_KEY);
        } catch {
            return null;
        }
    })();
    if (existing) return;
    const parsed = parseStoredSession(legacyRaw);
    if (!parsed) return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    } catch {
        // ignore
    }
};

const loadSession = () => {
    migrateLegacySessionStorage();
    if (!hasLocalStorage()) return null;
    try {
        return parseStoredSession(window.localStorage.getItem(STORAGE_KEY));
    } catch {
        return null;
    }
};

const saveSession = (session) => {
    if (!hasLocalStorage()) return;
    try {
        // submissionThumbnail is a (potentially large) transient in-memory data URI used
        // only for the current submission; it must never be persisted to localStorage.
        const persistable = { ...session };
        delete persistable.submissionThumbnail;
        // Kept in this tab only (#1825): a reload must forget them.
        delete persistable.studentLoadedSubmission;
        delete persistable.projectFromOutside;
        delete persistable.submittedWorkMark;
        delete persistable.studentWorkBase;
        delete persistable.studentWorkOrigin;
        delete persistable.studentPendingSubmission;
        delete persistable.reflectionReturnId;
        // The next student on a shared PC must not find it (EPIC #5545).
        delete persistable.studentWorkName;
        // The answers of the checks (#4531) hold download URLs and the teacher's comment.
        delete persistable.welcomeBackPrecheck;
        // Marks of this page only: whether the welcome back screen is still to be shown by itself (#4531).
        delete persistable.welcomeBackPending;
        delete persistable.modalOpenedAutomatically;
        // What a teacher shows on a phone goes with the login, not with this student's session (EPIC #5707).
        delete persistable.teacherPlaySource;
        delete persistable.teacherPlayShare;
        delete persistable.playShareModalOpen;
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
        // Ignore storage errors
    }
};

const clearStoredSession = () => {
    if (hasLocalStorage()) {
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
    }
    if (hasSessionStorage()) {
        try {
            window.sessionStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
    }
};

// teacherSelection is intentionally NOT persisted across page reloads. The
// teacher idToken (use-teacher-auth.js) is module-scope in-memory only and
// clears on reload, so persisting the selection in localStorage would leave
// the Mesh domain bound to a class the teacher is no longer logged in for.
const storedSession = loadSession();

// The teacher login itself (#1199) is restored by silent re-authentication
// (classroom-teacher-menu.jsx); only the last opened assignment is read here
// so the menu can offer "前に開いた課題を開く" once the login comes back.
const storedTeacherSession = loadTeacherSession();

const initialState = {
    modalVisible: false,
    teacherModalVisible: false,
    // Class management was opened and is kept (hidden) until a logout (#1990):
    // ClassroomTeacherModalHost keeps it mounted, and the teacher menu then
    // offers「クラス管理に戻る」(#3220).
    teacherModalOpened: false,
    role: storedSession ? 'student' : null,
    classroomId: storedSession?.classroomId || null,
    className: storedSession?.className || null,
    classYear: studentClassYearOf(storedSession),
    // The class (group) of the joined assignment (EPIC #2704): the student may open the
    // list of the class's assignments. Null outside a class (and for sessions from before).
    groupId: storedSession?.groupId || null,
    assignmentName: storedSession?.assignmentName || null,
    joinCode: storedSession?.joinCode || null,
    seatNumber: storedSession?.seatNumber || null,
    memberId: storedSession?.memberId || null,
    sessionToken: storedSession?.sessionToken || null,
    joinedAt: storedSession?.joinedAt || null,
    // Moved here (POST /switch) after having worked on it before (#3810): the class stream keeps
    // 「前回のつづき」 although the move set joinedAt to now. False for a join and for older sessions.
    startedBefore: storedSession?.startedBefore === true,
    submissionStatus: storedSession?.submissionStatus || null,
    lastSubmittedAt: storedSession?.lastSubmittedAt || null,
    // Whether the student's class lets them use Rubytee (#1278), from the
    // join / verify-session response (`rubytee.enabled`). Persisted with the
    // session so a reload keeps the Ruby tab's AI button until the next verify.
    rubyteeEnabled: storedSession?.rubyteeEnabled === true,
    // 「作品をスマホで見せる」 (EPIC #5707). The class's setting comes the same way as Rubytee's.
    playShareEnabled: storedSession?.playShareEnabled === true,
    // What this student is showing now ({shareId, code, projectName, expiresAt}). Kept with the session, so that a
    // reload still offers to stop it, and leaving the class erases it from a shared PC.
    studentPlayShare: storedSession?.studentPlayShare || null,
    // The class of the student's work the teacher opened ({classroomId, groupId, seatNumber, projectName,
    // assignmentName, enabled}), until another project is loaded, and what the teacher is showing (with `work`,
    // whose work it is). Memory only.
    teacherPlaySource: null,
    teacherPlayShare: null,
    playShareModalOpen: false,
    // Data URI of the stage frame the student manually picked as their submission
    // thumbnail. Transient (not persisted); null falls back to auto-capture at submit.
    submissionThumbnail: null,
    reloginRequested: false,
    teacherSelection: null,
    // Teacher menu in the menu bar (#1199). teacherLoggedIn mirrors whether an
    // ID token is held in memory (use-teacher-auth.js) — the token itself is
    // never put in Redux.
    teacherLoggedIn: false,
    teacherUnreadCount: 0,
    teacherLastSelection:
        storedTeacherSession && storedTeacherSession.classroomId
            ? { classroomId: storedTeacherSession.classroomId, groupId: storedTeacherSession.groupId }
            : null,
    // Pending jump requested from the teacher menu, consumed by the teacher modal.
    teacherNavTarget: null,
    // Member to show once the jump above lands on the assignment (#1203).
    teacherNavMemberId: null,
    // Pending kick requests across the teacher's assignments, polled while
    // logged in (#1200), and whether the list opened from the menu is shown.
    teacherKickRequests: [],
    teacherKickListOpen: false,
    // Floating "課題の状況" panel (#1203).
    teacherPanelOpen: false,
    // A work the teacher opened from class management (#1990), for the bar above
    // the editor that goes back: {from: 'evaluation'|'assignment', seatNumber,
    // assignmentName}. Only the seat number and the assignment name — never the
    // student's name. Cleared when class management opens again, another project
    // is loaded or the teacher logs out. Memory only.
    teacherOpenedWork: null,
    // What the student was entering on the join screen (#4144): the join code typed so far, and
    // the seat selection on the way ({joinCode, selectedSeat}). The student modal sits in <GUI>,
    // which is made again when the window width switches PC <-> mobile, so its own state would be
    // lost; kept here, outside <GUI>, until the modal closes or the student joins. Memory only.
    studentJoinCodeDraft: '',
    studentSeatDraft: null,
    // Class management (hidden or shown) holds work that a logout would drop: grades
    // not exported / comments not returned / the AI running on the grading screen, or
    // comments not returned on the members tab (#1990). Mirrored by the teacher modal
    // so the menu bar's logout asks first. Memory only.
    teacherHasUnsavedWork: false,
    // Class management makes the standard assignments of a class or archives it, so it cannot move to
    // another screen (#5912). Mirrored by the teacher modal for what is shown over it. Memory only.
    teacherClassWorkRunning: false,
    // Bumped on a logout on purpose (not when the login expires), so the hidden
    // class management is dropped then and only then (#1990). Memory only.
    teacherLogoutCount: 0,
    // Student's "みんなの作品を見る" (#1210): the assignment's peer view setting
    // as last read from the server (null = not known yet; not persisted, so a
    // changed setting is picked up again) and whether the floating panel is shown.
    studentPeerView: null,
    studentPeerPanelOpen: false,
    // A class load of a mesh project asked for the mesh connection modal
    // (#1251); opened by ClassroomMeshConnectPrompt once no classroom modal
    // is in the way, then cleared so it is shown only once per load.
    meshConnectPending: false,
    // The class's generative AI as last told by join / verify-session (#1279).
    // Persisted with the session so the face is there again after a reload.
    studentGenai: normalizeStudentGenai(storedSession?.studentGenai),
    // The lesson tied to the joined assignment (EPIC #1592 / #1599), from the
    // assignment response (`lesson`, normalized; null = not a lesson
    // assignment). Persisted with the session so the menu-bar mark and the
    // lessons library band survive a reload until the next fetch.
    studentLesson: normalizeAssignmentLesson(storedSession?.studentLesson),
    // 「課題を提出する」 on the lesson screens asks the classroom modal to go
    // straight to the submit confirmation; consumed by ClassroomModal.
    studentSubmitRequested: false,
    // Where that request came from (menu_bar / drawer / lessons_library / lesson_clear), only
    // for the GA count of where students open the submission (#1831). Not persisted.
    studentSubmitFrom: null,
    // A submission is being sent (#1795). The menu bar's submit button is
    // disabled meanwhile so a second, concurrent submit cannot start. Not persisted.
    studentSubmitting: false,
    // The submission of this assignment loaded in this tab (submissionKey of
    // classroom-welcome-back.js), so the welcome back screen does not offer it
    // again (#1825). Memory only: never persisted, a reload forgets it.
    studentLoadedSubmission: null,
    // The open project was opened from outside instead of being the new
    // default project (#1825). Memory only.
    projectFromOutside: false,
    // The mark of the changes when the open project was last submitted (#5301,
    // lib/classroom-unsent-changes.js): moving to another assignment does not ask while nothing changed
    // since. Kept on a move (the open project is still the one submitted), dropped on leaving the class;
    // a load of another project makes it stale. Memory only: a reload also drops the project.
    submittedWorkMark: null,
    // What the open project is, for the look back screen (EPIC #5514, lib/classroom-open-work.js). Memory only.
    // `touched`: changed in a way told only to Redux (SET_PROJECT_CHANGED), which the mark does not show.
    // {mark, touched, madeFor}: unchanged since this mark, it is not something new made for the open assignment,
    // unless that is `madeFor` (moved away with the work, and came back).
    // Kept on leaving the class: the next student on a shared PC is not offered it as an own work.
    studentWorkBase: null,
    // {mark, touched, classroomId, submittedAt}: at this mark, it is the work submitted there.
    studentWorkOrigin: null,
    // {mark, touched, classroomId, from, to}: sent, but the answer did not arrive (server times in ms).
    studentPendingSubmission: null,
    // The name the student wrote for the open project (EPIC #5545, lib/classroom-work-name.js), or null: {name, seat}.
    // `seat` ({classroomId, seatNumber}) is set when the seat was lost while submitting: joining the same seat again
    // keeps the name. Memory only.
    studentWorkName: null,
    // The assignment moved to (or reopened) from a round of the look back screen: once its work is submitted,
    // the student goes back to that round. Memory only.
    reflectionReturnId: null,
    // The page opened with a held session, and whether to show the welcome back screen by itself is
    // not decided yet (#4531, ClassroomWelcomeBackAutoOpen). Once per page: decided, or the student
    // opened the classroom screen first, it never comes back until a reload. Memory only.
    welcomeBackPending: !!storedSession,
    // The student modal shown now was opened by itself (GA: welcome_view `via`). Memory only.
    modalOpenedAutomatically: false,
    // What was read before opening it, so the modal does not ask again and its main button can be
    // pressed at once ({sessionToken, session, continuable, assignment, classAssignments}). Used once.
    welcomeBackPrecheck: null,
    // The 「提出しよう」 balloon under the menu bar's submit button is due (#1835).
    // Decided by ClassroomSubmitReminder (lib/classroom-submit-reminder.js);
    // the balloon, the drawer and the dot on ☰ only read it. Memory only.
    submitReminderVisible: false,
    // Each dismissal (×, a click outside, the submit button) bumps the count so
    // ClassroomSubmitReminder records the time; the reason is for #1831's GA.
    submitReminderDismissCount: 0,
    submitReminderDismissReason: null,
};

// The name written for the work goes with the session, except when the seat was lost while submitting. Clearing again
// without a session (「参加しなおす」 of the alert) changes nothing.
const workNameAfterSession = ({ studentWorkName, sessionToken, classroomId, seatNumber }, { keepWorkName }) => {
    if (!studentWorkName || !sessionToken) return studentWorkName;
    return keepWorkName ? { ...studentWorkName, seat: { classroomId, seatNumber } } : null;
};

const NO_STUDENT_DRAFTS = { studentJoinCodeDraft: '', studentSeatDraft: null };

const reducer = (state, action) => {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case OPEN_MODAL:
            return {
                ...state,
                modalVisible: true,
                welcomeBackPending: false,
                modalOpenedAutomatically: !!action.automatic,
                welcomeBackPrecheck: action.precheck || null,
            };
        case CLOSE_MODAL:
            return {
                ...state,
                modalVisible: false,
                modalOpenedAutomatically: false,
                welcomeBackPrecheck: null,
                ...NO_STUDENT_DRAFTS,
            };
        case SETTLE_WELCOME_BACK:
            return state.welcomeBackPending ? { ...state, welcomeBackPending: false } : state;
        case CLEAR_WELCOME_BACK_PRECHECK:
            return state.welcomeBackPrecheck ? { ...state, welcomeBackPrecheck: null } : state;
        case OPEN_TEACHER_MODAL:
            // Back in class management: the bar to go back has done its job (#1990).
            return { ...state, teacherModalVisible: true, teacherModalOpened: true, teacherOpenedWork: null };
        case CLOSE_TEACHER_MODAL:
            return { ...state, teacherModalVisible: false };
        case SET_SESSION: {
            const session = {
                role: action.role,
                classroomId: action.classroomId,
                className: action.className,
                classYear: studentClassYearOf(action),
                groupId: action.groupId || null,
                assignmentName: action.assignmentName,
                joinCode: action.joinCode,
                seatNumber: action.seatNumber,
                memberId: action.memberId,
                sessionToken: action.sessionToken,
                joinedAt: action.joinedAt || new Date().toISOString(),
                startedBefore: action.startedBefore === true,
                // Another class has its own setting; join / verify-session tells it.
                studentGenai:
                    action.classroomId === state.classroomId ? state.studentGenai : normalizeStudentGenai(null),
                rubyteeEnabled: action.rubyteeEnabled === true,
                playShareEnabled: action.playShareEnabled === true,
                // Moving to another assignment keeps what is shown; joining again starts with nothing (the server
                // compares the seat's joinedAt in the same way).
                studentPlayShare:
                    action.moved || action.sessionToken === state.sessionToken ? state.studentPlayShare : null,
            };
            if (action.role === 'student' && action.sessionToken) {
                saveSession({
                    ...session,
                    studentLesson: action.classroomId === state.classroomId ? state.studentLesson : null,
                });
            }
            if (action.classroomId !== state.classroomId) {
                // Another assignment has its own lesson; the assignment response tells it.
                return {
                    ...state,
                    ...session,
                    studentPeerView: null,
                    studentPeerPanelOpen: false,
                    studentLesson: null,
                    // The previous assignment's submission is not this one's (#1792):
                    // the status is read again from the server for the new assignment.
                    submissionStatus: null,
                    lastSubmittedAt: null,
                    studentLoadedSubmission: null,
                    reflectionReturnId: null,
                    ...NO_STUDENT_DRAFTS,
                };
            }
            // Joined (or the session was told again): nothing is being entered any more (#4144).
            return { ...state, ...session, ...NO_STUDENT_DRAFTS };
        }
        case CLEAR_SESSION:
            clearStoredSession();
            return {
                ...state,
                role: null,
                classroomId: null,
                className: null,
                classYear: null,
                groupId: null,
                assignmentName: null,
                joinCode: null,
                seatNumber: null,
                memberId: null,
                sessionToken: null,
                joinedAt: null,
                startedBefore: false,
                submissionStatus: null,
                lastSubmittedAt: null,
                rubyteeEnabled: false,
                playShareEnabled: false,
                studentPlayShare: null,
                playShareModalOpen: false,
                submissionThumbnail: null,
                reloginRequested: false,
                studentPeerView: null,
                studentPeerPanelOpen: false,
                meshConnectPending: false,
                studentGenai: normalizeStudentGenai(null),
                studentLesson: null,
                studentSubmitRequested: false,
                studentSubmitFrom: null,
                studentSubmitting: false,
                studentLoadedSubmission: null,
                submittedWorkMark: null,
                studentWorkOrigin: null,
                studentPendingSubmission: null,
                studentWorkName: workNameAfterSession(state, action),
                reflectionReturnId: null,
                welcomeBackPending: false,
                welcomeBackPrecheck: null,
                submitReminderVisible: false,
            };
        case SET_SUBMISSION_THUMBNAIL:
            return { ...state, submissionThumbnail: action.submissionThumbnail };
        case CLEAR_SUBMISSION_THUMBNAIL:
            return { ...state, submissionThumbnail: null };
        case SET_SUBMISSION_STATUS: {
            const updates = {
                submissionStatus: action.submissionStatus,
                // No submission (the server says none) has no submitted time either (#1795).
                lastSubmittedAt: action.submissionStatus ? action.lastSubmittedAt || state.lastSubmittedAt : null,
            };
            // Persist to localStorage
            if (state.role === 'student' && state.sessionToken) {
                saveSession({ ...state, ...updates });
            }
            return { ...state, ...updates };
        }
        case SET_RUBYTEE_ENABLED: {
            const updates = { rubyteeEnabled: action.enabled === true };
            if (state.role === 'student' && state.sessionToken) {
                saveSession({ ...state, ...updates });
            }
            return { ...state, ...updates };
        }
        case SET_PLAY_SHARE_ENABLED: {
            const enabled = action.enabled === true;
            // Turned off: the server never opens what was shown before, even when it is turned on again.
            const updates = { playShareEnabled: enabled, studentPlayShare: enabled ? state.studentPlayShare : null };
            if (state.role === 'student' && state.sessionToken) {
                saveSession({ ...state, ...updates });
            }
            return { ...state, ...updates };
        }
        case SET_TEACHER_PLAY_SHARE_ENABLED:
            if (!state.teacherPlaySource || state.teacherPlaySource.enabled === action.enabled) return state;
            return { ...state, teacherPlaySource: { ...state.teacherPlaySource, enabled: action.enabled } };
        case CLEAR_TEACHER_PLAY_SOURCE:
            return state.teacherPlaySource ? { ...state, teacherPlaySource: null } : state;
        case SET_PLAY_SHARE: {
            if (action.role === 'teacher') return { ...state, teacherPlayShare: action.share };
            const updates = { studentPlayShare: action.share };
            if (state.role === 'student' && state.sessionToken) {
                saveSession({ ...state, ...updates });
            }
            return { ...state, ...updates };
        }
        case OPEN_PLAY_SHARE_MODAL:
            return { ...state, playShareModalOpen: true };
        case CLOSE_PLAY_SHARE_MODAL:
            return { ...state, playShareModalOpen: false };
        case REQUEST_RELOGIN:
            return { ...state, reloginRequested: true };
        case SET_TEACHER_SELECTION: {
            const selection = {
                classroomId: action.classroomId,
                joinCode: action.joinCode,
                className: action.className || null,
                assignmentName: action.assignmentName || null,
            };
            return { ...state, teacherSelection: selection };
        }
        case CLEAR_TEACHER_SELECTION:
            return { ...state, teacherSelection: null };
        case SET_TEACHER_LOGGED_IN:
            if (action.loggedIn) return { ...state, teacherLoggedIn: true };
            return {
                ...state,
                teacherLoggedIn: false,
                teacherUnreadCount: 0,
                teacherLastSelection: null,
                teacherNavTarget: null,
                teacherNavMemberId: null,
                teacherKickRequests: [],
                teacherKickListOpen: false,
                teacherPanelOpen: false,
            };
        case SET_TEACHER_UNREAD_COUNT:
            return { ...state, teacherUnreadCount: action.unreadCount || 0 };
        case SET_TEACHER_LAST_SELECTION:
            return { ...state, teacherLastSelection: action.selection };
        case REQUEST_TEACHER_NAVIGATION:
            return {
                ...state,
                teacherModalVisible: true,
                teacherModalOpened: true,
                teacherNavTarget: action.target,
                teacherNavMemberId: action.memberId || null,
                teacherOpenedWork: null,
            };
        case CLEAR_TEACHER_NAVIGATION:
            return { ...state, teacherNavTarget: null, teacherNavMemberId: null };
        case SET_TEACHER_OPENED_WORK:
            return { ...state, teacherOpenedWork: action.work, teacherPlaySource: action.playSource };
        case TEACHER_LOGGED_OUT:
            // The work opened from class management and the hidden screen go with
            // the logout. An expired login (SET_TEACHER_LOGGED_IN false) keeps them.
            return {
                ...state,
                teacherOpenedWork: null,
                teacherPlaySource: null,
                teacherPlayShare: null,
                teacherHasUnsavedWork: false,
                teacherLogoutCount: state.teacherLogoutCount + 1,
                // A hidden screen is dropped (ClassroomTeacherModalHost unmounts it); a shown one stays.
                teacherModalOpened: state.teacherModalVisible,
            };
        case SET_TEACHER_HAS_UNSAVED_WORK:
            return state.teacherHasUnsavedWork === action.unsaved
                ? state
                : { ...state, teacherHasUnsavedWork: action.unsaved };
        case SET_TEACHER_CLASS_WORK_RUNNING:
            return state.teacherClassWorkRunning === action.running
                ? state
                : { ...state, teacherClassWorkRunning: action.running };
        case CLEAR_TEACHER_OPENED_WORK:
            return state.teacherOpenedWork ? { ...state, teacherOpenedWork: null } : state;
        case SET_TEACHER_KICK_REQUESTS:
            return { ...state, teacherKickRequests: action.requests || [] };
        case REMOVE_TEACHER_KICK_REQUEST: {
            // Approving frees the seat and the backend deletes every request
            // for it, so the seat's other requests go too (not just this one).
            const { seat } = action;
            const sameSeat = (r) => !!seat && r.classroomId === seat.classroomId && r.seatNumber === seat.seatNumber;
            return {
                ...state,
                teacherKickRequests: state.teacherKickRequests.filter(
                    (r) => r.requestId !== action.requestId && !sameSeat(r),
                ),
            };
        }
        case OPEN_TEACHER_KICK_LIST:
            return { ...state, teacherKickListOpen: true };
        case CLOSE_TEACHER_KICK_LIST:
            return { ...state, teacherKickListOpen: false };
        case OPEN_TEACHER_PANEL:
            return { ...state, teacherPanelOpen: true };
        case CLOSE_TEACHER_PANEL:
            return { ...state, teacherPanelOpen: false };
        case SET_STUDENT_PEER_VIEW:
            return { ...state, studentPeerView: action.peerView || null };
        case OPEN_STUDENT_PEER_PANEL:
            return { ...state, studentPeerPanelOpen: true };
        case CLOSE_STUDENT_PEER_PANEL:
            return { ...state, studentPeerPanelOpen: false };
        case REQUEST_MESH_CONNECT:
            return { ...state, meshConnectPending: true };
        case CLEAR_MESH_CONNECT_REQUEST:
            return { ...state, meshConnectPending: false };
        case SET_STUDENT_GENAI: {
            const studentGenai = normalizeStudentGenai(action.genai);
            if (state.role === 'student' && state.sessionToken) {
                saveSession({ ...state, studentGenai });
            }
            return { ...state, studentGenai };
        }
        case SET_STUDENT_LESSON: {
            const studentLesson = normalizeAssignmentLesson(action.lesson);
            if (state.role === 'student' && state.sessionToken) {
                saveSession({ ...state, studentLesson });
            }
            return { ...state, studentLesson };
        }
        case REQUEST_STUDENT_SUBMIT:
            return {
                ...state,
                modalVisible: true,
                welcomeBackPending: false,
                studentSubmitRequested: true,
                studentSubmitFrom: action.from || null,
            };
        case CLEAR_STUDENT_SUBMIT_REQUEST:
            return state.studentSubmitRequested
                ? { ...state, studentSubmitRequested: false, studentSubmitFrom: null }
                : state;
        case SET_STUDENT_SUBMITTING:
            return { ...state, studentSubmitting: !!action.submitting };
        case SET_SUBMIT_REMINDER_VISIBLE:
            return state.submitReminderVisible === !!action.visible
                ? state
                : { ...state, submitReminderVisible: !!action.visible };
        case SET_STUDENT_JOIN_CODE_DRAFT:
            if (state.studentJoinCodeDraft === action.code) return state;
            return { ...state, studentJoinCodeDraft: action.code };
        case SET_STUDENT_SEAT_DRAFT:
            return { ...state, studentSeatDraft: action.draft };
        case DISMISS_SUBMIT_REMINDER:
            if (!state.submitReminderVisible) return state;
            return {
                ...state,
                submitReminderVisible: false,
                submitReminderDismissCount: state.submitReminderDismissCount + 1,
                submitReminderDismissReason: action.reason || null,
            };
        case MARK_STUDENT_PROJECT_LOADED:
            return {
                ...state,
                projectFromOutside: true,
                studentLoadedSubmission: action.submissionKey || state.studentLoadedSubmission,
            };
        case SET_SUBMITTED_WORK_MARK:
            return { ...state, submittedWorkMark: action.mark || null };
        case SET_STUDENT_WORK: {
            const { mark, classroomId, submittedAt, madeFor } = action;
            const work = { mark, touched: false };
            if (!classroomId) return { ...state, studentWorkBase: madeFor ? { ...work, madeFor } : work };
            return {
                ...state,
                studentWorkBase: work,
                studentWorkOrigin: { ...work, classroomId, submittedAt },
                studentPendingSubmission: null,
            };
        }
        case SET_PENDING_SUBMISSION:
            return { ...state, studentPendingSubmission: { ...action.pending, touched: false } };
        case SET_STUDENT_WORK_NAME: {
            const name = action.name || '';
            // The assignment's own name is not a written one, also after moving to another assignment.
            const written = name.trim() && name.trim() !== (state.assignmentName || '').trim();
            return {
                ...state,
                studentWorkName: written ? { name, seat: state.studentWorkName?.seat || null } : null,
            };
        }
        case PROJECT_LOADED_ACTION:
            return state.studentWorkName && !action.restored ? { ...state, studentWorkName: null } : state;
        case SET_REFLECTION_RETURN:
            return state.reflectionReturnId === action.classroomId
                ? state
                : { ...state, reflectionReturnId: action.classroomId };
        case SET_PROJECT_CHANGED_ACTION: {
            const touched = !!action.changed;
            const touch = (work) => (work && work.touched !== touched ? { ...work, touched } : work);
            const next = {
                submittedWorkMark: touched ? null : state.submittedWorkMark,
                studentWorkBase: touch(state.studentWorkBase),
                studentWorkOrigin: touch(state.studentWorkOrigin),
                studentPendingSubmission: touch(state.studentPendingSubmission),
            };
            return Object.keys(next).every((key) => next[key] === state[key]) ? state : { ...state, ...next };
        }
        default:
            if (PROJECT_FROM_DEFAULT_ACTIONS.includes(action.type)) {
                return state.projectFromOutside ? { ...state, projectFromOutside: false } : state;
            }
            if (PROJECT_FROM_OUTSIDE_ACTIONS.includes(action.type)) {
                return state.projectFromOutside ? state : { ...state, projectFromOutside: true };
            }
            return state;
    }
};

const openClassroomModal = () => ({ type: OPEN_MODAL });
const closeClassroomModal = () => ({ type: CLOSE_MODAL });
/**
 * Show the welcome back screen by itself after the page opened (#4531).
 * @param {object} precheck - the answers read before opening ({sessionToken, session,
 *   continuable, assignment, classAssignments})
 * @returns {object} action
 */
const openWelcomeBackAutomatically = (precheck) => ({ type: OPEN_MODAL, automatic: true, precheck });
/**
 * Decided not to show the welcome back screen by itself (#4531): not again on this page.
 * @returns {object} action
 */
const settleWelcomeBack = () => ({ type: SETTLE_WELCOME_BACK });
const clearWelcomeBackPrecheck = () => ({ type: CLEAR_WELCOME_BACK_PRECHECK });
const openTeacherModal = () => ({ type: OPEN_TEACHER_MODAL });
const closeTeacherModal = () => ({ type: CLOSE_TEACHER_MODAL });

const setClassroomSession = ({
    role,
    classroomId,
    className,
    classYear,
    groupId,
    assignmentName,
    joinCode,
    seatNumber,
    memberId,
    sessionToken,
    joinedAt,
    startedBefore,
    rubyteeEnabled,
    playShareEnabled,
    moved = false,
}) => ({
    type: SET_SESSION,
    role,
    classroomId,
    className,
    classYear,
    groupId,
    assignmentName,
    joinCode,
    seatNumber,
    memberId,
    sessionToken,
    joinedAt,
    startedBefore,
    rubyteeEnabled,
    playShareEnabled,
    moved,
});

/**
 * The open project is not something new from here on (EPIC #5514): loaded from the class, moved with to another
 * assignment, or left behind. With `classroomId`, it is the work submitted there.
 * @param {object} work - the work
 * @param {?object} work.mark - workMarkOf of lib/classroom-open-work.js
 * @param {?string} [work.classroomId] - the assignment it was submitted to
 * @param {?string} [work.submittedAt] - when it was submitted (the server's time)
 * @param {?string} [work.madeFor] - moved with: the assignment it was made for (madeForOf)
 * @returns {object} action
 */
const setStudentWork = ({ mark, classroomId = null, submittedAt = null, madeFor = null }) => ({
    type: SET_STUDENT_WORK,
    mark,
    classroomId,
    submittedAt,
    madeFor,
});
/**
 * A submission was sent, but whether it arrived is not known (EPIC #5514).
 * @param {{mark: ?object, classroomId: string, from: number, to: number}} pending - the submission
 * @returns {object} action
 */
const setPendingSubmission = (pending) => ({ type: SET_PENDING_SUBMISSION, pending });
/**
 * The round of the look back screen to go back to after submitting (EPIC #5514).
 * @param {?string} classroomId - the assignment of the round, or null to forget it
 * @returns {object} action
 */
const setReflectionReturn = (classroomId) => ({ type: SET_REFLECTION_RETURN, classroomId: classroomId || null });

/**
 * The name the student wrote for the open project (EPIC #5545), or null when it has none.
 * @param {?string} name - the name
 * @returns {object} action
 */
const setStudentWorkName = (name) => ({ type: SET_STUDENT_WORK_NAME, name });

/**
 * @param {object} [options] - options
 * @param {boolean} [options.keepWorkName] - the seat was lost while submitting: keep the name written for the work
 *   until the student joins again (EPIC #5545)
 * @returns {object} action
 */
const clearClassroomSession = ({ keepWorkName = false } = {}) => ({
    type: CLEAR_SESSION,
    ...(keepWorkName ? { keepWorkName } : {}),
});
const requestRelogin = () => ({ type: REQUEST_RELOGIN });

const setSubmissionStatus = (submissionStatus, lastSubmittedAt) => ({
    type: SET_SUBMISSION_STATUS,
    submissionStatus,
    lastSubmittedAt,
});

const setSubmissionThumbnail = (submissionThumbnail) => ({
    type: SET_SUBMISSION_THUMBNAIL,
    submissionThumbnail,
});

const clearSubmissionThumbnail = () => ({ type: CLEAR_SUBMISSION_THUMBNAIL });

const setTeacherSelection = ({ classroomId, joinCode, className, assignmentName }) => ({
    type: SET_TEACHER_SELECTION,
    classroomId,
    joinCode,
    className,
    assignmentName,
});

const clearTeacherSelection = () => ({ type: CLEAR_TEACHER_SELECTION });

const setTeacherLoggedIn = (loggedIn) => ({ type: SET_TEACHER_LOGGED_IN, loggedIn: !!loggedIn });
const setTeacherUnreadCount = (unreadCount) => ({ type: SET_TEACHER_UNREAD_COUNT, unreadCount });
const setTeacherLastSelection = (selection) => ({ type: SET_TEACHER_LAST_SELECTION, selection });
/**
 * Ask the teacher modal to open at `target` (#1199).
 * @param {string} target - 'current-assignment' | 'class-list' | 'notifications'
 * @param {?string} [memberId] - with 'current-assignment', the member to show (#1203)
 * @returns {object} action
 */
const requestTeacherNavigation = (target, memberId = null) => ({
    type: REQUEST_TEACHER_NAVIGATION,
    target,
    memberId,
});
const clearTeacherNavigation = () => ({ type: CLEAR_TEACHER_NAVIGATION });
/**
 * Remember the work the teacher opened from class management (#1990), for the
 * bar above the editor. Only the seat number and the assignment name are kept.
 * `playSource` tells where to show it on a phone from (EPIC #5707); it stays after going back to class management.
 * @param {{from: string, seatNumber: ?number, assignmentName: ?string, playSource: ?{classroomId: string,
 *   groupId: ?string, projectName: ?string}}} work - the opened work
 * @returns {object} action
 */
const setTeacherOpenedWork = (work) => ({
    type: SET_TEACHER_OPENED_WORK,
    work: work
        ? {
              from: work.from === 'evaluation' ? 'evaluation' : 'assignment',
              seatNumber: typeof work.seatNumber === 'number' ? work.seatNumber : null,
              assignmentName: work.assignmentName || null,
          }
        : null,
    playSource:
        work && work.playSource && work.playSource.classroomId
            ? {
                  classroomId: work.playSource.classroomId,
                  groupId: work.playSource.groupId || null,
                  seatNumber: work.seatNumber || null,
                  projectName: work.playSource.projectName || null,
                  assignmentName: work.assignmentName || null,
                  enabled: false,
              }
            : null,
});
const clearTeacherOpenedWork = () => ({ type: CLEAR_TEACHER_OPENED_WORK });
const setTeacherHasUnsavedWork = (unsaved) => ({ type: SET_TEACHER_HAS_UNSAVED_WORK, unsaved: !!unsaved });
const setTeacherClassWorkRunning = (running) => ({ type: SET_TEACHER_CLASS_WORK_RUNNING, running: !!running });
/**
 * The teacher logged out on purpose (#1990): drop the hidden class management
 * and the bar above the editor. Not for an expired login.
 * @returns {object} action
 */
const teacherLoggedOut = () => ({ type: TEACHER_LOGGED_OUT });
const setTeacherKickRequests = (requests) => ({ type: SET_TEACHER_KICK_REQUESTS, requests });
/**
 * Drop a handled kick request from the teacher's pending list (#1200).
 * @param {string} requestId - the handled request
 * @param {{classroomId: string, seatNumber: number}} [seat] - when approved, the
 *   freed seat: its other requests are removed too
 * @returns {object} action
 */
const removeTeacherKickRequest = (requestId, seat = null) => ({ type: REMOVE_TEACHER_KICK_REQUEST, requestId, seat });
const openTeacherKickList = () => ({ type: OPEN_TEACHER_KICK_LIST });
const closeTeacherKickList = () => ({ type: CLOSE_TEACHER_KICK_LIST });
const openTeacherPanel = () => ({ type: OPEN_TEACHER_PANEL });
const closeTeacherPanel = () => ({ type: CLOSE_TEACHER_PANEL });
/**
 * @param {?string} peerView - the assignment's peer view setting read from the server
 * @returns {object} action
 */
const setStudentPeerView = (peerView) => ({ type: SET_STUDENT_PEER_VIEW, peerView });
const openStudentPeerPanel = () => ({ type: OPEN_STUDENT_PEER_PANEL });
const closeStudentPeerPanel = () => ({ type: CLOSE_STUDENT_PEER_PANEL });
const requestMeshConnect = () => ({ type: REQUEST_MESH_CONNECT });
/**
 * A class load (starter / submission) replaced the open project (#1825).
 * @param {?string} submissionKey - key of this assignment's submission when it was the one loaded
 * @returns {object} action
 */
const markStudentProjectLoaded = (submissionKey = null) => ({ type: MARK_STUDENT_PROJECT_LOADED, submissionKey });
/**
 * The open project was submitted (#5301).
 * @param {?object} mark - submittedWorkMarkOf (lib/classroom-unsent-changes.js)
 * @returns {object} action
 */
const setSubmittedWorkMark = (mark) => ({ type: SET_SUBMITTED_WORK_MARK, mark });
const clearMeshConnectRequest = () => ({ type: CLEAR_MESH_CONNECT_REQUEST });
/**
 * @param {?object} genai - `genai` of the join / verify-session response (#1275)
 * @returns {object} action
 */
const setStudentGenai = (genai) => ({ type: SET_STUDENT_GENAI, genai });

/**
 * Follow the class's Rubytee setting read again from verify-session (#1278).
 * @param {boolean} enabled - `rubytee.enabled` of the student's class
 * @returns {object} action
 */
const setRubyteeEnabled = (enabled) => ({ type: SET_RUBYTEE_ENABLED, enabled: enabled === true });

/**
 * Follow the class's 「作品をスマホで見せる」 setting read from join / verify-session (EPIC #5707).
 * @param {boolean} enabled - `playShare.enabled` of the student's class
 * @returns {object} action
 */
const setPlayShareEnabled = (enabled) => ({ type: SET_PLAY_SHARE_ENABLED, enabled: enabled === true });

/**
 * The same setting, of the class of the work the teacher opened.
 * @param {boolean} enabled - `playShare.enabled` of that class
 * @returns {object} action
 */
const setTeacherPlayShareEnabled = (enabled) => ({
    type: SET_TEACHER_PLAY_SHARE_ENABLED,
    enabled: enabled === true,
});
/**
 * Another project was loaded over the student's work the teacher opened.
 * @returns {object} action
 */
const clearTeacherPlaySource = () => ({ type: CLEAR_TEACHER_PLAY_SOURCE });

/**
 * Remember what is shown on phones now, or that nothing is.
 * @param {string} role - 'student' / 'teacher'
 * @param {?{shareId: string, code: string, projectName: string, expiresAt: string, work: (string|undefined)}} share -
 *   what is shown. A teacher's has the `work` of selectPlaySource
 * @returns {object} action
 */
const setPlayShare = (role, share) => ({ type: SET_PLAY_SHARE, role, share: share || null });
const openPlayShareModal = () => ({ type: OPEN_PLAY_SHARE_MODAL });
const closePlayShareModal = () => ({ type: CLOSE_PLAY_SHARE_MODAL });

/**
 * Remember the lesson tied to the joined assignment (EPIC #1592 / #1599).
 * @param {?object} lesson - `lesson` of the assignment response (null = none)
 * @returns {object} action
 */
const setStudentLesson = (lesson) => ({ type: SET_STUDENT_LESSON, lesson: lesson || null });

/**
 * 「課題を提出する」 from the lesson screens: open the classroom modal on the
 * submit confirmation (#1599).
 * @param {?string} [from] - where it was pressed, for the GA count only (#1831):
 *   menu_bar / drawer / lessons_library / lesson_clear
 * @returns {object} action
 */
const requestStudentSubmit = (from = null) => ({ type: REQUEST_STUDENT_SUBMIT, from });
const clearStudentSubmitRequest = () => ({ type: CLEAR_STUDENT_SUBMIT_REQUEST });
const setStudentSubmitting = (submitting) => ({ type: SET_STUDENT_SUBMITTING, submitting: !!submitting });

/**
 * Show or hide the 「提出しよう」 balloon (#1835). Only ClassroomSubmitReminder
 * dispatches this; hiding it here is not a dismissal (e.g. a modal opened).
 * @param {boolean} visible - whether the balloon is due
 * @returns {object} action
 */
const setSubmitReminderVisible = (visible) => ({ type: SET_SUBMIT_REMINDER_VISIBLE, visible: !!visible });

/**
 * The student dismissed the 「提出しよう」 balloon (#1835): it comes back 10 minutes later.
 * Ignored while the balloon is not shown.
 * @param {string} reason - 'close' (×), 'outside' (another action) or 'submit' (the submit button)
 * @returns {object} action
 */
const dismissSubmitReminder = (reason) => ({ type: DISMISS_SUBMIT_REMINDER, reason });
/**
 * The join code the student has typed so far on the join screen (#4144).
 * @param {string} code - the code typed so far
 * @returns {object} the action
 */
const setStudentJoinCodeDraft = (code) => ({ type: SET_STUDENT_JOIN_CODE_DRAFT, code: code || '' });
/**
 * The seat selection the student is on (#4144), or null when not on it.
 * @param {?{joinCode: string, selectedSeat: ?number}} draft - the looked-up code and the picked seat
 * @returns {object} the action
 */
const setStudentSeatDraft = (draft) => ({ type: SET_STUDENT_SEAT_DRAFT, draft: draft || null });

/**
 * Rubytee is offered only to a student who has joined a class whose teacher
 * turned it on (#1278). A teacher who has a class open is not offered it:
 * requests are recorded per seat and a teacher has none — to see what the
 * students get, the teacher joins the class as a student.
 * @param {object} state - root redux state
 * @returns {boolean} whether the student is offered 「ルビティーにまかせる」
 */
const selectRubyteeAvailable = (state) => {
    const classroom = state.scratchGui.classroom;
    return classroom.role === 'student' && !!classroom.sessionToken && classroom.rubyteeEnabled === true;
};

/**
 * Who can show the open project on a phone, and from which assignment (EPIC #5707): a teacher with a student's
 * work opened from class management, or a student, when the class's setting is on. While a student's work is
 * open, it is never offered as a work of the seat joined in the same browser.
 * A teacher opens the works of many students one after another, often with the same name (the assignment's):
 * `share` is only what is shown of this student's work, never another student's QR code.
 * @param {object} state - root redux state
 * @returns {?{role: string, classroomId: string, projectName: ?string, assignmentName: ?string, share: ?object,
 *   work: (string|undefined)}} null when it is not offered. `projectName` is the name the student wrote, `work` whose
 *   work the teacher opened
 */
const selectPlaySource = (state) => {
    const classroom = state.scratchGui.classroom;
    if (!classroom) return null;
    const opened = classroom.teacherPlaySource;
    if (opened) {
        if (!classroom.teacherLoggedIn || !opened.enabled) return null;
        const { classroomId, seatNumber, projectName, assignmentName } = opened;
        const work = `${classroomId}#${seatNumber}`;
        const shown = classroom.teacherPlayShare;
        const share = shown && shown.work === work ? shown : null;
        return { role: 'teacher', classroomId, projectName, assignmentName, work, share };
    }
    if (classroom.role !== 'student' || !classroom.sessionToken || !classroom.playShareEnabled) return null;
    return {
        role: 'student',
        classroomId: classroom.classroomId,
        projectName: classroom.studentWorkName?.name || null,
        assignmentName: classroom.assignmentName,
        share: classroom.studentPlayShare,
    };
};

/**
 * Whether the user has joined a class as a student.
 * @param {object} state - root redux state
 * @returns {boolean} true while joined as a student
 */
const selectIsStudentInClass = (state) => {
    const classroom = state.scratchGui.classroom;
    return Boolean(classroom && classroom.role === 'student' && classroom.sessionToken);
};

/**
 * The lesson of the assignment the student has joined (#1599); null when not
 * joined as a student or the assignment has no lesson.
 * @param {object} state - root redux state
 * @returns {?object} normalized lesson setting (lib/lessons/assignment-progress.js)
 */
const selectStudentLesson = (state) => {
    if (!selectIsStudentInClass(state)) return null;
    return state.scratchGui.classroom.studentLesson || null;
};

export default reducer;
export {
    initialState as classroomInitialState,
    openClassroomModal,
    closeClassroomModal,
    openTeacherModal,
    closeTeacherModal,
    setClassroomSession,
    clearClassroomSession,
    requestRelogin,
    setSubmissionStatus,
    setSubmissionThumbnail,
    clearSubmissionThumbnail,
    setTeacherSelection,
    clearTeacherSelection,
    setTeacherLoggedIn,
    setTeacherUnreadCount,
    setTeacherLastSelection,
    requestTeacherNavigation,
    clearTeacherNavigation,
    setTeacherOpenedWork,
    clearTeacherOpenedWork,
    setTeacherHasUnsavedWork,
    setTeacherClassWorkRunning,
    teacherLoggedOut,
    setTeacherKickRequests,
    removeTeacherKickRequest,
    openTeacherKickList,
    closeTeacherKickList,
    openTeacherPanel,
    closeTeacherPanel,
    setStudentPeerView,
    openStudentPeerPanel,
    closeStudentPeerPanel,
    requestMeshConnect,
    clearMeshConnectRequest,
    markStudentProjectLoaded,
    setSubmittedWorkMark,
    setStudentWork,
    setStudentWorkName,
    setPendingSubmission,
    setReflectionReturn,
    setStudentGenai,
    setRubyteeEnabled,
    setPlayShareEnabled,
    setTeacherPlayShareEnabled,
    clearTeacherPlaySource,
    setPlayShare,
    openPlayShareModal,
    closePlayShareModal,
    selectPlaySource,
    setStudentLesson,
    requestStudentSubmit,
    clearStudentSubmitRequest,
    setStudentSubmitting,
    setSubmitReminderVisible,
    dismissSubmitReminder,
    setStudentJoinCodeDraft,
    setStudentSeatDraft,
    openWelcomeBackAutomatically,
    settleWelcomeBack,
    clearWelcomeBackPrecheck,
    selectRubyteeAvailable,
    selectIsStudentInClass,
    selectStudentLesson,
    STORAGE_KEY as CLASSROOM_SESSION_STORAGE_KEY,
    SET_SESSION as CLASSROOM_SET_SESSION,
    SET_TEACHER_LOGGED_IN as CLASSROOM_SET_TEACHER_LOGGED_IN,
};
