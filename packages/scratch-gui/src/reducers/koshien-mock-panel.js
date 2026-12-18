// The practice game of the Smalruby Koshien extension in the right column
// (docs/design-system/code-tab.md「甲子園の練習ゲームの右の列」, #3640).
// `loaded` follows the VM (containers/koshien-mock-panel.jsx), `stageShown` is what the person chose:
// the strip under the game shows the stage and the sprites, the button next to `>_` brings the game back.
import { JAPANESE_TAB_INDEX } from './editor-tab';
import { isStuduinoMode } from './studuino-mode';

const HIDE_KOSHIEN_STAGE = 'scratch-gui/koshien-mock-panel/HIDE_STAGE';
const SHOW_KOSHIEN_STAGE = 'scratch-gui/koshien-mock-panel/SHOW_STAGE';
const SET_KOSHIEN_LOADED = 'scratch-gui/koshien-mock-panel/SET_LOADED';
// the button next to `>_` and the menu: the game in place of the console too (reducers/smalruby-console.js)
const SHOW_KOSHIEN_GAME = 'scratch-gui/koshien-mock-panel/SHOW_GAME';
// the `>_` button (reducers/smalruby-console.js): the game comes first, so closing the console brings it back
const CONSOLE_TOGGLE = 'scratch-gui/smalruby-console/TOGGLE';
// the strip under the console (reducers/smalruby-console.js `setSmalrubyConsoleVisible` with `showStage`): it hides
// the console for the stage and the sprites, so the stage is shown, not the game (#4199)
const CONSOLE_SET_VISIBLE = 'scratch-gui/smalruby-console/SET_VISIBLE';

const initialState = {
    // the koshien extension is loaded: the right column shows the practice game
    loaded: false,
    // the stage and the sprites are shown in place of the practice game
    stageShown: false,
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case HIDE_KOSHIEN_STAGE:
        case SHOW_KOSHIEN_GAME:
            if (!state.stageShown) return state;
            return { ...state, stageShown: false };
        case SHOW_KOSHIEN_STAGE:
            if (state.stageShown) return state;
            return { ...state, stageShown: true };
        case CONSOLE_TOGGLE:
            if (!state.stageShown) return state;
            return { ...state, stageShown: false };
        case CONSOLE_SET_VISIBLE:
            if (action.visible || !action.koshienGame || !action.showStage || state.stageShown) return state;
            return { ...state, stageShown: true };
        case SET_KOSHIEN_LOADED: {
            const loaded = Boolean(action.loaded);
            if (state.loaded === loaded) return state;
            // the next time the extension is loaded, the game is shown first
            return { ...state, loaded, stageShown: false };
        }
        default:
            return state;
    }
};

/**
 * Shows the practice game in the right column (in place of the stage and the sprites).
 * @returns {object} action
 */
const hideKoshienStage = function () {
    return { type: HIDE_KOSHIEN_STAGE };
};

/**
 * Shows the practice game in the right column in place of the console too (the button next to `>_` and the
 * menu of the koshien): reducers/smalruby-console.js hides the console.
 * @returns {object} action
 */
const showKoshienGame = function () {
    return { type: SHOW_KOSHIEN_GAME };
};

/**
 * Shows the stage and the sprites in place of the practice game.
 * @returns {object} action
 */
const showKoshienStage = function () {
    return { type: SHOW_KOSHIEN_STAGE };
};

/**
 * Whether the koshien extension is loaded (containers/koshien-mock-panel.jsx follows the VM).
 * @param {boolean} loaded - True when it is loaded.
 * @returns {object} action
 */
const setKoshienLoaded = function (loaded) {
    return { type: SET_KOSHIEN_LOADED, loaded };
};

const panelState = (state) => state.scratchGui.koshienMockPanel || initialState;

/**
 * Whether the koshien extension is loaded.
 * @param {object} state - The redux state.
 * @returns {boolean} True when it is loaded.
 */
const isKoshienLoaded = (state) => Boolean(panelState(state).loaded);

/**
 * Whether the practice game can be shown in the right column: the extension is loaded, not in the Japanese
 * tab (its column is always the console), not in the Studuino mode (the practice board), and not in the full
 * screen or the player. The button next to `>_` is shown then.
 * @param {object} state - The redux state.
 * @returns {boolean} True when the game can be shown.
 */
const isKoshienGameAvailable = (state) => {
    const gui = state.scratchGui;
    if (!gui || !isKoshienLoaded(state)) return false;
    if (gui.editorTab && gui.editorTab.activeTabIndex === JAPANESE_TAB_INDEX) return false;
    if (gui.studuinoMode && isStuduinoMode(state)) return false;
    const mode = gui.mode || {};
    return !mode.isFullScreen && !mode.isPlayerOnly;
};

/**
 * Whether the right column is in the form of the koshien practice game (the game, or the stage the strip
 * showed): the game can be shown (`isKoshienGameAvailable`) and the console is not shown (the console alone).
 * @param {object} state - The redux state.
 * @returns {boolean} True when the column is in the form of the practice game.
 */
const isKoshienColumnActive = (state) => {
    if (!isKoshienGameAvailable(state)) return false;
    const consoleState = state.scratchGui.smalrubyConsole;
    return !(consoleState && consoleState.visible);
};

/**
 * Whether the practice game fills the right column (the stage is hidden behind it: containers/stage.jsx).
 * @param {object} state - The redux state.
 * @returns {boolean} True when the game is in the column.
 */
const isKoshienGameInColumn = (state) => isKoshienColumnActive(state) && !panelState(state).stageShown;

export {
    reducer as default,
    initialState as koshienMockPanelInitialState,
    hideKoshienStage,
    showKoshienStage,
    setKoshienLoaded,
    showKoshienGame,
    SHOW_KOSHIEN_GAME,
    isKoshienLoaded,
    isKoshienColumnActive,
    isKoshienGameAvailable,
    isKoshienGameInColumn,
};
