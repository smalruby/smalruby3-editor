/**
 * The school type the teacher chose last on the standard assignments screen (#3431),
 * so a junior high teacher does not start from the elementary courses every time.
 * Which value to start with is decided in classroom-standard-assignments.js
 * (initialStandardSchool); this file only reads and writes localStorage.
 */
const STORAGE_KEY = 'smalruby:classroom:standardSchool';

/**
 * @returns {?string} the remembered school type ('all' / 'es' / 'jhs' / 'hs') or null.
 */
const loadStandardSchool = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        return window.localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
};

/**
 * @param {string} schoolType - the school type the teacher chose.
 */
const saveStandardSchool = (schoolType) => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(STORAGE_KEY, schoolType);
    } catch {
        // ignore quota errors and blocked storage
    }
};

export { STORAGE_KEY as STANDARD_SCHOOL_STORAGE_KEY, loadStandardSchool, saveStandardSchool };
