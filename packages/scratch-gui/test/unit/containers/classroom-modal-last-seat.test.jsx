/* eslint-env jest */
/**
 * 前回の番号（localStorage `smalruby:classroom:lastSeats`）のつなぎこみ (#1796)。
 * 見た目のコンポーネントはスタブにして、container が渡す props と保存の中身だけを見る。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomModal from '../../../src/containers/classroom-modal.jsx';
import {
    clearPendingKickRequest,
    loadPendingKickRequest,
    savePendingKickRequest,
} from '../../../src/lib/classroom-kick-request-storage.js';
import { LAST_SEATS_STORAGE_KEY } from '../../../src/lib/classroom-last-seats-storage.js';

const mockLookupClassroom = jest.fn();
const mockJoinClassroom = jest.fn();
const mockVerifySession = jest.fn();
const mockCreateKickRequest = jest.fn();
const mockCancelKickRequest = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        lookupClassroom: (...args) => mockLookupClassroom(...args),
        joinClassroom: (...args) => mockJoinClassroom(...args),
        verifySession: (...args) => mockVerifySession(...args),
        createKickRequest: (...args) => mockCreateKickRequest(...args),
        cancelKickRequest: (...args) => mockCancelKickRequest(...args),
        leaveClassroom: () => Promise.resolve(),
    },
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
jest.mock('../../../src/lib/url-params.js', () => ({
    getUrlParams: () => ({}),
    clearClasscode: () => {},
}));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: () => {} } }));
jest.mock('../../../src/lib/lessons/open-lessons-library.js', () => ({ openAssignmentLessonsLibrary: () => {} }));
let mockPolling = null;
jest.mock('../../../src/containers/use-kick-request-polling.js', () => ({
    __esModule: true,
    default: (options) => {
        mockPolling = options;
    },
}));
jest.mock('../../../src/containers/use-student-submit.js', () => ({ __esModule: true, default: () => ({}) }));
jest.mock('../../../src/containers/use-student-assignment.js', () => ({
    __esModule: true,
    default: () => ({
        handleJoined: () => Promise.resolve('student-joined'),
        refreshLesson: () => Promise.resolve(),
    }),
}));

const mockStore = configureStore();

const renderModal = (classroom = {}) => {
    const store = mockStore({
        scratchGui: {
            classroom: { role: null, sessionToken: null, ...classroom },
            vm: null,
            projectTitle: '',
            lessonMode: { progress: {} },
        },
    });
    render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <ClassroomModal />
            </IntlProvider>
        </Provider>,
    );
    return store;
};

const flush = () =>
    act(async () => {
        for (let i = 0; i < 6; i++) await Promise.resolve();
    });

const lookup = (extra = {}) => ({
    classroomId: 'c1',
    groupId: 'g1',
    className: '1年1組',
    assignmentName: '課題',
    studentCount: 40,
    takenSeats: [],
    activeKickRequestIds: [],
    expiresAt: null,
    ...extra,
});

const joined = (seatNumber) => ({
    classroomId: 'c1',
    className: '1年1組',
    assignmentName: '課題',
    seatNumber,
    memberId: `m${seatNumber}`,
    sessionToken: 'tok',
    hasAssignment: false,
});

const storedSeats = () => JSON.parse(window.localStorage.getItem(LAST_SEATS_STORAGE_KEY) || '{}');

describe('ClassroomModal previous seat (#1796)', () => {
    beforeEach(() => {
        mockProps = null;
        mockLookupClassroom.mockReset();
        mockJoinClassroom.mockReset();
        mockVerifySession.mockReset();
        mockCreateKickRequest.mockReset();
        mockCancelKickRequest.mockReset();
        mockCancelKickRequest.mockResolvedValue(null);
        window.localStorage.clear();
        clearPendingKickRequest();
    });

    test('the lookup recalls the seat saved for the class', async () => {
        window.localStorage.setItem(LAST_SEATS_STORAGE_KEY, JSON.stringify({ 'group:g1': 3 }));
        mockLookupClassroom.mockResolvedValue(lookup({ classroomId: 'c2' }));
        renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.previousSeat).toBe(3);
        expect(mockProps.selectedSeat).toBeNull();
    });

    test('an assignment outside a class is remembered by its own id', async () => {
        window.localStorage.setItem(LAST_SEATS_STORAGE_KEY, JSON.stringify({ 'group:g1': 3, 'assignment:c9': 8 }));
        mockLookupClassroom.mockResolvedValue(lookup({ groupId: null, classroomId: 'c9' }));
        renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        expect(mockProps.previousSeat).toBe(8);
    });

    test('joining saves the seat under the class', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        mockJoinClassroom.mockResolvedValue(joined(5));
        renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        expect(mockJoinClassroom).toHaveBeenCalledWith('ABC123', 5, null, null);
        expect(storedSeats()).toEqual({ 'group:g1': 5 });
    });

    test.each([
        [true, true],
        [false, false],
        [undefined, false],
    ])('a join answering startedBefore %s keeps %s in the session (#3838)', async (answered, kept) => {
        mockLookupClassroom.mockResolvedValue(lookup());
        mockJoinClassroom.mockResolvedValue({ ...joined(5), startedBefore: answered });
        const store = renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        const action = store.getActions().find((a) => a.type === 'scratch-gui/classroom/SET_SESSION');
        expect(action.startedBefore).toBe(kept);
    });

    test('joining again closes the 「session expired」 notice (#3863)', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        mockJoinClassroom.mockResolvedValue(joined(5));
        const store = renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(5));
        expect(store.getActions().some((a) => a.alertId === 'classroomSessionExpired')).toBe(false);
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        const types = store.getActions().map((a) => a.type);
        const closed = store
            .getActions()
            .find(
                (a) =>
                    a.type === 'scratch-gui/alerts/CLOSE_ALERTS_WITH_ID' && a.alertId === 'classroomSessionExpired',
            );
        expect(closed).toBeDefined();
        expect(types.indexOf(closed.type)).toBeGreaterThan(types.indexOf('scratch-gui/classroom/SET_SESSION'));
    });

    test('the class seat mark is kept and sent back only for the same seat (EPIC #2704)', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        mockJoinClassroom.mockResolvedValue({ ...joined(5), classSeatId: 'mark-5' });
        renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        expect(JSON.parse(window.localStorage.getItem('smalruby:classroom:classSeatIds'))).toEqual({
            'group:g1': { seatNumber: 5, classSeatId: 'mark-5' },
        });

        mockJoinClassroom.mockClear();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        expect(mockJoinClassroom).toHaveBeenCalledWith('ABC123', 5, null, 'mark-5');

        mockJoinClassroom.mockClear();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(6));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        expect(mockJoinClassroom).toHaveBeenCalledWith('ABC123', 6, null, null);
    });

    test('a failed join says「参加できませんでした」(#1924 FYI5)', async () => {
        mockLookupClassroom.mockResolvedValue(lookup());
        mockJoinClassroom.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
        renderModal();
        await act(async () => {
            await mockProps.onJoinWithCode('ABC123');
        });
        act(() => mockProps.onSelectSeat(5));
        await act(async () => {
            await mockProps.onConfirmJoin();
        });
        expect(mockProps.error).toBeTruthy();
        expect(mockProps.errorTitle).toBe('Could not join');
    });

    test('the automatic join after an approved kick request saves the seat too', async () => {
        savePendingKickRequest({
            requestId: 'r1',
            joinCode: 'ABC123',
            seatNumber: 7,
            createdAt: new Date().toISOString(),
        });
        // Seat 7 is free again: the teacher approved the request.
        mockLookupClassroom.mockResolvedValue(lookup({ takenSeats: [1] }));
        mockJoinClassroom.mockResolvedValue(joined(7));
        renderModal();
        await flush();
        expect(mockJoinClassroom).toHaveBeenCalledWith('ABC123', 7, null, null);
        expect(storedSeats()).toEqual({ 'group:g1': 7 });
    });

    test('a seat the student was removed from is forgotten', async () => {
        window.localStorage.setItem(LAST_SEATS_STORAGE_KEY, JSON.stringify({ 'group:g1': 3, 'group:g2': 4 }));
        mockVerifySession.mockRejectedValue({
            status: 410,
            body: { reason: 'kicked', joinCode: 'ABC123', className: '1年1組', seatNumber: 3 },
        });
        // The student who asked for seat 3 has already joined it.
        mockLookupClassroom.mockResolvedValue(lookup({ takenSeats: [3] }));
        renderModal({ role: 'student', sessionToken: 'old', classroomId: 'c1', joinCode: 'ABC123', seatNumber: 3 });
        await flush();
        expect(mockLookupClassroom).toHaveBeenCalledWith('ABC123');
        expect(mockProps.phase).toBe('student-seat');
        expect(mockProps.previousSeat).toBeNull();
        expect(storedSeats()).toEqual({ 'group:g2': 4 });
    });

    describe('the picked seat is in use (#5374)', () => {
        const taken = Object.assign(new Error('taken'), { status: 409 });
        const pick = async (seat) => {
            act(() => mockProps.onSelectSeat(seat));
            await act(async () => {
                await mockProps.onConfirmJoin();
            });
        };
        const openAndPick = async (seat = 8) => {
            mockLookupClassroom.mockResolvedValue(lookup({ takenSeats: [8] }));
            mockJoinClassroom.mockRejectedValueOnce(taken);
            mockCreateKickRequest.mockResolvedValueOnce({ requestId: 'r1' });
            renderModal();
            await act(async () => {
                await mockProps.onJoinWithCode('ABC123');
            });
            await pick(seat);
        };

        test('the teacher is told without another press, and the student waits', async () => {
            await openAndPick();
            expect(mockCreateKickRequest).toHaveBeenCalledWith('ABC123', 8, null);
            expect(mockProps.kickRequestPending).toMatchObject({ requestId: 'r1', seatNumber: 8 });
            expect(loadPendingKickRequest()).toMatchObject({ requestId: 'r1', joinCode: 'ABC123', seatNumber: 8 });
            expect(mockProps.error).toBeNull();
        });

        test('a request that could not be sent shows the error and the seats', async () => {
            mockCreateKickRequest.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 500 }));
            mockLookupClassroom.mockResolvedValue(lookup());
            mockJoinClassroom.mockRejectedValueOnce(taken);
            renderModal();
            await act(async () => {
                await mockProps.onJoinWithCode('ABC123');
            });
            await pick(8);
            expect(mockProps.kickRequestPending).toBeNull();
            expect(mockProps.selectedSeat).toBeNull();
            expect(mockProps.error).toBeTruthy();
        });

        test('stopping takes the request back, even when the server cannot be reached', async () => {
            await openAndPick();
            mockCancelKickRequest.mockRejectedValueOnce(new Error('offline'));
            await act(async () => mockProps.onStopWaiting());
            expect(mockCancelKickRequest).toHaveBeenCalledWith('ABC123', 'r1');
            expect(mockProps.kickRequestPending).toBeNull();
            expect(loadPendingKickRequest()).toBeNull();
            expect(mockProps.error).toBeNull();
        });

        test('a freed seat takes the request back, so the teacher is not asked about a seat in use', async () => {
            await openAndPick();
            mockJoinClassroom.mockResolvedValueOnce(joined(8));
            await act(async () => {
                mockPolling.onResult('approved', lookup());
            });
            await flush();
            expect(mockCancelKickRequest).toHaveBeenCalledWith('ABC123', 'r1');
            expect(mockProps.phase).toBe('student-joined');
        });

        test('reopening goes on waiting even when the first lookup fails', async () => {
            jest.useFakeTimers();
            savePendingKickRequest({ requestId: 'r1', joinCode: 'ABC123', seatNumber: 8 });
            mockLookupClassroom.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 500 }));
            mockLookupClassroom.mockResolvedValue(lookup({ takenSeats: [8], activeKickRequestIds: ['r1'] }));
            renderModal();
            await flush();
            await act(async () => {
                jest.advanceTimersByTime(5000);
            });
            await flush();
            jest.useRealTimers();
            expect(mockProps.phase).toBe('student-seat');
            expect(mockProps.kickRequestPending).toMatchObject({ requestId: 'r1' });
        });

        test('the freed seat went to another device: waits again', async () => {
            await openAndPick();
            mockJoinClassroom.mockRejectedValueOnce(taken);
            mockCreateKickRequest.mockResolvedValueOnce({ requestId: 'r2' });
            await act(async () => {
                mockPolling.onResult('approved', lookup());
            });
            await flush();
            expect(mockProps.kickRequestPending).toMatchObject({ requestId: 'r2', seatNumber: 8 });
        });

        test('the teacher declined: back to the seats, and picking again asks again', async () => {
            await openAndPick();
            act(() => mockPolling.onResult('rejected', lookup({ takenSeats: [8] })));
            expect(mockProps.kickRequestPending).toBeNull();
            expect(mockProps.selectedSeat).toBeNull();
            expect(mockProps.kickRequestRejectedNotice).toEqual({ seatNumber: 8 });
            mockJoinClassroom.mockRejectedValueOnce(taken);
            mockCreateKickRequest.mockResolvedValueOnce({ requestId: 'r2' });
            await pick(8);
            expect(mockProps.kickRequestPending).toMatchObject({ requestId: 'r2' });
            expect(mockProps.kickRequestRejectedNotice).toBeNull();
        });

        test('joining with another number after stopping does not touch the seat again', async () => {
            await openAndPick();
            await act(async () => mockProps.onStopWaiting());
            mockJoinClassroom.mockResolvedValueOnce(joined(9));
            await pick(9);
            expect(mockProps.phase).toBe('student-joined');
            expect(mockCancelKickRequest).toHaveBeenCalledTimes(1);
        });

        test('a request for another assignment does not hide the seats of this one', async () => {
            mockLookupClassroom.mockResolvedValue(lookup());
            renderModal();
            await act(async () => {
                await mockProps.onJoinWithCode('ABC123');
            });
            savePendingKickRequest({ requestId: 'r0', joinCode: 'OTHER1', seatNumber: 8 });
            await act(async () => {
                await mockProps.onJoinWithCode('ABC123');
            });
            expect(mockProps.kickRequestPending).toBeNull();
        });
    });

    describe('the seat was taken over by another device (#5374)', () => {
        const session = { role: 'student', sessionToken: 'tok', classroomId: 'c1', seatNumber: 8 };
        const lost = Object.assign(new Error('gone'), { status: 401 });

        test('goes back to the seat numbers without a join code or a reason', async () => {
            mockVerifySession.mockRejectedValue(lost);
            mockLookupClassroom.mockResolvedValue(lookup());
            renderModal({ ...session, joinCode: 'ABC123' });
            await flush();
            expect(mockLookupClassroom).toHaveBeenCalledWith('ABC123');
            expect(mockProps.phase).toBe('student-seat');
            expect(mockProps.seatLostNotice).toBe(true);
            expect(mockProps.kickedNotice).toBeNull();
        });

        test.each([
            ['seat-request', true],
            ['teacher', false],
        ])('the teacher emptied the seat (%s)', async (cause, seatLost) => {
            const body = { reason: 'kicked', joinCode: 'ABC123', className: '1年1組', seatNumber: 8, cause };
            mockVerifySession.mockRejectedValue(Object.assign(new Error('kicked'), { status: 410, body }));
            mockLookupClassroom.mockResolvedValue(lookup());
            renderModal(session);
            await flush();
            expect(mockProps.phase).toBe('student-seat');
            expect(mockProps.seatLostNotice).toBe(seatLost);
            expect(!!mockProps.kickedNotice).toBe(!seatLost);
        });

        test('the assignment is gone too: the join screen, as before', async () => {
            mockVerifySession.mockRejectedValue(lost);
            mockLookupClassroom.mockRejectedValue(Object.assign(new Error('none'), { status: 404 }));
            renderModal({ ...session, joinCode: 'ABC123' });
            await flush();
            expect(mockProps.phase).toBe('student-join');
        });

        test('opening an assignment normally shows no such notice', async () => {
            mockLookupClassroom.mockResolvedValue(lookup());
            renderModal();
            await act(async () => {
                await mockProps.onJoinWithCode('ABC123');
            });
            expect(mockProps.seatLostNotice).toBe(false);
        });
    });
});
