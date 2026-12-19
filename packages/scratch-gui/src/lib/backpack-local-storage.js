/**
 * The key of the backpack kept in this browser's localStorage (the server-less
 * backpack in lib/backpack-api.js), and whether anything is in it.
 *
 * It lives apart from backpack-api.js so that the textbook layout can tell
 * "this device already uses the backpack" without loading scratch-blocks.
 */
const BACKPACK_STORAGE_KEY = 'smalrubyBackpack';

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

export { BACKPACK_STORAGE_KEY, hasBackpackContents };
