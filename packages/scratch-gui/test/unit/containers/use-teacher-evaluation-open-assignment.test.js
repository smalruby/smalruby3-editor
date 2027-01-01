/* eslint-env jest */
/**
 * ［授業］の右の［採点］から、その課題の採点を直接開く（#6002）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherEvaluation from '../../../src/containers/use-teacher-evaluation.js';

const mockGetAssignment = jest.fn(() => Promise.resolve({ assignment: { pages: [{ text: '説明' }] } }));
jest.mock('../../../src/containers/use-standard-source.js', () => ({
    __esModule: true,
    useStandardIndex: jest.fn(() => null),
}));
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getAssignment: (...args) => mockGetAssignment(...args),
        getGrading: jest.fn(() => Promise.resolve({ grading: null })),
        listMembers: jest.fn(() => Promise.resolve({ members: [] })),
    },
}));

const group = { groupId: 'g1', name: '技術' };
const classrooms = [
    { classroomId: 'c1', groupId: 'g1', sortDate: '2026-12-13T00:00:00Z' },
    { classroomId: 'c2', groupId: 'g1', sortDate: '2026-12-14T00:00:00Z' },
];
const setup = () =>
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

describe('handleShowEvaluation with an assignment', () => {
    test('opens its grading, and reads its description', async () => {
        const hook = setup();
        await act(async () => hook.result.current.handleShowEvaluation(group, 'c2'));
        expect(hook.result.current.view).toBe('assignment');
        expect(hook.result.current.currentLesson.classroomId).toBe('c2');
        expect(mockGetAssignment).toHaveBeenCalledTimes(1);
        expect(mockGetAssignment).toHaveBeenCalledWith('id-token', 'c2');
        expect(hook.result.current.currentLesson.detailRead).toBe(true);
    });

    test.each([
        ['none', undefined],
        ['one that is gone', 'c9'],
    ])('the gradebook for %s', async (_name, id) => {
        const hook = setup();
        await act(async () => hook.result.current.handleShowEvaluation(group, id));
        expect(hook.result.current.view).toBe('book');
    });
});
