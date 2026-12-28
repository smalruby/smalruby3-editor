import { useCallback, useEffect, useRef } from 'react';
import useEscapeLayer from './use-escape-layer.js';

const DIALOG_SELECTOR = '[aria-modal="true"]';

/**
 * The dialog a press is on: the one it is in, or the one whose backdrop was pressed.
 * @param {Element} target - what was pressed
 * @returns {?Element} the dialog, or null
 */
const pressedDialog = (target) => {
    if (!target.closest) return null;
    return target.querySelector(`:scope > ${DIALOG_SELECTOR}`) || target.closest(DIALOG_SELECTOR);
};

/**
 * Closes an open dropdown menu of the class management modal on a press
 * outside it: a mouse or touch press, or a button pressed with the keyboard
 * (which has no mousedown), so two dropdowns are never open over each other.
 * A press on a dialog opened after the menu (a confirmation over it) does not close
 * it: the dialog gives the focus back to the item that opened it.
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
    // The dialogs already there when the menu opened (class management itself is one).
    const dialogsBeforeRef = useRef([]);
    useEffect(() => {
        dialogsBeforeRef.current = open ? Array.from(document.querySelectorAll(DIALOG_SELECTOR)) : [];
    }, [open]);
    useEffect(() => {
        if (!open) return () => {};
        const handleDown = (e) => {
            if (!wrapperRef.current || wrapperRef.current.contains(e.target)) return;
            const dialog = pressedDialog(e.target);
            if (dialog && !dialogsBeforeRef.current.includes(dialog)) return;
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

export default useDismissMenu;
