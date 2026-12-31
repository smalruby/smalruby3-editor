// エディタの文を入れかえる部品: カーソル・元に戻す・場所ごとの覚え
import { cursorAfterRewrite, isSameButBlankLines } from '../../../../src/containers/ruby-tab/editor-text';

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
