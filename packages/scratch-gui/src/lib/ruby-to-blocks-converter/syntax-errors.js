// === Smalruby: This file is Smalruby-specific (the syntax errors of prism at their lines and columns) ===

/**
 * The syntax errors of a code. prism gives only the offset of an error, in bytes of UTF-8.
 * @param {object} prism - The loaded prism.
 * @param {string} code - The Ruby code.
 * @param {Array<object>} [prismErrors] - The errors of prism, if the code is already parsed.
 * @returns {Array<{message: string, line: number, column: number}>} The errors, with the line
 *   (from 1) and the column (in characters, from 0).
 */
const syntaxErrorsOf = (prism, code, prismErrors = prism.parse(code).errors) => {
    if (prismErrors.length === 0) return [];
    const bytes = new TextEncoder().encode(code);
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    return prismErrors.map(({ message, location }) => {
        const before = decoder.decode(bytes.slice(0, location.startOffset)).split('\n');
        return { message, line: before.length, column: before[before.length - 1].length };
    });
};

export { syntaxErrorsOf };
