import { useEffect, useState } from 'react';

/**
 * Gives the focus back to what opened a small dialog when the dialog goes away (#3213).
 * The opener is read on the first render, before a field of the dialog takes the focus with
 * autoFocus. Without this, the focus is left on the removed field (document.body), so the next
 * Escape never reaches the class management modal behind.
 * The focus stays where it is when the opener has left the page meanwhile.
 */
const useReturnFocus = () => {
    const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
    useEffect(
        () => () => {
            if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') {
                opener.focus();
            }
        },
        // Only on close: the opener never changes while the dialog is shown.
        [],
    );
};

export default useReturnFocus;
