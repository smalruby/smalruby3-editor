// === Smalruby: This file is Smalruby-specific (badges of the runtime warnings of the Ruby tab) ===
//
// The badge "⚠ count" put on a sprite on the stage and on its item in the sprite list when the
// runtime checks of the Ruby tab warn about it (Issue #2920,
// docs/design-system/components/runtime-warnings.md "ステージの上の印").

/** The most count the badge shows: more is "99+". */
const MOST_SHOWN = 99;
/**
 * How far the anchor of the badge (its center) stays from the edges of the stage, in pixels: at least
 * half of the badge "⚠ 99+" (about 45 x 20, the same at every size of the stage), so the whole badge
 * of a sprite at the edge stays on the stage. The width has a little room for other fonts.
 */
const EDGE_X = 24;
const EDGE_Y = 10;

/**
 * The count of the warnings of each target: the rows of a clone are already told on its sprite.
 * @param {?Array<object>} rows - The rows of the panel of the runtime warnings.
 * @returns {object} The count of each target id (no target without a warning).
 */
const warningCountsOf = (rows) => {
    const counts = {};
    for (const row of rows || []) {
        if (!row.count) continue;
        counts[row.targetId] = (counts[row.targetId] || 0) + row.count;
    }
    return counts;
};

/**
 * The count on the badge.
 * @param {number} count - How many times the checks warned.
 * @returns {string} The count, or "99+" over 99.
 */
const badgeText = (count) => (count > MOST_SHOWN ? `${MOST_SHOWN}+` : String(count));

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/**
 * Where the badge goes on the stage: on the top right corner of the sprite, kept on the stage.
 * @param {object} bounds - The bounds of the sprite in stage units (`renderer.getBounds`).
 * @param {object} stage - The stage.
 * @param {Array<number>} stage.nativeSize - The size of the stage in stage units.
 * @param {number} stage.stageWidth - The width the stage is shown at, in pixels.
 * @param {number} stage.stageHeight - The height the stage is shown at, in pixels.
 * @returns {object} `{left, top}`: the center of the badge, in pixels from the top left of the stage.
 */
const badgePosition = (bounds, { nativeSize, stageWidth, stageHeight }) => {
    const left = (stageWidth / nativeSize[0]) * bounds.right + stageWidth / 2;
    const top = -(stageHeight / nativeSize[1]) * bounds.top + stageHeight / 2;
    return {
        left: Math.round(clamp(left, EDGE_X, stageWidth - EDGE_X)),
        top: Math.round(clamp(top, EDGE_Y, stageHeight - EDGE_Y)),
    };
};

/**
 * Which target the badge of a sprite is put on: the sprite when it is shown, or else its first
 * clone shown (a game often hides the sprite and shows only its clones). The count of the clones
 * is on the badge of their sprite, so a sprite has one badge, not one on each clone. The warnings
 * of the stage are told only on its item in the list.
 * @param {object} runtime - The runtime of the VM.
 * @param {string} targetId - The id of the sprite (not a clone).
 * @returns {?object} The target, or null when nothing of the sprite is shown.
 */
const badgeAnchorOf = (runtime, targetId) => {
    const target = runtime.getTargetById(targetId);
    if (!target || target.isStage) return null;
    if (target.visible) return target;
    return (
        runtime.targets.find((clone) => !clone.isOriginal && clone.sprite === target.sprite && clone.visible) || null
    );
};

/**
 * The count of the warnings of a target, for the badge on its item in the sprite list.
 * @param {object} state - The state of the store.
 * @param {string} targetId - The id of the target.
 * @returns {number} The count (0 without warnings).
 */
const runtimeWarningCountOf = (state, targetId) => {
    const badges = state.scratchGui.rubyRuntimeWarningBadges;
    return (badges && badges.counts[targetId]) || 0;
};

export { badgeAnchorOf, badgePosition, badgeText, runtimeWarningCountOf, warningCountsOf };
