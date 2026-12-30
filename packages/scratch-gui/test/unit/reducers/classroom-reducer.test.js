import reducer, {
    classroomInitialState,
    openClassroomModal,
    closeClassroomModal,
    setClassroomSession,
    clearClassroomSession,
    setSubmissionStatus,
    setStudentSubmitting,
    setSubmissionThumbnail,
    clearSubmissionThumbnail,
    setTeacherSelection,
    clearTeacherSelection,
    setTeacherLoggedIn,
    setTeacherUnreadCount,
    setTeacherLastSelection,
    requestTeacherNavigation,
    clearTeacherNavigation,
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
    setStudentGenai,
    setRubyteeEnabled,
    selectRubyteeAvailable,
    setStudentLesson,
    requestStudentSubmit,
    clearStudentSubmitRequest,
    selectStudentLesson,
    markStudentProjectLoaded,
    setSubmitReminderVisible,
    dismissSubmitReminder,
    openTeacherModal,
    closeTeacherModal,
    teacherLoggedOut,
    setStudentJoinCodeDraft,
    setStudentSeatDraft,
    openWelcomeBackAutomatically,
    settleWelcomeBack,
    clearWelcomeBackPrecheck,
    setPendingSubmission,
    setReflectionReturn,
    setStudentWork,
    setSubmittedWorkMark,
} from '../../../src/reducers/classroom';
import { setProjectChanged, setProjectUnchanged } from '../../../src/reducers/project-changed';

const STORAGE_KEY = 'smalruby:classroom';

