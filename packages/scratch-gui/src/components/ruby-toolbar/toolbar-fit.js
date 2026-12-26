/**
 * How many steps the toolbar can take (the steps are listed at `nextFitLevel`).
 * @param {boolean} isJapaneseTab - Whether the toolbar is the one of the Japanese tab.
 * @returns {number} The number of the steps.
 */
const maxFitLevel = (isJapaneseTab) => (isJapaneseTab ? 5 : 3);

/**
 * How many steps the toolbar has taken to get narrower, because the toolbar is wider than its column.
 *
 * The parts leave one by one, in this order, while the toolbar still does not fit:
 * 1. The middle part: the rules of the problem in the Japanese tab (Issue #3556) and the sprite selector in
 *    the Ruby tab (Issue #4326).
 *    - Japanese tab: beside a middle or large stage on a 1024px screen (an iPad held sideways), the rules show
 *      as letters in the green band over the editor, and 「問題の約束を変える…」 is the first item of the ⋯ menu.
 *    - Ruby tab: on a 768px iPad held upright, the sprites are chosen from the sprite pane beside the stage.
 * 2. A switch, a switch item of the ⋯ menu then.
 *    - Japanese tab (Issue #4345): the line numbers and the rules, under 「問題の約束を変える…」, on a 768px iPad
 *      held upright.
 *    - Ruby tab (Issue #4881): 「自動置換」, during a lesson on that iPad, when the toolbar has 「命令一覧」 too.
 * 3. Japanese tab only (Issue #4651): the switch of the run counts and the trace, a switch item of ⋯ as well. The
 *    phones move the same parts in the same order (Issue #4671): a 667px phone held sideways needs this one.
 * 4. (3 in the Ruby tab) No part: the spaces between the parts get narrow (the longer words of ja-Hira on an
 *    iPad held upright).
 * 5. Japanese tab only (Issue #4651, #4888): 「自動置換」, the last switch item of ⋯ (ja-Hira on a 744px iPad mini
 *    held upright, and windows about as narrow). The spaces stay narrow.
 *
 * The toolbar is measured with the next part in it (`scrollWidth`); the width is remembered while the part is
 * out, and the part comes back when the toolbar is that wide again. The last part out comes back first.
 * @param {object} state - The state and the measures of the toolbar.
 * @param {number} state.level - How many steps the toolbar has taken now.
 * @param {number} state.max - How many steps the toolbar can take.
 * @param {number} state.scrollWidth - The width of the contents of the toolbar.
 * @param {number} state.clientWidth - The width of the toolbar.
 * @param {number[]} state.fullWidths - The width of the contents before each step, remembered until it is undone.
 * @returns {{level: number, fullWidths: number[]}} How many steps are taken, and the widths to remember.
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

export { maxFitLevel, nextFitLevel };
