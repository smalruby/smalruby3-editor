import { useEffect } from 'react';

/**
 * Closes an open dropdown menu of the class management modal on a click
 * outside it. Escape is not handled here: it hides the whole class management
 * (#3220, use-escape-to-hide.js), and the menu goes with the hidden screen.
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
};

export default useDismissMenu;
