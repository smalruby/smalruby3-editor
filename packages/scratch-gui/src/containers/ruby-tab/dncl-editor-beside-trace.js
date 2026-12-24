// === Smalruby: This file is Smalruby-specific (the editor beside the trace of the Japanese tab) ===
//
// On a phone held sideways the trace of the Japanese tab is beside the editor, which has half of
// the width. The letters and the left margin are smaller there, so the lines of the program are
// read without scrolling sideways (docs/design-system/code-tab.md の「スマホ（横向き）」).
import { DEFAULT_FONT_SIZE, FONT_SIZES } from './constants';

/**
 * The font size beside the trace. One of the sizes of the zoom buttons, so they go on from it.
 */
const BESIDE_TRACE_FONT_SIZE = 12;

/**
 * The font size the editor shows. A size the user chose with the zoom buttons is kept. The browser
 * remembers the size alone, so the default size counts as not chosen unless the caller knows it was.
 * @param {object} view - The view.
 * @param {boolean} view.besideTrace - Whether the trace is beside the editor.
 * @param {?number} view.fontSize - The size the browser remembers.
 * @param {boolean} [view.defaultSizeChosen] - Whether the user zoomed to the default size beside the trace.
 * @returns {number} The font size.
 */
const editorFontSize = ({ besideTrace, fontSize, defaultSizeChosen = false }) => {
    const size = fontSize || DEFAULT_FONT_SIZE;
    if (!besideTrace || size !== DEFAULT_FONT_SIZE || defaultSizeChosen) return size;
    return BESIDE_TRACE_FONT_SIZE;
};

/**
 * The font size after a press of a zoom button.
 * @param {number} shownSize - The size the editor shows.
 * @param {number} direction - 1 to zoom in, -1 to zoom out.
 * @returns {?number} The next size, or null at the end of the sizes.
 */
const zoomedFontSize = (shownSize, direction) => {
    const next =
        direction > 0
            ? FONT_SIZES.find((size) => size > shownSize)
            : FONT_SIZES.filter((size) => size < shownSize).pop();
    return next || null;
};

/**
 * The `showFoldingControls` option of Monaco. The folding marks show under a mouse only, but take
 * 16px of the left margin always, so beside the trace there are none.
 * @param {boolean} besideTrace - Whether the trace is beside the editor.
 * @returns {string} The option (`mouseover` is the default of Monaco).
 */
const editorShowFoldingControls = (besideTrace) => (besideTrace ? 'never' : 'mouseover');

export { BESIDE_TRACE_FONT_SIZE, editorFontSize, editorShowFoldingControls, zoomedFontSize };
