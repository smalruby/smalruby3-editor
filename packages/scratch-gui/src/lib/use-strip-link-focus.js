import { useCallback, useEffect, useRef } from 'react';

/**
 * Keeps the focus of the keyboard when the link of a strip of the right column goes away with its strip: it goes to
 * the button of the stage header that brings back what the strip was under. Without it, the next Tab starts from the
 * top of the page. Not after a press by the mouse or a finger: the next keys go to the project, as after the other
 * buttons of the column (`release-button-focus.js`, docs/adr/0012-let-space-switch-checkboxes.ja.md).
 * @param {string} buttonTestId - The `data-testid` of the button. The button is in the stage header (another branch of
 * the tree, in a file of the upstream), so it is looked up in the document.
 * @returns {{linkRef: object, notePress: Function}} The ref of the link, and what its click handler calls with the
 * click event.
 */
const useStripLinkFocus = (buttonTestId) => {
    const linkRef = useRef(null);
    const pressedByKeyRef = useRef(false);

    // after every render, not only when the strip goes away: a press that leaves the strip there (the Japanese tab)
    // must not move the focus later, when the strip goes away for another reason
    useEffect(() => {
        if (!pressedByKeyRef.current) return;
        pressedByKeyRef.current = false;
        if (linkRef.current) return;
        const button = document.querySelector(`[data-testid="${buttonTestId}"]`);
        if (button) button.focus();
    });

    const notePress = useCallback((e) => {
        // the count of the clicks: 0 when the click comes from a key
        pressedByKeyRef.current = e.detail === 0;
    }, []);

    return { linkRef, notePress };
};

export { useStripLinkFocus };
