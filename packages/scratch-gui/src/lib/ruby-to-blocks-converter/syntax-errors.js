// === Smalruby: This file is Smalruby-specific (the syntax errors of prism at their lines and columns) ===

const NEWLINE = 10;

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
    const lineStarts = [0];
    bytes.forEach((byte, i) => byte === NEWLINE && lineStarts.push(i + 1));
    return prismErrors.map(({ message, location: { startOffset } }) => {
        // Only the line of the error is decoded: a code with a forgotten quote has hundreds of errors.
        const line = lineStarts.filter((start) => start <= startOffset).length;
        const column = decoder.decode(bytes.subarray(lineStarts[line - 1], startOffset)).length;
        return { message, line, column };
    });
};

export { syntaxErrorsOf };
