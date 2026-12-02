/**
 * A blank `□` left in the Japanese (issue #2776).
 *
 * The list of commands of the Japanese tab inserts a command with `□` where the student writes
 * the rest (`表示する(□)`, `もし □ ならば:`). A `□` left there is a slip of typing: it is told
 * where it is, before the other errors, in words that say how to fix it, and makes no Ruby.
 */
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { BLANK_ERROR_ID, BLANK_MESSAGE, findBlanks } from '../../../../src/lib/dncl/dncl-validator';
import { loadPrism } from '../../../../src/lib/prism-parser';

beforeAll(() => loadPrism());

describe('DNCL: a blank □ left in the program (issue #2776)', () => {
    test('a blank in a statement makes no Ruby and is told at the □', () => {
        const { ruby, errors } = dnclToRuby('表示する(□)');
        expect(ruby).toBeNull();
        expect(errors).toEqual([{ line: 1, column: 6, id: BLANK_ERROR_ID, name: '□', message: BLANK_MESSAGE }]);
    });

    test('the message says to write in the place of the □', () => {
        expect(BLANK_MESSAGE).toContain('□ のところに書いてください');
    });

    test('each blank is told on its line and column', () => {
        const source = ['x ← □', 'もし □ ならば:', '    表示する(□)'].join('\n');
        const { ruby, errors } = dnclToRuby(source);
        expect(ruby).toBeNull();
        expect(errors.map((e) => [e.line, e.column])).toEqual([
            [1, 5],
            [2, 4],
            [3, 10],
        ]);
        errors.forEach((e) => expect(e.id).toBe(BLANK_ERROR_ID));
    });

    test('two blanks on a line are told each', () => {
        const { errors } = dnclToRuby('x ← □ + □');
        expect(errors.map((e) => e.column)).toEqual([5, 9]);
    });

    test('the blanks are told before (instead of) the other errors', () => {
        // The `もし` is not closed, and `move(1)` is a Ruby command: the blank comes first.
        const source = ['move(1)', 'もし □ ならば'].join('\n');
        const { errors } = dnclToRuby(source);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ line: 2, column: 4, id: BLANK_ERROR_ID });
    });

    test('the column is that of the line as written, with a line number and ruled lines', () => {
        const source = ['(1) もし x > 1 ならば:', '(2) ｜ 表示する(□)'].join('\n');
        const { errors } = dnclToRuby(source);
        expect(errors.map((e) => [e.line, e.column])).toEqual([[2, 12]]);
    });

    test('a □ in a string or a comment is not a blank', () => {
        expect(dnclToRuby('表示する(「□」)').errors).toEqual([]);
        expect(dnclToRuby('表示する("□")').errors).toEqual([]);
        expect(dnclToRuby('x ← 1 # □ に値を書く').errors).toEqual([]);
    });

    test('a program without a blank makes Ruby', () => {
        expect(dnclToRuby('x ← 1\n表示する(x)').ruby).not.toBeNull();
    });

    test('findBlanks finds the blanks by line and column', () => {
        expect(findBlanks('a ← □\n「□」\n□')).toEqual([
            { line: 1, column: 5, id: BLANK_ERROR_ID, name: '□', message: BLANK_MESSAGE },
            { line: 3, column: 1, id: BLANK_ERROR_ID, name: '□', message: BLANK_MESSAGE },
        ]);
    });
});
