// 日本語のプログラムを 1 行ずつ追う実行器。
import { traceProgram } from '../../../../../src/lib/lessons/answer-problems/trace-program';
import '../../../../helpers/to-match-vm';
import { traceJaOnVm } from '../../../../helpers/trace-ja-on-vm';

const FROM_ONE = '# すべての配列の添字は 1 から始まる。';
const program = (...rows) => rows.join('\n');

describe('traceProgram', () => {
    test('notes the line to run next, the values before it runs, and what is shown', () => {
        const { steps, out, error } = traceProgram(program('x = 1', 'x = x + 2', '表示する(x)'));
        expect(error).toBeNull();
        expect(steps).toEqual([
            { line: 1, vars: {}, out: 0 },
            { line: 2, vars: { x: 1 }, out: 0 },
            { line: 3, vars: { x: 3 }, out: 0 },
            { line: null, vars: { x: 3 }, out: 1 },
        ]);
        expect(out).toEqual(['3']);
    });

    test('counts how many times each line runs and each condition is checked', () => {
        const { count, checks } = traceProgram(
            program(
                'n = 0',
                'n < 3 の間繰り返す:',
                '    n = n + 1',
                '    もし n == 2 ならば:',
                '        表示する(n)',
            ),
        );
        expect(count).toEqual({ 1: 1, 3: 3, 5: 1 });
        expect(checks).toEqual({ 2: 4, 4: 3 });
    });

    test('two assignments on a line are one line for the counts and the table', () => {
        const { count, rows } = traceProgram(
            program('i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '    a = i, b = a * 2', '    表示する(b)'),
            { probe: { line: 2, cols: ['a', 'b'] } },
        );
        expect(count).toEqual({ 2: 2, 3: 2 });
        expect(rows).toEqual([
            [1, 2],
            [2, 4],
        ]);
    });

    test('gives a row of the table each time the line ends (the whole もし for its first line)', () => {
        const { rows, rowSteps, steps } = traceProgram(
            program(
                'x = 0',
                'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
                '    もし i == 2 ならば:',
                '        x = 10',
            ),
            { probe: { line: 3, cols: ['i', 'x'] } },
        );
        expect(rows).toEqual([
            [1, 0],
            [2, 10],
            [3, 10],
        ]);
        expect(rowSteps.map((n) => steps[n].vars)).toEqual([
            { x: 0, i: 1 },
            { x: 10, i: 2 },
            { x: 10, i: 3 },
        ]);
    });

    test('the arrays of a step do not change later', () => {
        const { steps } = traceProgram(program('A = [1, 2]', 'A[0] = 9', '表示する(A[0])'));
        expect(steps[1].vars.A).toEqual([1, 2]);
        expect(steps[2].vars.A).toEqual([9, 2]);
    });

    test('the line numbers are those of the problem, also with the promises at the top', () => {
        const { steps, error } = traceProgram(program(FROM_ONE, 'A = [5, 6]', '表示する(A[3])'));
        expect(steps.map((s) => s.line)).toEqual([1, 2]);
        expect(error).toMatchObject({ line: 2, kind: 'runtime' });
        expect(error.message).toBe('配列「A」の番号が 3 になりました。使える番号は 1 から 2 までです。');
    });

    test.each([
        ['an index out of the array', program('A = [1, 2]', 'A[2] = 3'), 2, 'runtime', /使える番号は 0 から 1 まで/],
        ['an index of an empty array', program('A = []', '表示する(A[0])'), 2, 'runtime', /「A」は空/],
        ['an index that is not whole', program('A = [1, 2]', '表示する(A[1 / 2])'), 2, 'runtime', /番号が 0.5 に/],
        ['a variable with nothing in it', program('x = 1', '表示する(y)'), 2, 'runtime', /「y」には、まだ何も入って/],
        ['a value that is not a number', program('x = "a"', 'x = x + 1'), 2, 'runtime', /数ではないもの/],
        ['a comparison of what is not a number', 'もし "a" < 1 ならば:\n    x = 1', 1, 'runtime', /数ではないもの/],
        ['a division by 0', program('x = 0', '表示する(1 ÷ x)'), 2, 'runtime', /0 で割る/],
        ['a remainder by 0', '表示する(1 % 0)', 1, 'runtime', /0 で割る/],
        [
            'an index of what is not an array',
            program('x = 1', '表示する(x[0])'),
            2,
            'runtime',
            /「x」は配列ではありません/,
        ],
        ['a condition that is not one', program('x = 1', 'もし x ならば:', '    x = 2'), 2, 'runtime', /条件/],
        [
            'a loop that does not end',
            program('x = 0', 'x < 1 の間繰り返す:', '    y = 1'),
            2,
            'endless',
            /終わりません/,
        ],
        ['a function it does not have', program('x = 1', 'x = 乱数(1, 6)'), 2, 'unsupported', /「乱数」は使えません/],
        ['an operator on an element', program('A = [1]', 'A[0] += 1'), 2, 'unsupported', /「A\[i\] = A\[i\] \+ 1」/],
        [
            'a loop that does not end around one that does',
            program(
                'x = 0',
                'x < 1 の間繰り返す:',
                '    i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
                '        y = i',
            ),
            2,
            'endless',
            /終わりません/,
        ],
        ['an input', 'x = 【整数を入力】', 1, 'unsupported', /使えない書き方/],
        ['a whole array as a value', program('A = [1]', '表示する(A)'), 2, 'unsupported', /配列「A」をまるごと/],
        ['a value put in place of an array', program('A = [1]', 'A = 3'), 2, 'unsupported', /配列「A」をまるごと/],
        ['Ruby in a string', '表示する("#{1}")', 1, 'unsupported', /使えない文字/],
        ['a line it cannot read', program('x = 1', 'x = '), 2, 'syntax', /./],
        ['a loop with no lines', program('x = 1', 'x < 3 の間繰り返す:'), 2, 'syntax', /字下げ/],
    ])('stops at %s and tells the line', (_name, source, line, kind, message) => {
        const { error } = traceProgram(source, { limit: 300 });
        expect(error).toMatchObject({ line, kind });
        expect(error.message).toMatch(message);
    });

    test('keeps what was done before it stopped', () => {
        const { out, steps } = traceProgram(program('表示する("a")', '表示する(y)'));
        expect(out).toEqual(['a']);
        expect(steps.map((s) => s.line)).toEqual([1, 2]);
    });
});

// 式と文の意味は、本物のスモウルビーが正。
describe('traceProgram means the same as the VM', () => {
    test.each([
        [
            'the variable after a counting loop',
            'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    x = i\n表示する(i)',
        ],
        ['a loop down', 'i を 5 から 1 まで 2 ずつ減らしながら繰り返す:\n    表示する(i)\n表示する(i)'],
        [
            'a counting loop that does not run',
            'i を 3 から 1 まで 1 ずつ増やしながら繰り返す:\n    x = 1\n表示する(i)',
        ],
        [
            'a loop that changes its variable and its end',
            'n = 3\ni を 1 から n まで 1 ずつ増やしながら繰り返す:\n    n = 2\n    i = i + 1\n表示する(i)',
        ],
        ['the quotient', 'a = 0 - 7\n表示する(a ÷ 2)\n表示する(7 ÷ 2)\n表示する(7 ÷ (0 - 2))\n表示する(-7 ÷ 2)'],
        [
            'the remainder',
            'a = 0 - 7\n表示する(a % 3)\n表示する(7 % (0 - 3))\n表示する(7.5 % 2)\n表示する((0 - 6) % 3)',
        ],
        ['numbers as they are shown', '表示する(10 / 4)\n表示する(10 / 3)\n表示する(0.1 + 0.2)\n表示する(4 / 2)'],
        [
            'decimals ending in 0',
            'x = 1.50\n表示する(x, "a")\n表示する(1.0)\n表示する(1.0, "a")\nA = [2.0]\n表示する(A[0])',
        ],
        [
            'numbers written as they are, joined',
            '表示する(1.50, "a")\n表示する(1.00, "a")\n表示する(-1.0, "a")\n表示する(-1.50, "a")\n表示する(007, "a")\n表示する(-3, "a")\n表示する(100000000000000000000000, "a")',
        ],
        ['very large and small numbers', '表示する(1000000 * 1000000 * 1000000 * 10000)\n表示する(1 / 10000000)'],
        ['more than one value', 'x = 3\n表示する("a", x, x + 1, "b")\n表示する("")\n表示する("q\\"r")'],
        [
            'equality of strings',
            'もし "a" == "A" ならば:\n    表示する("x")\nもし "10" == 10 ならば:\n    表示する("y")',
        ],
        ['not equal', 'x = "b"\nもし x != "a" ならば:\n    表示する("x")\nもし 1 != 1 ならば:\n    表示する("y")'],
        [
            'and, or, not',
            'a = 1\nもし a == 1 and not a == 2 ならば:\n    表示する(1)\nもし a == 2 or a > 0 ならば:\n    表示する(2)',
        ],
        ['a comparison as a value', 'y = 3 > 2\n表示する(y)\nもし y ならば:\n    表示する("y")'],
        ['assignments with an operator', 'x = 5\nx += 2\nx *= 3\nx -= 1\nx /= 4\nx %= 3\n表示する(x)'],
        ['two assignments on a line', 'a = 0, b = 1\n表示する(a, b)'],
        ['the length of an array', `${FROM_ONE}\nA = [4, 5, 6]\n表示する(要素数(A), A[要素数(A)])`],
        ['the signs', 'x = 3\n表示する(-x)\n表示する(-(x + 4))\n表示する(2 - -3)'],
        ['a comment and blank lines', '# はじめ\nx = 1 # 1 を入れる\n\n# 途中\n表示する(x)'],
        [
            'branches in a loop',
            'x < 1 の間繰り返す:\n    x = 1\n'.replace(/^/, 'x = 0\n') +
                'もし x == 0 ならば:\n    y = 1\nそうでなくもし x == 1 ならば:\n    y = 2\nそうでなければ:\n    y = 3\n表示する(y)',
        ],
    ])('%s', async (_name, source) => {
        const trace = traceProgram(source);
        const vm = await traceJaOnVm(source);
        expect(trace.error).toBeNull();
        expect(trace).toMatchVm(vm);
    });
});
