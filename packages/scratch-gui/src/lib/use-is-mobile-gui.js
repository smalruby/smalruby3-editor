import { DISPLAY_MODE_DESKTOP, DISPLAY_MODE_MOBILE } from './settings/display-mode/index.js';
import { detectDisplayMode } from './settings/display-mode/persistence.js';
import useDisplayMode from './use-display-mode.js';
import useIsNarrowScreen, { NARROW_SCREEN_QUERY } from './use-is-narrow-screen.js';

/**
 * Whether the phone screen (MobileGui) is shown: the display mode chosen by the user wins
 * (`desktop` → PC screen, `mobile` → phone screen), and `auto` follows the narrow-screen query (#865).
 * The one rule ResponsiveGui and the sentences that name a menu (the classroom ones and the computer
 * file alerts) share, so they never disagree (#4387, #4630).
 * @param {string} displayMode - DISPLAY_MODE_AUTO | DISPLAY_MODE_DESKTOP | DISPLAY_MODE_MOBILE
 * @param {boolean} isNarrow - whether the viewport matches NARROW_SCREEN_QUERY
 * @returns {boolean} true when the phone screen is shown
 */
const isMobileGuiShown = (displayMode, isNarrow) => {
    if (displayMode === DISPLAY_MODE_DESKTOP) return false;
    if (displayMode === DISPLAY_MODE_MOBILE) return true;
    return Boolean(isNarrow);
};

/**
 * Whether the phone screen is shown right now (outside React, e.g. when a submit fails).
 * @returns {boolean} true when the phone screen is shown
 */
const isMobileGuiNow = () =>
    isMobileGuiShown(
        detectDisplayMode(),
        typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia(NARROW_SCREEN_QUERY).matches,
    );

/**
 * Hook: whether the phone screen is shown, following the display mode and the viewport.
 * @returns {boolean} true when the phone screen is shown
 */
const useIsMobileGui = () => isMobileGuiShown(useDisplayMode(), useIsNarrowScreen());

export default useIsMobileGui;
export { isMobileGuiNow, isMobileGuiShown };
