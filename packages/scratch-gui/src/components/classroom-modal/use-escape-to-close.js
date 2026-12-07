import { useEffect } from 'react';

/**
 * Closes a layer of the class management modal that stays open while the
 * screen behind it can still be used (the notification panel, the questions
 * under the header) on Escape, without also closing the whole modal
 * (react-modal reads the same key in its onKeyDown) (#3010).
 *
 * The key is caught on body in the capture phase. That runs after every
 * capture listener on document, so a ⋮ menu (use-dismiss-menu.js) or a
 * confirmation dialog (classroom-confirm-dialog.jsx) opened later takes the
 * Escape first and stops it; the next Escape reaches this layer. It still runs
 * before react-modal, whose portal is inside body. The key is stopped
 * immediately, so when two of these layers are open one Escape closes one.
 * @param {boolean} active - whether the layer is open
 * @param {Function} onClose - closes the layer
 */
const useEscapeToClose = (active, onClose) => {
    useEffect(() => {
        if (!active) return () => {};
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopImmediatePropagation();
            e.stopPropagation();
            // Escape during an IME conversion only ends the conversion.
            if (e.isComposing || e.keyCode === 229) return;
            onClose();
        };
        document.body.addEventListener('keydown', handleKey, true);
        return () => document.body.removeEventListener('keydown', handleKey, true);
    }, [active, onClose]);
};

export default useEscapeToClose;
