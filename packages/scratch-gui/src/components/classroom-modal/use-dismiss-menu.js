import { useCallback, useEffect, useRef } from 'react';
import useEscapeLayer from './use-escape-layer.js';

/**
 * Closes an open dropdown menu of the class management modal on a click
 * outside it. In the teacher's class management, Escape closes it too and puts
 * the focus back on its toggle; the key itself is taken by use-escape-to-close.js.
 *
 * The menu is usually one wrapper holding the toggle (the button with
 * aria-haspopup) and the list. When the toggle and the list sit apart (the
 * today's lesson card's［ほかの課題にする］and its list), pass both refs: a
 * click in any of them is inside (a click on the toggle must not count as
 * outside, or the click after the close opens it again), and pass the toggle as
 * `options.opener` for the focus.
 * @param {boolean} open - whether the menu is open
 * @param {Function} setOpen - state setter of `open`, or a function that closes the menu when
 *     called with `false` (when the parent owns the open state, e.g. the notification panel)
 * @param {object|Array<object>} refs - ref of the element holding the toggle and the list, or refs of the parts
 * @param {object} [options] - options
 * @param {?(object|Function)} [options.opener] - what gets the focus after Escape (default: the
 *     element with aria-haspopup in the first ref)
 */
const useDismissMenu = (open, setOpen, refs, options = {}) => {
    const refsRef = useRef(refs);
    refsRef.current = refs;
    useEffect(() => {
        if (!open) return () => {};
        const handleDown = (e) => {
            const list = Array.isArray(refsRef.current) ? refsRef.current : [refsRef.current];
            const elements = list.map((ref) => ref && ref.current).filter(Boolean);
            if (elements.length && !elements.some((el) => el.contains(e.target))) setOpen(false);
        };
        document.addEventListener('mousedown', handleDown);
        return () => document.removeEventListener('mousedown', handleDown);
    }, [open, setOpen]);
    const close = useCallback(() => setOpen(false), [setOpen]);
    const toggle = useCallback(() => {
        const first = Array.isArray(refsRef.current) ? refsRef.current[0] : refsRef.current;
        return first && first.current ? first.current.querySelector('[aria-haspopup]') : null;
    }, []);
    useEscapeLayer(open, close, { opener: options.opener || toggle });
};

export default useDismissMenu;
