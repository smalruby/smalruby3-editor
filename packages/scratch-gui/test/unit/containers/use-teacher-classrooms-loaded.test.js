/* eslint-env jest */
/**
 * 課題の一覧を読み終わったかを返す（#3572）。クラスのカードは、読み終わるまで「課題 0 件」を出さない。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassrooms from '../../../src/containers/use-teacher-classrooms.js';

const mockListClassrooms = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        listClassrooms: (...args) => mockListClassrooms(...args),
    },
}));

// Tokens of the same teacher: the second one renews the login.
const token = (n) => `h.${btoa(JSON.stringify({ sub: 'a', n }))}.s`;

const deps = (overrides = {}) => ({
    idToken: 'id-token',
    handleTeacher401: jest.fn(),
    mode: 'teacher',
    phase: 'teacher-class-list',
    setPhase: jest.fn(),
    clearError: jest.fn(),
    showError: jest.fn(),
    intl: { formatMessage: (m) => m.defaultMessage || '' },
    setIsLoading: jest.fn(),
    ...overrides,
});

describe('useTeacherClassrooms — classroomsLoaded (#3572)', () => {
    beforeEach(() => {
        mockListClassrooms.mockReset();
    });

    test('is false until the assignment list arrives, then true', async () => {
        let resolve;
        mockListClassrooms.mockReturnValue(
            new Promise((r) => {
                resolve = r;
            }),
        );
        // The deps are made once: new functions on every render would reload the list again and again.
        const d = deps();
        const hook = renderHook(() => useTeacherClassrooms(d));
        expect(hook.result.current.classroomsLoaded).toBe(false);
        await act(async () => {
            resolve({ classrooms: [{ classroomId: 'c1', groupId: 'g1' }] });
        });
        expect(hook.result.current.classroomsLoaded).toBe(true);
        expect(hook.result.current.classrooms).toHaveLength(1);
    });

    test('is true after a failed load too (the error is shown instead of waiting forever)', async () => {
        mockListClassrooms.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
        const d = deps();
        const hook = renderHook(() => useTeacherClassrooms(d));
        await act(async () => {});
        expect(d.showError).toHaveBeenCalled();
        expect(hook.result.current.classroomsLoaded).toBe(true);
    });

    test('is false again after a logout reset', async () => {
        mockListClassrooms.mockResolvedValue({ classrooms: [] });
        const d = deps();
        const hook = renderHook(() => useTeacherClassrooms(d));
        await act(async () => {});
        expect(hook.result.current.classroomsLoaded).toBe(true);
        act(() => hook.result.current.resetClassrooms());
        expect(hook.result.current.classroomsLoaded).toBe(false);
    });

    test('an answer asked for before assignments were made together does not take them away again (#5415)', async () => {
        const old = { classroomId: 'c1', groupId: 'g1' };
        const made = { classroomId: 'c2', groupId: 'g1' };
        const archived = { classroomId: 'c3', groupId: 'g1', status: 'archived' };
        mockListClassrooms.mockResolvedValue({ classrooms: [old] });
        const d = deps();
        const hook = renderHook(() => useTeacherClassrooms(d));
        await act(async () => {});
        let answer;
        mockListClassrooms.mockReturnValue(
            new Promise((r) => {
                answer = r;
            }),
        );
        let reading;
        act(() => {
            reading = hook.result.current.loadClassrooms();
        });
        act(() => hook.result.current.setAssignedClassrooms((prev) => [...prev, made]));
        await act(async () => {
            answer({ classrooms: [old, archived] });
            await reading;
        });
        expect(hook.result.current.classrooms).toEqual([old, made]);
        expect(hook.result.current.archivedClassrooms).toEqual([archived]);
    });

    test.each([
        ['arrives', (asked) => asked.resolve({ classrooms: [{ classroomId: 'old', groupId: 'g1' }] })],
        ['fails', (asked) => asked.reject(Object.assign(new Error('x'), { status: 500 }))],
    ])(
        'an answer asked for before a logout that %s after a login with the same token settles nothing',
        async (_name, settle) => {
            const asked = [];
            mockListClassrooms.mockImplementation(
                () => new Promise((resolve, reject) => asked.push({ resolve, reject })),
            );
            const d = deps();
            const hook = renderHook((props) => useTeacherClassrooms(props), { initialProps: d });
            act(() => hook.result.current.resetClassrooms());
            hook.rerender({ ...d, idToken: null });
            hook.rerender(d);
            expect(asked).toHaveLength(2);
            await act(async () => settle(asked[0]));
            expect([hook.result.current.classrooms, hook.result.current.classroomsLoaded]).toEqual([[], false]);
            const mine = [{ classroomId: 'c1', groupId: 'g1' }];
            await act(async () => asked[1].resolve({ classrooms: mine }));
            expect([hook.result.current.classrooms, hook.result.current.classroomsLoaded]).toEqual([mine, true]);
        },
    );

    test('reading the list again in the same login does not draw the screen again by itself', async () => {
        // A new mark on every reading would never stop when the reading is made anew on every drawing.
        mockListClassrooms.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }));
        const d = deps();
        const hook = renderHook(() => useTeacherClassrooms(d));
        await act(async () => {});
        const drawn = hook.result.current;
        expect(drawn.classroomsLoaded).toBe(true);
        await act(async () => {
            await drawn.loadClassrooms();
        });
        expect(hook.result.current).toBe(drawn);
    });

    test('waits again after a login with the same token, when the login had expired without a list', async () => {
        mockListClassrooms.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }));
        const d = deps();
        const hook = renderHook((props) => useTeacherClassrooms(props), { initialProps: d });
        await act(async () => {});
        expect(hook.result.current.classroomsLoaded).toBe(true);
        // An expired login keeps what is on the screen: nothing is reset, unlike a logout.
        hook.rerender({ ...d, idToken: null });
        let answer;
        mockListClassrooms.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        hook.rerender(d);
        expect(hook.result.current.classroomsLoaded).toBe(false);
        await act(async () => answer({ classrooms: [{ classroomId: 'c1', groupId: 'g1' }] }));
        expect(hook.result.current.classroomsLoaded).toBe(true);
    });

    // A mark of the old request would take the place of the current one: "loading" would never end.
    test.each([
        ['the login before', [null, 'id-token']],
        ['the token before it was renewed', [token(2)]],
    ])('stays settled after a failure when an answer to %s fails later', async (_name, idTokens) => {
        const asked = [];
        mockListClassrooms.mockImplementation(() => new Promise((_resolve, reject) => asked.push(reject)));
        const failure = Object.assign(new Error('x'), { status: 500 });
        const d = deps(idTokens[0] ? { idToken: token(1) } : {});
        const hook = renderHook((props) => useTeacherClassrooms(props), { initialProps: d });
        for (const idToken of idTokens) hook.rerender({ ...d, idToken });
        expect(asked).toHaveLength(2);
        await act(async () => asked[1](failure));
        expect(hook.result.current.classroomsLoaded).toBe(true);
        await act(async () => asked[0](failure));
        expect(hook.result.current.classroomsLoaded).toBe(true);
    });

    test('is false without a login', () => {
        const d = deps({ idToken: null });
        const hook = renderHook(() => useTeacherClassrooms(d));
        expect(hook.result.current.classroomsLoaded).toBe(false);
        expect(mockListClassrooms).not.toHaveBeenCalled();
    });
});
