// エディタの行と、問題文の行番号 (01) の対応。
import { parse, settingsSentences } from '@smalruby/ja-notation';
import {
    promiseLineCount,
    toEditorLine,
    toProgramLine,
} from '../../../../../src/lib/lessons/answer-problems/program-lines';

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
