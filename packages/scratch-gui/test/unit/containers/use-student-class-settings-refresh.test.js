/* eslint-env jest */
/**
 * ページを開いたときにクラスの AI 設定（生成AI・ルビティー）を読み直す (#1279)。
 * 日をまたいで見える状態に戻ったときも 1 回だけ送り、その日の「参加」に数える (#5557)。
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import useStudentClassSettingsRefresh from '../../../src/containers/use-student-class-settings-refresh.js';
import { CLASSROOM_SESSION_STORAGE_KEY } from '../../../src/reducers/classroom.js';

const mockVerifySession = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: { verifySession: (...args) => mockVerifySession(...args) },
}));

const genaiOf = (dispatch) =>
    dispatch.mock.calls.map(([a]) => a).find((a) => a.type === 'scratch-gui/classroom/SET_STUDENT_GENAI');
const rubyteeOf = (dispatch) =>
    dispatch.mock.calls.map(([a]) => a).find((a) => a.type === 'scratch-gui/classroom/SET_RUBYTEE_ENABLED');

const playShareOf = (dispatch) =>
    dispatch.mock.calls.map(([a]) => a).find((a) => a.type === 'scratch-gui/classroom/SET_PLAY_SHARE_ENABLED');

describe('useStudentClassSettingsRefresh', () => {
    beforeEach(() => mockVerifySession.mockReset());

    test('should apply the settings verify-session returns when a student opens the page', async () => {
        mockVerifySession.mockResolvedValue({ genai: { enabled: false }, rubytee: { enabled: true } });
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: 'student', sessionToken: 's1', dispatch }));
        await waitFor(() => expect(genaiOf(dispatch)).toBeTruthy());
        expect(mockVerifySession).toHaveBeenCalledWith('s1');
        expect(genaiOf(dispatch).genai).toEqual({ enabled: false });
        expect(rubyteeOf(dispatch).enabled).toBe(true);
    });

    // 「作品をスマホで見せる」（EPIC #5707）も、AI の設定と同じ道で届く
    test.each([
        ['on', { playShare: { enabled: true } }, true],
        ['off', { playShare: { enabled: false } }, false],
        ['an older class without it', {}, false],
    ])('should apply the play share setting (%s)', async (_label, answer, enabled) => {
        mockVerifySession.mockResolvedValue({ genai: null, ...answer });
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: 'student', sessionToken: 's1', dispatch }));
        await waitFor(() => expect(playShareOf(dispatch)).toBeTruthy());
        expect(playShareOf(dispatch).enabled).toBe(enabled);
    });

    test('should ask only once even when the session changes later', async () => {
        mockVerifySession.mockResolvedValue({ genai: null });
        const dispatch = jest.fn();
        const { rerender } = renderHook((props) => useStudentClassSettingsRefresh({ ...props, dispatch }), {
            initialProps: { role: 'student', sessionToken: 's1' },
        });
        rerender({ role: 'student', sessionToken: 's2' });
        await waitFor(() => expect(mockVerifySession).toHaveBeenCalledTimes(1));
        // The answer is for s1, which the student no longer holds.
        await new Promise((r) => setTimeout(r, 0));
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('should not ask without a student session', () => {
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: null, sessionToken: null, dispatch }));
        renderHook(() => useStudentClassSettingsRefresh({ role: 'teacher', sessionToken: 't', dispatch }));
        expect(mockVerifySession).not.toHaveBeenCalled();
    });

    test('should hide both when the server rejects the session', async () => {
        mockVerifySession.mockRejectedValue(Object.assign(new Error('gone'), { status: 410 }));
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: 'student', sessionToken: 's1', dispatch }));
        await waitFor(() => expect(genaiOf(dispatch)).toBeTruthy());
        expect(genaiOf(dispatch).genai).toBeNull();
        expect(rubyteeOf(dispatch).enabled).toBe(false);
        expect(playShareOf(dispatch).enabled).toBe(false);
    });

    test('should keep the saved settings on a network error', async () => {
        mockVerifySession.mockRejectedValue(new Error('offline'));
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: 'student', sessionToken: 's1', dispatch }));
        await waitFor(() => expect(mockVerifySession).toHaveBeenCalled());
        await new Promise((r) => setTimeout(r, 0));
        expect(dispatch).not.toHaveBeenCalled();
    });

    // #1795: the same answer carries this assignment's submission, so the menu
    // bar's submit button is not left stale (returned by the teacher, submitted
    // on another PC, or none) — without another request.
    const submissionOf = (dispatch) =>
        dispatch.mock.calls.map(([a]) => a).find((a) => a.type === 'scratch-gui/classroom/SET_SUBMISSION_STATUS');

    test.each([
        ['returned', { status: 'returned', submittedAt: 't1', teacherComment: 'c' }, 'returned', 't1'],
        ['submitted elsewhere', { status: 'submitted', submittedAt: 't2' }, 'submitted', 't2'],
        ['none', null, null, null],
    ])('should apply the submission (%s)', async (_label, submission, status, submittedAt) => {
        mockVerifySession.mockResolvedValue({ genai: null, submission });
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: 'student', sessionToken: 's1', dispatch }));
        await waitFor(() => expect(submissionOf(dispatch)).toBeTruthy());
        expect(submissionOf(dispatch)).toMatchObject({ submissionStatus: status, lastSubmittedAt: submittedAt });
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
    });

    test('should keep the submission when the answer does not carry it', async () => {
        mockVerifySession.mockResolvedValue({ genai: null });
        const dispatch = jest.fn();
        renderHook(() => useStudentClassSettingsRefresh({ role: 'student', sessionToken: 's1', dispatch }));
        await waitFor(() => expect(genaiOf(dispatch)).toBeTruthy());
        expect(submissionOf(dispatch)).toBeUndefined();
    });
});

describe('useStudentClassSettingsRefresh when the page is shown again (#5557)', () => {
    // 2026-12-21 (Mon) 10:00 in Japan.
    const MONDAY = Date.parse('2026-12-21T10:00:00+09:00');
    const HOUR = 60 * 60 * 1000;
    const WEEK = 7 * 24 * HOUR;
    let visibility = 'visible';
    let dispatch;

    const setVisibility = (state) =>
        act(async () => {
            visibility = state;
            document.dispatchEvent(new Event('visibilitychange'));
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
    // Hide the page, let the time pass, and show it again.
    const comeBackAt = async (ms) => {
        await setVisibility('hidden');
        jest.setSystemTime(ms);
        await setVisibility('visible');
    };
    const store = (sessionToken) =>
        window.localStorage.setItem(
            CLASSROOM_SESSION_STORAGE_KEY,
            JSON.stringify({ classroomId: 'c1', sessionToken }),
        );
    const mount = async (props = {}) => {
        const view = renderHook((p) => useStudentClassSettingsRefresh({ ...p, dispatch }), {
            initialProps: { role: 'student', sessionToken: 's1', ...props },
        });
        await act(async () => {
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        return view;
    };

    beforeEach(() => {
        jest.useFakeTimers({ now: MONDAY });
        visibility = 'visible';
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
        store('s1');
        dispatch = jest.fn();
        mockVerifySession.mockReset();
        mockVerifySession.mockResolvedValue({ genai: { enabled: true } });
    });

    afterEach(() => {
        delete document.visibilityState;
        window.localStorage.clear();
        jest.useRealTimers();
    });

    test('should ask once more on the first return of another day, and not again that day', async () => {
        await mount();
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
        await comeBackAt(MONDAY + WEEK);
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
        expect(mockVerifySession).toHaveBeenLastCalledWith('s1');
        await comeBackAt(MONDAY + WEEK + HOUR);
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
        await comeBackAt(MONDAY + 2 * WEEK);
        expect(mockVerifySession).toHaveBeenCalledTimes(3);
    });

    test('should not ask when the page is shown again on the same day', async () => {
        await mount();
        await comeBackAt(MONDAY + 13 * HOUR);
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
    });

    test('should count the days in Japan, like the teacher side', async () => {
        await mount();
        // 23:59 and 00:00 in Japan are the same day in UTC.
        await comeBackAt(Date.parse('2026-12-21T23:59:00+09:00'));
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
        await comeBackAt(Date.parse('2026-12-22T00:00:00+09:00'));
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
        // 08:59 and 09:00 in Japan are two days in UTC.
        await comeBackAt(Date.parse('2026-12-22T09:00:00+09:00'));
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
    });

    test('should not ask while the page is hidden', async () => {
        await mount();
        jest.setSystemTime(MONDAY + WEEK);
        await setVisibility('hidden');
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['a teacher', { role: 'teacher', sessionToken: 't' }],
        ['who has not joined', { role: null, sessionToken: null }],
        // The Ruby tab's panel passes no role: only the code tab's one asks.
        ['the Ruby tab', { role: null, sessionToken: 's1' }],
    ])('should not ask on the screen of %s', async (_label, props) => {
        store(props.sessionToken);
        await mount(props);
        await comeBackAt(MONDAY + WEEK);
        expect(mockVerifySession).not.toHaveBeenCalled();
    });

    test('should ask for the session joined after the page opened, from the day after joining', async () => {
        const { rerender } = await mount({ role: null, sessionToken: null });
        jest.setSystemTime(MONDAY + WEEK);
        store('s2');
        rerender({ role: 'student', sessionToken: 's2' });
        // Joining already counts for that day.
        await comeBackAt(MONDAY + WEEK + HOUR);
        expect(mockVerifySession).not.toHaveBeenCalled();
        await comeBackAt(MONDAY + 2 * WEEK);
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
        expect(mockVerifySession).toHaveBeenCalledWith('s2');
    });

    test('should stop asking after leaving the class or closing the page', async () => {
        const { rerender, unmount } = await mount();
        rerender({ role: null, sessionToken: null });
        await comeBackAt(MONDAY + WEEK);
        rerender({ role: 'student', sessionToken: 's1' });
        unmount();
        await comeBackAt(MONDAY + 2 * WEEK);
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
    });

    // The device just woke up: the network is often not back yet.
    test('should ask again when the network comes back or on the next return if the server was not reached', async () => {
        await mount();
        dispatch.mockClear();
        mockVerifySession.mockRejectedValue(Object.assign(new Error('offline'), { isNetworkError: true }));
        await comeBackAt(MONDAY + WEEK);
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
        await comeBackAt(MONDAY + WEEK + 1000);
        expect(mockVerifySession).toHaveBeenCalledTimes(3);
        expect(dispatch).not.toHaveBeenCalled();
        mockVerifySession.mockResolvedValue({ genai: null });
        const online = () =>
            act(async () => {
                window.dispatchEvent(new Event('online'));
                for (let i = 0; i < 6; i++) await Promise.resolve();
            });
        await online();
        expect(mockVerifySession).toHaveBeenCalledTimes(4);
        await online();
        await comeBackAt(MONDAY + WEEK + HOUR);
        expect(mockVerifySession).toHaveBeenCalledTimes(4);
    });

    // The network changing under a request makes it fail after the page was told it is online.
    test('should ask again at once when the network came back while a request that fails was on its way', async () => {
        await mount();
        let reject;
        mockVerifySession.mockReturnValueOnce(
            new Promise((_resolve, r) => {
                reject = r;
            }),
        );
        await comeBackAt(MONDAY + WEEK);
        await act(async () => {
            window.dispatchEvent(new Event('online'));
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        // One request at a time.
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
        await act(async () => {
            reject(Object.assign(new Error('network changed'), { isNetworkError: true }));
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockVerifySession).toHaveBeenCalledTimes(3);
        await comeBackAt(MONDAY + WEEK + HOUR);
        expect(mockVerifySession).toHaveBeenCalledTimes(3);
    });

    test('should hide both, and ask no more that day, when the seat is gone', async () => {
        await mount();
        dispatch.mockClear();
        mockVerifySession.mockRejectedValue(Object.assign(new Error('gone'), { status: 410 }));
        await comeBackAt(MONDAY + WEEK);
        expect(dispatch.mock.calls.map(([a]) => a.type)).toEqual([
            'scratch-gui/classroom/SET_STUDENT_GENAI',
            'scratch-gui/classroom/SET_RUBYTEE_ENABLED',
            'scratch-gui/classroom/SET_PLAY_SHARE_ENABLED',
        ]);
        expect(genaiOf(dispatch).genai).toBeNull();
        expect(rubyteeOf(dispatch).enabled).toBe(false);
        await comeBackAt(MONDAY + WEEK + HOUR);
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
    });

    // Applying an answer saves this tab's whole session: on a shared PC it would bring back
    // the student who left, or replace the one who joined, in another tab.
    test.each([
        ['another student joined', () => store('other')],
        ['the student left', () => window.localStorage.clear()],
    ])('should not ask when %s in another tab', async (_label, change) => {
        await mount();
        dispatch.mockClear();
        change();
        await comeBackAt(MONDAY + WEEK);
        expect(mockVerifySession).toHaveBeenCalledTimes(1);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test.each([
        ['an answer', (d) => d.resolve({ genai: null })],
        ['a rejection', (d) => d.reject(Object.assign(new Error('gone'), { status: 401 }))],
    ])('should drop %s that arrives after the session changed in another tab', async (_label, settle) => {
        await mount();
        dispatch.mockClear();
        const held = {};
        mockVerifySession.mockReturnValue(
            new Promise((resolve, reject) => {
                Object.assign(held, { resolve, reject });
            }),
        );
        await comeBackAt(MONDAY + WEEK);
        store('other');
        await act(async () => {
            settle(held);
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(mockVerifySession).toHaveBeenCalledTimes(2);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('should not put the old submission back when the student submits while waiting', async () => {
        const { rerender } = await mount({ lastSubmittedAt: 't1' });
        dispatch.mockClear();
        let resolve;
        mockVerifySession.mockReturnValue(
            new Promise((r) => {
                resolve = r;
            }),
        );
        await comeBackAt(MONDAY + WEEK);
        rerender({ role: 'student', sessionToken: 's1', lastSubmittedAt: 't2' });
        await act(async () => {
            resolve({ genai: null, submission: { status: 'returned', submittedAt: 't1' } });
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(dispatch.mock.calls.map(([a]) => a.type)).toEqual([
            'scratch-gui/classroom/SET_STUDENT_GENAI',
            'scratch-gui/classroom/SET_RUBYTEE_ENABLED',
            'scratch-gui/classroom/SET_PLAY_SHARE_ENABLED',
        ]);
    });
});
