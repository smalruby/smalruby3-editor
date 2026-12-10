import { useEffect, useRef } from 'react';
import { escapeAction } from '../../lib/classroom-teacher-escape.js';

/**
 * Escape anywhere in the teacher's class management hides it and shows the
 * editor (#3220), the same as「← エディタに戻る」.
 *
 * This is the only place that handles Escape in class management: the key is
 * caught on window in the capture phase, before any listener on document or
 * on an element, and stopped there. The menus, confirmations and small
 * dialogs do not handle Escape themselves; they close because the screen is
 * unmounted while hidden. An Escape that ends an IME conversion is stopped
 * too, but hides nothing. A dialog waiting for a request (aria-busy) cannot be
 * closed, so Escape then does nothing.
 * @param {object} rootRef - ref of the class management screen
 * @param {Function} onHide - hides class management
 */
const useEscapeToHide = (rootRef, onHide) => {
    const onHideRef = useRef(onHide);
    onHideRef.current = onHide;
    useEffect(() => {
        const handleKey = (e) => {
            const action = escapeAction(e, rootRef.current);
            if (action === 'ignore') return;
            e.stopImmediatePropagation();
            e.stopPropagation();
            if (action === 'compose') return;
            e.preventDefault();
            if (action === 'hide') onHideRef.current();
        };
        window.addEventListener('keydown', handleKey, true);
        return () => window.removeEventListener('keydown', handleKey, true);
    }, [rootRef]);
};

export default useEscapeToHide;
