import { useCallback, useEffect, useRef } from 'react';

// クラス管理の開け閉めする部品（アコーディオン）を人が開いたら、その見出しを
// スクロールする枠のいちばん上へ寄せる（#3014・docs/classroom/ui-ux.md の「開け閉めする部品」）。

const SCROLLABLE = /(auto|scroll|overlay)/;

// 下に固定した帯（［共有する］の行など）を探す深さ。帯はフォームのすぐ下の段にあるので、
// 枠の中を全部は見ない（行の多い一覧で、開くたびに重くならないように）。
const STICKY_SEARCH_DEPTH = 4;

/**
 * The nearest ancestor of `el` that scrolls vertically and has something to scroll.
 * @param {Element} el - the heading
 * @param {Window} win - the window (for getComputedStyle)
 * @returns {?Element} the scroll container, or null when nothing scrolls
 */
export const findScrollContainer = (el, win = window) => {
    let node = el ? el.parentElement : null;
    while (node && node !== win.document.body && node !== win.document.documentElement) {
        const { overflowY } = win.getComputedStyle(node);
        if (SCROLLABLE.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
        node = node.parentElement;
    }
    return null;
};

/**
 * The elements that belong to the opened part: the heading and what it opens.
 * A `<summary>` opens its `<details>`; a toggle with `aria-controls` opens that element.
 * @param {Element} heading - the summary or the toggle button
 * @param {?(Element|Element[])} region - what it opens, when the caller knows it
 * @returns {Element[]} the elements to keep in sight
 */
const regionElements = (heading, region) => {
    if (region) return [heading].concat(region).filter(Boolean);
    if (heading.tagName === 'SUMMARY' && heading.parentElement) return [heading.parentElement];
    const controls = heading.getAttribute && heading.getAttribute('aria-controls');
    const controlled = controls ? heading.ownerDocument.getElementById(controls) : null;
    if (controlled) return [heading, controlled];
    return [heading.parentElement || heading];
};

/**
 * How much of the bottom of the container is covered by sticky bands (`position: sticky; bottom: …`).
 * @param {Element} container - the scroll container
 * @param {Element[]} regions - the opened part (a band inside it is not counted)
 * @param {Window} win - the window
 * @returns {number} the covered height in px
 */
const stickyBottomInset = (container, regions, win) => {
    const bottom = container.getBoundingClientRect().bottom;
    let inset = 0;
    let level = Array.from(container.children);
    for (let depth = 0; depth < STICKY_SEARCH_DEPTH && level.length > 0; depth++) {
        const next = [];
        for (const node of level) {
            if (regions.includes(node) || regions.some((r) => r.contains(node))) continue;
            const style = win.getComputedStyle(node);
            if (style.position === 'sticky' && style.bottom !== 'auto') {
                const top = node.getBoundingClientRect().top;
                if (top < bottom) inset = Math.max(inset, bottom - top);
                continue;
            }
            next.push(...Array.from(node.children));
        }
        level = next;
    }
    return inset;
};

/**
 * Whether the user asked for less motion.
 * @param {Window} win - the window
 * @returns {boolean} true for `prefers-reduced-motion: reduce`
 */
const prefersReducedMotion = (win) =>
    typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Scroll the opened part so that its heading comes to the top of the scroll container,
 * as far as the container can scroll (like `scrollIntoView({ block: 'start' })`).
 * Nothing moves when nothing scrolls, when the heading and what it opened are already
 * fully in sight (above the sticky bands at the bottom), or when there is no room to move.
 * @param {Element} heading - the summary or the toggle button that was opened
 * @param {object} [options] - options
 * @param {?(Element|Element[])} [options.region] - what the heading opened (found from the heading when omitted)
 * @param {Window} [options.win] - the window
 * @returns {boolean} true when it scrolled
 */
export const revealExpanded = (heading, { region = null, win = window } = {}) => {
    if (!heading || !heading.isConnected) return false;
    const container = findScrollContainer(heading, win);
    if (!container) return false;
    const regions = regionElements(heading, region);
    const box = container.getBoundingClientRect();
    const paddingTop = parseFloat(win.getComputedStyle(container).scrollPaddingTop) || 0;
    const viewTop = box.top + paddingTop;
    const viewBottom = box.bottom - stickyBottomInset(container, regions, win);
    const rects = regions.map((r) => r.getBoundingClientRect());
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    if (top >= viewTop && bottom <= viewBottom) return false;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const wanted = container.scrollTop + (heading.getBoundingClientRect().top - viewTop);
    const target = Math.min(Math.max(wanted, 0), maxScroll);
    if (Math.abs(target - container.scrollTop) < 1) return false;
    const behavior = prefersReducedMotion(win) ? 'auto' : 'smooth';
    if (typeof container.scrollTo === 'function') {
        container.scrollTo({ top: target, behavior });
    } else {
        container.scrollTop = target;
    }
    return true;
};

/**
 * A function to call from the click handler that opens a fold: after the opened part is
 * drawn, it brings the heading to the top of the scroll container (`revealExpanded`).
 * Call it only when the person's action opens the part (not when it closes, and not for
 * parts that are open from the start), so the screen moves only in answer to the person.
 * @returns {Function} `reveal(heading, region?)`; `region` may be a function called once drawn
 */
const useRevealOnExpand = () => {
    const frameRef = useRef(null);
    useEffect(
        () => () => {
            if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
        },
        [],
    );
    return useCallback((heading, region = null) => {
        if (!heading) return;
        if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
        // The opened part is drawn by the next frame (React renders the click's state change first).
        frameRef.current = window.requestAnimationFrame(() => {
            frameRef.current = null;
            revealExpanded(heading, { region: typeof region === 'function' ? region() : region });
        });
    }, []);
};

export default useRevealOnExpand;
