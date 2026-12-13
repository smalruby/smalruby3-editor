// === Smalruby: This file is Smalruby-specific (put the auto-corrected text after the change) ===

// The closing marks the editor may have closed by itself (`(` → `()`). When
// one of them is typed full-width just before the one the editor closed, it is
// typed again half-width, so that the editor types over its own (Issue #3361).
const CLOSING_MARKS = ')]}"\'`';

/**
 * The parts of the text the auto-correction changes, as `[start, end, text]`
 * (offsets in `value`). The correction makes one character into one
 * (`、` → `,`), so each run of changed characters is a part of its own: the
 * characters between them, such as a `)` the editor closed by itself, are left
 * as they are. If the lengths differ, the part between the common start and
 * the common end is one part.
 * @param {string} value - The text before the correction.
 * @param {string} corrected - The auto-corrected text.
 * @returns {Array<[number, number, string]>} The parts, in order.
 */
const changedParts = (value, corrected) => {
    const parts = [];
    if (value.length === corrected.length) {
        let i = 0;
        while (i < value.length) {
            if (value[i] === corrected[i]) {
                i++;
                continue;
            }
            let j = i;
            while (j < value.length && value[j] !== corrected[j]) j++;
            parts.push([i, j, corrected.slice(i, j)]);
            i = j;
        }
        return parts;
    }
    let start = 0;
    while (start < value.length && start < corrected.length && value[start] === corrected[start]) start++;
    let end = 0;
    while (
        end < value.length - start &&
        end < corrected.length - start &&
        value[value.length - 1 - end] === corrected[corrected.length - 1 - end]
    ) {
        end++;
    }
    parts.push([start, value.length - end, corrected.slice(start, corrected.length - end)]);
    return parts;
};

/**
 * The range of the editor from `start` to `end` (offsets).
 * @param {object} model - The Monaco model.
 * @param {number} start - The offset of the start.
 * @param {number} end - The offset of the end.
 * @returns {object} The range (`IRange`).
 */
const rangeOf = (model, start, end) => {
    const from = model.getPositionAt(start);
    const to = model.getPositionAt(end);
    return {
        startLineNumber: from.lineNumber,
        startColumn: from.column,
        endLineNumber: to.lineNumber,
        endColumn: to.column,
    };
};

/**
 * Put the auto-corrected text in the editor after the change that made it has
 * reached every listener of the model. Replacing the text from inside a
 * listener of the change gives the editor worker the replacement before the
 * change itself, and the worker throws (`Cannot read properties of undefined
 * (reading 'substring') at _acceptDeleteRange`. Issue #2557, B16).
 *
 * Only the characters that change are replaced (`executeEdits`), not the whole
 * text (`setValue`): setting the whole text makes the editor forget the
 * brackets it closed by itself, and the `)` typed next is put after the one it
 * closed (`say("a"、2)` → `say("a",2))`. Issue #3361). For the same reason, a
 * full-width closing mark typed just before the same mark (`say("a"）` with
 * the `)` the editor closed after the cursor) is typed again half-width, and
 * the editor types over its own `)` as it does when `)` is typed. This is done
 * only when the change put just that one mark (typed, or put by the IME), not
 * when it was pasted with other text: the `）` of a pasted `（1）` closes the
 * pasted `（`, and is put as it is (`foo(（1）)` → `foo((1))`).
 *
 * Nothing is put when the text has changed again in the meantime: that change
 * is auto-corrected by itself.
 * @param {object} editor - The Monaco editor.
 * @param {string} value - The text the change made.
 * @param {string} corrected - The auto-corrected text.
 * @param {function(string): string} correct - Auto-corrects a text (for the part before the cursor).
 * @param {Function} beforeApply - Called just before the text is put (the change it makes is not corrected again).
 * @param {Array<{text: string, rangeOffset: number}>} [changes] - The changes of the model content
 *     that made `value` (`IModelContentChangedEvent.changes`).
 */
const applyAutoCorrection = (editor, value, corrected, correct, beforeApply, changes = []) => {
    queueMicrotask(() => {
        const model = editor.getModel();
        if (!model || model.getValue() !== value) return;
        const cursor = model.getOffsetAt(editor.getPosition());
        const newCursor = correct(value.substring(0, cursor)).length;
        const parts = changedParts(value, corrected);
        if (parts.length === 0) return;

        // A closing mark typed full-width just before the same mark: the
        // change put just that one character, just before the cursor.
        const last = parts[parts.length - 1];
        const retype =
            changes.length === 1 &&
            changes[0].text.length === 1 &&
            changes[0].rangeOffset + 1 === cursor &&
            last[0] === cursor - 1 &&
            last[1] === cursor &&
            last[2].length === 1 &&
            CLOSING_MARKS.includes(last[2]) &&
            value[cursor] === last[2];
        if (retype) last[2] = '';

        beforeApply();
        editor.executeEdits(
            'auto-correct',
            parts.map(([start, end, text]) => ({ range: rangeOf(model, start, end), text })),
        );
        if (retype) {
            editor.setPosition(model.getPositionAt(Math.max(0, newCursor - 1)));
            // Typed as from the keyboard: only then does the editor type over its own mark.
            editor.trigger('keyboard', 'type', { text: corrected[cursor - 1] });
        } else {
            editor.setPosition(model.getPositionAt(Math.max(0, newCursor)));
        }
    });
};

export { applyAutoCorrection, changedParts };
