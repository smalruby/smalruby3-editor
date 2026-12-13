import {
    KICK_REQUEST_STORAGE_KEY,
    KICK_REQUEST_FRESH_WINDOW_MS,
    loadPendingKickRequest,
    savePendingKickRequest,
    clearPendingKickRequest,
} from '../../../src/lib/classroom-kick-request-storage.js';

describe('classroom-kick-request-storage', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('returns null when nothing is stored', () => {
        expect(loadPendingKickRequest()).toBeNull();
    });

    test('saves and loads a request with a default timestamp', () => {
        savePendingKickRequest({
            requestId: 'req-1',
            joinCode: 'abcdef',
            seatNumber: 5,
            reason: '私の席です',
        });
        const loaded = loadPendingKickRequest();
        expect(loaded).toMatchObject({
            requestId: 'req-1',
            joinCode: 'abcdef',
            seatNumber: 5,
            reason: '私の席です',
        });
        expect(typeof loaded.createdAt).toBe('string');
    });

    test('drops a stale record older than the fresh window', () => {
        const stale = {
            requestId: 'req-old',
            joinCode: 'abcdef',
            seatNumber: 3,
            reason: null,
            createdAt: new Date(Date.now() - KICK_REQUEST_FRESH_WINDOW_MS - 1000).toISOString(),
        };
        window.localStorage.setItem(KICK_REQUEST_STORAGE_KEY, JSON.stringify(stale));
        expect(loadPendingKickRequest()).toBeNull();
        // Stale record should also be cleared so it does not resurface.
        expect(window.localStorage.getItem(KICK_REQUEST_STORAGE_KEY)).toBeNull();
    });

    test('keeps a record that is within the fresh window', () => {
        const fresh = {
            requestId: 'req-fresh',
            joinCode: 'abcdef',
            seatNumber: 7,
            reason: null,
            createdAt: new Date(Date.now() - 60_000).toISOString(),
        };
        window.localStorage.setItem(KICK_REQUEST_STORAGE_KEY, JSON.stringify(fresh));
        expect(loadPendingKickRequest()).toEqual(fresh);
    });

    test('ignores malformed JSON without throwing', () => {
        window.localStorage.setItem(KICK_REQUEST_STORAGE_KEY, '{ broken json');
        expect(loadPendingKickRequest()).toBeNull();
        expect(window.localStorage.getItem(KICK_REQUEST_STORAGE_KEY)).toBeNull();
    });

    test('ignores records missing required fields', () => {
        window.localStorage.setItem(
            KICK_REQUEST_STORAGE_KEY,
            JSON.stringify({ requestId: 'no-seat', joinCode: 'abcdef', createdAt: new Date().toISOString() }),
        );
        expect(loadPendingKickRequest()).toBeNull();
    });

    test('clearPendingKickRequest removes the record', () => {
        savePendingKickRequest({
            requestId: 'req-1',
            joinCode: 'abcdef',
            seatNumber: 2,
        });
        expect(window.localStorage.getItem(KICK_REQUEST_STORAGE_KEY)).not.toBeNull();
        clearPendingKickRequest();
        expect(window.localStorage.getItem(KICK_REQUEST_STORAGE_KEY)).toBeNull();
    });

    test('savePendingKickRequest is a no-op for invalid input', () => {
        savePendingKickRequest(null);
        savePendingKickRequest({ requestId: 'missing-rest' });
        expect(window.localStorage.getItem(KICK_REQUEST_STORAGE_KEY)).toBeNull();
    });
});

describe('kick request to the assignment to move to (EPIC #2704)', () => {
    beforeEach(() => window.localStorage.clear());

    test('keeps toClassroomId instead of joinCode', () => {
        const {
            loadPendingKickRequest: load,
            savePendingKickRequest: save,
        } = require('../../../src/lib/classroom-kick-request-storage.js');
        save({ requestId: 'r1', toClassroomId: 'c2', toName: 'めいろ', seatNumber: 3 });
        expect(load()).toMatchObject({ requestId: 'r1', toClassroomId: 'c2', toName: 'めいろ', seatNumber: 3 });
        expect(load().joinCode).toBeUndefined();
    });
});

describe('the answer seen while the classroom modal is closed (#3580)', () => {
    beforeEach(() => window.localStorage.clear());

    test('answerPendingKickRequest keeps the answer with the same request', () => {
        const {
            answerPendingKickRequest: answer,
            loadPendingKickRequest: load,
            savePendingKickRequest: save,
        } = require('../../../src/lib/classroom-kick-request-storage.js');
        save({ requestId: 'r1', toClassroomId: 'c2', toName: 'めいろ', seatNumber: 3 });
        expect(answer('r1', 'approved')).toBe(true);
        expect(load()).toMatchObject({ requestId: 'r1', toClassroomId: 'c2', answer: 'approved' });
        answer('r1', 'rejected');
        expect(load().answer).toBe('rejected');
    });

    test('answerPendingKickRequest ignores another request and unknown answers', () => {
        const {
            answerPendingKickRequest: answer,
            loadPendingKickRequest: load,
            savePendingKickRequest: save,
        } = require('../../../src/lib/classroom-kick-request-storage.js');
        save({ requestId: 'r1', toClassroomId: 'c2', seatNumber: 3 });
        expect(answer('r2', 'approved')).toBe(false);
        expect(answer('r1', 'waiting')).toBe(false);
        expect(load().answer).toBeUndefined();
    });
});
