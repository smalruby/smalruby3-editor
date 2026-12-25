/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import useGoogleClassroom from '../../../src/containers/use-google-classroom.js';
import { setAdminPolicyNoticeHost } from '../../../src/lib/google-admin-policy-notice.js';
import * as auth from '../../../src/lib/google-classroom-auth.js';

jest.mock('../../../src/lib/google-classroom-auth.js', () => ({
    requestClassroomAccessToken: jest.fn(),
    clearClassroomAccessToken: jest.fn(),
    getCachedClassroomAccessToken: jest.fn(() => null),
}));

const renderGoogle = (selectedClassroom = null) => {
    const clearError = jest.fn();
    const setPhase = jest.fn();
    const showError = jest.fn();
    const setIsLoading = jest.fn();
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
            onImportCourse: jest.fn(),
        }),
    );
    return { ...hook, clearError, setPhase, showError, setIsLoading };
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
