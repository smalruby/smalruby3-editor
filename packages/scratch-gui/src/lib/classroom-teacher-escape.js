/**
 * Escape in the teacher's class management (#3484).
 *
 * Escape closes only the innermost part open over the screen (a menu, a
 * confirmation, a small dialog: classroom-escape-layers.js). With nothing open
 * it does nothing: class management is left only with「← エディタに戻る」or
 * ［作品を開く］. Hiding (#3220) still remembers where the focus was, and the
 * teacher menu's「クラス管理に戻る」shows the hidden screen again and puts the
 * focus back there (the screen itself when that element is gone).
 */
import isImeComposing from './ime-composing.js';

/**
 * A dialog that must not close now (a request in flight) is marked with
 * aria-busy (ClassroomConfirmDialog). Escape then does nothing.
 */
const BUSY_DIALOG_SELECTOR = '[role="dialog"][aria-busy="true"]';

/**
 * Whether the key was pressed in another modal shown over class management
 * (the editor's notice for teachers, #3494). react-modal keeps the focus in the
 * modal on top, and each modal has its own portal.
 * @param {KeyboardEvent} event - the keydown
 * @param {?Element} root - the class management screen
 * @returns {boolean} true when that modal should take the key
 */
const isInOtherModal = (event, root) => {
    const portal = event.target && event.target.closest && event.target.closest('.ReactModalPortal');
    return Boolean(root && portal && !portal.contains(root));
};

/**
 * What an Escape keydown does in the teacher's class management.
 * @param {KeyboardEvent} event - the keydown
 * @param {?Element} root - the class management screen
 * @param {?{top: Function}} layers - what is open over it (classroom-escape-layers.js)
 * @returns {string} 'ignore' (not Escape, or pressed in another modal), 'compose' (ends an IME conversion only),
 *   'blocked' (a dialog that cannot close now), 'close' (closes the innermost
 *   open part), or 'none' (nothing is open: class management stays)
 */
const escapeAction = (event, root, layers) => {
    if (!event || event.key !== 'Escape') return 'ignore';
    if (isInOtherModal(event, root)) return 'ignore';
    if (isImeComposing(event)) return 'compose';
    if (root && root.querySelector(BUSY_DIALOG_SELECTOR)) return 'blocked';
    return layers && layers.top() ? 'close' : 'none';
};

/**
 * Popups kept open by state outside the screen, so they are closed when it is
 * hidden (#3231): the focus in one of them goes back to the button that opens it.
 * Keyed by the popup's data-testid, the value is its button's data-testid.
 */
const POPUP_OPENERS = {
    'classroom-notifications-panel': 'classroom-notifications-button',
};

/**
 * The elements under root with this data-testid, in document order.
 * @param {Element} root - where to look
 * @param {string} testId - the data-testid
 * @returns {Array<Element>} the elements
 */
const withTestId = (root, testId) =>
    Array.from(root.querySelectorAll('[data-testid]')).filter((el) => el.getAttribute('data-testid') === testId);

/**
 * Remember where the focus is in class management, to put it back after「クラス管理に戻る」.
 * The screen is unmounted while hidden, so the element is found again by its
 * data-testid (the nearest one) and its order among the elements with that id.
 * The focus in a popup that closes with hiding (POPUP_OPENERS) is remembered as
 * the button that opens it.
 * @param {?Element} root - the class management screen
 * @param {?Element} active - document.activeElement
 * @returns {?{testId: string, index: number}} where the focus was, or null
 */
const describeFocus = (root, active) => {
    if (!root || !active || !root.contains(active)) return null;
    if (!active.closest) return null;
    const popup = Object.keys(POPUP_OPENERS).find((id) => {
        const el = active.closest(`[data-testid="${id}"]`);
        return el && root.contains(el);
    });
    const holder = popup ? withTestId(root, POPUP_OPENERS[popup])[0] || null : active.closest('[data-testid]');
    if (!holder || !root.contains(holder)) return null;
    const testId = holder.getAttribute('data-testid');
    const same = withTestId(root, testId);
    return { testId, index: Math.max(0, same.indexOf(holder)) };
};

