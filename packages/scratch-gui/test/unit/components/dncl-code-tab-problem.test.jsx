/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import DnclCodeTabProblem from '../../../src/components/dncl-code-tab-problem/dncl-code-tab-problem.jsx';

// Issue #2654: the row under the notice of the code tab that tells the blocks that cannot be
// written in Japanese, in the names of the blocks and with how to fix them.
const renderRow = (props) =>
    render(
        <IntlProvider locale="en">
            <DnclCodeTabProblem {...props} />
        </IntlProvider>,
    );

const loneInput = { blockId: 'a', kind: 'alone', opcode: 'smalrubyConsole_input' };
const loneInteger = { blockId: 'b', kind: 'alone', opcode: 'smalrubyConsole_inputInteger' };

describe('DnclCodeTabProblem', () => {
    test('renders nothing without a block to tell', () => {
        const { queryByTestId } = renderRow({ problems: [] });
        expect(queryByTestId('dncl-code-tab-problem')).not.toBeInTheDocument();
    });

    test('tells a lone input by the name of the block and how to fix it', () => {
        const { getByTestId, queryByTestId } = renderRow({ problems: [loneInput] });
        expect(getByTestId('dncl-code-tab-problem-heading')).toHaveTextContent(
            '⚠ There is a block that cannot be written in Japanese',
        );
        expect(getByTestId('dncl-code-tab-problem-detail')).toHaveTextContent(
            'The "input" block is put by itself. Put it in a variable, like "set (variable) to (input)".',
        );
        expect(getByTestId('dncl-code-tab-problem-detail')).not.toHaveTextContent('console');
        expect(queryByTestId('dncl-code-tab-problem-next')).not.toBeInTheDocument();
    });

    test('tells a lone variable and a call of a function not defined by their names', () => {
        const { getByTestId, rerender } = renderRow({
            problems: [{ blockId: 'v', kind: 'alone', opcode: 'data_variable', name: 'score' }],
        });
        expect(getByTestId('dncl-code-tab-problem-detail')).toHaveTextContent(
            'The variable "score" is put by itself. Use the value of the variable in a block, like "print (score)".',
        );
        rerender(
            <IntlProvider locale="en">
                <DnclCodeTabProblem
                    problems={[{ blockId: 'c', kind: 'callWithoutDefinition', opcode: 'procedures_call', name: 'f' }]}
                />
            </IntlProvider>,
        );
        expect(getByTestId('dncl-code-tab-problem-detail')).toHaveTextContent(
            'The function "f" is not defined. Make the block "f" again with "Make a Block", or delete this block.',
        );
    });

    test('tells the other reasons by the error of the Japanese', () => {
        const { getByTestId } = renderRow({
            problems: [{ blockId: 'c', kind: 'notJapanese', opcode: 'motion_movesteps', detail: 'move is not.' }],
        });
        expect(getByTestId('dncl-code-tab-problem-detail')).toHaveTextContent('move is not.');
    });

    test('with some blocks, tells i / N and goes to the next one', () => {
        const onNext = jest.fn();
        const { getByTestId } = renderRow({ problems: [loneInput, loneInteger], index: 1, onNext });
        expect(getByTestId('dncl-code-tab-problem-heading')).toHaveTextContent(
            'There are 2 blocks that cannot be written in Japanese (2 / 2)',
        );
        expect(getByTestId('dncl-code-tab-problem-detail')).toHaveTextContent('"input an integer"');
        fireEvent.click(getByTestId('dncl-code-tab-problem-next'));
        expect(onNext).toHaveBeenCalledTimes(1);
    });
});
