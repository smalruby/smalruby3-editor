/* eslint-env jest */
/**
 * ［いまの様子］の席を押すと、その課題のメンバータブで、その席の詳細を開く (#2989・#3581)。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassrooms from '../../../src/containers/use-teacher-classrooms.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getClassroom: () => Promise.resolve({ classroomId: 'c1', studentCount: 3, joinCode: 'abc234' }),
        listMembers: () =>
            Promise.resolve({
                // GET /classrooms/{id}/members の形: 席は memberId（seat-NN）だけで分かり、seatNumber は無い (#3581)。
                members: [
                    { memberId: 'seat-01', displayName: 'a', role: 'student' },
                    { memberId: 'seat-03', displayName: 'c', role: 'student' },
                ],
            }),
        listSubmissions: () => Promise.resolve({ submissions: [] }),
        listKickRequests: () => Promise.resolve({ requests: [] }),
        getLessonProgress: () => Promise.resolve({ progress: [] }),
    },
}));

const setup = () =>
    renderHook(() =>
        useTeacherClassrooms({
            idToken: 'id-token',
            handleTeacher401: jest.fn(),
            mode: 'teacher',
            phase: 'teacher-dashboard',
            setPhase: jest.fn(),
            clearError: jest.fn(),
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage || '' },
            setIsLoading: jest.fn(),
        }),
    );

describe('useTeacherClassrooms — open a seat of［いまの様子］(#2989)', () => {
    test('opens the members tab with that seat selected', async () => {
        const hook = setup();
        await act(async () => {
            await hook.result.current.handleSelectClassroom('c1', { seatNumber: 3, tab: 'description' });
        });
        expect(hook.result.current.detailEntry.tab).toBe('members');
        expect(hook.result.current.selectedMember).toBe('seat-03');
    });

    test('a seat nobody joined opens the tab without a selection', async () => {
        const hook = setup();
        act(() => hook.result.current.handleSelectMember('seat-01'));
        await act(async () => {
            await hook.result.current.handleSelectClassroom('c1', { seatNumber: 2 });
        });
        expect(hook.result.current.selectedMember).toBeNull();
    });

    test('opening an assignment again drops the seat chosen before, so the list of the works shows (#5722)', async () => {
        const hook = setup();
        act(() => hook.result.current.handleSelectMember('seat-01'));
        await act(async () => {
            await hook.result.current.handleSelectClassroom('c1');
        });
        expect(hook.result.current.selectedMember).toBeNull();
    });
});
