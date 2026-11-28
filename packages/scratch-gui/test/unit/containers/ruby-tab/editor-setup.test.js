import {
    OVERFLOW_WIDGET_OPTIONS,
    registerCustomPasteAction,
    setupPasteDuplicateHider,
    setupPasteTransform,
} from '../../../../src/containers/ruby-tab/editor-setup';

const makeEditor = ({ readOnly = false, textFocus = true } = {}) => {
    const domNode = document.createElement('div');
    return {
        domNode,
        getDomNode: () => domNode,
        hasTextFocus: () => textFocus,
        getRawOptions: () => ({ readOnly }),
        trigger: jest.fn(),
        addAction: jest.fn(),
    };
};

const firePaste = (target, text) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    event.clipboardData = { getData: () => text };
    target.dispatchEvent(event);
    return event;
};

describe('setupPasteTransform (Issue #1192)', () => {
    test('inserts the transformed text through the paste command', () => {
        const editor = makeEditor();
        setupPasteTransform(editor, (text) => text.toUpperCase());
        const event = firePaste(editor.domNode, 'abc');
        expect(event.defaultPrevented).toBe(true);
        expect(editor.trigger).toHaveBeenCalledWith('keyboard', 'paste', {
            text: 'ABC',
            pasteOnNewLine: false,
            multicursorText: null,
        });
    });

    test('lets Monaco paste when the text is unchanged', () => {
        const editor = makeEditor();
        setupPasteTransform(editor, (text) => text);
        const event = firePaste(editor.domNode, 'abc');
        expect(event.defaultPrevented).toBe(false);
        expect(editor.trigger).not.toHaveBeenCalled();
    });

    test('does nothing in a read-only editor', () => {
        const editor = makeEditor({ readOnly: true });
        setupPasteTransform(editor, (text) => text.toUpperCase());
        expect(firePaste(editor.domNode, 'abc').defaultPrevented).toBe(false);
    });

    test('leaves pastes into the find widget alone', () => {
        const editor = makeEditor({ textFocus: false });
        setupPasteTransform(editor, (text) => text.toUpperCase());
        expect(firePaste(editor.domNode, 'abc').defaultPrevented).toBe(false);
        expect(editor.trigger).not.toHaveBeenCalled();
    });

    test('the returned function removes the listener', () => {
        const editor = makeEditor();
        const remove = setupPasteTransform(editor, (text) => text.toUpperCase());
        remove();
        expect(firePaste(editor.domNode, 'abc').defaultPrevented).toBe(false);
    });
});

describe('registerCustomPasteAction', () => {
    test('pastes the transformed clipboard text', async () => {
        const editor = makeEditor();
        Object.defineProperty(navigator, 'clipboard', {
            value: { readText: () => Promise.resolve('abc') },
            configurable: true,
        });
        registerCustomPasteAction(editor, 'Paste', (text) => text.toUpperCase());
        const action = editor.addAction.mock.calls[0][0];
        await action.run(editor);
        expect(editor.trigger).toHaveBeenCalledWith('keyboard', 'paste', {
            text: 'ABC',
            pasteOnNewLine: false,
            multicursorText: null,
        });
    });
});

// Issue #2608: with fixedOverflowWidgets, Monaco puts a Shadow DOM menu at the end of the page, out
// of reach of its color variables (on .monaco-editor / .monaco-component), so the menu had no
// background. Without the Shadow DOM the menu is a .context-view.monaco-component in the page.
describe('the context menu of the editor (Issue #2608)', () => {
    test('the menu is not in a Shadow DOM so that it gets the colors of the theme', () => {
        expect(OVERFLOW_WIDGET_OPTIONS).toEqual({ fixedOverflowWidgets: true, useShadowDOM: false });
    });
});

describe('setupPasteDuplicateHider', () => {
    const makeMenu = () => {
        const view = document.createElement('div');
        view.className = 'context-view monaco-component';
        return view;
    };
    const addPasteItems = (view) => {
        view.innerHTML =
            '<ul><li class="action-item"><a class="action-label" aria-label="貼り付け"></a></li>' +
            '<li class="action-item"><a class="action-label" aria-label="貼り付け"></a></li></ul>';
        return Array.from(view.querySelectorAll('.action-item'));
    };
    const disconnect = ({ pasteMutationObserver, bodyMutationObserver }) => {
        if (pasteMutationObserver) pasteMutationObserver.disconnect();
        if (bodyMutationObserver) bodyMutationObserver.disconnect();
    };

    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('hides the first of the two Paste items of a menu in the page', async () => {
        const view = makeMenu();
        document.body.appendChild(view);
        const observers = setupPasteDuplicateHider();
        const items = addPasteItems(view);
        await Promise.resolve();
        expect(items[0].style.display).toBe('none');
        expect(items[1].style.display).toBe('');
        disconnect(observers);
    });

    test('finds the menu made after the editor', async () => {
        const observers = setupPasteDuplicateHider();
        const view = makeMenu();
        document.body.appendChild(view);
        await Promise.resolve();
        const items = addPasteItems(view);
        await Promise.resolve();
        expect(items[0].style.display).toBe('none');
        disconnect(observers);
    });
});
