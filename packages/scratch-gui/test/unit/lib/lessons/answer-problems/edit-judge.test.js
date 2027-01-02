// 書きかえの判定。
import {
    checkEdit,
    compareOutput,
    judgeEdit,
    planEdit,
    replaceNumbers,
    runEditPlan,
} from '../../../../../src/lib/lessons/answer-problems/edit-judge';
import { runProgram } from '../../../../../src/lib/lessons/answer-problems/run-program';
import '../../../../helpers/performance-marks';

const step = {
    id: 'sum',
    kind: 'edit',
    src: 'A = [1, 2]\n表示する(A[1])',
    answer: 'A = [1, 2]\n表示する(A[1] + A[2])',
    alt: [['[1, 2]', '[5, 6]']],
};
const course = { id: 'c', settings: { indexBase: 1 }, lessons: [{ id: 'l', steps: [step] }] };
const judge = (program) => checkEdit(course, step, program);

describe('compareOutput', () => {
    test('puts the lines side by side and tells the ones that differ', () => {
        expect(compareOutput(['a', 'x'], ['a', 'b', 'c'])).toEqual([
            { now: 'a', goal: 'a', same: true },
            { now: 'x', goal: 'b', same: false },
            { now: null, goal: 'c', same: false },
        ]);
    });

    test('tells a line too many', () => {
        expect(compareOutput(['a', 'b'], ['a'])[1]).toEqual({ now: 'b', goal: null, same: false });
    });

    test('an empty line shown is not the same as no line', () => {
        expect(compareOutput([''], [])).toEqual([{ now: '', goal: null, same: false }]);
    });

    test('does not look at the spaces at the end of a line, but at those before', () => {
        expect(compareOutput(['a  　', ' b'], ['a', 'b']).map((row) => row.same)).toEqual([true, false]);
    });
});

describe('replaceNumbers', () => {
    test.each([
        ['other spaces', 'A=[ 1,2 ]', 'A=[5, 6]'],
        ['full-width characters', 'A = ［１，２］', 'A = [5, 6]'],
        ['every place', 'A = [1, 2]\nB = [1, 2]', 'A = [5, 6]\nB = [5, 6]'],
        ['not a part of a longer number', 'A = [11, 2]', 'A = [11, 2]'],
    ])('%s', (_name, program, changed) => {
        expect(replaceNumbers(program, ['[1, 2]', '[5, 6]'])).toBe(changed);
    });

    test('does not take a name or a number that goes on', () => {
        expect(replaceNumbers('mizu < 700\nomizu < 70\nmizu<70', ['mizu < 70', 'mizu < 90'])).toBe(
            'mizu < 700\nomizu < 70\nmizu < 90',
        );
    });

    test('does not go over the end of a line', () => {
        expect(replaceNumbers('a 1\n2', ['1 2', '3'])).toBe('a 1\n2');
    });

    // かっこの中の改行は、空白と同じ。止まった行の番号がずれないように、行の数は変えない
    test.each([
        ['one line break', 'A = [1,\n    2]\nx = 0', 'A = [\n5, 6]\nx = 0'],
        ['a line break between all of them', 'A = [\n1\n,\n2\n]\nx = 0', 'A = [\n\n\n\n5, 6]\nx = 0'],
        ['comments at the ends of the lines', 'A = [1, # いち\n\n # つぎ\n 2] # に', 'A = [\n\n\n5, 6] # に'],
        ['full-width brackets', 'A = ［１，\n２］', 'A = [\n5, 6]'],
    ])('a line break inside the brackets is as a space: %s', (_name, program, changed) => {
        expect(replaceNumbers(program, ['[1, 2]', '[5, 6]'])).toBe(changed);
    });

    test('a line break inside the brackets the student put around', () => {
        const alt = ['mizu < 70', 'mizu < 90'];
        expect(replaceNumbers('もし (mizu <\n 70) ならば:', alt)).toBe('もし (\nmizu < 90) ならば:');
        expect(replaceNumbers('もし mizu <\n 70 ならば:', alt)).toBe('もし mizu <\n 70 ならば:');
    });

    // `//` は、どのコースでも割り算（整数の商）
    test.each([
        ['a text with the mark of a comment', 'x = "#", A = [1,\n2]', 'x = "#", A = [\n5, 6]'],
        ['a text in Japanese quotes', 'x = 「＃」, A = [1,\n2]', 'x = 「＃」, A = [\n5, 6]'],
        ['a division', 'x = 7 // 2, A = [1,\n2]', 'x = 7 // 2, A = [\n5, 6]'],
    ])('a line break inside the brackets after %s', (_name, program, changed) => {
        expect(replaceNumbers(program, ['[1, 2]', '[5, 6]'])).toBe(changed);
    });

    test.each([
        ['which are never closed', 'A = [1,\n2'],
        ['which start in a comment', 'A = [0, # [1,\n2]'],
        ['which are in comments', '# A = [1,\n# 2]'],
    ])('does not go over the end of a line in brackets %s', (_name, program) => {
        const from = program.endsWith(']') ? '[1, 2]' : '[1, 2';
        expect(replaceNumbers(program, [from, '[5, 6'])).toBe(program);
    });
});

