/**
 * A window width for `useMediaQuery` in jsdom, which has no `matchMedia`. Only `(max-width: Npx)` and
 * `(min-width: Npx)` are understood.
 * @param {number} initialWidth - the width in px
 * @returns {{resize: Function, restore: Function}} `resize(width)` tells the listeners (call it in `act`)
 */
const mockWindowWidth = (initialWidth) => {
    const original = window.matchMedia;
    let width = initialWidth;
    const listeners = new Set();
    const matches = (query) => {
        const [, edge, px] = query.match(/\((max|min)-width:\s*(\d+)px\)/) || [];
        if (!edge) return false;
        return edge === 'max' ? width <= Number(px) : width >= Number(px);
    };
    window.matchMedia = (query) => ({
        get matches() {
            return matches(query);
        },
        addEventListener: (_type, listener) => listeners.add(listener),
        removeEventListener: (_type, listener) => listeners.delete(listener),
    });
    return {
        resize: (next) => {
            width = next;
            // `useMediaQuery` reads `event.matches`; each listener belongs to one query, and the board has one width.
            listeners.forEach((listener) => listener({ matches: matches('(max-width: 1023px)') }));
        },
        restore: () => {
            window.matchMedia = original;
        },
    };
};

export default mockWindowWidth;
