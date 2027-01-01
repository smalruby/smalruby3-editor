// === Smalruby: This file is Smalruby-specific (the one way a program puts a text in the Ruby and the Japanese editor) ===
//
// Every text the program itself puts in the editor (the blocks changed, a run wrote the program again, another tab,
// sprite or language) goes through `editorTextOf(editor).show`, which keeps what the person has there: the cursor, the
// undo and the place in the view. Calling `setValue` / `executeEdits` / `setPosition` of Monaco elsewhere lost one of
// them each time, so the test `editor-text-only-way.test.js` tells a new call. docs/ruby-editor/README.md
// 「エディタの文を入れかえるとき」.

const indentOf = (line) => line.length - line.trimStart().length;

/**
 * The place of the cursor in a program written again (`move 10` → `move(10)` after a run, a module brought in from
 * another sprite), so that the person goes on writing where they were: at the same letter of the line with the same
 * text (the nearest one), or in the line at the same place when its text changed.
 * @param {string} before - The text in the editor.
 * @param {{lineNumber: number, column: number}} position - The cursor in it.
 * @param {string} after - The text written again.
 * @returns {{lineNumber: number, column: number}} The cursor in the new text.
 */
const cursorAfterRewrite = (before, position, after) => {
    const line = before.split('\n')[position.lineNumber - 1] || '';
    const lines = after.split('\n');
    const text = line.trim();
    let same = -1;
    if (text !== '') {
        lines.forEach((candidate, i) => {
            if (candidate.trim() !== text) return;
            const isNearer = Math.abs(i + 1 - position.lineNumber) < Math.abs(same + 1 - position.lineNumber);
            if (same === -1 || isNearer) same = i;
        });
    }
    if (same !== -1) {
        const column = position.column - indentOf(line) + indentOf(lines[same]);
        return { lineNumber: same + 1, column: Math.min(Math.max(column, 1), lines[same].length + 1) };
    }
    const lineNumber = Math.min(position.lineNumber, lines.length);
    const end = lines[lineNumber - 1].length + 1;
    const isAtEnd = position.column > line.trimEnd().length;
    return { lineNumber, column: isAtEnd ? end : Math.min(position.column, end) };
};

/**
 * Whether two programs differ only in blank lines (and the spaces at the end of the lines).
 * @param {string} a - A program.
 * @param {string} b - Another.
 * @returns {boolean} True if they do, or are the same.
 */
const isSameButBlankLines = (a, b) => {
    const lines = (text) =>
        text
            .split('\n')
            .map((line) => line.trimEnd())
            .filter((line) => line !== '')
            .join('\n');
    return lines(a) === lines(b);
};

/**
 * Change the text of the editor to `after` in one undo step, replacing only the part that differs.
 * @param {object} editor - The Monaco editor.
 * @param {string} after - The new text.
 * @param {string} source - The name of the edit.
 * @returns {boolean} True when the text changed.
 */
const replaceEditorText = (editor, after, source) => {
    const model = editor.getModel();
    const before = model.getValue();
    if (before === after) return false;
    let start = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start++;
    let end = 0;
    while (
        end < before.length - start &&
        end < after.length - start &&
        before[before.length - 1 - end] === after[after.length - 1 - end]
    ) {
        end++;
    }
    const from = model.getPositionAt(start);
    const to = model.getPositionAt(before.length - end);
    editor.pushUndoStop();
    editor.executeEdits(source, [
        {
            range: {
                startLineNumber: from.lineNumber,
                startColumn: from.column,
                endLineNumber: to.lineNumber,
                endColumn: to.column,
            },
            text: after.substring(start, after.length - end),
            forceMoveMarkers: true,
        },
    ]);
    editor.pushUndoStop();
    return true;
};

/**
 * The end of a text.
 * @param {string} text - The text.
 * @returns {{lineNumber: number, column: number}} The place after its last letter.
 */
const endOf = (text) => {
    const lines = text.split('\n');
    return { lineNumber: lines.length, column: lines[lines.length - 1].length + 1 };
};

const PLACE_LIMIT = 100;
const placesByVm = new WeakMap();

