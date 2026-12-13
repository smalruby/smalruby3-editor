/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import DnclCodeTabProblem from '../../../src/containers/dncl-code-tab-problem.jsx';

// Issue #2654: the row of the code tab shows its block in the script area (scrolls to it and
// glows it yellow), goes to the next one, and goes away with the block.
describe('DnclCodeTabProblem (container)', () => {
    let scratchBlocks;
    let workspace;
    let vm;
    let blocks;

    const problems = [
        { blockId: 'a', targetId: 't1', kind: 'alone', opcode: 'smalrubyConsole_input' },
        { blockId: 'b', targetId: 't1', kind: 'alone', opcode: 'smalrubyConsole_inputInteger' },
    ];

    const renderWith = (activeTabIndex = 0) => {
        const store = configureStore()({
            scratchGui: {
                dnclMode: { codeTabProblems: problems },
                vm,
                blockDisplay: { scratchBlocks },
                editorTab: { activeTabIndex },
            },
        });
        const view = render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <DnclCodeTabProblem />
                </IntlProvider>
            </Provider>,
        );
        return { store, ...view };
    };

    beforeEach(() => {
        jest.useFakeTimers();
        workspace = { getBlockById: jest.fn((id) => ({ id })), centerOnBlock: jest.fn() };
        scratchBlocks = { getMainWorkspace: () => workspace, glowStack: jest.fn() };
        blocks = { a: {}, b: {} };
        vm = new EventEmitter();
        vm.editingTarget = { id: 't1', blocks: { getBlock: (id) => blocks[id] } };
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('scrolls to the first block and glows it in the code tab', () => {
        renderWith();
        act(() => jest.runAllTimers());
        expect(workspace.centerOnBlock).toHaveBeenCalledWith('a');
        expect(scratchBlocks.glowStack).toHaveBeenCalledWith('a', true);
    });

    test('does not show the block out of the code tab', () => {
        renderWith(4);
        act(() => jest.runAllTimers());
        expect(workspace.centerOnBlock).not.toHaveBeenCalled();
    });

    test('Next stops the glow and shows the next block', () => {
        const { getByTestId } = renderWith();
        act(() => jest.runAllTimers());
        fireEvent.click(getByTestId('dncl-code-tab-problem-next'));
        act(() => jest.runAllTimers());
        expect(scratchBlocks.glowStack).toHaveBeenCalledWith('a', false);
        expect(workspace.centerOnBlock).toHaveBeenLastCalledWith('b');
        expect(getByTestId('dncl-code-tab-problem-heading')).toHaveTextContent('(2 / 2)');
    });

    test('a deleted block is taken away', () => {
        const { store } = renderWith();
        delete blocks.a;
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        expect(store.getActions()).toEqual([
            { type: 'scratch-gui/dncl-mode/SET_CODE_TAB_PROBLEMS', problems: [problems[1]] },
        ]);
    });
});
