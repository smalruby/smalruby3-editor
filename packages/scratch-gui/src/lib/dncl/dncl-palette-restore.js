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

export { paletteScrollYOf, paletteSnapshotOf };
