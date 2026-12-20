/**
 * The key of the backpack kept in this browser's localStorage (the server-less
 * backpack in lib/backpack-api.js), and whether anything is in it.
 *
 * It lives apart from backpack-api.js so that the textbook layout can tell
 * "this device already uses the backpack" without loading scratch-blocks.
 * While the backpack has something in it, the handy features cannot be turned
 * off and the look is not put back (reducers/textbook-layout.js), so that a
 * setting never hides what the person made.
 */
const BACKPACK_STORAGE_KEY = 'smalrubyBackpack';

/**
 * The window event fired after this tab saved or deleted a backpack item.
 * containers/backpack-contents-watcher.jsx listens to it (other tabs come in as `storage` events).
 */
const BACKPACK_CHANGED_EVENT = 'smalruby:backpack-changed';

/**
 * Whether the backpack in localStorage has at least one item.
 * @param {?string} raw - The stored value of BACKPACK_STORAGE_KEY.
 * @returns {boolean} true when the stored value is a non-empty array.
 */
const hasBackpackContents = (raw) => {
    if (!raw) return false;
    try {
        const items = JSON.parse(raw);
        return Array.isArray(items) && items.length > 0;
    } catch {
        return false;
    }
};

/**
 * Whether the backpack of this browser has at least one item now.
 * @returns {boolean} true when it has something in it.
 */
const readBackpackHasContents = () => {
    if (typeof window === 'undefined') return false;
    try {
        return hasBackpackContents(window.localStorage.getItem(BACKPACK_STORAGE_KEY));
    } catch {
        return false;
    }
};

/**
 * Tell the screen that this tab changed the backpack.
 */
const notifyBackpackChanged = () => {
    if (typeof window === 'undefined') return;
    try {
        window.dispatchEvent(new Event(BACKPACK_CHANGED_EVENT));
    } catch {
        // A browser without Event still keeps the backpack.
    }
};

export {
    BACKPACK_CHANGED_EVENT,
    BACKPACK_STORAGE_KEY,
    hasBackpackContents,
    notifyBackpackChanged,
    readBackpackHasContents,
};
