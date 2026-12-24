/* eslint-env jest */
// Issue #4808: Escape closes the ⋯ menu of the toolbar and the focus goes back to ⋯
// (docs/design-system/components/menus.md の「ツールバーの ⋯ メニュー」).
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

const renderToolbar = (overrides = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar
                locale="ja"
                onSelectTarget={jest.fn()}
                onDismissBubble={jest.fn()}
                onToggleFurigana={jest.fn()}
                editorRef={null}
                {...overrides}
            />
            <textarea data-testid="editor" />
        </IntlProvider>,
    );

describe.each([
    ['the Ruby tab', { dnclMode: false }],
    ['the Japanese tab', { dnclMode: true }],
])('ruby-toolbar: Escape and the ⋯ menu of %s', (_name, props) => {
    let onDocumentKeyDown;

    beforeEach(() => {
        onDocumentKeyDown = jest.fn();
        document.addEventListener('keydown', onDocumentKeyDown);
    });

    afterEach(() => {
        document.removeEventListener('keydown', onDocumentKeyDown);
    });

    // Safari does not focus a button pressed with the mouse, and neither does fireEvent.click
    test('should close the menu when it was opened with the mouse', () => {
        const { getByTestId, queryByRole } = renderToolbar(props);
        const more = getByTestId('ruby-toolbar-more-menu');
        fireEvent.click(more);
        expect(queryByRole('menu')).toBeInTheDocument();
        expect(document.body).toHaveFocus();

        fireEvent.keyDown(document.activeElement, { key: 'Escape' });
        expect(queryByRole('menu')).toBeNull();
        expect(more).toHaveFocus();
    });

    test('should put the focus back on ⋯ when an item has it', () => {
        const { getByTestId, queryByRole } = renderToolbar(props);
        const more = getByTestId('ruby-toolbar-more-menu');
        fireEvent.click(more);
        const item = getByTestId('ruby-toolbar-menu-preview');
        item.focus();
        expect(item).toHaveFocus();

        fireEvent.keyDown(item, { key: 'Escape' });
        expect(queryByRole('menu')).toBeNull();
        expect(more).toHaveFocus();
    });

    test('should close only the menu with one Escape', () => {
        const { getByTestId } = renderToolbar(props);
        const more = getByTestId('ruby-toolbar-more-menu');
        fireEvent.click(more);
        fireEvent.keyDown(more, { key: 'Escape' });
        expect(onDocumentKeyDown).not.toHaveBeenCalled();

        // The menu is closed: Escape is left to the others
        fireEvent.keyDown(more, { key: 'Escape' });
        expect(onDocumentKeyDown).toHaveBeenCalledTimes(1);
    });

    test('should close when the focus goes elsewhere, and leave Escape there alone', () => {
        const { getByTestId, queryByRole } = renderToolbar(props);
        fireEvent.click(getByTestId('ruby-toolbar-more-menu'));
        const editor = getByTestId('editor');
        act(() => editor.focus());
        expect(queryByRole('menu')).toBeNull();

        fireEvent.keyDown(editor, { key: 'Escape' });
        expect(onDocumentKeyDown).toHaveBeenCalledTimes(1);
        expect(editor).toHaveFocus();
    });

    // On an iPad the editor keeps the focus when ⋯ is pressed. Taking it when the menu opens would bring the
    // read mode of the Japanese tab back
    test('should not take the focus from the editor when the menu opens', () => {
        const { getByTestId, queryByRole } = renderToolbar(props);
        const editor = getByTestId('editor');
        editor.focus();
        fireEvent.click(getByTestId('ruby-toolbar-more-menu'));
        expect(queryByRole('menu')).toBeInTheDocument();
        expect(editor).toHaveFocus();

        fireEvent.keyDown(editor, { key: 'Escape' });
        expect(queryByRole('menu')).toBeNull();
        expect(getByTestId('ruby-toolbar-more-menu')).toHaveFocus();
        expect(onDocumentKeyDown).not.toHaveBeenCalled();
    });

    // The editor keeps the focus on an iPad, so Japanese can be typed there with the menu open: the Escape that
    // cancels the conversion is not for the menu (lib/ime-composing.js)
    test('should leave the Escape that cancels an IME conversion to the editor', () => {
        const { getByTestId, queryByRole } = renderToolbar(props);
        const editor = getByTestId('editor');
        editor.focus();
        fireEvent.click(getByTestId('ruby-toolbar-more-menu'));

        fireEvent.keyDown(editor, { key: 'Escape', isComposing: true });
        expect(onDocumentKeyDown).toHaveBeenCalledTimes(1);
        expect(queryByRole('menu')).toBeInTheDocument();
        expect(editor).toHaveFocus();
    });
});
