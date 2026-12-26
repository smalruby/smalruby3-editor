// === Smalruby: This file is Smalruby-specific (DNCL block filter) ===

/**
 * Blocks allowed in DNCL mode: only the blocks the Japanese can write and turn back into the
 * same blocks (docs/dncl/README.md, "関連ブロック").
 *
 * Each entry is a block opcode or prefix pattern (ending with `_`).
 * Prefix patterns match all blocks in that category
 * (e.g., `operator_` matches all operator blocks).
 */
const DNCL_ALLOWED_BLOCKS = [
    // Control: DNCL control flow only
    'control_repeat',
    // "Forever" is `1 == 1 の間繰り返す` (packages/ja-notation/), with no word of its own
    'control_forever',
    'control_if',
    'control_if_else',
    'control_repeat_until',

    // Operators: all
    'operator_',

    // No looks and sensing blocks: 表示する and 【外部からの入力】 are the console only, not
    // "say" and "ask and wait" of the stage (#2623).

    // Console: 表示する and 【外部からの入力】 (docs/dncl/design.md, chapter 5)
    'smalrubyConsole_',

    // Koshien: all, when the project has the extension (#2734). Every block is written in the
    // Japanese (`移動する(…)`, `自分の座標()`, …, ./koshien-ja-notation.js).
    'koshien_',

    // Variables: no "show variable" / "hide variable" (the Japanese has no stage, #2629)
    'data_variable',
    'data_setvariableto',
    'data_changevariableby',

    // Lists: the ones the Japanese writes (`L[i]`, `L に x を追加する`, `要素数(L)`, `含む(L, x)`).
    // No "delete", "delete all", "insert", "item # of", "show list" and "hide list" (#2629).
    'data_listcontents',
    'data_addtolist',
    'data_replaceitemoflist',
    'data_itemoflist',
    'data_lengthoflist',
    'data_listcontainsitem',

    // Procedures (My Blocks): all
    'procedures_definition',
    'procedures_call',
    'procedures_prototype',
    'argument_reporter_string_number',
    'argument_reporter_boolean',
];

/**
 * The extensions whose category the palette of DNCL mode shows (when the project has them):
 * the console (表示する / 入力する, docs/dncl/design.md, chapter 5) and koshien (#2734).
 */
const DNCL_EXTENSIONS = ['smalrubyConsole', 'koshien'];

/**
 * Check if the category of an extension is shown in DNCL mode.
 * @param {string} extensionId - The extension (category) id.
 * @returns {boolean} True if the category is shown.
 */
const isDnclExtension = (extensionId) => DNCL_EXTENSIONS.includes(extensionId);

/**
 * Check if a block opcode is allowed in DNCL mode.
 * @param {string} opcode - The block opcode.
 * @returns {boolean} True if the block is allowed.
 */
const isDnclAllowedBlock = (opcode) =>
    DNCL_ALLOWED_BLOCKS.some((pattern) => {
        if (pattern.endsWith('_')) {
            return opcode.startsWith(pattern);
        }
        return opcode === pattern;
    });

/**
 * Categories that are completely hidden in DNCL mode.
 */
const DNCL_HIDDEN_CATEGORIES = ['motion', 'looks', 'sound', 'events', 'sensing'];

/**
 * Check if a category is hidden in DNCL mode.
 * @param {string} categoryId - The category identifier.
 * @returns {boolean} True if the category should be hidden.
 */
const isDnclHiddenCategory = (categoryId) => DNCL_HIDDEN_CATEGORIES.includes(categoryId);

export {
    DNCL_ALLOWED_BLOCKS,
    DNCL_EXTENSIONS,
    DNCL_HIDDEN_CATEGORIES,
    isDnclAllowedBlock,
    isDnclExtension,
    isDnclHiddenCategory,
};
