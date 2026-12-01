import {
    registerCustomPasteAction,
    setupPasteDuplicateHider,
    setupPasteTransform,
    shareThemeColorsWithContextMenu,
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

// Issue #2608: with fixedOverflowWidgets, Monaco puts the context menu in a Shadow DOM in the
// container of the editor, out of `.monaco-editor` where the theme sets its color variables, so the
// menu had no background. CSS variables go into a Shadow DOM from its host.
describe('shareThemeColorsWithContextMenu (Issue #2608)', () => {
    test('the container of the editor takes the color variables of the theme', () => {
        const container = document.createElement('div');
        shareThemeColorsWithContextMenu({ getContainerDomNode: () => container });
        expect(container.classList.contains('monaco-component')).toBe(true);
    });

    test('does nothing without a container', () => {
        expect(() => shareThemeColorsWithContextMenu({ getContainerDomNode: () => null })).not.toThrow();
    });
});

describe('setupPasteDuplicateHider', () => {
    const addPasteItems = (root) => {
        const list = document.createElement('ul');
        list.innerHTML =
            '<li class="action-item"><a class="action-label" aria-label="貼り付け"></a></li>' +
            '<li class="action-item"><a class="action-label" aria-label="貼り付け"></a></li>';
        root.appendChild(list);
        return Array.from(list.querySelectorAll('.action-item'));
    };
    const disconnect = ({ pasteMutationObserver, bodyMutationObserver }) => {
        if (pasteMutationObserver) pasteMutationObserver.disconnect();
        if (bodyMutationObserver) bodyMutationObserver.disconnect();
    };

    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('hides the first of the two Paste items of the menu in the Shadow DOM made after the editor', async () => {
        const observers = setupPasteDuplicateHider();
        const host = document.createElement('div');
        host.className = 'shadow-root-host';
        const shadowRoot = host.attachShadow({ mode: 'open' });
        document.body.appendChild(host);
        await Promise.resolve();
        const items = addPasteItems(shadowRoot);
        await Promise.resolve();
        expect(items[0].style.display).toBe('none');
        expect(items[1].style.display).toBe('');
        disconnect(observers);
    });
});
