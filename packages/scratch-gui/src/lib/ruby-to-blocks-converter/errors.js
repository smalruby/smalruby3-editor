/**
 * Exception class for RubyToBlocksConverter
 */
class RubyToBlocksConverterError {
    /**
     * @param {object} node - The prism node of the error.
     * @param {string} message - The words of the Ruby tab.
     * @param {?object} [detail] - What the words tell, as data (`kind` and the values, with the names
     *   and the lines of the Ruby), for the Japanese tab to tell it in its own words (issue #4705).
     */
    constructor(node, message, detail = null) {
        this.node = node;
        this.message = message;
        this.detail = detail;
    }
}

export { RubyToBlocksConverterError };
