/* eslint-env jest */
import {
    describeFocus,
    escapeAction,
    findFocusTarget,
    focusToRemember,
    isHideButton,
    leaveFocus,
    rememberFocus,
} from '../../../src/lib/classroom-teacher-escape.js';

const makeRoot = (html) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
};

afterEach(() => {
    document.body.innerHTML = '';
});

const someOpen = { top: () => ({ order: 1, close: () => {} }) };
const noneOpen = { top: () => null };

describe('escapeAction (#3484)', () => {
    test('Escape closes the innermost open part', () => {
        expect(escapeAction({ key: 'Escape', keyCode: 27 }, makeRoot('<button>x</button>'), someOpen)).toBe('close');
    });

    test('Escape with nothing open does nothing (class management is not hidden)', () => {
        expect(escapeAction({ key: 'Escape', keyCode: 27 }, makeRoot('<button>x</button>'), noneOpen)).toBe('none');
        expect(escapeAction({ key: 'Escape', keyCode: 27 }, null, null)).toBe('none');
    });

    test('other keys are ignored', () => {
        expect(escapeAction({ key: 'Enter', keyCode: 13 }, null)).toBe('ignore');
    });

    test('Escape during an IME conversion only ends the conversion', () => {
        expect(escapeAction({ key: 'Escape', keyCode: 229 }, null)).toBe('compose');
        expect(escapeAction({ key: 'Escape', keyCode: 27, isComposing: true }, null)).toBe('compose');
    });

    test('a dialog waiting for a request cannot be closed', () => {
        const root = makeRoot('<div role="dialog" aria-busy="true"></div>');
        expect(escapeAction({ key: 'Escape', keyCode: 27 }, root, someOpen)).toBe('blocked');
        root.firstChild.setAttribute('aria-busy', 'false');
        expect(escapeAction({ key: 'Escape', keyCode: 27 }, root, someOpen)).toBe('close');
    });

    // A modal of the editor over class management (the notice for teachers, #3494).
    test('Escape in another modal is left to that modal', () => {
        document.body.innerHTML =
            '<div class="ReactModalPortal"><div id="root"><button id="own">x</button></div></div>' +
            '<div class="ReactModalPortal"><button id="other">y</button></div>';
        const root = document.getElementById('root');
        const press = (id) => ({ key: 'Escape', keyCode: 27, target: document.getElementById(id) });
        expect(escapeAction(press('other'), root, someOpen)).toBe('ignore');
        expect(escapeAction(press('other'), root, noneOpen)).toBe('ignore');
        expect(escapeAction(press('own'), root, someOpen)).toBe('close');
        expect(escapeAction({ key: 'Escape', keyCode: 27, target: document.body }, root, someOpen)).toBe('close');
    });
});

describe('describeFocus / findFocusTarget (#3220)', () => {
    test('finds the same element again by its data-testid and order', () => {
        const html =
            '<button data-testid="row">a</button><button data-testid="row">b</button>' +
            '<div data-testid="card"><span>c</span></div>';
        const root = makeRoot(html);
        const memory = describeFocus(root, root.querySelectorAll('button')[1]);
        expect(memory).toEqual({ testId: 'row', index: 1 });

        // The screen is drawn again while hidden: a new element with the same id.
        const again = makeRoot(html);
        expect(findFocusTarget(again, memory)).toBe(again.querySelectorAll('button')[1]);
    });

    test('uses the nearest element with a data-testid', () => {
        const root = makeRoot('<div data-testid="card"><input /></div>');
        expect(describeFocus(root, root.querySelector('input'))).toEqual({ testId: 'card', index: 0 });
    });

    test('nothing when the focus is outside or the element is gone', () => {
        const root = makeRoot('<button data-testid="row">a</button>');
        const outside = makeRoot('<button data-testid="other">b</button>');
        expect(describeFocus(root, outside.firstChild)).toBeNull();
        expect(describeFocus(root, null)).toBeNull();
        expect(findFocusTarget(root, { testId: 'dialog-input', index: 0 })).toBeNull();
        expect(findFocusTarget(root, { testId: 'row', index: 3 })).toBeNull();
        expect(findFocusTarget(root, null)).toBeNull();
    });

    test('the focus in the notification panel goes back to the bell, as the panel closes (#3231)', () => {
        const html =
            '<button data-testid="classroom-notifications-button">bell</button>' +
            '<div data-testid="classroom-notifications-panel">' +
            '<button data-testid="classroom-notifications-menu-button">menu</button>' +
            '<ul><li><button data-testid="classroom-notification-item-n1">n1</button></li></ul>' +
            '</div>';
        const root = makeRoot(html);
        const bell = { testId: 'classroom-notifications-button', index: 0 };
        expect(describeFocus(root, root.querySelector('[data-testid="classroom-notification-item-n1"]'))).toEqual(
            bell,
        );
        expect(
            describeFocus(root, root.querySelector('[data-testid="classroom-notifications-menu-button"]')),
        ).toEqual(bell);

        // Shown again with the panel closed: the bell is there.
        const again = makeRoot('<button data-testid="classroom-notifications-button">bell</button>');
        const item = root.querySelector('[data-testid="classroom-notification-item-n1"]');
        expect(findFocusTarget(again, describeFocus(root, item))).toBe(again.firstChild);
    });

    test('a disabled element is not focused again', () => {
        const root = makeRoot('<button data-testid="save" disabled>a</button>');
        expect(findFocusTarget(root, { testId: 'save', index: 0 })).toBeNull();
    });
});

