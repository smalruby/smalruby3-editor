/* eslint-env jest */
/**
 * An assignment that is gone is not an expired login (#3860).
 *
 * The API answers 404 from getClassroom for a missing (or archived) assignment, but 401
 * from listMembers / listSubmissions for the same id. Opening the detail must report the
 * 404 (「見つかりません」) and must not start the silent re-login, which ended with the
 * teacher logged out when it was tried twice in a row.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import useTeacherClassrooms from '../../../src/containers/use-teacher-classrooms.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });

const mockGetClassroom = jest.fn();
const mockListMembers = jest.fn();
const mockListSubmissions = jest.fn();
const mockListClassrooms = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getClassroom: (...args) => mockGetClassroom(...args),
        listMembers: (...args) => mockListMembers(...args),
        listSubmissions: (...args) => mockListSubmissions(...args),
        listKickRequests: () => Promise.reject(httpError(401, 'Not authorized')),
        getLessonProgress: () => Promise.resolve({ progress: [] }),
        listClassrooms: (...args) => mockListClassrooms(...args),
    },
}));

const setup = ({ phase = 'teacher-class-detail' } = {}) => {
    const deps = {
        idToken: 'id-token',
        handleTeacher401: jest.fn(() => Promise.resolve('new-token')),
        mode: 'teacher',
        phase,
        setPhase: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        setIsLoading: jest.fn(),
    };
    return { deps, hook: renderHook(() => useTeacherClassrooms(deps)) };
};

describe('useTeacherClassrooms — the assignment to open is gone (#3860)', () => {
    beforeEach(() => {
        mockGetClassroom.mockReset();
        mockListMembers.mockReset();
        mockListSubmissions.mockReset();
    });

    test('getClassroom 404 wins over the 401 of the other calls: not found, no re-login', async () => {
        mockGetClassroom.mockRejectedValue(httpError(404, 'Classroom not found'));
        mockListMembers.mockRejectedValue(httpError(401, 'Not authorized'));
        mockListSubmissions.mockRejectedValue(httpError(401, 'Not authorized'));
        const { deps, hook } = setup();
        let opened;
        await act(async () => {
            opened = await hook.result.current.handleSelectClassroom('gone');
        });
        expect(opened).toBe(false);
        expect(deps.handleTeacher401).not.toHaveBeenCalled();
        expect(deps.showError).toHaveBeenCalledWith('The class could not be found. It may have been deleted.');
        expect(deps.setPhase).not.toHaveBeenCalledWith('teacher-class-detail');
    });

    test('the 404 still wins when it answers after the 401', async () => {
        mockGetClassroom.mockImplementation(
            () =>
                new Promise((resolve, reject) => setTimeout(() => reject(httpError(404, 'Classroom not found')), 5)),
        );
        mockListMembers.mockRejectedValue(httpError(401, 'Not authorized'));
        mockListSubmissions.mockResolvedValue({ submissions: [] });
        const { deps, hook } = setup();
        await act(async () => {
            await hook.result.current.handleSelectClassroom('gone');
        });
        expect(deps.handleTeacher401).not.toHaveBeenCalled();
        expect(deps.showError).toHaveBeenCalledTimes(1);
    });

    test('a 401 with the assignment found is still treated as an expired login', async () => {
        mockGetClassroom.mockResolvedValueOnce({ classroomId: 'c1' }).mockResolvedValue({ classroomId: 'c1' });
        mockListMembers.mockRejectedValueOnce(httpError(401, 'Token expired')).mockResolvedValue({ members: [] });
        mockListSubmissions.mockResolvedValue({ submissions: [] });
        const { deps, hook } = setup();
        let opened;
        await act(async () => {
            opened = await hook.result.current.handleSelectClassroom('c1');
        });
        expect(deps.handleTeacher401).toHaveBeenCalledTimes(1);
        expect(opened).toBe(true);
        expect(deps.showError).not.toHaveBeenCalled();
    });
});

// The notification link trusts 「not on the list」 only when the list was read (#3860).
describe('useTeacherClassrooms — classroomsListed', () => {
    beforeEach(() => {
        mockListClassrooms.mockReset();
    });

    test('is set once the assignment list has been read', async () => {
        mockListClassrooms.mockResolvedValue({ classrooms: [{ classroomId: 'c1', status: 'active' }] });
        const { hook } = setup({ phase: 'teacher-dashboard' });
        await waitFor(() => expect(hook.result.current.classroomsLoaded).toBe(true));
        expect(hook.result.current.classroomsListed).toBe(true);
    });

    test('stays unset when reading the list failed, though loading has settled', async () => {
        mockListClassrooms.mockRejectedValue(httpError(500, 'Internal error'));
        const { hook } = setup({ phase: 'teacher-dashboard' });
        await waitFor(() => expect(hook.result.current.classroomsLoaded).toBe(true));
        expect(hook.result.current.classroomsListed).toBe(false);
    });
});
