/* eslint-env jest */
/**
 * 採点の表の列の並び (#3541): 授業日が決まった課題は新しい順に左から、授業日が未定の課題は
 * いちばん右（目録が読めないときは作った順）。
 */
import fs from 'fs';
import path from 'path';
import { act, renderHook } from '@testing-library/react';
import useTeacherEvaluation from '../../../src/containers/use-teacher-evaluation.js';
import { useStandardIndex } from '../../../src/containers/use-standard-source.js';

const mockIndex = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../../../../assignments/index.json'), 'utf8'),
);

// 目録（index.json）は fetch せず、リポジトリのものを返す。
jest.mock('../../../src/containers/use-standard-source.js', () => ({
    __esModule: true,
    useStandardIndex: jest.fn((enabled) => (enabled ? mockIndex : null)),
}));

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getGrading: jest.fn(() => Promise.resolve({ grading: null })),
        listMembers: jest.fn(() => Promise.resolve({ members: [] })),
    },
}));

const group = { groupId: 'g1', name: '技術' };

const renderEvaluation = (classrooms) =>
    renderHook(() =>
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

const columnsOf = async (classrooms) => {
    const hook = renderEvaluation(classrooms);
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

    test('標準課題から作った未定の課題は、目録の第何時の順に並ぶ', async () => {
        const std = (classroomId, id, sortDate) => ({
            classroomId,
            groupId: 'g1',
            sortDate,
            lessonDateUndecided: true,
            standardSource: { id, version: '1.0.0' },
        });
        const classrooms = [
            // 第 2 時を先に作っても、第 1 時が左に来る。
            std('second', 'chat-input-output', '2026-12-21T00:00:01Z'),
            std('first', 'kyou-kara-programmer-first-step', '2026-12-21T00:00:02Z'),
            { classroomId: 'past', groupId: 'g1', sortDate: '2026-12-13T00:00:00Z' },
        ];
        expect(await columnsOf(classrooms)).toEqual(['past', 'first', 'second']);
        expect(useStandardIndex).toHaveBeenCalledWith(true);
    });

    test('同じ日の課題は、［授業］の過ぎた課題と同じく第何時の大きい順、名前の逆の順に並ぶ（#5329）', async () => {
        const std = (classroomId, id, sortDate) => ({
            classroomId,
            groupId: 'g1',
            sortDate,
            standardSource: { id, version: '1.0.0' },
        });
        const classrooms = [
            std('first', 'kyou-kara-programmer-first-step', '2026-12-13T03:00:02Z'),
            std('second', 'chat-input-output', '2026-12-13T03:00:01Z'),
            // 名前の無い課題は、クラスの名前で比べる。
            { classroomId: 'z', groupId: 'g1', className: 'あ', sortDate: '2026-12-12T03:00:00Z' },
            { classroomId: 'y', groupId: 'g1', className: 'い', sortDate: '2026-12-12T03:00:00Z' },
        ];
        expect(await columnsOf(classrooms)).toEqual(['second', 'first', 'y', 'z']);
    });

    test('採点簿を開いたあとに目録が読めたら、開き直さなくても第何時の順になる（#5329）', async () => {
        const std = (classroomId, id, assignmentName, extra = {}) => ({
            classroomId,
            groupId: 'g1',
            assignmentName,
            sortDate: '2026-12-13T03:00:00Z',
            standardSource: { id, version: '1.0.0' },
            ...extra,
        });
        // 名前の順と作った順は、第何時の順と食い違わせてある。
        const undecided = (sortDate) => ({ sortDate, lessonDateUndecided: true });
        const classrooms = [
            std('first', 'kyou-kara-programmer-first-step', 'い'),
            std('second', 'chat-input-output', 'あ'),
            std('u1', 'kyou-kara-programmer-first-step', 'う', undecided('2026-12-14T00:00:02Z')),
            std('u2', 'chat-input-output', 'え', undecided('2026-12-14T00:00:01Z')),
        ];
        useStandardIndex.mockReturnValue(null);
        try {
            const hook = renderEvaluation(classrooms);
            await act(async () => {
                hook.result.current.handleShowEvaluation(group);
            });
            const ids = () => hook.result.current.evalLessons.map((l) => l.classroomId);
            expect(ids()).toEqual(['first', 'second', 'u2', 'u1']);
            useStandardIndex.mockReturnValue(mockIndex);
            hook.rerender();
            expect(ids()).toEqual(['second', 'first', 'u1', 'u2']);
        } finally {
            useStandardIndex.mockImplementation((enabled) => (enabled ? mockIndex : null));
        }
    });

    test('未定の課題が無いクラスは新しい順のまま', async () => {
        const classrooms = [
            { classroomId: 'a', groupId: 'g1', sortDate: '2026-12-13T00:00:00Z' },
            { classroomId: 'b', groupId: 'g1', sortDate: '2026-12-20T00:00:00Z' },
        ];
        expect(await columnsOf(classrooms)).toEqual(['b', 'a']);
    });
});
