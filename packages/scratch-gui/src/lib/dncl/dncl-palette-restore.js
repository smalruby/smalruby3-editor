import { SMALRUBY_CONSOLE_EXTENSION_ID } from '../smalruby-console.js';

/**
 * The place of the palette of the Code tab before the Japanese tab was opened, to put it back
 * when the student leaves the Japanese tab without making anything
 * (docs/design-system/textbook-layout.md の「何もせずに戻ったら日本語モードを抜ける」).
 *
 * The Japanese mode adds the console extension, and adding an extension scrolls the palette to
 * it: the place is kept as the category and how far into it the palette was scrolled, so that
 * it holds when the categories after it change.
 */

/**
 * The place of the palette to keep.
 * @param {object} place - The palette now.
 * @param {?string} place.categoryName - The selected category.
 * @param {number} place.categoryTop - The top of the category in the flyout (unscaled).
 * @param {number} place.viewTop - The top of the view of the flyout (scaled).
 * @param {number} place.scale - The scale of the flyout.
 * @returns {?{categoryName: string, offsetWithinCategory: number}} The place, or null.
 */
const paletteSnapshotOf = ({ categoryName, categoryTop, viewTop, scale }) => {
    if (!categoryName) return null;
    return { categoryName, offsetWithinCategory: viewTop - (categoryTop || 0) * scale };
};

/**
 * Where to scroll the flyout to put the kept place back.
 * @param {?object} snapshot - The place of `paletteSnapshotOf`.
 * @param {object} now - The palette now.
 * @param {?number} now.categoryTop - The top of the kept category now (unscaled), or null when gone.
 * @param {number} now.scale - The scale of the flyout.
 * @returns {?number} The Y to scroll to, or null to leave the palette as it is.
 */
const paletteScrollYOf = (snapshot, { categoryTop, scale }) => {
    if (!snapshot || typeof categoryTop !== 'number') return null;
    return categoryTop * scale + snapshot.offsetWithinCategory;
};

/**
 * The category the place of the palette is kept against. Just opened, reloaded or with the display
 * reset, no category is selected yet although the palette shows the first one: keep the place against
 * the first category then, or the place is not kept and the palette runs off to the console.
 * @param {object} palette - The palette now.
 * @param {?string} palette.selectedName - The selected category, if any.
 * @param {?string} palette.firstName - The first category of the palette, if any.
 * @returns {?string} The category to keep the place against, or null.
 */
const paletteCategoryToKeep = ({ selectedName, firstName }) => selectedName || firstName || null;

/**
 * Whether adding an extension scrolls the palette to it. The Japanese mode adds the console by itself
 * (the student did not choose it): that must not move the palette of the Code tab.
 * @param {object} added - The added extension.
 * @param {string} added.extensionId - The id of the extension.
 * @param {boolean} added.dnclMode - Whether the Japanese mode is on.
 * @returns {boolean} Whether to scroll the palette to the extension.
 */
const scrollsToAddedExtension = ({ extensionId, dnclMode }) =>
    !(dnclMode && extensionId === SMALRUBY_CONSOLE_EXTENSION_ID);

export { paletteCategoryToKeep, paletteScrollYOf, paletteSnapshotOf, scrollsToAddedExtension };
