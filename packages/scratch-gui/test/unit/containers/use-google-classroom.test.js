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
