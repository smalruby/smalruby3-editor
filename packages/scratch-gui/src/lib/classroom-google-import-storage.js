/**
 * The word each teacher left in 「クラスを探す」 of the Google Classroom import (EPIC #5413), so the next import
 * starts from it. An emptied box is remembered too: it means "show every class".
 */
import { loadTeacherOwn, saveTeacherOwn } from './classroom-teacher-own-storage.js';

const STORAGE_KEY = 'smalruby:classroom:googleImportSearch';

/**
 * @param {string} idToken - teacher ID token
 * @returns {?string} the remembered word, or null when this teacher has not changed it.
 */
const loadGoogleImportSearch = (idToken) => {
    const query = loadTeacherOwn(STORAGE_KEY, idToken);
    return typeof query === 'string' ? query : null;
};

/**
 * @param {string} idToken - teacher ID token
 * @param {string} query - what is in the box now.
 */
const saveGoogleImportSearch = (idToken, query) => saveTeacherOwn(STORAGE_KEY, idToken, query);

export { loadGoogleImportSearch, saveGoogleImportSearch };
