/* eslint-env jest */
// The panel of the runtime warnings under the editor of the Ruby tab (#2915): a row per warning
// with the tag of the sprite, the line, the words and the count; pressing it goes to the line.
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyRuntimeWarnings, {
    isTallPanel,
} from '../../../src/components/ruby-runtime-warnings/ruby-runtime-warnings.jsx';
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

    // The tag is the name only (no picture of the costume), so the row does not grow long in the
    // narrow panel of a school PC (#4050). docs/design-system/components/runtime-warnings.md.
    test('the tag of a sprite is its name only, without a picture', () => {
        const { container } = renderPanel();
        const tags = container.querySelectorAll('[data-testid="ruby-runtime-warning-sprite"]');
        expect(tags).toHaveLength(2);
        expect(tags[0].textContent).toBe('ネコ');
        expect(tags[1].textContent).toBe('ステージ');
        tags.forEach((tag) => {
            expect(tag.querySelector('img, svg')).toBeNull();
        });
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

    test('opens the values at that time and the callers under a row, and closes them again', () => {
        const withDetails = {
            ...ROWS[0],
            details: {
                values: [
                    { name: 'hits', value: '0', length: null },
                    { name: '@enemies', value: '[1, 2, …]', length: 15 },
                ],
                callers: [
                    { code: 'def accuracy(hits, shots)', line: 4 },
                    { code: 'when_flag_clicked do', line: 8 },
                ],
            },
        };
        const { container, getByText, onGoToRow } = renderPanel([withDetails, ROWS[1]]);
        const buttons = container.querySelectorAll('[data-testid="ruby-runtime-warning-values"]');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveTextContent('▸ そのときの値');
        expect(buttons[0]).toHaveAttribute('aria-expanded', 'false');
        expect(container.querySelector('[data-testid="ruby-runtime-warning-details"]')).toBeNull();

        fireEvent.click(buttons[0]);
        expect(onGoToRow).not.toHaveBeenCalled();
        expect(buttons[0]).toHaveTextContent('▾ 値を隠す');
        expect(buttons[0]).toHaveAttribute('aria-expanded', 'true');
        const details = container.querySelector('[data-testid="ruby-runtime-warning-details"]');
        expect(details).toHaveTextContent('呼び出し元（上が内側）');
        const cells = [...details.querySelectorAll('td')].map((cell) => cell.textContent);
        expect(cells).toEqual(['hits', '0', '@enemies', '[1, 2, …]（15 個）']);
        const callers = [...details.querySelectorAll('li')].map((li) => li.textContent);
        expect(callers).toEqual(['def accuracy(hits, shots)　4 行', 'when_flag_clicked do　8 行']);

        fireEvent.click(getByText('▾ 値を隠す'));
        expect(container.querySelector('[data-testid="ruby-runtime-warning-details"]')).toBeNull();
    });

    test('tells the calls left out of a method that calls itself, and keys the same line twice', () => {
        const row = {
            ...ROWS[0],
            details: {
                values: [],
                callers: [
                    { code: 'def count_down(n)', line: 1 },
                    { code: 'count_down(n - 1)', line: 3 },
                    { code: 'def count_down(n)', line: 1 },
                    { omitted: 12 },
                    { code: 'when_flag_clicked do', line: 6 },
                ],
            },
        };
        const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = renderPanel([row]);
        fireEvent.click(container.querySelector('[data-testid="ruby-runtime-warning-values"]'));
        const callers = [...container.querySelectorAll('[data-testid="ruby-runtime-warning-details"] li')].map(
            (li) => li.textContent,
        );
        expect(callers).toEqual([
            'def count_down(n)　1 行',
            'count_down(n - 1)　3 行',
            'def count_down(n)　1 行',
            '… ほかに 12 回の呼び出し',
            'when_flag_clicked do　6 行',
        ]);
        expect(errors).not.toHaveBeenCalled();
        errors.mockRestore();
    });

    // `bar(5) / bar(0)`: the two calls have the same name (issue #4919).
    test('shows two values of the same name, each in its row', () => {
        const values = [
            { name: 'bar', value: '5', length: null },
            { name: 'bar', value: '0', length: null },
        ];
        const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = renderPanel([{ ...ROWS[0], details: { values, callers: [] } }]);
        fireEvent.click(container.querySelector('[data-testid="ruby-runtime-warning-values"]'));
        const cells = [...container.querySelectorAll('[data-testid="ruby-runtime-warning-details"] td')];
        expect(cells.map((cell) => cell.textContent)).toEqual(['bar', '5', 'bar', '0']);
        expect(errors).not.toHaveBeenCalled();
        errors.mockRestore();
    });

    test('grows to the tall panel while the values of a row are open', () => {
        const row = { ...ROWS[0], details: { values: [], callers: [{ code: 'when_flag_clicked do', line: 1 }] } };
        expect(isTallPanel([row], [])).toBe(false);
        expect(isTallPanel([row], [row.key])).toBe(true);
        expect(isTallPanel([ROWS[0]], [ROWS[0].key])).toBe(false);
        expect(isTallPanel([row, row, row, row])).toBe(true);
    });
});
