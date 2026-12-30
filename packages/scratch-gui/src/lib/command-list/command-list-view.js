// === Smalruby: This file is Smalruby-specific (how the command list is shown beside the editor) ===
//
// Whether the command list is open, which the browser remembers so a reload
// keeps it (#2777), and when it becomes a drawer over the editor.
import { BLANK } from './command-list';

/** The key of localStorage that keeps whether the command list is open. */
const COMMAND_LIST_OPEN_KEY = 'smalruby:commandListOpen';

/**
 * Below this width of the editor, the list (240px) beside it would leave the
 * editor too narrow to write in (under about 320px), so the list is a drawer
 * over the editor instead (docs/design-system/components/command-list.md).
 */
const COMMAND_LIST_OVERLAY_WIDTH = 560;

/**
 * Whether the command list is open. It is open the first time, so a student
 * finds it.
 * @returns {boolean} Whether it is open.
 */
const loadCommandListOpen = () => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return true;
        return window.localStorage.getItem(COMMAND_LIST_OPEN_KEY) !== 'false';
    } catch (_e) {
        return true;
    }
};

/**
 * Remember whether the command list is open.
 * @param {boolean} open - Whether it is open.
 */
const saveCommandListOpen = (open) => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(COMMAND_LIST_OPEN_KEY, String(!!open));
    } catch (_e) {
        // A browser that keeps nothing opens the list each time.
    }
};

/**
 * Whether the editor is too narrow to have the list beside it. The editor
 * keeps this, not the width, so a resize renders it again only when it changes.
 * @param {number} editorWidth - The width of the editor in px (0 before it is measured).
 * @returns {boolean} Whether it is too narrow.
 */
const isNarrowEditor = (editorWidth) => editorWidth > 0 && editorWidth < COMMAND_LIST_OVERLAY_WIDTH;

/**
 * Whether the command list is a drawer over the editor (a phone, or a narrow
 * editor) rather than a column beside it.
 * @param {object} view - The view.
 * @param {boolean} view.narrowScreen - Whether the screen is a phone's (useIsNarrowScreen).
 * @param {boolean} view.narrowEditor - Whether the editor is narrow (isNarrowEditor).
 * @returns {boolean} Whether it is a drawer.
 */
const isCommandListOverlay = ({ narrowScreen, narrowEditor }) => !!narrowScreen || !!narrowEditor;

/**
 * Whether the command list is on the screen. While a lesson asks a line of the
 * program ("Which line?"), nothing under the question can be pressed, so a
 * drawer over the editor (a phone, a tablet held upright) would cover the lines
 * with no way to close it: it is hidden until the last answer, and what the
 * browser remembers does not change (#4944, #4949).
 * @param {object} view - The view.
 * @param {boolean} view.open - Whether the list is open.
 * @param {boolean} view.overlay - Whether the list is a drawer over the editor (isCommandListOverlay).
 * @param {boolean} view.askingLine - Whether a lesson asks a line (isAskingRubyLine).
 * @returns {boolean} Whether it is shown.
 */
const isCommandListShown = ({ open, overlay, askingLine }) => !!open && !(overlay && askingLine);

/**
 * The lines of a command the list shows: the lines as they are written, but
 * not the lines of the body that are only a blank (the indented `□` under
 * `もし □ ならば:`). So the commands that start alike differ in the list
 * (`もし`, `もし〜そうでなければ` shows `そうでなければ:` too) and a row stays short.
 * @param {string} text - The written form of the command.
 * @returns {Array<string>} The lines.
 */
const commandShownLines = (text) =>
    text.split('\n').filter((line, i) => i === 0 || (line.trim() !== '' && line.trim() !== BLANK));

export {
    commandShownLines,
    COMMAND_LIST_OPEN_KEY,
    COMMAND_LIST_OVERLAY_WIDTH,
    isCommandListOverlay,
    isCommandListShown,
    isNarrowEditor,
    loadCommandListOpen,
    saveCommandListOpen,
};
