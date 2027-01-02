/* eslint-env jest */
/**
 * 前の先生の通信の 401 があとから届いても、いまの先生のログインには触らない（EPIC #5413 の S1）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherAuth, {
    logoutCachedTeacher,
    setCachedTeacherIdToken,
} from '../../../src/containers/use-teacher-auth.js';
import { clearClassroomAccessToken } from '../../../src/lib/google-classroom-auth.js';
import { attemptSilentReauth, clearAuthSession } from '../../../src/lib/teacher-auth.js';
import { flushNotificationMarks } from '../../../src/lib/teacher-notifications-store.js';

jest.mock('../../../src/lib/teacher-notifications-store.js', () => ({ flushNotificationMarks: jest.fn() }));

jest.mock('../../../src/lib/teacher-auth.js', () => ({
    cancelGoogleLogin: jest.fn(),
    loginWithGoogle: jest.fn(),
    requestMicrosoftIdToken: jest.fn(),
    isMicrosoftAuthAvailable: jest.fn(() => false),
    attemptSilentReauth: jest.fn(),
    clearAuthSession: jest.fn(),
    cleanupOnReload: jest.fn(),
}));

jest.mock('../../../src/lib/google-classroom-auth.js', () => ({ clearClassroomAccessToken: jest.fn() }));

const token = (sub, iat = 1) => `h.${btoa(JSON.stringify({ sub, iat }))}.s`;
const A = token('teacher-a');
const B = token('teacher-b');

const renderAuth = () => {
    const showSessionExpiredError = jest.fn();
    const props = { mode: 'teacher', clearError: jest.fn(), setPhase: jest.fn(), showSessionExpiredError };
    const hook = renderHook(() => useTeacherAuth(props));
    act(() => hook.result.current.setIdToken(B));
    return { ...hook, showSessionExpiredError };
};
const switchToA = ({ result }) => {
    act(() => result.current.logoutAuth());
    act(() => result.current.setIdToken(A));
};

describe('useTeacherAuth handleTeacher401', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        attemptSilentReauth.mockReset().mockResolvedValue(null);
        flushNotificationMarks.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    test('a 401 of the teacher before does not log out the one logged in now', async () => {
        const hook = renderAuth();
        const handlerOfB = hook.result.current.handleTeacher401;
        switchToA(hook);
        await act(async () => expect(await handlerOfB()).toBeNull());
        expect(attemptSilentReauth).not.toHaveBeenCalled();
        expect(hook.result.current.idToken).toBe(A);
        expect(hook.showSessionExpiredError).not.toHaveBeenCalled();
    });

    test.each([
        ['renewed', token('teacher-b', 2)],
        ['not renewed', null],
    ])('a login %s only after another teacher logged in is dropped', async (_name, renewed) => {
        let answer;
        attemptSilentReauth.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        const hook = renderAuth();
        let waiting;
        act(() => {
            waiting = hook.result.current.handleTeacher401();
        });
        switchToA(hook);
        await act(async () => {
            answer(renewed);
            expect(await waiting).toBeNull();
        });
        expect(hook.result.current.idToken).toBe(A);
        expect(hook.showSessionExpiredError).not.toHaveBeenCalled();
        // The login of A can be renewed right away.
        attemptSilentReauth.mockResolvedValue(token('teacher-a', 2));
        await act(async () => expect(await hook.result.current.handleTeacher401()).toBe(token('teacher-a', 2)));
    });

    test('tells the renewal that goes on to a call that did not start it (#5483)', async () => {
        let answer;
        attemptSilentReauth.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        const { result } = renderAuth();
        await act(async () => expect(await result.current.waitForRenewal()).toBeNull());
        const renewed = token('teacher-b', 2);
        let waiting;
        act(() => {
            result.current.handleTeacher401();
            waiting = result.current.waitForRenewal();
        });
        await act(async () => {
            answer(renewed);
            expect(await waiting).toBe(renewed);
        });
        // Nothing goes on any more.
        await act(async () => expect(await result.current.waitForRenewal()).toBeNull());
    });

    test('the marks of the notifications not saved yet are sent once before a logout, not when the login expired', async () => {
        const hook = renderAuth();
        act(() => hook.result.current.logoutAuth());
        expect(flushNotificationMarks.mock.calls).toEqual([[B]]);
        setCachedTeacherIdToken(A);
        logoutCachedTeacher();
        expect(flushNotificationMarks.mock.calls).toEqual([[B], [A]]);
        act(() => hook.result.current.setIdToken(B));
        await act(async () => hook.result.current.handleTeacher401());
        expect(hook.result.current.idToken).toBeNull();
        expect(flushNotificationMarks).toHaveBeenCalledTimes(2);
    });

    test('the logout of the menu bar forgets the Google permission too', () => {
        logoutCachedTeacher();
        expect(clearClassroomAccessToken).toHaveBeenCalled();
    });

    test('renews the login, or logs out when it cannot', async () => {
        const hook = renderAuth();
        attemptSilentReauth.mockResolvedValue(token('teacher-b', 2));
        await act(async () => expect(await hook.result.current.handleTeacher401()).toBe(token('teacher-b', 2)));
        expect(hook.result.current.idToken).toBe(token('teacher-b', 2));
        act(() => jest.advanceTimersByTime(5000));
        attemptSilentReauth.mockResolvedValue(null);
        await act(async () => expect(await hook.result.current.handleTeacher401()).toBeNull());
        expect(hook.result.current.idToken).toBeNull();
        expect(hook.showSessionExpiredError).toHaveBeenCalledTimes(1);
    });

    // The screen may be thrown away together with the logout: the hook itself forgets, not an effect of the screen.
    test.each([
        ['logged out', (r) => r.logoutAuth()],
        ['expired', (r) => r.handleTeacher401()],
    ])('forgets the teacher on this PC when the login is %s (#5461)', async (_name, end) => {
        const { result } = renderAuth();
        act(() => result.current.setAuthProvider('microsoft'));
        window.localStorage.setItem('smalruby:classroomTeacher', '{"provider":"microsoft"}');
        window.localStorage.setItem('smalruby:sharedAuthorProfile', '{"authorName":"B"}');
        window.sessionStorage.setItem('smalruby:classroomTeacherToken', '{}');
        clearAuthSession.mockClear();
        await act(async () => {
            await end(result.current);
        });
        expect(window.localStorage.length).toBe(0);
        expect(window.sessionStorage.length).toBe(0);
        expect(clearAuthSession).toHaveBeenCalledWith('microsoft');
    });
});
