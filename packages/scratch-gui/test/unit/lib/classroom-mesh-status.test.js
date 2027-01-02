/* eslint-env jest */
/**
 * 先生の画面に出す、メッシュの数と、まだつながっていない番号の数え方 (#5763)。
 */
import {
    CLASSROOM_MESH_SEEN_STORAGE_KEY,
    isMeshSeen,
    markMeshSeen,
    summarizeMeshStatus,
} from '../../../src/lib/classroom-mesh-status.js';

const NOW = Date.parse('2026-12-31T01:00:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60 * 1000).toISOString();
const member = (seat, props = {}) => ({
    memberId: `seat-${String(seat).padStart(2, '0')}`,
    lastActiveAt: ago(1),
    ...props,
});
const node = (seat, props = {}) => ({
    id: seat === null ? 'abcdef01' : `abcdef${seat}s${String(seat).padStart(2, '0')}`,
    isHost: false,
    ...props,
});
const summarize = (members, nodes) => summarizeMeshStatus({ members, nodes, now: NOW });

describe('summarizeMeshStatus', () => {
    test('counts the connected students over the seated ones and lists the others in seat order', () => {
        expect(summarize([member(10), member(2), member(3)], [node(3)])).toEqual({
            connected: 1,
            total: 3,
            missing: [2, 10],
        });
    });

    test('counts a host like any other node (A3)', () => {
        expect(summarize([member(1), member(2)], [node(1, { isHost: true }), node(2)]).connected).toBe(2);
    });

    test('does not count the teacher or anybody without a seat number (A4)', () => {
        expect(summarize([member(1)], [node(null, { isHost: true })])).toEqual({
            connected: 0,
            total: 1,
            missing: [1],
        });
    });

    test('counts a connected student who is past the seated guess (A4)', () => {
        const members = [member(1), member(2, { lastActiveAt: ago(90) }), member(3, { lastActiveAt: ago(90) })];
        expect(summarize(members, [node(2)])).toEqual({ connected: 1, total: 2, missing: [1] });
    });

    test('counts two devices of one number, or one device in two groups, once (A4)', () => {
        const nodes = [node(1), node(1, { id: 'ffffs01' }), node(1)];
        expect(summarize([member(1), member(2)], nodes)).toEqual({ connected: 1, total: 2, missing: [2] });
    });

    test('does not count a seat nobody joined, or a student who left (A4)', () => {
        const members = [member(1), member(5, { left: true })];
        expect(summarize(members, [node(5), node(9)])).toEqual({ connected: 0, total: 1, missing: [1] });
    });

    test('does not count a student who moved to another assignment, connected or not, until they come back (A4)', () => {
        const moved = { movedAt: ago(2) };
        const others = [member(1), member(2)];
        const expected = { connected: 1, total: 2, missing: [2] };
        expect(summarize([...others, member(5, moved)], [node(1), node(5)])).toEqual(expected);
        expect(summarize([...others, member(5, moved)], [node(1)])).toEqual(expected);
        expect(summarize([...others, member(5, { movedAt: null })], [node(1), node(5)])).toEqual({
            connected: 2,
            total: 3,
            missing: [2],
        });
    });

    test('everybody disconnected: 0 over the seated ones (A2)', () => {
        expect(summarize([member(1), member(2)], [])).toEqual({ connected: 0, total: 2, missing: [1, 2] });
    });

    test('is null until both the members and the nodes are read', () => {
        expect(summarize(null, [])).toBeNull();
        expect(summarize([member(1)], null)).toBeNull();
    });
});

describe('the mark of an assignment that used mesh (A2)', () => {
    beforeEach(() => window.sessionStorage.clear());

    test('is kept in this tab, for each assignment', () => {
        expect(isMeshSeen('c1', NOW)).toBe(false);
        markMeshSeen('c1', NOW);
        markMeshSeen('c2', NOW);
        expect(isMeshSeen('c1', NOW)).toBe(true);
        expect(isMeshSeen('c2', NOW)).toBe(true);
        expect(isMeshSeen('c3', NOW)).toBe(false);
    });

    test('is over on another day: the next lesson starts with nothing shown', () => {
        markMeshSeen('c1', NOW);
        expect(isMeshSeen('c1', NOW + 24 * 60 * 60 * 1000)).toBe(false);
    });

    test('a broken record is the same as none', () => {
        window.sessionStorage.setItem(CLASSROOM_MESH_SEEN_STORAGE_KEY, '{');
        expect(isMeshSeen('c1', NOW)).toBe(false);
        window.sessionStorage.setItem(CLASSROOM_MESH_SEEN_STORAGE_KEY, 'null');
        expect(isMeshSeen('c1', NOW)).toBe(false);
        markMeshSeen('c1', NOW);
        expect(isMeshSeen('c1', NOW)).toBe(true);
    });
});
