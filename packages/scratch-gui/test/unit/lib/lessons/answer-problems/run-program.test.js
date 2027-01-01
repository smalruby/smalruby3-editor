// 日本語のプログラムを、別に作った本物の VM で動かして記録する（A14）。
import { ARRAY_INDEX } from '../../../../../src/lib/lessons/answer-problems/array-index';
import { lines } from '../../../../../src/lib/lessons/answer-problems/lines';
import { findStep, sourceOf } from '../../../../../src/lib/lessons/answer-problems/problem-program';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import '../../../../helpers/performance-marks';

const FROM_ONE = '# すべての配列の添字は 1 から始まる。';
const lineOrder = ({ steps }) => steps.map(({ line }) => line);

// 理由は、文ではなく種類と値で持つ（文は answer.locale.js。言葉は lesson-answer-stop-words.test.js）
const outOf = (name, index, first, last) => ({
    key: 'reason.indexOutOfRange',
    values: { kind: name ? 'list' : 'string', name, index: String(index), first: String(first), last: String(last) },
});
const DIVISION = { key: 'reason.divisionByZero', values: {} };

describe('the record', () => {
    test('has the line to run next, the values before it runs, and what is shown', async () => {
        const { steps, out, error } = await runProgram(lines('x = 1', 'x = x + 2', '表示する(x)'));
        expect(error).toBeNull();
        expect(steps).toEqual([
            { line: 1, vars: {}, out: 0 },
            { line: 2, vars: { x: 1 }, out: 0 },
            { line: 3, vars: { x: 3 }, out: 0 },
            { line: null, vars: { x: 3 }, out: 1 },
        ]);
        expect(out).toEqual(['3']);
    });

    test('counts how many times each line runs and each condition is checked', async () => {
        const { count, checks } = await runProgram(
            lines('n = 0', 'n < 3 の間繰り返す:', '    n = n + 1', '    もし n == 2 ならば:', '        表示する(n)'),
        );
        expect(count).toEqual({ 1: 1, 3: 3, 5: 1 });
        expect(checks).toEqual({ 2: 4, 4: 3 });
    });

    test('a counting loop: its line when the variable is set and each time it grows', async () => {
        const { checks, count, ...record } = await runProgram(
            lines('i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '    x = i', '表示する(i)'),
        );
        expect(lineOrder(record)).toEqual([1, 2, 1, 2, 1, 3, null]);
        expect(record.steps[2].vars).toEqual({ i: 1, x: 1 });
        expect(checks).toEqual({ 1: 3 });
        expect(count).toEqual({ 2: 2, 3: 1 });
        expect(record.out).toEqual(['3']);
    });

    test('a loop right under a counting loop has lines of its own', async () => {
        const record = await runProgram(
            lines(
                'i を 1 から 1 まで 1 ずつ増やしながら繰り返す:',
                '    i < 1 の間繰り返す: # 1 ずつ増やしながら',
                '        x = 1',
            ),
        );
        expect(lineOrder(record)).toEqual([1, 2, 1, null]);
        expect(record.checks).toEqual({ 1: 2, 2: 1 });
    });

    test('two assignments on a line are one line for the counts and the table', async () => {
        const { count, rows } = await runProgram(
            lines('i を 1 から 2 まで 1 ずつ増やしながら繰り返す:', '    a = i, b = a * 2', '    表示する(b)'),
            { probe: { line: 2, cols: ['a', 'b'] } },
        );
        expect(count).toEqual({ 2: 2, 3: 2 });
        expect(rows).toEqual([
            [1, 2],
            [2, 4],
        ]);
    });

    test('gives a row of the table each time the line ends (the whole もし for its first line)', async () => {
        const source = lines(
            'x = 0',
            'i を 1 から 3 まで 1 ずつ増やしながら繰り返す:',
            '    もし i == 2 ならば:',
            '        x = 10',
            '    そうでなければ:',
            '        y = "a"',
            '表示する(x)',
        );
        const { rows, rowSteps, ...record } = await runProgram(source, {
            probe: { line: 3, cols: ['i', 'x', 'i > 1', 'y'] },
        });
        expect(rows).toEqual([
            [1, 0, false, 'a'],
            [2, 10, true, 'a'],
            [3, 10, true, 'a'],
        ]);
        expect(rowSteps.map((n) => record.steps[n].vars)).toEqual([
            { x: 0, i: 1, y: 'a' },
            { x: 10, i: 2, y: 'a' },
            { x: 10, i: 3, y: 'a' },
        ]);
        // 表の値を取っても、ほかの記録は変わらない
        const { rows: _rows, rowSteps: _rowSteps, ...plain } = await runProgram(source);
        expect(record).toEqual(plain);
    });

    test('the arrays of a step do not change later', async () => {
        const { steps } = await runProgram(lines('A = [1, 2]', 'A[0] = 9', '表示する(A[0])'));
        expect(steps[1].vars.A).toEqual([1, 2]);
        expect(steps[2].vars.A).toEqual([9, 2]);
    });

    test('the line numbers are those of the problem, also with the promises at the top', async () => {
        const { steps, error } = await runProgram(lines(FROM_ONE, 'A = [5, 6]', '表示する(A[3])'));
        expect(steps.map((s) => s.line)).toEqual([1, 2]);
        expect(error).toEqual({
            line: 2,
            kind: 'runtime',
            reason: outOf('A', 3, 1, 2),
        });
    });
});

describe('a program written freely', () => {
    test('a function: the lines inside it, and the value it gives', async () => {
        const record = await runProgram(
            lines('x = 1', '関数 f(a):', '    b = a + 1', '    x + b を返す', 'z = f(3)', '表示する(z)', 'f(4)'),
        );
        expect(record.error).toBeNull();
        expect(record.out).toEqual(['5']);
        expect(lineOrder(record)).toEqual([1, 5, 3, 4, 6, 7, 3, 4, null]);
        expect(record.steps[record.steps.length - 1].vars).toEqual({ x: 1, b: 5, z: 5 });
    });

    test('a function used in the middle of a line is still one step of that line', async () => {
        const record = await runProgram(
            lines(
                'A = [1, 2]',
                '関数 f(B, i):',
                '    B[i] を返す',
                'y = f(A, 0) + f(A, 1)',
                'もし f(A, 0) == 1 ならば:',
                '    y = y * 2',
                'y += 1',
                'f(A, 1)',
                'y = f(A, 0)',
            ),
        );
        expect(record.error).toBeNull();
        expect(lineOrder(record)).toEqual([1, 4, 3, 3, 5, 3, 6, 7, 8, 3, 9, 3, null]);
        expect(record.count).toEqual({ 1: 1, 3: 5, 4: 1, 6: 1, 7: 1, 8: 1, 9: 1 });
        expect(record.steps[8].vars).toEqual({ A: [1, 2], y: 7 });
        expect(record.steps[12].vars).toEqual({ A: [1, 2], y: 1 });
    });

    // 変換器は、条件の関数を呼び直すブロックを、くり返しの中のいちばん下に足す
    test('a function in the condition of a loop: the line of the loop comes before each check', async () => {
        const record = await runProgram(
            lines('関数 f(a):', '    a + 1 を返す', 'x = 0', 'f(x) < 3 の間繰り返す:', '    x = f(x)', '表示する(x)'),
        );
        expect(record).toMatchObject({ error: null, out: ['2'] });
        expect(lineOrder(record)).toEqual([3, 4, 2, 5, 2, 4, 2, 5, 2, 4, 2, 6, null]);
        expect(record.checks).toEqual({ 4: 3 });
        expect(record.count).toEqual({ 2: 5, 3: 1, 5: 2, 6: 1 });
        expect(record.steps[record.steps.length - 1].vars).toEqual({ x: 2 });
    });

    test('a function in the end of a counting loop, and one which takes an array', async () => {
        const record = await runProgram(
            lines(
                'A = [2]',
                '関数 f(B):',
                '    B[0] を返す',
                'i を 1 から f(A) まで 1 ずつ増やしながら繰り返す:',
                '    x = i',
                '表示する(x)',
            ),
        );
        expect(record).toMatchObject({ error: null, out: ['2'] });
        expect(lineOrder(record)).toEqual([1, 4, 3, 5, 4, 3, 5, 4, 3, 6, null]);
        expect(record.checks).toEqual({ 4: 3 });
        expect(record.count).toEqual({ 1: 1, 3: 3, 5: 2, 6: 1 });
        expect(record.steps[record.steps.length - 1].vars).toEqual({ A: [2], i: 3, x: 2 });
    });

    test('arrays made, emptied and added to: one step for each line', async () => {
        const record = await runProgram(
            lines(
                'A = [1, 2]',
                'B = []',
                'B に A[0] を追加する',
                'B に 5 を追加する',
                'A = [7, 8, 9]',
                'c = 要素数(B)',
            ),
        );
        expect(lineOrder(record)).toEqual([1, 2, 3, 4, 5, 6, null]);
        expect(record.steps[6].vars).toEqual({ A: [7, 8, 9], B: [1, 5], c: 2 });
        expect(record.count).toEqual({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 });
    });

    test('assignments with an operator, comments, empty lines and functions of the Japanese tab', async () => {
        const record = await runProgram(
            lines('# はじめ', 'x = 5 # 5', '', 'x += 2', 'x *= 3', 'y = 絶対値(0 - x)', '表示する("x", x, y)'),
        );
        expect(record.out).toEqual(['x2121']);
        expect(lineOrder(record)).toEqual([2, 4, 5, 6, 7, null]);
    });

    test('もし in もし, with its lines', async () => {
        const record = await runProgram(
            lines(
                'x = 3',
                'もし x == 1 ならば:',
                '    y = 1',
                'そうでなくもし x == 3 ならば:',
                '    もし x > 2 ならば:',
                '        y = 2',
                '    z = 1',
                'そうでなければ:',
                '    y = 3',
                '表示する(y)',
            ),
        );
        expect(lineOrder(record)).toEqual([1, 2, 4, 5, 6, 7, 10, null]);
        expect(record.checks).toEqual({ 2: 1, 4: 1, 5: 1 });
    });
});

describe('what the VM does with a value', () => {
    test('a variable with nothing in it goes on as 0, and is not in the record', async () => {
        const { out, error, steps } = await runProgram(lines('x = y + 1', '表示する(x)'));
        expect({ out, error }).toEqual({ out: ['1'], error: null });
        expect(steps[1].vars).toEqual({ x: 1 });
    });

    test.each([
        ['the quotient', 'a = 0 - 7\n表示する(a ÷ 2)\n表示する(7 ÷ 2)', ['-4', '3']],
        ['the remainder', 'a = 0 - 7\n表示する(a % 3)\n表示する(7.5 % 2)', ['2', '1.5']],
        ['decimals', 'x = 1.50\n表示する(x, "a")\n表示する(10 / 4)', ['1.5a', '2.5']],
        [
            'a loop down',
            'i を 5 から 1 まで 2 ずつ減らしながら繰り返す:\n    表示する(i)\n表示する(i)',
            ['5', '3', '1', '-1'],
        ],
        ['a loop that does not run', 'i を 3 から 1 まで 1 ずつ増やしながら繰り返す:\n    x = 1\n表示する(i)', ['3']],
    ])('%s', async (_name, source, out) => {
        expect(await runProgram(source)).toMatchObject({ out, error: null });
    });
});

describe('stops, and tells the line and why', () => {
    test.each([
        ['an index past the array', lines('A = [1, 2]', 'A[2] = 3'), 2, 'runtime', outOf('A', 2, 0, 1)],
        [
            'an index before the array',
            lines(FROM_ONE, 'A = [1, 2]', '', 'x = A[0]'),
            3,
            'runtime',
            outOf('A', 0, 1, 2),
        ],
        [
            'an empty array',
            lines('A = []', '表示する(A[0])'),
            2,
            'runtime',
            { key: 'reason.empty', values: { kind: 'list', name: 'A' } },
        ],
        ['an index out of a string', lines('s = "abc"', '表示する(s[3])'), 2, 'runtime', outOf(null, 3, 0, 2)],
        [
            'an index in a condition',
            lines('A = [1]', 'i = 0', 'A[i] > 0 の間繰り返す:', '    i = i + 1'),
            3,
            'runtime',
            outOf('A', 1, 0, 0),
        ],
        ['an index in an array', lines('A = [1]', 'B = [2, A[1]]'), 2, 'runtime', outOf('A', 1, 0, 0)],
        [
            'an index in a function',
            lines('A = [1]', '関数 f(i):', '    A[i] を返す', 'x = f(5)'),
            3,
            'runtime',
            outOf('A', 5, 0, 0),
        ],
        ['a division by 0', lines('x = 0', '表示する(1 / x)'), 2, 'runtime', DIVISION],
        ['a quotient by 0', lines('x = 0', '表示する(1 ÷ x)'), 2, 'runtime', DIVISION],
        ['a remainder by 0', '表示する(1 % 0)', 1, 'runtime', DIVISION],
        ['a line it cannot read', lines('x = 1', 'x = '), 2, 'syntax', /./],
        ['a loop with no lines', lines('x = 1', 'x < 3 の間繰り返す:'), 2, 'syntax', /字下げ/],
        ['a command it does not have', lines('x = 1', 'nanika(1)'), 2, 'syntax', /nanika/],
        [
            'what makes no blocks',
            lines('A = [1]', 'A[0] += 1'),
            2,
            'unsupported',
            { key: 'reason.unsupported', values: {} },
        ],
    ])('%s', async (_name, source, line, kind, why) => {
        const { error, steps } = await runProgram(source);
        // 読めない行の理由は、ふだんの日本語タブと同じ文のまま
        if (kind === 'syntax') expect(error).toEqual({ line, kind, message: expect.stringMatching(why) });
        else expect(error).toEqual({ line, kind, reason: why });
        // 止まった行は、記録の最後にある（動かす前に分かるものは、記録が無い）
        if (kind === 'runtime') expect(steps[steps.length - 1].line).toBe(line);
        else expect(steps).toEqual([]);
    });

    test('the line where it stopped is there once, also when the block that writes stops', async () => {
        const { steps, count } = await runProgram(lines('A = [1, 2]', 'A[2] = 3'));
        expect(steps.map((step) => step.line)).toEqual([1, 2]);
        expect(count).toEqual({ 1: 1, 2: 1 });
    });

    test('keeps what was done before it stopped, and does nothing after', async () => {
        const { out, steps, error } = await runProgram(lines('表示する("a")', 'x = 5', 'x = 1 / 0', '表示する("b")'));
        expect(error.line).toBe(3);
        expect(out).toEqual(['a']);
        expect(steps).toHaveLength(3);
        expect(steps[2].vars).toEqual({ x: 5 });
    });

    test('a program which waits for an answer: there is no place to type it', async () => {
        for (const input of ['【外部からの入力】', '【整数を入力】']) {
            const { error } = await runProgram(`a = 1\nx = ${input}\n表示する(x)`);
            expect(error).toEqual({ kind: 'unsupported', line: null, reason: { key: 'reason.input', values: {} } });
        }
    });

    test('the problem that stops: array-index-l2-edit stops at (04) as its text says', async () => {
        const step = findStep(ARRAY_INDEX, 'array-index-l2-edit');
        expect(await runProgram(sourceOf(ARRAY_INDEX, step.src))).toMatchObject({
            out: [],
            error: {
                kind: 'runtime',
                line: 4,
                reason: outOf('Hosu', 0, 1, 5),
            },
        });
    });
});

const ENDLESS_PROGRAM = { key: 'reason.endlessProgram', values: {} };

describe('a program without an end', () => {
    test.each([
        ['a loop', lines('x = 0', 'x < 1 の間繰り返す:', '    y = 1'), 2],
        ['a loop always true', lines('x = 0', '1 == 1 の間繰り返す:', '    x = x + 1', '表示する(x)'), 2],
        [
            'a loop around one that ends',
            lines(
                'x = 0',
                'x < 1 の間繰り返す:',
                '    i を 1 から 4 まで 1 ずつ増やしながら繰り返す:',
                '        y = i',
            ),
            2,
        ],
        [
            'a loop around a long one that ends',
            lines(
                'x = 0',
                'x < 1 の間繰り返す:',
                '    i を 1 から 100 まで 1 ずつ増やしながら繰り返す:',
                '        y = i',
            ),
            2,
        ],
        [
            'a loop whose condition uses a function',
            lines('関数 f(a):', '    a を返す', 'x = 0', 'f(x) < 1 の間繰り返す:', '    y = 1'),
            4,
        ],
        [
            'a loop in one that ends',
            lines(
                'i を 1 から 9 まで 1 ずつ増やしながら繰り返す:',
                '    x = 0',
                '    x < i の間繰り返す:',
                '        y = 1',
            ),
            3,
        ],
        ['a counting loop that is put back', lines('i を 1 から 3 まで 1 ずつ増やしながら繰り返す:', '    i = 1'), 1],
        ['an array that grows', lines('A = [1]', '要素数(A) > 0 の間繰り返す:', '    A に 1 を追加する'), 2],
        ['a loop in a function', lines('関数 f(a):', '    a < 5 の間繰り返す:', '        b = 1', 'f(1)'), 2],
    ])('%s is stopped at the limit, with the line of the loop', async (_name, source, line) => {
        const { error, steps } = await runProgram(source);
        expect(error).toEqual({ kind: 'endless', line, reason: { key: 'reason.endlessLoop', values: {} } });
        expect(steps.length).toBeLessThanOrEqual(3001);
    });

    test('a function that calls itself', async () => {
        const { error } = await runProgram(lines('関数 f(a):', '    f(a + 1)', 'f(1)'));
        expect(error).toEqual({ kind: 'endless', line: 2, reason: ENDLESS_PROGRAM });
    });

    test('stops by the time too', async () => {
        const { error } = await runProgram(lines('1 == 1 の間繰り返す:', '    x = 1'), {
            limit: Infinity,
            timeLimit: 50,
        });
        expect(error).toEqual({ kind: 'endless', line: null, reason: ENDLESS_PROGRAM });
    });

    test('a long program with an end is not stopped', async () => {
        const { out, error } = await runProgram(
            lines('g = 0', 'i を 1 から 1000 まで 1 ずつ増やしながら繰り返す:', '    g = g + i', '表示する(g)'),
        );
        expect({ out, error }).toEqual({ out: ['500500'], error: null });
    });
});
