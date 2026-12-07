/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import { useDraftStore, useHideStore, useKeptState } from '../../../src/lib/kept-state.js';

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

describe('useHideStore (#3243)', () => {
    const memory = () => ({ hidden: false, stores: new Map() });

    test('is null without a memory, so useKeptState works like useState', () => {
        const { result } = renderHook(() => useHideStore(null, 'board:g1'));
        expect(result.current).toBeNull();
    });

    test('keeps the store through a hide (unmounted while hidden)', () => {
        const m = memory();
        const first = renderHook(() => {
            const store = useHideStore(m, 'board:g1');
            return useKeptState(store, 'name', '');
        });
        act(() => first.result.current[1]('ねこ'));
        m.hidden = true;
        first.unmount();
        m.hidden = false;
        const second = renderHook(() => useKeptState(useHideStore(m, 'board:g1'), 'name', ''));
        expect(second.result.current[0]).toBe('ねこ');
    });

    test('forgets the store when the screen unmounts while shown', () => {
        const m = memory();
        const first = renderHook(() => useKeptState(useHideStore(m, 'board:g1'), 'name', ''));
        act(() => first.result.current[1]('ねこ'));
        first.unmount();
        expect(m.stores.has('board:g1')).toBe(false);
        const second = renderHook(() => useKeptState(useHideStore(m, 'board:g1'), 'name', ''));
        expect(second.result.current[0]).toBe('');
    });

    test('another name does not see the store of the first', () => {
        const m = memory();
        const first = renderHook(() => useKeptState(useHideStore(m, 'board:g1'), 'name', ''));
        act(() => first.result.current[1]('ねこ'));
        m.hidden = true;
        first.unmount();
        m.hidden = false;
        const second = renderHook(() => useKeptState(useHideStore(m, 'board:g2'), 'name', ''));
        expect(second.result.current[0]).toBe('');
    });
});

describe('useHideStore with another name while mounted (#3243)', () => {
    test('takes the store of the new name, and forgets the old one', () => {
        const m = { hidden: false, stores: new Map() };
        const { result, rerender } = renderHook(({ name }) => useHideStore(m, name), {
            initialProps: { name: 'board:g1' },
        });
        const first = result.current;
        rerender({ name: 'board:g2' });
        expect(result.current).not.toBe(first);
        expect(m.stores.has('board:g1')).toBe(false);
        expect(m.stores.get('board:g2')).toBe(result.current);
    });
});
