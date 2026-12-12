/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import useGoogleClassroom from '../../../src/containers/use-google-classroom.js';

const renderGoogle = () => {
    const clearError = jest.fn();
    const setPhase = jest.fn();
    const hook = renderHook(() =>
        useGoogleClassroom({
            idToken: 'token',
            selectedClassroom: null,
            setSelectedClassroom: jest.fn(),
            setClassrooms: jest.fn(),
            clearError,
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage },
            setIsLoading: jest.fn(),
            setPhase,
            onImportCourse: jest.fn(),
        }),
    );
    return { ...hook, clearError, setPhase };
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

jest.mock('../../../src/lib/google-classroom-auth.js', () => ({
    requestClassroomAccessToken: jest.fn(),
    clearClassroomAccessToken: jest.fn(),
    getCachedClassroomAccessToken: jest.fn(() => null),
}));

describe('useGoogleClassroom Google sign-in failures (#3458)', () => {
    const auth = require('../../../src/lib/google-classroom-auth.js');
    const authError = (code) => {
        const err = new Error(`Google Classroom authentication failed: ${code}`);
        err.googleAuthError = code;
        return err;
    };
    const render = (selectedClassroom = null) => {
        const showError = jest.fn();
        const setIsLoading = jest.fn();
        const hook = renderHook(() =>
            useGoogleClassroom({
                idToken: 'token',
                selectedClassroom,
                setSelectedClassroom: jest.fn(),
                setClassrooms: jest.fn(),
                clearError: jest.fn(),
                showError,
                intl: { formatMessage: (m) => m.defaultMessage },
                setIsLoading,
                setPhase: jest.fn(),
                onImportCourse: jest.fn(),
            }),
        );
        return { ...hook, showError, setIsLoading };
    };

    test('closing the popup while loading courses shows no error', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('popup_closed'));
        const { result, showError, setIsLoading } = render();
        await act(async () => {
            await result.current.handleLoadGoogleCourses();
        });
        expect(showError).not.toHaveBeenCalled();
        expect(setIsLoading).toHaveBeenLastCalledWith(false);
    });

    test('a blocked popup while loading courses asks to allow pop-ups', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('popup_failed_to_open'));
        const { result, showError } = render();
        await act(async () => {
            await result.current.handleLoadGoogleCourses();
        });
        expect(showError).toHaveBeenCalledWith(expect.stringContaining('pop-ups'));
    });

    test('declining access while posting shows no error', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('access_denied'));
        const { result, showError } = render({ classroomId: 'c1', joinCode: 'ABC123' });
        await act(async () => {
            await expect(result.current.handlePostAssignment('t', 'd')).rejects.toThrow();
        });
        expect(showError).not.toHaveBeenCalled();
    });

    test('an admin policy refusal while posting explains it', async () => {
        auth.requestClassroomAccessToken.mockRejectedValueOnce(authError('admin_policy_enforced'));
        const { result, showError } = render({ classroomId: 'c1', joinCode: 'ABC123' });
        await act(async () => {
            await expect(result.current.handlePostAssignment('t', 'd')).rejects.toThrow();
        });
        expect(showError).toHaveBeenCalledWith(expect.stringContaining('administrator'));
    });
});
