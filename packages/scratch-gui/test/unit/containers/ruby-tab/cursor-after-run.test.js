// 実行のあとに作り直した文を入れたときの、カーソルの場所
import { cursorAfterRun } from '../../../../src/containers/ruby-tab/cursor-after-run';

const at = (lineNumber, column) => ({ lineNumber, column });

describe('cursorAfterRun', () => {
    test('stays at the same letter of the same line', () => {
        expect(cursorAfterRun('do\n  move 10\n  $x = 1\nend', at(3, 9), 'do\n  move(10)\n  $x = 1\nend')).toEqual(
            at(3, 9),
        );
    });

    test('follows the line when lines were put above it', () => {
        expect(cursorAfterRun('a = 1\nb = 2', at(2, 3), 'def f\nend\na = 1\nb = 2')).toEqual(at(4, 3));
    });

    test('follows the letter when the indent changed', () => {
        expect(cursorAfterRun('do\nmove(10)\nend', at(2, 5), 'do\n  move(10)\nend')).toEqual(at(2, 7));
    });

    test('takes the nearest of the lines with the same text', () => {
        expect(cursorAfterRun('x\ny\nx\nz 1', at(3, 2), 'x\ny\nx\nz(1)')).toEqual(at(3, 2));
    });

    test('stays at the end of a line whose text changed', () => {
        expect(cursorAfterRun('do\n  move 10\nend', at(2, 10), 'do\n  move(10)\nend')).toEqual(at(2, 11));
    });

    test('stays in the line when the text around it changed', () => {
        expect(cursorAfterRun('do\n  move 10\nend', at(2, 5), 'do\n  move(10)\nend')).toEqual(at(2, 5));
    });

    test('goes to the last line when the program became shorter', () => {
        expect(cursorAfterRun('a\n\n\n', at(4, 1), 'a\n')).toEqual(at(2, 1));
    });
});
