import { act, renderHook } from '@testing-library/react';
import { EventEmitter } from 'events';
import { useRuntimeAsking } from '../../../../src/lib/dncl/use-runtime-asking';

describe('useRuntimeAsking', () => {
    const setup = () => {
        const runtime = new EventEmitter();
        const { result, unmount } = renderHook(() => useRuntimeAsking({ runtime }));
        const emit = (...args) => act(() => void runtime.emit(...args));
        return { runtime, result, unmount, emit };
    };

    test('is true from the question (also without a text) until the answer', () => {
        const { result, emit } = setup();
        expect(result.current).toBe(false);
        emit('QUESTION', '');
        expect(result.current).toBe(true);
        emit('ANSWER', '3');
        expect(result.current).toBe(false);
    });

    test('is false after the question was taken back (the program was stopped)', () => {
        const { result, emit } = setup();
        emit('QUESTION', '');
        emit('QUESTION', null);
        expect(result.current).toBe(false);
    });

    test('stays true when the answer brings the next question at once', () => {
        const runtime = new EventEmitter();
        // The sensing blocks listen first, and ask the next question while the answer is told.
        runtime.on('ANSWER', () => runtime.emit('QUESTION', 'next'));
        const { result } = renderHook(() => useRuntimeAsking({ runtime }));
        act(() => void runtime.emit('QUESTION', ''));
        act(() => void runtime.emit('ANSWER', '3'));
        expect(result.current).toBe(true);
    });

    test('listens no more after it is gone', () => {
        const { runtime, unmount } = setup();
        unmount();
        expect(runtime.listenerCount('QUESTION')).toBe(0);
        expect(runtime.listenerCount('ANSWER')).toBe(0);
    });
});
