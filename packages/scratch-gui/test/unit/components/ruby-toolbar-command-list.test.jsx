/* eslint-env jest */
// The switch 「命令一覧」 of the toolbar (Issue #2777, #2826): shown when the tab has a command list,
// the same switch as 自動置換 and 行番号と罫線, checked while the list is open.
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

const button = (container) => container.querySelector('[data-testid="ruby-toolbar-command-list"]');

describe('ruby-toolbar: the switch of the command list', () => {
    test('is not shown when the tab has no command list', () => {
        expect(button(renderToolbar().container)).toBeNull();
    });

    test('is a switch that says 命令一覧 and is checked while the list is open', () => {
        const { container } = renderToolbar({
            dnclMode: true,
            commandListOpen: true,
            onToggleCommandList: jest.fn(),
        });
        expect(button(container)).toHaveTextContent(/^命令一覧$/);
        expect(button(container)).toHaveAttribute('role', 'switch');
        expect(button(container)).toHaveAttribute('aria-checked', 'true');
        expect(button(container)).not.toHaveAttribute('aria-pressed');
        expect(button(container).querySelector('[aria-hidden="true"]')).not.toBeNull();
        expect(button(container)).toHaveAttribute('title', 'エディタの左に命令の一覧を出す');
    });

    test('is not checked while the list is closed, and toggles it', () => {
        const onToggleCommandList = jest.fn();
        const { container } = renderToolbar({ dnclMode: true, commandListOpen: false, onToggleCommandList });
        expect(button(container)).toHaveAttribute('aria-checked', 'false');
        fireEvent.click(button(container));
        expect(onToggleCommandList).toHaveBeenCalled();
    });
});
