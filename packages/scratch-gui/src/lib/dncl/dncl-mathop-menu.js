// === Smalruby: This file is Smalruby-specific (DNCL menu of operator_mathop) ===

/**
 * The choices of "数学の関数" (operator_mathop) the Japanese writes: 絶対値 / 切り捨て / 切り上げ /
 * 平方根 (./ja-notation-table.js). In the Japanese mode the menu has only these, so a block of the
 * palette cannot be made into one the Japanese tab refuses (`sin` and so on, #2640,
 * docs/dncl/policy.md, "誤りの出ない作り").
 */
const DNCL_MATHOP_OPERATORS = ['abs', 'floor', 'ceiling', 'sqrt'];

let narrowed = false;

/**
 * Turn the narrowing of the menu on or off (the Japanese mode, containers/blocks.jsx).
 * @param {boolean} on - Whether the Japanese mode is on.
 */
const setDnclMathopMenuNarrowed = (on) => {
    narrowed = Boolean(on);
};

/**
 * The choices of the menu the Japanese writes, in the order of the menu.
 * @param {Array<Array>} options - The options of the dropdown (`[label, value]`).
 * @returns {Array<Array>} The options kept.
 */
const narrowMathopOptions = (options) =>
    options.filter((option) => Array.isArray(option) && DNCL_MATHOP_OPERATORS.includes(option[1]));

const INSTALLED = Symbol('smalrubyDnclMathopMenu');

/**
 * Narrow the menu of operator_mathop in the Japanese mode.
 *
 * Only the menu that opens is narrowed (`getOptions(false)`, which `dropdownCreate` uses). The
 * value check and the label of the block use the cached options (`getOptions(true)`), which keep
 * every choice: a project with `sin` is still `sin` in the Japanese mode, not changed silently
 * into `abs` (docs/dncl/policy.md). The Japanese tab then says the block cannot be written.
 * The options stay static, so the flyout keeps recycling the block.
 * @param {object} ScratchBlocks - The ScratchBlocks.
 */
const installDnclMathopMenu = (ScratchBlocks) => {
    const definition = ScratchBlocks.Blocks && ScratchBlocks.Blocks.operator_mathop;
    if (!definition || definition.init[INSTALLED]) return;
    const init = definition.init;
    /**
     * The init of the block, with the menu narrowed in the Japanese mode.
     * @this {object} The block.
     */
    const narrowingInit = function () {
        init.call(this);
        // genai-block-diff.js calls the init with a stand-in that has no fields.
        if (typeof this.getField !== 'function') return;
        const field = this.getField('OPERATOR');
        if (!field) return;
        const getOptions = field.getOptions;
        field.getOptions = (useCache) => {
            const options = getOptions.call(field, useCache);
            return narrowed && !useCache ? narrowMathopOptions(options) : options;
        };
    };
    narrowingInit[INSTALLED] = true;
    definition.init = narrowingInit;
};

export { DNCL_MATHOP_OPERATORS, installDnclMathopMenu, narrowMathopOptions, setDnclMathopMenuNarrowed };