/**
 * Find the element to focus again in the shown class management.
 * @param {?Element} root - the class management screen
 * @param {?{testId: string, index: number}} memory - from describeFocus
 * @returns {?HTMLElement} the element, or null when it is gone (or cannot take the focus)
 */
const findFocusTarget = (root, memory) => {
    if (!root || !memory || !memory.testId) return null;
    const same = withTestId(root, memory.testId);
    const holder = same[memory.index] || null;
    if (!holder || holder.disabled || typeof holder.focus !== 'function') return null;
    return holder;
};

/**
 * The header's「← エディタに戻る」button: pressing it hides class management.
 */
const HIDE_BUTTON_SELECTOR = '[data-testid="classroom-teacher-back-to-editor"]';

/**
 * Whether the element is (in) the button that hides class management (#3281).
 * @param {?Element} el - an element
 * @returns {boolean} true for「← エディタに戻る」
 */
const isHideButton = (el) => !!(el && el.closest && el.closest(HIDE_BUTTON_SELECTOR));

/**
 * The element whose place is remembered when class management is hidden (#3281).
 *
 * The place is where the teacher was working. Pressing
 * 「← エディタに戻る」moves the focus to that button first, so the place to come
 * back to is the element focused before it (kept by a focusin listener). It is
 * null when that element is gone (a dialog that closed) or not in the screen.
 * @param {?Element} root - the class management screen
 * @param {?Element} active - document.activeElement
 * @param {?Element} lastFocused - the last element focused in the screen other than the button
 * @returns {?Element} the element to pass to describeFocus
 */
const focusToRemember = (root, active, lastFocused) => {
    if (!isHideButton(active)) return active;
    if (!root || !lastFocused || isHideButton(lastFocused)) return null;
    if (!lastFocused.isConnected || !root.contains(lastFocused)) return null;
    return lastFocused;
};

/**
 * Remember where the focus is when class management is hidden (#3220, #3281).
 *
 * The last focused element is kept with where it was when it took the focus
 * (`lastFocused.memory`, from describeFocus). Pressing「← エディタに戻る」can
 * remove that element first (a ⋮ menu closes on the mousedown): its place is
 * then the one kept, so showing class management again puts the focus on the
 * screen (main) when nothing is found there, the same as after Escape.
 * @param {?Element} root - the class management screen
 * @param {?Element} active - document.activeElement
 * @param {?{element: Element, memory: ?{testId: string, index: number}}} lastFocused - the
 *   last element focused in the screen other than the button, and where it was
 * @returns {?{testId: string, index: number}} where the focus was, or null
 */
const rememberFocus = (root, active, lastFocused) => {
    if (!isHideButton(active)) return describeFocus(root, active);
    if (!lastFocused) return null;
    const focused = focusToRemember(root, active, lastFocused.element);
    return focused ? describeFocus(root, focused) : lastFocused.memory || null;
};

/**
 * Leave the focused field in class management before it is hidden.
 *
 * Hiding unmounts the screen without a blur, so a field that saves on blur (the
 * assignment name, a topic name being renamed) would drop what was typed.
 * Leaving it first saves it, the same as clicking「← エディタに戻る」(the click
 * blurs the field). Call after describeFocus, which needs the focus still there.
 * @param {?Element} root - the class management screen
 * @param {?Element} active - document.activeElement
 */
const leaveFocus = (root, active) => {
    if (!root || !active || !root.contains(active) || typeof active.blur !== 'function') return;
    active.blur();
};

export {
    BUSY_DIALOG_SELECTOR,
    escapeAction,
    describeFocus,
    findFocusTarget,
    focusToRemember,
    isHideButton,
    leaveFocus,
    rememberFocus,
};
