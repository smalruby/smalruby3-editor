/* eslint-env jest */
/**
 * Creating assignments from the standard assignments (#3036): each assignment is put
 * in the list as soon as the server creates it, so one whose content failed to save
 * is still shown (it exists on the server) and the count only has the finished ones.
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';

const mockCreateClassroom = jest.fn();
const mockSetAssignment = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createClassroom: (...args) => mockCreateClassroom(...args),
        setAssignment: (...args) => mockSetAssignment(...args),
        listGroups: () => new Promise(() => {}),
        migrateGroups: () => Promise.resolve({}),
    },
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const group = { groupId: 'g1', name: '技術' };
const creation = (id, over = {}) => ({
    assignmentName: id,
    pages: [{ text: id }],
    lesson: { courseId: 'chat' },
    standardSource: { id, version: '1.0.0' },
    starterUrl: null,
    topic: 'チャット',
    sortDate: '2026-12-07T00:00:00.000Z',
    ...over,
});

const render = () => {
    let list = [];
    const setClassrooms = jest.fn((update) => {
        list = typeof update === 'function' ? update(list) : update;
    });
    const props = {
        idToken: 'tok',
        handleTeacher401: jest.fn(),
        setClassrooms,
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
    return { result, props, list: () => list };
};

describe('useTeacherGroups handleCreateFromStandard (#3036)', () => {
    beforeEach(() => {
        mockCreateClassroom
            .mockReset()
            .mockImplementation((tok, className, name, count, course, groupId, options) =>
                Promise.resolve({ classroomId: `id-${name}`, assignmentName: name, topic: options.topic || null }),
            );
        mockSetAssignment.mockReset().mockResolvedValue({});
    });

    test('creates each one with its topic, date and standardSource, then fills in its content', async () => {
        const { result, list } = render();
        let made;
        await act(async () => {
            made = await result.current.handleCreateFromStandard(group, [creation('a'), creation('b')]);
        });
        expect(made).toBe(2);
        expect(mockCreateClassroom.mock.calls[0][6]).toEqual(
            expect.objectContaining({
                topic: 'チャット',
                sortDate: '2026-12-07T00:00:00.000Z',
                standardSource: { id: 'a', version: '1.0.0' },
            }),
        );
        expect(mockSetAssignment).toHaveBeenCalledWith('tok', 'id-a', {
            pages: [{ text: 'a' }],
            lesson: { courseId: 'chat' },
            standardSource: { id: 'a', version: '1.0.0' },
        });
        expect(list().map((c) => [c.classroomId, c.hasAssignment, c.hasLesson])).toEqual([
            ['id-a', true, true],
            ['id-b', true, true],
        ]);
    });

    test('leaves the lesson date undecided when the creation says so (#3470)', async () => {
        const { result } = render();
        await act(async () => {
            await result.current.handleCreateFromStandard(group, [
                creation('a', { lessonDateUndecided: true }),
                creation('b'),
            ]);
        });
        expect(mockCreateClassroom.mock.calls[0][6].lessonDateUndecided).toBe(true);
        expect(mockCreateClassroom.mock.calls[1][6]).not.toHaveProperty('lessonDateUndecided');
    });

    test('keeps the one whose content failed in the list, and stops there', async () => {
        mockSetAssignment.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('boom'));
        const { result, props, list } = render();
        let made;
        await act(async () => {
            made = await result.current.handleCreateFromStandard(group, [
                creation('a'),
                creation('b'),
                creation('c'),
            ]);
        });
        expect(made).toBe(1);
        expect(mockCreateClassroom).toHaveBeenCalledTimes(2);
        expect(list().map((c) => [c.classroomId, c.hasAssignment])).toEqual([
            ['id-a', true],
            ['id-b', false],
        ]);
        expect(props.markClassroomCreated).toHaveBeenCalledWith('id-b');
        expect(props.showError).toHaveBeenCalled();
    });
});
