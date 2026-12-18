/* eslint-env jest */
/**
 * モーダルを閉じている間の退室依頼の見張り (#1198)。gui.jsx に常時マウントされるため、
 * classroom reducer を持たない埋め込みでも落ちないこと、承認でモーダルを開き直すことを確認する。
 */
import { act, render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ClassroomKickRequestWatcher from '../../../src/containers/classroom-kick-request-watcher.jsx';
import {
    clearPendingKickRequest,
    loadPendingKickRequest,
    savePendingKickRequest,
} from '../../../src/lib/classroom-kick-request-storage.js';
import { KICK_REQUEST_POLL_INTERVAL_MS } from '../../../src/lib/classroom-seat-selection.js';
import { noteClassroomStudentView } from '../../../src/lib/classroom-student-analytics.js';

const mockLookupClassroom = jest.fn();
const mockGetSwitchKickRequest = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        lookupClassroom: (...args) => mockLookupClassroom(...args),
        getSwitchKickRequest: (...args) => mockGetSwitchKickRequest(...args),
    },
}));

const mockStore = configureStore();

const renderWatcher = (scratchGui) => {
    const store = mockStore({ scratchGui });
    render(
        <Provider store={store}>
            <ClassroomKickRequestWatcher />
        </Provider>,
    );
    return store;
};

describe('ClassroomKickRequestWatcher (#1198)', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        mockLookupClassroom.mockReset();
        mockGetSwitchKickRequest.mockReset();
        clearPendingKickRequest();
    });

    afterEach(() => {
        clearPendingKickRequest();
        jest.useRealTimers();
    });

    test('forgets the GA screens of the last opening of the classroom modal (#1831)', () => {
        noteClassroomStudentView('welcome', 1000);
        renderWatcher({});
        expect(noteClassroomStudentView('welcome', 2000)).toEqual({ send: true, at: 2000 });
    });

    test('should render without the classroom reducer', () => {
        expect(() => renderWatcher({})).not.toThrow();
    });

    test('should reopen the classroom modal when the seat is freed', async () => {
        savePendingKickRequest({
            requestId: 'r1',
            joinCode: 'ABC123',
            seatNumber: 7,
            createdAt: new Date().toISOString(),
        });
        mockLookupClassroom.mockResolvedValue({ takenSeats: [], activeKickRequestIds: [] });
        const store = renderWatcher({ classroom: { sessionToken: null } });

        await act(async () => {
            jest.advanceTimersByTime(KICK_REQUEST_POLL_INTERVAL_MS);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(mockLookupClassroom).toHaveBeenCalledWith('ABC123');
        expect(store.getActions().map((a) => a.type)).toContain('scratch-gui/classroom/OPEN_MODAL');
    });

    describe('a request to move to another assignment (#3580)', () => {
        const joined = { sessionToken: 'tok1', classroomId: 'a1' };
        const saveSwitchRequest = () =>
            savePendingKickRequest({ requestId: 'r1', toClassroomId: 'a2', toName: 'めいろ', seatNumber: 3 });
        const tick = async () => {
            await act(async () => {
                jest.advanceTimersByTime(KICK_REQUEST_POLL_INTERVAL_MS);
                await Promise.resolve();
                await Promise.resolve();
            });
        };
        const opened = (store) =>
            store.getActions().filter((a) => a.type === 'scratch-gui/classroom/OPEN_MODAL').length;

        test('keeps watching while joined, and on approval keeps the answer and reopens the modal', async () => {
            saveSwitchRequest();
            mockGetSwitchKickRequest.mockResolvedValue({ seatFree: true, requestActive: false });
            const store = renderWatcher({ classroom: joined });
            await tick();
            expect(mockGetSwitchKickRequest).toHaveBeenCalledWith('tok1', 'a1', 'r1', 'a2');
            expect(mockLookupClassroom).not.toHaveBeenCalled();
            expect(opened(store)).toBe(1);
            expect(loadPendingKickRequest()).toMatchObject({ requestId: 'r1', answer: 'approved' });
        });

        test('on rejection keeps the answer and reopens the modal', async () => {
            saveSwitchRequest();
            mockGetSwitchKickRequest.mockResolvedValue({ seatFree: false, requestActive: false });
            const store = renderWatcher({ classroom: joined });
            await tick();
            expect(opened(store)).toBe(1);
            expect(loadPendingKickRequest()).toMatchObject({ requestId: 'r1', answer: 'rejected' });
        });

        test('keeps waiting while the request is alive', async () => {
            saveSwitchRequest();
            mockGetSwitchKickRequest.mockResolvedValue({ seatFree: false, requestActive: true });
            const store = renderWatcher({ classroom: joined });
            await tick();
            await tick();
            expect(mockGetSwitchKickRequest).toHaveBeenCalledTimes(2);
            expect(opened(store)).toBe(0);
            expect(loadPendingKickRequest().answer).toBeUndefined();
        });

        test('does not open the modal when the saved request is gone meanwhile', async () => {
            saveSwitchRequest();
            mockGetSwitchKickRequest.mockResolvedValue({ seatFree: false, requestActive: false });
            const store = renderWatcher({ classroom: joined });
            clearPendingKickRequest();
            await tick();
            expect(mockGetSwitchKickRequest).toHaveBeenCalled();
            expect(opened(store)).toBe(0);
            expect(loadPendingKickRequest()).toBeNull();
        });

        test('does not watch without a session', async () => {
            saveSwitchRequest();
            const store = renderWatcher({ classroom: { sessionToken: null } });
            await tick();
            expect(mockGetSwitchKickRequest).not.toHaveBeenCalled();
            expect(mockLookupClassroom).not.toHaveBeenCalled();
            expect(opened(store)).toBe(0);
        });
    });
});
