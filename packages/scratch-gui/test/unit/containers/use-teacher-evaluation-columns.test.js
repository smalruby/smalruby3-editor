/* eslint-env jest */
/**
 * 採点の表の列の並び (#3541): 授業日が決まった課題は新しい順に左から、授業日が未定の課題は
 * いちばん右（目録が読めないときは作った順）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherEvaluation from '../../../src/containers/use-teacher-evaluation.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getGrading: jest.fn(() => Promise.resolve({ grading: null })),
        listMembers: jest.fn(() => Promise.resolve({ members: [] })),
    },
}));

const group = { groupId: 'g1', name: '技術' };

const columnsOf = async (classrooms) => {
    const hook = renderHook(() =>
        useTeacherEvaluation({
            idToken: 'id-token',
            classrooms,
            handleTeacher401: jest.fn(),
            clearError: jest.fn(),
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage || m.id || String(m) },
            setPhase: jest.fn(),
        }),
    );
    await act(async () => {
        hook.result.current.handleShowEvaluation(group);
    });
    return hook.result.current.evalLessons.map((l) => l.classroomId);
};

describe('useTeacherEvaluation: 採点の表の列', () => {
    test('授業日が未定の課題はいちばん右に、作った順に並ぶ', async () => {
        const classrooms = [
            { classroomId: 'u8', groupId: 'g1', sortDate: '2026-12-21T00:00:08Z', lessonDateUndecided: true },
            { classroomId: 'past', groupId: 'g1', sortDate: '2026-12-13T00:00:00Z' },
            { classroomId: 'u1', groupId: 'g1', sortDate: '2026-12-21T00:00:01Z', lessonDateUndecided: true },
            { classroomId: 'future', groupId: 'g1', sortDate: '2026-12-20T00:00:00Z' },
            { classroomId: 'other', groupId: 'g2', sortDate: '2026-12-30T00:00:00Z' },
        ];
        expect(await columnsOf(classrooms)).toEqual(['future', 'past', 'u1', 'u8']);
    });

    test('未定の課題が無いクラスは新しい順のまま', async () => {
        const classrooms = [
            { classroomId: 'a', groupId: 'g1', sortDate: '2026-12-13T00:00:00Z' },
            { classroomId: 'b', groupId: 'g1', sortDate: '2026-12-20T00:00:00Z' },
        ];
        expect(await columnsOf(classrooms)).toEqual(['b', 'a']);
    });
});
