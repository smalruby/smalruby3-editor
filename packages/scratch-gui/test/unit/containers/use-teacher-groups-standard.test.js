/* eslint-env jest */
/**
 * Creating assignments from the standard assignments (#3036): each assignment is put
 * in the list as soon as the server creates it, so one whose content failed to save
 * is still shown (it exists on the server) and the count only has the finished ones.
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherGroups from '../../../src/containers/use-teacher-groups.js';
import { loadStandardPlans, saveStandardPlan } from '../../../src/lib/classroom-standard-plan-storage.js';
import { installWebLocks, removeWebLocks } from '../../helpers/web-locks.js';

const mockCreateClassroom = jest.fn();
const mockSetAssignment = jest.fn();
const mockListClassrooms = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createClassroom: (...args) => mockCreateClassroom(...args),
        listClassrooms: (...args) => mockListClassrooms(...args),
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
    const hook = renderHook((over) => useTeacherGroups({ ...props, ...over }));
    return { ...hook, props, list: () => list };
};

describe('useTeacherGroups handleCreateFromStandard (#3036)', () => {
    beforeEach(() => {
        mockCreateClassroom
            .mockReset()
            .mockImplementation((tok, className, name, count, course, groupId, options) =>
                Promise.resolve({ classroomId: `id-${name}`, assignmentName: name, topic: options.topic || null }),
            );
        mockSetAssignment.mockReset().mockResolvedValue({});
        mockListClassrooms.mockReset().mockResolvedValue({ classrooms: [] });
        window.localStorage.clear();
    });
    afterEach(removeWebLocks);

    test('creates each one with its topic, date and standardSource, then fills in its content', async () => {
        const { result, list } = render();
        let made;
        await act(async () => {
            made = await result.current.handleCreateFromStandard(group, [creation('a'), creation('b')]);
        });
        expect(made).toEqual({ made: 2, found: 0, firstId: 'id-a' });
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
        expect(made).toEqual({ made: 1, found: 0, firstId: 'id-a' });
        expect(mockCreateClassroom).toHaveBeenCalledTimes(2);
        expect(list().map((c) => [c.classroomId, c.hasAssignment])).toEqual([
            ['id-a', true],
            ['id-b', false],
        ]);
        expect(props.markClassroomCreated).toHaveBeenCalledWith('id-b');
        expect(props.showError).toHaveBeenCalled();
    });

    const INDEX = {
        units: [{ name: 'u', title: 'チャット', schoolType: 'jhs', times: ['a', 'b', 'c'].map((id) => ({ id })) }],
    };
    const there = (id, over = {}) => ({
        classroomId: `old-${id}`,
        groupId: 'g1',
        standardSource: { id, version: '1.0.0' },
        hasAssignment: true,
        topic: 'チャット',
        ...over,
    });
    const createAll = async (options, classrooms) => {
        mockListClassrooms.mockResolvedValue({ classrooms });
        const rendered = render();
        let made;
        await act(async () => {
            made = await rendered.result.current.handleCreateFromStandard(
                group,
                ['a', 'b', 'c'].map((id) => creation(id)),
                { index: INDEX, ...options },
            );
        });
        return { ...rendered, made, created: mockCreateClassroom.mock.calls.map((call) => call[2]) };
    };

    test('does not make again what the server already has, and fills in the empty one (#5416)', async () => {
        const { made, created, list } = await createAll({}, [there('a'), there('b', { hasAssignment: false })]);
        expect(created).toEqual(['c']);
        expect(mockSetAssignment.mock.calls.map((call) => call[1])).toEqual(['old-b', 'id-c']);
        expect(made).toEqual({ made: 2, found: 1, firstId: 'old-b' });
        expect(list().map((c) => [c.classroomId, c.hasAssignment])).toEqual([
            ['old-a', true],
            ['old-b', true],
            ['id-c', true],
        ]);
    });

    test('tells the first one that was made, for the list to open (#6000)', async () => {
        expect((await createAll({}, [])).made.firstId).toBe('id-a');
        expect((await createAll({}, [there('a')])).made.firstId).toBe('id-b');
        // The one left empty is filled in, not made: it is the first of what was made all the same.
        expect((await createAll({}, [there('a', { hasAssignment: false })])).made.firstId).toBe('old-a');
        expect((await createAll({}, [there('a'), there('b')])).made.firstId).toBe('id-c');
    });

    test('tells the first one also when it stopped in the middle, and none when none was finished (#6000)', async () => {
        mockSetAssignment.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('boom'));
        expect((await createAll({}, [])).made).toEqual({ made: 1, found: 0, firstId: 'id-a' });
        mockSetAssignment.mockRejectedValueOnce(new Error('boom'));
        expect((await createAll({}, [])).made.firstId).toBeFalsy();
    });

    test('tells when everything was there already, and tells nothing of it when it stopped', async () => {
        const all = ['a', 'b', 'c'].map((id) => there(id));
        expect(await createAll({}, all)).toMatchObject({ made: { made: 0, found: 3 }, created: [] });
        mockCreateClassroom.mockRejectedValueOnce(new Error('offline'));
        expect((await createAll({}, all.slice(1))).made).toEqual({ made: 0, found: 0 });
    });

    test('makes another one of what the teacher asked for again', async () => {
        expect((await createAll({ again: ['a'] }, [there('a'), there('b')])).created).toEqual(['a', 'c']);
    });

    test('makes nothing when the assignments of the server cannot be read', async () => {
        mockListClassrooms.mockRejectedValue(new Error('offline'));
        const { result, props } = render();
        await act(async () => {
            await result.current.handleCreateFromStandard(group, [creation('a')], { index: INDEX });
        });
        expect(mockCreateClassroom).not.toHaveBeenCalled();
        expect(props.showError).toHaveBeenCalled();
    });

    test('making the rest of a unit stopped in the middle here ends it', async () => {
        saveStandardPlan('tok', 'g1', { units: ['u'], unsent: [] });
        await createAll({}, [there('a')]);
        expect(loadStandardPlans('tok')).toEqual({});
    });

    describe.each([
        ['the menu bar (throws the screen away)', ({ unmount }) => unmount()],
        ['the avatar', ({ rerender }) => rerender({ idToken: null })],
    ])('logged out in the middle from %s', (_, logout) => {
        /** Log out while the answer to the first call is awaited, then let it come. */
        const logoutDuring = async (mock, value) => {
            let answer;
            mock.mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        answer = () => resolve(value);
                    }),
            );
            const hook = render();
            let making;
            await act(async () => {
                making = hook.result.current.handleCreateFromStandard(
                    group,
                    ['a', 'b', 'c'].map((id) => creation(id)),
                    { index: INDEX },
                );
            });
            logout(hook);
            await act(async () => {
                answer();
                await making;
            });
            return hook;
        };

        test('makes no more than the one being created, and making again makes each one once', async () => {
            saveStandardPlan('tok', 'g1', { units: ['u'], unsent: [] });
            const { props } = await logoutDuring(mockCreateClassroom, { classroomId: 'id-a', assignmentName: 'a' });
            expect(mockCreateClassroom).toHaveBeenCalledTimes(1);
            expect(mockSetAssignment).not.toHaveBeenCalled();
            expect(props.markClassroomCreated).not.toHaveBeenCalled();
            expect(props.setIsLoading).toHaveBeenLastCalledWith(false);
            expect(loadStandardPlans('tok')).toEqual({ g1: { units: ['u'], unsent: [] } });

            mockCreateClassroom.mockClear();
            const { created } = await createAll({}, [there('a', { hasAssignment: false })]);
            expect(created).toEqual(['b', 'c']);
        });

        test('makes no more after the one being filled in', async () => {
            await logoutDuring(mockSetAssignment, {});
            expect(mockCreateClassroom).toHaveBeenCalledTimes(1);
            expect(mockSetAssignment).toHaveBeenCalledTimes(1);
        });
    });

    test('a lost connection and a refusal of the server are told as errors, not as another tab (#5457)', async () => {
        for (const failure of [
            Object.assign(new Error('network'), { isNetworkError: true }),
            Object.assign(new Error('refused'), { status: 500 }),
        ]) {
            mockListClassrooms.mockRejectedValueOnce(failure);
            const { result, props } = render();
            let told;
            await act(async () => {
                told = await result.current.handleCreateFromStandard(group, [creation('a')], { index: INDEX });
            });
            expect(props.showError).toHaveBeenCalledTimes(1);
            expect(told.busy).toBeFalsy();
        }
    });

    test('pressed in two tabs together makes one, and tells the second one why (P7)', async () => {
        installWebLocks();
        const server = [];
        let answer;
        mockListClassrooms.mockImplementation(async () => ({ classrooms: [...server] }));
        mockCreateClassroom.mockImplementation(async (tok, className, name) => {
            await new Promise((resolve) => {
                answer = resolve;
            });
            server.push(there(name));
            return { classroomId: `old-${name}`, assignmentName: name };
        });
        const press = (tab) => tab.result.current.handleCreateFromStandard(group, [creation('a')], { index: INDEX });
        const [first, second] = [render(), render()];
        let making;
        await act(async () => {
            making = press(first);
        });
        let refused;
        await act(async () => {
            refused = press(second);
        });
        expect(mockCreateClassroom).toHaveBeenCalledTimes(1);
        // Not a failure: the screen tells it in plain text (#5457).
        expect(await refused).toEqual({ made: 0, found: 0, busy: true });
        expect(second.props.showError).not.toHaveBeenCalled();
        expect(second.props.setIsLoading).toHaveBeenLastCalledWith(false);
        await act(async () => {
            answer();
            await making;
        });
        let again;
        await act(async () => {
            again = await press(second);
        });
        expect(again).toEqual({ made: 0, found: 1 });
        expect(mockCreateClassroom).toHaveBeenCalledTimes(1);
    });
});
