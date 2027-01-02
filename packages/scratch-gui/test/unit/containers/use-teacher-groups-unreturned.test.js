/* eslint-env jest */
/**
 * Right after an assignment is made, its row in the list has the not-returned count the server keeps for it
 * (0, and none for a lesson), so the stream does not say that the count is unknown (#6048).
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';
import { reviewItems } from '../../../src/lib/classroom-class-list-summary.js';
import { classCheckSummary } from '../../../src/lib/classroom-stream.js';

const mockApi = {};
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createClassroom: (...args) => mockApi.createClassroom(...args),
        duplicateClassroom: (...args) => mockApi.duplicateClassroom(...args),
        createGroup: (...args) => mockApi.createGroup(...args),
        listClassrooms: (...args) => mockApi.listClassrooms(...args),
        setAssignment: (...args) => mockApi.setAssignment(...args),
        listGroups: () => Promise.resolve({ groups: [] }),
        migrateGroups: () => Promise.resolve({}),
    },
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const group = { groupId: 'g1', name: '技術', status: 'active' };
const row = (over) => ({ groupId: 'g1', status: 'active', ...over });

const render = (initial = []) => {
    let list = initial;
    const props = {
        idToken: 'tok',
        handleTeacher401: jest.fn(),
        setClassrooms: (update) => {
            list = typeof update === 'function' ? update(list) : update;
        },
        setSelectedClassroom: jest.fn(),
        loadClassrooms: jest.fn(() => Promise.resolve()),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: () => '' },
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        markClassroomCreated: jest.fn(),
    };
    const { result } = renderHook(() => useTeacherGroups(props));
    return { result, list: () => list, check: () => classCheckSummary(group, list, []) };
};

const creations = (count, lesson) =>
    Array.from({ length: count }, (_, i) => ({
        assignmentName: `t${i + 1}`,
        pages: [{ text: 'x' }],
        lesson,
        standardSource: { id: `t${i + 1}`, version: '1.0.0' },
        starterUrl: null,
        sortDate: '2027-01-01T00:00:00.000Z',
    }));

describe('the not-returned count of an assignment just made (#6048)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        // The answers of the server, which do not have the count.
        mockApi.createClassroom = async (token, className, assignmentName) =>
            row({ classroomId: `id-${assignmentName}`, assignmentName });
        mockApi.duplicateClassroom = async () => row({ classroomId: 'copy', hasAssignment: true, hasLesson: false });
        mockApi.createGroup = async () => group;
        mockApi.listClassrooms = async () => ({ classrooms: [] });
        mockApi.setAssignment = async () => ({});
    });

    test('is 0 for an assignment made in a class', async () => {
        const { result, list, check } = render();
        await act(() => result.current.handleCreateAssignmentInClass(group, 'a'));
        expect(list().map((c) => c.unreturnedCount)).toEqual([0]);
        expect(check()).toMatchObject({ hasUnknown: false, unreturned: [] });
    });

    test('is 0 for a reused assignment', async () => {
        const { result, list, check } = render();
        await act(() => result.current.handleReuseAssignment({ classroomId: 'src', groupId: 'g2' }, group));
        expect(list().map((c) => c.unreturnedCount)).toEqual([0]);
        expect(check().hasUnknown).toBe(false);
    });

    test('is not there for a reused lesson, as in the list of the server', async () => {
        mockApi.duplicateClassroom = async () => row({ classroomId: 'copy', hasLesson: true });
        const { result, list, check } = render();
        await act(() => result.current.handleReuseAssignment({ classroomId: 'src', groupId: 'g2' }, group));
        expect(list()).toHaveLength(1);
        expect(list()[0]).not.toHaveProperty('unreturnedCount');
        expect(check().hasUnknown).toBe(false);
    });

    test('is 0 for the first assignment made together with its class', async () => {
        const { result, list, check } = render();
        await act(() => result.current.handleCreateClassWithAssignment({ name: '技術', assignmentName: 'a' }));
        expect(list().map((c) => c.unreturnedCount)).toEqual([0]);
        expect(check().hasUnknown).toBe(false);
    });

    test.each([1, 8])('is 0 for %i made from the standard assignments', async (count) => {
        const { result, list, check } = render();
        await act(() => result.current.handleCreateFromStandard(group, creations(count, null)));
        expect(list().map((c) => c.unreturnedCount)).toEqual(Array(count).fill(0));
        expect(check().hasUnknown).toBe(false);
    });

    test('goes away when a standard assignment gets its lesson, so the class list shows the same as after a reload', async () => {
        const { result, list, check } = render();
        await act(() => result.current.handleCreateFromStandard(group, creations(2, { courseId: 'chat' })));
        expect(list().map((c) => c.hasLesson)).toEqual([true, true]);
        list().forEach((c) => expect(c).not.toHaveProperty('unreturnedCount'));
        expect(check().hasUnknown).toBe(false);
        expect(reviewItems(list(), [group])).toBeNull();
    });

    test('stays unknown for an old assignment of the list that has none', async () => {
        const { result, list, check } = render([row({ classroomId: 'old' })]);
        await act(() => result.current.handleCreateAssignmentInClass(group, 'a'));
        expect(list()[0]).not.toHaveProperty('unreturnedCount');
        expect(check().hasUnknown).toBe(true);
    });
});
