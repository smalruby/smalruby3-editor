/* eslint-env jest */
// ツールバーの「⋯」のメニューを、キーボードで閉じる（Issue #4522）: Escape で閉じてフォーカスを「⋯」へ戻し、
// フォーカスがメニューと「⋯」の外へ出たら閉じる。マウスでの開け閉めは変えない。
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

const renderToolbar = (overrides = {}) => {
    const props = {
        locale: 'ja',
        onSelectTarget: jest.fn(),
        onDismissBubble: jest.fn(),
        onToggleReadMode: jest.fn(),
        onDownload: jest.fn(),
        onDownloadJapanese: jest.fn(),
        onPreviewRubyScript: jest.fn(),
        onInsertClass: jest.fn(),
        editorRef: null,
        ...overrides,
    };
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar {...props} />
        </IntlProvider>,
    );
    return { ...utils, props, outside };
};

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);
const moreButton = (container) => byTestId(container, 'ruby-toolbar-more-menu');
const menu = (container) => container.querySelector('[role="menu"]');
const menuItems = (container) => Array.from(container.querySelectorAll('[role="menu"] [tabindex="0"]'));
const openMenu = (container) => {
    moreButton(container).focus();
    fireEvent.click(moreButton(container));
};

afterEach(() => {
    document.body.innerHTML = '';
});

describe.each([
    ['the Ruby tab', {}],
    ['the Japanese tab', { dnclMode: true }],
])('ruby-toolbar: the ⋯ menu in %s', (_name, tabProps) => {
    test('closes on Escape on an item and puts the focus back on ⋯', () => {
        const { container } = renderToolbar(tabProps);
        openMenu(container);
        const item = menuItems(container)[0];
        item.focus();
        fireEvent.keyDown(item, { key: 'Escape' });
        expect(menu(container)).toBeNull();
        expect(document.activeElement).toBe(moreButton(container));
    });

    test('closes on Escape on ⋯', () => {
        const { container } = renderToolbar(tabProps);
        openMenu(container);
        fireEvent.keyDown(moreButton(container), { key: 'Escape' });
        expect(menu(container)).toBeNull();
        expect(document.activeElement).toBe(moreButton(container));
    });

    test('closes when the focus leaves the last item by Tab', () => {
        const { container, outside } = renderToolbar(tabProps);
        openMenu(container);
        const items = menuItems(container);
        const last = items[items.length - 1];
        last.focus();
        fireEvent.blur(last, { relatedTarget: outside });
        expect(menu(container)).toBeNull();
    });

    test('stays open while the focus moves between ⋯ and the items', () => {
        const { container } = renderToolbar(tabProps);
        openMenu(container);
        const items = menuItems(container);
        fireEvent.blur(moreButton(container), { relatedTarget: items[0] });
        fireEvent.blur(items[0], { relatedTarget: items[1] });
        fireEvent.blur(items[1], { relatedTarget: moreButton(container) });
        expect(menu(container)).not.toBeNull();
    });

    test('stays open when the focus goes nowhere (another window)', () => {
        const { container } = renderToolbar(tabProps);
        openMenu(container);
        fireEvent.blur(moreButton(container), { relatedTarget: null });
        expect(menu(container)).not.toBeNull();
    });

    test('opens and closes by clicks on ⋯ and outside as before', () => {
        const { container, outside } = renderToolbar(tabProps);
        fireEvent.click(moreButton(container));
        expect(menu(container)).not.toBeNull();
        fireEvent.click(moreButton(container));
        expect(menu(container)).toBeNull();
        fireEvent.click(moreButton(container));
        fireEvent.mouseDown(outside);
        expect(menu(container)).toBeNull();
    });

    test('Escape does nothing while the menu is closed', () => {
        const { container } = renderToolbar(tabProps);
        fireEvent.keyDown(moreButton(container), { key: 'Escape' });
        expect(menu(container)).toBeNull();
    });
});
