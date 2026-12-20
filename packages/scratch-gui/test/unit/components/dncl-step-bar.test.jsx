/* eslint-env jest */
// 日本語タブで 1 行ずつ進めて止まっているあいだの段（docs/dncl/design.md の「1 行ずつ進める」）。
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import DnclStepBar from '../../../src/components/dncl-trace-table/dncl-step-bar.jsx';
import ja from '../../../src/locales/ja';

const renderBar = (props = {}) => {
    const onStep = jest.fn();
    const onRunToEnd = jest.fn();
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <DnclStepBar step={{ line: 5, count: 3 }} onStep={onStep} onRunToEnd={onRunToEnd} {...props} />
        </IntlProvider>,
    );
    return { ...utils, onStep, onRunToEnd };
};

describe('DnclStepBar', () => {
    test('tells the line that ran and the number of the step', () => {
        const { getByTestId } = renderBar();
        expect(getByTestId('dncl-step-bar-status')).toHaveTextContent('いま (05) を実行したところ（3 歩め）');
    });

    test('「1 行進める」 runs the next line, 「最後まで」 the rest', () => {
        const { getByTestId, onStep, onRunToEnd } = renderBar();
        fireEvent.click(getByTestId('dncl-step-bar-step'));
        expect(onStep).toHaveBeenCalledTimes(1);
        expect(getByTestId('dncl-step-bar-step')).toHaveTextContent('1 行進める');
        fireEvent.click(getByTestId('dncl-step-bar-to-end'));
        expect(onRunToEnd).toHaveBeenCalledTimes(1);
        expect(getByTestId('dncl-step-bar-to-end')).toHaveTextContent('最後まで');
    });

    test('shows nothing when the program does not wait', () => {
        const { container } = renderBar({ step: null });
        expect(container).toBeEmptyDOMElement();
    });
});
