/* eslint-env jest */
/**
 * おかえりなさいの画面の「出席番号がちがう」(#1794)。見た目のコンポーネントはスタブにして、
 * container が呼ぶ API・dispatch・渡す props だけを見る。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import { clearPendingKickRequest } from '../../../src/lib/classroom-kick-request-storage.js';
import { LAST_SEATS_STORAGE_KEY } from '../../../src/lib/classroom-last-seats-storage.js';
import classroomReducer, { classroomInitialState } from '../../../src/reducers/classroom.js';

const mockLookupClassroom = jest.fn();
const mockJoinClassroom = jest.fn();
const mockVerifySession = jest.fn();
const mockLeaveClassroom = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        lookupClassroom: (...args) => mockLookupClassroom(...args),
        joinClassroom: (...args) => mockJoinClassroom(...args),
        verifySession: (...args) => mockVerifySession(...args),
        leaveClassroom: (...args) => mockLeaveClassroom(...args),
    },
}));

let mockProps = null;
jest.mock('../../../src/components/classroom-modal/classroom-modal.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockProps = props;
        return null;
    },
}));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => ({
    __esModule: true,
    default: (Component) => Component,
}));
jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => ({}),
    clearClasscode: () => {},
}));
const mockLogWarn = jest.fn();
jest.mock('../../../src/lib/log.js', () => ({
    __esModule: true,
    default: { warn: (...args) => mockLogWarn(...args) },
}));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
jest.mock('../../../src/containers/use-kick-request-polling.js', () => ({ __esModule: true, default: () => {} }));
jest.mock('../../../src/containers/use-student-submit.js', () => ({ __esModule: true, default: () => ({}) }));
let mockContinueOptions = null;
let mockRefreshContinueOptions = () => Promise.resolve();
let mockHasStarter = false;
let mockRefreshLesson = () => Promise.resolve();
jest.mock('../../../src/containers/use-student-assignment.js', () => ({
    __esModule: true,
    default: () => ({
        continueOptions: mockContinueOptions,
        hasStarter: mockHasStarter,
        handleJoined: () => Promise.resolve('student-joined'),
        refreshLesson: () => mockRefreshLesson(),
        refreshContinueOptions: () => mockRefreshContinueOptions(),
        setHasAssignment: () => {},
    }),
}));

const mockStore = configureStore();

const SESSION = {
    role: 'student',
    sessionToken: 'tok',
    classroomId: 'c1',
    joinCode: 'ABC123',
    seatNumber: 3,
    className: '1年1組',
};

const renderModal = (classroom, gui = {}) => {
    const store = mockStore({
        scratchGui: {
            classroom: { role: null, sessionToken: null, ...classroom },
            vm: null,
            projectTitle: '',
            lessonMode: { progress: {} },
            ...gui,
        },
    });
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomModal />
            </IntlProvider>
        </Provider>,
    );
    return store;
};

const lookup = () => ({
    classroomId: 'c1',
    groupId: 'g1',
    className: '1年1組',
    assignmentName: '課題',
    studentCount: 40,
    takenSeats: [],
    activeKickRequestIds: [],
    expiresAt: null,
});

describe('ClassroomModal: wrong seat on the welcome back screen (#1794)', () => {
    beforeEach(() => {
        mockProps = null;
        mockLookupClassroom.mockReset();
        mockJoinClassroom.mockReset();
        mockVerifySession.mockReset();
        mockLeaveClassroom.mockReset();
        mockVerifySession.mockResolvedValue({ valid: true, hasAssignment: false, submission: null });
        mockLeaveClassroom.mockResolvedValue({});
        mockLookupClassroom.mockResolvedValue(lookup());
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    test('opens on the welcome back screen while joined', async () => {
        renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockProps.phase).toBe('student-status');
    });

    test("frees the seat, goes to the same assignment's seat selection and forgets that seat", async () => {
        window.localStorage.setItem(LAST_SEATS_STORAGE_KEY, JSON.stringify({ 'group:g1': 3, 'group:g2': 4 }));
        const store = renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockLeaveClassroom).toHaveBeenCalledWith('tok', 'c1');
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockLookupClassroom).toHaveBeenCalledWith('ABC123');
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.previousSeat).toBeNull();
        expect(JSON.parse(window.localStorage.getItem(LAST_SEATS_STORAGE_KEY))).toEqual({ 'group:g2': 4 });
    });

    test('leaves the welcome back screen when the session turns out dead (#1797)', async () => {
        // A seat the teacher freed and another student took answers 401 (not 410 kicked):
        // without a session the welcome back screen would read 「出席番号null」.
        mockVerifySession.mockRejectedValue({ status: 401, body: {} });
        const store = renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-join');
    });

    // A check that could not tell whether the session is alive must not throw the session away (#3907):
    // the seat stays taken on the server, so joining again finds the own seat 「使用中」.
    // The error is shown only when the session could not be checked; after it was confirmed the
    // screen goes on as it is.
    test.each([
        ['the server fails (5xx)', () => mockVerifySession.mockRejectedValue({ status: 500, body: {} }), true],
        [
            'the request does not reach the server (aborted on reload, offline)',
            () =>
                mockVerifySession.mockRejectedValue(
                    Object.assign(new Error('Failed to fetch'), { isNetworkError: true }),
                ),
            true,
        ],
        [
            'a later step of the check throws after the session was confirmed',
            () => {
                mockRefreshLesson = () => Promise.reject(new Error('boom'));
            },
            false,
        ],
    ])('keeps the session when %s (#3907)', async (_label, arrange, showsError) => {
        arrange();
        const store = renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        mockRefreshLesson = () => Promise.resolve();
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(!!mockProps.error).toBe(showsError);
    });

    // A 5xx of the check with a sentence without a translation (a gateway answered, #4197): the error
    // is the general sentence of a server problem, not the English sentence alone.
    test('shows the general sentence of a server problem when the check answers a 5xx in English (#4197)', async () => {
        mockVerifySession.mockRejectedValue(
            Object.assign(new Error('Service temporarily unavailable, upstream timeout'), { status: 503 }),
        );
        const store = renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.error).toBe('Something went wrong on the server. Please wait a moment and try again.');
    });

    // After the session was confirmed, a later step that throws must not drop what the screen sends
    // (#4145): welcome_view (statusCheckedSeq) and the lesson progress to the class.
    test('still counts the check and sends the progress when a later step throws after the session was confirmed (#4145)', async () => {
        mockRefreshLesson = () => Promise.reject(new Error('boom'));
        const store = renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        mockRefreshLesson = () => Promise.resolve();
        expect(mockProps.statusCheckedSeq).toBe(1);
        const types = store.getActions().map((a) => a.type);
        expect(types).toContain('scratch-gui/lesson-mode/RELOAD_PROGRESS');
        expect(types).toContain('scratch-gui/lesson-mode/REQUEST_PROGRESS_SEND');
        expect(mockProps.isLoading).toBe(false);
    });

    // A check that did not get through counts nothing and sends nothing (the session may be dead).
    test('neither counts the check nor sends the progress when the check fails (#4145)', async () => {
        mockVerifySession.mockRejectedValue({ status: 500, body: {} });
        const store = renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        expect(mockProps.statusCheckedSeq).toBe(0);
        const types = store.getActions().map((a) => a.type);
        expect(types).not.toContain('scratch-gui/lesson-mode/RELOAD_PROGRESS');
        expect(types).not.toContain('scratch-gui/lesson-mode/REQUEST_PROGRESS_SEND');
    });

    // ↻ after a check that failed: once the check gets through, its error goes away (#3907 review).
    test('clears the error of a failed check when ↻ gets through (#3907)', async () => {
        mockVerifySession.mockRejectedValueOnce({ status: 500, body: {} });
        renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        expect(mockProps.error).toBeTruthy();
        await act(async () => {
            await mockProps.onRefreshStudentStatus();
        });
        expect(mockProps.error).toBeNull();
        expect(mockProps.phase).toBe('student-status');
    });

    // ↻ takes away only the error of the failed check, not one another action showed after it (#3907 review).
    test('keeps the error another action showed after a failed check when ↻ gets through (#3907)', async () => {
        mockVerifySession.mockRejectedValueOnce({ status: 500, body: {} });
        renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        expect(mockProps.error).toBeTruthy();
        mockLookupClassroom.mockRejectedValueOnce({ status: 0 });
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockProps.errorTitle).toBe('Could not switch seats');
        await act(async () => {
            await mockProps.onRefreshStudentStatus();
        });
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.errorTitle).toBe('Could not switch seats');
    });

    test('leaves a reason in the console when it throws the session away (#3907)', async () => {
        mockVerifySession.mockRejectedValue({ status: 401, body: {} });
        mockLogWarn.mockClear();
        renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockLogWarn).toHaveBeenCalledWith(
            expect.stringContaining('classroom session cleared'),
            expect.objectContaining({ status: 401 }),
        );
    });

    test('goes to the join screen when the student was removed and the class cannot be looked up', async () => {
        // The session is gone: the welcome back screen would read 「出席番号null」 (#1797).
        mockVerifySession.mockRejectedValue({
            status: 410,
            body: { reason: 'kicked', joinCode: 'KCK111', className: '1年1組', seatNumber: 3 },
        });
        mockLookupClassroom.mockRejectedValue({ status: 0 });
        const store = renderModal(SESSION);
        await act(async () => {
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockLookupClassroom).toHaveBeenCalledWith('KCK111');
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.kickedNotice).toBeNull();
        expect(mockProps.isLoading).toBe(false);
    });

    // #3919: the session may die between opening and pressing; leaving then answers 401 / 410.
    test.each([
        [401, {}],
        [410, { reason: 'kicked', joinCode: 'ABC123', className: '1年1組', seatNumber: 3 }],
    ])('goes on to the seat selection when leaving answers %i (no seat to free any more)', async (status, body) => {
        window.localStorage.setItem(LAST_SEATS_STORAGE_KEY, JSON.stringify({ 'group:g1': 3 }));
        mockLookupClassroom.mockResolvedValue({ ...lookup(), takenSeats: [3, 5] });
        mockLeaveClassroom.mockRejectedValueOnce({ status, body });
        const store = renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.errorTitle).not.toBe('Could not switch seats');
        // The seat was not freed by this session: another student may hold it now.
        expect(mockProps.takenSeats).toEqual([3, 5]);
        expect(mockProps.previousSeat).toBeNull();
        // No "you were removed" banner, the same screen as when the check for the join code answers (#4146).
        expect(mockProps.kickedNotice).toBeNull();
        expect(mockProps.isLoading).toBe(false);
    });

    // #4367: the lookup needs no session, so a 401 / 410 from it says nothing about the session,
    // which stays: the error must not say the session is no longer valid, nor show English alone.
    test.each([
        ['401', Object.assign(new Error('Invalid or expired session'), { status: 401 })],
        ['410', Object.assign(new Error('You were removed from this classroom'), { status: 410 })],
    ])('says the server had a problem when the lookup answers %s (#4367)', async (_label, err) => {
        mockLookupClassroom.mockRejectedValueOnce(err);
        const store = renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockLeaveClassroom).not.toHaveBeenCalled();
        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.errorTitle).toBe('Could not switch seats');
        expect(mockProps.error).toBe('Something went wrong on the server. Please wait a moment and try again.');
    });

    // The join code sentences stay for the lookup: an assignment that has ended says so (#1924).
    test('says the assignment has ended when the lookup answers so (#4367)', async () => {
        mockLookupClassroom.mockRejectedValueOnce(
            Object.assign(new Error('Classroom is no longer active'), { status: 404 }),
        );
        renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockProps.error).toMatch(/This assignment has ended/);
    });

    test('does not show the seat it just freed as in use (#1797)', async () => {
        mockLookupClassroom.mockResolvedValue({ ...lookup(), takenSeats: [3, 5] });
        renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.takenSeats).toEqual([5]);
    });

    test('a failed lookup keeps the session (looked up before leaving)', async () => {
        mockLookupClassroom.mockRejectedValue({ status: 0 });
        const store = renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockLeaveClassroom).not.toHaveBeenCalled();
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.isLoading).toBe(false);
        // Already joined: the seat could not be switched (#1924 Q1), not「参加できませんでした」.
        expect(mockProps.errorTitle).toBe('Could not switch seats');
    });

    test('a failed leave keeps the session and the student can try again', async () => {
        mockLeaveClassroom.mockRejectedValueOnce({ status: 0 });
        const store = renderModal(SESSION);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.errorTitle).toBe('Could not switch seats');
        // retry
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockLeaveClassroom).toHaveBeenCalledTimes(2);
        expect(mockProps.phase).toBe('student-seat');
    });

    test('the modal cannot be closed while switching the seat', async () => {
        let finishLeave;
        mockLeaveClassroom.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finishLeave = resolve;
                }),
        );
        const store = renderModal(SESSION);
        let pending;
        await act(async () => {
            pending = mockProps.onWrongSeat();
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockProps.isLoading).toBe(true);
        act(() => mockProps.onClose());
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLOSE_MODAL');
        await act(async () => {
            finishLeave({});
            await pending;
        });
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.isLoading).toBe(false);
        act(() => mockProps.onClose());
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLOSE_MODAL');
    });
});

describe("ClassroomModal: offer this assignment's submission after a reload (#1825)", () => {
    const CURRENT = { classroomId: 'c1', submittedAt: '2026-11-10T01:00:00.000Z', projectUrl: 'https://x/cur.sb3' };
    const emptyVm = { runtime: { targets: [{ blocks: { _blocks: {} } }, { blocks: { _blocks: {} } }] } };
    const settle = () =>
        act(async () => {
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });

    beforeEach(() => {
        mockProps = null;
        mockVerifySession.mockReset();
        mockVerifySession.mockResolvedValue({ valid: true, hasAssignment: true, submission: null });
        mockContinueOptions = { current: CURRENT, previous: null };
        mockRefreshContinueOptions = () => Promise.resolve();
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    test('offers it once the session is confirmed on the untouched new project', async () => {
        renderModal(SESSION, { vm: emptyVm, projectChanged: false });
        await settle();
        expect(mockProps.offerCurrentSubmission).toBe(true);
    });

    test.each([
        ['has blocks', {}, { vm: { runtime: { targets: [{ blocks: { _blocks: { a: {} } } }] } } }],
        ['was changed', {}, { projectChanged: true }],
        ['came from outside', { projectFromOutside: true }, {}],
    ])('does not offer it when the project %s', async (_label, classroom, gui) => {
        renderModal({ ...SESSION, ...classroom }, { vm: emptyVm, projectChanged: false, ...gui });
        await settle();
        expect(mockProps.offerCurrentSubmission).toBe(false);
    });

    test('does not offer the submission already loaded in this tab', async () => {
        renderModal(
            { ...SESSION, studentLoadedSubmission: 'c1:2026-11-10T01:00:00.000Z' },
            { vm: emptyVm, projectChanged: false },
        );
        await settle();
        expect(mockProps.offerCurrentSubmission).toBe(false);
    });

    test('does not offer it when the session check fails', async () => {
        mockVerifySession.mockRejectedValue({ status: 500, body: {} });
        renderModal(SESSION, { vm: emptyVm, projectChanged: false });
        await settle();
        expect(mockProps.offerCurrentSubmission).toBeFalsy();
    });
    test('keeps the screen busy (main button not pressable) until the submissions answer arrives', async () => {
        let answer;
        mockRefreshContinueOptions = () =>
            new Promise((resolve) => {
                answer = resolve;
            });
        renderModal(SESSION, { vm: emptyVm, projectChanged: false });
        await settle();
        // verify-session has answered, the submissions have not: 「つづける」 must not be pressable yet.
        expect(mockVerifySession).toHaveBeenCalled();
        expect(answer).toEqual(expect.any(Function));
        expect(mockProps.isLoading).toBe(true);
        await act(async () => {
            answer();
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockProps.isLoading).toBe(false);
        expect(mockProps.offerCurrentSubmission).toBe(true);
    });
});

describe('ClassroomModal: start from the starter after a reload, not submitted yet', () => {
    const emptyVm = { runtime: { targets: [{ blocks: { _blocks: {} } }, { blocks: { _blocks: {} } }] } };

    beforeEach(() => {
        mockProps = null;
        mockVerifySession.mockReset();
        mockVerifySession.mockResolvedValue({ valid: true, hasAssignment: true, submission: null });
        mockContinueOptions = null;
        mockRefreshContinueOptions = () => Promise.resolve();
        mockHasStarter = false;
        mockRefreshLesson = () => Promise.resolve();
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    afterEach(() => {
        mockHasStarter = false;
        mockRefreshLesson = () => Promise.resolve();
    });

    test('stays busy until the assignment (its starter) answers, then the main button is the starter', async () => {
        let answer;
        mockRefreshLesson = () =>
            new Promise((resolve) => {
                answer = () => {
                    // the hook learns of the starter from the assignment answer
                    mockHasStarter = true;
                    resolve();
                };
            });
        renderModal(SESSION, { vm: emptyVm, projectChanged: false });
        await act(async () => {
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        // verify-session and the submissions have answered, the assignment has not:
        // 「つづける」 must not be pressable, and the screen is not yet counted as checked (GA).
        expect(answer).toEqual(expect.any(Function));
        expect(mockProps.isLoading).toBe(true);
        expect(mockProps.statusCheckedSeq).toBe(0);
        expect(mockProps.offerStarter).toBe(false);
        await act(async () => {
            answer();
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockProps.isLoading).toBe(false);
        expect(mockProps.statusCheckedSeq).toBe(1);
        expect(mockProps.offerStarter).toBe(true);
        expect(mockProps.offerCurrentSubmission).toBe(false);
    });
});

describe('ClassroomModal: wrong seat after moving to another assignment (#3871)', () => {
    // A session moved by the list, the stream or a URL holds no join code (the move does not tell it).
    const MOVED = { ...SESSION, joinCode: null };
    const flush = async () => {
        for (let i = 0; i < 8; i++) await Promise.resolve();
    };

    beforeEach(() => {
        mockProps = null;
        mockLookupClassroom.mockReset();
        mockJoinClassroom.mockReset();
        mockVerifySession.mockReset();
        mockLeaveClassroom.mockReset();
        mockVerifySession.mockResolvedValue({
            valid: true,
            hasAssignment: false,
            submission: null,
            joinCode: 'XYZ789',
        });
        mockLeaveClassroom.mockResolvedValue({});
        mockLookupClassroom.mockResolvedValue(lookup());
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    test('keeps the join code the session check answers in the session', async () => {
        const store = renderModal(MOVED);
        await act(flush);
        const set = store.getActions().filter((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
        expect(set.length).toBeGreaterThan(0);
        expect(set[set.length - 1]).toEqual(expect.objectContaining({ joinCode: 'XYZ789', sessionToken: 'tok' }));
    });

    test('keeps the Rubytee setting the same check answers when it puts the join code in', async () => {
        // The teacher turned Rubytee on after the student moved: the check says so, and putting the
        // join code in the session must not set the old value back.
        mockVerifySession.mockResolvedValue({
            valid: true,
            hasAssignment: false,
            submission: null,
            joinCode: 'XYZ789',
            rubytee: { enabled: true },
        });
        const store = renderModal({ ...MOVED, rubyteeEnabled: false });
        await act(flush);
        const state = store
            .getActions()
            .reduce(classroomReducer, { ...classroomInitialState, ...MOVED, rubyteeEnabled: false });
        expect(state.joinCode).toBe('XYZ789');
        expect(state.rubyteeEnabled).toBe(true);
    });

    test("goes to the same assignment's seat selection with the join code the server answers", async () => {
        const store = renderModal(MOVED);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockLookupClassroom).toHaveBeenCalledWith('XYZ789');
        expect(mockLeaveClassroom).toHaveBeenCalledWith('tok', 'c1');
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.previousSeat).toBeNull();
    });

    test('picking another seat joins the same assignment with that seat', async () => {
        mockJoinClassroom.mockResolvedValue({
            classroomId: 'c1',
            groupId: 'g1',
            className: '1年1組',
            assignmentName: '課題',
            seatNumber: 5,
            memberId: 'm5',
            sessionToken: 'tok5',
        });
        const store = renderModal(MOVED);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockProps.phase).toBe('student-seat');
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
            await flush();
        });
        expect(mockJoinClassroom).toHaveBeenCalledWith('XYZ789', 5, null, null);
        expect(
            store
                .getActions()
                .filter((a) => a.type === 'scratch-gui/classroom/SET_SESSION')
                .pop(),
        ).toEqual(expect.objectContaining({ joinCode: 'XYZ789', seatNumber: 5, sessionToken: 'tok5' }));
    });

    // #3919: a dead session (401 / 410) cannot switch seats; going back to the join screen
    // (as the welcome back check does) lets the student go on without calling the teacher.
    test('goes to the join screen when the check for the join code answers 401', async () => {
        const store = renderModal(MOVED);
        await act(flush);
        mockVerifySession.mockRejectedValueOnce({ status: 401, body: {} });
        mockLogWarn.mockClear();
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        // The reason is left in the console here too (#3907).
        expect(mockLogWarn).toHaveBeenCalledWith(
            expect.stringContaining('classroom session cleared'),
            expect.objectContaining({ status: 401 }),
        );
        expect(mockLookupClassroom).not.toHaveBeenCalled();
        expect(mockLeaveClassroom).not.toHaveBeenCalled();
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.errorTitle).not.toBe('Could not switch seats');
        expect(mockProps.isLoading).toBe(false);
    });

    test('goes to the join screen when the check for the join code answers 410', async () => {
        const store = renderModal(MOVED);
        await act(flush);
        mockVerifySession.mockRejectedValueOnce({ status: 410, body: {} });
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.errorTitle).not.toBe('Could not switch seats');
    });

    test('goes to the seat selection of the assignment when the student was removed (410 kicked)', async () => {
        const store = renderModal(MOVED);
        await act(flush);
        mockVerifySession.mockRejectedValueOnce({
            status: 410,
            body: { reason: 'kicked', joinCode: 'KCK111', className: '1年1組', seatNumber: 3 },
        });
        await act(async () => {
            await mockProps.onWrongSeat();
            await flush();
        });
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockLookupClassroom).toHaveBeenCalledWith('KCK111');
        expect(mockLeaveClassroom).not.toHaveBeenCalled();
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.previousSeat).toBeNull();
        // The student pressed it saying the seat was not theirs: no "you were removed" banner,
        // the same screen as when leaving answers 410 kicked (#4146).
        expect(mockProps.kickedNotice).toBeNull();
    });

    test('goes to the join screen when the student was removed and the class cannot be looked up', async () => {
        const store = renderModal(MOVED);
        await act(flush);
        mockVerifySession.mockRejectedValueOnce({
            status: 410,
            body: { reason: 'kicked', joinCode: 'KCK111', className: '1年1組', seatNumber: 3 },
        });
        mockLookupClassroom.mockRejectedValueOnce({ status: 0 });
        await act(async () => {
            await mockProps.onWrongSeat();
            await flush();
        });
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-join');
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.isLoading).toBe(false);
    });

    test('another failure of the check keeps the session and says the seat could not be switched', async () => {
        const store = renderModal(MOVED);
        await act(flush);
        mockVerifySession.mockRejectedValueOnce({ status: 0 });
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.errorTitle).toBe('Could not switch seats');
        expect(mockProps.isLoading).toBe(false);
    });

    // #4367: a check that fails for another reason than a dead session keeps the session, so the
    // error must not say the session is no longer valid; a 5xx says the server had a problem.
    test.each([
        ['a 5xx without a translation', Object.assign(new Error('Service temporarily unavailable'), { status: 503 })],
        ['a 500', Object.assign(new Error('Internal server error'), { status: 500 })],
    ])('says the server had a problem when the check answers %s (#4367)', async (_label, err) => {
        const store = renderModal(MOVED);
        await act(flush);
        mockVerifySession.mockRejectedValueOnce(err);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.errorTitle).toBe('Could not switch seats');
        expect(mockProps.error).toBe('Something went wrong on the server. Please wait a moment and try again.');
        expect(mockLookupClassroom).not.toHaveBeenCalled();
    });

    test('says why and what to do when the assignment has no join code', async () => {
        mockVerifySession.mockResolvedValue({ valid: true, hasAssignment: false, submission: null, joinCode: null });
        const store = renderModal(MOVED);
        await act(async () => {
            await mockProps.onWrongSeat();
        });
        expect(mockLookupClassroom).not.toHaveBeenCalled();
        expect(mockLeaveClassroom).not.toHaveBeenCalled();
        expect(store.getActions().map((a) => a.type)).not.toContain('scratch-gui/classroom/CLEAR_SESSION');
        expect(mockProps.phase).toBe('student-status');
        expect(mockProps.errorTitle).toBe('Could not switch seats');
        expect(mockProps.error).toMatch(/teacher/);
        expect(mockProps.isLoading).toBe(false);
    });
});
