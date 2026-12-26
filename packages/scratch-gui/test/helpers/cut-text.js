/**
 * Runs the checks while every text looks cut with "…" (jsdom has no layout: every width is 0).
 * @param {Function} check - Renders and checks (synchronous).
 */
const withCutText = (check) => {
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth');
    Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get: () => 300 });
    try {
        check();
    } finally {
        Object.defineProperty(Element.prototype, 'scrollWidth', original);
    }
};

export { withCutText };
