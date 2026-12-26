/* eslint-env jest */
// Issue #4345: on an iPad held upright (768px), the toolbar of the Japanese tab was still wider than its column
// after the rules of the problem had left it (#3556): 「行番号と罫線」 was cut and ⋯ was hidden under the stage
// column. When the toolbar still does not fit, the switch of the line numbers and the rules goes to ⋯ too.
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import { createProblemFormView } from '../../../src/containers/ruby-tab/dncl-problem-form-view';
import ja from '../../../src/locales/ja';

const baseProps = () => ({
    locale: 'ja',
    onSelectTarget: jest.fn(),
    onDismissBubble: jest.fn(),
    onToggleFurigana: jest.fn(),
    editorRef: null,
    dnclMode: true,
    problemSettingsPatternId: 'example',
    onOpenProblemSettings: jest.fn(),
    onProblemSettingsPlaceChange: jest.fn(),
    onToggleReadMode: jest.fn(),
    readMode: false,
});

const renderToolbar = (props) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar {...props} />
        </IntlProvider>,
    );

// Issue #4472: an editor on a real textarea, so that the focus moves as in the browser and the blur of the
// editor brings the read mode back as Monaco's onDidBlurEditorText does
const textareaEditor = (textarea) => {
    const listen = (type) => (listener) => {
        textarea.addEventListener(type, listener);
        return { dispose: () => textarea.removeEventListener(type, listener) };
    };
    return {
        getValue: () => 'a = 1',
        hasTextFocus: () => document.activeElement === textarea,
        focus: () => textarea.focus(),
        onDidFocusEditorText: listen('focus'),
        onDidBlurEditorText: listen('blur'),
        onMouseDown: () => ({ dispose: () => {} }),
        onKeyDown: () => ({ dispose: () => {} }),
        onDidPaste: () => ({ dispose: () => {} }),
        getModel: () => ({ getLineCount: () => 1, getLineContent: () => 'a = 1' }),
        createDecorationsCollection: () => ({ set: () => {}, clear: () => {} }),
    };
};

