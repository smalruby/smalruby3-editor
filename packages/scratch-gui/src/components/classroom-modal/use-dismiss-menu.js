import { useCallback, useEffect } from 'react';
import useEscapeLayer from './use-escape-layer.js';

/**
 * Closes an open dropdown menu of the class management modal on a click
 * outside it. In the teacher's class management, Escape closes it too and puts
 * the focus back on its toggle (the button with aria-haspopup in the wrapper,
 * #3484); the key itself is taken by use-escape-to-close.js.
 * @param {boolean} open - whether the menu is open
 * @param {Function} setOpen - state setter of `open`
 * @param {object} wrapperRef - ref of the element holding the toggle and the list
 */
const useDismissMenu = (open, setOpen, wrapperRef) => {
    useEffect(() => {
        if (!open) return () => {};
        const handleDown = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('mousedown', handleDown);
        return () => document.removeEventListener('mousedown', handleDown);
    }, [open, setOpen, wrapperRef]);
    const close = useCallback(() => setOpen(false), [setOpen]);
    const toggle = useCallback(
        () => (wrapperRef.current ? wrapperRef.current.querySelector('[aria-haspopup]') : null),
        [wrapperRef],
    );
    useEscapeLayer(open, close, { opener: toggle });
};

export default useDismissMenu;
