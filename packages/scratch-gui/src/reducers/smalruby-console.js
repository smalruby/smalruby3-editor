// The console of the console extension (docs/extension-smalruby-console/README.md):
// whether the stage shows the console, and the lines it shows. The lines are
// not saved with the project. `hiddenByUser` keeps the console hidden by the user
// (the `>_` button) when the Japanese tab shows it again, after the Code tab (B08).
// the button and the menu of the practice game of the Smalruby Koshien (reducers/koshien-mock-panel.js
// `showKoshienGame`) hide the console too. `shownByDefault` marks the console the Japanese tab showed (not the user):
// leaving the Japanese tab hides it again to bring back the column as before (#3741). The right column follows what
// the person did (#4435): hiding the console in any way (`>_`, the strip under the console, the close button, the
// game's button or menu) is the person hiding it, with the game too, so the Japanese tab does not show it again
// until the person shows it. The strip under the console shows the stage and the sprites (`showStage`, #4199).
import { SHOW_KOSHIEN_GAME } from './koshien-mock-panel';

const SET_VISIBLE = 'scratch-gui/smalruby-console/SET_VISIBLE';
const SHOW_BY_DEFAULT = 'scratch-gui/smalruby-console/SHOW_BY_DEFAULT';
const RESET = 'scratch-gui/smalruby-console/RESET';
const HIDE_DEFAULT = 'scratch-gui/smalruby-console/HIDE_DEFAULT';
const TOGGLE = 'scratch-gui/smalruby-console/TOGGLE';
const ADD_LINE = 'scratch-gui/smalruby-console/ADD_LINE';
const CLEAR = 'scratch-gui/smalruby-console/CLEAR';
const ADD_WARNING = 'scratch-gui/smalruby-console/ADD_WARNING';
const ADD_CHART = 'scratch-gui/smalruby-console/ADD_CHART';

/** The most lines the console keeps: the oldest go first. */
const MAX_CONSOLE_LINES = 1000;

/**
 * What a line is: printed by the program, typed as an answer, a runtime warning of
 * the Japanese mode (docs/dncl/README.md), or a chart the program drew (issue #3694).
 */
const CONSOLE_LINE_KINDS = { output: 'output', input: 'input', warning: 'warning', chart: 'chart' };

const initialState = {
    visible: false,
    hiddenByUser: false,
    // the console was shown by the Japanese tab (SHOW_BY_DEFAULT), not by the user
    shownByDefault: false,
    lines: [],
    // The lines printed while the console was hidden (the button shows how many).
    unread: 0,
};

const reducer = function (state, action) {
    if (typeof state === 'undefined') state = initialState;
    switch (action.type) {
        case SET_VISIBLE: {
            const hiddenByUser = !action.visible;
            if (state.visible === action.visible && state.hiddenByUser === hiddenByUser) return state;
            return {
                ...state,
                visible: action.visible,
                hiddenByUser,
                shownByDefault: false,
                unread: action.visible ? 0 : state.unread,
            };
        }
        case SHOW_BY_DEFAULT:
            if (state.visible || state.hiddenByUser) return state;
            return { ...state, visible: true, shownByDefault: true, unread: 0 };
        case RESET:
            if (!state.visible && !state.hiddenByUser) return state;
            return { ...state, visible: false, hiddenByUser: false, shownByDefault: false };
        case HIDE_DEFAULT:
            if (!state.visible || !state.shownByDefault) return state;
            return { ...state, visible: false, hiddenByUser: false, shownByDefault: false };
        case TOGGLE:
            return {
                ...state,
                visible: !state.visible,
                hiddenByUser: state.visible,
                shownByDefault: false,
                unread: state.visible ? state.unread : 0,
            };
        case ADD_LINE: {
            const lines = [...state.lines, { text: action.text, kind: action.kind }];
            if (lines.length > MAX_CONSOLE_LINES) lines.splice(0, lines.length - MAX_CONSOLE_LINES);
            return { ...state, lines, unread: state.visible ? 0 : state.unread + 1 };
        }
        case ADD_WARNING: {
            // The same warning (the same check on the same line) is one row in a run: it is
            // counted again instead of added (D3). The lines are cleared when a run starts.
            const index = state.lines.findIndex(
                (line) => line.kind === CONSOLE_LINE_KINDS.warning && line.key === action.warning.key,
            );
            if (index >= 0) {
                const lines = state.lines.slice();
                lines[index] = { ...lines[index], count: lines[index].count + action.warning.count };
                return { ...state, lines };
            }
            const { key, text, line, label, count } = action.warning;
            const lines = [...state.lines, { text, kind: CONSOLE_LINE_KINDS.warning, key, line, label, count }];
            if (lines.length > MAX_CONSOLE_LINES) lines.splice(0, lines.length - MAX_CONSOLE_LINES);
            return { ...state, lines, unread: state.visible ? 0 : state.unread + 1 };
        }
        case ADD_CHART: {
            const lines = [...state.lines, { text: '', kind: CONSOLE_LINE_KINDS.chart, chart: action.chart }];
            if (lines.length > MAX_CONSOLE_LINES) lines.splice(0, lines.length - MAX_CONSOLE_LINES);
            return { ...state, lines, unread: state.visible ? 0 : state.unread + 1 };
        }
        case SHOW_KOSHIEN_GAME:
            // the person chose the game over the console (#4435)
            if (!state.visible) return state;
            return { ...state, visible: false, hiddenByUser: true, shownByDefault: false };
        case CLEAR:
            if (state.lines.length === 0 && state.unread === 0) return state;
            return { ...state, lines: [], unread: 0 };
        default:
            return state;
    }
};

