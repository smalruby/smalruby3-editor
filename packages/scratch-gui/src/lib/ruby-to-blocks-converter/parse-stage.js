// === Smalruby: This file is Smalruby-specific (the parse stage, docs/ruby-editor/converter-stages.md) ===
import { findMissingEnd } from './missing-end-finder';
import { parentIndexOf } from './node-walk';
import { isMissingEndError } from './prism-error-translator';
import { unwrapWithoutScreenRefreshDefs } from './screen-refresh-defs';

/**
 * The parse stage: the index of the source and the tree of prism. Mixed into
 * RubyToBlocksConverter.prototype by `stages.js`.
 * @type {object}
 */
const ParseStage = {
    /**
     * The first half of the parse stage: the index of the source (byte → character), which the
     * locations of the errors of every stage read.
     * @param {string} code - The Ruby code.
     */
    _indexSource(code) {
        this._context.sourceCode = code;
        this._buildByteToCharMap();
    },

    /**
     * The parse stage: parse the code with prism. A syntax error is translated and put in `errors`.
     * @param {object} prism - The loaded prism.
     * @param {string} code - The Ruby code.
     * @returns {object|null} The result of prism, or null when the code has syntax errors.
     */
    _parse(prism, code) {
        const parseResult = prism.parse(code);
        if (parseResult.errors.length > 0) {
            // prism puts a missing `end` on the outermost `do`. Find the opener whose `end` is
            // missing from the indent, and say it on its line once, in place of prism's errors.
            const missingEnd = parseResult.errors.some((e) => isMissingEndError(e.message))
                ? findMissingEnd(code)
                : null;
            if (missingEnd) {
                this._context.errors.push(
                    this._toErrorAnnotation(
                        missingEnd.line,
                        missingEnd.column,
                        this._prismErrorTranslator.missingEndAt(missingEnd.line, missingEnd.keyword),
                    ),
                );
            }
            parseResult.errors.forEach((e) => {
                if (missingEnd && isMissingEndError(e.message)) return;
                const translatedMessage = this._prismErrorTranslator.translate(e.message);
                // Prism error locations have startOffset (byte-based) but not startLine/startColumn.
                // Compute line/column from the byte offset using our byte→char mapping.
                const loc = this._getLoc({ location: e.location });
                const error = this._toErrorAnnotation(loc.line, loc.column, translatedMessage);
                // Two messages of prism at one place (`unexpected ')', expecting end-of-input` and
                // `unexpected ')', ignoring it`) may be translated to the same one. Say it once.
                const isSaid = this._context.errors.some(
                    ({ row, column, text }) => row === error.row && column === error.column && text === error.text,
                );
                if (!isSaid) this._context.errors.push(error);
            });
            return null;
        }
        this._context.rootNode = parseResult.value; // Save root node for line mapping
        // `without_screen_refresh def foo` becomes the `def`; the `def`s are kept (issue #2114).
        this._context.warpDefNodes = unwrapWithoutScreenRefreshDefs(parseResult.value);
        // The parent of each node, made after the tree is changed: an error and the comments go up
        // from a node by it, not down again from the root.
        this._context.parentOfNode = parentIndexOf(parseResult.value);
        return parseResult;
    },
};

export default ParseStage;
