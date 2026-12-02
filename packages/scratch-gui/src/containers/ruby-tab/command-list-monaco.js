// === Smalruby: This file is Smalruby-specific (puts a command of the command list into Monaco) ===
//
// The command list (#2730) decides on the text and offsets only
// (lib/command-list/command-list.js); this applies its edit and selection to
// Monaco, and binds Tab to the next blank `□` while the text has one.
import { BLANK, insertCommand } from '../../lib/command-list/command-list';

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
 * The blanks of the text of the editor as offsets, in order. The language
 * tells which `□` are blanks, so a `□` in a string or a comment is not one.
 * @param {object} model - The model.
 * @param {function(string): Array<{line: number, column: number}>} blanksOf - The blanks of a text
 *   (1-based lines and columns), or none when the command list is not in use.
 * @returns {Array<{start: number, end: number}>} The blanks.
 */
const blankOffsets = (model, blanksOf) =>
    blanksOf(model.getValue()).map(({ line, column }) => {
        const start = model.getOffsetAt({ lineNumber: line, column });
        return { start, end: start + BLANK.length };
    });

/**
 * Select the next blank after the selection, going round to the first one.
 * @param {object} editor - The Monaco editor.
 * @param {object} monaco - Monaco.
 * @param {function(string): Array<{line: number, column: number}>} blanksOf - The blanks of a text.
 * @returns {boolean} Whether there was a blank.
 */
const selectNextBlankInEditor = (editor, monaco, blanksOf) => {
    const model = editor && editor.getModel();
    if (!model) return false;
    const blanks = blankOffsets(model, blanksOf);
    if (blanks.length === 0) return false;
    const { selectionEnd } = selectionOffsets(editor);
    selectOffsets(editor, monaco, blanks.find((blank) => blank.start >= selectionEnd) || blanks[0]);
    return true;
};

/**
 * Bind Tab to the next blank while the text has one and the command list is
 * in use. The suggestions and a snippet keep their own Tab, and a text without
 * a blank keeps Tab as the indent.
 * @param {object} editor - The Monaco editor.
 * @param {object} monaco - Monaco.
 * @param {function(string): Array<{line: number, column: number}>} blanksOf - The blanks of a text
 *   (none while the command list is not in use).
 * @returns {{refresh: Function, dispose: Function}} Refresh the key (after the tab changes) and dispose.
 */
const registerBlankTab = (editor, monaco, blanksOf) => {
    const key = editor.createContextKey(BLANK_TAB_CONTEXT_KEY, false);
    const refresh = () => {
        const model = editor.getModel();
        key.set(!!model && blanksOf(model.getValue()).length > 0);
    };
    editor.addCommand(
        monaco.KeyCode.Tab,
        () => selectNextBlankInEditor(editor, monaco, blanksOf),
        `editorTextFocus && ${BLANK_TAB_CONTEXT_KEY} && !inSnippetMode && !suggestWidgetVisible && !editorHasMultipleSelections`,
    );
    const listener = editor.onDidChangeModelContent(refresh);
    refresh();
    return { refresh, dispose: () => listener.dispose() };
};

export { BLANK_TAB_CONTEXT_KEY, insertCommandInEditor, registerBlankTab, selectNextBlankInEditor };
