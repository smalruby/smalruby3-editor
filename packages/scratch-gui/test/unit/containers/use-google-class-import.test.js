/* eslint-env jest */
/**
 * クラスを 1 つずつ作り、途中で切れたらまだの分だけやり直す（EPIC #5413 の P7・P13）。
 * サーバーの代わりは、作ったクラスを覚える。通信が切れる場面は、届く前と、届いたあとの返事だけの両方。
 */
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import useGoogleClassImport from '../../../src/containers/use-google-class-import.js';
import { loadStandardNotes } from '../../../src/lib/classroom-standard-note-storage.js';
import { installWebLocks, removeWebLocks } from '../../helpers/web-locks.js';

const mockServer = { groups: [], fail: null, creates: 0, tokens: [], gate: null, replyGate: null };
jest.mock('../../../src/lib/classroom-api.js', () => {
    const networkError = () => Object.assign(new TypeError('Failed to fetch'), { isNetworkError: true });
    const answer = (kind, work) => {
        const fail = mockServer.fail && mockServer.fail(kind);
        if (fail === 'before') return Promise.reject(networkError());
        if (fail && fail.status) return Promise.reject(fail);
        const value = work();
        if (fail === 'reply') return Promise.reject(networkError());
        return Promise.resolve(kind === 'create' ? mockServer.replyGate : null).then(() => value);
    };
    return {
        __esModule: true,
        default: {
            listGroups: async (token) => {
                mockServer.tokens.push(token);
                await mockServer.gate;
                return answer('list', () => ({ groups: [...mockServer.groups] }));
            },
            createGroup: (token, name, year, options) => {
                mockServer.creates++;
                return answer('create', () => {
                    const group = {
                        groupId: `g${mockServer.groups.length + 1}`,
                        name,
                        year,
                        status: 'active',
                        ...options,
                    };
                    mockServer.groups.push(group);
                    return group;
                });
            },
        },
    };
});
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const courses = [
    { courseId: 'a', name: '技術2027', section: '1年1組', studentCount: 34 },
    { courseId: 'b', name: '技術2027', section: '1年2組', studentCount: 0 },
    { courseId: 'c', name: '技術2027', section: '1年2組', studentCount: 31 },
];

const renderImport = (over = {}) => {
    const props = {
        idToken: 'tok',
        handleTeacher401: jest.fn(async () => null),
        clearError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage },
        loadGroups: jest.fn(async () => mockServer.groups),
        onImported: jest.fn(),
        phase: 'teacher-google-courses',
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        ...over,
    };
    const hook = renderHook(
        (p) => {
            const [groups, setGroups] = useState([]);
            return { groups, setGroups, ...useGoogleClassImport({ ...p, setGroups }) };
        },
        { initialProps: props },
    );
    return { ...hook, props };
};
/** Fail the nth call of a kind once. */
const failOnce = (kind, nth, how) => {
    let count = 0;
    mockServer.fail = (k) => (k === kind && ++count === nth ? how : null);
};
const courseIds = () => mockServer.groups.map((g) => g.googleClassroomCourseId);
const done = (result) => result.current.googleImport.items.map((i) => !!i.group);

