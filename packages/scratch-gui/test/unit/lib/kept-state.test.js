/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import { useDraftStore, useKeptState } from '../../../src/lib/kept-state.js';

describe('useKeptState (#3235)', () => {
    test('works like useState without a store', () => {
        const { result } = renderHook(() => useKeptState(null, 'title', 'a'));
        expect(result.current[0]).toBe('a');
        act(() => result.current[1]('b'));
        expect(result.current[0]).toBe('b');
    });

    test('a remount with the same store starts from the value set before', () => {
        const store = new Map();
        const first = renderHook(() => useKeptState(store, 'title', 'a'));
        act(() => first.result.current[1]('b'));
        first.unmount();
        const second = renderHook(() => useKeptState(store, 'title', 'a'));
        expect(second.result.current[0]).toBe('b');
    });

    test('a lazy initial value is computed only when the store has none', () => {
        const store = new Map([['grades', [2]]]);
        const init = jest.fn(() => []);
        const { result } = renderHook(() => useKeptState(store, 'grades', init));
        expect(result.current[0]).toEqual([2]);
        expect(init).not.toHaveBeenCalled();
    });

    test('a functional update is kept too', () => {
        const store = new Map();
        const first = renderHook(() => useKeptState(store, 'grades', []));
        act(() => first.result.current[1]((prev) => [...prev, 1]));
        first.unmount();
        const second = renderHook(() => useKeptState(store, 'grades', []));
        expect(second.result.current[0]).toEqual([1]);
    });
});

describe('useDraftStore (#3235)', () => {
    test('is null without an owner', () => {
        const { result } = renderHook(() => useDraftStore(null));
        expect(result.current).toBeNull();
    });

    test('keeps the same store while the owner stays, and a new one for a new owner', () => {
        const a = { classroomId: 'a' };
        const b = { classroomId: 'b' };
        const { result, rerender } = renderHook(({ owner }) => useDraftStore(owner), {
            initialProps: { owner: a },
        });
        const storeA = result.current;
        storeA.set('mode', 'public');
        rerender({ owner: a });
        expect(result.current).toBe(storeA);
        rerender({ owner: b });
        expect(result.current).not.toBe(storeA);
        expect(result.current.has('mode')).toBe(false);
    });

    test('closing and opening the same owner again starts empty', () => {
        const a = { classroomId: 'a' };
        const { result, rerender } = renderHook(({ owner }) => useDraftStore(owner), {
            initialProps: { owner: a },
        });
        result.current.set('mode', 'public');
        rerender({ owner: null });
        rerender({ owner: a });
        expect(result.current.has('mode')).toBe(false);
    });
});
