/* eslint-env jest */
// The button 「☰ 命令」 of the toolbar (Issue #2777): shown when the tab has a command list,
// pressed while the list is open.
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

describe('ruby-toolbar: the button of the command list', () => {
    test('is not shown when the tab has no command list', () => {
        expect(button(renderToolbar().container)).toBeNull();
    });

    test('says 命令 and is pressed while the list is open', () => {
        const { container } = renderToolbar({
            dnclMode: true,
            commandListOpen: true,
            onToggleCommandList: jest.fn(),
        });
        expect(button(container)).toHaveTextContent('命令');
        expect(button(container)).toHaveAttribute('aria-pressed', 'true');
    });

    test('is not pressed while the list is closed, and toggles it', () => {
        const onToggleCommandList = jest.fn();
        const { container } = renderToolbar({ dnclMode: true, commandListOpen: false, onToggleCommandList });
        expect(button(container)).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(button(container));
        expect(onToggleCommandList).toHaveBeenCalled();
    });
});
