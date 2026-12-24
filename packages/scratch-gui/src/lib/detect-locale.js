/**
 * @file
 * Utility function to detect locale from the browser setting or paramenter on the URL.
 */

// === Smalruby: Start of replace query-string with URLSearchParams ===
import queryString from './url-query';
// === Smalruby: End of replace query-string with URLSearchParams ===

// === Smalruby: Start of case-insensitive locale matching ===
/**
 * Find a supported locale without regard to case and return its canonical spelling
 * (e.g. 'ja-hira' -> 'ja-Hira'). Lowercasing alone never matches mixed-case codes.
 * @param {Array.<string>} supportedLocales An array of supported locale codes.
 * @param {string} candidate The locale code to look up.
 * @returns {string|undefined} the supported locale code, or undefined if unsupported
 */
const findSupportedLocale = (supportedLocales, candidate) => {
    const lower = candidate.toLowerCase();
    return supportedLocales.find(l => l.toLowerCase() === lower);
};
// === Smalruby: End of case-insensitive locale matching ===

// === Smalruby: Start of English editor entry ===
/**
 * Whether the page is the English page of the editor: `/en/` (or `/en/index.html`), also under the folder of a
 * branch preview (`/<slug>/en/`).
 * @param {string} pathname The path of the page (`location.pathname`).
 * @returns {boolean} true on the English page
 */
const isEnglishEditorPath = pathname => /\/en(\/(index\.html)?)?$/.test(pathname || '');
// === Smalruby: End of English editor entry ===

/**
 * look for language setting in the browser. Check against supported locales.
 * If there's a parameter in the URL, override the browser setting
 * @param {Array.string} supportedLocales An array of supported locale codes.
 * @returns {string} the preferred locale
 */
const detectLocale = supportedLocales => {
    let locale = 'en'; // default
    // === Smalruby: Start of case-insensitive locale matching ===
    const browserLocale = window.navigator.userLanguage || window.navigator.language;
    // try to set locale from browserLocale
    const browserMatch = findSupportedLocale(supportedLocales, browserLocale) ||
        findSupportedLocale(supportedLocales, browserLocale.split('-')[0]);
    if (browserMatch) {
        locale = browserMatch;
    }
    // === Smalruby: End of case-insensitive locale matching ===

    // === Smalruby: Start of English editor entry ===
    // The English page of the editor (`/en/`, docs/seo/README.md) shows English unless `?locale=` says otherwise,
    // even when the browser is Japanese.
    if (isEnglishEditorPath(location.pathname)) {
        locale = 'en';
    }
    // === Smalruby: End of English editor entry ===

    const queryParams = queryString.parse(location.search);
    // Flatten potential arrays and remove falsy values
    const potentialLocales = [].concat(queryParams.locale, queryParams.lang).filter(l => l);
    if (!potentialLocales.length) {
        return locale;
    }

    // === Smalruby: Start of case-insensitive locale matching ===
    const urlLocale = findSupportedLocale(supportedLocales, potentialLocales[0]);
    if (urlLocale) {
        return urlLocale;
    }
    // === Smalruby: End of case-insensitive locale matching ===

    return locale;
};

export {
    detectLocale
};
