/* eslint-env jest */
// 日本語タブのトレース表（docs/dncl/design.md の「8. トレースと実行回数」の「トレース表に 1 行を足すとき」「列の並び」）。
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import DnclTraceTable from '../../../src/components/dncl-trace-table/dncl-trace-table.jsx';
import ja from '../../../src/locales/ja';

const cell = (text, changed = false) => ({ text, changed });
const table = {
    mode: 'iteration',
    truncated: false,
    columns: [
        { key: 'label', kind: 'label', name: null },
        { key: 'var:t:i', kind: 'variable', name: 'i' },
        { key: 'var:t:kosu', kind: 'variable', name: 'kosu' },
        { key: 'cond:4', kind: 'condition', name: 'Data[i] > 3' },
        { key: 'output', kind: 'output', name: null },
    ],
    rows: [
        {
            label: { kind: 'start', text: null },
            line: 2,
            cells: {
                label: cell(''),
                'var:t:i': cell(''),
                'var:t:kosu': cell('0', true),
                'cond:4': cell(''),
                output: cell(''),
            },
        },
        {
            label: { kind: 'iteration', text: '1' },
            line: 5,
            cells: {
                label: cell('1'),
                'var:t:i': cell('0', true),
                'var:t:kosu': cell('1', true),
                'cond:4': cell('真', true),
                output: cell(''),
            },
        },
        {
            label: { kind: 'end', text: null },
            line: 6,
            cells: {
                label: cell(''),
                'var:t:i': cell('1', true),
                'var:t:kosu': cell('1'),
                'cond:4': cell(''),
                output: cell('1', true),
            },
        },
    ],
};

const renderTable = (props = {}) => {
    const onPickLine = jest.fn();
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <DnclTraceTable trace={{ table, stale: false, truncated: false }} onPickLine={onPickLine} {...props} />
        </IntlProvider>,
    );
    return { ...utils, onPickLine };
};

const texts = (container, selector) => [...container.querySelectorAll(selector)].map((el) => el.textContent);

describe('DnclTraceTable', () => {
    test('heads the columns with 回, the variables, the conditions and 表示', () => {
        const { container } = renderTable();
        expect(texts(container, 'th')).toEqual(['回', 'i', 'kosu', 'Data[i] > 3', '表示']);
    });

    test('a program without a loop heads the first column with 行', () => {
        const { container } = renderTable({
            trace: { table: { ...table, mode: 'line' }, stale: false, truncated: false },
        });
        expect(texts(container, 'th')[0]).toBe('行');
    });

    test('writes the rows with はじめ and おわり, the changed values bold and the others faint', () => {
        const { container } = renderTable();
        expect(texts(container, 'tbody tr td:first-child')).toEqual(['はじめ', '1', 'おわり']);
        const second = container.querySelectorAll('tbody tr')[1].querySelectorAll('td');
        expect(second[1]).toHaveAttribute('data-changed', 'true');
        const last = container.querySelectorAll('tbody tr')[2].querySelectorAll('td');
        expect(last[2]).toHaveTextContent('1');
        expect(last[2]).toHaveAttribute('data-changed', 'false');
    });

    test('pressing a row lights up its line', () => {
        const { container, onPickLine } = renderTable();
        fireEvent.click(container.querySelectorAll('[data-testid="dncl-trace-row"]')[1]);
        expect(onPickLine).toHaveBeenCalledWith(5, 1);
    });

    test('lights up only the row pressed, not the other rows of the same line', () => {
        const sameLine = { ...table, rows: table.rows.map((row) => ({ ...row, line: 5 })) };
        const { container } = renderTable({
            trace: { table: sameLine, stale: false, truncated: false },
            pickedRow: 1,
        });
        const rows = [...container.querySelectorAll('[data-testid="dncl-trace-row"]')];
        expect(rows.map((row) => row.getAttribute('data-picked'))).toEqual(['false', 'true', 'false']);
    });

    test('before a run, says how to fill the table', () => {
        const { getByTestId, container } = renderTable({ trace: null });
        expect(getByTestId('dncl-trace-empty')).toHaveTextContent('まだ実行していません');
        expect(container.querySelector('table')).toBeNull();
    });

    test('while the program runs or waits after a line, says no line changed a value yet', () => {
        const empty = { ...table, rows: [] };
        const { getByTestId } = renderTable({
            trace: { table: empty, stale: false, truncated: false, running: true },
        });
        expect(getByTestId('dncl-trace-empty')).toHaveTextContent('まだ値が変わった行も、表示した行もありません。');
        expect(getByTestId('dncl-trace-empty')).not.toHaveTextContent('ありませんでした');
    });

    test('after a run that changed nothing, says so in the past', () => {
        const empty = { ...table, rows: [] };
        const { getByTestId } = renderTable({
            trace: { table: empty, stale: false, truncated: false, running: false },
        });
        expect(getByTestId('dncl-trace-empty')).toHaveTextContent('値が変わった行も、表示した行もありませんでした。');
    });

    test('after the program was changed, says the table is of the last run', () => {
        const { getByTestId } = renderTable({ trace: { table, stale: true, truncated: false } });
        expect(getByTestId('dncl-trace-stale')).toHaveTextContent('プログラムが変わりました');
        expect(getByTestId('dncl-trace')).toHaveAttribute('data-stale', 'true');
    });

    test('says when the table was cut', () => {
        const { getByTestId } = renderTable({ trace: { table, stale: false, truncated: true } });
        expect(getByTestId('dncl-trace-truncated')).toBeInTheDocument();
    });
});
