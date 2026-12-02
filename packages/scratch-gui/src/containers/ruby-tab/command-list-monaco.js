// === Smalruby: This file is Smalruby-specific (puts a command of the command list into Monaco) ===
//
// The command list (#2730) decides on the text and offsets only
// (lib/command-list/command-list.js); this applies its edit and selection to
// Monaco, and binds Tab to the next blank `□` while the text has one.
import { BLANK, findNextBlank, insertCommand } from '../../lib/command-list/command-list';

/** The context key that is true while Tab goes to the next blank. */
const BLANK_TAB_CONTEXT_KEY = 'smalrubyCommandListBlank';

/**
 * A Monaco range of two offsets of the model.
 * @param {object} model - The model.
 * @param {object} monaco - Monaco.
 * @param {number} start - The start offset.
 * @param {number} end - The end offset.
 * @returns {object} The range.
 */
const rangeOf = (model, monaco, start, end) => {
    const s = model.getPositionAt(start);
    const e = model.getPositionAt(end);
    return new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column);
};

/**
 * Select a range of offsets and show it.
 * @param {object} editor - The editor.
 * @param {object} monaco - Monaco.
 * @param {{start: number, end: number}} selection - The offsets.
 */
const selectOffsets = (editor, monaco, { start, end }) => {
    const range = rangeOf(editor.getModel(), monaco, start, end);
    editor.setSelection(range);
    editor.revealRangeInCenterIfOutsideViewport(range);
};

/**
 * The selection of the editor as offsets.
 * @param {object} editor - The editor.
 * @returns {{selectionStart: number, selectionEnd: number}} The offsets.
 */
const selectionOffsets = (editor) => {
    const model = editor.getModel();
    const selection = editor.getSelection();
    return {
        selectionStart: model.getOffsetAt(selection.getStartPosition()),
        selectionEnd: model.getOffsetAt(selection.getEndPosition()),
    };
};

/**
 * Put a command into the editor as the command list decides, as one step of
 * undo, and select the first blank it put.
 * @param {object} editor - The Monaco editor.
 * @param {object} monaco - Monaco.
 * @param {object} command - The command.
 * @param {object} language - The language of the command list.
 */
const insertCommandInEditor = (editor, monaco, command, language) => {
    const model = editor && editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const { edit, selection } = insertCommand({ text, ...selectionOffsets(editor) }, command, language);
    editor.focus();
    editor.pushUndoStop();
    editor.executeEdits('command-list', [
        { range: rangeOf(model, monaco, edit.start, edit.end), text: edit.text, forceMoveMarkers: true },
    ]);
    editor.pushUndoStop();
    selectOffsets(editor, monaco, selection);
};

/**
 * Select the next blank after the selection, going round to the first one.
 * @param {object} editor - The Monaco editor.
 * @param {object} monaco - Monaco.
 * @returns {boolean} Whether there was a blank.
 */
const selectNextBlankInEditor = (editor, monaco) => {
    const model = editor && editor.getModel();
    if (!model) return false;
    const blank = findNextBlank(model.getValue(), selectionOffsets(editor).selectionEnd);
    if (!blank) return false;
    selectOffsets(editor, monaco, blank);
    return true;
};

/**
 * Bind Tab to the next blank while the text has one and the command list is
 * in use. The suggestions and a snippet keep their own Tab, and a text without
 * a blank keeps Tab as the indent.
 * @param {object} editor - The Monaco editor.
 * @param {object} monaco - Monaco.
 * @param {function(): boolean} isEnabled - Whether the command list is in use (the Japanese tab).
 * @returns {{refresh: Function, dispose: Function}} Refresh the key (after the tab changes) and dispose.
 */
const registerBlankTab = (editor, monaco, isEnabled) => {
    const key = editor.createContextKey(BLANK_TAB_CONTEXT_KEY, false);
    const refresh = () => {
        const model = editor.getModel();
        key.set(!!(isEnabled() && model && model.getValue().includes(BLANK)));
    };
    editor.addCommand(
        monaco.KeyCode.Tab,
        () => selectNextBlankInEditor(editor, monaco),
        `editorTextFocus && ${BLANK_TAB_CONTEXT_KEY} && !inSnippetMode && !suggestWidgetVisible && !editorHasMultipleSelections`,
    );
    const listener = editor.onDidChangeModelContent(refresh);
    refresh();
    return { refresh, dispose: () => listener.dispose() };
};

export { BLANK_TAB_CONTEXT_KEY, insertCommandInEditor, registerBlankTab, selectNextBlankInEditor };
