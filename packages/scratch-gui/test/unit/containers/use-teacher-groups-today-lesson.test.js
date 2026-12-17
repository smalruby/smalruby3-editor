/* eslint-env jest */
/**
 * ［今日の授業にする］(#3815): 1 回の呼び出しで 📌 と授業日を今日にし、課題の授業日と開いているクラスの 📌 を
 * 画面に入れる。失敗したら null（呼び出した側はダイアログを閉じるだけ）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';

const mockMakeTodayLesson = jest.fn();
const mockListGroups = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        makeTodayLesson: (...args) => mockMakeTodayLesson(...args),
        listGroups: (...args) => mockListGroups(...args),
        migrateGroups: () => Promise.resolve({}),
    },
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn() }));

const group = { groupId: 'g1', name: '技術', year: 2026, schemaVersion: 2 };
const assignment = { classroomId: 'c2', groupId: 'g1', sortDate: '2026-12-15T00:00:00+09:00' };

const makeProps = () => ({
    idToken: 'tok',
    handleTeacher401: jest.fn(),
    setClassrooms: jest.fn(),
    setSelectedClassroom: jest.fn(),
    loadClassrooms: jest.fn(() => Promise.resolve()),
    clearError: jest.fn(),
    showError: jest.fn(),
    intl: { formatMessage: () => 'error' },
    setIsLoading: jest.fn(),
    setPhase: jest.fn(),
});

describe('useTeacherGroups handleMakeTodayLesson', () => {
    beforeEach(() => {
        mockMakeTodayLesson.mockReset();
        mockListGroups.mockReset().mockResolvedValue({ groups: [group] });
    });

    test('sets the new lesson date on the assignment and the 📌 on the opened class', async () => {
        const props = makeProps();
        const { result } = renderHook(() => useTeacherGroups(props));
        await act(async () => {});
        act(() => result.current.handleSelectGroup(group));
        const answer = {
            classroomId: 'c2',
            todayAssignmentId: 'c2',
            sortDate: '2026-12-14T00:00:00+09:00',
            previousSortDate: assignment.sortDate,
        };
        mockMakeTodayLesson.mockResolvedValue(answer);
        mockListGroups.mockResolvedValue({ groups: [{ ...group, todayAssignmentId: 'c2' }] });

        let got;
        await act(async () => {
            got = await result.current.handleMakeTodayLesson(assignment);
        });

        expect(got).toEqual(answer);
        expect(mockMakeTodayLesson).toHaveBeenCalledWith('tok', 'c2');
        const update = props.setClassrooms.mock.calls[props.setClassrooms.mock.calls.length - 1][0];
        expect(update([assignment, { classroomId: 'c9' }])).toEqual([
            { ...assignment, sortDate: '2026-12-14T00:00:00+09:00', lessonDateUndecided: false },
            { classroomId: 'c9' },
        ]);
        expect(result.current.selectedGroup.todayAssignmentId).toBe('c2');
    });

    test('a failure shows the error and returns null', async () => {
        const props = makeProps();
        const { result } = renderHook(() => useTeacherGroups(props));
        await act(async () => {});
        mockMakeTodayLesson.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 401 }));
        let got;
        await act(async () => {
            got = await result.current.handleMakeTodayLesson(assignment);
        });
        expect(got).toBeNull();
        expect(props.handleTeacher401).toHaveBeenCalled();
    });
});
