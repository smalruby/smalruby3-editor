import { useCallback, useEffect, useRef } from 'react';

/**
 * Gives the focus back after［キャンセル］or ✕ of a screen that takes the place of the one it was
 * opened from (#5482): the ⋮ or［＋ 作成 ▾］that opened it is drawn again when the screen closes,
 * so it is found by its data-testid then. A part shown over the page uses use-escape-layer.js.
 * @param {boolean} open - whether the screen is open
 * @returns {Function} (testId) => void: call it when cancelling, with the button to focus
 */
const useReturnFocus = (open) => {
    const testIdRef = useRef(null);
    useEffect(() => {
        if (open || !testIdRef.current) return;
        const button = document.querySelector(`[data-testid="${testIdRef.current}"]`);
        testIdRef.current = null;
        if (button) button.focus();
    }, [open]);
    return useCallback((testId) => {
        testIdRef.current = testId;
    }, []);
};

export default useReturnFocus;