describe('classroom reducer', () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
    });

    test('should return initial state', () => {
        const state = reducer(undefined, { type: 'UNKNOWN' });
        expect(state.modalVisible).toBe(false);
        expect(state.role).toBeNull();
        expect(state.classroomId).toBeNull();
    });

    test('should open modal', () => {
        const state = reducer(classroomInitialState, openClassroomModal());
        expect(state.modalVisible).toBe(true);
    });

    test('should close modal', () => {
        const openState = { ...classroomInitialState, modalVisible: true };
        const state = reducer(openState, closeClassroomModal());
        expect(state.modalVisible).toBe(false);
    });

    test('should set session', () => {
        const session = {
            role: 'student',
            classroomId: 'class-123',
            className: '2年A組',
            joinCode: 'ABC234',
            seatNumber: 5,
            memberId: 'seat-05',
            sessionToken: 'token-abc',
        };
        const state = reducer(classroomInitialState, setClassroomSession(session));
        expect(state.role).toBe('student');
        expect(state.classroomId).toBe('class-123');
        expect(state.className).toBe('2年A組');
        expect(state.seatNumber).toBe(5);
        expect(state.sessionToken).toBe('token-abc');
    });

    test('should clear session', () => {
        const withSession = {
            ...classroomInitialState,
            role: 'student',
            classroomId: 'class-123',
            sessionToken: 'token-abc',
        };
        const state = reducer(withSession, clearClassroomSession());
        expect(state.role).toBeNull();
        expect(state.classroomId).toBeNull();
        expect(state.sessionToken).toBeNull();
    });

    test('should preserve modal visibility when setting session', () => {
        const openState = { ...classroomInitialState, modalVisible: true };
        const state = reducer(
            openState,
            setClassroomSession({
                role: 'student',
                classroomId: 'class-123',
                className: '2年A組',
                seatNumber: 1,
                memberId: 'seat-01',
                sessionToken: 'token',
            }),
        );
        expect(state.modalVisible).toBe(true);
        expect(state.role).toBe('student');
    });

    test('should set submission status to submitted', () => {
        const state = reducer(classroomInitialState, setSubmissionStatus('submitted', '2026-04-04T10:00:00Z'));
        expect(state.submissionStatus).toBe('submitted');
        expect(state.lastSubmittedAt).toBe('2026-04-04T10:00:00Z');
    });

    test('should set submission status to returned while preserving lastSubmittedAt', () => {
        const withSubmission = {
            ...classroomInitialState,
            submissionStatus: 'submitted',
            lastSubmittedAt: '2026-04-04T10:00:00Z',
        };
        const state = reducer(withSubmission, setSubmissionStatus('returned'));
        expect(state.submissionStatus).toBe('returned');
        expect(state.lastSubmittedAt).toBe('2026-04-04T10:00:00Z');
    });

    test('should clear submission status when clearing session', () => {
        const withSubmission = {
            ...classroomInitialState,
            role: 'student',
            sessionToken: 'token',
            submissionStatus: 'submitted',
            lastSubmittedAt: '2026-04-04T10:00:00Z',
        };
        const state = reducer(withSubmission, clearClassroomSession());
        expect(state.submissionStatus).toBeNull();
        expect(state.lastSubmittedAt).toBeNull();
    });

    // #1795: the server says there is no submission (another seat holder, a new device).
    test('SET_SUBMISSION_STATUS with null clears the submitted time too', () => {
        const submitted = reducer(classroomInitialState, setSubmissionStatus('submitted', '2026-04-04T10:00:00Z'));
        const state = reducer(submitted, setSubmissionStatus(null, null));
        expect(state.submissionStatus).toBeNull();
        expect(state.lastSubmittedAt).toBeNull();
    });

    test('SET_STUDENT_SUBMITTING toggles studentSubmitting, CLEAR_SESSION resets it (#1795)', () => {
        const on = reducer(classroomInitialState, setStudentSubmitting(true));
        expect(on.studentSubmitting).toBe(true);
        expect(reducer(on, setStudentSubmitting(false)).studentSubmitting).toBe(false);
        expect(reducer(on, clearClassroomSession()).studentSubmitting).toBe(false);
    });

    describe('submission thumbnail', () => {
        const DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANS';

        test('initial state has null submissionThumbnail', () => {
            const state = reducer(undefined, { type: 'UNKNOWN' });
            expect(state.submissionThumbnail).toBeNull();
        });

        test('should set submission thumbnail', () => {
            const state = reducer(classroomInitialState, setSubmissionThumbnail(DATA_URI));
            expect(state.submissionThumbnail).toBe(DATA_URI);
        });

        test('should clear submission thumbnail', () => {
            const withThumbnail = { ...classroomInitialState, submissionThumbnail: DATA_URI };
            const state = reducer(withThumbnail, clearSubmissionThumbnail());
            expect(state.submissionThumbnail).toBeNull();
        });

        test('should clear submission thumbnail when clearing session', () => {
            const withThumbnail = {
                ...classroomInitialState,
                role: 'student',
                sessionToken: 'token',
                submissionThumbnail: DATA_URI,
            };
            const state = reducer(withThumbnail, clearClassroomSession());
            expect(state.submissionThumbnail).toBeNull();
        });

        test('does not persist submissionThumbnail to localStorage', () => {
            const stateWithSession = {
                ...classroomInitialState,
                role: 'student',
                sessionToken: 'token-abc',
                classroomId: 'class-123',
                submissionThumbnail: DATA_URI,
            };
            // SET_SUBMISSION_STATUS persists the whole session; the thumbnail must be stripped.
            reducer(stateWithSession, setSubmissionStatus('submitted', '2026-05-21T01:30:00.000Z'));
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(stored.submissionThumbnail).toBeUndefined();
        });
    });

    describe('teacher selection', () => {
        test('initial state has null teacherSelection (not persisted across reload)', () => {
            const state = reducer(undefined, { type: 'UNKNOWN' });
            expect(state.teacherSelection).toBeNull();
        });

        test('should set teacher selection', () => {
            const state = reducer(
                classroomInitialState,
                setTeacherSelection({
                    classroomId: 'class-9',
                    joinCode: 'XUZK93',
                    className: '6年1組',
                    assignmentName: '宿題1',
                }),
            );
            expect(state.teacherSelection).toEqual({
                classroomId: 'class-9',
                joinCode: 'XUZK93',
                className: '6年1組',
                assignmentName: '宿題1',
            });
        });

        test('should clear teacher selection', () => {
            const withSelection = {
                ...classroomInitialState,
                teacherSelection: {
                    classroomId: 'class-9',
                    joinCode: 'XUZK93',
                    className: null,
                    assignmentName: null,
                },
            };
            const state = reducer(withSelection, clearTeacherSelection());
            expect(state.teacherSelection).toBeNull();
        });

        test('should preserve teacher selection on student session clear', () => {
            const state = {
                ...classroomInitialState,
                role: 'student',
                sessionToken: 'token',
                teacherSelection: {
                    classroomId: 'class-9',
                    joinCode: 'XUZK93',
                    className: null,
                    assignmentName: null,
                },
            };
            const next = reducer(state, clearClassroomSession());
            expect(next.role).toBeNull();
            expect(next.teacherSelection).toEqual(state.teacherSelection);
        });
    });

    describe('storage persistence (localStorage)', () => {
        const baseSession = {
            role: 'student',
            classroomId: 'class-123',
            className: '2年A組',
            assignmentName: '宿題1',
            joinCode: 'abc234',
            seatNumber: 5,
            memberId: 'seat-05',
            sessionToken: 'token-abc',
            joinedAt: '2026-05-21T01:00:00.000Z',
        };

        test('writes session to localStorage (not sessionStorage) on SET_SESSION', () => {
            reducer(classroomInitialState, setClassroomSession(baseSession));
            const stored = window.localStorage.getItem(STORAGE_KEY);
            expect(stored).not.toBeNull();
            expect(JSON.parse(stored)).toMatchObject({
                role: 'student',
                classroomId: 'class-123',
                seatNumber: 5,
                sessionToken: 'token-abc',
            });
            expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
        });

        test('keeps startedBefore of a move with the session (#3810)', () => {
            const state = reducer(
                classroomInitialState,
                setClassroomSession({ ...baseSession, startedBefore: true }),
            );
            expect(state.startedBefore).toBe(true);
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).startedBefore).toBe(true);
            expect(reducer(state, setClassroomSession(baseSession)).startedBefore).toBe(false);
            expect(reducer(state, clearClassroomSession()).startedBefore).toBe(false);
        });

        test('removes session from localStorage on CLEAR_SESSION', () => {
            reducer(classroomInitialState, setClassroomSession(baseSession));
            expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();

            reducer(
                {
                    ...classroomInitialState,
                    role: 'student',
                    sessionToken: 'token-abc',
                },
                clearClassroomSession(),
            );
            expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
        });

        test('clears any leftover sessionStorage on CLEAR_SESSION', () => {
            window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(baseSession));
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(baseSession));

            reducer(
                {
                    ...classroomInitialState,
                    role: 'student',
                    sessionToken: 'token-abc',
                },
                clearClassroomSession(),
            );
            expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
            expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
        });

        test('persists submission status updates to localStorage', () => {
            reducer(classroomInitialState, setClassroomSession(baseSession));
            const stateWithSession = {
                ...classroomInitialState,
                role: 'student',
                sessionToken: 'token-abc',
                classroomId: 'class-123',
                seatNumber: 5,
                memberId: 'seat-05',
                joinCode: 'abc234',
                className: '2年A組',
                assignmentName: '宿題1',
                joinedAt: baseSession.joinedAt,
            };
            reducer(stateWithSession, setSubmissionStatus('submitted', '2026-05-21T01:30:00.000Z'));

            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(stored.submissionStatus).toBe('submitted');
            expect(stored.lastSubmittedAt).toBe('2026-05-21T01:30:00.000Z');
        });
    });

    describe('module-load migration (sessionStorage → localStorage)', () => {
        const legacySession = {
            role: 'student',
            classroomId: 'class-legacy',
            className: '6年2組',
            assignmentName: '宿題X',
            joinCode: 'legacy',
            seatNumber: 7,
            memberId: 'seat-07',
            sessionToken: 'legacy-token',
            joinedAt: '2026-05-20T00:00:00.000Z',
        };

        beforeEach(() => {
            jest.resetModules();
            window.localStorage.clear();
            window.sessionStorage.clear();
        });

        test('migrates legacy sessionStorage session to localStorage and clears sessionStorage on load', () => {
            window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(legacySession));

            // Re-import to trigger module-load migration logic.
            const { classroomInitialState: freshInitialState } = require('../../../src/reducers/classroom');

            expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
            const migrated = window.localStorage.getItem(STORAGE_KEY);
            expect(migrated).not.toBeNull();
            expect(JSON.parse(migrated)).toMatchObject({
                classroomId: 'class-legacy',
                seatNumber: 7,
                sessionToken: 'legacy-token',
            });

            // Initial state should reflect the restored session.
            expect(freshInitialState.role).toBe('student');
            expect(freshInitialState.classroomId).toBe('class-legacy');
            expect(freshInitialState.sessionToken).toBe('legacy-token');
        });

        test('does not overwrite an existing localStorage session with sessionStorage value', () => {
            const newSession = { ...legacySession, sessionToken: 'localstorage-token' };
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(newSession));
            window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(legacySession));

            const { classroomInitialState: freshInitialState } = require('../../../src/reducers/classroom');

            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(stored.sessionToken).toBe('localstorage-token');
            // Stale sessionStorage value is cleared either way to avoid future confusion.
            expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
            expect(freshInitialState.sessionToken).toBe('localstorage-token');
        });

        test('initial state is null when neither storage has a session', () => {
            const { classroomInitialState: freshInitialState } = require('../../../src/reducers/classroom');
            expect(freshInitialState.role).toBeNull();
            expect(freshInitialState.classroomId).toBeNull();
            expect(freshInitialState.sessionToken).toBeNull();
        });

        test('ignores malformed sessionStorage payload without throwing', () => {
            window.sessionStorage.setItem(STORAGE_KEY, '{ not valid json');

            const { classroomInitialState: freshInitialState } = require('../../../src/reducers/classroom');

            expect(freshInitialState.role).toBeNull();
            expect(freshInitialState.sessionToken).toBeNull();
            // Malformed legacy data should still be cleared so it stops surfacing.
            expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
            expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
        });
    });

    describe('teacher kick requests (#1200)', () => {
        test('stores, removes and resets pending kick requests', () => {
            let state = reducer(classroomInitialState, setTeacherLoggedIn(true));
            state = reducer(state, setTeacherKickRequests([{ requestId: 'a' }, { requestId: 'b' }]));
            state = reducer(state, removeTeacherKickRequest('a'));
            expect(state.teacherKickRequests).toEqual([{ requestId: 'b' }]);
            state = reducer(state, openTeacherKickList());
            expect(state.teacherKickListOpen).toBe(true);
            state = reducer(state, closeTeacherKickList());
            expect(state.teacherKickListOpen).toBe(false);
            state = reducer(reducer(state, openTeacherKickList()), setTeacherLoggedIn(false));
            expect(state.teacherKickRequests).toEqual([]);
            expect(state.teacherKickListOpen).toBe(false);
        });

        test('approving a request also drops the other requests for the same seat', () => {
            let state = reducer(
                classroomInitialState,
                setTeacherKickRequests([
                    { requestId: 'a', classroomId: 'c1', seatNumber: 3 },
                    { requestId: 'b', classroomId: 'c1', seatNumber: 3 },
                    { requestId: 'c', classroomId: 'c1', seatNumber: 4 },
                    { requestId: 'd', classroomId: 'c2', seatNumber: 3 },
                ]),
            );
            state = reducer(state, removeTeacherKickRequest('a', { classroomId: 'c1', seatNumber: 3 }));
            expect(state.teacherKickRequests.map((r) => r.requestId)).toEqual(['c', 'd']);
        });
    });

    describe('student peer view (#1210)', () => {
        const session = (classroomId) =>
            setClassroomSession({
                role: 'student',
                classroomId,
                className: 'A',
                assignmentName: 'X',
                joinCode: 'ABC123',
                seatNumber: 3,
                memberId: 'seat-03',
                sessionToken: 'st',
            });

        test('remembers the setting and opens / closes the panel', () => {
            let state = reducer(classroomInitialState, session('c1'));
            expect(state.studentPeerView).toBeNull();
            state = reducer(state, setStudentPeerView('afterSubmit'));
            expect(state.studentPeerView).toBe('afterSubmit');
            state = reducer(state, openStudentPeerPanel());
            expect(state.studentPeerPanelOpen).toBe(true);
            state = reducer(state, closeStudentPeerPanel());
            expect(state.studentPeerPanelOpen).toBe(false);
        });

        test('forgets the setting and closes the panel on leaving or joining another class', () => {
            let state = reducer(classroomInitialState, session('c1'));
            state = reducer(reducer(state, setStudentPeerView('always')), openStudentPeerPanel());
            const moved = reducer(state, session('c2'));
            expect(moved.studentPeerView).toBeNull();
            expect(moved.studentPeerPanelOpen).toBe(false);
            const same = reducer(state, session('c1'));
            expect(same.studentPeerView).toBe('always');
            const left = reducer(state, clearClassroomSession());
            expect(left.studentPeerView).toBeNull();
            expect(left.studentPeerPanelOpen).toBe(false);
        });

        test('does not persist the setting', () => {
            const state = reducer(reducer(classroomInitialState, session('c1')), setStudentPeerView('always'));
            expect(state.studentPeerView).toBe('always');
            expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain('peerView');
        });
    });

    describe('teacher status panel (#1203)', () => {
        test('opens, closes and resets on logout', () => {
            let state = reducer(classroomInitialState, setTeacherLoggedIn(true));
            expect(state.teacherPanelOpen).toBe(false);
            state = reducer(state, openTeacherPanel());
            expect(state.teacherPanelOpen).toBe(true);
            state = reducer(state, closeTeacherPanel());
            expect(state.teacherPanelOpen).toBe(false);
            state = reducer(reducer(state, openTeacherPanel()), setTeacherLoggedIn(false));
            expect(state.teacherPanelOpen).toBe(false);
        });

        test('a navigation request can carry the member to show', () => {
            let state = reducer(classroomInitialState, requestTeacherNavigation('current-assignment', 'seat-03'));
            expect(state.teacherNavTarget).toBe('current-assignment');
            expect(state.teacherNavMemberId).toBe('seat-03');
            state = reducer(state, clearTeacherNavigation());
            expect(state.teacherNavMemberId).toBeNull();
            state = reducer(state, requestTeacherNavigation('class-list'));
            expect(state.teacherNavMemberId).toBeNull();
        });
    });

    describe('teacher login state (#1199)', () => {
        test('starts logged out', () => {
            expect(classroomInitialState.teacherLoggedIn).toBe(false);
            expect(classroomInitialState.teacherUnreadCount).toBe(0);
            expect(classroomInitialState.teacherNavTarget).toBeNull();
        });

        test('records login, unread count and last selection', () => {
            let state = reducer(classroomInitialState, setTeacherLoggedIn(true));
            state = reducer(state, setTeacherUnreadCount(2));
            state = reducer(state, setTeacherLastSelection({ classroomId: 'c1', groupId: 'g1' }));
            expect(state.teacherLoggedIn).toBe(true);
            expect(state.teacherUnreadCount).toBe(2);
            expect(state.teacherLastSelection).toEqual({ classroomId: 'c1', groupId: 'g1' });
        });

        test('logging out resets the teacher-only state', () => {
            const loggedIn = {
                ...classroomInitialState,
                teacherLoggedIn: true,
                teacherUnreadCount: 3,
                teacherLastSelection: { classroomId: 'c1', groupId: 'g1' },
                teacherNavTarget: 'class-list',
            };
            const state = reducer(loggedIn, setTeacherLoggedIn(false));
            expect(state.teacherLoggedIn).toBe(false);
            expect(state.teacherUnreadCount).toBe(0);
            expect(state.teacherLastSelection).toBeNull();
            expect(state.teacherNavTarget).toBeNull();
        });

        test('remembers that class management was opened, until a logout while hidden (#3220)', () => {
            expect(classroomInitialState.teacherModalOpened).toBe(false);
            let state = reducer(classroomInitialState, openTeacherModal());
            expect(state.teacherModalOpened).toBe(true);
            state = reducer(state, closeTeacherModal());
            expect(state.teacherModalOpened).toBe(true);
            // A logout while it is shown keeps it mounted (the login screen is there).
            state = reducer(reducer(state, openTeacherModal()), teacherLoggedOut());
            expect(state.teacherModalOpened).toBe(true);
            state = reducer(reducer(state, closeTeacherModal()), teacherLoggedOut());
            expect(state.teacherModalOpened).toBe(false);
            expect(reducer(classroomInitialState, requestTeacherNavigation('class-list')).teacherModalOpened).toBe(
                true,
            );
        });

        test('a navigation request opens the teacher modal until handled', () => {
            let state = reducer(classroomInitialState, requestTeacherNavigation('current-assignment'));
            expect(state.teacherModalVisible).toBe(true);
            expect(state.teacherNavTarget).toBe('current-assignment');
            state = reducer(state, clearTeacherNavigation());
            expect(state.teacherNavTarget).toBeNull();
            expect(state.teacherModalVisible).toBe(true);
        });

        test('loads the last selection from the persisted teacher login', () => {
            jest.resetModules();
            window.localStorage.setItem(
                'smalruby:classroomTeacher',
                JSON.stringify({ provider: 'google', classroomId: 'c9', groupId: 'g9' }),
            );
            const { classroomInitialState: fresh } = require('../../../src/reducers/classroom');
            expect(fresh.teacherLastSelection).toEqual({ classroomId: 'c9', groupId: 'g9' });
            expect(fresh.teacherLoggedIn).toBe(false);
        });
    });

    describe('mesh connect request (#1251)', () => {
        test('initial state has no pending request', () => {
            expect(classroomInitialState.meshConnectPending).toBe(false);
        });

        test('should request and clear the mesh connection modal', () => {
            const requested = reducer(classroomInitialState, requestMeshConnect());
            expect(requested.meshConnectPending).toBe(true);
            expect(reducer(requested, clearMeshConnectRequest()).meshConnectPending).toBe(false);
        });

        test('should drop the request when leaving the class', () => {
            const requested = reducer(classroomInitialState, requestMeshConnect());
            expect(reducer(requested, clearClassroomSession()).meshConnectPending).toBe(false);
        });
    });
    describe('student generative AI setting (#1279)', () => {
        const session = {
            role: 'student',
            classroomId: 'class-123',
            className: '2年A組',
            assignmentName: '宿題1',
            joinCode: 'abc234',
            seatNumber: 5,
            memberId: 'seat-05',
            sessionToken: 'token-abc',
        };
        const gemini = { enabled: true, service: 'gemini', url: 'https://gemini.google.com/app' };

        test('initial state is disabled', () => {
            expect(classroomInitialState.studentGenai).toEqual({ enabled: false, service: null, url: null });
        });

        test('should set the class setting and persist it with the session', () => {
            const joined = reducer(classroomInitialState, setClassroomSession(session));
            const state = reducer(joined, setStudentGenai(gemini));
            expect(state.studentGenai).toEqual(gemini);
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).studentGenai).toEqual(gemini);
        });

        test('should read a URL that is not https as disabled', () => {
            const state = reducer(
                classroomInitialState,
                setStudentGenai({ enabled: true, service: 'other', url: 'http://x.example/' }),
            );
            expect(state.studentGenai.enabled).toBe(false);
        });

        test('should keep the setting when the session of the same class is set again', () => {
            const joined = reducer(classroomInitialState, setClassroomSession(session));
            const enabled = reducer(joined, setStudentGenai(gemini));
            const again = reducer(enabled, setClassroomSession(session));
            expect(again.studentGenai).toEqual(gemini);
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).studentGenai).toEqual(gemini);
        });

        test('should drop the setting when moving to another class or leaving', () => {
            const enabled = reducer(
                reducer(classroomInitialState, setClassroomSession(session)),
                setStudentGenai(gemini),
            );
            const other = reducer(enabled, setClassroomSession({ ...session, classroomId: 'class-999' }));
            expect(other.studentGenai.enabled).toBe(false);
            expect(reducer(enabled, clearClassroomSession()).studentGenai.enabled).toBe(false);
        });
    });

    describe('rubytee per class (#1278)', () => {
        const join = (extra = {}) =>
            setClassroomSession({
                role: 'student',
                classroomId: 'class-123',
                className: '2年A組',
                seatNumber: 5,
                memberId: 'seat-05',
                sessionToken: 'token-abc',
                ...extra,
            });
        const asRoot = (classroom) => ({ scratchGui: { classroom } });

        test('initial state has rubytee off', () => {
            expect(classroomInitialState.rubyteeEnabled).toBe(false);
        });

        test('takes the setting from the join and persists it', () => {
            const state = reducer(classroomInitialState, join({ rubyteeEnabled: true }));
            expect(state.rubyteeEnabled).toBe(true);
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).rubyteeEnabled).toBe(true);
        });

        test('treats a join without the setting as off', () => {
            const state = reducer({ ...classroomInitialState, rubyteeEnabled: true }, join());
            expect(state.rubyteeEnabled).toBe(false);
        });

        test('follows a changed setting from verify-session and persists it', () => {
            const joined = reducer(classroomInitialState, join({ rubyteeEnabled: true }));
            const state = reducer(joined, setRubyteeEnabled(false));
            expect(state.rubyteeEnabled).toBe(false);
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).rubyteeEnabled).toBe(false);
        });

        test('restores the setting from a stored session', () => {
            jest.resetModules();
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ sessionToken: 't', classroomId: 'c1', seatNumber: 3, rubyteeEnabled: true }),
            );
            const { classroomInitialState: fresh } = require('../../../src/reducers/classroom');
            expect(fresh.rubyteeEnabled).toBe(true);
        });

        test('turns off when leaving the class', () => {
            const joined = reducer(classroomInitialState, join({ rubyteeEnabled: true }));
            expect(reducer(joined, clearClassroomSession()).rubyteeEnabled).toBe(false);
        });

        test('is available only to a joined student of an enabled class', () => {
            expect(selectRubyteeAvailable(asRoot(classroomInitialState))).toBe(false);
            const off = reducer(classroomInitialState, join({ rubyteeEnabled: false }));
            expect(selectRubyteeAvailable(asRoot(off))).toBe(false);
            const on = reducer(classroomInitialState, join({ rubyteeEnabled: true }));
            expect(selectRubyteeAvailable(asRoot(on))).toBe(true);
        });

        test('is not available to a teacher who has a class open', () => {
            const teacher = reducer(
                classroomInitialState,
                setTeacherSelection({ classroomId: 'class-123', joinCode: 'ABC234' }),
            );
            expect(selectRubyteeAvailable(asRoot({ ...teacher, rubyteeEnabled: true }))).toBe(false);
        });
    });

    describe('lesson assignment (#1599)', () => {
        const session = {
            role: 'student',
            classroomId: 'class-123',
            className: '2年A組',
            joinCode: 'ABC234',
            seatNumber: 5,
            memberId: 'seat-05',
            sessionToken: 'token-abc',
        };
        const lesson = { courseId: 'kyou-kara-programmer', challengeIds: ['a', 'b'], requiredChallengeIds: ['b'] };

        test('setStudentLesson normalizes, persists and is selected only for a joined student', () => {
            let state = reducer(classroomInitialState, setClassroomSession(session));
            state = reducer(state, setStudentLesson(lesson));
            expect(state.studentLesson).toEqual(
                expect.objectContaining({ courseId: 'kyou-kara-programmer', completion: { type: 'all' } }),
            );
            expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).studentLesson.challengeIds).toEqual([
                'a',
                'b',
            ]);
            expect(selectStudentLesson({ scratchGui: { classroom: state } })).toBe(state.studentLesson);
            expect(selectStudentLesson({ scratchGui: { classroom: { ...state, sessionToken: null } } })).toBeNull();
        });

        test('joining another class or leaving drops the lesson', () => {
            let state = reducer(classroomInitialState, setClassroomSession(session));
            state = reducer(state, setStudentLesson(lesson));
            expect(
                reducer(state, setClassroomSession({ ...session, classroomId: 'other' })).studentLesson,
            ).toBeNull();
            expect(reducer(state, setClassroomSession(session)).studentLesson).not.toBeNull();
            expect(reducer(state, clearClassroomSession()).studentLesson).toBeNull();
            expect(reducer(state, setStudentLesson(null)).studentLesson).toBeNull();
        });

        test('joining another class drops the previous submission status; rejoining the same keeps it (#1792)', () => {
            let state = reducer(classroomInitialState, setClassroomSession(session));
            state = reducer(state, setSubmissionStatus('submitted', '2026-11-13T10:00:00.000Z'));
            const other = reducer(state, setClassroomSession({ ...session, classroomId: 'other' }));
            expect(other.submissionStatus).toBeNull();
            expect(other.lastSubmittedAt).toBeNull();
            expect(reducer(state, setClassroomSession(session)).submissionStatus).toBe('submitted');
        });

        test('requestStudentSubmit opens the modal and is consumed once', () => {
            let state = reducer(classroomInitialState, requestStudentSubmit());
            expect(state.modalVisible).toBe(true);
            expect(state.studentSubmitRequested).toBe(true);
            state = reducer(state, clearStudentSubmitRequest());
            expect(state.studentSubmitRequested).toBe(false);
        });

        test('requestStudentSubmit keeps where it was pressed until consumed (GA, #1831)', () => {
            let state = reducer(classroomInitialState, requestStudentSubmit('drawer'));
            expect(state.studentSubmitFrom).toBe('drawer');
            state = reducer(state, clearStudentSubmitRequest());
            expect(state.studentSubmitFrom).toBeNull();
            expect(reducer(classroomInitialState, requestStudentSubmit()).studentSubmitFrom).toBeNull();
        });
    });
    describe('このタブで開いた作品の出どころ (#1825)', () => {
        const student = {
            role: 'student',
            classroomId: 'class-123',
            className: '2年A組',
            joinCode: 'ABC234',
            seatNumber: 5,
            memberId: 'seat-05',
            sessionToken: 'token-abc',
        };

        test('既定は新しい作品で、読み込んだ提出物も無い', () => {
            expect(classroomInitialState.projectFromOutside).toBe(false);
            expect(classroomInitialState.studentLoadedSubmission).toBeNull();
        });

        test('ファイル・ID・Scratch の URL・Google ドライブから開くと「外から開いた」、新しい作品で元に戻る', () => {
            for (const type of [
                'scratch-gui/project-state/START_LOADING_VM_FILE_UPLOAD',
                'scratch-gui/project-state/DONE_FETCHING_WITH_ID',
                'scratch-gui/project-state/DONE_LOADING_URL_PROJECT',
                'googleDriveFile/SET_GOOGLE_DRIVE_FILE',
            ]) {
                const opened = reducer(classroomInitialState, { type });
                expect(opened.projectFromOutside).toBe(true);
                expect(
                    reducer(opened, { type: 'scratch-gui/project-state/DONE_FETCHING_DEFAULT' }).projectFromOutside,
                ).toBe(false);
            }
        });

        test('クラスから読み込むと外から開いた扱いになり、この課題の提出物ならキーを覚える', () => {
            let state = reducer(classroomInitialState, markStudentProjectLoaded());
            expect(state.projectFromOutside).toBe(true);
            expect(state.studentLoadedSubmission).toBeNull();
            state = reducer(state, markStudentProjectLoaded('class-123:2026-11-10T01:00:00.000Z'));
            expect(state.studentLoadedSubmission).toBe('class-123:2026-11-10T01:00:00.000Z');
            // スターターを読み込んでも、覚えた提出物は消えない
            state = reducer(state, markStudentProjectLoaded());
            expect(state.studentLoadedSubmission).toBe('class-123:2026-11-10T01:00:00.000Z');
        });

        test('別のクラスに入る・クラスから出ると、読み込んだ提出物を忘れる', () => {
            let state = reducer(classroomInitialState, setClassroomSession(student));
            state = reducer(state, markStudentProjectLoaded('k'));
            expect(
                reducer(state, setClassroomSession({ ...student, classroomId: 'other' })).studentLoadedSubmission,
            ).toBeNull();
            expect(reducer(state, clearClassroomSession()).studentLoadedSubmission).toBeNull();
        });

        test('どちらも localStorage に保存しない（読み込み直すと忘れる）', () => {
            let state = reducer(classroomInitialState, setClassroomSession(student));
            state = reducer(state, markStudentProjectLoaded('k'));
            reducer(state, setSubmissionStatus('submitted', '2026-11-10T01:00:00.000Z'));
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(stored.submissionStatus).toBe('submitted');
            expect(stored).not.toHaveProperty('studentLoadedSubmission');
            expect(stored).not.toHaveProperty('projectFromOutside');
        });
    });

    describe('「提出しよう」の吹き出し (#1835)', () => {
        test('はじめは出していない', () => {
            expect(classroomInitialState.submitReminderVisible).toBe(false);
            expect(classroomInitialState.submitReminderDismissCount).toBe(0);
        });

        test('出す・しまう（しまうのは「消した」ではない）', () => {
            let state = reducer(classroomInitialState, setSubmitReminderVisible(true));
            expect(state.submitReminderVisible).toBe(true);
            expect(reducer(state, setSubmitReminderVisible(true))).toBe(state);
            state = reducer(state, setSubmitReminderVisible(false));
            expect(state.submitReminderVisible).toBe(false);
            expect(state.submitReminderDismissCount).toBe(0);
        });

        test('消すと数が増え、理由を覚える', () => {
            let state = reducer(classroomInitialState, setSubmitReminderVisible(true));
            state = reducer(state, dismissSubmitReminder('close'));
            expect(state.submitReminderVisible).toBe(false);
            expect(state.submitReminderDismissCount).toBe(1);
            expect(state.submitReminderDismissReason).toBe('close');
        });

        test('出ていないときに消しても何もしない（二重に数えない）', () => {
            expect(reducer(classroomInitialState, dismissSubmitReminder('outside'))).toBe(classroomInitialState);
        });

        test('クラスから出るとしまう', () => {
            const state = reducer(classroomInitialState, setSubmitReminderVisible(true));
            expect(reducer(state, clearClassroomSession()).submitReminderVisible).toBe(false);
        });
    });

    describe('drafts of the student join screen (#4144)', () => {
        const withDrafts = () =>
            reducer(
                reducer(
                    reducer(undefined, setStudentJoinCodeDraft('abc123')),
                    setStudentSeatDraft({ joinCode: 'abc123', selectedSeat: 5 }),
                ),
                openClassroomModal(),
            );

        test('start empty', () => {
            const state = reducer(undefined, { type: 'unknown' });
            expect(state.studentJoinCodeDraft).toBe('');
            expect(state.studentSeatDraft).toBeNull();
        });

        test('are kept', () => {
            const state = withDrafts();
            expect(state.studentJoinCodeDraft).toBe('abc123');
            expect(state.studentSeatDraft).toEqual({ joinCode: 'abc123', selectedSeat: 5 });
        });

        test('are forgotten when the modal closes', () => {
            const state = reducer(withDrafts(), closeClassroomModal());
            expect(state.studentJoinCodeDraft).toBe('');
            expect(state.studentSeatDraft).toBeNull();
        });

        test('are forgotten when the student joins', () => {
            const state = reducer(
                withDrafts(),
                setClassroomSession({ role: 'student', classroomId: 'c1', sessionToken: 'tok', seatNumber: 5 }),
            );
            expect(state.studentJoinCodeDraft).toBe('');
            expect(state.studentSeatDraft).toBeNull();
        });

        test('are not saved to localStorage', () => {
            reducer(
                withDrafts(),
                setClassroomSession({ role: 'student', classroomId: 'c1', sessionToken: 'tok', seatNumber: 5 }),
            );
            expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain('Draft');
        });
    });

    // 読み直したあと「おかえりなさい」を自動で出す（#4531）。ページを開いたあと 1 回だけ。
    describe('welcome back opened automatically (#4531)', () => {
        const precheck = { sessionToken: 'tok', session: { valid: true } };
        const pending = { ...classroomInitialState, role: 'student', sessionToken: 'tok', welcomeBackPending: true };

        test('is pending only when the page opened with a held session', () => {
            expect(classroomInitialState.welcomeBackPending).toBe(false);
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ role: 'student', sessionToken: 'tok', classroomId: 'c1' }),
            );
            jest.isolateModules(() => {
                const fresh = jest.requireActual('../../../src/reducers/classroom');
                expect(fresh.classroomInitialState.welcomeBackPending).toBe(true);
            });
        });

        test('opens the modal with the answers of the checks, marked as opened automatically', () => {
            expect(reducer(pending, openWelcomeBackAutomatically(precheck))).toMatchObject({
                modalVisible: true,
                modalOpenedAutomatically: true,
                welcomeBackPending: false,
                welcomeBackPrecheck: precheck,
            });
        });

        test('closing forgets both, and opening from the menu is not automatic', () => {
            const closed = reducer(reducer(pending, openWelcomeBackAutomatically(precheck)), closeClassroomModal());
            expect(closed).toMatchObject({ modalOpenedAutomatically: false, welcomeBackPrecheck: null });
            expect(reducer(closed, openClassroomModal()).modalOpenedAutomatically).toBe(false);
        });

        test.each([
            ['opening the modal', openClassroomModal()],
            ['asking to submit', requestStudentSubmit('menu_bar')],
            ['leaving the class', clearClassroomSession()],
            ['deciding not to open', settleWelcomeBack()],
        ])('%s ends the wait', (_label, action) => {
            expect(reducer(pending, action).welcomeBackPending).toBe(false);
        });

        test('the answers are used once', () => {
            const opened = reducer(pending, openWelcomeBackAutomatically(precheck));
            expect(reducer(opened, clearWelcomeBackPrecheck())).toMatchObject({
                modalVisible: true,
                modalOpenedAutomatically: true,
                welcomeBackPrecheck: null,
            });
        });

        test('the answers are never persisted', () => {
            const opened = reducer(pending, openWelcomeBackAutomatically(precheck));
            reducer(opened, setSubmissionStatus('submitted', '2026-12-23T01:00:00Z'));
            expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain('welcomeBackPrecheck');
        });

        test('the marks of this page are never persisted', () => {
            const opened = reducer(pending, openWelcomeBackAutomatically(precheck));
            reducer(opened, setSubmissionStatus('submitted', '2026-12-23T01:00:00Z'));
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(stored).not.toHaveProperty('welcomeBackPending');
            expect(stored).not.toHaveProperty('modalOpenedAutomatically');
        });
    });

    // 「提出してから変えたか」は、提出し終えたときの作品の印で決める。
    describe('the mark of the work submitted (#5301)', () => {
        const mark = { generation: 1, changeCount: 2 };
        const session = {
            role: 'student',
            classroomId: 'a1',
            className: '6年1組',
            groupId: 'g1',
            assignmentName: 'はじめに',
            joinCode: 'ABC123',
            seatNumber: 3,
            memberId: 'seat-03',
            sessionToken: 'tok1',
        };
        const joined = () => reducer(classroomInitialState, setClassroomSession(session));
        const submitted = () => reducer(joined(), setSubmittedWorkMark(mark));

        test('there is none at first (also after reading the page again)', () => {
            expect(classroomInitialState.submittedWorkMark).toBeNull();
        });

        test('is kept when the student moves to another assignment (the open work is still the one submitted)', () => {
            const moved = reducer(submitted(), setClassroomSession({ ...session, classroomId: 'a2' }));
            expect(moved.submittedWorkMark).toEqual(mark);
        });

        test('is dropped when the student leaves the class', () => {
            expect(reducer(submitted(), clearClassroomSession()).submittedWorkMark).toBeNull();
        });

        test('is dropped by a change told only to Redux (the blocks to show)', () => {
            expect(reducer(submitted(), setProjectChanged()).submittedWorkMark).toBeNull();
        });

        test('is kept when the project is saved', () => {
            expect(reducer(submitted(), setProjectUnchanged()).submittedWorkMark).toEqual(mark);
        });

        test('is never persisted', () => {
            reducer(submitted(), setSubmissionStatus('submitted', '2026-12-27T01:00:00Z'));
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(stored.submissionStatus).toBe('submitted');
            expect(stored).not.toHaveProperty('submittedWorkMark');
        });
    });

    describe('the open work, and the round to go back to (EPIC #5514)', () => {
        const session = { role: 'student', classroomId: 'a1', seatNumber: 3, sessionToken: 'tok' };
        const mark = { generation: 1, changeCount: 2 };
        const joined = () => reducer(classroomInitialState, setClassroomSession(session));
        const submitted = () =>
            reducer(joined(), setStudentWork({ mark, classroomId: session.classroomId, submittedAt: 't1' }));
        const pending = { classroomId: session.classroomId, from: 1, to: 2, mark };

        test('a submission is both the base and the origin, and answers the pending one', () => {
            const state = reducer(
                reducer(joined(), setPendingSubmission(pending)),
                setStudentWork({ mark, classroomId: session.classroomId, submittedAt: 't1' }),
            );
            expect(state.studentWorkBase).toEqual({ mark, touched: false });
            expect(state.studentWorkOrigin).toEqual({
                mark,
                touched: false,
                classroomId: session.classroomId,
                submittedAt: 't1',
            });
            expect(state.studentPendingSubmission).toBeNull();
        });

        test('a move or a starter changes only the base', () => {
            const state = reducer(submitted(), setStudentWork({ mark: { generation: 2, changeCount: 0 } }));
            expect(state.studentWorkBase.mark.generation).toBe(2);
            expect(state.studentWorkOrigin.submittedAt).toBe('t1');
        });

        test('a change told only to Redux touches them; the load of a project takes it back', () => {
            const touched = reducer(reducer(submitted(), setPendingSubmission(pending)), setProjectChanged());
            const flags = (s) =>
                [s.studentWorkBase, s.studentWorkOrigin, s.studentPendingSubmission].map((w) => w.touched);
            expect(flags(touched)).toEqual([true, true, true]);
            expect(flags(reducer(touched, setProjectUnchanged()))).toEqual([false, false, false]);
        });

        test('leaving the class forgets whose submission it was, and keeps what is no new work', () => {
            const state = reducer(
                reducer(reducer(submitted(), setPendingSubmission(pending)), setReflectionReturn('a1')),
                clearClassroomSession(),
            );
            expect(state.studentWorkOrigin).toBeNull();
            expect(state.studentPendingSubmission).toBeNull();
            expect(state.reflectionReturnId).toBeNull();
            expect(state.studentWorkBase.mark).toEqual(mark);
        });

        test('the round to go back to is forgotten when the student moves to another assignment', () => {
            const state = reducer(joined(), setReflectionReturn(session.classroomId));
            expect(state.reflectionReturnId).toBe(session.classroomId);
            expect(
                reducer(state, setClassroomSession({ ...session, classroomId: 'a2' })).reflectionReturnId,
            ).toBeNull();
        });

        test('nothing of them is persisted', () => {
            const state = reducer(
                reducer(submitted(), setPendingSubmission(pending)),
                setReflectionReturn(session.classroomId),
            );
            reducer(state, setSubmissionStatus('submitted', '2026-12-27T01:00:00Z'));
            const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
            expect(Object.keys(stored).filter((k) => /^studentWork|PendingSubmission|reflection/.test(k))).toEqual(
                [],
            );
        });
    });
});
