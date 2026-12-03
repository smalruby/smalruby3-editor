/* eslint-env jest */
// The switch 「違反で停止」 of the toolbar (Issue #2918): the same switch as 自動置換, on the Ruby tab only,
// checked while the stop mode is on.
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

const renderToolbar = (overrides = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar locale="ja" onSelectTarget={jest.fn()} editorRef={null} {...overrides} />
        </IntlProvider>,
    );

const button = (container) => container.querySelector('[data-testid="ruby-toolbar-stop-on-violation"]');

describe('ruby-toolbar: the switch of the stop mode', () => {
    test('is a switch that says 違反で停止, off by default', () => {
        const { container } = renderToolbar({ onToggleStopOnViolation: jest.fn() });
        expect(button(container)).toHaveTextContent(/^違反で停止$/);
        expect(button(container)).toHaveAttribute('role', 'switch');
        expect(button(container)).toHaveAttribute('aria-checked', 'false');
        expect(button(container)).toHaveAttribute(
            'title',
            'ON: 違反したところで Ruby のように止めて、例外の名前と行を出す',
        );
    });

    test('is checked while the stop mode is on, and toggles it', () => {
        const onToggleStopOnViolation = jest.fn();
        const { container } = renderToolbar({ stopOnViolation: true, onToggleStopOnViolation });
        expect(button(container)).toHaveAttribute('aria-checked', 'true');
        fireEvent.click(button(container));
        expect(onToggleStopOnViolation).toHaveBeenCalled();
    });

    // A narrow screen (iPad and the like) shows this one instead of the switch of the toolbar (CSS).
    test('the more menu has the same switch, which toggles the stop mode and closes the menu', () => {
        const onToggleStopOnViolation = jest.fn();
        const { container } = renderToolbar({ stopOnViolation: true, onToggleStopOnViolation });
        fireEvent.click(container.querySelector('[data-testid="ruby-toolbar-more-menu"]'));
        const item = container.querySelector('[data-testid="ruby-toolbar-menu-stop-on-violation"]');
        expect(item).toHaveTextContent(/^違反で停止$/);
        expect(item).toHaveAttribute('role', 'switch');
        expect(item).toHaveAttribute('aria-checked', 'true');
        fireEvent.click(item);
        expect(onToggleStopOnViolation).toHaveBeenCalled();
        expect(container.querySelector('[data-testid="ruby-toolbar-menu-stop-on-violation"]')).toBeNull();
    });

    test('is not shown on the Japanese tab, which has no stop mode', () => {
        const { container } = renderToolbar({ dnclMode: true, onToggleStopOnViolation: jest.fn() });
        expect(button(container)).toBeNull();
    });
});
