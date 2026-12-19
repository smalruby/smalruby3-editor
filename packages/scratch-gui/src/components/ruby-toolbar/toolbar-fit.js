/**
 * Whether the middle part of the toolbar leaves it, because the toolbar is wider than its column.
 *
 * The middle part is the rules of the problem in the Japanese tab (Issue #3556) and the sprite selector in
 * the Ruby tab (Issue #4326):
 * - Japanese tab: beside a middle or large stage on a 1024px screen (an iPad held sideways), the rules show
 *   as letters in the green band over the editor, and 「問題の約束を変える…」 is the first item of the ⋯ menu.
 * - Ruby tab: on a 768px iPad held upright, the sprites are chosen from the sprite pane beside the stage.
 *
 * The toolbar is measured with the middle part in it (`scrollWidth`); the width is remembered while the part
 * is out, and it comes back when the toolbar is that wide again.
 * @param {object} state - The state and the measures of the toolbar.
 * @param {boolean} state.out - Whether the middle part is out of the toolbar now.
 * @param {number} state.scrollWidth - The width of the contents of the toolbar.
 * @param {number} state.clientWidth - The width of the toolbar.
 * @param {number} state.fullWidth - The width of the contents with the middle part, remembered while it is out.
 * @returns {{out: boolean, fullWidth: number}} Whether the middle part is out, and the width to remember.
 */
const nextMiddleOut = ({ out, scrollWidth, clientWidth, fullWidth }) => {
    if (out) {
        if (clientWidth >= fullWidth) return { out: false, fullWidth: 0 };
        return { out: true, fullWidth };
    }
    // scrollWidth and clientWidth are rounded, so a pixel of difference is no overflow.
    if (scrollWidth > clientWidth + 1) return { out: true, fullWidth: scrollWidth };
    return { out: false, fullWidth: 0 };
};

export { nextMiddleOut };
