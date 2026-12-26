/* eslint-env jest */
// Keeps the practice game of the right column in step with the VM (#3640): the extension loaded. A run (the
// green flag, the AI connecting to a game) does not show the game the person closed (#4435). It renders nothing.
import '@testing-library/jest-dom';
import { act, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { KoshienMockPanel, editorModeOfTab } from '../../../src/containers/koshien-mock-panel.jsx';

const makeVm = (loaded = false) => {
    const vm = new EventEmitter();
    vm.runtime = new EventEmitter();
    vm.extensionManager = { isExtensionLoaded: jest.fn((id) => id === 'koshien' && vm.loaded) };
    vm.loaded = loaded;
    return vm;
};

const renderContainer = (props) => {
    const handlers = { onSetLoaded: jest.fn(), onShowGame: jest.fn() };
    const result = render(<KoshienMockPanel {...handlers} {...props} />);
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

    // the game the person closed (the stage shown) is not shown again by a run (#4435)
    test('a connect does not show the game the person closed', () => {
        const vm = makeVm(true);
        const { onShowGame } = renderContainer({ vm });
        act(() => {
            vm.runtime.emit('KOSHIEN_MOCK_STATE', { connected: true });
        });
        expect(onShowGame).not.toHaveBeenCalled();
    });

    test('the green flag while the stage is shown keeps the stage', () => {
        const vm = makeVm(true);
        const { onShowGame } = renderContainer({ vm });
        act(() => {
            vm.runtime.emit('PROJECT_START');
        });
        expect(onShowGame).not.toHaveBeenCalled();
    });

    test('タブから、実行を始めたモード（ブロック・Ruby・日本語モード）を runtime に返す', () => {
        const vm = makeVm();
        const { rerender, onSetLoaded, onShowGame } = renderContainer({ vm, activeTabIndex: 3 });
        expect(vm.runtime.getKoshienEditorMode()).toBe('ruby');
        rerender(<KoshienMockPanel activeTabIndex={4} vm={vm} onSetLoaded={onSetLoaded} onShowGame={onShowGame} />);
        expect(vm.runtime.getKoshienEditorMode()).toBe('japanese');
    });

    test('外すと、runtime のモードの関数も外す', () => {
        const vm = makeVm();
        const { unmount } = renderContainer({ vm, activeTabIndex: 0 });
        expect(vm.runtime.getKoshienEditorMode()).toBe('blocks');
        unmount();
        expect(vm.runtime.getKoshienEditorMode).toBeUndefined();
    });
});

describe('editorModeOfTab', () => {
    test('コード・Ruby・日本語のタブはそのモード', () => {
        expect(editorModeOfTab(0, 'ruby')).toBe('blocks');
        expect(editorModeOfTab(3, 'blocks')).toBe('ruby');
        expect(editorModeOfTab(4, 'blocks')).toBe('japanese');
    });

    test('コスチューム・音のタブは、その前のコードのモードのまま', () => {
        expect(editorModeOfTab(1, 'ruby')).toBe('ruby');
        expect(editorModeOfTab(2, 'japanese')).toBe('japanese');
        expect(editorModeOfTab(1, undefined)).toBe('blocks');
    });
});
