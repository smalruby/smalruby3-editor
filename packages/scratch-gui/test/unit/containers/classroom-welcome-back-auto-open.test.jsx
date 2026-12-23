/* eslint-env jest */
/**
 * ページを読み直したあと、「おかえりなさい」を自動で出す（#4531）。確かめが終わってから、戻せる作品か
 * スターターがある生徒にだけ、ページを開いたあと 1 回だけ出す。通信の失敗・セッション切れでは何もしない。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomWelcomeBackAutoOpen from '../../../src/containers/classroom-welcome-back-auto-open.jsx';
import useStudentClassSettingsRefresh from '../../../src/containers/use-student-class-settings-refresh.js';
import classroomReducer, {
    classroomInitialState,
    closeClassroomModal,
    openClassroomModal,
} from '../../../src/reducers/classroom.js';

const mockVerifySession = jest.fn();
const mockGetContinuable = jest.fn();
const mockGetAssignment = jest.fn();
const mockListClassAssignments = jest.fn();
let mockConfigured = true;
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    isClassroomConfigured: () => mockConfigured,
    default: {
        verifySession: (...args) => mockVerifySession(...args),
        getContinuableSubmissions: (...args) => mockGetContinuable(...args),
        getAssignment: (...args) => mockGetAssignment(...args),
        listClassAssignments: (...args) => mockListClassAssignments(...args),
    },
}));
const mockWarn = jest.fn();
jest.mock('../../../src/lib/log.js', () => ({
    __esModule: true,
    default: { warn: (...args) => mockWarn(...args) },
}));
let mockUrlParams = {};
jest.mock('../../../src/lib/url-params.js', () => ({ getUrlParams: () => mockUrlParams }));

const SUBMITTED = {
    current: { classroomId: 'c1', projectUrl: 'https://example.com/a.sb3', submittedAt: '2026-12-23T01:00:00Z' },
    previous: null,
};
const NOTHING = { current: null, previous: null };
const emptyVm = () => ({ runtime: { targets: [{ blocks: { _blocks: {} } }] } });

const makeStore = (classroom = {}, gui = {}) => {
    const initial = {
        scratchGui: {
            classroom: {
                ...classroomInitialState,
                role: 'student',
                sessionToken: 'tok',
                classroomId: 'c1',
                welcomeBackPending: true,
                ...classroom,
            },
            vm: emptyVm(),
            projectChanged: false,
            projectState: { loadingState: 'SHOWING_WITHOUT_ID' },
            modals: { loadingProject: false },
            ...gui,
        },
    };
    const patch = (state = initial.scratchGui, action) => {
        const next = action.type === 'TEST_PATCH' ? { ...state, ...action.patch } : state;
        return { ...next, classroom: classroomReducer(next.classroom, action) };
    };
    return createStore(combineReducers({ scratchGui: patch }), initial);
};

const flush = () =>
    act(async () => {
        for (let i = 0; i < 12; i++) await Promise.resolve();
    });
const mount = (store) =>
    render(
        <Provider store={store}>
            <ClassroomWelcomeBackAutoOpen />
        </Provider>,
    );
const classroomOf = (store) => store.getState().scratchGui.classroom;
const patchGui = (store, patch) => act(() => void store.dispatch({ type: 'TEST_PATCH', patch }));
const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
};

describe('ClassroomWelcomeBackAutoOpen (#4531)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        mockConfigured = true;
        mockUrlParams = {};
        mockWarn.mockReset();
        [mockVerifySession, mockGetContinuable, mockGetAssignment, mockListClassAssignments].forEach((m) =>
            m.mockReset(),
        );
        mockVerifySession.mockResolvedValue({ valid: true, submission: { status: 'submitted' } });
        mockGetContinuable.mockResolvedValue(SUBMITTED);
        mockGetAssignment.mockResolvedValue({ assignment: null, lesson: null });
        mockListClassAssignments.mockResolvedValue({ groupId: 'g1', assignments: [] });
    });

    test('opens once the checks are done when this assignment has a submission, handing the answers over', async () => {
        const continuable = deferred();
        mockGetContinuable.mockReturnValue(continuable.promise);
        const store = makeStore();
        mount(store);
        await flush();
        // Not before the main button is decided.
        expect(classroomOf(store).modalVisible).toBe(false);
        continuable.resolve(SUBMITTED);
        await flush();
        expect(classroomOf(store)).toMatchObject({ modalVisible: true, modalOpenedAutomatically: true });
        expect(classroomOf(store).welcomeBackPrecheck).toMatchObject({ sessionToken: 'tok', continuable: SUBMITTED });
    });

    test('opens for a student who has not submitted when the assignment has a starter', async () => {
        mockVerifySession.mockResolvedValue({ valid: true, submission: null });
        mockGetContinuable.mockResolvedValue(NOTHING);
        mockGetAssignment.mockResolvedValue({
            assignment: { starterUrl: 'https://example.com/s.sb3' },
            lesson: null,
        });
        const store = makeStore();
        mount(store);
        await flush();
        expect(classroomOf(store).modalVisible).toBe(true);
    });

    test('does not open without a submission or a starter', async () => {
        mockVerifySession.mockResolvedValue({ valid: true, submission: null });
        mockGetContinuable.mockResolvedValue(NOTHING);
        const store = makeStore();
        mount(store);
        await flush();
        expect(classroomOf(store)).toMatchObject({ modalVisible: false, welcomeBackPending: false });
    });

    test('does not open for a lesson assignment', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: null,
            lesson: { courseId: 'first-steps', challengeIds: ['a'], goal: { type: 'all' } },
        });
        const store = makeStore({ studentLesson: { challengeIds: ['a'] } });
        mount(store);
        await flush();
        expect(classroomOf(store).modalVisible).toBe(false);
    });

    test("does not open when today's assignment is another one", async () => {
        const item = (classroomId) => ({ classroomId, name: classroomId, status: 'todo', sortDate: null });
        mockListClassAssignments.mockResolvedValue({
            groupId: 'g1',
            todayAssignmentId: 'c2',
            assignments: [item('c1'), item('c2')],
        });
        const store = makeStore({ groupId: 'g1' });
        mount(store);
        await flush();
        expect(mockListClassAssignments).toHaveBeenCalledWith('tok', 'c1');
        expect(classroomOf(store).modalVisible).toBe(false);
    });

    test("opens when today's assignment is the joined one", async () => {
        mockListClassAssignments.mockResolvedValue({
            groupId: 'g1',
            todayAssignmentId: 'c1',
            assignments: [{ classroomId: 'c1', name: 'a', status: 'submitted', sortDate: null }],
        });
        const store = makeStore({ groupId: 'g1' });
        mount(store);
        await flush();
        expect(classroomOf(store).modalVisible).toBe(true);
    });

    test.each([
        ['the session is dead', () => mockVerifySession.mockRejectedValue({ status: 401 })],
        ['the server is not reached', () => mockVerifySession.mockRejectedValue({ isNetworkError: true })],
        ['the submissions cannot be read', () => mockGetContinuable.mockRejectedValue({ status: 500 })],
        ['the assignment cannot be read', () => mockGetAssignment.mockRejectedValue({ status: 500 })],
    ])('shows nothing and keeps the session when %s', async (_label, arrange) => {
        arrange();
        const store = makeStore();
        mount(store);
        await flush();
        expect(classroomOf(store)).toMatchObject({
            modalVisible: false,
            welcomeBackPending: false,
            sessionToken: 'tok',
        });
        // Nothing is shown, so the reason is left in the log.
        expect(mockWarn).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['changed the project', { projectChanged: true }],
        ['typed Ruby', { rubyCode: { modified: true } }],
        ['put a block', { vm: { runtime: { targets: [{ blocks: { _blocks: { a: {} } } }] } } }],
        ['opened the lessons library', { modals: { lessonsLibrary: true } }],
        ['started a lesson', { lessonMode: { pendingChallengeId: 'a' } }],
        ['went full screen', { mode: { isFullScreen: true } }],
        ['started loading another project', { projectState: { loadingState: 'LOADING_VM_FILE_UPLOAD' } }],
    ])('does not open when the student %s while waiting', async (_label, patch) => {
        const continuable = deferred();
        mockGetContinuable.mockReturnValue(continuable.promise);
        const store = makeStore();
        mount(store);
        await flush();
        patchGui(store, patch);
        continuable.resolve(SUBMITTED);
        await flush();
        expect(classroomOf(store)).toMatchObject({ modalVisible: false, welcomeBackPending: false });
    });

    test('does not open after a screen was opened and closed while waiting', async () => {
        const continuable = deferred();
        mockGetContinuable.mockReturnValue(continuable.promise);
        const store = makeStore();
        mount(store);
        await flush();
        patchGui(store, { modals: { costumeLibrary: true } });
        patchGui(store, { modals: { costumeLibrary: false } });
        continuable.resolve(SUBMITTED);
        await flush();
        expect(classroomOf(store).modalVisible).toBe(false);
    });

    test('uses the session check already sent when the page opened, once', async () => {
        const PageLoadCheck = () => {
            useStudentClassSettingsRefresh({ role: 'student', sessionToken: 'tok', dispatch: jest.fn() });
            return null;
        };
        render(<PageLoadCheck />);
        const store = makeStore();
        const { unmount } = mount(store);
        await flush();
        expect(classroomOf(store).modalVisible).toBe(true);
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
        unmount();
        // Not kept for later: another check asks the server.
        mount(makeStore());
        await flush();
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
    });

    test('waits for the new project to show, and for the loading to settle projectChanged', async () => {
        const store = makeStore({}, { projectState: { loadingState: 'LOADING_VM_NEW_DEFAULT' } });
        mount(store);
        await flush();
        expect(mockVerifySession).not.toHaveBeenCalled();
        patchGui(store, { projectState: { loadingState: 'SHOWING_WITHOUT_ID' }, projectChanged: true });
        await flush();
        expect(mockVerifySession).not.toHaveBeenCalled();
        patchGui(store, { projectChanged: false });
        await flush();
        expect(classroomOf(store).modalVisible).toBe(true);
    });

    test('opens once per page: not again after it was closed or remounted', async () => {
        const store = makeStore();
        const { unmount } = mount(store);
        await flush();
        act(() => void store.dispatch(closeClassroomModal()));
        unmount();
        mount(store);
        await flush();
        expect(classroomOf(store).modalVisible).toBe(false);
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
    });

    test('does not open after the student opened the classroom screen by themselves', async () => {
        const store = makeStore();
        store.dispatch(openClassroomModal());
        store.dispatch(closeClassroomModal());
        mount(store);
        await flush();
        expect(mockVerifySession).not.toHaveBeenCalled();
    });

    test.each([
        ['not joined', { role: null, sessionToken: null }, () => {}],
        ['the project came from outside', { projectFromOutside: true }, () => {}],
        ['a ?classcode= URL opens the screen', {}, () => (mockUrlParams = { classcode: 'ABC123' })],
        ['the classroom is not configured', {}, () => (mockConfigured = false)],
    ])('asks the server nothing when %s', async (_label, classroom, arrange) => {
        arrange();
        mount(makeStore(classroom));
        await flush();
        expect(mockVerifySession).not.toHaveBeenCalled();
    });

    test('renders without the classroom reducer (embeds)', () => {
        const store = createStore(() => ({ scratchGui: {} }));
        expect(() => mount(store)).not.toThrow();
    });
});
