/**
 * The word the teacher left in 「クラスを探す」 of the Google Classroom import (EPIC #5413), so the
 * next import starts from it. An emptied box is remembered too: it means "show every class".
 */
const STORAGE_KEY = 'smalruby:classroom:googleImportSearch';

/**
 * @returns {?string} the remembered word, or null when the teacher has not changed it.
 */
const loadGoogleImportSearch = () => {
    try {
        return window.localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
};

/**
 * @param {string} query - what is in the box now.
 */
const saveGoogleImportSearch = (query) => {
    try {
        window.localStorage.setItem(STORAGE_KEY, query);
    } catch {
        // ignore quota errors and blocked storage
    }
};

export { loadGoogleImportSearch, saveGoogleImportSearch };
