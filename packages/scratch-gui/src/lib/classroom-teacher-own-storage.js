/**
 * What each teacher left on this browser, kept apart so that a shared PC does not carry it over to the next one.
 * The value of a key is `{[account id]: value}`: the opaque id of the login (`sub`), never the mail address.
 */
import { teacherIdFromToken } from './classroom-class-label.js';

// The login for development has no id.
const ownerOf = (idToken) => teacherIdFromToken(idToken) || 'unknown';

const readAll = (key) => {
    try {
        const all = JSON.parse(window.localStorage.getItem(key));
        return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch {
        return {};
    }
};

/**
 * @param {string} key - localStorage key
 * @param {string} idToken - teacher ID token
 * @returns {*} what this teacher left, or undefined
 */
const loadTeacherOwn = (key, idToken) => readAll(key)[ownerOf(idToken)];

/**
 * @param {string} key - localStorage key
 * @param {string} idToken - teacher ID token
 * @param {*} value - what to keep for this teacher; null forgets it
 */
const saveTeacherOwn = (key, idToken, value) => {
    const all = { ...readAll(key), [ownerOf(idToken)]: value };
    if (value === null) delete all[ownerOf(idToken)];
    try {
        if (Object.keys(all).length > 0) window.localStorage.setItem(key, JSON.stringify(all));
        else window.localStorage.removeItem(key);
    } catch {
        // Quota or blocked storage: going on without it is fine.
    }
};

export { loadTeacherOwn, saveTeacherOwn };
