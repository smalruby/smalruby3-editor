import { useCallback, useEffect } from 'react';
import useEscapeLayer from './use-escape-layer.js';

/**
 * Closes an open dropdown menu of the class management modal on a press
 * outside it: a mouse or touch press, or a button pressed with the keyboard
 * (which has no mousedown), so two dropdowns are never open over each other.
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
    useEffect(() => {
        if (!open) return () => {};
        const handleDown = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
        };
        // detail is 0 for a press with the keyboard. A click with the mouse is left to
        // mousedown: after a drag out of the list, it lands on an element around both.
        const handleClick = (e) => {
            if (e.detail === 0) handleDown(e);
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
