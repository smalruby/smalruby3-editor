/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import useGoogleClassroom from '../../../src/containers/use-google-classroom.js';
import classroomAPI from '../../../src/lib/classroom-api.js';
import { setAdminPolicyNoticeHost } from '../../../src/lib/google-admin-policy-notice.js';
import * as auth from '../../../src/lib/google-classroom-auth.js';

jest.mock('../../../src/lib/google-classroom-auth.js', () => ({
    requestClassroomAccessToken: jest.fn(),
    clearClassroomAccessToken: jest.fn(),
    chooseClassroomAccountNextTime: jest.fn(),
    getCachedClassroomAccessToken: jest.fn(() => null),
}));

const renderGoogle = (selectedClassroom = null, newToken = null) => {
    const clearError = jest.fn();
    const setPhase = jest.fn();
    const showError = jest.fn();
    const setIsLoading = jest.fn();
    const loadGroups = jest.fn();
    const handleTeacher401 = jest.fn(async () => newToken);
    const hook = renderHook(() =>
        useGoogleClassroom({
            idToken: 'token',
            selectedClassroom,
            setSelectedClassroom: jest.fn(),
            setClassrooms: jest.fn(),
            clearError,
            showError,
            intl: { formatMessage: (m) => m.defaultMessage },
            setIsLoading,
            setPhase,
            handleTeacher401,
            loadGroups,
        }),
    );
    return { ...hook, clearError, setPhase, showError, setIsLoading, loadGroups, handleTeacher401 };
};

describe('useGoogleClassroom clears the error of the screen left behind (#3239)', () => {
    test('opening the post-to-Google-Classroom screen clears the error', () => {
        const { result, clearError, setPhase } = renderGoogle();
        act(() => {
            result.current.handleShowPostAssignment();
        });
        expect(clearError).toHaveBeenCalled();
        expect(setPhase).toHaveBeenCalledWith('teacher-post-assignment');
    });

    test('going back to the assignment clears the error', () => {
        const { result, clearError, setPhase } = renderGoogle();
        act(() => {
            result.current.handleBackToDetail();
        });
        expect(clearError).toHaveBeenCalled();
        expect(setPhase).toHaveBeenCalledWith('teacher-class-detail');
    });
});

describe('useGoogleClassroom Google sign-in failures (#3458)', () => {
    const authError = (code) => {
        const err = new Error(`Google Classroom authentication failed: ${code}`);
        err.googleAuthError = code;
        return err;
    };

    test('closing the popup while loading courses shows no error', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('popup_closed'));
        const { result, showError, setIsLoading } = renderGoogle();
        await act(async () => {
            await result.current.handleLoadGoogleCourses();
        });
        expect(showError).not.toHaveBeenCalled();
        expect(setIsLoading).toHaveBeenLastCalledWith(false);
    });

    test('a blocked popup while loading courses asks to allow pop-ups', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('popup_failed_to_open'));
        const { result, showError } = renderGoogle();
        await act(async () => {
            await result.current.handleLoadGoogleCourses();
        });
        expect(showError).toHaveBeenCalledWith(expect.stringContaining('pop-ups'));
    });

    test('declining access while posting shows no error', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('access_denied'));
        const { result, showError } = renderGoogle({ classroomId: 'c1', joinCode: 'ABC123' });
        await act(async () => {
            await expect(result.current.handlePostAssignment('t', 'd')).rejects.toThrow();
        });
        expect(showError).not.toHaveBeenCalled();
    });

    test('an admin policy refusal while posting explains it', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('admin_policy_enforced'));
        const { result, showError } = renderGoogle({ classroomId: 'c1', joinCode: 'ABC123' });
        await act(async () => {
            await expect(result.current.handlePostAssignment('t', 'd')).rejects.toThrow();
        });
        expect(showError).toHaveBeenCalledWith(expect.stringContaining('administrator'));
    });

    describe('with the notice for teachers on the page (#3494)', () => {
        let open;
        let unregister;

        beforeEach(() => {
            open = jest.fn();
            unregister = setAdminPolicyNoticeHost(open);
        });

        afterEach(() => unregister());

        test('an admin policy refusal opens the notice instead of the error', async () => {
            auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('admin_policy_enforced'));
            const { result, showError } = renderGoogle();
            await act(async () => {
                await result.current.handleLoadGoogleCourses();
            });
            expect(open).toHaveBeenCalledTimes(1);
            expect(showError).not.toHaveBeenCalled();
        });

        test('an admin policy refusal while checking the linked class opens the notice', async () => {
            auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('admin_policy_enforced'));
            const { result } = renderGoogle();
            await act(async () => {
                await result.current.handleVerifyGoogleCourseAccess({ groupId: 'g', googleClassroomCourseId: 'c' });
            });
            expect(open).toHaveBeenCalledTimes(1);
            expect(result.current.googleCourseAccess.verifyFailed).toBe(true);
        });

        test('closing the popup does not open the notice', async () => {
            auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('popup_closed'));
            const { result } = renderGoogle();
            await act(async () => {
                await result.current.handleLoadGoogleCourses();
            });
            expect(open).not.toHaveBeenCalled();
        });
    });
});

