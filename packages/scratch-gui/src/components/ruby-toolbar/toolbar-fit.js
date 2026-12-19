/**
 * Whether the rules of the problem leave the toolbar of the Japanese tab (Issue #3556).
 *
 * Beside a middle or large stage on a 1024px screen (an iPad held sideways), the toolbar with the rules
 * of the problem is wider than its column. Then the rules show as letters in the green band over the
 * editor, and 「問題の約束を変える…」 is the first item of the ⋯ menu. The toolbar is measured with the
 * rules in it (`scrollWidth`); the width is remembered while they are out, and they come back when the
 * toolbar is that wide again.
 *
 * The Ruby tab uses the same measure for its sprite selector in the middle (Issue #4326, a 768px iPad held
 * upright): the selector leaves the toolbar, and the sprites are chosen from the sprite pane beside the stage.
 * There "the rules" below read as the sprite selector.
 * @param {object} state - The state and the measures of the toolbar.
 * @param {boolean} state.inMenu - Whether the rules are out of the toolbar now.
 * @param {number} state.scrollWidth - The width of the contents of the toolbar.
 * @param {number} state.clientWidth - The width of the toolbar.
 * @param {number} state.fullWidth - The width of the contents with the rules, remembered while they are out.
 * @returns {{inMenu: boolean, fullWidth: number}} Whether the rules are out, and the width to remember.
 */
const nextRulesInMenu = ({ inMenu, scrollWidth, clientWidth, fullWidth }) => {
    if (inMenu) {
        if (clientWidth >= fullWidth) return { inMenu: false, fullWidth: 0 };
        return { inMenu: true, fullWidth };
    }
    // scrollWidth and clientWidth are rounded, so a pixel of difference is no overflow.
    if (scrollWidth > clientWidth + 1) return { inMenu: true, fullWidth: scrollWidth };
    return { inMenu: false, fullWidth: 0 };
};

export { nextRulesInMenu };
