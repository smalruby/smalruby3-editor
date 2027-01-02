/* eslint-env jest */
/**
 * 課題の数を読んだら、課題の一覧の「返却していない」の数もそろえる（#6002・EPIC #5786 の D16）。
 * 左の札と［ストリーム］の「確かめること」は、どちらも一覧の値を使う。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassrooms from '../../../src/containers/use-teacher-classrooms.js';

const mockListSubmissions = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        listMembers: jest.fn(() => Promise.resolve({ members: [{ memberId: 'seat-01' }, { memberId: 'seat-02' }] })),
        listSubmissions: (...args) => mockListSubmissions(...args),
        getAssignment: jest.fn(() => Promise.resolve({ assignment: null })),
        getLessonProgress: jest.fn(() => Promise.resolve(null)),
    },
}));

const setup = (classrooms) => {
    const deps = {
        idToken: 'id-token',
        handleTeacher401: jest.fn(),
        mode: 'teacher',
        phase: 'teacher-dashboard',
        setPhase: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        setIsLoading: jest.fn(),
    };
    const hook = renderHook(() => useTeacherClassrooms(deps));
    act(() => hook.result.current.setClassrooms(classrooms));
    return hook;
};
const submission = (memberId, status) => ({ submissionId: memberId, memberId, status, submittedAt: '2026-12-01' });

describe('loadAssignmentSummary', () => {
    test.each([
        ['an old count', 5],
        ['a count nobody knew', undefined],
    ])('%s in the list becomes the one just counted', async (_name, unreturnedCount) => {
        mockListSubmissions.mockResolvedValue({
            submissions: [
                submission('seat-01', 'submitted'),
                submission('seat-02', 'returned'),
                // The seat has nobody any more: not counted, as the server does.
                submission('seat-03', 'submitted'),
            ],
        });
        const other = { classroomId: 'c2', unreturnedCount: 9 };
        const hook = setup([{ classroomId: 'c1', studentCount: 6, unreturnedCount }, other]);
        await act(() => hook.result.current.loadAssignmentSummary(hook.result.current.classrooms[0]));
        expect(hook.result.current.classrooms[0].unreturnedCount).toBe(1);
        expect(hook.result.current.classrooms[1]).toBe(other);
    });

    test('the list stays the same object when nothing changed, for a lesson, and after a failure', async () => {
        mockListSubmissions.mockResolvedValue({ submissions: [submission('seat-01', 'submitted')] });
        const hook = setup([
            { classroomId: 'c1', studentCount: 6, unreturnedCount: 1 },
            { classroomId: 'c2', studentCount: 6, hasLesson: true },
        ]);
        const before = hook.result.current.classrooms;
        await act(() => hook.result.current.loadAssignmentSummary(before[0]));
        await act(() => hook.result.current.loadAssignmentSummary(before[1]));
        mockListSubmissions.mockRejectedValue(new Error('offline'));
        await act(() => hook.result.current.loadAssignmentSummary(before[0]));
        expect(hook.result.current.classrooms).toBe(before);
    });
});