describe('useGoogleClassroom reading the classes to import (EPIC #5413 P10)', () => {
    const load = async (result) => {
        await act(async () => {
            await result.current.handleLoadGoogleCourses();
        });
    };
    let list;
    beforeEach(() => {
        auth.requestClassroomAccessToken.mockResolvedValue('google');
        auth.clearClassroomAccessToken.mockClear();
        auth.chooseClassroomAccountNextTime.mockClear();
        list = jest.spyOn(classroomAPI, 'listGoogleCourses');
    });
    afterEach(() => list.mockRestore());

    test('reads the classes, and the imported ones again', async () => {
        list.mockResolvedValue({ courses: [{ courseId: 'c1' }] });
        const { result, loadGroups } = renderGoogle();
        expect(result.current.googleCoursesStatus).toBe('idle');
        await load(result);
        expect(result.current.googleCoursesStatus).toBe('loaded');
        expect(result.current.googleCourses).toEqual([{ courseId: 'c1' }]);
        expect(loadGroups).toHaveBeenCalled();
        // The permission is kept: Google is not asked again.
        expect(auth.chooseClassroomAccountNextTime).not.toHaveBeenCalled();
    });

    test('no class at all: the next connection lets the teacher choose another account (#5444)', async () => {
        list.mockResolvedValueOnce({ courses: [] });
        list.mockResolvedValueOnce({ courses: [{ courseId: 'c1' }] });
        const { result, showError } = renderGoogle();
        await load(result);
        expect(result.current.googleCoursesStatus).toBe('loaded');
        expect(showError).not.toHaveBeenCalled();
        expect(auth.chooseClassroomAccountNextTime).toHaveBeenCalledTimes(1);
        await load(result);
        expect(result.current.googleCourses).toEqual([{ courseId: 'c1' }]);
        expect(auth.chooseClassroomAccountNextTime).toHaveBeenCalledTimes(1);
    });

    test('no class at all: the forgotten permission is not used to check the linked class (#5444)', async () => {
        list.mockResolvedValueOnce({ courses: [] });
        const access = jest.spyOn(classroomAPI, 'getGoogleCourseAccess').mockResolvedValue({ status: 'teacher' });
        const { result } = renderGoogle();
        await load(result);
        await act(async () => {
            await result.current.handleCheckGoogleCourseAccess({ groupId: 'g', googleClassroomCourseId: 'c' });
        });
        expect(access).not.toHaveBeenCalled();
        access.mockRestore();
    });

    test.each([
        [
            'the permission is not enough',
            { status: 403, body: { reason: 'googlePermissionDenied' } },
            'check every item',
            true,
        ],
        ['a box was left unchecked', { googleReason: 'googlePermissionDenied' }, 'check every item', false],
        ['the permission ran out', { status: 401, body: { reason: 'googleTokenExpired' } }, 'expired', true],
        ['the network is down', { isNetworkError: true }, 'internet connection', false],
        [
            'Google answered with another error',
            { status: 502, body: { reason: 'googleApiError' } },
            'could not read',
            false,
        ],
    ])('%s: says why, and never that a post failed', async (_label, fields, words, cleared) => {
        list.mockRejectedValue(Object.assign(new Error('raw'), fields));
        const { result, showError, handleTeacher401 } = renderGoogle();
        await load(result);
        expect(result.current.googleCoursesStatus).toBe('failed');
        expect(showError).toHaveBeenCalledWith(expect.stringContaining(words));
        expect(showError.mock.calls[0][0]).not.toContain('post');
        expect(auth.clearClassroomAccessToken).toHaveBeenCalledTimes(cleared ? 1 : 0);
        expect(handleTeacher401).not.toHaveBeenCalled();
    });

    // Every item was allowed, and Google still refused: this account may not use Google Classroom (#5444).
    test.each([
        ['refused by Google', { status: 403, body: { reason: 'googlePermissionDenied' } }, 1],
        ['the permission ran out', { status: 401, body: { reason: 'googleTokenExpired' } }, 0],
        ['a box was left unchecked', { googleReason: 'googlePermissionDenied' }, 0],
    ])('%s: whether the next connection lets the teacher choose another account', async (_label, fields, times) => {
        list.mockRejectedValue(Object.assign(new Error('raw'), fields));
        const { result } = renderGoogle();
        await load(result);
        expect(auth.chooseClassroomAccountNextTime).toHaveBeenCalledTimes(times);
    });

    test('closing the Google window is a failure without an error', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(
            Object.assign(new Error('closed'), { googleAuthError: 'popup_closed' }),
        );
        const { result, showError } = renderGoogle();
        await load(result);
        expect(result.current.googleCoursesStatus).toBe('failed');
        expect(showError).not.toHaveBeenCalled();
    });

    test('an expired Smalruby login is renewed, and the classes are read again', async () => {
        list.mockRejectedValueOnce(Object.assign(new Error('Invalid token'), { status: 401 }));
        list.mockResolvedValueOnce({ courses: [] });
        const { result, handleTeacher401, loadGroups } = renderGoogle(null, 'new');
        await load(result);
        expect(handleTeacher401).toHaveBeenCalled();
        // The renewed login reads the class list by itself. This one still has the old login: its
        // answer would leave the class list loading forever.
        expect(loadGroups).not.toHaveBeenCalled();
        expect(list).toHaveBeenLastCalledWith('new', 'google');
        expect(result.current.googleCoursesStatus).toBe('loaded');
        expect(auth.clearClassroomAccessToken).not.toHaveBeenCalled();
    });

    describe('choosing another Google account on the screen of the classes (#5453)', () => {
        const A = [{ courseId: 'a1' }];
        const B = [{ courseId: 'b1' }];
        const chooseAccount = (result) => act(() => result.current.handleChooseGoogleAccount());
        const closed = () => Object.assign(new Error('closed'), { googleAuthError: 'popup_closed' });
        const loaded = async () => {
            list.mockResolvedValueOnce({ courses: A });
            const hook = renderGoogle();
            await load(hook.result);
            return hook;
        };

        test('asks for the account, and shows the classes of the chosen one', async () => {
            const { result } = await loaded();
            auth.requestClassroomAccessToken.mockResolvedValueOnce('google-b');
            list.mockResolvedValueOnce({ courses: B });
            await chooseAccount(result);
            expect(auth.chooseClassroomAccountNextTime).toHaveBeenCalledTimes(1);
            expect(list).toHaveBeenLastCalledWith('token', 'google-b');
            expect(result.current.googleCourses).toEqual(B);
            expect(result.current.googleCoursesStatus).toBe('loaded');
        });

        test.each([
            ['closed', closed(), 0],
            ['not opened', Object.assign(new Error('blocked'), { googleAuthError: 'popup_failed_to_open' }), 1],
        ])('the window was %s: the classes before are back', async (_label, error, errors) => {
            const { result, showError, setIsLoading } = await loaded();
            auth.requestClassroomAccessToken.mockRejectedValueOnce(error);
            await chooseAccount(result);
            expect(result.current.googleCourses).toEqual(A);
            expect(result.current.googleCoursesStatus).toBe('loaded');
            expect(showError).toHaveBeenCalledTimes(errors);
            expect(setIsLoading).toHaveBeenLastCalledWith(false);
        });

        test('the chosen account has no class: says so, and not the classes before', async () => {
            const { result } = await loaded();
            list.mockResolvedValueOnce({ courses: [] });
            await chooseAccount(result);
            expect(result.current.googleCourses).toEqual([]);
            expect(result.current.googleCoursesStatus).toBe('loaded');
        });

        test.each([
            ['a box was left unchecked', 'ask', { googleReason: 'googlePermissionDenied' }],
            [
                'Google refused the chosen account',
                'list',
                { status: 403, body: { reason: 'googlePermissionDenied' } },
            ],
            ['the network was cut while reading', 'list', { isNetworkError: true }],
        ])('%s: the way to connect again, not the classes of the account before', async (_label, where, fields) => {
            const { result, showError } = await loaded();
            const error = Object.assign(new Error('raw'), fields);
            if (where === 'ask') auth.requestClassroomAccessToken.mockRejectedValueOnce(error);
            else list.mockRejectedValueOnce(error);
            await chooseAccount(result);
            expect(result.current.googleCoursesStatus).toBe('failed');
            expect(showError).toHaveBeenCalledTimes(1);
        });

        test('a late answer for the account before does not replace the classes of the chosen one', async () => {
            let answerA;
            list.mockReturnValueOnce(new Promise((resolve) => (answerA = resolve)));
            const { result } = renderGoogle();
            let first;
            await act(async () => {
                first = result.current.handleLoadGoogleCourses();
            });
            list.mockResolvedValueOnce({ courses: B });
            await chooseAccount(result);
            await act(async () => {
                answerA({ courses: A });
                await first;
            });
            expect(result.current.googleCourses).toEqual(B);
        });
    });
});
