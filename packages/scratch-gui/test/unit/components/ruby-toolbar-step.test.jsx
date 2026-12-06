/* eslint-env jest */
// The buttons 「⤼ 1 行ずつ」 and 「⏵ つづける」 of the toolbar (Issue #2922): right of the run button, on the
// Ruby tab only; つづける only while the program is stopped.
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

jest.mock('../../../src/components/ruby-toolbar/target-selector.jsx', () => {
    const TargetSelector = () => <div data-testid="target-selector" />;
    return TargetSelector;
});

const editorRef = { getPosition: () => ({ lineNumber: 1 }) };

const renderToolbar = (overrides = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar locale="ja" onSelectTarget={jest.fn()} editorRef={editorRef} {...overrides} />
        </IntlProvider>,
    );

const step = (container) => container.querySelector('[data-testid="ruby-toolbar-step"]');
const cont = (container) => container.querySelector('[data-testid="ruby-toolbar-continue"]');

describe('ruby-toolbar: the step run', () => {
    test('1 行ずつ is right after the run button, and steps', () => {
        const onStep = jest.fn();
        const { container } = renderToolbar({ onStep, onContinue: jest.fn() });
        const execute = container.querySelector('[data-testid="ruby-toolbar-execute"]');
        expect(execute.nextElementSibling).toBe(step(container));
        expect(step(container)).toHaveTextContent('1 行ずつ');
        expect(step(container)).toHaveAttribute('title', '1 行だけ進めて止める');
        fireEvent.click(step(container));
        expect(onStep).toHaveBeenCalled();
    });

    test('つづける is shown only while the program is stopped, and goes on', () => {
        const onContinue = jest.fn();
        const { container, rerender } = renderToolbar({ onStep: jest.fn(), onContinue });
        expect(cont(container)).toBeNull();
        rerender(
            <IntlProvider locale="ja" messages={ja}>
                <RubyToolbar
                    locale="ja"
                    onSelectTarget={jest.fn()}
                    editorRef={editorRef}
                    onStep={jest.fn()}
                    onContinue={onContinue}
                    stepPaused
                />
            </IntlProvider>,
        );
        expect(step(container).nextElementSibling).toBe(cont(container));
        expect(cont(container)).toHaveTextContent('つづける');
        fireEvent.click(cont(container));
        expect(onContinue).toHaveBeenCalled();
    });

    test('is disabled until the editor is ready', () => {
        const { container } = renderToolbar({ onStep: jest.fn(), editorRef: null });
        expect(step(container)).toBeDisabled();
    });

    test('is not shown on the Japanese tab', () => {
        const { container } = renderToolbar({
            onStep: jest.fn(),
            onContinue: jest.fn(),
            stepPaused: true,
            dnclMode: true,
        });
        expect(step(container)).toBeNull();
        expect(cont(container)).toBeNull();
    });
});
