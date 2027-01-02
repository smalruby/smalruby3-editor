import { useLayoutEffect, useState } from 'react';

/**
 * The part of the screen where an element can be seen: the window cut by every frame around
 * the element that clips or scrolls.
 * @param {Element} element - the element
 * @returns {{bottom: number, left: number, right: number, top: number}} the edges
 */
const visibleArea = (element) => {
    const area = { bottom: window.innerHeight, left: 0, right: window.innerWidth, top: 0 };
    for (let node = element.parentElement; node; node = node.parentElement) {
        const { overflowX, overflowY } = window.getComputedStyle(node);
        const clips = [overflowX, overflowY].some((value) => value && value !== 'visible');
        if (clips && node !== document.body && node !== document.documentElement) {
            const rect = node.getBoundingClientRect();
            area.bottom = Math.min(area.bottom, rect.bottom);
            area.left = Math.max(area.left, rect.left);
            area.right = Math.min(area.right, rect.right);
            area.top = Math.max(area.top, rect.top);
        }
    }
    return area;
};

/**
 * Where a dropdown list opens so that it can be seen at once (#6319). It is drawn below its
 * toggle first; when the frame around it cuts it there and it fits on the other side, it turns
 * to that side before the browser paints. With no room above either, the frame scrolls to show it.
 * @param {boolean} open - whether the list is shown
 * @param {boolean} alignRight - whether the list goes toward the left from the toggle's right edge
 * @param {object} wrapperRef - ref of the element the list is placed against (the toggle's box)
 * @param {object} listRef - ref of the list
 * @returns {{above: boolean, alignRight: boolean}} the side to open on
 */
const useMenuPlacement = (open, alignRight, wrapperRef, listRef) => {
    const [turned, setTurned] = useState({ above: false, across: false });
    useLayoutEffect(() => {
        if (!open || !wrapperRef.current || !listRef.current) return () => {};
        const area = visibleArea(listRef.current);
        const toggle = wrapperRef.current.getBoundingClientRect();
        const list = listRef.current.getBoundingClientRect();
        const gap = list.top - toggle.bottom;
        const cutBelow = list.bottom > area.bottom;
        const above = cutBelow && toggle.top - gap - list.height >= area.top;
        if (cutBelow && !above && listRef.current.scrollIntoView) {
            listRef.current.scrollIntoView({ block: 'nearest' });
        }
        setTurned({
            above,
            across: alignRight
                ? list.left < area.left && toggle.left + list.width <= area.right
                : list.right > area.right && toggle.right - list.width >= area.left,
        });
        // The next opening is measured from the usual side again.
        return () => setTurned({ above: false, across: false });
    }, [open, alignRight, wrapperRef, listRef]);
    return { above: turned.above, alignRight: turned.across ? !alignRight : !!alignRight };
};

export default useMenuPlacement;
