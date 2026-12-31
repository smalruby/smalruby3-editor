// エディタの行と、問題文の行番号 (01) の対応。
import { parse, settingsSentences } from '@smalruby/ja-notation';
import { sourceOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import {
    promiseLineCount,
    toEditorLine,
    toProgramLine,
} from '../../../../../src/lib/lessons/answer-problems/program-lines';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import '../../../../helpers/performance-marks';

const FROM_ONE = settingsSentences({ indexBase: 1 });

describe('the promises at the top of the Japanese tab', () => {
    test('the parser counts them as lines, so the numbers move without the map', () => {
        const source = [...FROM_ONE, 'x = 1'].join('\n');
        expect(parse(source).program.body.map((s) => [s.type, s.line])).toEqual([
            ['Comment', 1],
            ['Assign', 2],
        ]);
    });
});

describe('promiseLineCount', () => {
    test.each([
        ['no promise', 'x = 1\ny = 2', 0],
        ['one promise', [...FROM_ONE, 'x = 1'].join('\n'), 1],
        ['all the promises', [...settingsSentences({ indexBase: 1, logicNote: true }), 'x = 1'].join('\n'), 4],
        ['a blank line between the promises', `${FROM_ONE[0]}\n\n${FROM_ONE[0]}\nx = 1`, 3],
        ['a comment of the program is a line of it', '# 気温の問題\nx = 1', 0],
        ['a comment after the promises too', [...FROM_ONE, '# 気温の問題', 'x = 1'].join('\n'), 1],
        ['a promise written in the program is not at the top', ['x = 1', ...FROM_ONE].join('\n'), 0],
        ['lines ended with CR LF', [...FROM_ONE, 'x = 1'].join('\r\n'), 1],
        ['nothing', '', 0],
    ])('%s', (_name, source, count) => {
        expect(promiseLineCount(source)).toBe(count);
    });
});

describe('toProgramLine / toEditorLine', () => {
    const source = [...FROM_ONE, 'x = 1', '表示する(x)'].join('\n');

    test('the first line after the promises is (01)', () => {
        expect(toProgramLine(source, 2)).toBe(1);
        expect(toProgramLine(source, 3)).toBe(2);
        expect(toEditorLine(source, 1)).toBe(2);
    });

    test('a promise has no number', () => {
        expect(toProgramLine(source, 1)).toBeNull();
    });

    test('the numbers stay with no promise', () => {
        expect(toProgramLine('x = 1', 1)).toBe(1);
        expect(toEditorLine('x = 1', 1)).toBe(1);
    });
});

// 生徒は約束の行も消したり、上に行を足したりできる。動かす本文の行番号が、エディタの行とずれないこと。
describe('sourceOf keeps the numbers of the lines of the editor', () => {
    const course = { settings: { indexBase: 1 } };
    test.each([
        ['the promise as it is', [...FROM_ONE, 'x = 1 / 0']],
        ['no promise', ['x = 1 / 0']],
        ['a blank line above the promise', ['', ...FROM_ONE, 'x = 1 / 0']],
        ['blank lines around the promise', ['  ', '', ...FROM_ONE, '', 'x = 1 / 0']],
        ['a blank line and no promise', ['', 'x = 1 / 0']],
        ['a comment above the promise', ['# 気温の問題', ...FROM_ONE, 'x = 1 / 0']],
        [
            'another promise under a comment',
            [...FROM_ONE, '# 気温の問題', ...settingsSentences({ indexBase: 0 }), 'x = 1 / 0'],
        ],
        [
            'a promise of another index under a comment',
            ['# 気温', '# すべての配列の添字は 0 から始まる。', 'x = 1 / 0'],
        ],
    ])('%s', async (_name, rows) => {
        const text = rows.join('\n');
        const { error } = await runProgram(sourceOf(course, text));
        expect(toEditorLine(text, error.line)).toBe(rows.length);
    });

    test('the promise of the course wins over the one the student wrote', async () => {
        const text = '# 気温\n# すべての配列の添字は 0 から始まる。\nA = [5, 6]\n表示する(A[1])';
        expect((await runProgram(sourceOf(course, text))).out).toEqual(['5']);
    });
});
