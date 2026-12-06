import { useEffect } from 'react';

/**
 * Closes an open dropdown menu of the class management modal on a click
 * outside it or on Escape. Escape is caught in the capture phase and stopped
 * there, so the same key does not also reach the modal (react-modal) and close
 * the whole class management screen; focus goes back to the toggle (#3001).
 * @param {boolean} open - whether the menu is open
 * @param {Function} setOpen - state setter of `open`
 * @param {object} wrapperRef - ref of the element holding the toggle and the list
 * @param {object} buttonRef - ref of the toggle button
 */
const useDismissMenu = (open, setOpen, wrapperRef, buttonRef) => {
    useEffect(() => {
        if (!open) return () => {};
        const handleDown = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
        };
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            setOpen(false);
            if (buttonRef.current) buttonRef.current.focus();
        };
        document.addEventListener('mousedown', handleDown);
        document.addEventListener('keydown', handleKey, true);
        return () => {
            document.removeEventListener('mousedown', handleDown);
            document.removeEventListener('keydown', handleKey, true);
        };
    }, [open, setOpen, wrapperRef, buttonRef]);
};

export default useDismissMenu;