describe('judgeEdit', () => {
    test('right when it shows the goal also with the other numbers', async () => {
        expect(await judge('A = [1, 2]\n表示する(A[2] + A[1])')).toMatchObject({
            ok: true,
            reason: null,
            error: null,
            missingLine: null,
            counterexample: null,
            rows: [{ now: '3', goal: '3', same: true }],
        });
    });

    test('another output', async () => {
        expect(await judge(step.src)).toMatchObject({
            ok: false,
            reason: 'output',
            rows: [{ now: '1', goal: '3', same: false }],
        });
    });

    test('a program that stops: the error with its line, and what it showed before', async () => {
        expect(await judge('A = [1, 2]\n表示する(3)\n表示する(A[3])')).toMatchObject({
            ok: false,
            reason: 'error',
            error: { line: 3 },
            rows: [{ now: '3', same: true }],
        });
    });

    test('the goal, but not with the other numbers', async () => {
        expect(await judge('A = [1, 2]\n表示する(3)')).toMatchObject({
            ok: false,
            reason: 'other-numbers',
            counterexample: {
                change: 'A = [5, 6]',
                places: 1,
                error: null,
                row: { line: null, now: '3', goal: '11' },
            },
        });
    });

    describe('the first of the other numbers which does not hold', () => {
        const twoLines = {
            ...step,
            answer: 'A = [1, 2]\n表示する(A[1])\n表示する(A[2])',
            alt: [
                ['[1, 2]', '[1, 3]'],
                ['[1, 2]', '[1, 2, 7]'],
                ['[1, 2]', '[4, 9]'],
            ],
        };
        const exampleOf = async (program) => (await checkEdit(course, twoLines, program)).counterexample;

        test('goes past those which hold, and gives only the first line which differs', async () => {
            expect(await exampleOf('A = [1, 2]\n表示する(1)\n表示する(A[2])')).toEqual({
                change: 'A = [4, 9]',
                places: 1,
                error: null,
                row: { line: 1, now: '1', goal: '4' },
            });
            expect((await exampleOf('A = [1, 2]\n表示する(A[1])\n表示する(2)')).row).toEqual({
                line: 2,
                now: '2',
                goal: '3',
            });
        });

        test('a line which is not there, and one too many', async () => {
            const upTo = (n) => `A = [1, 2]\n表示する(A[1])\nもし A[2] ${n} ならば:\n    表示する(A[2])`;
            expect((await exampleOf(upTo('< 3'))).row).toEqual({ line: 2, now: null, goal: '3' });
            const more = 'A = [1, 2]\n表示する(A[1])\n表示する(A[2])\nもし A[2] > 2 ならば:\n    表示する(0)';
            expect((await exampleOf(more)).row).toEqual({ line: 3, now: '0', goal: null });
        });

        test('a program which stops: the error, not the lines', async () => {
            const program = 'A = [1, 2]\n表示する(A[1])\nx = A[A[2]]\n表示する(A[2])';
            expect(await exampleOf(program)).toMatchObject({ change: 'A = [1, 3]', error: { line: 3 }, row: null });
        });

        test.each([
            ['as the student wrote it', '  A=[ 1,2 ] # 1, 2', 'A=[1, 3]'],
            ['not in a comment above', '# A = [1, 2] を使う\nA = [1, 2]', 'A = [1, 3]'],
            ['in one line, when it is on many', 'x = 0\nA = [ # 1, 2\n  1,\n  2\n]', 'A = [1, 3]'],
            ['only the numbers, when they are left in a comment', 'A = [0] # [1, 2]', '[1, 3]'],
        ])('the place which was changed: %s', (_name, rows, change) => {
            expect(planEdit(course, twoLines, rows).runs[1].change).toBe(change);
        });

        test.each([
            ['A = [1, 2]\nB = [1, 2]', 2],
            ['A = [1, 2] # [1, 2]\n# [1, 2]', 1],
            ['A = [1,\n2]\nB = [1, 2]', 2],
            ['x = "#", A = [1, 2]', 1],
            ['もし A == [1, 2] かつ B == [1, 2] ならば:', 2],
        ])('how many places were changed, without the comments: %s', (rows, places) => {
            expect(planEdit(course, twoLines, rows).runs[1].places).toBe(places);
        });
    });

    test('the goal, but the line of the numbers is gone', async () => {
        expect(await judge('表示する(3)')).toMatchObject({
            ok: false,
            reason: 'missing-line',
            missingLine: 'A = [1, 2]',
        });
    });

    describe('the line of the numbers with line breaks inside its brackets', () => {
        const SHAPES = [
            ['one', 'A = [1,\n    2]'],
            ['two', 'A = [\n    1, 2\n]'],
            ['one by one, with comments', 'A = [ # はじめ\n    1, # いち\n    2 # に\n]'],
        ];

        test.each(SHAPES)('right: %s', async (_name, data) => {
            expect(await judge(`${data}\n表示する(A[1] + A[2])`)).toMatchObject({ ok: true, missingLine: null });
        });

        test.each(SHAPES)('the goal written as it is is not right: %s', async (_name, data) => {
            expect(await judge(`${data}\n表示する(3)`)).toMatchObject({
                reason: 'other-numbers',
                counterexample: { change: 'A = [5, 6]', places: 1, row: { now: '3', goal: '11' } },
            });
        });

        test('numbers which were changed are not the line of before', async () => {
            expect(await judge('A = [2,\n1]\n表示する(A[1] + A[2])')).toMatchObject({
                reason: 'missing-line',
                missingLine: 'A = [1, 2]',
            });
        });

        test('a program which stops with the other numbers: the line as the student wrote it', async () => {
            expect(await judge('A = [\n1,\n2]\nx = A[A[1]]\n表示する(A[1] + A[2])')).toMatchObject({
                reason: 'other-numbers',
                counterexample: { error: { line: 4 } },
            });
        });
    });

    test('the output first, when both the output and the line are wrong', async () => {
        expect(await judge('表示する(4)')).toMatchObject({ ok: false, reason: 'output' });
    });

    test('the promises stay when the program written has lost them', async () => {
        expect(planEdit(course, step, step.answer).runs[0].source).toBe(
            `# すべての配列の添字は 1 から始まる。\n${step.answer}`,
        );
    });

    test('takes the results of the runs: each has what it showed and the goal', () => {
        const plan = planEdit(course, step, step.answer);
        const shown = (...outs) => outs.map((out, i) => ({ out: [out], goal: [['3'], ['11']][i], error: null }));
        expect(plan.runs).toHaveLength(2);
        expect(judgeEdit(plan, shown('3', '11')).ok).toBe(true);
        expect(judgeEdit(plan, shown('3', '3')).reason).toBe('other-numbers');
    });

    test('gives the record of the program as it is written, to follow it line by line', async () => {
        const { record } = await judge(step.answer);
        expect(record.steps.map(({ line }) => line)).toEqual([1, 2, null]);
    });

    test('all the numbers are run only while the program is right', async () => {
        const count = async (program) => {
            const run = jest.fn(runProgram);
            const plan = planEdit(course, step, program);
            const results = await runEditPlan(plan, run);
            return [judgeEdit(plan, results).reason, results.length];
        };
        expect(await count(step.answer)).toEqual([null, 2]);
        expect(await count(step.src)).toEqual(['output', 1]);
        expect(await count('表示する(3)')).toEqual(['missing-line', 1]);
        expect(await count('A = [1, 2]\n表示する(3)')).toEqual(['other-numbers', 2]);
    });
});
