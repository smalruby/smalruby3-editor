import { useCallback, useEffect, useRef } from 'react';
import useEscapeLayer from './use-escape-layer.js';

/**
 * Marks a confirmation shown in the page instead of a dialog (the grading screen's leave
 * question, in the footer), so that a press on it is told from a press outside a menu.
 * Spread it on the element around the question. Mount a new element for each question.
 */
const pageConfirmProps = { 'data-page-confirm': 'true' };

// A confirmation: a dialog, or a question in the page.
const CONFIRM_SELECTOR = '[aria-modal="true"], [data-page-confirm]';

/**
 * The confirmation a press is on: the one it is in, or the one right inside what was
 * pressed (a dialog's backdrop, the gap between the buttons of a question in the page).
 * @param {Element} target - what was pressed
 * @returns {?Element} the confirmation, or null
 */
const pressedConfirm = (target) => {
    if (!target.closest) return null;
    const inside = Array.from(target.children).find((child) => child.matches(CONFIRM_SELECTOR));
    return inside || target.closest(CONFIRM_SELECTOR);
};

/**
 * Closes an open dropdown menu of the class management modal on a press
 * outside it: a mouse or touch press, or a button pressed with the keyboard
 * (which has no mousedown), so two dropdowns are never open over each other.
 * A press on a confirmation opened after the menu (a dialog over it, or a question in the
 * page with `pageConfirmProps`) does not close it: the confirmation gives the focus back to
 * the item that opened it.
 * In the teacher's class management, Escape closes it too and puts the focus
 * back on its toggle (the button with aria-haspopup in the wrapper, or
 * `options.opener`; #3484). The key itself is taken by use-escape-to-close.js.
 * @param {boolean} open - whether the menu is open
 * @param {Function} setOpen - state setter of `open`
 * @param {object} wrapperRef - ref of the element holding the toggle and the list
 * @param {object} [options] - options
 * @param {object} [options.opener] - ref of the toggle, when it has no aria-haspopup
 */
const useDismissMenu = (open, setOpen, wrapperRef, { opener } = {}) => {
    // The dialogs and questions already there when the menu opened (class management itself is one).
    const confirmsBeforeRef = useRef([]);
    useEffect(() => {
        confirmsBeforeRef.current = open ? Array.from(document.querySelectorAll(CONFIRM_SELECTOR)) : [];
    }, [open]);
    useEffect(() => {
        if (!open) return () => {};
        const handleDown = (e) => {
            if (!wrapperRef.current || wrapperRef.current.contains(e.target)) return;
            const confirm = pressedConfirm(e.target);
            if (confirm && !confirmsBeforeRef.current.includes(confirm)) return;
            setOpen(false);
        };
        // detail is 0 for a press with the keyboard, which is on the focused element (a click
        // made by a script, such as saving a file, is not). A click with the mouse is left to
        // mousedown: after a drag out of the list, it lands on an element around both.
        const handleClick = (e) => {
            if (e.detail === 0 && e.target === document.activeElement) handleDown(e);
        };
        document.addEventListener('mousedown', handleDown);
        // On capture: an item that removes itself when pressed is still in the wrapper.
        document.addEventListener('click', handleClick, true);
        return () => {
            document.removeEventListener('mousedown', handleDown);
            document.removeEventListener('click', handleClick, true);
        };
    }, [open, setOpen, wrapperRef]);
    const close = useCallback(() => setOpen(false), [setOpen]);
    const toggle = useCallback(
        () => (wrapperRef.current ? wrapperRef.current.querySelector('[aria-haspopup]') : null),
        [wrapperRef],
    );
    useEscapeLayer(open, close, { opener: opener || toggle });
};

export { pageConfirmProps };
export default useDismissMenu;
