// Issue #2378: the Ruby tab generates its Ruby again when the console extension is added.
import { renderHook } from '@testing-library/react';
import EventEmitter from 'events';
import { useConsoleRubyRefresh } from '../../../../src/containers/ruby-tab/use-console-ruby-refresh';

describe('useConsoleRubyRefresh', () => {
    const setup = (active) => {
        const vm = new EventEmitter();
        const onRefresh = jest.fn();
        const hook = renderHook((props) => useConsoleRubyRefresh({ vm, onRefresh, ...props }), {
            initialProps: { active },
        });
        return { vm, onRefresh, ...hook };
    };

    test('refreshes when the console extension is added', () => {
        const { vm, onRefresh } = setup(true);
        vm.emit('EXTENSION_ADDED', { id: 'smalrubyConsole' });
        expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    test('does nothing for another extension', () => {
        const { vm, onRefresh } = setup(true);
        vm.emit('EXTENSION_ADDED', { id: 'pen' });
        expect(onRefresh).not.toHaveBeenCalled();
    });

    test('keeps the text the user has changed', () => {
        const { vm, onRefresh, rerender } = setup(true);
        rerender({ active: false });
        vm.emit('EXTENSION_ADDED', { id: 'smalrubyConsole' });
        expect(onRefresh).not.toHaveBeenCalled();
    });

    test('stops listening when unmounted', () => {
        const { vm, unmount } = setup(true);
        unmount();
        expect(vm.listenerCount('EXTENSION_ADDED')).toBe(0);
    });
});
