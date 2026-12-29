import { useCallback, useEffect, useRef } from 'react';

/**
 * Gives the focus back after［キャンセル］or ✕ of a screen that takes the place of the one it was
 * opened from (#5482): the ⋮ or［＋ 作成 ▾］that opened it is drawn again when the screen closes,
 * so it is found by its data-testid then. While something loads, that button is disabled and cannot
 * take the focus: it gets it when the loading ends, unless the teacher has moved on by then.
 * A part shown over the page uses use-escape-layer.js.
 * @param {boolean} open - whether the screen is open
 * @returns {Function} (testId) => void: call it when cancelling, with the button to focus
 */
const useReturnFocus = (open) => {
    const pendingRef = useRef(null);
    // After every render: the button is enabled by a later render than the one that closes the screen.
    useEffect(() => {
        const pending = pendingRef.current;
        if (!pending) return;
        const movedOn = pending.waiting && (open || document.activeElement !== document.body);
        if (open && !movedOn) return;
        const button = movedOn ? null : document.querySelector(`[data-testid="${pending.testId}"]`);
        if (button && button.disabled) {
            pending.waiting = true;
            return;
        }
        pendingRef.current = null;
        if (button) button.focus();
    });
    return useCallback((testId) => {
        pendingRef.current = { testId, waiting: false };
    }, []);
};

export default useReturnFocus;