describe('leaveFocus (#3220)', () => {
    test('leaves the focused field in class management, so a field that saves on blur saves', () => {
        const root = makeRoot('<input data-testid="name">');
        const input = root.querySelector('input');
        const onBlur = jest.fn();
        input.addEventListener('blur', onBlur);
        input.focus();
        leaveFocus(root, document.activeElement);
        expect(onBlur).toHaveBeenCalledTimes(1);
        expect(document.activeElement).not.toBe(input);
    });

    test('does not touch the focus outside class management', () => {
        const root = makeRoot('<button>x</button>');
        const outside = document.createElement('input');
        document.body.appendChild(outside);
        const onBlur = jest.fn();
        outside.addEventListener('blur', onBlur);
        outside.focus();
        leaveFocus(root, document.activeElement);
        expect(onBlur).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(outside);
        leaveFocus(null, outside);
        expect(onBlur).not.toHaveBeenCalled();
    });
});

describe('focusToRemember (#3281)', () => {
    const html =
        '<header><button data-testid="classroom-teacher-back-to-editor"><span>back</span></button></header>' +
        '<button data-testid="row-toggle">a</button><button data-testid="row-toggle">b</button>';

    test('the「← エディタに戻る」button is the hiding button, not a place to come back to', () => {
        const root = makeRoot(html);
        expect(isHideButton(root.querySelector('[data-testid="classroom-teacher-back-to-editor"]'))).toBe(true);
        expect(isHideButton(root.querySelector('span'))).toBe(true);
        expect(isHideButton(root.querySelectorAll('[data-testid="row-toggle"]')[1])).toBe(false);
        expect(isHideButton(null)).toBe(false);
    });

    test('hiding with「← エディタに戻る」remembers where the focus was before the button', () => {
        const root = makeRoot(html);
        const back = root.querySelector('[data-testid="classroom-teacher-back-to-editor"]');
        const toggle = root.querySelectorAll('[data-testid="row-toggle"]')[1];
        expect(focusToRemember(root, back, toggle)).toBe(toggle);
        expect(describeFocus(root, focusToRemember(root, back, toggle))).toEqual({ testId: 'row-toggle', index: 1 });
    });

    test('Escape (the focus is not on the button) keeps the focused element', () => {
        const root = makeRoot(html);
        const toggles = root.querySelectorAll('[data-testid="row-toggle"]');
        expect(focusToRemember(root, toggles[0], toggles[1])).toBe(toggles[0]);
        expect(focusToRemember(root, document.body, toggles[1])).toBe(document.body);
    });

    test('nothing to come back to when the earlier element is gone or outside', () => {
        const root = makeRoot(html);
        const back = root.querySelector('[data-testid="classroom-teacher-back-to-editor"]');
        const gone = document.createElement('button');
        const outside = makeRoot('<button data-testid="other">x</button>').firstChild;
        expect(focusToRemember(root, back, null)).toBeNull();
        expect(focusToRemember(root, back, gone)).toBeNull();
        expect(focusToRemember(root, back, outside)).toBeNull();
        expect(focusToRemember(root, back, back)).toBeNull();
    });
});

describe('rememberFocus (#3281)', () => {
    const html =
        '<header><button data-testid="classroom-teacher-back-to-editor">back</button></header>' +
        '<div data-testid="board-menu"><button data-testid="board-menu-item">x</button></div>' +
        '<button data-testid="row-toggle">a</button><button data-testid="row-toggle">b</button>';

    test('Escape remembers the focused element', () => {
        const root = makeRoot(html);
        const toggle = root.querySelectorAll('[data-testid="row-toggle"]')[1];
        expect(rememberFocus(root, toggle, null)).toEqual({ testId: 'row-toggle', index: 1 });
    });

    test('the button remembers the element focused before it, where it is now', () => {
        const root = makeRoot(html);
        const back = root.querySelector('[data-testid="classroom-teacher-back-to-editor"]');
        const toggle = root.querySelectorAll('[data-testid="row-toggle"]')[1];
        const last = { element: toggle, memory: { testId: 'stale', index: 0 } };
        expect(rememberFocus(root, back, last)).toEqual({ testId: 'row-toggle', index: 1 });
    });

    test('the button remembers where a removed element was (a menu closed on mousedown)', () => {
        const root = makeRoot(html);
        const back = root.querySelector('[data-testid="classroom-teacher-back-to-editor"]');
        const item = root.querySelector('[data-testid="board-menu-item"]');
        const last = { element: item, memory: describeFocus(root, item) };
        item.remove();
        expect(rememberFocus(root, back, last)).toEqual({ testId: 'board-menu-item', index: 0 });
        expect(findFocusTarget(root, rememberFocus(root, back, last))).toBeNull();
    });

    test('nothing is remembered when nothing was focused before the button', () => {
        const root = makeRoot(html);
        const back = root.querySelector('[data-testid="classroom-teacher-back-to-editor"]');
        expect(rememberFocus(root, back, null)).toBeNull();
        expect(rememberFocus(root, back, { element: document.createElement('button'), memory: null })).toBeNull();
    });
});
