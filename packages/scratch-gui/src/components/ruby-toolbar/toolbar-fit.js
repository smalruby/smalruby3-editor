/**
 * How many parts of the toolbar leave it, because the toolbar is wider than its column.
 *
 * The parts leave one by one, in this order, while the toolbar still does not fit:
 * 1. The switch of the run counts and the trace of the Japanese tab (Issue #4651): a switch item of the ⋯ menu.
 *    It goes first, so that the parts that were there before it stay where they were in the lessons that do not
 *    use it (Issue #5127).
 * 2. The middle part: the rules of the problem in the Japanese tab (Issue #3556) and the sprite selector in
 *    the Ruby tab (Issue #4326), where it is the first and only one.
 *    - Japanese tab: beside a middle or large stage on a 1024px screen (an iPad held sideways), the rules show
 *      as letters in the green band over the editor, and 「問題の約束を変える…」 is the first item of the ⋯ menu.
 *    - Ruby tab: on a 768px iPad held upright, the sprites are chosen from the sprite pane beside the stage.
 * 3. The switch of the line numbers and the rules of the Japanese tab (Issue #4345): on a 768px iPad held
 *    upright, it is a switch item of the ⋯ menu, under 「問題の約束を変える…」.
 * 4. The switch of the auto-correct of the Japanese tab (Issue #4651), a switch item of ⋯ as well: on a 768px
 *    iPad held upright, while 「1 行進める」 is shown.
 * The phones move the same parts in the same order (Issue #4671).
 *
 * The toolbar is measured with the next part in it (`scrollWidth`); the width is remembered while the part is
 * out, and the part comes back when the toolbar is that wide again. The last part out comes back first.
 * @param {object} state - The state and the measures of the toolbar.
 * @param {number} state.level - How many parts are out of the toolbar now.
 * @param {number} state.max - How many parts can leave the toolbar.
 * @param {number} state.scrollWidth - The width of the contents of the toolbar.
 * @param {number} state.clientWidth - The width of the toolbar.
 * @param {number[]} state.fullWidths - The width of the contents with each part out, remembered while it is out.
 * @returns {{level: number, fullWidths: number[]}} How many parts are out, and the widths to remember.
 */
const nextFitLevel = ({ level, max, scrollWidth, clientWidth, fullWidths }) => {
    if (level > 0 && clientWidth >= fullWidths[level - 1]) {
        return { level: level - 1, fullWidths: fullWidths.slice(0, level - 1) };
    }
    // scrollWidth and clientWidth are rounded, so a pixel of difference is no overflow.
    if (level < max && scrollWidth > clientWidth + 1) {
        return { level: level + 1, fullWidths: [...fullWidths.slice(0, level), scrollWidth] };
    }
    return { level, fullWidths };
};

/**
 * How many parts can leave the toolbar.
 * @param {object} screen - What the toolbar is shown in.
 * @param {boolean} screen.dnclMode - Whether it is the toolbar of the Japanese tab.
 * @returns {number} The number of the parts.
 */
const maxFitLevel = ({ dnclMode }) => (dnclMode ? 4 : 1);

export { maxFitLevel, nextFitLevel };
