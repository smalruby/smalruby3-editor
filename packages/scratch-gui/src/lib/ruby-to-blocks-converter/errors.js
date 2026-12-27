/**
 * Exception class for RubyToBlocksConverter
 */
class RubyToBlocksConverterError {
    /**
     * @param {object} node - The node to mark.
     * @param {string} message - The text of the error.
     * @param {object} [options] - Options.
     * @param {boolean} [options.isGeneric] - Whether the text fits any line that cannot be converted, so that a
     *     cause found in the node is told instead (`method-without-value.js`).
     */
    constructor(node, message, { isGeneric = false } = {}) {
        this.node = node;
        this.message = message;
        this.isGeneric = isGeneric;
    }
}

export { RubyToBlocksConverterError };
