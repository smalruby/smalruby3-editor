/* eslint-env jest */
// Keeps the practice game of the right column in step with the VM (#3640): the extension loaded, the AI
// connecting to a game, and the green flag while the stage is shown. It renders nothing.
import '@testing-library/jest-dom';
import { act, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { KoshienMockPanel } from '../../../src/containers/koshien-mock-panel.jsx';

const makeVm = (loaded = false) => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.extensionManager = { isExtensionLoaded: jest.fn((id) => id === 'koshien' && vm.loaded) };
    vm.loaded = loaded;
    return vm;
};

const renderContainer = (props) => {
    const handlers = { onSetLoaded: jest.fn(), onShowGame: jest.fn() };
    const result = render(<KoshienMockPanel loaded={false} stageShown={false} {...handlers} {...props} />);
    return { ...result, ...handlers };
};

describe('KoshienMockPanel (container)', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('renders nothing (there is no floating panel: the game is in the right column)', () => {
        const { container } = renderContainer({ vm: makeVm() });
        expect(container).toBeEmptyDOMElement();
    });

    test('follows whether the extension is loaded', () => {
        const vm = makeVm(true);
        const { onSetLoaded } = renderContainer({ vm });
        expect(onSetLoaded).toHaveBeenLastCalledWith(true);
        vm.loaded = false;
        act(() => {
            vm.emit('PROJECT_LOADED');
            jest.runAllTimers();
        });
        expect(onSetLoaded).toHaveBeenLastCalledWith(false);
    });

    test('adding the koshien extension shows the game in the right column', () => {
        const vm = makeVm();
        const { onSetLoaded, onShowGame } = renderContainer({ vm });
        act(() => {
            vm.runtime.emit('EXTENSION_ADDED', { id: 'pen' });
        });
        expect(onShowGame).not.toHaveBeenCalled();
        act(() => {
            vm.runtime.emit('EXTENSION_ADDED', { id: 'koshien' });
        });
        expect(onSetLoaded).toHaveBeenLastCalledWith(true);
        expect(onShowGame).toHaveBeenCalledTimes(1);
    });

    test('a fresh connect shows the game, a later state does not', () => {
        const vm = makeVm(true);
        const { onShowGame } = renderContainer({ vm, loaded: true, stageShown: true });
        act(() => {
            vm.runtime.emit('KOSHIEN_MOCK_STATE', { connected: true });
        });
        expect(onShowGame).toHaveBeenCalledTimes(1);
        act(() => {
            vm.runtime.emit('KOSHIEN_MOCK_STATE', { connected: true });
        });
        expect(onShowGame).toHaveBeenCalledTimes(1);
    });

    test('the green flag while the stage is shown shows the game', () => {
        const vm = makeVm(true);
        const { onShowGame, rerender } = renderContainer({ vm, loaded: true, stageShown: false });
        act(() => {
            vm.runtime.emit('PROJECT_START');
        });
        expect(onShowGame).not.toHaveBeenCalled();
        rerender(<KoshienMockPanel loaded stageShown vm={vm} onSetLoaded={jest.fn()} onShowGame={onShowGame} />);
        act(() => {
            vm.runtime.emit('PROJECT_START');
        });
        expect(onShowGame).toHaveBeenCalledTimes(1);
    });

    test('without the extension, the green flag does nothing to the column', () => {
        const vm = makeVm();
        const { onShowGame } = renderContainer({ vm, loaded: false, stageShown: true });
        act(() => {
            vm.runtime.emit('PROJECT_START');
        });
        expect(onShowGame).not.toHaveBeenCalled();
    });
});
