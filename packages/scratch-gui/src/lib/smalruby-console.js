// The entry the other parts of the GUI (the Japanese tab) use to show the
// console of the console extension (docs/extension-smalruby-console/README.md).
import { JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../reducers/editor-tab.js';
import {
    hideDefaultSmalrubyConsole,
    resetSmalrubyConsole,
    showSmalrubyConsoleByDefault,
} from '../reducers/smalruby-console.js';
import { getStageDimensions } from './screen-utils.js';

/** The id of the console extension (scratch-vm `smalrubyConsole`). */
const SMALRUBY_CONSOLE_EXTENSION_ID = 'smalrubyConsole';

/**
 * Show the console in place of the stage, unless the user hid it with the `>_` button.
 * The Japanese tab calls this: the console is the stage of a Japanese program. Only the screen is
 * shown here: the extension is loaded by `loadSmalrubyConsoleExtension`.
 * @param {Function} dispatch - The Redux dispatch.
 */
const showSmalrubyConsole = (dispatch) => {
    dispatch(showSmalrubyConsoleByDefault());
};

/**
 * Whether the console should be shown (unless the user hid it). The console is the stage
 * of the Japanese mode: the Japanese tab shows it, and the other tabs keep it, except the
 * Ruby tab, which gives the stage back. So a reload in the Code tab of the Japanese mode
 * shows the console too (B31). With the koshien practice game, the right column out of the Japanese tab
 * is the game (the console is not shown by itself): only the Japanese tab shows the console (#3741).
 * @param {object} state - The state of the editor.
 * @param {boolean} state.dnclMode - Whether the program is written in Japanese.
 * @param {boolean} [state.dnclModeLocked] - Whether a lesson does not allow the Japanese mode.
 * @param {number} state.activeTabIndex - The active tab.
 * @param {boolean} [state.koshienGame] - Whether the koshien practice game can be the right column (the
 *     extension is loaded, not in the Studuino mode): the Japanese tab shows the console first.
 * @returns {boolean} Whether to show the console.
 */
const shouldShowSmalrubyConsoleByDefault = ({
    dnclMode,
    dnclModeLocked = false,
    activeTabIndex,
    koshienGame = false,
}) =>
    Boolean(dnclMode) &&
    !dnclModeLocked &&
    activeTabIndex !== RUBY_TAB_INDEX &&
    (!koshienGame || activeTabIndex === JAPANESE_TAB_INDEX);

/**
 * What the editor does with the console when the tab, the Japanese mode, the koshien practice game or the
 * editing target changes (containers/ruby-tab.jsx). The editing target changes after a project is loaded (the
 * console comes back then), and when another sprite is chosen. With the koshien practice game, the Japanese
 * tab shows the console when it is opened only: the person may have brought the game back with its button or
 * `>_`, and choosing another sprite must not show the console over it (#4208, #4435).
 * @param {object} state - The state of the editor.
 * @param {boolean} state.showsConsoleByDefault - `shouldShowSmalrubyConsoleByDefault` now.
 * @param {boolean} state.shownBefore - `shouldShowSmalrubyConsoleByDefault` the last time.
 * @param {boolean} [state.koshienGame] - Whether the koshien practice game can be the right column (the
 *     extension is loaded, not in the Studuino mode).
 * @returns {?string} `'show'` (showSmalrubyConsole), `'hideDefault'` (hideDefaultSmalrubyConsoleForKoshien)
 *     or null (nothing).
 */
const defaultSmalrubyConsoleAction = ({ showsConsoleByDefault, shownBefore, koshienGame = false }) => {
    if (showsConsoleByDefault) return koshienGame && shownBefore ? null : 'show';
    return koshienGame ? 'hideDefault' : null;
};

/**
 * Whether the console extension should be loaded: in the Japanese mode, the palette of the Code
 * tab must offer `表示する` and `【外部からの入力】` (the console blocks) even before the program
 * prints or reads (B32, docs/dncl/policy.md の「誤りの出ない作り」).
 * @param {object} state - The state of the editor.
 * @param {boolean} state.dnclMode - Whether the program is written in Japanese.
 * @param {boolean} [state.dnclModeLocked] - Whether a lesson does not allow the Japanese mode.
 * @returns {boolean} Whether to load the console extension.
 */
const shouldLoadSmalrubyConsoleExtension = ({ dnclMode, dnclModeLocked = false }) =>
    Boolean(dnclMode) && !dnclModeLocked;

/**
 * Load the console extension unless it is loaded. Loading adds the category to the palette only:
 * a project saves the extensions its blocks use, so a program that does not print or read keeps
 * the project without the extension.
 * @param {object} vm - The VM.
 * @returns {Promise} Resolved once the extension is loaded.
 */
const loadSmalrubyConsoleExtension = (vm) => {
    const extensionManager = vm && vm.extensionManager;
    if (!extensionManager || extensionManager.isExtensionLoaded(SMALRUBY_CONSOLE_EXTENSION_ID)) {
        return Promise.resolve();
    }
    return extensionManager.loadExtensionURL(SMALRUBY_CONSOLE_EXTENSION_ID);
};

/**
 * Show the stage again in place of the console (the Ruby tab). The next Japanese tab
 * shows the console again, even if the user hid it, except with the koshien practice game (#4435).
 * @param {Function} dispatch - The Redux dispatch.
 * @param {object} [options] - The options.
 * @param {boolean} [options.keepHiddenByUser] - Keep that the user hid the console (`resetSmalrubyConsole`).
 */
const hideSmalrubyConsole = (dispatch, options) => {
    dispatch(resetSmalrubyConsole(options));
};

/**
 * Hide the console the Japanese tab showed, so that the koshien practice game (or the stage the person chose,
 * or the console opened with `>_`) is back when the Japanese tab is left (#3741).
 * @param {Function} dispatch - The Redux dispatch.
 */
const hideDefaultSmalrubyConsoleForKoshien = (dispatch) => {
    dispatch(hideDefaultSmalrubyConsole());
};

/**
 * The console when the Japanese tab was left without making anything and the usual mode comes back
 * (docs/design-system/textbook-layout.md): the stage is shown again, as the Ruby tab does. With the koshien practice
 * game, only the console the Japanese tab showed is hidden: the console the person opened with `>_` stays, and the
 * console the person closed stays closed (#3741, #4435, docs/design-system/code-tab.md「タブを移ったとき」).
 * @param {Function} dispatch - The Redux dispatch.
 * @param {object} [options] - The options.
 * @param {boolean} [options.koshienGame] - Whether the koshien practice game can be the right column (the
 *     extension is loaded, not in the Studuino mode).
 */
const hideSmalrubyConsoleOfUntouchedVisit = (dispatch, { koshienGame = false } = {}) => {
    if (koshienGame) {
        hideDefaultSmalrubyConsoleForKoshien(dispatch);
    } else {
        hideSmalrubyConsole(dispatch);
    }
};

/**
 * The size to give the canvas of the stage. While the console fills the right column of
 * the Japanese tab, the stage is hidden and measures 0×0: the canvas keeps the size of the
 * stage then, since a 0×0 canvas gives an empty thumbnail to a submission or a save.
 * @param {{width: number, height: number}} rect - The measured rectangle of the canvas.
 * @param {string} stageSize - The size of the stage (STAGE_DISPLAY_SIZES).
 * @returns {{width: number, height: number}} The size of the canvas.
 */
const stageCanvasSize = (rect, stageSize) => {
    if (rect.width > 0 && rect.height > 0) return { width: rect.width, height: rect.height };
    const { width, height } = getStageDimensions(stageSize, false);
    return { width, height };
};

export {
    SMALRUBY_CONSOLE_EXTENSION_ID,
    defaultSmalrubyConsoleAction,
    hideDefaultSmalrubyConsoleForKoshien,
    hideSmalrubyConsole,
    hideSmalrubyConsoleOfUntouchedVisit,
    loadSmalrubyConsoleExtension,
    shouldLoadSmalrubyConsoleExtension,
    shouldShowSmalrubyConsoleByDefault,
    showSmalrubyConsole,
    stageCanvasSize,
};