// The toolbar with the editor and the read mode of the Japanese tab, as ruby-tab wires them
const ToolbarWithEditor = (props) => {
    const textareaRef = React.useRef(null);
    const viewRef = React.useRef(null);
    const [readMode, setReadMode] = React.useState(false);
    React.useEffect(() => {
        const view = createProblemFormView(
            textareaEditor(textareaRef.current),
            { Range: class {} },
            () => true,
            setReadMode,
        );
        view.sync();
        viewRef.current = view;
        return () => view.dispose();
    }, []);
    const handleToggle = React.useCallback(() => viewRef.current.toggle(), []);
    return (
        <div>
            <textarea data-testid="editor" ref={textareaRef} />
            <RubyToolbar {...props} readMode={readMode} onToggleReadMode={handleToggle} />
        </div>
    );
};

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('ruby-toolbar: the switch of the line numbers and the rules when the toolbar of the Japanese tab does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    let clientWidth;
    let observers;

    // The widths of a 768px iPad held upright: the parts that always stay take 450px, the rules of the problem
    // 140px and the switch of the line numbers and the rules 110px, in a column of 508px
    const contentWidth = (toolbar) =>
        450 +
        (toolbar.querySelector('[data-testid="ruby-tab-problem-settings"]') ? 140 : 0) +
        (toolbar.querySelector('[data-testid="ruby-toolbar-rules"]') ? 110 : 0) +
        (toolbar.querySelector('[data-testid="ruby-toolbar-step-line"]') ? 90 : 0);

    beforeEach(() => {
        clientWidth = 508;
        observers = [];
        global.ResizeObserver = class {
            constructor(callback) {
                this.callback = callback;
                observers.push(this);
            }
            observe() {}
            disconnect() {}
        };
        jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? Math.max(contentWidth(this), clientWidth) : 0;
        });
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? clientWidth : 0;
        });
    });

    afterEach(() => {
        global.ResizeObserver = OriginalResizeObserver;
        jest.restoreAllMocks();
    });

    test('the switch goes to the menu when the toolbar still does not fit without the rules of the problem', () => {
        const props = baseProps();
        const { container } = renderToolbar(props);
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-more-menu')).toBeInTheDocument();

        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-problem-settings')).toBeInTheDocument();
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        expect(item).toHaveTextContent('行番号と罫線');
        // ON / OFF can be seen as in the toolbar
        expect(item).toHaveAttribute('role', 'switch');
        expect(item).toHaveAttribute('aria-checked', 'false');

        fireEvent.click(item);
        expect(props.onToggleReadMode).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });

    // Issue #4445: the item of the menu can be reached with Tab and toggled with Enter / Space, as the switch
    // of the toolbar (a button) can. The focus goes back to ⋯ so that it is not lost when the menu closes
    test.each([['Enter'], [' ']])('the item of the menu can be reached and toggled with the key %p', (key) => {
        const props = baseProps();
        const { container } = renderToolbar(props);
        const more = byTestId(container, 'ruby-toolbar-more-menu');
        fireEvent.click(more);
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        expect(item).toHaveAttribute('tabindex', '0');

        item.focus();
        expect(document.activeElement).toBe(item);
        fireEvent.keyDown(item, { key });
        // Space toggles at keyup, as a button does
        if (key === ' ') {
            expect(props.onToggleReadMode).not.toHaveBeenCalled();
            fireEvent.keyUp(item, { key });
        }
        expect(props.onToggleReadMode).toHaveBeenCalledTimes(1);
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
        expect(document.activeElement).toBe(more);
    });

    // Issue #4472: turning the read mode off from the menu with the keyboard gives the editor the focus and
    // keeps the write mode (the focus went back to ⋯, the editor lost it and the read mode came back).
    // Turning it on still puts the focus back on ⋯ (the test with the key above)
    test.each([['Enter'], [' ']])('the key %p on the item of the menu turns the read mode off', (key) => {
        const { container } = render(
            <IntlProvider locale="ja" messages={ja}>
                <ToolbarWithEditor {...baseProps()} />
            </IntlProvider>,
        );
        const more = byTestId(container, 'ruby-toolbar-more-menu');
        const editor = byTestId(container, 'editor');
        const readModeOfMenu = () => {
            fireEvent.click(more);
            const checked = byTestId(container, 'ruby-toolbar-menu-rules').getAttribute('aria-checked');
            fireEvent.click(more);
            return checked;
        };
        // Tab from the editor to the menu: the editor has no focus, the read mode
        expect(readModeOfMenu()).toBe('true');

        fireEvent.click(more);
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        item.focus();
        fireEvent.keyDown(item, { key });
        if (key === ' ') fireEvent.keyUp(item, { key });

        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
        expect(document.activeElement).toBe(editor);
        // The write mode stays, so that the typing can go on
        expect(readModeOfMenu()).toBe('false');
        expect(document.activeElement).toBe(editor);
    });

    // Issue #4472: the other items of the menu of the Japanese tab are reached with Tab and pressed with
    // Enter / Space as well
    test.each([
        ['ruby-toolbar-menu-problem-settings', 'onOpenProblemSettings', 'Enter'],
        ['ruby-toolbar-menu-copy-problem-form', 'onCopyProblemForm', ' '],
        ['ruby-toolbar-menu-preview', 'onPreviewRubyScript', 'Enter'],
        ['ruby-toolbar-menu-download-japanese', 'onDownloadJapanese', ' '],
        ['ruby-toolbar-menu-auto-correct-settings', 'onOpenAutoCorrectSettings', 'Enter'],
    ])('the item %p of the menu can be reached and pressed with the keys', (testId, handler, key) => {
        const props = {
            ...baseProps(),
            onCopyProblemForm: jest.fn(),
            onPreviewRubyScript: jest.fn(),
            onDownloadJapanese: jest.fn(),
            onOpenAutoCorrectSettings: jest.fn(),
        };
        const { container } = renderToolbar(props);
        const more = byTestId(container, 'ruby-toolbar-more-menu');
        fireEvent.click(more);
        const item = byTestId(container, testId);
        expect(item).toHaveAttribute('tabindex', '0');
        expect(item).toHaveAttribute('role', 'menuitem');

        item.focus();
        fireEvent.keyDown(item, { key });
        if (key === ' ') {
            expect(props[handler]).not.toHaveBeenCalled();
            fireEvent.keyUp(item, { key });
        }
        expect(props[handler]).toHaveBeenCalledTimes(1);
        expect(byTestId(container, testId)).toBeNull();
    });

    test('other keys on the item of the menu do nothing', () => {
        const props = baseProps();
        const { container } = renderToolbar(props);
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        const item = byTestId(container, 'ruby-toolbar-menu-rules');
        fireEvent.keyDown(item, { key: 'a' });
        fireEvent.keyUp(item, { key: 'a' });
        fireEvent.keyUp(item, { key: 'Enter' });
        expect(props.onToggleReadMode).not.toHaveBeenCalled();
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeInTheDocument();
    });

    test('the item of the menu shows ON in the read mode', () => {
        const { container } = renderToolbar({ ...baseProps(), readMode: true });
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toHaveAttribute('aria-checked', 'true');
    });

    test('only the rules of the problem leave when the toolbar fits without them', () => {
        clientWidth = 575;
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });

    test('nothing leaves and the menu has no switch when the toolbar fits', () => {
        clientWidth = 960;
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });

    test('the switch comes back first, then the rules of the problem, when the toolbar is wider again', () => {
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeNull();

        clientWidth = 600;
        act(() => observers.forEach((o) => o.callback([])));
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();

        clientWidth = 700;
        act(() => observers.forEach((o) => o.callback([])));
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();
    });

    // 「1 行進める」 comes and goes with the switch of the run counts and the trace. The toolbar keeps its width
    // then, so the ResizeObserver does not call: the toolbar measures again by itself
    test('the toolbar is measured again when the button to run one line comes and goes', () => {
        clientWidth = 760;
        const props = baseProps();
        const { container, rerender } = renderToolbar(props);
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();

        const rerenderToolbar = (onStepLine) =>
            rerender(
                <IntlProvider locale="ja" messages={ja}>
                    <RubyToolbar {...props} onStepLine={onStepLine} />
                </IntlProvider>,
            );
        rerenderToolbar(jest.fn());
        expect(byTestId(container, 'ruby-toolbar-step-line')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-rules')).toBeInTheDocument();

        rerenderToolbar(null);
        expect(byTestId(container, 'ruby-tab-problem-settings')).toBeInTheDocument();
    });

    test('the switch of the Ruby tab is never in the menu', () => {
        const { container } = renderToolbar({ ...baseProps(), dnclMode: false });
        fireEvent.click(byTestId(container, 'ruby-toolbar-more-menu'));
        expect(byTestId(container, 'ruby-toolbar-menu-rules')).toBeNull();
    });
});