describe('useGoogleClassImport', () => {
    beforeEach(() => {
        window.localStorage.clear();
        Object.assign(mockServer, { groups: [], fail: null, creates: 0, tokens: [], gate: null, replyGate: null });
        jest.useFakeTimers({ now: new Date(2027, 3, 5) });
    });
    afterEach(() => {
        jest.useRealTimers();
        removeWebLocks();
    });

    test('makes one class for each course, with the section and the seats, then goes on to the next screen', async () => {
        const { result, props } = renderImport();
        await act(() => result.current.handleImportCourses(courses));
        expect(mockServer.groups).toEqual([
            expect.objectContaining({ name: '技術2027', section: '1年1組', studentCount: 34, year: 2027 }),
            expect.objectContaining({ section: '1年2組', studentCount: 40, googleClassroomCourseId: 'b' }),
            expect.objectContaining({ section: '1年2組', studentCount: 31, googleClassroomCourseId: 'c' }),
        ]);
        expect(result.current.groups.map((g) => g.groupId)).toEqual(['g1', 'g2', 'g3']);
        expect(props.onImported.mock.calls).toEqual([
            [
                mockServer.groups.map((group, i) => ({
                    group: expect.objectContaining(group),
                    seats: [null, 'unknown', null][i],
                })),
            ],
        ]);
        expect(result.current.googleImport.status).toBe('idle');
        expect(props.setIsLoading).toHaveBeenLastCalledWith(false);
    });

    test.each(['before', 'reply'])(
        'cut in the middle (%s): says which are left, and makes only those',
        async (how) => {
            const { result, props } = renderImport();
            failOnce('create', 2, how);
            await act(() => result.current.handleImportCourses(courses));
            expect(result.current.googleImport.status).toBe('stopped');
            expect(done(result)).toEqual([true, false, false]);
            expect(result.current.googleImport.message).toContain('Could not connect');
            expect(props.onImported).not.toHaveBeenCalled();

            mockServer.fail = null;
            await act(() => result.current.handleRetryImport());
            expect(courseIds()).toEqual(['a', 'b', 'c']);
            expect(props.onImported.mock.calls[0][0].map((c) => c.group.groupId)).toEqual(['g1', 'g2', 'g3']);
        },
    );

    test('a class refused by the server is left, and the ones after it are imported', async () => {
        const { result, props } = renderImport();
        failOnce('create', 2, Object.assign(new Error('refused'), { status: 500 }));
        await act(() => result.current.handleImportCourses(courses));
        expect(courseIds()).toEqual(['a', 'c']);
        expect(result.current.googleImport.status).toBe('stopped');
        expect(done(result)).toEqual([true, false, true]);
        expect(result.current.googleImport.message).toBeTruthy();
        expect(result.current.groups.map((g) => g.groupId)).toEqual(['g1', 'g2']);
        expect(props.onImported).not.toHaveBeenCalled();
        expect(props.setIsLoading).toHaveBeenLastCalledWith(false);

        mockServer.fail = null;
        await act(() => result.current.handleRetryImport());
        expect(courseIds()).toEqual(['a', 'c', 'b']);
        expect(mockServer.creates).toBe(4);
        expect(props.onImported.mock.calls[0][0].map((c) => c.group.groupId)).toEqual(['g1', 'g3', 'g2']);
    });

    test('the network cut after a refused class stops there', async () => {
        const { result } = renderImport();
        let count = 0;
        const refused = Object.assign(new Error('refused'), { status: 500 });
        mockServer.fail = (kind) => (kind === 'create' ? [refused, 'before'][count++] : null);
        await act(() => result.current.handleImportCourses(courses));
        expect(mockServer.creates).toBe(2);
        expect(done(result)).toEqual([false, false, false]);
        expect(result.current.googleImport.message).toContain('Could not connect');
    });

    test('pressing again before the network is back, twice, still makes one class for each', async () => {
        const { result } = renderImport();
        failOnce('create', 1, 'reply');
        await act(() => result.current.handleImportCourses(courses));
        mockServer.fail = () => 'before';
        await act(() => result.current.handleRetryImport());
        expect(result.current.googleImport.status).toBe('stopped');
        failOnce('create', 1, 'reply');
        await act(() => result.current.handleRetryImport());
        mockServer.fail = null;
        await act(() => result.current.handleRetryImport());
        expect(courseIds()).toEqual(['a', 'b', 'c']);
    });

    test('leaving a stopped import reads the classes again, and importing again makes no second class', async () => {
        const { result, props } = renderImport();
        failOnce('create', 1, 'reply');
        await act(() => result.current.handleImportCourses(courses));
        await act(() => result.current.handleLeaveImport());
        expect(props.loadGroups).toHaveBeenCalled();
        expect(props.setPhase).toHaveBeenCalledWith('teacher-class-list');
        expect(result.current.googleImport.status).toBe('idle');
        // Even when the screen did not know the lost one, the server's list is read first.
        mockServer.fail = null;
        await act(() => result.current.handleImportCourses(courses));
        expect(courseIds()).toEqual(['a', 'b', 'c']);
    });

    test('going on with the imported ones takes the one whose answer was lost too', async () => {
        const { result, props } = renderImport();
        failOnce('create', 2, 'reply');
        await act(() => result.current.handleImportCourses(courses));
        await act(() => Promise.all([result.current.handleGoOnImport(), result.current.handleGoOnImport()]));
        expect(props.onImported).toHaveBeenCalledTimes(1);
        expect(props.onImported.mock.calls[0][0].map((c) => c.group.groupId)).toEqual(['g1', 'g2']);
        expect(result.current.googleImport.status).toBe('idle');
    });

    test('shows that it is working while the classes are read again to go on', async () => {
        let answer;
        const loadGroups = jest.fn(
            () =>
                new Promise((resolve) => {
                    answer = resolve;
                }),
        );
        const { result, rerender, props } = renderImport({ loadGroups });
        failOnce('create', 2, 'before');
        await act(() => result.current.handleImportCourses(courses));
        const goOn = async () => {
            let going;
            act(() => {
                going = result.current.handleGoOnImport();
            });
            expect(result.current.googleImport.status).toBe('running');
            return going;
        };
        const left = goOn();
        // The teacher opened another screen meanwhile: what is left stays, as before.
        rerender({ ...props, phase: 'teacher-notifications' });
        await act(async () => {
            answer(mockServer.groups);
            await left;
        });
        expect(props.onImported).not.toHaveBeenCalled();
        expect(result.current.googleImport.status).toBe('stopped');
    });

    test('a class imported from the same course in an earlier year does not count', async () => {
        mockServer.groups.push({ groupId: 'old', googleClassroomCourseId: 'a', year: 2026, status: 'active' });
        const { result } = renderImport();
        await act(() => result.current.handleImportCourses([courses[0]]));
        expect(mockServer.groups.map((g) => g.year)).toEqual([2026, 2027]);
    });

    test('goes on with the new login when the login expired in the middle', async () => {
        const { result } = renderImport({ handleTeacher401: jest.fn(async () => 'new') });
        failOnce('list', 1, Object.assign(new Error('expired'), { status: 401 }));
        await act(() => result.current.handleImportCourses(courses));
        expect(mockServer.tokens).toEqual(['tok', 'new']);
        expect(courseIds()).toEqual(['a', 'b', 'c']);
    });

    test('stops when the login is lost, and keeps what is left', async () => {
        const { result } = renderImport();
        failOnce('create', 2, Object.assign(new Error('expired'), { status: 401 }));
        await act(() => result.current.handleImportCourses(courses));
        expect(result.current.googleImport.status).toBe('stopped');
        expect(done(result)).toEqual([true, false, false]);
    });

    test('does not take the teacher away from another screen when it ends', async () => {
        const { result, rerender, props } = renderImport();
        let open;
        mockServer.gate = new Promise((resolve) => {
            open = resolve;
        });
        let running;
        act(() => {
            running = result.current.handleImportCourses(courses);
        });
        rerender({ ...props, phase: 'teacher-notifications' });
        await act(async () => {
            open();
            await running;
        });
        expect(courseIds()).toEqual(['a', 'b', 'c']);
        expect(props.onImported).not.toHaveBeenCalled();
    });

    describe('why the seats were changed is kept for the classes assigned later (#5437)', () => {
        // The students of the 2nd one could not be counted.
        const NOTES = { g2: { seats: 'unknown' } };

        test('when the teacher is on another screen at the end, so that the assigning does not open', async () => {
            const { result, rerender, props } = renderImport();
            let open;
            mockServer.gate = new Promise((resolve) => (open = resolve));
            let running;
            act(() => {
                running = result.current.handleImportCourses(courses);
            });
            rerender({ ...props, phase: 'teacher-notifications' });
            await act(async () => {
                open();
                await running;
            });
            expect(props.onImported).not.toHaveBeenCalled();
            expect(loadStandardNotes('tok')).toEqual(NOTES);
        });

        test('when it stopped after the class was made, and the teacher leaves', async () => {
            const { result } = renderImport();
            failOnce('create', 3, 'before');
            await act(() => result.current.handleImportCourses(courses));
            expect(loadStandardNotes('tok')).toEqual(NOTES);
        });

        test.each(['handleLeaveImport', 'handleGoOnImport'])(
            'when the answer of the class was lost, and it is found by %s',
            async (handler) => {
                const { result } = renderImport();
                failOnce('create', 2, 'reply');
                await act(() => result.current.handleImportCourses(courses));
                expect(loadStandardNotes('tok')).toEqual({});
                await act(() => result.current[handler]());
                expect(loadStandardNotes('tok')).toEqual(NOTES);
            },
        );
    });

    test('stops when the teacher logs out, and leaves the list of the next teacher alone', async () => {
        const { result, rerender, props } = renderImport();
        let answerFirst;
        // The first class reaches the server; its answer comes only after the logout.
        mockServer.replyGate = new Promise((resolve) => {
            answerFirst = resolve;
        });
        let running;
        await act(async () => {
            running = result.current.handleImportCourses(courses);
        });
        expect(mockServer.creates).toBe(1);
        rerender({ ...props, idToken: null });
        expect(result.current.googleImport.status).toBe('stopped');
        expect(props.setIsLoading).toHaveBeenLastCalledWith(false);
        const next = [{ groupId: 'next-teacher' }];
        rerender({ ...props, idToken: 'next' });
        act(() => result.current.setGroups(next));
        act(() => result.current.clearGoogleImport());
        await act(async () => {
            answerFirst();
            await running;
        });
        expect(mockServer.creates).toBe(1);
        expect(result.current.groups).toEqual(next);
        expect(result.current.googleImport.status).toBe('idle');
        expect(props.onImported).not.toHaveBeenCalled();
    });

    test('the logout of the menu bar throws the screen away: makes no more, and importing again makes each once', async () => {
        const { result, unmount, props } = renderImport();
        let answer;
        mockServer.replyGate = new Promise((resolve) => {
            answer = resolve;
        });
        let running;
        await act(async () => {
            running = result.current.handleImportCourses(courses);
        });
        unmount();
        await act(async () => {
            answer();
            await running;
        });
        expect(courseIds()).toEqual(['a']);
        expect(props.onImported).not.toHaveBeenCalled();

        const { result: again } = renderImport();
        await act(() => again.current.handleImportCourses(courses));
        expect(courseIds()).toEqual(['a', 'b', 'c']);
    });

    test('a class refused after the teacher logged out does not start the ones after it', async () => {
        const { result, rerender, props } = renderImport();
        let refuse;
        mockServer.replyGate = new Promise((resolve, reject) => {
            refuse = () => reject(Object.assign(new Error('refused'), { status: 500 }));
        });
        let running;
        await act(async () => {
            running = result.current.handleImportCourses(courses);
        });
        rerender({ ...props, idToken: null });
        await act(async () => {
            refuse();
            await running;
        });
        expect(mockServer.creates).toBe(1);
        expect(result.current.googleImport.status).toBe('stopped');
        expect(result.current.googleImport.message).toBeNull();
    });

    test('shows each class once when the class list is read again meanwhile', async () => {
        const { result } = renderImport();
        let answer;
        mockServer.replyGate = new Promise((resolve) => {
            answer = resolve;
        });
        let running;
        await act(async () => {
            running = result.current.handleImportCourses(courses);
        });
        // Another reading (a renewed login starts one) already has the first class.
        act(() => result.current.setGroups([...mockServer.groups]));
        await act(async () => {
            answer();
            await running;
        });
        expect(result.current.groups.map((g) => g.groupId)).toEqual(['g1', 'g2', 'g3']);
    });

    test('a class dropped by an older reading of the class list is there at the end', async () => {
        const { result } = renderImport();
        let answer;
        mockServer.fail = (kind) => {
            if (kind === 'create' && mockServer.creates === 2) {
                mockServer.replyGate = new Promise((resolve) => {
                    answer = resolve;
                });
            }
            return null;
        };
        let running;
        await act(async () => {
            running = result.current.handleImportCourses(courses);
        });
        act(() => result.current.setGroups([]));
        await act(async () => {
            answer();
            await running;
        });
        expect(result.current.groups.map((g) => g.groupId).sort()).toEqual(['g1', 'g2', 'g3']);
    });

    test('a second press while importing does nothing', async () => {
        const { result } = renderImport();
        await act(() =>
            Promise.all([result.current.handleImportCourses(courses), result.current.handleImportCourses(courses)]),
        );
        expect(mockServer.creates).toBe(3);
    });

    test('imported in another tab at the same time: no class twice, and it can go on afterwards (P7)', async () => {
        installWebLocks();
        let answer;
        mockServer.replyGate = new Promise((resolve) => {
            answer = resolve;
        });
        const [first, second] = [renderImport(), renderImport()];
        let running;
        await act(async () => {
            running = first.result.current.handleImportCourses(courses);
        });
        let refused;
        await act(async () => {
            refused = second.result.current.handleImportCourses(courses);
        });
        await act(async () => {
            answer();
            await Promise.all([running, refused]);
        });
        expect(courseIds()).toEqual(['a', 'b', 'c']);
        expect(second.result.current.googleImport.status).toBe('busy');
        expect(second.result.current.googleImport.message).toContain('another tab');
        expect(second.props.setIsLoading).not.toHaveBeenLastCalledWith(true);
        await act(() => second.result.current.handleRetryImport());
        expect(mockServer.creates).toBe(3);
        expect(second.props.onImported.mock.calls[0][0]).toHaveLength(3);
    });
});
