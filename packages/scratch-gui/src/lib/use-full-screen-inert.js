import { useCallback, useLayoutEffect, useRef } from 'react';

// The dialogs keep Tab in themselves, wherever they are painted (react-modal)
const DIALOG_SELECTOR = '.ReactModalPortal';

/**
 * Takes the parts behind the full screen out of the order of the Tab key while the stage is in full screen
 * (docs/adr/0013-keep-tab-inside-the-full-screen.ja.md): it makes them `inert`. They are everything outside the stage,
 * up to the body, but what is painted over the full screen (a higher `z-index`: the window of the mesh, the side rail
 * of the phone). It looks at the page and not at a list of the parts, so a part that is added to the editor later
 * needs nothing here, as long as the `z-index` is on the part itself: a window over the stage inside a wrapper that has
 * none goes `inert` with the wrapper, for the mouse too.
 * @param {boolean} isFullScreen - Whether the stage is in full screen.
 * @returns {Function} The ref (a function, as `Box` takes) of the element that covers the screen in full screen.
 */
const useFullScreenInert = (isFullScreen) => {
    const stageRef = useRef(null);
    const setStage = useCallback((element) => {
        stageRef.current = element;
    }, []);

    // before the browser paints and the effects run: a part that takes the focus after the full screen is left finds
    // the page as it was
    useLayoutEffect(() => {
        const stage = stageRef.current;
        if (!isFullScreen || !stage) return;
        const madeInert = new Set();
        const stageLevel = Number(window.getComputedStyle(stage).zIndex);

        const update = (element) => {
            const isBehind =
                !element.matches(DIALOG_SELECTOR) && !(Number(window.getComputedStyle(element).zIndex) > stageLevel);
            if (isBehind && !element.hasAttribute('inert')) {
                element.setAttribute('inert', '');
                madeInert.add(element);
            } else if (!isBehind && madeInert.delete(element)) {
                element.removeAttribute('inert');
            }
        };

        // a part may come later (a toast), or go over the stage later than the stage goes to the full screen (the
        // window of the mesh changes its class; the phone layout lifts the alerts with a class of the body)
        const observer = new MutationObserver((records) => {
            for (const { type, target, addedNodes } of records) {
                if (type === 'childList') addedNodes.forEach(watch);
                else if (target.contains(stage)) watchAll();
                else update(target);
            }
        });
        const watch = (node) => {
            if (!(node instanceof Element) || node.contains(stage)) return;
            observer.observe(node, { attributeFilter: ['class', 'style'] });
            update(node);
        };

        const watchAll = () => {
            for (
                let inside = stage;
                inside !== document.body && inside.parentElement;
                inside = inside.parentElement
            ) {
                observer.observe(inside.parentElement, { childList: true, attributeFilter: ['class'] });
                Array.from(inside.parentElement.children).forEach(watch);
            }
        };
        watchAll();
        return () => {
            observer.disconnect();
            madeInert.forEach((element) => element.removeAttribute('inert'));
        };
    }, [isFullScreen]);

    return setStage;
};

export { useFullScreenInert };
