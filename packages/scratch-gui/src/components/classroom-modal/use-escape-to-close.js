import { useEffect } from 'react';

/**
 * Closes a layer of the class management modal (a panel or a confirmation) on
 * Escape, without also closing the whole modal (react-modal reads the same key
 * in its onKeyDown): the key is caught in the capture phase and stopped there (#3010).
 *
 * - `document` (default): for a confirmation. It is caught like the other
 *   dialogs (classroom-confirm-dialog.jsx).
 * - `body`: for a panel that menus and dialogs can open over (the notification
 *   panel). Capture on body runs after every capture listener on document, so a
 *   ⋮ menu (use-dismiss-menu.js) or a confirmation dialog opened over the panel
 *   takes the Escape first and stops it; the next Escape reaches the panel.
 *   It still runs before react-modal, whose portal is inside body.
 * @param {boolean} active - whether the layer is open
 * @param {Function} onClose - closes the layer
 * @param {'document'|'body'} [target] - where to listen
 */
const useEscapeToClose = (active, onClose, target = 'document') => {
    useEffect(() => {
        if (!active) return () => {};
        const node = target === 'body' ? document.body : document;
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            // Escape during an IME conversion only ends the conversion.
            if (e.isComposing || e.keyCode === 229) return;
            onClose();
        };
        node.addEventListener('keydown', handleKey, true);
        return () => node.removeEventListener('keydown', handleKey, true);
    }, [active, onClose, target]);
};

export default useEscapeToClose;
