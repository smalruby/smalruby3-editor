/* eslint-env jest */
/**
 * 生徒の「ふりかえり」を開く・回を移る・確かめ直す（EPIC #5514）と、課題を移ったあとの返却の読み直し（#5302）。
 * 見た目の部品と API はスタブにし、redux は本物の reducer を使う。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import { resetStandardIndexCache } from '../../../src/containers/use-standard-source.js';
import classroomReducer, {
    clearClassroomSession,
    setClassroomSession,
    setSubmissionStatus,
} from '../../../src/reducers/classroom.js';

const mockApi = {};
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: new Proxy(
        {},
        {
            get:
                (_t, name) =>
                (...args) =>
                    mockApi[name] ? mockApi[name](...args) : Promise.resolve({}),
        },
    ),
}));
let mockProps = null;
jest.mock('../../../src/components/classroom-modal/classroom-modal.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockProps = props;
        return null;
    },
}));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => ({
    __esModule: true,
    default: (Component) => Component,
}));
jest.mock('../../../src/lib/url-params.js', () => ({ getUrlParams: () => ({}), clearClasscode: () => {} }));
jest.mock('../../../src/lib/classroom-unsent-changes.js', () => ({ isUnchangedSinceSubmit: () => false }));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
jest.mock('../../../src/containers/use-student-submit.js', () => ({
    __esModule: true,
    default: () => ({ handleStartSubmit: () => {} }),
}));
jest.mock('../../../src/containers/use-student-assignment.js', () => ({
    __esModule: true,
    default: () => ({
        handleJoined: () => Promise.resolve('student-joined'),
        refreshLesson: () => Promise.resolve(),
        refreshContinueOptions: () => Promise.resolve(),
        setHasAssignment: () => {},
    }),
}));

const session = {
    role: 'student',
    classroomId: 'l2',
    groupId: 'g1',
    className: '6年1組',
    assignmentName: '第2時',
    joinCode: 'ABC123',
    seatNumber: 3,
    memberId: 'seat-03',
    sessionToken: 'tok1',
};
const submissionOf = (over = {}) => ({ submittedAt: '2020-01-02T00:00:00Z', thumbnailUrl: 'a.png', ...over });
const answer = (first = {}, todayAssignmentId = 'l2') => ({
    topics: [],
    todayAssignmentId,
    assignments: ['l1', 'l2', 'l3'].map((classroomId, i) => ({
        classroomId,
        name: classroomId,
        topic: null,
        sortDate: `2020-01-0${i + 1}`,
        status: 'todo',
        submission: null,
        ...(i === 0 ? first : {}),
    })),
});
const returned = (teacherComment) => answer({ status: 'returned', submission: submissionOf({ teacherComment }) });
const deferred = () => {
    const d = {};
    d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
    return d;
};
const httpError = (status, body = {}) => Object.assign(new Error('x'), { status, body });

let store;
const settle = (ms = 1000) => act(() => jest.advanceTimersByTimeAsync(ms));
const view = () => mockProps.reflection;
const shown = () => view().slides.find((s) => s.classroomId === view().currentId);
const openReflection = async () => {
    act(() => mockProps.onOpenClassAssignments());
    await settle();
    act(() => mockProps.onOpenReflection());
    await settle();
};
const select = (id) => act(() => mockProps.onSelectReflection(id));

describe('the reflection in ClassroomModal', () => {
    beforeEach(async () => {
        jest.useFakeTimers();
        window.localStorage.clear();
        Object.assign(mockApi, {
            verifySession: jest.fn(() => Promise.resolve({ valid: true, submission: null })),
            listClassAssignments: jest.fn(() => Promise.resolve({ groupId: 'g1', topics: [], assignments: [] })),
            listMyClassSubmissions: jest.fn(() => Promise.resolve(answer())),
            lookupClassroom: jest.fn(() => Promise.resolve({ studentCount: 40, takenSeats: [] })),
            leaveClassroom: jest.fn(() => Promise.resolve(null)),
            switchClassroom: jest.fn(),
        });
        store = createStore(
            combineReducers({
                scratchGui: combineReducers({
                    classroom: classroomReducer,
                    vm: () => null,
                    projectTitle: () => '',
                    projectChanged: () => false,
                    lessonMode: () => ({ progress: {} }),
                    alerts: () => ({}),
                }),
            }),
        );
        store.dispatch(setClassroomSession(session));
        render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ClassroomModal />
                </IntlProvider>
            </Provider>,
        );
        await settle();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test('T06: opens on the round of today as the server says now', async () => {
        const first = deferred();
        mockApi.listMyClassSubmissions.mockReturnValueOnce(first.promise);
        await openReflection();
        expect(view()).toMatchObject({ isLoading: true, slides: [] });
        first.resolve(answer());
        await settle();
        expect(mockApi.listMyClassSubmissions).toHaveBeenCalledWith('tok1', 'l2');
        expect(view()).toMatchObject({ isLoading: false, failed: false, currentId: 'l2', startId: 'l1' });
    });

    test('T46 T50 T54: moving to a round checks again, and shows what the teacher returned meanwhile', async () => {
        await openReflection();
        mockApi.listMyClassSubmissions.mockResolvedValue(returned('よい'));
        select('l1');
        expect(shown()).toMatchObject({ classroomId: 'l1', kind: 'missed' });
        await settle();
        expect(shown()).toMatchObject({ kind: 'seen', teacherComment: 'よい' });
    });

    test('T49: does not watch while the student does nothing', async () => {
        await openReflection();
        await settle(600000);
        expect(mockApi.listMyClassSubmissions).toHaveBeenCalledTimes(1);
    });

    test('passing several rounds quickly checks once', async () => {
        await openReflection();
        ['l1', 'l2', 'l3'].forEach(select);
        await settle();
        expect(mockApi.listMyClassSubmissions).toHaveBeenCalledTimes(2);
        expect(view().currentId).toBe('l3');
    });

    test('X2: an old answer that arrives later does not take the new content back', async () => {
        await openReflection();
        const [old, fresh] = [deferred(), deferred()];
        mockApi.listMyClassSubmissions.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
        select('l1');
        await settle();
        select('l2');
        await settle();
        fresh.resolve(returned('新しい'));
        await settle();
        old.resolve(answer());
        await settle();
        select('l1');
        expect(shown().teacherComment).toBe('新しい');
    });

    test('H18b: the start stays in the topic of the round shown first, whatever today becomes', async () => {
        const topics = (todayAssignmentId) => {
            const data = answer({}, todayAssignmentId);
            data.topics = ['A', 'B'];
            data.assignments.forEach((a, i) => Object.assign(a, { topic: i < 2 ? 'A' : 'B' }));
            return data;
        };
        mockApi.listMyClassSubmissions.mockResolvedValue(topics('l2'));
        await openReflection();
        mockApi.listMyClassSubmissions.mockResolvedValue(topics('l3'));
        select('l3');
        await settle();
        expect(view()).toMatchObject({ currentId: 'l3', startId: 'l1' });
    });

    // EPIC #5970 の A1・A2・D3
    test('the notice of high school informatics follows the unit of the round shown', async () => {
        const originalFetch = global.fetch;
        global.fetch = jest.fn(() => Promise.reject(new TypeError('offline')));
        resetStandardIndexCache();
        const data = answer();
        ['chat-2027-build', 'kyou-kara-programmer-first-step', null].forEach((id, i) => {
            if (id) data.assignments[i].standardSource = { id, version: '1.0' };
        });
        const reading = deferred();
        mockApi.listMyClassSubmissions.mockReturnValueOnce(reading.promise).mockResolvedValue(data);
        await openReflection();
        expect(view()).toMatchObject({ isLoading: true, showsHighSchoolJoho: false });
        reading.resolve(data);
        await settle();
        const seen = [];
        for (const id of ['l1', 'l2', 'l3', 'l1']) {
            select(id);
            seen.push(view().showsHighSchoolJoho);
        }
        expect(seen).toEqual([true, false, false, true]);
        mockApi.listMyClassSubmissions.mockRejectedValue(new TypeError('offline'));
        await settle();
        expect(view()).toMatchObject({ failed: true, showsHighSchoolJoho: true });
        global.fetch = originalFetch;
        resetStandardIndexCache();
    });

    describe('the teacher changes the assignment of today while the student looks at the round shown first', () => {
        const topics = (todayAssignmentId) => {
            const data = answer({}, todayAssignmentId);
            data.topics = ['A', 'B'];
            data.assignments.forEach((a, i) => Object.assign(a, { topic: i < 2 ? 'A' : 'B' }));
            return data;
        };
        const retry = async () => {
            act(() => mockProps.onRetryReflection());
            await settle();
        };
        const originalFetch = global.fetch;
        afterEach(() => {
            global.fetch = originalFetch;
            resetStandardIndexCache();
        });

        test('R18: reading again keeps the round and the start; only the mark of today moves', async () => {
            mockApi.listMyClassSubmissions.mockResolvedValue(topics('l2'));
            await openReflection();
            mockApi.listMyClassSubmissions.mockResolvedValue(topics('l3'));
            await retry();
            await retry();
            expect(view()).toMatchObject({ currentId: 'l2', startId: 'l1' });
            expect(
                view()
                    .slides.filter((s) => s.isToday)
                    .map((s) => s.classroomId),
            ).toEqual(['l3']);
            select('l3');
            await settle();
            expect(view()).toMatchObject({ currentId: 'l3', startId: 'l1' });
        });

        test('T06: opened again, the round of today at that time comes first', async () => {
            mockApi.listMyClassSubmissions.mockResolvedValue(topics('l2'));
            await openReflection();
            mockApi.listMyClassSubmissions.mockResolvedValue(topics('l3'));
            await retry();
            act(() => mockProps.onCloseReflection());
            await settle();
            act(() => mockProps.onOpenReflection());
            await settle();
            expect(view()).toMatchObject({ currentId: 'l3', startId: 'l3' });
        });

        test('the order of the standard assignments, read after the first content, still decides the round', async () => {
            const index = deferred();
            global.fetch = jest.fn(async () => ({ ok: true, json: () => index.promise }));
            resetStandardIndexCache();
            const sameDay = () => {
                const data = answer({}, null);
                data.assignments.forEach((a, i) =>
                    Object.assign(a, {
                        sortDate: '2020-01-01',
                        standardSource: { id: `id-${i}`, version: '1.0' },
                    }),
                );
                return data;
            };
            mockApi.listMyClassSubmissions.mockResolvedValue(sameDay());
            await openReflection();
            const before = view().currentId;
            // The number in the unit is the reverse of the names.
            index.resolve({
                units: [
                    {
                        name: 'u',
                        times: [2, 1, 0].map((i, at) => ({ name: `${at + 1}`, id: `id-${i}`, number: at + 1 })),
                    },
                ],
            });
            await settle();
            const settled = view().currentId;
            expect(settled).not.toBe(before);
            await retry();
            expect(view().currentId).toBe(settled);
        });

        test('R18: the round shown instead of one that went away stays too', async () => {
            await openReflection();
            const without = (todayAssignmentId) => {
                const data = answer({}, todayAssignmentId);
                data.assignments.shift();
                return data;
            };
            mockApi.listMyClassSubmissions.mockResolvedValue(without('l2'));
            select('l1');
            await settle();
            expect(view().currentId).toBe('l2');
            mockApi.listMyClassSubmissions.mockResolvedValue(without('l3'));
            await retry();
            expect(view().currentId).toBe('l2');
        });
    });

    test('a round that went away (archived meanwhile) gives way to the round of today', async () => {
        await openReflection();
        const data = answer();
        data.assignments.shift();
        mockApi.listMyClassSubmissions.mockResolvedValue(data);
        select('l1');
        await settle();
        expect(view()).toMatchObject({ currentId: 'l2', startId: 'l2' });
    });

    test('O14a: offline keeps the content with a notice; the retry reads the new content', async () => {
        await openReflection();
        mockApi.listMyClassSubmissions.mockRejectedValueOnce(new TypeError('offline'));
        select('l1');
        await settle();
        expect(view().failed).toBe(true);
        expect(shown().classroomId).toBe('l1');
        mockApi.listMyClassSubmissions.mockResolvedValue(returned('よい'));
        act(() => mockProps.onRetryReflection());
        await settle();
        expect(view().failed).toBe(false);
        expect(shown().teacherComment).toBe('よい');
    });

    test('O14a: images that could not be read offline are read again after the retry', async () => {
        const stage = (thumbnailUrl) => answer({ status: 'submitted', submission: submissionOf({ thumbnailUrl }) });
        const url = () => shown().submission.thumbnailUrl;
        mockApi.listMyClassSubmissions.mockResolvedValue(stage('1.png'));
        await openReflection();
        mockApi.listMyClassSubmissions.mockRejectedValueOnce(new TypeError('offline'));
        select('l1');
        await settle();
        expect(url()).toBe('1.png');
        mockApi.listMyClassSubmissions.mockResolvedValue(stage('2.png'));
        act(() => mockProps.onRetryReflection());
        await settle();
        expect(url()).toBe('2.png');
    });

    test('the retry of the first reading takes the notice away while it reads', async () => {
        mockApi.listMyClassSubmissions.mockRejectedValueOnce(httpError(500));
        await openReflection();
        const again = deferred();
        mockApi.listMyClassSubmissions.mockReturnValueOnce(again.promise);
        act(() => mockProps.onRetryReflection());
        expect(view()).toMatchObject({ failed: false, isLoading: true });
        again.reject(httpError(500));
        await settle();
        expect(view()).toMatchObject({ failed: true, isLoading: false });
    });

    test('H5: when the first reading fails there is no content; the retry shows the round of today', async () => {
        mockApi.listMyClassSubmissions.mockRejectedValueOnce(httpError(500));
        await openReflection();
        expect(view()).toMatchObject({ failed: true, isLoading: false, slides: [] });
        act(() => mockProps.onRetryReflection());
        await settle();
        expect(view()).toMatchObject({ failed: false, currentId: 'l2' });
    });

    test('O14b H6: the seat was freed: clears the content and goes to the seats', async () => {
        await openReflection();
        mockApi.listMyClassSubmissions.mockRejectedValue(
            httpError(410, { reason: 'kicked', joinCode: 'ABC123', className: '6年1組', seatNumber: 3 }),
        );
        select('l1');
        await settle();
        expect(view()).toBeNull();
        expect(mockProps.phase).toBe('student-seat');
        expect(store.getState().scratchGui.classroom.sessionToken).toBeNull();
    });

    test('the login expired: the same', async () => {
        mockApi.listMyClassSubmissions.mockRejectedValue(httpError(401));
        await openReflection();
        expect(view()).toBeNull();
        expect(mockProps.phase).toBe('student-seat');
    });

    test('X1 T57: an answer for the student before does not reach the next one', async () => {
        const late = deferred();
        mockApi.listMyClassSubmissions.mockReturnValueOnce(late.promise);
        await openReflection();
        act(() => {
            store.dispatch(clearClassroomSession());
            store.dispatch(setClassroomSession({ ...session, seatNumber: 4, sessionToken: 'tok4' }));
        });
        expect(view()).toBeNull();
        late.resolve(returned('3 番へ'));
        await settle();
        expect(view()).toBeNull();
        expect(store.getState().scratchGui.classroom.sessionToken).toBe('tok4');
    });

    test('T47: closed and opened again reads again, and the list is read again on the way back', async () => {
        await openReflection();
        const listed = mockApi.listClassAssignments.mock.calls.length;
        act(() => mockProps.onCloseReflection());
        expect(view()).toBeNull();
        await settle();
        expect(mockApi.listClassAssignments).toHaveBeenCalledTimes(listed + 1);
        mockApi.listMyClassSubmissions.mockResolvedValue(returned('よい'));
        act(() => mockProps.onOpenReflection());
        await settle();
        select('l1');
        expect(shown().teacherComment).toBe('よい');
    });

    test('nothing of the reflection is kept in the browser', async () => {
        mockApi.listMyClassSubmissions.mockResolvedValue(returned('ひみつのコメント'));
        await openReflection();
        expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain('ひみつ');
    });

    test.each([
        ['leaving the class', 'onLeaveClassroom'],
        ['「出席番号がちがう」', 'onWrongSeat'],
    ])('%s tells the other tabs', async (_name, handler) => {
        const write = jest.spyOn(Storage.prototype, 'setItem');
        await act(() => mockProps[handler]());
        expect(store.getState().scratchGui.classroom.sessionToken).toBeNull();
        expect(write.mock.calls.map(([key]) => key)).toContain('smalruby:classroom:left');
        write.mockRestore();
    });

    describe('after moving to another assignment (T48, #5302)', () => {
        const moveTo = async (classroomId, sessionToken) => {
            mockApi.switchClassroom.mockResolvedValue({
                classroomId,
                assignmentName: classroomId,
                seatNumber: 3,
                sessionToken,
            });
            act(() => {
                mockProps.onSelectClassAssignment({ classroomId, name: classroomId });
            });
            await settle();
        };
        const status = () => store.getState().scratchGui.classroom.submissionStatus;
        const byToken = (answers) =>
            mockApi.verifySession.mockImplementation(
                (token) =>
                    new Promise((resolve) => {
                        setTimeout(() => resolve({ submission: answers[token] || null }), 10);
                    }),
            );

        test('reads the return and the comment of the assignment moved to, and not of the one before', async () => {
            byToken({ tok2: { status: 'returned', teacherComment: 'よい' } });
            await moveTo('l1', 'tok2');
            expect(mockProps.phase).toBe('student-joined');
            expect(status()).toBe('returned');
            expect(mockProps.teacherComment).toBe('よい');
            await moveTo('l3', 'tok3');
            expect(status()).toBeNull();
            expect(mockProps.teacherComment).toBeNull();
        });

        test('an answer from before the student submitted does not take the submission back', async () => {
            const slow = deferred();
            mockApi.verifySession.mockReturnValue(slow.promise);
            await moveTo('l1', 'tok2');
            expect(mockProps.phase).toBe('student-joined');
            act(() => {
                store.dispatch(setSubmissionStatus('submitted', '2026-12-24T01:00:00Z'));
            });
            slow.resolve({ submission: null });
            await settle();
            expect(status()).toBe('submitted');
        });

        test('moves although the state cannot be read', async () => {
            mockApi.verifySession.mockRejectedValue(new TypeError('offline'));
            await moveTo('l1', 'tok2');
            expect(mockProps.phase).toBe('student-joined');
            expect(store.getState().scratchGui.classroom.classroomId).toBe('l1');
            expect(status()).toBeNull();
        });
    });
});
