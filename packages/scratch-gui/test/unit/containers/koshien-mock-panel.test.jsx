/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { KoshienMockPanel, editorModeOfTab } from '../../../src/containers/koshien-mock-panel.jsx';

const makeVm = (order = []) => ({
    runtime: { on: jest.fn(), removeListener: jest.fn() },
    start: jest.fn(() => order.push('start')),
    greenFlag: jest.fn(() => order.push('greenFlag')),
    stopAll: jest.fn(),
});

const renderPanel = (props) =>
    render(
        <IntlProvider locale="en">
            <KoshienMockPanel intl={{ locale: 'en' }} visible onClose={jest.fn()} onOpen={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('KoshienMockPanel (container)', () => {
    test('旗は、書きかえた Ruby をブロックに変えて当ててから動かす', async () => {
        const order = [];
        const vm = makeVm(order);
        const intl = { locale: 'ja' };
        const targetCodeToBlocks = jest.fn(() => {
            order.push('convert');
            return Promise.resolve({ result: true, apply: () => Promise.resolve(order.push('apply')) });
        });
        const { getByTestId } = renderPanel({ vm, intl, targetCodeToBlocks });
        fireEvent.click(getByTestId('koshien-mock-panel-green-flag'));
        await waitFor(() => expect(vm.greenFlag).toHaveBeenCalledTimes(1));
        expect(targetCodeToBlocks).toHaveBeenCalledWith(intl);
        expect(order).toEqual(['convert', 'apply', 'start', 'greenFlag']);
    });

    test('まちがいがあれば動かさない', async () => {
        const vm = makeVm();
        const apply = jest.fn();
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: false, apply }));
        const { getByTestId } = renderPanel({ vm, targetCodeToBlocks });
        fireEvent.click(getByTestId('koshien-mock-panel-green-flag'));
        await waitFor(() => expect(targetCodeToBlocks).toHaveBeenCalled());
        // Let every pending step of the run finish: one microtask would pass even if it ran later.
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(apply).not.toHaveBeenCalled();
        expect(vm.start).not.toHaveBeenCalled();
        expect(vm.greenFlag).not.toHaveBeenCalled();
    });

    test('停止のボタンは vm.stopAll を呼ぶ', () => {
        const vm = makeVm();
        const { getByTestId } = renderPanel({ vm, targetCodeToBlocks: jest.fn() });
        fireEvent.click(getByTestId('koshien-mock-panel-stop-all'));
        expect(vm.stopAll).toHaveBeenCalledTimes(1);
    });

    test('タブから、実行を始めたモード（ブロック・Ruby・日本語モード）を runtime に返す', () => {
        const vm = makeVm();
        const { rerender } = renderPanel({ vm, activeTabIndex: 3, targetCodeToBlocks: jest.fn() });
        expect(vm.runtime.getKoshienEditorMode()).toBe('ruby');
        rerender(
            <IntlProvider locale="en">
                <KoshienMockPanel
                    intl={{ locale: 'en' }}
                    visible
                    onClose={jest.fn()}
                    onOpen={jest.fn()}
                    vm={vm}
                    activeTabIndex={4}
                />
            </IntlProvider>,
        );
        expect(vm.runtime.getKoshienEditorMode()).toBe('japanese');
    });

    test('パネルを外すと、runtime のモードの関数も外す', () => {
        const vm = makeVm();
        const { unmount } = renderPanel({ vm, activeTabIndex: 0, targetCodeToBlocks: jest.fn() });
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
