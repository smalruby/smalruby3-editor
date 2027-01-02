/* eslint-env jest */
/**
 * Opening an お知らせ that links to an assignment the teacher no longer has (#3860).
 *
 * The API answers 401 for an assignment that is gone or that the teacher cannot manage,
 * which the detail took for an expired login and logged the teacher out. When the
 * assignment list is loaded and the assignment is not on it, say so without calling the
 * API. An archived one says it can be restored from the archive.
 */
import { renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';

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

const mockClassrooms = {};
const mockHandleTeacher401 = jest.fn();
jest.mock('../../../src/containers/use-teacher-auth.js', () => ({
    __esModule: true,
    default: () => ({ idToken: 'id-token', handleTeacher401: mockHandleTeacher401 }),
    getCachedTeacherIdToken: jest.fn(),
    setCachedTeacherIdToken: jest.fn(),
}));
jest.mock('../../../src/containers/use-teacher-classrooms.js', () => ({
    __esModule: true,
    default: () => mockClassrooms,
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
const mockGroups = {};
jest.mock('../../../src/containers/use-teacher-groups.js', () => ({ __esModule: true, default: () => mockGroups }));
jest.mock('../../../src/containers/use-teacher-evaluation.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));
jest.mock('../../../src/containers/use-shared-assignments.js', () => ({
    __esModule: true,
    default: () => mockStub(),
}));
jest.mock('../../../src/containers/use-teacher-notifications.js', () => ({
    __esModule: true,
    default: () => ({
        notifications: [],
        unreadCount: 0,
        isOpen: true,
        handleToggleNotifications: jest.fn(),
        handleCloseNotifications: jest.fn(),
        handleMarkAllRead: jest.fn(),
        resetNotifications: jest.fn(),
    }),
}));

const setup = ({ loaded = true, active = [], archived = [] } = {}) => {
    Object.keys(mockClassrooms).forEach((k) => delete mockClassrooms[k]);
    Object.assign(mockClassrooms, {
        classrooms: active,
        archivedClassrooms: archived,
        classroomsLoaded: true,
        classroomsListed: loaded,
        handleSelectClassroom: jest.fn(),
        resetClassrooms: jest.fn(),
    });
    Object.keys(mockGroups).forEach((k) => delete mockGroups[k]);
    Object.assign(mockGroups, { groups: [{ groupId: 'g1' }], handleSelectGroup: jest.fn() });
    const showError = jest.fn();
    const { result } = renderHook(() =>
        useTeacherClassroom({
            mode: 'teacher',
            dispatch: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage || '' },
            phase: 'teacher-dashboard',
            setPhase: jest.fn(),
            showError,
            clearError: jest.fn(),
            showSessionExpiredError: jest.fn(),
            setIsLoading: jest.fn(),
            vm: {},
        }),
    );
    return {
        showError,
        open: (link) => result.current.notificationsCenter.handleOpenLink(link),
        leaves: (link) => result.current.notificationsCenter.linkLeaves(link),
    };
};

describe('useTeacherClassroom — a notification linking to an assignment (#3860)', () => {
    beforeEach(() => {
        mockHandleTeacher401.mockReset();
    });

    test('an assignment on the list opens through its class', () => {
        const { open, showError } = setup({ active: [{ classroomId: 'c1', groupId: 'g1' }] });
        open({ kind: 'classroom', classroomId: 'c1' });
        expect(mockGroups.handleSelectGroup).toHaveBeenCalledWith({ groupId: 'g1' });
        expect(mockClassrooms.handleSelectClassroom).toHaveBeenCalledWith('c1');
        expect(showError).not.toHaveBeenCalled();
    });

    test('an assignment not on the loaded list: no API, no re-login, says it was not found', () => {
        const { open, showError } = setup({ active: [{ classroomId: 'c1', groupId: 'g1' }] });
        open({ kind: 'classroom', classroomId: 'gone' });
        expect(mockClassrooms.handleSelectClassroom).not.toHaveBeenCalled();
        expect(mockHandleTeacher401).not.toHaveBeenCalled();
        expect(showError).toHaveBeenCalledWith(expect.stringContaining('could not be found'));
    });

    test('an archived assignment: says it is archived and can be restored, without opening it', () => {
        const { open, showError } = setup({ archived: [{ classroomId: 'old', groupId: 'g1', status: 'archived' }] });
        open({ kind: 'classroom', classroomId: 'old' });
        expect(mockClassrooms.handleSelectClassroom).not.toHaveBeenCalled();
        expect(showError).toHaveBeenCalledWith(expect.stringContaining('archive'));
    });

    test('before the list has been read (or reading it failed), it opens through the API as before', () => {
        const { open, showError } = setup({ loaded: false });
        open({ kind: 'classroom', classroomId: 'c9' });
        expect(mockClassrooms.handleSelectClassroom).toHaveBeenCalledWith('c9');
        expect(showError).not.toHaveBeenCalled();
    });

    test('whether the link moves to another screen (nothing to ask when it does not, #5831)', () => {
        const link = (classroomId) => ({ kind: 'classroom', classroomId });
        const { leaves } = setup({
            active: [{ classroomId: 'c1', groupId: 'g1' }],
            archived: [{ classroomId: 'old', groupId: 'g1', status: 'archived' }],
        });
        expect(leaves(link('c1'))).toBe(true);
        expect(leaves({ kind: 'shared-mine' })).toBe(true);
        expect(leaves(link('gone'))).toBe(false);
        expect(leaves(link('old'))).toBe(false);
        expect(leaves(null)).toBe(false);
        expect(leaves({ kind: 'later-kind' })).toBe(false);
        // The list is not read yet: it opens through the API.
        expect(setup({ loaded: false }).leaves(link('c9'))).toBe(true);
    });
});