/**
 * Show or hide the console in place of the stage, as the user asks (the close button,
 * or the program waiting for an answer in the Japanese tab). Hiding it keeps it hidden by the user (B08, #4435).
 * @param {boolean} visible - Whether to show it.
 * @param {object} [options] - The options.
 * @param {boolean} [options.koshienGame] - Whether the koshien practice game can be the right column (the
 *     Japanese tab too, #4208): with `showStage`, the stage is shown in place of the game.
 * @param {boolean} [options.showStage] - Hiding the console for the stage and the sprites (the strip under the
 *     console): with the koshien practice game, the stage is shown in place of the game
 *     (reducers/koshien-mock-panel.js, #4199).
 * @returns {object} The action.
 */
const setSmalrubyConsoleVisible = (visible, { koshienGame = false, showStage = false } = {}) => ({
    type: SET_VISIBLE,
    visible: Boolean(visible),
    koshienGame: Boolean(koshienGame),
    showStage: Boolean(showStage),
});

/**
 * Show the console unless the user hid it. The Japanese tab shows it (the console is
 * the stage of a Japanese program), each time it is opened.
 * @returns {object} The action.
 */
const showSmalrubyConsoleByDefault = () => ({ type: SHOW_BY_DEFAULT });

/**
 * Hide the console and forget that the user hid it: the Ruby tab gives the stage back,
 * and the next Japanese tab shows the console again. With the koshien practice game, the Ruby tab uses
 * `hideDefaultSmalrubyConsole` instead (lib/smalruby-console.js `hideSmalrubyConsole`, #4732).
 * @returns {object} The action.
 */
const resetSmalrubyConsole = () => ({ type: RESET });

/**
 * Hide the console if the Japanese tab showed it (not the user), as if it had not been shown: the
 * koshien practice game comes back when the Japanese tab is left (#3741). The console the user showed
 * with `>_` stays, and the console the user closed stays closed (in the Ruby tab too, #4435, #4732).
 * @returns {object} The action.
 */
const hideDefaultSmalrubyConsole = () => ({ type: HIDE_DEFAULT });

/**
 * Show the console if hidden, hide it if shown (the button on the stage header). Hiding it keeps it hidden by
 * the user (B08), with the koshien practice game too (#4435): the column is then the game or the stage the person
 * chose before (reducers/koshien-mock-panel.js).
 * @returns {object} The action.
 */
const toggleSmalrubyConsole = () => ({ type: TOGGLE });

/**
 * Add a line to the console.
 * @param {string} text - The line.
 * @param {string} [kind] - `output` (printed) or `input` (typed as an answer).
 * @returns {object} The action.
 */
const addSmalrubyConsoleLine = (text, kind = CONSOLE_LINE_KINDS.output) => ({
    type: ADD_LINE,
    text: String(text),
    kind,
});

/**
 * Add a runtime warning of the Japanese mode, or count it again when its row is there.
 * @param {object} warning - The warning.
 * @param {string} warning.key - The key of the row (the check and the line).
 * @param {string} warning.text - The words.
 * @param {?number} [warning.line] - The line of the editor (null when not known).
 * @param {?string} [warning.label] - The line number as the editor shows it, like `(4)`.
 * @param {number} [warning.count] - How many times it happened (several are told at once).
 * @returns {object} The action.
 */
const addSmalrubyConsoleWarning = ({ key, text, line = null, label = null, count = 1 }) => ({
    type: ADD_WARNING,
    warning: { key: String(key), text: String(text), line: line || null, label: label || null, count },
});

/**
 * Add a chart the program drew (the data of the chart blocks of scratch-vm,
 * `smalruby_console/chart-data.js`) as a row of the console.
 * @param {object} chart - The chart.
 * @returns {object} The action.
 */
const addSmalrubyConsoleChart = (chart) => ({ type: ADD_CHART, chart });

/**
 * Clear the lines of the console.
 * @returns {object} The action.
 */
const clearSmalrubyConsole = () => ({ type: CLEAR });

export {
    reducer as default,
    initialState as smalrubyConsoleInitialState,
    CONSOLE_LINE_KINDS,
    MAX_CONSOLE_LINES,
    addSmalrubyConsoleChart,
    addSmalrubyConsoleLine,
    addSmalrubyConsoleWarning,
    clearSmalrubyConsole,
    hideDefaultSmalrubyConsole,
    resetSmalrubyConsole,
    setSmalrubyConsoleVisible,
    showSmalrubyConsoleByDefault,
    toggleSmalrubyConsole,
};
