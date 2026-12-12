import { useEffect } from 'react';
import { escapeAction } from '../../lib/classroom-teacher-escape.js';

/**
 * Escape in the teacher's class management closes only the innermost part open
 * over the screen (#3484): a menu, a confirmation (the same as［キャンセル］), a
 * small dialog, a floating panel or the projector screen. With nothing open it
 * does nothing: class management is not hidden.
 *
 * This is the only place that handles Escape in class management: the key is
 * caught on window in the capture phase, before any listener on document or
 * on an element (react-modal would hide the screen), and stopped there. The
 * parts add themselves to `layers` while open (use-escape-layer.js). An Escape
 * that ends an IME conversion is stopped too, but closes nothing. A dialog
 * waiting for a request (aria-busy) cannot be closed, so Escape then does nothing.
 * @param {object} rootRef - ref of the class management screen
 * @param {{top: Function}} layers - what is open over it (classroom-escape-layers.js)
 */
const useEscapeToClose = (rootRef, layers) => {
    useEffect(() => {
        const handleKey = (e) => {
            const action = escapeAction(e, rootRef.current, layers);
            if (action === 'ignore') return;
            e.stopImmediatePropagation();
            e.stopPropagation();
            if (action === 'compose') return;
            e.preventDefault();
            if (action === 'close') layers.top().close();
        };
        window.addEventListener('keydown', handleKey, true);
        return () => window.removeEventListener('keydown', handleKey, true);
    }, [rootRef, layers]);
};

export default useEscapeToClose;