/**
 * Where the person was in each program of a VM (`<language>:<sprite>` → the text and the cursor). It is kept out of the
 * editor, which is made anew when the screen becomes one of a phone or the display language is changed.
 * @param {object} vm - The VM.
 * @returns {Map<string, {text: string, position: object}>} The places.
 */
const placesOf = (vm) => {
    if (!placesByVm.has(vm)) placesByVm.set(vm, new Map());
    return placesByVm.get(vm);
};

/** The text of a Monaco editor, and the program (the place) it is of. */
class EditorText {
    /**
     * @param {object} editor - The Monaco editor.
     */
    constructor(editor) {
        this.editor = editor;
        this.place = null;
        this.places = new Map();
        // The text there was when the program of the place had not come yet
        this.waitingText = null;
        // Whether the person has put the cursor in the program (any move not made here). Until then the cursor is at
        // the end when a text is put, as it always was: a command put in a project just opened goes after the program.
        this.isPlaced = false;
        this.isMoving = false;
        editor.onDidChangeCursorPosition(() => {
            if (!this.isMoving) this.isPlaced = true;
        });
    }

    /**
     * Whether the program of the place has not come yet: the editor was made empty, or it still has the text of the
     * sprite before (the sprite and its text do not always change at once).
     * @returns {boolean} True if it has not.
     */
    isWaiting() {
        return this.waitingText !== null && this.waitingText === this.editor.getValue();
    }

    /**
     * Take over an editor just made: the cursor goes back to where it was in the program.
     * @param {string} place - The program the editor shows.
     * @param {Map} places - The places (`placesOf`).
     */
    open(place, places) {
        this.place = place;
        this.places = places;
        const text = this.editor.getValue();
        this.waitingText = text === '' ? text : null;
        const kept = places.get(place);
        this.isPlaced = Boolean(kept);
        if (kept) this.moveTo(cursorAfterRewrite(kept.text, kept.position, text));
    }

    /** Remember where the person is, before the text goes away. Where nobody has put the cursor, nothing is. */
    remember() {
        const position = this.editor.getPosition();
        if (!position || !this.isPlaced || this.isWaiting()) return;
        this.places.delete(this.place);
        this.places.set(this.place, { text: this.editor.getValue(), position });
        if (this.places.size > PLACE_LIMIT) this.places.delete(this.places.keys().next().value);
    }

    /**
     * Put the cursor, and bring it in the view when it is not there.
     * @param {{lineNumber: number, column: number}} position - Where.
     */
    moveTo(position) {
        this.isMoving = true;
        this.editor.setPosition(position);
        this.isMoving = false;
        this.editor.revealPositionInCenterIfOutsideViewport(position);
    }

    /**
     * Show a text the person did not type.
     * @param {string} text - The text.
     * @param {object} [options] - The options.
     * @param {string} [options.place] - The program it is of, when it is another one than now (`ruby:sprite1`).
     * @param {boolean} [options.isNew] - Start the undo anew, as for another program: undoing back to the text before
     *   would leave the program of another sprite or language here (or none, in an editor just made).
     */
    show(text, { place = this.place, isNew = false } = {}) {
        const { editor, places } = this;
        const before = editor.getValue();
        this.remember();
        const found = places.get(place);
        const kept = found && found.text !== '' ? found : null;
        const isOther = place !== this.place;
        const startsAnew = isNew || isOther || this.isWaiting();
        this.place = place;
        if (isOther) this.isPlaced = Boolean(found);
        if (text === before && !isOther) return;
        this.waitingText = text === before ? text : null;
        this.isMoving = true;
        try {
            if (startsAnew) editor.getModel().setValue(text);
            else replaceEditorText(editor, text, 'show');
            if (!kept && !isNew) editor.setPosition(endOf(text));
        } finally {
            this.isMoving = false;
        }
        if (kept) this.moveTo(cursorAfterRewrite(kept.text, kept.position, text));
    }
}

const editorTexts = new WeakMap();

/**
 * The text of a Monaco editor.
 * @param {object} editor - The editor.
 * @returns {EditorText} Its text.
 */
const editorTextOf = (editor) => {
    if (!editorTexts.has(editor)) editorTexts.set(editor, new EditorText(editor));
    return editorTexts.get(editor);
};

export { cursorAfterRewrite, editorTextOf, isSameButBlankLines, placesOf, replaceEditorText };
