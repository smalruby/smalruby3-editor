/* eslint-env jest */
/**
 * Hiding class management closes the notification panel (#3231).
 *
 * The container closes the panel through notificationsCenter.handleCloseNotifications
 * when it hides class management (Escape,「← エディタに戻る」). The orchestrator hook
 * must hand that handler over; without it the panel was still open when
 * 「クラス管理に戻る」showed the screen again. Opening a work hides class management
 * without the container's close, so the hook also closes the panel when hidden.
 */
import { renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';

// Every sub-hook returns an object whose properties are functions made on first use.
const mockStub = () => {
    const made = {};
    return new Proxy(made, {
        get: (target, key) => {
            if (typeof key !== 'string') return undefined;
            if (!(key in target)) target[key] = jest.fn();
            return target[key];
        },
    });
};

jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    __esModule: true,
    default: () => mockStub(),
    getCachedTeacherIdToken: jest.fn(),
    setCachedTeacherIdToken: jest.fn(),
}));
jest.mock('../../../src/containers/use-teacher-classrooms.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));
jest.mock('../../../src/containers/use-teacher-submissions.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));
jest.mock('../../../src/containers/use-google-classroom.js', () => ({ __esModule: true, default: () => mockStub() }));
jest.mock('../../../src/containers/use-teacher-assignment.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));
jest.mock('../../../src/containers/use-teacher-groups.js', () => ({ __esModule: true, default: () => mockStub() }));
jest.mock('../../../src/containers/use-teacher-evaluation.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));
jest.mock('../../../src/containers/use-shared-assignments.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));

const mockCloseNotifications = jest.fn();
jest.mock('../../../src/containers/use-teacher-notifications.js', () => ({
    __esModule: true,
    default: () => ({
        notifications: [],
        unreadCount: 0,
        isOpen: true,
        handleToggleNotifications: jest.fn(),
        handleCloseNotifications: mockCloseNotifications,
        handleMarkAllRead: jest.fn(),
        resetNotifications: jest.fn(),
    }),
}));

const renderTeacherClassroom = () =>
    renderHook(
        ({ visible }) =>
            useTeacherClassroom({
                mode: 'teacher',
                dispatch: jest.fn(),
                intl: { formatMessage: (m) => m.defaultMessage || '' },
                phase: 'teacher-dashboard',
                setPhase: jest.fn(),
                showError: jest.fn(),
                clearError: jest.fn(),
                showSessionExpiredError: jest.fn(),
                setIsLoading: jest.fn(),
                vm: {},
                visible,
            }),
        { initialProps: { visible: true } },
    );

describe('useTeacherClassroom — closing the notification panel (#3231)', () => {
    beforeEach(() => {
        mockCloseNotifications.mockReset();
    });

    test('hands over the handler that closes the notification panel', () => {
        const { result } = renderTeacherClassroom();
        const center = result.current.notificationsCenter;
        expect(center.isOpen).toBe(true);
        expect(typeof center.handleCloseNotifications).toBe('function');
        center.handleCloseNotifications();
        expect(mockCloseNotifications).toHaveBeenCalledTimes(1);
    });

    test('closes the panel when class management is hidden by any way (opening a work too)', () => {
        const { rerender } = renderTeacherClassroom();
        expect(mockCloseNotifications).not.toHaveBeenCalled();
        rerender({ visible: false });
        expect(mockCloseNotifications).toHaveBeenCalledTimes(1);
        // Shown again: nothing more to close.
        rerender({ visible: true });
        expect(mockCloseNotifications).toHaveBeenCalledTimes(1);
    });
});
