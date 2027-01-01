// エディタの文を入れかえる部品: カーソル・元に戻す・場所ごとの覚え
import {
    cursorAfterRewrite,
    editorTextOf,
    isSameButBlankLines,
} from '../../../../src/containers/ruby-tab/editor-text';

const at = (lineNumber, column) => ({ lineNumber, column });

describe('cursorAfterRewrite', () => {
    test('stays at the same letter of the same line', () => {
        expect(cursorAfterRewrite('do\n  move 10\n  $x = 1\nend', at(3, 9), 'do\n  move(10)\n  $x = 1\nend')).toEqual(
            at(3, 9),
        );
    });

    test('follows the line when lines were put above it', () => {
        expect(cursorAfterRewrite('a = 1\nb = 2', at(2, 3), 'def f\nend\na = 1\nb = 2')).toEqual(at(4, 3));
    });

    test('follows the letter when the indent changed', () => {
        expect(cursorAfterRewrite('do\nmove(10)\nend', at(2, 5), 'do\n  move(10)\nend')).toEqual(at(2, 7));
    });

    test('takes the nearest of the lines with the same text', () => {
        expect(cursorAfterRewrite('x\ny\nx\nz 1', at(3, 2), 'x\ny\nx\nz(1)')).toEqual(at(3, 2));
    });

    test('stays at the end of a line whose text changed', () => {
        expect(cursorAfterRewrite('do\n  move 10\nend', at(2, 10), 'do\n  move(10)\nend')).toEqual(at(2, 11));
    });

    test('stays in the line when the text around it changed', () => {
        expect(cursorAfterRewrite('do\n  move 10\nend', at(2, 5), 'do\n  move(10)\nend')).toEqual(at(2, 5));
    });

    test('goes to the last line when the program became shorter', () => {
        expect(cursorAfterRewrite('a\n\n\n', at(4, 1), 'a\n')).toEqual(at(2, 1));
    });
});

describe('isSameButBlankLines', () => {
    test('a blank line the person put is not a difference', () => {
        expect(isSameButBlankLines('a = 1\n\n# b\nb = 2\n', 'a = 1\n# b\nb = 2')).toBe(true);
    });

    test('another word or indent is one', () => {
        expect(isSameButBlankLines('move 10', 'move(10)')).toBe(false);
        expect(isSameButBlankLines('a\n  b', 'a\nb')).toBe(false);
    });
});

// 元に戻すの履歴を持つ、エディタの代わり（setValue は履歴を消し、カーソルを先頭にする。Monaco と同じ）
const makeEditor = (text = '') => {
    let undo = [];
    let position = at(1, 1);
    let moved = () => {};
    const offsetOf = (line, column) =>
        text
            .split('\n')
            .slice(0, line - 1)
            .reduce((sum, above) => sum + above.length + 1, column - 1);
    const model = {
        getValue: () => text,
        setValue: (next) => {
            text = next;
            undo = [];
            position = at(1, 1);
        },
        getPositionAt: (offset) => {
            const above = text.substring(0, offset).split('\n');
            return at(above.length, above[above.length - 1].length + 1);
        },
    };
    return {
        getModel: () => model,
        getValue: () => text,
        getPosition: () => position,
        setPosition: (next) => {
            position = next;
            moved({});
        },
        onDidChangeCursorPosition: (listener) => {
            moved = listener;
        },
        revealPositionInCenterIfOutsideViewport: () => {},
        pushUndoStop: () => {},
        executeEdits: (source, [{ range, text: inserted }]) => {
            undo.push(text);
            const start = offsetOf(range.startLineNumber, range.startColumn);
            const end = offsetOf(range.endLineNumber, range.endColumn);
            text = text.substring(0, start) + inserted + text.substring(end);
        },
        undoAll: () => {
            while (undo.length > 0) text = undo.pop();
        },
    };
};

describe('editorTextOf', () => {
    const A = 'a = 1\nb = 2\nc = 3\n';
    const B = 'x = 1\ny = 2\n';
    let editor;
    let places;
    let text;
    beforeEach(() => {
        editor = makeEditor(A);
        places = new Map();
        text = editorTextOf(editor);
        text.open('ruby:a', places);
    });

    test('a program written again is taken back by the undo', () => {
        text.show('a = 1\nb(2)\nc = 3\n');
        editor.undoAll();
        expect(editor.getValue()).toBe(A);
    });

    test('the undo never brings the program of another sprite', () => {
        text.show(B, { place: 'ruby:b' });
        editor.undoAll();
        expect(editor.getValue()).toBe(B);
    });

    test('nor when the text of the sprite comes after the sprite itself', () => {
        editor.setPosition(at(2, 3));
        text.show(A, { place: 'ruby:b' });
        text.show(B, { place: 'ruby:b' });
        editor.undoAll();
        expect(editor.getValue()).toBe(B);
        text.show(A, { place: 'ruby:a' });
        expect(editor.getPosition()).toEqual(at(2, 3));
    });

    test('nor when the two sprites had the same program', () => {
        text.show(A + B);
        text.show(A + B, { place: 'ruby:b' });
        editor.undoAll();
        expect(editor.getValue()).toBe(A + B);
    });

    test('an editor made empty and filled later goes back to the cursor, and the undo does not empty it', () => {
        editor.setPosition(at(2, 3));
        text.remember();
        const made = makeEditor('');
        editorTextOf(made).open('ruby:a', places);
        editorTextOf(made).show(A);
        expect(made.getPosition()).toEqual(at(2, 3));
        made.undoAll();
        expect(made.getValue()).toBe(A);
    });

    test('the program of a sprite nobody has written in starts at its end, as a project just opened does', () => {
        text.show(B, { place: 'ruby:b' });
        expect(editor.getPosition()).toEqual(at(3, 1));
        text.show('x = 1\ny = 2\nz = 3', { place: 'ruby:b' });
        expect(editor.getPosition()).toEqual(at(3, 6));
    });

    test('a program the person emptied is still taken back', () => {
        text.show('');
        text.show(B);
        editor.undoAll();
        expect(editor.getValue()).toBe(A);
    });
});
