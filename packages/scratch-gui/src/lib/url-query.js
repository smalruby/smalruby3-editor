// === Smalruby: This file is Smalruby-specific (replacement for the query-string package) ===
/**
 * @file
 * Parse and build URL query strings without the `query-string` package.
 *
 * upstream scratch-gui pins `query-string@5.1.1`, which depends on `decode-uri-component@0.2.x`.
 * Both have a DoS advisory on malformed `%xx` escapes, and the fixed versions are ESM-only majors.
 * These helpers keep the result shape that the callers expect from `query-string@5`
 * (a repeated key becomes an array, a key without `=` becomes `null`) and decode through the
 * browser's `URLSearchParams`, which never throws on malformed escapes (a lone `%` stays as is,
 * and an invalid UTF-8 sequence becomes U+FFFD).
 * See docs/adr/0009-replace-query-string-with-url-search-params.ja.md.
 */

/**
 * Decode one `key=value` pair with `URLSearchParams` (`+` is a space, bad escapes never throw).
 * @param {string} pair A single pair without `&`.
 * @returns {Array.<string>} The decoded key and value.
 */
const decodePair = (pair) => {
    const entry = new URLSearchParams(pair).entries().next().value;
    return entry || ['', ''];
};

/**
 * Parse a query string such as `location.search`.
 * @param {string} query The query string, with or without a leading `?`, `#` or `&`.
 * @returns {object} An object without a prototype. A repeated key becomes an array of values
 * in order, and a key without `=` has the value `null`.
 */
const parseQueryString = (query) => {
    const result = Object.create(null);
    if (typeof query !== 'string') return result;
    const trimmed = query.trim().replace(/^[?#&]/, '');
    if (!trimmed) return result;

    trimmed.split('&').forEach((pair) => {
        if (!pair) return;
        const [key, decodedValue] = decodePair(pair);
        const value = pair.includes('=') ? decodedValue : null;
        if (!Object.prototype.hasOwnProperty.call(result, key)) {
            result[key] = value;
        } else if (Array.isArray(result[key])) {
            result[key].push(value);
        } else {
            result[key] = [result[key], value];
        }
    });
    return result;
};

/**
 * Encode like `encodeURIComponent`, and also escape `!'()*` (RFC 3986).
 * @param {string} value The text to encode.
 * @returns {string} The encoded text.
 */
const strictEncode = (value) =>
    encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * Build a query string (without a leading `?`) from an object.
 * Keys are sorted. `undefined` values are skipped, `null` writes the key alone,
 * and an array repeats the key for each value.
 * @param {object} params The parameters.
 * @returns {string} The query string.
 */
const stringifyQueryString = (params) =>
    Object.keys(params)
        .sort()
        .flatMap((key) => {
            const value = params[key];
            if (typeof value === 'undefined') return [];
            const values = Array.isArray(value) ? value : [value];
            return values
                .filter((v) => typeof v !== 'undefined')
                .map((v) => (v === null ? strictEncode(key) : `${strictEncode(key)}=${strictEncode(String(v))}`));
        })
        .join('&');

/**
 * Drop-in for the `query-string` default export, so that upstream files only swap the import
 * and keep calling `queryString.parse` / `queryString.stringify`.
 */
const queryString = { parse: parseQueryString, stringify: stringifyQueryString };

export { parseQueryString, stringifyQueryString };
export default queryString;
