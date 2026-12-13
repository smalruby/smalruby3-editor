/* eslint-env jest */
/**
 * 課題の人数を変えたら、課題の一覧の席の数もそろえる (#3584)。
 * ［授業］の行の「参加 N / M」は一覧の値を使うので、選択中の課題だけ直すと古い席の数が残る。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassrooms from '../../../src/containers/use-teacher-classrooms.js';

const mockUpdateClassroom = jest.fn();
const mockGetClassroom = jest.fn();
const mockListMembers = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        updateClassroom: (...args) => mockUpdateClassroom(...args),
        getClassroom: (...args) => mockGetClassroom(...args),
        listMembers: (...args) => mockListMembers(...args),
    },
}));

const setup = () => {
    const deps = {
        idToken: 'id-token',
        handleTeacher401: jest.fn(),
        mode: 'teacher',
        phase: 'teacher-assignment-editor',
        setPhase: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        setIsLoading: jest.fn(),
    };
    const hook = renderHook(() => useTeacherClassrooms(deps));
    act(() => {
        hook.result.current.setClassrooms([
            { classroomId: 'c1', studentCount: 6 },
            { classroomId: 'c2', studentCount: 6 },
        ]);
        hook.result.current.setSelectedClassroom({ classroomId: 'c1', studentCount: 6 });
    });
    return hook;
};

describe('useTeacherClassrooms — handleUpdateStudentCount (#3584)', () => {
    beforeEach(() => {
        mockUpdateClassroom.mockReset().mockResolvedValue({});
        mockGetClassroom.mockReset().mockResolvedValue({ classroomId: 'c1', studentCount: 8 });
        mockListMembers.mockReset().mockResolvedValue({ members: [] });
    });

    test('the assignment in the list gets the new seats too', async () => {
        const hook = setup();
        await act(async () => {
            await hook.result.current.handleUpdateStudentCount(8);
        });
        expect(hook.result.current.selectedClassroom.studentCount).toBe(8);
        expect(hook.result.current.classrooms).toEqual([
            { classroomId: 'c1', studentCount: 8 },
            { classroomId: 'c2', studentCount: 6 },
        ]);
    });
});
