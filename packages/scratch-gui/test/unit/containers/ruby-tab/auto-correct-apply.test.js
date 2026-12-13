/* eslint-env jest */
// The auto-corrected text is put after the change has reached every listener
// of the model, not from inside one (Issue #2557, B16). Only the characters
// that change are replaced, so the editor keeps the brackets it closed by
// itself (Issue #3361).
import { applyAutoCorrection, changedParts } from '../../../../src/containers/ruby-tab/auto-correct-apply';

// A one-line editor: a position is `{lineNumber: 1, column: offset + 1}`.
const makeEditor = (text, cursorOffset) => {
    let value = text;
    let cursor = cursorOffset;
    const toPosition = (offset) => ({ lineNumber: 1, column: offset + 1 });
    const toOffset = (position) => position.column - 1;
    const model = {
        getValue: () => value,
        setValue: jest.fn((v) => {
            value = v;
        }),
        getOffsetAt: toOffset,
        getPositionAt: toPosition,
    };
    const editor = {
        model,
        type: (v) => {
            value = v;
        },
        getModel: () => model,
        getPosition: () => toPosition(cursor),
        setPosition: jest.fn((position) => {
            cursor = toOffset(position);
        }),
        executeEdits: jest.fn((source, edits) => {
            // Applied from the end, so the offsets of the ones before stay.
            [...edits].reverse().forEach(({ range, text: t }) => {
                value = value.slice(0, range.startColumn - 1) + t + value.slice(range.endColumn - 1);
            });
        }),
        trigger: jest.fn(),
        getCursor: () => cursor,
    };
    return editor;
};

const range = (start, end) => ({ startLineNumber: 1, startColumn: start + 1, endLineNumber: 1, endColumn: end + 1 });

const MAP = { '｜': '|', '、': ',', '）': ')', '］': ']', '（': '(' };
const correct = (text) => text.replace(/[｜、）］（]/g, (ch) => MAP[ch]);

describe('applyAutoCorrection', () => {
    test('puts the corrected text after the change, with the cursor where it was', async () => {
        const editor = makeEditor('a ｜', 3);
        const beforeApply = jest.fn();
        applyAutoCorrection(editor, 'a ｜', 'a |', correct, beforeApply);
        expect(editor.executeEdits).not.toHaveBeenCalled();
        await Promise.resolve();
        expect(beforeApply).toHaveBeenCalledTimes(1);
        expect(editor.model.getValue()).toBe('a |');
        expect(editor.getCursor()).toBe(3);
    });

    test('puts nothing when the text has changed again in the meantime', async () => {
        const editor = makeEditor('a ｜', 3);
        const beforeApply = jest.fn();
        applyAutoCorrection(editor, 'a ｜', 'a |', correct, beforeApply);
        editor.type('a ｜b');
        await Promise.resolve();
        expect(beforeApply).not.toHaveBeenCalled();
        expect(editor.executeEdits).not.toHaveBeenCalled();
    });

    test('replaces only the changed character, not the whole text, leaving the closed `)` as it is', async () => {
        // `say("a"、` with the `)` the editor closed after the cursor.
        const value = 'say("a"、)';
        const editor = makeEditor(value, 8);
        applyAutoCorrection(editor, value, correct(value), correct, jest.fn());
        await Promise.resolve();
        expect(editor.model.setValue).not.toHaveBeenCalled();
        expect(editor.executeEdits).toHaveBeenCalledWith('auto-correct', [{ range: range(7, 8), text: ',' }]);
        expect(editor.trigger).not.toHaveBeenCalled();
        expect(editor.model.getValue()).toBe('say("a",)');
        expect(editor.getCursor()).toBe(8);
    });

    test('replaces each run of changed characters by itself', async () => {
        const value = '（1、 2）';
        const editor = makeEditor(value, 6);
        applyAutoCorrection(editor, value, correct(value), correct, jest.fn());
        await Promise.resolve();
        // The `）` at the cursor is not before a `)`: it is replaced, not typed again.
        expect(editor.executeEdits).toHaveBeenCalledWith('auto-correct', [
            { range: range(0, 1), text: '(' },
            { range: range(2, 3), text: ',' },
            { range: range(5, 6), text: ')' },
        ]);
        expect(editor.trigger).not.toHaveBeenCalled();
        expect(editor.model.getValue()).toBe('(1, 2)');
    });

    test('types a full-width closing mark again half-width before the same mark, so the editor types over it', async () => {
        // `say("a"）` with the `)` the editor closed after the cursor.
        const value = 'say("a"）)';
        const editor = makeEditor(value, 8);
        applyAutoCorrection(editor, value, correct(value), correct, jest.fn(), [{ text: '）', rangeOffset: 7 }]);
        await Promise.resolve();
        expect(editor.executeEdits).toHaveBeenCalledWith('auto-correct', [{ range: range(7, 8), text: '' }]);
        expect(editor.model.getValue()).toBe('say("a")');
        expect(editor.getCursor()).toBe(7);
        expect(editor.trigger).toHaveBeenCalledWith('keyboard', 'type', { text: ')' });
    });

    test('types `］` again before `]`, with the other parts replaced', async () => {
        const value = 'a、 [1］]';
        const editor = makeEditor(value, 6);
        applyAutoCorrection(editor, value, correct(value), correct, jest.fn(), [{ text: '］', rangeOffset: 5 }]);
        await Promise.resolve();
        expect(editor.executeEdits).toHaveBeenCalledWith('auto-correct', [
            { range: range(1, 2), text: ',' },
            { range: range(5, 6), text: '' },
        ]);
        expect(editor.getCursor()).toBe(5);
        expect(editor.trigger).toHaveBeenCalledWith('keyboard', 'type', { text: ']' });
    });

    test('puts a pasted `）` as it is before the same mark, as it closes the pasted `（`', async () => {
        // `（1）` pasted into `foo()`, before the `)` the editor closed.
        const value = 'foo(（1）)';
        const editor = makeEditor(value, 7);
        applyAutoCorrection(editor, value, correct(value), correct, jest.fn(), [{ text: '（1）', rangeOffset: 4 }]);
        await Promise.resolve();
        expect(editor.trigger).not.toHaveBeenCalled();
        expect(editor.model.getValue()).toBe('foo((1))');
        expect(editor.getCursor()).toBe(7);
    });

    test('puts a `）` as it is when the change did not put it just before the cursor', async () => {
        const value = 'say("a"）)';
        const editor = makeEditor(value, 8);
        applyAutoCorrection(editor, value, correct(value), correct, jest.fn(), [{ text: 'b', rangeOffset: 0 }]);
        await Promise.resolve();
        expect(editor.trigger).not.toHaveBeenCalled();
        expect(editor.model.getValue()).toBe('say("a"))');
    });
});

describe('changedParts', () => {
    test('finds each run of changed characters', () => {
        expect(changedParts('ａｂc、d', 'abc,d')).toEqual([
            [0, 2, 'ab'],
            [3, 4, ','],
        ]);
    });

    test('finds nothing when nothing changes', () => {
        expect(changedParts('abc', 'abc')).toEqual([]);
    });

    test('takes the part between the common start and end when the lengths differ', () => {
        expect(changedParts('a——b', 'a-b')).toEqual([[1, 3, '-']]);
    });
});
