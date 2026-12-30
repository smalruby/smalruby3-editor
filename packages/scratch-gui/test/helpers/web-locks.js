/**
 * The Web Locks of a browser (`navigator.locks`), which jsdom does not have. Hooks rendered in one test share it, as
 * the tabs of one browser do.
 */
const installWebLocks = () => {
    const held = new Set();
    const locks = {
        request: async (name, { ifAvailable }, callback) => {
            if (!ifAvailable) throw new Error('Only ifAvailable is supported');
            if (held.has(name)) return callback(null);
            held.add(name);
            try {
                return await callback({ name });
            } finally {
                held.delete(name);
            }
        },
    };
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: locks });
    return { held, locks };
};

const removeWebLocks = () => {
    delete window.navigator.locks;
};

export { installWebLocks, removeWebLocks };
