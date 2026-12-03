/* eslint-env jest */
// The panel of the runtime warnings under the editor of the Ruby tab (#2915): a row per warning
// with the tag of the sprite, the line, the words and the count; pressing it goes to the line.
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyRuntimeWarnings from '../../../src/components/ruby-runtime-warnings/ruby-runtime-warnings.jsx';
import ja from '../../../src/locales/ja';

const ROWS = [
    {
        key: 'cat:C3:line:3',
        targetId: 'cat',
        spriteName: 'ネコ',
        isStage: false,
        line: 3,
        text: '7 / 0: 0 で割れません。',
        expression: '7 / 0',
        count: 12,
    },
    {
        key: 'stage:C5:line:2',
        targetId: 'stage',
        spriteName: null,
        isStage: true,
        line: 2,
        text: '"2面".to_i: 0 として続けます。',
        expression: null,
        count: 1,
    },
];

const renderPanel = (rows = ROWS) => {
    const onGoToRow = jest.fn();
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyRuntimeWarnings rows={rows} editingTargetId="cat" onGoToRow={onGoToRow} />
        </IntlProvider>,
    );
    return { ...utils, onGoToRow };
};

describe('RubyRuntimeWarnings', () => {
    test('shows a row per warning with its sprite, line, words and count', () => {
        const { container } = renderPanel();
        const rows = container.querySelectorAll('[data-testid="ruby-runtime-warning-row"]');
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveAttribute('data-sprite', 'ネコ');
        expect(rows[0]).toHaveAttribute('data-line', '3');
        expect(rows[0]).toHaveTextContent('3 行');
        expect(rows[0]).toHaveTextContent('×12');
        expect(rows[0].querySelector('code')).toHaveTextContent('7 / 0');
        expect(rows[1]).toHaveAttribute('data-sprite', 'ステージ');
        expect(rows[1]).not.toHaveTextContent('×');
        expect(container.querySelector('[data-testid="ruby-runtime-warnings-count"]')).toHaveTextContent('2');
    });

    test('goes to the line of a row when its sprite or line is pressed', () => {
        const { getByText, onGoToRow } = renderPanel();
        fireEvent.click(getByText('ステージ'));
        expect(onGoToRow).toHaveBeenCalledWith('stage:C5:line:2');
        fireEvent.click(getByText('3 行'));
        expect(onGoToRow).toHaveBeenLastCalledWith('cat:C3:line:3');
    });

    test('a row without a line selects its sprite only when the editor shows another one', () => {
        const noLine = {
            ...ROWS[0],
            key: 'ball:C7:block:random',
            targetId: 'ball',
            spriteName: 'ボール',
            line: null,
        };
        const { container, onGoToRow } = renderPanel([noLine, { ...ROWS[0], line: null }]);
        const sprites = container.querySelectorAll('[data-testid="ruby-runtime-warning-sprite"]');
        expect(container.querySelector('[data-testid="ruby-runtime-warning-line"]')).toBeNull();
        expect(sprites[0]).toBeEnabled();
        expect(sprites[1]).toBeDisabled();
        fireEvent.click(sprites[0]);
        expect(onGoToRow).toHaveBeenCalledWith('ball:C7:block:random');
    });

    test('says there are no warnings', () => {
        const { getByText } = renderPanel([]);
        expect(getByText('警告はありません')).toBeInTheDocument();
    });

    test('starts the row the stop mode stopped at with the name of the exception', () => {
        const stopped = {
            ...ROWS[0],
            stopped: true,
            exception: { name: 'ZeroDivisionError', message: 'divided by 0' },
        };
        const { container } = renderPanel([
            stopped,
            { ...ROWS[1], exception: { name: 'ArgumentError', message: null } },
        ]);
        const names = container.querySelectorAll('[data-testid="ruby-runtime-warning-exception"]');
        expect(names).toHaveLength(1);
        expect(names[0].textContent).toBe('ZeroDivisionError');
    });
});
