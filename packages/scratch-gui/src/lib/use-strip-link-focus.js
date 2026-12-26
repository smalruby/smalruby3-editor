import { useCallback, useEffect, useRef } from 'react';

/**
 * Keeps the focus of the keyboard when the link of a strip of the right column goes away with its strip: it goes to
 * the button of the stage header that brings back what the strip was under. Without it, the next Tab starts from the
 * top of the page. The buttons that close the console of the full screen go away in the same way: without it, the next
 * Tab goes behind the full screen. Not when the stage that comes back asks for an answer and its field took the focus.
 * Not after a press by the mouse or a finger either: the next keys go to the project, as after the other buttons of the
 * column (`release-button-focus.js`, docs/adr/0012-let-space-switch-checkboxes.ja.md).
 * @param {...string} buttonTestIds - The `data-testid` of the button, and of the buttons to go to when it is not on the
 * screen. They are in the stage header (another branch of the tree, in a file of the upstream), so they are looked up
 * in the document.
 * @returns {{linkRef: object, notePress: Function}} The ref of the link (or the button) that goes away, and what its
 * click handler calls with the click event.
 */
const useStripLinkFocus = (...buttonTestIds) => {
    const linkRef = useRef(null);
    const pressedByKeyRef = useRef(false);

    // after every render, not only when the strip goes away: a press that leaves the strip there (the Japanese tab)
    // must not move the focus later, when the strip goes away for another reason
    useEffect(() => {
        if (!pressedByKeyRef.current) return;
        pressedByKeyRef.current = false;
        if (linkRef.current) return;
        // the focus is on the body when the link that had it goes away: elsewhere, another part took it (the answer
        // field of the stage, `autoFocus`), and the person goes on typing there
        if (document.activeElement && document.activeElement !== document.body) return;
        for (const testId of buttonTestIds) {
            const button = document.querySelector(`[data-testid="${testId}"]`);
            if (button) {
                button.focus();
                return;
            }
        }
    });

    const notePress = useCallback((e) => {
        // the count of the clicks: 0 when the click comes from a key
        pressedByKeyRef.current = e.detail === 0;
    }, []);

    return { linkRef, notePress };
};

export { useStripLinkFocus };
